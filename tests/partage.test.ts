// Partage vers l'application (Android) : manifeste, section dédiée du service worker, fichiers gardés
// le temps de la navigation seulement, et suppression de compte (logique pure).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as partage from '../src/lib/partage.ts';
import { ACCEPTED_EXTENSIONS, ACCEPTED_MIME_TYPES } from '../packages/core/src/index.ts';
import { isPrivatePath } from '../src/lib/seo.tsx';
import { appShellRoutes } from '../scripts/prerender.ts';
import { MOT_SUPPRESSION, confirmationValide, corpsSuppression, messageErreurSuppression, requeteSuppression } from '../src/lib/suppression-compte.ts';

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sw = lire('public/sw.js');
const section = sw.slice(sw.indexOf("PARTAGE VERS L'APPLICATION (début)"), sw.indexOf("PARTAGE VERS L'APPLICATION (fin)"));

test('manifeste : share_target en POST multipart vers une route privée de l’application, formats du dépôt habituel', () => {
  const cible = JSON.parse(lire('public/manifest.webmanifest')).share_target;
  assert.equal(cible.action, partage.PARTAGE_CHEMIN);
  assert.equal(cible.method, 'POST');
  assert.equal(cible.enctype, 'multipart/form-data');
  assert.equal(cible.params.files.length, 1);
  assert.equal(cible.params.files[0].name, partage.PARTAGE_CHAMP);
  assert.deepEqual(
    [...cible.params.files[0].accept].sort(),
    [...ACCEPTED_MIME_TYPES, ...ACCEPTED_EXTENSIONS.map((e) => `.${e}`)].sort(),
  );
  assert.ok(isPrivatePath(partage.PARTAGE_CHEMIN), 'jamais indexée');
  assert.ok(appShellRoutes({}).includes(partage.PARTAGE_CHEMIN), 'servie en 200 après la redirection');
  assert.match(lire('src/App.tsx'), /path="dossier\/ajouter"\s+element=\{\s*<RequireAuth>/, 'connexion exigée, puis retour (paramètre next)');
});

test('service worker : section séparée en fin de fichier, mêmes constantes que la page', () => {
  assert.ok(section.length > 0 && sw.trimEnd().endsWith("PARTAGE VERS L'APPLICATION (fin) ─────────────────────────"));
  for (const [nom, valeur] of Object.entries({
    PARTAGE_CHEMIN: partage.PARTAGE_CHEMIN,
    PARTAGE_CHAMP: partage.PARTAGE_CHAMP,
    PARTAGE_BASE: partage.PARTAGE_BASE,
    PARTAGE_MAGASIN: partage.PARTAGE_MAGASIN,
    PARTAGE_CLE: partage.PARTAGE_CLE,
  })) assert.ok(section.includes(`const ${nom} = '${valeur}';`), nom);
});

test('service worker : les fichiers partagés ne touchent jamais le cache, seule la requête de partage est interceptée', () => {
  const code = section.replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /caches\.|\.addAll\(|cache\.put\(/, 'aucun cache, partagé ou durable');
  assert.match(code, /r\.method !== 'POST'\) return;/);
  assert.match(code, /!== PARTAGE_CHEMIN\) return;/);
  assert.match(code, /u\.origin !== self\.location\.origin/);
  assert.match(code, /Response\.redirect\(new URL\(`\$\{PARTAGE_CHEMIN\}\?partage=\$\{recu\}`, self\.location\.origin\)\.href, 303\)/);
  assert.match(code, /magasin\.clear\(\);\s*magasin\.add\(valeur, PARTAGE_CLE\);/, 'un seul partage gardé : le nouveau remplace l’ancien');
});

test('service worker exécuté : un POST de partage range les fichiers puis redirige ; tout autre POST passe', async () => {
  const ecoutes: Record<string, ((e: unknown) => void)[]> = {};
  const rangement = new Map<string, unknown>();
  const requeteIdb = <T,>(resultat: T) => {
    const r: { result: T; onsuccess?: () => void; onupgradeneeded?: () => void } = { result: resultat };
    queueMicrotask(() => { r.onupgradeneeded?.(); r.onsuccess?.(); });
    return r;
  };
  const base = {
    createObjectStore: () => undefined,
    close: () => undefined,
    transaction: () => {
      const t: { oncomplete?: () => void; objectStore: () => { clear: () => void; add: (v: unknown, k: string) => void } } = {
        objectStore: () => ({ clear: () => rangement.clear(), add: (v, k) => { rangement.set(k, v); queueMicrotask(() => t.oncomplete?.()); } }),
      };
      return t;
    },
  };
  const contexte = vm.createContext({
    self: { addEventListener: (type: string, f: (e: unknown) => void) => (ecoutes[type] ??= []).push(f), location: { origin: 'https://app.test' } },
    caches: { open: async () => ({ addAll: async () => undefined }), keys: async () => [], match: async () => undefined },
    indexedDB: { open: () => requeteIdb(base) },
    URL, Response, File, Date, Promise, fetch: async () => new Response('reseau'),
  });
  vm.runInContext(sw, contexte);
  const envoyer = (requete: Request) => {
    let reponse: Promise<Response> | undefined;
    for (const f of ecoutes.fetch) f({ request: requete, respondWith: (p: Promise<Response>) => (reponse = Promise.resolve(p)) });
    return reponse;
  };
  const corps = new FormData();
  corps.append('fichiers', new File(['%PDF-1.7'], 'facture.pdf', { type: 'application/pdf' }));
  corps.append('fichiers', new File([], 'vide.pdf'));
  corps.append('title', 'ignoré');
  const reponse = await envoyer(new Request('https://app.test/dossier/ajouter', { method: 'POST', body: corps }))!;
  assert.equal(reponse.status, 303);
  assert.equal(reponse.headers.get('location'), 'https://app.test/dossier/ajouter?partage=1');
  const range = rangement.get(partage.PARTAGE_CLE) as { le: number; fichiers: File[] };
  assert.deepEqual(range.fichiers.map((f) => f.name), ['facture.pdf'], 'fichier vide écarté');
  assert.equal(partage.fichiersValables(range, range.le + 1000).length, 1, 'la page relit ce que le service worker a rangé');
  // Autres requêtes POST (API, autre chemin, autre origine) : aucune interception.
  assert.equal(envoyer(new Request('https://app.test/api/x', { method: 'POST', body: 'x' })), undefined);
  assert.equal(envoyer(new Request('https://ailleurs.test/dossier/ajouter', { method: 'POST', body: 'x' })), undefined);
});

