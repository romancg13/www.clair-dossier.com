#!/usr/bin/env node
/**
 * Vérification de l'IMAGE CONSTRUITE de la démonstration isolée (dist/demo/, après « npm run build:demo ») :
 * l'archive réellement servie est rechargée telle quelle, puis le vrai client Supabase du site y joue le
 * parcours — connexion de chaque profil, jeu de données (13 dossiers fictifs analysés par le moteur, échéances,
 * collaborateurs, automatisation, demande de devis), analyse d'une pièce déposée par le moteur de démonstration,
 * création, dépôt, lecture, plafond, cloisonnement, console d'administration. Aucun réseau. Code de sortie 1 au premier écart.
 *
 *   node --import tsx scripts/demo/verifier.mjs [--dir=dist/demo]
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { createClient } from '@supabase/supabase-js';
import { unzipSync } from 'fflate';
import { accesMoteur } from '../../src/demo/acces-moteur.ts';
import { DEMO_COMPTES, DEMO_PASSWORD } from '../../src/demo/comptes.ts';
import { creerWorkerDemo, MENTION_DEMO } from '../../src/demo/engine/index.ts';
import { createDemoServer, createNetworkGuard, DEMO_ANON_KEY, DEMO_URL, memoryFiles, relayTarget, routeOf } from '../../src/demo/server/index.ts';

const racine = fileURLToPath(new URL('../..', import.meta.url));
const dossier = resolve(racine, process.argv.find((a) => a.startsWith('--dir='))?.slice(6) ?? 'dist/demo');
const manifeste = JSON.parse(readFileSync(join(dossier, 'manifeste.json'), 'utf8'));
const lire = (chemin) => readFileSync(join(dossier, '..', chemin));

const t0 = Date.now();
const db = await PGlite.create({ loadDataDir: new Blob([lire(manifeste.base)], { type: 'application/x-gzip' }) });
const files = memoryFiles();
if (manifeste.fichiers) for (const [k, o] of Object.entries(unzipSync(new Uint8Array(lire(manifeste.fichiers))))) await files.put(k, new Blob([o]));
const charge = Date.now() - t0;

const server = createDemoServer({ db, files });
const garde = createNetworkGuard();
// Même aiguillage que src/demo/fetch.ts.
const demoFetch = (input, init) => {
  const url = typeof input === 'string' ? input : (input.url ?? String(input));
  const relais = relayTarget(new URL(url, 'https://demonstration.example'));
  if (relais) return server.handle(new Request(relais));
  return routeOf(url) === 'demo' ? server.handle(new Request(input, init)) : Promise.resolve(garde.refuse(url));
};
const client = () => createClient(DEMO_URL, DEMO_ANON_KEY, { global: { fetch: demoFetch }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

let echecs = 0;
const verifier = (libelle, ok, detail = '') => {
  if (!ok) echecs++;
  console.log(`  ${ok ? '✔' : '✖'} ${libelle}${detail ? ` — ${detail}` : ''}`);
};

console.log(`Image ${manifeste.version} (${manifeste.migrations} migrations) rechargée en ${charge} ms`);
const sessions = {};
for (const c of DEMO_COMPTES) {
  const sb = client();
  const { data, error } = await sb.auth.signInWithPassword({ email: c.email, password: DEMO_PASSWORD });
  sessions[c.cle] = { sb, uid: data.user?.id };
  const { data: profil } = await sb.from('profiles').select('full_name').eq('id', data.user?.id ?? '').maybeSingle();
  const { data: liste } = await sb.from('dossiers').select('id').is('deleted_at', null);
  verifier(`connexion « ${c.titre} »`, !error && !!profil?.full_name, `${profil?.full_name ?? '?'}, ${liste?.length ?? 0} dossier(s) visibles`);
}

// ── Jeu de données de l'image ────────────────────────────────────────────────
const DERNIERE = '20261202110000_etat_dossiers.sql';
verifier('toutes les migrations du dépôt sont dans l’image', manifeste.derniere_migration === DERNIERE && manifeste.migrations >= 45, `${manifeste.migrations} migrations, dernière : ${manifeste.derniere_migration}`);
const service = accesMoteur(server, files);
verifier('interrupteur d’analyse sur « ouvert »', (await service.sql('select mode from public.ai_auto_gate where id = 1'))[0]?.mode === 'ouvert');

const compter = async (cle) => (await sessions[cle].sb.from('dossiers').select('id,status,user_id').is('deleted_at', null)).data ?? [];
const parProfil = Object.fromEntries(await Promise.all(['artisan', 'pme', 'avocat', 'sans-abonnement', 'nouveau'].map(async (c) => [c, await compter(c)])));
verifier(
  '13 dossiers fictifs : Artisan 5, PME 5, Cabinet 3 ; sans abonnement 1 ; nouveau client 0',
  parProfil.artisan.length === 5 && parProfil.pme.length === 5 && parProfil.avocat.length === 3 && parProfil['sans-abonnement'].length === 1 && parProfil.nouveau.length === 0,
  Object.entries(parProfil).map(([c, l]) => `${c} ${l.length}`).join(', '),
);
const accord = async (cle) => (await sessions[cle].sb.rpc('my_ai_account')).data?.[0] ?? {};
const accords = Object.fromEntries(await Promise.all(['artisan', 'pme', 'avocat', 'nouveau', 'sans-abonnement'].map(async (c) => [c, await accord(c)])));
verifier(
  'analyse automatique : acceptée par Artisan, PME et Cabinet ; rien d’accepté pour le nouveau client ; non éligible sans abonnement',
  ['artisan', 'pme', 'avocat'].every((c) => accords[c].enabled === true && accords[c].gate_allows === true) && accords.nouveau.enabled === false && accords.nouveau.eligible === true && accords.nouveau.gate_allows === true && accords['sans-abonnement'].eligible === false,
);

const { sb: artisan, uid: idArtisan } = sessions.artisan;
const etats = (await artisan.rpc('my_dossiers_state')).data ?? [];
const statuts = parProfil.artisan.map((d) => d.status);
verifier(
  'Artisan : un brouillon, un dossier archivé, un dossier en cours d’analyse, des résultats publiés',
  statuts.includes('brouillon') && statuts.includes('archive') && etats.filter((e) => e.en_cours > 0).length === 1 && etats.filter((e) => e.publie_le && e.en_cours === 0).length >= 2,
  `${etats.filter((e) => e.en_cours > 0).length} en cours, ${etats.filter((e) => e.publie_le).length} publié(s)`,
);
const jourLocal = (n) => {
  const d = new Date();
  const j = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
  return `${j.getFullYear()}-${String(j.getMonth() + 1).padStart(2, '0')}-${String(j.getDate()).padStart(2, '0')}`;
};
const echeances = ((await artisan.from('dossier_deadlines').select('due_date').eq('done', false)).data ?? []).map((e) => e.due_date);
verifier(
  'Artisan : une échéance en retard, une cette semaine, une à 30 jours (dates relatives au jour de la construction)',
  echeances.some((d) => d < jourLocal(0)) && echeances.some((d) => d >= jourLocal(0) && d <= jourLocal(7)) && echeances.some((d) => d >= jourLocal(28) && d <= jourLocal(31)),
  echeances.sort().join(', '),
);

// Les six documents d'un dossier publié : présents, lisibles par lien signé, au bon format.
const publie = etats.find((e) => e.publie_le && e.en_cours === 0)?.dossier_id;
const livrables = (await artisan.from('dossier_documents').select('file_name,file_path').eq('dossier_id', publie ?? '').eq('kind', 'deliverable').is('deleted_at', null)).data ?? [];
const ouvrir = async (sb, chemin) => {
  const { data } = await sb.storage.from('documents').createSignedUrl(chemin, 60);
  const res = data ? await demoFetch(`https://demonstration.example/demo/fichier.html?t=${new URL(data.signedUrl).searchParams.get('token')}`) : null;
  return res?.ok ? new Uint8Array(await res.arrayBuffer()) : new Uint8Array();
};
const entete = (o) => String.fromCharCode(...o.slice(0, 4));
const formats = { pdf: '%PDF', docx: 'PK\u0003\u0004', xlsx: 'PK\u0003\u0004', ics: 'BEGI' };
let ouverts = 0;
for (const l of livrables) {
  const attendu = formats[l.file_name.split('.').pop()];
  const o = await ouvrir(artisan, l.file_path);
  if (o.length > 0 && (!attendu || entete(o) === attendu)) ouverts++;
}
const extensions = new Set(livrables.map((l) => l.file_name.split('.').pop()));
verifier('six documents publiés par le moteur : 13 fichiers ouvrables (PDF, DOCX, XLSX, CSV, ICS)', livrables.length === 13 && ouverts === 13 && ['pdf', 'docx', 'xlsx', 'csv', 'ics'].every((e) => extensions.has(e)), `${ouverts} / ${livrables.length} — ${[...extensions].sort().join(', ')}`);
const resume = (await artisan.from('ai_analyses').select('data').eq('dossier_id', publie ?? '').order('revision', { ascending: false }).limit(1)).data?.[0]?.data;
verifier('le résumé garde la mention « lecture par règles, sans modèle d’IA »', JSON.stringify(resume ?? '').includes(MENTION_DEMO));

// Le dossier « en cours d'analyse » : ses travaux, mis en file par la base, sont menés à terme par le moteur.
const moteur = creerWorkerDemo({ ...service, utilisateur: () => idArtisan, delais: { lectureMs: 0, syntheseMs: 0, avantSyntheseMs: 0, sondeMs: 0 } });
const enCours = etats.find((e) => e.en_cours > 0)?.dossier_id;
await moteur.vider();
const apres = ((await artisan.rpc('my_dossiers_state')).data ?? []).find((e) => e.dossier_id === enCours);
const autres = (await service.sql(`select count(*)::int as n from public.ai_jobs where user_id <> $1 and status = 'queued'`, [idArtisan]))[0].n;
verifier('dossier « en cours d’analyse » : terminé par le moteur à la visite de son titulaire, les autres comptes attendent la leur', !!apres?.publie_le && apres.en_cours === 0 && apres.echecs === 0 && autres > 0, `${autres} travail(aux) en file pour les autres comptes`);

const { sb: pme, uid: idPme } = sessions.pme;
const membres = (await pme.rpc('list_account_members')).data ?? [];
const auto = (await pme.from('client_automations').select('action,frequence,jour,heure,status,runs')).data ?? [];
const bilan = (await pme.from('client_notifications').select('kind').eq('kind', 'bilan').is('read_at', null)).data ?? [];
const devis = (await pme.from('quote_requests').select('status')).data ?? [];
verifier(
  'PME : un collaborateur actif (éditeur), une invitation en attente, un bilan chaque lundi à 8 h déjà exécuté une fois et notifié, une demande de devis envoyée',
  membres.some((m) => m.status === 'actif' && m.role === 'editeur') && membres.some((m) => m.status === 'invite') &&
    auto.length === 1 && auto[0].action === 'bilan_dossiers' && auto[0].frequence === 'hebdo' && auto[0].jour === 1 && auto[0].heure === 8 && auto[0].status === 'active' && auto[0].runs === 1 &&
    bilan.length === 1 && devis.length === 1 && devis[0].status === 'envoyee',
);

// ── Parcours du nouveau client : accord unique, création, dépôt, analyse ─────
const { sb: nouveau, uid } = sessions.nouveau;
const creer = (n) => nouveau.from('dossiers').insert({ user_id: uid, typology: 'autre', title: `Vérification ${n}`, answers: {}, status: 'transmis' }).select('id').single();
const acceptation = await nouveau.rpc('accept_ai_account', { p_terms_version: 'ia-2026-11' });
const premier = await creer(1);
verifier('création d’un dossier (compte vide)', !acceptation.error && !premier.error && !!premier.data?.id);
const chemin = `${uid}/${premier.data?.id}/1-piece.pdf`;
const depot = await nouveau.storage.from('documents').upload(chemin, new File([new Uint8Array([37, 80, 68, 70, 45])], 'piece.pdf', { type: 'application/pdf' }), { upsert: false });
const ligne = await nouveau.from('dossier_documents').insert({ dossier_id: premier.data?.id, user_id: uid, file_path: chemin, file_name: 'piece.pdf', size_bytes: 5, kind: 'piece' });
verifier('dépôt d’un fichier', !depot.error && !ligne.error && (await nouveau.storage.from('documents').exists(chemin)).data === true);
const signe = await nouveau.storage.from('documents').createSignedUrl(chemin, 60);
const jeton = signe.data ? new URL(signe.data.signedUrl).searchParams.get('token') : '';
const lu = await demoFetch(`https://demonstration.example/demo/fichier.html?t=${jeton}`);
verifier('lecture par lien signé (page relais)', lu.status === 200 && (await lu.arrayBuffer()).byteLength === 5);

const texte = 'Atelier Exemple SARL\nFacture n° F-0001\nFait à Ville-Fictive, le 3 novembre 2026\nMontant total TTC de 1 200,00 €.\nÀ régler au plus tard le 15 décembre 2026.\nDocument fictif de vérification.\n';
const cheminTexte = `${uid}/${premier.data?.id}/2-facture.txt`;
await nouveau.storage.from('documents').upload(cheminTexte, new File([texte], 'facture.txt', { type: 'text/plain' }), { upsert: false });
await nouveau.from('dossier_documents').insert({ dossier_id: premier.data?.id, user_id: uid, file_path: cheminTexte, file_name: 'facture.txt', size_bytes: texte.length, kind: 'piece' });
const enFile = ((await nouveau.rpc('my_dossiers_state')).data ?? []).find((e) => e.dossier_id === premier.data?.id);
await creerWorkerDemo({ ...service, utilisateur: () => uid, delais: { lectureMs: 0, syntheseMs: 0, avantSyntheseMs: 0, sondeMs: 0 } }).vider();
const fini = ((await nouveau.rpc('my_dossiers_state')).data ?? []).find((e) => e.dossier_id === premier.data?.id);
const produits = (await nouveau.from('dossier_documents').select('id').eq('dossier_id', premier.data?.id ?? '').eq('kind', 'deliverable').is('deleted_at', null)).data ?? [];
const avis = (await nouveau.from('client_notifications').select('kind').eq('kind', 'documents')).data ?? [];
verifier(
  'pièce déposée après l’accord : mise en file par la base, lue par le moteur, six documents publiés, notification',
  enFile?.en_cours > 0 && fini?.en_cours === 0 && !!fini?.publie_le && produits.length === 13 && avis.length === 1,
  `${enFile?.en_cours ?? 0} travail(aux) en file, puis ${produits.length} fichiers publiés`,
);

let refus = null;
for (let n = 2; n <= 6 && !refus; n++) refus = (await creer(n)).error;
verifier('plafond de l’offre Essentiel (5 dossiers) : 6e refusé par la base', /DOSSIER_QUOTA_EXCEEDED/.test(refus?.message ?? ''), refus?.message ?? 'aucun refus');

const chezLui = await artisan.from('dossiers').select('id').eq('id', premier.data?.id ?? '');
const fichierVu = await artisan.storage.from('documents').exists(chemin);
verifier('cloisonnement : un autre profil ne voit ni le dossier ni le fichier', chezLui.data?.length === 0 && fichierVu.data === false);
const collab = await sessions.collaborateur.sb.from('dossiers').select('user_id');
verifier('collaborateur : voit les dossiers du compte PME, et seulement eux', collab.data?.length === parProfil.pme.length && collab.data.every((d) => d.user_id === idPme));

const { sb: admin } = sessions.admin;
const tous = await admin.from('dossiers').select('user_id');
const supervision = await admin.rpc('admin_supervision_overview');
const demandes = await admin.from('quote_requests').select('id,status');
const etude = await admin.rpc('admin_set_quote_request_status', { p_id: demandes.data?.[0]?.id, p_status: 'en_etude' });
verifier(
  'console d’administration : tous les comptes visibles, supervision accessible, demandes de devis lues et suivies',
  (await admin.rpc('is_super_admin')).data === true && new Set(tous.data?.map((d) => d.user_id)).size >= 4 && !supervision.error && demandes.data?.length === 1 && !etude.error,
);
verifier('console d’administration refusée à un client', !!(await artisan.rpc('admin_supervision_overview')).error);

await client().from('dossiers').select('id');
verifier('aucune requête vers un Supabase réel', garde.refused === 0, `${garde.refused} refusée(s)`);
verifier('un hôte Supabase réel serait refusé', routeOf('https://buzgokfmxpmyceppvjpp.supabase.co/rest/v1/dossiers') === 'refuse');

await db.close();
console.log(echecs ? `\n${echecs} écart(s).` : '\nImage de démonstration conforme.');
process.exit(echecs ? 1 : 0);
