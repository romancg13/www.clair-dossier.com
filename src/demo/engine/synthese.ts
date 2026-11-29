// Moteur de DÉMONSTRATION — synthèse d'un dossier à partir des lectures, par règles, sans modèle.
//
// Même forme que `ai_analyses.data` et `ai_analyses.coverage` écrits par le worker réel : la
// consolidation par règles du service produit le contenu, la chronologie est calculée par
// buildChronology (aucune date inventée), et chaque référence est contrôlée comme en production.
import { checkEvidence, coverage as couverture, type Coverage, type Evidence } from '../../../supabase/functions/_shared/ai-pipeline.ts';
import { buildChronology, type ChronoEvent } from '../../../supabase/functions/_shared/analysis-model.ts';
import { consolidateByRules } from '../../../supabase/functions/_shared/engine/rules.ts';
import type { AnalysisOutput } from '../../../supabase/functions/_shared/engine/schemas.ts';
import { frLongDate } from '../../../supabase/functions/_shared/engine/text-rules.ts';
import { MENTION_IMAGE, MODELE_DEMO, estImageNonLue, type ExtractionDemo } from './lecture.ts';

/** Mention imposée, placée dans le résumé court (affiché en premier sur le site et dans le PDF). */
export const MENTION_DEMO = "Démonstration : lecture par règles, sans modèle d'IA. En service réel, l'analyse est faite par le modèle et plus complète.";

export interface PieceLue {
  document_id: string;
  file_name: string;
  /** null : lecture pas encore faite. */
  status: 'ok' | 'unsupported' | 'error' | null;
  pages: number | null;
  data: ExtractionDemo | null;
  error?: string | null;
}

export interface ContexteDossier {
  title?: string | null;
  typology?: string | null;
  objective?: string | null;
  /** Jour de référence (AAAA-MM-JJ) : sépare les échéances passées des échéances à venir. Défaut : aujourd'hui. */
  today?: string;
  /** Horodatage de la couverture. Défaut : maintenant. */
  generatedAt?: string;
}

type Verifie<T> = T & { unverified: boolean };
export type AnalyseDemo = Omit<AnalysisOutput, 'parties' | 'facts' | 'deadlines' | 'contradictions'> & {
  parties: Verifie<AnalysisOutput['parties'][number]>[];
  facts: Verifie<AnalysisOutput['facts'][number]>[];
  deadlines: Verifie<AnalysisOutput['deadlines'][number]>[];
  contradictions: Verifie<AnalysisOutput['contradictions'][number]>[];
  events: ChronoEvent[];
};
export type CouvertureDemo = Coverage & { usable?: number; stripped_references?: number; generated_at?: string; note?: string };

export interface Synthese {
  /** Objet vide quand aucune pièce n'a pu être lue (même convention que le worker réel). */
  data: AnalyseDemo | Record<string, never>;
  coverage: CouvertureDemo;
  model: string | null;
}

const jourLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Relance proposée pour une échéance écrite, dépassée, et qui ne dépend pas du client (la consolidation
 * du service ne rédige de projet que pour un écart ou une pièce manquante). Le texte ne reprend que le
 * libellé et la date lus dans la pièce.
 */
function relanceRetard(a: AnalysisOutput, today: string): AnalysisOutput['reminder_drafts'] {
  const retard = a.deadlines.filter((d) => d.kind === 'mentioned' && d.owner === 'tiers' && d.date && d.date < today).sort((x, y) => (y.date ?? '').localeCompare(x.date ?? ''))[0];
  if (!retard?.date) return [];
  return [{
    audience: 'third_party',
    subject: `Relance : échéance du ${frLongDate(retard.date)} dépassée`,
    body: `Bonjour,\n\nSauf erreur de notre part, l'échéance du ${frLongDate(retard.date)} est dépassée (« ${retard.title} »). Pourriez-vous nous indiquer où en est ce point ?\n\nCordialement,`,
    suggested_date: today,
    recipient_hint: 'votre interlocuteur',
    condition: 'À envoyer seulement si la situation n’a pas déjà été réglée ; relisez et adaptez avant tout envoi.',
    related_deadline: retard.date,
  }];
}

