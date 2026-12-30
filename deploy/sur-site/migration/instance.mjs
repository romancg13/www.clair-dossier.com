// Accès à une instance : base par psql, pièces par l'API de stockage.
//
// Pourquoi psql et non l'API REST : les tables d'organisation et le journal ne sont lisibles par aucun
// rôle applicatif, et les gardes de la base (dates, dépôt, coupure de l'IA externe) réécriraient ou
// refuseraient l'historique. Seul le propriétaire de la base peut suspendre ces déclencheurs, le temps
// d'UNE transaction.
//
// Chaque ligne voyage sous la forme de texte produite par PostgreSQL (to_jsonb(...)::text), jamais
// réinterprétée ici : dates à la microseconde, montants et empreintes du journal restent exacts.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { ENSEMBLES, LIENS_BORNES, NON_REPRISES, TABLES } from './perimetre.mjs';

export const COMPARTIMENT = 'documents';
const LOT_INSERTION = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOM_SQL = /^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/;

/** Seules ces erreurs ont un message affichable : elles ne contiennent jamais de donnée client. */
export class ErreurMigration extends Error {}

const nomSql = (n) => {
  if (!NOM_SQL.test(n)) throw new ErreurMigration('nom de table ou de colonne inattendu dans le schéma');
  return n.split('.').map((p) => `"${p}"`).join('.');
};
export const exigerUuid = (v, quoi) => {
  if (!UUID.test(v ?? '')) throw new ErreurMigration(`${quoi} : identifiant UUID en minuscules attendu`);
  return v;
};
/** Texte arbitraire → littéral. L'étiquette aléatoire ne peut pas se trouver dans la donnée. */
const litteral = (texte) => {
  const e = `$cd${randomBytes(12).toString('hex')}$`;
  return `${e}${texte}${e}`;
};
const apos = (v) => (v === null ? 'null' : `'${String(v).replaceAll("'", "''")}'`);

function ensemble(nom, titulaire) {
  const t = `'${titulaire}'::uuid`;
  if (nom === 'titulaire') return `(select ${t})`;
  if (nom === 'comptes') return `(select ${t} union ${ensemble('membres', titulaire).slice(1, -1)})`;
  const e = ENSEMBLES[nom];
  const c = nomSql(e.colonne);
  return `(select ${c} from ${nomSql(e.table)} where ${c} is not null and ${nomSql(e.par[0])} in ${ensemble(e.par[1], titulaire)})`;
}

const rattachement = (par, titulaire) => `(${par.map(([c, e]) => `t.${nomSql(c)} in ${ensemble(e, titulaire)}`).join(' or ')})`;
const cleSql = (table) => `jsonb_build_array(${table.cle.map((c) => `t.${nomSql(c)}`).join(', ')})::text`;

/** Colonnes copiées pour une table, dans le schéma lu. */
export function colonnesReprises(table, schema) {
  const s = schema.tables[table.nom];
  if (!s) throw new ErreurMigration(`table ${table.nom} absente : appliquer d'abord les mêmes migrations sur les deux instances`);
  const toutes = Object.keys(s.colonnes).filter((c) => !s.colonnes[c].calculee);
  if (!table.colonnes) return toutes.sort();
  const manque = table.colonnes.filter((c) => !toutes.includes(c));
  if (manque.length) throw new ErreurMigration(`${table.nom} : colonnes absentes (${manque.join(', ')})`);
  return [...table.colonnes].sort();
}

/** Clés étrangères bornées à l'organisation : facultatives (vidées) et obligatoires (ligne écartée). */
export function liensBornes(table, schema) {
  const s = schema.tables[table.nom];
  const liens = s.liens.filter((l) => LIENS_BORNES[l.vers]).map((l) => ({ ...l, ensemble: LIENS_BORNES[l.vers] }));
  return { requis: liens.filter((l) => s.colonnes[l.colonne].requise), facultatifs: liens.filter((l) => !s.colonnes[l.colonne].requise) };
}

