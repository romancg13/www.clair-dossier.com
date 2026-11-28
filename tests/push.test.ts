// Notifications poussées (Web Push) : message générique, chiffrement et signature conformes aux RFC,
// service worker sûr, état réel de l'interrupteur. Rejoué à chaque évolution (npm test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { b64u, encryptPush, fromB64u, pushEndpointAllowed, pushMessage, pushOutcome, sameSecret, sendPush, vapidAuthorization } from '../supabase/functions/_shared/web-push.ts';
import { cleVapidEnOctets, etatPush } from '../src/lib/push.ts';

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
  assert.doesNotMatch(f.replace(/^\s*\/\/.*$/gm, ''), /console\.(log|info|warn|error)/, 'aucun journal de données');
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
