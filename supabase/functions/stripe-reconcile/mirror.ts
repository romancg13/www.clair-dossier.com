// Logique pure du rapprochement des abonnements (testée sous Node : tests/stripe-rapprochement.test.ts).

/** Champs du reflet comparés avec l'état relu chez Stripe. */
export interface MirrorState {
  status: string | null;
  plan_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean | null;
}

/** Vrai si le reflet en base diffère de Stripe (statut, offre, échéance, résiliation programmée). */
export function mirrorDiffers(db: MirrorState, fresh: MirrorState): boolean {
  const time = (v: string | null) => (v ? Date.parse(v) : null);
  return (
    db.status !== fresh.status ||
    (db.plan_id ?? null) !== (fresh.plan_id ?? null) ||
    time(db.current_period_end) !== time(fresh.current_period_end) ||
    Boolean(db.cancel_at_period_end) !== Boolean(fresh.cancel_at_period_end)
  );
}

/** Comparaison en temps constant du jeton serveur ; un jeton vide ne correspond jamais. */
export function sameToken(given: string, expected: string): boolean {
  if (!given || !expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
