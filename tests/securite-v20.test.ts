// Sécurité V20 — logique pure (échappement HTML) et garde
// de non-régression sur l'ORDRE des contrôles dans les fonctions serveur, qui ne s'exécutent que
// chez l'hébergeur : chaque contrôle doit précéder l'opération qu'il protège.
// Les règles en base (registre, coupe-circuit, colonnes réservées) sont prouvées par les tests SQL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  const appel = 'r = await repondreLocalement({';
  precedes(src, decompte, appel, 'le décompte précède l’appel au moteur');
  assert.equal(src.split('repondreLocalement({').length, 2, 'un seul appel au moteur, commun à la réponse simple et diffusée');
  precedes(src, decompte, 'return diffuser({', 'le décompte précède la réponse diffusée');
  precedes(src, decompte, 'return reply(200, await travail())', 'le décompte précède la réponse simple');
  precedes(src, appel, "if (!(await peutConsulter())) throw new Error('dossier_not_found')", 'droit revérifié après la rédaction');
  precedes(src, "if (!(await peutConsulter())) throw new Error('dossier_not_found')", 'return enregistrer(r.reponse)', 'droit revérifié avant tout enregistrement');
  assert.match(src, /if \(actionError \|\| action !== true\) return indisponible\('actions'\)/, 'quota épuisé, nul ou illisible : 409');
});

test('email-inbound : le droit de l’offre est revérifié à la réception, avant tout appel au fournisseur et tout dépôt', () => {
  const src = source('email-inbound');
  const droit = "db.rpc('email_inbound_included', { p_user: dossier.user_id })";
  precedes(src, ".from('inbound_emails')\n    .insert(", droit, 'l’e-mail est consigné avant le refus');
  precedes(src, droit, 'const emailRes = await fetch(', 'aucune récupération du contenu sans droit');
  assert.match(src, /if \(included !== true\) return conclude\('rejected', /);
});

test('ai-worker : taille RÉELLE contrôlée avant toute lecture ; quota et essai vérifiés avant tout appel au moteur', () => {
  const src = source('ai-worker');
  precedes(src, 'if (dl.data.size > MAX_FILE_BYTES)', 'await dl.data.arrayBuffer()', 'contrôle avant lecture en mémoire');
  precedes(src, 'await dl.data.arrayBuffer()', 'await documentContent(bytes', 'lecture avant conversion');
  // Le calcul est local (coût nul) : plus d'alerte de dépense. Les pages de l'offre et l'essai restent vérifiés avant l'appel.
  const appel = 'await lirePiece(piece';
  precedes(src, 'p_pages: piece.pages ?? 1 })', appel, 'quota de pages avant l’appel au moteur');
  precedes(src, 'if (quota.data === false) return finish(', appel, 'quota épuisé : refus avant l’appel');
  precedes(src, 'if (quota.error) return finish(', appel, 'quota illisible : refus avant l’appel');
  precedes(src, 'if (await stoppedByTrial(job, piece.pages ?? 1)) return;', appel, 'essai vérifié avant l’appel');
});

test('delete-account : les fichiers en attente de relecture (ai-review/<uid>/) sont effacés avec le compte', () => {
  const src = source('delete-account');
  precedes(src, 'await listAll(admin, `ai-review/${user.id}`)', 'admin.auth.admin.deleteUser(user.id)', 'fichiers listés avant la suppression du compte');
});
