// Edge Function Supabase — max-index : indexation RAG de Max (migration 20261204120000, docs/max/RAG.md).
//
// Appelée par la base (déclencheurs max_rag_*, via pg_net) après chaque lecture de pièce ou analyse publiée,
// et toutes les 15 minutes pour le rattrapage (pg_cron). Aucune donnée ne sort de Supabase : découpage en
// TypeScript (_shared/intelligence/rag.ts), vecteurs calculés DANS l'Edge Runtime (gte-small, plan A) ou par
// la passerelle souveraine (plan B), sinon aucun vecteur (plan C : plein texte seul).
//
//   POST { source: 'extraction', ref: <pièce> } | { source: 'analyse', ref: <dossier> }
//   POST { action: 'rattrapage' }
//   POST { action: 'connaissances', fichiers: [{ nom, texte }] }   (scripts/max/indexer-connaissances.mjs)
//
// Déploiement : SANS vérification JWT (supabase functions deploy max-index --no-verify-jwt). Seule clé d'entrée :
// l'en-tête x-worker-token (= AI_WORKER_TOKEN, lu dans le coffre par la base), comparé en temps constant.
// Jeton faux, absent ou secret non installé : 401 sans détail. Journal : codes seulement, jamais de contenu.
// Secrets : AI_WORKER_TOKEN ; SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (plateforme) ;
//           facultatifs : MAX_EMBEDDINGS=off, MAX_EMBEDDINGS_URL / MAX_EMBEDDINGS_MODEL / MAX_EMBEDDINGS_TOKEN (plan B).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { sameSecret } from '../_shared/web-push.ts';
import { creerEmbedder, indexerConnaissance, indexerSource, rattraper } from '../_shared/intelligence/rag.ts';
import { hotesAutorises, installerGarde, lireConfigInference } from '../_shared/inference/souverain.ts';

// Hors MAX_PROVIDER=anthropic : fetch global gardé (aucune API d'IA propriétaire, liste blanche des hôtes), AVANT
// tout autre code — les vecteurs du plan B ne peuvent partir que vers MAX_EMBEDDINGS_URL.
if (lireConfigInference((n) => Deno.env.get(n)).fournisseur !== 'anthropic') installerGarde(globalThis, hotesAutorises((n) => Deno.env.get(n)));

const WORKER_TOKEN = Deno.env.get('AI_WORKER_TOKEN') ?? '';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_FICHIERS = 30;
const MAX_TEXTE = 200_000;

const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
const { plan, embed } = creerEmbedder((n) => Deno.env.get(n));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Demande = { source?: unknown; ref?: unknown; action?: unknown; fichiers?: unknown };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST uniquement' });
  if (!WORKER_TOKEN || !(await sameSecret(req.headers.get('x-worker-token') ?? '', WORKER_TOKEN))) return json(401, { error: 'appelant non autorisé' });
  const d = ((await req.json().catch(() => null)) ?? {}) as Demande;
  try {
    if ((d.source === 'extraction' || d.source === 'analyse') && typeof d.ref === 'string' && UUID.test(d.ref)) {
      return json(200, { plan, passages: await indexerSource(db, embed, d.source, d.ref) });
    }
    if (d.action === 'rattrapage') return json(200, { plan, ...(await rattraper(db, embed)) });
    if (d.action === 'connaissances' && Array.isArray(d.fichiers) && d.fichiers.length <= MAX_FICHIERS) {
      const bilan: Record<string, number | null> = {};
      for (const f of d.fichiers as { nom?: unknown; texte?: unknown }[]) {
        if (typeof f?.nom !== 'string' || typeof f?.texte !== 'string' || f.texte.length > MAX_TEXTE) continue;
        bilan[f.nom.slice(0, 120)] = await indexerConnaissance(db, embed, f.nom, f.texte);
      }
      return json(200, { plan, fichiers: bilan });
    }
    return json(400, { error: 'demande invalide' });
  } catch {
    console.error('max-index : échec d’indexation');
    return json(500, { error: 'indexation impossible' });
  }
});
