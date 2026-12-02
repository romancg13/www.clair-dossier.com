/**
 * Chaîne des échéances : EXTRACTION → CLASSIFICATION → VÉRIFICATION → DÉDUPLICATION → (enregistrement, affichage).
 *
 * Cause du défaut corrigé : seule la courte liste choisie par la synthèse (modèle) alimentait les échéances,
 * alors que la lecture de chaque pièce les relève toutes. Ici, toute date classée « échéance » à la lecture
 * devient une échéance sourcée (pièce + page), sans appel au modèle ; la synthèse ne fait plus qu'ajouter
 * des échéances calculées ou des hypothèses, et une date calculée est recalculée par des règles fixes (delais.ts).
 */
import { deadlineKey } from './ai-pipeline.ts';
import { KIND_LABEL, NATURE_LABEL, mergeSameDeadlines, uniqueEvidence, type AnalysisDeadline, type DateNature, type DeadlineRow, type ExtractedDate } from './analysis-model.ts';
import { computeDeadline, isRealDay, type ActeDistance, type Regime, type Residence, type Unite } from './delais.ts';

/** `sha` : empreinte du fichier ; deux copies identiques lues séparément n'ont pas toujours le même libellé. */
type Extraction = { document_id: string; sha?: string | null; data: { dates?: ExtractedDate[] } | null };

const NOT_A_DEADLINE: ReadonlySet<DateNature> = new Set(['date_document', 'evenement_passe']);
const HIGH: ReadonlySet<DateNature> = new Set(['audience', 'delai_procedural', 'delai_administratif']);

/** Classification : une date relevée « échéance », sauf si sa nature la contredit (date du document, fait passé). */
export function isDeadlineDate(d: ExtractedDate): boolean {
  return d.kind === 'deadline' && !(d.nature && NOT_A_DEADLINE.has(d.nature));
}

/**
 * Échéances écrites dans les pièces, une par date relevée, avec pièce et page ; doublons (même libellé, même date)
 * fusionnés. Copie identique d'une pièce déjà vue : chaque date rejoint l'échéance de même date de la première copie
 * (même clé, sinon seule échéance de ce jour des deux côtés ; son libellé devient un alias), jamais une seconde ligne.
 * Rattachement ambigu (plusieurs échéances le même jour) : la date reste une ligne visible, jamais un alias erroné.
 */
/** « pièce|date » de toutes les dates lues (tous types) → leurs libellés : une date que le modèle dit écrite doit s'y trouver. */
export function readingDates(extractions: Extraction[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const x of extractions) for (const d of x.data?.dates ?? []) {
    const k = `${x.document_id}|${d.date}`;
    out.set(k, [...(out.get(k) ?? []), ...(d.label?.trim() ? [d.label.trim()] : [])]);
  }
  return out;
}

