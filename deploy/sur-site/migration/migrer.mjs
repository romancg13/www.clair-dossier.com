#!/usr/bin/env node
/**
 * Transfert réversible d'UNE organisation : instance hébergée → instance sur site.
 * Usage et procédure : README.md du même dossier. Sans commande : « simuler », en lecture seule.
 *
 * Aucune commande n'efface ni ne modifie quoi que ce soit sur la source.
 * Les sorties ne contiennent que des comptes, des noms de table et des identifiants techniques.
 */
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ErreurMigration, creerInstance, creerStockage, executeurPsql } from './instance.mjs';
import { annuler, comparer, exporter, importer, simuler, verifier } from './lot.mjs';
import { COPIES_RESIDUELLES } from './perimetre.mjs';

const AIDE = `Commandes : simuler (défaut) | exporter | verifier | importer | comparer | annuler | inventaire
Options   : --titulaire <uuid>  --source-ref <référence>  --cible-ref <hôte>  --dossier <chemin>
            --confirmer "<action> <référence>"  --accepter-pieces-manquantes  --en-clair`;
const HEBERGE = /(^|\.)supabase\.(co|com|in|net)$/i;

const exiger = (v, quoi) => {
  if (!v) throw new ErreurMigration(`${quoi} manquant`);
  return v;
};
const lireUrl = (v, quoi) => {
  try { return new URL(exiger(v, quoi)); } catch (e) { throw e instanceof ErreurMigration ? e : new ErreurMigration(`${quoi} : adresse invalide`); }
};

/** La référence donnée doit être celle de la base ET du stockage : une variable oubliée ne suffit pas à se tromper d'instance. */
export function controlerSource(ref, env) {
  if (!/^[a-z0-9]{20}$/.test(exiger(ref, '--source-ref'))) throw new ErreurMigration('--source-ref : référence de projet Supabase attendue (20 caractères)');
  const stockage = lireUrl(env.CLAIRDOSSIER_SOURCE_STOCKAGE_URL, 'CLAIRDOSSIER_SOURCE_STOCKAGE_URL');
  const base = lireUrl(env.CLAIRDOSSIER_SOURCE_BASE_URL, 'CLAIRDOSSIER_SOURCE_BASE_URL');
  if (stockage.protocol !== 'https:' || stockage.hostname !== `${ref}.supabase.co`) throw new ErreurMigration('le stockage source ne correspond pas à --source-ref');
  if (base.hostname !== `db.${ref}.supabase.co` && !decodeURIComponent(base.username).endsWith(`.${ref}`)) throw new ErreurMigration('la base source ne correspond pas à --source-ref');
  return { stockage: stockage.origin, base: base.href };
}

export function controlerCible(ref, env) {
  const stockage = lireUrl(env.CLAIRDOSSIER_CIBLE_STOCKAGE_URL, 'CLAIRDOSSIER_CIBLE_STOCKAGE_URL');
  if (stockage.host !== exiger(ref, '--cible-ref')) throw new ErreurMigration('le stockage cible ne correspond pas à --cible-ref');
  if (HEBERGE.test(stockage.hostname)) throw new ErreurMigration('la cible est une instance hébergée : opération refusée');
  const commande = env.CLAIRDOSSIER_CIBLE_PSQL?.trim().split(/\s+/);
  if (commande) return { stockage: stockage.origin, commande };
  const base = lireUrl(env.CLAIRDOSSIER_CIBLE_BASE_URL, 'CLAIRDOSSIER_CIBLE_PSQL ou CLAIRDOSSIER_CIBLE_BASE_URL');
  if (HEBERGE.test(base.hostname)) throw new ErreurMigration('la cible est une instance hébergée : opération refusée');
  return { stockage: stockage.origin, base: base.href };
}

async function ouvrirSource(ref, env) {
  const { stockage, base } = controlerSource(ref, env);
  return creerInstance({ reference: ref, executer: executeurPsql({ url: base }), stockage: await creerStockage(stockage, exiger(env.CLAIRDOSSIER_SOURCE_CLE_SERVICE, 'CLAIRDOSSIER_SOURCE_CLE_SERVICE')) });
}
async function ouvrirCible(ref, env, ecriture) {
  const { stockage, base, commande } = controlerCible(ref, env);
  return creerInstance({ reference: ref, ecriture, executer: executeurPsql({ url: base, commande }), stockage: await creerStockage(stockage, exiger(env.CLAIRDOSSIER_CIBLE_CLE_SERVICE, 'CLAIRDOSSIER_CIBLE_CLE_SERVICE')) });
}

const ligne = (...x) => console.log(...x);
const bloc = (titre, o) => {
  const e = Object.entries(o);
  ligne(`\n${titre}${e.length ? '' : ' : aucun'}`);
  for (const [n, v] of e) ligne(`  ${n} : ${v}`);
};

