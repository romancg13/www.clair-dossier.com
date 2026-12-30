// Opérations sur un lot : une organisation exportée dans un dossier local, avec manifeste d'intégrité.
// Aucune fonction n'écrit sur la source : creerInstance() ne lui donne pas de méthode pour cela.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ErreurMigration, colonnesReprises, exigerUuid } from './instance.mjs';
import { NON_REPRISES, TABLES, tablesInconnues } from './perimetre.mjs';

const FORMAT = 1;
const MANIFESTE = 'manifeste.json';
const INDEX = 'fichiers.ndjson';
const PHRASE_MIN = 16;
const RETRAIT_LOT = 100;
const sha = (x) => createHash('sha256').update(x).digest('hex');
const empreinteLigne = ([cle, texte]) => sha(`${cle}\n${texte}`);
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);

/** Phrase exacte à fournir pour toute écriture : « <action> <référence> ». */
export function exigerConfirmation(action, reference, valeur) {
  if (valeur !== `${action} ${reference}`) throw new ErreurMigration(`confirmation absente ou différente : ajouter --confirmer "${action} ${reference}"`);
}

function exigerSource(schema) {
  if (schema.mode !== 'heberge') throw new ErreurMigration('la source doit être une instance hébergée (mode « heberge »)');
}
function exigerCible(cible, schema, referenceSource) {
  if (cible.reference === referenceSource) throw new ErreurMigration('la cible est la source : opération refusée');
  if (schema.mode !== 'sur_site') throw new ErreurMigration('la cible n’est pas une installation sur site : opération refusée');
}
const schemaDuLot = (schema) => Object.fromEntries(TABLES.map((t) => [t.nom, colonnesReprises(t, schema).map((c) => `${c} ${schema.tables[t.nom].colonnes[c].type}`)]));
function exigerMemeSchema(attendu, schema) {
  const present = schemaDuLot(schema);
  const ecarts = Object.keys(attendu).filter((n) => JSON.stringify(attendu[n]) !== JSON.stringify(present[n]));
  if (ecarts.length || Object.keys(present).length !== Object.keys(attendu).length) {
    throw new ErreurMigration(`schémas différents (${ecarts.join(', ') || 'liste des tables'}) : appliquer les mêmes migrations sur les deux instances`);
  }
}

const colonne = (lignes, nom) => lignes.map(([, texte]) => JSON.parse(texte)[nom]);

/** Relevé de la source : ce que l'export prendra, et tout ce qui mérite attention. */
async function relever(source, titulaire) {
  exigerUuid(titulaire, 'titulaire');
  const schema = await source.schema();
  exigerSource(schema);
  const x = await source.extraire(titulaire);
  if (!x.tables.get('auth.users').some(([cle]) => cle === JSON.stringify([titulaire]))) throw new ErreurMigration('titulaire introuvable sur la source');
  const presents = new Set(x.fichiers.map((f) => f.chemin));
  const documents = x.tables.get('public.dossier_documents').map(([, t]) => JSON.parse(t));
  // Une ligne ne peut désigner que l'espace de l'organisation : tout autre chemin est signalé, jamais copié.
  const horsEspace = documents.filter((d) => !d.file_path.startsWith(`${titulaire}/`)).map((d) => d.id);
  const manquantes = documents.filter((d) => d.file_path.startsWith(`${titulaire}/`) && !presents.has(d.file_path)).map((d) => d.id);
  const membres = [...new Set(colonne(x.tables.get('public.organisation_membres'), 'user_id').filter(Boolean))];
  return { schema, x, manquantes, horsEspace, membres, inconnues: tablesInconnues(Object.keys(schema.tables)) };
}

