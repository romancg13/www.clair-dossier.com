// Suivi de l'analyse dans l'espace client : pause pièce par pièce, décompte, prochaine échéance. Pur, sans dépendance.
// Mêmes règles que src/lib/espace-dossier.ts de recette/max-souverain (module absent de la production).

/** Seule formulation de la pause « limite » (limite mensuelle ou essai gratuit). */
export const PAUSE_LIMITE = "Analyse en pause : la limite prévue est atteinte.";

/** « 3 / 12 pièces lues » (compte réel, borné aux pièces déposées) ; null sans pièce déposée. */
export function decomptePieces(lues: number, deposees: number): string | null {
  // Le participe s'accorde avec les pièces déposées, pas avec le nombre déjà lu.
  const pluriel = deposees > 1 ? "s" : "";
  return deposees > 0 ? `${Math.max(0, Math.min(lues, deposees))} / ${deposees} pièce${pluriel} lue${pluriel}` : null;
}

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

/** Première échéance non faite à venir (aujourd'hui compris) ; sinon la plus ancienne en retard, dite dépassée ; null s'il n'y en a pas. */
export function prochaineEcheance<T extends { due_date: string; done: boolean }>(items: readonly T[], today: string): { echeance: T; depassee: boolean } | null {
  const ouvertes = items.filter((d) => !d.done).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const aVenir = ouvertes.find((d) => d.due_date >= today);
  if (aVenir) return { echeance: aVenir, depassee: false };
  return ouvertes[0] ? { echeance: ouvertes[0], depassee: true } : null;
}

/**
 * Interrogation périodique : rend l'état précédent quand la réponse du serveur lui est identique. React ne
 * redessine alors rien (ni le panneau, ni la page du dossier) tant qu'il n'y a rien de nouveau à montrer.
 */
export function garder<T>(suivant: T): (precedent: T) => T {
  const cle = JSON.stringify(suivant);
  return (precedent) => (JSON.stringify(precedent) === cle ? precedent : suivant);
}

type EnteteSynthese = { revision: number; created_at: string; cost_cents: number | string; coverage: unknown };
type TravailSuivi = { id: string; kind: string; status: string; updated_at: string | null };

/**
 * Empreinte de tout ce qui accompagne un changement de la synthèse : sa révision, sa couverture, son coût et les
 * travaux TERMINÉS qui l'écrivent (synthèse, livrables — jamais les lectures de pièces). Empreinte identique =
 * contenu inchangé. Un travail en attente ou en cours n'y figure pas : il est remis en file à chaque pièce lue
 * sans rien écrire, et son achèvement, lui, change l'empreinte.
 */
export function empreinteSynthese(entete: EnteteSynthese | null, travaux: readonly TravailSuivi[]): string {
  const e = entete && [entete.revision, entete.created_at, String(entete.cost_cents), entete.coverage];
  return JSON.stringify([e, travaux.filter((j) => j.kind !== "extract" && j.status !== "queued" && j.status !== "running").map((j) => [j.id, j.status, j.updated_at])]);
}

/** Le contenu de la synthèse est relu à la fin du traitement et dès que son empreinte change ; jamais sinon. */
export function relireSynthese(enCours: boolean, empreinte: string, connue: string | undefined): boolean {
  return !enCours || empreinte !== connue;
}
