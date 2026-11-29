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

/** Coût en centimes d'euro (approximation 1 USD ≈ 0,92 EUR, arrondi au 1/100 de centime). */
export function estimateCostCents(model: string, inputTokens: number, outputTokens: number, usdToEur = 0.92): number {
  const p = MODEL_PRICES_USD_PER_MTOK[model];
  if (!p) return 0;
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

/** Refus pour une raison de COMPTE chez le fournisseur : délai avant de réessayer, sans consommer d'essai. */
export const PROVIDER_HOLD_DELAY_MS = 30 * 60_000;
/** Attente cumulée au plus (depuis la création du travail) avant l'échec définitif. */
export const PROVIDER_HOLD_MAX_MS = 48 * 3_600_000;
/** Seul texte montré au client pendant et après cette attente : rien de technique, aucun détail de compte. */
export const PROVIDER_HOLD_MESSAGE = 'L’analyse automatique est momentanément indisponible. Vos pièces sont conservées ; l’analyse reprendra automatiquement.';
/** Après 48 h d'attente : échec définitif. Aucune promesse de reprise automatique (le travail est relancé depuis la console). */
export const PROVIDER_FAILED_MESSAGE = 'L’analyse automatique n’a pas pu aboutir. Vos pièces sont conservées ; notre équipe la relancera.';

/** Cause de compte : solde ou facturation, clé refusée, accès refusé, modèle introuvable ou retiré. */
export type ProviderAccountIssue = 'credits' | 'cle' | 'acces' | 'modele';

/** Détail d'une erreur du fournisseur : `error.type`, `error.details.error_code`, message, attente déjà cumulée. */
export interface ProviderErrorDetail {
  type?: string | null;
  code?: string | null;
  message?: string | null;
  waitedMs?: number;
}

/** `error.details.error_code` du corps JSON d'une erreur du fournisseur ; null s'il est absent. */
export function providerErrorCode(body: unknown): string | null {
  const code = (body as { error?: { details?: { error_code?: unknown } } } | null | undefined)?.error?.details?.error_code;
  return typeof code === 'string' ? code : null;
}

// Un 400 de solde ou de plafond de dépense porte le type générique « invalid_request_error », sans code :
// seul son message le distingue d'une requête invalide. Complément de dernier recours, après type et code.
const ACCOUNT_MESSAGE = /credit balance|usage limits?|spend(ing)? limit|billing/i;

/**
 * Le refus tient-il au COMPTE du fournisseur (et non à la requête) ? Documentation officielle des erreurs
 * (platform.claude.com/docs/en/api/errors, lue le 29/11/2026) : 401 authentication_error, 402 billing_error,
 * 403 permission_error, 404 not_found_error ; plafond de dépense mensuel = 429 rate_limit_error avec le code
 * « enforced_spend_limit_reached » (sans retry-after, échoue jusqu'au rétablissement) ; solde épuisé ou plafond
 * fixé par l'organisation = 400 invalid_request_error. Décidé sur le code, le statut et le type ; le message
 * ne sert qu'au 400. Rejouer ne sert à rien tant que le compte n'est pas régularisé — mais la pièce n'y est pour rien.
 */
export function providerAccountIssue(status: number | undefined, detail: ProviderErrorDetail = {}): ProviderAccountIssue | null {
  const { type, code, message } = detail;
  if (code === 'enforced_spend_limit_reached' || status === 402 || type === 'billing_error') return 'credits';
  if (status === 401 || type === 'authentication_error') return 'cle';
  if (status === 403 || type === 'permission_error') return 'acces';
  if (status === 404 || type === 'not_found_error') return 'modele';
  if ((status === 400 || type === 'invalid_request_error') && ACCOUNT_MESSAGE.test(message ?? '')) return 'credits';
  return null;
}

const PROVIDER_ISSUE_LABEL: Record<ProviderAccountIssue, string> = {
  credits: 'solde ou facturation (crédits épuisés, plafond de dépense atteint ou moyen de paiement à vérifier)',
  cle: "clé d'accès refusée (invalide, expirée ou révoquée)",
  acces: "accès refusé (droits de la clé ou de l'organisation)",
  modele: 'modèle introuvable ou retiré (réglage du modèle à vérifier)',
};

/** E-mail d'alerte au fondateur (un par jour au plus) : la cause seulement — ni clé, ni détail de compte, ni dossier. */
export function providerAlertEmail(issue: ProviderAccountIssue, day: string): { subject: string; text: string } {
  return {
    subject: "ClairDossier — analyse automatique en attente : compte du fournisseur d'IA à régulariser",
    text: [
      "L'analyse automatique est en attente : le fournisseur d'IA refuse les demandes pour une raison de compte.",
      '',
      `Motif constaté : ${PROVIDER_ISSUE_LABEL[issue]}`,
      `Date : ${day}`,
      '',
      "Ce qui se passe : les pièces déposées sont conservées ; leurs travaux restent en file sans consommer d'essai, avec une nouvelle tentative toutes les 30 minutes. Un travail créé depuis plus de 48 heures passe en échec et devra être relancé depuis la console.",
      "À faire : vérifier le compte du fournisseur d'IA (solde, moyen de paiement, clé, accès au modèle). Dès qu'il est rétabli, l'analyse reprend seule.",
      '',
      'Une seule alerte par jour. Notification automatique — ClairDossier. Aucune clé, aucun détail de compte ni donnée de dossier dans cet e-mail.',
    ].join('\n'),
  };
}

export type FailurePlan =
  | { action: 'retry'; delayMs: number }
  | { action: 'hold'; delayMs: number }
  | { action: 'fail'; clientMessage?: string }
  | { action: 'default' };

/**
 * Suite à donner à un travail en échec, selon le code HTTP du fournisseur (absent : erreur hors fournisseur),
 * le détail de l'erreur (type, code, message) et le nombre d'essais déjà faits (celui-ci compris) :
 *  - raison de COMPTE (providerAccountIssue : solde, clé, accès, modèle) : « hold » — le travail attend 30 min
 *    SANS consommer d'essai ; au-delà de 48 h d'attente cumulée (detail.waitedMs, depuis la création du
 *    travail) : échec définitif avec le seul message destiné au client ;
 *  - 400, 413, 422 : la même requête échouerait à l'identique → échec définitif, aucune nouvelle tentative ;
 *  - 408, 409, 429, 5xx : passager → nouvelle tentative différée, attente doublée à chaque essai (15 s, 30 s,
 *    1 min…), jamais plus courte que le délai demandé par le fournisseur, plafonnée à 10 min ; essais bornés ;
 *  - tout le reste (réseau, stockage, base) : règle générale de la file
 *    (ai_finish_job : 3 essais, attente de 2 puis 4 minutes).
 */
export function failurePlan(status: number | undefined, attempts: number, retryAfterMs: number | null = null, detail: ProviderErrorDetail = {}): FailurePlan {
  if (providerAccountIssue(status, detail)) {
    return (detail.waitedMs ?? 0) >= PROVIDER_HOLD_MAX_MS
      ? { action: 'fail', clientMessage: PROVIDER_FAILED_MESSAGE }
      : { action: 'hold', delayMs: PROVIDER_HOLD_DELAY_MS };
  }
  if (status === 400 || status === 413 || status === 422) return { action: 'fail' };
  if (status === 408 || status === 409 || status === 429 || (status !== undefined && status >= 500)) {
    if (attempts >= PROVIDER_MAX_ATTEMPTS) return { action: 'fail' };
    const progressive = PROVIDER_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1);
    return { action: 'retry', delayMs: Math.min(PROVIDER_RETRY_MAX_MS, Math.max(progressive, retryAfterMs ?? 0)) };
  }
  return { action: 'default' };
}

