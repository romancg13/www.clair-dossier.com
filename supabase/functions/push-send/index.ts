// Edge Function Supabase — push-send (notifications poussées de l'application installable).
//
// Appelée par la base (déclencheur client_notifications_push, migration 20261201130000, via pg_net)
// à chaque notification créée. Lit la notification et les appareils abonnés du destinataire (rôle
// service), envoie à chacun un message Web Push chiffré, retire les abonnements expirés (404 / 410)
// et compte les autres échecs.
//
// CONTENU DU MESSAGE : générique, d'après le type seulement (_shared/web-push.ts, pushMessage) —
// jamais le titre d'un dossier, un nom, un montant ni un extrait de pièce.
//
// Déploiement : SANS vérification JWT (supabase functions deploy push-send --no-verify-jwt).
// La seule clé d'entrée est l'en-tête x-worker-token (comparé en temps constant). Jeton faux, absent,
// ou secret non installé côté fonction : même réponse 401, sans détail (rien sur la configuration
// n'est révélé à un appelant anonyme).
//
// Secrets :
//   AI_WORKER_TOKEN     — OBLIGATOIRE, le même que ai-worker (lu par la base dans Vault) ; absent : 401 pour tous
//   VAPID_PUBLIC_KEY    — clé publique VAPID (base64url, identique à VITE_VAPID_PUBLIC_KEY du site)
//   VAPID_PRIVATE_KEY   — clé privée VAPID (base64url)
//   VAPID_SUBJECT       — « mailto:adresse » ou URL https du site (exigé par les services de push)
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY — fournis par la plateforme
import { createClient } from 'npm:@supabase/supabase-js@2';
import { pushEndpointAllowed, pushMessage, pushOutcome, sameSecret, sendPush, type PushOutcome, type Vapid } from '../_shared/web-push.ts';

const WORKER_TOKEN = Deno.env.get('AI_WORKER_TOKEN') ?? '';
const VAPID: Vapid = {
  publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
  privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
  subject: Deno.env.get('VAPID_SUBJECT') ?? '',
};
const MAX_APPAREILS = 10; // même plafond que le déclencheur push_subscriptions_limit
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Sub = { id: string; endpoint: string; p256dh: string; auth: string; failures: number };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST uniquement' });
  if (!WORKER_TOKEN || !(await sameSecret(req.headers.get('x-worker-token') ?? '', WORKER_TOKEN))) return json(401, { error: 'appelant non autorisé' });
  if (!VAPID.publicKey || !VAPID.privateKey || !VAPID.subject) return json(503, { error: 'clés VAPID absentes : aucun envoi' });

  const id = ((await req.json().catch(() => null)) as { push_notification_id?: unknown } | null)?.push_notification_id;
  if (typeof id !== 'string' || !UUID.test(id)) return json(400, { error: 'push_notification_id attendu' });

  // Seuls l'identifiant, le type et le lien sont lus : le titre et le corps ne quittent pas la base.
  const { data: n, error } = await db.from('client_notifications').select('id,user_id,kind,link').eq('id', id).maybeSingle();
  if (error) return json(500, { error: 'lecture impossible' });
  if (!n) return json(200, { sent: 0, removed: 0, failed: 0 });
  const { data: subs } = await db.from('push_subscriptions').select('id,endpoint,p256dh,auth,failures').eq('user_id', n.user_id).limit(MAX_APPAREILS);

  const message = pushMessage(n);
  const bilan: Record<PushOutcome, number> = { ok: 0, expired: 0, failed: 0 };
  await Promise.all(((subs ?? []) as Sub[]).map(async (s) => {
    let issue: PushOutcome = 'failed';
    try {
      // Adresse hors des services de push connus : jamais appelée, abonnement retiré.
      issue = pushEndpointAllowed(s.endpoint) ? pushOutcome(await sendPush(s, message, VAPID)) : 'expired';
    } catch {
      /* réseau, délai dépassé, abonnement illisible : échec compté ci-dessous */
    }
    bilan[issue]++;
    if (issue === 'ok') await db.from('push_subscriptions').update({ last_success_at: new Date().toISOString(), failures: 0 }).eq('id', s.id);
    else if (issue === 'expired') await db.from('push_subscriptions').delete().eq('id', s.id);
    else await db.from('push_subscriptions').update({ failures: s.failures + 1 }).eq('id', s.id);
  }));
  // Journal : des compteurs seulement, aucune donnée de compte ni adresse d'appareil.
  return json(200, { sent: bilan.ok, removed: bilan.expired, failed: bilan.failed });
});
