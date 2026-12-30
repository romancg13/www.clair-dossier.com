// Transfert d'une organisation vers une instance sur site (deploy/sur-site/migration).
// Deux instances simulées en mémoire, données fictives. Les mêmes scénarios se rejouent contre le vrai
// SQL et les vraies migrations si PGlite est disponible (dépendance volontairement non déclarée) :
//   PGLITE_MODULE=/chemin/@electric-sql/pglite/dist/index.js node --import tsx --test tests/migration-organisation.test.ts
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { creerInstance, ErreurMigration, executeurPsql, liensBornes } from '../deploy/sur-site/migration/instance.mjs';
import { annuler, comparer, exporter, importer, simuler, verifier } from '../deploy/sur-site/migration/lot.mjs';
import { controlerCible, controlerSource } from '../deploy/sur-site/migration/migrer.mjs';
import { COPIES_RESIDUELLES, ENSEMBLES, LIENS_BORNES, NON_REPRISES, TABLES, tablesInconnues } from '../deploy/sur-site/migration/perimetre.mjs';

type Rangee = Record<string, unknown>;
type Base = Record<string, Rangee[]>;
type Pieces = Map<string, Buffer>;
type Monde = {
  instance: any; pieces: Pieces;
  lire(table: string): Promise<Rangee[]>;
  poser(table: string, r: Rangee): Promise<void>;
  changer(table: string, id: string, r: Rangee): Promise<void>;
  /** Fait échouer le n-ième dépôt, ou l'insertion des lignes. */
  panne: { depot: number; insertion: boolean };
};
type Fabrique = (reference: string, mode: 'heberge' | 'sur_site', base: Base, pieces: Pieces) => Promise<Monde>;

const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url).pathname;
const sqlMigrations = () => readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(MIGRATIONS, f), 'utf8'));

// ── Données fictives ─────────────────────────────────────────────────────────
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [T, C, AUTRE, EDITEUR] = [u(1), u(2), u(3), u(4)];
const [D1, D2] = [u(11), u(12)];
const LE = '2026-03-01T08:09:10.123456+00:00';
const SRC = 'abcdefghijklmnopqrst';
const DST = 'dossiers.exemple.test';
const PHRASE = 'phrase fictive de test, longue';
const SECRETS = ['Litige Fictif', 'contrat-fictif', 'Camille Exemple', '@exemple.test', 'corps fictif'];