export function deadlinesFromExtractions(extractions: Extraction[], names: Map<string, string>): AnalysisDeadline[] {
  const out: AnalysisDeadline[] = [];
  const firstCopy = new Map<string, AnalysisDeadline[]>();
  for (const x of extractions) {
    const original = x.sha ? firstCopy.get(x.sha) : undefined;
    const mine: AnalysisDeadline[] = [];
    const dates = x.data?.dates ?? [];
    // Date d'émission de la pièce : une « échéance » antérieure est un fait passé cité, pas une échéance (lectures anciennes).
    const issued = dates.filter((d) => d.kind === 'document_date' && d.precision === 'day' && isRealDay(d.date)).map((d) => d.date).sort().at(-1);
    for (const d of dates) {
      if (!isDeadlineDate(d) || !d.label?.trim()) continue;
      if (issued && isRealDay(d.date) && d.date < issued) continue;
      const nature: DateNature = d.nature ?? 'autre';
      // Date impossible (« 2027-02-30 ») : gardée sans date, jamais enregistrée (elle ferait échouer tout l'enregistrement).
      const exact = d.precision === 'day' && isRealDay(d.date);
      const page = d.evidence.find((e) => e.page != null)?.page;
      const where = `« ${names.get(x.document_id) ?? 'pièce'} »${page != null ? `, p. ${page}` : ''}`;
      const dl: AnalysisDeadline = {
        title: d.label.trim(),
        date: exact ? d.date : null,
        kind: nature === 'date_proposee' ? 'hypothesis' : 'mentioned',
        basis: `${NATURE_LABEL[nature]} — écrite dans ${where}${exact ? '' : ` (date incomplète : ${d.date})`}`,
        priority: HIGH.has(nature) ? 'haute' : 'normale',
        nature,
        evidence: uniqueEvidence(d.evidence.map((e) => ({ document_id: x.document_id, page: e.page, quote: e.quote }))),
        documents: [x.document_id],
        ...sameDayPages(dates, d, x.document_id),
      };
      mine.push(dl);
    }
    if (x.sha && !original) firstCopy.set(x.sha, mine);
    out.push(...(original ? joinCopy(mine, original) : mine));
  }
  // Même libellé, même date dans plusieurs pièces : une échéance, mais chaque pièce source est nommée (relecture possible).
  return mergeSameDeadlines(out).map((d) => {
    const others = [...new Map(d.evidence.filter((e) => e.document_id !== d.evidence[0]?.document_id).map((e) => [e.document_id, e])).values()];
    if (!others.length) return d;
    const list = others.map((e) => `« ${names.get(e.document_id) ?? 'pièce'} »${e.page != null ? `, p. ${e.page}` : ''}`).join(' ; ');
    return { ...d, basis: `${d.basis} ; aussi dans ${list}` };
  });
}

/**
 * Autres dates du même jour dans la lecture (audience et paiement d'une même convocation) : leurs pages. La même date
 * répétée sous le même libellé (en-tête et corps d'un acte) n'est pas une autre date : elle est réunie à celle-ci.
 */
function sameDayPages(dates: ExtractedDate[], d: ExtractedDate, documentId: string): { sameDay?: string[] } {
  const key = deadlineKey(d.label ?? '', d.date);
  const pages = dates.filter((o) => o.date === d.date && deadlineKey(o.label ?? '', o.date) !== key).map((o) => `${documentId}|${o.evidence.find((e) => e.page != null)?.page ?? null}`);
  return pages.length ? { sameDay: pages } : {};
}

/** Dates d'une copie identique : rattachées à la première copie (alias + sources) ; renvoie celles restées sans jumelle. */
function joinCopy(copy: AnalysisDeadline[], original: AnalysisDeadline[]): AnalysisDeadline[] {
  const used = new Set<AnalysisDeadline>();
  // Une clé de la copie déjà rattachée : ses autres mentions (libellé répété sur deux pages) vont à la même jumelle.
  const joined = new Map<string, AnalysisDeadline>();
  const keyOf = (d: AnalysisDeadline) => deadlineKey(d.title, d.date!);
  return copy.filter((dl) => {
    if (!dl.date) return true;
    const sameDay = original.filter((o) => o.date === dl.date && !used.has(o));
    // Clés distinctes du jour (un libellé répété sur deux pages reste une seule date).
    const distinct = (list: AnalysisDeadline[]) => new Set(list.filter((x) => x.date === dl.date).map(keyOf)).size;
    const alone = distinct(copy) === 1 && distinct(original) === 1;
    const twin = joined.get(keyOf(dl)) ?? sameDay.find((o) => keyOf(o) === keyOf(dl)) ?? (alone ? sameDay[0] : undefined);
    if (!twin) return true;
    used.add(twin);
    joined.set(keyOf(dl), twin);
    twin.evidence = uniqueEvidence([...twin.evidence, ...dl.evidence]);
    twin.documents = [...new Set([...(twin.documents ?? []), ...(dl.documents ?? [])])];
    const sameDayAll = [...new Set([...(twin.sameDay ?? []), ...(dl.sameDay ?? [])])];
    if (sameDayAll.length) twin.sameDay = sameDayAll;
    const own = keyOf(twin);
    twin.aliases = [...new Set([...(twin.aliases ?? []), keyOf(dl), ...(dl.aliases ?? [])])].filter((k) => k !== own);
    if (!twin.aliases.length) delete twin.aliases;
    return false;
  });
}

