// Schémas de sortie du worker de production (version 2), déplacés tels quels depuis ai-worker/index.ts pour être
// partagés : le fournisseur Anthropic les impose (sortie structurée), le fournisseur souverain les reçoit en JSON
// Schema compact et les MÊMES validateurs vérifient chaque sortie. Aucune modification de contenu.
// « zod » : npm:zod@4.6.7 (import map de ai-worker/deno.json ; node_modules sous Node).
import { z } from 'zod';
import type { Validateur } from './contrat.ts';

const PageQuote = z.object({ page: z.number().int().nullable(), quote: z.string() });
const DocRef = z.object({ document_id: z.string(), page: z.number().int().nullable(), quote: z.string() });

export const ExtractionSchema = z.object({
  document_type: z.string(),
  language: z.string(),
  summary: z.string(),
  parties: z.array(z.object({ name: z.string(), role: z.string(), evidence: z.array(PageQuote) })),
  dates: z.array(z.object({ date: z.string(), precision: z.enum(['day', 'month', 'year', 'unknown']), label: z.string(), kind: z.enum(['document_date', 'event_date', 'deadline']), evidence: z.array(PageQuote) })),
  amounts: z.array(z.object({ amount: z.number(), currency: z.string(), label: z.string(), evidence: z.array(PageQuote) })),
  references: z.array(z.object({ value: z.string(), label: z.string(), evidence: z.array(PageQuote) })),
  obligations: z.array(z.object({ text: z.string(), owner: z.string(), evidence: z.array(PageQuote) })),
  requests: z.array(z.object({ text: z.string(), evidence: z.array(PageQuote) })),
  alleged_facts: z.array(z.object({ text: z.string(), asserted_by: z.string(), evidence: z.array(PageQuote) })),
  missing_elements: z.array(z.string()),
  quality: z.object({ readable: z.boolean(), notes: z.string() }),
});

// La chronologie n'est PAS demandée au modèle : elle est calculée à partir des extractions.
export const AnalysisSchema = z.object({
  summary_short: z.string(),
  summary_long: z.string(),
  parties: z.array(z.object({ name: z.string(), role: z.string(), evidence: z.array(DocRef) })),
  facts: z.array(z.object({ text: z.string(), status: z.enum(['documented', 'asserted_by_party', 'inferred', 'missing']), evidence: z.array(DocRef) })),
  deadlines: z.array(z.object({ title: z.string(), date: z.string().nullable(), kind: z.enum(['mentioned', 'computed', 'hypothesis']), basis: z.string(), priority: z.enum(['haute', 'normale', 'basse']), evidence: z.array(DocRef) })),
  contradictions: z.array(z.object({ text: z.string(), evidence: z.array(DocRef) })),
  missing_items: z.array(z.object({ text: z.string(), why: z.string() })),
  attention_points: z.array(z.string()),
  next_actions: z.array(z.string()),
  reminder_drafts: z.array(z.object({ audience: z.enum(['client', 'third_party']), subject: z.string(), body: z.string(), suggested_date: z.string().nullable(), recipient_hint: z.string() })),
});

export type Extraction = z.infer<typeof ExtractionSchema>;
export type LlmAnalysis = z.infer<typeof AnalysisSchema>;

/** Validateur commun (message d'erreur court, réutilisé pour la réparation). */
export function validateurZod<T>(schema: z.ZodType<T>): Validateur<T> {
  return (data) => {
    const r = schema.safeParse(data);
    return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join(' ; ') };
  };
}

/** JSON Schema compact transmis au modèle souverain (même schéma que celui imposé au fournisseur Anthropic). */
export const EXTRACTION_JSON = z.toJSONSchema(ExtractionSchema);
export const ANALYSIS_JSON = z.toJSONSchema(AnalysisSchema);
