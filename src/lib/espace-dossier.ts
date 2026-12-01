// Espace dossier en trois onglets — logique pure (aucun accès réseau), testée par tests/espace-dossier.test.ts :
// état réel du dossier, anciens liens vers les cinq onglets, résumé court, intitulé proposé, priorités visibles.
import { nettoyer } from "./commandes-rapides";
import { CLE_TITRE_PROVISOIRE, TITRE_PROVISOIRE_OUI } from "./dossier-auto";

/* ── Onglets et anciens liens ───────────────────────────────────────────── */

export type Onglet = "apercu" | "documents" | "suivi";
export type Destination = { onglet: Onglet; ancre: string | null };

/** Anciens onglets (apercu, pieces, echeances, dashboard, activite) et alias lisibles → nouvel emplacement. */
const DESTINATIONS = new Map<string, Destination>([
  ["apercu", { onglet: "apercu", ancre: null }],
  ["vue-d-ensemble", { onglet: "apercu", ancre: null }],
  ["documents", { onglet: "documents", ancre: null }],
  ["dashboard", { onglet: "documents", ancre: "resultats" }],
  ["tableau-de-bord", { onglet: "documents", ancre: "resultats" }],
  ["resultats", { onglet: "documents", ancre: "resultats" }],
  ["pieces", { onglet: "documents", ancre: "pieces" }],
  ["suivi", { onglet: "suivi", ancre: null }],
  ["chronologie", { onglet: "suivi", ancre: "chronologie" }],
  ["echeances", { onglet: "suivi", ancre: "echeances" }],
  ["activite", { onglet: "suivi", ancre: "activite" }],
]);

