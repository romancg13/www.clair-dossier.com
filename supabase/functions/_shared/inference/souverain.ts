// Fournisseur « souverain » : passerelle OpenAI-compatible auto-hébergée (contrat d'inférence commun).
// fetch natif injecté, délai borné, reprise sur le moteur de secours. AUCUN SDK : ni Anthropic ni OpenAI.
// Garde explicite : en mode souverain, toute requête vers une API d'IA propriétaire est impossible, et le fetch GLOBAL
// n'atteint que la LISTE BLANCHE de la fonction (hotesAutorises). Limite : seul fetch est gardé — un module qui ouvre
// lui-même une connexion (Deno.connect, node:http/https d'un paquet npm, WebSocket, téléchargement interne du runtime
// Supabase.ai) n'y passe pas ; aucun module de ce type n'est importé par les fonctions concernées.
import { createSseParser } from '../intelligence/sse.ts';
import { ErreurInference, MODELE_LOGIQUE, type Demande, type Fournisseur, type NomFournisseur, type Plan, type Resultat } from './contrat.ts';

/* ── Garde : hôtes d'API d'IA propriétaires ─────────────────────────────── */

/** Domaines (et leurs sous-domaines) d'API d'IA propriétaires : jamais joints hors MAX_PROVIDER=anthropic. */
export const HOTES_INTERDITS = [
  'anthropic.com', 'claude.ai', 'openai.com', 'openai.azure.com', 'chatgpt.com',
  'generativelanguage.googleapis.com', 'aiplatform.googleapis.com', 'api.mistral.ai',
  'api.cohere.com', 'api.cohere.ai', 'openrouter.ai', 'api.groq.com', 'api.together.xyz', 'api.deepseek.com',
] as const;

export class ErreurHoteInterdit extends Error {
  constructor(hote: string, horsListe = false) {
    super(horsListe ? `hôte hors liste blanche en mode souverain : ${hote}` : `hôte d'IA propriétaire interdit en mode souverain : ${hote}`);
    this.name = 'ErreurHoteInterdit';
  }
}

/** Hôte d'une adresse (minuscules, sans point final) ; null si l'adresse est illisible. */
function hoteDe(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
}

export function hoteInterdit(url: string): boolean {
  const h = hoteDe(url);
  // Adresse illisible : refusée aussi (on ne laisse rien passer qu'on ne sait pas lire).
  return h === null || HOTES_INTERDITS.some((d) => h === d || h.endsWith(`.${d}`));
}

type Fetch = typeof fetch;
const urlDe = (input: Parameters<Fetch>[0]): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url);

/**
 * fetch gardé : rejette AVANT tout envoi une requête vers un hôte d'IA propriétaire et, si une liste blanche est
 * fournie, vers tout hôte qui n'y figure pas (comparaison exacte du nom d'hôte, sans le port).
 */
export function garderFetch(f: Fetch, autorises?: readonly string[]): Fetch {
  return ((input: Parameters<Fetch>[0], init?: Parameters<Fetch>[1]) => {
    const url = urlDe(input);
    const hote = hoteDe(url);
    if (hoteInterdit(url)) return Promise.reject(new ErreurHoteInterdit(hote ?? 'illisible'));
    if (autorises && !autorises.includes(hote!)) return Promise.reject(new ErreurHoteInterdit(hote!, true));
    return f(input, init);
  }) as Fetch;
}

/**
 * Liste blanche du mode souverain : Supabase (SUPABASE_URL), moteurs (MAX_INFERENCE_URL, _B), vecteurs
 * (MAX_EMBEDDINGS_URL) et l'e-mail transactionnel si configuré (RESEND_API_KEY → api.resend.com). Rien d'autre.
 */
export function hotesAutorises(env: (nom: string) => string | undefined): string[] {
  const hotes = ['SUPABASE_URL', 'MAX_INFERENCE_URL', 'MAX_INFERENCE_URL_B', 'MAX_EMBEDDINGS_URL'].map((n) => hoteDe((env(n) ?? '').trim()));
  if ((env('RESEND_API_KEY') ?? '').trim()) hotes.push('api.resend.com');
  return [...new Set(hotes.filter((h): h is string => Boolean(h) && !hoteInterdit(`https://${h}/`)))];
}

/**
 * Installe la garde sur le fetch GLOBAL de la fonction (mode souverain ou règles) : aucun appel par fetch — ni de ce
 * code, ni d'une bibliothèque — ne peut plus joindre une API d'IA propriétaire ni, avec `autorises`, un hôte hors de
 * la liste blanche (hotesAutorises). Idempotent.
 */
