// Sécurité V20 — logique pure (seuils et e-mail d'alerte de budget, échappement HTML) et garde
// de non-régression sur l'ORDRE des contrôles dans les fonctions serveur, qui ne s'exécutent que
// chez l'hébergeur : chaque contrôle doit précéder l'opération qu'il protège.
// Les règles en base (registre, coupe-circuit, colonnes réservées) sont prouvées par les tests SQL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { budgetAlertEmail, budgetAlertThreshold } from '../supabase/functions/_shared/ai-pipeline.ts';
import { escapeHtml } from '../supabase/functions/_shared/html.ts';

const source = (fn: string) => readFileSync(new URL(`../supabase/functions/${fn}/index.ts`, import.meta.url), 'utf8');
/** `before` apparaît dans la source, et avant `after`. */
function precedes(src: string, before: string, after: string, message: string) {
  const a = src.indexOf(before);
  const b = src.indexOf(after);
  assert.ok(a >= 0, `absent : ${before}`);
  assert.ok(b >= 0, `absent : ${after}`);
  assert.ok(a < b, message);
}

test('alerte de budget : seuil le plus élevé franchi — 70, 90, 100 % ; rien en dessous ni sans plafond', () => {
  assert.equal(budgetAlertThreshold(0, 5000), null);
  assert.equal(budgetAlertThreshold(3499.99, 5000), null, 'juste sous 70 %');
  assert.equal(budgetAlertThreshold(3500, 5000), 70, '70 % pile');
  assert.equal(budgetAlertThreshold(4499.99, 5000), 70);
  assert.equal(budgetAlertThreshold(4500, 5000), 90);
  assert.equal(budgetAlertThreshold(4999.99, 5000), 90);
  assert.equal(budgetAlertThreshold(5000, 5000), 100);
  assert.equal(budgetAlertThreshold(9000, 5000), 100, 'dépassement : toujours le seuil 100');
  // Saut direct de 60 % à 95 % : une seule alerte (90), le seuil 70 n'est jamais rattrapé ensuite.
  assert.equal(budgetAlertThreshold(4750, 5000), 90);
  // Plafond absent, nul ou valeur illisible : aucune alerte (jamais d'e-mail sur une donnée douteuse).
  for (const budget of [0, -1, Number.NaN]) assert.equal(budgetAlertThreshold(100, budget), null);
  assert.equal(budgetAlertThreshold(Number.NaN, 5000), null);
});

test('alerte de budget : e-mail de chiffres seulement — seuil, dépense, plafond, mois ; identifiant technique pour un compte', () => {
  const global = budgetAlertEmail({ scope: 'global', month: '2026-11', threshold: 90, spentCents: 4512.5, budgetCents: 5000 });
  assert.match(global.subject, /90 %/);
  assert.match(global.subject, /global/);
  assert.match(global.subject, /2026-11/);
  for (const attendu of ['90 %', '45,13 €', '50,00 €', '2026-11', 'tous comptes confondus']) assert.ok(global.text.includes(attendu), attendu);

  const compte = '3f2b8c1e-0000-4000-8000-123456789abc';
  const parCompte = budgetAlertEmail({ scope: compte, month: '2026-11', threshold: 70, spentCents: 700, budgetCents: 1000 });
  assert.match(parCompte.subject, /compte/);
  assert.ok(!parCompte.subject.includes(compte), 'identifiant technique dans le corps seulement');
  assert.ok(parCompte.text.includes(compte));
  for (const attendu of ['70 %', '7,00 €', '10,00 €']) assert.ok(parCompte.text.includes(attendu), attendu);
  // Rien d'autre que ce qui a été fourni : aucun champ de dossier n'existe dans l'entrée.
  assert.ok(parCompte.text.includes('Aucune donnée de dossier'));
});

test('échappement HTML : un nom saisi par le client ne peut pas injecter de balise ni sortir d’un attribut', () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(escapeHtml('Dupont & Fils'), 'Dupont &amp; Fils');
  assert.equal(escapeHtml('&lt;'), '&amp;lt;', 'pas de double interprétation');
  assert.equal(escapeHtml('Élodie Martin'), 'Élodie Martin');
});

