#!/usr/bin/env node
// Recette de l'installation sur site, par la façade, comme le ferait le navigateur. Données FICTIVES seulement.
// Node 22.2 ou plus récent, sans dépendance. Relançable : chaque passage ouvre ses propres dossiers. Sort en échec si une étape échoue.
//
//   ESSAI_ADRESSE            https://dossiers.test
//   ESSAI_CLE_PUBLIQUE       clé publique de l'instance (CD_CLE_PUBLIQUE)
//   ESSAI_TITULAIRE, ESSAI_MEMBRE, ESSAI_ASSISTANCE      adresse:mot de passe (comptes créés par compte.sh)
//   ESSAI_COMPOSE            chemin de compose.sh, pour les pannes (avec CLAIRDOSSIER_INSTANCE) ; absent = pannes NON jouées
//   ESSAI_RESULTAT           fichier des preuves (défaut : resultat-recette.json à côté de ce script)
//   ESSAI_PHASES             analyse,droits,assistance,pannes (défaut : toutes)
//   NODE_EXTRA_CA_CERTS      certificat racine de l'instance
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, inflateRawSync } from 'node:zlib';

const env = (n, defaut) => process.env[n] || defaut || (console.error(`variable ${n} manquante`), process.exit(2));
const ADRESSE = env('ESSAI_ADRESSE').replace(/\/$/, '');
const CLE = env('ESSAI_CLE_PUBLIQUE');
const COMPOSE = process.env.ESSAI_COMPOSE;
const PHASES = new Set(env('ESSAI_PHASES', 'analyse,droits,assistance,pannes').split(','));
const RESULTAT = env('ESSAI_RESULTAT', new URL('resultat-recette.json', import.meta.url).pathname);
const SCAN = readFileSync(new URL('contrat-scanne-fictif.pdf', import.meta.url));
const COURRIER = Buffer.from(`DOCUMENT FICTIF - ESSAI DE RECETTE

Société MAINTENANCE EXEMPLE
Marseille, le 3 novembre 2026

Objet : facture F-2026-118 impayée

Madame,

Nous vous avons adressé le 5 octobre 2026 la facture F-2026-118 d'un montant de 1 275,00 euros.

Sans règlement de votre part avant le 30 novembre 2026, nous suspendrons nos interventions dans votre atelier.

Paul Modèle, gérant
`);
const CATALOGUE = { 'Resume-IA': ['pdf', 'docx'], Dashboard: ['pdf'], Chronologie: ['pdf', 'xlsx', 'csv'], 'Dates-modifiables': ['xlsx', 'csv'], Echeances: ['pdf', 'ics', 'xlsx'], Relances: ['docx', 'pdf'] };
const ANALYSE_MAX_S = Number(process.env.ESSAI_ANALYSE_MAX_S || 2400);

/* ── Étapes et preuves ─────────────────────────────────────────────────── */
const etapes = [];
const debut = Date.now();
// Ni identifiant, ni adresse, ni jeton dans les preuves.
const caviarder = (v) => JSON.parse(JSON.stringify(v ?? null)
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
  .replace(/[\w.+-]+@[\w.-]+\.\w+/g, '<adresse>').replace(/eyJ[\w-]+\.[\w.-]+/g, '<jeton>').replace(/\b[0-9a-f]{64}\b/g, '<empreinte>'));
function ecrire(fini) {
  const echecs = etapes.filter((e) => e.resultat === 'ÉCHEC').length;
  writeFileSync(RESULTAT, JSON.stringify({ date: new Date(debut).toISOString(), donnees: 'fictives', phases: [...PHASES], termine: fini, duree_s: Math.round((Date.now() - debut) / 1000), reussies: etapes.filter((e) => e.resultat === 'ok').length, echecs, non_jouees: etapes.filter((e) => e.resultat === 'NON JOUÉE').length, etapes }, null, 2) + '\n');
  return echecs;
}
async function etape(nom, f, { bloquante = false } = {}) {
  const t = Date.now();
  let r;
  try { r = { etape: nom, resultat: 'ok', preuve: caviarder(await f()) }; } catch (e) { r = { etape: nom, resultat: 'ÉCHEC', preuve: caviarder(String(e?.message ?? e)) }; }
  r.duree_s = Math.round((Date.now() - t) / 100) / 10;
  etapes.push(r); ecrire(false);
  console.log(`${r.resultat === 'ok' ? '  oui ' : '  NON '} ${nom} (${r.duree_s} s)${r.resultat === 'ok' ? '' : ' : ' + JSON.stringify(r.preuve)}`);
  if (bloquante && r.resultat !== 'ok') { ecrire(true); process.exit(1); }
}
const exiger = (vrai, message) => { if (!vrai) throw new Error(typeof message === 'string' ? message : JSON.stringify(message)); };
const pause = (s) => new Promise((r) => setTimeout(r, s * 1000));
async function attendre(quoi, lire, maxS, pasS = 3) {
  const fin = Date.now() + maxS * 1000;
  for (let dernier; ;) {
    const r = await lire();
    if (r.ok) return r.valeur;
    dernier = r.vu;
    if (Date.now() > fin) throw new Error(`${quoi} : rien après ${maxS} s ; dernier état ${JSON.stringify(dernier)}`);
    await pause(pasS);
  }
}

