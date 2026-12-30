// Accès réels de la fonction « fichier » : base et stockage par HTTP, sans autre dépendance.
// Le jeton de la personne sert aux décisions ; la clé de service, à la seule lecture qui suit un accord.
import { originesAdmises } from '../_shared/intelligence/assistant-request.ts';
import type { Decision, Deps } from './gestionnaire.ts';
import { Refus } from './rendu.ts';

export function accesSupabase(env: (nom: string) => string | undefined): Deps {
  const url = (env('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const anon = env('SUPABASE_ANON_KEY') ?? '';
  const service = env('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  const rpc = async (jeton: string, nom: string, corps: unknown, signal: AbortSignal): Promise<unknown> => {
    if (!url || !anon || !service) throw new Refus(500, 'server_misconfigured');
    const r = await fetch(`${url}/rest/v1/rpc/${nom}`, {
      method: 'POST',
      headers: { apikey: anon, Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      signal,
      redirect: 'error',
    });
    const data = await r.json().catch(() => null);
    if (r.ok) return data;
    if (r.status === 401) throw new Refus(401, 'unauthorized');
    // Migration non installée : dit au navigateur que la fonction n'est pas en service.
    if (data?.code === 'PGRST202') throw new Refus(404, 'PGRST202');
    throw new Refus(503, 'indisponible');
  };
  const cleService = { apikey: service, Authorization: `Bearer ${service}` };

  return {
    origines: originesAdmises(env('SITE_URL')),
    site: 'https://www.clair-dossier.com',
    decider: async (jeton, document, usage, signal) => ((await rpc(jeton, 'piece_ouvrir', { p_document: document, p_usage: usage }, signal)) ?? { autorise: false }) as Decision,
    encoreAutorise: async (jeton, dossier, role, usage, signal) =>
      role === 'support'
        ? ((await rpc(jeton, 'assistance_verifier', { p_dossier: dossier }, signal)) as Decision | null)?.autorise === true
        : (await rpc(jeton, 'dossier_droit', { p_dossier: dossier, p_droit: usage === 'original' ? 'telecharger' : 'consulter' }, signal)) === true,
    piece: async (document, signal) => {
      const r = await fetch(`${url}/rest/v1/dossier_documents?id=eq.${document}&select=file_path,file_name,review_status,dossier_id,dossiers!inner(user_id)`, {
        headers: cleService,
        signal,
        redirect: 'error',
      });
      if (!r.ok) throw new Refus(503, 'indisponible');
      const [x] = (await r.json()) as { file_path: string; file_name: string; review_status: string | null; dossier_id: string; dossiers: { user_id: string } }[];
      return x
        ? { chemin: x.file_path, nom: x.file_name, dossier: x.dossier_id, titulaire: x.dossiers.user_id, masquee: x.review_status !== null && x.review_status !== 'approved' }
        : null;
    },
    objet: async (chemin, signal) => {
      const r = await fetch(`${url}/storage/v1/object/documents/${chemin.split('/').map(encodeURIComponent).join('/')}`, { headers: cleService, signal, redirect: 'error' });
      if (r.ok) return r;
      await r.body?.cancel();
      // Le stockage Supabase répond 400 (corps « not_found ») ou 404 pour un objet absent.
      if (r.status === 400 || r.status === 404) return null;
      throw new Refus(503, 'indisponible');
    },
  };
}
