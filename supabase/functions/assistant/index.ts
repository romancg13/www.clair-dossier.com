// Fonction Edge « assistant » : ClairDossier Intelligence avec modèle, en production.
// Contrôles, dans l'ordre : identité (jeton), corps, propriété du dossier (RLS), interrupteur
// et acceptation du compte, abonnement, réglages (clé, plafonds, pause), limite de débit,
// puis décompte d'une « action » de l'offre (ai_consume_action) juste avant l'appel au modèle.
// Si l'un manque : 409 « assistant_indisponible » → l'écran garde les règles locales (aucun appel payant).
// Contexte reconstruit depuis la base sous l'identité du titulaire ; budget réservé avant chaque appel.
// Corps « stream: true » : mêmes contrôles et mêmes refus en JSON, puis réponse en text/event-stream
// (« step », « delta », « done » = la réponse JSON habituelle, « error ») ; sans ce champ, rien ne change.
// Fournisseur (MAX_PROVIDER) : absent ou « anthropic » = comportement inchangé (SDK Anthropic chargé à la demande) ;
// « souverain » = passerelle auto-hébergée (boucle « décision JSON », garde contre toute API d'IA propriétaire) ;
// « regles » = 409, l'écran garde les règles locales.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildAttention } from '../_shared/attention.ts';
import { usableAnalysis, type AnalysisData, type CoverageInfo } from '../_shared/analysis-model.ts';
import { TOOLS, type AutomationRef, type Context, type DeadlineRef, type DossierOverview } from '../_shared/intelligence/core.ts';
import { MAX_VERSION, answer, orchestrer, publicReply, streamAnswer, type AssistantEvent, type AssistantFinops, type AssistantReply, type LedgerEntry, type ProfilEntry } from '../_shared/intelligence/assistant-model.ts';
import { ASSISTANT_MESSAGES_PER_HOUR, assistantSettings, modelUsable, parseAssistantRequest, souverainUtilisable } from '../_shared/intelligence/assistant-request.ts';
import { answerSouverain } from '../_shared/inference/assistant.ts';
import { effortMaxOffre } from '../_shared/inference/effort.ts';
import { fournisseurDepuisConfig, hotesAutorises, installerGarde, lireConfigInference } from '../_shared/inference/souverain.ts';
import { creerEmbedder, creerRechercheRag, memoirePertinente } from '../_shared/intelligence/rag.ts';

const SITE = 'https://www.clair-dossier.com';
const ALLOWED_ORIGINS = new Set(['https://www.clair-dossier.com', 'https://clair-dossier.com', 'http://localhost:5173', 'http://localhost:4173']);

function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.has(origin) ? origin : SITE,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
}

const today = () => new Date().toISOString().slice(0, 10);
// Vecteurs locaux (rag.ts) : session gte-small créée une fois par instance, réutilisée d'une requête à l'autre.
const VECTEURS = creerEmbedder((n) => Deno.env.get(n));
// Sonde de public.max_search mise en cache : migration absente (production) = aucun vecteur calculé, chemin inchangé.
const RECHERCHE_RAG = creerRechercheRag(VECTEURS.embed);

const INFERENCE = lireConfigInference((n) => Deno.env.get(n));
const SOUVERAIN = INFERENCE.fournisseur !== 'anthropic';
// Hors « anthropic » : fetch global gardé — aucune requête possible vers une API d'IA propriétaire.
if (SOUVERAIN) installerGarde(globalThis, hotesAutorises((n) => Deno.env.get(n)));
// Une génération (reprise comprise) au plus 60 s ; toute la réponse (4 tours au plus) sous 120 s (limite de la fonction).
const fournisseur = fournisseurDepuisConfig(INFERENCE, globalThis.fetch, Number(Deno.env.get('MAX_INFERENCE_TIMEOUT_ASSISTANT_MS')) > 0 ? Number(Deno.env.get('MAX_INFERENCE_TIMEOUT_ASSISTANT_MS')) : 60_000);
const REPONSE_MAX_MS = 120_000;

