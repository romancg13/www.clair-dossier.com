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
  assert.match(code, /Response\.redirect\(new URL\(`\$\{PARTAGE_CHEMIN\}\?partage=\$\{recu\}\$\{suite\}`, self\.location\.origin\)\.href, 303\)/);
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
  assert.deepEqual(Array.from(range.fichiers, (f) => f.name), ['facture.pdf'], 'fichier vide écarté'); // tableau créé dans le contexte du service worker
  assert.equal(partage.fichiersValables(range, range.le + 1000).length, 1, 'la page relit ce que le service worker a rangé');
  // Autres requêtes POST (API, autre chemin, autre origine) : aucune interception.
  assert.equal(envoyer(new Request('https://app.test/api/x', { method: 'POST', body: 'x' })), undefined);
  assert.equal(envoyer(new Request('https://ailleurs.test/dossier/ajouter', { method: 'POST', body: 'x' })), undefined);
});

/** Fausse IndexedDB réduite à ce qu'utilisent le service worker et la page (un magasin, une clé). */
function fausseIdb(rangement: Map<string, unknown>) {
  type Requete = { result?: unknown; onsuccess?: () => void; onupgradeneeded?: () => void };
  const base = {
    createObjectStore: () => undefined,
    close: () => undefined,
    transaction: () => {
      const t: { oncomplete?: () => void; objectStore: () => unknown } = {
        objectStore: () => ({
          clear: () => rangement.clear(),
          add: (v: unknown, k: string) => void rangement.set(k, v),
          delete: (k: string) => void rangement.delete(k),
          get: (k: string) => {
            const r: Requete = {};
            queueMicrotask(() => { r.result = rangement.get(k); r.onsuccess?.(); });
            return r;
          },
        }),
      };
      setTimeout(() => t.oncomplete?.(), 0); // après les opérations (microtâches) de la transaction
      return t;
    },
  };
  return {
    open: () => {
      const r: Requete = { result: base };
      queueMicrotask(() => { r.onupgradeneeded?.(); r.onsuccess?.(); });
      return r;
    },
  };
}

/** Service worker réel exécuté avec une fausse IndexedDB ; rend de quoi lui envoyer des évènements. */
function lancerServiceWorker(rangement: Map<string, unknown>) {
  const ecoutes: Record<string, ((e: unknown) => void)[]> = {};
  const contexte = vm.createContext({
    self: { addEventListener: (type: string, f: (e: unknown) => void) => (ecoutes[type] ??= []).push(f), location: { origin: 'https://app.test' }, clients: { claim: async () => undefined } },
    caches: { open: async () => ({ addAll: async () => undefined }), keys: async () => [], match: async () => undefined },
    indexedDB: fausseIdb(rangement),
    URL, Response, File, Date, Promise, Number, Infinity, fetch: async () => new Response('reseau'),
  });
  vm.runInContext(sw, contexte);
  const emettre = async (type: string, evenement: Record<string, unknown>) => {
    const attentes: Promise<unknown>[] = [];
    let reponse: Promise<Response> | undefined;
    for (const f of ecoutes[type] ?? []) f({ ...evenement, waitUntil: (p: Promise<unknown>) => attentes.push(p), respondWith: (p: Promise<Response>) => (reponse = Promise.resolve(p)) });
    await Promise.all(attentes);
    return reponse;
  };
  return { emettre };
}

