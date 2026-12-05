// Moteur documentaire IA — helpers PURS (aucune dépendance Deno/Supabase/Anthropic),
// partagés par la fonction `ai-worker` et testés sous Node (tests/ai-pipeline.test.ts).
//
// Règle : tout ce qui sort du modèle est une DONNÉE non fiable ; ces fonctions
// vérifient de façon déterministe ce que le worker enregistre et publie.

export type InputKind = 'pdf' | 'image' | 'docx' | 'sheet' | 'text' | 'unsupported';

/** Type de lecture d'une pièce, décidé sur le MIME réel puis l'extension. */
export function detectInputKind(fileName: string, mime: string | null | undefined): InputKind {
  const m = (mime ?? '').toLowerCase();
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (/^image\/(jpeg|png|webp|gif)$/.test(m) || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image';
  if (m.includes('wordprocessingml') || ext === 'docx') return 'docx';
  if (m.includes('spreadsheetml') || ext === 'xlsx' || m === 'text/csv' || ext === 'csv') return 'sheet';
  if (m.startsWith('text/') || ['txt', 'md', 'eml'].includes(ext) || m === 'message/rfc822') return 'text';
  return 'unsupported';
}

/** Plafonds d'une « lecture simple », seule éligible au modèle rapide (AI_MODEL_EXTRACT_FAST). */
export const SIMPLE_READ_MAX_BYTES = 300_000;
export const SIMPLE_READ_MAX_PAGES = 2;

/**
 * Lecture simple : texte natif court, ou PDF d'au plus deux pages et 300 Ko.
 * Jamais une image (photo ou numérisation : la lecture visuelle reste au modèle principal).
 */
export function isSimpleRead(kind: InputKind, pages: number | null, bytes: number): boolean {
  if (kind === 'image' || kind === 'unsupported') return false;
  return bytes <= SIMPLE_READ_MAX_BYTES && (pages === null || pages <= SIMPLE_READ_MAX_PAGES);
}

/** Référence à une pièce : document, page (si connue) et extrait justificatif. */
export interface Evidence {
  document_id: string;
  page: number | null;
  quote: string;
}

export interface EvidenceCheck {
  ok: boolean;
  problems: string[];
}

/**
 * Chaque preuve doit pointer une pièce du dossier, citer un extrait non vide et
 * une page plausible. Les preuves d'une extraction de pièce unique doivent
 * toutes porter sur CETTE pièce (aucune fuite inter-dossier possible).
 */
export function checkEvidence(
  evidences: Evidence[],
  knownDocumentIds: ReadonlySet<string>,
  pagesByDocument: ReadonlyMap<string, number | null>,
): EvidenceCheck {
  const problems: string[] = [];
  evidences.forEach((e, i) => {
    if (!knownDocumentIds.has(e.document_id)) problems.push(`preuve ${i}: pièce inconnue ${e.document_id}`);
    if (!e.quote || !e.quote.trim()) problems.push(`preuve ${i}: extrait vide`);
    const pages = pagesByDocument.get(e.document_id) ?? null;
    if (e.page !== null && (!Number.isInteger(e.page) || e.page < 1)) problems.push(`preuve ${i}: page invalide ${e.page}`);
    if (e.page !== null && pages !== null && e.page > pages) problems.push(`preuve ${i}: page ${e.page} > ${pages}`);
  });
  return { ok: problems.length === 0, problems };
}

/** Parcourt récursivement un objet et collecte tous les tableaux `evidence`. */
export function collectEvidence(node: unknown, out: Evidence[] = []): Evidence[] {
  if (Array.isArray(node)) {
    for (const item of node) collectEvidence(item, out);
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === 'evidence' && Array.isArray(value)) {
        for (const e of value) {
          if (e && typeof e === 'object' && typeof (e as Evidence).document_id === 'string') out.push(e as Evidence);
        }
      } else {
        collectEvidence(value, out);
      }
    }
  }
  return out;
}

/* ── Coût ───────────────────────────────────────────────────────────────── */

