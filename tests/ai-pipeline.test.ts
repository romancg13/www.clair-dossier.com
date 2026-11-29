import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildIcs,
  checkEvidence,
  collectEvidence,
  coverage,
  deadlineKey,
  detectInputKind,
  estimateCostCents,
  estimateTokens,
  failurePlan,
  isSimpleRead,
  mergePartialSyntheses,
  parseRetryAfterMs,
  planSynthesis,
  PROVIDER_MAX_ATTEMPTS,
  safeFileName,
  storagePathSafe,
  synthesisFits,
  synthesisThreshold,
  SYNTHESIS_MAX_BATCHES,
  SYNTHESIS_MAX_INPUT_TOKENS,
  SYNTHESIS_PROMPT_TOKENS,
  toCsv,
  unusableOutcome,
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

test('coût : tarif par modèle, 0 pour un modèle inconnu', () => {
  assert.equal(estimateCostCents('claude-opus-5-5', 1_000_000, 0, 1), 400);
  assert.equal(estimateCostCents('claude-opus-5-5', 0, 100_000, 1), 200);
  assert.equal(estimateCostCents('modele-inconnu', 1_000_000, 1_000_000), 0);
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
  // Hors fournisseur : règle générale de la file, inchangée.
  assert.deepEqual(failurePlan(undefined, 1), { action: 'default' });
  // Compte du fournisseur (clé, droits, modèle) : attente sans essai consommé — détail dans ai-provider-hold.test.ts.
  for (const status of [401, 403, 404]) assert.equal(failurePlan(status, 1).action, 'hold');
});

test('en-tête retry-after : secondes lues, valeur absente ou illisible ignorée', () => {
  assert.equal(parseRetryAfterMs('12'), 12_000);
  assert.equal(parseRetryAfterMs('0.5'), 500);
  assert.equal(parseRetryAfterMs(null), null);
  assert.equal(parseRetryAfterMs(''), null);
  assert.equal(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT'), null);
  assert.equal(parseRetryAfterMs('-3'), null);
});

/* ── Synthèse des dossiers très volumineux ──────────────────────────────── */

const piece = (i: number, chars = 300) => ({ document_id: `doc-${i}`, summary: 'x'.repeat(chars) });

test('estimation de taille : prudente (3 caractères par jeton, arrondie au-dessus), marge des consignes comptée', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('abc'), 1);
  assert.equal(estimateTokens('abcd'), 2);
  assert.equal(estimateTokens('x'.repeat(3_000)), 1_000);
  assert.equal(synthesisFits('x'.repeat(3_000), 1_000 + SYNTHESIS_PROMPT_TOKENS), true);
  assert.equal(synthesisFits('x'.repeat(3_001), 1_000 + SYNTHESIS_PROMPT_TOKENS), false);
  assert.equal(SYNTHESIS_MAX_INPUT_TOKENS, 350_000);
  // Le réglage serveur ne peut qu'abaisser le seuil ; absent, illisible ou hors bornes : seuil sûr.
  assert.equal(synthesisThreshold(undefined), 350_000);
  assert.equal(synthesisThreshold('6000'), 6_000);
  for (const bad of ['', '0', '100', '3999', '350001', '2000000', '-5', '6e3', 'abc']) assert.equal(synthesisThreshold(bad), 350_000, bad);
});

test('plan de synthèse : sous le seuil, un seul appel (comportement d’origine)', () => {
  const corpus = Array.from({ length: 190 }, (_, i) => piece(i, 3_000)); // ≈ 190 pièces de 1 000 jetons
  assert.deepEqual(planSynthesis(corpus), { mode: 'single' });
  assert.deepEqual(planSynthesis([]), { mode: 'single' });
});

