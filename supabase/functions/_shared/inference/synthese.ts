// Synthèse d'un dossier par le moteur local, à partir des lectures déjà contrôlées (jamais des pièces brutes).
// Petit contexte : le corpus est traité par lots, puis un dernier appel réunit les résumés. Chaque référence rendue est
// comparée aux citations vérifiées de la pièce qu'elle nomme ; une citation inventée reste visible, « à vérifier ».
import { checkEvidence, type Evidence } from '../ai-pipeline.ts';
import { UNTRUSTED, wrapData } from '../engine/prompts.ts';
import { consolidatedQuoteStatus, quoteStatus, type QuoteStatus, type StoredExtraction } from '../engine/verify.ts';
import type { PreparedPiece } from '../engine/reading.ts';
import { reunir, uniques } from './lecture.ts';
import { budget, structurer, type Appeler } from './moteur.ts';
import { AnalysisSchema, LISTES_SOURCEES, type Citation, type Extraction, type LlmAnalysis } from './schemas.ts';

/** Entre dans l'empreinte du corpus : à changer si les consignes ou le découpage changent la synthèse. */
export const SYNTHESE_VERSION = 'locale-2';
export const SYNTHESE_SYSTEME = `Tu es le moteur de consolidation de ClairDossier. Tu reçois un résumé structuré (déjà sourcé : p = page, q = extrait ; a_verifier = extrait non retrouvé dans la pièce) de chaque pièce exploitable d'un dossier — jamais les pièces brutes. ${UNTRUSTED} Tu réponds seulement par l'objet JSON demandé ; une liste sans élément reste vide. Référence chaque élément par document_id EXACT (parmi ceux fournis) + page + extrait repris tel quel. La chronologie est construite séparément : ne la recopie pas. Pour les échéances : « mentioned » = date écrite dans une pièce ; « computed » = calculée à partir d'une règle que tu nommes dans basis (sans inventer de délai légal : si tu n'es pas certain de la règle, classe en « hypothesis »), avec computation (date AAAA-MM-JJ de l'acte qui fait courir le délai, durée et unité, régime), null pour les autres ; « hypothesis » = à confirmer par un professionnel. Les brouillons de relance sont des PROJETS, jamais envoyés automatiquement ; audience « third_party » = courrier à un tiers à valider par le client. Rédige en français clair, sans jargon, en distinguant toujours l'incertain.`;
const REUNION_SYSTEME = `${SYNTHESE_SYSTEME} Cette fois tu reçois les synthèses partielles du même dossier : réunis-les en un seul résumé court, un résumé détaillé, les contradictions entre pièces, les points d'attention et les prochaines actions, sans rien ajouter.`;
const CONSIGNES = 1700;

const ReunionSchema = AnalysisSchema.pick({ summary_short: true, summary_long: true, contradictions: true, attention_points: true, next_actions: true });

/** Citation donnée à la synthèse : jamais une citation que la lecture n'a pas retrouvée. */
const q = (ev: Citation[]): { p?: number | null; q?: string; a_verifier?: true } => {
  const e = ev.find((x) => x.status !== 'not_found');
  return e ? { p: e.page, q: e.quote.slice(0, 160) } : ev.length ? { a_verifier: true } : {};
};

/** Corpus compact (≈ 1 k jetons par pièce). */
export function compact(x: { document_id: string; data: Extraction | null }, name: string) {
  const d = x.data!;
  return {
    document_id: x.document_id, file: name, type: d.document_type, summary: d.summary.slice(0, 600),
    parties: d.parties.map((p) => ({ name: p.name, role: p.role, ...q(p.evidence) })),
    dates: d.dates.map((t) => ({ date: t.date, kind: t.kind, label: t.label, ...q(t.evidence) })),
    amounts: d.amounts.map((a) => ({ amount: a.amount, currency: a.currency, label: a.label, ...q(a.evidence) })),
    obligations: d.obligations.map((o) => ({ text: o.text, owner: o.owner, ...q(o.evidence) })),
    requests: d.requests.map((r) => ({ text: r.text, ...q(r.evidence) })),
    alleged: d.alleged_facts.map((f) => ({ text: f.text, by: f.asserted_by, ...q(f.evidence) })),
    missing: d.missing_elements,
  };
}
type Fiche = ReturnType<typeof compact>;
const LISTES = ['parties', 'dates', 'amounts', 'obligations', 'requests', 'alleged', 'missing'] as const;
type Ligne = [(typeof LISTES)[number], unknown];

