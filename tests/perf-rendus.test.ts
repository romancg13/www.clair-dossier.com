// Lot RENDUS (perf/analyse-v1) : état des échéances passées (F3), dédoublonnage du repli par règles (F6),
// chronologie et échéances identiques issues de deux pièces (sources réunies, sans doublon).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { xlsxToText } from '../supabase/functions/_shared/office.ts';
import { buildChronology, buildDeliverables, type AnalysisData } from '../supabase/functions/_shared/deliverables.ts';
import { buildView } from '../supabase/functions/_shared/rendus/view.ts';
import { consolidateByRules } from '../supabase/functions/_shared/engine/rules.ts';
import { mergeSameDeadlines } from '../supabase/functions/_shared/analysis-model.ts';

const cov = { total: 2, extracted: 2, unsupported: 0, failed: 0, pending: 0, complete: true };
const pieces = [{ id: 'a', file_name: 'Courrier-A.pdf', created_at: '2026-10-01T00:00:00Z' }, { id: 'b', file_name: 'Courrier-B.pdf', created_at: '2026-10-02T00:00:00Z' }];
const win1252 = new TextDecoder('windows-1252');

const analysis = (deadlines: AnalysisData['deadlines']): AnalysisData => ({
  summary_short: 'Synthèse fictive.', summary_long: 'Synthèse fictive.', parties: [], facts: [], deadlines, contradictions: [], missing_items: [], attention_points: [], next_actions: [], reminder_drafts: [], events: [],
});
const dl = (title: string, date: string, doc: string, page: number): AnalysisData['deadlines'][number] => ({ title, date, kind: 'mentioned', basis: 'écrite', priority: 'normale', evidence: [{ document_id: doc, page, quote: `${title} ${date}` }] });

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => pdf.context.lookup(r)) : [c];
    const ops = streams.map((s) => Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).toString('latin1')).join('\n');
    return [...ops.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)].map((m) => win1252.decode(Buffer.from(m[1], 'hex'))).join(' ');
  }).join('\n');
}

test('F3 : une échéance non faite antérieure au jour du rendu est « dépassée » (XLSX et PDF), une future reste « à venir »', async () => {
  const files = await buildDeliverables({
    title: 'Dossier test', revision: 1, generatedAt: new Date('2026-12-01T10:00:00Z'), coverage: cov, pieces,
    analysis: analysis([dl('Paiement facture', '2026-11-15', 'a', 1), dl('Réponse au courrier', '2026-12-10', 'b', 1)]),
  });
  const xlsx = xlsxToText(files.find((f) => f.name === 'Echeances-r1.xlsx')!.bytes);
  const line = (t: string) => xlsx.split('\n').find((l) => l.includes(t)) ?? '';
  assert.match(line('Paiement facture'), /;dépassée;/);
  assert.doesNotMatch(line('Paiement facture'), /à venir/);
  assert.match(line('Réponse au courrier'), /;à venir;/);
  const pdf = await pdfText(files.find((f) => f.name === 'Echeances-r1.pdf')!.bytes);
  assert.match(pdf, /dépassée/);
  assert.match(pdf, /à venir/);
});

test('échéances identiques tirées de deux pièces : une seule ligne, sources réunies (livrables et vue)', async () => {
  const a = analysis([dl('Paiement du solde', '2026-12-20', 'a', 1), { ...dl('paiement du  solde', '2026-12-20', 'b', 3) }, dl('Remise des clés', '2026-12-20', 'b', 4)]);
  const files = await buildDeliverables({ title: 'Dossier test', revision: 1, generatedAt: new Date('2026-12-01T10:00:00Z'), coverage: cov, pieces, analysis: a });
  const rows = xlsxToText(files.find((f) => f.name === 'Echeances-r1.xlsx')!.bytes).split('\n').filter((l) => /paiement du/i.test(l));
  assert.equal(rows.length, 1, 'une seule échéance « paiement du solde »');
  assert.match(rows[0], /Courrier-A\.pdf p\.1 ; Courrier-B\.pdf p\.3/);
  const view = buildView({ title: 'Dossier test', revision: 1, generatedAt: new Date('2026-12-01T10:00:00Z'), analysis: a as never, coverage: cov, pieces, overrides: [], deadlineRows: [], provider: 'test' });
  const all = [...view.echeances.confirmed, ...view.echeances.to_confirm, ...view.echeances.past];
  assert.equal(all.length, 2, 'échéance distincte du même jour conservée');
  assert.ok(all.some((d) => d.title === 'Remise des clés'));
});