const UNITS: ReadonlySet<string> = new Set(['jour', 'mois', 'an']);
const REGIMES: ReadonlySet<string> = new Set(['procedure_civile', 'contractuel', 'administratif', 'autre']);
const ACTES: ReadonlySet<string> = new Set(['comparution', 'appel', 'opposition', 'tierce_opposition', 'revision', 'cassation']);
const RESIDENCES: ReadonlySet<string> = new Set(['metropole', 'outre_mer', 'etranger']);

/** Vérification : une date « calculée » n'est gardée que recalculée par les règles ; sinon elle devient une hypothèse à confirmer. */
export function verifyComputed(d: AnalysisDeadline): AnalysisDeadline {
  if (d.kind !== 'computed') return d;
  const c = d.computation;
  if (c && UNITS.has(c.unit) && REGIMES.has(c.regime)) {
    const r = computeDeadline({
      start_date: c.start_date, amount: c.amount, unit: c.unit as Unite, regime: c.regime as Regime,
      acte: c.acte && ACTES.has(c.acte) ? (c.acte as ActeDistance) : null,
      residence: c.residence && RESIDENCES.has(c.residence) ? (c.residence as Residence) : null,
    });
    // Toujours « à confirmer » : le calcul est refait par les règles, mais la durée et le point de départ viennent de l'analyse.
    if (r.date) return { ...d, date: r.date, basis: `${d.basis} — ${r.steps.join(' ')} Durée et point de départ proposés par l'analyse : à confirmer par un professionnel.`, unverified: true };
  }
  return { ...d, kind: 'hypothesis', basis: `${d.basis} — calcul non vérifié par les règles de computation : à confirmer.` };
}

/**
 * Déduplication avec la synthèse : une échéance « mentionnée » du modèle qui reprend une date relevée dans la même pièce
 * est absorbée par celle-ci (libellé de la lecture, stable d'une révision à l'autre) ; son ancienne clé est gardée en alias
 * pour qu'une suppression ou une correction faite sous cette clé reste respectée.
 * `written` (« pièce|date » de toutes les dates relevées) : une date « mentionnée » par le modèle que la lecture de la
 * pièce citée ne contient pas, ou sans source vérifiée, devient une hypothèse à confirmer (jamais une ligne datée).
 */
/** Dates lues : « pièce|date » (ensemble), ou « pièce|date » → libellés lus (readingDates). */
export type WrittenDates = ReadonlySet<string> | ReadonlyMap<string, readonly string[]>;

export function mergeDeadlines(fromModel: AnalysisDeadline[], fromPieces: AnalysisDeadline[], written?: WrittenDates): AnalysisDeadline[] {
  const merged = fromPieces.map((d) => ({ ...d, aliases: [...(d.aliases ?? [])], evidence: [...d.evidence] }));
  const extra: AnalysisDeadline[] = [];
  for (const m of fromModel.map(verifyComputed)) {
    // Même date et même pièce ; puis même clé, sinon même page avec un seul candidat : deux échéances du même jour
    // dans une pièce ne sont jamais confondues (un doublon visible vaut mieux qu'un alias posé sur la mauvaise).
    // Pièce de la date : extraits de preuve ou pièce de lecture (un extrait écarté ne coupe pas le lien).
    const docs = new Set(m.evidence.map((e) => e.document_id));
    const at = new Set(m.evidence.map((e) => `${e.document_id}|${e.page}`));
    const sameDoc = m.kind === 'mentioned' && m.date ? merged.filter((p) => p.date === m.date && (p.evidence.some((e) => docs.has(e.document_id)) || (p.documents ?? []).some((id) => docs.has(id)))) : [];
    const samePage = sameDoc.filter((p) => p.evidence.some((e) => at.has(`${e.document_id}|${e.page}`)));
    // Libellé différent : rapprochement seulement sans autre date ce jour-là dans les pièces citées (pièce seule) ou sur
    // la page citée (page), sinon une audience et un paiement du même jour seraient confondus ; dans le doute, deux lignes.
    const other = (p: AnalysisDeadline) => (p.sameDay ?? []).filter((s) => docs.has(s.slice(0, s.lastIndexOf('|'))));
    const twin = sameDoc.find((p) => deadlineKey(p.title, p.date!) === deadlineKey(m.title, m.date!))
      ?? (sameDoc.length === 1 && !other(sameDoc[0]).length ? sameDoc[0] : undefined)
      ?? (samePage.length === 1 && !other(samePage[0]).some((s) => s.endsWith('|null') || at.has(s)) ? samePage[0] : undefined);
    if (!twin) { extra.push(unwritten(m, written) ? { ...m, kind: 'hypothesis', basis: `${m.basis} — date non retrouvée dans la lecture de la pièce citée : à confirmer.` } : readingTitle(m, written)); continue; }
    const own = deadlineKey(twin.title, twin.date!);
    for (const alias of [deadlineKey(m.title, m.date!), ...(m.aliases ?? [])]) if (alias !== own && !twin.aliases.includes(alias)) twin.aliases.push(alias);
    twin.evidence = uniqueEvidence([...twin.evidence, ...m.evidence]);
    if (m.priority === 'haute') twin.priority = 'haute';
  }
  return cleanAliases(mergeSameDeadlines([...merged.map(({ aliases, ...d }) => (aliases.length ? { ...d, aliases } : d)), ...extra]));
}

