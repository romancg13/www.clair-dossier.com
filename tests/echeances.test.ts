// Chaîne des échéances (echeances.ts) et computation des délais (delais.ts) : fonctions pures, sans modèle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineKey } from '../supabase/functions/_shared/ai-pipeline.ts';
import type { AnalysisDeadline, DeadlineRow, ExtractedDate } from '../supabase/functions/_shared/analysis-model.ts';
import { computeDeadline, easter, holidays } from '../supabase/functions/_shared/delais.ts';
import { buildAttention } from '../supabase/functions/_shared/attention.ts';
import { aiDeadlineRows, carryAliases, deadlinesFromExtractions, isDoneUnderAlias, isFrozen, mergeDeadlines, planDeadlineRows, projectDeadlineRows, verifyComputed } from '../supabase/functions/_shared/echeances.ts';

const civ = (start_date: string, amount: number, unit: 'jour' | 'mois' | 'an', extra = {}) => computeDeadline({ start_date, amount, unit, regime: 'procedure_civile', ...extra });

test('délais CPC 641-642 : jour de départ non compté, même quantième, report au premier jour ouvrable', () => {
  assert.equal(easter(2026).toISOString().slice(0, 10), '2026-04-05');
  assert.equal(easter(2027).toISOString().slice(0, 10), '2027-03-28');
  assert.ok(holidays(2026).has('2026-05-14'), 'Ascension 2026');
  assert.ok(holidays(2026).has('2026-05-25'), 'lundi de Pentecôte 2026');
  // 15 jours après le 10/12 = 25/12 (férié), puis samedi, dimanche → lundi 28.
  assert.equal(civ('2026-12-10', 15, 'jour').date, '2026-12-28');
  // 1 mois après le 31/01 : pas de 31/02 → 28/02/2027, un dimanche → lundi 01/03.
  assert.equal(civ('2027-01-31', 1, 'mois').date, '2027-03-01');
  // Jour ouvrable : aucun report.
  assert.equal(civ('2026-03-02', 10, 'jour').date, '2026-03-12');
  assert.equal(civ('2026-03-02', 1, 'an').date, '2027-03-02');
});

test('délais : Alsace-Moselle (vendredi saint) ; allongements de distance signalés, jamais ajoutés (siège inconnu)', () => {
  assert.equal(civ('2027-03-11', 15, 'jour').date, '2027-03-26');
  assert.equal(civ('2027-03-11', 15, 'jour', { alsace_moselle: true }).date, '2027-03-30');
  // 1 mois après le 15/01/2026 = dimanche 15/02 → lundi 16/02 ; la date la plus prudente, à confirmer.
  const etranger = civ('2026-01-15', 1, 'mois', { acte: 'appel', residence: 'etranger' });
  assert.equal(etranger.date, '2026-02-16');
  assert.equal(etranger.certain, false);
  assert.match(etranger.steps.join(' '), /643 ou 644 selon le siège.*non ajouté/);
  assert.equal(civ('2026-01-15', 1, 'mois', { acte: 'appel', residence: 'metropole' }).certain, true);
  // Résidence inconnue pour un acte concerné : date donnée mais à confirmer.
  assert.equal(civ('2026-01-15', 1, 'mois', { acte: 'appel' }).certain, false);
});

test('délais : jamais de date sans données valides ; hors procédure civile, toujours à confirmer', () => {
  assert.equal(computeDeadline({ start_date: 'bientôt', amount: 15, unit: 'jour', regime: 'procedure_civile' }).date, null);
  assert.equal(computeDeadline({ start_date: '2026-02-30', amount: 15, unit: 'jour', regime: 'procedure_civile' }).date, null, '30 février refusé');
  assert.equal(computeDeadline({ start_date: '2026-04-31', amount: 1, unit: 'mois', regime: 'contractuel' }).date, null);
  // Partie hors métropole sans acte identifié : allongement non écarté → à confirmer.
  assert.equal(civ('2026-12-10', 15, 'jour', { acte: null, residence: 'etranger' }).certain, false);
  assert.equal(computeDeadline({ start_date: '2026-03-01', amount: 0, unit: 'jour', regime: 'procedure_civile' }).date, null);
  const contrat = computeDeadline({ start_date: '2026-03-01', amount: 30, unit: 'jour', regime: 'contractuel' });
  assert.equal(contrat.date, '2026-03-31');
  assert.equal(contrat.certain, false);
  assert.match(contrat.steps.join(' '), /contrat/);
});

const date = (d: Partial<ExtractedDate> & { date: string; label: string }): ExtractedDate =>
  ({ precision: 'day', kind: 'deadline', evidence: [{ page: 2, quote: `extrait ${d.label}` }], ...d });
const names = new Map([['A', 'Assignation.pdf'], ['B', 'Copie assignation.pdf'], ['C', 'Facture.pdf']]);
/** « pièce|date » de toutes les dates lues (argument `written` de la production). */
const readingDates = (xs: { document_id: string; data: { dates: ExtractedDate[] } }[]) => new Set(xs.flatMap((x) => x.data.dates.map((d) => `${x.document_id}|${d.date}`)));

test('dérivation : chaque date « échéance » d’une pièce devient une échéance sourcée (pièce + page), sans invention', () => {
  const out = deadlinesFromExtractions([
    { document_id: 'A', data: { dates: [
      date({ date: '2027-02-10', label: 'Audience de plaidoirie', nature: 'audience' }),
      date({ date: '2026-11-02', label: 'Date de l’assignation', kind: 'document_date', nature: 'date_document' }),
      date({ date: '2026-10-01', label: 'Mise en demeure restée sans effet', nature: 'evenement_passe' }), // contradictoire : écartée
      date({ date: '2027-03', label: 'Conclusions en réplique', precision: 'month', nature: 'delai_procedural' }),
      date({ date: '2027-01-20', label: 'Rendez-vous proposé avec l’expert', nature: 'date_proposee' }),
    ] } },
    // Copie de la même pièce : même échéance, sources réunies, aucune double ligne.
    { document_id: 'B', data: { dates: [date({ date: '2027-02-10', label: 'Audience de plaidoirie', nature: 'audience' })] } },
    { document_id: 'C', data: { dates: [date({ date: '2027-01-15', label: 'Paiement de la facture', nature: null })] } },
    { document_id: 'D', data: null },
  ], names);
  assert.deepEqual(out.map((d) => [d.title, d.date, d.kind, d.priority]), [
    ['Audience de plaidoirie', '2027-02-10', 'mentioned', 'haute'],
    ['Conclusions en réplique', null, 'mentioned', 'haute'],
    ['Rendez-vous proposé avec l’expert', '2027-01-20', 'hypothesis', 'normale'],
    ['Paiement de la facture', '2027-01-15', 'mentioned', 'normale'],
  ]);
  assert.deepEqual(out[0].evidence.map((e) => e.document_id), ['A', 'B']);
  assert.match(out[0].basis, /Audience — écrite dans « Assignation\.pdf », p\. 2/);
  assert.match(out[1].basis, /date incomplète : 2027-03/);
  // Date impossible lue dans une pièce : gardée sans date (jamais enregistrée, elle ferait échouer tout l'enregistrement).
  const [faux] = deadlinesFromExtractions([{ document_id: 'A', data: { dates: [date({ date: '2027-02-30', label: 'Relance' })] } }], names);
  assert.equal(faux.date, null);
  assert.equal(aiDeadlineRows([faux, d({ title: 'Impossible', date: '2027-02-30' })]).length, 0);
});

