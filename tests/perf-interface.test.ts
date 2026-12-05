// Lot interface (portage de perf/analyse-v1 sur la base de production) : pause juste et formulée une seule fois,
// prochaine échéance réelle, urgences jamais « moins pressantes », chronologie par paliers, allers-retours regroupés.
// Sans objet sur cette base (absents de main) : ligne d'état de la page (etatDossier), relance signalée (repriseReelle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ATTENTION_FIELDS, buildAttention, type AttentionItem } from '../supabase/functions/_shared/attention.ts';
import type { AnalysisData, CoverageInfo } from '../supabase/functions/_shared/analysis-model.ts';
import { PAUSE_LIMITE, decomptePieces, empreinteSynthese, garder, piecesEnPause, prochaineEcheance, relireSynthese } from '../src/lib/suivi-analyse.ts';
import { AttentionBox } from '../src/components/dossier/AttentionBox.tsx';
import { demoAnalysis, DEMO_PIECES } from '../src/demo/fixture.ts';

const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8');
const vide = (): AnalysisData => ({ summary_short: 's', summary_long: 'l', parties: [], facts: [], deadlines: [], contradictions: [], missing_items: [], attention_points: [], next_actions: [], reminder_drafts: [], events: [] });
const partielle: CoverageInfo = { total: 190, extracted: 111, unsupported: 0, failed: 0, pending: 79, complete: false };

test('UI-01 : pièces en pause → « Lecture suspendue », jamais « la lecture se poursuit »', () => {
  const pause = buildAttention({ analysis: vide(), coverage: partielle, today: '2026-12-01', paused: 'limite' });
  const point = pause.items.find((i) => i.category === 'analyse_partielle');
  // Aucune promesse de lecture automatique : la reprise dépend d'une migration et de pg_cron appliqués à part.
  assert.equal(point?.action, 'Lecture suspendue : vos pièces sont conservées.');
  // Essai gratuit : jamais renouvelé, la reprise quotidienne l'exclut — aucune lecture automatique promise.
  const essai = buildAttention({ analysis: vide(), coverage: partielle, today: '2026-12-01', paused: 'essai' });
  assert.equal(essai.items.find((i) => i.category === 'analyse_partielle')?.action, 'Lecture suspendue : vos pièces sont conservées.');
  const normal = buildAttention({ analysis: vide(), coverage: partielle, today: '2026-12-01' });
  assert.equal(normal.items[0].action, 'Aucune action de votre part : la lecture se poursuit.', 'sans pause : texte inchangé');
  // La pause du panneau d'analyse parvient à la boîte d'attention.
  assert.match(lire('../src/components/dossier/DossierAttention.tsx'), /paused,\s*\}\)/);
});

test('PERF-DB-02 : les seuls champs lus par la boîte d’attention suffisent à un résultat identique', () => {
  const a = demoAnalysis();
  const names = Object.fromEntries(DEMO_PIECES.map((p) => [p.id, p.file_name]));
  const cov: CoverageInfo = { total: 11, extracted: 9, unsupported: 1, failed: 0, pending: 1, complete: false };
  const reduite = Object.fromEntries(ATTENTION_FIELDS.map((k) => [k, a[k]])) as unknown as AnalysisData;
  const args = { coverage: cov, today: '2026-11-06', documentNames: names };
  assert.deepEqual(buildAttention({ analysis: reduite, ...args }), buildAttention({ analysis: a, ...args }));
  assert.ok(ATTENTION_FIELDS.includes('summary_short'), 'summary_short décide de l’affichage');
  const conteneur = lire('../src/components/dossier/DossierAttention.tsx');
  assert.doesNotMatch(conteneur, /select\("revision,created_at,coverage,data"\)/, 'plus de JSON complet');
  assert.match(conteneur, /ATTENTION_FIELDS/);
});

