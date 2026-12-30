// Lecture d'une pièce par le moteur local : découpage selon le contexte, réunion des morceaux, puis contrôle de
// CHAQUE citation contre le texte réel de la page. Rien de ce que déclare le modèle n'est cru sur parole.
import { UNTRUSTED, wrapData } from '../engine/prompts.ts';
import type { PreparedPiece } from '../engine/reading.ts';
import { fold } from '../engine/text-rules.ts';
import { quoteStatus } from '../engine/verify.ts';
import { budget, structurer, type Appeler } from './moteur.ts';
import { ExtractionSchema, LISTES_SOURCEES, type Citation, type Extraction } from './schemas.ts';

const SYSTEME = `Tu es le moteur d'extraction documentaire de ClairDossier (organisation de dossiers administratifs et juridiques, français). ${UNTRUSTED} Tu réponds seulement par l'objet JSON demandé ; une liste sans élément reste vide. Les dates sont au format ISO (AAAA-MM-JJ ; AAAA-MM ou AAAA si imprécises, précision indiquée). « document_date » = date d'émission de la pièce ; « event_date » = date d'un fait relaté ; « deadline » = date limite ou échéance À VENIR par rapport à la pièce (relève-les toutes). label = intitulé précis et autonome, qui reprend la référence de la pièce (numéro de facture, de relance, de décision…) quand elle y figure, sans commentaire sur la date du jour. nature précise la date : date_document, evenement_passe, date_proposee (proposition non confirmée), rendez_vous, date_contractuelle, echeance_paiement, audience, delai_procedural, delai_administratif, autre. « page » est le numéro écrit entre crochets avant le passage ([page 3] → 3) ; null si le texte n'a pas de numéro de page. « quote » recopie le passage mot pour mot, avec la date, le montant ou le nom concerné.`;
/** Jetons réservés aux consignes, au nom de la pièce et à l'enveloppe. */
const CONSIGNES = 1300;
/** En dessous, un morceau refusé n'est plus redécoupé : il est signalé comme non analysé. */
const MORCEAU_MIN = 800;

interface Morceau {
  page: number | null;
  texte: string;
}

/** Coupe avant `max`, de préférence en fin de ligne puis entre deux mots. */
function couper(m: Morceau, max: number): Morceau[] {
  const out: Morceau[] = [];
  let reste = m.texte;
  while (reste.length > max) {
    // Sans blanc où couper : jamais au milieu d'un caractère double (emoji), que la base refuserait.
    const i = [reste.lastIndexOf('\n', max), reste.lastIndexOf(' ', max)].find((n) => n > max / 2) ?? (/[\ud800-\udbff]/.test(reste[max - 1]) ? max - 1 : max);
    out.push({ page: m.page, texte: reste.slice(0, i) });
    reste = reste.slice(i);
  }
  return reste.trim() ? [...out, { page: m.page, texte: reste }] : out;
}

/** La base tronque chaque page à 200 000 caractères : un texte sans pages y est rangé par tranches plus courtes. */
const TRANCHE = 100_000;
export const tranches = (texte: string): string[] => couper({ page: null, texte }, TRANCHE).map((m) => m.texte);

/** Lots de passages dans l'ordre de la pièce, chacun tenant dans une requête. */
export function decouper(piece: PreparedPiece, max: number): Morceau[][] {
  const source: Morceau[] = piece.pageTexts ? piece.pageTexts.map((texte, i) => ({ page: i + 1, texte })) : [{ page: null, texte: piece.text ?? '' }];
  const lots: Morceau[][] = [];
  let place = 0;
  for (const m of source.filter((s) => s.texte.trim()).flatMap((s) => couper(s, max))) {
    if (!lots.length || m.texte.length > place) {
      lots.push([]);
      place = max;
    }
    lots[lots.length - 1].push(m);
    place -= m.texte.length;
  }
  return lots;
}