test('chronologie : événements identiques de deux pièces fusionnés, références sans doublon, clé inchangée', () => {
  const ev = { date: '2026-09-29', precision: 'day' as const, kind: 'event_date' as const, label: 'Mise en demeure' };
  const events = buildChronology([
    { document_id: 'a', data: { dates: [{ ...ev, evidence: [{ page: 1, quote: 'x' }, { page: 1, quote: 'x' }] }] } },
    { document_id: 'b', data: { dates: [{ ...ev, label: 'mise en  demeure', evidence: [{ page: 2, quote: 'y' }] }] } },
  ]);
  assert.equal(events.length, 1);
  assert.equal(events[0].key, '2026-09-29:mise-en-demeure', 'clé stable : les corrections humaines existantes s’appliquent');
  assert.deepEqual(events[0].evidence.map((e) => `${e.document_id}:${e.page}`), ['a:1', 'b:2']);
});

test('F6 : repli par règles — deux échéances du même jour et de même nature mais de libellés différents sont gardées', () => {
  const quote = (t: string) => `Merci de bien vouloir ${t} avant le 15 décembre 2026, votre règlement est exigible.`;
  const date = (label: string, page: number) => ({ date: '2026-12-15', precision: 'day', kind: 'deadline', label, evidence: [{ page, locator: null, quote: quote(label) }] });
  const data = (label: string, page: number) => ({
    document_type: 'courrier', language: 'fr', summary: '', parties: [], dates: [date(label, page)], amounts: [], references: [], obligations: [], requests: [], alleged_facts: [],
    referenced_documents: [], missing_elements: [], quality: { readable: true, notes: '' },
  });
  const input = [
    { document_id: 'a', file_name: 'a.pdf', data: data('Paiement du loyer', 1) },
    { document_id: 'b', file_name: 'b.pdf', data: data('Restitution du badge', 2) },
  ];
  const out = consolidateByRules({ today: '2026-12-01', title: 'Dossier fictif', typology: null, objective: null, pieces: input as never, events: [], total: 2, unreadable: [], others: [] } as never);
  const titles = out.deadlines.map((d) => d.title).sort();
  assert.deepEqual(titles, ['Paiement du loyer', 'Restitution du badge']);
});

test('F6 : repli par règles — même échéance (même libellé, même jour) dans deux pièces : une ligne, preuves des deux pièces', () => {
  const quote = 'Merci de bien vouloir payer le loyer avant le 15 décembre 2026, votre règlement est exigible.';
  const data = (page: number) => ({
    document_type: 'courrier', language: 'fr', summary: '', parties: [], dates: [{ date: '2026-12-15', precision: 'day', kind: 'deadline', label: 'Paiement du loyer', evidence: [{ page, locator: null, quote }] }],
    amounts: [], references: [], obligations: [], requests: [], alleged_facts: [], referenced_documents: [], missing_elements: [], quality: { readable: true, notes: '' },
  });
  const input = [{ document_id: 'a', file_name: 'a.pdf', data: data(1) }, { document_id: 'b', file_name: 'b.pdf', data: data(2) }];
  const out = consolidateByRules({ today: '2026-12-01', title: 'Dossier fictif', typology: null, objective: null, pieces: input as never, events: [], total: 2, unreadable: [], others: [] } as never);
  const loyer = out.deadlines.filter((d) => d.title === 'Paiement du loyer');
  assert.equal(loyer.length, 1);
  assert.deepEqual(loyer[0].evidence.map((e) => e.document_id).sort(), ['a', 'b']);
});

test('mergeSameDeadlines : deux libellés longs au même début, le même jour, restent deux échéances', () => {
  const base = 'Remise du rapport d’expertise contradictoire relatif aux désordres constatés sur la ';
  const out = mergeSameDeadlines([dl(`${base}toiture`, '2026-12-15', 'a', 1), dl(`${base}facade`, '2026-12-15', 'b', 1), dl(`${base}toiture`, '2026-12-15', 'b', 2)]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].evidence.map((e) => e.document_id), ['a', 'b']);
});