test('service worker exécuté : nombre et taille bornés — 20 fichiers, 25 Mo par fichier, le reste est écarté et annoncé', async () => {
  const rangement = new Map<string, unknown>();
  const { emettre } = lancerServiceWorker(rangement);
  const corps = new FormData();
  for (let i = 0; i < partage.PARTAGE_MAX_FICHIERS + 3; i++) corps.append('fichiers', new File(['%PDF-1.7'], `piece-${i}.pdf`));
  const reponse = await emettre('fetch', { request: new Request('https://app.test/dossier/ajouter', { method: 'POST', body: corps }) });
  assert.equal(reponse!.headers.get('location'), `https://app.test/dossier/ajouter?partage=${partage.PARTAGE_MAX_FICHIERS}&ecartes=3`);
  assert.equal((rangement.get(partage.PARTAGE_CLE) as { fichiers: File[] }).fichiers.length, partage.PARTAGE_MAX_FICHIERS);
  // Un fichier de plus de 25 Mo n'est pas gardé.
  const gros = new FormData();
  gros.append('fichiers', new File([new Uint8Array(partage.PARTAGE_MAX_OCTETS_FICHIER + 1)], 'gros.pdf'));
  gros.append('fichiers', new File(['%PDF-1.7'], 'petit.pdf'));
  const r2 = await emettre('fetch', { request: new Request('https://app.test/dossier/ajouter', { method: 'POST', body: gros }) });
  assert.equal(r2!.headers.get('location'), 'https://app.test/dossier/ajouter?partage=1&ecartes=1');
  assert.deepEqual(Array.from((rangement.get(partage.PARTAGE_CLE) as { fichiers: File[] }).fichiers, (f) => f.name), ['petit.pdf']);
  // Envoi annoncé au-delà de la borne totale : refusé sans être lu, rien n'est rangé de plus.
  rangement.clear();
  const annonce = { method: 'POST', url: 'https://app.test/dossier/ajouter', headers: new Headers({ 'content-length': String(partage.PARTAGE_MAX_OCTETS + 2 * 1024 * 1024) }), formData: async () => { throw new Error('ne doit pas être lu'); } };
  const r3 = await emettre('fetch', { request: annonce });
  assert.equal(r3!.headers.get('location'), 'https://app.test/dossier/ajouter?partage=0&ecartes=1');
  assert.equal(rangement.size, 0);
  // Mêmes bornes des deux côtés.
  for (const [nom, valeur] of Object.entries({ PARTAGE_MAX_FICHIERS: '20', PARTAGE_MAX_OCTETS_FICHIER: '25 * 1024 * 1024', PARTAGE_MAX_OCTETS: '200 * 1024 * 1024', PARTAGE_VALIDITE_MS: '30 * 60 * 1000' })) {
    assert.ok(section.includes(`const ${nom} = ${valeur};`) && lire('src/lib/partage.ts').includes(`export const ${nom} = ${valeur};`), nom);
  }
});

test('service worker exécuté : un partage jamais ouvert est effacé après 30 minutes, à l’activation et à chaque navigation', async () => {
  const rangement = new Map<string, unknown>();
  const { emettre } = lancerServiceWorker(rangement);
  const f = new File(['abc'], 'a.pdf');
  const navigation = { request: { method: 'GET', mode: 'navigate', url: 'https://app.test/connexion' } };
  const vieux = { le: Date.now() - 40 * 86_400_000, fichiers: [f] };
  rangement.set(partage.PARTAGE_CLE, vieux);
  await emettre('activate', {});
  assert.equal(rangement.size, 0, 'activation : enregistrement de 40 jours effacé');
  rangement.set(partage.PARTAGE_CLE, { le: Date.now() - partage.PARTAGE_VALIDITE_MS - 1000, fichiers: [f] });
  await emettre('fetch', navigation);
  assert.equal(rangement.size, 0, 'navigation : enregistrement de plus de 30 minutes effacé');
  for (const malForme of ['texte', { fichiers: [f] }, { le: Date.now() + 3_600_000, fichiers: [f] }]) {
    rangement.set(partage.PARTAGE_CLE, malForme);
    await emettre('fetch', navigation);
    assert.equal(rangement.size, 0, 'mal formé ou daté du futur : effacé');
  }
  // Un partage récent (l'utilisateur est en train de se connecter) est gardé.
  rangement.set(partage.PARTAGE_CLE, { le: Date.now() - 60_000, fichiers: [f] });
  await emettre('activate', {});
  await emettre('fetch', navigation);
  assert.equal(rangement.size, 1);
  // Une requête qui n'est pas une navigation ne déclenche rien.
  rangement.set(partage.PARTAGE_CLE, vieux);
  await emettre('fetch', { request: { method: 'GET', mode: 'cors', url: 'https://app.test/assets/x.js' } });
  assert.equal(rangement.size, 1);
});

