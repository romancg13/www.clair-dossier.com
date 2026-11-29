// Continuité du moteur quand le fournisseur d'IA refuse pour une raison de COMPTE
// (solde épuisé, clé refusée, accès retiré, modèle introuvable) : le travail attend, il n'échoue pas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  failurePlan,
  providerAccountIssue,
  providerAlertEmail,
  providerErrorCode,
  PROVIDER_HOLD_DELAY_MS,
  PROVIDER_HOLD_MAX_MS,
  PROVIDER_FAILED_MESSAGE,
  PROVIDER_HOLD_MESSAGE,
  PROVIDER_MAX_ATTEMPTS,
} from '../supabase/functions/_shared/ai-pipeline.ts';
import { REPLI, answer, type AssistantFinops, type ModelClient } from '../supabase/functions/_shared/intelligence/assistant-model.ts';
import type { Context } from '../supabase/functions/_shared/intelligence/core.ts';

const HOLD = { action: 'hold', delayMs: 30 * 60_000 };
// Messages réels du fournisseur (solde épuisé ; plafond de dépense fixé par l'organisation).
const SOLDE = 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.';
const PLAFOND = 'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.';

test('classement : chaque refus de compte met le travail en attente de 30 min, sans échec', () => {
  assert.equal(PROVIDER_HOLD_DELAY_MS, 30 * 60_000);
  // 400 « solde épuisé » et 400 « plafond de dépense » : type générique, reconnus par leur message.
  assert.deepEqual(failurePlan(400, 1, null, { type: 'invalid_request_error', message: SOLDE }), HOLD);
  assert.deepEqual(failurePlan(400, 1, null, { type: 'invalid_request_error', message: PLAFOND }), HOLD);
  // 401 clé, 402 facturation, 403 accès, 404 modèle : statut seul, ou type seul (erreur reçue en cours de flux).
  for (const status of [401, 402, 403, 404]) assert.deepEqual(failurePlan(status, 1), HOLD);
  for (const type of ['authentication_error', 'billing_error', 'permission_error', 'not_found_error']) assert.deepEqual(failurePlan(undefined, 1, null, { type }), HOLD);
  // 429 « plafond de dépense mensuel » : même statut qu'une saturation, distingué par son CODE.
  assert.deepEqual(failurePlan(429, 1, null, { type: 'rate_limit_error', code: 'enforced_spend_limit_reached' }), HOLD);
  // L'attente ne dépend pas des essais : même au dernier essai, le travail n'échoue pas.
  assert.deepEqual(failurePlan(401, PROVIDER_MAX_ATTEMPTS), HOLD);
});

test('classement : cause nommée pour l’alerte (solde, clé, accès, modèle)', () => {
  assert.equal(providerAccountIssue(400, { message: SOLDE }), 'credits');
  assert.equal(providerAccountIssue(402), 'credits');
  assert.equal(providerAccountIssue(429, { code: 'enforced_spend_limit_reached' }), 'credits');
  assert.equal(providerAccountIssue(401, { type: 'authentication_error' }), 'cle');
  assert.equal(providerAccountIssue(403, { type: 'permission_error' }), 'acces');
  assert.equal(providerAccountIssue(404, { type: 'not_found_error' }), 'modele');
  for (const status of [undefined, 400, 408, 409, 413, 422, 429, 500, 529]) assert.equal(providerAccountIssue(status), null);
});

test('classement : les autres erreurs gardent leur règle (400 ordinaire, 413, 429, 529)', () => {
  const ordinaire = { type: 'invalid_request_error', message: 'prompt is too long: 250000 tokens > 200000 maximum' };
  assert.deepEqual(failurePlan(400, 1, null, ordinaire), { action: 'fail' });
  assert.deepEqual(failurePlan(400, 1, null, { type: 'invalid_request_error', message: 'The PDF specified was not valid.' }), { action: 'fail' });
  assert.deepEqual(failurePlan(413, 1, null, { type: 'request_too_large', message: 'Request exceeds the maximum allowed number of bytes.' }), { action: 'fail' });
  assert.deepEqual(failurePlan(429, 1, null, { type: 'rate_limit_error', message: 'This request would exceed your rate limit.' }), { action: 'retry', delayMs: 15_000 });
  assert.deepEqual(failurePlan(429, PROVIDER_MAX_ATTEMPTS, null, { type: 'rate_limit_error' }), { action: 'fail' });
  assert.deepEqual(failurePlan(529, 2, null, { type: 'overloaded_error', message: 'Overloaded' }), { action: 'retry', delayMs: 30_000 });
  // Le message ne décide que pour un 400 : un 500 qui parle de facturation reste passager.
  assert.equal(failurePlan(500, 1, null, { type: 'api_error', message: 'billing service unavailable' }).action, 'retry');
});

