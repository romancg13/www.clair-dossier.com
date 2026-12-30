// Fonction « assistant » : ClairDossier Intelligence avec le moteur LOCAL de l'installation du client.
// Aucun service d'IA externe : sans installation sur site, sans moteur ou avec une adresse hors du réseau du
// client, la fonction répond 503 « moteur_absent » et l'écran garde ses règles locales ; « moteur_occupe » = délai dépassé.
// Contrôles, dans l'ordre : identité (jeton), corps, droit de consulter le dossier, moteur local, pause et
// abonnement du titulaire, limite de débit, décompte d'une « action » ; le droit est revérifié après la rédaction.
// Les extraits sont cherchés AVEC LE JETON DE LA PERSONNE : la base n'en rend aucun d'une pièce qu'elle ne peut lire.
// Corps « stream: true » : mêmes contrôles et mêmes refus en JSON, puis text/event-stream (« step », « done », « error »).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildAttention } from '../_shared/attention.ts';
import { usableAnalysis, type AnalysisData, type CoverageInfo } from '../_shared/analysis-model.ts';
import { runAssistant, type Context } from '../_shared/intelligence/core.ts';
import { MOTEUR_ABSENT, codeEchec, diffuser, moteurLocal, moteurPret, parLesRegles, repondreLocalement, type AssistantReply, type Extrait } from '../_shared/intelligence/assistant-model.ts';
import { ASSISTANT_MESSAGES_PER_HOUR, originesAdmises, parseAssistantRequest } from '../_shared/intelligence/assistant-request.ts';

const SITE = 'https://www.clair-dossier.com';
const ALLOWED_ORIGINS = originesAdmises(Deno.env.get('SITE_URL'));

function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.has(origin) ? origin : SITE,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
}