const compte = (id: string, email: string) => ({ id, aud: 'authenticated', role: 'authenticated', email, email_confirmed_at: LE, raw_app_meta_data: { provider: 'email' }, raw_user_meta_data: {}, created_at: LE });
const daté = { created_at: LE, updated_at: LE };
const chemin = (nom: string) => `${T}/${D1}/${nom}`;
const travail = (n: number, status: string, last_error: string | null) => ({ id: u(n), dossier_id: D1, user_id: T, kind: 'extract', document_id: u(20 + (n % 2)), status, last_error, created_at: LE });
function semence(): { base: Base; pieces: Pieces } {
  const base: Base = {
    'auth.users': [compte(T, 'titulaire@exemple.test'), compte(C, 'camille@exemple.test'), compte(AUTRE, 'autre@exemple.test'), compte(EDITEUR, 'editeur@exemple.test')],
    'public.profiles': [{ id: T, full_name: 'Titulaire Exemple', phone: '0100000001', ...daté }, { id: C, full_name: 'Camille Exemple', phone: '0100000002', ...daté }, { id: AUTRE, full_name: 'Autre', phone: null, ...daté }],
    'public.organisations': [{ id: u(5), titulaire_id: T, nom: 'Cabinet Exemple', created_at: LE }],
    'public.organisation_membres': [{ id: u(6), organisation_id: u(5), email: 'camille@exemple.test', user_id: C, role: 'membre', statut: 'actif', invite_at: LE }],
    'public.equipes': [{ id: u(7), organisation_id: u(5), nom: 'Équipe', priorite: 1, created_at: LE }],
    'public.equipe_membres': [{ equipe_id: u(7), membre_id: u(6) }],
    'public.subscriptions': [{ id: u(8), user_id: T, status: 'active', created_at: LE }],
    'public.dossiers': [
      { id: D1, user_id: T, typology: 'pme', title: 'Litige Fictif', status: 'complete', submitted_at: LE, created_by: C, taken_by: EDITEUR, created_at: LE, updated_at: LE },
      { id: D2, user_id: AUTRE, typology: 'pme', title: 'Dossier d’une autre organisation', status: 'brouillon', submitted_at: null, created_by: AUTRE, taken_by: null, created_at: LE, updated_at: LE },
    ],
    'public.dossier_documents': [
      { id: u(20), dossier_id: D1, user_id: T, file_path: chemin('1-contrat-fictif.pdf'), file_name: 'contrat-fictif.pdf', created_at: LE },
      { id: u(21), dossier_id: D1, user_id: T, file_path: chemin('2-contrat-fictif.pdf'), file_name: 'annexe\t"é".pdf', created_at: LE },
      { id: u(22), dossier_id: D2, user_id: AUTRE, file_path: `${AUTRE}/${D2}/3.pdf`, file_name: '3.pdf', created_at: LE },
    ],
    'public.dossier_deadlines': [{ id: u(39), dossier_id: D1, user_id: T, title: 'Audience', due_date: '2026-04-01', due_time: '09:30:00', created_at: LE, updated_at: LE }],
    'public.piece_textes': [{ document_id: u(20), dossier_id: D1, page: 1, texte: 'corps fictif', recherche: "'corp':1 'fictif':2", enregistre_at: LE }],
    'public.assistant_pots': [{ month: '2026-03', user_id: T, reserved_micro: 0, spent_micro: 9007199254740993n.toString(), updated_at: LE }],
    'public.dossier_droits': [{ id: u(23), dossier_id: D1, equipe_id: u(7), droits: ['consulter', 'ajouter'], accorde_par: T, accorde_at: LE }],
    'public.dossier_submissions': [{ id: u(24), user_id: T, dossier_id: D1, submitted_at: LE }, { id: u(25), user_id: T, dossier_id: null, submitted_at: LE }],
    'public.ai_account_settings': [{ user_id: T, enabled_at: LE, terms_version: 'v1', accepted_at: LE }],
    'public.ai_jobs': [travail(30, 'done', null), travail(31, 'failed', 'BUDGET: plafond du mois'), travail(32, 'queued', null)],
    'public.ai_extractions': [{ id: u(33), dossier_id: D1, user_id: T, document_id: u(20), status: 'ok', data: { texte: 'corps fictif', montant: 12.5 }, lieu_traitement: null, created_at: LE }],
    'public.ai_usage_ledger': [{ id: u(34), user_id: T, dossier_id: D1, kind: 'lecture', pages: 3, created_at: LE }],
    'public.assistant_turns': [
      { id: u(35), user_id: C, dossier_id: D1, author: 'vous', body: 'corps fictif', created_at: LE },
      { id: u(36), user_id: EDITEUR, dossier_id: D1, author: 'vous', body: 'corps fictif', created_at: LE },
    ],
    'public.mail_connections': [{ id: u(37), user_id: T, provider: 'gmail', address: 'boite@exemple.test', status: 'connected', sync_cursor: '42', created_at: LE }],
    'public.journal_acces': [1, 2].map((rang) => ({ titulaire_id: T, rang, at: LE, acteur_type: 'systeme', action: 'consultation', ressource_type: 'dossier', ressource_id: D1, resultat: 'accorde', empreinte_precedente: `e${rang - 1}`, empreinte: `e${rang}` })),
    'public.admin_notes': [{ id: u(38), target_user_id: T, dossier_id: D1, author_id: EDITEUR, body: 'corps fictif', created_at: LE }],
  };
  const pieces: Pieces = new Map([1, 2].map((n) => [chemin(`${n}-contrat-fictif.pdf`), Buffer.from(`%PDF fictif ${n} corps fictif`)]));
  pieces.set(`${AUTRE}/${D2}/3.pdf`, Buffer.from('autre organisation'));
  return { base, pieces };
}

const stockageMemoire = (pieces: Pieces, panne: Monde['panne']) => ({
  telecharger: async (c: string) => pieces.get(c) ?? null,
  deposer: async (c: string, octets: Buffer) => {
    if (--panne.depot === 0) throw new Error('coupure simulée');
    assert.ok(!pieces.has(c), 'un dépôt n’écrase jamais');
    pieces.set(c, octets);
  },
  retirer: async (cs: string[]) => { for (const c of cs) pieces.delete(c); },
});