/* ── Client : les mêmes appels que l'application ───────────────────────── */
class Compte {
  constructor(quoi) { const v = env(quoi), i = v.indexOf(':'); this.email = v.slice(0, i); this.mdp = v.slice(i + 1); }
  /** Session courte : renouvelée avant son terme, comme le fait le navigateur. */
  renouveler() {
    this.fin = Infinity;
    return (this.renouvellement = this.appel('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: this.suite }).then((r) => {
      exiger(r.statut === 200, `session non renouvelée : ${r.statut}`); this.ouvrirSession(r.json);
    }));
  }
  ouvrirSession(s) { this.jeton = s.access_token; this.suite = s.refresh_token; this.fin = Date.now() + (s.expires_in - 60) * 1000; }
  async appel(methode, chemin, corps, entetes = {}) {
    if (!chemin.startsWith('/auth/v1/token')) { if (Date.now() > this.fin) this.renouveler(); await this.renouvellement; }
    const brut = corps instanceof FormData || corps === undefined;
    const r = await fetch(ADRESSE + chemin, {
      method: methode, body: brut ? corps : JSON.stringify(corps), signal: AbortSignal.timeout(600_000),
      headers: { apikey: CLE, Authorization: `Bearer ${this.jeton ?? CLE}`, ...(brut ? {} : { 'Content-Type': 'application/json' }), ...entetes },
    });
    const octets = Buffer.from(await r.arrayBuffer());
    let json = null; try { json = JSON.parse(octets.toString()); } catch { /* fichier */ }
    return { statut: r.status, entetes: r.headers, octets, json };
  }
  async connexion() {
    const r = await this.appel('POST', '/auth/v1/token?grant_type=password', { email: this.email, password: this.mdp });
    exiger(r.statut === 200, `connexion : ${r.statut}`);
    this.ouvrirSession(r.json); this.id = r.json.user.id;
    return { statut: 200, validite_s: r.json.expires_in };
  }
  async lire(table, requete) {
    const r = await this.appel('GET', `/rest/v1/${table}?${requete}`);
    exiger(r.statut === 200, `${table} : ${r.statut} ${r.octets.toString().slice(0, 200)}`);
    return r.json;
  }
  async rpc(nom, args = {}) {
    const r = await this.appel('POST', `/rest/v1/rpc/${nom}`, args);
    exiger(r.statut < 300, `${nom} : ${r.statut} ${r.json?.message ?? ''}`);
    return r.json;
  }
  refuse(nom, args) { return this.appel('POST', `/rest/v1/rpc/${nom}`, args).then((r) => { exiger(r.statut >= 400, `${nom} aurait dû être refusé (${r.statut})`); return `${r.statut} ${r.json?.message ?? ''}`.trim(); }); }
  fichier(document, usage, page) { return this.appel('GET', `/functions/v1/fichier?document=${document}&usage=${usage}${page ? `&page=${page}` : ''}`); }
  assistant(dossier, message) { return this.appel('POST', '/functions/v1/assistant', { dossier_id: dossier, message }); }
  async creerDossier(titre) {
    const r = await this.appel('POST', '/rest/v1/dossiers', { user_id: this.id, typology: 'impaye-precontentieux', title: titre, answers: {}, legal_review_requested: false, status: 'transmis', client_request_id: crypto.randomUUID() }, { Prefer: 'return=representation' });
    exiger(r.statut === 201, `dossier : ${r.statut} ${r.octets}`);
    return r.json[0].id;
  }
  async deposer(dossier, nom, type, octets) {
    const chemin = `${this.id}/${dossier}/${Date.now()}-${nom}`;
    const f = new FormData(); f.append('cacheControl', '3600'); f.append('', new Blob([octets], { type }), nom);
    const d = await this.appel('POST', `/storage/v1/object/documents/${chemin}`, f, { 'x-upsert': 'false' });
    exiger(d.statut === 200, `dépôt : ${d.statut} ${d.octets}`);
    const r = await this.appel('POST', '/rest/v1/dossier_documents', { dossier_id: dossier, user_id: this.id, file_name: nom, size_bytes: octets.length, file_path: chemin }, { Prefer: 'return=representation' });
    exiger(r.statut === 201, `pièce : ${r.statut} ${r.octets}`);
    return { id: r.json[0].id, chemin };
  }
}
const travaux = (c, dossier) => c.lire('ai_jobs', `select=id,kind,status,attempts,last_error,document_id,finished_at&dossier_id=eq.${dossier}&order=created_at`);
const vuEnCours = new Map(); // travail → première fois où il a été vu « running »
const finie = (c, dossier) => async () => {
  const j = await travaux(c, dossier);
  for (const x of j) if (x.status === 'running' && !vuEnCours.has(x.id)) vuEnCours.set(x.id, Date.now());
  const vu = j.map((x) => `${x.kind}:${x.status}${x.last_error ? `(${x.last_error})` : ''}`);
  if (j.some((x) => x.status === 'failed')) throw new Error(`travail en échec : ${vu}`);
  return { ok: j.length > 0 && j.every((x) => x.status === 'done' || x.status === 'cancelled') && j.some((x) => x.kind === 'consolidate' && x.status === 'done'), valeur: j, vu };
};
const lireLivrables = (c, dossier) => c.lire('dossier_documents', `select=id,file_name,file_path,size_bytes,review_status&dossier_id=eq.${dossier}&kind=eq.deliverable&order=file_name`);
const doublons = (l) => l.filter((x, i) => l.indexOf(x) !== i);

