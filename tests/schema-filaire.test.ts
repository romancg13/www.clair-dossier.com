// Synthèse par le moteur : la grammaire dérivée du schéma doit rester simple (« compiled grammar is too large » avec
// des champs nullable). Garde : aucun type multiple, aucun champ facultatif,
// et la conversion rend exactement la forme stockée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { AnalysisOutputSchema, AnalysisWireSchema, fromWire, validate, type AnalysisWire } from '../supabase/functions/_shared/engine/schemas.ts';

function mesure(schema: unknown) {
  let unions = 0, facultatifs = 0;
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (n.anyOf || Array.isArray(n.type)) unions++;
    if (n.type === 'object' && n.properties) { const r = new Set(n.required ?? []); for (const [k, v] of Object.entries(n.properties)) { if (!r.has(k)) facultatifs++; walk(v); } }
    if (n.items) walk(n.items);
    for (const x of n.anyOf ?? []) walk(x);
    for (const d of Object.values(n.$defs ?? {})) walk(d);
  };
  walk(schema);
  return { unions, facultatifs };
}

const wire: AnalysisWire = {
  situation: 'Au 25 novembre 2026, le bailleur réclame 3 480,00 €.', summary_short: 'Régularisation contestée.', summary_long: '…',
  parties: [{ name: 'SCI des Tilleuls', role: 'bailleur', evidence: [{ document_id: 'p1', page: 0, locator: '', quote: 'SCI des Tilleuls' }] }],
  facts: [], key_facts: [], amounts: [{ label: 'Régularisation', amount: 3480, currency: 'EUR', kind: 'claimed', evidence: [{ document_id: 'p1', page: 2, locator: 'ligne 4', quote: '3 480,00 €' }] }],
  deadlines: [{ title: 'Répondre', date: '', kind: 'mentioned', basis: 'courrier', priority: 'haute', owner: 'client', owner_name: '', evidence: [] }],
  contradictions: [], missing_items: [], milestones: [],
  primary_action: { label: 'Demander les justificatifs', owner: 'client', rationale: 'écart', due_date: '2027-01-15' },
  attention_points: [], next_actions: [], reminder_drafts: [{ audience: 'third_party', subject: 'Justificatifs', body: '…', suggested_date: '', recipient_hint: 'gestionnaire', condition: '', related_deadline: '' }],
};

test('grammaire de synthèse : aucun type multiple ni champ facultatif', () => {
  assert.deepEqual(mesure(z.toJSONSchema(AnalysisWireSchema)), { unions: 0, facultatifs: 0 });
});

test('forme filaire → forme stockée : vides et pages 0 redeviennent null, valide pour le moteur', () => {
  const a = fromWire(wire);
  assert.equal(a.deadlines[0].date, null);
  assert.equal(a.deadlines[0].owner_name, null);
  assert.equal(a.parties[0].evidence[0].page, null);
  assert.equal(a.parties[0].evidence[0].locator, null);
  assert.equal(a.amounts[0].evidence[0].page, 2);
  assert.equal(a.primary_action.due_date, '2027-01-15');
  assert.equal(a.reminder_drafts[0].related_deadline, null);
  assert.ok(validate(AnalysisOutputSchema, a).ok);
});

test('forme filaire : une sortie non conforme est refusée', () => {
  assert.ok(validate(AnalysisWireSchema, wire).ok);
  assert.ok(!validate(AnalysisWireSchema, { situation: 12 }).ok);
  assert.ok(!validate(AnalysisWireSchema, { ...wire, facts: [{ text: 1 }] }).ok);
});
