// Dictée dans le champ de Max — reconnaissance vocale DU NAVIGATEUR (Web Speech API), jamais un service de
// ClairDossier. Plan B : locale si le navigateur le garantit (processLocally, vérifié par
// SpeechRecognition.available) ; sinon proposée seulement sur demande, avec la mention que l'audio peut être envoyé
// à l'éditeur du navigateur ; plan C : API absente → bouton masqué. Aucune écoute permanente (une phrase, 60 s au plus).
// Spécification : https://webaudio.github.io/web-speech-api/ (processLocally, available()).

export type ModeDictee = "local" | "sur_demande" | "masque";
export const DICTEE_DUREE_MAX_MS = 60_000;
export const MENTION_DICTEE =
  "La dictée utilise la reconnaissance vocale de votre navigateur. Votre navigateur ne garantit pas qu’elle reste sur cet appareil : l’audio peut être envoyé à son éditeur (par exemple Google ou Apple) pour être transcrit. Rien n’est enregistré par ClairDossier ; le texte reconnu est seulement placé dans le champ, vous l’envoyez vous-même.";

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

/** Mode de dictée : « local » seulement si le navigateur confirme le traitement sur l'appareil pour le français. */
export async function modeDictee(c: ConstructeurReconnaissance | null): Promise<ModeDictee> {
  if (!c) return "masque";
  if (typeof c.available !== "function") return "sur_demande";
  try {
    return (await c.available({ langs: ["fr-FR"], processLocally: true })) === "available" ? "local" : "sur_demande";
  } catch {
    return "sur_demande";
  }
}

/** Texte reconnu ajouté au champ (jamais envoyé), borné à la longueur du champ. */
export function ajouterDictee(valeur: string, dicte: string, max = 2000): string {
  const t = dicte.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return valeur;
  return (valeur.trim() ? `${valeur.replace(/\s+$/, "")} ${t}` : t).slice(0, max);
}