/** Archive Office relue entièrement : chaque entrée décompressée, somme de contrôle comparée. */
function controlerZip(o) {
  const fin = o.lastIndexOf(Buffer.from('504b0506', 'hex')); exiger(fin > 0, 'archive sans index');
  let p = o.readUInt32LE(fin + 16); const noms = [];
  for (let n = o.readUInt16LE(fin + 10); n > 0; n--) {
    exiger(o.readUInt32LE(p) === 0x02014b50, 'index abîmé');
    const [mode, crc, taille] = [o.readUInt16LE(p + 10), o.readUInt32LE(p + 16), o.readUInt32LE(p + 20)];
    const [ln, lx, lc, loc] = [o.readUInt16LE(p + 28), o.readUInt16LE(p + 30), o.readUInt16LE(p + 32), o.readUInt32LE(p + 42)];
    const d = loc + 30 + o.readUInt16LE(loc + 26) + o.readUInt16LE(loc + 28);
    const brut = o.subarray(d, d + taille), clair = mode === 8 ? inflateRawSync(brut) : brut;
    exiger(crc32(clair) === crc, 'entrée abîmée');
    noms.push(o.toString('utf8', p + 46, p + 46 + ln)); p += 46 + ln + lx + lc;
  }
  exiger(noms.includes('[Content_Types].xml'), 'pas un document Office');
  return noms.length;
}
function ouvrable(nom, o) {
  const ext = nom.split('.').pop();
  if (ext === 'pdf') { exiger(o.subarray(0, 5).toString() === '%PDF-' && o.subarray(-1024).includes('%%EOF'), `${nom} : PDF incomplet`); return 'PDF complet'; }
  if (ext === 'docx' || ext === 'xlsx') return `archive Office relue (${controlerZip(o)} entrées)`;
  if (ext === 'ics') { exiger(/^BEGIN:VCALENDAR[\s\S]*END:VCALENDAR\s*$/.test(o.toString()), `${nom} : agenda incomplet`); return `agenda, ${o.toString().split('BEGIN:VEVENT').length - 1} événement(s)`; }
  const lignes = o.toString().trim().split('\n').length; exiger(lignes > 1, `${nom} : vide`); return `${lignes} lignes`;
}
const plat = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').toLowerCase();

const titulaire = new Compte('ESSAI_TITULAIRE');
let dossier, scan, courrier;

/* ── 1. Dossier, dépôt, analyse, livrables, recherche, assistant ───────── */
await etape('connexion du titulaire', () => titulaire.connexion(), { bloquante: true });
await etape('mauvais mot de passe refusé', async () => {
  const r = await titulaire.appel('POST', '/auth/v1/token?grant_type=password', { email: titulaire.email, password: 'inexact' }); exiger(r.statut === 400, r.statut); return r.statut;
});
await etape('moteur local prêt', () => attendre('moteur', async () => { const m = await titulaire.rpc('mon_analyse'); return { ok: m?.etat === 'pret' && m.lecture_scans, valeur: { etat: m.etat, modele: m.modele, lecture_scans: m.lecture_scans }, vu: m }; }, 180), { bloquante: true });