function afficherSimulation(r) {
  bloc('Lignes reprises', Object.fromEntries(Object.entries(r.lignes).filter(([, n]) => n)));
  ligne(`\nPièces : ${r.pieces} (${r.octets} octets)`);
  bloc('Pièces manquantes à la source (identifiants de document)', Object.fromEntries(r.piecesManquantes.map((id, i) => [i + 1, id])));
  bloc('Chemins hors de l’organisation, à corriger avant l’export', Object.fromEntries(r.cheminsHorsEspace.map((id, i) => [i + 1, id])));
  bloc('Collaborateurs concernés (compte et nom repris, sans mot de passe)', Object.fromEntries(r.collaborateurs.map((id, i) => [i + 1, id])));
  bloc('Lignes écartées (rattachées à un compte ou un dossier extérieur)', r.lignesEcartees);
  bloc('Travaux en cours non repris', r.travauxEnCours);
  bloc('Références à un compte ou un dossier extérieur, vidées', r.referencesVidees);
  bloc('Tables non reprises', Object.fromEntries(r.nonReprises.map((t) => [t.table, `${t.lignes === null ? '' : `${t.lignes} ligne(s) — `}${t.raison}`])));
  bloc('Tables non classées (bloquent l’export)', Object.fromEntries(r.tablesInconnues.map((n) => [n, 'à classer dans perimetre.mjs'])));
  if (r.conflits) bloc('Conflits avec la cible (bloquent l’import)', r.conflits);
  else ligne('\nConflits avec la cible : NON VÉRIFIÉS (aucune cible indiquée)');
}

export async function principal(argv, env = process.env) {
  const { values: o, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      titulaire: { type: 'string' }, 'source-ref': { type: 'string' }, 'cible-ref': { type: 'string' }, dossier: { type: 'string' }, confirmer: { type: 'string' },
      'accepter-pieces-manquantes': { type: 'boolean', default: false }, 'en-clair': { type: 'boolean', default: false }, aide: { type: 'boolean', default: false },
    },
  });
  const action = positionals[0] ?? 'simuler';
  const phrase = env.CLAIRDOSSIER_EXPORT_PHRASE;
  const source = () => ouvrirSource(o['source-ref'], env);
  const cible = (ecriture) => ouvrirCible(o['cible-ref'], env, ecriture);
  const dossier = () => exiger(o.dossier, '--dossier');

  if (o.aide || positionals.length > 1) return ligne(AIDE);
  if (action === 'simuler') {
    afficherSimulation(await simuler({ source: await source(), cible: o['cible-ref'] ? await cible(false) : undefined, titulaire: o.titulaire }));
    return ligne('\nSimulation : rien n’a été écrit.');
  }
  if (action === 'exporter') {
    const r = await exporter({ source: await source(), titulaire: o.titulaire, dossier: dossier(), phrase, enClair: o['en-clair'], accepterManquantes: o['accepter-pieces-manquantes'], confirmation: o.confirmer });
    return bloc('Export terminé', r);
  }
  if (action === 'verifier') {
    const { manifeste, defauts } = verifier({ dossier: dossier(), phrase });
    if (defauts.length) throw new ErreurMigration(`export altéré ou incomplet : ${defauts.join(', ')}`);
    return bloc('Export intact', { lot: manifeste.lot, source: manifeste.source, 'exporté le': manifeste.exporteLe, pièces: manifeste.fichiers.length, chiffré: manifeste.sel ? 'oui' : 'NON' });
  }
  if (action === 'importer') {
    const r = await importer({ cible: await cible(true), dossier: dossier(), phrase, confirmation: o.confirmer, surProgres: (n, t) => { if (n % 50 === 0 || n === t) ligne(`  pièces déposées : ${n}/${t}`); } });
    return bloc('Import terminé et contrôlé', r);
  }
  if (action === 'comparer') {
    const { tables, conforme } = await comparer({ source: await source(), cible: await cible(false), titulaire: o.titulaire });
    for (const [n, t] of Object.entries(tables)) if (Object.values(t).some(Boolean)) ligne(`  ${n} : ${Object.entries(t).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    if (!conforme) throw new ErreurMigration('source et cible diffèrent');
    return ligne('\nSource et cible identiques sur tout le périmètre repris.');
  }
  if (action === 'annuler') return bloc('Import annulé sur la cible', await annuler({ cible: await cible(true), dossier: dossier(), phrase, confirmation: o.confirmer }));
  if (action === 'inventaire') {
    if (o['source-ref'] && o.titulaire) {
      const r = await simuler({ source: await source(), titulaire: o.titulaire });
      ligne(`Encore présent sur l’instance hébergée : ${Object.values(r.lignes).reduce((a, b) => a + b, 0)} ligne(s), ${r.pieces} pièce(s), ${r.octets} octets.`);
    }
    for (const c of COPIES_RESIDUELLES) ligne(`\n${c.copie}\n  Contenu : ${c.contenu}\n  Qui agit : ${c.acteur}\n  Geste : ${c.geste}`);
    return ligne('\nCet outil n’efface aucune de ces copies.');
  }
  throw new ErreurMigration(`commande inconnue : ${action}\n${AIDE}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  principal(process.argv.slice(2)).catch((e) => {
    const connue = e instanceof ErreurMigration || String(e?.code).startsWith('ERR_PARSE_ARGS');
    console.error(connue ? `Refusé : ${e.message}` : `Erreur inattendue (${e?.code ?? e?.name ?? 'inconnue'}). Aucun détail affiché : il pourrait contenir une donnée.`);
    process.exitCode = 1;
  });
}
