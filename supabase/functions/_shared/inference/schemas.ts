// Formes stockées par le worker (schéma « 2 », celui de la production) : imposées au moteur local puis revalidées.
import { z } from 'zod';
import { DATE_NATURES } from '../analysis-model.ts';
import type { QuoteStatus } from '../engine/verify.ts';

export const SCHEMA_VERSION = '2';

const PageQuote = z.object({ page: z.number().int().nullable(), quote: z.string() });
const DocRef = z.object({ document_id: z.string(), page: z.number().int().nullable(), quote: z.string() });

export const ExtractionSchema = z.object({
  document_type: z.string(),
  language: z.string(),
  summary: z.string(),
  parties: z.array(z.object({ name: z.string(), role: z.string(), evidence: z.array(PageQuote) })),
  dates: z.array(z.object({ date: z.string(), precision: z.enum(['day', 'month', 'year', 'unknown']), label: z.string(), kind: z.enum(['document_date', 'event_date', 'deadline']), nature: z.enum(DATE_NATURES).nullable(), evidence: z.array(PageQuote) })),
  amounts: z.array(z.object({ amount: z.number(), currency: z.string(), label: z.string(), evidence: z.array(PageQuote) })),
  references: z.array(z.object({ value: z.string(), label: z.string(), evidence: z.array(PageQuote) })),
  obligations: z.array(z.object({ text: z.string(), owner: z.string(), evidence: z.array(PageQuote) })),
  requests: z.array(z.object({ text: z.string(), evidence: z.array(PageQuote) })),
  alleged_facts: z.array(z.object({ text: z.string(), asserted_by: z.string(), evidence: z.array(PageQuote) })),
  missing_elements: z.array(z.string()),
  quality: z.object({ readable: z.boolean(), notes: z.string() }),
});

// La chronologie n'est PAS demandée au modèle : elle est calculée à partir des lectures.
export const AnalysisSchema = z.object({
  summary_short: z.string(),
  summary_long: z.string(),
  parties: z.array(z.object({ name: z.string(), role: z.string(), evidence: z.array(DocRef) })),
  facts: z.array(z.object({ text: z.string(), status: z.enum(['documented', 'asserted_by_party', 'inferred', 'missing']), evidence: z.array(DocRef) })),
  deadlines: z.array(z.object({
    title: z.string(), date: z.string().nullable(), kind: z.enum(['mentioned', 'computed', 'hypothesis']), basis: z.string(), priority: z.enum(['haute', 'normale', 'basse']), evidence: z.array(DocRef),
    // Pour « computed » seulement : la date est recalculée par des règles fixes ; sans ces données, simple hypothèse.
    computation: z.object({
      start_date: z.string(), amount: z.number().int(), unit: z.enum(['jour', 'mois', 'an']),
      regime: z.enum(['procedure_civile', 'contractuel', 'administratif', 'autre']),
      acte: z.enum(['comparution', 'appel', 'opposition', 'tierce_opposition', 'revision', 'cassation']).nullable(),
      residence: z.enum(['metropole', 'outre_mer', 'etranger']).nullable(),
    }).nullable(),
  })),
  contradictions: z.array(z.object({ text: z.string(), evidence: z.array(DocRef) })),
  missing_items: z.array(z.object({ text: z.string(), why: z.string() })),
  attention_points: z.array(z.string()),
  next_actions: z.array(z.string()),
  reminder_drafts: z.array(z.object({ audience: z.enum(['client', 'third_party']), subject: z.string(), body: z.string(), suggested_date: z.string().nullable(), recipient_hint: z.string() })),
});

type Lue = z.infer<typeof ExtractionSchema>;
export type LlmAnalysis = z.infer<typeof AnalysisSchema>;

/** Citation d'une pièce ; `status` posé par la vérification (absent des lectures antérieures au moteur local). */
export type Citation = { page: number | null; quote: string; status?: QuoteStatus };
type AvecStatut<T> = T extends { evidence: unknown[] } ? Omit<T, 'evidence'> & { evidence: Citation[] } : T;
/** Lecture enregistrée : même forme que la sortie du moteur, citations contrôlées. */
export type Extraction = { [K in keyof Lue]: Lue[K] extends (infer I)[] ? AvecStatut<I>[] : Lue[K] };

/** Listes d'une lecture dont chaque élément porte des citations. */
export const LISTES_SOURCEES = ['parties', 'dates', 'amounts', 'references', 'obligations', 'requests', 'alleged_facts'] as const;