export function installerGarde(g: { fetch: Fetch }, autorises?: readonly string[]): void {
  const marque = g.fetch as Fetch & { __gardeSouveraine?: true };
  if (marque.__gardeSouveraine) return;
  const garde = garderFetch(g.fetch.bind(g), autorises) as Fetch & { __gardeSouveraine?: true };
  garde.__gardeSouveraine = true;
  g.fetch = garde;
}

/* ── Configuration (secrets côté Supabase) ──────────────────────────────── */

export interface Moteur {
  url: string;
  jeton: string;
  nom: 'principal' | 'secours';
}

export interface ConfigInference {
  fournisseur: NomFournisseur;
  /** Moteurs valides, dans l'ordre de reprise ; vide = règles seules (plan C). */
  moteurs: Moteur[];
  /** Valeur de MAX_PROVIDER refusée (faute de frappe…) : on se replie sur les règles, jamais sur une API propriétaire. */
  inconnu?: string;
}

const BOUCLE_LOCALE = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Adresse de base acceptée : HTTPS, ou HTTP en boucle locale seulement ; jamais un hôte propriétaire ; sans « /v1 ». */
export function baseValide(url: string | undefined): string | null {
  const brut = (url ?? '').trim().replace(/\/+$/, '').replace(/\/v1$/, '');
  if (!brut) return null;
  let u: URL;
  try {
    u = new URL(brut);
  } catch {
    return null;
  }
  if (u.username || u.password || u.search || u.hash) return null;
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && BOUCLE_LOCALE.has(u.hostname))) return null;
  if (hoteInterdit(brut)) return null;
  return brut;
}

/**
 * MAX_PROVIDER : « souverain » | « anthropic » | « regles ». ABSENT = « anthropic » (production inchangée).
 * Toute autre valeur = « regles » : une faute de frappe ne réactive jamais une API propriétaire.
 */
export function lireConfigInference(env: (nom: string) => string | undefined): ConfigInference {
  const brut = (env('MAX_PROVIDER') ?? '').trim().toLowerCase();
  if (!brut || brut === 'anthropic') return { fournisseur: 'anthropic', moteurs: [] };
  if (brut !== 'souverain' && brut !== 'regles') return { fournisseur: 'regles', moteurs: [], inconnu: brut.slice(0, 40) };
  if (brut === 'regles') return { fournisseur: 'regles', moteurs: [] };
  const moteurs: Moteur[] = [];
  for (const [nom, u, t] of [['principal', 'MAX_INFERENCE_URL', 'MAX_INFERENCE_TOKEN'], ['secours', 'MAX_INFERENCE_URL_B', 'MAX_INFERENCE_TOKEN_B']] as const) {
    const url = baseValide(env(u));
    const jeton = (env(t) ?? '').trim();
    if (url && jeton) moteurs.push({ url, jeton, nom });
  }
  return { fournisseur: 'souverain', moteurs };
}

/* ── Client OpenAI-compatible ───────────────────────────────────────────── */

export interface OptionsSouverain {
  moteurs: Moteur[];
  /** fetch à utiliser ; il est TOUJOURS enveloppé par la garde. */
  fetch: Fetch;
  /** Délai total d'une génération, reprise comprise (le moteur de secours n'a que le temps restant). */
  delaiMs: number;
  now?: () => number;
}

type Choix = { message?: { content?: unknown }; delta?: { content?: unknown }; finish_reason?: unknown };
type Corps = { choices?: Choix[]; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown }; model?: unknown };

const entier = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
/** Estimation prudente (3 caractères par jeton) quand la passerelle ne rend pas l'usage. */
const estimer = (s: string) => Math.ceil(s.length / 3);
const planDe = (v: string | null, defaut: Plan): Plan => (v === 'A' || v === 'B' || v === 'C' ? v : defaut);

/** Lit un flux SSE OpenAI (« data: {…} », « data: [DONE] ») et rend le texte complet. */
async function lireFlux(res: Response, onTexte: (delta: string) => void): Promise<{ texte: string; usage: Corps['usage'] | null; fin: unknown }> {
  let texte = '';
  let usage: Corps['usage'] | null = null;
  let fin: unknown = null;
  const lire = createSseParser(({ data }) => {
    const c = data as Corps;
    if (c.usage) usage = c.usage;
    const choix = c.choices?.[0];
    if (choix?.finish_reason) fin = choix.finish_reason;
    const delta = choix?.delta?.content;
    if (typeof delta === 'string' && delta) {
      texte += delta;
      onTexte(delta);
    }
  });
  if (!res.body) throw new ErreurInference('flux vide');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    lire(dec.decode(value, { stream: true }));
  }
  lire(dec.decode() + '\n\n');
  return { texte, usage, fin };
}