const ev = (document_id: string) => [{ document_id, page: 1, quote: 'q' }];
const d = (x: Partial<AnalysisDeadline> & { title: string }): AnalysisDeadline =>
  ({ date: '2027-02-10', kind: 'mentioned', basis: 'b', priority: 'normale', evidence: ev('A'), ...x });

test('fusion avec la synthèse : doublon absorbé (ancienne clé gardée en alias), calcul refait par les règles, hypothèse sinon', () => {
  const pieces = [d({ title: 'Audience de plaidoirie' })];
  const model = [
    d({ title: 'Audience devant le tribunal judiciaire', priority: 'haute' }), // même date, même pièce : doublon
    d({ title: 'Remise de pièces', date: '2027-01-05', evidence: ev('C') }), // relevée par le seul modèle : gardée
    d({ title: 'Délai d’appel', kind: 'computed', date: '2099-01-01', computation: { start_date: '2026-12-10', amount: 15, unit: 'jour', regime: 'procedure_civile', acte: null, residence: null } }),
    d({ title: 'Prescription', kind: 'computed', date: '2031-01-01', computation: null }),
  ];
  const out = mergeDeadlines(model, pieces);
  assert.equal(out.length, 4);
  const audience = out.find((x) => x.title === 'Audience de plaidoirie')!;
  assert.deepEqual(audience.aliases, [deadlineKey('Audience devant le tribunal judiciaire', '2027-02-10')]);
  assert.equal(audience.priority, 'haute');
  const appel = out.find((x) => x.title === 'Délai d’appel')!;
  assert.equal(appel.date, '2026-12-28', 'date du modèle remplacée par le calcul');
  assert.match(appel.basis, /CPC 641.*à confirmer par un professionnel/);
  assert.equal(appel.unverified, true, 'durée et départ viennent de l’analyse : jamais présentée comme vérifiée');
  assert.equal(out.find((x) => x.title === 'Prescription')!.kind, 'hypothesis');
  // Idempotent : refaire la fusion depuis les échéances du modèle donne le même résultat (mise à niveau sans appel).
  assert.deepEqual(mergeDeadlines(model, pieces), out);
  assert.equal(verifyComputed(model[0]), model[0], 'une échéance mentionnée n’est pas touchée');
});

test('fusion : deux échéances du même jour dans une pièce ne sont jamais confondues (page exigée, candidat unique)', () => {
  const page = (n: number) => [{ document_id: 'A', page: n, quote: 'q' }];
  const pieces = [d({ title: 'Dépôt des conclusions', evidence: page(1) }), d({ title: 'Audience de plaidoirie', evidence: page(2) })];
  const out = mergeDeadlines([d({ title: 'Audience', evidence: page(2) })], pieces);
  assert.equal(out.find((x) => x.title === 'Dépôt des conclusions')!.aliases, undefined);
  assert.deepEqual(out.find((x) => x.title === 'Audience de plaidoirie')!.aliases, [deadlineKey('Audience', '2027-02-10')]);
  // Deux candidats sur la même page : aucune absorption (doublon visible plutôt qu'alias sur la mauvaise échéance).
  const ambigu = mergeDeadlines([d({ title: 'Audience', evidence: page(1) })], [d({ title: 'X', evidence: page(1) }), d({ title: 'Y', evidence: page(1) })]);
  assert.equal(ambigu.length, 3);
  // Même libellé que l'échéance de la pièce : rattachée à elle par la clé, aucune clé posée en alias d'une autre.
  const meme = mergeDeadlines([d({ title: 'Audience de plaidoirie', evidence: page(2) })], pieces);
  assert.ok(meme.every((x) => !x.aliases), 'aucun alias');
  assert.equal(meme.length, 2);
});

test('lecture ancienne : une « échéance » antérieure à la date de sa propre pièce est un fait passé, pas une échéance', () => {
  const out = deadlinesFromExtractions([{ document_id: 'C', data: { dates: [
    date({ date: '2025-03-01', label: 'Date de la relance', kind: 'document_date' }),
    date({ date: '2024-10-01', label: 'Échéance de la facture initiale' }),
    date({ date: '2025-03-31', label: 'Régler avant le' }),
  ] } }], names);
  assert.deepEqual(out.map((x) => x.title), ['Régler avant le']);
});

test('révision suivante : alias repris par clé, même si la nouvelle synthèse omet ou reformule l’échéance', () => {
  const pieces = [d({ title: 'Réponse attendue avant le', date: '2027-01-15' })];
  // Révision antérieure à la chaîne : échéances du modèle seules (sans model_deadlines).
  const ancienne = { deadlines: [d({ title: 'Date limite de réponse', date: '2027-01-15' })] };
  const [x] = carryAliases(mergeDeadlines([], pieces), ancienne, pieces);
  assert.deepEqual(x.aliases, [deadlineKey('Date limite de réponse', '2027-01-15')]);
  // Révision récente : ses alias sont repris tels quels.
  const [y] = carryAliases(mergeDeadlines([d({ title: 'Répondre à la mise en demeure', date: '2027-01-15', evidence: ev('Z') })], pieces), { deadlines: [x], model_deadlines: [] }, pieces);
  assert.deepEqual(y.aliases, [deadlineKey('Date limite de réponse', '2027-01-15')]);
});

test('points d’attention : une ligne cochée faite sous l’ancienne clé (alias) reste rattachée', () => {
  const analysis = { summary_short: 's', summary_long: 'l', parties: [], facts: [], contradictions: [], missing_items: [], attention_points: [], next_actions: [], reminder_drafts: [], events: [],
    deadlines: [d({ title: 'Audience de plaidoirie', date: '2027-01-15', aliases: [deadlineKey('Audience', '2027-01-15')] })] };
  const cov = { total: 1, extracted: 1, unsupported: 0, failed: 0, pending: 0, complete: true };
  const r = buildAttention({ analysis, coverage: cov, today: '2027-02-01', deadlines: [{ ai_key: deadlineKey('Audience', '2027-01-15'), title: 'Audience', due_date: '2027-01-15', priority: 'normale', done: true }] });
  assert.ok(![...r.items, ...r.more].some((i) => /Audience/.test(i.title)), 'échéance faite : aucun point « dépassée »');
});

test('enregistrement : une échéance supprimée ou retouchée sous une ancienne clé n’est jamais recréée', () => {
  const merged = mergeDeadlines([d({ title: 'Audience devant le tribunal judiciaire' })], [d({ title: 'Audience de plaidoirie' })]);
  const [row] = aiDeadlineRows(merged);
  assert.equal(row.ai_key, deadlineKey('Audience de plaidoirie', '2027-02-10'));
  assert.equal(isFrozen(row, new Set([deadlineKey('Audience devant le tribunal judiciaire', '2027-02-10')])), true);
  assert.equal(isFrozen(row, new Set(['2027-02-10:autre'])), false);
  assert.equal(aiDeadlineRows([d({ title: 'Sans date', date: null }), d({ title: 'Mois', date: '2027-03' })]).length, 0);
});