/**
 * Date « mentionnée » du modèle lue sous un seul libellé dans tout le dossier ce jour-là (événement, date d'acte, audience
 * lue comme événement) : clé du libellé de la lecture, stable d'une synthèse à l'autre quelle que soit la pièce citée,
 * l'ancienne clé du modèle gardée en alias. Une suppression ou une coche faite sous cette ligne n'est pas perdue quand le
 * modèle reformule. Plusieurs libellés lus ce jour-là (dans une ou plusieurs pièces) : aucun choix (clé du modèle).
 */
function readingTitle(m: AnalysisDeadline, written?: WrittenDates): AnalysisDeadline {
  if (m.kind !== 'mentioned' || !m.date || !(written instanceof Map)) return m;
  const labels = new Map<string, string>();
  for (const [k, ls] of written) if (k.endsWith(`|${m.date}`)) for (const l of ls) labels.set(deadlineKey(l, m.date), l);
  if (labels.size !== 1) return m;
  const [[key, title]] = [...labels];
  const own = deadlineKey(m.title, m.date);
  if (key === own) return m;
  return { ...m, title, aliases: [...new Set([...(m.aliases ?? []), own])].filter((k) => k !== key) };
}

/** Date « mentionnée » du modèle sans source vérifiée, ou absente de la lecture des pièces qu'elle cite. */
const unwritten = (m: AnalysisDeadline, written?: WrittenDates) =>
  m.kind === 'mentioned' && m.date != null && (m.evidence.length === 0 || (written != null && !m.evidence.some((e) => written.has(`${e.document_id}|${m.date}`))));

/**
 * Une ancienne clé (alias) ne désigne qu'UNE échéance actuelle : jamais la clé propre d'une autre, jamais revendiquée par
 * deux (ex. libellé générique du modèle pour deux factures du même jour). Sinon supprimer ou cocher l'une gèlerait
 * l'autre ; dans le doute, l'alias est retiré (un doublon visible vaut mieux qu'une échéance effacée).
 */
export function cleanAliases(deadlines: AnalysisDeadline[]): AnalysisDeadline[] {
  // Clés propres des seules échéances de calendrier (lignes) : une hypothèse du modèle n'est jamais une ligne, elle ne
  // peut ni être cochée ni écartée ; reprendre un ancien libellé ne doit pas retirer l'alias de l'échéance réelle.
  const own = new Set(deadlines.filter(isCalendarDeadline).map((d) => deadlineKey(d.title, d.date!)));
  // Revendications comptées sur les seules dates de calendrier (lignes) : une hypothèse qui garde ses anciennes clés ne
  // les retire pas à l'échéance réelle.
  const claims = new Map<string, number>();
  for (const d of deadlines.filter(isCalendarDeadline)) for (const k of new Set(d.aliases ?? [])) claims.set(k, (claims.get(k) ?? 0) + 1);
  return deadlines.map((d) => {
    if (!d.aliases?.length) return d;
    const aliases = [...new Set(d.aliases)].filter((k) => !own.has(k) && (claims.get(k) ?? 0) <= 1);
    if (aliases.length === d.aliases.length) return d;
    const { aliases: _drop, ...rest } = d;
    return aliases.length ? { ...rest, aliases } : rest;
  });
}