export function creerSouverain(o: OptionsSouverain): Fournisseur {
  const f = garderFetch(o.fetch);
  const now = o.now ?? (() => Date.now());

  async function appeler(m: Moteur, d: Demande, restantMs: number, defaut: Plan): Promise<Resultat> {
    const t0 = now();
    const flux = Boolean(d.onTexte);
    let res: Response;
    try {
      res = await f(`${m.url}/v1/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${m.jeton}`, 'Content-Type': 'application/json', Accept: flux ? 'text/event-stream' : 'application/json' },
        body: JSON.stringify({
          model: MODELE_LOGIQUE[d.effort],
          messages: [{ role: 'system', content: d.systeme }, ...d.messages],
          max_tokens: d.maxTokens,
          temperature: d.temperature ?? 0.2,
          stream: flux,
          ...(d.json ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(restantMs),
      });
    } catch (e) {
      if (e instanceof ErreurHoteInterdit) throw e;
      const delai = /timeout|abort/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`);
      throw new ErreurInference(delai ? 'délai dépassé' : 'moteur injoignable', null, now() - t0);
    }
    // Aucun détail du corps d'erreur (il pourrait contenir un extrait de la requête) : le statut seul.
    if (!res.ok) throw new ErreurInference(`moteur en erreur (${res.status})`, res.status, now() - t0);
    const modele = res.headers.get('x-max-model')?.slice(0, 120) || MODELE_LOGIQUE[d.effort];
    const plan = planDe(res.headers.get('x-max-plan'), defaut);
    try {
      if (flux) {
        const { texte, usage, fin } = await lireFlux(res, d.onTexte!);
        return { texte, modele, plan, moteur: m.nom, coupe: fin === 'length', dureeMs: now() - t0, usage: { entree: entier(usage?.prompt_tokens) || estimer(d.systeme + JSON.stringify(d.messages)), sortie: entier(usage?.completion_tokens) || estimer(texte) } };
      }
      const corps = (await res.json()) as Corps;
      const choix = corps.choices?.[0];
      const texte = typeof choix?.message?.content === 'string' ? choix.message.content : '';
      return { texte, modele, plan, moteur: m.nom, coupe: choix?.finish_reason === 'length', dureeMs: now() - t0, usage: { entree: entier(corps.usage?.prompt_tokens) || estimer(d.systeme + JSON.stringify(d.messages)), sortie: entier(corps.usage?.completion_tokens) || estimer(texte) } };
    } catch (e) {
      if (e instanceof ErreurInference) throw e;
      throw new ErreurInference('réponse illisible ou interrompue', res.status, now() - t0);
    }
  }

  return {
    nom: 'souverain',
    async generer(d) {
      const fin = Math.min(now() + o.delaiMs, d.echeance ?? Infinity);
      let derniere: ErreurInference = new ErreurInference('aucun moteur souverain configuré');
      let diffuse = false;
      const suivie: Demande = d.onTexte ? { ...d, onTexte: (t) => ((diffuse = true), d.onTexte!(t)) } : d;
      for (const [i, m] of o.moteurs.entries()) {
        const restant = fin - now();
        if (restant < 1_000) break; // le moteur de secours n'a plus le temps : plan C (règles) chez l'appelant
        if (diffuse) {
          diffuse = false;
          d.onReprise?.();
        }
        try {
          return await appeler(m, suivie, restant, i === 0 ? 'A' : 'B');
        } catch (e) {
          if (e instanceof ErreurHoteInterdit) throw e;
          derniere = e instanceof ErreurInference ? e : new ErreurInference('échec inattendu');
        }
      }
      throw derniere;
    },
  };
}

/** Fournisseur souverain prêt à l'emploi, ou null (aucun moteur : règles seules, plan C). */
export function fournisseurDepuisConfig(c: ConfigInference, f: Fetch, delaiMs: number): Fournisseur | null {
  return c.fournisseur === 'souverain' && c.moteurs.length ? creerSouverain({ moteurs: c.moteurs, fetch: f, delaiMs }) : null;
}
