/**
 * Assistance accordée par le client — logique sans React ni Supabase (tests/assistance-intervenant.test.ts).
 * La base décide à chaque lecture (migration 20261230120000) ; ici, on ferme l'affichage dès qu'elle dit non.
 */

/** Ligne de assistance_liste(null) : les accès de l'intervenant connecté. */
export type AccesAssistance = {
  id: string;
  titulaire_id: string;
  organisation: string | null;
  motif: string;
  dossiers: string[];
  duree_minutes: number;
  statut: string;
  demande_at: string;
  expire_at: string | null;
};

export type PieceConsultee = { id: string; nom: string; genre: string; categorie: string | null; octets: number | null };

/** Réponse accordée de assistance_consulter_dossier. */
export type DossierConsulte = {
  acces_id: string;
  expire_at: string;
  dossier: { id: string; intitule: string | null; typologie: string | null; statut: string; cree_le: string };
  pieces: PieceConsultee[];
  echeances: { intitule: string; date: string | null; faite: boolean }[];
  analyse: { revision: number; contenu: { summary_short?: string } | null; relue_le: string | null } | null;
};

export const INTERVALLE_VERIFICATION_MS = 10_000;

export const DUREES = [
  { minutes: 30, label: "30 minutes" },
  { minutes: 60, label: "1 heure" },
  { minutes: 240, label: "4 heures" },
  { minutes: 1440, label: "24 heures" },
  { minutes: 2880, label: "48 heures" },
] as const;

export const STATUTS_ACCES: Record<string, string> = {
  demandee: "En attente du client",
  accordee: "Accès en cours",
  refusee: "Refusée par le client",
  revoquee: "Révoqué",
  expiree: "Expiré",
};

const ERREURS: Record<string, string> = {
  FORBIDDEN: "Action refusée par le serveur.",
  ORGANISATION_INVALIDE: "Cette organisation ne peut pas recevoir de demande.",
  MOTIF_INVALIDE: "Le motif doit compter entre 10 et 300 caractères.",
  DUREE_INVALIDE: "Durée non autorisée.",
  DEMANDES_EN_ATTENTE: "Trois demandes attendent déjà la réponse de cette organisation.",
  PERIMETRE_INVALIDE: "Un des dossiers choisis n'est plus disponible. Actualisez la page.",
};

export function messageErreur(error: { message?: string } | null | undefined): string {
  const code = Object.keys(ERREURS).find((c) => error?.message?.includes(c));
  return code ? ERREURS[code] : "Le serveur n'a pas répondu. Réessayez dans un instant.";
}

/** Seul un accord explicite ouvre l'affichage : réponse vide, partielle ou inattendue = refus. */
export function estAutorise(reponse: unknown): boolean {
  return (reponse as { autorise?: unknown } | null)?.autorise === true;
}

export function accesOuvert(a: Pick<AccesAssistance, "statut" | "expire_at">, maintenant: number): boolean {
  return a.statut === "accordee" && a.expire_at !== null && Date.parse(a.expire_at) > maintenant;
}

/** « 1 h 05 min » au-delà d'une heure, « 04 min 09 s » en dessous. */
export function tempsRestant(expireAt: string, maintenant: number): string {
  const s = Math.max(0, Math.ceil((Date.parse(expireAt) - maintenant) / 1000)) || 0;
  const deux = (n: number) => String(n).padStart(2, "0");
  return s >= 3600
    ? `${Math.floor(s / 3600)} h ${deux(Math.floor((s % 3600) / 60))} min`
    : `${deux(Math.floor(s / 60))} min ${deux(s % 60)} s`;
}

export type MotifFin = "termine" | "indisponible";

type Cible = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/**
 * Vérifie l'accès toutes les 10 s, au retour de focus, d'onglet ou de page (cache de navigation).
 * Un refus termine l'accès ; une vérification impossible ferme aussi l'affichage : dans le doute, on ne montre rien.
 * La fin est définitive et n'est signalée qu'une fois.
 */
export function surveiller(options: {
  verifier: () => PromiseLike<unknown>;
  surExpiration: (expireAt: string) => void;
  surFin: (motif: MotifFin) => void;
  fenetre: Cible;
  document: Cible;
  intervalleMs?: number;
}): { verifier: () => Promise<void>; arreter: () => void } {
  let actif = true;
  const arreter = () => {
    actif = false;
    clearInterval(minuterie);
    options.fenetre.removeEventListener("focus", controler);
    options.fenetre.removeEventListener("pageshow", controler);
    options.document.removeEventListener("visibilitychange", controler);
  };
  const finir = (motif: MotifFin) => {
    if (!actif) return;
    arreter();
    options.surFin(motif);
  };
  const verifier = async () => {
    if (!actif) return;
    try {
      const reponse = await options.verifier();
      if (!actif) return;
      if (!estAutorise(reponse)) return finir("termine");
      const expireAt = (reponse as { expire_at?: unknown }).expire_at;
      if (typeof expireAt === "string") options.surExpiration(expireAt);
    } catch {
      finir("indisponible");
    }
  };
  const controler = () => void verifier();
  const minuterie = setInterval(controler, options.intervalleMs ?? INTERVALLE_VERIFICATION_MS);
  options.fenetre.addEventListener("focus", controler);
  options.fenetre.addEventListener("pageshow", controler);
  options.document.addEventListener("visibilitychange", controler);
  return { verifier, arreter };
}
