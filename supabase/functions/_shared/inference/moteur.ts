// Moteur d'analyse et lecture de scans de l'installation du client : le SEUL accès du worker à un modèle.
//  - adresses internes uniquement (hote.ts), aucune valeur par défaut, aucun repli vers un autre service ;
//  - `fetchInterne` refuse tout hôte non prévu et toute redirection ;
//  - les erreurs ne citent jamais le contenu d'une réponse (elle peut reprendre le texte d'une pièce).
// Serveur llama.cpp : /health (503 pendant le chargement) et /v1/chat/completions contraint par schéma JSON.
import { z } from 'zod';
import { urlInterne } from './hote.ts';

export interface Moteur {
  url: URL;
  /** Libellé affiché et enregistré avec chaque résultat. */
  modele: string;
  /** Jetons par requête, entrée et sortie comprises. */
  contexte: number;
}

/** Contexte retenu si MOTEUR_LOCAL_CONTEXTE manque : trop petit = plus d'appels, trop grand = refus du moteur. */
const CONTEXTE_PAR_DEFAUT = 4096;
/** Estimation prudente en français ; un dépassement réel est découpé par l'appelant. */
const CARACTERES_PAR_JETON = 2.5;
const DELAI_SONDE_MS = 4_000;
/** Sur processeur seul, un long passage peut demander plusieurs minutes ; le bail est prolongé pendant ce temps. */
const DELAI_APPEL_MS = 30 * 60_000;

/** Moteur configuré, ou null s'il n'y en a pas. Adresse hors du réseau du client : erreur, jamais ignorée. */
export function moteurDepuis(env: (nom: string) => string | undefined): Moteur | null {
  const adresse = env('MOTEUR_LOCAL_URL');
  if (!adresse) return null;
  const contexte = Number(env('MOTEUR_LOCAL_CONTEXTE'));
  return { url: urlInterne(adresse), modele: env('MOTEUR_LOCAL_MODELE') || 'moteur-local', contexte: Number.isInteger(contexte) && contexte >= CONTEXTE_PAR_DEFAUT ? contexte : CONTEXTE_PAR_DEFAUT };
}

/** Panne du moteur ou de la lecture de scans (`statut` null : aucune réponse). */
export class ErreurMoteur extends Error {
  readonly service: 'moteur' | 'ocr';
  readonly statut: number | null;
  constructor(service: 'moteur' | 'ocr', statut: number | null) {
    super(`${service === 'ocr' ? 'lecture de scans' : 'moteur local'} : ${statut === null ? 'aucune réponse' : `HTTP ${statut}`}`);
    this.service = service;
    this.statut = statut;
  }
}

/** `fetch` limité aux origines données, sans redirection. Une autre adresse est refusée avant toute connexion. */
export function fetchInterne(origines: readonly string[], base: typeof fetch = fetch): typeof fetch {
  const permises = new Set(origines);
  return async (cible, init) => {
    const url = new URL(cible instanceof Request ? cible.url : cible);
    if (!permises.has(url.origin)) throw new Error('HOTE_REFUSE');
    return base(cible, { ...init, redirect: 'error' });
  };
}

async function repond(url: URL, appel: typeof fetch): Promise<boolean> {
  try {
    const r = await appel(url, { signal: AbortSignal.timeout(DELAI_SONDE_MS) });
    await r.body?.cancel();
    return r.ok;
  } catch {
    return false;
  }
}
export const moteurPret = (m: Moteur, appel: typeof fetch): Promise<boolean> => repond(new URL('/health', m.url), appel);
export const ocrPret = (ocr: URL, appel: typeof fetch): Promise<boolean> => repond(new URL('/sante', ocr), appel);

const PagesLues = z.object({
  pages: z.array(z.object({ page: z.number().int().min(1).max(20_000), texte: z.string(), source: z.enum(['texte', 'ocr']), confiance: z.number().min(0).max(100).nullable() })).max(20_000),
});
export type PageLue = z.infer<typeof PagesLues>['pages'][number];

/** Texte de chaque page d'un PDF ou d'une image. Fichier refusé : 413 (trop de pages), 415 (format) ou null (illisible, protégé). */
export async function lirePages(ocr: URL, appel: typeof fetch, bytes: Uint8Array, mime: string, signal: AbortSignal): Promise<PageLue[] | 413 | 415 | null> {
  let res: Response;
  let corps: unknown;
  try {
    res = await appel(new URL('/lire', ocr), { method: 'POST', headers: { 'Content-Type': mime }, body: bytes as BodyInit, signal: AbortSignal.any([signal, AbortSignal.timeout(DELAI_APPEL_MS)]) });
    corps = res.ok ? await res.json() : void (await res.body?.cancel());
  } catch {
    throw new ErreurMoteur('ocr', null);
  }
  if (res.status === 413 || res.status === 415) return res.status;
  if (res.status === 422) return null;
  // 400 : envoi incomplet. La pièce n'est pas en cause, le travail est rejoué.
  if (res.status === 400) throw new Error('lecture de scans : envoi incomplet');
  if (!res.ok) throw new ErreurMoteur('ocr', res.status);
  const lu = PagesLues.safeParse(corps);
  if (!lu.success) throw new Error('lecture de scans : réponse non conforme');
  return lu.data.pages;
}

