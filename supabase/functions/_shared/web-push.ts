// Web Push sans dépendance, sur l'API Web Crypto seule : chiffrement RFC 8291 (aes128gcm) et
// signature VAPID RFC 8292 (ES256). Choix délibéré : la bibliothèque npm « web-push » repose sur
// node:crypto (createECDH) et https.request, dont le fonctionnement sous l'Edge Runtime de Supabase
// n'est pas garanti ; ce module tourne à l'identique sous Deno (push-send) et Node (tests/push.test.ts,
// vecteur de test de la RFC 8291).

const enc = new TextEncoder();

export const b64u = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function fromB64u(s: string): Uint8Array {
  const t = s.trim().replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/* ── Message : générique, d'après le type seulement ─────────────────────── */

const CORPS: Record<string, string> = {
  bilan: 'Un bilan de vos dossiers est disponible.',
  echeance: 'Une échéance approche.',
  documents: 'Vos documents sont prêts.',
};
const LIEN_SUR = /^\/compte(\/dossier\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/;

export type PushMessage = { title: string; body: string; url: string; tag: string };
/**
 * Ce qui part vers l'appareil. Ne lit QUE l'identifiant, le type et le lien de la notification :
 * jamais son titre ni son corps (qui peuvent nommer un dossier, une échéance, un montant).
 */
export function pushMessage(n: { id: string; kind: string; link?: string | null }): PushMessage {
  return {
    title: 'ClairDossier',
    body: CORPS[n.kind] ?? 'Du nouveau dans votre espace.',
    url: n.link && LIEN_SUR.test(n.link) ? n.link : '/compte',
    tag: n.id,
  };
}

/* ── Destinataire : services de push connus uniquement ──────────────────── */

// ponytail: liste fermée (Chrome/Edge/Opera, Firefox, Windows, Safari). L'adresse est fournie par le
// navigateur du client : sans cette liste, la fonction pourrait être dirigée vers n'importe quel hôte.
// Ajouter un service ici si un navigateur en utilise un autre.
const SERVICES = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
/**
 * Adresse ANALYSÉE d'un service de push connu, sinon null. Le contrôle porte sur l'URL une fois
 * analysée (jamais sur le texte reçu) : https, port par défaut, aucun identifiant, hôte de la liste
 * (exact ou sous-domaine). C'est cette même adresse normalisée qui est appelée par sendPush.
 */
export function pushEndpointUrl(endpoint: string): URL | null {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.username && !u.password && u.port === '' && SERVICES.test(u.hostname) ? u : null;
  } catch {
    return null;
  }
}
export const pushEndpointAllowed = (endpoint: string): boolean => pushEndpointUrl(endpoint) !== null;

export type PushOutcome = 'ok' | 'expired' | 'failed';
/** 404 / 410 : l'abonnement n'existe plus (à supprimer). Toute autre erreur : échec compté. */
export const pushOutcome = (status: number): PushOutcome => (status >= 200 && status < 300 ? 'ok' : status === 404 || status === 410 ? 'expired' : 'failed');

/* ── Jeton d'appel : comparaison en temps constant ──────────────────────── */

export async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/* ── VAPID (RFC 8292) ───────────────────────────────────────────────────── */

export type Vapid = { publicKey: string; privateKey: string; subject: string };

export async function vapidAuthorization(endpoint: string, v: Vapid, now = Date.now()): Promise<string> {
  const pub = fromB64u(v.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC_KEY invalide (65 octets attendus)');
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)), d: b64u(fromB64u(v.privateKey)) },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const part = (o: unknown) => b64u(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject })}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${b64u(pub)}`;
}

/* ── Chiffrement du contenu (RFC 8291, aes128gcm) ───────────────────────── */

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

export type PushKeys = { p256dh: string; auth: string };
/** `fixe` (sel et clé éphémère imposés) ne sert qu'aux tests : en service, les deux sont tirés au hasard à chaque envoi. */
export async function encryptPush(payload: string, sub: PushKeys, fixe?: { salt: Uint8Array; local: CryptoKeyPair }): Promise<Uint8Array> {
  const ua = fromB64u(sub.p256dh);
  const secret = fromB64u(sub.auth);
  if (ua.length !== 65 || ua[0] !== 4 || secret.length !== 16) throw new Error('abonnement invalide');
  const local = fixe?.local ?? (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
  const salt = fixe?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(secret, shared, concat(enc.encode('WebPush: info\0'), ua, as), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // Un seul enregistrement : contenu suivi du délimiteur 0x02 (dernier enregistrement).
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc.encode(payload), Uint8Array.of(2))));
  // En-tête : sel (16) · taille d'enregistrement 4096 (4 octets) · longueur de la clé (1) · clé publique éphémère (65).
  return concat(salt, Uint8Array.of(0, 0, 16, 0), Uint8Array.of(as.length), as, data);
}

/** Envoie un message chiffré à un appareil ; renvoie le code HTTP du service de push. */
export async function sendPush(sub: PushKeys & { endpoint: string }, message: PushMessage, vapid: Vapid, fetcher: typeof fetch = fetch): Promise<number> {
  // Garde au point d'appel : quel que soit l'appelant, aucune requête ne part hors des services connus.
  const cible = pushEndpointUrl(sub.endpoint)?.href;
  if (!cible) throw new Error('adresse de push hors liste');
  const body = await encryptPush(JSON.stringify(message), sub);
  const res = await fetcher(cible, {
    method: 'POST',
    redirect: 'manual', // jamais de renvoi vers un hôte hors liste (une réponse 3xx compte comme un échec)
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: await vapidAuthorization(cible, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'normal',
    },
    body,
  });
  return res.status;
}