test('relecture manuelle : les livrables en attente montrent les échéances de la révision, corrections et suppressions respectées', () => {
  const row = (x: Partial<DeadlineRow> & { ai_key: string | null; title: string }): DeadlineRow =>
    ({ due_date: '2027-01-01', due_time: null, priority: 'normale', done: false, user_edited: false, description: null, ...x });
  const existing = [
    row({ ai_key: null, title: 'Saisie à la main' }),
    row({ ai_key: '2026-12-01:perimee', title: 'Périmée' }),
    row({ ai_key: deadlineKey('Paiement', '2027-01-15'), title: 'Paiement', done: true, due_time: '10:00' }),
    row({ ai_key: deadlineKey('Ancien libellé', '2027-02-10'), title: 'Corrigée par le client', user_edited: true }),
  ];
  const analysis = [
    d({ title: 'Audience', aliases: [deadlineKey('Ancien libellé', '2027-02-10')] }),
    d({ title: 'Paiement', date: '2027-01-15' }),
    d({ title: 'Expertise', date: '2027-04-01' }),
    d({ title: 'Écartée', date: '2027-05-01' }),
  ];
  const out = projectDeadlineRows(existing, [deadlineKey('Écartée', '2027-05-01')], analysis);
  assert.deepEqual(out.map((r) => r.title).sort(), ['Corrigée par le client', 'Expertise', 'Paiement', 'Saisie à la main']);
  const paiement = out.find((r) => r.title === 'Paiement')!;
  assert.equal(paiement.done, true);
  assert.equal(paiement.due_time, '10:00');
});

test('corpus fictif de 28 échéances réparties sur 12 pièces (dont 4 copies) : rappel 28/28, aucune date inventée, aucun doublon', () => {
  const natures = ['audience', 'delai_procedural', 'echeance_paiement', 'date_contractuelle', 'rendez_vous', 'delai_administratif', 'autre'] as const;
  const attendu = Array.from({ length: 28 }, (_, i) => ({
    doc: `P${i % 8}`, date: `2027-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + i).padStart(2, '0')}`, label: `Échéance n° ${i + 1}`, nature: natures[i % natures.length],
  }));
  const bruit = (doc: string) => [
    date({ date: '2026-06-01', label: `Date de ${doc}`, kind: 'document_date', nature: 'date_document' }),
    date({ date: '2026-05-01', label: `Fait relaté dans ${doc}`, kind: 'event_date', nature: 'evenement_passe' }),
  ];
  const extraction = (doc: string) => ({ document_id: doc, data: { dates: [...bruit(doc), ...attendu.filter((a) => a.doc === doc).map((a) => date(a))] } });
  const pieces = Array.from({ length: 8 }, (_, i) => extraction(`P${i}`));
  const copies = [0, 1, 2, 3].map((i) => ({ ...extraction(`P${i}`), document_id: `copie-P${i}` }));
  const out = deadlinesFromExtractions([...pieces, ...copies, { document_id: 'vide', data: { dates: [] } }], new Map());
  assert.equal(out.length, 28);
  const keys = new Set(out.map((x) => deadlineKey(x.title, x.date!)));
  assert.equal(keys.size, 28, 'aucun doublon');
  for (const a of attendu) {
    const found = out.find((x) => x.title === a.label);
    assert.ok(found, `manquante : ${a.label}`);
    assert.equal(found.date, a.date, 'date reprise telle quelle');
    assert.ok(found.evidence.every((e) => e.page === 2 && e.document_id.endsWith(a.doc)), 'source et page');
  }
  assert.ok(out.every((x) => attendu.some((a) => a.date === x.date)), 'aucune date hors corpus');
});

test('copies identiques lues séparément, libellés reformulés : une seule échéance (alias), sans confusion entre deux dates du même jour', () => {
  const r001 = (label: string, autre?: string) => ({ dates: [
    date({ date: '2026-02-01', label, nature: 'echeance_paiement' }),
    ...(autre ? [date({ date: '2026-02-01', label: autre, nature: 'audience' })] : []),
  ] });
  // Cas du banc réel : relance R-001 et sa copie, lues en parallèle, libellés différents.
  const out = deadlinesFromExtractions([
    { document_id: 'R', sha: 'h1', data: r001('Règlement de la facture F-001 (lettre de relance n° R-001)') },
    { document_id: 'R-copie', sha: 'h1', data: r001('Règlement de la facture F-001 (relance n° R-001)') },
  ], new Map());
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].evidence.map((e) => e.document_id).sort(), ['R', 'R-copie']);
  assert.deepEqual(out[0].aliases, [deadlineKey('Règlement de la facture F-001 (relance n° R-001)', '2026-02-01')]);
  assert.equal(aiDeadlineRows(out).length, 1);
  // Deux échéances du même jour dans l'original : la copie reformulée ne peut être rattachée sûrement → visible, pas d'alias erroné.
  const ambigu = deadlinesFromExtractions([
    { document_id: 'R', sha: 'h1', data: r001('Règlement F-001', 'Audience') },
    { document_id: 'R-copie', sha: 'h1', data: r001('Paiement F-001', 'Audience au tribunal') },
  ], new Map());
  assert.equal(ambigu.length, 4);
  assert.ok(ambigu.every((d) => !d.aliases));
  // Pièces différentes (empreintes différentes) : jamais fusionnées sur la seule date.
  const distinctes = deadlinesFromExtractions([
    { document_id: 'F-010', sha: 'h2', data: r001('Échéance F-010') },
    { document_id: 'F-020', sha: 'h3', data: r001('Échéance F-020') },
  ], new Map());
  assert.equal(distinctes.length, 2);
});

test('copie relue avec une échéance de plus le même jour : rien n’est perdu, aucun alias erroné', () => {
  const out = deadlinesFromExtractions([
    { document_id: 'R', sha: 'h1', data: { dates: [date({ date: '2026-02-01', label: 'Paiement F-001', nature: 'echeance_paiement' })] } },
    { document_id: 'C', sha: 'h1', data: { dates: [
      date({ date: '2026-02-01', label: 'Paiement F-001 relance', nature: 'echeance_paiement' }),
      date({ date: '2026-02-01', label: 'Audience tribunal', nature: 'audience' }),
    ] } },
  ], new Map());
  // Rattachement ambigu côté copie (deux dates ce jour-là) : les deux restent visibles, la première copie intacte.
  assert.deepEqual(out.map((d) => d.title).sort(), ['Audience tribunal', 'Paiement F-001', 'Paiement F-001 relance']);
  assert.ok(out.every((d) => !d.aliases));
});

test('fusion de deux échéances identiques : les alias des deux côtés sont gardés', () => {
  const out = deadlinesFromExtractions([
    { document_id: 'B', sha: 'h2', data: { dates: [date({ date: '2026-02-01', label: 'Paiement F-001', nature: 'echeance_paiement' })] } },
    { document_id: 'R', sha: 'h1', data: { dates: [date({ date: '2026-02-01', label: 'Paiement F-001', nature: 'echeance_paiement' })] } },
    { document_id: 'C', sha: 'h1', data: { dates: [date({ date: '2026-02-01', label: 'Paiement F-001 relance', nature: 'echeance_paiement' })] } },
  ], new Map());
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].aliases, [deadlineKey('Paiement F-001 relance', '2026-02-01')]);
  assert.ok(isFrozen(aiDeadlineRows(out)[0], new Set([deadlineKey('Paiement F-001 relance', '2026-02-01')])));
});