/** Schéma JSON envoyé au moteur : sans `$schema` ni bornes d'entiers, qui alourdissent la grammaire sans rien garantir. */
export function schemaJson(schema: z.ZodType): Record<string, unknown> {
  const nettoyer = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(nettoyer);
    if (!n || typeof n !== 'object') return n;
    const o = n as Record<string, unknown>;
    const retirer = o.type === 'integer' ? ['$schema', 'minimum', 'maximum'] : ['$schema'];
    return Object.fromEntries(Object.entries(o).filter(([k]) => !retirer.includes(k)).map(([k, v]) => [k, nettoyer(v)]));
  };
  return nettoyer(z.toJSONSchema(schema)) as Record<string, unknown>;
}

export interface Demande {
  systeme: string;
  contenu: string;
  schema: z.ZodType;
  maxTokens: number;
}
export interface Sortie {
  texte: string;
  /** Sortie coupée ou requête plus longue que le contexte : l'appelant découpe et recommence. */
  tropLong: boolean;
  entree: number;
  sortie: number;
}
/** Un appel au moteur ; fourni par le worker, qui y ajoute le contrôle du bail et de la pause. */
export type Appeler = (d: Demande) => Promise<Sortie>;

export async function generer(m: Moteur, appel: typeof fetch, d: Demande, signal: AbortSignal): Promise<Sortie> {
  let res: Response;
  let corps: string;
  try {
    res = await appel(new URL('/v1/chat/completions', m.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(DELAI_APPEL_MS)]),
      body: JSON.stringify({
        model: m.modele,
        temperature: 0,
        max_tokens: d.maxTokens,
        chat_template_kwargs: { enable_thinking: false },
        response_format: { type: 'json_schema', json_schema: { name: 'resultat', strict: true, schema: schemaJson(d.schema) } },
        messages: [{ role: 'system', content: d.systeme }, { role: 'user', content: d.contenu }],
      }),
    });
    corps = await res.text();
  } catch {
    throw new ErreurMoteur('moteur', null);
  }
  if (res.status === 400 && /exceed_context|context size/i.test(corps)) return { texte: '', tropLong: true, entree: 0, sortie: 0 };
  if (!res.ok) throw new ErreurMoteur('moteur', res.status);
  const lu = Reponse.safeParse(objetJson(corps));
  if (!lu.success) throw new Error('moteur local : réponse non conforme');
  const [choix] = lu.data.choices;
  return { texte: choix.message.content ?? '', tropLong: choix.finish_reason === 'length', entree: lu.data.usage?.prompt_tokens ?? 0, sortie: lu.data.usage?.completion_tokens ?? 0 };
}

const Reponse = z.object({
  choices: z.array(z.object({ finish_reason: z.string().nullish(), message: z.object({ content: z.string().nullish() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() }).nullish(),
});

/** JSON.parse sans son message d'erreur, qui recopie un morceau du texte. */
function objetJson(texte: string): unknown {
  try {
    return JSON.parse(texte);
  } catch {
    return undefined;
  }
}

/** Appel dont la sortie est revalidée ici : le schéma imposé au moteur ne suffit pas. `donnees` null : inutilisable. */
export async function structurer<T>(appeler: Appeler, schema: z.ZodType<T>, d: Omit<Demande, 'schema'>): Promise<{ donnees: T | null; tropLong: boolean }> {
  const s = await appeler({ ...d, schema });
  if (s.tropLong) return { donnees: null, tropLong: true };
  // Gras Markdown ajouté par les petits modèles jusque dans les citations : retiré, il n'est jamais dans la pièce.
  const lu = schema.safeParse(objetJson(s.texte.replaceAll('**', '')));
  return { donnees: lu.success ? lu.data : null, tropLong: false };
}

/** Partage du contexte entre consignes, sortie et texte lu (`caracteres`). */
export function budget(contexte: number, consignes: number): { maxTokens: number; caracteres: number } {
  const maxTokens = Math.min(4096, Math.floor(contexte * 0.4));
  return { maxTokens, caracteres: Math.max(1000, Math.floor((contexte - maxTokens - consignes) * CARACTERES_PAR_JETON)) };
}