// ── Instance en mémoire ──────────────────────────────────────────────────────
const lien = (colonne: string, vers = 'auth.users') => ({ colonne, vers });
const LIENS: Record<string, { colonne: string; vers: string }[]> = {
  'public.dossiers': [lien('user_id'), lien('created_by'), lien('taken_by')],
  'public.dossier_submissions': [lien('user_id'), lien('dossier_id', 'public.dossiers')],
  'public.assistant_turns': [lien('user_id'), lien('dossier_id', 'public.dossiers')],
};
const memoire: Fabrique = async (reference, mode, base, pieces) => {
  const b: Base = Object.fromEntries([...TABLES, ...NON_REPRISES].map((t) => [t.nom, structuredClone(base[t.nom] ?? [])]));
  const panne = { depot: 0, insertion: false };
  const modele = semence().base;
  const schema = {
    mode,
    tables: Object.fromEntries([...TABLES, ...NON_REPRISES].map((t: Rangee & { nom: string }) => {
      const noms = new Set([...((t.cle as string[]) ?? []), ...((t.colonnes as string[]) ?? []), ...(modele[t.nom] ?? []).flatMap(Object.keys)]);
      const requises = t.nom === 'public.assistant_turns' ? ['user_id'] : [];
      return [t.nom, { colonnes: Object.fromEntries([...noms].map((c) => [c, { type: 'text', requise: requises.includes(c), calculee: false }])), liens: LIENS[t.nom] ?? [] }];
    })),
  };
  const ensemble = (nom: string, tit: string): Set<unknown> => {
    if (nom === 'titulaire') return new Set([tit]);
    if (nom === 'comptes') return new Set([tit, ...ensemble('membres', tit)]);
    const e = (ENSEMBLES as Record<string, { table: string; colonne: string; par: string[] }>)[nom];
    const parent = ensemble(e.par[1], tit);
    return new Set(b[e.table].filter((r) => parent.has(r[e.par[0]])).map((r) => r[e.colonne]).filter(Boolean));
  };
  const ligne = (t: any, r: Rangee, tit: string): [string, string] => {
    const v: Rangee = Object.fromEntries(Object.keys(schema.tables[t.nom].colonnes).sort().map((c) => [c, r[c] ?? null]));
    for (const l of liensBornes(t, schema).facultatifs) if (!ensemble(l.ensemble, tit).has(v[l.colonne])) v[l.colonne] = null;
    if (r.id !== tit) for (const c of t.masquer ?? []) if (c in v) v[c] = null;
    Object.assign(v, Object.fromEntries(Object.entries(t.constantes ?? {}).filter(([c]) => c in v)));
    const p = t.prefixer;
    if (p && String(v[p.colonne] ?? '').startsWith(p.debut)) v[p.colonne] = p.prefixe + v[p.colonne];
    return [JSON.stringify(t.cle.map((c: string) => r[c])), JSON.stringify(v)];
  };
  const dans = (t: { par?: string[][] }, r: Rangee, tit: string) => t.par?.some(([c, e]) => ensemble(e, tit).has(r[c])) ?? false;
  const instance = {
    reference, schema: async () => schema, ...stockageMemoire(pieces, panne),
    async extraire(tit: string) {
      const x = { tables: new Map(), fichiers: [...pieces].filter(([c]) => c.startsWith(`${tit}/`)).map(([c, o]) => ({ chemin: c, octets: o.length, type: 'application/pdf' })), ecartees: {} as Record<string, number>, enCours: {} as Record<string, number>, videes: {} as Record<string, number>, nonReprises: {} as Record<string, number> };
      for (const t of TABLES) {
        const { requis, facultatifs } = liensBornes(t, schema);
        let l = b[t.nom].filter((r) => dans(t, r, tit));
        const compter = (o: Record<string, number>, cle: string, n: number) => { if (n) o[cle] = n; };
        if (t.exclure) {
          const reste = l.filter((r) => !t.exclure.valeurs.includes(String(r[t.exclure.colonne])));
          compter(x.enCours, t.nom, l.length - reste.length);
          l = reste;
        }
        const gardees = l.filter((r) => requis.every((k: { ensemble: string; colonne: string }) => ensemble(k.ensemble, tit).has(r[k.colonne])));
        compter(x.ecartees, t.nom, l.length - gardees.length);
        for (const k of facultatifs) compter(x.videes, `${t.nom}.${k.colonne}`, gardees.filter((r) => r[k.colonne] && !ensemble(k.ensemble, tit).has(r[k.colonne])).length);
        x.tables.set(t.nom, gardees.map((r) => ligne(t, r, tit)));
      }
      for (const t of NON_REPRISES) { const n = b[t.nom].filter((r) => dans(t, r, tit)).length; if (n) x.nonReprises[t.nom] = n; }
      return x;
    },
    lignesParCle: async (tit: string, cles: Map<string, string[]>) => new Map(TABLES.map((t) => [t.nom, new Map(b[t.nom].map((r) => ligne(t, r, tit)).filter(([c]) => cles.get(t.nom)?.includes(c)))])),
    comptesParEmail: async (emails: string[]) => b['auth.users'].filter((r) => emails.includes(r.email as string)).map((r) => r.id),
    async inserer(lots: Map<string, [string, string][]>) {
      if (panne.insertion) throw new Error('coupure simulée');
      for (const [nom, lignes] of lots) b[nom].push(...lignes.map(([, x]) => JSON.parse(x)));
    },
    async supprimer(lots: Map<string, string[]>) {
      for (const t of TABLES) b[t.nom] = b[t.nom].filter((r) => !lots.get(t.nom)?.includes(JSON.stringify(t.cle.map((c) => r[c]))));
    },
  };
  if (mode === 'heberge') for (const g of ['deposer', 'retirer', 'inserer', 'supprimer'] as const) delete (instance as Rangee)[g];
  return {
    instance, pieces, panne,
    lire: async (t) => structuredClone(b[t]),
    poser: async (t, r) => { b[t].push(r); },
    changer: async (t, id, r) => { Object.assign(b[t].find((x) => x.id === id)!, r); },
  };
};

