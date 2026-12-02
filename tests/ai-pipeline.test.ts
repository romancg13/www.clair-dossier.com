import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIcs,
  checkEvidence,
  collectEvidence,
  coverage,
  deadlineKey,
  detectInputKind,
  estimateCostCents,
  failurePlan,
  isSimpleRead,
  parseRetryAfterMs,
  PROVIDER_MAX_ATTEMPTS,
  safeFileName,
  toCsv,
} from '../supabase/functions/_shared/ai-pipeline.ts';

test("détection du type de pièce : MIME réel d'abord, extension ensuite", () => {
  assert.equal(detectInputKind('scan.PDF', null), 'pdf');
  assert.equal(detectInputKind('photo', 'image/jpeg'), 'image');
  assert.equal(detectInputKind('contrat.docx', 'application/octet-stream'), 'docx');
  assert.equal(detectInputKind('export.xlsx', null), 'sheet');
  assert.equal(detectInputKind('mail.eml', null), 'text');
  assert.equal(detectInputKind('archive.zip', 'application/zip'), 'unsupported');
  assert.equal(detectInputKind('x.heic', 'image/heic'), 'unsupported');
});

test('preuves : pièce inconnue, extrait vide et page hors limite sont rejetés', () => {
  const known = new Set(['doc-a']);
  const pages = new Map<string, number | null>([['doc-a', 3]]);
  assert.deepEqual(checkEvidence([{ document_id: 'doc-a', page: 2, quote: 'Art. 7' }], known, pages), { ok: true, problems: [] });
  const bad = checkEvidence(
    [
      { document_id: 'doc-z', page: 1, quote: 'x' },
      { document_id: 'doc-a', page: 9, quote: '  ' },
    ],
    known,
    pages,
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.problems.length, 3);
  // Page inconnue (DOCX converti) : la page n'est pas contrôlée, l'extrait reste exigé.
  assert.equal(checkEvidence([{ document_id: 'doc-a', page: 40, quote: 'ok' }], known, new Map([['doc-a', null]])).ok, true);
});

test('collecte récursive des preuves dans une sortie structurée', () => {
  const out = {
    parties: [{ name: 'A', evidence: [{ document_id: 'd1', page: 1, quote: 'q' }] }],
    nested: { deadlines: [{ evidence: [{ document_id: 'd2', page: null, quote: 'r' }, { bogus: true }] }] },
  };
  assert.deepEqual(collectEvidence(out).map((e) => e.document_id), ['d1', 'd2']);
});

test('coût : tarif par modèle, tarif le plus élevé pour un modèle inconnu (jamais 0 : plafonds de dépense aveugles)', () => {
  assert.equal(estimateCostCents('claude-opus-5-5', 1_000_000, 0, 1), 400);
  assert.equal(estimateCostCents('claude-opus-5-5', 0, 100_000, 1), 200);
  assert.equal(estimateCostCents('modele-inconnu', 1_000_000, 1_000_000, 1), estimateCostCents('claude-fable-5-2', 1_000_000, 1_000_000, 1));
  assert.ok(estimateCostCents('modele-inconnu', 1_000, 0) > 0);
});

test('CSV : séparateur « ; », BOM, guillemets doublés', () => {
  const csv = toCsv(['a', 'b'], [['x;y', 'il a dit "non"'], [1, null]]);
  assert.ok(csv.startsWith('﻿a;b\r\n'));
  assert.ok(csv.includes('"x;y";"il a dit ""non"""'));
  assert.ok(csv.endsWith('1;\r\n'));
});

test('CSV : une cellule commençant par = + - @ ou tabulation ne peut jamais devenir une formule', () => {
  const csv = toCsv(['libellé'], [['=1+1'], ['+HYPERLINK("x")'], ['-2'], ['@SUM(A1)'], ['\tcmd'], ['normal'], [-5]]);
  const lines = csv.split('\r\n');
  assert.equal(lines[1], `"'=1+1"`);
  assert.equal(lines[2], `"'+HYPERLINK(""x"")"`);
  assert.equal(lines[3], `"'-2"`);
  assert.equal(lines[4], `"'@SUM(A1)"`);
  assert.equal(lines[5], `"'\tcmd"`);
  assert.equal(lines[6], 'normal');
  assert.equal(lines[7], '-5', 'un nombre négatif réel reste un nombre');
  assert.ok(!/^[=+@]/m.test(csv.replace(/^\uFEFF/, '')), 'aucune ligne ne commence par un caractère de formule');
});