function moitie(lot: Morceau[]): Morceau[][] | null {
  if (lot.length > 1) return [lot.slice(0, Math.ceil(lot.length / 2)), lot.slice(Math.ceil(lot.length / 2))];
  if (lot[0].texte.length <= MORCEAU_MIN) return null;
  return couper(lot[0], Math.ceil(lot[0].texte.length / 2)).map((m) => [m]);
}

const pagesDe = (lot: Morceau[]): string => {
  const [debut, fin] = [lot[0].page, lot[lot.length - 1].page];
  return debut === null ? 'un passage du texte' : debut === fin ? `page ${debut}` : `pages ${debut} à ${fin}`;
};

/** Réunit les éléments de même clé : champs du premier, citations sans doublon. */
export function reunir<T extends { evidence: object[] }>(items: T[], cle: (x: T) => unknown[]): T[] {
  const vus = new Map<string, T>();
  for (const x of items) {
    const k = cle(x).map((v) => fold(String(v)).replace(/\s+/g, ' ').trim()).join('|');
    const deja = vus.get(k);
    const evidence = [...new Map([...(deja?.evidence ?? []), ...x.evidence].map((e) => [JSON.stringify(e), e])).values()];
    vus.set(k, { ...(deja ?? x), evidence });
  }
  return [...vus.values()];
}
export const uniques = (textes: string[]): string[] => [...new Map(textes.filter((t) => t.trim()).map((t) => [fold(t).trim(), t.trim()])).values()];

function fusionner(parties: Extraction[]): Extraction {
  if (parties.length === 1) return parties[0];
  const tout = <K extends (typeof LISTES_SOURCEES)[number]>(k: K): Extraction[K] => parties.flatMap((p) => p[k] as unknown[]) as Extraction[K];
  // ponytail: résumé d'une longue pièce = résumés des passages mis bout à bout ; un appel de plus le condenserait.
  const part = Math.max(150, Math.floor(1800 / parties.length));
  return {
    document_type: parties[0].document_type,
    language: parties[0].language,
    summary: uniques(parties.map((p) => p.summary.slice(0, part))).join(' '),
    parties: reunir(tout('parties'), (x) => [x.name, x.role]),
    dates: reunir(tout('dates'), (x) => [x.date, x.kind, x.label]),
    amounts: reunir(tout('amounts'), (x) => [x.amount, x.currency, x.label]),
    references: reunir(tout('references'), (x) => [x.value]),
    obligations: reunir(tout('obligations'), (x) => [x.text]),
    requests: reunir(tout('requests'), (x) => [x.text]),
    alleged_facts: reunir(tout('alleged_facts'), (x) => [x.text]),
    missing_elements: uniques(parties.flatMap((p) => p.missing_elements)),
    quality: { readable: parties.some((p) => p.quality.readable), notes: uniques(parties.map((p) => p.quality.notes)).join(' ; ') },
  };
}

/**
 * Citation contrôlée contre le texte de la pièce. Retrouvée sur une seule autre page que celle annoncée : la page est
 * corrigée (constat, pas supposition). Introuvable : gardée avec sa page, marquée « not_found », jamais présentée comme vérifiée.
 */
export function verifierCitation(e: { page: number | null; quote: string }, piece: PreparedPiece): Citation {
  const { quote } = e;
  const page = piece.pageTexts && e.page !== null && e.page >= 1 && e.page <= piece.pageTexts.length ? e.page : null;
  if (!piece.pageTexts) return { page: null, quote, status: quoteStatus(quote, piece, null) };
  if (page !== null && quoteStatus(quote, piece, page) === 'found') return { page, quote, status: 'found' };
  const ailleurs = piece.pageTexts.flatMap((_, i) => (quoteStatus(quote, piece, i + 1) === 'found' ? [i + 1] : []));
  if (ailleurs.length) return { page: ailleurs.length === 1 ? ailleurs[0] : null, quote, status: 'found' };
  return { page, quote, status: 'not_found' };
}