test('F2 / UI-02 : pause = dernière lecture de la pièce refusée pour limite, pièce par pièce', () => {
  const j = (document_id: string, status: string, last_error: string | null = null, kind = 'extract') => ({ kind, document_id, status, last_error });
  // Travaux triés du plus récent au plus ancien (ordre du select).
  assert.equal(piecesEnPause([j('P2', 'done'), j('P1', 'failed', 'BUDGET: pages épuisées')]), 1, 'une autre pièce lue ne lève pas la pause');
  assert.equal(piecesEnPause([j('P1', 'done'), j('P1', 'failed', 'BUDGET: pages épuisées')]), 0, 'la pièce relue lève sa pause');
  assert.equal(piecesEnPause([j('P1', 'failed', 'BUDGET: x'), j('P1', 'done'), j('P2', 'failed', 'BUDGET: x'), j('P3', 'failed', 'OCR: illisible')]), 2);
  assert.equal(piecesEnPause([j('', 'failed', 'BUDGET: x', 'consolidate'), j('P1', 'failed', 'BUDGET: x', 'render')]), 0, 'lectures seulement');
  assert.equal(piecesEnPause([]), 0);
  // Pièce à la corbeille : la reprise l'ignore, sa pause ne compte plus.
  assert.equal(piecesEnPause([j('P1', 'failed', 'BUDGET: x')], new Set<string>()), 0, 'pièce absente des pièces en ligne');
  assert.equal(piecesEnPause([j('P1', 'failed', 'BUDGET: x'), j('P2', 'failed', 'BUDGET: x')], new Set(['P2'])), 1);
  // Motif d'essai distingué de la limite mensuelle.
  const essai = [j('P1', 'failed', 'BUDGET: essai gratuit (pages) — traitement suspendu'), j('P2', 'failed', 'BUDGET: pages épuisées')];
  assert.equal(piecesEnPause(essai, undefined, 'BUDGET: essai'), 1);
  assert.equal(piecesEnPause(essai), 2);
  const panneau = lire('../src/components/dossier/AiPanel.tsx');
  assert.match(panneau, /piecesEnPause\(jobs, enLigne\)/);
  assert.match(panneau, /piecesEnPause\(jobs, enLigne, "BUDGET: essai"\)/);
  // Synthèse : refus non suivi d'une synthèse aboutie (et non plus « un refus quelconque dans l'historique »).
  assert.match(panneau, /const synthesePausee = budgetAt !== "" && budgetAt > latest\(\(j\) => j\.kind === "consolidate" && j\.status === "done"\);/);
  assert.match(panneau, /const budgetPaused = synthesePausee \|\| piecesEnPause\(jobs, enLigne\) > 0;/);
  assert.doesNotMatch(panneau, /const budgetPaused = jobs\.some\(/);
});

test('UI-03 : une seule formulation de pause, avec le décompte lues / déposées', () => {
  assert.equal(PAUSE_LIMITE, 'Analyse en pause : la limite prévue est atteinte.');
  assert.equal(decomptePieces(111, 190), '111 / 190 pièces lues');
  assert.equal(decomptePieces(1, 1), '1 / 1 pièce lue');
  assert.equal(decomptePieces(9, 4), '4 / 4 pièces lues');
  assert.equal(decomptePieces(0, 0), null);
  const panneau = lire('../src/components/dossier/AiPanel.tsx');
  assert.match(panneau, /PAUSE_LIMITE/);
  assert.doesNotMatch(panneau, /plafond mensuel atteint/);
});

test('UI-04 : prochaine échéance = première non faite à venir, sinon la plus ancienne en retard, dite dépassée', () => {
  const d = (due_date: string, done = false) => ({ due_date, done, title: due_date });
  assert.deepEqual(prochaineEcheance([d('2026-11-01'), d('2026-12-20')], '2026-12-01'), { echeance: d('2026-12-20'), depassee: false });
  assert.deepEqual(prochaineEcheance([d('2026-12-01'), d('2026-11-01')], '2026-12-01'), { echeance: d('2026-12-01'), depassee: false }, 'le jour même est à venir');
  assert.deepEqual(prochaineEcheance([d('2026-11-20'), d('2026-11-01'), d('2026-10-01', true)], '2026-12-01'), { echeance: d('2026-11-01'), depassee: true });
  assert.equal(prochaineEcheance([d('2027-01-01', true)], '2026-12-01'), null);
  assert.equal(prochaineEcheance([], '2026-12-01'), null);
  const page = lire('../src/pages/DossierDetail.tsx');
  assert.match(page, /k: next\?\.depassee \? "Échéance dépassée" : "Prochaine échéance"/);
});

test('UI-06 : un point urgent n’est jamais rangé sous « moins pressants »', () => {
  const urgent = (n: number): AttentionItem => ({ id: `u${n}`, level: 'urgent', category: 'echeance_depassee', nature: 'documented', title: `Urgent ${n}`, source: 's', evidence: [], consequence: 'c', action: 'a' });
  const html = (items: AttentionItem[]) => renderToStaticMarkup(createElement(AttentionBox, { attention: { items, more: [], total: items.length } }));
  const cinq = html([1, 2, 3, 4, 5].map(urgent));
  assert.doesNotMatch(cinq, /moins pressant/);
  assert.match(cinq, /2 autres points/);
  const calme = html([urgent(1), ...[2, 3, 4].map((n) => ({ ...urgent(n), level: 'a_confirmer' as const }))]);
  assert.match(calme, /1 autre point, moins pressant/);
});

test('UI-08 : chronologie complète par paliers de 50, palier remis à 50 au changement de filtre ou de recherche', () => {
  const chrono = lire('../src/components/dossier/ChronologyEditor.tsx');
  assert.match(chrono, /const list = full \? shown\.slice\(0, limit\) : essential;/);
  assert.match(chrono, /Afficher \$\{Math\.min\(PALIER, shown\.length - limit\)\} de plus/);
  assert.equal(chrono.match(/setLimit\(PALIER\)/g)?.length, 2, 'filtre et recherche');
});

test('UI-12 : le quota dit « questions à l’assistant » ; « à venir » calculé à la date du jour', () => {
  const panneau = lire('../src/components/dossier/AiPanel.tsx');
  assert.doesNotMatch(panneau, / · actions : /);
  assert.match(panneau, / · questions à l’assistant : /);
  assert.match(panneau, /today=\{/, 'AnalysisView calcule « à venir » à la date du jour');
});

test('PERF-DB-01 : aucune interrogation onglet caché, relance au retour ; RPC de compte dans le même Promise.all', () => {
  const panneau = lire('../src/components/dossier/AiPanel.tsx');
  assert.match(panneau, /visibilitychange/);
  assert.match(panneau, /if \(hidden\) return;\s*if \(!hasOpen\) return;\s*const id = setInterval\(\(\) => void load\(\), POLL_MS\);\s*return \(\) => clearInterval\(id\);\s*\}, \[hidden, hasOpen, load\]\);/);
  assert.match(panneau, /if \(wasHidden\.current && !hidden && hasOpen\) void load\(\);/);
  assert.equal(panneau.match(/setInterval\(/g)?.length, 1, 'une seule interrogation périodique');
  const load = panneau.slice(panneau.indexOf('const load = useCallback'), panneau.indexOf('}, [dossierId, isAdmin]);'));
  const tous = load.slice(load.indexOf('await Promise.all(['));
  assert.match(tous.slice(0, tous.indexOf(']);')), /rpc\("my_ai_account"\)[\s\S]*rpc\("get_my_ai_quota"\)/);
  assert.equal(load.match(/await supabase\.rpc\(/g), null, 'plus aucun RPC attendu en série');
  assert.match(panneau, /select\("id,kind,status,last_error,updated_at,document_id"\)/);
});

test('PERF-DB-03, F5, UI-01 : page dossier — sondes et lectures regroupées, ai_key lue, pause transmise', () => {
  const page = lire('../src/pages/DossierDetail.tsx');
  assert.doesNotMatch(page, /await Promise\.all\(\[hasDossierTrash\(\), hasQuotaEngine\(\)\]\)/);
  assert.match(page, /hasEvents\(\),\s*hasDossierTrash\(\),\s*hasQuotaEngine\(\),\s*\]\)/);
  assert.match(page, /\.maybeSingle\(\),\s*supabase\.rpc\("is_admin"\),\s*\]\)/);
  // ai_key n'existe qu'avec la migration IA : lue seulement si la sonde hasAiDocMeta (même migration) l'a trouvée.
  assert.doesNotMatch(page, /select\("id,title,description,due_date,due_time,priority,done,ai_key"\)/);
  assert.match(page, /select\(`id,title,description,due_date,due_time,priority,done\$\{aiMeta \? ",ai_key" : ""\}`\)/);
  assert.match(page, /reloadDeadlines\(row\.id, \(v\) => active && setDeadlines\(v\), aiMeta\)/, 'premier chargement : sonde fraîche, pas l’état initial');
  assert.match(page, /pieceIds=\{pieces\.map\(\(d\) => d\.id\)\}/);
  assert.match(page, /paused=\{aiProgress\.paused\}/);
  assert.match(page, /prochaineEcheance\(deadlines, /);
});