test('48 h d’attente cumulée : échec définitif, avec le seul message destiné au client', () => {
  assert.equal(PROVIDER_HOLD_MAX_MS, 48 * 3_600_000);
  assert.deepEqual(failurePlan(401, 1, null, { waitedMs: PROVIDER_HOLD_MAX_MS - 1 }), HOLD);
  assert.deepEqual(failurePlan(401, 1, null, { waitedMs: PROVIDER_HOLD_MAX_MS }), { action: 'fail', clientMessage: PROVIDER_FAILED_MESSAGE });
  assert.deepEqual(failurePlan(400, 1, null, { message: SOLDE, waitedMs: 72 * 3_600_000 }), { action: 'fail', clientMessage: PROVIDER_FAILED_MESSAGE });
  // Échec définitif : le message ne promet plus de reprise automatique (le travail est relancé depuis la console).
  assert.doesNotMatch(PROVIDER_FAILED_MESSAGE, /reprendra|automatiquement/);
  assert.match(PROVIDER_FAILED_MESSAGE, /Vos pièces sont conservées/);
  assert.doesNotMatch(PROVIDER_FAILED_MESSAGE, /cr[ée]dit|solde|factur|cl[ée]|fournisseur|401|403|API|Anthropic/i);
  // Une erreur ordinaire n'emprunte jamais ce message.
  assert.deepEqual(failurePlan(400, 1, null, { waitedMs: 72 * 3_600_000 }), { action: 'fail' });
  assert.equal(PROVIDER_HOLD_MESSAGE, 'L’analyse automatique est momentanément indisponible. Vos pièces sont conservées ; l’analyse reprendra automatiquement.');
  assert.doesNotMatch(PROVIDER_HOLD_MESSAGE, /cr[ée]dit|solde|factur|cl[ée]|fournisseur|401|403|API|Anthropic/i);
});

test('code d’erreur : lu dans error.details.error_code du corps, null sinon', () => {
  assert.equal(providerErrorCode({ type: 'error', error: { type: 'rate_limit_error', message: 'x', details: { error_code: 'enforced_spend_limit_reached' } } }), 'enforced_spend_limit_reached');
  for (const body of [undefined, null, {}, { error: { type: 'rate_limit_error' } }, { error: { details: { error_code: 42 } } }, 'texte']) assert.equal(providerErrorCode(body), null);
});