const today = () => new Date().toISOString().slice(0, 10);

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

  // 3. Droit de consulter ce dossier, sous l'identité de la personne : sans droit, le dossier n'existe pas.
  const dossierId = parsed.dossierId;
  const peutConsulter = async (): Promise<boolean> => (await caller.rpc('dossier_droit', { p_dossier: dossierId, p_droit: 'consulter' })).data === true;
  if (!(await peutConsulter())) return reply(404, { error: 'dossier_not_found' });
  const [{ data: dossier }, { data: etat }] = await Promise.all([
    caller.from('dossiers').select('id,title').eq('id', dossierId).is('deleted_at', null).maybeSingle(),
    caller.rpc('mon_analyse', { p_dossier: dossierId }),
  ]);
  const analyse = etat as { mode?: string; titulaire_id?: string; dossier_active?: boolean } | null;
  if (!dossier || !analyse?.titulaire_id) return reply(404, { error: 'dossier_not_found' });
  const titulaire = analyse.titulaire_id;
  const question = parsed.message;
  const regles = parLesRegles(question);

  // 4. Moteur local : exigé en base ET dans l'environnement. Jamais de repli vers un service externe.
  const moteur = analyse.mode === 'sur_site' ? moteurLocal((n) => Deno.env.get(n)) : null;
  if (!moteur || (!regles && !(await moteurPret(moteur)))) return reply(503, { error: MOTEUR_ABSENT });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const indisponible = (raison: string) => reply(409, { error: 'assistant_indisponible', raison });

  // 5. Pause du compte ou du dossier, abonnement du titulaire.
  if (analyse.dossier_active !== true) return indisponible('pause');
  const { data: sub } = await admin.rpc('client_subscription_active', { p_user: titulaire });
  if (sub !== true) return indisponible('abonnement');

  // 6. Contexte depuis la base, sous l'identité de la personne.
  const [a, pieces, deadlines, prefs] = await Promise.all([
    caller.from('ai_analyses').select('coverage,data').eq('dossier_id', dossierId).order('revision', { ascending: false }).limit(1).maybeSingle(),
    caller.from('dossier_documents').select('id,file_name,file_path').eq('dossier_id', dossierId).eq('kind', 'piece').is('deleted_at', null).order('created_at').limit(1000),
    caller.from('dossier_deadlines').select('title,due_date,priority,done,ai_key').eq('dossier_id', dossierId).limit(1000),
    caller.from('assistant_preferences').select('body').eq('user_id', user.id).limit(12),
  ]);
  const pieceList = (pieces.data ?? []) as { id: string; file_name: string; file_path: string }[];
  const t = today();

  // 7. Historique privé (deux tours), sous l'identité de la personne.
  const enregistrer = async (r: AssistantReply) => {
    await caller.from('assistant_turns').insert([
      { user_id: user.id, dossier_id: dossierId, author: 'vous', body: question.slice(0, 4000) },
      { user_id: user.id, dossier_id: dossierId, author: 'ia', body: (r.text || '…').slice(0, 4000) },
    ]);
    return r;
  };

  // 8. Refus, brouillon, rappel, document ou vue d'ensemble : règles sur l'analyse enregistrée, aucun appel au moteur.
  if (regles) {
    const row = a.data as { coverage: CoverageInfo; data: unknown } | null;
    const usable: AnalysisData | null = usableAnalysis(row?.data);
    const ctx: Context = {
      title: dossier.title ?? 'Dossier',
      today: t,
      analysis: usable,
      pieces: pieceList,
      attention: row && usable?.summary_short
        ? buildAttention({ analysis: usable, coverage: row.coverage, today: t, documentNames: Object.fromEntries(pieceList.map((p) => [p.id, p.file_name])), deadlines: (deadlines.data ?? []) as never })
        : null,
      available: parsed.available,
      processing: null,
      rights: { owner: true, assistant: true, automations: true },
    };
    return reply(200, await enregistrer({ ...runAssistant(question, ctx), mode: 'regles' }));
  }

  // 9. Limite de débit par personne. Erreur de lecture = refus (jamais ouvert par défaut).
  const { count, error: ce } = await admin.from('assistant_usage').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', new Date(Date.now() - 3600_000).toISOString());
  if (ce) return indisponible('debit');
  if ((count ?? 0) >= ASSISTANT_MESSAGES_PER_HOUR) return reply(429, { error: 'trop_de_demandes' });

  // 10. Extraits retrouvés sous les droits de la personne (fonction SQL « security invoker »).
  const { data: trouves, error: re } = await caller.rpc('rechercher_pieces', { p_question: question, p_dossier: dossierId, p_limite: 8 });
  if (re) return indisponible('recherche');

  // 11. Une question = une action de l'offre du titulaire, décomptée avant l'appel. Quota épuisé ou illisible : refus.
  const { data: action, error: actionError } = await admin.rpc('ai_consume_action', { p_user: titulaire, p_dossier: dossierId, p_kind: 'question' });
  if (actionError || action !== true) return indisponible('actions');
  // Journal sans contenu, écrit AVANT l'appel : des demandes simultanées comptent dans la limite de débit.
  const { data: ligne, error: le } = await admin.from('assistant_usage').insert({ user_id: user.id, dossier_id: dossierId, model: moteur.modele, status: 'ok' }).select('id').single();
  if (le) return indisponible('debit');

  const travail = async (): Promise<AssistantReply> => {
    const debut = Date.now();
    const noter = (suite: Record<string, unknown>) => admin.from('assistant_usage').update({ duration_ms: Date.now() - debut, ...suite }).eq('id', ligne.id);
    let r: Awaited<ReturnType<typeof repondreLocalement>>;
    try {
      r = await repondreLocalement({
        moteur,
        question,
        dossierId,
        aujourdhui: t,
        extraits: (trouves ?? []) as Extrait[],
        noms: new Map(pieceList.map((p) => [p.id, p.file_name])),
        fichiers: new Map(pieceList.map((p) => [p.id, p.file_path])),
        preferences: ((prefs.data ?? []) as { body: string }[]).map((p) => p.body),
        balise: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
      });
    } catch (e) {
      await noter({ status: 'erreur' });
      throw new Error(codeEchec(e)); // délai dépassé = « moteur_occupe », sinon « moteur_absent »
    }
    await noter({ input_tokens: r.jetons.entree, output_tokens: r.jetons.sortie });
    // Droit revérifié APRÈS la rédaction : retiré entre-temps, rien n'est rendu ni enregistré.
    if (!(await peutConsulter())) throw new Error('dossier_not_found');
    return enregistrer(r.reponse);
  };
  if (parsed.stream)
    // deno-lint-ignore no-explicit-any
    return diffuser({ etape: 'Recherche dans le dossier', travail, headers, keepAlive: (work) => (globalThis as any).EdgeRuntime?.waitUntil?.(work) });
  try {
    return reply(200, await travail());
  } catch (e) {
    const error = codeEchec(e);
    return reply(error === 'dossier_not_found' ? 404 : 503, { error });
  }
});
