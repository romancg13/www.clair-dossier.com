// Dictée dans le champ de Max — reconnaissance vocale DU NAVIGATEUR (Web Speech API), jamais un service de
// ClairDossier. Activée SEULEMENT si le navigateur confirme le traitement sur l'appareil (processLocally, vérifié par
// SpeechRecognition.available) ; sinon — API absente, non vérifiable ou traitement distant possible — bouton masqué :
// l'audio ne part jamais chez l'éditeur du navigateur. Aucune écoute permanente (une phrase, 60 s au plus).
// Spécification : https://webaudio.github.io/web-speech-api/ (processLocally, available()).

export type ModeDictee = "local" | "masque";
export const DICTEE_DUREE_MAX_MS = 60_000;

type Disponibilite = "unavailable" | "downloadable" | "downloading" | "available";
export type ConstructeurReconnaissance = (new () => ReconnaissanceVocale) & {
  available?: (o: { langs: string[]; processLocally?: boolean }) => Promise<Disponibilite>;
};
export interface ReconnaissanceVocale {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

/** Constructeur de la reconnaissance vocale du navigateur, ou null (plan C). */
export function constructeurDictee(w: unknown): ConstructeurReconnaissance | null {
  const g = (w ?? {}) as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  const c = g.SpeechRecognition ?? g.webkitSpeechRecognition;
  return typeof c === "function" ? (c as ConstructeurReconnaissance) : null;
}

/** Mode de dictée : « local » seulement si le navigateur confirme le traitement sur l'appareil pour le français ; sinon masquée. */
export async function modeDictee(c: ConstructeurReconnaissance | null): Promise<ModeDictee> {
  if (!c || typeof c.available !== "function") return "masque";
  try {
    return (await c.available({ langs: ["fr-FR"], processLocally: true })) === "available" ? "local" : "masque";
  } catch {
    return "masque";
  }
}

/** Texte reconnu ajouté au champ (jamais envoyé), borné à la longueur du champ. */
export function ajouterDictee(valeur: string, dicte: string, max = 2000): string {
  const t = dicte.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return valeur;
  return (valeur.trim() ? `${valeur.replace(/\s+$/, "")} ${t}` : t).slice(0, max);
}
