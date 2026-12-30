// ClairDossier Intelligence avec le moteur LOCAL du client : question → extraits retrouvés dans la base du client
// (sous les droits de la personne) → réponse rédigée par le moteur de l'installation → références vérifiées ici.
//  - aucune adresse externe possible : `urlInterne` refuse tout hôte hors du réseau du client, redirections comprises ;
//  - le moteur ne choisit aucun outil et n'exécute rien : il rédige à partir des extraits numérotés qu'on lui donne ;
//  - une référence n'est gardée que si sa citation figure dans l'extrait désigné ; sans référence valable, pas de réponse ;
//  - citation trop courte, montant ou date absents des extraits : les extraits sont rendus à la place de la phrase ;
//  - moteur absent, en panne ou occupé : un code d'erreur, jamais de bascule vers un autre service.
import { UNTRUSTED, wrapData } from '../engine/prompts.ts';
import type { PreparedPiece } from '../engine/reading.ts';
import { findAmounts, findDates, fold } from '../engine/text-rules.ts';
import { quoteStatus } from '../engine/verify.ts';
import { urlInterne } from '../inference/hote.ts';
import { TOOLS, planDeterministic, type Context, type Reply, type Source } from './core.ts';
import { sseFrame } from './sse.ts';

export type AssistantReply = Reply & { mode: 'local' | 'regles'; notice?: string };
/** Ligne rendue par la fonction SQL `rechercher_pieces`. */
export interface Extrait {
  document_id: string;
  dossier_id: string;
  page: number;
  extrait: string;
  score: number;
}

export const INTROUVABLE = 'Je ne trouve pas cette information dans les pièces.';
export const MOTEUR_ABSENT = 'moteur_absent';
/** Le moteur fonctionne mais n'a pas répondu à temps : il traite une demande à la fois, analyses comprises. */
export const MOTEUR_OCCUPE = 'moteur_occupe';
/** Affiché tel quel quand le moteur manque : les règles et les fonctions manuelles restent disponibles. */
export const INDISPONIBLE = 'Analyse locale indisponible';
const A_VERIFIER = 'Réponse rédigée par l’analyse locale à partir des extraits cités : à vérifier dans les pièces.';
const EXTRAITS_SEULS = 'La phrase rédigée n’a pas pu être vérifiée : voici les extraits des pièces, à lire tels quels.';
const SORTIE_MAX = 700; // jetons
const CONSIGNES_MAX = 900; // jetons réservés aux consignes, à la question et aux préférences
const CARACTERES_PAR_JETON = 2.5; // estimation prudente en français
const DELAI_MS = 240_000;

export const SYSTEM = `Tu réponds en français, en phrases courtes, à une question sur un dossier, UNIQUEMENT à partir des extraits numérotés fournis. ${UNTRUSTED}
- « citations » : pour chaque élément de la réponse, le numéro de l'extrait et un court passage recopié mot pour mot de cet extrait.
- Si les extraits ne contiennent pas la réponse : « trouve » = false, « citations » vide et « reponse » vide.
- Distingue ce que dit une pièce de ce que tu en déduis, et signale toute incertitude ou contradiction entre extraits.
- Aucun conseil juridique. Aucune action n'est faite ni promise. Au plus 8 lignes.`;

const FORMAT = {
  type: 'object',
  properties: {
    trouve: { type: 'boolean' },
    citations: { type: 'array', items: { type: 'object', properties: { extrait: { type: 'integer' }, citation: { type: 'string' } }, required: ['extrait', 'citation'], additionalProperties: false } },
    reponse: { type: 'string' },
  },
  required: ['trouve', 'citations', 'reponse'],
  additionalProperties: false,
};

export interface MoteurLocal {
  url: URL;
  modele: string;
  contexte: number;
}

/** Réglages du moteur, ou null : installation hébergée, adresse absente ou hors du réseau du client. */
export function moteurLocal(env: (nom: string) => string | undefined): MoteurLocal | null {
  if (env('INSTALLATION') !== 'sur_site') return null;
  try {
    const contexte = Number(env('MOTEUR_LOCAL_CONTEXTE'));
    return { url: urlInterne(env('MOTEUR_LOCAL_URL')), modele: env('MOTEUR_LOCAL_MODELE') || 'moteur-local', contexte: Number.isInteger(contexte) && contexte >= 2048 ? contexte : 4096 };
  } catch {
    return null;
  }
}