test('alerte au fondateur : objet clair, cause nommée, ni clé ni détail de compte', () => {
  const mail = providerAlertEmail('credits', '2026-12-23');
  assert.equal(mail.subject, "ClairDossier — analyse automatique en attente : compte du fournisseur d'IA à régulariser");
  assert.match(mail.text, /solde ou facturation/);
  assert.match(mail.text, /2026-12-23/);
  assert.match(providerAlertEmail('cle', '2026-12-23').text, /clé d'accès refusée/);
  assert.match(providerAlertEmail('modele', '2026-12-23').text, /modèle introuvable ou retiré/);
  for (const issue of ['credits', 'cle', 'acces', 'modele'] as const) {
    assert.doesNotMatch(providerAlertEmail(issue, '2026-12-23').text, /sk-ant|req_|org[-_]|workspace/i);
  }
});

/* ── Câblage du worker (lecture du source, comme les autres garde-fous) ── */

const worker = readFileSync(new URL('../supabase/functions/ai-worker/index.ts', import.meta.url), 'utf8');

test('worker : l’attente rend l’essai, garde le message client en base, alerte et arrête l’invocation', () => {
  // Type, code et message du fournisseur, et attente cumulée depuis la création du travail.
  assert.match(worker, /const detail = \{ type: api\?\.type, code: providerErrorCode\(api\?\.error\), message: api \? msg : null, waitedMs: Math\.max\(0, Date\.now\(\) - Date\.parse\(job\.created_at\)\) \|\| 0 \};/);
  assert.match(worker, /failurePlan\(api\?\.status, job\.attempts, parseRetryAfterMs\(api\?\.headers\?\.get\('retry-after'\)\), detail\)/);
  // Remise en file SANS essai consommé, avec le message client (jamais celui du fournisseur).
  assert.match(worker, /else if \(plan\.action === 'hold'\) await requeue\(job, plan\.delayMs, PROVIDER_HOLD_MESSAGE, false\);/);
  assert.match(worker, /attempts: failure && counted \? job\.attempts : Math\.max\(0, job\.attempts - 1\),/);
  assert.match(worker, /else if \(plan\.action === 'fail'\) await failNow\(job, plan\.clientMessage \?\? msg\);/);
  assert.match(worker, /if \(plan\.action === 'retry' \|\| plan\.action === 'hold'\) break;/);
  assert.match(worker, /await providerAlert\(issue\);/);
});

test('worker : une alerte par jour — la clé tient dans ai_budget_alerts sans migration', () => {
  const alerte = worker.slice(worker.indexOf('async function providerAlert('), worker.indexOf('async function trialRefusal('));
  assert.match(alerte, /const key = \{ month: day\.slice\(0, 7\), scope: `fournisseur-\$\{day\}`, threshold: 100 \};/);
  assert.ok(alerte.indexOf(".from('ai_budget_alerts').insert(") < alerte.indexOf("fetch('https://api.resend.com/emails'"), 'ligne unique insérée avant l’envoi');
  assert.match(alerte, /if \(claim\.error \|\| !claim\.data \|\| !RESEND_API_KEY\) return;/);
  assert.match(alerte, /'Idempotency-Key': `fournisseur-\$\{day\}`/);
  // La table (20261130160000) accepte cette clé : mois AAAA-MM, portée de 64 caractères au plus, seuil 100, unicité.
  const ddl = readFileSync(new URL('../supabase/migrations/20261130160000_ia_registre_consommation.sql', import.meta.url), 'utf8');
  assert.match(ddl, /primary key \(month, scope, threshold\)/);
  assert.match(ddl, /check \(length\(scope\) between 1 and 64\)/);
  assert.match(ddl, /check \(threshold in \(70, 90, 100\)\)/);
  assert.match(ddl, /check \(month ~ '\^\\d\{4\}-\\d\{2\}\$'\)/);
  assert.ok('fournisseur-2026-12-23'.length <= 64);
});

/* ── Assistant : même panne → réponse par les règles, jamais d'erreur brute ── */

const ctx: Context = { title: 'Dossier fictif', today: '2026-12-23', analysis: null, pieces: [], attention: null, available: [], rights: { owner: true, assistant: true, automations: true } };

test('assistant : refus de compte (400 solde, 401, 403) → règles locales annoncées, rien de facturé, aucun détail', async () => {
  for (const [status, type, message] of [[400, 'invalid_request_error', SOLDE], [401, 'authentication_error', 'invalid x-api-key'], [403, 'permission_error', 'Your API key does not have permission to use the specified resource.']] as const) {
    const settled: number[] = [];
    const statuses: string[] = [];
    const finops: AssistantFinops = { reserve: async () => true, settle: async (_u, _r, actual) => void settled.push(actual), record: async (e) => void statuses.push(e.status) };
    const client: ModelClient = { messages: { create: async () => { throw Object.assign(new Error(`${status} ${message}`), { status, type }); } } };
    const r = await answer({ client, models: { simple: 'm', courant: 'm', avance: 'm' }, finops, now: () => new Date('2026-12-23T10:00:00Z') }, 'u1', 'Où en est mon dossier ?', ctx);
    assert.equal(r.mode, 'regles');
    assert.equal(r.notice, REPLI.indisponible);
    assert.ok(r.text, 'une réponse est rendue');
    assert.doesNotMatch(JSON.stringify(r), /credit|crédit|api[- ]key|permission|Anthropic|40[013]/i);
    assert.deepEqual(settled, [0], 'réservation libérée, coût nul');
    assert.deepEqual(statuses, ['erreur']);
  }
});

test('assistant : sans réponse du modèle, la question décomptée est rendue avant la réponse', () => {
  const src = readFileSync(new URL('../supabase/functions/assistant/index.ts', import.meta.url), 'utf8');
  const at = (s: string) => {
    const i = src.indexOf(s);
    assert.ok(i >= 0, `introuvable : ${s}`);
    return i;
  };
  assert.ok(at("admin.rpc('ai_consume_action'") < at("if (r.mode === 'regles' && !r.billed) {"));
  assert.ok(at("if (r.mode === 'regles' && !r.billed) {") < at(".from('ai_action_events').delete().eq('id', counted.id)"));
  assert.ok(at(".from('ai_action_events').delete().eq('id', counted.id)") < at('return publicReply(r);'));
  assert.match(src, /\.from\('ai_action_events'\)\.select\('id'\)\.eq\('user_id', user\.id\)\.eq\('dossier_id', dossier\.id\)\.eq\('kind', 'question'\)\.order\('created_at', \{ ascending: false \}\)\.limit\(1\)/);
});