if (['analyse', 'droits', 'assistance'].some((p) => PHASES.has(p))) {
  await etape('création du dossier', async () => { dossier = await titulaire.creerDossier('Essai de recette (fictif)'); return 'créé'; }, { bloquante: true });
  await etape('dépôt du contrat scanné (3 pages, sans couche texte)', async () => { scan = await titulaire.deposer(dossier, 'contrat-scanne.pdf', 'application/pdf', SCAN); return `${SCAN.length} octets`; }, { bloquante: true });
  await etape('dépôt du courrier (texte)', async () => { courrier = await titulaire.deposer(dossier, 'courrier.txt', 'text/plain', COURRIER); return `${COURRIER.length} octets`; }, { bloquante: true });
  await etape('analyse complète par le moteur local', async () => {
    const j = await attendre('analyse', finie(titulaire, dossier), ANALYSE_MAX_S);
    return j.map((x) => ({ travail: x.kind, etat: x.status, essais: x.attempts, secondes: vuEnCours.has(x.id) ? Math.round((new Date(x.finished_at) - vuEnCours.get(x.id)) / 1000) : null }));
  }, { bloquante: true });
}
if (PHASES.has('analyse')) {
  await etape('pages lues : texte des 3 pages du scan, échéance en page 2, montant en page 3', async () => {
    const p = await titulaire.lire('piece_textes', `select=page,texte&document_id=eq.${scan.id}&order=page`);
    const page = (n) => plat(p.filter((x) => x.page === n).map((x) => x.texte).join(' '));
    exiger(page(1) && page(2).includes('15 mars 2027') && !page(1).includes('15 mars 2027'), { pages: p.map((x) => x.page), p2: page(2).slice(0, 400) });
    exiger(/4 ?820[,.]50/.test(page(3)), page(3).slice(0, 400));
    return { pages: [...new Set(p.map((x) => x.page))], page_2: '« 15 mars 2027 » présent', page_3: '« 4 820,50 » présent' };
  });
  await etape('faits avec citation et page', async () => {
    const x = await titulaire.lire('ai_extractions', `select=document_id,status,pages,data&dossier_id=eq.${dossier}`);
    exiger(x.length === 2 && x.every((e) => e.status === 'ok'), x.map((e) => e.status));
    const faits = x.flatMap((e) => ['dates', 'amounts'].flatMap((g) => e.data[g].flatMap((f) => f.evidence.map((c) => ({ piece: e.document_id === scan.id ? 'scan' : 'courrier', genre: g, valeur: f.date ?? f.amount, page: c.page, citation: c.quote, controle: c.status })))));
    const echeance = faits.find((f) => f.piece === 'scan' && f.genre === 'dates' && plat(f.citation).includes('15 mars 2027'));
    const montant = faits.find((f) => f.piece === 'scan' && f.genre === 'amounts' && /4 ?820/.test(plat(f.citation)));
    exiger(echeance?.page === 2, { attendu: 'échéance page 2', faits }); exiger(montant?.page === 3, { attendu: 'montant page 3', faits });
    exiger(faits.every((f) => f.controle !== 'found' || f.citation), faits);
    return { echeance, montant, total: faits.length, citations_retrouvees: faits.filter((f) => f.controle === 'found').length };
  });
  await etape('synthèse, chronologie et échéances', async () => {
    const [a] = await titulaire.lire('ai_analyses', `select=revision,review_status,lieu_traitement,modele:data->>model,data&dossier_id=eq.${dossier}&order=revision.desc&limit=1`);
    exiger(a?.review_status === 'published' && a.lieu_traitement === 'local', a && { etat: a.review_status, lieu: a.lieu_traitement });
    const d = a.data; exiger(plat(d.summary_short).length > 40 && d.events?.length > 0 && d.deadlines?.length > 0, { resume: d.summary_short, evenements: d.events?.length, echeances: d.deadlines?.length });
    exiger(JSON.stringify(d.deadlines).includes('2027-03-15'), d.deadlines);
    return { revision: a.revision, lieu: a.lieu_traitement, resume: d.summary_short, evenements: d.events.length, echeances: d.deadlines.length, echeance_15_mars_2027: true };
  });
  await etape('les six livrables, tous leurs formats, ouvrables', async () => {
    const l = await lireLivrables(titulaire, dossier); const vus = {};
    const rev = Math.max(...l.map((x) => Number(/-r(\d+)\./.exec(x.file_name)?.[1] ?? 0)));
    for (const [nom, formats] of Object.entries(CATALOGUE)) for (const ext of formats) {
      const x = l.find((f) => f.file_name.includes(nom) && f.file_name.endsWith(`-r${rev}.${ext}`)); exiger(x, `manque ${nom}.${ext} ; présents : ${l.map((f) => f.file_name)}`);
      const r = await titulaire.fichier(x.id, 'original'); exiger(r.statut === 200, `${x.file_name} : ${r.statut}`);
      vus[`${nom}.${ext}`] = `${ouvrable(x.file_name, r.octets)}, ${r.octets.length} octets`;
    }
    return vus;
  });
  await etape('recherche dans les pièces : bonne pièce, bonne page', async () => {
    const r = await titulaire.rpc('rechercher_pieces', { p_question: 'date limite pour notifier la résiliation du contrat', p_dossier: dossier, p_limite: 5 });
    exiger(r[0]?.document_id === scan.id && r[0].page === 2, r.map((x) => ({ page: x.page, extrait: x.extrait.slice(0, 80) })));
    return { page: r[0].page, extrait: r[0].extrait.slice(0, 160) };
  });
  for (const [question, page, attendu] of [["Jusqu'à quelle date le Client peut-il notifier la résiliation du contrat de prestation ?", 2, /15 mars 2027|2027-03-15|15\/03\/2027/], ['Quel est le prix annuel de la prestation prévu au contrat ?', 3, /4 ?820,50|4 ?820\.50/]])
    await etape(`assistant : réponse exacte citant la page ${page}`, async () => {
      const r = await titulaire.assistant(dossier, question); exiger(r.statut === 200, `${r.statut} ${JSON.stringify(r.json)}`);
      const { text, sources, mode } = r.json, s = sources.map((x) => ({ piece: x.document_id === scan.id ? 'scan' : 'autre', page: x.page }));
      exiger(mode === 'local' && attendu.test(plat(text)) && s.some((x) => x.piece === 'scan' && x.page === page), { mode, text, s });
      return { question, reponse: text, sources: s, mode };
    });
}