/** Synthèse du dossier : résumé, chronologie, échéances, écarts entre pièces, pièces manquantes, relances proposées, sources. */
export function synthese(pieces: PieceLue[], ctx: ContexteDossier = {}): Synthese {
  const today = ctx.today ?? jourLocal();
  const cov = couverture(pieces.map((p) => p.status));
  const lues = pieces.filter((p): p is PieceLue & { data: ExtractionDemo } => p.status === 'ok' && !!p.data);
  if (!lues.length) return { data: {}, coverage: { ...cov, note: 'aucune pièce exploitable' }, model: null };

  const events = buildChronology(lues.map((p) => ({ document_id: p.document_id, data: p.data })));
  const images = pieces.filter(estImageNonLue);
  const out = consolidateByRules({
    today,
    title: ctx.title ?? 'Dossier',
    typology: ctx.typology ?? null,
    objective: ctx.objective ?? null,
    pieces: lues.map((p) => ({ document_id: p.document_id, file_name: p.file_name, data: p.data })),
    events: events.map((e) => ({ key: e.key, date: e.date, kind: e.kind, label: e.label, evidence: e.evidence })),
    total: pieces.length,
    // Une image non lue par la démonstration n'est pas « illisible » : on ne demande pas au client de la redéposer.
    unreadable: pieces.filter((p) => (p.status === 'unsupported' || p.status === 'error') && !estImageNonLue(p)).map((p) => ({ document_id: p.document_id, file_name: p.file_name, reason: p.error ?? 'Pièce non lisible' })),
    // Présente d'après son nom : une image déposée n'est pas annoncée « manquante » quand une autre pièce la cite.
    others: images.map((p) => ({ document_id: p.document_id, file_name: p.file_name })),
  });
  // La consolidation annonce ces pièces « en attente de lecture » : ici, elles ne seront pas lues. On le dit tel quel.
  const sansPromesse = (t: string) => t.replace(/\d+ pièces? (?:sont|est) en attente de lecture : vous serez prévenu dès que les résultats seront prêts/i, `${images.length} image${images.length > 1 ? 's' : ''} non lue${images.length > 1 ? 's' : ''} dans la démonstration`);
  // Deux copies d'une même pièce relèvent le même écart : une seule ligne.
  const unique = <T extends { text: string }>(items: T[]) => items.filter((it, i) => items.findIndex((x) => x.text === it.text) === i);

  // Contrôle des références, comme le worker réel : une preuve hors dossier est retirée et comptée.
  const connues = new Set(lues.map((p) => p.document_id));
  const pages = new Map(lues.map((p) => [p.document_id, p.pages]));
  let retirees = 0;
  const verifier = <T extends { evidence: Evidence[] }>(items: T[]): Verifie<T>[] =>
    items.map((it) => {
      const gardees = it.evidence.filter((e) => checkEvidence([e], connues, pages).ok);
      retirees += it.evidence.length - gardees.length;
      return { ...it, evidence: gardees, unverified: gardees.length === 0 };
    });

  const data: AnalyseDemo = {
    ...out,
    situation: sansPromesse(out.situation),
    summary_short: `${sansPromesse(out.summary_short)} ${MENTION_DEMO}`,
    parties: verifier(out.parties),
    facts: verifier(out.facts),
    deadlines: verifier(out.deadlines),
    contradictions: verifier(unique(out.contradictions)),
    attention_points: [...new Set(out.attention_points.filter((t) => !/pièce\(s\) non exploitée\(s\)/.test(t))), ...images.map((p) => `« ${p.file_name} » : ${MENTION_IMAGE.toLowerCase()}.`)],
    reminder_drafts: [...out.reminder_drafts, ...relanceRetard(out, today)],
    events,
  };
  return { data, coverage: { ...cov, usable: lues.length, stripped_references: retirees, generated_at: ctx.generatedAt ?? new Date().toISOString() }, model: MODELE_DEMO };
}