/** Compare des lignes à ce que la cible contient déjà pour les mêmes clés et les mêmes adresses. */
async function planifier(cible, titulaire, tables) {
  const existantes = await cible.lignesParCle(titulaire, new Map([...tables].map(([n, l]) => [n, l.map(([c]) => c)])));
  const aInserer = new Map();
  const conflits = {};
  let identiques = 0;
  for (const [nom, lignes] of tables) {
    const absentes = [];
    lignes.forEach(([cle, texte], i) => {
      const present = existantes.get(nom).get(cle);
      if (present === undefined) absentes.push(i);
      else if (present === texte) identiques++;
      else conflits[nom] = (conflits[nom] ?? 0) + 1;
    });
    aInserer.set(nom, absentes);
  }
  const comptes = tables.get('auth.users');
  const connus = new Set(comptes.map(([cle]) => JSON.parse(cle)[0]));
  const autres = (await cible.comptesParEmail(colonne(comptes, 'email').filter(Boolean))).filter((id) => !connus.has(id));
  if (autres.length) conflits['adresse e-mail déjà utilisée par un autre compte'] = autres.length;
  return { aInserer, conflits, identiques };
}

/** Lecture seule. La cible est facultative ; sans elle, les conflits ne sont pas vérifiés. */
export async function simuler({ source, cible, titulaire }) {
  const r = await relever(source, titulaire);
  let conflits = null;
  if (cible) {
    const schema = await cible.schema();
    exigerCible(cible, schema, source.reference);
    exigerMemeSchema(schemaDuLot(r.schema), schema);
    const chez = new Map((await cible.extraire(titulaire)).fichiers.map((f) => [f.chemin, f.octets]));
    conflits = (await planifier(cible, titulaire, r.x.tables)).conflits;
    const pieces = r.x.fichiers.filter((f) => chez.has(f.chemin) && chez.get(f.chemin) !== f.octets).length;
    if (pieces) conflits['pièces de taille différente au même emplacement'] = pieces;
  }
  return {
    lignes: Object.fromEntries([...r.x.tables].map(([n, l]) => [n, l.length])),
    pieces: r.x.fichiers.length,
    octets: r.x.fichiers.reduce((a, f) => a + Math.max(0, f.octets), 0),
    piecesManquantes: r.manquantes, cheminsHorsEspace: r.horsEspace,
    collaborateurs: r.membres, lignesEcartees: r.x.ecartees, travauxEnCours: r.x.enCours, referencesVidees: r.x.videes,
    nonReprises: NON_REPRISES.map((t) => ({ table: t.nom, lignes: r.x.nonReprises[t.nom] ?? (t.par ? 0 : null), raison: t.raison })),
    tablesInconnues: r.inconnues, conflits,
  };
}

// ── Dossier d'export ─────────────────────────────────────────────────────────
// Chiffrement AES-256-GCM fichier par fichier ; le nom et le lot sont authentifiés avec le contenu.
function coffre(racine, lot, sel, phrase) {
  if (sel && (phrase ?? '').length < PHRASE_MIN) throw new ErreurMigration(`phrase de chiffrement absente ou trop courte (${PHRASE_MIN} caractères au moins)`);
  const cle = sel ? scryptSync(phrase, Buffer.from(sel, 'hex'), 32, { N: 1 << 16, r: 8, p: 1, maxmem: 1 << 27 }) : null;
  const chemin = (nom) => join(racine, cle ? `${nom}.chiffre` : nom);
  const contexte = (nom) => Buffer.from(`${lot}:${nom}`);
  return {
    ecrire(nom, octets) {
      let sortie = octets;
      if (cle) {
        const iv = randomBytes(12);
        const c = createCipheriv('aes-256-gcm', cle, iv).setAAD(contexte(nom));
        const corps = Buffer.concat([c.update(octets), c.final()]);
        sortie = Buffer.concat([iv, c.getAuthTag(), corps]);
      }
      writeFileSync(chemin(nom), sortie, { mode: 0o600, flag: 'wx' });
      return sha(octets);
    },
    /** null si le fichier manque, est illisible ou ne correspond pas à l'empreinte. */
    lire(nom, attendu) {
      try {
        let b = readFileSync(chemin(nom));
        if (cle) {
          const d = createDecipheriv('aes-256-gcm', cle, b.subarray(0, 12)).setAAD(contexte(nom)).setAuthTag(b.subarray(12, 28));
          b = Buffer.concat([d.update(b.subarray(28)), d.final()]);
        }
        return sha(b) === attendu ? b : null;
      } catch { return null; }
    },
    sceller: (texte) => (cle ? createHmac('sha256', cle).update(texte).digest('hex') : sha(texte)),
  };
}
const corpsManifeste = (m) => JSON.stringify({ ...m, sceau: undefined });
const nomPiece = (n) => `fichiers/${String(n).padStart(6, '0')}.bin`;