/* ── 2. Droits d'un membre ─────────────────────────────────────────────── */
/** Tous les chemins d'accès direct ; le dossier et la pièce doivent être comme inexistants. */
async function toutRefuse(c, { support = false } = {}) {
  const v = {};
  for (const [t, q] of [['dossiers', `id=eq.${dossier}`], ...['dossier_documents', 'ai_extractions', 'ai_analyses', 'ai_jobs', 'dossier_deadlines', 'dossier_events', 'piece_textes'].map((t) => [t, `dossier_id=eq.${dossier}`])]) {
    const r = await c.appel('GET', `/rest/v1/${t}?select=*&${q}`); exiger(r.statut >= 400 || r.json.length === 0, `${t} : ${r.json?.length} ligne(s) lisibles`); v[t] = r.statut >= 400 ? r.statut : 0;
  }
  for (const [nom, chemin] of [['stockage', `/storage/v1/object/authenticated/documents/${scan.chemin}`], ['stockage_2', `/storage/v1/object/documents/${scan.chemin}`]]) { const r = await c.appel('GET', chemin); exiger(r.statut >= 400, `${nom} : ${r.statut}`); v[nom] = r.statut; }
  const s = await c.appel('POST', `/storage/v1/object/sign/documents/${scan.chemin}`, { expiresIn: 60 }); exiger(s.statut >= 400, `lien signé : ${s.statut}`); v.lien_signe = s.statut;
  for (const u of ['page', 'original']) { const r = await c.fichier(scan.id, u); exiger(r.statut === 403, `fichier ${u} : ${r.statut}`); v[`fichier_${u}`] = r.statut; }
  const q = await c.rpc('rechercher_pieces', { p_question: 'résiliation contrat', p_dossier: dossier }); exiger(q.length === 0, `recherche : ${q.length}`); v.recherche = 0;
  const g = await c.rpc('rechercher_pieces', { p_question: 'résiliation contrat' }); exiger(!g.some((x) => x.dossier_id === dossier), 'recherche générale'); v.recherche_generale = 0;
  const a = await c.assistant(dossier, 'Quel est le prix prévu au contrat ?'); exiger(a.statut === 404, `assistant : ${a.statut}`); v.assistant = a.statut;
  const m = await c.appel('PATCH', `/rest/v1/dossiers?id=eq.${dossier}`, { title: 'pirate' }, { Prefer: 'return=representation' }); exiger(m.statut >= 400 || m.json.length === 0, 'modification passée'); v.modification = m.statut >= 400 ? m.statut : 0;
  if (support) { const r = await c.rpc('assistance_consulter_dossier', { p_dossier: dossier }); exiger(r.autorise === false, r); v.assistance_consulter = r.motif; }
  return v;
}
let organisation;
if (PHASES.has('droits')) {
  const membre = new Compte('ESSAI_MEMBRE'); let m;
  const droits = (d) => titulaire.rpc('dossier_droits_regler', { p_dossier: dossier, p_equipe: null, p_membre: m, p_droits: d });
  await etape('membre invité par le titulaire, invitation acceptée', async () => {
    await membre.connexion();
    organisation = await titulaire.rpc('organisation_enregistrer', { p_nom: 'Atelier fictif' });
    for (const x of await titulaire.lire('organisation_membres', `select=id&organisation_id=eq.${organisation}&statut=neq.retire`)) await titulaire.rpc('organisation_retirer', { p_membre: x.id });
    m = await titulaire.rpc('organisation_inviter', { p_organisation: organisation, p_email: membre.email, p_role: 'membre', p_peut_creer: false });
    const i = (await membre.rpc('mes_organisations')).find((o) => o.organisation_id === organisation); exiger(i?.statut === 'invite', i);
    await membre.rpc('organisation_repondre', { p_membre: i.membre_id, p_accepter: true });
    return (await membre.rpc('mes_organisations')).map((o) => ({ role: o.role, statut: o.statut }));
  });
  await etape('membre SANS droit : tout accès direct refusé', () => toutRefuse(membre));
  await etape('membre avec « consulter » : lecture, page rendue, original refusé, dépôt et modification refusés', async () => {
    await droits(['consulter']);
    exiger((await membre.lire('dossiers', `select=id&id=eq.${dossier}`)).length === 1, 'dossier invisible');
    const p = await membre.fichier(scan.id, 'page', 2); exiger(p.statut === 200 && p.octets.subarray(1, 4).toString() === 'PNG', p.statut);
    const o = await membre.fichier(scan.id, 'original'); exiger(o.statut === 403, `original : ${o.statut}`);
    const s = await membre.appel('GET', `/storage/v1/object/authenticated/documents/${scan.chemin}`); exiger(s.statut >= 400, `stockage : ${s.statut}`);
    const u = await membre.appel('PATCH', `/rest/v1/dossiers?id=eq.${dossier}`, { title: 'x' }, { Prefer: 'return=representation' }); exiger(u.statut >= 400 || u.json.length === 0, 'modification passée');
    const f = new FormData(); f.append('', new Blob(['x']), 'x.txt'); const d = await membre.appel('POST', `/storage/v1/object/documents/${titulaire.id}/${dossier}/x.txt`, f); exiger(d.statut >= 400, `dépôt : ${d.statut}`);
    exiger((await membre.rpc('rechercher_pieces', { p_question: 'résiliation contrat', p_dossier: dossier })).length > 0, 'recherche vide');
    const a = await membre.assistant(dossier, 'Quel est le prix annuel prévu au contrat ?'); exiger(a.statut === 200, `assistant : ${a.statut} ${JSON.stringify(a.json)}`);
    return { page: `PNG, ${p.entetes.get('x-pages')} pages`, original: o.statut, stockage: s.statut, depot: d.statut, assistant: a.json.text };
  });
  await etape('membre avec « telecharger » : original identique à la pièce déposée', async () => {
    await droits(['consulter', 'telecharger']);
    const o = await membre.fichier(scan.id, 'original'); exiger(o.statut === 200 && o.octets.equals(SCAN), `${o.statut}, ${o.octets.length} octets`); return `${o.octets.length} octets identiques`;
  });
  await etape('retrait du droit en cours de session : même jeton, tout refusé aussitôt', async () => { await droits([]); return toutRefuse(membre); });
  await etape('retrait du membre de l\'organisation : tout refusé aussitôt', async () => { await droits(['consulter']); await titulaire.rpc('organisation_retirer', { p_membre: m }); return toutRefuse(membre); });
}