Deno.serve(async (req: Request): Promise<Response> => {
  const headers = cors(req.headers.get('origin'));
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !anonKey || !serviceKey) return reply(500, { error: 'server_misconfigured' });

  // 1. Identité : uniquement le jeton.
  const authz = req.headers.get('Authorization') ?? '';
  const token = authz.startsWith('Bearer ') ? authz.slice(7) : '';
  if (!token) return reply(401, { error: 'unauthorized' });
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: u, error: ue } = await caller.auth.getUser();
  const user = u?.user;
  if (ue || !user) return reply(401, { error: 'unauthorized' });

  // 2. Corps.
  let parsed;
  try {
    parsed = parseAssistantRequest(await req.json());
  } catch {
    parsed = null;
  }
  if (!parsed) return reply(400, { error: 'bad_request' });

  // 3. Propriété du dossier (RLS du titulaire) : jamais le dossier d'un autre compte.
  const { data: dossier } = await caller.from('dossiers').select('id,user_id,title').eq('id', parsed.dossierId).is('deleted_at', null).maybeSingle();
  if (!dossier || dossier.user_id !== user.id) return reply(404, { error: 'dossier_not_found' });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const indisponible = (raison: string) => reply(409, { error: 'assistant_indisponible', raison });

  // 4. Interrupteur, acceptation du compte, abonnement, réglages.
  const settings = assistantSettings((n) => Deno.env.get(n));
  if (!(SOUVERAIN ? souverainUtilisable(settings, INFERENCE) : modelUsable(settings))) return indisponible('reglages');
  const [{ data: gate }, { data: acc }, { data: sub }] = await Promise.all([
    admin.rpc('ai_auto_gate_allows', { p_user: user.id }),
    admin.from('ai_account_settings').select('enabled_at').eq('user_id', user.id).maybeSingle(),
    admin.rpc('client_subscription_active', { p_user: user.id }),
  ]);
  if (gate !== true) return indisponible('ferme');
  if (!acc?.enabled_at) return indisponible('non_accepte');
  if (sub !== true) return indisponible('abonnement');

  // 5. Limite de débit par compte.
  // Compte les appels au modèle de l'heure (jusqu'à 4 par message). Erreur de lecture = refus (jamais ouvert par défaut).
  const { count, error: ce } = await admin.from('assistant_usage').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', new Date(Date.now() - 3600_000).toISOString());
  if (ce) return indisponible('debit');
  if ((count ?? 0) >= ASSISTANT_MESSAGES_PER_HOUR) return reply(429, { error: 'trop_de_demandes' });

  // 6. Contexte depuis la base, sous l'identité du titulaire.
  // Max (20261203) : vue d'ensemble des dossiers, automatisations et profil de travail, sous la même identité.
  // Fonction ou table absente (migration non installée) : la donnée manque, Max le dit, rien n'échoue.
  const [s, a, pieces, deadlines, turns, prefs, overview, autos, profil] = await Promise.all([
    caller.from('dossier_ai_settings').select('enabled_at').eq('dossier_id', dossier.id).maybeSingle(),
    caller.from('ai_analyses').select('coverage,data').eq('dossier_id', dossier.id).order('revision', { ascending: false }).limit(1).maybeSingle(),
    caller.from('dossier_documents').select('id,file_name,category').eq('dossier_id', dossier.id).eq('kind', 'piece').is('deleted_at', null).order('created_at').limit(500),
    caller.from('dossier_deadlines').select('id,title,due_date,priority,done,ai_key').eq('dossier_id', dossier.id).limit(200),
    caller.from('assistant_turns').select('author,body').eq('dossier_id', dossier.id).order('created_at', { ascending: false }).limit(6),
    caller.from('assistant_preferences').select('body').limit(12),
    caller.rpc('max_dossiers_overview'),
    caller.from('client_automations').select('id,title,status,frequence,jour,heure').neq('status', 'annulee').limit(50),
    caller.from('max_profil').select('kind,body').order('created_at').limit(30),
  ]);
  // L'analyse n'est transmise au modèle que si l'analyse est activée sur CE dossier.
  const row = s.data?.enabled_at ? (a.data as { coverage: CoverageInfo; data: unknown } | null) : null;
  const usable = usableAnalysis(row?.data);
  const analysis: { coverage: CoverageInfo; data: AnalysisData } | null = row && usable ? { coverage: row.coverage, data: usable } : null;
  const pieceList = ((pieces.data ?? []) as { id: string; file_name: string; category: string | null }[]);
  // RAG (20261204) : passages pertinents pour la demande, sous l'identité du titulaire ; seulement si l'analyse est activée.
  const rag = s.data?.enabled_at ? await RECHERCHE_RAG(caller, parsed.message, dossier.id) : null;
  const t = today();
  const ctx: Context = {
    title: dossier.title ?? 'Dossier',
    today: t,
    analysis: analysis?.data ?? null,
    pieces: pieceList,
    attention: analysis?.data?.summary_short
      ? buildAttention({ analysis: analysis.data, coverage: analysis.coverage, today: t, documentNames: Object.fromEntries(pieceList.map((p) => [p.id, p.file_name])), deadlines: (deadlines.data ?? []) as never })
      : null,
    available: parsed.available,
    processing: null,
    overview: overview.error ? null : ((overview.data ?? []) as DossierOverview[]),
    deadlines: deadlines.error ? null : ((deadlines.data ?? []) as DeadlineRef[]),
    automations: autos.error ? null : ((autos.data ?? []) as AutomationRef[]),
    rag,
    fournisseur: INFERENCE.fournisseur,
    rights: { owner: true, assistant: true, automations: true },
  };
  const history = ((turns.data ?? []) as { author: 'vous' | 'ia'; body: string }[]).reverse().map((h) => ({ from: h.author, text: h.body }));

  // 7. Comptabilité en base (micro-USD) : réservation avant appel, réconciliation, journal sans contenu.
  // Moteur souverain : aucun coût fournisseur — rien à réserver ni à régler ; le journal (jetons, durée) est tenu.
  const finops: AssistantFinops = {
    reserve: async (userId, micro) => {
      if (SOUVERAIN) return true;
      const { data } = await admin.rpc('assistant_reserve', { p_user: userId, p_micro: micro, p_cap_global_micro: settings.capGlobalMicro, p_cap_user_micro: settings.capUserMicro });
      return data === true;
    },
    settle: async (userId, reserved, actual) => {
      if (SOUVERAIN) return;
      await admin.rpc('assistant_settle', { p_user: userId, p_reserved_micro: reserved, p_actual_micro: actual });
    },
    record: async (e: LedgerEntry) => {
      await admin.from('assistant_usage').insert({
        user_id: e.user_id, dossier_id: dossier.id, feature: e.feature, model: e.model, input_tokens: e.input_tokens, output_tokens: e.output_tokens,
        cache_read_tokens: e.cache_read_tokens, cache_write_tokens: e.cache_write_tokens, estimated_micro: e.estimated_micro_usd,
        actual_micro: e.actual_micro_usd, duration_ms: e.duration_ms, status: e.status,
      });
    },
  };

  const question = parsed.message;
  const options = (onEvent?: (e: AssistantEvent) => void) => ({
    // Mémoire : seuls les éléments pertinents pour CETTE demande (rag.ts), jamais toute la mémoire.
    preferences: memoirePertinente(question, (prefs.data ?? []) as { body: string }[]).map((p) => p.body),
    profil: profil.error ? [] : memoirePertinente(question, (profil.data ?? []) as ProfilEntry[]),
    onEvent,
  });
  // Effort maximal de l'offre (moteur souverain) : lu sur le serveur, jamais sur la parole du client.
  let plafond = effortMaxOffre(null);
  if (SOUVERAIN) {
    const { data: q } = await admin.rpc('ai_quota_state', { p_user: user.id });
    plafond = effortMaxOffre(((Array.isArray(q) ? q[0] : q) as { plan_id?: string | null } | null)?.plan_id);
  }
  const run = async (onEvent?: (e: AssistantEvent) => void) => {
    if (SOUVERAIN) {
      return answerSouverain({ fournisseur, finops, now: () => new Date(), effort: parsed.effort ?? null, plafond, echeance: Date.now() + REPONSE_MAX_MS }, user.id, question, ctx, history, options(onEvent));
    }
    const { default: Anthropic } = await import('npm:@anthropic-ai/sdk@1.1.0');
    const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') ?? '', maxRetries: 1 });
    return answer({ client, models: settings.models, finops, now: () => new Date() }, user.id, question, ctx, history, options(onEvent));
  };

  // 8. Actions de l'offre (migration 20261118) : une question = une action, décomptée et journalisée
  //    en un seul appel, après tous les contrôles et avant tout appel payant. Quota épuisé ou nul,
  //    ou décompte illisible : refus (jamais ouvert par défaut) — l'écran garde les règles locales.
  //    Même refus en JSON pour la réponse diffusée.
  const { data: action, error: actionError } = await admin.rpc('ai_consume_action', { p_user: user.id, p_dossier: dossier.id, p_kind: 'question' });
  if (actionError || action !== true) return indisponible('actions');

  // 9. Historique privé (deux tours), sous l'identité du titulaire.
  //    L'identifiant du modèle reste côté serveur (journal assistant_usage).
  const finish = async (r: AssistantReply) => {
    // Aucune réponse du modèle (repli sur les règles : fournisseur indisponible ou compte à régulariser, budget
    // atteint, demande écartée) : l'action décomptée à l'étape 8 est rendue — une ligne « question » de ce compte
    // et de ce dossier, la plus récente (les lignes sont équivalentes pour le compteur). Échec sans effet sur la réponse.
    // Jamais si un appel au modèle a abouti (r.billed : modèle resté muet après ses outils) : sinon une demande
    // du type « appelle tes outils et n'écris rien » consommerait le modèle sans décompter le quota d'actions.
    if (r.mode === 'regles' && !r.billed) {
      const { data: counted } = await admin.from('ai_action_events').select('id').eq('user_id', user.id).eq('dossier_id', dossier.id).eq('kind', 'question').order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (counted?.id) await admin.from('ai_action_events').delete().eq('id', counted.id);
    }
    await caller.from('assistant_turns').insert([
      { user_id: user.id, dossier_id: dossier.id, author: 'vous', body: question.slice(0, 4000) },
      { user_id: user.id, dossier_id: dossier.id, author: 'ia', body: (r.text || '…').slice(0, 4000) },
    ]);
    // Journal de Max SANS contenu : outil, compétence, statut, version des instructions. Échec sans effet sur la réponse.
    const competence = orchestrer(question).competence;
    const lignes = r.steps.slice(0, 10).map((st) => ({
      user_id: user.id, dossier_id: dossier.id, outil: st.tool, competence, version: MAX_VERSION, nb: 1,
      statut: !st.ok ? 'refuse' : TOOLS.find((t) => t.name === st.tool)?.level === 2 ? 'propose' : 'execute',
    }));
    if (lignes.length) await admin.from('max_journal').insert(lignes).then(() => undefined, () => undefined);
    return publicReply(r);
  };
  if (!parsed.stream) return reply(200, await finish(await run()));

  // 10. Réponse diffusée (« stream: true ») : même travail et même fin (règlement, historique), client présent ou parti.
  return streamAnswer({
    run,
    finish,
    json: (publique) => reply(200, publique),
    headers,
    // deno-lint-ignore no-explicit-any
    keepAlive: (work) => (globalThis as any).EdgeRuntime?.waitUntil?.(work),
  });
});
