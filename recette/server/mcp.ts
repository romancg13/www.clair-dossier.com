// Accès d'applications tierces (OAuth, MCP) : FERMÉ. Il permettait d'autoriser une IA externe (ChatGPT, Claude…) à
// lire l'état des dossiers d'un compte. Aucune autorisation n'est plus délivrée et les jetons déjà émis sont refusés
// avant toute lecture : rien n'est cherché en base. Le titulaire voit et retire encore ses anciennes connexions.
import type { RecetteStore } from './store.ts';

/** Réponse unique de /mcp, /oauth/* et /.well-known/* : aucune donnée, aucun formulaire, aucune redirection. */
export function accesExterneFerme(req: Request): Response {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  return new Response(req.method === 'HEAD' ? null : JSON.stringify({ error: 'acces_externe_ferme', message: 'L’accès aux dossiers par une application ou une IA externe est fermé.' }), { status: 410, headers });
}

/** Anciennes connexions d'un compte (affichage et retrait ; elles n'ouvrent plus aucun accès). */
export async function listConnections(store: RecetteStore, userId: string): Promise<{ client_id: string; nom: string; depuis: string }[]> {
  const out = [];
  for (const k of await store.kv.list(`oauth/links/${userId}/`)) {
    const l = (await store.kv.getJson<{ client_id: string; since: string }>(k))?.value;
    const c = l ? (await store.kv.getJson<{ client_name: string }>(`oauth/clients/${l.client_id}.json`))?.value : null;
    if (l) out.push({ client_id: l.client_id, nom: c?.client_name ?? 'Application externe', depuis: l.since });
  }
  return out;
}