/**
 * Alias repris de la révision précédente : une suppression ou correction faite sous une ancienne clé reste respectée
 * même si la nouvelle synthèse omet ou reformule l'échéance.
 * - même clé qu'une échéance précédente : ses alias sont repris ;
 * - clé égale à un alias d'une échéance précédente DISPARUE (ex. première copie d'une pièce supprimée) : l'échéance
 *   lui succède et reprend sa clé et ses alias. Jamais de chaîne transitive : une échéance précédente encore présente
 *   garde ses clés.
 * Révision antérieure à cette chaîne (sans model_deadlines) : ses échéances du modèle sont d'abord rapprochées des pièces.
 */
export function carryAliases(next: AnalysisDeadline[], prev: { deadlines?: AnalysisDeadline[]; model_deadlines?: AnalysisDeadline[] } | null | undefined, pieces: AnalysisDeadline[]): AnalysisDeadline[] {
  if (!prev?.deadlines?.length) return next;
  const src = (prev.model_deadlines ? prev.deadlines : mergeDeadlines(prev.deadlines, pieces)).filter((d) => d.date);
  const keyOf = (d: AnalysisDeadline) => deadlineKey(d.title, d.date!);
  // Présente = encore une date de calendrier : une hypothèse du modèle sous la même clé ne retient pas ses clés.
  const present = new Set(next.filter(isCalendarDeadline).map(keyOf));
  const byOwn = new Map(src.map((d) => [keyOf(d), d.aliases ?? []]));
  // Échéance disparue : ses clés passent à celle qui porte l'un de ses alias ET cite l'une de ses pièces (jamais à une
  // échéance sans lien qui reprendrait un libellé générique).
  // Pièces sources : extraits de preuve ET pièces de lecture (un extrait écarté à la vérification ne coupe pas le lien).
  const docs = (d: AnalysisDeadline) => new Set([...d.evidence.map((e) => e.document_id), ...(d.documents ?? [])]);
  const successors = new Map<string, { keys: string[]; docs: Set<string> }[]>();
  for (const d of src) {
    if (present.has(keyOf(d))) continue;
    for (const a of d.aliases ?? []) successors.set(a, [...(successors.get(a) ?? []), { keys: [keyOf(d), ...(d.aliases ?? [])], docs: docs(d) }]);
  }
  const carried = next.map((d) => {
    if (!d.date) return d;
    const own = keyOf(d);
    const mine = docs(d);
    const inherited = (successors.get(own) ?? []).filter((s) => [...s.docs].some((id) => mine.has(id))).flatMap((s) => s.keys);
    const aliases = [...new Set([...(d.aliases ?? []), ...(byOwn.get(own) ?? []), ...inherited])].filter((a) => a !== own);
    return aliases.length ? { ...d, aliases } : d;
  });
  return cleanAliases(keepPreviousTwins(carried, byOwn));
}

/**
 * Rapprochement d'une révision précédente gardé : une mention du modèle (sans pièce de lecture) dont une clé était
 * l'ancienne clé (alias) d'une échéance lue du même jour, et qui cite l'une de ses pièces, y reste rattachée. Un doute
 * nouveau (autre page citée) ne la refait pas ligne à part sous cette ancienne clé (une suppression ou une coche faite sur
 * l'échéance lue tient). Une mention d'une autre pièce sous le même libellé générique reste une échéance à part.
 */