const lignesDe = (f: Fiche): Ligne[] => LISTES.flatMap((k) => (f[k] as unknown[]).map((v): Ligne => [k, v]));
const ficheDe = (f: Fiche, lignes: Ligne[]): Fiche => ({ ...f, ...Object.fromEntries(LISTES.map((k) => [k, lignes.filter((l) => l[0] === k).map((l) => l[1])])) });
const taille = (v: unknown): number => JSON.stringify(v).length + 1;

/** Fiche trop longue pour une requête : même en-tête, listes réparties sur plusieurs fiches. */
function couperFiche(f: Fiche, max: number): Fiche[] {
  if (taille(f) <= max) return [f];
  const place = Math.max(200, max - taille(ficheDe(f, [])));
  const groupes: Ligne[][] = [[]];
  let reste = place;
  for (const l of lignesDe(f)) {
    if (taille(l) > reste && groupes[groupes.length - 1].length) {
      groupes.push([]);
      reste = place;
    }
    groupes[groupes.length - 1].push(l);
    reste -= taille(l);
  }
  return groupes.map((g) => ficheDe(f, g));
}

function lotsDe(fiches: Fiche[], max: number): Fiche[][] {
  const lots: Fiche[][] = [];
  let reste = 0;
  for (const f of fiches.flatMap((x) => couperFiche(x, max))) {
    if (!lots.length || taille(f) > reste) {
      lots.push([]);
      reste = max;
    }
    lots[lots.length - 1].push(f);
    reste -= taille(f);
  }
  return lots;
}

function moitie(lot: Fiche[]): Fiche[][] | null {
  const milieu = Math.ceil(lot.length / 2);
  if (lot.length > 1) return [lot.slice(0, milieu), lot.slice(milieu)];
  const lignes = lignesDe(lot[0]);
  const m = Math.ceil(lignes.length / 2);
  return lignes.length > 1 ? [[ficheDe(lot[0], lignes.slice(0, m))], [ficheDe(lot[0], lignes.slice(m))]] : null;
}

/** Synthèses partielles d'un même dossier, dans l'ordre des pièces : listes réunies, résumés mis bout à bout. */
function fusionner(p: LlmAnalysis[]): LlmAnalysis {
  return {
    summary_short: uniques(p.map((a) => a.summary_short)).join(' '),
    summary_long: uniques(p.map((a) => a.summary_long)).join('\n\n'),
    parties: reunir(p.flatMap((a) => a.parties), (x) => [x.name]),
    facts: reunir(p.flatMap((a) => a.facts), (x) => [x.text]),
    deadlines: reunir(p.flatMap((a) => a.deadlines), (x) => [x.title, x.date]),
    contradictions: reunir(p.flatMap((a) => a.contradictions), (x) => [x.text]),
    missing_items: [...new Map(p.flatMap((a) => a.missing_items).map((x) => [x.text.toLowerCase().trim(), x])).values()],
    attention_points: uniques(p.flatMap((a) => a.attention_points)),
    next_actions: uniques(p.flatMap((a) => a.next_actions)),
    reminder_drafts: [...new Map(p.flatMap((a) => a.reminder_drafts).map((x) => [`${x.audience}|${x.subject.toLowerCase().trim()}`, x])).values()],
  };
}

export async function synthetiser(fiches: Fiche[], o: { entete: string; dateDuJour: string; contexte: number; appeler: Appeler; balise: string }): Promise<LlmAnalysis> {
  const { maxTokens, caracteres } = budget(o.contexte, CONSIGNES);
  const partielles: LlmAnalysis[] = [];
  const perdues: string[] = [];
  let file = lotsDe(fiches, caracteres);
  while (file.length) {
    const [lot, ...reste] = file;
    const r = await structurer(o.appeler, AnalysisSchema, { systeme: SYNTHESE_SYSTEME, maxTokens, contenu: `${o.dateDuJour}\n${wrapData(o.balise, 'dossier', `${o.entete}\n\n${JSON.stringify(lot)}`)}` });
    if (r.donnees) partielles.push(r.donnees);
    const demi = r.tropLong ? moitie(lot) : null;
    if (!r.donnees && !demi) perdues.push(...lot.map((f) => f.file));
    file = demi ? [...demi, ...reste] : reste;
  }
  if (!partielles.length) throw new Error('synthèse : sortie du moteur non conforme au schéma');
  const reunie = partielles.length === 1 ? partielles[0] : await conclure(fusionner(partielles), partielles, o, maxTokens, caracteres);
  if (!perdues.length) return reunie;
  return { ...reunie, attention_points: [`Synthèse incomplète : à relire directement — ${uniques(perdues).join(', ')}.`, ...reunie.attention_points] };
}