export async function exporter({ source, titulaire, dossier, phrase, enClair = false, accepterManquantes = false, confirmation }) {
  exigerConfirmation('exporter', source.reference, confirmation);
  if (existsSync(dossier) && readdirSync(dossier).length) throw new ErreurMigration('le dossier d’export doit être vide ou absent');
  const lot = randomUUID();
  const sel = enClair ? null : randomBytes(16).toString('hex');
  const c = coffre(dossier, lot, sel, phrase);
  const r = await relever(source, titulaire);
  if (r.inconnues.length) throw new ErreurMigration(`tables non classées dans perimetre.mjs : ${r.inconnues.join(', ')}`);
  if (r.horsEspace.length) throw new ErreurMigration(`${r.horsEspace.length} pièce(s) désignent un emplacement hors de l’organisation : à corriger avant l’export (voir simuler)`);
  if (r.manquantes.length && !accepterManquantes) throw new ErreurMigration(`${r.manquantes.length} pièce(s) déjà absentes du stockage source : relancer avec --accepter-pieces-manquantes pour les consigner`);

  mkdirSync(join(dossier, 'tables'), { recursive: true, mode: 0o700 });
  mkdirSync(join(dossier, 'fichiers'), { recursive: true, mode: 0o700 });
  const tables = {};
  for (const [nom, lignes] of r.x.tables) {
    const octets = Buffer.from(lignes.map(([cle, texte]) => `${cle}\t${texte}\n`).join(''));
    tables[nom] = { lignes: lignes.length, sha256: c.ecrire(`tables/${nom}.ndjson`, octets), empreintes: lignes.map(empreinteLigne) };
  }
  const pieces = [];
  for (const [n, f] of r.x.fichiers.entries()) {
    const octets = await source.telecharger(f.chemin);
    if (!octets || (f.octets >= 0 && octets.length !== f.octets)) throw new ErreurMigration(`pièce n° ${n} : absente ou de taille différente au téléchargement ; export incomplet, sans manifeste`);
    pieces.push({ ...f, octets: octets.length, sha256: c.ecrire(nomPiece(n), octets) });
  }
  const m = {
    format: FORMAT, lot, titulaire, source: source.reference, exporteLe: new Date().toISOString(), sel,
    schema: schemaDuLot(r.schema), tables,
    index: c.ecrire(INDEX, Buffer.from(pieces.map((p) => `${JSON.stringify(p)}\n`).join(''))),
    fichiers: pieces.map((p) => ({ octets: p.octets, sha256: p.sha256, emplacement: sha(p.chemin) })),
    piecesManquantes: r.manquantes, lignesEcartees: r.x.ecartees, travauxEnCours: r.x.enCours, referencesVidees: r.x.videes, nonReprises: r.x.nonReprises,
  };
  m.sceau = c.sceller(corpsManifeste(m));
  // Écrit en dernier : un dossier sans manifeste est un export interrompu, inutilisable.
  writeFileSync(join(dossier, `${MANIFESTE}.tmp`), JSON.stringify(m), { mode: 0o600 });
  renameSync(join(dossier, `${MANIFESTE}.tmp`), join(dossier, MANIFESTE));
  return { lot, lignes: total(Object.fromEntries(Object.entries(tables).map(([n, t]) => [n, t.lignes]))), pieces: pieces.length, octets: pieces.reduce((a, p) => a + p.octets, 0) };
}