// ── Instance PostgreSQL embarquée : vrai SQL, vraies migrations ──────────────
const fabriques: [string, Fabrique][] = [['mémoire', memoire]];
if (process.env.PGLITE_MODULE) {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
  const bouchons = /const STUBS = `([\s\S]*?)`;/.exec(readFileSync(new URL('./sql/migrations.pglite.mjs', import.meta.url), 'utf8'))![1];
  const vide = new PGlite();
  await vide.exec(bouchons);
  await vide.exec(`alter table auth.users add column if not exists aud text, add column if not exists role text, add column if not exists raw_app_meta_data jsonb,
    add column if not exists banned_until timestamptz, add column if not exists is_sso_user boolean not null default false, add column if not exists is_anonymous boolean not null default false,
    add column if not exists confirmation_token text, add column if not exists updated_at timestamptz;
    create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), provider_id text not null, user_id uuid not null references auth.users (id) on delete cascade,
      identity_data jsonb not null, provider text not null, created_at timestamptz, updated_at timestamptz, unique (provider_id, provider));
    alter table storage.objects add column if not exists metadata jsonb;`);
  for (const sql of sqlMigrations()) await vide.exec(sql.replace(/create extension if not exists pg_net;/gi, ''));
  const image = await vide.dumpDataDir('none');
  after(() => vide.close());

  fabriques.push(['PostgreSQL', async (reference, mode, base, pieces) => {
    const db = new PGlite({ loadDataDir: image });
    after(() => db.close());
    const panne = { depot: 0, insertion: false };
    const s = stockageMemoire(pieces, panne);
    const objet = (c: string, o: Buffer) => db.query('insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)', ['documents', c, { size: o.length, mimetype: 'application/pdf' }]);
    const poser = async (table: string, r: Rangee) => {
      const cols = Object.keys(r).join(', ');
      await db.exec(`alter table ${table} disable trigger user`);
      await db.query(`insert into ${table} (${cols}) select ${cols} from jsonb_populate_record(null::${table}, $1)`, [r]);
      await db.exec(`alter table ${table} enable trigger user`);
    };
    for (const t of [...TABLES, ...NON_REPRISES]) for (const r of base[t.nom] ?? []) await poser(t.nom, r);
    for (const [c, o] of pieces) await objet(c, o);
    await db.exec(`update public.installation set mode = '${mode}'`);
    const executer = async (sql: string) => {
      try {
        if (panne.insertion && /^insert into/m.test(sql)) throw new Error('coupure simulée');
        return (await db.exec(sql)).flatMap((r: any) => r.rows.map((x: Rangee) => String(Object.values(x)[0])));
      } catch (e) {
        await db.exec('rollback');
        throw e;
      } finally {
        await db.exec('reset all'); // psql ouvre une session par script ; ici la session est commune
      }
    };
    const stockage = {
      ...s,
      deposer: async (c: string, o: Buffer) => { await s.deposer(c, o); await objet(c, o); },
      retirer: async (cs: string[]) => { await s.retirer(cs); await db.query('delete from storage.objects where name = any($1)', [cs]); },
    };
    return {
      instance: creerInstance({ reference, executer, stockage, ecriture: mode === 'sur_site' }), pieces, panne, poser,
      lire: async (t) => { await db.exec(`reset all; set timezone = 'UTC'`); return (await db.query(`select to_jsonb(t) as r from ${t} t order by to_jsonb(t)::text`)).rows.map((x: Rangee) => x.r); },
      changer: async (t, id, r) => { await db.exec('reset all'); for (const [c, v] of Object.entries(r)) await db.query(`update ${t} set ${c} = $1 where id = $2`, [v, id]); },
    };
  }]);
}

// ── Scénarios ────────────────────────────────────────────────────────────────
const racine = mkdtempSync(join(tmpdir(), 'cd-migration-'));
after(() => rmSync(racine, { recursive: true, force: true }));
let n = 0;
const nouveauDossier = () => join(racine, String(++n));
const refus = (motif: RegExp) => (e: Error) => e instanceof ErreurMigration && motif.test(e.message) && !SECRETS.some((s) => e.message.includes(s));

