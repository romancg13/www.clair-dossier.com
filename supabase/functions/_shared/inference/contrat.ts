// Couche d'inférence de Max — contrat commun (pur, sans dépendance : Deno et Node).
//
// Trois fournisseurs derrière une seule interface :
//  - « souverain » : passerelle OpenAI-compatible auto-hébergée (modèles à poids ouverts) ;
//  - « anthropic » : l'existant, inchangé, activable seulement par MAX_PROVIDER=anthropic (défaut de la production) ;
//  - « regles »    : moteur déterministe existant (aucun réseau).
// Côté client, les modèles sont LOGIQUES (max-minimal … max-extra) : la passerelle les traduit selon son registre
// et rend le modèle réel (x-max-model) et son plan (x-max-plan). Un niveau n'est jamais simulé : le modèle réel
// est enregistré tel que la passerelle le déclare.

export type Effort = 'minimal' | 'normal' | 'ultra' | 'extra';
export const EFFORTS: readonly Effort[] = ['minimal', 'normal', 'ultra', 'extra'];
/** Identifiant LOGIQUE envoyé à la passerelle. extra = même modèle qu'ultra, budget de sortie et vérification plus élevés. */
export const MODELE_LOGIQUE: Record<Effort, string> = { minimal: 'max-minimal', normal: 'max-normal', ultra: 'max-ultra', extra: 'max-extra' };

export type NomFournisseur = 'souverain' | 'anthropic' | 'regles';
/** Plan de service : A optimal, B équivalent sûr, C dégradé honnête (règles ou modèle de secours). */
export type Plan = 'A' | 'B' | 'C';

export interface MessageChat {
  role: 'user' | 'assistant';
  content: string;
}

export interface Demande {
  effort: Effort;
  systeme: string;
  messages: MessageChat[];
  maxTokens: number;
  temperature?: number;
  /** Demande une sortie JSON (response_format json_object : accepté mais non garanti par la passerelle). */
  json?: boolean;
  /** Diffusion : chaque morceau de texte est transmis au fil de l'eau. */
  onTexte?: (delta: string) => void;
  /** Heure limite absolue (ms depuis l'époque) : borne la génération, reprise comprise (limite d'exécution de l'hôte). */
  echeance?: number;
  /** Le texte déjà diffusé est abandonné (moteur coupé en cours de route, reprise sur le moteur de secours). */
  onReprise?: () => void;
}

export interface Usage {
  entree: number;
  sortie: number;
}

export interface Resultat {
  texte: string;
  usage: Usage;
  /** Modèle réel déclaré par la passerelle (x-max-model), sinon l'identifiant logique. */
  modele: string;
  plan: Plan;
  dureeMs: number;
  /** Moteur qui a répondu : 'principal' (MAX_INFERENCE_URL) ou 'secours' (MAX_INFERENCE_URL_B). */
  moteur: 'principal' | 'secours';
  /** La sortie a été coupée à la longueur maximale (finish_reason « length »). */
  coupe: boolean;
}

/** Échec d'inférence : l'appelant passe au plan suivant (moteur de secours, puis règles). Jamais de détail de compte. */
export class ErreurInference extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly dureeMs = 0,
  ) {
    super(message);
    this.name = 'ErreurInference';
  }
}

export interface Fournisseur {
  readonly nom: 'souverain';
  generer(d: Demande): Promise<Resultat>;
}

/** Résultat d'une validation : réutilise les validateurs existants (schémas zod, registre d'outils). */
export type Validation<T> = { ok: true; data: T } | { ok: false; error: string };
export type Validateur<T> = (data: unknown) => Validation<T>;