/**
 * Suite d'un appel PAYÉ dont la réponse est inexploitable (la dépense est inscrite au registre dans tous
 * les cas, par l'appelant). Refus du modèle ou sortie coupée à la longueur maximale : la même requête
 * donnerait le même résultat → échec définitif, aucun nouvel essai payant. Autre sortie non conforme :
 * règle générale de la file (nouvel essai).
 */
export function unusableOutcome(stopReason: string | null | undefined, refusalCategory?: string | null): { retry: boolean; error: string } {
  if (stopReason === 'refusal') return { retry: false, error: `refus du modèle : ${refusalCategory ?? 'inconnu'}` };
  if (stopReason === 'max_tokens') return { retry: false, error: 'réponse du modèle trop longue : sortie coupée avant la fin' };
  return { retry: true, error: 'sortie du modèle non conforme au schéma' };
}

/** En-tête `retry-after` exprimé en secondes → millisecondes ; null s'il est absent ou illisible. */
export function parseRetryAfterMs(value: string | null | undefined): number | null {
  const seconds = Number(value);
  return value && Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null;
}

/* ── Synthèse des dossiers très volumineux ──────────────────────────────── */

// ponytail: estimation au nombre de caractères (aucun appel réseau) ; à remplacer par le comptage
// exact du fournisseur si la marge entre le seuil et la fenêtre du modèle devait se réduire.
/** Caractères par jeton, estimation PRUDENTE (JSON en français, identifiants compris : plutôt 3,5 à 4 en réalité). */
export const SYNTHESIS_CHARS_PER_TOKEN = 3;
/** Jetons d'entrée ESTIMÉS au-delà desquels la synthèse procède par lots (la fenêtre du modèle cède vers 600 000). */
export const SYNTHESIS_MAX_INPUT_TOKENS = 350_000;
/** Marge réservée aux consignes et à l'en-tête du message. */
export const SYNTHESIS_PROMPT_TOKENS = 2_000;
/** Lots au plus : au-delà, la réunion des synthèses partielles ne tiendrait plus dans un appel. */
export const SYNTHESIS_MAX_BATCHES = 12;

