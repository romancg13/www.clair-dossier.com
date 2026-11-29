// Logique sans dépendance de la fonction essai-acces (testée sous Node : tests/essai-acces.test.ts).
// Le jeton clair n'est jamais conservé ni journalisé : seule son empreinte sha256 circule vers la base.

/** Jeton d'invitation : 64 caractères hexadécimaux (256 bits), produit par tester_invitation_create. */
export const JETON = /^[0-9a-f]{64}$/;
export const jetonValide = (v: unknown): v is string => typeof v === 'string' && JETON.test(v);

/** Empreinte sha256 en hexadécimal — identique à encode(sha256(convert_to(jeton, 'UTF8')), 'hex'). */
export async function hacherJeton(jeton: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(jeton));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comparaison en temps constant (longueurs égales parcourues en entier, aucune sortie anticipée). */
export function egaliteConstante(a: string, b: string): boolean {
  const n = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Mot de passe du compte testeur : 32 octets aléatoires, jamais montré ni renvoyé (connexion par lien à usage unique). */
export function motDePasseAleatoire(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Origines autorisées : le site de recette déclaré (secret ESSAI_SITE_URL) et le développement local. */
export function origineAutorisee(origin: string | null, site: string): boolean {
  if (!origin) return false;
  const permises = new Set(['http://localhost:5173', 'http://localhost:4173']);
  try {
    if (site) permises.add(new URL(site).origin);
  } catch {
    /* site mal formé : seul le local reste permis */
  }
  return permises.has(origin);
}

export type Refus = { status: number; code: string };

/** Traduction des refus de la base (tester_redeem / tester_activate) en réponse HTTP. */
export function refusDepuisBase(message: string | undefined): Refus {
  const m = message ?? '';
  const table: Array<[string, Refus]> = [
    ['TESTEUR_JETON_INVALIDE', { status: 404, code: 'jeton_invalide' }],
    ['TESTEUR_REVOQUE', { status: 410, code: 'revoque' }],
    ['TESTEUR_DONNEES_SUPPRIMEES', { status: 410, code: 'efface' }],
    ['TESTEUR_EXPIRE', { status: 410, code: 'expire' }],
    ['TESTEUR_INVITATION_INACTIVE', { status: 410, code: 'expire' }],
    ['TESTEUR_ENTREES_EPUISEES', { status: 429, code: 'epuise' }],
    ['TESTEUR_COMPTE_EXISTANT', { status: 409, code: 'compte_existant' }],
    ['TESTEUR_ADRESSE_ADMIN', { status: 403, code: 'compte_existant' }],
    ['TESTEUR_ACCORD_REQUIS', { status: 400, code: 'accord_requis' }],
  ];
  return table.find(([k]) => m.includes(k))?.[1] ?? { status: 500, code: 'erreur' };
}

/** Corps accepté : { jeton, consentement? } pour entrer, { action: 'purge' } pour l'effacement planifié. */
export type Demande = { action: 'entrer'; jeton: string; consentement: boolean } | { action: 'purge' };
export function lireDemande(body: unknown): Demande | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.action === 'purge') return { action: 'purge' };
  if ((b.action === undefined || b.action === 'entrer') && jetonValide(b.jeton)) {
    return { action: 'entrer', jeton: b.jeton, consentement: b.consentement === true };
  }
  return null;
}

/**
 * Effacement planifié : pour chaque invitation expirée ou révoquée, fichiers PUIS compte (eraseAccount,
 * fourni par l'appelant), puis invitation vidée. Un échec laisse l'invitation en l'état : le passage
 * suivant reprend. Jamais d'arrêt au premier échec.
 */
export async function purger(
  candidats: Array<{ invitation_id: string; user_id: string | null }>,
  effacer: (userId: string) => Promise<'deleted' | 'storage_failed' | 'delete_failed'>,
  marquer: (invitationId: string) => Promise<boolean>,
): Promise<{ effaces: number; echecs: number }> {
  let effaces = 0;
  let echecs = 0;
  for (const c of candidats) {
    try {
      if (c.user_id && (await effacer(c.user_id)) !== 'deleted') {
        echecs++;
        continue;
      }
      if (await marquer(c.invitation_id)) effaces++;
      else echecs++;
    } catch {
      echecs++;
    }
  }
  return { effaces, echecs };
}