test('notify-lead : tout ce qui entre dans le HTML est échappé ; chaque envoi porte une clé d’idempotence', () => {
  const src = source('notify-lead');
  // Plus aucune interpolation brute dans une balise.
  assert.ok(!/>\$\{(subject|text|intro|ref)\}/.test(src), 'interpolation non échappée dans le HTML');
  assert.ok(!/href="\$\{link\}"/.test(src), 'lien non échappé');
  assert.match(src, /\$\{escapeHtml\(text\)\}/);
  assert.match(src, /\$\{escapeHtml\(subject\)\}/);
  // Les deux appels d'envoi d'e-mail sont protégés.
  const envois = src.split("fetch('https://api.resend.com/emails'").slice(1);
  assert.equal(envois.length, 2);
  for (const envoi of envois) assert.ok(envoi.slice(0, 400).includes("'Idempotency-Key'"), 'envoi sans clé d’idempotence');
  assert.match(src, /idempotencyKey\('notify-dossier', notificationId, attempt\)/);
  assert.match(src, /idempotencyKey\('notify-lead', table, String\(record\.id \?\? ''\)\)/);
  assert.match(source('submit-prospect'), /from '\.\.\/_shared\/html\.ts'/, 'même fonction d’échappement, partagée');
});

test('assistant : une action de l’offre est décomptée après les contrôles et avant tout appel au modèle, diffusion comprise', () => {
  const src = source('assistant');
  const decompte = "admin.rpc('ai_consume_action'";
  precedes(src, 'ASSISTANT_MESSAGES_PER_HOUR) return reply(429', decompte, 'le décompte suit la limite de débit');
  precedes(src, decompte, 'if (!parsed.stream) return reply(200, await finish(await run()))', 'le décompte précède la réponse simple');
  precedes(src, decompte, 'return streamAnswer({', 'le décompte précède la réponse diffusée');
  assert.match(src, /if \(actionError \|\| action !== true\) return indisponible\('actions'\)/, 'quota épuisé, nul ou illisible : 409');
});

test('email-inbound : le droit de l’offre est revérifié à la réception, avant tout appel au fournisseur et tout dépôt', () => {
  const src = source('email-inbound');
  const droit = "db.rpc('email_inbound_included', { p_user: dossier.user_id })";
  precedes(src, ".from('inbound_emails')\n    .insert(", droit, 'l’e-mail est consigné avant le refus');
  precedes(src, droit, 'const emailRes = await fetch(', 'aucune récupération du contenu sans droit');
  assert.match(src, /if \(included !== true\) return conclude\('rejected', /);
});

test('ai-worker : taille RÉELLE contrôlée avant toute lecture ; alerte de budget après un travail payant', () => {
  const src = source('ai-worker');
  precedes(src, 'if (dl.data.size > MAX_FILE_BYTES)', 'await dl.data.arrayBuffer()', 'contrôle avant lecture en mémoire');
  precedes(src, 'await dl.data.arrayBuffer()', 'await documentContent(bytes', 'lecture avant conversion');
  // Une seule alerte : la ligne d'idempotence est insérée avant l'envoi.
  const alerte = src.slice(src.indexOf('async function budgetAlerts('));
  precedes(alerte, ".from('ai_budget_alerts').insert(", "fetch('https://api.resend.com/emails'", 'insertion unique avant envoi');
  assert.match(alerte.slice(0, 2500), /if \(claim\.error \|\| !claim\.data \|\| !RESEND_API_KEY\) continue;/);
  assert.match(src, /if \(job\.kind === 'extract' \|\| job\.kind === 'consolidate'\) await budgetAlerts\(job\.user_id\);/);
});

test('delete-account : les fichiers en attente de relecture (ai-review/<uid>/) sont effacés avec le compte', () => {
  // L'effacement des fichiers vit dans _shared/account-erase.ts (rejoué dans tests/suppression-compte-serveur.test.ts).
  const src = readFileSync(new URL('../supabase/functions/_shared/account-erase.ts', import.meta.url), 'utf8');
  precedes(src, 'await listAll(bucket, `ai-review/${userId}`)', 'await steps.deleteUser()', 'fichiers listés avant la suppression du compte');
  assert.match(source('delete-account'), /const outcome = await eraseAccount\(\{/);
});