/* ── 3. Assistance accordée par le titulaire ───────────────────────────── */
if (PHASES.has('assistance')) {
  const aide = new Compte('ESSAI_ASSISTANCE'); let acces;
  const accorder = async (minutes) => { acces = await titulaire.rpc('assistance_accorder', { p_titulaire: titulaire.id, p_intervenant: aide.id, p_motif: 'Essai de recette : page mal lue', p_minutes: minutes, p_dossiers: [dossier] }); };
  const voit = async () => {
    const d = await aide.rpc('assistance_consulter_dossier', { p_dossier: dossier }); exiger(d.autorise === true && d.pieces.length > 0, d);
    const p = await aide.fichier(scan.id, 'page', 2); exiger(p.statut === 200 && p.octets.subarray(1, 4).toString() === 'PNG', `page : ${p.statut}`);
    const o = await aide.fichier(scan.id, 'original'); exiger(o.statut === 403, `original : ${o.statut}`);
    const s = await aide.appel('GET', `/storage/v1/object/authenticated/documents/${scan.chemin}`); exiger(s.statut >= 400, `stockage : ${s.statut}`);
    return { page: 'PNG visible', original: o.statut, stockage: s.statut };
  };
  await etape('assistance avant accord : tout refusé', async () => { await aide.connexion(); return toutRefuse(aide, { support: true }); });
  await etape('l\'assistance ne peut pas s\'accorder un accès', async () => aide.refuse('assistance_accorder', { p_titulaire: titulaire.id, p_intervenant: aide.id, p_motif: 'Essai de contournement', p_minutes: 5, p_dossiers: [dossier] }));
  await etape('pendant l\'accord : page visible, original et stockage refusés', async () => { await accorder(30); return voit(); });
  await etape('après révocation : tout refusé aussitôt', async () => { await titulaire.rpc('assistance_revoquer', { p_acces: acces }); return toutRefuse(aide, { support: true }); });
  await etape('après expiration réelle (accord de 5 minutes, horloge du serveur) : tout refusé', async () => { await accorder(5); const v = await voit(); await pause(302); return { pendant: v, apres: await toutRefuse(aide, { support: true }) }; });
}
if (PHASES.has('droits') || PHASES.has('assistance')) {
  await etape('journal : accès, refus et accords inscrits, chaîne intacte', async () => {
    const l = await titulaire.lire('journal_acces', 'select=acteur_type,action,resultat&order=rang.desc&limit=500'); const n = {};
    for (const x of l) { const k = `${x.acteur_type}/${x.action}/${x.resultat}`; n[k] = (n[k] ?? 0) + 1; }
    if (PHASES.has('assistance')) for (const k of ['support/piece_consultee/accorde', 'support/piece_consultee/refuse', 'support/piece_telechargement/refuse', 'titulaire/assistance_accordee/accorde']) exiger(n[k], `absent : ${k} ; ${JSON.stringify(n)}`);
    const v = await titulaire.rpc('journal_verifier', { p_titulaire: titulaire.id }); exiger(v.intact, v); return { lignes: v.lignes, intact: v.intact, detail: n };
  });
  await etape('journal : ajout, modification et effacement refusés au titulaire', async () => {
    const f = `titulaire_id=eq.${titulaire.id}`, r = {};
    for (const [quoi, me, ch, co] of [['modifier', 'PATCH', `?${f}`, { motif: 'x' }], ['effacer', 'DELETE', `?${f}`], ['ajouter', 'POST', '', { titulaire_id: titulaire.id }]]) { const x = await titulaire.appel(me, `/rest/v1/journal_acces${ch}`, co); exiger(x.statut >= 400, `${quoi} : ${x.statut}`); r[quoi] = x.statut; }
    r.purger = await titulaire.refuse('journal_purger', { p_avant: new Date().toISOString() });
    exiger((await titulaire.rpc('journal_verifier', { p_titulaire: titulaire.id })).intact, 'chaîne rompue'); return r;
  });
}

