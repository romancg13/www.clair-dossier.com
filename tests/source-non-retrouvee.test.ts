// Une citation que la vérification n'a pas retrouvée dans la pièce le dit partout où la source est affichée :
// livrables, tableau de bord, chronologie. Données fictives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { applyOverrides, buildChronology, buildDeliverables, coverageLabel, sources, type AnalysisData, type CoverageInfo } from '../supabase/functions/_shared/deliverables.ts';
import { docxToText } from '../supabase/functions/_shared/office.ts';
import { AnalysisView } from '../src/components/dossier/AnalysisView.tsx';
import { ChronologyEditor } from '../src/components/dossier/ChronologyEditor.tsx';

const MENTION = 'bail.pdf p.2 (extrait non retrouvé, à vérifier)';
const preuve = (status?: 'found' | 'not_found' | 'unknown') => ({ document_id: 'd1', page: 2, quote: 'le 14 février 2026', ...(status ? { status } : {}) });
const cov: CoverageInfo = { total: 3, extracted: 3, unsupported: 0, failed: 0, pending: 0, complete: true };

test('source : seul un extrait déclaré introuvable porte la mention ; lectures anciennes inchangées', () => {
  const noms = new Map([['d1', 'bail.pdf']]);
  assert.equal(sources([preuve('not_found')], noms), MENTION);
  for (const s of ['found', 'unknown', undefined] as const) assert.equal(sources([preuve(s)], noms), 'bail.pdf p.2');
  assert.equal(sources([], noms), 'non sourcé');
});

test('livrables et écrans : la mention accompagne la date inventée', async () => {
  const events = buildChronology([{ document_id: 'd1', data: { dates: [{ date: '2026-02-14', precision: 'day', label: 'Mise en demeure', kind: 'event_date', evidence: [preuve('not_found')] }] } }]);
  const analysis: AnalysisData = {
    summary_short: 'Court.', summary_long: 'Long.', parties: [{ name: 'Partie fictive', role: 'bailleur', evidence: [preuve('not_found')], unverified: true }], facts: [], contradictions: [],
    deadlines: [{ title: 'Audience', date: '2027-03-18', kind: 'hypothesis', nature: 'audience', basis: 'b', priority: 'haute', evidence: [preuve('not_found')] }],
    missing_items: [], attention_points: [], next_actions: [], reminder_drafts: [], events,
  };
  const files = await buildDeliverables({ title: 'T', revision: 1, generatedAt: new Date('2026-12-30T10:00:00Z'), analysis, coverage: cov, pieces: [{ id: 'd1', file_name: 'bail.pdf', created_at: '2026-12-01' }] });
  const texte = (nom: string) => new TextDecoder().decode(files.find((f) => f.name === nom)!.bytes);
  assert.ok(docxToText(files.find((f) => f.name === 'Resume-IA-r1.docx')!.bytes).includes(MENTION));
  assert.ok(texte('Chronologie-r1.csv').includes(MENTION));
  const documentNames = { d1: 'bail.pdf' };
  assert.ok(renderToStaticMarkup(createElement(AnalysisView, { analysis, coverage: cov, revision: 1, createdAt: '2026-12-30', documentNames })).includes(MENTION));
  assert.ok(renderToStaticMarkup(createElement(ChronologyEditor, { events: applyOverrides(events, []), history: [], documentNames, canEdit: false, onSave: async () => {} })).includes(MENTION));
});

test('couverture : une pièce lue en partie est dite, et l’analyse n’est pas « complète »', () => {
  assert.equal(coverageLabel({ ...cov, complete: false, partielles: 1 }), 'Analyse PARTIELLE — 3/3 pièces exploitées, 1 lue(s) en partie');
  assert.equal(coverageLabel(cov), 'Analyse complète — 3 pièces exploitées');
});