/**
 * Seuil effectif : le réglage serveur (AI_SYNTHESIS_MAX_INPUT_TOKENS) ne peut que l'ABAISSER — entier
 * entre deux fois la marge des consignes et le seuil sûr ; absent, illisible ou hors bornes : seuil sûr.
 */
export function synthesisThreshold(configured: string | null | undefined): number {
  const value = configured && /^\d+$/.test(configured) ? Number(configured) : 0;
  return value >= 2 * SYNTHESIS_PROMPT_TOKENS && value <= SYNTHESIS_MAX_INPUT_TOKENS ? value : SYNTHESIS_MAX_INPUT_TOKENS;
}

/** Nombre de jetons estimé d'un texte (toujours arrondi au-dessus). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / SYNTHESIS_CHARS_PER_TOKEN);
}

/** Le message (consignes comprises dans la marge) tient-il dans un seul appel ? */
export function synthesisFits(content: string, maxTokens = SYNTHESIS_MAX_INPUT_TOKENS): boolean {
  return estimateTokens(content) + SYNTHESIS_PROMPT_TOKENS <= maxTokens;
}

export type SynthesisPlan<T> =
  | { mode: 'single' }
  | { mode: 'batches'; batches: T[][] }
  | { mode: 'too_large'; reason: string };

/**
 * Plan de synthèse d'un corpus (une entrée par pièce lue).
 *  - le corpus tient dans un appel : « single » (comportement d'origine, inchangé) ;
 *  - sinon : lots remplis dans l'ordre des pièces, sans jamais dépasser le seuil — même corpus, mêmes
 *    lots ; chaque pièce figure dans UN lot et un seul ; une pièce ajoutée en fin de dossier ne modifie
 *    que le dernier lot (les synthèses partielles déjà payées restent valables) ;
 *  - une pièce plus grosse qu'un lot, ou trop de lots : « too_large » — décidé AVANT tout appel payé.
 */
export function planSynthesis<T>(items: readonly T[], maxTokens = SYNTHESIS_MAX_INPUT_TOKENS): SynthesisPlan<T> {
  if (synthesisFits(JSON.stringify(items), maxTokens)) return { mode: 'single' };
  const capacity = maxTokens - SYNTHESIS_PROMPT_TOKENS;
  const batches: T[][] = [];
  let used = 0;
  for (const item of items) {
    const size = estimateTokens(JSON.stringify(item)) + 1; // + séparateur
    if (size > capacity) return { mode: 'too_large', reason: 'une pièce est à elle seule trop longue pour être synthétisée' };
    if (batches.length === 0 || used + size > capacity) {
      batches.push([]);
      used = 0;
    }
    batches[batches.length - 1].push(item);
    used += size;
  }
  if (batches.length > SYNTHESIS_MAX_BATCHES) {
    return { mode: 'too_large', reason: `il faudrait le traiter en ${batches.length} parties (${SYNTHESIS_MAX_BATCHES} au plus)` };
  }
  return { mode: 'batches', batches };
}

/**
 * Réunion déterministe des synthèses partielles (même structure que la synthèse finale), remise au
 * modèle pour la consolidation. Rubrique par rubrique, dans l'ordre des lots : les listes sont mises
 * bout à bout, les textes (résumés) deviennent une liste d'un texte par lot. Seuls les doublons
 * EXACTS sont retirés : aucun fait, aucune échéance, aucune référence n'est perdu ni modifié ici.
 */
export function mergePartialSyntheses(parts: readonly Record<string, unknown>[]): Record<string, unknown[]> {
  const merged: Record<string, unknown[]> = {};
  const seen = new Set<string>();
  for (const part of parts) {
    for (const [key, value] of Object.entries(part)) {
      merged[key] ??= [];
      for (const item of Array.isArray(value) ? value : [value]) {
        const identity = `${key}\u0000${JSON.stringify(item)}`;
        if (seen.has(identity)) continue;
        seen.add(identity);
        merged[key].push(item);
      }
    }
  }
  return merged;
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

/**
 * Chemin de stockage qu'on peut télécharger avec la clé de service : sous l'espace du titulaire, et de
 * forme sûre (même règle que storage_path_valid, migration 20261201120000) — segments « lettres, chiffres,
 * . _ - » séparés par « / », jamais « . » ni « .. ». Le client du stockage place le chemin tel quel dans
 * l'URL : « ../ », « %2e%2e », « ? », « # » ou « \ » feraient sortir la requête du stockage.
 */
export function storagePathSafe(path: unknown, ownerId: string): path is string {
  return typeof path === 'string'
    && /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)+$/.test(path)
    && !/(^|\/)\.\.?(\/|$)/.test(path)
    && path.startsWith(`${ownerId}/`);
}

/** Nom de fichier sûr pour le stockage (même règle que le site). */
export function safeFileName(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
}
