#!/usr/bin/env node
/**
 * Vérification de l'IMAGE CONSTRUITE de la démonstration isolée (dist/demo/, après « npm run build:demo ») :
 * l'archive réellement servie est rechargée telle quelle, puis le vrai client Supabase du site y joue le
 * parcours — connexion de chaque profil, liste, création, dépôt, lecture, plafond, cloisonnement, console
 * d'administration. Aucun réseau. Code de sortie 1 au premier écart.
 *
 *   node --import tsx scripts/demo/verifier.mjs [--dir=dist/demo]
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { createClient } from '@supabase/supabase-js';
import { unzipSync } from 'fflate';
import { DEMO_COMPTES, DEMO_PASSWORD } from '../../src/demo/comptes.ts';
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

const { sb: nouveau, uid } = sessions.nouveau;
const creer = (n) => nouveau.from('dossiers').insert({ user_id: uid, typology: 'autre', title: `Vérification ${n}`, answers: {}, status: 'transmis' }).select('id').single();
const premier = await creer(1);
verifier('création d’un dossier (compte vide)', !premier.error && !!premier.data?.id);
const chemin = `${uid}/${premier.data?.id}/1-piece.pdf`;
const depot = await nouveau.storage.from('documents').upload(chemin, new File([new Uint8Array([37, 80, 68, 70, 45])], 'piece.pdf', { type: 'application/pdf' }), { upsert: false });
const ligne = await nouveau.from('dossier_documents').insert({ dossier_id: premier.data?.id, user_id: uid, file_path: chemin, file_name: 'piece.pdf', size_bytes: 5, kind: 'piece' });
verifier('dépôt d’un fichier', !depot.error && !ligne.error && (await nouveau.storage.from('documents').exists(chemin)).data === true);
const signe = await nouveau.storage.from('documents').createSignedUrl(chemin, 60);
const jeton = signe.data ? new URL(signe.data.signedUrl).searchParams.get('token') : '';
const lu = await demoFetch(`https://demonstration.example/demo/fichier.html?t=${jeton}`);
verifier('lecture par lien signé (page relais)', lu.status === 200 && (await lu.arrayBuffer()).byteLength === 5);

let refus = null;
for (let n = 2; n <= 6 && !refus; n++) refus = (await creer(n)).error;
verifier('plafond de l’offre Essentiel (5 dossiers) : 6e refusé par la base', /DOSSIER_QUOTA_EXCEEDED/.test(refus?.message ?? ''), refus?.message ?? 'aucun refus');

const { sb: artisan } = sessions.artisan;
const chezLui = await artisan.from('dossiers').select('id').eq('id', premier.data?.id ?? '');
const fichierVu = await artisan.storage.from('documents').exists(chemin);
verifier('cloisonnement : un autre profil ne voit ni le dossier ni le fichier', chezLui.data?.length === 0 && fichierVu.data === false);
const collab = await sessions.collaborateur.sb.from('dossiers').select('user_id');
verifier('collaborateur : voit les dossiers du compte PME, et seulement eux', collab.data?.length > 0 && collab.data.every((d) => d.user_id === sessions.pme.uid));

const { sb: admin } = sessions.admin;
const tous = await admin.from('dossiers').select('user_id');
const supervision = await admin.rpc('admin_supervision_overview');
verifier('console d’administration : tous les comptes visibles, supervision accessible', (await admin.rpc('is_super_admin')).data === true && new Set(tous.data?.map((d) => d.user_id)).size >= 4 && !supervision.error);
verifier('console d’administration refusée à un client', !!(await artisan.rpc('admin_supervision_overview')).error);

await client().from('dossiers').select('id');
verifier('aucune requête vers un Supabase réel', garde.refused === 0, `${garde.refused} refusée(s)`);
verifier('un hôte Supabase réel serait refusé', routeOf('https://buzgokfmxpmyceppvjpp.supabase.co/rest/v1/dossiers') === 'refuse');

await db.close();
console.log(echecs ? `\n${echecs} écart(s).` : '\nImage de démonstration conforme.');
process.exit(echecs ? 1 : 0);