test('première copie supprimée : l’échéance change de clé mais reste supprimée, ou cochée, sous l’ancienne', () => {
  const R = { document_id: 'R', sha: 'h1', data: { dates: [date({ date: '2026-02-01', label: 'Paiement F-001', nature: 'echeance_paiement' })] } };
  const C = { document_id: 'C', sha: 'h1', data: { dates: [date({ date: '2026-02-01', label: 'Paiement F-001 relance', nature: 'echeance_paiement' })] } };
  const X = deadlineKey('Paiement F-001', '2026-02-01');
  const rev1 = deadlinesFromExtractions([R, C], new Map());
  const piecesRev2 = deadlinesFromExtractions([C], new Map()); // R supprimée : C devient la première copie
  const rev2 = carryAliases(mergeDeadlines([], piecesRev2), { deadlines: rev1, model_deadlines: [] }, piecesRev2);
  assert.equal(rev2.length, 1);
  assert.ok(rev2[0].aliases?.includes(X), 'ancienne clé gardée en alias');
  const [row] = aiDeadlineRows(rev2);
  assert.ok(isFrozen(row, new Set([X])), 'supprimée sous X : jamais recréée sous la nouvelle clé');
  assert.ok(isDoneUnderAlias(row, new Set([X])), 'cochée faite sous X : pas de seconde ligne ouverte');
  const existing: DeadlineRow[] = [{ ai_key: X, title: 'Paiement F-001', due_date: '2026-02-01', due_time: null, priority: 'normale', done: true, user_edited: false, description: null }];
  const projected = projectDeadlineRows(existing, [], rev2);
  assert.deepEqual(projected.map((r) => [r.ai_key, r.done]), [[X, true]]);
});

test('lignes : même clé tronquée → une ligne, alias réunis (gel respecté), autre libellé gardé en description', () => {
  const long = 'Date limite de paiement du solde du marché de travaux de rénovation';
  const deleted = deadlineKey('Paiement de la facture', '2027-02-15');
  const rows = aiDeadlineRows([
    { title: `${long} lot 1 plomberie`, date: '2027-02-15', kind: 'mentioned', basis: 'b', priority: 'normale', nature: 'echeance_paiement', evidence: [], aliases: [deleted] },
    { title: `${long} lot 2 électricité`, date: '2027-02-15', kind: 'mentioned', basis: 'b', priority: 'haute', nature: 'echeance_paiement', evidence: [] },
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].aliases, [deleted]);
  assert.ok(isFrozen(rows[0], new Set([deleted])), 'la seconde entrée n’efface pas l’alias gelé de la première');
  assert.match(rows[0].description, /Également : .*lot 2 électricité/);
  assert.equal(rows[0].priority, 'haute');
});

test('lignes : jamais de date inventée par le modèle ; date proposée lue dans une pièce, calcul vérifié : oui', () => {
  const base = { basis: 'b', priority: 'normale' as const, evidence: [] };
  const rows = aiDeadlineRows([
    { ...base, title: 'Délai d’appel probable', date: '2027-01-20', kind: 'hypothesis' },
    ...mergeDeadlines([{ ...base, title: 'Délai d’appel', date: '2027-01-20', kind: 'computed', computation: null }], []),
    { ...base, title: 'Rendez-vous proposé', date: '2027-01-21', kind: 'hypothesis', nature: 'date_proposee' },
    ...mergeDeadlines([{ ...base, title: 'Appel', date: '2026-12-01', kind: 'computed', computation: { start_date: '2026-12-10', amount: 15, unit: 'jour', regime: 'procedure_civile', acte: null, residence: 'metropole' } }], []),
  ]);
  assert.deepEqual(rows.map((r) => [r.title, r.due_date]), [['Rendez-vous proposé', '2027-01-21'], ['Appel', '2026-12-28']]);
});

test('même libellé, même date dans deux pièces différentes : une échéance qui nomme chaque pièce source', () => {
  const p = (doc: string) => ({ document_id: doc, sha: doc, data: { dates: [date({ date: '2027-01-31', label: 'Date limite de paiement', nature: 'echeance_paiement' })] } });
  const [d, ...rest] = deadlinesFromExtractions([p('A'), p('B')], new Map([['A', 'Facture A.pdf'], ['B', 'Facture B.pdf']]));
  assert.equal(rest.length, 0);
  assert.match(d.basis, /« Facture A\.pdf ».*aussi dans « Facture B\.pdf », p\. 2/);
});

test('deux factures du même jour, libellé générique du modèle : supprimer ou cocher l’une ne gèle jamais l’autre', () => {
  const ev = (doc: string) => [{ document_id: doc, page: 1, quote: 'q' }];
  const piece = (doc: string, title: string) => ({ title, date: '2027-01-15', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, nature: 'echeance_paiement' as const, evidence: ev(doc) });
  const modele = (doc: string) => ({ title: 'Date limite de paiement', date: '2027-01-15', kind: 'mentioned' as const, basis: 'm', priority: 'normale' as const, evidence: ev(doc) });
  const K12 = deadlineKey('Paiement facture n°12', '2027-01-15'), K13 = deadlineKey('Paiement facture n°13', '2027-01-15');
  const written = new Set(['d12|2027-01-15', 'd13|2027-01-15']);
  // Révision N : facture 12 seule, absorbe le libellé générique du modèle.
  const p1 = [piece('d12', 'Paiement facture n°12')];
  const rev1 = mergeDeadlines([modele('d12')], p1, written);
  // Révision N+1 : facture 13 ajoutée, même jour, même libellé générique du modèle.
  const p2 = [...p1, piece('d13', 'Paiement facture n°13')];
  const rev2 = carryAliases(mergeDeadlines([modele('d12'), modele('d13')], p2, written), { deadlines: rev1, model_deadlines: [] }, p2);
  const rows = aiDeadlineRows(rev2);
  assert.deepEqual(rows.map((r) => r.ai_key).sort(), [K12, K13].sort());
  const r13 = rows.find((r) => r.ai_key === K13)!;
  assert.equal(isFrozen(r13, new Set([K12])), false, 'facture 12 supprimée : la 13 reste');
  assert.equal(isDoneUnderAlias(r13, new Set([K12])), false, 'facture 12 cochée : la 13 reste');
  // Variante : la lecture de la facture 13 porte elle-même le libellé générique (sa clé = l'ancien alias de la 12).
  const p3 = [...p1, piece('d13', 'Date limite de paiement')];
  const rev3 = carryAliases(mergeDeadlines([modele('d12')], p3, written), { deadlines: rev1, model_deadlines: [] }, p3);
  const g = aiDeadlineRows(rev3).find((r) => r.ai_key === deadlineKey('Date limite de paiement', '2027-01-15'))!;
  assert.ok(g, 'la facture 13 a sa ligne');
  assert.equal(isFrozen(g, new Set([K12])), false);
  assert.ok(aiDeadlineRows(rev3).every((r) => !r.aliases.includes(r.ai_key)) && !aiDeadlineRows(rev3).find((r) => r.ai_key === K12)!.aliases.includes(g.ai_key), 'jamais la clé propre d’une autre échéance en alias');
});

