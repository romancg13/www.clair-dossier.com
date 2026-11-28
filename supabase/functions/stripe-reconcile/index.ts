// Edge Function: stripe-reconcile — rapprochement périodique des abonnements.
//
// Filet de sécurité des webhooks manqués. Fonction SÉPARÉE de stripe-webhook (fichier de
// paiement gelé, non modifié) : elle relit chez Stripe chaque abonnement déjà rattaché à un
// compte et met le reflet `subscriptions` à jour s'il diffère (résiliation, expiration,
// renouvellement, changement d'offre). Elle compte aussi les abonnements actifs chez Stripe
// sans reflet, sans jamais les rattacher elle-même.
//
// Garanties :
//  - lecture seule côté Stripe (clé restreinte) ; aucun prix, produit ni lien modifié ;
//  - appelable uniquement avec le jeton serveur (en-tête x-worker-token, lu dans Vault par
//    pg_cron) — sinon 401 ;
//  - aucune donnée de compte ni de paiement dans la réponse ou les journaux (bilan chiffré).
//
// Déploiement : `supabase functions deploy stripe-reconcile --no-verify-jwt`.
// Secrets : STRIPE_SECRET_KEY, AI_WORKER_TOKEN ; SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY
// sont injectés par la plateforme.

import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  isMissingColumn,
  planIdFromSubscription,
  priceTerms,
  subscriptionRow,
  type StripeLikeSubscription,
} from '../_shared/stripe-sync.ts';
import { mirrorDiffers, sameToken, type MirrorState } from './mirror.ts';

const STRIPE_SECRET_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const WORKER_TOKEN = Deno.env.get('AI_WORKER_TOKEN') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
/** Abonnements relus par passage. ponytail: plafond simple ; paginer par ancienneté au-delà de 200 abonnés. */
const RECONCILE_MAX = 200;

const stripe = new Stripe(STRIPE_SECRET_KEY, {
  apiVersion: '2024-12-18.acacia',
  httpClient: Stripe.createFetchHttpClient(),
});
const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function knownPlan(planId: string | null): Promise<string | null> {
  if (!planId) return null;
  const { data } = await admin.from('plan_entitlements').select('plan_id').eq('plan_id', planId).maybeSingle();
  return data ? planId : null;
}

type Row = MirrorState & { user_id: string; stripe_subscription_id: string };

async function reconcile(): Promise<Record<string, number>> {
  const { data, error } = await admin
    .from('subscriptions')
    .select('user_id,stripe_subscription_id,status,plan_id,current_period_end,cancel_at_period_end')
    .not('stripe_subscription_id', 'is', null)
    .order('updated_at', { ascending: true })
    .limit(RECONCILE_MAX);
  if (error) throw new Error(`lecture subscriptions: ${error.code ?? 'erreur'}`);
  const rows = (data ?? []) as Row[];
  const known = new Set(rows.map((r) => r.stripe_subscription_id));
  let verifies = 0, corriges = 0, echecs = 0;
  for (const row of rows) {
    try {
      const sub = (await stripe.subscriptions.retrieve(row.stripe_subscription_id, {
        expand: ['items.data.price.product'],
      })) as unknown as StripeLikeSubscription;
      const fresh = subscriptionRow(row.user_id, sub, await knownPlan(planIdFromSubscription(sub)));
      verifies++;
      if (!mirrorDiffers(row, fresh)) continue;
      let up = await admin.from('subscriptions').upsert({ ...fresh, ...priceTerms(sub) }, { onConflict: 'stripe_subscription_id' });
      if (up.error && isMissingColumn(up.error.code)) {
        up = await admin.from('subscriptions').upsert(fresh, { onConflict: 'stripe_subscription_id' });
      }
      if (up.error) throw new Error(up.error.code ?? 'erreur');
      await admin.from('audit_logs').insert({
        actor_id: row.user_id,
        actor_role: 'stripe_reconcile',
        action: 'abonnement_rapproche',
        resource_type: 'abonnement',
        resource_id: sub.id,
        target_user_id: row.user_id,
        metadata: { statut: sub.status, offre: fresh.plan_id ?? 'inconnue', fin_periode: fresh.current_period_end ?? '' },
      });
      corriges++;
    } catch {
      echecs++;
    }
  }
  let sans_reflet = 0;
  for await (const sub of stripe.subscriptions.list({ status: 'active', limit: 100 })) {
    if (!known.has(sub.id)) sans_reflet++;
  }
  const bilan = { verifies, corriges, echecs, sans_reflet };
  console.log('rapprochement abonnements', JSON.stringify(bilan));
  return bilan;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!STRIPE_SECRET_KEY || !WORKER_TOKEN || !SERVICE_ROLE) return json(500, { error: 'not_configured' });
  if (!sameToken(req.headers.get('x-worker-token') ?? '', WORKER_TOKEN)) return json(401, { error: 'unauthorized' });
  try {
    return json(200, { reconciled: await reconcile() });
  } catch {
    return json(500, { error: 'reconcile_failed' });
  }
});
