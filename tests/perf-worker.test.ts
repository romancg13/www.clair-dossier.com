// Lot WORKER (audit perf/analyse-v1) : garde-fous du worker IA, lus dans le source comme les autres tests du worker
// (le module Deno ne se charge pas sous Node). Chaque test échoue si le correctif disparaît ou change d'ordre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../supabase/functions/ai-worker/index.ts', import.meta.url), 'utf8');
const at = (needle: string, from = 0) => {
  const i = src.indexOf(needle, from);
  assert.ok(i >= 0, `introuvable : ${needle}`);
  return i;
};
/** Corps d'une fonction du worker (jusqu'à la déclaration suivante de premier niveau). */
const body = (name: string) => {
  const start = at(`function ${name}(`);
  const next = src.slice(start + 1).search(/\n(async function|function|const|type|Deno\.serve)\b/);
  return src.slice(start, next < 0 ? undefined : start + 1 + next);
};

test('pipeline F1 : après une synthèse, une consolidation est remise en file si les pièces ont changé ou si des lectures restent ouvertes', () => {
  const f = body('followUp');
  assert.match(f, /loadPieces\(dossierId\)/);
  assert.match(f, /openReadings\(dossierId\)/);
  // Lectures ouvertes AU DÉPART (closes pendant l'appel) : relance aussi, sinon la synthèse anticipée reste partielle.
  assert.match(f, /function followUp\(dossierId: string, before: PieceRef\[\], openAtStart: number\)/);
  assert.match(f, /if \(openAtStart > 0 \|\| open > 0 \|\| after\.map\(\(p\) => p\.id\)\.join\(\) !== before\.map\(\(p\) => p\.id\)\.join\(\)\)/);
  assert.match(f, /db\.rpc\('ai_enqueue', \{ p_dossier: dossierId, p_kind: 'consolidate', p_document: null, p_delay: '90 seconds' \}\)/);
  const c = body('runConsolidate');
  // Travail clos AVANT la remise en file : sinon l'index des travaux ouverts ignore l'ajout.
  assert.match(c, /const done = async \(\) => \{ await finish\(job, true\); await followUp\(dossier\.id, live, open\); \};/);
  const vide = c.indexOf('if (usable.length === 0) {');
  assert.ok(vide > 0 && c.indexOf('return done();', vide) < c.indexOf('const names = new Map('), 'branche « aucune pièce exploitable »');
  assert.ok(c.lastIndexOf('return done();') > c.indexOf('await deliver('), 'synthèse publiée puis relance éventuelle');
  assert.doesNotMatch(c, /await finish\(job, true\);\n\}/, 'aucune fin de synthèse sans relance éventuelle');
});

test('premier résultat plus tôt : sans analyse, synthèse partielle dès 20 pièces lues ; ensuite on attend la fin des lectures', () => {
  assert.match(src, /const EARLY_SYNTHESIS_MIN_PIECES = 20;/);
  const c = body('runConsolidate');
  assert.match(c, /if \(open > 0 && latest\) return requeue\(job, 60_000\);/);
  // Dossier d'essai : jamais d'anticipation (la première analyse livrée clôt l'essai).
  assert.match(c, /if \(open > 0 && \(ready\.length < EARLY_SYNTHESIS_MIN_PIECES \|\| await trialDossier\(dossier\.id\)\)\) return requeue\(job, 60_000\);/);
  const t = body('trialDossier');
  assert.match(t, /\.from\('trial_slots'\)\.select\('id', \{ count: 'exact', head: true \}\)\.eq\('dossier_id', dossierId\)/);
  assert.match(t, /if \(error\) return error\.code !== 'PGRST205' && error\.code !== '42P01';/, 'erreur de lecture : prudence (attente)');
  assert.ok(c.indexOf('if (open > 0 && latest)') < c.indexOf('await loadPieces('), 'attente décidée avant tout chargement');
});

