/**
 * Collaborateurs (migration 20261201120000) — logique pure, sans réseau : lecture des réponses
 * du serveur, places restantes de l'offre, messages. Toutes les règles réelles (abonnement,
 * plafond, rôle) sont appliquées par la base ; ce module ne fait qu'expliquer.
 */

export type MemberRole = 'editeur' | 'lecteur';
export type MemberStatus = 'invite' | 'actif';

/** Un collaborateur du compte (vu par le titulaire). */
export type Member = {
  id: string;
  email: string;
  role: MemberRole;
  status: MemberStatus;
  name: string | null;
  invitedAt: string | null;
};

/** Un compte auquel j'ai accès, ou qui m'invite (vu par le membre). */
export type Membership = {
  id: string;
  ownerId: string;
  ownerName: string;
  /** Adresse du titulaire, fournie par le serveur : c'est elle qui identifie qui invite. */
  ownerEmail: string | null;
  role: MemberRole;
  status: MemberStatus;
  /** L'accès est effectif maintenant (abonnement du titulaire actif, places suffisantes). */
  access: boolean;
};

/** seats nul = illimité ; used = invitations en attente + membres actifs. */
export type Seats = { seats: number | null; used: number; active: number; subscriptionActive: boolean };

export const ROLE_LABELS: Record<MemberRole, string> = {
  editeur: 'Peut déposer et classer des pièces',
  lecteur: 'Lecture seule',
};

type Row = Record<string, unknown>;
const rows = (data: unknown): Row[] => (Array.isArray(data) ? data : data ? [data] : []).filter((r): r is Row => typeof r === 'object' && r !== null);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const role = (v: unknown): MemberRole => (v === 'editeur' ? 'editeur' : 'lecteur');
// Un statut inconnu n'ouvre rien : la ligne est ignorée.
const open = (r: Row): boolean => text(r.id) !== null && (r.status === 'invite' || r.status === 'actif');

export function parseMembers(data: unknown): Member[] {
  return rows(data)
    .filter((r) => open(r) && text(r.email) !== null)
    .map((r) => ({
      id: r.id as string,
      email: text(r.email) as string,
      role: role(r.role),
      status: r.status as MemberStatus,
      name: text(r.member_name),
      invitedAt: text(r.invited_at),
    }));
}

export function parseMemberships(data: unknown): Membership[] {
  return rows(data)
    .filter((r) => open(r) && text(r.owner_id) !== null)
    .map((r) => ({
      id: r.id as string,
      ownerId: r.owner_id as string,
      ownerName: text(r.owner_name) ?? text(r.owner_email) ?? 'un compte ClairDossier',
      ownerEmail: text(r.owner_email),
      role: role(r.role),
      status: r.status as MemberStatus,
      access: r.status === 'actif' && r.acces === true,
    }));
}

export function parseSeats(data: unknown): Seats | null {
  const r = rows(data)[0];
  if (!r) return null;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return {
    seats: r.seats === null || r.seats === undefined ? null : count(r.seats),
    used: count(r.used),
    active: count(r.active),
    subscriptionActive: r.subscription_active === true,
  };
}

/**
 * Qui invite : l'adresse e-mail d'abord. Le nom est saisi librement par le titulaire (n'importe
 * qui peut s'appeler « Cabinet Untel ») : il ne vient qu'ensuite, présenté comme une indication.
 */