test('PERF-UI-01 : interrogation sans nouveauté → état conservé à l’identique (aucun redessin), synthèse non relue', () => {
  const jobs = [{ id: 'c', kind: 'consolidate', status: 'queued', updated_at: 't1' }, { id: 'x', kind: 'extract', status: 'running', updated_at: 't1' }];
  assert.equal(garder(structuredClone(jobs))(jobs), jobs, 'réponse identique : même référence, React ne redessine pas');
  const change = [{ ...jobs[0], status: 'running' }, jobs[1]];
  assert.equal(garder(change)(jobs), change, 'réponse différente : nouvel état');
  assert.equal(garder(null)(null), null);

  const entete = { revision: 2, created_at: '2026-12-01T10:00:00Z', cost_cents: 61, coverage: { total: 190, extracted: 40, pending: 150 } };
  const e0 = empreinteSynthese(entete, jobs);
  // Lectures de pièces et remise en file de la synthèse (horodatage seul) : la synthèse n'a pas changé.
  assert.equal(empreinteSynthese(entete, [{ ...jobs[0], updated_at: 't2' }, { ...jobs[1], status: 'done', updated_at: 't2' }]), e0);
  assert.equal(empreinteSynthese(entete, [{ ...jobs[0], status: 'running', updated_at: 't2' }, jobs[1]]), e0, 'synthèse en cours : rien d’écrit encore');
  assert.equal(empreinteSynthese(entete, [...jobs, { id: 'r', kind: 'render', status: 'queued', updated_at: 't2' }]), e0, 'travail seulement mis en file');
  assert.equal(relireSynthese(true, e0, e0), false, 'traitement en cours, rien de nouveau : contenu non relu');
  // Tout ce qui accompagne une écriture de la synthèse change l'empreinte.
  assert.notEqual(empreinteSynthese({ ...entete, revision: 3 }, jobs), e0);
  assert.notEqual(empreinteSynthese({ ...entete, coverage: { ...entete.coverage, extracted: 41 } }, jobs), e0);
  assert.notEqual(empreinteSynthese(entete, [{ ...jobs[0], status: 'done', updated_at: 't2' }, jobs[1]]), e0);
  assert.notEqual(empreinteSynthese(entete, [{ ...jobs[0], status: 'done', updated_at: 't3' }, jobs[1]]), empreinteSynthese(entete, [{ ...jobs[0], status: 'done', updated_at: 't2' }, jobs[1]]));
  assert.notEqual(empreinteSynthese(entete, [...jobs, { id: 'r', kind: 'render', status: 'failed', updated_at: 't2' }]), e0);
  assert.notEqual(empreinteSynthese(null, jobs), e0);
  assert.equal(relireSynthese(true, 'b', e0), true, 'empreinte différente : contenu relu');
  assert.equal(relireSynthese(false, e0, e0), true, 'fin du traitement : contenu toujours relu');
  assert.equal(relireSynthese(true, e0, undefined), true);

  const panneau = lire('../src/components/dossier/AiPanel.tsx');
  assert.match(panneau, /select\(leger \? "revision,created_at,cost_cents,coverage" : "revision,created_at,cost_cents,coverage,data"\)/);
  assert.match(panneau, /select\("data"\)\.eq\("dossier_id", dossierId\)\.eq\("revision", entete\.revision\)/);
  assert.match(panneau, /const leger = suivi\.current\?\.dossier === dossierId && suivi\.current\.enCours;/, 'premier chargement et dossier au repos : lecture complète en un seul aller-retour');
  for (const etat of ['Settings', 'Extractions', 'Jobs', 'Analysis', 'Overrides', 'Account', 'Quota']) assert.match(panneau, new RegExp(`set${etat}\\(garder[(<]`), etat);
});