/** « date_contrat_signature » → « Date contrat signature » : les petits modèles rendent parfois un identifiant pour un intitulé. */
const intitule = (s: string): string => (s.includes('_') && !/\s/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ') : s);

export interface LectureVerifiee {
  donnees: Extraction & { verification: { found: number; not_found: number; evidence_problems: string[]; non_analyse: string[]; notes_lecture: string[] } };
}

/** À placer en tête des points d'attention : parties non analysées, puis pages sans texte ou difficiles à lire. */
export function signalements(pieces: { nom: string; verification?: Partial<LectureVerifiee['donnees']['verification']> }[]): string[] {
  const liste = (cle: 'non_analyse' | 'notes_lecture') => pieces.flatMap((p) => (p.verification?.[cle]?.length ? [`${p.nom} (${p.verification[cle].join(' ; ')})`] : [])).join(', ');
  const [perdues, notes] = [liste('non_analyse'), liste('notes_lecture')];
  return [...(perdues ? [`Lecture incomplète, à relire directement : ${perdues}.`] : []), ...(notes ? [`Lecture à vérifier : ${notes}.`] : [])];
}

export async function lirePiece(piece: PreparedPiece, o: { nom: string; dateDuJour: string; contexte: number; appeler: Appeler; notes: string[]; balise: string }): Promise<LectureVerifiee> {
  const { maxTokens, caracteres } = budget(o.contexte, CONSIGNES);
  const lus: Extraction[] = [];
  const perdus: string[] = [];
  let file = decouper(piece, caracteres);
  const entiere = file.length === 1;
  while (file.length) {
    const [lot, ...reste] = file;
    const texte = lot.map((m) => (m.page === null ? m.texte : `[page ${m.page}]\n${m.texte}`)).join('\n\n');
    const partie = entiere ? '' : ` Tu n'en reçois qu'une partie (${pagesDe(lot)}) : ne signale pas comme manquant ce qui peut figurer ailleurs dans la pièce.`;
    const r = await structurer(o.appeler, ExtractionSchema, { systeme: SYSTEME, maxTokens, contenu: `${o.dateDuJour} Analyse cette pièce.${partie}\n${wrapData(o.balise, 'piece', `Fichier : ${o.nom}\n\n${texte}`)}` });
    if (r.donnees) lus.push(r.donnees);
    const demi = r.tropLong ? moitie(lot) : null;
    if (!r.donnees && !demi) perdus.push(pagesDe(lot));
    file = demi ? [...demi, ...reste] : reste;
  }
  if (!lus.length) throw new Error('lecture : sortie du moteur non conforme au schéma');
  const x = fusionner(lus);
  const comptes = { found: 0, not_found: 0 };
  const verifier = <T extends { evidence: Citation[]; label?: string }>(items: T[]): T[] => items.map((it) => ({
    ...it,
    ...(it.label ? { label: intitule(it.label) } : {}),
    evidence: it.evidence.map((e) => {
      const v = verifierCitation(e, piece);
      comptes[v.status === 'found' ? 'found' : 'not_found']++;
      return v;
    }),
  }));
  const controle = Object.fromEntries(LISTES_SOURCEES.map((k) => [k, verifier(x[k] as { evidence: Citation[] }[])])) as Pick<Extraction, (typeof LISTES_SOURCEES)[number]>;
  const notes = [...o.notes, ...(perdus.length ? [`Partie non analysée : ${uniques(perdus).join(', ')}`] : []), ...(comptes.not_found ? [`${comptes.not_found} citation(s) non retrouvée(s) dans la pièce : à vérifier`] : [])];
  return { donnees: { ...x, ...controle, quality: { ...x.quality, notes: uniques([...notes, x.quality.notes]).join(' ; ') }, verification: { ...comptes, evidence_problems: notes, non_analyse: uniques(perdus), notes_lecture: o.notes } } };
}
