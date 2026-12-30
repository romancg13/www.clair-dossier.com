// Modèle d'analyse ClairDossier — partie PURE des livrables (catalogue, types,
// chronologie déterministe, corrections humaines, libellés). Aucune dépendance
// lourde : importable par le site (espace client, démo) sans embarquer pdf-lib.
// La génération des fichiers (PDF/DOCX/XLSX/CSV/ICS) reste dans deliverables.ts,
// qui ré-exporte tout ce module (API du worker et des tests inchangée).
import { deadlineKey, type Evidence } from './ai-pipeline.ts';

/* ── Catalogue ──────────────────────────────────────────────────────────── */

export const DELIVERABLE_CATALOG = [
  { key: 'resume', label: 'Résumé IA', slug: 'Resume-IA', description: 'Synthèse courte et détaillée, faits sourcés, points d’attention et prochaines actions.' },
  { key: 'dashboard', label: 'Tableau de bord', slug: 'Dashboard', description: 'Vue d’ensemble : couverture documentaire, échéances proches, contradictions, pièces manquantes.' },
  { key: 'chronologie', label: 'Chronologie', slug: 'Chronologie', description: 'Événements datés et sourcés, date du document distinguée de la date de l’événement.' },
  { key: 'dates', label: 'Dates modifiables', slug: 'Dates-modifiables', description: 'Date extraite, date retenue, motif, source, auteur et historique des corrections.' },
  { key: 'echeances', label: 'Échéances et calendrier', slug: 'Echeances', description: 'Dates mentionnées, calculées ou à confirmer ; calendrier ICS à importer.' },
  { key: 'relances', label: 'Relances e-mails', slug: 'Relances', description: 'Projets de messages contextualisés — brouillons, jamais envoyés automatiquement.' },
] as const;

export type DeliverableKey = (typeof DELIVERABLE_CATALOG)[number]['key'];

/** Livrable d'appartenance d'un fichier généré (`<slug>-r<révision>.<ext>`), sinon null. */
export function deliverableKeyOf(fileName: string): DeliverableKey | null {
  const hit = DELIVERABLE_CATALOG.find((d) => new RegExp(`^${d.slug}-r\\d+\\.[a-z]+$`, 'i').test(fileName));
  return hit ? hit.key : null;
}

/**
 * Rattachement au catalogue tolérant aux alias historiques : après le nom
 * strict `<slug>-r<n>.<ext>`, accepte le slug seul ou suivi d'un séparateur
 * (« Resume-IA.pdf », « resume-ia (1).PDF », « Échéances-r2.ics » avec accents),
 * casse et accents ignorés. Sert uniquement à choisir la carte d'affichage :
 * la décision généré/manuel revient au type enregistré (`generated_by`),
 * jamais au nom du fichier quand ce type est disponible.
 */