/** Contrôle complet du dossier : sceau, chaque table, chaque ligne, chaque pièce. */
export function verifier({ dossier, phrase }) {
  let m;
  try { m = JSON.parse(readFileSync(join(dossier, MANIFESTE), 'utf8')); } catch { throw new ErreurMigration('manifeste absent ou illisible : export interrompu ou dossier incorrect'); }
  if (m.format !== FORMAT) throw new ErreurMigration('format de manifeste inconnu');
  const c = coffre(dossier, m.lot, m.sel, phrase);
  if (c.sceller(corpsManifeste(m)) !== m.sceau) throw new ErreurMigration('manifeste altéré, ou phrase de chiffrement différente');
  exigerUuid(m.titulaire, 'titulaire du manifeste');
  const defauts = [];
  const tables = new Map();
  for (const t of TABLES) {
    const attendu = m.tables[t.nom];
    const b = attendu && c.lire(`tables/${t.nom}.ndjson`, attendu.sha256);
    const lignes = b ? b.toString('utf8').split('\n').slice(0, -1).map((l) => l.split('\t')) : null;
    if (!lignes || lignes.length !== attendu.lignes || lignes.some((l, i) => empreinteLigne(l) !== attendu.empreintes[i])) defauts.push(`table ${t.nom}`);
    tables.set(t.nom, lignes ?? []);
  }
  const index = c.lire(INDEX, m.index);
  if (!index) defauts.push('index des pièces');
  const pieces = index ? index.toString('utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l)) : [];
  if (index && pieces.length !== m.fichiers.length) defauts.push('nombre de pièces');
  pieces.forEach((p, n) => {
    if (p.sha256 !== m.fichiers[n]?.sha256 || sha(p.chemin) !== m.fichiers[n]?.emplacement || !p.chemin.startsWith(`${m.titulaire}/`) || !c.lire(nomPiece(n), p.sha256)) defauts.push(`pièce n° ${n}`);
  });
  return { manifeste: m, tables, pieces, defauts, lirePiece: (n) => c.lire(nomPiece(n), pieces[n].sha256) };
}
function ouvrirLot(o) {
  const lot = verifier(o);
  if (lot.defauts.length) throw new ErreurMigration(`export altéré ou incomplet : ${lot.defauts.slice(0, 10).join(', ')}${lot.defauts.length > 10 ? '…' : ''}`);
  return lot;
}

// ── Suivi local de l'import : numéros de ligne et de pièce écrits par CE lot sur CETTE cible ─────────
// Noté AVANT d'écrire : après une coupure, l'annulation sait ce qui a pu être déposé.
function suivi(dossier, reference) {
  const chemin = join(dossier, `import-${sha(reference).slice(0, 16)}.json`);
  return {
    lire: () => (existsSync(chemin) ? JSON.parse(readFileSync(chemin, 'utf8')) : null),
    ecrire(etat) {
      writeFileSync(`${chemin}.tmp`, JSON.stringify(etat), { mode: 0o600 });
      renameSync(`${chemin}.tmp`, chemin);
    },
  };
}
const union = (a = [], b = []) => [...new Set([...a, ...b])].sort((x, y) => x - y);

async function preparerCible({ cible, lot, source }) {
  const schema = await cible.schema();
  exigerCible(cible, schema, source);
  exigerMemeSchema(lot.manifeste.schema, schema);
}

/** État de chaque pièce sur la cible : absente, identique ou différente. */
async function etatPieces(cible, lot, presentes) {
  const chez = new Set(presentes.map((f) => f.chemin));
  const r = { absentes: [], identiques: [], differentes: [] };
  for (const [n, p] of lot.pieces.entries()) {
    const octets = chez.has(p.chemin) ? await cible.telecharger(p.chemin) : null;
    (octets ? (sha(octets) === p.sha256 ? r.identiques : r.differentes) : r.absentes).push(n);
  }
  return r;
}

export async function importer({ cible, dossier, phrase, confirmation, surProgres = () => {} }) {
  exigerConfirmation('importer', cible.reference, confirmation);
  const lot = ouvrirLot({ dossier, phrase });
  const { titulaire, source } = lot.manifeste;
  await preparerCible({ cible, lot, source });

  // Tout est contrôlé avant la première écriture.
  const plan = await planifier(cible, titulaire, lot.tables);
  const pieces = await etatPieces(cible, lot, (await cible.extraire(titulaire)).fichiers);
  if (pieces.differentes.length) plan.conflits['pièces différentes au même emplacement'] = pieces.differentes.length;
  if (total(plan.conflits)) throw new ErreurMigration(`conflits, rien n’a été écrit : ${Object.entries(plan.conflits).map(([n, k]) => `${n} (${k})`).join(', ')}`);

  const s = suivi(dossier, cible.reference);
  const avant = s.lire();
  const note = {
    lot: lot.manifeste.lot, cible: cible.reference, termineLe: null,
    lignes: Object.fromEntries([...plan.aInserer].map(([n, l]) => [n, union(avant?.lignes[n], l)])),
    fichiers: union(avant?.fichiers, pieces.absentes),
  };
  s.ecrire(note);

  // Pièces d'abord, une par une et reprenables ; lignes ensuite, en une seule transaction.
  for (const [i, n] of pieces.absentes.entries()) {
    const octets = lot.lirePiece(n);
    if (!octets) throw new ErreurMigration(`pièce n° ${n} altérée depuis le contrôle`);
    await cible.deposer(lot.pieces[n].chemin, octets, lot.pieces[n].type);
    surProgres(i + 1, pieces.absentes.length);
  }
  // Détecte aussi une adresse de stockage qui ne correspondrait pas à la base de la cible.
  const deposees = new Map((await cible.extraire(titulaire)).fichiers.map((f) => [f.chemin, f.octets]));
  if (lot.pieces.some((p) => deposees.get(p.chemin) !== p.octets)) throw new ErreurMigration('les pièces déposées n’apparaissent pas dans la base de la cible : vérifier que l’adresse de stockage et la base désignent la même instance');

  await cible.inserer(new Map([...plan.aInserer].map(([n, l]) => [n, l.map((i) => lot.tables.get(n)[i])])));
  const apres = await planifier(cible, titulaire, lot.tables);
  if (total(apres.conflits) || [...apres.aInserer.values()].some((l) => l.length)) throw new ErreurMigration('contrôle après import : des lignes diffèrent du manifeste ; ne pas ouvrir l’instance, lancer « annuler »');
  s.ecrire({ ...note, termineLe: new Date().toISOString() });
  return { lignesAjoutees: total(Object.fromEntries([...plan.aInserer].map(([n, l]) => [n, l.length]))), lignesDejaPresentes: plan.identiques, piecesDeposees: pieces.absentes.length, piecesDejaPresentes: pieces.identiques.length };
}

/** Source et cible, ligne par ligne et pièce par pièce, par empreintes. */
export async function comparer({ source, cible, titulaire }) {
  exigerUuid(titulaire, 'titulaire');
  const [a, b] = [await source.schema(), await cible.schema()];
  exigerSource(a);
  exigerCible(cible, b, source.reference);
  exigerMemeSchema(schemaDuLot(a), b);
  const [x, y] = [await source.extraire(titulaire), await cible.extraire(titulaire)];
  const ecart = (p, q, egal) => ({
    identiques: [...p.keys()].filter((k) => q.has(k) && egal(k)).length,
    differentes: [...p.keys()].filter((k) => q.has(k) && !egal(k)).length,
    absentesDeLaCible: [...p.keys()].filter((k) => !q.has(k)).length,
    seulementSurLaCible: [...q.keys()].filter((k) => !p.has(k)).length,
  });
  const tables = {};
  for (const { nom } of TABLES) {
    const [p, q] = [new Map(x.tables.get(nom)), new Map(y.tables.get(nom))];
    tables[nom] = ecart(p, q, (k) => p.get(k) === q.get(k));
  }
  const [p, q] = [new Map(x.fichiers.map((f) => [f.chemin, 1])), new Map(y.fichiers.map((f) => [f.chemin, 1]))];
  const memes = new Set();
  for (const chemin of p.keys()) {
    if (!q.has(chemin)) continue;
    const [u, v] = [await source.telecharger(chemin), await cible.telecharger(chemin)];
    if (u && v && sha(u) === sha(v)) memes.add(chemin);
  }
  tables['pièces'] = ecart(p, q, (k) => memes.has(k));
  return { tables, conforme: Object.values(tables).every((t) => !t.differentes && !t.absentesDeLaCible && !t.seulementSurLaCible) };
}

/**
 * Retire de la CIBLE ce que ce lot y a écrit. Refuse dès qu'une donnée a été ajoutée ou modifiée depuis :
 * un travail fait sur site n'est jamais effacé par un retour arrière.
 */
export async function annuler({ cible, dossier, phrase, confirmation }) {
  exigerConfirmation('annuler', cible.reference, confirmation);
  const lot = ouvrirLot({ dossier, phrase });
  const { titulaire, source } = lot.manifeste;
  await preparerCible({ cible, lot, source });
  const s = suivi(dossier, cible.reference);
  const note = s.lire();
  if (!note || note.lot !== lot.manifeste.lot) throw new ErreurMigration('aucun import de ce lot n’est consigné pour cette cible');

  const present = await cible.lignesParCle(titulaire, new Map([...lot.tables].map(([n, l]) => [n, l.map(([c]) => c)])));
  const x = await cible.extraire(titulaire);
  const pieces = await etatPieces(cible, lot, x.fichiers);
  const lignesPresentes = [...present.values()].some((t) => t.size);
  const depuis = { ...x.enCours, ...x.nonReprises };
  const ajoute = (nom, n) => { if (n) depuis[nom] = (depuis[nom] ?? 0) + n; };
  const aRetirer = new Map();
  for (const [nom, lignes] of lot.tables) {
    const chez = present.get(nom);
    const connues = new Set(lignes.map(([cle]) => cle));
    ajoute(nom, lignes.filter(([cle, texte]) => chez.has(cle) && chez.get(cle) !== texte).length);
    ajoute(nom, x.tables.get(nom).filter(([cle]) => !connues.has(cle)).length);
    aRetirer.set(nom, (note.lignes[nom] ?? []).map((i) => lignes[i][0]).filter((cle) => chez.has(cle)));
  }
  const chemins = new Set(lot.pieces.map((p) => p.chemin));
  ajoute('pièces', pieces.differentes.length + x.fichiers.filter((f) => !chemins.has(f.chemin)).length);
  if (total(depuis)) throw new ErreurMigration(`des données ont été ajoutées ou modifiées sur la cible depuis l’import, rien n’a été retiré : ${Object.entries(depuis).map(([n, k]) => `${n} (${k})`).join(', ')}`);

  const lignesRetirees = [...aRetirer.values()].reduce((a, l) => a + l.length, 0);
  if (lignesPresentes) await cible.supprimer(aRetirer);
  const miennes = new Set(note.fichiers);
  const retrait = pieces.identiques.filter((n) => miennes.has(n)).map((n) => lot.pieces[n].chemin);
  for (let i = 0; i < retrait.length; i += RETRAIT_LOT) await cible.retirer(retrait.slice(i, i + RETRAIT_LOT));
  const reste = new Set((await cible.extraire(titulaire)).fichiers.map((f) => f.chemin));
  if (retrait.some((p) => reste.has(p))) throw new ErreurMigration('des pièces n’ont pas été retirées de la cible : relancer « annuler »');
  s.ecrire({ ...note, lignes: {}, fichiers: [], termineLe: null, annuleLe: new Date().toISOString() });
  return { lignesRetirees, piecesRetirees: retrait.length };
}
