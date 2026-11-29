// Moteur de DÉMONSTRATION — lecture d'une pièce par RÈGLES déterministes, sans réseau ni modèle.
//
// Réutilise le moteur par règles du service (supabase/functions/_shared/engine) : préparation de la
// pièce (type réel, pages, texte), extraction sourcée, vérification des extraits. La sortie reprend
// les clés de `ai_extractions.data` (schéma 2 du worker) ; les champs en plus du moteur par règles
// (repère `locator`, nature d'un montant, pièces citées) sont facultatifs pour le site.
// Rien n'est inventé : chaque date, montant ou nom est une sous-chaîne du texte, citée avec sa source.
import { checkEvidence, type Evidence } from '../../../supabase/functions/_shared/ai-pipeline.ts';
import { extractByRules } from '../../../supabase/functions/_shared/engine/rules.ts';
import { verifyExtraction, type StoredExtraction } from '../../../supabase/functions/_shared/engine/verify.ts';

/** Version de schéma écrite en base : celle du worker réel (pièces identiques reprises entre lectures de même version). */
export const SCHEMA_VERSION = '2';
/** « Modèle » enregistré : dit clairement qu'aucun modèle n'a lu la pièce. */
export const MODELE_DEMO = 'demo-regles';
export const MENTION_IMAGE = "Lecture de l'image non réalisée dans la démonstration";
const SUITE_IMAGE = 'En service réel, les photos et les documents numérisés sont lus par le modèle.';

export type ExtractionDemo = Omit<StoredExtraction, 'verification'> & {
  verification: StoredExtraction['verification'] & { evidence_problems: string[] };
};

export interface Lecture {
  /** `ok` : pièce lue. `unsupported` : pièce non lue (motif dans `error`) — jamais de contenu supposé. */
  status: 'ok' | 'unsupported';
  pages: number | null;
  data: ExtractionDemo | null;
  error: string | null;
}

/** Texte par page d'un PDF : chargé à la demande (pdf.js ne pèse rien hors démonstration). */
async function textePdf(octets: Uint8Array): Promise<string[]> {
  const { pdfText } = await import('../../../recette/server/pdf-text.ts');
  return pdfText(octets);
}

const vide = (type: string, notes: string): ExtractionDemo => ({
  document_type: type,
  language: 'fr',
  summary: `${MENTION_IMAGE}.`,
  parties: [], dates: [], amounts: [], references: [], obligations: [], requests: [], alleged_facts: [], referenced_documents: [],
  missing_elements: [],
  quality: { readable: false, notes },
  verification: { found: 0, not_found: 0, unknown: 0, pages: null, evidence_problems: [] },
});

/** Pièce non lue faute de lecture d'image (limite de la démonstration, pas un défaut du fichier). */
export const estImageNonLue = (l: { status: string | null; error?: string | null }) => l.status === 'unsupported' && (l.error ?? '').startsWith(MENTION_IMAGE);

/**
 * Lit une pièce. PDF textuel, .txt, .csv, .eml, .docx, .xlsx : extraction par règles. Image ou PDF
 * numérisé : extraction minimale, dite telle quelle. Fichier vide, corrompu ou de format inconnu : motif.
 */
export async function lirePiece(nom: string, mime: string | null, octets: Uint8Array, o: { pdfText?: (b: Uint8Array) => Promise<string[]> } = {}): Promise<Lecture> {
  // Chargée à la demande : la préparation embarque pdf-lib (comptage des pages), inutile tant qu'aucune pièce n'est lue.
  const { preparePiece } = await import('../../../supabase/functions/_shared/engine/reading.ts');
  const prep = await preparePiece(octets, nom, mime, { pdfText: o.pdfText ?? textePdf });
  if (!prep.ok) return { status: 'unsupported', pages: null, data: null, error: prep.reason };
  const piece = prep.piece;
  if (piece.needsVision) {
    const type = piece.kind === 'image' ? 'image' : 'document numérisé';
    return { status: 'unsupported', pages: piece.pages, data: vide(type, `${MENTION_IMAGE} (${nom}). ${SUITE_IMAGE}`), error: `${MENTION_IMAGE}. ${SUITE_IMAGE}` };
  }
  const lu = verifyExtraction(extractByRules(piece, nom), piece);
  // Même contrôle que le worker réel : chaque preuve porte un extrait non vide et une page du document.
  const preuves: Evidence[] = [lu.parties, lu.dates, lu.amounts, lu.references, lu.obligations, lu.requests, lu.alleged_facts, lu.referenced_documents]
    .flatMap((items) => items.flatMap((it) => it.evidence.map((e) => ({ document_id: 'piece', page: e.page, quote: e.quote }))));
  const controle = checkEvidence(preuves, new Set(['piece']), new Map([['piece', piece.pages]]));
  return { status: 'ok', pages: piece.pages, data: { ...lu, verification: { ...lu.verification, evidence_problems: controle.problems } }, error: null };
}