test('date « mentionnée » par le modèle absente de la lecture de la pièce, ou sans source : hypothèse, jamais une ligne', () => {
  const written = new Set(['A|2027-03-05']);
  const out = mergeDeadlines([
    { title: 'Paiement de la facture', date: '2027-03-15', kind: 'mentioned', basis: 'm', priority: 'normale', evidence: [{ document_id: 'A', page: 1, quote: 'q' }] },
    { title: 'Paiement du solde', date: '2027-01-10', kind: 'mentioned', basis: 'm', priority: 'normale', evidence: [] },
    { title: 'Relance', date: '2027-03-05', kind: 'mentioned', basis: 'm', priority: 'normale', evidence: [{ document_id: 'A', page: 9, quote: 'q' }] },
  ], [], written);
  assert.deepEqual(out.map((d) => [d.title, d.kind]), [['Paiement de la facture', 'hypothesis'], ['Paiement du solde', 'hypothesis'], ['Relance', 'mentioned']]);
  assert.deepEqual(aiDeadlineRows(out).map((r) => r.title), ['Relance']);
});

test('pièce supprimée, nouvelle facture au libellé générique : elle n’hérite jamais de la clé de l’échéance disparue', () => {
  const ev = (doc: string) => [{ document_id: doc, page: 1, quote: 'q' }];
  const piece = (doc: string, title: string) => ({ title, date: '2027-01-15', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, nature: 'echeance_paiement' as const, evidence: ev(doc) });
  const modele = (doc: string) => ({ title: 'Date limite de paiement', date: '2027-01-15', kind: 'mentioned' as const, basis: 'm', priority: 'normale' as const, evidence: ev(doc) });
  const KA = deadlineKey('Paiement facture A', '2027-01-15'), G = deadlineKey('Date limite de paiement', '2027-01-15');
  const rev1 = mergeDeadlines([modele('A')], [piece('A', 'Paiement facture A')], new Set(['A|2027-01-15']));
  assert.ok(rev1[0].aliases?.includes(G), 'libellé générique en alias de la facture A');
  // Facture A supprimée (et son échéance écartée sous KA) ; facture B lue avec le libellé générique.
  const p2 = [piece('B', 'Date limite de paiement')];
  const [row] = aiDeadlineRows(carryAliases(mergeDeadlines([], p2), { deadlines: rev1, model_deadlines: [] }, p2));
  assert.equal(row.ai_key, G);
  assert.equal(isFrozen(row, new Set([KA])), false, 'la facture B garde sa ligne');
});

test('copies dont les extraits de preuve sont écartés à la vérification : la suppression reste respectée', () => {
  const copie = (doc: string, label: string) => ({ document_id: doc, sha: 'h1', data: { dates: [date({ date: '2027-01-15', label, nature: 'echeance_paiement' })] } });
  // pieceDeadlines (ai-worker) : extraits hors document (page imprimée > nombre de pages, citation vide) retirés.
  const strip = (ds: AnalysisDeadline[]) => ds.map((d) => ({ ...d, evidence: [], unverified: true }));
  const KA = deadlineKey('Paiement de la facture F-102', '2027-01-15');
  const rev1 = strip(deadlinesFromExtractions([copie('A', 'Paiement de la facture F-102'), copie('B', 'Règlement facture F-102')], new Map()));
  assert.equal(rev1.length, 1);
  // Échéance supprimée sous KA, puis copie A supprimée : B seule.
  const p2 = strip(deadlinesFromExtractions([copie('B', 'Règlement facture F-102')], new Map()));
  const [row] = aiDeadlineRows(carryAliases(mergeDeadlines([], p2), { deadlines: rev1, model_deadlines: [] }, p2));
  assert.ok(isFrozen(row, new Set([KA])), 'jamais recréée sous la clé de la copie restante');
});

test('délais calculés de même calcul mais d’obligations différentes : jamais de clé transmise de l’un à l’autre', () => {
  const c = (acte: string) => ({ start_date: '2026-12-10', amount: 1, unit: 'mois' as const, regime: 'procedure_civile' as const, acte, residence: 'metropole' });
  const calc = (title: string, acte: string) => ({ title, date: '2027-01-11', kind: 'computed' as const, basis: 'b', priority: 'haute' as const, evidence: [{ document_id: 'J', page: 1, quote: 'q' }], computation: c(acte) });
  const rev1 = mergeDeadlines([calc('Délai d’opposition', 'opposition')], []);
  const K1 = deadlineKey('Délai d’opposition', rev1[0].date!);
  // Opposition écartée (jugement contradictoire) ; la synthèse suivante donne le délai d'appel : il doit exister.
  const [row] = aiDeadlineRows(carryAliases(mergeDeadlines([calc('Délai d’appel', 'appel')], []), { deadlines: rev1, model_deadlines: rev1 }, []));
  assert.equal(isFrozen(row, new Set([K1])), false);
  assert.equal(isDoneUnderAlias(row, new Set([K1])), false);
});

test('ancien libellé du modèle repris en hypothèse : l’alias de l’échéance réelle est gardé', () => {
  const K_model = deadlineKey('Paiement facture 12', '2027-03-15');
  const piece = { title: 'Date limite de paiement de la facture n° 12', date: '2027-03-15', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, nature: 'echeance_paiement' as const, evidence: [{ document_id: 'F', page: 1, quote: 'q' }], documents: ['F'] };
  const prev = { model_deadlines: [], deadlines: [{ ...piece, aliases: [K_model] }] };
  // Le modèle reprend l'ancien libellé, extraits écartés à la vérification : hypothèse datée.
  const model = [{ title: 'Paiement facture 12', date: '2027-03-15', kind: 'mentioned' as const, basis: 'm', priority: 'normale' as const, evidence: [], unverified: true }];
  const [row] = aiDeadlineRows(carryAliases(mergeDeadlines(model, [piece], new Set(['F|2027-03-15'])), prev, [piece]));
  assert.ok(isDoneUnderAlias(row, new Set([K_model])), 'cochée sous l’ancienne clé : pas de jumelle ouverte');
  assert.ok(isFrozen(row, new Set([K_model])), 'écartée sous l’ancienne clé : jamais recréée');
});

test('lignes : coupe sans demi-caractère (emoji, chiffre mathématique), sinon Postgres refuse tout l’enregistrement', () => {
  const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  const [r] = aiDeadlineRows([{ title: `${'L'.repeat(199)}𝟏 échéance`, date: '2027-03-15', kind: 'mentioned', basis: `${'b'.repeat(996)}📎 x`, priority: 'normale', nature: 'audience', evidence: [] }]);
  assert.ok(!lone.test(r.title) && !lone.test(r.description));
  assert.ok(r.title.length <= 200 && r.description.length <= 1000);
});

test('pièce lue dont les extraits sont écartés : la mention du modèle s’y rattache (une ligne, ancienne clé gardée)', () => {
  const P = { title: 'Date limite de paiement F-9', date: '2027-03-15', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, nature: 'echeance_paiement' as const, evidence: [], unverified: true, documents: ['D'] };
  const out = mergeDeadlines([{ title: 'Régler la facture F-9', date: '2027-03-15', kind: 'mentioned', basis: 'm', priority: 'normale', evidence: [{ document_id: 'D', page: 1, quote: 'q' }] }], [P], new Set(['D|2027-03-15']));
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].aliases, [deadlineKey('Régler la facture F-9', '2027-03-15')]);
});