/** Le moteur répond-il ? Vérifié avant de décompter une action ou d'ouvrir un flux. */
export async function moteurPret(m: MoteurLocal, appel: typeof fetch = fetch): Promise<boolean> {
  try {
    const r = await appel(new URL('/health', m.url), { redirect: 'error', signal: AbortSignal.timeout(4_000) });
    await r.body?.cancel();
    return r.ok;
  } catch {
    return false;
  }
}

/** Demande à traiter par les règles (refus, brouillon, rappel, document, vue d'ensemble) plutôt que par la recherche dans les pièces. */
export function parLesRegles(message: string): boolean {
  // « quand » et « explique » ouvrent surtout des questions de fond : seuls, ils ne désignent pas un outil.
  const plan = planDeterministic(message.replace(/\b(quand|explique\S*)(?=\s|$)/gi, ' '), {} as Context);
  return Boolean(plan.refuse || plan.ask) || plan.calls.some((c) => c.tool !== 'rechercher');
}

const reponse = (text: string, sources: Source[] = [], notice?: string): AssistantReply => ({
  text,
  steps: [{ tool: 'rechercher', label: TOOLS.find((t) => t.name === 'rechercher')!.label, ok: true }],
  sources,
  files: [],
  confirm: [],
  mode: 'local',
  ...(notice ? { notice } : {}),
});

/** Code public d'un échec : jamais le message d'origine, qui peut citer une adresse. */
export function codeEchec(e: unknown): string {
  const { name, message } = (e ?? {}) as { name?: unknown; message?: unknown };
  if (name === 'TimeoutError') return MOTEUR_OCCUPE;
  return message === MOTEUR_OCCUPE || message === 'dossier_not_found' ? message : MOTEUR_ABSENT;
}

/** Page réelle d'un PDF ou d'une image. Les autres formats n'en ont pas : leur « page » en base est un numéro de tranche. */
const pageReelle = (nom: string, page: number): number | null => (/\.(pdf|jpe?g|png|webp|gif|jfif|hei[cf]|tiff?)$/i.test(nom) ? page : null);

/** Un mot isolé (« loyer ») se retrouve partout et n'appuie rien : il faut un nombre ou deux mots d'au moins quatre lettres. */
const citationSuffisante = (citation: string): boolean => /\d/.test(citation) || (fold(citation).match(/[a-z]{4,}/g) ?? []).length >= 2;

/**
 * Chaque montant et chaque date complète de la réponse figurent-ils dans un extrait fourni, écriture mise à part ?
 * ponytail: les valeurs en toutes lettres et les dates sans année ne sont pas contrôlées ; la mention « à vérifier » reste.
 */
function valeursPresentes(texte: string, extraits: Extrait[]): boolean {
  const montants = new Set(extraits.flatMap((e) => findAmounts(e.extrait).map((a) => a.value)));
  const dates = new Set(extraits.flatMap((e) => findDates(e.extrait).map((d) => d.iso)));
  return findAmounts(texte).every((a) => montants.has(a.value)) && findDates(texte).every((d) => dates.has(d.iso));
}

/** Extraits du bon dossier et d'une pièce visible, dans la limite de ce que le moteur peut lire. */
function utilisables(extraits: Extrait[], dossierId: string, noms: ReadonlyMap<string, string>, m: MoteurLocal): Extrait[] {
  let reste = (m.contexte - SORTIE_MAX - CONSIGNES_MAX) * CARACTERES_PAR_JETON;
  return extraits.filter((e) => e.dossier_id === dossierId && noms.has(e.document_id) && e.extrait.trim()).filter((e) => (reste -= e.extrait.length + 160) >= 0);
}

