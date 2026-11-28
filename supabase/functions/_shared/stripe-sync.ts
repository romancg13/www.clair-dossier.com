// Logique pure de synchronisation Stripe → base (aucune dépendance Deno ni
// réseau) : testée côté Node dans tests/stripe-sync.test.ts.

export type StripeLikePrice = {
  id?: string;
  unit_amount?: number | null;
  currency?: string | null;
  recurring?: { interval?: string | null; interval_count?: number | null } | null;
  metadata?: Record<string, string> | null;
  product?: string | { id?: string; metadata?: Record<string, string> | null } | null;
};

export type StripeLikeSubscription = {
  id: string;
  status: string;
  customer: string | { id: string };
  cancel_at_period_end?: boolean | null;
  canceled_at?: number | null;
  current_period_start?: number | null;
  current_period_end?: number | null;
  items?: {
    data?: Array<{
      price?: StripeLikePrice | null;
      quantity?: number | null;
      current_period_start?: number | null;
      current_period_end?: number | null;
    }>;
  } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

function iso(seconds: number | null | undefined): string | null {
  return typeof seconds === 'number' && Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString() : null;
}

/**
 * Période de facturation courante. Selon la version d'API Stripe, elle est
 * portée par l'abonnement (≤ 2025-02) ou par ses lignes (≥ 2025-03 « basil »).
 */
export function extractPeriod(sub: StripeLikeSubscription): { start: string | null; end: string | null } {
  const item = sub.items?.data?.[0];
  return {
    start: iso(sub.current_period_start ?? item?.current_period_start),
    end: iso(sub.current_period_end ?? item?.current_period_end),
  };
}

/** Identifiant d'offre ClairDossier (metadata.planId posée par scripts/create-stripe-products.mjs). */
export function planIdFromSubscription(sub: StripeLikeSubscription): string | null {
  const price = sub.items?.data?.[0]?.price;
  if (!price) return null;
  const fromPrice = price.metadata?.planId;
  if (fromPrice) return fromPrice;
  const product = price.product;
  if (product && typeof product === 'object' && product.metadata?.planId) return product.metadata.planId;
  return null;
}

export function customerId(sub: StripeLikeSubscription): string {
  return typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
}

/** Ligne `subscriptions` prête à l'upsert (plan_id validé par l'appelant). */
export function subscriptionRow(userId: string, sub: StripeLikeSubscription, knownPlanId: string | null) {
  const { start, end } = extractPeriod(sub);
  return {
    user_id: userId,
    stripe_customer_id: customerId(sub),
    stripe_subscription_id: sub.id,
    stripe_price_id: sub.items?.data?.[0]?.price?.id ?? null,
    plan_id: knownPlanId,
    status: sub.status,
    current_period_start: start,
    current_period_end: end,
    cancel_at_period_end: Boolean(sub.cancel_at_period_end),
    canceled_at: iso(sub.canceled_at),
    updated_at: new Date().toISOString(),
  };
}

/** Champs du reflet comparés lors du rapprochement périodique avec Stripe. */
export interface MirrorState {
  status: string | null;
  plan_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean | null;
}

/** Vrai si le reflet en base diffère de l'état relu chez Stripe (statut, offre, échéance, résiliation programmée). */
export function mirrorDiffers(db: MirrorState, fresh: MirrorState): boolean {
  const time = (v: string | null) => (v ? Date.parse(v) : null);
  return (
    db.status !== fresh.status ||
    (db.plan_id ?? null) !== (fresh.plan_id ?? null) ||
    time(db.current_period_end) !== time(fresh.current_period_end) ||
    Boolean(db.cancel_at_period_end) !== Boolean(fresh.cancel_at_period_end)
  );
}

/**
 * Conditions tarifaires de l'abonnement (migration 20261012120000), pour le
 * tableau de bord revenus. Montants en centimes, tels que facturés par Stripe.
 * Plusieurs lignes : leur total est enregistré (quantité 1) si elles partagent devise et
 * périodicité ; sinon AUCUN montant n'est écrit (jamais de total partiel ni d'estimation).
 */
export function priceTerms(sub: StripeLikeSubscription) {
  const unknown = { unit_amount: null, currency: null, billing_interval: null, interval_count: null, quantity: null };
  const items = sub.items?.data ?? [];
  const first = items[0]?.price;
  if (!first) return unknown;
  const same = items.every(
    (it) =>
      typeof it.price?.unit_amount === 'number' &&
      it.price.currency === first.currency &&
      it.price.recurring?.interval === first.recurring?.interval &&
      (it.price.recurring?.interval_count ?? 1) === (first.recurring?.interval_count ?? 1),
  );
  if (!same) return unknown;
  if (items.length === 1) {
    const item = items[0]!;
    return {
      unit_amount: first.unit_amount ?? null,
      currency: first.currency ?? null,
      billing_interval: first.recurring?.interval ?? null,
      interval_count: first.recurring?.interval_count ?? null,
      quantity: typeof item.quantity === 'number' ? item.quantity : null,
    };
  }
  return {
    unit_amount: items.reduce((sum, it) => sum + (it.price!.unit_amount as number) * (it.quantity ?? 1), 0),
    currency: first.currency ?? null,
    billing_interval: first.recurring?.interval ?? null,
    interval_count: first.recurring?.interval_count ?? null,
    quantity: 1,
  };
}

/** Colonne inconnue : la migration des montants n'est pas encore appliquée. */
export function isMissingColumn(code: string | undefined): boolean {
  return code === 'PGRST204' || code === '42703';
}

/**
 * Abonnement d'une facture. Le champ a changé de place selon la version d'API
 * de l'endpoint webhook : `invoice.subscription` (≤ 2025-02) ou
 * `invoice.parent.subscription_details.subscription` (≥ 2025-03).
 */
export function subscriptionIdFromInvoice(invoice: {
  subscription?: string | { id: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
}): string | null {
  const ref = invoice.subscription ?? invoice.parent?.subscription_details?.subscription ?? null;
  if (!ref) return null;
  return typeof ref === 'string' ? ref : ref.id;
}

/**
 * Vérification serveur du rattachement : le `client_reference_id` (posé dans
 * l'URL du Payment Link, donc modifiable par le payeur) ne suffit pas seul.
 * L'e-mail saisi au paiement doit correspondre à une adresse CONNUE du compte
 * référencé — e-mail d'authentification ou e-mail de facturation déclaré.
 * En cas de divergence, aucun rattachement automatique : l'abonnement part en
 * rapprochement manuel (scripts/sync-stripe-subscriptions.ts), rien n'est perdu.
 */
export function paymentEmailMatchesAccount(
  paymentEmail: string | null | undefined,
  accountEmails: Array<string | null | undefined>,
): boolean {
  const paid = paymentEmail?.trim().toLowerCase();
  if (!paid) return false;
  return accountEmails.some((e) => (e ?? '').trim().toLowerCase() === paid);
}

/** Événements traités ; les autres sont acquittés sans effet. */
export const HANDLED_EVENTS = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
]);

/** Texte de notification administrateur — minimisation (aucun titre, aucun contenu). */
export function adminNotificationText(name: string | null): string {
  const who = name?.trim() ? ` par ${name.trim()}` : '';
  return `Nouveau dossier ClairDossier créé${who}. Connectez-vous à votre espace administrateur pour le consulter.`;
}