export function ownerIdentity(m: Membership): { main: string; declared: string | null } {
  if (!m.ownerEmail) return { main: m.ownerName, declared: null };
  return { main: m.ownerEmail, declared: m.ownerName !== m.ownerEmail ? m.ownerName : null };
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Ce que le titulaire peut faire et la phrase qui l'explique. */
export function seatsSummary(s: Seats): { canInvite: boolean; tone: 'ok' | 'info' | 'alerte'; text: string } {
  if (!s.subscriptionActive) {
    return {
      canInvite: false,
      tone: s.active > 0 ? 'alerte' : 'info',
      text:
        s.active > 0
          ? "Votre abonnement n'est pas actif : vos collaborateurs n'ont plus accès à vos dossiers. Leur accès reviendra avec l'abonnement."
          : 'Un abonnement actif est nécessaire pour inviter des collaborateurs.',
    };
  }
  if (s.seats === null) return { canInvite: true, tone: 'ok', text: 'Votre offre comprend un nombre illimité de collaborateurs.' };
  if (s.active > s.seats) {
    const extra = s.active - s.seats;
    return {
      canInvite: false,
      tone: 'alerte',
      text:
        s.seats === 0
          ? `Votre offre ne comprend plus de collaborateur : l'accès de vos collaborateurs est suspendu.`
          : `Votre offre comprend ${plural(s.seats, 'collaborateur', 'collaborateurs')} et vous en avez ${s.active} : leur accès est suspendu. Retirez-en ${extra} pour le rétablir.`,
    };
  }
  if (s.seats === 0) return { canInvite: false, tone: 'info', text: 'Votre offre ne comprend pas de collaborateur.' };
  const left = s.seats - s.used;
  if (left <= 0) {
    const waiting = s.used - s.active;
    return {
      canInvite: false,
      tone: 'info',
      text: `${s.seats > 1 ? `Vos ${s.seats} places sont prises` : 'Votre place de collaborateur est prise'}${waiting > 0 ? ` (dont ${plural(waiting, 'invitation en attente', 'invitations en attente')})` : ''}. Retirez un collaborateur pour en inviter un autre.`,
    };
  }
  return { canInvite: true, tone: 'ok', text: `${plural(left, 'place restante', 'places restantes')} sur ${s.seats}.` };
}

/** Adresse prête à être envoyée (minuscules, sans espaces), ou null si elle n'en est pas une. */
export function inviteEmail(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  return v.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : null;
}

const ERRORS: [RegExp, string][] = [
  [/AUTH_REQUIRED/, 'Connectez-vous pour continuer.'],
  [/EMAIL_INVALIDE/, "Cette adresse e-mail n'est pas valide."],
  [/AUTO_INVITATION/, "C'est votre propre adresse : invitez une autre personne."],
  [/DEJA_INVITE/, 'Cette personne est déjà invitée ou déjà collaboratrice.'],
  [/OFFRE_SANS_COLLABORATEUR/, 'Votre offre ne comprend pas de collaborateur.'],
  [/SIEGES_EPUISES/, "Il n'y a plus de place disponible sur ce compte."],
  [/SUBSCRIPTION_REQUIRED/, 'Un abonnement actif est nécessaire pour inviter des collaborateurs.'],
  [/COMPTE_SUSPENDU/, 'Votre compte est suspendu : vous ne pouvez pas accepter cette invitation.'],
  [/EMAIL_NOT_VERIFIED/, "Confirmez d'abord votre adresse e-mail (lien reçu à l'inscription), puis réessayez."],
  [/INVITATION_INTROUVABLE/, "Cette invitation n'est plus disponible."],
  [/MEMBRE_INTROUVABLE/, "Ce collaborateur n'est plus dans la liste."],
  [/RATE_LIMITED/, "Trop d'invitations aujourd'hui. Réessayez demain."],
  [/ROLE_INVALIDE/, "Ce niveau d'accès n'existe pas."],
];

export function collaboratorError(message: string | null | undefined): string {
  const m = message ?? '';
  return ERRORS.find(([re]) => re.test(m))?.[1] ?? "L'opération n'a pas abouti. Réessayez dans un instant.";
}

/** Mon accès au compte de ce titulaire, s'il est actif (sinon null : je ne suis pas membre). */
export function sharedAccess(memberships: Membership[], ownerId: string | null | undefined): Membership | null {
  return memberships.find((m) => m.status === 'actif' && m.ownerId === ownerId) ?? null;
}

/** Peut-il écrire (déposer, renommer, classer) dans les dossiers de ce compte ? */
export function canWriteShared(m: Membership | null): boolean {
  return m !== null && m.access && m.role === 'editeur';
}

export const sharedLabel = (m: Membership): string => `Partagé par ${m.ownerName}`;