/** Tarifs API Anthropic ($ par million de jetons) — à vérifier à chaque changement de modèle. */
export const MODEL_PRICES_USD_PER_MTOK: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-fable-5-2': { input: 8, output: 40 },
};
const MAX_PRICE = Object.values(MODEL_PRICES_USD_PER_MTOK).reduce((m, p) => (p.output > m.output ? p : m));

/** Coût en centimes d'euro (approximation 1 USD ≈ 0,92 EUR, arrondi au 1/100 de centime). */
export function estimateCostCents(model: string, inputTokens: number, outputTokens: number, usdToEur = 0.92): number {
  // Modèle absent du tableau : compté au tarif le plus élevé, jamais à 0 (les plafonds de dépense resteraient aveugles).
  const p = MODEL_PRICES_USD_PER_MTOK[model] ?? MAX_PRICE;
  const usd = (inputTokens / 1_000_000) * p.input + (outputTokens / 1_000_000) * p.output;
  return Math.round(usd * usdToEur * 100 * 100) / 100;
}

/* ── Alerte de budget ───────────────────────────────────────────────────── */

/** Seuils d'alerte, en pourcentage du plafond mensuel. */
export const BUDGET_ALERT_THRESHOLDS = [70, 90, 100] as const;
export type BudgetAlertThreshold = (typeof BUDGET_ALERT_THRESHOLDS)[number];

/**
 * Seuil le plus élevé franchi par la dépense du mois, ou null en dessous de 70 %.
 * La dépense ne redescend jamais dans le mois : signaler le seul seuil le plus élevé suffit à ne
 * jamais revenir sur un seuil inférieur. Plafond absent ou valeurs illisibles : aucune alerte.
 */
export function budgetAlertThreshold(spentCents: number, budgetCents: number): BudgetAlertThreshold | null {
  if (!Number.isFinite(spentCents) || !Number.isFinite(budgetCents) || budgetCents <= 0) return null;
  const crossed = BUDGET_ALERT_THRESHOLDS.filter((t) => spentCents * 100 >= budgetCents * t);
  return crossed.length ? crossed[crossed.length - 1] : null;
}

export interface BudgetAlert {
  /** 'global' ou identifiant technique du compte. */
  scope: string;
  /** Mois calendaire AAAA-MM. */
  month: string;
  threshold: BudgetAlertThreshold;
  spentCents: number;
  budgetCents: number;
}

const euros = (cents: number): string => `${(cents / 100).toFixed(2).replace('.', ',')} €`;

/** E-mail d'alerte à l'administrateur : des chiffres seulement, aucune donnée de dossier. */
export function budgetAlertEmail(a: BudgetAlert): { subject: string; text: string } {
  const global = a.scope === 'global';
  return {
    subject: `ClairDossier — budget d'analyse : ${a.threshold} % du plafond ${global ? 'global' : "d'un compte"} (${a.month})`,
    text: [
      `Alerte de budget du moteur d'analyse — seuil de ${a.threshold} % franchi.`,
      '',
      `Portée : ${global ? 'plafond global, tous comptes confondus' : `plafond par compte — identifiant technique ${a.scope}`}`,
      `Mois : ${a.month}`,
      `Dépense du mois : ${euros(a.spentCents)}`,
      `Plafond mensuel : ${euros(a.budgetCents)}`,
      '',
      'Les nouveaux traitements sont suspendus à l’approche du plafond (réserve de sécurité de 5 %) ; documents et résultats sont conservés.',
      'Une seule alerte est envoyée par seuil, par portée et par mois.',
      '',
      'Notification automatique — ClairDossier. Aucune donnée de dossier dans cet e-mail.',
    ].join('\n'),
  };
}

/* ── Reprise après une erreur du fournisseur ────────────────────────────── */

/** Essais au plus d'un travail dont l'échec est passager chez le fournisseur (429, 5xx), puis échec définitif. */
export const PROVIDER_MAX_ATTEMPTS = 6;
const PROVIDER_RETRY_BASE_MS = 15_000;
const PROVIDER_RETRY_MAX_MS = 10 * 60_000;

export type FailurePlan = { action: 'retry'; delayMs: number } | { action: 'fail' } | { action: 'default' };

