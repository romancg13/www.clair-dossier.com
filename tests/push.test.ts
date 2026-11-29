// Notifications poussées (Web Push) : message générique, chiffrement et signature conformes aux RFC,
// service worker sûr, état réel de l'interrupteur. Rejoué à chaque évolution (npm test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { b64u, encryptPush, fromB64u, pushEndpointAllowed, pushEndpointUrl, pushMessage, pushOutcome, sameSecret, sendPush, vapidAuthorization } from '../supabase/functions/_shared/web-push.ts';
import { abonnementDuCompte, cleVapidEnOctets, compterAppareilsPush, desactiverPushPartout, etatPush, retirerPushALaDeconnexion } from '../src/lib/push.ts';

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ecdh = { name: 'ECDH', namedCurve: 'P-256' } as const;
const paire = async (pub: string, priv: string, usage: 'ECDH' | 'ECDSA' = 'ECDH') => {
  const o = fromB64u(pub);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(o.slice(1, 33)), y: b64u(o.slice(33)) };
  const alg = { name: usage, namedCurve: 'P-256' };
  return {
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: priv }, alg, true, usage === 'ECDH' ? ['deriveBits'] : ['sign']),
    publicKey: await crypto.subtle.importKey('jwk', jwk, alg, true, usage === 'ECDH' ? [] : ['verify']),
  };
};
const nouvellesCles = async () => {
  const k = await crypto.subtle.generateKey(ecdh, true, ['deriveBits']);
  const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
  return { publicKey: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))), privateKey: jwk.d as string };
};

test('message poussé : générique d’après le type, jamais le titre ni le corps de la notification', () => {
  const dossier = '0b9d6f0e-2a41-4c1e-9b1c-3f6a7d5e8c21';
  const note = { id: 'n-1', kind: 'echeance', link: `/compte/dossier/${dossier}`, title: 'Échéance demain', body: 'Assignation Dupont c/ Martin — 12 450 € — 03/12/2026.' };
  const m = pushMessage(note);
  assert.deepEqual(m, { title: 'ClairDossier', body: 'Une échéance approche.', url: `/compte/dossier/${dossier}`, tag: 'n-1' });
  for (const secret of ['Dupont', 'Martin', '12 450', 'Assignation', '03/12/2026', 'demain']) assert.ok(!JSON.stringify(m).includes(secret), secret);
  assert.equal(pushMessage({ id: 'a', kind: 'bilan' }).body, 'Un bilan de vos dossiers est disponible.');
  assert.equal(pushMessage({ id: 'a', kind: 'documents' }).body, 'Vos documents sont prêts.');
  assert.equal(pushMessage({ id: 'a', kind: 'inconnu' }).body, 'Du nouveau dans votre espace.');
  // Lien : seulement l'espace ou un dossier (identifiant technique) ; tout le reste retombe sur l'espace.
  for (const lien of ['https://ailleurs.example/x', '//ailleurs.example', '/compte/dossier/Dupont-contre-Martin', '/compte?nom=Dupont', null, undefined]) {
    assert.equal(pushMessage({ id: 'a', kind: 'bilan', link: lien }).url, '/compte');
  }
});

