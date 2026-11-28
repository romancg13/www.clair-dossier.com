import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mirrorDiffers, sameToken } from '../supabase/functions/stripe-reconcile/mirror.ts';

const base = { status: 'active', plan_id: 'business-pme-20', current_period_end: '2026-12-17T16:24:09+00:00', cancel_at_period_end: false };

test('rapprochement Stripe : le reflet n’est réécrit que s’il diffère réellement', () => {
  assert.equal(mirrorDiffers(base, { ...base, current_period_end: '2026-12-17T16:24:09.000Z' }), false, 'même instant, écriture différente');
  assert.equal(mirrorDiffers(base, { ...base, status: 'canceled' }), true, 'résiliation manquée');
  assert.equal(mirrorDiffers(base, { ...base, current_period_end: '2027-01-17T16:24:09.000Z' }), true, 'renouvellement manqué');
  assert.equal(mirrorDiffers(base, { ...base, plan_id: 'business-pme-50' }), true, 'changement d’offre manqué');
  assert.equal(mirrorDiffers(base, { ...base, cancel_at_period_end: true }), true, 'résiliation programmée');
  assert.equal(mirrorDiffers({ ...base, cancel_at_period_end: null }, base), false, 'null vaut faux');
});

test('rapprochement Stripe : jeton serveur exigé, jamais de correspondance sur un jeton vide', () => {
  assert.equal(sameToken('abc123', 'abc123'), true);
  assert.equal(sameToken('abc124', 'abc123'), false);
  assert.equal(sameToken('', ''), false, 'secret non configuré : refus');
  assert.equal(sameToken('abc', 'abc123'), false);
});