function keepPreviousTwins(deadlines: AnalysisDeadline[], byOwn: Map<string, string[]>): AnalysisDeadline[] {
  const keyOf = (d: AnalysisDeadline) => deadlineKey(d.title, d.date!);
  const holderOf = new Map<string, AnalysisDeadline>();
  for (const p of deadlines) if (isCalendarDeadline(p) && p.documents) for (const a of byOwn.get(keyOf(p)) ?? []) holderOf.set(a, p);
  const absorbed = new Map<AnalysisDeadline, AnalysisDeadline[]>();
  const rest = deadlines.filter((d) => {
    if (!isCalendarDeadline(d) || d.documents) return true;
    const p = [keyOf(d), ...(d.aliases ?? [])].map((k) => holderOf.get(k))
      .find((h) => h && h !== d && h.date === d.date && d.evidence.some((e) => h.documents!.includes(e.document_id) || h.evidence.some((x) => x.document_id === e.document_id)));
    if (!p) return true;
    absorbed.set(p, [...(absorbed.get(p) ?? []), d]);
    return false;
  });
  return rest.map((p) => {
    const ms = absorbed.get(p);
    if (!ms) return p;
    const own = keyOf(p);
    const aliases = [...new Set([...(p.aliases ?? []), ...ms.flatMap((m) => [keyOf(m), ...(m.aliases ?? [])])])].filter((k) => k !== own);
    return { ...p, aliases, evidence: uniqueEvidence([...p.evidence, ...ms.flatMap((m) => m.evidence)]), priority: ms.some((m) => m.priority === 'haute') ? 'haute' : p.priority };
  });
}

/* ── Enregistrement (dossier_deadlines) et affichage ────────────────────── */

/** Date de calendrier : lue dans une pièce ou recalculée par les règles ; une hypothèse du modèle (sans nature) n'en est pas une. */
export const isCalendarDeadline = (d: AnalysisDeadline) => d.date != null && isRealDay(d.date) && !(d.kind === 'hypothesis' && !d.nature);

/**
 * Hypothèse du modèle sous l'ancienne clé (alias) d'une échéance faite, corrigée ou écartée (`closed` : clés de ces
 * lignes et clés écartées) : la même obligation, déjà tenue ; jamais « à confirmer » à côté. Seulement si elle cite une
 * pièce de cette échéance ou ne cite rien : sous un libellé générique (« Paiement »), l'hypothèse d'une autre pièce est
 * une autre obligation et reste affichée. Limite : une hypothèse sans source sous ce libellé est masquée.
 */
export function withoutAliasedHypotheses<T extends AnalysisDeadline>(deadlines: T[], closed: ReadonlySet<string>): T[] {
  const docsOf = (d: AnalysisDeadline) => new Set([...d.evidence.map((e) => e.document_id), ...(d.documents ?? [])]);
  const holders = deadlines.filter((d) => d.date && d.aliases?.length && (closed.has(deadlineKey(d.title, d.date)) || d.aliases.some((k) => closed.has(k))));
  return deadlines.filter((h) => {
    if (isCalendarDeadline(h) || !h.date) return true;
    const key = deadlineKey(h.title, h.date);
    const mine = docsOf(h);
    return !holders.some((d) => d !== h && d.aliases!.includes(key) && (mine.size === 0 || [...docsOf(d)].some((id) => mine.has(id))));
  });
}

export interface AiDeadlineRow { ai_key: string; aliases: string[]; title: string; due_date: string; priority: AnalysisDeadline['priority']; description: string }

/**
 * Lignes enregistrées (calendrier, rappels) : une par clé, pour les dates lues dans une pièce ou recalculées par les
 * règles. Une hypothèse du modèle (sans nature : ni lue dans une pièce, ni recalculée) reste dans les livrables,
 * « à confirmer », jamais une ligne datée. Même clé (libellés identiques sur 60 caractères) : une seule ligne
 * possible (deux feraient échouer tout l'upsert) ; alias réunis pour que le gel reste respecté, l'autre libellé
 * gardé en description (aucune échéance effacée sans trace).
 */
/** Coupe sans laisser de demi-caractère (emoji, chiffre mathématique) : Postgres refuserait tout l'enregistrement. */
export const cut = (s: string, n: number) => s.slice(0, n).replace(/[\ud800-\udbff]$/, '');

export function aiDeadlineRows(deadlines: AnalysisDeadline[]): AiDeadlineRow[] {
  const byKey = new Map<string, AiDeadlineRow>();
  for (const d of deadlines) {
    if (!isCalendarDeadline(d)) continue;
    const key = deadlineKey(d.title, d.date!);
    const aliases = (d.aliases ?? []).filter((a) => a !== key);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ai_key: key, aliases, title: cut(d.title, 200), due_date: d.date!, priority: d.priority, description: cut(`${KIND_LABEL[d.kind]} — ${d.basis}`, 1000) });
      continue;
    }
    const also = cut(d.title, 200) !== prev.title ? ` Également : ${d.title}.` : '';
    byKey.set(key, {
      ...prev, aliases: [...new Set([...prev.aliases, ...aliases])],
      priority: d.priority === 'haute' ? 'haute' : prev.priority, description: cut(`${prev.description}${also}`, 1000),
    });
  }
  return [...byKey.values()];
}