test('fonction push-send et worker : seuls le type et le lien sont lus, une notification par révision', () => {
  const f = lire('supabase/functions/push-send/index.ts');
  assert.match(f, /\.from\('client_notifications'\)\.select\('id,user_id,kind,link'\)/, 'ni title ni body ne sont lus');
  assert.match(f, /sameSecret\(req\.headers\.get\('x-worker-token'\) \?\? '', WORKER_TOKEN\)\)\) return json\(401/, 'jeton comparé en temps constant, 401 sinon');
  // Secret non installé : même refus que pour un jeton faux (un jeton vide ne vaut jamais accord), et
  // rien sur la configuration n'est dit avant ce contrôle.
  assert.match(f, /if \(!WORKER_TOKEN \|\| !\(await sameSecret\(/);
  assert.match(f, /json\(401, \{ error: 'appelant non autorisé' \}\)/, '401 sans détail');
  assert.ok(f.indexOf('json(401') < f.indexOf('json(503') && f.indexOf('json(401') < f.indexOf('req.json()'), 'aucune réponse détaillée ni lecture du corps avant le contrôle du jeton');
  assert.doesNotMatch(f, /req\.headers\.get\('x-worker-token'\) [!=]==/, 'aucune comparaison directe du jeton');
  // Journaux et réponses : des compteurs seulement — ni secret, ni adresse d'appareil.
  for (const source of [f, lire('supabase/functions/_shared/web-push.ts')]) assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ''), /console\.(log|info|warn|error|debug)/, 'aucun journal de données');
  assert.doesNotMatch(f, /json\([^)]*(endpoint|p256dh|WORKER_TOKEN|VAPID\.private)/, 'aucune adresse ni secret dans une réponse');
  assert.doesNotMatch(lire('supabase/functions/_shared/web-push.ts'), /new Error\([^)]*\$\{/, 'aucune donnée dans un message d’erreur');
  const w = lire('supabase/functions/ai-worker/index.ts');
  assert.match(w, /from\('client_notifications'\)\.upsert\(\s*\{ user_id: userId, kind: 'documents', title: 'Vos documents sont prêts'[^]*?dedupe_key: `docs:\$\{dossierId\}:\$\{revision\}` \},\s*\{ onConflict: 'user_id,dedupe_key', ignoreDuplicates: true \}/);
  assert.doesNotMatch(/from\('client_notifications'\)\.upsert\([^)]*\)/.exec(w)?.[0] ?? '', /_title|dossier\.title/, 'le titre du dossier n’entre pas dans la notification');
});

test('chiffrement : vecteur de test de la RFC 8291 (annexe A) reproduit à l’octet près', async () => {
  const local = await paire('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
  const chiffre = await encryptPush(
    'When I grow up, I want to be a watermelon',
    { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    { salt: fromB64u('DGv6ra1nlYgDCS1FRnbzlw'), local },
  );
  assert.equal(b64u(chiffre), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  // En service : sel et clé éphémère tirés au hasard, deux envois du même message diffèrent.
  const sub = { p256dh: (await nouvellesCles()).publicKey, auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
  assert.notEqual(b64u(await encryptPush('x', sub)), b64u(await encryptPush('x', sub)));
  await assert.rejects(encryptPush('x', { p256dh: 'AAAA', auth: sub.auth }), /abonnement invalide/);
});

test('VAPID : jeton ES256 vérifiable avec la clé publique, limité au service de push et à 12 heures', async () => {
  const cles = await nouvellesCles();
  const maintenant = Date.UTC(2026, 11, 1);
  const entete = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { ...cles, subject: 'mailto:contact@example.org' }, maintenant);
  const [, jeton, cle] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(entete) ?? [];
  assert.equal(cle, cles.publicKey);
  const [h, c, s] = jeton.split('.');
  const dec = (x: string) => JSON.parse(new TextDecoder().decode(fromB64u(x)));
  assert.deepEqual(dec(h), { typ: 'JWT', alg: 'ES256' });
  assert.deepEqual(dec(c), { aud: 'https://fcm.googleapis.com', exp: maintenant / 1000 + 12 * 3600, sub: 'mailto:contact@example.org' });
  const { publicKey } = await paire(cles.publicKey, cles.privateKey, 'ECDSA');
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, fromB64u(s), new TextEncoder().encode(`${h}.${c}`)), true);
  await assert.rejects(vapidAuthorization('https://fcm.googleapis.com/x', { publicKey: 'AAAA', privateKey: cles.privateKey, subject: 'mailto:a@b.c' }), /VAPID_PUBLIC_KEY invalide/);
});

test('envoi : requête chiffrée vers le service de push, sans renvoi suivi ; adresses hors liste refusées', async () => {
  const vapid = { ...(await nouvellesCles()), subject: 'mailto:contact@example.org' };
  const sub = { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc', p256dh: (await nouvellesCles()).publicKey, auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
  let vu: { url: string; init: RequestInit } | null = null;
  const statut = await sendPush(sub, pushMessage({ id: 'n', kind: 'documents' }), vapid, (async (url: string, init: RequestInit) => {
    vu = { url, init };
    return new Response(null, { status: 201 });
  }) as typeof fetch);
  assert.equal(statut, 201);
  const { url, init } = vu as unknown as { url: string; init: RequestInit };
  const h = init.headers as Record<string, string>;
  assert.equal(url, sub.endpoint);
  assert.equal(init.redirect, 'manual');
  assert.equal(h['Content-Encoding'], 'aes128gcm');
  assert.match(h.Authorization, /^vapid t=/);
  assert.ok(!Buffer.from(init.body as Uint8Array).toString('latin1').includes('documents sont prêts'), 'le contenu ne circule pas en clair');

  assert.deepEqual([201, 204, 404, 410, 403, 429, 500].map(pushOutcome), ['ok', 'ok', 'expired', 'expired', 'failed', 'failed', 'failed']);
  for (const ok of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x', 'https://web.push.apple.com/QGx']) assert.equal(pushEndpointAllowed(ok), true, ok);
  for (const ko of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.ailleurs.example/x', 'https://ailleursfcm.googleapis.com.example/x', 'https://127.0.0.1/x', 'https://localhost/x', 'https://u:p@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'pas une adresse']) assert.equal(pushEndpointAllowed(ko), false, ko);
});

test('envoi : requête serveur vers une adresse arbitraire impossible (liste fermée appliquée sur l’URL analysée)', async () => {
  // Le nom d'un service connu placé ailleurs que dans l'hôte ne suffit jamais.
  for (const ko of [
    'https://fcm.googleapis.com@ailleurs.example/x', // identifiant, hôte réel : ailleurs.example
    'https://ailleurs.example/fcm.googleapis.com',
    'https://ailleurs.example/?h=fcm.googleapis.com',
    'https://ailleurs.example#@fcm.googleapis.com',
    'https://xfcm.googleapis.com/x', // suffixe sans point
    'https://fcm.googleapis.com./x', // point final
    'https://fcm.googleapis.com:80/x',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/x',
    'https://0x7f.1/x',
    'https://buzgokfmxpmyceppvjpp.supabase.co/rest/v1/',
    'ftp://fcm.googleapis.com/x',
    'file:///etc/passwd',
    '',
  ]) assert.equal(pushEndpointUrl(ko), null, ko);
  // Écritures tolérées par l'analyse : c'est l'adresse NORMALISÉE qui est retenue, toujours sur l'hôte connu.
  assert.equal(pushEndpointUrl('HTTPS://FCM.googleapis.com:443/fcm/send/x')?.href, 'https://fcm.googleapis.com/fcm/send/x');
  assert.equal(pushEndpointUrl('https://fcm.googleapis.com\\@ailleurs.example/x')?.hostname, 'fcm.googleapis.com');

  const vapid = { ...(await nouvellesCles()), subject: 'mailto:contact@example.org' };
  const cles = { p256dh: (await nouvellesCles()).publicKey, auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
  const appels: string[] = [];
  const reseau = (statut: number) => (async (url: string) => {
    appels.push(url);
    return new Response(null, { status: statut, headers: statut === 302 ? { Location: 'https://169.254.169.254/' } : {} });
  }) as typeof fetch;
  // Garde au point d'appel : même sans contrôle préalable de l'appelant, rien ne part hors liste.
  for (const ko of ['https://169.254.169.254/latest/meta-data/', 'http://localhost:54321/x', 'https://fcm.googleapis.com@ailleurs.example/x']) {
    await assert.rejects(sendPush({ endpoint: ko, ...cles }, pushMessage({ id: 'n', kind: 'bilan' }), vapid, reseau(201)), (e: Error) => e.message === 'adresse de push hors liste' && !e.message.includes('169.254'));
  }
  assert.deepEqual(appels, [], 'aucune requête émise');
  // L'adresse appelée est celle qui a été contrôlée (normalisée), pas le texte reçu.
  await sendPush({ endpoint: 'https://fcm.googleapis.com\\@ailleurs.example/x', ...cles }, pushMessage({ id: 'n', kind: 'bilan' }), vapid, reseau(201));
  assert.deepEqual(appels.map((u) => new URL(u).hostname), ['fcm.googleapis.com']);
  // Renvoi (3xx) : jamais suivi, compté comme un échec.
  assert.equal(pushOutcome(await sendPush({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', ...cles }, pushMessage({ id: 'n', kind: 'bilan' }), vapid, reseau(302))), 'failed');
  assert.equal(appels.length, 2, 'une seule requête, aucune vers l’adresse de renvoi');
  assert.match(lire('supabase/functions/_shared/web-push.ts'), /redirect: 'manual'/);
});

test('jeton d’appel : égalité stricte, quelle que soit la longueur', async () => {
  assert.equal(await sameSecret('jeton-secret', 'jeton-secret'), true);
  for (const faux of ['', 'jeton-secre', 'jeton-secret ', 'JETON-SECRET']) assert.equal(await sameSecret(faux, 'jeton-secret'), false);
  assert.doesNotMatch(lire('supabase/functions/_shared/web-push.ts'), /a === b|a !== b/);
});

test('clé VAPID du site : base64url → 65 octets attendus par le navigateur', async () => {
  const { publicKey } = await nouvellesCles();
  const octets = cleVapidEnOctets(publicKey);
  assert.equal(octets.length, 65);
  assert.equal(octets[0], 4);
  assert.equal(b64u(octets), publicKey);
  assert.deepEqual(cleVapidEnOctets(` ${publicKey}= `), octets, 'espaces et remplissage tolérés');
  assert.throws(() => cleVapidEnOctets('AAAA'), /VITE_VAPID_PUBLIC_KEY invalide/);
  assert.throws(() => cleVapidEnOctets(b64u(new Uint8Array(65))), /invalide/, 'premier octet ≠ 4');
});

test('interrupteur : état réel (masqué sans clé, iPhone à installer, refusé, non pris en charge, activé)', () => {
  const base = { cle: 'cle', support: true, plateforme: 'ordinateur', installee: false, permission: 'default', abonne: false } as const;
  assert.equal(etatPush({ ...base, cle: '' }), 'masque', 'variable de build absente : rien n’est affiché');
  assert.equal(etatPush({ ...base, cle: '', permission: 'granted', abonne: true }), 'masque');
  assert.equal(etatPush(base), 'inactive');
  assert.equal(etatPush({ ...base, permission: 'granted', abonne: true }), 'active');
  assert.equal(etatPush({ ...base, permission: 'granted', abonne: false }), 'inactive', 'abonnement d’un autre compte sur le même appareil');
  assert.equal(etatPush({ ...base, permission: 'default', abonne: true }), 'inactive', 'permission retirée');
  assert.equal(etatPush({ ...base, permission: 'denied', abonne: true }), 'refuse');
  assert.equal(etatPush({ ...base, support: false }), 'non_pris_en_charge');
  assert.equal(etatPush({ ...base, plateforme: 'ios', support: false }), 'ios_a_installer', 'Safari sur iPhone, hors écran d’accueil');
  assert.equal(etatPush({ ...base, plateforme: 'ios', installee: true, support: false }), 'non_pris_en_charge', 'iOS trop ancien');
  assert.equal(etatPush({ ...base, plateforme: 'ios', installee: true }), 'inactive');
  // La permission n'est demandée qu'à l'activation (clic), jamais à l'affichage.
  const lib = lire('src/lib/push.ts');
  assert.equal((lib.match(/requestPermission\(/g) ?? []).length, 1);
  assert.match(lib, /export async function activerPush[^]*?requestPermission\(/);
  assert.doesNotMatch(/export async function lireEtatPush[^]*?\n}/.exec(lib)?.[0] ?? 'x requestPermission', /requestPermission|subscribe\(/);
  assert.match(lib, /export async function lireEtatPush[^]*?else if \(sub\) abonne = await abonnementDuCompte\(db, sub\);/, 'abonnement d’un autre compte retiré à l’ouverture');
  const ui = lire('src/components/pwa/PushToggle.tsx');
  assert.match(ui, /if \(etat === 'masque'\) return null;/);
  assert.match(ui, /role="switch"[^]*aria-checked=\{active\}/);
  assert.match(ui, /onClick=\{\(\) => void basculer\(\)\}/);
  assert.match(lire('.github/workflows/deploy.yml'), /VITE_VAPID_PUBLIC_KEY: \$\{\{ vars\.VITE_VAPID_PUBLIC_KEY \}\}/);
});

test('service worker : notification générique, clic limité au site, aucune mise en cache ajoutée', async () => {
  const origine = 'https://www.clair-dossier.com';
  const ecoutes: Record<string, (e: unknown) => void> = {};
  const affichees: { titre: string; options: { body: string; icon: string; tag?: string; data: { url: string } } }[] = [];
  const ouvertes: string[] = [];
  let fenetres: { url: string; focus: () => Promise<unknown> }[] = [];
  const self = {
    location: { origin: origine },
    addEventListener: (nom: string, f: (e: unknown) => void) => void (ecoutes[nom] = f),
    registration: { showNotification: async (titre: string, options: never) => void affichees.push({ titre, options }) },
    clients: { matchAll: async () => fenetres, openWindow: async (u: string) => void ouvertes.push(u), claim: async () => undefined },
  };
  vm.runInNewContext(lire('public/sw.js'), { self, URL, caches: {}, fetch: () => Promise.reject(new Error('aucun réseau attendu')) });
  const attendre = async (declenche: (e: { waitUntil: (p: Promise<unknown>) => void }) => void) => {
    const taches: Promise<unknown>[] = [];
    declenche({ waitUntil: (p) => void taches.push(p) });
    await Promise.all(taches);
  };
  const pousser = (data: unknown) => attendre((e) => ecoutes.push({ ...e, data }));
  const cliquer = (url: unknown) => attendre((e) => ecoutes.notificationclick({ ...e, notification: { close: () => undefined, data: { url } } }));

  await pousser({ json: () => ({ title: 'Titre imposé', body: 'Vos documents sont prêts.', url: '/compte/dossier/abc', tag: 'n-1' }) });
  // Objets créés dans le contexte du service worker : comparés par valeur.
  assert.deepEqual(JSON.parse(JSON.stringify(affichees[0])), { titre: 'ClairDossier', options: { body: 'Vos documents sont prêts.', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'n-1', data: { url: '/compte/dossier/abc' } } });
  await pousser({ json: () => { throw new Error('illisible'); } });
  await pousser(null);
  for (const n of affichees.slice(1)) assert.deepEqual([n.titre, n.options.body, n.options.data.url], ['ClairDossier', 'Du nouveau dans votre espace.', '/compte']);
  await pousser({ json: () => ({ body: 'x', url: 'https://ailleurs.example/piege' }) });
  assert.equal(affichees[3].options.data.url, '/compte');

  // Clic : jamais hors du site, quelle que soit l'adresse reçue.
  for (const piege of ['https://ailleurs.example/x', '//ailleurs.example/x', '/\\ailleurs.example', 'javascript:alert(1)', 42, undefined]) await cliquer(piege);
  assert.deepEqual([...new Set(ouvertes)], [`${origine}/compte`]);
  ouvertes.length = 0;
  await cliquer('/compte/dossier/abc?onglet=documents');
  assert.deepEqual(ouvertes, [`${origine}/compte/dossier/abc?onglet=documents`]);
  // Fenêtre du site déjà ouverte : mise au premier plan et dirigée vers le lien, sans nouvelle fenêtre.
  ouvertes.length = 0;
  const visites: string[] = [];
  fenetres = [{ url: 'https://ailleurs.example/', focus: async () => assert.fail('fenêtre d’un autre site') }, { url: `${origine}/tarifs`, focus: async () => ({ navigate: async (u: string) => void visites.push(u) }) }];
  await cliquer('/compte');
  assert.deepEqual([visites, ouvertes], [[`${origine}/compte`], []]);

  const source = lire('public/sw.js').replace(/^\s*\/\/.*$/gm, '');
  assert.equal((source.match(/caches\.open\(/g) ?? []).length, 1, 'aucun nouveau cache');
  assert.doesNotMatch(source, /\.put\(|cache\.add\(|importScripts|fetch\(['"`]http/);
});

test('politique de sécurité du contenu : l’abonnement n’ajoute aucune origine côté page', async () => {
  const { cspDirectives } = await import('../scripts/lib/csp.ts');
  const d = cspDirectives('<html></html>', {});
  assert.deepEqual(d['connect-src'], ["'self'", 'https://buzgokfmxpmyceppvjpp.supabase.co', 'wss://buzgokfmxpmyceppvjpp.supabase.co', 'https://plausible.io']);
  assert.deepEqual(d['worker-src'], ["'self'"]);
  // L'envoi vers le service de push part du serveur : la page ne connaît aucune de ces adresses.
  for (const f of ['src/lib/push.ts', 'src/components/pwa/PushToggle.tsx', 'public/sw.js']) assert.doesNotMatch(lire(f), /googleapis|mozilla\.com|notify\.windows|push\.apple/, f);
});

/* ── Appareil partagé, déconnexion, tous les appareils ──────────────────── */

/** Client de base factice : chaque requête exécutée est tracée (« from(t).delete().eq(…) ») et reçoit `reponse`. */
function baseFactice(reponse: (requete: string) => unknown = () => ({ data: null, error: null })) {
  const requetes: string[] = [];
  const chaine = (trace: string): unknown =>
    new Proxy(() => undefined, {
      get: (_, cle: string) =>
        cle === 'then'
          ? (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              requetes.push(trace);
              return Promise.resolve().then(() => reponse(trace)).then(ok, ko);
            }
          : (...args: unknown[]) => chaine(`${trace}.${cle}(${args.map((a) => JSON.stringify(a)).join(',')})`),
    });
  const db = { from: (t: string) => chaine(`from(${t})`), rpc: (f: string) => chaine(`rpc(${f})`) } as never;
  return { requetes, db };
}
type AbonnementFactice = { endpoint: string; unsubscribe: () => Promise<boolean>; retraits: number };
const abonnementFactice = (unsubscribe?: () => Promise<boolean>): AbonnementFactice => {
  const a: AbonnementFactice = { endpoint: 'https://fcm.googleapis.com/fcm/send/appareil', retraits: 0, unsubscribe: () => (a.retraits++, unsubscribe ? unsubscribe() : Promise.resolve(true)) };
  return a;
};
/** Navigateur factice (service worker + abonnement) le temps de `f` ; `null` : navigateur sans notifications. */
async function dansNavigateur(sub: AbonnementFactice | null | 'sans-support', f: () => Promise<void>) {
  const avant = (['window', 'navigator'] as const).map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)] as const);
  const poser = (n: string, value: unknown) => Object.defineProperty(globalThis, n, { value, configurable: true, writable: true });
  if (sub !== 'sans-support') {
    poser('window', { PushManager: {}, Notification: {} });
    poser('navigator', { userAgent: 'test', serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) } });
  }
  try {
    await f();
  } finally {
    for (const [n, d] of avant) d ? Object.defineProperty(globalThis, n, d) : delete (globalThis as Record<string, unknown>)[n];
  }
}
const SUPPRESSION_APPAREIL = 'from(push_subscriptions).delete().eq("endpoint","https://fcm.googleapis.com/fcm/send/appareil")';

test('déconnexion : l’abonnement de cet appareil part avec la session (base et navigateur), sans jamais la bloquer', async () => {
  // Cas nominal : ligne supprimée en base et abonnement retiré du navigateur.
  let sub = abonnementFactice();
  let base = baseFactice();
  await dansNavigateur(sub, () => retirerPushALaDeconnexion(base.db));
  assert.deepEqual(base.requetes, [SUPPRESSION_APPAREIL]);
  assert.equal(sub.retraits, 1);

  // Erreurs avalées, et chaque geste reste tenté quand l'autre échoue.
  sub = abonnementFactice(() => Promise.reject(new Error('navigateur')));
  base = baseFactice(() => { throw new Error('réseau'); });
  await dansNavigateur(sub, () => retirerPushALaDeconnexion(base.db));
  assert.deepEqual([base.requetes.length, sub.retraits], [1, 1]);
  sub = abonnementFactice();
  await dansNavigateur(sub, () => retirerPushALaDeconnexion({ from: () => { throw new Error('client cassé'); } } as never));
  assert.equal(sub.retraits, 1, 'base injoignable : le navigateur est quand même désabonné');
  await dansNavigateur(abonnementFactice(), async () => {
    (navigator as unknown as { serviceWorker: { getRegistration: () => Promise<never> } }).serviceWorker.getRegistration = () => Promise.reject(new Error('service worker'));
    await retirerPushALaDeconnexion(baseFactice().db);
  });

  // Rien ne répond : la déconnexion reprend la main au bout du délai (2 s par défaut), pas après.
  sub = abonnementFactice(() => new Promise(() => undefined));
  base = baseFactice(() => new Promise(() => undefined));
  const debut = Date.now();
  await dansNavigateur(sub, () => retirerPushALaDeconnexion(base.db, 40));
  assert.ok(Date.now() - debut < 1000, 'délai borné');
  assert.match(lire('src/lib/push.ts'), /export async function retirerPushALaDeconnexion\(db: SupabaseClient, delaiMs = 2000\)/);

  // Aucun abonnement, ou navigateur sans notifications : aucune requête.
  for (const cas of [null, 'sans-support'] as const) {
    base = baseFactice();
    await dansNavigateur(cas, () => retirerPushALaDeconnexion(base.db));
    assert.deepEqual(base.requetes, [], String(cas));
  }

  // Branché AVANT la fin de session (après, la base refuserait la suppression), et nulle part ailleurs dans le fichier.
  const sortie = /async function signOut\(\): Promise<void> \{[^]*?\n  \}/.exec(lire('src/lib/auth.tsx'))?.[0] ?? '';
  assert.match(sortie, /await retirerPushALaDeconnexion\(supabase\);\s*await supabase\.auth\.signOut\(\);/);
});

test('appareil partagé : à l’ouverture, l’abonnement laissé par un autre compte est retiré du navigateur', async () => {
  const lecture = 'from(push_subscriptions).select("id").eq("endpoint","https://fcm.googleapis.com/fcm/send/appareil").maybeSingle()';
  // Ligne visible : l'abonnement est celui du compte connecté, on n'y touche pas.
  let sub = abonnementFactice();
  let base = baseFactice(() => ({ data: { id: 'x' }, error: null }));
  assert.equal(await abonnementDuCompte(base.db, sub), true);
  assert.deepEqual([base.requetes, sub.retraits], [[lecture], 0]);
  // Ligne invisible (autre compte, ou retirée depuis un autre appareil) : désabonnement du navigateur.
  sub = abonnementFactice();
  assert.equal(await abonnementDuCompte(baseFactice().db, sub), false);
  assert.equal(sub.retraits, 1);
  sub = abonnementFactice(() => Promise.reject(new Error('navigateur')));
  assert.equal(await abonnementDuCompte(baseFactice().db, sub), false, 'échec du navigateur avalé');
  // Lecture en échec (réseau) : on ne sait pas — l'abonnement du compte n'est pas détruit par erreur.
  sub = abonnementFactice();
  assert.equal(await abonnementDuCompte(baseFactice(() => ({ data: null, error: { message: 'réseau' } })).db, sub), false);
  assert.equal(sub.retraits, 0);

  // Inscription : par la fonction de la base (qui retire l'ancien rattachement), jamais par insertion directe.
  const lib = lire('src/lib/push.ts');
  assert.match(lib, /db\.rpc\('register_push_subscription', \{ p_endpoint: j\.endpoint, p_p256dh: j\.keys\.p256dh, p_auth: j\.keys\.auth, p_user_agent: navigator\.userAgent\.slice\(0, 200\) \}\)/);
  assert.doesNotMatch(lib, /\.insert\(|\.upsert\(|user_id/, 'la page ne choisit jamais le propriétaire');
});

test('tous mes appareils : nombre affiché, retrait de toutes les lignes du compte en un geste', async () => {
  assert.equal(await compterAppareilsPush(baseFactice(() => ({ count: 3, error: null })).db), 3);
  assert.equal(await compterAppareilsPush(baseFactice(() => ({ count: null, error: { message: 'réseau' } })).db), 0);
  let base = baseFactice(() => ({ count: 1, error: null }));
  await compterAppareilsPush(base.db);
  assert.deepEqual(base.requetes, ['from(push_subscriptions).select("id",{"count":"exact","head":true})'], 'aucune adresse d’appareil lue');

  // Aucun filtre de compte dans la requête : c'est la RLS qui limite aux lignes du compte (bloc SQL).
  let sub = abonnementFactice();
  base = baseFactice();
  await dansNavigateur(sub, () => desactiverPushPartout(base.db));
  assert.deepEqual(base.requetes, ['from(push_subscriptions).delete().not("id","is",null)']);
  assert.equal(sub.retraits, 1, 'cet appareil est désabonné aussi');
  // Suppression refusée : erreur remontée à l'écran, cet appareil reste abonné (état cohérent avec la base).
  sub = abonnementFactice();
  await dansNavigateur(sub, () => assert.rejects(desactiverPushPartout(baseFactice(() => ({ error: { message: 'réseau' } })).db), /PUSH_SUPPRESSION/));
  assert.equal(sub.retraits, 0);
  // Depuis un navigateur sans notifications (ordinateur prêté) : le retrait en base suffit.
  base = baseFactice();
  await dansNavigateur('sans-support', () => desactiverPushPartout(base.db));
  assert.equal(base.requetes.length, 1);

  const ui = lire('src/components/pwa/PushToggle.tsx');
  assert.match(ui, /\{appareils > 0 && \(/);
  assert.match(ui, /appareils === 1 \? '1 appareil reçoit' : `\$\{appareils\} appareils reçoivent`/);
  assert.match(ui, /onClick=\{\(\) => void agir\(\(\) => desactiverPushPartout\(supabase\)\.then\(\(\) => lireEtatPush\(supabase\)\)\)\}[^]*?Désactiver sur tous mes appareils/);
});