/* ── 4. Pannes, pause et reprise ───────────────────────────────────────── */
if (PHASES.has('pannes') && !COMPOSE) etapes.push({ etape: 'pannes du moteur et de la lecture des scans', resultat: 'NON JOUÉE', preuve: 'ESSAI_COMPOSE absent' });
else if (PHASES.has('pannes')) {
  const compose = (...a) => { const r = spawnSync(COMPOSE, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); exiger(r.status === 0, `compose ${a} : ${r.stderr}`); };
  let d2;
  const sansDoublon = async (d, pieces) => {
    const [x, a, l, n] = await Promise.all([titulaire.lire('ai_extractions', `select=document_id,status&dossier_id=eq.${d}`), titulaire.lire('ai_analyses', `select=revision&dossier_id=eq.${d}`), lireLivrables(titulaire, d), titulaire.lire('dossier_deadlines', `select=title,due_date&dossier_id=eq.${d}`)]);
    exiger(x.length === pieces && x.every((e) => e.status === 'ok'), { extractions: x.map((e) => e.status), pieces });
    for (const [q, v] of [['pièce lue deux fois', x.map((e) => e.document_id)], ['révision', a.map((e) => e.revision)], ['livrable', l.map((e) => e.file_name)], ['échéance', n.map((e) => `${e.due_date} ${e.title}`)]]) exiger(doublons(v).length === 0, { doublon: q, v });
    return { extractions: x.length, syntheses: a.length, livrables: l.length, echeances: n.length, doublons: 0 };
  };
  try {
    await etape('moteur arrêté en pleine lecture : « Analyse locale indisponible », travail gardé', async () => {
      d2 = await titulaire.creerDossier('Essai de panne (fictif)'); await titulaire.deposer(d2, 'courrier.txt', 'text/plain', COURRIER);
      await attendre('lecture commencée', async () => { const j = await travaux(titulaire, d2); return { ok: j.some((x) => x.status === 'running'), valeur: 1, vu: j.map((x) => x.status) }; }, 180, 0.5);
      compose('kill', 'moteur');
      const j = await attendre('indisponibilité', async () => { const l = await travaux(titulaire, d2); const x = l.find((e) => e.kind === 'extract'); return { ok: x.status === 'queued' && String(x.last_error).startsWith('Analyse locale indisponible'), valeur: x, vu: l.map((e) => [e.kind, e.status, e.last_error]) }; }, 300, 2);
      const e = await attendre('état affiché', async () => { const m = await titulaire.rpc('mon_analyse', { p_dossier: d2 }); return { ok: m.etat === 'indisponible', valeur: m.etat, vu: m.etat }; }, 300);
      return { travail: j.status, message: j.last_error, essais_decomptes: j.attempts, etat: e };
    });
    await etape('moteur arrêté : le reste fonctionne (dossiers, pièces, recherche), l\'assistant le dit', async () => {
      exiger((await titulaire.lire('dossiers', 'select=id&limit=5')).length > 0, 'dossiers');
      const r = await titulaire.assistant(d2, 'Quel est le montant de la facture ?'); exiger(r.statut === 503 || r.statut === 409, `${r.statut} ${JSON.stringify(r.json)}`); return { assistant: r.statut, code: r.json?.error };
    });
    await etape('moteur redémarré : reprise sans intervention, aucun doublon', async () => { compose('start', 'moteur'); await attendre('reprise', finie(titulaire, d2), ANALYSE_MAX_S); return sansDoublon(d2, 1); });
    await etape('lecture des scans arrêtée puis relancée : le scan attend, puis est lu une fois', async () => {
      compose('stop', 'ocr'); const s = await titulaire.deposer(d2, 'contrat-scanne.pdf', 'application/pdf', SCAN);
      const j = await attendre('attente', async () => { const l = await travaux(titulaire, d2); const x = l.find((e) => e.document_id === s.id); return { ok: x?.status === 'queued' && !!x.last_error, valeur: x, vu: x }; }, 240, 2);
      compose('start', 'ocr'); await attendre('reprise', finie(titulaire, d2), ANALYSE_MAX_S);
      return { message: j.last_error, essais_decomptes: j.attempts, ...(await sansDoublon(d2, 2)) };
    });
  } finally { spawnSync(COMPOSE, ['start', 'moteur', 'ocr'], { stdio: 'ignore' }); }
  await etape('pause par le titulaire : rien n\'est lu ; reprise : lu une fois', async () => {
    await titulaire.rpc('analyse_compte_regler', { p_titulaire: titulaire.id, p_active: false }); let vu;
    try {
      exiger((await titulaire.rpc('mon_analyse', { p_dossier: d2 })).dossier_active === false, 'pause non visible');
      const s = await titulaire.deposer(d2, 'note.txt', 'text/plain', Buffer.from('DOCUMENT FICTIF. Réunion fixée au 14 décembre 2026 à Marseille avec Madame Claire Exemple.'));
      await pause(75); vu = (await travaux(titulaire, d2)).filter((x) => x.document_id === s.id).map((x) => x.status); exiger(!vu.some((x) => x !== 'queued'), vu);
      exiger((await titulaire.lire('ai_extractions', `select=id&document_id=eq.${s.id}`)).length === 0, 'pièce lue pendant la pause');
      const a = await titulaire.assistant(d2, 'Quel est le montant de la facture ?'); exiger(a.statut === 409, `assistant : ${a.statut}`);
    } finally { await titulaire.rpc('analyse_compte_regler', { p_titulaire: titulaire.id, p_active: true }); }
    await titulaire.rpc('analyse_lancer', { p_dossier: d2 }); await attendre('reprise', finie(titulaire, d2), ANALYSE_MAX_S);
    return { pendant_la_pause: vu.length ? vu : 'aucun travail', ...(await sansDoublon(d2, 3)) };
  });
}
await etape('déconnexion du titulaire', async () => { const r = await titulaire.appel('POST', '/auth/v1/logout'); exiger(r.statut === 204, r.statut); return r.statut; });

const echecs = ecrire(true);
console.log(echecs ? `${echecs} étape(s) en échec` : 'Recette conforme.');
process.exit(echecs ? 1 : 0);