test('plan de synthèse : au-dessus du seuil, lots déterministes et sans perte', () => {
  const corpus = Array.from({ length: 24 }, (_, i) => piece(i, 200 + (i % 7) * 150));
  const max = SYNTHESIS_PROMPT_TOKENS + 1_000;
  const plan = planSynthesis(corpus, max);
  assert.equal(plan.mode, 'batches');
  if (plan.mode !== 'batches') return;
  assert.ok(plan.batches.length > 2 && plan.batches.length <= SYNTHESIS_MAX_BATCHES);
  // Chaque pièce dans exactement un lot, dans l'ordre d'origine.
  assert.deepEqual(plan.batches.flat(), corpus);
  // Aucun lot ne dépasse le seuil, consignes comprises.
  for (const batch of plan.batches) assert.ok(synthesisFits(JSON.stringify(batch), max), 'lot sous le seuil');
  // Même corpus, mêmes lots.
  assert.deepEqual(planSynthesis(corpus, max), plan);
  // Une pièce ajoutée en fin de dossier ne modifie que le dernier lot : les précédents restent acquis.
  const more = planSynthesis([...corpus, piece(24)], max);
  assert.equal(more.mode, 'batches');
  if (more.mode !== 'batches') return;
  assert.deepEqual(more.batches.slice(0, plan.batches.length - 1), plan.batches.slice(0, -1));
  assert.deepEqual(more.batches.flat(), [...corpus, piece(24)]);
});

test('plan de synthèse : limite infranchissable décidée avant tout appel', () => {
  const max = SYNTHESIS_PROMPT_TOKENS + 1_000;
  const one = planSynthesis([piece(1), piece(2, 4_000)], max);
  assert.equal(one.mode, 'too_large');
  assert.match(one.mode === 'too_large' ? one.reason : '', /une pièce est à elle seule trop longue/);
  const many = planSynthesis(Array.from({ length: 400 }, (_, i) => piece(i, 2_400)), max);
  assert.equal(many.mode, 'too_large');
  assert.match(many.mode === 'too_large' ? many.reason : '', new RegExp(`${SYNTHESIS_MAX_BATCHES} au plus`));
});

test('réunion des synthèses partielles : rien de perdu, ordre des lots conservé, doublons exacts retirés', () => {
  const ref = (id: string) => ({ document_id: id, page: 1, quote: 'extrait' });
  const a = { summary_short: 'Lot A', facts: [{ text: 'f1', evidence: [ref('d1')] }, { text: 'f2', evidence: [] }], attention_points: ['p1'], deadlines: [] };
  const b = { summary_short: 'Lot B', facts: [{ text: 'f2', evidence: [] }, { text: 'f3', evidence: [ref('d9')] }], attention_points: ['p1', 'p2'], deadlines: [{ title: 'recours', date: '2026-12-01' }] };
  const merged = mergePartialSyntheses([a, b]);
  assert.deepEqual(merged.summary_short, ['Lot A', 'Lot B']);
  assert.deepEqual(merged.facts, [a.facts[0], a.facts[1], b.facts[1]]);
  assert.deepEqual(merged.attention_points, ['p1', 'p2']);
  assert.deepEqual(merged.deadlines, b.deadlines);
  // Chaque élément de chaque lot se retrouve dans la réunion, références intactes.
  for (const part of [a, b]) for (const fact of part.facts) assert.ok(merged.facts.some((f) => JSON.stringify(f) === JSON.stringify(fact)));
  // Les lots d'origine ne sont pas modifiés.
  assert.equal(a.facts.length, 2);
  assert.deepEqual(mergePartialSyntheses([]), {});
});