test('audience et paiement le même jour sur la même page : l’audience du modèle n’est jamais absorbée par le paiement', () => {
  const [P] = deadlinesFromExtractions([{ document_id: 'A', data: { dates: [
    date({ date: '2027-03-15', label: 'Paiement de la provision' }),
    date({ date: '2027-03-15', label: 'Audience', kind: 'event_date' }),
  ] } }], names);
  assert.deepEqual(P.sameDay, ['A|2']);
  const out = mergeDeadlines([{ title: 'Audience de plaidoirie', date: '2027-03-15', kind: 'mentioned', basis: 'm', priority: 'haute', evidence: [{ document_id: 'A', page: 2, quote: 'q' }] }], [P], new Set(['A|2027-03-15']));
  assert.equal(out.length, 2, 'deux lignes : audience et paiement');
  assert.ok(out.every((x) => !x.aliases));
});

test('décision d’écriture : jamais gelée par une ancienne clé tant qu’une de ses lignes vit ; ligne gardée jamais purgée', () => {
  const KA = '2027-03-15:echeance-de-paiement-de-la-facture-n-42', KB = '2027-03-15:regler-la-facture-42';
  const row = { ai_key: KA, aliases: [KB], title: 't', due_date: '2027-03-15', priority: 'normale' as const, description: 'd' };
  const live = (k: string) => ({ ai_key: k, user_edited: false, done: false });
  // Doublons visibles, la personne supprime KA et garde KB : KB reste (jamais purgée), KA n'est pas recréée.
  let p = planDeadlineRows([row], [live(KB)], [KA]);
  assert.deepEqual([p.write.length, p.inherited, p.keep.has(KB)], [0, [], true]);
  // Elle supprime KB et garde KA : KA reste écrite, jamais marquée écartée.
  p = planDeadlineRows([row], [live(KA)], [KB]);
  assert.deepEqual([p.write.map((r) => r.ai_key), p.inherited], [[KA], []]);
  // Supprimée sous l'ancienne clé, aucune ligne vivante : gelée et mémorisée sous la nouvelle clé.
  p = planDeadlineRows([row], [], [KB]);
  assert.deepEqual([p.write.length, p.inherited], [0, [KA]]);
  // Projection en relecture : même décision.
  const existing = [{ ai_key: KB, title: 'Régler la facture 42', due_date: '2027-03-15', due_time: null, priority: 'normale' as const, done: false, user_edited: false, description: null }];
  const projected = projectDeadlineRows(existing, [KA], [{ title: 'Échéance de paiement de la facture n° 42', date: '2027-03-15', kind: 'mentioned', basis: 'b', priority: 'normale', nature: 'echeance_paiement', evidence: [], aliases: [KB] }]);
  assert.deepEqual(projected.map((r) => r.ai_key), [KB]);
});

test('date répétée sur deux pages d’une pièce : ce n’est pas une autre date du jour, la mention du modèle est rapprochée', () => {
  const pieces = deadlinesFromExtractions([{ document_id: 'A', data: { dates: [
    date({ date: '2027-03-15', label: 'Audience devant le tribunal judiciaire', nature: 'audience', evidence: [{ page: 1, quote: 'en-tête' }] }),
    date({ date: '2027-03-15', label: 'Audience devant le tribunal judiciaire', nature: 'audience', evidence: [{ page: 3, quote: 'corps' }] }),
  ] } }], names);
  assert.equal(pieces.length, 1);
  const KM = deadlineKey('Audience', '2027-03-15');
  const out = mergeDeadlines([{ title: 'Audience', date: '2027-03-15', kind: 'mentioned', basis: 'b', priority: 'haute', evidence: [{ document_id: 'A', page: 3, quote: 'corps' }] }], pieces, new Set(['A|2027-03-15']));
  assert.equal(out.length, 1, 'une seule audience');
  assert.deepEqual(out[0].aliases, [KM]);
  // Ligne de production faite (donc corrigée) sous la clé du modèle : aucune jumelle ouverte.
  assert.deepEqual(planDeadlineRows(aiDeadlineRows(out), [{ ai_key: KM, user_edited: true, done: true }], []).write, []);
});

test('même échéance dans deux pièces, autre date du jour dans l’une : le résultat ne dépend pas de l’ordre des pièces', () => {
  const A = { document_id: 'A', data: { dates: [date({ date: '2027-03-15', label: 'Audience devant le tribunal', nature: 'audience', evidence: [{ page: 1, quote: 'a' }] })] } };
  const B = { document_id: 'B', data: { dates: [
    date({ date: '2027-03-15', label: 'Audience devant le tribunal', nature: 'audience', evidence: [{ page: 1, quote: 'b' }] }),
    date({ date: '2027-03-15', label: 'Paiement des frais de consignation', kind: 'event_date', evidence: [{ page: 4, quote: 'frais' }] }),
  ] } };
  const m = { title: 'Paiement des frais', date: '2027-03-15', kind: 'mentioned' as const, basis: 'm', priority: 'haute' as const, evidence: [{ document_id: 'B', page: 4, quote: 'frais' }] };
  for (const order of [[A, B], [B, A]]) {
    const out = mergeDeadlines([m], deadlinesFromExtractions(order, names), new Set(['A|2027-03-15', 'B|2027-03-15']));
    assert.deepEqual(out.map((x) => [x.title, x.aliases ?? []]), [['Audience devant le tribunal', []], ['Paiement des frais', []]], order[0].document_id);
  }
});

test('copie identique, libellé répété sur deux pages de la première : une seule échéance (clés distinctes comptées)', () => {
  const out = deadlinesFromExtractions([
    { document_id: 'A', sha: 'h1', data: { dates: [
      date({ date: '2027-01-15', label: 'Paiement de la facture F-102', evidence: [{ page: 1, quote: 'en-tête' }] }),
      date({ date: '2027-01-15', label: 'Paiement de la facture F-102', evidence: [{ page: 2, quote: 'corps' }] }),
    ] } },
    { document_id: 'B', sha: 'h1', data: { dates: [date({ date: '2027-01-15', label: 'Règlement facture F-102' })] } },
  ], names);
  assert.deepEqual(aiDeadlineRows(out).map((r) => [r.ai_key, r.aliases]), [[deadlineKey('Paiement de la facture F-102', '2027-01-15'), [deadlineKey('Règlement facture F-102', '2027-01-15')]]]);
});

test('héritage des clés : une hypothèse du modèle sous l’ancienne clé ne bloque pas la transmission à l’échéance lue', () => {
  const KA = deadlineKey('Paiement de la facture F-102', '2027-01-15'), KB = deadlineKey('Règlement facture F-102', '2027-01-15'), KC = '2027-01-15:reglement-f102';
  const prev = [{ title: 'Paiement de la facture F-102', date: '2027-01-15', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, nature: 'echeance_paiement' as const, evidence: [{ document_id: 'A', page: 1, quote: 'q' }], documents: ['A', 'B'], aliases: [KB, KC] }];
  const next = [
    { title: 'Règlement facture F-102', date: '2027-01-15', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, nature: 'echeance_paiement' as const, evidence: [{ document_id: 'B', page: 1, quote: 'q' }], documents: ['B'] },
    { title: 'Paiement de la facture F-102', date: '2027-01-15', kind: 'hypothesis' as const, basis: 'non retrouvée : à confirmer', priority: 'normale' as const, evidence: [] },
  ];
  const out = carryAliases(next, { deadlines: prev, model_deadlines: [] }, []);
  assert.deepEqual(out[0].aliases?.sort(), [KA, KC].sort(), 'la lecture hérite de toutes les clés, KC compris');
  const rows = aiDeadlineRows(out);
  assert.deepEqual(planDeadlineRows(rows, [], [KA]).write, [], 'supprimée sous KA : jamais recréée');
  assert.deepEqual(planDeadlineRows(rows, [{ ai_key: KA, user_edited: true, done: true }], []).write, [], 'faite sous KA : aucune jumelle ouverte');
});