/** Échéance supprimée ou retouchée par une personne, sous sa clé ou une ancienne clé : jamais recréée. */
export const isFrozen = (r: AiDeadlineRow, frozen: ReadonlySet<string>) => frozen.has(r.ai_key) || r.aliases.some((k) => frozen.has(k));

/** Échéance déjà cochée « faite » sous une ancienne clé : la ligne existante la représente, aucune seconde ligne ouverte. */
export const isDoneUnderAlias = (r: AiDeadlineRow, done: ReadonlySet<string>) => r.aliases.some((k) => done.has(k));

/** Ligne existante (dossier_deadlines) : seules ces colonnes décident de l'écriture. */
export type ExistingDeadline = Pick<DeadlineRow, 'ai_key' | 'user_edited' | 'done'>;

/**
 * Décision d'écriture, partagée par l'enregistrement (ai-worker) et la projection en relecture :
 * - `write` : lignes à écrire ;
 * - `inherited` : clés actuelles à mémoriser comme écartées (supprimée sous une ancienne clé seulement) ;
 * - `keep` : clés à ne jamais purger.
 * Règle : une échéance n'est gelée par une ancienne clé (alias) que si plus aucune de ses clés n'a de ligne vivante.
 * Deux doublons visibles dont une personne a supprimé l'un : celui gardé reste (jamais purgé), rien n'est perdu.
 */
export function planDeadlineRows(unique: AiDeadlineRow[], existing: ExistingDeadline[], dismissed: string[]) {
  const live = new Set(existing.filter((r) => r.ai_key).map((r) => r.ai_key!));
  const frozen = new Set([...existing.filter((r) => r.user_edited && r.ai_key).map((r) => r.ai_key!), ...dismissed]);
  const done = new Set(existing.filter((r) => r.done && r.ai_key).map((r) => r.ai_key!));
  const write: AiDeadlineRow[] = [];
  const inherited: string[] = [];
  const keep = new Set(unique.map((r) => r.ai_key));
  for (const r of unique) {
    // Clé propre supprimée ou corrigée, ou cochée sous une ancienne clé : non réécrite ; ses lignes vivantes restent.
    if (frozen.has(r.ai_key) || isDoneUnderAlias(r, done)) {
      for (const k of r.aliases) if (live.has(k)) keep.add(k);
      continue;
    }
    const alive = live.has(r.ai_key) || r.aliases.some((k) => live.has(k) && !frozen.has(k));
    if (isFrozen(r, frozen) && !alive) { inherited.push(r.ai_key); continue; }
    write.push(r);
  }
  return { write, inherited, keep };
}

/**
 * Lignes telles qu'elles seront après publication (mode relecture manuelle) : les livrables en attente montrent
 * les échéances de la révision, sans attendre la synchronisation faite à la publication.
 */
export function projectDeadlineRows(existing: DeadlineRow[], dismissed: string[], deadlines: AnalysisDeadline[]): DeadlineRow[] {
  const plan = planDeadlineRows(aiDeadlineRows(deadlines), existing, dismissed);
  const fresh = new Map(plan.write.map((r) => [r.ai_key, r]));
  const prior = new Map(existing.filter((r) => r.ai_key).map((r) => [r.ai_key!, r]));
  const kept = existing.filter((r) => !r.ai_key || (!fresh.has(r.ai_key) && (r.user_edited || r.done || plan.keep.has(r.ai_key))));
  return [...kept, ...[...fresh.values()].map((r) => ({
    ai_key: r.ai_key, title: r.title, due_date: r.due_date, due_time: prior.get(r.ai_key)?.due_time ?? null, priority: r.priority,
    done: prior.get(r.ai_key)?.done ?? false, user_edited: false, description: r.description,
  }))];
}