test('page : les fichiers lus restent ceux du compte — changement de compte, dépôt terminé ou déconnexion → plus rien', async () => {
  const rangement = new Map<string, unknown>();
  const f = new File(['abc'], 'convocation.pdf');
  (globalThis as { indexedDB?: unknown }).indexedDB = fausseIdb(rangement);
  try {
    partage.oublierPartage();
    await new Promise((r) => setTimeout(r, 5));
    rangement.set(partage.PARTAGE_CLE, { le: Date.now(), fichiers: [f] });
    // Compte A : lecture, magasin vidé ; le second montage (mode strict) reçoit le même résultat.
    assert.deepEqual(await partage.prendrePartage('compte-a'), [f]);
    assert.equal(rangement.size, 0, 'lu puis effacé aussitôt');
    assert.deepEqual(await partage.prendrePartage('compte-a'), [f]);
    partage.confierAuNouveauDossier([f], 'compte-a');
    assert.deepEqual(partage.fichiersConfies('compte-a'), [f]);
    // Compte B dans la même fenêtre (sans rechargement) : ni les fichiers lus, ni les fichiers confiés.
    assert.deepEqual(partage.fichiersConfies('compte-b'), []);
    assert.deepEqual(partage.fichiersConfies(undefined), []);
    assert.deepEqual(await partage.prendrePartage('compte-b'), []);
    assert.deepEqual(await partage.prendrePartage('compte-a'), [], 'retour du compte A : la lecture d’avant n’existe plus');
    // Dépôt réussi ou déconnexion : tout est oublié, y compris un partage encore en attente.
    rangement.set(partage.PARTAGE_CLE, { le: Date.now(), fichiers: [f] });
    assert.deepEqual(await partage.prendrePartage('compte-c'), [f]);
    partage.confierAuNouveauDossier([f], 'compte-c');
    rangement.set(partage.PARTAGE_CLE, { le: Date.now(), fichiers: [f] });
    partage.oublierPartage();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(rangement.size, 0, 'partage en attente effacé');
    assert.deepEqual(partage.fichiersConfies('compte-c'), []);
    assert.deepEqual(await partage.prendrePartage('compte-c'), [], 'revenir sur la page ne repropose pas des fichiers déjà déposés');
  } finally {
    delete (globalThis as { indexedDB?: unknown }).indexedDB;
    partage.oublierPartage();
  }
});

test('page : fichiers d’un partage acceptés dans l’application installée seulement, annoncés, sans dossier coché d’avance', () => {
  const f = new File(['abc'], 'Convocation_tribunal.pdf');
  assert.deepEqual(partage.partageAccepte([f], false), [], 'onglet de navigateur : une page tierce peut poster ici — écarté');
  assert.deepEqual(partage.partageAccepte([f], true), [f]);
  assert.equal(partage.dossierParDefaut(true, 'd1', 'nouveau'), '', 'arrivée par partage : aucun dossier coché');
  assert.equal(partage.dossierParDefaut(false, 'd1', 'nouveau'), 'd1');
  assert.equal(partage.dossierParDefaut(false, undefined, 'nouveau'), 'nouveau');
  const page = lire('src/pages/AjouterAuDossier.tsx');
  assert.match(page, /prendrePartage\(userId\)\.then\(\(lus\) => \{[\s\S]{0,120}partageAccepte\(lus, estInstallee\(\)\)/);
  assert.match(page, /const selection = choix \|\| dossierParDefaut\(parPartage, dossiers\?\.\[0\]\?\.id, NOUVEAU\);/);
  assert.match(page, /disabled=\{!nombre \|\| !selection \|\| envoi\}/);
  assert.match(page, /Fichiers reçus d’une autre application/);
  assert.match(page, /if \(!failed\.length\) \{\s*oublierPartage\(\);/);
  assert.doesNotMatch(page, /setChoix\(\(c\) => c \|\|/, 'plus de dossier coché d’office au chargement');
  // Déconnexion et dossier enregistré : tout est oublié.
  assert.match(lire('src/lib/auth.tsx'), /async function signOut\(\)[\s\S]{0,400}oublierPartage\(\);/);
  const tunnel = lire('src/pages/DossierFlow.tsx');
  assert.match(tunnel, /fichiersConfies\(user\?\.id\)/);
  assert.match(tunnel, /removeDraft\(draft\.id\);\s*oublierPartage\(\);/);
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
  assert.deepEqual(await partage.prendrePartage('compte-a'), [], 'sans IndexedDB (ou sans partage) : liste vide, pas d’erreur');
  const f = new File(['abc'], 'a.pdf');
  partage.confierAuNouveauDossier([f], 'compte-a');
  assert.deepEqual(partage.fichiersConfies('compte-a'), [f]);
  partage.oublierPartage();
  assert.deepEqual(partage.fichiersConfies('compte-a'), []);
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