/** Dernier appel : un seul résumé pour tout le dossier. Inutilisable : les résumés partiels, bout à bout, restent. */
async function conclure(tout: LlmAnalysis, partielles: LlmAnalysis[], o: { entete: string; dateDuJour: string; appeler: Appeler; balise: string }, maxTokens: number, caracteres: number): Promise<LlmAnalysis> {
  // ponytail: part égale par synthèse partielle ; au-delà de quelques dizaines de lots, une réunion en arbre garderait plus de détail.
  const part = Math.floor(caracteres / partielles.length);
  const corpus = partielles.map((p) => JSON.stringify({ resume: p.summary_long, faits: p.facts.map((f) => ({ text: f.text, ...(f.evidence[0] ?? {}) })), attention: p.attention_points, actions: p.next_actions, contradictions: p.contradictions }).slice(0, part));
  const r = await structurer(o.appeler, ReunionSchema, { systeme: REUNION_SYSTEME, maxTokens, contenu: `${o.dateDuJour}\n${wrapData(o.balise, 'dossier', `${o.entete}\n\n${corpus.join('\n')}`)}` });
  if (!r.donnees) return tout;
  // Un point d'un lot que la réunion ne répète pas reste : un doublon reformulé vaut mieux qu'un point perdu.
  return {
    ...tout, ...r.donnees,
    contradictions: reunir([...tout.contradictions, ...r.donnees.contradictions], (x) => [x.text]),
    attention_points: uniques([...r.donnees.attention_points, ...tout.attention_points]),
    next_actions: uniques([...r.donnees.next_actions, ...tout.next_actions]),
  };
}

/* ── Contrôle des références ────────────────────────────────────────────── */

export type Lectures = ReadonlyMap<string, { data: Extraction | null }>;
type EvidenceVerifiee = Evidence & { status: QuoteStatus };

const citationsDe = (d: Extraction): Citation[] => LISTES_SOURCEES.flatMap((k) => (d[k] as { evidence: Citation[] }[]).flatMap((x) => x.evidence));

/** Compare la référence aux citations de la lecture ; la page vient alors de la lecture, pas de la synthèse. */
function verifier(e: Evidence, lectures: Lectures, partyName?: string): EvidenceVerifiee {
  const data = lectures.get(e.document_id)?.data;
  if (!data) return { ...e, status: 'not_found' };
  const citations = citationsDe(data);
  // Lecture antérieure au moteur local : ses citations n'ont jamais été comparées au texte, donc « unknown ».
  const connue = <T extends { evidence: Citation[] }>(items: T[]): T[] => items.map((x) => ({ ...x, evidence: x.evidence.map((c) => ({ ...c, status: c.status ?? 'unknown' })) }));
  const forme = { ...data, ...Object.fromEntries(LISTES_SOURCEES.map((k) => [k, connue(data[k] as { evidence: Citation[] }[])])), referenced_documents: [] } as unknown as StoredExtraction;
  const status = consolidatedQuoteStatus({ ...e, locator: null }, new Map([[e.document_id, { data: forme, vision: citations.some((c) => !c.status) }]]), partyName === undefined ? {} : { partyName });
  const pages = new Set(citations.filter((c) => c.status === 'found' && quoteStatus(e.quote, { pageTexts: null, text: c.quote } as PreparedPiece, null) === 'found').map((c) => c.page));
  return { ...e, status, page: status === 'found' && pages.size > 0 && !pages.has(e.page) ? (pages.size === 1 ? [...pages][0] : null) : e.page };
}

/** Références hors dossier retirées et comptées ; les autres gardées avec leur statut. Sans citation retrouvée : `unverified`. */
export function controler<T extends { evidence: Evidence[] }>(items: T[], ctx: { known: ReadonlySet<string>; pages: ReadonlyMap<string, number | null>; lectures: Lectures; nom?: (x: T) => string }): { items: (T & { evidence: EvidenceVerifiee[]; unverified: boolean })[]; retirees: number } {
  let retirees = 0;
  const out = items.map((it) => {
    const gardees = it.evidence.filter((e) => checkEvidence([e], ctx.known, ctx.pages).ok).map((e) => verifier(e, ctx.lectures, ctx.nom?.(it)));
    retirees += it.evidence.length - gardees.length;
    return { ...it, evidence: gardees, unverified: !gardees.some((e) => e.status === 'found') };
  });
  return { items: out, retirees };
}