const cle = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Onglet (et section) demandés par l'adresse : « ?onglet=… » (ou « ?tab=… »), sinon l'ancre « #… ». Inconnu : vue d'ensemble. */
export function destinationOnglet(search: string, hash: string): Destination {
  const q = new URLSearchParams(search);
  let ancre = hash.replace(/^#/, "");
  try {
    ancre = decodeURIComponent(ancre);
  } catch {
    /* ancre mal encodée : lue telle quelle */
  }
  return DESTINATIONS.get(cle(q.get("onglet") ?? q.get("tab") ?? ancre)) ?? { onglet: "apercu", ancre: null };
}

/* ── État réel du dossier ───────────────────────────────────────────────── */

/** Les cinq libellés d'état imposés. Aucun n'est affiché sans le fait qui le fonde. */
export const ETATS = {
  analyse: "ClairDossier analyse vos documents.",
  prets: "Vos résultats sont prêts.",
  aJour: "Tout est à jour.",
  aVerifier: "Une information est à vérifier.",
  reprise: "Traitement interrompu. Reprise en cours.",
} as const;

export type FaitsDossier = {
  cloture: boolean;
  /** Des travaux d'analyse sont réellement ouverts côté serveur. */
  analyseEnCours: boolean;
  /** Un travail ouvert a échoué et sera relancé par le serveur. */
  reprise: boolean;
  /** Analyse arrêtée : limite atteinte (mensuelle, ou d'essai gratuit), ou compte qui n'y a plus droit. */
  pause: "limite" | "essai" | "droits" | null;
  /** Au moins un document de résultat est publié. */
  resultats: boolean;
  /** Résultats publiés depuis la dernière visite (ou première visite). */
  nouveaux: boolean;
  /** Nombre de points à vérifier. */
  aVerifier: number;
  /** Pièces lues / pièces déposées (compte réel ; 0 déposée = pas de décompte). */
  lues: number;
  deposees: number;
  /**
   * L'analyse automatique est ouverte aux comptes, mais ce dossier n'en bénéficie pas : compte sans abonnement
   * actif (« abonnement »), ou pièces déposées sans qu'elle soit activée (« a_activer »). Absent ou null : inconnu,
   * ou analyse non ouverte — le libellé neutre du suivi s'applique.
   */
  sansAnalyse?: "abonnement" | "a_activer" | null;
  /** Libellé neutre du suivi, pour un dossier sans analyse automatique. */
  repli: string;
  /** Consigne de l'étape, affichée seulement avec le libellé neutre. */
  conseil?: string | null;
};

export type EtatDossier = { libelle: string; detail: string | null; ton: "travail" | "pret" | "attention" | "neutre" };

const CONSERVES = "Vos pièces et vos résultats sont conservés.";
/** Seule formulation de la pause « limite » : ligne d'état de la page et panneau d'analyse. */
export const PAUSE_LIMITE = "Analyse en pause : la limite prévue est atteinte.";

/** « 3 / 12 pièces lues » (compte réel, borné aux pièces déposées) ; null sans pièce déposée. */
export function decomptePieces(lues: number, deposees: number): string | null {
  // Le participe s'accorde avec les pièces déposées, pas avec le nombre déjà lu.
  const pluriel = deposees > 1 ? "s" : "";
  return deposees > 0 ? `${Math.max(0, Math.min(lues, deposees))} / ${deposees} pièce${pluriel} lue${pluriel}` : null;
}

export function etatDossier(f: FaitsDossier): EtatDossier {
  const decompte = decomptePieces(f.lues, f.deposees);
  if (f.cloture) return { libelle: `${f.repli}.`, detail: f.conseil ?? null, ton: "neutre" };
  if (f.analyseEnCours) return { libelle: f.reprise ? ETATS.reprise : ETATS.analyse, detail: decompte, ton: f.reprise ? "attention" : "travail" };
  if (f.pause === "limite" || f.pause === "essai") return { libelle: PAUSE_LIMITE, detail: CONSERVES, ton: "attention" };
  if (f.pause === "droits") return { libelle: "L'analyse automatique est suspendue sur votre compte.", detail: CONSERVES, ton: "attention" };
  if (f.resultats && f.nouveaux) return { libelle: ETATS.prets, detail: decompte, ton: "pret" };
  if (f.resultats && f.aVerifier > 0) return { libelle: ETATS.aVerifier, detail: decompte, ton: "attention" };
  if (f.resultats) return { libelle: ETATS.aJour, detail: decompte, ton: "pret" };
  // L'analyse est ouverte aux comptes mais ne tourne pas sur ce dossier : on le dit, plutôt qu'un « traitement en cours ».
  if (f.sansAnalyse === "abonnement") return { libelle: "Dossier enregistré.", detail: `L'analyse automatique demande un abonnement actif. ${CONSERVES}`, ton: "neutre" };
  if (f.sansAnalyse === "a_activer") return { libelle: "Dossier enregistré.", detail: "L'analyse automatique n'est pas activée sur ce dossier.", ton: "neutre" };
  return { libelle: `${f.repli}.`, detail: f.conseil ?? null, ton: "neutre" };
}

/* ── Travaux d'analyse : pause et reprise ───────────────────────────────── */

type Travail = { kind: string; document_id?: string | null; status: string; last_error: string | null };

/**
 * Pièces dont la DERNIÈRE lecture a été refusée pour limite atteinte (travaux triés du plus récent au plus ancien).
 * `enLigne` : pièces encore présentes (une pièce à la corbeille n'est jamais reprise, sa pause ne compte plus).
 * `motif` : préfixe du refus (« BUDGET: essai » pour l'essai gratuit seul).
 */
export function piecesEnPause(travaux: readonly Travail[], enLigne?: ReadonlySet<string>, motif = "BUDGET"): number {
  const derniere = new Map<string, Travail>();
  for (const j of travaux) {
    if (j.kind === "extract" && j.document_id && (!enLigne || enLigne.has(j.document_id)) && !derniere.has(j.document_id)) derniere.set(j.document_id, j);
  }
  return [...derniere.values()].filter((j) => j.status === "failed" && (j.last_error ?? "").startsWith(motif)).length;
}

/** Un travail ouvert qui porte un motif d'erreur est relancé — sauf le relais normal d'une synthèse, qui n'est pas une interruption. */
export const repriseReelle = (lastError: string | null): boolean => Boolean(lastError) && !lastError!.startsWith("relais");

/* ── Prochaine échéance ─────────────────────────────────────────────────── */

/** Première échéance non faite à venir (aujourd'hui compris) ; sinon la plus ancienne en retard, dite dépassée ; null s'il n'y en a pas. */
export function prochaineEcheance<T extends { due_date: string; done: boolean }>(items: readonly T[], today: string): { echeance: T; depassee: boolean } | null {
  const ouvertes = items.filter((d) => !d.done).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const aVenir = ouvertes.find((d) => d.due_date >= today);
  if (aVenir) return { echeance: aVenir, depassee: false };
  return ouvertes[0] ? { echeance: ouvertes[0], depassee: true } : null;
}

/* ── Résumé court ───────────────────────────────────────────────────────── */

// ponytail: découpage en phrases par ponctuation + liste d'abréviations courantes ; une abréviation absente
// de la liste coupe une phrase en deux (le résumé reste lisible). Un vrai segmenteur (Intl.Segmenter) si besoin.
const ABREVIATIONS = new Set(["m", "mm", "mme", "mmes", "mlle", "me", "dr", "pr", "st", "ste", "art", "al", "n", "no", "p", "pp", "cf", "ex", "env", "réf", "ref", "tél", "tel", "etc", "sté", "ets"]);

/** Les premières phrases (4 au plus) du résumé publié ; null s'il n'y en a pas. */
export function resumeCourt(texte: string | null | undefined, max = 4): string | null {
  const net = String(texte ?? "").replace(/\s+/g, " ").trim();
  if (!net) return null;
  const phrases: string[] = [];
  let courante = "";
  for (const morceau of net.match(/[^.!?…]+[.!?…]*\s*/g) ?? [net]) {
    courante += morceau;
    const fin = /(\S*?)([.!?…]+)\s+$/.exec(courante);
    // Phrase terminée : ponctuation suivie d'une espace, et le dernier mot n'est ni une abréviation ni une initiale.
    if (!fin) continue;
    const mot = fin[1].toLowerCase().replace(/^[^\p{L}\d]+/u, "");
    if (fin[2] === "." && (ABREVIATIONS.has(mot) || /^\p{L}$/u.test(mot))) continue;
    phrases.push(courante.trim());
    courante = "";
  }
  if (courante.trim()) phrases.push(courante.trim());
  return phrases.slice(0, Math.max(1, max)).join(" ");
}

/* ── Intitulé proposé (titre provisoire) ────────────────────────────────── */

const TITRE_MAX = 120;
const PARTIE_MAX = 60;

/** Le dossier a été créé avec un titre provisoire : marque écrite par la création rapide (une seule convention, celle de dossier-auto). */
export function titreProvisoire(answers: Record<string, unknown> | null | undefined): boolean {
  return answers?.[CLE_TITRE_PROVISOIRE] === TITRE_PROVISOIRE_OUI;
}

/** Partie principale de l'analyse : la première nommée clairement, sourcée de préférence. Null sinon. */
export function partiePrincipale(parties: unknown): string | null {
  if (!Array.isArray(parties)) return null;
  const nommees = parties.flatMap((p) => {
    const nom = nettoyer(typeof (p as { name?: unknown } | null)?.name === "string" ? (p as { name: string }).name : "");
    return nom.length >= 2 && nom.length <= PARTIE_MAX && /\p{L}/u.test(nom) ? [{ nom, sure: (p as { unverified?: unknown }).unverified !== true }] : [];
  });
  return (nommees.find((p) => p.sure) ?? nommees[0])?.nom ?? null;
}

/** « Type de dossier — partie principale », ou null si l'un manque ou si c'est déjà le titre. */
export function titrePropose(type: string | null | undefined, partie: string | null | undefined, actuel: string | null | undefined): string | null {
  const t = nettoyer(type ?? "");
  const p = nettoyer(partie ?? "");
  if (!t || !p) return null;
  const titre = `${t} — ${p}`.slice(0, TITRE_MAX);
  return titre.toLowerCase() === (actuel ?? "").trim().toLowerCase() ? null : titre;
}

/* ── Points à vérifier ──────────────────────────────────────────────────── */

export const PRIORITES_VISIBLES = 3;

/** Visibles d'emblée : toutes les urgences, puis trois priorités au plus ; le reste derrière « Voir tout ». */
export function prioritesVisibles<T extends { level: string }>(items: readonly T[], max = PRIORITES_VISIBLES): { visibles: T[]; reste: T[] } {
  const autres = items.filter((i) => i.level !== "urgent");
  return { visibles: [...items.filter((i) => i.level === "urgent"), ...autres.slice(0, max)], reste: autres.slice(max) };
}

/** Titre du bloc : le libellé imposé au singulier, accordé au-delà. */
export function titreAVerifier(total: number): string {
  return total > 1 ? `${total} informations sont à vérifier` : "Une information est à vérifier";
}

/* ── Auteur d'une correction de chronologie ─────────────────────────────── */

/** Valeur `author_role` de ai_event_overrides → libellé affiché dans l'historique. */
export function auteurCorrection(role: string | null | undefined): string {
  return role === "equipe" ? "Équipe ClairDossier" : role === "collaborateur" ? "Collaborateur" : "Titulaire";
}