test('copie identique qui répète son propre libellé sur deux pages : une seule échéance, l’ancienne clé gardée', () => {
  const out = deadlinesFromExtractions([
    { document_id: 'A', sha: 'h1', data: { dates: [date({ date: '2027-01-15', label: 'Paiement de la facture F-102' })] } },
    { document_id: 'B', sha: 'h1', data: { dates: [
      date({ date: '2027-01-15', label: 'Règlement facture F-102', evidence: [{ page: 1, quote: 'en-tête' }] }),
      date({ date: '2027-01-15', label: 'Règlement facture F-102', evidence: [{ page: 4, quote: 'corps' }] }),
    ] } },
  ], names);
  const KA = deadlineKey('Paiement de la facture F-102', '2027-01-15'), KB = deadlineKey('Règlement facture F-102', '2027-01-15');
  const rows = aiDeadlineRows(mergeDeadlines([], out));
  assert.deepEqual(rows.map((r) => [r.ai_key, r.aliases]), [[KA, [KB]]]);
  assert.deepEqual(planDeadlineRows(rows, [{ ai_key: KA, user_edited: true, done: true }], []).write, [], 'faite : aucune jumelle ouverte');
});

test('dates du modèle lues comme date de pièce : jamais renommées d’après la lecture, deux obligations restent deux lignes', () => {
  // Deux factures émises le même jour, « payables à réception » : chaque lecture n'y voit que la date de facture.
  const x = ['A', 'C'].map((id) => ({ document_id: id, data: { dates: [date({ date: '2027-01-15', label: 'Date de la facture', kind: 'document_date', nature: 'date_document' })] } }));
  const m = (n: number, doc: string, priority: 'haute' | 'normale') => ({ title: `Paiement de la facture n° ${n}`, date: '2027-01-15', kind: 'mentioned' as const, basis: `Facture ${n} payable à réception`, priority, evidence: [{ document_id: doc, page: 2, quote: 'q' }] });
  const rows = aiDeadlineRows(mergeDeadlines([m(12, 'A', 'normale'), m(13, 'C', 'haute')], deadlinesFromExtractions(x, names), readingDates(x)));
  assert.deepEqual(rows.map((r) => [r.ai_key, r.priority]), [[deadlineKey('Paiement de la facture n° 12', '2027-01-15'), 'normale'], [deadlineKey('Paiement de la facture n° 13', '2027-01-15'), 'haute']]);
  // Audience lue comme échéance dans la convocation, comme événement dans une lettre que le modèle cite ; puis le
  // jugement du même jour est ajouté : les clés ne changent pas (ni jumelle ouverte, ni ligne supprimée recréée).
  const A = { document_id: 'A', data: { dates: [date({ date: '2027-03-10', label: 'Audience', nature: 'audience' })] } };
  const C = { document_id: 'C', data: { dates: [date({ date: '2027-03-10', label: 'Audience', kind: 'event_date', nature: 'audience' })] } };
  const J = { document_id: 'B', data: { dates: [date({ date: '2027-03-10', label: 'Date du jugement', kind: 'document_date', nature: 'date_document' })] } };
  const plaid = { title: 'Audience de plaidoirie', date: '2027-03-10', kind: 'mentioned' as const, basis: 'b', priority: 'haute' as const, evidence: [{ document_id: 'C', page: 1, quote: 'q' }] };
  const revN = mergeDeadlines([plaid], deadlinesFromExtractions([A, C], names), readingDates([A, C]));
  const keysN = aiDeadlineRows(revN).map((r) => r.ai_key);
  const pieces = deadlinesFromExtractions([A, C, J], names);
  const next = carryAliases(mergeDeadlines([plaid], pieces, readingDates([A, C, J])), { deadlines: revN, model_deadlines: [plaid] }, pieces);
  assert.deepEqual(aiDeadlineRows(next).map((r) => r.ai_key), keysN, 'clés stables');
  for (const k of keysN) {
    assert.ok(!planDeadlineRows(aiDeadlineRows(next), [], [k]).write.includes(k), 'supprimée : jamais recréée');
    assert.ok(!planDeadlineRows(aiDeadlineRows(next), [{ ai_key: k, user_edited: true, done: true }], []).write.includes(k), 'faite : jamais rouverte');
  }
});

test('rapprochement d’une révision précédente gardé : un doute nouveau (autre page citée) ne refait pas une ligne à part', () => {
  const x = [{ document_id: 'A', data: { dates: [
    date({ date: '2027-03-10', label: 'Audience de plaidoirie', nature: 'audience', evidence: [{ page: 1, quote: 'p1' }] }),
    date({ date: '2027-03-10', label: 'Audience', kind: 'event_date', evidence: [{ page: 3, quote: 'p3' }] }),
  ] } }];
  const pieces = deadlinesFromExtractions(x, names);
  const written = readingDates(x);
  const m = (page: number) => ({ title: 'Audience au tribunal', date: '2027-03-10', kind: 'mentioned' as const, basis: 'b', priority: 'haute' as const, evidence: [{ document_id: 'A', page, quote: 'q' }] });
  const KP = deadlineKey('Audience de plaidoirie', '2027-03-10');
  const revN = mergeDeadlines([m(1)], pieces, written);
  assert.deepEqual(aiDeadlineRows(revN).map((r) => r.ai_key), [KP]);
  const next = carryAliases(mergeDeadlines([m(3)], pieces, written), { deadlines: revN, model_deadlines: [m(1)] }, pieces);
  const rows = aiDeadlineRows(next);
  assert.deepEqual(rows.map((r) => r.ai_key), [KP], 'une seule ligne');
  assert.deepEqual(planDeadlineRows(rows, [], [KP]).write, []);
  assert.deepEqual(planDeadlineRows(rows, [{ ai_key: KP, user_edited: true, done: true }], []).write, []);
});