/**
 * Suite à donner à un travail en échec, selon le code HTTP du fournisseur (absent : erreur hors fournisseur)
 * et le nombre d'essais déjà faits (celui-ci compris) :
 *  - 400, 413, 422 : la même requête échouerait à l'identique → échec définitif, aucune nouvelle tentative ;
 *  - 408, 409, 429, 5xx : passager → nouvelle tentative différée, attente doublée à chaque essai (15 s, 30 s,
 *    1 min…), jamais plus courte que le délai demandé par le fournisseur, plafonnée à 10 min ; essais bornés ;
 *  - tout le reste (réseau, stockage, base, clé ou modèle mal configurés) : règle générale de la file
 *    (ai_finish_job : 3 essais, attente de 2 puis 4 minutes).
 */
export function failurePlan(status: number | undefined, attempts: number, retryAfterMs: number | null = null): FailurePlan {
  if (status === 400 || status === 413 || status === 422) return { action: 'fail' };
  if (status === 408 || status === 409 || status === 429 || (status !== undefined && status >= 500)) {
    if (attempts >= PROVIDER_MAX_ATTEMPTS) return { action: 'fail' };
    const progressive = PROVIDER_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1);
    return { action: 'retry', delayMs: Math.min(PROVIDER_RETRY_MAX_MS, Math.max(progressive, retryAfterMs ?? 0)) };
  }
  return { action: 'default' };
}

/** En-tête `retry-after` exprimé en secondes → millisecondes ; null s'il est absent ou illisible. */
export function parseRetryAfterMs(value: string | null | undefined): number | null {
  const seconds = Number(value);
  return value && Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null;
}

/* ── Exports texte ──────────────────────────────────────────────────────── */

/**
 * CSV RFC 4180 (séparateur « ; » attendu par Excel en français), BOM UTF-8.
 * Le contenu vient des pièces (donnée non fiable) : toute cellule commençant par
 * = + - @ ou une tabulation est préfixée d'une apostrophe pour qu'un tableur ne
 * l'interprète jamais comme une formule (injection CSV).
 */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const raw = v === null || v === undefined ? '' : String(v);
    const s = typeof v !== 'number' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[";\n\r']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

export interface IcsEvent {
  uid: string;
  /** Date ISO `YYYY-MM-DD` ; une échéance sans heure reste une journée entière. */
  date: string;
  time?: string | null;
  summary: string;
  description?: string;
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Calendrier ICS (RFC 5545). Les dates sans heure sont des `VALUE=DATE` (pas de fuseau appliqué). */
export function buildIcs(events: IcsEvent[], calendarName: string, stamp = new Date()): string {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ClairDossier//Echeances//FR',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${icsEscape(calendarName)}`,
  ];
  for (const e of events) {
    const d = e.date.replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${dtstamp}`);
    if (e.time) {
      const hhmm = e.time.replace(/:/g, '').slice(0, 4);
      lines.push(`DTSTART;TZID=Europe/Paris:${d}T${hhmm}00`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${d}`);
    }
    lines.push(`SUMMARY:${icsEscape(e.summary)}`);
    if (e.description) lines.push(`DESCRIPTION:${icsEscape(e.description)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/* ── Couverture ─────────────────────────────────────────────────────────── */

export interface Coverage {
  total: number;
  extracted: number;
  unsupported: number;
  failed: number;
  pending: number;
  complete: boolean;
}

/** Couverture documentaire : « analyse complète » uniquement si TOUTES les pièces lisibles sont extraites. */
export function coverage(statuses: Array<'ok' | 'unsupported' | 'error' | null>): Coverage {
  const total = statuses.length;
  const extracted = statuses.filter((s) => s === 'ok').length;
  const unsupported = statuses.filter((s) => s === 'unsupported').length;
  const failed = statuses.filter((s) => s === 'error').length;
  const pending = statuses.filter((s) => s === null).length;
  return { total, extracted, unsupported, failed, pending, complete: total > 0 && pending === 0 && failed === 0 };
}

/** Clé stable d'une échéance IA (même libellé + même date ⇒ même ligne à la réanalyse). */
export function deadlineKey(title: string, date: string): string {
  const slug = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return `${date}:${slug}`;
}

/** Nom de fichier sûr pour le stockage (même règle que le site). */
export function safeFileName(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
}