test('pipeline F5 / PERF-DB-05 : lectures ouvertes comptées d’abord, contenu des lectures chargé seulement pour synthétiser, processable en parallèle', () => {
  const c = body('runConsolidate');
  assert.doesNotMatch(src, /select\('document_id,status,pages,data'\)/);
  assert.ok(c.indexOf('openReadings(dossier.id)') < c.indexOf(".select('document_id,status,pages')"));
  const contenu = c.indexOf(".select('document_id,data').eq('dossier_id', dossier.id).eq('status', 'ok')");
  const garde = c.indexOf('if (open > 0 && (ready.length < EARLY_SYNTHESIS_MIN_PIECES');
  assert.ok(garde > 0 && garde < contenu, 'contenu chargé seulement pour synthétiser');
  assert.ok(contenu < c.indexOf('compact(byDoc.get(p.id)!'));
  assert.match(body('openReadings'), /select\('id', \{ count: 'exact', head: true \}\)\.eq\('dossier_id', dossierId\)\.eq\('kind', 'extract'\)\.in\('status', \['queued', 'running'\]\)/);
  const p = body('processable');
  assert.match(p, /await Promise\.all\(\[/);
  assert.ok(p.indexOf('if (!d || d.deleted_at) return null;') < p.indexOf('if (!s?.enabled_at) return null;'));
  assert.ok(p.indexOf('if (!s?.enabled_at) return null;') < p.indexOf('closed === true ? null : d'));
});

test('empreinte du corpus : calculée sur la requête FINALE avant l’appel, enregistrée, réutilisée sans nouvel appel', () => {
  const c = body('runConsolidate');
  assert.match(c, /sha256Hex\(new TextEncoder\(\)\.encode\(\[regles \? 'regles' : SYNTHESIS_MODEL_KEY, SCHEMA_VERSION, effort, request\.system, request\.content\]\.join\('\\n'\)\)\)/);
  assert.ok(c.indexOf('await largeSynthesisStep(') < c.indexOf('const corpusSha'), 'mode lots : empreinte de la requête finale');
  assert.ok(c.indexOf('const corpusSha') < c.indexOf('await synthesize(request.system, request.content)'));
  assert.ok(c.indexOf('const corpusSha') < c.indexOf('await synthesizeSouverain(job, request.system, request.content'));
  // Déjà publiée, approuvée ou en relecture : fin sans appel ; enregistrée mais non rendue : rendue telle quelle.
  assert.match(c, /const delivered = latest\.review_status !== 'pending' \|\| \(mode === 'manual' && await inReview\(dossier\.id, latest\.revision\)\);/);
  assert.match(c, /if \(delivered && prev\?\.pieces_sha256 === piecesSha\) return done\(\);/);
  assert.match(c, /latest\.review_status !== 'rejected'/);
  assert.match(c, /corpus_sha256: corpusSha/);
  // Règles décidées AVANT l'appel : empreinte enregistrée (reprise quotidienne sans republication) ;
  // repli survenu PENDANT l'appel : jamais enregistré.
  assert.match(c, /const reglesAvant = Boolean\(regles\);\n\s*const corpusSha =/);
  assert.match(c, /\.\.\.\(!regles \|\| reglesAvant \? \{ corpus_sha256: corpusSha \} : \{\}\)/);
  assert.ok(c.indexOf('const reglesAvant') < c.indexOf("regles ||= 'moteur auto-hébergé indisponible"), 'figé avant le repli');
});

test('fiabilité F3 : date du jour dans le CONTENU des lectures et des synthèses, hors de l’empreinte', () => {
  assert.match(src, /const dateDuJour = \(\) => `Date du jour : \$\{new Intl\.DateTimeFormat\('fr-CA', \{ timeZone: 'Europe\/Paris' \}\)\.format\(new Date\(\)\)\}\.`;/);
  assert.doesNotMatch(src.slice(at('const EXTRACT_SYSTEM'), at('const EXTRACT_SYSTEM') + 600), /dateDuJour/, 'jamais dans le prompt système');
  const d = body('documentContent');
  assert.equal(d.split('dateDuJour()').length, 4, 'PDF, image et texte');
  const c = body('runConsolidate');
  assert.ok(c.indexOf('const corpusSha') < c.indexOf('request = { ...request, content: `${dateDuJour()}'), 'date ajoutée après l’empreinte');
  assert.ok(c.indexOf('request = { ...request, content: `${dateDuJour()}') < c.indexOf('await synthesize(request.system, request.content)'));
  // Lots : la date est envoyée mais l'empreinte du lot ne la contient pas (un lot n'est jamais repayé pour un changement de jour).
  assert.match(body('largeSynthesisStep'), /`\$\{dateDuJour\(\)\}\\n\$\{next\.content\}`/);
});

test('PERF-DB-04 : quota de pages vérifié AVANT le téléchargement, après les refus de taille et de chemin', () => {
  const r = body('runExtract');
  const pre = r.indexOf("db.rpc('ai_quota_allows_pages', { p_user: doc.user_id, p_pages: 1 })");
  assert.ok(pre > r.indexOf('if (!storagePathSafe(doc.file_path, doc.user_id))'));
  assert.ok(pre < r.indexOf('.download(doc.file_path)'));
  assert.match(r, /if \(q1\.data === false\) return finish\(job, false, 'BUDGET: pages IA incluses dans l’offre épuisées pour ce mois — traitement suspendu, documents et résultats conservés'\);/);
  // Contrôle au nombre réel de pages conservé.
  assert.match(body('readPiece'), /db\.rpc\('ai_quota_allows_pages', \{ p_user: doc\.user_id, p_pages: prepared\.pages \?\? 1 \}\)/);
});

test('quotas F6 : une pièce déjà lue (même contenu, même schéma) n’est ni relue ni recomptée', () => {
  const r = body('readPiece');
  assert.doesNotMatch(r, /\.neq\('document_id', doc\.id\)/);
  assert.ok(r.indexOf('if (source.document_id === doc.id) return finish(job, true);') < r.indexOf(".from('ai_extractions').upsert("));
});

test('PERF-DB-06 : mode souverain, garde de temps EDGE_LIMIT_MS au lieu d’une lecture par invocation', () => {
  assert.match(src, /const EDGE_LIMIT_MS = 150_000;/);
  assert.match(src, /const SOUVERAIN_MARGE_MS = 10_000;/);
  assert.match(src, /if \(SOUVERAIN && job\.kind === 'extract' && Date\.now\(\) - started > EDGE_LIMIT_MS - SOUVERAIN_JOB_MS - SOUVERAIN_MARGE_MS\) \{ relay = true; break; \}/);
  assert.doesNotMatch(src, /if \(SOUVERAIN && job\.kind === 'extract'\) \{ relay = true; break; \}/);
});

test('fiabilité F1/F2 : échéances dédoublonnées par clé, échéances IA périmées purgées sans toucher aux lignes de l’utilisateur', () => {
  const u = body('upsertDeadlines');
  assert.doesNotMatch(u, /if \(!dated\.length\) return;/, 'purge même sans échéance datée');
  assert.match(u, /new Map\(dated\.map\(/, 'dédoublonnage par ai_key');
  assert.ok(u.indexOf('new Map(') < u.indexOf(".upsert(rows, { onConflict: 'dossier_id,ai_key' })"));
  const purge = u.slice(u.indexOf(".delete()"));
  assert.match(purge, /\.eq\('user_edited', false\)/);
  assert.match(purge, /\.not\('ai_key', 'is', null\)/);
  assert.match(purge, /\.eq\('done', false\)/);
  assert.match(purge, /del = del\.not\('ai_key', 'in', `\(\$\{keys\}\)`\)/);
  // Jamais d'exception (elle relancerait une synthèse payante sans livrables) ni de message SQL (titre tiré d'une pièce).
  assert.doesNotMatch(u, /throw /);
  assert.doesNotMatch(u, /error\.message/);
});

test('relecture : une pièce retirée ou déposée en pause refait les rendus d’une révision livrée, sans appel ni nouvelle publication', () => {
  const c = body('runConsolidate');
  assert.match(c, /const piecesSha = await sha256Hex\(new TextEncoder\(\)\.encode\(live\.map\(\(p\) => p\.id\)\.join\(\)\)\);/);
  assert.match(c, /pieces_sha256: piecesSha \};/, 'empreinte des pièces enregistrée avec la révision');
  const branche = c.slice(c.indexOf('const delivered ='), c.indexOf('request = { ...request, content: `${dateDuJour()}'));
  // Révision déjà livrée : rendu seul (publiée → visible, sinon en attente), jamais deliver().
  assert.match(branche, /if \(delivered\) await render\(dossier, latest\.revision, kept\.data as AnalysisData, covRow, live, latest\.review_status === 'published' \? 'approved' : 'pending'\);\n\s*\/\/[^\n]*\n\s*else await deliver\(/);
  assert.match(branche, /const covRow = \{ \.\.\.\(kept\.coverage as CoverageInfo\), \.\.\.cov,/, 'couverture recalculée');
  assert.ok(branche.indexOf('await render(') < branche.indexOf(".update({ coverage: covRow })"), 'empreinte mise à jour APRÈS le rendu');
  assert.doesNotMatch(branche, /synthesize/);
});

test('relecture : une révision n’est « rendue » qu’une fois son événement de relecture inscrit (rendu complet)', () => {
  assert.doesNotMatch(src, /async function rendered\(/);
  const r = body('inReview');
  assert.match(r, /\.from\('dossier_events'\)/);
  assert.match(r, /\.eq\('type', 'analyse_en_relecture'\)\.eq\('label', relectureLabel\(revision\)\)/);
  const d = body('deliver');
  assert.match(d, /type: 'analyse_en_relecture', label: relectureLabel\(revision\)/);
  assert.ok(d.indexOf("await render(dossier, revision, analysis, coverageRow, live, 'pending')") < d.indexOf('relectureLabel(revision)'), 'événement après le rendu');
});

test('analyse anticipée : e-mail « encore en cours de lecture », jamais « non exploitées »', () => {
  const c = body('runConsolidate');
  assert.match(c, /lectures_en_cours: open/);
  assert.match(body('deliver'), /coverageRow\.complete, Boolean\(coverageRow\.lectures_en_cours\)\)/);
  assert.match(body('runPublish'), /complete, Boolean\(covA\?\.lectures_en_cours\)\)/);
  const n = body('notifyClient');
  assert.match(n, /enLecture = false/);
  assert.match(n, /complete \? '' : enLecture \? "\\n\\nD'autres pièces sont encore en cours de lecture : les documents seront complétés\." :/);
});

test('analyse anticipée limitée au mode « single » (ou aux règles, gratuites) : jamais de lots payés sur un corpus qui grandit', () => {
  const c = body('runConsolidate');
  assert.match(c, /const parRegles = SOUVERAIN && \(!fournisseur \|\| plan\.mode === 'too_large'\);/);
  const garde = c.indexOf("if (open > 0 && plan.mode !== 'single' && !parRegles) return requeue(job, 60_000);");
  assert.ok(garde > c.indexOf('const plan = planSynthesis('), 'après le découpage');
  assert.ok(garde < c.indexOf('await largeSynthesisStep('), 'avant toute synthèse par lots');
});

test('échéances supprimées par une personne (20261205140000) : jamais recréées par une nouvelle analyse', () => {
  const u = body('upsertDeadlines');
  assert.match(u, /from\('dossier_deadline_dismissals'\)\.select\('ai_key'\)\.eq\('dossier_id', dossierId\)/);
  assert.match(u, /\.\.\.\(ecartees \?\? \[\]\)\.map\(\(r\) => r\.ai_key as string\)/, 'clés écartées gelées');
  assert.match(u, /const rows = unique\.filter\(\(r\) => !frozen\.has\(r\.ai_key\)\);/);
});