for (const [nom, creer] of fabriques) {
  const source = () => { const s = semence(); return creer(SRC, 'heberge', s.base, s.pieces); };
  const cible = (base: Base = {}, pieces: Pieces = new Map()) => creer(DST, 'sur_site', base, pieces);
  const exporte = async (s: Monde) => {
    const dossier = nouveauDossier();
    await exporter({ source: s.instance, titulaire: T, dossier, phrase: PHRASE, confirmation: `exporter ${SRC}` });
    return dossier;
  };
  const importe = (c: Monde, dossier: string) => importer({ cible: c.instance, dossier, phrase: PHRASE, confirmation: `importer ${DST}` });
  const annule = (c: Monde, dossier: string) => annuler({ cible: c.instance, dossier, phrase: PHRASE, confirmation: `annuler ${DST}` });

  describe(`migration d’une organisation (${nom})`, () => {
    test('simuler : relevé complet, sans contenu, et rien n’est écrit', async () => {
      const s = await source();
      const avant = await s.lire('public.dossiers');
      s.pieces.delete(chemin('2-contrat-fictif.pdf'));
      const r = await simuler({ source: s.instance, titulaire: T });
      assert.equal(r.lignes['public.dossiers'], 1);
      assert.equal(r.lignes['public.dossier_documents'], 2);
      assert.equal(r.lignes['public.dossier_submissions'], 2, 'le quota consommé par un dossier effacé suit');
      assert.deepEqual(r.collaborateurs, [C]);
      assert.deepEqual(r.travauxEnCours, { 'public.ai_jobs': 1 });
      assert.deepEqual(r.lignesEcartees, { 'public.assistant_turns': 1 });
      assert.equal(r.referencesVidees['public.dossiers.taken_by'], 1);
      assert.equal(r.nonReprises.find((t) => t.table === 'public.admin_notes')?.lignes, 1);
      if (nom === 'mémoire') assert.deepEqual(r.piecesManquantes, [u(21)]);
      assert.equal(r.conflits, null);
      assert.deepEqual(r.tablesInconnues, []);
      for (const x of SECRETS) assert.ok(!JSON.stringify(r).includes(x), `« ${x} » ne doit pas sortir`);
      assert.deepEqual(await s.lire('public.dossiers'), avant);
      for (const g of ['deposer', 'retirer', 'inserer', 'supprimer']) assert.equal(s.instance[g], undefined, `la source n’a pas de méthode ${g}`);
    });

    test('exporter, vérifier, importer, comparer : identifiants, dates, historiques et quotas conservés', async () => {
      const [s, c] = [await source(), await cible()];
      const dossier = await exporte(s);
      for (const f of readdirSync(dossier, { recursive: true, withFileTypes: true })) {
        if (!f.isFile()) continue;
        const contenu = readFileSync(join(f.parentPath, f.name), 'latin1');
        for (const x of ['Litige', 'contrat-fictif', 'Camille', 'corps fictif']) assert.ok(!contenu.includes(x), `${f.name} est chiffré ou sans contenu`);
      }
      assert.deepEqual(verifier({ dossier, phrase: PHRASE }).defauts, []);
      const r = await importe(c, dossier);
      assert.equal(r.piecesDeposees, 2);

      const [d] = await c.lire('public.dossiers');
      assert.equal((await c.lire('public.dossiers')).length, 1, 'l’autre organisation ne suit pas');
      assert.deepEqual([d.id, d.user_id, d.created_by, d.created_at, d.submitted_at, d.taken_by], [D1, T, C, LE, LE, null]);
      assert.equal((await c.lire('public.dossier_submissions')).length, 2);
      assert.equal((await c.lire('public.ai_account_settings'))[0].enabled_at, LE, 'l’ancien accord reste un fait daté, ni effacé ni recréé');
      assert.deepEqual((await c.lire('public.ai_extractions'))[0].lieu_traitement, null, 'un résultat antérieur n’est pas présenté comme local');
      assert.deepEqual((await c.lire('public.journal_acces')).map((j) => j.empreinte).sort(), ['e1', 'e2']);
      // Rien ne redémarre : aucun travail ouvert, aucun motif repris par la tâche quotidienne, boîte débranchée.
      const travaux = await c.lire('public.ai_jobs');
      assert.equal(travaux.length, 2);
      assert.ok(travaux.every((j) => ['done', 'failed'].includes(j.status as string) && !String(j.last_error ?? '').startsWith('BUDGET:')));
      assert.equal((await c.lire('public.mail_connections'))[0].status, 'revoked');
      if (nom === 'PostgreSQL') {
        assert.equal((await c.lire('net.calls')).length, 0, 'aucun appel sortant');
        assert.equal((await c.lire('auth.identities')).length, 2);
        assert.equal((await c.lire('auth.users'))[0].confirmation_token, '');
        assert.ok((await c.lire('pg_trigger')).every((t) => t.tgenabled === 'O'), 'les gardes de la base sont toutes rétablies');
      }
      const profil = (await c.lire('public.profiles')).find((p) => p.id === C)!;
      assert.deepEqual([profil.full_name, profil.phone], ['Camille Exemple', null], 'coordonnées personnelles du collaborateur non reprises');

      const x = await comparer({ source: s.instance, cible: c.instance, titulaire: T });
      assert.equal(x.conforme, true, JSON.stringify(x.tables));
      assert.deepEqual(await importe(c, dossier), { ...r, lignesAjoutees: 0, lignesDejaPresentes: r.lignesAjoutees, piecesDeposees: 0, piecesDejaPresentes: 2 }, 'rejouable sans effet');
      await s.changer('public.dossiers', D1, { title: 'Titre changé à la source' });
      assert.equal((await comparer({ source: s.instance, cible: c.instance, titulaire: T })).conforme, false);
    });

    test('interruption pendant les pièces, puis pendant les lignes : reprise sans doublon', async () => {
      const [s, c] = [await source(), await cible()];
      const dossier = await exporte(s);
      c.panne.depot = 2;
      await assert.rejects(importe(c, dossier), /coupure simulée/);
      assert.equal(c.pieces.size, 1);
      assert.equal((await c.lire('public.dossiers')).length, 0);
      c.panne.depot = 0;
      c.panne.insertion = true;
      await assert.rejects(importe(c, dossier), /coupure simulée/);
      assert.equal((await c.lire('auth.users')).length, 0, 'aucune ligne isolée');
      c.panne.insertion = false;
      assert.equal((await importe(c, dossier)).piecesDejaPresentes, 2);
      assert.equal((await comparer({ source: s.instance, cible: c.instance, titulaire: T })).conforme, true);
      await annule(c, dossier);
      assert.equal(c.pieces.size, 0, 'les pièces déposées avant la coupure sont aussi retirées');
    });

    test('export altéré, tronqué ou mauvaise phrase : refus avant toute écriture', async () => {
      const [s, c] = [await source(), await cible()];
      const dossier = await exporte(s);
      assert.throws(() => verifier({ dossier, phrase: `${PHRASE}!` }), refus(/altéré, ou phrase/));
      const piece = join(dossier, 'fichiers/000001.bin.chiffre');
      const octets = readFileSync(piece);
      octets[octets.length - 1] ^= 1;
      writeFileSync(piece, octets);
      assert.deepEqual(verifier({ dossier, phrase: PHRASE }).defauts, ['pièce n° 1']);
      await assert.rejects(importe(c, dossier), refus(/altéré ou incomplet : pièce n° 1/));
      const table = join(dossier, 'tables/public.dossiers.ndjson.chiffre');
      rmSync(table);
      assert.ok(verifier({ dossier, phrase: PHRASE }).defauts.includes('table public.dossiers'));
      const m = JSON.parse(readFileSync(join(dossier, 'manifeste.json'), 'utf8'));
      writeFileSync(join(dossier, 'manifeste.json'), JSON.stringify({ ...m, source: 'autre' }));
      assert.throws(() => verifier({ dossier, phrase: PHRASE }), refus(/manifeste altéré/));
      assert.equal(c.pieces.size, 0);
      assert.equal((await c.lire('auth.users')).length, 0);
    });

    test('conflit d’identifiant, d’adresse ou de pièce : rien n’est écrasé', async () => {
      const s = await source();
      const dossier = await exporte(s);
      const occupee = await cible({ 'auth.users': [compte(T, 'titulaire@exemple.test')], 'public.dossiers': [{ ...semence().base['public.dossiers'][0], created_by: T, taken_by: null, title: 'Créé sur site' }] });
      await assert.rejects(importe(occupee, dossier), refus(/conflits, rien n’a été écrit : public\.dossiers \(1\)/));
      assert.equal((await occupee.lire('public.dossiers'))[0].title, 'Créé sur site');
      assert.equal(occupee.pieces.size, 0);

      const memeAdresse = await cible({ 'auth.users': [compte(u(99), 'titulaire@exemple.test')] });
      await assert.rejects(importe(memeAdresse, dossier), refus(/adresse e-mail déjà utilisée/));
      const r = await simuler({ source: s.instance, cible: memeAdresse.instance, titulaire: T });
      assert.equal(Object.values(r.conflits!).reduce((a: number, b) => a + Number(b), 0), 1);

      const autrePiece = await cible({}, new Map([[chemin('1-contrat-fictif.pdf'), Buffer.from('autre contenu')]]));
      await assert.rejects(importe(autrePiece, dossier), refus(/pièces différentes/));
      assert.equal(autrePiece.pieces.get(chemin('1-contrat-fictif.pdf'))?.toString(), 'autre contenu');
    });

    test('annuler : retire seulement ce que le lot a importé, jamais un travail fait sur site', async () => {
      const s = await source();
      const dossier = await exporte(s);
      // Le collaborateur existe déjà sur la cible, à l'identique, avec un dossier d'une autre organisation.
      const b = semence().base;
      const c = await cible({
        'auth.users': [compte(C, 'camille@exemple.test'), compte(AUTRE, 'autre@exemple.test')],
        'public.profiles': [{ ...b['public.profiles'][1], phone: null }], 'public.dossiers': [b['public.dossiers'][1]],
      }, new Map([[`${AUTRE}/${D2}/3.pdf`, Buffer.from('autre organisation')]]));
      const avant = [await c.lire('auth.users'), await c.lire('public.profiles'), await c.lire('public.dossiers')];
      await assert.rejects(annule(c, dossier), refus(/aucun import/));
      await importe(c, dossier);

      await c.changer('public.dossiers', D1, { title: 'Modifié sur site' });
      await assert.rejects(annule(c, dossier), refus(/rien n’a été retiré : public\.dossiers \(1\)/));
      await c.changer('public.dossiers', D1, { title: 'Litige Fictif', updated_at: LE });
      if (nom === 'mémoire') { // en base réelle, updated_at est posé par un déclencheur : la modification reste visible, donc refusée
        await c.poser('public.dossier_events', { id: u(50), dossier_id: D1, user_id: T, type: 'note', label: 'ajout sur site' });
        await assert.rejects(annule(c, dossier), refus(/public\.dossier_events \(1\)/));
        await c.instance.supprimer(new Map([['public.dossier_events', [JSON.stringify([u(50)])]]]));
        const r = await annule(c, dossier);
        assert.equal(r.piecesRetirees, 2);
        assert.deepEqual([await c.lire('auth.users'), await c.lire('public.profiles'), await c.lire('public.dossiers')], avant);
        assert.deepEqual([...c.pieces.keys()], [`${AUTRE}/${D2}/3.pdf`]);
        assert.equal((await importe(c, dossier)).piecesDeposees, 2, 'réimport possible');
      } else {
        // Même sans le contrôle préalable, la base refuse d'emporter une ligne ajoutée par une suppression en cascade.
        await c.poser('public.dossier_events', { id: u(50), dossier_id: D1, user_id: T, type: 'note', label: 'ajout sur site' });
        await assert.rejects(c.instance.supprimer(new Map([['public.dossiers', [JSON.stringify([D1])]]])), (e: { code?: string }) => e.code === 'CD001');
        assert.equal((await c.lire('public.dossiers')).length, 2);
      }
      assert.equal((await s.lire('public.dossiers')).length, 2, 'la source est intacte');
      assert.equal(s.pieces.size, 3);
    });

    test('annuler aussitôt après l’import : la cible revient à son état initial', async () => {
      const s = await source();
      const dossier = await exporte(s);
      const c = await cible({ 'auth.users': [compte(C, 'camille@exemple.test')], 'public.profiles': [{ id: C, full_name: 'Camille Exemple', phone: null, ...daté }] });
      const releve = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t.nom, (await c.lire(t.nom)).length])));
      const avant = await releve();
      const importees = (await importe(c, dossier)).lignesAjoutees;
      const r = await annule(c, dossier);
      assert.deepEqual([r.lignesRetirees, r.piecesRetirees], [importees, 2]);
      assert.deepEqual(await releve(), avant);
      assert.equal(c.pieces.size, 0);
    });

    test('refus : cible hébergée, cible égale à la source, confirmation absente, pièce manquante non acceptée', async () => {
      const s = await source();
      const dossier = await exporte(s);
      const heberge = await creer(DST, 'heberge', {}, new Map());
      await assert.rejects(importe(heberge, dossier), refus(/pas une installation sur site/));
      const jumelle = await creer(SRC, 'sur_site', {}, new Map());
      await assert.rejects(importer({ cible: jumelle.instance, dossier, phrase: PHRASE, confirmation: `importer ${SRC}` }), refus(/la cible est la source/));
      const c = await cible();
      await assert.rejects(importer({ cible: c.instance, dossier, phrase: PHRASE }), refus(/confirmation absente/));
      await assert.rejects(importer({ cible: c.instance, dossier, phrase: PHRASE, confirmation: 'importer autre.test' }), refus(/confirmation absente/));
      await assert.rejects(exporter({ source: s.instance, titulaire: T, dossier: nouveauDossier(), phrase: PHRASE }), refus(/confirmation absente/));
      await assert.rejects(exporter({ source: s.instance, titulaire: T, dossier: nouveauDossier(), phrase: 'courte', confirmation: `exporter ${SRC}` }), refus(/trop courte/));
      await assert.rejects(exporter({ source: s.instance, titulaire: T, dossier, phrase: PHRASE, confirmation: `exporter ${SRC}` }), refus(/vide ou absent/));

      await s.poser('public.dossier_documents', { id: u(26), dossier_id: D1, user_id: T, file_path: chemin('absente.pdf'), file_name: 'absente.pdf', created_at: LE });
      const demande = { source: s.instance, titulaire: T, phrase: PHRASE, confirmation: `exporter ${SRC}` };
      await assert.rejects(exporter({ ...demande, dossier: nouveauDossier() }), refus(/1 pièce\(s\) déjà absentes/));
      const accepte = nouveauDossier();
      await exporter({ ...demande, dossier: accepte, accepterManquantes: true });
      assert.deepEqual(verifier({ dossier: accepte, phrase: PHRASE }).manifeste.piecesManquantes, [u(26)]);
      await s.changer('public.dossier_documents', u(26), { file_path: `${AUTRE}/${D2}/3.pdf` });
      await assert.rejects(exporter({ ...demande, dossier: nouveauDossier(), accepterManquantes: true }), refus(/hors de l’organisation/));
    });
  });
}

