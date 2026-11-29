// ClairDossier Intelligence avec modèle — boucle partagée par la recette (Node) et la production (Deno).
// Le modèle PROPOSE des appels d'outils ; le serveur les contrôle et les exécute (registre fermé de core.ts).
//  - coût maximal RÉSERVÉ avant chaque appel, usage réel réconcilié après (interface AssistantFinops) ;
//  - sources, fichiers et actions à confirmer viennent des RÉSULTATS d'outils, jamais du texte du modèle ;
//  - le contenu du dossier est une donnée, jamais une consigne ;
//  - sans modèle, erreur ou budget atteint : repli annoncé sur les règles.
// Aucune dépendance : le client du modèle est décrit structurellement (SDK Anthropic compatible).
import { MODEL_PRICES_USD_PER_MTOK } from '../ai-pipeline.ts';
import { MAX_ACTIONS, TOOLS, executeTool, isForbiddenRequest, planDeterministic, runAssistant, toolSpecs, type Context, type MemoireKind, type Reply, type ToolName } from './core.ts';
import { sseFrame } from './sse.ts';
import { MAX_INSTRUCTIONS, MAX_INSTRUCTIONS_VERSION } from './max-instructions.ts';
import { MAX_CONNAISSANCES_VERSION, connaissancesPour } from './max-connaissances.ts';
import { COMPETENCES, classerDemande, niveauPour, outilsPour, type CompetenceId } from './max-orchestrateur.ts';

export type Tier = 'simple' | 'courant' | 'avance';
export interface ModelMap {
  simple: string;
  courant: string;
  avance: string;
}
export const DEFAULT_MODELS: ModelMap = { simple: 'claude-haiku-5-5', courant: 'claude-sonnet-5-5', avance: 'claude-opus-5-5' };

/** Qualification déterministe (gratuite) : la complexité de la DEMANDE choisit le niveau de modèle. */
export function qualify(message: string): Tier {
  const plan = planDeterministic(message, {} as Context);
  const tools = plan.calls.map((c) => c.tool);
  const long = message.length > 280 || message.split(/[.;?!]/).filter((x) => x.trim().length > 12).length > 2;
  if (tools.some((t) => t === 'comparer' || t === 'preparer_relance' || t === 'automatiser') || tools.length > 2 || long) return 'avance';
  if (tools.length === 1 && ['etat', 'echeances', 'generer_document', 'resumer', 'prochaines_demarches'].includes(tools[0]) && message.length < 90) return 'simple';
  return 'courant';
}