test('ai-worker : réservation avant la recherche de lecture identique et avant tout appel ; synthèse mesurée avant l’appel', () => {
  const src = readFileSync(new URL('../supabase/functions/ai-worker/index.ts', import.meta.url), 'utf8');
  const at = (needle: string) => {
    const i = src.indexOf(needle);
    assert.ok(i >= 0, `introuvable : ${needle}`);
    return i;
  };
  assert.ok(at("db.rpc('ai_reading_claim'") < at(".eq('content_sha256', sha)"), 'réservation avant la recherche');
  assert.ok(at('if (holder && holder !== doc.id) return requeue(job, TWIN_WAIT_MS);') < at('await documentContent(bytes'), 'attente avant toute conversion ou appel');
  // Réservation rendue quelle que soit l'issue de la lecture.
  assert.match(src, /finally \{[^}]*if \(holder === doc\.id\) await db\.from\('ai_reading_claims'\)\.delete\(\)/);
  // Synthèse : taille estimée avant l'appel ; limite infranchissable = échec définitif, aucun nouvel essai payant.
  assert.ok(at('planSynthesis(corpus, SYNTHESIS_MAX_TOKENS)') < at('await synthesize(request.system, request.content)'));
  assert.match(src, /if \(plan\.mode === 'too_large'\) return failNow\(job, /);
  // Un lot payé est enregistré avant que le travail ne soit remis en file.
  assert.ok(at(".from('ai_synthesis_parts').insert(") < at('await requeue(job, 0); // lot acquis'));
});

test('chemin de stockage : jamais de téléchargement (clé de service) hors de l’espace du titulaire ou hors du stockage', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  const D = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  for (const ok of [`${U}/${D}/1764412345678-Contrat_de_bail.v2-final.pdf`, `${U}/${D}/mail-1764412345678-piece.pdf`, `${U}/ancien.pdf`]) {
    assert.equal(storagePathSafe(ok, U), true, ok);
  }
  const hostiles = [
    `${U}/${D}/../../../../../../rest/v1/profiles?select=*`, `${U}/../../../../../auth/v1/admin/users?per_page=1000`,
    `${U}/${D}/../../autre-compte/${D}/piece.pdf`, `${U}/${D}/%2e%2e/%2e%2e/x.pdf`, `${U}/${D}/x.pdf?download=1`, `${U}/${D}/x.pdf#y`,
    `${U}/${D}\\..\\x.pdf`, `${U}//x.pdf`, `${U}/${D}/..`, `${U}/./x.pdf`, `${U}/${D}/a b.pdf`, `${U}/${D}/.\t./x.pdf`, `${U}/${D}/x.pdf\n`,
    `${U}/`, U, '', `autre/${D}/x.pdf`, `ai-review/${U}/${D}/x.pdf`, `/${U}/x.pdf`,
  ];
  for (const path of hostiles) assert.equal(storagePathSafe(path, U), false, JSON.stringify(path));
  for (const path of [null, undefined, 42, {}]) assert.equal(storagePathSafe(path, U), false);
  // Le worker ne télécharge jamais un chemin non contrôlé.
  const src = readFileSync(new URL('../supabase/functions/ai-worker/index.ts', import.meta.url), 'utf8');
  const garde = src.indexOf('if (!storagePathSafe(doc.file_path, doc.user_id)) return unsupported(');
  assert.ok(garde >= 0 && garde < src.indexOf('db.storage.from(BUCKET).download(doc.file_path)'));
});

test('appel payé inexploitable : dépense inscrite, refus et sortie coupée jamais rejoués', () => {
  assert.deepEqual(unusableOutcome('refusal', 'cyber'), { retry: false, error: 'refus du modèle : cyber' });
  assert.deepEqual(unusableOutcome('refusal'), { retry: false, error: 'refus du modèle : inconnu' });
  assert.equal(unusableOutcome('max_tokens').retry, false);
  assert.deepEqual(unusableOutcome('end_turn'), { retry: true, error: 'sortie du modèle non conforme au schéma' });
  const src = readFileSync(new URL('../supabase/functions/ai-worker/index.ts', import.meta.url), 'utf8');
  // messages.parse lève sur une sortie coupée : l'usage facturé serait perdu. Seul l'appel brut est permis.
  assert.doesNotMatch(src, /anthropic\.messages\.parse\(/);
  assert.equal(src.split('anthropic.messages.create(').length, 2, 'un seul point d’appel au modèle');
  // La dépense est inscrite AVANT de décider de la suite, et dans chaque cas où aucune ligne de résultat n'est écrite.
  assert.match(src, /async function unusable\([^)]*\): Promise<void> \{\s*await charge\(job, kind, res\);/);
  assert.match(src, /if \(!out\) return unusable\(job, 'lecture', res\);/);
  assert.match(src, /if \(!out\) \{ await unusable\(job, 'synthese', res\); return null; \}/);
  assert.match(src, /if \(!out\) return unusable\(job, 'synthese', res\);/);
  assert.equal(src.split("await charge(job, 'synthese', res);").length, 3, 'lot et synthèse payés mais non enregistrés');
  assert.match(src, /if \(saved\.error\) \{\s*await charge\(job, 'lecture', res\);/);
  assert.match(src, /db\.rpc\('ai_usage_charge'/);
  // Lecture payée d'une pièce d'abord reprise : la marque de reprise est effacée (sinon le registre l'ignore).
  assert.match(src, /\{ content_sha256: sha, reused_from: null \}/);
  // Ordre des pièces stable (l'empreinte d'un lot en dépend).
  assert.match(src, /\.order\('created_at'\)\.order\('id'\)/);
});