function projection(table, schema, titulaire) {
  const remplacees = {};
  for (const l of liensBornes(table, schema).facultatifs) {
    const c = `t.${nomSql(l.colonne)}`;
    remplacees[l.colonne] = `case when ${c} in ${ensemble(l.ensemble, titulaire)} then ${c} end`;
  }
  for (const c of table.masquer ?? []) remplacees[c] = `case when t."id" = '${titulaire}'::uuid then t.${nomSql(c)} end`;
  for (const [c, v] of Object.entries(table.constantes ?? {})) remplacees[c] = `${apos(v)}::text`;
  if (table.prefixer) {
    const { colonne, debut, prefixe } = table.prefixer;
    const c = `t.${nomSql(colonne)}`;
    remplacees[colonne] = `case when starts_with(${c}, ${apos(debut)}) then ${apos(prefixe)} || ${c} else ${c} end`;
  }
  // Objet construit colonne par colonne, fusionné par tranches (100 arguments au plus par appel).
  const paires = colonnesReprises(table, schema).map((c) => `${apos(c)}, ${remplacees[c] ?? `t.${nomSql(c)}`}`);
  const tranches = [];
  for (let i = 0; i < paires.length; i += 40) tranches.push(`jsonb_build_object(${paires.slice(i, i + 40).join(', ')})`);
  return `(${tranches.join(' || ')})::text`;
}

const REGLAGES = `set client_encoding = 'UTF8'; set timezone = 'UTC'; set datestyle = 'ISO'; set extra_float_digits = 1;
set standard_conforming_strings = on; set statement_timeout = '30min'; set lock_timeout = '30s';`;
const lecture = (corps) => `${REGLAGES}\nset default_transaction_read_only = on;\nbegin isolation level repeatable read read only;\n${corps}\ncommit;\nselect 'FIN';`;
const ecriture = (corps) => `${REGLAGES}\nbegin;\n${corps}\ncommit;\nselect 'FIN';`;

const LIRE_SCHEMA = lecture(`
select 'M' || E'\\t' || mode from public.installation;
select concat_ws(E'\\t', 'C', n.nspname || '.' || c.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull::text, (a.attgenerated <> '')::text)
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
 where a.attnum > 0 and not a.attisdropped and c.relkind in ('r', 'p') and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname in ('users', 'identities')));
select concat_ws(E'\\t', 'R', n.nspname || '.' || c.relname, a.attname, fn.nspname || '.' || f.relname)
  from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
  join pg_class f on f.oid = k.confrelid join pg_namespace fn on fn.oid = f.relnamespace
  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
 where k.contype = 'f' and cardinality(k.conkey) = 1 and n.nspname = 'public';`);

/**
 * @param {{reference: string, executer: (sql: string) => Promise<string[]>, stockage: object, ecriture?: boolean}} o
 * Sans `ecriture`, l'objet rendu n'a AUCUNE méthode qui modifie l'instance (cas de la source).
 */