test('rapprochement gardé : jamais une échéance d’une autre pièce absorbée sous un ancien libellé générique', () => {
  const A = { document_id: 'A', data: { dates: [date({ date: '2027-03-31', label: 'Échéance facture n° 12' })] } };
  const C = { document_id: 'C', data: { dates: [date({ date: '2027-03-31', label: 'Exigibilité facture n° 57', kind: 'event_date' })] } };
  const m = (title: string, doc: string) => ({ title, date: '2027-03-31', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, evidence: [{ document_id: doc, page: 2, quote: 'q' }] });
  const KA = deadlineKey('Échéance facture n° 12', '2027-03-31');
  const piecesN = deadlinesFromExtractions([A], names);
  const modelN = [m('Paiement de la facture', 'A')];
  const revN = mergeDeadlines(modelN, piecesN, readingDates([A]));
  assert.deepEqual(aiDeadlineRows(revN).map((r) => [r.ai_key, r.aliases]), [[KA, [deadlineKey('Paiement de la facture', '2027-03-31')]]]);
  const pieces = deadlinesFromExtractions([A, C], names);
  for (const model of [[m('Paiement de la facture n° 12', 'A'), m('Paiement de la facture', 'C')], [m('Paiement de la facture', 'C')]]) {
    const next = carryAliases(mergeDeadlines(model, pieces, readingDates([A, C])), { deadlines: revN, model_deadlines: modelN }, pieces);
    const rows = aiDeadlineRows(next);
    assert.equal(rows.length, 2, 'facture 57 gardée à part');
    const write = planDeadlineRows(rows, [{ ai_key: KA, user_edited: true, done: true }], []).write;
    assert.equal(write.length, 1, 'facture 12 faite : la facture 57 reste ouverte');
    assert.notEqual(write[0], KA);
  }
});

test('date lue sous deux libellés dans deux pièces : clé du modèle, stable quelle que soit la pièce citée', () => {
  const x = [
    { document_id: 'A', data: { dates: [date({ date: '2027-03-10', label: 'Audience du 10 mars 2027', kind: 'event_date', nature: 'audience' })] } },
    { document_id: 'C', data: { dates: [date({ date: '2027-03-10', label: 'Audience de plaidoirie fixée', kind: 'event_date', nature: 'audience' })] } },
  ];
  const pieces = deadlinesFromExtractions(x, names);
  const written = readingDates(x);
  const m = (doc: string) => ({ title: 'Audience de plaidoirie', date: '2027-03-10', kind: 'mentioned' as const, basis: 'b', priority: 'haute' as const, evidence: [{ document_id: doc, page: 2, quote: 'q' }] });
  const revN = mergeDeadlines([m('A')], pieces, written);
  const [KN] = aiDeadlineRows(revN).map((r) => r.ai_key);
  const next = carryAliases(mergeDeadlines([m('C')], pieces, written), { deadlines: revN, model_deadlines: [m('A')] }, pieces);
  assert.deepEqual(planDeadlineRows(aiDeadlineRows(next), [], [KN]).write, [], 'supprimée : jamais recréée');
  assert.deepEqual(planDeadlineRows(aiDeadlineRows(next), [{ ai_key: KN, user_edited: true, done: true }], []).write, [], 'faite : aucune jumelle ouverte');
});

test('délai calculé dont les règles déplacent la date : l’ancienne clé du modèle reste un alias (faite ou supprimée avant la mise à jour)', () => {
  const legacy = { title: 'Délai d’appel', date: '2027-03-06', kind: 'computed' as const, basis: 'b', priority: 'haute' as const, evidence: ev('A') };
  const K = deadlineKey(legacy.title, '2027-03-06');
  const v = verifyComputed({ ...legacy, computation: { start_date: '2027-02-06', amount: 1, unit: 'mois', regime: 'procedure_civile', acte: 'appel' } });
  assert.equal(v.date, '2027-03-08', 'samedi reporté au lundi (CPC 642)');
  assert.deepEqual(v.aliases, [K]);
  const rows = aiDeadlineRows([v]);
  assert.deepEqual(planDeadlineRows(rows, [{ ai_key: K, user_edited: true, done: true }], []).write, [], 'faite : aucune jumelle ouverte');
  assert.deepEqual(planDeadlineRows(rows, [], [K]).write, [], 'supprimée : jamais recréée');
  assert.equal(verifyComputed({ ...legacy, date: '2027-03-08', computation: { start_date: '2027-02-06', amount: 1, unit: 'mois', regime: 'procedure_civile', acte: 'appel' } }).aliases, undefined, 'même date : aucun alias');
});

test('facture « payable à réception » : la date de la facture du même jour n’empêche pas le rapprochement (une seule ligne)', () => {
  const x = [{ document_id: 'A', data: { dates: [
    date({ date: '2027-01-15', label: 'Date de la facture', kind: 'document_date', nature: 'date_document', evidence: [{ page: 1, quote: 'q1' }] }),
    date({ date: '2027-01-15', label: 'Paiement à réception', nature: 'echeance_paiement', evidence: [{ page: 1, quote: 'q2' }] }),
  ] } }];
  const m = { title: 'Paiement de la facture', date: '2027-01-15', kind: 'mentioned' as const, basis: 'b', priority: 'normale' as const, evidence: [{ document_id: 'A', page: 1, quote: 'q' }] };
  const rows = aiDeadlineRows(mergeDeadlines([m], deadlinesFromExtractions(x, names), readingDates(x)));
  assert.deepEqual(rows.map((r) => [r.ai_key, r.aliases]), [[deadlineKey('Paiement à réception', '2027-01-15'), [deadlineKey('Paiement de la facture', '2027-01-15')]]]);
  // Autre obligation que le paiement le jour de la pièce : la date de la pièce reste un doute, la mention reste à part.
  const y = [{ document_id: 'A', data: { dates: [
    date({ date: '2027-01-15', label: 'Date de la convocation', kind: 'document_date', nature: 'date_document', evidence: [{ page: 1, quote: 'q1' }] }),
    date({ date: '2027-01-15', label: 'Communication des pièces', nature: 'delai_procedural', evidence: [{ page: 1, quote: 'q2' }] }),
  ] } }];
  const r = { ...m, title: 'Réponse écrite à la convocation' };
  assert.equal(aiDeadlineRows(mergeDeadlines([r], deadlinesFromExtractions(y, names), readingDates(y))).length, 2);
});

test('purge : seules les lignes IA ni retouchées, ni faites, ni gardées ; calculée depuis les lignes lues (aucune liste dans l’URL)', () => {
  const rows = aiDeadlineRows([d({ title: 'Paiement', date: '2027-01-15' })]);
  const K = rows[0].ai_key;
  const plan = planDeadlineRows(rows, [
    { ai_key: K, user_edited: false, done: false },
    { ai_key: '2027-01-01:perimee', user_edited: false, done: false },
    { ai_key: '2027-01-02:faite', user_edited: false, done: true },
    { ai_key: '2027-01-03:retouchee', user_edited: true, done: false },
    { ai_key: null, user_edited: false, done: false },
  ], []);
  assert.deepEqual(plan.purge, ['2027-01-01:perimee']);
});

test('échéance de paiement lue comme « événement » par le modèle : sa nature en fait une échéance (rappel), jamais une date d’émission', () => {
  const x = [{ document_id: 'C', data: { dates: [
    date({ date: '2026-07-02', label: 'Émission de la facture n° F-2026-029', kind: 'document_date', nature: 'date_document' }),
    date({ date: '2026-08-02', label: 'Échéance de paiement de la facture n° F-2026-029', kind: 'event_date', nature: 'echeance_paiement' }),
    date({ date: '2026-07-20', label: 'Livraison du lot 29', kind: 'event_date', nature: 'evenement_passe' }),
    date({ date: '2027-03-10', label: 'Audience', kind: 'event_date', nature: 'audience' }),
  ] } }];
  assert.deepEqual(deadlinesFromExtractions(x, names).map((d) => [d.date, d.title]), [['2026-08-02', 'Échéance de paiement de la facture n° F-2026-029']]);
});
