// Lot WORKER (portage de perf/analyse-v1 sur la base de production) : garde-fous du worker IA, lus dans le source
// comme les autres tests du worker. Chaque test échoue si le correctif disparaît ou change d'ordre. Le comportement du
// worker réellement exécuté (moteur local, panne, pause, provenance) est prouvé par moteur-local-worker.test.ts.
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

const lire = (chemin: string) => readFileSync(new URL(`../supabase/functions/${chemin}`, import.meta.url), 'utf8');

test('aucune IA externe : ni SDK, ni clé, ni hôte, ni ancienne file dans le worker et ses dépendances', () => {
  const fichiers = ['ai-worker/index.ts', 'ai-worker/deno.json', 'ai-worker/deno.lock', ...['hote', 'moteur', 'schemas', 'lecture', 'synthese'].map((f) => `_shared/inference/${f}.ts`)];
  for (const f of fichiers) assert.doesNotMatch(lire(f), /anthropic|claude-|openai|mistral|x-api-key/i, f);
  assert.doesNotMatch(src, /ai_claim_jobs|ai_finish_job|ai_budget_allows|_MODEL_|BUDGET_USD/);
  // Une seule sortie réseau : le `fetch` limité aux origines connues, donné aussi au client Supabase.
  assert.equal(src.match(/(?<![\w.])fetch\(/g)?.length, 1);
  assert.match(src, /const appel = fetchInterne\(\[/);
  assert.match(src, /global: \{ fetch: appel \}/);
});

test('pipeline F1 : après une synthèse, une consolidation est remise en file si les pièces ont changé ou si des lectures restent ouvertes', () => {
  const f = body('followUp');
  assert.match(f, /loadPieces\(dossierId\)/);
  assert.match(f, /openReadings\(dossierId\)/);
  // Lectures ouvertes AU DÉPART (closes pendant l'appel) : relance aussi, sinon la synthèse anticipée reste partielle.
  assert.match(f, /function followUp\(dossierId: string, before: PieceRef\[\], openAtStart: number\)/);
  assert.match(f, /const changed = after\.map\(\(p\) => p\.id\)\.join\(\) !== before\.map\(\(p\) => p\.id\)\.join\(\);/);
  assert.match(f, /if \(openAtStart > 0 \|\| open > 0 \|\| changed\)/);
  // Délai seulement si des lectures restent ouvertes (la dernière avance la synthèse) ; sinon aucun temps mort.
  // Pièces changées : regroupement de 90 s conservé (une seule synthèse payée pour plusieurs retraits).
  assert.match(f, /db\.rpc\('ai_enqueue', \{ p_dossier: dossierId, p_kind: 'consolidate', p_document: null, p_delay: open > 0 \|\| changed \? '90 seconds' : '0 seconds' \}\)/);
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
  assert.match(c, /if \(open > 0 && latest\) return requeue\(job\);/);
  // Dossier d'essai : jamais d'anticipation (la première analyse livrée clôt l'essai).
  assert.match(c, /if \(open > 0 && \(ready\.length < EARLY_SYNTHESIS_MIN_PIECES \|\| await trialDossier\(dossier\.id\)\)\) return requeue\(job\);/);
  // Attente d'une minute sans tentative perdue (issue « moteur »).
  assert.match(body('requeue'), /terminer\(job, 'moteur', motif\)/);
  const t = body('trialDossier');
  assert.match(t, /\.from\('trial_slots'\)\.select\('id', \{ count: 'exact', head: true \}\)\.eq\('dossier_id', dossierId\)/);
  assert.match(t, /if \(error\) return error\.code !== 'PGRST205' && error\.code !== '42P01';/, 'erreur de lecture : prudence (attente)');
  assert.ok(c.indexOf('if (open > 0 && latest)') < c.indexOf('await loadPieces('), 'attente décidée avant tout chargement');
});

test('pipeline F5 / PERF-DB-05 : lectures ouvertes comptées d’abord, contenu des lectures chargé seulement pour synthétiser, processable en parallèle', () => {
  const c = body('runConsolidate');
  assert.doesNotMatch(src, /select\('document_id,status,pages,data'\)/);
  assert.doesNotMatch(src, /async function nextRevision\(/, 'révision déduite de la lecture déjà faite');
  assert.ok(c.indexOf('openReadings(dossier.id)') < c.indexOf(".select('document_id,status,pages,content_sha256')"));
  const contenu = c.indexOf(".select('document_id,data').eq('dossier_id', dossier.id).eq('status', 'ok')");
  const garde = c.indexOf('if (open > 0 && (ready.length < EARLY_SYNTHESIS_MIN_PIECES');
  assert.ok(garde > 0 && garde < contenu, 'contenu chargé seulement pour synthétiser');
  assert.ok(contenu < c.indexOf('compact(byDoc.get(p.id)!'));
  assert.match(body('openReadings'), /select\('id', \{ count: 'exact', head: true \}\)\.eq\('dossier_id', dossierId\)\.eq\('kind', 'extract'\)\.in\('status', \['queued', 'running'\]\)/);
  const p = body('processable');
  assert.match(p, /await Promise\.all\(\[/);
  assert.doesNotMatch(p, /enabled_at/, 'accord historique jamais lu : seul le choix fonctionnel compte');
  assert.match(p, /analyse \? db\.rpc\('analyse_locale_active', \{ p_dossier: dossierId \}\)/);
  assert.ok(p.indexOf('if (illisible) throw') < p.indexOf('if (!d || d.deleted_at) return null;'), 'lecture en échec : rejouée');
  assert.ok(p.indexOf('if (!d || d.deleted_at) return null;') < p.indexOf('if (active !== true) return null;'));
  assert.ok(p.indexOf('if (active !== true) return null;') < p.indexOf('closed === true ? null : d'));
});

test('empreinte du corpus : calculée sur la requête envoyée avant l’appel, enregistrée, réutilisée sans nouvel appel', () => {
  const c = body('runConsolidate');
  assert.match(c, /sha256Hex\(new TextEncoder\(\)\.encode\(\[MOTEUR!\.modele, SCHEMA_VERSION, SYNTHESE_VERSION, SYNTHESE_SYSTEME, entete, JSON\.stringify\(corpus\)\]\.join\('\\n'\)\)\)/);
  assert.ok(c.indexOf('const corpusSha') < c.indexOf('await synthetiser('));
  // Corpus, en-tête et consignes envoyés sont ceux de l'empreinte.
  assert.match(c, /await synthetiser\(corpus, \{ entete, /);
  assert.match(lire('_shared/inference/synthese.ts'), /systeme: SYNTHESE_SYSTEME, maxTokens/);
  // Déjà publiée, approuvée ou en relecture : fin sans appel ; enregistrée mais non rendue : rendue telle quelle.
  assert.match(c, /const delivered = latest\.review_status !== 'pending' \|\| \(mode === 'manual' && await inReview\(dossier\.id, latest\.revision\)\);/);
  assert.match(c, /if \(delivered && prev\?\.pieces_sha256 === piecesSha && !upgrade\) return done\(\);/);
  // Révision antérieure à la chaîne d'échéances : mise à niveau depuis les lectures, jamais un nouvel appel.
  // Mode manuel : une révision approuvée ou publiée n'est jamais réécrite sans relecture.
  assert.match(c, /const upgrade = latest\.lieu_traitement === 'local' && prev\?\.echeances !== ECHEANCES_VERSION && \(mode === 'auto' \|\| latest\.review_status === 'pending'\);/);
  // Chemin payant : alias de la révision précédente repris.
  assert.match(c, /deadlines: carryAliases\(mergeDeadlines\(modelDeadlines, fromPieces, writtenDates\(usable, byDoc\)\), before as/);
  // Révision précédente lue AVANT l'appel payant ; illisible : rejouée, jamais synthétisée sans ses alias.
  assert.match(c, /if \(beforeError\) throw new Error\(/);
  assert.ok(c.indexOf('if (beforeError)') < c.indexOf('await synthetiser('), 'lecture des alias avant la dépense');
  assert.match(c, /const proposed = old\.model_deadlines \?\? old\.deadlines \?\? \[\];/);
  assert.match(c, /latest\.review_status !== 'rejected'/);
  assert.match(c, /corpus_sha256: corpusSha/);
});

test('fiabilité F3 : date du jour dans le CONTENU des lectures et des synthèses, hors de l’empreinte', () => {
  assert.match(src, /const dateDuJour = \(\) => `Date du jour : \$\{new Intl\.DateTimeFormat\('fr-CA', \{ timeZone: 'Europe\/Paris' \}\)\.format\(new Date\(\)\)\}\.`;/);
  // Consignes fixes (jamais de date), date dans le contenu envoyé.
  const lecture = lire('_shared/inference/lecture.ts'), synthese = lire('_shared/inference/synthese.ts');
  for (const consigne of [lecture.match(/const SYSTEME = `[^`]*`/), synthese.match(/const SYNTHESE_SYSTEME = `[^`]*`/), synthese.match(/const REUNION_SYSTEME = `[^`]*`/)]) {
    assert.ok(consigne);
    assert.doesNotMatch(consigne[0], /dateDuJour/);
  }
  assert.match(lecture, /contenu: `\$\{o\.dateDuJour\} /);
  assert.equal(synthese.match(/contenu: `\$\{o\.dateDuJour\}\\n/g)?.length, 2, 'synthèse et réunion');
  assert.match(body('runExtract'), /dateDuJour: dateDuJour\(\)/);
  const c = body('runConsolidate');
  const envoi = c.indexOf('dateDuJour: `${dateDuJour()} Pièces en attente de lecture : ${cov.pending}.`');
  assert.ok(envoi > c.indexOf('await synthetiser('), 'date dans le message envoyé');
  const empreinte = c.slice(c.indexOf('const entete ='), c.indexOf('const piecesSha'));
  assert.ok(empreinte.length > 0);
  assert.doesNotMatch(empreinte, /dateDuJour|balise:|randomUUID/, 'ni la date ni la balise dans l’empreinte');
});

test('PERF-DB-04 : quota de pages vérifié AVANT le téléchargement, après les refus de taille et de chemin', () => {
  const r = body('runExtract');
  const pre = r.indexOf("db.rpc('ai_quota_allows_pages', { p_user: doc.user_id, p_pages: 1 })");
  assert.ok(pre > r.indexOf('if (!doc.file_path.startsWith(`${doc.user_id}/`))'));
  assert.ok(pre < r.indexOf('.download(doc.file_path)'));
  assert.match(r, /if \(q1\.data === false\) return finish\(job, false, 'BUDGET: pages IA incluses dans l’offre épuisées pour ce mois — traitement suspendu, documents et résultats conservés'\);/);
  // Contrôle au nombre réel de pages conservé.
  assert.match(r, /db\.rpc\('ai_quota_allows_pages', \{ p_user: doc\.user_id, p_pages: piece\.pages \?\? 1 \}\)/);
});

test('quotas F6 : une pièce déjà lue (même contenu, même schéma) n’est ni relue ni recomptée', () => {
  const r = body('runExtract');
  assert.doesNotMatch(r, /\.neq\('document_id', doc\.id\)/);
  const propre = r.indexOf('if (source?.document_id === doc.id) return finish(job, true);');
  // Réutilisation limitée au même dossier et aux lectures locales.
  assert.match(r, /\.eq\('dossier_id', doc\.dossier_id\)\.eq\('lieu_traitement', 'local'\)\.eq\('content_sha256', sha\)/);
  assert.ok(propre > 0 && propre < r.indexOf(".from('ai_extractions').upsert({\n      dossier_id: doc.dossier_id, user_id: doc.user_id, document_id: doc.id, status: 'ok', model: source.model"));
  assert.ok(propre < r.indexOf('await documentContent(') && propre < r.indexOf('await lirePiece('));
});

test('fiabilité F1/F2 : échéances dédoublonnées par clé, échéances IA périmées purgées sans toucher aux lignes de l’utilisateur', () => {
  const u = body('upsertDeadlines');
  assert.doesNotMatch(u, /if \(!dated\.length\) return;/, 'purge même sans échéance datée');
  assert.match(u, /const unique = aiDeadlineRows\(a\.deadlines\);/, 'dédoublonnage par ai_key (echeances.ts, testé à part)');
  assert.ok(u.indexOf('aiDeadlineRows(') < u.indexOf(".upsert(rows, { onConflict: 'dossier_id,ai_key' })"));
  const purge = u.slice(u.indexOf('.delete()'));
  assert.match(purge, /\.eq\('user_edited', false\)/);
  assert.match(purge, /\.in\('ai_key', plan\.purge\.slice\(/, 'clés IA lues seulement : jamais une ligne saisie à la main (ai_key nulle)');
  assert.match(purge, /\.eq\('done', false\)/);
  assert.match(u, /i \+= PURGE_BATCH/, 'purge par lots (URL bornée)');
  // Exception sans message SQL (titre tiré d'une pièce) : code seul. Rejeu sans synthèse payante : une révision
  // enregistrée mais non publiée repasse par deliver() sans appel au modèle.
  assert.doesNotMatch(u, /\.message/);
  assert.match(u, /throw new Error\(`échéances : lecture en échec \(\$\{exError\?\.code \?\? ecError\?\.code\}\)`\)/);
  assert.match(body('runConsolidate'), /else await deliver\(dossier, latest\.revision, data, covRow, live, mode\);/);
  assert.doesNotMatch(u, /error\.message/);
});

test('relecture : une pièce retirée ou déposée en pause refait les rendus d’une révision livrée, sans appel ni nouvelle publication', () => {
  const c = body('runConsolidate');
  assert.match(c, /const piecesSha = await sha256Hex\(new TextEncoder\(\)\.encode\(live\.map\(\(p\) => p\.id\)\.join\(\)\)\);/);
  assert.match(c, /pieces_sha256: piecesSha, echeances: ECHEANCES_VERSION \};/, 'empreinte des pièces enregistrée avec la révision');
  const fin = c.indexOf('const { data: before, error: beforeError }');
  assert.ok(fin > 0 && fin < c.indexOf('appelsDe(job)'));
  const branche = c.slice(c.indexOf('const delivered ='), fin);
  // Révision déjà livrée : rendu seul (publiée → visible, sinon en attente), jamais deliver().
  assert.match(branche, /if \(delivered\) await render\(dossier, latest\.revision, data, covRow, live, latest\.review_status === 'published' \? 'approved' : 'pending'\);\n\s*\/\/[^\n]*\n\s*else await deliver\(/);
  assert.match(branche, /const covRow = \{ \.\.\.\(kept\.coverage as CoverageInfo\), \.\.\.cov,/, 'couverture recalculée');
  assert.ok(branche.indexOf('await render(') < branche.indexOf('.update(upgrade ? { coverage: covRow, data } : { coverage: covRow })'), 'empreinte mise à jour APRÈS le rendu');
  // Publiée : la table des échéances est mise à niveau avant le rendu (qui la relit).
  assert.ok(branche.indexOf("if (upgrade && latest.review_status === 'published') await upsertDeadlines(") < branche.indexOf('await render('));
  assert.doesNotMatch(branche, /synthetiser|appelsDe/);
});

test('relecture : une révision n’est « rendue » qu’une fois son événement de relecture inscrit (rendu complet)', () => {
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

test('échéances supprimées par une personne (20261205140000) : jamais recréées par une nouvelle analyse', () => {
  const u = body('upsertDeadlines');
  assert.match(u, /from\('dossier_deadline_dismissals'\)\.select\('ai_key'\)\.eq\('dossier_id', dossierId\)/);
  assert.match(u, /const plan = planDeadlineRows\(unique, \(existing \?\? \[\]\) as ExistingDeadline\[\], \(ecartees \?\? \[\]\)\.map\(\(r\) => r\.ai_key as string\)\);/, 'clés écartées gelées (décision partagée, testée dans echeances.test.ts)');
  assert.match(u, /const rows = plan\.write\.map\(/);
  assert.match(u, /plan\.purge/, 'ligne gardée par une personne jamais purgée (purge = lues hors keep, testée dans echeances.test.ts)');
  // Publication manuelle : lignes écrites avant d'exposer les livrables au client.
  const pb = body('runPublish');
  assert.ok(pb.indexOf('await upsertDeadlines(') < pb.indexOf("db.storage.from(BUCKET).move("));
  assert.match(u, /select\('ai_key,user_edited,done'\)/);
  // Lecture ou écriture en échec : ni purge ni publication silencieuse ; erreur levée, travail rejoué sans appel payant.
  assert.ok(u.indexOf('if (exError || (ecError') < u.indexOf('const plan = planDeadlineRows('));
  assert.match(u, /if \(exError \|\| \(ecError && ecError\.code !== '42P01' && ecError\.code !== 'PGRST205'\)\) \{\n    throw new Error\(/);
  assert.match(u, /if \(error\) throw new Error\(`échéances : écriture en échec/);
  assert.ok(u.indexOf('écriture en échec') < u.indexOf('.delete()'));
  assert.doesNotMatch(u, /return;\n/, 'aucun retour silencieux');
  // Mode auto : lignes écrites avant la publication (une erreur empêche de publier sans elles).
  const dv = body('deliver');
  assert.ok(dv.indexOf('await upsertDeadlines(') < dv.indexOf("review_status: 'published'"));
  // Gel durable : gelée par alias seulement → sa clé actuelle est mémorisée (une synthèse suivante peut perdre l'alias).
  assert.match(u, /const inherited = plan\.inherited\.map\(\(ai_key\) => \(\{ dossier_id: dossierId, ai_key \}\)\);/);
  assert.match(u, /from\('dossier_deadline_dismissals'\)\.upsert\(inherited, \{ onConflict: 'dossier_id,ai_key', ignoreDuplicates: true \}\)/);
  // Gel hérité non mémorisé : erreur levée (travail rejoué), jamais un simple journal.
  assert.match(u, /if \(error\) throw new Error\(`échéances : écart hérité en échec \(\$\{error\.code\}\)`\);/);
  assert.doesNotMatch(u, /console\.error\('ai-worker échéances écartées'/);
  // En relecture : livrables en attente rendus avec les échéances projetées (mêmes règles de gel).
  const r = body('render');
  // Écarts lus pour tout statut : une hypothèse datée sous une clé écartée ne revient pas dans les livrables publiés.
  assert.match(r, /\n    db\.from\('dossier_deadline_dismissals'\)\.select\('ai_key'\)\.eq\('dossier_id', dossier\.id\),/);
  assert.match(r, /const deadlineRows = status === 'pending' \? projectDeadlineRows\(rows, dismissedKeys,/);
  assert.match(r, /deadlineRows, dismissedKeys \}\);/);
  // Lecture en échec : aucun rendu (une table lue vide ferait revenir des échéances supprimées, corrigées ou faites).
  assert.match(r, /const readError = ovError \?\? dlError \?\? \(ecError && ecError\.code !== '42P01' && ecError\.code !== 'PGRST205' \? ecError : null\);\n  if \(readError\) throw new Error\(/);
  assert.ok(r.indexOf('if (readError)') < r.indexOf('projectDeadlineRows('), 'contrôle avant la projection');
});

test('quota : une pièce reprise d’une jumelle puis réellement relue redevient une lecture payée (reused_from remis à vide)', () => {
  assert.match(src, /const fingerprint = twin\.error \? \{\} : \{ content_sha256: sha, reused_from: null \};/);
});

test('révision antérieure à la chaîne (cd47944) publiée ou rendue en relecture : échéances refaites depuis les lectures', () => {
  const h = body('chainDeadlines');
  assert.match(h, /if \(cov\?\.echeances === ECHEANCES_VERSION \|\| !data\?\.deadlines\) return data;/);
  assert.match(h, /mergeDeadlines\(proposed, pieceDeadlines\(usable, byDoc, names\), writtenDates\(usable, byDoc\)\)/);
  // Lecture des pièces ou des lectures en échec : erreur (jamais une liste vide qui purgerait les lignes).
  assert.match(h, /if \(pError \|\| xError\) throw new Error\(/);
  assert.doesNotMatch(h, /\.message/);
  const pb = body('runPublish');
  assert.match(pb, /const analysis = await chainDeadlines\(d\.id, a\.coverage as \{ echeances\?: string \} \| null, a\.data as AnalysisData\);/);
  assert.ok(pb.indexOf('await chainDeadlines(') < pb.indexOf('await upsertDeadlines('));
  // Analyse refaite enregistrée avec la publication : boîte d'attention, assistant et rendus suivants lisent les mêmes clés que les lignes.
  assert.match(pb, /const chained = analysis !== a\.data && a\.lieu_traitement === 'local';/);
  assert.match(pb, /review_status: 'published', published_at: new Date\(\)\.toISOString\(\), \.\.\.\(chained \? \{ data: analysis, coverage: \{ \.\.\.\(a\.coverage as object \| null\), echeances: ECHEANCES_VERSION \} \} : \{\}\)/);
  const rr = body('runRender');
  assert.match(rr, /status === 'pending' \? await chainDeadlines\(dossier\.id, last\.coverage as \{ echeances\?: string \} \| null, last\.data as AnalysisData\) : last\.data as AnalysisData/);
});

test('synthèse : une lecture en échec (pièces, états, lectures, révision précédente) est rejouée, jamais une révision vide', () => {
  const c = body('runConsolidate');
  // Code SQL seul dans le message (jamais de contenu de dossier).
  assert.match(c, /if \(latestError\) throw new Error\(`[^`]*\(\$\{latestError\.code\}\)`\);/);
  assert.match(c, /if \(statesError\) throw new Error\(`[^`]*\(\$\{statesError\.code\}\)`\);/);
  assert.match(c, /if \(textsError\) throw new Error\(`[^`]*\(\$\{textsError\.code\}\)`\);/);
  assert.ok(c.indexOf('if (textsError)') < c.indexOf("note: 'aucune pièce exploitable'"));
  assert.ok(c.indexOf('if (textsError)') < c.indexOf('await synthetiser('));
  assert.match(body('loadPieces'), /if \(error\) throw new Error\(`pièces illisibles \(\$\{error\.code\}\)`\);/);
  // Relance après une synthèse close : comportement inchangé (liste vide = pièces changées = nouvelle consolidation).
  assert.match(body('followUp'), /loadPieces\(dossierId\)\.catch\(\(\) => \[\] as PieceRef\[\]\)/);
});

test('échéances périmées : purge par lots de clés lues, erreur levée (jamais une liste « not in » dans l’URL)', () => {
  const body = src.slice(src.indexOf('async function upsertDeadlines'), src.indexOf('async function render('));
  assert.doesNotMatch(body, /not\('ai_key', 'in'/);
  assert.match(body, /plan\.purge/);
  assert.match(body, /\.in\('ai_key', /);
  assert.match(body, /throw new Error\(`échéances : purge en échec/);
});