export function creerInstance({ reference, executer, stockage, ecriture: peutEcrire = false }) {
  let schemaLu;
  const lancer = async (sql) => {
    const lignes = await executer(sql);
    if (lignes.at(-1) !== 'FIN') throw new ErreurMigration('réponse de la base incomplète');
    return lignes.slice(0, -1).map((l) => l.split('\t'));
  };

  const schema = async () => {
    if (schemaLu) return schemaLu;
    const s = { mode: null, tables: {} };
    for (const [type, ...v] of await lancer(LIRE_SCHEMA)) {
      if (type === 'M') s.mode = v[0];
      const t = type === 'C' || type === 'R' ? (s.tables[v[0]] ??= { colonnes: {}, liens: [] }) : null;
      if (type === 'C') t.colonnes[v[1]] = { type: v[2], requise: v[3] === 'true', calculee: v[4] === 'true' };
      if (type === 'R') t.liens.push({ colonne: v[1], vers: v[2] });
    }
    return (schemaLu = s);
  };

  const base = {
    reference,
    schema,
    telecharger: stockage.telecharger,

    /** Toute l'organisation, vue au même instant. */
    async extraire(titulaire) {
      exigerUuid(titulaire, 'titulaire');
      const s = await schema();
      const requetes = [];
      for (const t of TABLES) {
        const { requis, facultatifs } = liensBornes(t, s);
        const de = `from ${nomSql(t.nom)} t where ${rattachement(t.par, titulaire)}`;
        const ex = t.exclure ? `t.${nomSql(t.exclure.colonne)} in (${t.exclure.valeurs.map(apos).join(', ')})` : null;
        const dans = requis.map((l) => `t.${nomSql(l.colonne)} in ${ensemble(l.ensemble, titulaire)}`).join(' and ') || 'true';
        const garde = `${ex ? ` and not (${ex})` : ''}`;
        requetes.push(`select concat_ws(E'\\t', 'L', '${t.nom}', ${cleSql(t)}, ${projection(t, s, titulaire)}) ${de} and (${dans})${garde} order by ${t.cle.map((c) => `t.${nomSql(c)}`).join(', ')};`);
        requetes.push(`select concat_ws(E'\\t', 'E', '${t.nom}', count(*)) ${de} and not (${dans})${garde};`);
        if (ex) requetes.push(`select concat_ws(E'\\t', 'A', '${t.nom}', count(*)) ${de} and (${ex});`);
        for (const l of facultatifs) {
          requetes.push(`select concat_ws(E'\\t', 'N', '${t.nom}', '${l.colonne}', count(*)) ${de} and (${dans})${garde} and t.${nomSql(l.colonne)} not in ${ensemble(l.ensemble, titulaire)};`);
        }
      }
      for (const t of NON_REPRISES) {
        if (t.par && s.tables[t.nom]) requetes.push(`select concat_ws(E'\\t', 'Z', '${t.nom}', count(*)) from ${nomSql(t.nom)} t where ${rattachement(t.par, titulaire)};`);
      }
      requetes.push(`select concat_ws(E'\\t', 'F', to_jsonb(o.name)::text, coalesce(o.metadata ->> 'size', '-1'), to_jsonb(coalesce(o.metadata ->> 'mimetype', 'application/octet-stream'))::text)
        from storage.objects o where o.bucket_id = '${COMPARTIMENT}' and starts_with(o.name, '${titulaire}/') order by o.name;`);

      const r = { tables: new Map(TABLES.map((t) => [t.nom, []])), fichiers: [], ecartees: {}, enCours: {}, videes: {}, nonReprises: {} };
      for (const [type, a, b, c] of await lancer(lecture(requetes.join('\n')))) {
        if (type === 'L') r.tables.get(a).push([b, c]);
        else if (type === 'F') r.fichiers.push({ chemin: JSON.parse(a), octets: Number(b), type: JSON.parse(c) });
        else if (type === 'N') { if (Number(c)) r.videes[`${a}.${b}`] = Number(c); }
        else if (Number(b)) ({ E: r.ecartees, A: r.enCours, Z: r.nonReprises })[type][a] = Number(b);
      }
      return r;
    },

    /** Lignes déjà présentes pour ces clés, où qu'elles soient rattachées. */
    async lignesParCle(titulaire, cles) {
      const s = await schema();
      const requetes = [...cles].filter(([, c]) => c.length).map(([nom, c]) => {
        const t = TABLES.find((x) => x.nom === nom);
        return `select concat_ws(E'\\t', 'L', '${nom}', ${cleSql(t)}, ${projection(t, s, titulaire)}) from ${nomSql(nom)} t
          where ${cleSql(t)} in (select jsonb_array_elements_text(${litteral(JSON.stringify(c))}::jsonb));`;
      });
      const r = new Map(TABLES.map((t) => [t.nom, new Map()]));
      for (const [, nom, cle, texte] of await lancer(lecture(requetes.join('\n')))) r.get(nom).set(cle, texte);
      return r;
    },

    /** Identifiants des comptes qui utilisent déjà ces adresses. */
    async comptesParEmail(emails) {
      const l = await lancer(lecture(`select u.id::text || E'\\t' from auth.users u
        where lower(u.email) in (select lower(e) from jsonb_array_elements_text(${litteral(JSON.stringify(emails))}::jsonb) e);`));
      return l.map(([id]) => id);
    },
  };
  if (!peutEcrire) return base;

  // Déclencheurs métier suspendus dans la transaction : ni e-mail, ni travail d'analyse, ni date réécrite.
  // Les contraintes et clés étrangères restent actives. En cas d'erreur, tout est annulé, réglage compris.
  const sansDeclencheurs = (noms, corps) => ecriture([
    ...noms.map((n) => `alter table ${nomSql(n)} disable trigger user;`), ...corps, ...noms.map((n) => `alter table ${nomSql(n)} enable trigger user;`),
  ].join('\n'));

  return {
    ...base,
    deposer: stockage.deposer,
    retirer: stockage.retirer,

    /** Tout ou rien. `lots` : Map table → lignes [cle, texte], dans l'ordre de TABLES. */
    async inserer(lots) {
      const s = await schema();
      const corps = [];
      const noms = [];
      for (const t of TABLES) {
        const lignes = lots.get(t.nom) ?? [];
        if (!lignes.length) continue;
        noms.push(t.nom);
        const cols = colonnesReprises(t, s);
        const fixes = t.nom === 'auth.users' ? fixesCompte(s) : {};
        const cible = [...cols, ...Object.keys(fixes)].map(nomSql).join(', ');
        const valeurs = [...cols.map((c) => `r.${nomSql(c)}`), ...Object.values(fixes)].join(', ');
        for (let i = 0; i < lignes.length; i += LOT_INSERTION) {
          const json = `${litteral(`[${lignes.slice(i, i + LOT_INSERTION).map(([, x]) => x).join(',')}]`)}::jsonb`;
          corps.push(`insert into ${nomSql(t.nom)} (${cible}) select ${valeurs} from jsonb_populate_recordset(null::${nomSql(t.nom)}, ${json}) r;`);
          if (t.nom === 'auth.users' && s.tables['auth.identities']) {
            corps.push(`insert into "auth"."identities" (provider_id, user_id, identity_data, provider, created_at, updated_at)
              select r.id::text, r.id, jsonb_build_object('sub', r.id::text, 'email', r.email, 'email_verified', r.email_confirmed_at is not null, 'phone_verified', false), 'email', r.created_at, now()
                from jsonb_populate_recordset(null::"auth"."users", ${json}) r;`);
          }
        }
      }
      if (noms.length) await lancer(sansDeclencheurs(noms, corps));
    },

    /** Retire ces lignes, enfants d'abord. Refuse (CD001) si une ligne étrangère au lot en dépend encore. */
    async supprimer(lots) {
      const corps = [];
      const noms = [];
      for (const t of [...TABLES].reverse()) {
        const cles = lots.get(t.nom) ?? [];
        if (!cles.length) continue;
        noms.push(t.nom);
        const cibles = `${cleSql(t)} in (select jsonb_array_elements_text(${litteral(JSON.stringify(cles))}::jsonb))`;
        corps.push(`do $verif$
declare r record; n bigint;
begin
  for r in select c.conrelid::regclass::text as enfant, a.attname as colonne, b.attname as cible
      from pg_constraint c join pg_class k on k.oid = c.conrelid join pg_namespace s on s.oid = k.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
     where c.contype = 'f' and cardinality(c.conkey) = 1 and c.confrelid = '${t.nom}'::regclass and s.nspname <> 'auth'
  loop
    execute format('select count(*) from %s e where e.%I in (select t.%I from ${nomSql(t.nom)} t where %s)', r.enfant, r.colonne, r.cible, ${litteral(cibles)}) into n;
    if n > 0 then raise exception 'DONNEES_AJOUTEES' using errcode = 'CD001'; end if;
  end loop;
end $verif$;`, `delete from ${nomSql(t.nom)} t where ${cibles};`);
      }
      if (noms.length) await lancer(sansDeclencheurs(noms, corps));
    },
  };
}

