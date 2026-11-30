// Quatre efforts, routés par RÈGLES (gratuites, déterministes) — jamais un niveau simulé :
//  minimal : classement, extraction simple, questions courantes ;
//  normal  : analyse, synthèse, rédaction ;
//  ultra   : contrats complexes, comparaison multi-dossiers ;
//  extra   : dossiers volumineux, vérification croisée (deux passes : production puis vérification).
// Choix manuel du client possible, toujours BORNÉ par son offre.
import { EFFORTS, type Effort } from './contrat.ts';

const RANG: Record<Effort, number> = { minimal: 0, normal: 1, ultra: 2, extra: 3 };
export const effortMin = (a: Effort, b: Effort): Effort => (RANG[a] <= RANG[b] ? a : b);
export const effortMax = (a: Effort, b: Effort): Effort => (RANG[a] >= RANG[b] ? a : b);

/** Effort demandé par le client (requête assistant) : null si absent ou inconnu. */
export function effortValide(v: unknown): Effort | null {
  return typeof v === 'string' && (EFFORTS as readonly string[]).includes(v) ? (v as Effort) : null;
}

/** Niveau de l'assistant (qualify + compétence, sélection existante) → effort. */
export function effortPourNiveau(tier: 'simple' | 'courant' | 'avance'): Effort {
  return tier === 'simple' ? 'minimal' : tier === 'courant' ? 'normal' : 'ultra';
}

/**
 * Effort maximal permis par l'offre (identifiants de src/data/pricing.ts, lus, jamais modifiés). Offre inconnue
 * ou illisible : « normal » (prudence : jamais plus que l'offre d'entrée sans preuve de l'offre).
 */
export function effortMaxOffre(planId: string | null | undefined): Effort {
  if (!planId) return 'normal';
  if (planId === 'essentiel') return 'normal';
  if (planId === 'entrepreneur') return 'ultra';
  if (planId.startsWith('business-pme')) return 'extra';
  return 'normal';
}

/** Effort retenu : le choix du client s'il y en a un, sinon le routage automatique ; toujours borné par l'offre. */
export function effortRetenu(auto: Effort, choixClient: Effort | null, plafond: Effort): Effort {
  return effortMin(choixClient ?? auto, plafond);
}

const CONTRAT = /\b(contrat|bail|convention|statuts|cgv|conditions generales|avenant|protocole|accord)\b/;
const plie = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Lecture d'une pièce : simple → minimal ; contrat de plus de 3 pages → ultra ; sinon normal. */
export function effortLecture(o: { simple: boolean; fileName: string; pages: number | null; extrait?: string }): Effort {
  if (o.simple) return 'minimal';
  if ((o.pages ?? 0) > 3 && CONTRAT.test(plie(`${o.fileName} ${o.extrait?.slice(0, 400) ?? ''}`))) return 'ultra';
  return 'normal';
}

/** Seuil de pièces au-delà duquel une synthèse ordinaire passe en « ultra ». */
export const SYNTHESE_ULTRA_PIECES = 8;

/** Synthèse : dossier traité par lots (volumineux) → extra (vérification croisée) ; beaucoup de pièces → ultra. */
export function effortSynthese(o: { pieces: number; lots: number }): Effort {
  if (o.lots > 0) return 'extra';
  return o.pieces >= SYNTHESE_ULTRA_PIECES ? 'ultra' : 'normal';
}

/**
 * Budget de sortie (jetons) par effort = PLAFOND de la passerelle : identique à scripts/max-souverain/registre.json
 * (efforts.max-*.max_tokens), vérifié par tests/max-souverain.test.ts. Le client ne demande jamais davantage
 * (la passerelle couperait en silence et le JSON arriverait tronqué).
 */
export const SORTIE_MAX: Record<Effort, number> = { minimal: 512, normal: 1_536, ultra: 3_072, extra: 6_144 };
/** Contexte du modèle RÉSIDENT (plan A, registre.json amonts.A.contexte_max) : toute demande doit y tenir. */
export const CONTEXTE_RESIDENT = 12_288;
/** Estimation prudente partagée avec la passerelle (≈ 3 caractères par jeton). */
export const CARACTERES_PAR_JETON = 3;
/** Marge réservée à la consigne système, au schéma JSON ajouté par json.ts et à l'en-tête du message. */
export const MARGE_CONSIGNE_JETONS = 3_000;