test('ICS : date sans heure = VALUE=DATE (aucun fuseau), échappement RFC 5545', () => {
  const ics = buildIcs(
    [
      { uid: 'u1@clair-dossier.com', date: '2026-11-03', summary: 'Réponse; mise en demeure, délai' },
      { uid: 'u2', date: '2026-11-04', time: '14:30', summary: 'RDV' },
    ],
    'Test',
    new Date('2026-10-23T10:00:00Z'),
  );
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261103'));
  assert.ok(ics.includes('SUMMARY:Réponse\\; mise en demeure\\, délai'));
  assert.ok(ics.includes('DTSTART;TZID=Europe/Paris:20261104T143000'));
  assert.ok(ics.includes('DTSTAMP:20261023T100000Z'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('couverture : « complète » seulement sans pièce en attente ni en erreur', () => {
  assert.equal(coverage(['ok', 'ok']).complete, true);
  assert.equal(coverage(['ok', 'unsupported']).complete, true);
  assert.equal(coverage(['ok', null]).complete, false);
  assert.equal(coverage(['ok', 'error']).complete, false);
  assert.equal(coverage([]).complete, false);
  assert.deepEqual(coverage(['ok', null, 'error', 'unsupported']), { total: 4, extracted: 1, unsupported: 1, failed: 1, pending: 1, complete: false });
});

test("clé d'échéance stable et nom de fichier sûr", () => {
  assert.equal(deadlineKey('Réponse à la mise en demeure', '2026-11-03'), deadlineKey('reponse a la mise en demeure', '2026-11-03'));
  assert.equal(deadlineKey('Échéance', '2026-11-03'), '2026-11-03:echeance');
  assert.equal(safeFileName('Résumé IA r1 (final).pdf'), 'Resume_IA_r1_final_.pdf');
});

test('lecture simple (modèle rapide) : texte court ou PDF ≤ 2 pages ≤ 300 Ko, jamais une image', () => {
  assert.equal(isSimpleRead('text', null, 20_000), true);
  assert.equal(isSimpleRead('pdf', 2, 300_000), true);
  assert.equal(isSimpleRead('pdf', 3, 50_000), false, 'trop de pages');
  assert.equal(isSimpleRead('pdf', 1, 300_001), false, 'trop lourd (numérisation probable)');
  assert.equal(isSimpleRead('image', 1, 10_000), false);
  assert.equal(isSimpleRead('unsupported', null, 10), false);
});

test('erreur du fournisseur : 400 jamais rejouée ; 429 et 5xx rejouées avec attente progressive et essais bornés', () => {
  // Requête refusée : la rejouer ne changerait rien (contexte dépassé, PDF invalide, requête trop lourde).
  for (const status of [400, 413, 422]) assert.deepEqual(failurePlan(status, 1), { action: 'fail' });
  // Passager : 15 s, 30 s, 1 min, 2 min, 4 min, puis échec définitif au dernier essai.
  const waits = [1, 2, 3, 4, 5].map((n) => failurePlan(429, n));
  assert.deepEqual(waits, [15_000, 30_000, 60_000, 120_000, 240_000].map((delayMs) => ({ action: 'retry', delayMs })));
  assert.deepEqual(failurePlan(429, PROVIDER_MAX_ATTEMPTS), { action: 'fail' });
  for (const status of [408, 409, 500, 503, 529]) assert.equal(failurePlan(status, 1).action, 'retry');
  // Le délai demandé par le fournisseur est respecté s'il est plus long, sans jamais dépasser 10 minutes.
  assert.deepEqual(failurePlan(429, 1, 40_000), { action: 'retry', delayMs: 40_000 });
  assert.deepEqual(failurePlan(429, 3, 5_000), { action: 'retry', delayMs: 60_000 });
  assert.deepEqual(failurePlan(529, 1, 3_600_000), { action: 'retry', delayMs: 600_000 });
  // Hors fournisseur, ou configuration (clé, droits, modèle) : règle générale de la file, inchangée.
  for (const status of [undefined, 401, 403, 404]) assert.deepEqual(failurePlan(status, 1), { action: 'default' });
});

test('en-tête retry-after : secondes lues, valeur absente ou illisible ignorée', () => {
  assert.equal(parseRetryAfterMs('12'), 12_000);
  assert.equal(parseRetryAfterMs('0.5'), 500);
  assert.equal(parseRetryAfterMs(null), null);
  assert.equal(parseRetryAfterMs(''), null);
  assert.equal(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT'), null);
  assert.equal(parseRetryAfterMs('-3'), null);
});