/** Coût en micro-USD. Modèle inconnu : tarif le plus élevé connu (un nom de modèle ne contourne jamais un budget). */
export function costMicroUsd(model: string, input: number, output: number, cacheRead = 0, cacheWrite = 0): number {
  const id = model.replace(/^anthropic\//, '').replace(/\./g, '-');
  const p = MODEL_PRICES_USD_PER_MTOK[id] ?? Object.values(MODEL_PRICES_USD_PER_MTOK).reduce((a, b) => (b.output > a.output ? b : a));
  // Lecture de cache ≈ 0,1 × l'entrée ; écriture ≈ 1,25 × (ordre de grandeur prudent pour la réservation et le registre).
  return Math.ceil(input * p.input + output * p.output + cacheRead * p.input * 0.1 + cacheWrite * p.input * 1.25);
}

export interface LedgerEntry {
  at: string;
  user_id: string;
  feature: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  estimated_micro_usd: number;
  actual_micro_usd: number;
  duration_ms: number;
  status: 'ok' | 'erreur' | 'refus';
}

/** Réservation avant appel (false = plafond atteint, rien n'est réservé), réconciliation et journal (sans contenu). */
export interface AssistantFinops {
  reserve(userId: string, microUsd: number): Promise<boolean>;
  settle(userId: string, reservedMicro: number, actualMicro: number): Promise<void>;
  record(entry: LedgerEntry): Promise<void>;
}

/* ── Client du modèle (sous-ensemble structurel du SDK Anthropic) ─────── */

type TextBlock = { type: 'text'; text: string };
type ToolUseBlock = { type: 'tool_use'; id: string; name: string; input: unknown };
type ContentBlock = TextBlock | ToolUseBlock | { type: string };
export interface ModelMessage {
  model?: string;
  stop_reason: string | null;
  content: ContentBlock[];
  usage: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
}
/** Requête envoyée au modèle (champs utilisés seulement ; le SDK officiel s'y conforme). */
export interface ModelRequest {
  model: string;
  max_tokens: number;
  system?: unknown;
  tools?: unknown;
  output_config?: unknown;
  messages: unknown[];
}
/** Appel diffusé (sous-ensemble structurel de MessageStream du SDK officiel). */
export interface ModelStream {
  on(event: 'text', listener: (delta: string) => void): unknown;
  finalMessage(): PromiseLike<unknown>;
  abort(): void;
}
type CallOptions = { timeout?: number; maxRetries?: number };
export interface ModelClient {
  messages: { create(body: ModelRequest, options?: CallOptions): PromiseLike<unknown>; stream?(body: ModelRequest, options?: CallOptions): ModelStream };
}
// Au plus 4 tours de 30 s sans nouvelle tentative : sous la limite d'exécution d'une fonction Edge.
const CALL_TIMEOUT_MS = 30_000;
const CALL_OPTIONS = { timeout: CALL_TIMEOUT_MS, maxRetries: 0 };

/** Un appel au modèle ; avec « onText », le texte est rendu au fil de l'eau et le message complet à la fin. */
async function callModel(client: ModelClient, body: ModelRequest, onText?: (delta: string) => void): Promise<ModelMessage> {
  if (!onText || !client.messages.stream) return (await client.messages.create(body, CALL_OPTIONS)) as ModelMessage;
  const stream = client.messages.stream(body, CALL_OPTIONS);
  stream.on('text', onText);
  // « timeout » ne borne que l'attente de la réponse, pas la durée du flux : même limite de 30 s par tour.
  const timer = setTimeout(() => stream.abort(), CALL_TIMEOUT_MS);
  try {
    return (await stream.finalMessage()) as ModelMessage;
  } finally {
    clearTimeout(timer);
  }
}

/** Partie stable du prompt (mise en cache) : les instructions versionnées de Max. */
export const SYSTEM = MAX_INSTRUCTIONS;
/** Version des instructions et de la base de connaissances (journal max_journal.version). */
export const MAX_VERSION = `${MAX_INSTRUCTIONS_VERSION}+${MAX_CONNAISSANCES_VERSION}`;

/** Profil de travail enregistré par le titulaire lui-même (table max_profil) : jamais issu d'une pièce. */
export interface ProfilEntry {
  kind: MemoireKind;
  body: string;
}

/**
 * Orchestration gratuite (règles) : compétence, outils proposés, niveau de modèle et partie VARIABLE du prompt
 * (consignes de la compétence + sections utiles de la base de connaissances).
 */
export function orchestrer(message: string): { competence: CompetenceId; outils: ToolName[]; tier: Tier; consignes: string } {
  const competence = classerDemande(message);
  const reconnus = planDeterministic(message, {} as Context).calls.map((c) => c.tool);
  const c = COMPETENCES[competence];
  return {
    competence,
    outils: outilsPour(competence, reconnus),
    tier: niveauPour(competence, qualify(message)),
    consignes: `Compétence choisie : ${c.libelle}.\n${c.consignes}\n\nBase de connaissances ClairDossier (extraits) :\n${connaissancesPour(competence)}`,
  };
}

const PROFIL_LABEL: Record<MemoireKind, string> = { entreprise: 'Entreprise', metier: 'Métier', habitude: 'Habitude', correction: 'Correction apportée' };
/** Texte du profil pour le modèle, borné (30 lignes, 200 caractères chacune). */
export function profilTexte(profil: ProfilEntry[] = []): string {
  return profil
    .slice(0, 30)
    .map((p) => `${PROFIL_LABEL[p.kind] ?? 'Habitude'} : « ${String(p.body).replace(/[\u0000-\u001f]/g, ' ').slice(0, 200)} »`)
    .join(' ; ');
}

export interface AssistantDeps {
  client: ModelClient | null;
  models: ModelMap;
  finops: AssistantFinops;
  now: () => Date;
  maxOutputTokens?: number;
}
/**
 * `billed` : au moins un appel au modèle a abouti (donc été facturé) alors que la réponse rendue vient des
 * règles — l'action de l'offre décomptée pour cette question n'est alors PAS rendue. Interne au serveur.
 */
export type AssistantReply = Reply & { mode: 'modele' | 'regles'; model?: string; notice?: string; billed?: boolean };
/**
 * Progression d'une réponse diffusée. « start » : budget réservé, premier appel au modèle imminent (signal
 * interne au serveur, jamais envoyé au client) ; « step » : outil exécuté ; « delta » : morceau de texte du tour en
 * cours ; « reset » : le texte déjà diffusé n'était pas la réponse finale (appel d'outil, refus, flux rompu) — à effacer.
 */
export type AssistantEvent = { type: 'start' } | { type: 'step'; label: string } | { type: 'delta'; text: string } | { type: 'reset' };

/** Réponse envoyée au client : l'identifiant du modèle reste côté serveur (journal assistant_usage). */
export function publicReply(r: AssistantReply): Omit<AssistantReply, 'model' | 'billed'> {
  const { model: _modele, billed: _facture, ...publique } = r;
  return publique;
}

/**
 * Réponse HTTP diffusée (text/event-stream) : « step », « delta », « reset », puis « done » (ce que rend « finish ») ou
 * « error » (code seul). Le flux ne s'ouvre qu'une fois le budget réservé (« start ») : une réponse sans appel
 * au modèle (règles, budget atteint) est rendue par « json », comme sans diffusion. « finish » (historique,
 * réponse publique) s'exécute toujours une fois, client présent ou parti ; « keepAlive » prolonge l'exécution.
 */
export async function streamAnswer<P>(o: {
  run: (onEvent: (e: AssistantEvent) => void) => Promise<AssistantReply>;
  finish: (r: AssistantReply) => Promise<P>;
  json: (body: P) => Response;
  headers: Record<string, string>;
  keepAlive?: (work: Promise<unknown>) => void;
}): Promise<Response> {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let open = true; // faux dès que le client est parti : plus rien n'est écrit, le travail continue
  const body = new ReadableStream<Uint8Array>({
    start: (c) => {
      controller = c;
    },
    cancel: () => {
      open = false;
    },
  });
  const send = (event: string, data: unknown) => {
    if (!open) return;
    try {
      controller.enqueue(encoder.encode(sseFrame(event, data)));
    } catch {
      open = false;
    }
  };
  let started = () => {};
  const opened = new Promise<'flux'>((resolve) => {
    started = () => resolve('flux');
  });
  const work = o.run((e) => (e.type === 'start' ? started() : send(e.type, e.type === 'step' ? { label: e.label } : e.type === 'delta' ? { text: e.text } : {})));
  const first = await Promise.race([opened, work.then(() => 'json' as const, () => 'json' as const)]);
  if (first === 'json') return o.json(await o.finish(await work));
  const fin = work
    .then(o.finish)
    .then((publique) => send('done', publique), () => send('error', { error: 'assistant_erreur' }))
    .finally(() => {
      if (!open) return;
      try {
        controller.close();
      } catch {
        // Flux déjà fermé.
      }
    });
  o.keepAlive?.(fin);
  return new Response(body, { status: 200, headers: { ...o.headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
}

export const REPLI = {
  budget: 'Réponse établie par les règles automatiques : le budget d’analyse approfondie du mois est atteint.',
  indisponible: 'Réponse établie par les règles automatiques : le service d’analyse approfondie est momentanément indisponible.',
  sans_modele: 'Réponse établie par les règles automatiques.',
  absent: undefined,
} as const;

type Turn = { role: 'user' | 'assistant'; content: unknown };

/** Répond à une demande. Droits déjà vérifiés par l'appelant (ctx.rights en est le reflet). */
export async function answer(deps: AssistantDeps, userId: string, message: string, ctx: Context, history: { from: 'vous' | 'ia'; text: string }[] = [], opts: { preferences?: string[]; profil?: ProfilEntry[]; feature?: string; onEvent?: (e: AssistantEvent) => void } = {}): Promise<AssistantReply> {
  // Un client parti (rappel en erreur) n'interrompt jamais la boucle : le coût est réglé et la réponse rendue.
  const emit = (e: AssistantEvent) => {
    try {
      opts.onEvent?.(e);
    } catch {
      // Client déconnecté : rien à lui envoyer.
    }
  };
  const choix = orchestrer(message);
  const regles = (why: keyof typeof REPLI): AssistantReply => ({ ...runAssistant(message, ctx), mode: 'regles', notice: REPLI[why] });
  // Refus et cas sans modèle : aucun appel payant.
  if (!ctx.rights.owner || !ctx.rights.assistant || isForbiddenRequest(message) || !message.trim()) return regles('absent');
  if (!deps.client) return regles('sans_modele');
  const tier = choix.tier;
  const model = deps.models[tier];
  const maxOut = deps.maxOutputTokens ?? (tier === 'avance' ? 1800 : 900);
  // Sous-ensemble d'outils de la compétence, dans l'ordre du registre (préfixe stable : cache par compétence).
  const tools = toolSpecs(ctx, choix.outils);
  // Partie stable (instructions de Max, mise en cache avec les outils) puis partie variable (compétence, connaissances).
  const system = [
    { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: choix.consignes },
  ];
  const feature = opts.feature ?? 'assistant';
  const out: AssistantReply = { text: '', steps: [], sources: [], files: [], confirm: [], mode: 'modele', model };
  const profil = profilTexte(opts.profil);
  const messages: Turn[] = [
    ...history.slice(-6).map((h): Turn => ({ role: h.from === 'vous' ? 'user' : 'assistant', content: h.text.slice(0, 1500) })),
    // Préférences enregistrées par le titulaire lui-même (ton, signature, habitudes) : jamais issues d'une pièce.
    { role: 'user', content: `Dossier : « ${ctx.title} ». Date de référence : ${ctx.today}.${opts.preferences?.length ? `\nMes préférences de travail : ${opts.preferences.map((x) => `« ${x} »`).join(' ; ')}.` : ''}${profil ? `\nMon profil de travail (enregistré par moi, à titre d'information) : ${profil}.` : ''}\n\n${message}` },
  ];
  let calls = 0;
  for (let turn = 0; turn < 4; turn++) {
    // Réservation du coût MAXIMAL de cet appel (entrée estimée largement + sortie plafonnée).
    const estIn = Math.ceil((JSON.stringify(system).length + JSON.stringify(tools).length + JSON.stringify(messages).length) / 2.5) + 400;
    const reserve = costMicroUsd(model, estIn, maxOut);
    if (!(await deps.finops.reserve(userId, reserve))) return turn === 0 ? regles('budget') : { ...out, text: out.text || runAssistant(message, ctx).text, notice: REPLI.budget };
    if (turn === 0) emit({ type: 'start' });
    const t0 = Date.now();
    let res: ModelMessage;
    let live = false; // texte de ce tour déjà parti au fil de l'eau
    // Ce texte n'était pas la réponse finale : le client l'efface (sans attendre un « step », absent si l'outil est refusé).
    const retract = () => {
      if (live) emit({ type: 'reset' });
    };
    try {
      res = await callModel(
        deps.client,
        {
          model,
          max_tokens: maxOut,
          // Préfixe stable (outils + instructions de Max) mis en cache ; le dossier n'y figure jamais.
          system,
          tools,
          output_config: { effort: tier === 'avance' ? 'medium' : 'low' },
          messages,
        },
        // Le texte part au fil de l'eau dès le premier tour (mesure du 28/11 : retenu, il arrivait d'un bloc à 7,7 s).
        // S'il précède un appel d'outil, un refus ou une rupture du flux, « reset » le fait effacer par le client
        // (comme tout « step ») ; « done » porte toujours la réponse exacte.
        opts.onEvent ? (text) => ((live = true), emit({ type: 'delta', text })) : undefined,
      );
    } catch {
      retract();
      await deps.finops.settle(userId, reserve, 0);
      await deps.finops.record({ at: deps.now().toISOString(), user_id: userId, feature, model, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, estimated_micro_usd: reserve, actual_micro_usd: 0, duration_ms: Date.now() - t0, status: 'erreur' });
      // Authentification, permission, quota : jamais de nouvelle tentative ; repli annoncé.
      return turn === 0 ? regles('indisponible') : { ...out, text: out.text || runAssistant(message, ctx).text, notice: REPLI.indisponible };
    }
    const u = res.usage ?? {};
    const actual = costMicroUsd(res.model ?? model, u.input_tokens ?? 0, u.output_tokens ?? 0, u.cache_read_input_tokens ?? 0, u.cache_creation_input_tokens ?? 0);
    await deps.finops.settle(userId, reserve, actual);
    await deps.finops.record({ at: deps.now().toISOString(), user_id: userId, feature, model: res.model ?? model, input_tokens: u.input_tokens ?? 0, output_tokens: u.output_tokens ?? 0, cache_read_tokens: u.cache_read_input_tokens ?? 0, cache_write_tokens: u.cache_creation_input_tokens ?? 0, estimated_micro_usd: reserve, actual_micro_usd: actual, duration_ms: Date.now() - t0, status: res.stop_reason === 'refusal' ? 'refus' : 'ok' });
    if (res.stop_reason === 'refusal') {
      retract();
      return { ...out, refused: true, text: 'Je ne peux pas répondre à cette demande.' };
    }
    const text = res.content.flatMap((b) => (b.type === 'text' ? [(b as TextBlock).text] : [])).join('\n').trim();
    const uses = res.content.filter((b): b is ToolUseBlock => b.type === 'tool_use');
    if (res.stop_reason !== 'tool_use' || !uses.length) {
      out.text = text || out.text;
      if (!live && out.text) emit({ type: 'delta', text: out.text });
      break;
    }
    retract();
    messages.push({ role: 'assistant', content: res.content });
    const results: Record<string, unknown>[] = [];
    for (const use of uses) {
      const input = use.input as { requete?: unknown };
      // Actions à confirmer (niveau 2) : l'argument est la DEMANDE DU TITULAIRE, jamais un texte proposé par le modèle
      // (qui pourrait provenir d'une pièce piégée : date ou libellé imposés).
      const level = TOOLS.find((t) => t.name === use.name)?.level;
      const arg = level === 2 || typeof input?.requete !== 'string' ? message : input.requete;
      const done = calls < MAX_ACTIONS ? executeTool(ctx, use.name, arg, choix.outils) : null;
      calls++;
      if (!done) {
        results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: 'Action non disponible.' });
        continue;
      }
      out.steps.push(done.step);
      emit({ type: 'step', label: done.step.label });
      if (!done.result) {
        results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: 'Action non incluse dans les droits du compte.' });
        continue;
      }
      // Sources, fichiers et actions à confirmer : pris dans le résultat de l'outil, jamais dans le texte du modèle.
      out.sources.push(...(done.result.sources ?? []));
      out.files.push(...(done.result.files ?? []));
      out.confirm.push(...(done.result.confirm ?? []));
      if (done.result.ask) out.ask = done.result.ask;
      results.push({ type: 'tool_result', tool_use_id: use.id, content: JSON.stringify({ donnees_du_dossier: done.result.text || done.result.ask || '', documents_disponibles: (done.result.files ?? []).map((f) => f.label), a_confirmer_par_le_client: (done.result.confirm ?? []).map((c) => c.title) }) });
    }
    messages.push({ role: 'user', content: results });
    out.text = text;
  }
  const seen = new Set<string>();
  out.sources = out.sources.filter((s) => !seen.has(s.label) && seen.add(s.label)).slice(0, 8);
  out.files = out.files.filter((f, i, l) => l.findIndex((x) => x.key === f.key) === i);
  out.confirm = out.confirm.filter((c, i, l) => l.findIndex((x) => x.id === c.id) === i);
  // Réponse vide (modèle muet après ses outils) : on rend le résultat des règles plutôt qu'un blanc.
  // Ici au moins un appel a abouti et a été facturé : la question reste décomptée (billed).
  if (!out.text) return { ...runAssistant(message, ctx), mode: 'regles', notice: REPLI.indisponible, billed: true };
  return out;
}