export function deliverableKeyFromName(fileName: string): DeliverableKey | null {
  const strict = deliverableKeyOf(fileName);
  if (strict) return strict;
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const base = norm(fileName).replace(/\.[a-z0-9]+$/, '');
  const hit = DELIVERABLE_CATALOG.find((d) => {
    const slug = norm(d.slug);
    return base === slug || (base.startsWith(slug) && /^[-._ (]/.test(base.slice(slug.length)));
  });
  return hit ? hit.key : null;
}

/* ── Modèle de données ──────────────────────────────────────────────────── */

export type Precision = 'day' | 'month' | 'year' | 'unknown';
type Sourced = { evidence: Evidence[]; unverified?: boolean };

/** Nature d'une date lue dans une pièce (lectures récentes ; les anciennes n'ont que `kind`). */
export const DATE_NATURES = ['date_document', 'evenement_passe', 'date_proposee', 'rendez_vous', 'date_contractuelle', 'echeance_paiement', 'audience', 'delai_procedural', 'delai_administratif', 'autre'] as const;
export type DateNature = (typeof DATE_NATURES)[number];
export const NATURE_LABEL: Record<DateNature, string> = {
  date_document: 'Date du document', evenement_passe: 'Événement passé', date_proposee: 'Date proposée', rendez_vous: 'Rendez-vous',
  date_contractuelle: 'Date contractuelle', echeance_paiement: 'Échéance de paiement', audience: 'Audience', delai_procedural: 'Délai de procédure',
  delai_administratif: 'Délai administratif', autre: 'Échéance',
};

export interface AnalysisDeadline extends Sourced {
  title: string;
  date: string | null;
  kind: 'mentioned' | 'computed' | 'hypothesis';
  basis: string;
  priority: 'haute' | 'normale' | 'basse';
  nature?: DateNature;
  /** Données d'une échéance calculée (calcul refait sans le modèle, delais.ts). */
  computation?: { start_date: string; amount: number; unit: 'jour' | 'mois' | 'an'; regime: 'procedure_civile' | 'contractuel' | 'administratif' | 'autre'; acte?: string | null; residence?: string | null } | null;
  /** Anciennes clés (libellé du modèle) de la même échéance : une suppression ou correction faite sous l'une reste respectée. */
  aliases?: string[];
  /** Pièces d'où la date a été lue, gardées même si leurs extraits de preuve sont écartés à la vérification. */
  documents?: string[];
  /** « pièce|page » (page « null » : inconnue) des autres dates du même jour dans les lectures : rapprochement prudent. */
  sameDay?: string[];
}

export interface ChronoEvent extends Sourced {
  key: string;
  date: string;
  precision: Precision;
  kind: 'document_date' | 'event_date';
  label: string;
}

export interface AnalysisData {
  summary_short: string;
  summary_long: string;
  parties: ({ name: string; role: string } & Sourced)[];
  facts: ({ text: string; status: 'documented' | 'asserted_by_party' | 'inferred' | 'missing' } & Sourced)[];
  deadlines: AnalysisDeadline[];
  /** Échéances proposées par la synthèse, avant fusion avec celles écrites dans les pièces (recalcul sans nouvel appel). */
  model_deadlines?: AnalysisDeadline[];
  contradictions: ({ text: string } & Sourced)[];
  missing_items: { text: string; why: string }[];
  attention_points: string[];
  next_actions: string[];
  reminder_drafts: { audience: 'client' | 'third_party'; subject: string; body: string; suggested_date: string | null; recipient_hint: string }[];
  events: ChronoEvent[];
}

export interface CoverageInfo {
  total: number;
  extracted: number;
  unsupported: number;
  failed: number;
  pending: number;
  complete: boolean;
  /** Pièces dont une partie n'a pas pu être analysée (absent des analyses antérieures). */
  partielles?: number;
  stripped_references?: number;
}

export interface PieceRef {
  id: string;
  file_name: string;
  created_at: string;
}

/** Correction humaine d'un événement (table append-only ai_event_overrides). */
export interface EventOverride {
  event_key: string;
  retained_date: string | null;
  label: string | null;
  hidden: boolean;
  reason: string;
  author: string;
  created_at: string;
}

/** Échéance telle qu'enregistrée dans dossier_deadlines (corrections et ajouts manuels inclus). */
export interface DeadlineRow {
  ai_key: string | null;
  title: string;
  due_date: string;
  due_time: string | null;
  priority: 'haute' | 'normale' | 'basse';
  done: boolean;
  user_edited: boolean;
  description: string | null;
}

/* ── Chronologie déterministe ───────────────────────────────────────────── */

export type ExtractedDate = {
  date: string;
  precision: Precision;
  label: string;
  kind: 'document_date' | 'event_date' | 'deadline';
  nature?: DateNature | null;
  /** `locator` et `status` (extrait retrouvé ou non dans la pièce) : posés par le moteur de recette, absents ailleurs. */
  evidence: { page: number | null; quote: string; locator?: string | null; status?: 'found' | 'not_found' | 'unknown' }[];
};

type EvidenceLike = { document_id: string; page: number | null; quote: string; locator?: string | null };

/** Union de références sans doublon (même pièce, même page ou repère, même extrait), ordre conservé. */
export function uniqueEvidence<E extends EvidenceLike>(ev: E[]): E[] {
  const seen = new Set<string>();
  return ev.filter((e) => {
    const k = `${e.document_id}\u0000${e.page ?? ''}\u0000${e.locator ?? ''}\u0000${e.quote}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Échéances identiques (même date, même objet normalisé = même `deadlineKey`, celle des ai_key) relevées
 * dans plusieurs pièces : une seule ligne, champs de la première, preuves réunies sans doublon.
 * Deux objets différents le même jour restent deux échéances : le libellé replié complet est aussi
 * comparé, car `deadlineKey` le tronque à 60 caractères.
 */
export function mergeSameDeadlines<T extends { title: string; date: string | null; evidence: EvidenceLike[]; aliases?: string[]; documents?: string[]; sameDay?: string[] }>(deadlines: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const d of deadlines) {
    const k = `${deadlineKey(d.title, d.date ?? '0000')}|${d.title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()}`;
    const prev = byKey.get(k);
    if (!prev) { byKey.set(k, d); continue; }
    // Anciennes clés (alias) des deux côtés : une correction ou suppression faite sous l'une d'elles reste respectée.
    const aliases = [...new Set([...(prev.aliases ?? []), ...(d.aliases ?? [])])];
    const documents = [...new Set([...(prev.documents ?? []), ...(d.documents ?? [])])];
    // Autres dates du jour de chaque pièce réunie : le rapprochement ne dépend pas de l'ordre des pièces.
    const sameDay = [...new Set([...(prev.sameDay ?? []), ...(d.sameDay ?? [])])];
    byKey.set(k, { ...prev, evidence: uniqueEvidence([...prev.evidence, ...d.evidence]), ...(aliases.length ? { aliases } : {}), ...(documents.length ? { documents } : {}), ...(sameDay.length ? { sameDay } : {}) });
  }
  return [...byKey.values()];
}

/**
 * Chronologie construite SANS modèle à partir des extractions par pièce :
 * aucune date n'est inventée, chaque événement garde toutes ses sources (sans doublon) et
 * les doublons (même date, même libellé) sont fusionnés.
 *
 * La clé (`deadlineKey(libellé, date)`) est celle des corrections humaines (ai_event_overrides.event_key) :
 * elle ne change pas. Elle ignore la nature (date du document / événement) et tronque le libellé à
 * 60 caractères : scinder ces cas créerait des clés nouvelles et rattacherait une correction existante
 * à l'un des deux événements selon l'ordre des pièces. Fusion laissée telle quelle, à dessein.
 */
export function buildChronology(extractions: { document_id: string; data: { dates?: ExtractedDate[] } | null }[]): ChronoEvent[] {
  const byKey = new Map<string, ChronoEvent>();
  for (const x of extractions) {
    for (const d of x.data?.dates ?? []) {
      if (d.kind === 'deadline' || !/^\d{4}(-\d{2}){0,2}$/.test(d.date)) continue;
      const key = deadlineKey(d.label, d.date);
      // Statut et repère conservés quand l'extraction les porte : sans eux, chaque jalon s'afficherait
      // « extrait non retrouvé dans la pièce ». Forme inchangée pour les extractions qui ne les ont pas.
      const evidence = d.evidence.map((e) => ({
        document_id: x.document_id,
        page: e.page,
        ...(e.locator != null ? { locator: e.locator } : {}),
        quote: e.quote,
        ...(e.status ? { status: e.status } : {}),
      }));
      const prev = byKey.get(key);
      byKey.set(key, prev
        ? { ...prev, evidence: uniqueEvidence([...prev.evidence, ...evidence]) }
        : { key, date: d.date, precision: d.precision, kind: d.kind, label: d.label, evidence: uniqueEvidence(evidence) });
    }
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label, 'fr'));
}

export interface RetainedEvent extends ChronoEvent {
  retained_date: string;
  retained_label: string;
  hidden: boolean;
  edited: boolean;
  reason?: string;
  author?: string;
  edited_at?: string;
}

/** Applique la DERNIÈRE correction humaine de chaque événement (l'historique complet reste en base). */
export function applyOverrides(events: ChronoEvent[], overrides: EventOverride[]): RetainedEvent[] {
  const latest = new Map<string, EventOverride>();
  for (const o of [...overrides].sort((a, b) => a.created_at.localeCompare(b.created_at))) latest.set(o.event_key, o);
  return events
    .map((e) => {
      const o = latest.get(e.key);
      return {
        ...e,
        retained_date: o?.retained_date ?? e.date,
        retained_label: o?.label ?? e.label,
        hidden: o?.hidden ?? false,
        edited: Boolean(o),
        reason: o?.reason,
        author: o?.author,
        edited_at: o?.created_at,
      };
    })
    .sort((a, b) => a.retained_date.localeCompare(b.retained_date) || a.retained_label.localeCompare(b.retained_label, 'fr'));
}

/* ── Mise en forme ──────────────────────────────────────────────────────── */

export function frDate(iso: string | null | undefined): string {
  if (!iso) return 'à déterminer';
  const [y, m, d] = iso.split('-');
  return d ? `${d}/${m}/${y}` : m ? `${m}/${y}` : y;
}

export const KIND_LABEL = { mentioned: 'Date mentionnée dans une pièce', computed: 'Date calculée', hypothesis: 'Hypothèse à confirmer' } as const;
export const FACT_LABEL = { documented: 'documenté', asserted_by_party: 'déclaré par une partie', inferred: 'déduit', missing: 'manquant' } as const;

/** Extrait que la vérification n'a pas retrouvé dans la pièce : signalé, jamais omis (la page reste utile pour vérifier). */
export function sources(ev: (Evidence & { status?: string })[], names: Map<string, string>, separateur = ' ; '): string {
  if (!ev.length) return 'non sourcé';
  return ev.map((e) => `${names.get(e.document_id) ?? 'pièce'}${e.page ? ` p.${e.page}` : ''}${e.status === 'not_found' ? ' (extrait non retrouvé, à vérifier)' : ''}`).join(separateur);
}

export function coverageLabel(c: CoverageInfo): string {
  return c.complete
    ? `Analyse complète — ${c.extracted} pièce${c.extracted > 1 ? 's' : ''} exploitée${c.extracted > 1 ? 's' : ''}${c.unsupported ? `, ${c.unsupported} format(s) non pris en charge` : ''}`
    : `Analyse PARTIELLE — ${c.extracted}/${c.total} pièces exploitées${c.pending ? `, ${c.pending} en attente` : ''}${c.failed ? `, ${c.failed} en échec` : ''}${c.unsupported ? `, ${c.unsupported} non prise(s) en charge` : ''}${c.partielles ? `, ${c.partielles} lue(s) en partie` : ''}`;
}

/**
 * Analyse exploitable, ou null. Le moteur enregistre `data = {}` quand aucune pièce n'a pu être lue :
 * cette ligne décrit une couverture, pas une analyse (aucun champ à lire).
 */
export function usableAnalysis(data: unknown): AnalysisData | null {
  const a = data as Partial<AnalysisData> | null | undefined;
  return a && typeof a.summary_short === 'string' && a.summary_short.trim() ? (a as AnalysisData) : null;
}