/** Rédige la réponse. Lève une erreur si le moteur échoue ; ne rend jamais une réponse sans référence vérifiée. */
export async function repondreLocalement(o: {
  moteur: MoteurLocal;
  question: string;
  dossierId: string;
  aujourdhui: string;
  extraits: Extrait[];
  /** Nom de fichier par pièce visible de la personne. */
  noms: ReadonlyMap<string, string>;
  /** Fichier stocké par pièce : son extension dit le vrai format, même si la personne a renommé la pièce. */
  fichiers?: ReadonlyMap<string, string>;
  preferences?: string[];
  balise: string;
  fetch?: typeof fetch;
}): Promise<{ reponse: AssistantReply; jetons: { entree: number; sortie: number } }> {
  const extraits = utilisables(o.extraits, o.dossierId, o.noms, o.moteur);
  if (!extraits.length) return { reponse: reponse(INTROUVABLE), jetons: { entree: 0, sortie: 0 } };
  const situer = (e: Extrait) => {
    const nom = o.noms.get(e.document_id) ?? '';
    return { nom, page: pageReelle(o.fichiers?.get(e.document_id) ?? nom, e.page) };
  };
  const donnees = extraits
    .map((e, i) => {
      const { nom, page } = situer(e);
      return wrapData(o.balise, 'extrait', `Extrait ${i + 1} — pièce « ${nom} »${page === null ? '' : `, page ${page}`}\n${e.extrait}`);
    })
    .join('\n\n');
  const res = await (o.fetch ?? fetch)(new URL('/v1/chat/completions', o.moteur.url), {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(DELAI_MS),
    body: JSON.stringify({
      model: o.moteur.modele,
      temperature: 0,
      max_tokens: SORTIE_MAX,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: 'json_schema', json_schema: { name: 'reponse', strict: true, schema: FORMAT } },
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `${donnees}\n\nDate du jour : ${o.aujourdhui}.${o.preferences?.length ? `\nPréférences de rédaction de la personne : ${o.preferences.slice(0, 5).map((p) => `« ${p.slice(0, 120)} »`).join(' ; ')}.` : ''}\n\nQuestion : ${o.question.slice(0, 1000)}`,
        },
      ],
    }),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(MOTEUR_ABSENT);
  }
  const brut = (await res.json()) as { choices?: { message?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  const lu = JSON.parse(String(brut.choices?.[0]?.message?.content ?? '')) as { trouve?: unknown; citations?: unknown; reponse?: unknown };
  const jetons = { entree: Number(brut.usage?.prompt_tokens) || 0, sortie: Number(brut.usage?.completion_tokens) || 0 };
  const texte = typeof lu.reponse === 'string' ? lu.reponse.trim().slice(0, 4000) : '';
  const citations = (Array.isArray(lu.citations) ? (lu.citations as { extrait?: unknown; citation?: unknown }[]) : []).flatMap((c) => {
    const e = typeof c?.extrait === 'number' ? extraits[c.extrait - 1] : undefined;
    return e && typeof c.citation === 'string' && quoteStatus(c.citation, { text: e.extrait, pageTexts: null } as PreparedPiece, null) === 'found' ? [{ e, citation: c.citation }] : [];
  });
  if (lu.trouve !== true || !texte || !citations.length) return { reponse: reponse(INTROUVABLE), jetons };
  const vues = new Set<string>();
  const sources = citations.flatMap(({ e }): Source[] => {
    const { nom, page } = situer(e);
    const label = page === null ? nom : `${nom} p.${page}`;
    return vues.has(label) ? [] : (vues.add(label), [{ label, document_id: e.document_id, page }]);
  });
  if (!citations.some((c) => citationSuffisante(c.citation)) || !valeursPresentes(texte, extraits)) {
    const cites = [...new Set(citations.map((c) => c.e.extrait.trim()))].slice(0, 3);
    return { reponse: reponse(cites.map((x) => `« ${x} »`).join('\n\n'), sources, EXTRAITS_SEULS), jetons };
  }
  return { reponse: reponse(texte, sources, A_VERIFIER), jetons };
}

/**
 * Réponse HTTP diffusée (text/event-stream) : « step », puis « done » (réponse complète) ou « error » (code seul).
 * Le texte n'est jamais envoyé au fil de l'eau : références et droits sont vérifiés d'abord. Un commentaire
 * périodique garde la connexion ouverte pendant la rédaction. Le travail va à son terme, client présent ou parti.
 */
export function diffuser(o: { etape: string; travail: () => Promise<unknown>; headers: Record<string, string>; keepAlive?: (work: Promise<unknown>) => void; battementMs?: number }): Response {
  const encoder = new TextEncoder();
  let ouvert = true;
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start: (c) => {
      controller = c;
    },
    cancel: () => {
      ouvert = false;
    },
  });
  const envoyer = (trame: string) => {
    if (!ouvert) return;
    try {
      controller.enqueue(encoder.encode(trame));
    } catch {
      ouvert = false;
    }
  };
  envoyer(sseFrame('step', { label: o.etape }));
  const battement = setInterval(() => envoyer(': attente\n\n'), o.battementMs ?? 15_000);
  const fin = o
    .travail()
    .then((r) => envoyer(sseFrame('done', r)), (e: unknown) => envoyer(sseFrame('error', { error: codeEchec(e) })))
    .finally(() => {
      clearInterval(battement);
      if (ouvert) controller.close();
    });
  o.keepAlive?.(fin);
  return new Response(body, { status: 200, headers: { ...o.headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
}