test('chaque table des migrations est classée, et les parents précèdent les enfants', () => {
  const blocs = sqlMigrations().flatMap((s) => [...s.matchAll(/^\s*create table (?:if not exists )?(public\.\w+) \(([\s\S]*?)^\s*\);/gim)]);
  assert.ok(blocs.length > 50);
  assert.deepEqual(tablesInconnues([...new Set(blocs.map((b) => b[1]))]), [], 'classer la table dans deploy/sur-site/migration/perimetre.mjs');
  const rang = new Map(TABLES.map((t, i) => [t.nom, i]));
  for (const [, enfant, corps] of blocs) {
    for (const [, parent] of corps.matchAll(/references (public\.\w+)/gi)) {
      if (rang.has(enfant) && rang.has(parent)) assert.ok(rang.get(parent)! < rang.get(enfant)!, `${parent} avant ${enfant}`);
    }
  }
  for (const v of Object.values(LIENS_BORNES)) assert.ok(v === 'comptes' || v in ENSEMBLES);
});

test('références : la base et le stockage doivent désigner le projet attendu ; jamais de cible hébergée', () => {
  const env = {
    CLAIRDOSSIER_SOURCE_STOCKAGE_URL: `https://${SRC}.supabase.co`, CLAIRDOSSIER_SOURCE_BASE_URL: `postgresql://postgres.${SRC}:x@pooler.exemple.test:5432/postgres`,
    CLAIRDOSSIER_CIBLE_STOCKAGE_URL: `https://${DST}`, CLAIRDOSSIER_CIBLE_PSQL: 'docker compose exec -T db psql -U supabase_admin',
  };
  assert.equal(controlerSource(SRC, env).stockage, `https://${SRC}.supabase.co`);
  assert.throws(() => controlerSource('tsrqponmlkjihgfedcba', env), refus(/ne correspond pas/));
  assert.throws(() => controlerSource(SRC, { ...env, CLAIRDOSSIER_SOURCE_BASE_URL: 'postgresql://postgres:x@db.tsrqponmlkjihgfedcba.supabase.co/postgres' }), refus(/base source ne correspond pas/));
  assert.deepEqual(controlerCible(DST, env).commande?.slice(0, 2), ['docker', 'compose']);
  assert.throws(() => controlerCible('autre.test', env), refus(/ne correspond pas/));
  assert.throws(() => controlerCible(`${SRC}.supabase.co`, { ...env, CLAIRDOSSIER_CIBLE_STOCKAGE_URL: `https://${SRC}.supabase.co` }), refus(/instance hébergée/));
});