// Valeurs exigées par le service d'authentification pour un compte créé sans mot de passe :
// ces colonnes de jeton sont lues comme du texte non nul (supabase/auth, internal/models/user.go).
function fixesCompte(schema) {
  const vides = ['confirmation_token', 'recovery_token', 'email_change', 'email_change_token_current', 'email_change_token_new', 'phone_change', 'phone_change_token', 'reauthentication_token'];
  const f = { instance_id: `'00000000-0000-0000-0000-000000000000'::uuid`, updated_at: 'now()', ...Object.fromEntries(vides.map((c) => [c, "''"])) };
  const cols = schema.tables['auth.users'].colonnes;
  return Object.fromEntries(Object.entries(f).filter(([c]) => cols[c] && !cols[c].calculee));
}

const CAUSES = {
  '42P01': 'table absente : appliquer les mêmes migrations sur les deux instances',
  42501: 'droits insuffisants : se connecter en propriétaire de la base (voir README)',
  23505: 'une valeur unique existe déjà sur la cible',
  23503: 'une donnée référencée manque sur la cible',
  CD001: 'des données créées depuis dépendent des lignes importées',
};

/** Exécute un script avec psql. Les secrets passent par l'environnement, jamais par la ligne de commande. */
export function executeurPsql({ url, commande }) {
  const env = { ...process.env };
  for (const cle of Object.keys(env)) if (cle.startsWith('CLAIRDOSSIER_') || cle.startsWith('PG')) delete env[cle];
  let [programme, ...args] = commande ?? ['psql'];
  if (url) {
    const u = new URL(url);
    Object.assign(env, {
      PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password),
      PGDATABASE: decodeURIComponent(u.pathname.slice(1)) || 'postgres', PGSSLMODE: u.searchParams.get('sslmode') ?? 'require',
    });
    if (u.searchParams.get('sslrootcert')) env.PGSSLROOTCERT = u.searchParams.get('sslrootcert');
  }
  args = [...args, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate'];

  return (sql) => new Promise((resoudre, rejeter) => {
    const p = spawn(programme, args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
    const lignes = [];
    let reste = '';
    let erreur = '';
    p.stdout.setEncoding('utf8').on('data', (d) => {
      const morceaux = (reste + d).split('\n');
      reste = morceaux.pop();
      for (const m of morceaux) lignes.push(m);
    });
    p.stderr.setEncoding('utf8').on('data', (d) => { erreur = (erreur + d).slice(-4000); });
    p.on('error', () => rejeter(new ErreurMigration(`programme introuvable ou non exécutable : ${programme}`)));
    p.on('close', (code) => {
      if (code === 0) return resoudre(reste ? [...lignes, reste] : lignes);
      // Jamais le message d'origine : il peut citer une valeur.
      const etat = /:\s+([0-9A-Z]{5})\s*$/m.exec(erreur)?.[1]; // VERBOSITY=sqlstate ; le mot « ERROR » dépend de la langue du serveur
      rejeter(new ErreurMigration(etat ? `base : ${CAUSES[etat] ?? 'instruction refusée'} (SQLSTATE ${etat})` : `connexion à la base impossible (psql, code ${code})`));
    });
    p.stdin.on('error', () => {}); // fermeture anticipée : le code de sortie fait foi
    p.stdin.end(sql);
  });
}

/** Pièces du compartiment privé, par @supabase/supabase-js. */
export async function creerStockage(url, cleService) {
  const { createClient } = await import('@supabase/supabase-js');
  const f = createClient(url, cleService, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(COMPARTIMENT);
  const echec = (geste, e) => new ErreurMigration(`stockage : ${geste} refusé (code ${e.statusCode ?? e.status ?? 'réseau'})`);
  return {
    async telecharger(chemin) {
      const { data, error } = await f.download(chemin);
      if (error) {
        if (String(error.statusCode ?? error.status) === '404') return null;
        throw echec('téléchargement', error);
      }
      return Buffer.from(await data.arrayBuffer());
    },
    async deposer(chemin, octets, type) {
      const { error } = await f.upload(chemin, octets, { contentType: type, upsert: false });
      if (error) throw echec('dépôt', error);
    },
    async retirer(chemins) {
      const { error } = await f.remove(chemins);
      if (error) throw echec('retrait', error);
    },
  };
}
