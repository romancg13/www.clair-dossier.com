// « Mon compte : les dossiers d'abord » — logique pure de la page d'accueil du client (aucun accès réseau).
// État réel d'un dossier, bloc unique « Ce qui nécessite mon attention », recherche par titre,
// dernier dossier consulté (identifiant seul, sur cet appareil) et entrée active de la navigation.
import { isUuid, type KeyValueStore } from './drafts';

/* ── État réel d'un dossier ─────────────────────────────────────────────── */

/** Libellés imposés : toujours fidèles à l'état réel, jamais de progression fictive. */
export const ETATS = {
  analyse: 'ClairDossier analyse vos documents.',
  prets: 'Vos résultats sont prêts.',
  a_jour: 'Tout est à jour.',
  a_verifier: 'Une information est à vérifier.',
  reprise: 'Traitement interrompu. Reprise en cours.',
} as const;
export type EtatDossier = keyof typeof ETATS;

/** Une ligne de public.my_dossiers_state() (migration 20261202110000) : travaux du moteur et dernière publication. */
export type EtatBrut = { dossier_id: string; en_cours: number; reprises: number; echecs: number; publie_le: string | null };

/**
 * État d'un dossier, ou null si rien n'est connu (fonction serveur absente, dossier jamais analysé) :
 * la page affiche alors le statut du dossier, comme avant.
 * @param vuLe dernière visite de ce dossier sur cet appareil (ISO), ou null.
 * @param enRetard une échéance non faite de ce dossier est dépassée.
 */
export function etatDossier(brut: EtatBrut | null | undefined, vuLe: string | null, enRetard: boolean): EtatDossier | null {
  if (brut && brut.reprises > 0) return 'reprise';
  if (brut && brut.en_cours > 0) return 'analyse';
  if (enRetard || (brut && brut.echecs > 0)) return 'a_verifier';
  if (!brut?.publie_le) return null;
  return !vuLe || Date.parse(brut.publie_le) > Date.parse(vuLe) ? 'prets' : 'a_jour';
}

/* ── Ce qui nécessite mon attention ─────────────────────────────────────── */

export type Echeance = { id: string; dossier_id: string; title: string; due_date: string };
export type Note = { id: string; title: string; body: string; link: string; created_at: string; dedupe_key?: string | null };
export type Automatisation = { id: string; title: string; motif: string | null };
/** Un élément du bloc : « attention » (à traiter) ou « a_venir » (échéance plus lointaine, visible sous « Tout voir »). */
export type Element = { cle: string; titre: string; detail: string; to: string; niveau: 'attention' | 'a_venir' };

export const ATTENTION_VISIBLES = 3;
/** Une échéance est « proche » à sept jours ou moins. */
export const PROCHE_JOURS = 7;