test('page : un partage périmé, futur ou mal formé ne rend aucun fichier', () => {
  const f = new File(['abc'], 'a.pdf');
  const t = 1_800_000_000_000;
  assert.deepEqual(partage.fichiersValables({ le: t, fichiers: [f] }, t + 60_000), [f]);
  assert.deepEqual(partage.fichiersValables({ le: t, fichiers: [f] }, t + partage.PARTAGE_VALIDITE_MS + 1), []);
  assert.deepEqual(partage.fichiersValables({ le: t + 3_600_000, fichiers: [f] }, t), []);
  assert.deepEqual(partage.fichiersValables({ le: t, fichiers: [f, 'texte', new File([], 'vide.pdf'), null] }, t), [f]);
  for (const mauvais of [null, undefined, 'x', {}, { le: 'hier', fichiers: [f] }, { le: t, fichiers: f }]) assert.deepEqual(partage.fichiersValables(mauvais, t), []);
});

test('page : lecture puis effacement immédiat, dans la même transaction ; passage en mémoire vers « Nouveau dossier »', async () => {
  const source = lire('src/lib/partage.ts');
  assert.match(source, /transaction\(PARTAGE_MAGASIN, 'readwrite'\)[^]*lecture\.onsuccess = \(\) => \{\s*lu = lecture\.result;\s*magasin\.delete\(PARTAGE_CLE\);/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|caches\./);
  assert.deepEqual(await partage.prendrePartage(), [], 'sans IndexedDB (ou sans partage) : liste vide, pas d’erreur');
  const f = new File(['abc'], 'a.pdf');
  partage.confierAuNouveauDossier([f]);
  assert.deepEqual(partage.fichiersConfies(), [f]);
  partage.confierAuNouveauDossier([]);
  assert.deepEqual(partage.fichiersConfies(), []);
  assert.equal(partage.tailleLisible(512), '512 o');
  assert.equal(partage.tailleLisible(20 * 1024), '20 Ko');
  assert.equal(partage.tailleLisible(3.44 * 1024 * 1024), '3,4 Mo');
});

test('suppression de compte : mot exact (tolérance du serveur), corps attendu par la fonction, erreurs lisibles', () => {
  assert.match(lire('supabase/functions/delete-account/index.ts'), new RegExp(`const CONFIRMATION = '${MOT_SUPPRESSION}';`));
  assert.deepEqual(corpsSuppression(), { confirm: 'SUPPRIMER' });
  for (const ok of ['SUPPRIMER', ' supprimer ', 'Supprimer']) assert.equal(confirmationValide(ok), true, ok);
  for (const non of ['', 'SUPPRIME', 'SUPPRIMER MON COMPTE', 'oui', 'SUPPR1MER']) assert.equal(confirmationValide(non), false, non);
  const c = 'contact@exemple.fr';
  assert.match(messageErreurSuppression(401, c), /session a expiré/);
  assert.match(messageErreurSuppression(400, c), /SUPPRIMER/);
  assert.match(messageErreurSuppression(404, c), /contact@exemple\.fr/);
  assert.match(messageErreurSuppression(undefined, c), /n’a pas pu être confirmée/);
  assert.match(messageErreurSuppression(500, c), /n’a pas pu être terminée[^]*contact@exemple\.fr/);
  // Le composant : bouton inactif tant que le mot n'est pas saisi, appel de la bonne fonction, déconnexion puis accueil.
  const composant = lire('src/components/account/DeleteAccount.tsx');
  assert.match(composant, /disabled=\{!valide \|\| enCours\}/);
  assert.match(composant, /requeteSuppression\([^]*await fetch\(url, init\)/);
  // Requête : bonne adresse, jeton de l'utilisateur, et seulement les en-têtes que la fonction accepte (CORS).
  const { url, init } = requeteSuppression('https://x.supabase.co/', 'anon', 'JETON');
  assert.equal(url, 'https://x.supabase.co/functions/v1/delete-account');
  assert.equal(init.method, 'POST');
  assert.deepEqual(JSON.parse(init.body as string), { confirm: 'SUPPRIMER' });
  const entetes = init.headers as Record<string, string>;
  assert.equal(entetes.authorization, 'Bearer JETON');
  const acceptes = /'Access-Control-Allow-Headers': '([^']+)'/.exec(lire('supabase/functions/delete-account/index.ts'))![1].split(/,\s*/);
  for (const nom of Object.keys(entetes)) assert.ok(acceptes.includes(nom), `en-tête ${nom} refusé par la fonction`);
  assert.match(composant, /signOut\([^]*navigate\('\/', \{ replace: true \}\)/);
  assert.match(lire('src/pages/Account.tsx'), /<DeleteAccount \/>/);
});