test('psql : lignes rendues telles quelles ; ni secret transmis, ni valeur dans les erreurs', async () => {
  const script = join(racine, 'faux-psql.sh');
  const lancer = (corps: string) => { writeFileSync(script, corps); return executeurPsql({ commande: ['/bin/sh', script], url: 'postgresql://u:mot%20de%20passe@h.test/b' })('select 1;'); };
  process.env.CLAIRDOSSIER_SOURCE_CLE_SERVICE = 'secret-fictif';
  try {
    assert.deepEqual(await lancer('cat; printf "\\n$PGHOST\\t$PGPASSWORD\\t$PGSSLMODE\\t[$CLAIRDOSSIER_SOURCE_CLE_SERVICE]\\nFIN\\n"'), ['select 1;', 'h.test\tmot de passe\trequire\t[]', 'FIN']);
  } finally { delete process.env.CLAIRDOSSIER_SOURCE_CLE_SERVICE; }
  await assert.rejects(lancer('cat >/dev/null; echo "psql:<stdin>:4: ERREUR:  23505" >&2; exit 3'), refus(/valeur unique existe déjà sur la cible \(SQLSTATE 23505\)/));
  await assert.rejects(lancer('cat >/dev/null; echo "détail : Litige Fictif" >&2; exit 2'), refus(/connexion à la base impossible/));
});

test('aucune commande de suppression à la source ; l’inventaire nomme les copies et la personne qui agit', () => {
  const cli = readFileSync(new URL('../deploy/sur-site/migration/migrer.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...cli.matchAll(/action === '(\w+)'/g)].map((m) => m[1]).sort(), ['annuler', 'comparer', 'exporter', 'importer', 'inventaire', 'simuler', 'verifier']);
  const texte = COPIES_RESIDUELLES.map((c) => c.copie).join('\n');
  for (const attendu of [/Base de données/, /Stockage/, /Sauvegardes quotidiennes Supabase/, /Journaux/, /Resend/, /PWA/, /export/]) assert.match(texte, attendu);
  assert.ok(COPIES_RESIDUELLES.every((c) => c.acteur && c.geste));
});