/** Jours entre aujourd'hui et l'échéance (dates AAAA-MM-JJ) : négatif si elle est dépassée. */
export function joursRestants(due: string, today: string): number {
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

function quand(j: number): string {
  if (j < 0) return `En retard de ${-j} jour${j < -1 ? 's' : ''}`;
  if (j === 0) return "Aujourd'hui";
  if (j === 1) return 'Demain';
  return `Dans ${j} jours`;
}

/** Échéance visée par une notification « ech:<identifiant>:<palier> », ou null. */
const echeanceDe = (n: Note): string | null => /^ech:([^:]+):/.exec(n.dedupe_key ?? '')?.[1] ?? null;
/** Dossier visé par une notification « docs:<dossier>:<révision> » (documents prêts), ou null. */
const dossierDe = (n: Note): string | null => /^docs:([^:]+):/.exec(n.dedupe_key ?? '')?.[1] ?? null;

/**
 * Réunit échéances, notifications non lues et points à décider en UNE liste sans doublon :
 * une échéance n'apparaît qu'une fois, même si plusieurs notifications en parlent ; « documents prêts » n'apparaît
 * qu'une fois par dossier (la plus récente), avec le nom du dossier.
 * Ordre : échéances en retard puis proches, points à décider, notifications, puis échéances plus lointaines.
 */
export function elementsAttention(input: {
  echeances: Echeance[];
  notes: Note[];
  automatisations: Automatisation[];
  /** Points à décider déjà formulés par la page (paiement en attente, invitation reçue). */
  aDecider?: Omit<Element, 'niveau'>[];
  titres: Record<string, string>;
  today: string;
}): Element[] {
  const vues = new Set<string>();
  const echeances = [...input.echeances]
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .filter((e) => !vues.has(e.id) && vues.add(e.id))
    .map((e): Element => {
      const j = joursRestants(e.due_date, input.today);
      return {
        cle: `ech:${e.id}`,
        titre: e.title,
        detail: `${quand(j)} · ${input.titres[e.dossier_id] || 'Dossier'}`,
        to: `/compte/dossier/${e.dossier_id}`,
        niveau: j <= PROCHE_JOURS ? 'attention' : 'a_venir',
      };
    });
  const notes = input.notes
    .filter((n) => {
      const d = dossierDe(n);
      const id = echeanceDe(n) ?? (d ? `docs:${d}` : null);
      return !id || (!vues.has(id) && vues.add(id));
    })
    .map((n): Element => ({ cle: `note:${n.id}`, titre: n.title, detail: input.titres[dossierDe(n) ?? ''] ?? n.body, to: n.link || '/compte', niveau: 'attention' }));
  const autos = input.automatisations.map((a): Element => ({
    cle: `auto:${a.id}`,
    titre: `Automatisation arrêtée : ${a.title}`,
    detail: a.motif || 'Reprenez-la ou annulez-la.',
    to: '/compte#assistant',
    niveau: 'attention',
  }));
  const aDecider = (input.aDecider ?? []).map((x): Element => ({ ...x, niveau: 'attention' }));
  return [...echeances.filter((e) => e.niveau === 'attention'), ...aDecider, ...autos, ...notes, ...echeances.filter((e) => e.niveau === 'a_venir')];
}

/* ── Recherche par titre ────────────────────────────────────────────────── */

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Vrai si la demande se retrouve dans l'un des textes (sans tenir compte des accents ni de la casse). */
export function correspond(demande: string, textes: (string | null | undefined)[]): boolean {
  const q = norm(demande.trim());
  return !q || textes.some((t) => t && norm(t).includes(q));
}

/* ── Dernier dossier consulté (cet appareil, identifiant seul) ──────────── */

const CLE_DERNIER = 'clairdossier_dernier_dossier_v1';

function magasin(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Retient le dossier que l'on ouvre (silencieux si le stockage est indisponible). */
export function memoriserDernierDossier(id: string, store: KeyValueStore | null = magasin()): void {
  if (!store || !isUuid(id)) return;
  try {
    store.setItem(CLE_DERNIER, id);
  } catch {
    /* stockage plein ou refusé : commodité seulement */
  }
}

export function lireDernierDossier(store: KeyValueStore | null = magasin()): string | null {
  try {
    const id = store?.getItem(CLE_DERNIER) ?? null;
    return id && isUuid(id) ? id : null;
  } catch {
    return null;
  }
}

/* ── Navigation du client connecté ──────────────────────────────────────── */

export type Entree = 'accueil' | 'dossiers' | 'assistant' | 'compte';

/** Ancres de « Mon compte » qui ouvrent les paramètres (second niveau). Toute autre ancre (« #main »…) est ignorée. */
export const ANCRES_PARAMETRES = ['parametres', 'profil', 'abonnement', 'collaborateurs', 'installer'];

/** Entrée de navigation à marquer comme active pour cette adresse. */
export function entreeActive(pathname: string, hash: string): Entree | null {
  if (/^\/(compte\/dossier|dossier)(\/|$)/.test(pathname)) return 'dossiers';
  if (pathname !== '/compte') return null;
  if (hash === '#dossiers' || hash === '#archives') return 'dossiers';
  if (hash === '#assistant') return 'assistant';
  return ANCRES_PARAMETRES.includes(hash.slice(1)) ? 'compte' : 'accueil';
}
