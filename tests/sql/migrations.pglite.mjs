// Tests SQL réels des migrations Supabase — PostgreSQL embarqué (PGlite).
//
// Rejoue TOUTES les migrations de supabase/migrations dans l'ordre, sur une
// base vierge dotée de bouchons minimaux des schémas gérés par Supabase
// (auth, storage, net), puis vérifie le comportement sous les rôles réels
// `authenticated` / `anon` avec RLS active :
//   cloisonnement A/B, quota atomique, idempotence, registre non recrédité,
//   exception illimitée j.gomes, console admin sans MFA (rôle serveur seul),
//   notifications, champs immuables.
//
// Bouchons et rejeu des migrations : tests/sql/stubs.mjs (partagés avec la démonstration isolée).
//   node tests/sql/migrations.pglite.mjs
// ou PGLITE_MODULE=/chemin/vers/@electric-sql/pglite/dist/index.js

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { STUBS, applyMigrations, migrationFiles, migrationSql } from './stubs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const mod = process.env.PGLITE_MODULE
  ? await import(pathToFileURL(process.env.PGLITE_MODULE).href)
  : await import('@electric-sql/pglite');
const { PGlite } = mod;

const db = new PGlite();


let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✔ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✖ ${name}\n      ${e.message.split('\n').slice(0, 6).join(' | ')}`);
  } finally {
    await db.exec('reset role; reset request.jwt.claims;');
  }
}

async function asUser(id, aal = 'aal1') {
  const claims = JSON.stringify({ sub: id, role: 'authenticated', aal });
  await db.exec(`set role authenticated; set request.jwt.claims = '${claims}';`);
}
async function asAnon() {
  await db.exec(`set role anon; set request.jwt.claims = '{"role":"anon"}';`);
}
async function asSuperuser() {
  await db.exec('reset role; reset request.jwt.claims;');
}
async function q(sql, params) {
  return (await db.query(sql, params)).rows;
}
async function rejects(promise, pattern) {
  let error = null;
  try {
    await promise;
  } catch (e) {
    error = e;
  }
  assert.ok(error, 'une erreur était attendue');
  if (pattern) assert.match(error.message, pattern);
}

async function newUser(email, { confirmed = true, meta = {} } = {}) {
  await asSuperuser();
  const [row] = await q(
    `insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
     values ($1, $2, $3) returning id`,
    [email, confirmed ? new Date().toISOString() : null, JSON.stringify(meta)],
  );
  return row.id;
}

async function insertDossier(userId, { status = 'transmis', key = null, title = 'Dossier test' } = {}) {
  await asUser(userId);
  const rows = await q(
    `insert into public.dossiers (user_id, typology, title, status, client_request_id)
     values ($1, 'autre', $2, $3, $4) returning id`,
    [userId, title, status, key],
  );
  return rows[0].id;
}

async function subscribe(userId, planId, { status = 'active', start, end } = {}) {
  await asSuperuser();
  const s = start ?? new Date(Date.now() - 5 * 86400000).toISOString();
  const e = end ?? new Date(Date.now() + 25 * 86400000).toISOString();
  await q(
    `insert into public.subscriptions (user_id, stripe_subscription_id, plan_id, status, current_period_start, current_period_end)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (stripe_subscription_id) do update
       set plan_id = excluded.plan_id, status = excluded.status,
           current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end`,
    [userId, `sub_${userId.slice(0, 8)}`, planId, status, s, e],
  );
}

// ── Mise en place ───────────────────────────────────────────────────────────
await db.exec(STUBS);

// Comptes existants AVANT les migrations (comme en production).
const ADMIN = await newUser('prestige.seller@icloud.com');
const JGOMES = await newUser('j.gomes@avocats-gojuris.fr');

const files = migrationFiles();
try {
  await applyMigrations(db, files);
} catch (e) {
  console.error(`✖ ${e.message}`);
  process.exit(1);
}
// Idempotence : rejouer la dernière migration ne doit ni échouer ni dupliquer.
const last = files[files.length - 1];
await db.exec(migrationSql(last));
console.log(`Migrations appliquées : ${files.length} (+ rejeu de ${last})\n`);
// 20261128120000 : l'interrupteur général est fermé par défaut. Les tests historiques du
// moteur (activation par dossier) supposent l'analyse ouverte ; les tests de l'activation
// par compte (fin de fichier) règlent l'interrupteur explicitement.
await db.exec(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);

const A = await newUser('a@test.fr', { meta: { first_name: 'Alice', last_name: 'Martin', company_type: 'pme', company_name: 'Martin SAS', phone: '+33 6 12 34 56 78' } });
const B = await newUser('b@test.fr', { meta: { first_name: 'Bruno', last_name: 'Durand', company_type: 'particulier', phone: 'pas-un-numero' } });
const UNVERIFIED = await newUser('nonverifie@test.fr', { confirmed: false });

console.log('Profils');
await test('inscription : prénom, nom, structure, téléphone conservés', async () => {
  const [p] = await q('select first_name, last_name, full_name, company_name, phone from public.profiles where id = $1', [A]);
  assert.equal(p.first_name, 'Alice');
  assert.equal(p.last_name, 'Martin');
  assert.equal(p.full_name, 'Alice Martin');
  assert.equal(p.company_name, 'Martin SAS');
  assert.equal(p.phone, '+33 6 12 34 56 78');
});
await test('inscription : téléphone invalide ignoré, compte créé quand même', async () => {
  const [p] = await q('select phone, first_name from public.profiles where id = $1', [B]);
  assert.equal(p.phone, null);
  assert.equal(p.first_name, 'Bruno');
});
await test('client ne peut pas se lever une suspension', async () => {
  await asSuperuser();
  await q(`update public.profiles set suspended_at = now(), suspension_reason = 'test' where id = $1`, [B]);
  await asUser(B);
  await q(`update public.profiles set suspended_at = null, suspension_reason = null where id = $1`, [B]);
  await asSuperuser();
  const [p] = await q('select suspended_at from public.profiles where id = $1', [B]);
  assert.notEqual(p.suspended_at, null);
  await q(`update public.profiles set suspended_at = null, suspension_reason = null where id = $1`, [B]);
});

console.log('Cloisonnement RLS A/B');
const dossierA = await insertDossier(A, { title: 'Recouvrement — Société X' });
const dossierB = await insertDossier(B, { title: 'Dossier de B' });
await test('pièce : B ne peut ni rattacher ni déplacer une pièce vers le dossier de A (20261125150000)', async () => {
  await asUser(B);
  await rejects(
    q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [dossierA, B, `${B}/x.pdf`]),
    /row-level security/,
  );
  const [own] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'y.pdf', 'piece') returning id`, [dossierB, B, `${B}/y.pdf`]);
  await rejects(q('update public.dossier_documents set dossier_id = $1 where id = $2', [dossierA, own.id]), /row-level security/);
  await q(`update public.dossier_documents set file_name = 'z.pdf' where id = $1`, [own.id]);
  await q('delete from public.dossier_documents where id = $1', [own.id]);
  // Même règle pour le déplacement d'une échéance.
  const [dl] = await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Isolation', current_date + 7) returning id`, [dossierB, B]);
  await rejects(q('update public.dossier_deadlines set dossier_id = $1 where id = $2', [dossierA, dl.id]), /row-level security/);
  await q(`update public.dossier_deadlines set title = 'Isolation 2' where id = $1`, [dl.id]);
  await q('delete from public.dossier_deadlines where id = $1', [dl.id]);
  await asSuperuser();
  const [n] = await q('select count(*)::int as n from public.dossier_documents where dossier_id = $1 and user_id = $2', [dossierA, B]);
  assert.equal(n.n, 0);
});
await test('diagnostic lecture seule : distingue correctif absent / appliqué, sans rien écrire', async () => {
  const kit = readFileSync(join(root, 'supabase', 'verification', '20261125_isolation_lecture_seule.sql'), 'utf8');
  const blocs = kit.split(/\n(?=-- \[\d\])/).slice(1).map((b) => b.replace(/^--.*$/gm, '').trim().replace(/;$/, ''));
  assert.equal(blocs.length, 8);
  for (const b of blocs) assert.match(b, /^select\b/i, 'chaque bloc est un SELECT');
  assert.doesNotMatch(kit.replace(/^--.*$/gm, ''), /\b(insert|update|delete|drop|alter|create|grant|truncate)\b/i);
  await asSuperuser();
  const verdict = async () => (await q(blocs[0])).map((r) => r.correctif_applique);
  assert.deepEqual(await verdict(), [true, true, true]);
  await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261125150000_pieces_dossier_proprietaire.down.sql'), 'utf8'));
  assert.deepEqual(await verdict(), [false, false, false]);
  // Sans le correctif, B rattache une pièce au dossier de A : le diagnostic le compte.
  await asUser(B);
  const [intrus] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'intrus.pdf', 'piece') returning id`, [dossierA, B, `${B}/intrus.pdf`]);
  await asSuperuser();
  assert.equal(Number((await q(blocs[1]))[0].pieces_hors_proprietaire), 1);
  await q('delete from public.dossier_documents where id = $1', [intrus.id]);
  await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261125150000_pieces_dossier_proprietaire.sql'), 'utf8'));
  assert.deepEqual(await verdict(), [true, true, true]);
  assert.equal(Number((await q(blocs[1]))[0].pieces_hors_proprietaire), 0);
  for (const b of blocs.slice(2)) await q(b);
});
await test('A voit son dossier et jamais celui de B', async () => {
  await asUser(A);
  const rows = await q('select id from public.dossiers');
  assert.deepEqual(rows.map((r) => r.id), [dossierA]);
});
await test('A ne lit pas le dossier de B par identifiant (IDOR)', async () => {
  await asUser(A);
  assert.equal((await q('select id from public.dossiers where id = $1', [dossierB])).length, 0);
});
await test('A ne modifie ni ne supprime le dossier de B', async () => {
  await asUser(A);
  await q(`update public.dossiers set title = 'piraté' where id = $1`, [dossierB]);
  await q('delete from public.dossiers where id = $1', [dossierB]);
  await asSuperuser();
  const [d] = await q('select title from public.dossiers where id = $1', [dossierB]);
  assert.equal(d.title, 'Dossier de B');
});
await test('A ne peut pas créer un dossier au nom de B', async () => {
  await asUser(A);
  await rejects(q(`insert into public.dossiers (user_id, typology, title, status) values ($1, 'autre', 'x', 'transmis')`, [B]), /row-level security|FORBIDDEN/);
});
await test('anonyme : aucune lecture, aucune écriture', async () => {
  await asAnon();
  // Comportement de production (constaté par sonde API) : refus explicite.
  await rejects(q('select id from public.dossiers'), /permission denied|row-level security/);
  await rejects(q(`insert into public.dossiers (user_id, typology, title, status) values ($1, 'autre', 'x', 'transmis')`, [A]), /row-level security|permission/);
});
await test('client : ni écriture d\'abonnement, ni d\'exception, ni de registre, ni de notification', async () => {
  await asUser(A);
  await rejects(q(`insert into public.subscriptions (user_id, plan_id, status) values ($1, 'business-pme-premium', 'active')`, [A]), /row-level security/);
  await rejects(q(`insert into public.entitlement_overrides (user_id, mode, reason) values ($1, 'unlimited', 'moi')`, [A]), /row-level security/);
  await rejects(q(`insert into public.dossier_submissions (user_id) values ($1)`, [A]), /row-level security/);
  assert.equal((await q('select id from public.admin_notifications')).length, 0);
  await rejects(q('select * from public.dossier_entitlement($1)', [A]), /permission denied/);
});
await test('client ne voit pas les droits d\'un autre compte (fonction interne fermée)', async () => {
  await asUser(A);
  await rejects(q('select public.admin_list_entitlements()'), /FORBIDDEN/);
});

console.log('Soumission et notifications');
await test('dossier validé : horodaté, consommé, notifié une seule fois', async () => {
  await asSuperuser();
  const [d] = await q('select submitted_at, created_by from public.dossiers where id = $1', [dossierA]);
  assert.notEqual(d.submitted_at, null);
  assert.equal(d.created_by, A);
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = $1', [dossierA])).length, 1);
  assert.equal((await q('select id from public.admin_notifications where dossier_id = $1', [dossierA])).length, 1);
  const calls = await q(`select body from net.calls where body ->> 'notification_id' is not null and body -> 'record' ->> 'id' = $1`, [dossierA]);
  assert.equal(calls.length, 1);
  assert.equal(JSON.stringify(calls[0].body).includes('Recouvrement'), false, 'aucun titre dans la notification');
});
await test('brouillon (application mobile) : ni consommation ni notification', async () => {
  const draft = await insertDossier(A, { status: 'brouillon' });
  await asSuperuser();
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = $1', [draft])).length, 0);
  assert.equal((await q('select id from public.admin_notifications where dossier_id = $1', [draft])).length, 0);
  await asUser(A);
  await q(`update public.dossiers set status = 'transmis' where id = $1`, [draft]);
  await asSuperuser();
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = $1', [draft])).length, 1);
  assert.equal((await q('select id from public.admin_notifications where dossier_id = $1', [draft])).length, 1);
});
await test('client ne peut pas falsifier submitted_at pour contourner le quota', async () => {
  await asUser(A);
  const [row] = await q(
    `insert into public.dossiers (user_id, typology, title, status, submitted_at) values ($1, 'autre', 'x', 'transmis', '2020-01-01') returning id, submitted_at`,
    [A],
  );
  assert.ok(new Date(row.submitted_at).getFullYear() >= 2026);
  await asSuperuser();
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = $1', [row.id])).length, 1);
});
await test('double clic / double onglet : même clé = un seul dossier', async () => {
  const key = '11111111-2222-3333-4444-555555555555';
  await insertDossier(B, { key });
  await rejects(insertDossier(B, { key }), /duplicate key|unique/);
  await asSuperuser();
  assert.equal((await q('select id from public.dossiers where client_request_id = $1', [key])).length, 1);
});
await test('compte non vérifié : validation refusée', async () => {
  await rejects(insertDossier(UNVERIFIED), /EMAIL_NOT_VERIFIED/);
});
await test('compte suspendu : validation refusée', async () => {
  const S = await newUser('suspendu@test.fr');
  await asSuperuser();
  await q('update public.profiles set suspended_at = now() where id = $1', [S]);
  await rejects(insertDossier(S), /SUBMISSION_BLOCKED/);
});

console.log('Quotas');
const Q = await newUser('quota@test.fr');
await subscribe(Q, 'business-pme-20');
await test('offre à 20 : dossiers 1 → 20 autorisés', async () => {
  for (let i = 1; i <= 20; i++) {
    await insertDossier(Q, { title: `D${i}` });
    // Limitation de débit (10 / 10 min) : on vieillit le registre pour tester le quota seul.
    await asSuperuser();
    await q(`update public.dossier_submissions set submitted_at = submitted_at - interval '11 minutes' where user_id = $1`, [Q]);
  }
  await asUser(Q);
  const [{ get_my_dossier_entitlement: e }] = await q('select public.get_my_dossier_entitlement()');
  assert.equal(e.used, 20);
  assert.equal(e.dossier_limit, 20);
});
await test('offre à 20 : le 21ᵉ est refusé (message quota)', async () => {
  await rejects(insertDossier(Q, { title: 'D21' }), /DOSSIER_QUOTA_EXCEEDED/);
});
await test('brouillon toujours possible quand le quota est atteint, validation refusée', async () => {
  const draft = await insertDossier(Q, { status: 'brouillon' });
  await asUser(Q);
  await rejects(q(`update public.dossiers set status = 'transmis' where id = $1`, [draft]), /DOSSIER_QUOTA_EXCEEDED/);
});
await test('supprimer un dossier ne recrédite pas le quota', async () => {
  await asUser(Q);
  const [one] = await q(`select id from public.dossiers where user_id = $1 and status = 'transmis' limit 1`, [Q]);
  await q('delete from public.dossiers where id = $1', [one.id]);
  await rejects(insertDossier(Q, { title: 'après suppression' }), /DOSSIER_QUOTA_EXCEEDED/);
});
await test('archiver un brouillon ne consomme rien', async () => {
  const draft = await insertDossier(A, { status: 'brouillon', title: 'abandonné' });
  await asUser(A);
  await q(`update public.dossiers set status = 'archive' where id = $1`, [draft]);
  await asSuperuser();
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = $1', [draft])).length, 0);
});
await test('archiver ne recrédite pas le quota', async () => {
  await asUser(Q);
  await q(`update public.dossiers set status = 'archive' where user_id = $1 and status <> 'brouillon'`, [Q]);
  await rejects(insertDossier(Q, { title: 'après archive' }), /DOSSIER_QUOTA_EXCEEDED/);
});
await test('renouvellement Stripe (nouvelle période) : quota de nouveau disponible', async () => {
  await subscribe(Q, 'business-pme-20', {
    start: new Date(Date.now() + 1000).toISOString(),
    end: new Date(Date.now() + 31 * 86400000).toISOString(),
  });
  await asSuperuser();
  await q(`update public.subscriptions set current_period_start = now() - interval '1 second' where user_id = $1`, [Q]);
  await insertDossier(Q, { title: 'nouvelle période' });
  await asUser(Q);
  const [{ get_my_dossier_entitlement: e }] = await q('select public.get_my_dossier_entitlement()');
  assert.equal(e.used, 1);
});
await test('paiement en échec (unpaid) : validation bloquée, dossiers conservés', async () => {
  const U = await newUser('impaye@test.fr');
  await subscribe(U, 'essentiel', { status: 'unpaid' });
  await rejects(insertDossier(U), /SUBMISSION_BLOCKED/);
});
await test('sans abonnement synchronisé : aucune limite inventée', async () => {
  const F = await newUser('gratuit@test.fr');
  await asUser(F);
  const [{ get_my_dossier_entitlement: e }] = await q('select public.get_my_dossier_entitlement()');
  assert.equal(e.applies, false);
  await insertDossier(F);
});
await test('client ne peut pas se donner une exception ni changer d\'offre', async () => {
  await asUser(Q, 'aal2');
  await rejects(q(`select public.admin_set_dossier_override($1, 'unlimited', null, 'moi', null)`, [Q]), /FORBIDDEN/);
  await rejects(q(`update public.subscriptions set plan_id = 'business-pme-premium' where user_id = $1`, [Q]).then(async () => {
    await asSuperuser();
    const [s] = await q('select plan_id from public.subscriptions where user_id = $1', [Q]);
    if (s.plan_id !== 'business-pme-20') throw new Error('offre modifiée');
    throw new Error('aucune ligne modifiée (attendu)');
  }), /aucune ligne modifiée/);
});
await test('revenus : le client lit le montant de son abonnement mais ne peut pas le modifier', async () => {
  await asSuperuser();
  await q(`update public.subscriptions set unit_amount = 4900, currency = 'eur', billing_interval = 'month' where user_id = $1`, [Q]);
  await rejects(q(`update public.subscriptions set unit_amount = -1 where user_id = $1`, [Q]), /check constraint|violates/);
  await asUser(Q);
  const [own] = await q('select unit_amount from public.subscriptions where user_id = $1', [Q]);
  assert.equal(own.unit_amount, 4900);
  await q(`update public.subscriptions set unit_amount = 1 where user_id = $1`, [Q]);
  await asSuperuser();
  const [s] = await q('select unit_amount from public.subscriptions where user_id = $1', [Q]);
  assert.equal(s.unit_amount, 4900);
});

console.log('Exception j.gomes@avocats-gojuris.fr');
await subscribe(JGOMES, 'business-pme-20');
await test('override actif, permanent, résolu sur l\'identifiant durable', async () => {
  await asSuperuser();
  const rows = await q(`select mode, dossier_limit, expires_at, active from public.entitlement_overrides where user_id = $1`, [JGOMES]);
  assert.equal(rows.length, 1, 'une seule exception (rejeu idempotent)');
  assert.equal(rows[0].mode, 'unlimited');
  assert.equal(rows[0].expires_at, null);
  assert.equal(rows[0].active, true);
});
await test('dossiers 1 → 25 autorisés malgré une offre à 20', async () => {
  for (let i = 1; i <= 25; i++) {
    await insertDossier(JGOMES, { title: `JG${i}` });
    await asSuperuser();
    await q(`update public.dossier_submissions set submitted_at = submitted_at - interval '11 minutes' where user_id = $1`, [JGOMES]);
  }
  await asUser(JGOMES);
  const [{ get_my_dossier_entitlement: e }] = await q('select public.get_my_dossier_entitlement()');
  assert.equal(e.unlimited, true);
  assert.equal(e.used, 25);
});
await test('offre Stripe inchangée (plan 20 conservé)', async () => {
  await asSuperuser();
  const [s] = await q('select plan_id from public.subscriptions where user_id = $1', [JGOMES]);
  assert.equal(s.plan_id, 'business-pme-20');
});
await test('override survit au renouvellement (21 dossiers dans la nouvelle période)', async () => {
  // Nouvelle période commencée il y a 2 jours : les 25 validations précédentes
  // sont reculées avant son début (période passée).
  await asSuperuser();
  await q(`update public.dossier_submissions set submitted_at = now() - interval '3 days' where user_id = $1`, [JGOMES]);
  await subscribe(JGOMES, 'business-pme-20', {
    start: new Date(Date.now() - 2 * 86400000).toISOString(),
    end: new Date(Date.now() + 28 * 86400000).toISOString(),
  });
  for (let i = 0; i < 21; i++) {
    await insertDossier(JGOMES, { title: `R${i}` });
    await asSuperuser();
    await q(`update public.dossier_submissions set submitted_at = submitted_at - interval '11 minutes' where user_id = $1 and submitted_at > now() - interval '1 day'`, [JGOMES]);
  }
  await asUser(JGOMES);
  const [{ get_my_dossier_entitlement: e }] = await q('select public.get_my_dossier_entitlement()');
  assert.equal(e.used, 21);
  assert.equal(e.unlimited, true);
  assert.equal(e.dossier_limit, null);
});
await test('j.gomes ne peut pas modifier ni retirer son exception', async () => {
  await asUser(JGOMES, 'aal2');
  await q(`update public.entitlement_overrides set active = false where user_id = $1`, [JGOMES]);
  await q(`delete from public.entitlement_overrides where user_id = $1`, [JGOMES]);
  await asSuperuser();
  assert.equal((await q(`select id from public.entitlement_overrides where user_id = $1 and active`, [JGOMES])).length, 1);
});
await test('audit de création présent', async () => {
  await asSuperuser();
  const rows = await q(`select action from public.audit_logs where target_user_id = $1`, [JGOMES]);
  assert.ok(rows.some((r) => r.action === 'quota_override_cree'));
});

console.log('Super admin');
// Depuis 20260920120000, le niveau de session (aal1 / aal2) n'a plus aucun
// effet : seul le rôle lu dans app_admins décide. Les sessions admin ci-dessous
// sont donc ouvertes en aal1 (connexion normale, sans TOTP).
await test('admin voit l\'exception dans la vue des droits (session normale, sans MFA)', async () => {
  await asUser(ADMIN, 'aal1');
  const rows = await q('select * from public.admin_list_entitlements()');
  const jg = rows.find((r) => r.email === 'j.gomes@avocats-gojuris.fr');
  assert.equal(jg.override_mode, 'unlimited');
  assert.equal(jg.plan_limit, 20);
  assert.equal(jg.unlimited, true);
});
await test('définir une exception : rôle super admin exigé, MFA non — un client reste refusé même en aal2', async () => {
  for (const aal of ['aal1', 'aal2']) {
    await asUser(A, aal);
    await rejects(q(`select public.admin_set_dossier_override($1, 'custom_limit', 50, 'geste commercial', null)`, [Q]), /FORBIDDEN/);
    await rejects(q('select * from public.admin_list_entitlements()'), /FORBIDDEN/);
  }
});
await test('définir une exception exige un motif', async () => {
  await asUser(ADMIN, 'aal1');
  await rejects(q(`select public.admin_set_dossier_override($1, 'bonus', 5, '  ', null)`, [Q]), /REASON_REQUIRED/);
});
await test('bonus +N : débloque immédiatement, audité (ancienne → nouvelle valeur)', async () => {
  await asUser(ADMIN, 'aal1');
  await q(`select public.admin_set_dossier_override($1, 'custom_limit', 1, 'ajustement', null)`, [Q]);
  await rejects(insertDossier(Q, { title: 'limite 1' }), /DOSSIER_QUOTA_EXCEEDED/);
  await asUser(ADMIN, 'aal1');
  await q(`select public.admin_set_dossier_override($1, 'unlimited', null, 'geste commercial', null)`, [Q]);
  await insertDossier(Q, { title: 'débloqué' });
  await asSuperuser();
  const logs = await q(`select metadata from public.audit_logs where target_user_id = $1 order by created_at`, [Q]);
  assert.equal(logs.length, 2);
  assert.equal(logs[1].metadata.ancienne_valeur, 'custom_limit:1');
  assert.equal(logs[1].metadata.nouvelle_valeur, 'unlimited');
  assert.equal((await q(`select id from public.entitlement_overrides where user_id = $1 and active`, [Q])).length, 1);
});
await test('suppression définitive d\'un dossier : super admin uniquement (sans MFA) — un autre client refusé même en aal2', async () => {
  const target = await insertDossier(B, { title: 'à supprimer' });
  for (const aal of ['aal1', 'aal2']) {
    await asUser(A, aal);
    await q('delete from public.dossiers where id = $1', [target]);
    await asSuperuser();
    assert.equal((await q('select id from public.dossiers where id = $1', [target])).length, 1, `client A (${aal}) ne supprime pas le dossier de B`);
  }
  await asUser(ADMIN, 'aal1');
  await q('delete from public.dossiers where id = $1', [target]);
  await asSuperuser();
  assert.equal((await q('select id from public.dossiers where id = $1', [target])).length, 0);
  assert.equal((await q('select id from public.dossier_submissions where user_id = $1 and dossier_id is null', [B])).length, 1, 'consommation conservée');
});
await test('admin : prise en charge et vu, champs refusés au client', async () => {
  await asUser(ADMIN, 'aal1');
  await q(`update public.dossiers set admin_seen_at = now(), taken_by = $2, taken_at = now(), status = 'en-cours', current_step = 3 where id = $1`, [dossierA, ADMIN]);
  await asUser(A);
  // deleted_by ne se forge pas hors du parcours corbeille (la corbeille du
  // propriétaire est testée plus bas, migration 20260919120000).
  await q(`update public.dossiers set taken_by = null, admin_seen_at = null, current_step = 5, deleted_by = $2 where id = $1`, [dossierA, A]);
  await asSuperuser();
  const [d] = await q('select taken_by, admin_seen_at, current_step, deleted_at, deleted_by from public.dossiers where id = $1', [dossierA]);
  assert.equal(d.taken_by, ADMIN);
  assert.notEqual(d.admin_seen_at, null);
  assert.equal(d.current_step, 3);
  assert.equal(d.deleted_at, null);
  assert.equal(d.deleted_by, null);
});
await test('notifications : lisibles et marquables par l\'admin seulement', async () => {
  await asUser(ADMIN, 'aal1');
  const rows = await q('select id from public.admin_notifications');
  assert.ok(rows.length > 0);
  await q('update public.admin_notifications set read_at = now() where id = $1', [rows[0].id]);
  await asUser(B);
  assert.equal((await q('select id from public.admin_notifications')).length, 0);
});

console.log('Console admin sans MFA (20260920120000) + suppression exclusive (20260918100000)');
await test('admin en session normale (sans MFA) : lit dossiers, profils, e-mails et vue des droits de tous les clients', async () => {
  await asUser(ADMIN, 'aal1');
  assert.ok((await q('select id from public.dossiers where user_id = $1', [A])).length > 0);
  assert.ok((await q('select id from public.dossiers where user_id = $1', [B])).length > 0);
  assert.equal((await q('select id from public.profiles where id = $1', [A])).length, 1);
  assert.ok((await q('select * from public.admin_user_emails()')).length > 0);
  assert.ok((await q('select * from public.admin_list_entitlements()')).length > 0);
});
await test('utilisateur non admin : aucune fonction admin, aucune donnée de tiers — même en aal2', async () => {
  for (const aal of ['aal1', 'aal2']) {
    await asUser(B, aal);
    assert.equal((await q('select id from public.dossiers where user_id = $1', [A])).length, 0);
    assert.equal((await q('select id from public.profiles where id = $1', [A])).length, 0);
    assert.equal((await q('select * from public.admin_user_emails()')).length, 0);
    assert.equal((await q('select id from public.admin_notifications')).length, 0);
    assert.equal((await q('select id from public.admin_notes')).length, 0);
    assert.equal((await q('select id from public.audit_logs')).length, 0);
    await rejects(q('select * from public.admin_list_entitlements()'), /FORBIDDEN/);
    for (const probe of ['is_admin', 'is_super_admin', 'admin_aal2', 'super_admin_aal2', 'admin_delete_enabled']) {
      assert.equal((await q(`select public.${probe}() as ok`))[0].ok, false, `${probe}() faux pour un client (${aal})`);
    }
  }
});
await test('app_admins : ni lisible ni modifiable par un utilisateur (pas d\'auto-promotion)', async () => {
  await asUser(B, 'aal2');
  await rejects(q('select user_id from public.app_admins'), /permission denied/);
  await rejects(q(`insert into public.app_admins (user_id, role) values ($1, 'support')`, [B]), /permission denied/);
  await asSuperuser();
  assert.equal((await q('select user_id from public.app_admins where user_id = $1', [B])).length, 0);
});
await test('client : modification d\'un dossier de tiers sans effet (aal1 et aal2) ; admin en session normale : acceptée', async () => {
  await asSuperuser();
  const [before] = await q('select status from public.dossiers where id = $1', [dossierA]);
  for (const aal of ['aal1', 'aal2']) {
    await asUser(B, aal);
    await q(`update public.dossiers set status = 'archive', title = 'piraté' where id = $1`, [dossierA]);
    await asSuperuser();
    const [after] = await q('select status, title from public.dossiers where id = $1', [dossierA]);
    assert.equal(after.status, before.status);
    assert.notEqual(after.title, 'piraté');
  }
  await asUser(ADMIN, 'aal1');
  const rows = await q('update public.dossiers set current_step = 4 where id = $1 returning current_step', [dossierA]);
  assert.equal(rows[0].current_step, 4);
});
await test('corbeille dossier : un tiers non super admin ne peut rien, le super admin (sans MFA) peut tout', async () => {
  const cible = await insertDossier(B, { title: 'corbeille-exclusive' });
  // Un autre client ne peut pas mettre le dossier de B à la corbeille.
  await asUser(A);
  await q(`update public.dossiers set deleted_at = now() where id = $1`, [cible]);
  await asSuperuser();
  assert.equal((await q('select deleted_at from public.dossiers where id = $1', [cible]))[0].deleted_at, null);
  // Super admin, session normale : mise à la corbeille puis restauration.
  await asUser(ADMIN, 'aal1');
  await q(`update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'test' where id = $1`, [cible, ADMIN]);
  await asSuperuser();
  assert.notEqual((await q('select deleted_at from public.dossiers where id = $1', [cible]))[0].deleted_at, null);
  await asUser(ADMIN, 'aal1');
  await q(`update public.dossiers set deleted_at = null, deleted_by = null, delete_reason = null where id = $1`, [cible]);
  await asSuperuser();
  assert.equal((await q('select deleted_at from public.dossiers where id = $1', [cible]))[0].deleted_at, null);
});
await test('restauration : aucune nouvelle notification, aucune consommation supplémentaire', async () => {
  const cible = await insertDossier(B, { title: 'restauration-neutre' });
  await asSuperuser();
  const notifsAvant = (await q('select id from public.admin_notifications where dossier_id = $1', [cible])).length;
  const consoAvant = (await q('select id from public.dossier_submissions where dossier_id = $1', [cible])).length;
  await asUser(ADMIN, 'aal1');
  await q(`update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'test' where id = $1`, [cible, ADMIN]);
  await q(`update public.dossiers set deleted_at = null, deleted_by = null, delete_reason = null where id = $1`, [cible]);
  await asSuperuser();
  assert.equal((await q('select id from public.admin_notifications where dossier_id = $1', [cible])).length, notifsAvant);
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = $1', [cible])).length, consoAvant);
});
await test('client : suppression API limitée aux brouillons jamais validés', async () => {
  const brouillon = await insertDossier(B, { title: 'brouillon à nettoyer', status: 'brouillon' });
  const valide = await insertDossier(B, { title: 'validé intouchable' });
  await asUser(B);
  await q('delete from public.dossiers where id = $1', [brouillon]);
  await q('delete from public.dossiers where id = $1', [valide]);
  await asSuperuser();
  assert.equal((await q('select id from public.dossiers where id = $1', [brouillon])).length, 0, 'le brouillon se supprime');
  assert.equal((await q('select id from public.dossiers where id = $1', [valide])).length, 1, 'le dossier validé reste');
});
await test('offre annuelle : la limite du plan vaut par fenêtre mensuelle, pas une fois l\'an', async () => {
  const Y = await newUser('annuel@test.fr');
  const start = new Date(Date.now() - 40 * 86400000).toISOString();
  const end = new Date(Date.now() + 325 * 86400000).toISOString();
  await subscribe(Y, 'business-pme-20', { start, end });
  await asSuperuser();
  // 20 validations dans la PREMIÈRE fenêtre mensuelle (il y a 39 jours).
  for (let i = 0; i < 20; i++) {
    await q(`insert into public.dossier_submissions (user_id, submitted_at) values ($1, $2)`, [
      Y, new Date(Date.now() - 39 * 86400000).toISOString(),
    ]);
  }
  const [win] = await q('select period_start, period_end, dossier_limit, used from public.dossier_entitlement($1)', [Y]);
  assert.equal(win.used, 0, 'la fenêtre courante ne compte pas le mois précédent');
  assert.ok(new Date(win.period_end) - new Date(win.period_start) <= 32 * 86400000, 'fenêtre au plus mensuelle');
  // La fenêtre courante applique bien la limite : 20 acceptés, 21e refusé
  // (semés il y a 2 h pour ne pas déclencher la limitation de débit 10/10 min).
  await asSuperuser();
  for (let i = 0; i < 20; i++) {
    await q(`insert into public.dossier_submissions (user_id, submitted_at) values ($1, now() - interval '2 hours')`, [Y]);
  }
  await rejects(insertDossier(Y, { title: '21e du mois' }), /DOSSIER_QUOTA_EXCEEDED/);
});
await test('verrou structurel : une seule ligne super_admin possible', async () => {
  await asSuperuser();
  await rejects(
    q(`insert into public.app_admins (user_id, role) values ($1, 'super_admin')`, [B]),
    /duplicate key|unique/i,
  );
});

// ── Chantier 13 : suppression directe depuis « Vos dossiers » ───────────────
// Le frontend (src/pages/Account.tsx) réutilise l'appel de la console :
//   update dossiers set deleted_at, deleted_by, delete_reason … returning id, deleted_at
// Ces tests prouvent que la base seule décide : refus pour le client A sur le
// dossier de B et pour un admin « support » (quel que soit le niveau de
// session) ; acceptation pour le seul super admin, en session normale sans MFA
// (20260920120000), avec audit écrit par la base (20260918120000) ; rien
// d'autre n'est touché.
console.log('Suppression directe « Vos dossiers » — chantier 13 (20260918120000)');
const SUPPORT = await newUser('support@test.fr');
await asSuperuser();
await q(`insert into public.app_admins (user_id, role) values ($1, 'support')`, [SUPPORT]);
// Bouchon Storage : en production, le rôle authenticated a ces privilèges sur
// storage.objects (la RLS décide). Sans eux, tout refus serait trivial.
await db.exec('grant select, insert, update, delete on storage.objects to authenticated;');

const cible13 = await insertDossier(B, { title: 'Chantier 13 — dossier de B' });
await asUser(B);
await q(
  `insert into public.dossier_documents (dossier_id, user_id, file_path, file_name) values ($1, $2, $3, 'piece.pdf')`,
  [cible13, B, `${B}/${cible13}/piece.pdf`],
);
await q(
  `insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Relance', current_date + 7)`,
  [cible13, B],
);
await asSuperuser();
await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${B}/${cible13}/piece.pdf`, B]);
await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${B}/purge/ancien.pdf`, B]);

async function etat13(id = cible13) {
  await asSuperuser();
  const [d] = await q('select user_id, status, deleted_at, deleted_by, delete_reason from public.dossiers where id = $1', [id]);
  return d;
}
async function compteurs13(id = cible13) {
  await asSuperuser();
  const n = async (sql) => (await q(sql, [id])).length;
  return {
    pieces: await n('select id from public.dossier_documents where dossier_id = $1'),
    echeances: await n('select id from public.dossier_deadlines where dossier_id = $1'),
    consommations: await n('select id from public.dossier_submissions where dossier_id = $1'),
    notifications: await n('select id from public.admin_notifications where dossier_id = $1'),
    fichiers: (await q(`select id from storage.objects where name like $1`, [`${B}/${id}/%`])).length,
  };
}
// Toutes les tentatives d'écriture « destructrices » sur le dossier cible.
// statut = false : pour un admin « support », traiter un dossier (statut) est
// un droit existant de la console — seul le reste doit rester sans effet.
async function tentatives13(actor, aal, { statut = true } = {}) {
  await asUser(actor, aal);
  await q('delete from public.dossiers where id = $1', [cible13]);
  if (statut) await q(`update public.dossiers set status = 'archive' where id = $1`, [cible13]);
  await q(`update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'x' where id = $1`, [cible13, actor]);
  await q('update public.dossiers set user_id = $2 where id = $1', [cible13, actor]);
  await q(`delete from storage.objects where bucket_id = 'documents' and name like $1`, [`${B}/%`]);
  await q(`update storage.objects set name = $2 where name = $1`, [`${B}/${cible13}/piece.pdf`, `${actor}/vol.pdf`]);
}
function intact13(d) {
  assert.equal(d.user_id, B, 'propriétaire inchangé');
  assert.equal(d.status, 'transmis', 'statut inchangé');
  assert.equal(d.deleted_at, null, 'pas de corbeille');
  assert.equal(d.deleted_by, null);
}

await test('client A sur le dossier de B : DELETE, statut, corbeille, propriétaire, Storage — sans effet (AAL1 et AAL2)', async () => {
  const avant = await compteurs13();
  for (const aal of ['aal1', 'aal2']) {
    await tentatives13(A, aal);
    intact13(await etat13());
  }
  assert.deepEqual(await compteurs13(), avant);
  await asSuperuser();
  assert.equal((await q(`select id from storage.objects where name like $1`, [`${B}/%`])).length, 2, 'fichiers de B intacts');
});
await test('client A : ni lecture du dossier, ni des fichiers, ni du journal de B', async () => {
  await asUser(A, 'aal2');
  assert.equal((await q('select id from public.dossiers where id = $1', [cible13])).length, 0);
  assert.equal((await q(`select id from storage.objects where name like $1`, [`${B}/%`])).length, 0);
  assert.equal((await q('select id from public.audit_logs')).length, 0);
  assert.equal((await q('select public.super_admin_aal2() as ok'))[0].ok, false);
  assert.equal((await q('select public.admin_delete_enabled() as ok'))[0].ok, false);
});
await test('admin « support » (non super) : corbeille, suppression, propriétaire, Storage refusés — aal1 comme aal2', async () => {
  const avant = await compteurs13();
  // Le support traite les dossiers (statut : droit existant de la console,
  // hors suppression) mais ne peut NI les mettre à la corbeille, NI les
  // supprimer, NI en changer le propriétaire, NI effacer un fichier.
  for (const aal of ['aal1', 'aal2']) {
    await tentatives13(SUPPORT, aal, { statut: false });
    intact13(await etat13());
    assert.deepEqual(await compteurs13(), avant);
    await asUser(SUPPORT, aal);
    assert.equal((await q('select public.super_admin_aal2() as ok'))[0].ok, false);
    assert.equal((await q('select public.admin_delete_enabled() as ok'))[0].ok, false);
    await rejects(q(`select public.admin_set_dossier_override($1, 'unlimited', null, 'x', null)`, [B]), /FORBIDDEN/);
    await rejects(q('select * from public.admin_list_entitlements()'), /FORBIDDEN/);
  }
});
await test('admin « support » : lit les dossiers des clients (rôle admin), sans MFA', async () => {
  await asUser(SUPPORT, 'aal1');
  assert.ok((await q('select id from public.dossiers where user_id = $1', [B])).length > 0);
  assert.ok((await q('select * from public.admin_user_emails()')).length > 0);
});
await test('super admin en session normale (sans MFA) : sondes vraies, dossier de tiers lisible', async () => {
  await asUser(ADMIN, 'aal1');
  assert.equal((await q('select public.super_admin_aal2() as ok'))[0].ok, true);
  assert.equal((await q('select public.admin_delete_enabled() as ok'))[0].ok, true);
  assert.equal((await q('select id from public.dossiers where id = $1', [cible13])).length, 1);
});
await test('RPC : aucune fonction appelable ne supprime, ne met à la corbeille ni ne réattribue un dossier', async () => {
  await asSuperuser();
  const fns = await q(`
    select p.proname, p.prosrc
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype <> 'trigger'::regtype
      and (has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('anon', p.oid, 'EXECUTE'))`);
  assert.ok(fns.length > 0);
  const ecrit = fns.filter((f) =>
    /\b(update|delete\s+from|insert\s+into)\s+(public\.)?dossiers\b/i.test(f.prosrc) ||
    /\b(update|delete\s+from)\s+storage\.objects\b/i.test(f.prosrc),
  );
  assert.deepEqual(ecrit.map((f) => f.proname), []);
  // Sonde de capacité utilisée par l'interface : vraie pour le seul super admin.
  await asUser(ADMIN, 'aal1');
  assert.equal((await q('select public.admin_delete_enabled() as ok'))[0].ok, true);
  await asAnon();
  await rejects(q('select public.super_admin_aal2()'), /permission denied/);
  await rejects(q('select public.admin_delete_enabled()'), /permission denied/);
});
await test('journal indisponible : la mise à la corbeille est annulée (pas d\'action sans trace)', async () => {
  const autre = await insertDossier(B, { title: 'Chantier 13 — atomicité' });
  await asSuperuser();
  await db.exec(`alter table public.audit_logs add constraint t13_journal_bloque check (action <> 'dossier_corbeille') not valid;`);
  try {
    await asUser(ADMIN, 'aal1');
    await rejects(
      q(`update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'x' where id = $1 returning id, deleted_at`, [autre, ADMIN]),
      /t13_journal_bloque|check constraint/,
    );
  } finally {
    await asSuperuser();
    await db.exec('alter table public.audit_logs drop constraint t13_journal_bloque;');
  }
  assert.equal((await etat13(autre)).deleted_at, null);
});
await test('super admin (sans MFA) : mise à la corbeille acceptée, relue, auditée par la base', async () => {
  const avant = await compteurs13();
  await asUser(ADMIN, 'aal1');
  // Même appel que la console et que la vue « Vos dossiers ».
  const rows = await q(
    `update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'Créé par erreur'
     where id = $1 returning id, deleted_at`,
    [cible13, ADMIN],
  );
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].deleted_at, null, 'deleted_at relu dans la réponse');
  // Relecture serveur distincte (comme l'interface avant de retirer la carte).
  const [relu] = await q('select deleted_at from public.dossiers where id = $1', [cible13]);
  assert.notEqual(relu.deleted_at, null);
  await asSuperuser();
  const d = await etat13();
  assert.equal(d.user_id, B);
  assert.equal(d.deleted_by, ADMIN);
  assert.equal(d.delete_reason, 'Créé par erreur');
  const logs = await q(`select actor_id, actor_role, target_user_id, metadata from public.audit_logs where action = 'dossier_corbeille' and resource_id = $1`, [cible13]);
  assert.equal(logs.length, 1, 'une entrée d\'audit écrite par la base');
  assert.equal(logs[0].actor_id, ADMIN);
  assert.equal(logs[0].actor_role, 'super_admin');
  assert.equal(logs[0].target_user_id, B);
  assert.equal(logs[0].metadata.source, 'base');
  assert.equal(logs[0].metadata.motif, 'Créé par erreur');
  // Soft delete : pièces, échéances, fichiers, quota (aucun recrédit) et
  // notifications strictement inchangés.
  assert.deepEqual(await compteurs13(), avant);
});
await test('dossier en corbeille : le propriétaire ne peut ni le restaurer ni le réattribuer', async () => {
  await asUser(B);
  await q('update public.dossiers set deleted_at = null, deleted_by = null, delete_reason = null where id = $1', [cible13]);
  await q('update public.dossiers set user_id = $2 where id = $1', [cible13, A]);
  const d = await etat13();
  assert.notEqual(d.deleted_at, null);
  assert.equal(d.user_id, B);
});
await test('super admin : changement de propriétaire toujours ignoré', async () => {
  await asUser(ADMIN, 'aal1');
  await q('update public.dossiers set user_id = $2 where id = $1', [cible13, ADMIN]);
  assert.equal((await etat13()).user_id, B);
});
await test('restauration (console) : auditée par la base, sans notification ni consommation', async () => {
  const avant = await compteurs13();
  await asUser(ADMIN, 'aal1');
  const rows = await q(
    'update public.dossiers set deleted_at = null, deleted_by = null, delete_reason = null where id = $1 returning deleted_at',
    [cible13],
  );
  assert.equal(rows[0].deleted_at, null);
  await asSuperuser();
  const logs = await q(`select actor_id, metadata from public.audit_logs where action = 'dossier_restaure' and resource_id = $1`, [cible13]);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].actor_id, ADMIN);
  assert.equal(logs[0].metadata.source, 'base');
  assert.deepEqual(await compteurs13(), avant);
});
await test('journal d\'audit : ni falsifiable par un client, ni modifiable ou effaçable par le super admin', async () => {
  await asUser(A, 'aal2');
  await rejects(
    q(`insert into public.audit_logs (actor_id, action, resource_type, resource_id) values ($1, 'dossier_restaure', 'dossier', $2)`, [A, cible13]),
    /row-level security/,
  );
  await asUser(ADMIN, 'aal1');
  await q(`update public.audit_logs set action = 'effacé' where resource_id = $1`, [cible13]);
  await q('delete from public.audit_logs where resource_id = $1', [cible13]);
  await asSuperuser();
  const actions = (await q('select action from public.audit_logs where resource_id = $1 order by created_at', [cible13])).map((r) => r.action);
  assert.deepEqual(actions, ['dossier_corbeille', 'dossier_restaure']);
});
await test('Storage : effacement d\'un fichier réservé au super admin (chemin de suppression définitive, inchangé)', async () => {
  await asUser(ADMIN, 'aal1');
  await q(`delete from storage.objects where bucket_id = 'documents' and name = $1`, [`${B}/purge/ancien.pdf`]);
  await asSuperuser();
  assert.equal((await q('select id from storage.objects where name = $1', [`${B}/purge/ancien.pdf`])).length, 0);
  assert.equal((await q('select id from storage.objects where name = $1', [`${B}/${cible13}/piece.pdf`])).length, 1, 'la corbeille n\'a jamais touché aux fichiers');
});

// ── Corbeille client (migration 20260919120000) ─────────────────────────────
const C = await newUser('c@test.fr');
const etatC = async (id) => {
  await asSuperuser();
  return (await q('select user_id, deleted_at, deleted_by, delete_reason from public.dossiers where id = $1', [id]))[0];
};
await test('client : met SON dossier à la corbeille — date et auteur imposés par la base', async () => {
  const cible = await insertDossier(C, { title: 'corbeille-client' });
  await asUser(C);
  await q(`update public.dossiers set deleted_at = '2000-01-01', deleted_by = $2, delete_reason = $3, user_id = $2 where id = $1`, [cible, A, 'x'.repeat(400)]);
  const d = await etatC(cible);
  assert.notEqual(d.deleted_at, null);
  assert.ok(new Date(d.deleted_at).getFullYear() >= 2026, 'date forcée à now()');
  assert.equal(d.deleted_by, C, 'auteur forcé au propriétaire');
  assert.equal(d.user_id, C, 'propriétaire inchangé');
  assert.equal(d.delete_reason.length, 300);
});
await test('client : restaure ce qu\'il a supprimé, sans consommation ni notification, audit « client »', async () => {
  const cible = await insertDossier(C, { title: 'corbeille-client-restauree' });
  await asSuperuser();
  const notifs = (await q('select id from public.admin_notifications where dossier_id = $1', [cible])).length;
  const conso = (await q('select id from public.dossier_submissions where dossier_id = $1', [cible])).length;
  await asUser(C);
  await q('update public.dossiers set deleted_at = now() where id = $1', [cible]);
  await q('update public.dossiers set deleted_at = null where id = $1', [cible]);
  const d = await etatC(cible);
  assert.equal(d.deleted_at, null);
  assert.equal(d.deleted_by, null);
  assert.equal((await q('select id from public.admin_notifications where dossier_id = $1', [cible])).length, notifs);
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = $1', [cible])).length, conso, 'aucun recrédit, aucune double consommation');
  const logs = await q(`select action, actor_role from public.audit_logs where resource_id = $1 order by created_at`, [cible]);
  assert.deepEqual(logs.map((l) => `${l.action}:${l.actor_role}`), ['dossier_corbeille:client', 'dossier_restaure:client']);
});
await test('client A : ni corbeille ni restauration sur le dossier de C (IDOR), même en AAL2', async () => {
  const cible = await insertDossier(C, { title: 'idor-corbeille' });
  for (const aal of ['aal1', 'aal2']) {
    await asUser(A, aal);
    await q('update public.dossiers set deleted_at = now(), deleted_by = $2 where id = $1', [cible, A]);
    assert.equal((await etatC(cible)).deleted_at, null);
  }
  await asUser(C);
  await q('update public.dossiers set deleted_at = now() where id = $1', [cible]);
  await asUser(A, 'aal2');
  await q('update public.dossiers set deleted_at = null where id = $1', [cible]);
  assert.notEqual((await etatC(cible)).deleted_at, null, 'A ne restaure pas le dossier de C');
  await asUser(A);
  assert.equal((await q('select id from public.dossiers where id = $1', [cible])).length, 0, 'A ne voit pas la corbeille de C');
});
await test('client : un dossier mis à la corbeille par l\'administration reste sous son contrôle', async () => {
  const cible = await insertDossier(C, { title: 'corbeille-admin' });
  await asUser(ADMIN, 'aal1');
  await q(`update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'moderation' where id = $1`, [cible, ADMIN]);
  await asUser(C);
  await q('update public.dossiers set deleted_at = null where id = $1', [cible]);
  const d = await etatC(cible);
  assert.notEqual(d.deleted_at, null);
  assert.equal(d.deleted_by, ADMIN);
  await asUser(C);
  assert.equal((await q('select id from public.dossiers where id = $1 and deleted_at is not null', [cible])).length, 1, 'visible dans SA corbeille');
});
await test('sonde client_trash_enabled : authentifié oui, anonyme refusé', async () => {
  await asUser(A);
  assert.equal((await q('select public.client_trash_enabled() as ok'))[0].ok, true);
  await asAnon();
  await rejects(q('select public.client_trash_enabled()'), /permission denied/);
});

// ── Matrice de suppression (mission 2026-09-20) ─────────────────────────────
// Mêmes requêtes que l'interface : corbeille = UPDATE de deleted_at relu ;
// suppression définitive = DELETE relu. Toutes les sessions sont en aal1.
console.log('Matrice de suppression admin / client A / client B (20260920120000)');
// Comptes dédiés : la garde anti-abus (RATE_LIMITED) plafonne à 10 validations
// par compte sur 10 minutes, déjà consommées par A et B plus haut.
const MA = await newUser('matrice-a@test.fr');
const MB = await newUser('matrice-b@test.fr');
const corbeille = (id, actor) =>
  q(`update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'test' where id = $1 returning id, deleted_at`, [id, actor]);
await test('client A et client B : chacun supprime SON dossier ; le dossier de l\'autre est refusé (0 ligne)', async () => {
  const deA = await insertDossier(MA, { title: 'matrice — dossier de A' });
  const deB = await insertDossier(MB, { title: 'matrice — dossier de B' });
  for (const [acteur, sien, autre] of [[MA, deA, deB], [MB, deB, deA]]) {
    await asUser(acteur);
    assert.equal((await corbeille(autre, acteur)).length, 0, 'corbeille du dossier d\'un tiers : 0 ligne');
    assert.equal((await q('delete from public.dossiers where id = $1 returning id', [autre])).length, 0, 'DELETE forgé sur un tiers : 0 ligne');
    const rows = await corbeille(sien, acteur);
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].deleted_at, null, 'son propre dossier part à la corbeille');
  }
  await asSuperuser();
  for (const [id, proprietaire] of [[deA, MA], [deB, MB]]) {
    const [d] = await q('select user_id, deleted_by from public.dossiers where id = $1', [id]);
    assert.equal(d.user_id, proprietaire);
    assert.equal(d.deleted_by, proprietaire, 'auteur imposé par la base');
  }
});
await test('owner_id forgé : un client ne s\'approprie pas le dossier d\'un tiers pour le supprimer', async () => {
  const deB = await insertDossier(MB, { title: 'matrice — appropriation' });
  await asUser(MA);
  await q('update public.dossiers set user_id = $2, deleted_at = now() where id = $1', [deB, MA]);
  await asSuperuser();
  const [d] = await q('select user_id, deleted_at from public.dossiers where id = $1', [deB]);
  assert.equal(d.user_id, MB);
  assert.equal(d.deleted_at, null);
});
await test('anonyme : ni corbeille ni suppression', async () => {
  const deA = await insertDossier(MA, { title: 'matrice — anonyme' });
  await asAnon();
  await rejects(q('update public.dossiers set deleted_at = now() where id = $1', [deA]), /permission denied|row-level security/);
  await rejects(q('delete from public.dossiers where id = $1', [deA]), /permission denied|row-level security/);
  await asSuperuser();
  assert.equal((await q('select deleted_at from public.dossiers where id = $1', [deA]))[0].deleted_at, null);
});
await test('admin (sans MFA) : met à la corbeille le dossier de A puis celui de B, et les restaure', async () => {
  const deA = await insertDossier(MA, { title: 'matrice — admin sur A' });
  const deB = await insertDossier(MB, { title: 'matrice — admin sur B' });
  await asUser(ADMIN, 'aal1');
  for (const id of [deA, deB]) {
    const rows = await corbeille(id, ADMIN);
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].deleted_at, null);
  }
  const restaures = await q('update public.dossiers set deleted_at = null, deleted_by = null, delete_reason = null where id = any($1) returning deleted_at', [[deA, deB]]);
  assert.deepEqual(restaures.map((r) => r.deleted_at), [null, null]);
  await asSuperuser();
  const logs = await q(`select action from public.audit_logs where resource_id = any($1) order by created_at`, [[deA, deB]]);
  assert.equal(logs.filter((l) => l.action === 'dossier_corbeille').length, 2, 'chaque mise à la corbeille est auditée');
  assert.equal(logs.filter((l) => l.action === 'dossier_restaure').length, 2);
});
await test('admin (sans MFA) : suppression définitive des dossiers de A et de B — cascades, aucun orphelin, quota conservé', async () => {
  const cibles = [];
  for (const proprietaire of [MA, MB]) {
    const id = await insertDossier(proprietaire, { title: 'matrice — suppression définitive' });
    await asUser(proprietaire);
    await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name) values ($1, $2, $3, 'piece.pdf')`, [id, proprietaire, `${proprietaire}/${id}/piece.pdf`]);
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Relance', current_date + 7)`, [id, proprietaire]);
    await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'note', 'Événement')`, [id, proprietaire]);
    await asUser(ADMIN, 'aal1');
    await q(`insert into public.admin_notes (target_user_id, dossier_id, author_id, body) values ($1, $2, $3, 'note interne')`, [proprietaire, id, ADMIN]);
    cibles.push(id);
  }
  await asSuperuser();
  const consoAvant = (await q('select id from public.dossier_submissions where user_id = any($1)', [[MA, MB]])).length;
  await asUser(ADMIN, 'aal1');
  for (const id of cibles) {
    assert.equal((await q('delete from public.dossiers where id = $1 returning id', [id])).length, 1);
  }
  await asSuperuser();
  for (const table of ['dossier_documents', 'dossier_deadlines', 'dossier_events', 'admin_notes']) {
    assert.equal((await q(`select id from public.${table} where dossier_id = any($1)`, [cibles])).length, 0, `${table} : aucune ligne orpheline`);
  }
  assert.equal((await q('select id from public.dossier_submissions where user_id = any($1)', [[MA, MB]])).length, consoAvant, 'registre de quota conservé (aucun recrédit)');
  assert.equal((await q('select id from public.dossier_submissions where dossier_id = any($1)', [cibles])).length, 0, 'registre détaché du dossier supprimé');
});

console.log('Lien court /v — clics agrégés');
await test('anon incrémente via la RPC seulement ; seul l’admin lit', async () => {
  await asAnon();
  await q(`select public.record_campaign_click('village-justice')`);
  await q(`select public.record_campaign_click('village-justice')`);
  await q(`select public.record_campaign_click('inconnue')`);
  await rejects(q('select * from public.campaign_clicks'), /permission denied/);
  await rejects(q(`insert into public.campaign_clicks (source, day, clicks) values ('village-justice', current_date, 999)`), /permission denied/);
  const A = await newUser('lecteur.clics@exemple.fr');
  await asUser(A);
  assert.equal((await q('select * from public.campaign_clicks')).length, 0, 'non-admin : aucune ligne');
  await rejects(q(`update public.campaign_clicks set clicks = 0`), /permission denied/);
  await asUser(ADMIN);
  const rows = await q('select source, clicks from public.campaign_clicks');
  assert.deepEqual(rows, [{ source: 'village-justice', clicks: 2 }], 'une ligne/jour, source inconnue ignorée');
  await asSuperuser();
  await q(`update public.campaign_clicks set clicks = 5000`);
  await asAnon();
  await q(`select public.record_campaign_click('village-justice')`);
  await asSuperuser();
  assert.equal((await q('select clicks from public.campaign_clicks'))[0].clicks, 5000, 'plafond journalier');
});

// ── Moteur documentaire IA (20261023120000) ──────────────────────────────────
async function asService() {
  await db.exec(`set role service_role; set request.jwt.claims = '{"role":"service_role"}';`);
}
const IA_A = await newUser('ia-a@test.local');
const IA_B = await newUser('ia-b@test.local');
const IA_DOSSIER_A = await insertDossier(IA_A, { title: 'Dossier IA A' });
const IA_DOSSIER_B = await insertDossier(IA_B, { title: 'Dossier IA B' });

await test('IA : activation refusée sans abonnement, par un tiers, et en anonyme', async () => {
  await asUser(IA_A);
  await rejects(q('select public.enable_ai_processing($1, $2)', [IA_DOSSIER_A, 'ia-2026-10']), /SUBSCRIPTION_REQUIRED/);
  await asAnon();
  await rejects(q('select public.enable_ai_processing($1, $2)', [IA_DOSSIER_A, 'ia-2026-10']), /AUTH_REQUIRED|permission denied/);
  await subscribe(IA_B, 'essentiel');
  await asUser(IA_B);
  await rejects(q('select public.enable_ai_processing($1, $2)', [IA_DOSSIER_A, 'ia-2026-10']), /FORBIDDEN/);
  await asSuperuser();
  assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [IA_DOSSIER_A])).length, 0, 'aucun travail créé');
});

await test('IA : rien n\'est mis en file pour un dossier non activé ; impossible d\'activer en écrivant la table', async () => {
  await asUser(IA_A);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'piece.pdf', 'piece')`, [IA_DOSSIER_A, IA_A, `${IA_A}/${IA_DOSSIER_A}/piece.pdf`]);
  await rejects(q('insert into public.dossier_ai_settings (dossier_id, user_id, enabled_at) values ($1, $2, now())', [IA_DOSSIER_A, IA_A]), /row-level security|permission denied/);
  await asSuperuser();
  assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [IA_DOSSIER_A])).length, 0);
});

await test('IA : activation par le titulaire abonné → trace, pièces existantes en file, consolidation temporisée unique', async () => {
  await subscribe(IA_A, 'essentiel');
  await asUser(IA_A);
  await q('select public.enable_ai_processing($1, $2)', [IA_DOSSIER_A, 'ia-2026-10']);
  const [s] = await q('select enabled_at, enabled_by, terms_version from public.dossier_ai_settings where dossier_id = $1', [IA_DOSSIER_A]);
  assert.ok(s.enabled_at);
  assert.equal(s.enabled_by, IA_A);
  assert.equal(s.terms_version, 'ia-2026-10');
  assert.equal((await q(`select 1 from public.dossier_events where dossier_id = $1 and type = 'ia_activee'`, [IA_DOSSIER_A])).length, 1);
  // Deuxième pièce : extraction propre + la MÊME consolidation (repoussée), jamais deux.
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'piece2.pdf', 'piece')`, [IA_DOSSIER_A, IA_A, `${IA_A}/${IA_DOSSIER_A}/piece2.pdf`]);
  // Un livrable déposé par l'admin n'entraîne aucune extraction.
  await asSuperuser();
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'livrable.pdf', 'deliverable')`, [IA_DOSSIER_A, IA_A, `${IA_A}/${IA_DOSSIER_A}/deliverable-x.pdf`]);
  const jobs = await q(`select kind, status, run_after > now() as differe from public.ai_jobs where dossier_id = $1 order by kind`, [IA_DOSSIER_A]);
  assert.deepEqual(jobs.map((j) => j.kind), ['consolidate', 'extract', 'extract']);
  assert.equal(jobs[0].differe, true, 'consolidation temporisée');
  // Isolation : B ne voit ni les réglages ni les travaux de A.
  await asUser(IA_B);
  assert.equal((await q('select 1 from public.dossier_ai_settings where dossier_id = $1', [IA_DOSSIER_A])).length, 0);
  assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [IA_DOSSIER_A])).length, 0);
  await asUser(IA_A);
  assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [IA_DOSSIER_A])).length, 3);
});

await test('IA : réclamation réservée au service role ; bail, tentatives bornées, backoff, requeue des baux expirés', async () => {
  await asUser(IA_A);
  await rejects(q(`select * from public.ai_claim_jobs('w', 5)`), /FORBIDDEN|permission denied/);
  await asAnon();
  await rejects(q(`select * from public.ai_claim_jobs('w', 5)`), /FORBIDDEN|permission denied/);
  await asService();
  const claimed = await q(`select id, kind, status, attempts, locked_by from public.ai_claim_jobs('w1', 5)`);
  assert.deepEqual(claimed.map((j) => j.kind), ['extract', 'extract'], 'la consolidation temporisée n\'est pas encore réclamable');
  assert.ok(claimed.every((j) => j.status === 'running' && j.attempts === 1 && j.locked_by === 'w1'));
  assert.equal((await q(`select id from public.ai_claim_jobs('w2', 5)`)).length, 0, 'un travail réclamé ne l\'est pas deux fois');
  const [j1, j2] = claimed;
  await q('select public.ai_finish_job($1, true)', [j1.id]);
  await q('select public.ai_finish_job($1, false, $2)', [j2.id, 'panne fournisseur']);
  let rows = await q('select id, status, attempts, last_error, run_after > now() as differe from public.ai_jobs where id = any($1) order by status', [[j1.id, j2.id]]);
  assert.deepEqual(rows.map((r) => [r.status, r.attempts]), [['done', 1], ['queued', 1]]);
  assert.equal(rows[1].last_error, 'panne fournisseur');
  assert.equal(rows[1].differe, true, 'backoff');
  // Bail expiré : le travail retourne en file au prochain passage.
  await q(`update public.ai_jobs set run_after = now() - interval '1 minute' where id = $1`, [j2.id]);
  await q(`select id from public.ai_claim_jobs('w3', 5)`);
  await q(`update public.ai_jobs set lease_until = now() - interval '1 minute' where id = $1`, [j2.id]);
  const again = await q(`select id, attempts from public.ai_claim_jobs('w4', 5)`);
  assert.deepEqual(again.map((r) => [r.id, r.attempts]), [[j2.id, 3]]);
  await q('select public.ai_finish_job($1, false, $2)', [j2.id, 'troisième échec']);
  rows = await q('select status, finished_at is not null as fini from public.ai_jobs where id = $1', [j2.id]);
  assert.deepEqual(rows, [{ status: 'failed', fini: true }], 'max_attempts atteint');
});

await test('IA : extractions et analyses écrites par le service, lues par le seul titulaire ; coût mensuel', async () => {
  await asSuperuser();
  const [doc] = await q(`select id from public.dossier_documents where dossier_id = $1 and kind = 'piece' limit 1`, [IA_DOSSIER_A]);
  await asService();
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, data, cost_cents) values ($1, $2, $3, 'ok', 'claude-opus-5-5', '{"summary":"x"}', 12.5)`, [IA_DOSSIER_A, IA_A, doc.id]);
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, cost_cents) values ($1, $2, 1, '{"summary_short":"y"}', 7.5)`, [IA_DOSSIER_A, IA_A]);
  assert.equal(Number((await q('select public.ai_month_cost_cents($1) as c', [IA_A]))[0].c), 20);
  // Console privée (20261102) : une analyse non publiée n'existe pas pour le titulaire.
  await asUser(IA_A);
  assert.equal((await q('select 1 from public.ai_analyses where dossier_id = $1', [IA_DOSSIER_A])).length, 0, 'analyse en attente invisible du titulaire');
  await asService();
  await q(`update public.ai_analyses set review_status = 'published', published_at = now() where dossier_id = $1 and revision = 1`, [IA_DOSSIER_A]);
  await asUser(IA_A);
  assert.equal((await q('select 1 from public.ai_analyses where dossier_id = $1', [IA_DOSSIER_A])).length, 1, 'analyse publiée visible');
  await rejects(q(`insert into public.ai_analyses (dossier_id, user_id, revision, data) values ($1, $2, 2, '{}')`, [IA_DOSSIER_A, IA_A]), /row-level security|permission denied/);
  await rejects(q('select public.ai_month_cost_cents($1)', [IA_A]), /permission denied/);
  await asUser(IA_B);
  assert.equal((await q('select 1 from public.ai_analyses where dossier_id = $1', [IA_DOSSIER_A])).length, 0);
  assert.equal((await q('select 1 from public.ai_extractions where dossier_id = $1', [IA_DOSSIER_A])).length, 0);
});

await test('IA : échéances — l\'upsert du worker respecte les corrections humaines', async () => {
  await asService();
  await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date, ai_key) values ($1, $2, 'Réponse', '2026-11-03', '2026-11-03:reponse')`, [IA_DOSSIER_A, IA_A]);
  await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date, ai_key) values ($1, $2, 'Audience', '2026-12-01', '2026-12-01:audience')`, [IA_DOSSIER_A, IA_A]);
  // Échéance manuelle (sans clé) : jamais en conflit.
  await asUser(IA_A);
  await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Perso', '2026-11-20')`, [IA_DOSSIER_A, IA_A]);
  await q(`update public.dossier_deadlines set due_date = '2026-11-05' where dossier_id = $1 and ai_key = '2026-11-03:reponse'`, [IA_DOSSIER_A]);
  await asService();
  const edited = await q(`select ai_key, user_edited from public.dossier_deadlines where dossier_id = $1 and ai_key is not null order by ai_key`, [IA_DOSSIER_A]);
  assert.deepEqual(edited, [{ ai_key: '2026-11-03:reponse', user_edited: true }, { ai_key: '2026-12-01:audience', user_edited: false }]);
  // Réanalyse : le worker ne touche pas la ligne corrigée, met à jour l'autre.
  const frozen = (await q(`select ai_key from public.dossier_deadlines where dossier_id = $1 and user_edited`, [IA_DOSSIER_A])).map((r) => r.ai_key);
  const rows = [['2026-11-03:reponse', 'Réponse (v2)', '2026-11-03'], ['2026-12-01:audience', 'Audience (v2)', '2026-12-01']].filter((r) => !frozen.includes(r[0]));
  for (const [key, title, date] of rows) {
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, ai_key, title, due_date) values ($1, $2, $3, $4, $5)
             on conflict (dossier_id, ai_key) do update set title = excluded.title, due_date = excluded.due_date`, [IA_DOSSIER_A, IA_A, key, title, date]);
  }
  const after = await q(`select title, due_date::text as d from public.dossier_deadlines where dossier_id = $1 and ai_key is not null order by ai_key`, [IA_DOSSIER_A]);
  assert.deepEqual(after, [{ title: 'Réponse', d: '2026-11-05' }, { title: 'Audience (v2)', d: '2026-12-01' }]);
});

await test('IA : désactivation → travaux annulés, plus aucune mise en file', async () => {
  await asUser(IA_A);
  await q('select public.disable_ai_processing($1)', [IA_DOSSIER_A]);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'piece3.pdf', 'piece')`, [IA_DOSSIER_A, IA_A, `${IA_A}/${IA_DOSSIER_A}/piece3.pdf`]);
  await asSuperuser();
  const open = await q(`select 1 from public.ai_jobs where dossier_id = $1 and status in ('queued','running')`, [IA_DOSSIER_A]);
  assert.equal(open.length, 0);
  assert.equal((await q('select enabled_at from public.dossier_ai_settings where dossier_id = $1', [IA_DOSSIER_A]))[0].enabled_at, null);
  assert.equal((await q(`select 1 from public.dossier_events where dossier_id = $1 and type = 'ia_desactivee'`, [IA_DOSSIER_A])).length, 1);
  // Le dossier B, jamais activé, n'a rien.
  assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [IA_DOSSIER_B])).length, 0);
});

// ── Moteur IA : corrections, clôture, notifications, volume ─────────────────
const IA_C = await newUser('ia-c@test.local');
await subscribe(IA_C, 'essentiel');
const IA_DOSSIER_C = await insertDossier(IA_C, { title: 'Dossier IA C' });
async function addPiece(userId, dossierId, name) {
  await asUser(userId);
  const [r] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, $4, 'piece') returning id`, [dossierId, userId, `${userId}/${dossierId}/${name}`, name]);
  return r.id;
}
const openJobs = async (dossierId, kind) => {
  await asSuperuser();
  return (await q(`select id from public.ai_jobs where dossier_id = $1 and kind = $2 and status in ('queued','running')`, [dossierId, kind])).length;
};

await test('IA : bail expiré au-delà du maximum de tentatives → échec définitif (jamais de boucle infinie)', async () => {
  await addPiece(IA_C, IA_DOSSIER_C, 'c1.pdf');
  await asUser(IA_C);
  await q('select public.enable_ai_processing($1, $2)', [IA_DOSSIER_C, 'ia-2026-10']);
  await asSuperuser();
  const [j] = await q(`select id from public.ai_jobs where dossier_id = $1 and kind = 'extract'`, [IA_DOSSIER_C]);
  await q(`update public.ai_jobs set status = 'running', attempts = 3, lease_until = now() - interval '1 minute' where id = $1`, [j.id]);
  await asService();
  const claimed = await q(`select id from public.ai_claim_jobs('w', 5)`);
  assert.ok(!claimed.some((c) => c.id === j.id), 'non réclamé à nouveau');
  await asSuperuser();
  const [row] = await q('select status, last_error from public.ai_jobs where id = $1', [j.id]);
  assert.equal(row.status, 'failed');
  assert.match(row.last_error, /interrompu/);
});

await test('IA : corrections de chronologie — append-only, auteur imposé, isolation, rendu sans appel IA', async () => {
  await asUser(IA_C);
  await q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason, created_by, author_role) values ($1, $2, '2026-09-20:relance', '2026-09-22', 'cachet de la poste', $3, 'equipe')`, [IA_DOSSIER_C, IA_C, ADMIN]);
  await rejects(q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, reason) values ($1, $2, 'k', 'x')`, [IA_DOSSIER_C, IA_C]), /check/);
  await rejects(q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason) values ($1, $2, 'k', 'demain', 'motif ok')`, [IA_DOSSIER_C, IA_C]), /check/);
  const [o] = await q('select created_by, author_role from public.ai_event_overrides where dossier_id = $1', [IA_DOSSIER_C]);
  assert.deepEqual(o, { created_by: IA_C, author_role: 'titulaire' }, 'auteur et rôle imposés par la base');
  assert.equal((await q(`update public.ai_event_overrides set reason = 'réécrit' where dossier_id = $1 returning id`, [IA_DOSSIER_C])).length, 0, 'aucune réécriture');
  assert.equal((await q('delete from public.ai_event_overrides where dossier_id = $1 returning id', [IA_DOSSIER_C])).length, 0, 'aucune suppression');
  assert.equal(await openJobs(IA_DOSSIER_C, 'render'), 1, 'rendu temporisé mis en file');
  // Tiers : ni lecture ni écriture ; owner_id forgé refusé.
  await asUser(IA_B);
  assert.equal((await q('select 1 from public.ai_event_overrides where dossier_id = $1', [IA_DOSSIER_C])).length, 0);
  await rejects(q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, reason) values ($1, $2, 'k', 'motif tiers')`, [IA_DOSSIER_C, IA_C]), /row-level security/);
  await rejects(q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, reason) values ($1, $2, 'k', 'motif forgé')`, [IA_DOSSIER_C, IA_B]), /row-level security/);
  // Administration : correction tracée comme « équipe ».
  await asUser(ADMIN);
  await q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, hidden, reason) values ($1, $2, '2026-09-20:relance', true, 'doublon de pièce')`, [IA_DOSSIER_C, IA_C]);
  await asSuperuser();
  assert.deepEqual((await q('select author_role from public.ai_event_overrides where dossier_id = $1 order by created_at', [IA_DOSSIER_C])).map((r) => r.author_role), ['titulaire', 'equipe']);
});

await test('IA : clôture (titulaire ou admin) → travaux annulés et plus rien en file ; réouverture → reprise des seules pièces non lues', async () => {
  await asService();
  const [p1] = await q(`select id from public.dossier_documents where dossier_id = $1 and kind = 'piece'`, [IA_DOSSIER_C]);
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status) values ($1, $2, $3, 'ok') on conflict (document_id) do nothing`, [IA_DOSSIER_C, IA_C, p1.id]);
  await asUser(IA_B);
  await rejects(q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'dossier_cloture', 'x')`, [IA_DOSSIER_C, IA_C]), /row-level security/);
  await asUser(IA_C);
  await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'dossier_cloture', 'Dossier clôturé')`, [IA_DOSSIER_C, IA_C]);
  assert.equal(await openJobs(IA_DOSSIER_C, 'render'), 0, 'travaux en attente annulés');
  await addPiece(IA_C, IA_DOSSIER_C, 'c2.pdf');
  assert.equal(await openJobs(IA_DOSSIER_C, 'extract'), 0, 'rien en file pour un dossier clôturé');
  await asUser(IA_C);
  await rejects(q('select public.enable_ai_processing($1, $2)', [IA_DOSSIER_C, 'ia-2026-10']), /DOSSIER_CLOTURE/);
  await rejects(q('select public.dossier_is_closed($1)', [IA_DOSSIER_C]), /permission denied/);
  // Réouverture par l'administration : seule la pièce jamais lue est reprise.
  await new Promise((r) => setTimeout(r, 5));
  await asUser(ADMIN);
  await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'dossier_rouvert', 'Dossier rouvert')`, [IA_DOSSIER_C, IA_C]);
  await asSuperuser();
  const ex = await q(`select d.file_name from public.ai_jobs j join public.dossier_documents d on d.id = j.document_id where j.dossier_id = $1 and j.kind = 'extract' and j.status = 'queued'`, [IA_DOSSIER_C]);
  assert.deepEqual(ex.map((r) => r.file_name), ['c2.pdf']);
  assert.equal(await openJobs(IA_DOSSIER_C, 'consolidate'), 1);
});

await test('IA : registre des notifications — un seul e-mail par dossier et révision ; lecture par le seul titulaire', async () => {
  await asService();
  await q(`insert into public.ai_notifications (dossier_id, user_id, kind, revision) values ($1, $2, 'client_livrables_disponibles', 1)`, [IA_DOSSIER_C, IA_C]);
  await rejects(q(`insert into public.ai_notifications (dossier_id, user_id, kind, revision) values ($1, $2, 'client_livrables_disponibles', 1)`, [IA_DOSSIER_C, IA_C]), /duplicate key/);
  await rejects(q(`insert into public.ai_notifications (dossier_id, user_id, kind, revision) values ($1, $2, 'mise_en_demeure_tiers', 2)`, [IA_DOSSIER_C, IA_C]), /check/);
  await asUser(IA_C);
  assert.equal((await q('select 1 from public.ai_notifications where dossier_id = $1', [IA_DOSSIER_C])).length, 1);
  await rejects(q(`insert into public.ai_notifications (dossier_id, user_id, kind, revision) values ($1, $2, 'client_livrables_disponibles', 9)`, [IA_DOSSIER_C, IA_C]), /row-level security/);
  await asUser(IA_B);
  assert.equal((await q('select 1 from public.ai_notifications where dossier_id = $1', [IA_DOSSIER_C])).length, 0);
});

await test('IA : dossier de 190 pièces → 190 extractions + 1 consolidation, réclamation par lots sans doublon', async () => {
  const D = await insertDossier(IA_C, { title: 'Dossier volumineux' });
  await asUser(IA_C);
  await q('select public.enable_ai_processing($1, $2)', [D, 'ia-2026-10']);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind)
           select $1::uuid, $2::uuid, $2::text || '/' || $1::text || '/p' || g || '.pdf', 'p' || g || '.pdf', 'piece' from generate_series(1, 190) g`, [D, IA_C]);
  assert.equal(await openJobs(D, 'extract'), 190);
  assert.equal(await openJobs(D, 'consolidate'), 1, 'une seule consolidation, temporisée');
  await asUser(IA_C);
  await q('select public.enable_ai_processing($1, $2)', [D, 'ia-2026-10']);
  assert.equal(await openJobs(D, 'extract'), 190, 'réactivation : aucun doublon');
  await asService();
  const seen = new Set();
  // 20261130130000 : les lots sont bornés par compte — chaque travail est terminé avant la réclamation suivante.
  for (let i = 0; i < 200; i++) {
    const lot = await q(`select id from public.ai_claim_jobs('lot', 20)`);
    if (!lot.length) break;
    for (const r of lot) {
      assert.ok(!seen.has(r.id), 'jamais réclamé deux fois');
      seen.add(r.id);
      await q('select public.ai_finish_job($1, true)', [r.id]);
    }
  }
  assert.ok(seen.size >= 190, `${seen.size} travaux réclamés`);
});



// ── Console IA privée (20261102) : relecture, publication contrôlée, RPC admin ──
const PV_A = await newUser('pv-a@test.local');
const PV_B = await newUser('pv-b@test.local');
const PV_ADMIN = await newUser('pv-admin@test.local');
await asSuperuser();
await q(`insert into public.app_admins (user_id, role) values ($1, 'support')`, [PV_ADMIN]);
// Le test « retour arrière niveau 1 » ci-dessus a neutralisé le moteur : on le réarme pour ces tests.
await q('grant execute on function public.enable_ai_processing(uuid, text) to authenticated');
const PV_D = await insertDossier(PV_A, { title: 'Dossier relecture' });
await subscribe(PV_A, 'essentiel');
const pvPiece = await addPiece(PV_A, PV_D, 'contrat.pdf');

await test('Console IA : RPC réservées à l’administration (titulaire, tiers, anonyme refusés)', async () => {
  await asUser(PV_A);
  await rejects(q(`select public.ai_set_review_mode($1, 'auto')`, [PV_D]), /FORBIDDEN/);
  await rejects(q(`select public.ai_approve_revision($1, 1, null)`, [PV_D]), /FORBIDDEN/);
  await rejects(q(`select public.ai_reject_revision($1, 1, 'motif')`, [PV_D]), /FORBIDDEN/);
  assert.equal((await q('select * from public.ai_admin_overview()')).length, 0, 'vue vide pour un non-admin');
  assert.equal((await q('select * from public.ai_admin_month_cost()')).length, 0);
  await asUser(PV_B);
  await rejects(q(`select public.ai_set_review_mode($1, 'auto')`, [PV_D]), /FORBIDDEN/);
  await asAnon();
  await rejects(q(`select public.ai_set_review_mode($1, 'auto')`, [PV_D]), /AUTH_REQUIRED|permission denied/);
});

await test('Console IA : mode de relecture posé par l’admin sans activer le moteur ; manuel par défaut', async () => {
  await asUser(PV_ADMIN);
  await q(`select public.ai_set_review_mode($1, 'auto')`, [PV_D]);
  await rejects(q(`select public.ai_set_review_mode($1, 'n_importe_quoi')`, [PV_D]), /MODE_INVALIDE/);
  await asSuperuser();
  const [s] = await q('select enabled_at, review_mode from public.dossier_ai_settings where dossier_id = $1', [PV_D]);
  assert.equal(s.enabled_at, null, 'le mode ne vaut pas activation');
  assert.equal(s.review_mode, 'auto');
  assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [PV_D])).length, 0, 'aucun travail créé');
  await asUser(PV_ADMIN);
  await q(`select public.ai_set_review_mode($1, 'manual')`, [PV_D]);
  await asUser(PV_A);
  await q('select public.enable_ai_processing($1, $2)', [PV_D, 'ia-2026-10']);
  await asSuperuser();
  const [s2] = await q('select enabled_at, review_mode from public.dossier_ai_settings where dossier_id = $1', [PV_D]);
  assert.ok(s2.enabled_at, 'activation conservée');
  assert.equal(s2.review_mode, 'manual', 'activation ne réinitialise pas le mode');
  assert.equal((await q(`select 1 from public.audit_logs where action = 'ia_mode_relecture' and resource_id = $1::text`, [PV_D])).length, 2, 'journalisé');
});

await test('Console IA : l’admin ne peut activer qu’avec une référence d’accord écrit, conservée et journalisée', async () => {
  const D2 = await insertDossier(PV_B, { title: 'Dossier accord écrit' });
  await asUser(PV_ADMIN);
  await rejects(q('select public.enable_ai_processing($1, $2)', [D2, 'ia-2026-10']), /FORBIDDEN/, 'la RPC titulaire refuse un admin');
  await rejects(q('select public.ai_admin_enable($1, $2, $3)', [D2, 'ia-2026-10', 'ok']), /CONSENTEMENT_REQUIS/);
  await q('select public.ai_admin_enable($1, $2, $3)', [D2, 'ia-2026-10', 'Courriel du titulaire du 2 novembre 2026']);
  await asUser(PV_B);
  await rejects(q('select public.ai_admin_enable($1, $2, $3)', [D2, 'ia-2026-10', 'Courriel du titulaire du 2 novembre 2026']), /FORBIDDEN/);
  await asSuperuser();
  const [s] = await q('select enabled_at, enabled_by, consent_reference from public.dossier_ai_settings where dossier_id = $1', [D2]);
  assert.ok(s.enabled_at);
  assert.equal(s.enabled_by, PV_ADMIN);
  assert.equal(s.consent_reference, 'Courriel du titulaire du 2 novembre 2026');
  assert.equal((await q(`select 1 from public.audit_logs where action = 'ia_activation_admin' and resource_id = $1::text`, [D2])).length, 1);
  assert.equal((await q(`select 1 from public.dossier_events where dossier_id = $1 and type = 'ia_activee'`, [D2])).length, 1);
});

await test('Console IA : livrables en attente invisibles du titulaire (table ET statut), visibles de l’admin', async () => {
  await asService();
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, cost_cents) values ($1, $2, 1, '{"summary_short":"brouillon"}', 3)`, [PV_D, PV_A]);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, generated_by, ai_revision, review_status)
           values ($1, $2, $3, 'synthese.pdf', 'deliverable', 'ai', 1, 'pending')`, [PV_D, PV_A, `ai-review/${PV_A}/${PV_D}/deliverable-1-synthese.pdf`]);
  await asUser(PV_A);
  assert.equal((await q(`select 1 from public.dossier_documents where dossier_id = $1 and kind = 'deliverable'`, [PV_D])).length, 0, 'livrable en attente caché');
  assert.equal((await q(`select 1 from public.dossier_documents where id = $1`, [pvPiece])).length, 1, 'les pièces restent visibles');
  assert.equal((await q('select 1 from public.ai_analyses where dossier_id = $1', [PV_D])).length, 0, 'analyse en attente cachée');
  await asUser(PV_ADMIN);
  assert.equal((await q(`select 1 from public.dossier_documents where dossier_id = $1 and kind = 'deliverable'`, [PV_D])).length, 1, 'admin voit le livrable');
  const rows = await q('select * from public.ai_admin_overview() where dossier_id = $1', [PV_D]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].review_mode, 'manual');
  assert.equal(rows[0].pending_revision, 1);
  assert.equal(rows[0].last_review_status, 'pending');
  assert.equal(rows[0].pieces, 1);
  const [cost] = await q('select * from public.ai_admin_month_cost()');
  assert.ok(Number(cost.analysis_cents) >= 3);
});

await test('Console IA : approbation → travail publish unique, puis publication par le worker rend tout visible', async () => {
  await asUser(PV_ADMIN);
  await q('select public.ai_approve_revision($1, 1, $2)', [PV_D, 'relu, conforme']);
  await q('select public.ai_approve_revision($1, 1, null)', [PV_D]); // idempotent
  await asSuperuser();
  const jobs = await q(`select kind, status, revision from public.ai_jobs where dossier_id = $1 and kind = 'publish'`, [PV_D]);
  assert.deepEqual(jobs, [{ kind: 'publish', status: 'queued', revision: 1 }]);
  const [a] = await q('select review_status, reviewed_by, review_note from public.ai_analyses where dossier_id = $1 and revision = 1', [PV_D]);
  assert.equal(a.review_status, 'approved');
  assert.equal(a.reviewed_by, PV_ADMIN);
  assert.equal(a.review_note, 'relu, conforme');
  await asUser(PV_A);
  assert.equal((await q(`select 1 from public.dossier_documents where dossier_id = $1 and kind = 'deliverable'`, [PV_D])).length, 0, 'toujours caché avant publication effective');
  // Le worker (service) réclame le travail et publie.
  await asService();
  const claimed = await q(`select id, kind, revision from public.ai_claim_jobs('t', 5)`);
  const pub = claimed.find((j) => j.kind === 'publish' && j.revision === 1);
  assert.ok(pub, 'travail publish réclamé');
  await q(`update public.dossier_documents set review_status = 'approved', file_path = replace(file_path, 'ai-review/', '') where dossier_id = $1 and ai_revision = 1`, [PV_D]);
  await q(`update public.ai_analyses set review_status = 'published', published_at = now() where dossier_id = $1 and revision = 1`, [PV_D]);
  await q('select public.ai_finish_job($1, true)', [pub.id]);
  await asUser(PV_A);
  assert.equal((await q(`select 1 from public.dossier_documents where dossier_id = $1 and kind = 'deliverable'`, [PV_D])).length, 1, 'livrable publié visible');
  assert.equal((await q('select 1 from public.ai_analyses where dossier_id = $1', [PV_D])).length, 1, 'analyse publiée visible');
  await asUser(PV_B);
  assert.equal((await q(`select 1 from public.dossier_documents where dossier_id = $1`, [PV_D])).length, 0, 'tiers : rien');
  await asUser(PV_ADMIN);
  await rejects(q('select public.ai_reject_revision($1, 1, $2)', [PV_D, 'trop tard']), /DEJA_PUBLIEE/);
});

await test('Console IA : rejet motivé → révision et livrables marqués rejetés, travail publish annulé, titulaire ne voit rien', async () => {
  await asService();
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data) values ($1, $2, 2, '{"summary_short":"v2"}')`, [PV_D, PV_A]);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, generated_by, ai_revision, review_status)
           values ($1, $2, $3, 'synthese.pdf', 'deliverable', 'ai', 2, 'pending')`, [PV_D, PV_A, `ai-review/${PV_A}/${PV_D}/deliverable-2-synthese.pdf`]);
  await asUser(PV_ADMIN);
  await rejects(q('select public.ai_reject_revision($1, 2, $2)', [PV_D, '']), /MOTIF_REQUIS/);
  await q('select public.ai_approve_revision($1, 2, null)', [PV_D]);
  await q('select public.ai_reject_revision($1, 2, $2)', [PV_D, 'citations non vérifiables']);
  await asSuperuser();
  const [a] = await q('select review_status, review_note from public.ai_analyses where dossier_id = $1 and revision = 2', [PV_D]);
  assert.equal(a.review_status, 'rejected');
  const [doc] = await q('select review_status, file_path from public.dossier_documents where dossier_id = $1 and ai_revision = 2', [PV_D]);
  assert.equal(doc.review_status, 'rejected');
  assert.match(doc.file_path, /^ai-review\//, 'fichier jamais déplacé');
  assert.equal((await q(`select 1 from public.ai_jobs where dossier_id = $1 and kind = 'publish' and revision = 2 and status = 'cancelled'`, [PV_D])).length, 1);
  await asUser(PV_A);
  assert.equal((await q(`select 1 from public.dossier_documents where dossier_id = $1 and ai_revision = 2`, [PV_D])).length, 0);
  // La révision publiée (1) reste visible.
  assert.equal((await q(`select revision from public.ai_analyses where dossier_id = $1`, [PV_D])).map((r) => r.revision).join(), '1');
});

await test('Console IA : relance d’un travail en échec réservée à l’admin, compteur remis à zéro', async () => {
  await asService();
  const [j] = await q(`insert into public.ai_jobs (dossier_id, user_id, kind, document_id, status, attempts, last_error, finished_at)
                       values ($1, $2, 'extract', $3, 'failed', 3, 'erreur réseau', now()) returning id`, [PV_D, PV_A, pvPiece]);
  await asUser(PV_A);
  await rejects(q('select public.ai_retry_job($1)', [j.id]), /FORBIDDEN/);
  await asUser(PV_ADMIN);
  // Une extraction de la même pièce est déjà en file (activation) : relance refusée tant qu'elle est ouverte.
  await rejects(q('select public.ai_retry_job($1)', [j.id]), /TRAVAIL_DEJA_EN_FILE/);
  await asService();
  await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where dossier_id = $1 and status in ('queued','running')`, [PV_D]);
  await asUser(PV_ADMIN);
  await q('select public.ai_retry_job($1)', [j.id]);
  await rejects(q('select public.ai_retry_job($1)', [j.id]), /TRAVAIL_NON_ECHOUE/);
  await asSuperuser();
  const [r] = await q('select status, attempts, last_error, run_after <= now() as pret from public.ai_jobs where id = $1', [j.id]);
  assert.equal(r.status, 'queued');
  assert.equal(r.attempts, 0);
  assert.equal(r.last_error, null);
  assert.equal(r.pret, true);
  const ov = await q('select jobs_open, jobs_failed from public.ai_admin_overview() where dossier_id = $1', [PV_D]).catch(() => []);
  await asUser(PV_ADMIN);
  const [o] = await q('select jobs_open, jobs_failed from public.ai_admin_overview() where dossier_id = $1', [PV_D]);
  assert.ok(o.jobs_open >= 1);
  assert.equal(o.jobs_failed, 0);
  void ov;
});

await test('IA : plafond global mensuel — lisible par le worker seul, total exact tous comptes', async () => {
  await asUser(IA_A);
  await rejects(q('select public.ai_global_month_cost_cents()'), /permission denied/);
  await asAnon();
  await rejects(q('select public.ai_global_month_cost_cents()'), /permission denied/);
  await asSuperuser();
  const [attendu] = await q(`select coalesce((select sum(cost_cents) from public.ai_extractions where created_at >= date_trunc('month', now())), 0)
    + coalesce((select sum(cost_cents) from public.ai_analyses where created_at >= date_trunc('month', now())), 0) as n`);
  await asService();
  const [r] = await q('select public.ai_global_month_cost_cents() as n');
  assert.equal(Number(r.n), Number(attendu.n));
});

await test('IA : bilan de santé quotidien — écrit par la tâche planifiée seule, lu par l’admin seul, chiffres exacts', async () => {
  await asUser(IA_A);
  await rejects(q('select public.ai_health_snapshot()'), /permission denied/);
  await asService();
  await q('select public.ai_health_snapshot()');
  await q('select public.ai_health_snapshot()'); // rejouable : une ligne par jour
  await asSuperuser();
  const [attendu] = await q(`select count(*) filter (where status = 'failed' and updated_at >= now() - interval '1 day')::int as f,
                                    count(*) filter (where status in ('queued','running'))::int as o from public.ai_jobs`);
  await asUser(ADMIN);
  const rows = await q('select jobs_failed, jobs_open, needs_action from public.ai_health_reports where day = current_date');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].jobs_failed, attendu.f);
  assert.equal(rows[0].jobs_open, attendu.o);
  await asUser(IA_A);
  assert.equal((await q('select * from public.ai_health_reports')).length, 0, 'client : aucune lecture');
});

// ── Quotas IA par offre (migration 20261118) ────────────────────────────────
await test('IA : quotas par offre — résolution offre/dérogation, décompte, rôles, cloisonnement', async () => {
  const QA = await newUser('quota-a@test.local');
  const QB = await newUser('quota-b@test.local');
  // Fonctions de décompte : rôle serveur seul ; get_my_ai_quota : titulaire.
  await asUser(QA);
  await rejects(q('select * from public.ai_quota_state($1)', [QA]), /permission denied/);
  await rejects(q('select public.ai_quota_allows_pages($1, 1)', [QA]), /permission denied/);
  await rejects(q(`select public.ai_consume_action($1, null, 'question')`, [QA]), /permission denied/);
  const [none] = await q('select * from public.get_my_ai_quota()');
  assert.equal(none.pages_limit, null, 'sans abonnement : aucune limite applicable (moteur déjà inaccessible)');
  // Offre Essentiel : 50 pages, 0 action (grille proposée).
  await subscribe(QA, 'essentiel');
  await asUser(QA);
  const [ess] = await q('select * from public.get_my_ai_quota()');
  assert.equal(ess.pages_limit, 50);
  assert.equal(ess.actions_limit, 0);
  assert.equal(ess.pages_used, 0);
  // 48 pages consommées (extraction réussie) ; l'échec ne consomme rien.
  const DQ = await insertDossier(QA, { title: 'Quota pages' });
  await asSuperuser();
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1::uuid, $2::uuid, $2::text || '/' || $1::text || '/q.pdf', 'q.pdf', 'piece')`, [DQ, QA]);
  const [docQ] = await q('select id from public.dossier_documents where dossier_id = $1 order by created_at desc limit 1', [DQ]);
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, pages) values ($1, $2, $3, 'ok', 48) on conflict (document_id) do update set status = 'ok', pages = 48`, [DQ, QA, docQ.id]);
  await asService();
  assert.equal((await q('select public.ai_quota_allows_pages($1, 2) as a', [QA]))[0].a, true, '48 + 2 ≤ 50');
  assert.equal((await q('select public.ai_quota_allows_pages($1, 3) as a', [QA]))[0].a, false, '48 + 3 > 50 : pause, rien de consommé');
  assert.equal((await q('select public.ai_quota_allows_pages($1, null) as a', [QA]))[0].a, true, 'pièce sans pagination = 1 page');
  // 0 action incluse : refusée et jamais journalisée (pas de décompte sans journal).
  assert.equal((await q(`select public.ai_consume_action($1, $2, 'question') as a`, [QA, DQ]))[0].a, false);
  await asSuperuser();
  assert.equal((await q('select count(*)::int n from public.ai_action_events'))[0].n, 0);
  // Dérogation (offre personnalisée en recette) : prioritaire sur l'offre.
  await q(`insert into public.entitlement_overrides (user_id, mode, dossier_limit, reason, ai_pages_month, ai_actions_month)
           values ($1, 'custom_limit', 100, 'contrat fictif de recette', 10000, 2)`, [QA]);
  await asService();
  assert.equal((await q('select public.ai_quota_allows_pages($1, 500) as a', [QA]))[0].a, true, 'plafond contractuel prioritaire');
  assert.equal((await q(`select public.ai_consume_action($1, $2, 'brouillon') as a`, [QA, DQ]))[0].a, true);
  assert.equal((await q(`select public.ai_consume_action($1, $2, 'question') as a`, [QA, DQ]))[0].a, true);
  assert.equal((await q(`select public.ai_consume_action($1, $2, 'question') as a`, [QA, DQ]))[0].a, false, '2 actions épuisées : suspension sans facturation');
  // Journal et usage : visibles du titulaire seul (cloisonnement A/B).
  await asUser(QA);
  assert.equal((await q('select count(*)::int n from public.ai_action_events'))[0].n, 2);
  assert.equal((await q('select * from public.get_my_ai_quota()'))[0].actions_used, 2);
  await asUser(QB);
  assert.equal((await q('select count(*)::int n from public.ai_action_events'))[0].n, 0, 'B ne voit pas les actions de A');
  await rejects(q(`insert into public.ai_action_events (user_id, kind) values ($1, 'question')`, [QB]), /row-level security/);
  // « Dossiers illimités » ≠ consommation illimitée : Premium reste plafonnée.
  await subscribe(QB, 'business-pme-premium');
  await asUser(QB);
  const [prem] = await q('select * from public.get_my_ai_quota()');
  assert.equal(prem.pages_limit, 5000);
  assert.equal(prem.actions_limit, 1000);
});

// ── Réception e-mail entrante (migration 20261118130000) ────────────────────
await test('E-mail entrant : adresse par dossier — offre, format, idempotence, révocation, cloisonnement, clôture', async () => {
  const EA = await newUser('email-a@test.local');
  const EB = await newUser('email-b@test.local');
  // Essentiel : fonctionnalité non incluse (grille de recette).
  await subscribe(EA, 'essentiel');
  const DA = await insertDossier(EA, { title: 'Réception e-mail' });
  await asUser(EA);
  await rejects(q('select * from public.create_inbound_address($1)', [DA]), /FEATURE_NOT_INCLUDED/);
  // email_inbound_included : rôle serveur seul.
  await rejects(q('select public.email_inbound_included($1)', [EA]), /permission denied/);
  // Entrepreneur : incluse ; adresse non devinable ; rappel idempotent.
  await subscribe(EA, 'entrepreneur');
  await asUser(EA);
  const [a1] = await q('select * from public.create_inbound_address($1)', [DA]);
  assert.match(a1.local_part, /^d-[0-9a-f]{32}$/);
  const [a2] = await q('select * from public.create_inbound_address($1)', [DA]);
  assert.equal(a2.local_part, a1.local_part, 'rappel : même adresse active');
  // Pas titulaire : refusé ; cloisonnement A/B ; écriture directe interdite.
  await asUser(EB);
  await rejects(q('select * from public.create_inbound_address($1)', [DA]), /FORBIDDEN/);
  assert.equal((await q('select count(*)::int n from public.inbound_addresses'))[0].n, 0, 'B ne voit pas l’adresse de A');
  await rejects(
    q(`insert into public.inbound_addresses (user_id, dossier_id, local_part) values ($1, $2, 'd-${'0'.repeat(32)}')`, [EB, DA]),
    /row-level security/,
  );
  // Journal des réceptions : écrit par le serveur, anti-rejeu par unicité, lu par le titulaire seul.
  await asService();
  await q(
    `insert into public.inbound_emails (address_id, user_id, dossier_id, provider_email_id, from_addr, subject, spf, dkim, dmarc)
     select a.id, a.user_id, a.dossier_id, 're_1', 'exp@externe.fr', 'Facture mars', 'pass', 'pass', 'pass'
       from public.inbound_addresses a where a.local_part = $1`,
    [a1.local_part],
  );
  await rejects(
    q(`insert into public.inbound_emails (user_id, dossier_id, provider_email_id) values ($1, $2, 're_1')`, [EA, DA]),
    /duplicate key/,
  );
  await asUser(EA);
  assert.equal((await q('select count(*)::int n from public.inbound_emails'))[0].n, 1);
  await asUser(EB);
  assert.equal((await q('select count(*)::int n from public.inbound_emails'))[0].n, 0, 'B ne voit pas les réceptions de A');
  await rejects(q(`update public.inbound_emails set subject = 'x' where provider_email_id = 're_1'`).then(async () => {
    await asSuperuser();
    const [r] = await q(`select subject from public.inbound_emails where provider_email_id = 're_1'`);
    if (r.subject !== 'x') throw new Error('row-level security: aucune ligne modifiée');
  }), /row-level security/);
  // Révocation : plus d'adresse active, historique conservé, nouvelle adresse différente.
  await asUser(EA);
  await q('select public.revoke_inbound_address($1)', [DA]);
  assert.equal((await q('select count(*)::int n from public.inbound_addresses where revoked_at is null'))[0].n, 0);
  assert.equal((await q('select count(*)::int n from public.inbound_emails'))[0].n, 1, 'historique conservé');
  const [a3] = await q('select * from public.create_inbound_address($1)', [DA]);
  assert.notEqual(a3.local_part, a1.local_part, 'une adresse révoquée n’est jamais réutilisée');
  // Dossier clôturé : création refusée.
  await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'dossier_cloture', 'Dossier clôturé')`, [DA, EA]);
  await q('select public.revoke_inbound_address($1)', [DA]);
  await rejects(q('select * from public.create_inbound_address($1)', [DA]), /DOSSIER_CLOTURE/);
});

// ── Essai prospect (migration 20261125120000) ───────────────────────────────
const CGU_ESSAI = 'essai-2026-11';
async function trialOpen(userId) {
  await asService();
  return (await q('select * from public.trial_open($1)', [userId]))[0];
}
async function trialClaim(userId, dossierId, key, terms = CGU_ESSAI) {
  await asService();
  return (await q('select * from public.trial_claim_slot($1, $2, $3, $4)', [userId, dossierId, key, terms]))[0];
}
async function trialDossier(userId, title, pieces = 1) {
  const id = await insertDossier(userId, { status: 'brouillon', title });
  const docs = [];
  for (let i = 0; i < pieces; i++) docs.push(await addPiece(userId, id, `piece-${i + 1}.pdf`));
  return { id, docs };
}
async function trialRow(userId) {
  await asSuperuser();
  return (await q('select * from public.trial_accounts where user_id = $1', [userId]))[0];
}
async function trialSlots(userId) {
  await asSuperuser();
  return q('select s.* from public.trial_slots s join public.trial_accounts a on a.id = s.trial_id where a.user_id = $1 order by s.slot_no', [userId]);
}
async function trialMotifs(kind) {
  await asSuperuser();
  return (await q(`select detail ->> 'motif' as m from public.trial_events where kind = $1 order by created_at`, [kind])).map((r) => r.m);
}
const jobOf = async (dossierId, kind) => {
  await asSuperuser();
  // Travail ouvert d'abord : deux travaux créés au même instant ne se départagent pas par la date.
  return (await q(`select id from public.ai_jobs where dossier_id = $1 and kind = $2 order by (status in ('queued', 'running')) desc, created_at desc limit 1`, [dossierId, kind]))[0]?.id;
};
const P1 = await newUser('Prospect.Un+promo@GoogleMail.com');
const P2 = await newUser('prospect-deux@test.local');
const P3 = await newUser('prospect-trois@test.local');
const P1D1 = await trialDossier(P1, 'Essai P1 — dossier 1', 2);
const P1D2 = await trialDossier(P1, 'Essai P1 — dossier 2');
const P1D3 = await trialDossier(P1, 'Essai P1 — dossier 3');

await test('Essai : inactif par défaut — rien ne s\'ouvre, aucune RPC serveur accessible au client', async () => {
  await asSuperuser();
  const [s] = await q('select enabled, max_trials, budget_cents from public.trial_settings');
  assert.deepEqual([s.enabled, s.max_trials, s.budget_cents], [false, 0, 0], 'fermé, plafond 0, budget 0');
  assert.equal((await q('select count(*)::int n from public.trial_settings'))[0].n, 1, 'rejeu de la migration : une seule ligne');
  assert.equal((await trialOpen(P1)).reason, 'ESSAIS_FERMES');
  assert.equal((await trialClaim(P1, P1D1.id, 'cle-essai-0001')).reason, 'ESSAI_ABSENT');
  for (const as of [() => asUser(P1), asAnon]) {
    await as();
    await rejects(q('select * from public.trial_open($1)', [P1]), /FORBIDDEN|permission denied/);
    await as();
    await rejects(q('select * from public.trial_claim_slot($1, $2, $3, $4)', [P1, P1D1.id, 'cle-essai-0001', CGU_ESSAI]), /permission denied/);
    await as();
    await rejects(q('select public.trial_allows($1, 1)', [P1D1.id]), /permission denied/);
    await as();
    await rejects(q(`select public.trial_check($1, 'extract', null, 1)`, [P1D1.id]), /permission denied/);
    await as();
    await rejects(q('select public.trial_admin_configure(true, 100, 14, 500)'), /FORBIDDEN|AUTH_REQUIRED|permission denied/);
    await as();
    await rejects(q(`select public.trial_admin_suspend($1, 'motif')`, [P1]), /FORBIDDEN|AUTH_REQUIRED|permission denied/);
  }
  await asSuperuser();
  assert.equal((await q('select enabled from public.trial_settings'))[0].enabled, false);
  assert.equal((await q('select count(*)::int n from public.trial_accounts'))[0].n, 0);
});

await test('Essai : ouverture — réglages propriétaire exigés, e-mail vérifié, empreinte normalisée (casse, +tag, points Gmail)', async () => {
  await asUser(ADMIN);
  await q('select public.trial_admin_configure(true, null, null, null)');
  assert.equal((await trialOpen(P1)).reason, 'BUDGET_NON_FIXE', 'aucune dépense sans budget fixé');
  await asUser(ADMIN);
  await q('select public.trial_admin_configure(null, null, null, 500)');
  assert.equal((await trialOpen(P1)).reason, 'PLAFOND_GLOBAL_ATTEINT', 'plafond global 0');
  await asUser(ADMIN);
  await q('select public.trial_admin_configure(null, 3, 14, null)');
  assert.equal((await trialOpen(UNVERIFIED)).reason, 'EMAIL_NON_VERIFIE');
  const o = await trialOpen(P1);
  assert.deepEqual([o.ok, o.reason], [true, 'OUVERT']);
  const again = await trialOpen(P1);
  assert.deepEqual([again.ok, again.reason, again.trial_id], [true, 'DEJA_OUVERT', o.trial_id], 'un seul essai par compte');
  // Alias du même titulaire (points, +tag, casse, googlemail) : refusé.
  for (const alias of ['prospectun@gmail.com', 'P.r.o.s.p.e.c.t.u.n+autre@gmail.com']) {
    const twin = await newUser(alias);
    const r = await trialOpen(twin);
    assert.deepEqual([r.ok, r.reason], [false, 'EMAIL_DEJA_UTILISE'], alias);
  }
  await asSuperuser();
  const [f] = await q(`select public.trial_email_fingerprint('a.b+x@test.fr') = public.trial_email_fingerprint('A.B@test.fr') as tag,
                              public.trial_email_fingerprint('a.b@test.fr') = public.trial_email_fingerprint('ab@test.fr') as points,
                              public.trial_email_fingerprint('sans-arobase') as invalide`);
  assert.deepEqual([f.tag, f.points, f.invalide], [true, false, null], 'points significatifs hors Gmail');
  const t = await trialRow(P1);
  assert.match(t.email_fingerprint, /^[0-9a-f]{64}$/, 'adresse jamais conservée en clair');
  assert.equal(t.budget_cents, 500);
  assert.ok(new Date(t.expires_at) > new Date(Date.now() + 13 * 86400000), 'expiration à 14 jours');
  assert.equal((await q('select count(*)::int n from public.trial_accounts'))[0].n, 1);
});

await test('Essai : 2 analyses OK, 3e refusée (y compris via API) ; idempotence ; manifeste figé au lancement', async () => {
  const r1 = await trialClaim(P1, P1D1.id, 'cle-essai-0001');
  assert.deepEqual([r1.ok, r1.reason, r1.slot, r1.replayed], [true, 'RESERVE', 1, false]);
  const [s1] = await trialSlots(P1);
  assert.equal(s1.piece_count, 2);
  assert.deepEqual(s1.manifest.map((m) => m.id).sort(), [...P1D1.docs].sort(), 'manifeste = pièces présentes au lancement');
  assert.ok(s1.manifest.every((m) => /^[0-9a-f]{64}$/.test(m.empreinte)));
  const [set] = await q('select enabled_at, enabled_by, terms_version from public.dossier_ai_settings where dossier_id = $1', [P1D1.id]);
  assert.ok(set.enabled_at);
  assert.equal(set.terms_version, CGU_ESSAI, 'consentement tracé');
  assert.equal(await openJobs(P1D1.id, 'extract'), 2);
  assert.equal(await openJobs(P1D1.id, 'consolidate'), 1);
  // Reprise technique : même clé → même emplacement, aucun décompte, aucun travail en double.
  const replay = await trialClaim(P1, P1D1.id, 'cle-essai-0001');
  assert.deepEqual([replay.ok, replay.reason, replay.slot, replay.replayed], [true, 'REJEU', 1, true]);
  const other = await trialClaim(P1, P1D1.id, 'cle-essai-autre');
  assert.deepEqual([other.ok, other.reason, other.slot, other.replayed], [true, 'DOSSIER_DEJA_RESERVE', 1, true]);
  const conflict = await trialClaim(P1, P1D2.id, 'cle-essai-0001');
  assert.deepEqual([conflict.ok, conflict.reason], [false, 'CLE_IDEMPOTENCE_CONFLIT']);
  assert.equal((await trialClaim(P1, P1D2.id, 'court')).reason, 'CLE_IDEMPOTENCE_INVALIDE');
  assert.equal((await trialSlots(P1)).length, 1, 'un seul emplacement consommé');
  assert.equal(await openJobs(P1D1.id, 'extract'), 2);
  // Conditions exigées ; dossier d'autrui refusé.
  assert.equal((await trialClaim(P1, P1D2.id, 'cle-essai-0002', ' ')).reason, 'CONDITIONS_REQUISES');
  assert.equal((await trialClaim(P1, dossierA, 'cle-essai-0002')).reason, 'DOSSIER_INTROUVABLE');
  const r2 = await trialClaim(P1, P1D2.id, 'cle-essai-0002');
  assert.deepEqual([r2.ok, r2.slot], [true, 2]);
  // Troisième : refusée, rien n'est activé ni mis en file.
  const r3 = await trialClaim(P1, P1D3.id, 'cle-essai-0003');
  assert.deepEqual([r3.ok, r3.reason, r3.slot], [false, 'EMPLACEMENTS_EPUISES', null]);
  assert.equal((await trialSlots(P1)).length, 2);
  assert.equal((await q('select 1 from public.dossier_ai_settings where dossier_id = $1', [P1D3.id])).length, 0);
  assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [P1D3.id])).length, 0);
  // Via l'API, en tant que prospect : aucune voie.
  await asUser(P1);
  await rejects(q('select public.enable_ai_processing($1, $2)', [P1D3.id, CGU_ESSAI]), /SUBSCRIPTION_REQUIRED/);
  await asUser(P1);
  await rejects(q('select * from public.trial_claim_slot($1, $2, $3, $4)', [P1, P1D3.id, 'cle-essai-0004', CGU_ESSAI]), /permission denied/);
  await asUser(P1);
  await rejects(q(`insert into public.trial_slots (trial_id, slot_no, idempotency_key, dossier_id, manifest, manifest_hash, piece_count)
                   values ($1, 1, 'cle-directe-01', $2, '[]', 'x', 1)`, [s1.trial_id, P1D3.id]), /row-level security/);
  await asUser(P1);
  await rejects(q(`insert into public.ai_jobs (dossier_id, user_id, kind) values ($1, $2, 'consolidate')`, [P1D3.id, P1]), /row-level security/);
  await asUser(P1);
  await rejects(q('insert into public.dossier_ai_settings (dossier_id, user_id, enabled_at) values ($1, $2, now())', [P1D3.id, P1]), /row-level security/);
  await asUser(P1);
  await q(`update public.trial_accounts set budget_cents = 999999, expires_at = now() + interval '10 years' where user_id = $1`, [P1]);
  await q('update public.trial_slots set analysis_done_at = null, pages_used = 0');
  assert.equal((await trialRow(P1)).budget_cents, 500, 'écriture client sans effet (RLS)');
  const motifs = await trialMotifs('emplacement_refuse');
  assert.ok(motifs.includes('EMPLACEMENTS_EPUISES') && motifs.includes('CLE_IDEMPOTENCE_CONFLIT'), 'refus journalisés');
});

await test('Essai : concurrence simulée — la contrainte interdit tout 3e emplacement ou doublon, même hors RPC', async () => {
  // PGlite n'a qu'une connexion : on rejoue ce que tenterait une transaction
  // concurrente ayant franchi le contrôle (insertion directe, rôle serveur).
  const [s1, s2] = await trialSlots(P1);
  const ins = (no, key, dossier) => q(
    `insert into public.trial_slots (trial_id, slot_no, idempotency_key, dossier_id, manifest, manifest_hash, piece_count)
     values ($1, $2, $3, $4, '[]', 'x', 1)`, [s1.trial_id, no, key, dossier]);
  await asService();
  await rejects(ins(3, 'cle-course-0003', P1D3.id), /check constraint/);
  await rejects(ins(2, 'cle-course-0002', P1D3.id), /unique|duplicate/);
  await rejects(ins(1, 'cle-course-0001', P1D3.id), /unique|duplicate/);
  await rejects(ins(0, 'cle-course-0000', P1D3.id), /check constraint/);
  // Consommation jamais effacée ni réécrite, quel que soit le rôle.
  await rejects(q('delete from public.trial_slots where id = $1', [s2.id]), /ESSAI_IMMUABLE/);
  await rejects(q('update public.trial_slots set dossier_id = $1 where id = $2', [P1D3.id, s2.id]), /ESSAI_IMMUABLE/);
  await rejects(q(`update public.trial_slots set manifest = '[]' where id = $1`, [s1.id]), /ESSAI_IMMUABLE/);
  await rejects(q('delete from public.trial_accounts where id = $1', [s1.trial_id]), /ESSAI_IMMUABLE/);
  await rejects(q('truncate public.trial_slots'), /ESSAI_IMMUABLE|permission denied/);
  await asSuperuser();
  await rejects(q('truncate public.trial_slots, public.trial_events, public.trial_accounts cascade'), /ESSAI_IMMUABLE/);
  await rejects(q(`update public.trial_events set kind = 'efface'`), /ESSAI_JOURNAL_IMMUABLE/);
  await rejects(q('delete from public.trial_events'), /ESSAI_JOURNAL_IMMUABLE/);
  assert.equal((await trialSlots(P1)).length, 2);
});

await test('Essai : garde de mise en file et du worker — manifeste seul, pages, reprise sans double décompte, une analyse par emplacement', async () => {
  // Pièce ajoutée APRÈS le lancement : jamais mise en file.
  const late = await addPiece(P1, P1D1.id, 'ajout-tardif.pdf');
  await asSuperuser();
  assert.equal((await q('select 1 from public.ai_jobs where document_id = $1', [late])).length, 0, 'pièce hors manifeste : aucun travail');
  assert.ok((await trialMotifs('mise_en_file_refusee')).includes('PIECE_HORS_MANIFESTE'));
  assert.equal((await trialSlots(P1))[0].piece_count, 2, 'manifeste inchangé');
  await asService();
  const check = async (kind, doc, pages = null) => (await q('select public.trial_check($1, $2, $3, $4) as r', [P1D1.id, kind, doc, pages]))[0].r;
  assert.equal(await check('extract', late), 'PIECE_HORS_MANIFESTE');
  assert.equal(await check('extract', P1D1.docs[0], 5), null);
  assert.equal(await check('extract', P1D1.docs[0], 61), 'PAGES_ESSAI_EPUISEES', 'plafond de pages par analyse (60)');
  assert.equal(await check('render', null), null, 'rendu : aucun appel IA');
  assert.equal(await check('publish', null), null);
  // Worker : travail d'extraction du manifeste permis ; rien n'est décompté par le contrôle.
  const jx = await jobOf(P1D1.id, 'extract');
  const jc = await jobOf(P1D1.id, 'consolidate');
  await asService();
  assert.equal((await q('select public.trial_allows($1, 3) as r', [jx]))[0].r, null);
  assert.equal((await q('select public.trial_allows($1, 61) as r', [jx]))[0].r, 'PAGES_ESSAI_EPUISEES');
  // Consolidation : reprise du MÊME travail (tentatives 2, 3…) = un seul décompte.
  for (let i = 0; i < 3; i++) assert.equal((await q('select public.trial_allows($1, null) as r', [jc]))[0].r, null);
  let [s1] = await trialSlots(P1);
  assert.deepEqual([s1.analysis_job_id, s1.analysis_job_count], [jc, 1], 'reprise technique : pas de double décompte');
  // Résultats réels (écrits par le worker) : pages et dépense reportées sur l'essai.
  await asService();
  const ext = (doc, pages, cost) => q(
    `insert into public.ai_extractions (dossier_id, user_id, document_id, status, pages, cost_cents, created_at)
     values ($1, $2, $3, 'ok', $4, $5, clock_timestamp())
     on conflict (document_id) do update set status = 'ok', pages = excluded.pages, cost_cents = excluded.cost_cents, created_at = excluded.created_at`,
    [P1D1.id, P1, doc, pages, cost]);
  await ext(P1D1.docs[0], 4, 12.5);
  await ext(P1D1.docs[1], null, 7.5);
  await q(`update public.ai_extractions set data = '{}' where document_id = $1`, [P1D1.docs[0]]);
  [s1] = await trialSlots(P1);
  assert.equal(s1.pages_used, 5, '4 pages + 1 pièce sans pagination ; mise à jour sans relecture non comptée');
  assert.equal(Number((await trialRow(P1)).spent_cents), 20);
  // « Aucune pièce exploitable » (model null) n'est pas une analyse ; l'analyse réelle clôt l'emplacement.
  await asService();
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, model, data) values ($1, $2, 1, null, '{}')`, [P1D1.id, P1]);
  assert.equal((await trialSlots(P1))[0].analysis_done_at, null);
  await asService();
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, model, data, cost_cents) values ($1, $2, 2, 'modele-test', '{"summary_short":"x"}', 30)`, [P1D1.id, P1]);
  [s1] = await trialSlots(P1);
  assert.ok(s1.analysis_done_at, 'analyse livrée');
  assert.equal(Number((await trialRow(P1)).spent_cents), 50);
  await asService();
  assert.equal((await q('select public.trial_allows($1, null) as r', [jc]))[0].r, 'ANALYSE_DEJA_LIVREE');
  // Aucune nouvelle consolidation en file (corbeille / restauration d'une pièce, réouverture…).
  await asSuperuser();
  await q(`update public.ai_jobs set status = 'done', finished_at = now() where dossier_id = $1 and status in ('queued', 'running')`, [P1D1.id]);
  await q(`select public.ai_enqueue($1, 'consolidate', null)`, [P1D1.id]);
  await q(`select public.ai_enqueue($1, 'extract', $2)`, [P1D1.id, late]);
  assert.equal(await openJobs(P1D1.id, 'consolidate'), 0, 'analyse déjà livrée : pas de seconde');
  assert.equal(await openJobs(P1D1.id, 'extract'), 0);
  await q(`select public.ai_enqueue($1, 'render', null)`, [P1D1.id]);
  assert.equal(await openJobs(P1D1.id, 'render'), 1, 'rendu après correction toujours possible');
  // Pièce du manifeste modifiée après coup (chemin / taille) : refusée.
  await q(`update public.dossier_documents set size_bytes = 424242 where id = $1`, [P1D2.docs[0]]);
  await asService();
  assert.equal((await q(`select public.trial_check($1, 'extract', $2, 1) as r`, [P1D2.id, P1D2.docs[0]]))[0].r, 'PIECE_MODIFIEE');
  await asSuperuser();
  await q(`update public.dossier_documents set size_bytes = null where id = $1`, [P1D2.docs[0]]);
  // Au plus trois travaux de consolidation distincts par emplacement (échecs compris).
  for (let i = 1; i <= 4; i++) {
    const j = await jobOf(P1D2.id, 'consolidate');
    await asService();
    const r = (await q('select public.trial_allows($1, null) as r', [j]))[0].r;
    assert.equal(r, i <= 3 ? null : 'TENTATIVES_ANALYSE_EPUISEES', `travail distinct n° ${i}`);
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'failed', finished_at = now() where id = $1`, [j]);
    await q(`select public.ai_enqueue($1, 'consolidate', null)`, [P1D2.id]);
  }
  assert.equal((await trialSlots(P1))[1].analysis_job_count, 3);
  assert.ok((await trialMotifs('controle_refuse')).includes('TENTATIVES_ANALYSE_EPUISEES'));
});

await test('Essai : suppression (pièces, dossier, compte) puis nouvelle tentative — toujours refusée, dépense conservée', async () => {
  await asSuperuser();
  await q('delete from public.dossier_documents where dossier_id = $1', [P1D1.id]);
  await q('delete from public.dossiers where id = $1', [P1D1.id]);
  await q('update public.dossiers set deleted_at = now() where id = $1', [P1D2.id]);
  assert.equal((await q('select 1 from public.ai_extractions where dossier_id = $1', [P1D1.id])).length, 0, 'résultats partis avec le dossier');
  assert.equal((await trialSlots(P1)).length, 2, 'emplacements conservés');
  assert.equal(Number((await trialRow(P1)).spent_cents), 50, 'dépense conservée');
  const D4 = await trialDossier(P1, 'Essai P1 — dossier 4');
  const r = await trialClaim(P1, D4.id, 'cle-essai-0005');
  assert.deepEqual([r.ok, r.reason], [false, 'EMPLACEMENTS_EPUISES']);
  // Nouvelle session / réémission d'accès : rien n'est lié à la session.
  assert.equal((await trialOpen(P1)).reason, 'DEJA_OUVERT');
  // Compte supprimé puis recréé (alias de la même adresse) : l'essai existant est rattaché.
  const before = await trialRow(P1);
  await asSuperuser();
  await q('delete from auth.users where id = $1', [P1]);
  assert.equal((await q('select count(*)::int n from public.trial_accounts where id = $1', [before.id]))[0].n, 1, 'essai conservé sans le compte');
  const P1BIS = await newUser('p.rospect.un+retour@gmail.com');
  const o = await trialOpen(P1BIS);
  assert.deepEqual([o.ok, o.reason, o.trial_id], [true, 'RATTACHE', before.id]);
  assert.equal((await trialSlots(P1BIS)).length, 2);
  const D5 = await trialDossier(P1BIS, 'Essai P1 bis');
  assert.equal((await trialClaim(P1BIS, D5.id, 'cle-essai-0006')).reason, 'EMPLACEMENTS_EPUISES');
  assert.equal((await q('select count(*)::int n from public.trial_accounts'))[0].n, 1);
});

const P2D1 = await trialDossier(P2, 'Essai P2 — dossier 1');
const P2D2 = await trialDossier(P2, 'Essai P2 — dossier 2');
await test('Essai : expiration — plus aucune réservation ni lecture, résultats conservés', async () => {
  assert.equal((await trialOpen(P2)).reason, 'OUVERT');
  assert.equal((await trialClaim(P2, P2D1.id, 'cle-p2-0001')).slot, 1);
  const jx = await jobOf(P2D1.id, 'extract');
  await asSuperuser();
  await q(`update public.trial_accounts set expires_at = now() - interval '1 minute' where user_id = $1`, [P2]);
  const r = await trialClaim(P2, P2D2.id, 'cle-p2-0002');
  assert.deepEqual([r.ok, r.reason], [false, 'ESSAI_EXPIRE']);
  await asService();
  assert.equal((await q('select public.trial_allows($1, 1) as r', [jx]))[0].r, 'ESSAI_EXPIRE');
  assert.equal((await q(`select public.trial_check($1, 'consolidate', null, null) as r`, [P2D1.id]))[0].r, 'ESSAI_EXPIRE');
  assert.equal((await q(`select public.trial_check($1, 'render', null, null) as r`, [P2D1.id]))[0].r, null);
  // Reprise d'une réservation déjà faite : toujours reconnue, sans rien relancer.
  assert.equal((await trialClaim(P2, P2D1.id, 'cle-p2-0001')).reason, 'REJEU');
  assert.equal((await trialSlots(P2)).length, 1);
});

const P3D1 = await trialDossier(P3, 'Essai P3 — dossier 1');
const P3D2 = await trialDossier(P3, 'Essai P3 — dossier 2');
await test('Essai : suspension par un administrateur, budget individuel, plafond global', async () => {
  assert.equal((await trialOpen(P3)).reason, 'OUVERT');
  const P4 = await newUser('prospect-quatre@test.local');
  assert.equal((await trialOpen(P4)).reason, 'PLAFOND_GLOBAL_ATTEINT', '3 essais ouverts, plafond 3');
  assert.equal((await trialClaim(P3, P3D1.id, 'cle-p3-0001')).slot, 1);
  assert.equal(await openJobs(P3D1.id, 'extract'), 1);
  await asUser(P3);
  await rejects(q(`select public.trial_admin_suspend($1, 'auto-suspension')`, [P3]), /FORBIDDEN/);
  await asUser(P3);
  await rejects(q('select public.trial_admin_resume($1)', [P3]), /FORBIDDEN/);
  await asUser(P3);
  await rejects(q('select public.trial_admin_set_budget($1, 99999)', [P3]), /FORBIDDEN/);
  await asUser(ADMIN);
  await rejects(q(`select public.trial_admin_suspend($1, ' ')`, [P3]), /MOTIF_REQUIS/);
  await asUser(ADMIN);
  await q(`select public.trial_admin_suspend($1, 'usage abusif présumé')`, [P3]);
  const jx = await jobOf(P3D1.id, 'extract');
  assert.equal(await openJobs(P3D1.id, 'extract'), 0, 'travaux en attente annulés');
  assert.equal(await openJobs(P3D1.id, 'consolidate'), 0);
  assert.equal((await trialClaim(P3, P3D2.id, 'cle-p3-0002')).reason, 'ESSAI_SUSPENDU');
  await asService();
  assert.equal((await q('select public.trial_allows($1, 1) as r', [jx]))[0].r, 'ESSAI_SUSPENDU');
  await asSuperuser();
  await q(`select public.ai_enqueue($1, 'extract', $2)`, [P3D1.id, P3D1.docs[0]]);
  assert.equal(await openJobs(P3D1.id, 'extract'), 0, 'suspendu : rien n\'est remis en file');
  // Reprise, puis budget individuel épuisé.
  await asUser(ADMIN);
  await q('select public.trial_admin_resume($1)', [P3]);
  await asUser(ADMIN);
  await q('select public.trial_admin_set_budget($1, 0)', [P3]);
  assert.equal((await trialClaim(P3, P3D2.id, 'cle-p3-0002')).reason, 'BUDGET_ESSAI_EPUISE');
  await asService();
  assert.equal((await q(`select public.trial_check($1, 'extract', $2, 1) as r`, [P3D1.id, P3D1.docs[0]]))[0].r, 'BUDGET_ESSAI_EPUISE');
  await asUser(ADMIN);
  await q('select public.trial_admin_set_budget($1, 500)', [P3]);
  assert.equal((await trialClaim(P3, P3D2.id, 'cle-p3-0002')).slot, 2);
  // Interrupteur global : fermeture = arrêt immédiat des lectures d'essai.
  await asUser(ADMIN);
  await q('select public.trial_admin_configure(false, null, null, null)');
  await asService();
  assert.equal((await q(`select public.trial_check($1, 'extract', $2, 1) as r`, [P3D2.id, P3D2.docs[0]]))[0].r, 'ESSAIS_FERMES');
  await asUser(ADMIN);
  await q('select public.trial_admin_configure(true, null, null, null)');
  await asSuperuser();
  const kinds = (await q(`select kind from public.trial_events where user_id = $1`, [P3])).map((e) => e.kind);
  for (const k of ['ouverture', 'suspension', 'reprise', 'budget_modifie', 'emplacement_reserve', 'emplacement_refuse']) assert.ok(kinds.includes(k), `journal : ${k}`);
});

await test('Essai : isolation RLS — un prospect ne voit que son essai ; journal et réglages réservés à l\'administration', async () => {
  await asUser(P2);
  const mine = await q('select user_id from public.trial_accounts');
  assert.deepEqual(mine.map((r) => r.user_id), [P2]);
  const slots = await q('select dossier_id from public.trial_slots');
  assert.deepEqual(slots.map((r) => r.dossier_id), [P2D1.id]);
  assert.equal((await q('select 1 from public.trial_events')).length, 0, 'journal privé');
  assert.equal((await q('select 1 from public.trial_settings')).length, 0);
  await asUser(P3);
  assert.deepEqual((await q('select user_id from public.trial_accounts')).map((r) => r.user_id), [P3]);
  assert.equal((await q('select 1 from public.trial_slots where dossier_id = $1', [P2D1.id])).length, 0, 'P3 ne voit pas l\'emplacement de P2');
  assert.equal((await q('select 1 from public.trial_events')).length, 0, 'motif de suspension invisible du prospect');
  await asUser(A);
  assert.equal((await q('select 1 from public.trial_accounts')).length, 0);
  assert.equal((await q('select 1 from public.trial_slots')).length, 0);
  await asAnon();
  assert.equal((await q('select 1 from public.trial_accounts').catch(() => [])).length, 0);
  assert.equal((await q('select 1 from public.trial_slots').catch(() => [])).length, 0);
  await asUser(P3);
  await rejects(q(`insert into public.trial_events (kind) values ('faux')`), /row-level security/);
  await asUser(P3);
  await rejects(q(`insert into public.trial_accounts (user_id, email_fingerprint, expires_at, budget_cents) values ($1, 'x', now() + interval '1 day', 1)`, [A]), /row-level security/);
  await asUser(ADMIN);
  assert.equal((await q('select 1 from public.trial_accounts')).length, 3);
  assert.ok((await q('select 1 from public.trial_events')).length > 10);
  assert.equal((await q('select 1 from public.trial_settings')).length, 1);
});

await test('Essai : abonnés strictement inchangés ; un prospect devenu abonné sort du périmètre de l\'essai', async () => {
  // Abonné sans essai : même mise en file qu'avant, aucun passage par le journal d'essai.
  await asSuperuser();
  const events = (await q('select count(*)::int n from public.trial_events'))[0].n;
  const SUB = await newUser('abonne-sans-essai@test.local');
  await subscribe(SUB, 'essentiel');
  const D = await insertDossier(SUB, { title: 'Abonné — dossier' });
  await addPiece(SUB, D, 'avant.pdf');
  await asUser(SUB);
  await q('select public.enable_ai_processing($1, $2)', [D, 'ia-2026-10']);
  const second = await addPiece(SUB, D, 'apres.pdf');
  assert.equal(await openJobs(D, 'extract'), 2, 'pièce ajoutée après activation : mise en file (pas de manifeste)');
  assert.equal(await openJobs(D, 'consolidate'), 1);
  const jx = await jobOf(D, 'extract');
  const jc = await jobOf(D, 'consolidate');
  await asService();
  assert.equal((await q('select public.trial_allows($1, 9999) as r', [jx]))[0].r, null);
  assert.equal((await q('select public.trial_allows($1, null) as r', [jc]))[0].r, null);
  assert.equal((await q(`select public.trial_check($1, 'extract', $2, 9999) as r`, [D, second]))[0].r, null);
  assert.equal((await q('select public.ai_quota_allows_pages($1, 51) as a', [SUB]))[0].a, false, 'quota de l\'offre toujours appliqué');
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, pages, cost_cents) values ($1, $2, $3, 'ok', 2, 5)`, [D, SUB, second]);
  await asSuperuser();
  assert.equal((await q('select count(*)::int n from public.trial_events'))[0].n, events, 'aucune trace d\'essai pour un abonné');
  assert.equal((await q('select count(*)::int n from public.trial_accounts where user_id = $1', [SUB]))[0].n, 0);
  // Une fermeture des essais n'affecte pas l'abonné.
  await asUser(ADMIN);
  await q('select public.trial_admin_configure(false, null, null, null)');
  await addPiece(SUB, D, 'encore.pdf');
  assert.equal(await openJobs(D, 'extract'), 3);
  await asUser(ADMIN);
  await q('select public.trial_admin_configure(true, null, null, null)');
  // Prospect P3 (2 emplacements pris) : pièce tardive refusée, puis il s'abonne → règles de l'offre.
  const late = await addPiece(P3, P3D2.id, 'tardive.pdf');
  await asSuperuser();
  assert.equal((await q('select 1 from public.ai_jobs where document_id = $1', [late])).length, 0);
  await subscribe(P3, 'essentiel');
  const after = await addPiece(P3, P3D2.id, 'apres-abonnement.pdf');
  await asSuperuser();
  assert.equal((await q(`select 1 from public.ai_jobs where document_id = $1 and status = 'queued'`, [after])).length, 1, 'abonné : plus de manifeste');
  const D3 = await insertDossier(P3, { title: 'P3 abonné — 3e dossier' });
  await asUser(P3);
  await q('select public.enable_ai_processing($1, $2)', [D3, 'ia-2026-10']);
  assert.ok((await q('select enabled_at from public.dossier_ai_settings where dossier_id = $1', [D3]))[0].enabled_at, 'troisième dossier : par abonnement uniquement');
});

await test('Essai : prospect devenu abonné — paiement en retard ou résiliation en période payée = toujours abonné ; abonnement terminé = essai de nouveau', async () => {
  // Revue adverse : la garde ne retenait que « active / trialing ». Or l'abonnement
  // courant (dossier_entitlement, quotas de l'offre) couvre aussi la période de grâce
  // Stripe (past_due) et la résiliation tant que la période payée court : un client
  // payant voyait ses deux premiers dossiers (ceux de l'essai) cesser d'être traités,
  // en silence, alors que ses autres dossiers continuaient.
  for (const [status, label] of [['past_due', 'paiement en retard'], ['canceled', 'résilié, période payée en cours']]) {
    await subscribe(P3, 'essentiel', { status });
    await asService();
    assert.ok((await q('select pages_limit from public.ai_quota_state($1)', [P3]))[0].pages_limit > 0, `${label} : quota de l'offre toujours ouvert`);
    const piece = await addPiece(P3, P3D2.id, `client-${status}.pdf`);
    await asSuperuser();
    assert.equal((await q(`select 1 from public.ai_jobs where document_id = $1 and status = 'queued'`, [piece])).length, 1, `${label} : dossier d'essai traité comme les autres dossiers du client`);
    const j = await jobOf(P3D2.id, 'extract');
    await asService();
    assert.equal((await q('select public.trial_allows($1, 9999) as r', [j]))[0].r, null, `${label} : worker non bloqué par l'essai`);
  }
  // Abonnement réellement terminé (période payée échue) : la garde d'essai s'applique de nouveau.
  await subscribe(P3, 'essentiel', { status: 'canceled', start: new Date(Date.now() - 40 * 86400000).toISOString(), end: new Date(Date.now() - 86400000).toISOString() });
  const apres = await addPiece(P3, P3D2.id, 'apres-fin-abonnement.pdf');
  await asSuperuser();
  assert.equal((await q('select 1 from public.ai_jobs where document_id = $1', [apres])).length, 0, 'abonnement terminé : pièce hors manifeste refusée');
  await asUser(P3);
  await rejects(q('select public.enable_ai_processing($1, $2)', [P3D1.id, 'ia-2026-10']), /SUBSCRIPTION_REQUIRED/);
  // État attendu par le test de retour arrière : P3 abonné actif.
  await subscribe(P3, 'essentiel');
});

await test('Essai : retour arrière niveau 1 — garde retirée, dossiers d\'essai non abonnés désactivés, compteurs conservés', async () => {
  await asSuperuser();
  const slots = (await q('select count(*)::int n from public.trial_slots'))[0].n;
  const journal = (await q('select count(*)::int n from public.trial_events'))[0].n;
  await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261125120000_essai_prospect.down.sql'), 'utf8'));
  const [r] = await q(`select to_regprocedure('public.trial_claim_slot(uuid, uuid, text, text)') as c, to_regprocedure('public.trial_allows(uuid, integer)') as a,
                              to_regclass('public.trial_slots') as t,
                              (select count(*)::int from pg_trigger where tgname = 'ai_jobs_trial_gate') as g`);
  assert.deepEqual([r.c, r.a, r.g], [null, null, 0]);
  assert.ok(r.t, 'tables conservées');
  assert.equal((await q('select count(*)::int n from public.trial_slots'))[0].n, slots);
  assert.equal((await q('select count(*)::int n from public.trial_events'))[0].n, journal);
  assert.equal((await q('select enabled from public.trial_settings'))[0].enabled, false);
  assert.equal((await q('select enabled_at from public.dossier_ai_settings where dossier_id = $1', [P2D1.id]))[0].enabled_at, null, 'dossier d\'essai (non abonné) désactivé');
  assert.equal(await openJobs(P2D1.id, 'extract'), 0);
  assert.ok((await q('select enabled_at from public.dossier_ai_settings where dossier_id = $1', [P3D2.id]))[0].enabled_at, 'prospect devenu abonné : dossier laissé actif');
  await rejects(q('delete from public.trial_slots'), /ESSAI_IMMUABLE/);
});

// ── Messagerie directe (migration 20261125130000) ───────────────────────────
const MAIL_ENC = 'v1.' + 'A'.repeat(16) + '.' + 'B'.repeat(40);
await test('Messagerie directe : droit par offre, cloisonnement, jetons inaccessibles et jamais en clair', async () => {
  const MA = await newUser('mail-a@test.local');
  const MB = await newUser('mail-b@test.local');
  await subscribe(MA, 'essentiel');
  await asUser(MA);
  assert.equal((await q('select public.mail_connect_access() as ok'))[0].ok, false, 'Essentiel : non inclus');
  await rejects(q('select public.mail_connect_included($1)', [MA]), /permission denied/);
  await rejects(q('select public.mail_connection_has_reception($1)', [MA]), /permission denied/);
  await subscribe(MA, 'entrepreneur');
  await asUser(MA);
  assert.equal((await q('select public.mail_connect_access() as ok'))[0].ok, true, 'Entrepreneur : inclus');
  await asAnon();
  await rejects(q('select public.mail_connect_access()'), /permission denied/);

  // Aucune écriture directe par un client : ni connexion, ni message, ni jeton.
  await asUser(MA);
  await rejects(q(`insert into public.mail_connections (user_id, provider) values ($1, 'gmail')`, [MA]), /row-level security/);
  await asSuperuser();
  const [c] = await q(`insert into public.mail_connections (user_id, provider, address) values ($1, 'gmail', 'a@example.com') returning id, status, history_import, import_since`, [MA]);
  assert.equal(c.status, 'pending');
  assert.equal(c.history_import, false, 'historique global désactivé par défaut');
  assert.ok(Math.abs(Date.now() - new Date(c.import_since).getTime()) < 60_000, 'périmètre : à partir de la connexion');
  await rejects(q(`insert into public.mail_connections (user_id, provider) values ($1, 'yahoo')`, [MB]), /check/);

  // Jetons : format chiffré imposé par la base, table sans aucun accès client.
  await rejects(q(`insert into public.mail_connection_tokens (connection_id, refresh_token_enc) values ($1, '1//jeton-en-clair')`, [c.id]), /check/);
  await rejects(q(`insert into public.mail_connection_tokens (connection_id, refresh_token_enc, access_token_enc) values ($1, $2, 'ya29.en-clair')`, [c.id, MAIL_ENC]), /check/);
  await q(`insert into public.mail_connection_tokens (connection_id, refresh_token_enc, access_token_enc) values ($1, $2, $2)`, [c.id, MAIL_ENC]);
  for (const who of [MA, MB]) {
    await asUser(who);
    await rejects(q('select * from public.mail_connection_tokens'), /permission denied/);
    await rejects(q(`insert into public.mail_connection_tokens (connection_id, refresh_token_enc) values ($1, $2)`, [c.id, MAIL_ENC]), /permission denied/);
    await rejects(q('delete from public.mail_connection_tokens'), /permission denied/);
  }
  await asAnon();
  await rejects(q('select * from public.mail_connection_tokens'), /permission denied/);
  await asSuperuser();
  const [rls] = await (q(`select relrowsecurity as on, (select count(*)::int from pg_policies where tablename = 'mail_connection_tokens') as policies from pg_class where oid = 'public.mail_connection_tokens'::regclass`));
  assert.equal(rls.on, true);
  assert.equal(rls.policies, 0, 'aucune policy : rôle serveur seul');

  // Cloisonnement : le titulaire lit sa connexion, pas un autre compte.
  await asUser(MA);
  assert.equal((await q('select count(*)::int n from public.mail_connections'))[0].n, 1);
  await q(`update public.mail_connections set status = 'connected', address = 'pirate@example.com'`);
  await asUser(MB);
  assert.equal((await q('select count(*)::int n from public.mail_connections'))[0].n, 0, 'B ne voit pas la connexion de A');
  await asSuperuser();
  const [still] = await q('select status, address from public.mail_connections where id = $1', [c.id]);
  assert.deepEqual([still.status, still.address], ['pending', 'a@example.com'], 'aucune mise à jour directe par le client');

  // Une boîte n'est reliée qu'à un compte ; une connexion active par fournisseur.
  await rejects(q(`insert into public.mail_connections (user_id, provider, address) values ($1, 'gmail', 'A@Example.com')`, [MB]), /mail_connections_mailbox_once/);
  await rejects(q(`insert into public.mail_connections (user_id, provider, address) values ($1, 'gmail', 'autre@example.com')`, [MA]), /mail_connections_one_active/);
});

await test('Messagerie directe : « connected » après réception réelle, dédup, classement, pause/reprise, déconnexion', async () => {
  const MA = await newUser('mail-c@test.local');
  const MB = await newUser('mail-d@test.local');
  await subscribe(MA, 'entrepreneur');
  await subscribe(MB, 'entrepreneur');
  const DA = await insertDossier(MA, { title: 'Dossier messagerie' });
  const DB = await insertDossier(MB, { title: 'Dossier de B' });
  await asSuperuser();
  const [c] = await q(`insert into public.mail_connections (user_id, provider, address, sync_cursor, subscription_id, watch_expires_at) values ($1, 'microsoft', 'c@contoso.com', 'https://graph.microsoft.com/v1.0/x', 'sub-1', now() + interval '3 days') returning id`, [MA]);
  await q(`insert into public.mail_connection_tokens (connection_id, refresh_token_enc) values ($1, $2)`, [c.id, MAIL_ENC]);

  // « connected » refusé tant qu'aucun message réel n'est enregistré.
  await rejects(q(`update public.mail_connections set status = 'connected' where id = $1`, [c.id]), /MAIL_CONNECTED_REQUIRES_RECEPTION/);
  await rejects(q(`insert into public.mail_connections (user_id, provider, status) values ($1, 'gmail', 'connected')`, [MA]), /MAIL_CONNECTED_REQUIRES_RECEPTION/);
  // Un message hors périmètre (filtered) ou en cours (received) ne confirme rien.
  await q(`insert into public.mail_messages (connection_id, user_id, provider, message_id, status) values ($1, $2, 'microsoft', 'hors-perimetre', 'filtered'), ($1, $2, 'microsoft', 'en-cours', 'received')`, [c.id, MA]);
  await rejects(q(`update public.mail_connections set status = 'connected' where id = $1`, [c.id]), /MAIL_CONNECTED_REQUIRES_RECEPTION/);
  const [m1] = await q(`insert into public.mail_messages (connection_id, user_id, provider, message_id, from_addr, subject, status, suggested_dossier_id) values ($1, $2, 'microsoft', 'M1', 'f@example.org', 'Contrat', 'a_classer', $3) returning id`, [c.id, MA, DA]);
  await q(`update public.mail_connections set status = 'connected' where id = $1`, [c.id]);

  // Dédup : fournisseur + identifiant, par compte.
  await rejects(q(`insert into public.mail_messages (connection_id, user_id, provider, message_id) values ($1, $2, 'microsoft', 'M1')`, [c.id, MA]), /mail_messages_dedup/);
  const [cb] = await q(`insert into public.mail_connections (user_id, provider, address) values ($1, 'microsoft', 'd@contoso.com') returning id`, [MB]);
  await q(`insert into public.mail_messages (connection_id, user_id, provider, message_id, status) values ($1, $2, 'microsoft', 'M1', 'a_classer')`, [cb.id, MB]);

  // Cloisonnement des messages et du journal ; aucune écriture directe.
  await asUser(MB);
  assert.equal((await q(`select count(*)::int n from public.mail_messages where user_id = $1`, [MA]))[0].n, 0, 'B ne voit pas les messages de A');
  await rejects(q('select public.mail_message_assign($1, $2)', [m1.id, DB]), /FORBIDDEN/);
  await rejects(q('select public.mail_message_ignore($1)', [m1.id]), /FORBIDDEN/);
  await rejects(q('select public.mail_connection_pause($1)', [c.id]), /FORBIDDEN/);
  await rejects(q('select public.mail_connection_resume($1)', [c.id]), /FORBIDDEN/);
  await rejects(q('select public.mail_connection_disconnect($1)', [c.id]), /FORBIDDEN/);
  await asUser(MA);
  assert.equal((await q('select count(*)::int n from public.mail_messages'))[0].n, 3);
  await q(`update public.mail_messages set status = 'stored', dossier_id = $1`, [DA]);
  await rejects(q(`insert into public.mail_messages (connection_id, user_id, provider, message_id) values ($1, $2, 'microsoft', 'faux')`, [c.id, MA]), /row-level security/);
  await rejects(q(`insert into public.mail_connection_events (connection_id, user_id, type) values ($1, $2, 'faux')`, [c.id, MA]), /row-level security/);
  assert.equal((await q(`select status from public.mail_messages where id = $1`, [m1.id]))[0].status, 'a_classer', 'aucune mise à jour directe');
  // Aucune remise à zéro par suppression directe (dédup, réception, journal).
  await q('delete from public.mail_messages');
  await q('delete from public.mail_connection_events');
  await q('delete from public.mail_connections');
  assert.equal((await q('select count(*)::int n from public.mail_messages'))[0].n, 3, 'aucune suppression directe');
  assert.equal((await q('select count(*)::int n from public.mail_connections'))[0].n, 1, 'aucune suppression directe');
  // Le classement ne vaut que pour SON message : celui d'un autre compte, même
  // vers le dossier de ce compte, est refusé (paramètres d'un autre utilisateur).
  await asUser(MB);
  await rejects(q('select public.mail_message_assign($1, $2)', [m1.id, DA]), /FORBIDDEN/);
  await asUser(MA);

  // Classement par le titulaire : dossier d'un autre refusé, puis mise en file.
  await rejects(q('select public.mail_message_assign($1, $2)', [m1.id, DB]), /FORBIDDEN/);
  await q('select public.mail_message_assign($1, $2)', [m1.id, DA]);
  const [queued] = await q('select status, dossier_id, classified_at from public.mail_messages where id = $1', [m1.id]);
  assert.deepEqual([queued.status, queued.dossier_id], ['queued', DA]);
  assert.ok(queued.classified_at);
  await rejects(q('select public.mail_message_assign($1, $2)', [m1.id, DA]), /MAIL_MESSAGE_NOT_PENDING/);
  await rejects(q('select public.mail_message_ignore($1)', [m1.id]), /MAIL_MESSAGE_NOT_PENDING/);
  await asSuperuser();
  const [m2] = await q(`insert into public.mail_messages (connection_id, user_id, provider, message_id, status) values ($1, $2, 'microsoft', 'M2', 'a_classer') returning id`, [c.id, MA]);
  await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'dossier_cloture', 'Dossier clôturé')`, [DA, MA]);
  await asUser(MA);
  await rejects(q('select public.mail_message_assign($1, $2)', [m2.id, DA]), /DOSSIER_CLOTURE/);
  await q('select public.mail_message_ignore($1)', [m2.id]);
  assert.equal((await q('select status from public.mail_messages where id = $1', [m2.id]))[0].status, 'ignored');

  // Pause puis reprise : le périmètre repart de maintenant, curseur remis à zéro.
  await asSuperuser();
  await q(`update public.mail_connections set import_since = now() - interval '10 days' where id = $1`, [c.id]);
  await asUser(MA);
  await q('select public.mail_connection_pause($1)', [c.id]);
  await q('select public.mail_connection_pause($1)', [c.id]);
  assert.equal((await q('select status from public.mail_connections where id = $1', [c.id]))[0].status, 'paused');
  await subscribe(MA, 'essentiel');
  await asUser(MA);
  await rejects(q('select public.mail_connection_resume($1)', [c.id]), /FEATURE_NOT_INCLUDED/);
  await subscribe(MA, 'entrepreneur');
  await asUser(MA);
  await q('select public.mail_connection_resume($1)', [c.id]);
  const [res] = await q('select status, sync_cursor, watch_expires_at, import_since from public.mail_connections where id = $1', [c.id]);
  assert.equal(res.status, 'connected', 'déjà confirmée par une réception réelle');
  assert.equal(res.sync_cursor, null);
  assert.equal(res.watch_expires_at, null);
  assert.ok(Date.now() - new Date(res.import_since).getTime() < 60_000, 'rien de la pause n’est importé');
  assert.equal((await q(`select count(*)::int n from public.mail_connection_events where connection_id = $1 and type in ('pause', 'reprise')`, [c.id]))[0].n, 2);
  // Reprise d'une connexion jamais confirmée : retour à « pending », pas « connected ».
  await asSuperuser();
  await q(`delete from public.mail_messages where connection_id = $1`, [cb.id]);
  await asUser(MB);
  await q('select public.mail_connection_pause($1)', [cb.id]);
  await q('select public.mail_connection_resume($1)', [cb.id]);
  assert.equal((await q('select status from public.mail_connections where id = $1', [cb.id]))[0].status, 'pending');

  // Déconnexion : statut révoqué ET jetons effacés ; historique conservé ; terminal.
  await asUser(MA);
  await q('select public.mail_connection_disconnect($1)', [c.id]);
  const [rev] = await q('select status, revoked_at, sync_cursor, subscription_id from public.mail_connections where id = $1', [c.id]);
  assert.equal(rev.status, 'revoked');
  assert.ok(rev.revoked_at);
  assert.deepEqual([rev.sync_cursor, rev.subscription_id], [null, null]);
  assert.equal((await q('select count(*)::int n from public.mail_messages where connection_id = $1', [c.id]))[0].n, 4, 'historique conservé');
  await rejects(q('select public.mail_connection_resume($1)', [c.id]), /MAIL_CONNECTION_REVOKED/);
  await rejects(q('select public.mail_connection_pause($1)', [c.id]), /MAIL_CONNECTION_REVOKED/);
  await q('select public.mail_connection_disconnect($1)', [c.id]);
  await asSuperuser();
  assert.equal((await q('select count(*)::int n from public.mail_connection_tokens where connection_id = $1', [c.id]))[0].n, 0, 'jetons effacés');
  await rejects(q(`update public.mail_connections set status = 'pending' where id = $1`, [c.id]), /MAIL_CONNECTION_REVOKED/);
  // Reconnecter = nouvelle connexion (nouvelle autorisation), même boîte possible.
  await q(`insert into public.mail_connections (user_id, provider, address) values ($1, 'microsoft', 'c@contoso.com')`, [MA]);
});

await test('Messagerie directe : retour arrière niveau 1 — jetons effacés, connexions révoquées, historique conservé', async () => {
  await asSuperuser();
  const messages = (await q('select count(*)::int n from public.mail_messages'))[0].n;
  assert.ok((await q(`select count(*)::int n from public.mail_connections where status <> 'revoked'`))[0].n > 0);
  await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261125130000_messagerie_directe.down.sql'), 'utf8'));
  assert.equal((await q('select count(*)::int n from public.mail_connection_tokens'))[0].n, 0);
  assert.equal((await q(`select count(*)::int n from public.mail_connections where status <> 'revoked'`))[0].n, 0);
  assert.equal((await q('select count(*)::int n from public.mail_messages'))[0].n, messages, 'historique conservé');
  const [r] = await q(`select to_regprocedure('public.mail_connection_resume(uuid)') as r, to_regprocedure('public.mail_connect_access()') as a, to_regclass('public.mail_connections') as t`);
  assert.equal(r.r, null);
  assert.equal(r.a, null);
  assert.ok(r.t, 'tables conservées');
  // La migration est rejouable après le retour arrière (idempotente).
  await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261125130000_messagerie_directe.sql'), 'utf8'));
  assert.ok((await q(`select to_regprocedure('public.mail_connection_resume(uuid)') as r`))[0].r);
});

// ── Supervision fondateur (migration 20261125140000) ────────────────────────
await test('Supervision : lecture agrégée — non-admin refusé, agrégats exacts, aucun contenu', async () => {
  const alerte = (o, code) => o.alertes.find((a) => a.code === code)?.valeur ?? 0;
  const overview = async () => (await q('select public.admin_supervision_overview() as o'))[0].o;
  // Refus : anonyme, client, écriture directe des réglages.
  await asAnon();
  await rejects(q('select public.admin_supervision_overview()'), /permission denied/);
  await asUser(A);
  await rejects(q('select public.admin_supervision_overview()'), /FORBIDDEN/);
  await rejects(q(`select public.ai_admin_set_pause(true, 'tentative client')`), /FORBIDDEN/);
  await rejects(q('select public.ai_admin_set_budget_alert(100)'), /FORBIDDEN/);
  assert.equal((await q('select * from public.ai_engine_control')).length, 0, 'client : réglages illisibles');
  await asUser(ADMIN);
  await q('update public.ai_engine_control set paused_at = now()');
  await asSuperuser();
  assert.equal((await q('select paused_at from public.ai_engine_control'))[0].paused_at, null, 'aucune écriture directe, même admin');

  await asUser(ADMIN);
  const before = await overview();
  assert.equal(before.version, 1);
  assert.equal(before.moteur.installe, true);
  assert.equal(before.moteur.en_pause, false);

  // Données fictives : deux comptes, pièces, extractions, travaux, e-mails.
  const S1 = await newUser('supervision-1@test.local');
  const S2 = await newUser('supervision-2@test.local');
  await subscribe(S1, 'essentiel'); // 50 pages, 0 action
  await subscribe(S2, 'entrepreneur'); // 150 pages, 20 actions
  const D1 = await insertDossier(S1, { title: 'Titre confidentiel S1' });
  const D2 = await insertDossier(S2, { title: 'Titre confidentiel S2' });
  await asSuperuser();
  const doc = async (d, u, name, size, deleted = false) => (await q(
    `insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, size_bytes, deleted_at)
     values ($1::uuid, $2::uuid, $2::text || '/' || $1::text || '/' || $3::text, $3::text, 'piece', $4::bigint,
             case when $5::boolean then now() end) returning id`,
    [d, u, name, size, deleted],
  ))[0].id;
  const d1a = await doc(D1, S1, 'secret-contrat.pdf', 1000);
  await doc(D1, S1, 'secret-corbeille.pdf', 2500, true);
  await doc(D1, S1, 'secret-sans-taille.pdf', null);
  const d2a = await doc(D2, S2, 'secret-facture.pdf', 4000);
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, pages, cost_cents, data)
           values ($1, $2, $3, 'ok', 45, 12.5, '{"texte":"contenu extrait confidentiel"}')`, [D1, S1, d1a]);
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, pages, cost_cents)
           values ($1, $2, $3, 'ok', 150, 30)`, [D2, S2, d2a]);
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, cost_cents)
           values ($1, $2, 1, '{"resume":"synthèse confidentielle"}', 7.5)`, [D1, S1]);
  const job = async (kind, status, attempts, runAfter, lastError, finished) => (await q(
    `insert into public.ai_jobs (dossier_id, user_id, kind, status, attempts, run_after, last_error, finished_at)
     values ($1, $2, $3, $4, $5, now() - $6::interval, $7, case when $8::boolean then now() end) returning id`,
    [D1, S1, kind, status, attempts, runAfter, lastError, finished],
  ))[0].id;
  const stuck = await job('consolidate', 'queued', 1, '2 hours', 'erreur passagère boom', false);
  await job('extract', 'failed', 3, '0 seconds', 'erreur définitive boom', true);
  await job('render', 'failed', 3, '0 seconds', 'erreur définitive boom', true);
  await job('extract', 'failed', 3, '0 seconds', 'traitement interrompu (délai dépassé ou panne du worker)', true);
  await job('extract', 'failed', 1, '0 seconds', 'BUDGET: plafond mensuel atteint — traitement en pause', true);
  await job('publish', 'done', 1, '0 seconds', null, true);
  await q(`insert into public.inbound_emails (user_id, dossier_id, provider_email_id, from_addr, subject, status)
           values ($1, $2, 'sup_err', 'exp@externe.fr', 'Objet confidentiel', 'error'),
                  ($1, $2, 'sup_ok', 'exp@externe.fr', 'Objet confidentiel', 'stored')`, [S1, D1]);

  await asUser(ADMIN);
  const o = await overview();
  const at = (obj, path) => path.split('.').reduce((v, k) => v?.[k], obj) ?? 0;
  const delta = (path) => at(o, path) - at(before, path);
  // File : états, reprises, blocages, échecs par catégorie.
  assert.equal(delta('file.par_statut.queued'), 1);
  assert.equal(delta('file.par_statut.failed'), 4);
  assert.equal(delta('file.par_statut.done'), 1);
  assert.equal(delta('file.bloques'), 1);
  assert.equal(delta('file.reprises_en_cours'), 1);
  assert.equal(delta('file.termines_24h'), 1);
  assert.equal(delta('file.echecs_24h'), 4);
  assert.equal(delta('file.echecs_definitifs_7j'), 3, 'hors pauses budget');
  assert.equal(delta('file.pauses_budget_mois'), 1);
  assert.equal(delta('file.erreurs_30j.budget_ou_quota'), 1);
  assert.equal(delta('file.erreurs_30j.interruption'), 1);
  assert.equal(delta('file.erreurs_30j.autre'), 2);
  assert.equal(delta('file.dossiers_multi_echecs_7j'), 1);
  assert.equal(delta('file.ouverts_par_type.consolidate'), 1);
  // Traitements, coût global, e-mails, stockage, abonnements.
  assert.equal(delta('traitements_mois.extractions_ok'), 2);
  assert.equal(delta('traitements_mois.pages_lues'), 195);
  assert.equal(delta('traitements_mois.analyses'), 1);
  assert.equal(delta('budget.cout_global_mois_cents'), 50);
  assert.equal(delta('emails_entrants.recus_30j'), 2);
  assert.equal(delta('emails_entrants.stockes_30j'), 1);
  assert.equal(delta('emails_entrants.en_erreur_7j'), 1);
  assert.equal(delta('stockage.octets'), 7500);
  assert.equal(delta('stockage.documents'), 4);
  assert.equal(delta('stockage.documents_sans_taille'), 1);
  assert.equal(delta('stockage.octets_corbeille'), 2500);
  assert.equal(delta('abonnements.par_statut.active'), 2);
  assert.equal(delta('abonnements.en_cours_par_offre.essentiel'), 1);
  assert.equal(delta('abonnements.en_cours_par_offre.entrepreneur'), 1);
  assert.equal(delta('comptes_total'), 2);
  // Par compte : valeurs exactes.
  const c1 = o.comptes.find((c) => c.user_id === S1);
  const c2 = o.comptes.find((c) => c.user_id === S2);
  assert.deepEqual(c1, {
    user_id: S1, offre: 'essentiel', statut_abonnement: 'active', cout_ia_mois_cents: 20,
    pages_utilisees: 45, pages_limite: 50, actions_utilisees: 0, actions_limite: 0, quota_pct: 90,
    octets: 3500, documents: 3, dossiers: 1,
  });
  assert.equal(c2.cout_ia_mois_cents, 30);
  assert.equal(c2.quota_pct, 100);
  assert.equal(c2.pages_limite, 150);
  assert.equal(c2.actions_limite, 20);
  assert.equal(c2.octets, 4000);
  assert.ok(o.comptes.indexOf(c2) < o.comptes.indexOf(c1), 'tri : coût décroissant');
  // Alertes de saturation.
  assert.equal(alerte(o, 'QUOTA_80') - alerte(before, 'QUOTA_80'), 1);
  assert.equal(alerte(o, 'QUOTA_ATTEINT') - alerte(before, 'QUOTA_ATTEINT'), 1);
  assert.equal(alerte(o, 'FILE_BLOQUEE'), o.file.bloques);
  assert.equal(alerte(o, 'ECHECS_REPETES'), o.file.echecs_definitifs_7j);
  assert.equal(alerte(o, 'PAUSES_BUDGET'), o.file.pauses_budget_mois);
  assert.equal(alerte(o, 'EMAILS_EN_ERREUR'), o.emails_entrants.en_erreur_7j);
  assert.equal(alerte(o, 'BUDGET_GLOBAL_80') + alerte(o, 'BUDGET_GLOBAL_ATTEINT'), 0, 'sans repère : aucune alerte budget');
  // Repère d'alerte du budget global : 80 % puis atteint ; valeur invalide refusée.
  const G = o.budget.cout_global_mois_cents;
  await rejects(q('select public.ai_admin_set_budget_alert(0)'), /PARAMETRE_INVALIDE/);
  await q('select public.ai_admin_set_budget_alert($1)', [Math.ceil(G / 0.9)]);
  const o80 = await overview();
  assert.ok(alerte(o80, 'BUDGET_GLOBAL_80') >= 80 && alerte(o80, 'BUDGET_GLOBAL_80') < 100);
  assert.equal(o80.budget.repere_alerte_cents, Math.ceil(G / 0.9));
  await q('select public.ai_admin_set_budget_alert($1)', [Math.max(1, Math.floor(G))]);
  assert.ok(alerte(await overview(), 'BUDGET_GLOBAL_ATTEINT') >= 100);
  await q('select public.ai_admin_set_budget_alert(null)');
  assert.equal((await overview()).budget.repere_alerte_cents, null);
  // Aucun contenu : ni nom de fichier, ni titre, ni texte extrait, ni libellé d'erreur, ni e-mail.
  const brut = JSON.stringify(o);
  for (const interdit of ['secret-', 'onfidentiel', 'boom', 'plafond mensuel', '@']) {
    assert.ok(!brut.includes(interdit), `fuite : ${interdit}`);
  }
  // Historique des actions : super admin seul ; l'admin support lit le reste.
  assert.equal(o.actions_admin.visible, true);
  assert.ok(o.actions_admin.dernieres.length <= 30);
  await asUser(SUPPORT);
  const os = await overview();
  assert.equal(os.actions_admin.visible, false);
  assert.equal(os.actions_admin.dernieres, undefined);
  assert.equal(os.abonnements.derogations_actives, null);
  assert.equal(os.file.par_statut.failed, o.file.par_statut.failed);

  // Pause sécurisée : motif obligatoire, plus rien n'est réclamé, journalisée, réversible.
  await asUser(ADMIN);
  await rejects(q(`select public.ai_admin_set_pause(true, ' ')`), /MOTIF_REQUIS/);
  await q(`select public.ai_admin_set_pause(true, 'maintenance de recette')`);
  const op = await overview();
  assert.equal(op.moteur.en_pause, true);
  assert.equal(alerte(op, 'MOTEUR_EN_PAUSE'), 1);
  assert.equal(alerte(op, 'FILE_BLOQUEE'), 0, 'en pause : l’attente en file n’est pas une alerte');
  assert.ok(!JSON.stringify(op).includes('maintenance de recette'), 'le motif reste hors de la lecture agrégée');
  const depuis = op.moteur.en_pause_depuis;
  await q(`select public.ai_admin_set_pause(true, 'second appel')`);
  assert.equal((await overview()).moteur.en_pause_depuis, depuis, 'pause idempotente : date d’origine conservée');
  await asService();
  assert.equal((await q(`select id from public.ai_claim_jobs('pause', 20)`)).length, 0, 'en pause : rien n’est réclamé');
  await asUser(A);
  await rejects(q(`select * from public.ai_claim_jobs('client', 1)`), /FORBIDDEN|permission denied/);
  await asSuperuser();
  const [still] = await q('select status, attempts from public.ai_jobs where id = $1', [stuck]);
  assert.deepEqual(still, { status: 'queued', attempts: 1 }, 'travail intact pendant la pause');
  await asUser(ADMIN);
  await q('select public.ai_admin_set_pause(false)');
  assert.equal((await overview()).moteur.en_pause, false);
  await asService();
  const repris = await q(`select id from public.ai_claim_jobs('reprise', 20)`);
  assert.ok(repris.some((j) => j.id === stuck), 'reprise : le travail en attente est réclamé');
  await asSuperuser();
  const journal = await q(`select action, actor_id, metadata from public.audit_logs where action like 'ia_moteur_%' order by created_at, action`);
  assert.deepEqual(journal.map((j) => j.action).sort(), ['ia_moteur_pause', 'ia_moteur_pause', 'ia_moteur_reprise']);
  assert.ok(journal.every((j) => j.actor_id === ADMIN));
  assert.ok(journal.some((j) => j.metadata.motif === 'maintenance de recette'));
  await asUser(ADMIN);
  assert.ok((await overview()).actions_admin.par_action_30j.ia_moteur_reprise >= 1);
});

// Dernier test : le retour arrière modifie le schéma pour la suite.
await test('IA : retour arrière niveau 1 — moteur neutralisé, données conservées', async () => {
  const D = await insertDossier(IA_C, { title: 'Avant retour arrière' });
  await asUser(IA_C);
  await q('select public.enable_ai_processing($1, $2)', [D, 'ia-2026-10']);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1::uuid, $2::uuid, $2::text || '/' || $1::text || '/a.pdf', 'a.pdf', 'piece')`, [D, IA_C]);
  assert.equal(await openJobs(D, 'extract'), 1);
  await asSuperuser();
  const before = (await q('select count(*)::int n from public.ai_jobs'))[0].n;
  await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261023120000_moteur_documentaire_ia.down.sql'), 'utf8'));
  assert.equal(await openJobs(D, 'extract'), 0, 'travaux ouverts annulés');
  assert.equal((await q('select count(*)::int n from public.ai_jobs'))[0].n, before, 'historique conservé');
  assert.equal((await q('select public.ai_engine_enabled() as on'))[0].on, false);
  await asUser(IA_C);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1::uuid, $2::uuid, $2::text || '/' || $1::text || '/b.pdf', 'b.pdf', 'piece')`, [D, IA_C]);
  assert.equal(await openJobs(D, 'extract'), 0, 'nouvelle pièce : aucune mise en file');
  await asUser(IA_C);
  await rejects(q('select public.enable_ai_processing($1, $2)', [D, 'ia-2026-10']), /permission denied/);
});

await test('IA : retour arrière 20261104 — fonctions retirées, bilans conservés', async () => {
  await asSuperuser();
  await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261104120000_ia_budget_global.down.sql'), 'utf8'));
  const [r] = await q(`select to_regprocedure('public.ai_global_month_cost_cents()') as g, to_regprocedure('public.ai_health_snapshot()') as h, to_regclass('public.ai_health_reports') as t`);
  assert.equal(r.g, null);
  assert.equal(r.h, null);
  assert.ok(r.t, 'table des bilans conservée');
});

await test('Supervision : retour arrière 20261125 — lecture retirée, file restaurée, réglages conservés', async () => {
  await asSuperuser();
  await q('update public.ai_engine_control set paused_at = now()');
  await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261125140000_supervision_fondateur.down.sql'), 'utf8'));
  const [r] = await q(`select to_regprocedure('public.admin_supervision_overview()') as o,
                              to_regprocedure('public.ai_admin_set_pause(boolean, text)') as p,
                              to_regclass('public.ai_engine_control') as t,
                              pg_get_functiondef('public.ai_claim_jobs(text, integer)'::regprocedure) as def`);
  assert.equal(r.o, null);
  assert.equal(r.p, null);
  assert.ok(r.t, 'réglages conservés');
  assert.ok(!r.def.includes('ai_engine_control'), 'ai_claim_jobs : corps d’origine');
  await asService();
  await q(`select id from public.ai_claim_jobs('apres-retour', 1)`);
  await asUser(A);
  await rejects(q(`select * from public.ai_claim_jobs('client', 1)`), /FORBIDDEN|permission denied/);
});

// Production au 2026-11-25 : moteur IA non installé (20261023 → 20261118 absentes).
// La supervision doit s'installer et répondre quand même (blocs IA à null).
await test('Supervision : installation sans le moteur IA — lecture disponible, blocs IA à null', async () => {
  const db2 = new PGlite();
  await db2.exec(STUBS);
  const insert = async (email) =>
    (await db2.query(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email])).rows[0].id;
  const admin2 = await insert('prestige.seller@icloud.com');
  const sansIa = files.filter((f) => f < '20261023' || f.startsWith('20261103') || f.startsWith('20261125140000') || f.startsWith('20261125150000'));
  assert.ok(sansIa.includes('20261125140000_supervision_fondateur.sql'));
  for (const f of sansIa) {
    await db2.exec(migrationSql(f));
  }
  const client2 = await insert('client@test.local');
  const as = (id) => db2.exec(`set role authenticated; set request.jwt.claims = '${JSON.stringify({ sub: id, role: 'authenticated' })}';`);
  const overview = async () => (await db2.query('select public.admin_supervision_overview() as o')).rows[0].o;
  await as(client2);
  await rejects(overview(), /FORBIDDEN/);
  await as(admin2);
  const o = await overview();
  assert.equal(o.moteur.installe, false);
  assert.equal(o.file, null);
  assert.equal(o.traitements_mois, null);
  assert.equal(o.emails_entrants, null);
  assert.equal(o.budget.cout_global_mois_cents, 0);
  assert.deepEqual(o.alertes, []);
  assert.equal(o.stockage.documents, 0);
  assert.equal(o.actions_admin.visible, true);
  await db2.query(`select public.ai_admin_set_pause(true, 'pause sans moteur')`);
  assert.equal((await overview()).moteur.en_pause, true);
  await db2.close();
});

console.log('\nClairDossier Intelligence dans l’espace client (20261126120000)');
await test('intelligence : installable sans le moteur IA (même base que la production actuelle)', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db3 = new PGlite();
  await db3.exec(STUBS);
  const sansIa = files.filter((f) => f < '20261023' || f.startsWith('20261103') || f.startsWith('20261125140000') || f.startsWith('20261125150000') || f.startsWith('20261126120000'));
  for (const f of sansIa) await db3.exec(migrationSql(f));
  const r = await db3.query(`select to_regclass('public.client_automations') as t, to_regclass('public.ai_jobs') as ia`);
  assert.equal(r.rows[0].t, 'client_automations');
  assert.equal(r.rows[0].ia, null, 'le moteur IA n’est pas installé');
  await db3.close();
});
const IA = await newUser('ia.titulaire@test.fr');
const IB = await newUser('ia.autre@test.fr');
const IS = await newUser('ia.sans.abonnement@test.fr');
await subscribe(IA, 'essentiel', { status: 'active' });
await subscribe(IB, 'essentiel', { status: 'active' });
const dIA = await insertDossier(IA, { title: 'Bail commercial' });
const dIB = await insertDossier(IB, { title: 'Dossier de B' });
await test('intelligence : historique et préférences privés, rattachement au dossier d’autrui refusé', async () => {
  await asUser(IA);
  await q(`insert into public.assistant_turns (user_id, dossier_id, author, body) values ($1, $2, 'vous', 'Résume ce dossier')`, [IA, dIA]);
  await rejects(q(`insert into public.assistant_turns (user_id, dossier_id, author, body) values ($1, $2, 'vous', 'intrusion')`, [IA, dIB]), /row-level security/);
  await q(`insert into public.assistant_preferences (user_id, body) values ($1, 'Vouvoyer mes interlocuteurs')`, [IA]);
  await rejects(q(`insert into public.assistant_preferences (user_id, body) values ($1, 'VOUVOYER mes interlocuteurs')`, [IA]), /duplicate|unique/);
  await rejects(q(`insert into public.assistant_preferences (user_id, body) values ($1, 'x')`, [IB]), /row-level security/);
  for (let i = 0; i < 11; i++) await q(`insert into public.assistant_preferences (user_id, body) values ($1, $2)`, [IA, `Règle ${i}`]);
  await rejects(q(`insert into public.assistant_preferences (user_id, body) values ($1, 'Règle de trop')`, [IA]), /PREFERENCES_PLEINES/);
  await asUser(IB);
  assert.equal((await q('select count(*)::int as n from public.assistant_turns')).at(0).n, 0);
  assert.equal((await q('select count(*)::int as n from public.assistant_preferences')).at(0).n, 0);
});
await test('intelligence : automatisation créée seulement par un abonné, par fonction, rejouable sans doublon', async () => {
  await asUser(IS);
  await rejects(q(`select * from public.create_client_automation('bilan_dossiers', 'hebdo', 5::smallint, 8::smallint)`), /SUBSCRIPTION_REQUIRED/);
  await asUser(IA);
  await rejects(q(`insert into public.client_automations (user_id, action, frequence, title) values ($1, 'bilan_dossiers', 'quotidien', 'x')`, [IA]), /row-level security/);
  const [a1] = await q(`select * from public.create_client_automation('bilan_dossiers', 'hebdo', 5::smallint, 8::smallint)`);
  const [a2] = await q(`select * from public.create_client_automation('bilan_dossiers', 'hebdo', 5::smallint, 8::smallint)`);
  assert.equal(a1.id, a2.id, 'même demande confirmée deux fois = une seule automatisation');
  assert.ok(a1.next_run_at, 'prochaine échéance calculée');
  const local = (await q(`select to_char($1::timestamptz at time zone 'Europe/Paris', 'ID HH24:MI') as l`, [a1.next_run_at]))[0].l;
  assert.equal(local, '5 08:00', 'vendredi 8 h, heure de Paris');
  await asUser(IB);
  await rejects(q(`select * from public.set_client_automation_status($1, 'annuler')`, [a1.id]), /AUTOMATISATION_INTROUVABLE/);
  assert.equal((await q('select count(*)::int as n from public.client_automations')).at(0).n, 0, 'B ne voit pas l’automatisation de A');
  await rejects(q(`select public.run_client_automations()`), /permission denied/);
});
await test('intelligence : exécution par la base — une preuve par échéance, alertes sans doublon, bilan, arrêt sans abonnement', async () => {
  await asSuperuser();
  const auj = (await q(`select (now() at time zone 'Europe/Paris')::date as d`))[0].d;
  await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Réponse au bailleur', $3::date + 6)`, [dIA, IA, auj]);
  await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Lointaine', $3::date + 90)`, [dIA, IA, auj]);
  await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Secret de B', $3::date + 2)`, [dIB, IB, auj]);
  await asUser(IA);
  const [al] = await q(`select * from public.create_client_automation('prevenir_echeances', 'quotidien', null, 8::smallint)`);
  await asSuperuser();
  await q(`update public.client_automations set next_run_at = now() - interval '1 minute'`);
  const r1 = (await q(`select public.run_client_automations() as r`))[0].r;
  assert.equal(r1.executees, 2, 'les deux automatisations dues de A');
  const r2 = (await q(`select public.run_client_automations(now() + interval '1 second') as r`))[0].r;
  assert.equal(r2.executees, 0, 'rien n’est refait avant la prochaine échéance');
  await asUser(IA);
  const notes = await q('select kind, title, body from public.client_notifications order by kind');
  assert.deepEqual(notes.map((n) => n.kind), ['bilan', 'echeance']);
  assert.match(notes[1].title, /dans 6 jours/);
  assert.doesNotMatch(JSON.stringify(notes), /Secret de B|Lointaine/);
  await rejects(q(`update public.client_notifications set read_at = now()`).then(async () => {
    if ((await q('select count(*)::int as n from public.client_notifications where read_at is not null'))[0].n) throw new Error('écriture directe acceptée');
    throw new Error('row-level security : aucune ligne modifiable');
  }), /row-level security/);
  assert.equal((await q('select public.mark_client_notifications_read() as n'))[0].n, 2);
  await asUser(IB);
  assert.equal((await q('select public.mark_client_notifications_read() as n'))[0].n, 0, 'B ne touche pas aux notifications de A');
  await asUser(IA);
  const runs = await q('select status from public.client_automation_runs where automation_id = $1', [al.id]);
  assert.deepEqual(runs.map((x) => x.status), ['faite']);
  // Rejouer la même échéance (deux passages simultanés) : aucune seconde exécution, aucune seconde alerte.
  await asSuperuser();
  const due = (await q('select due from public.client_automation_runs where automation_id = $1', [al.id]))[0].due;
  await q(`update public.client_automations set next_run_at = $2 where id = $1`, [al.id, due]);
  assert.equal((await q(`select public.run_client_automations() as r`))[0].r.ignorees, 1);
  assert.equal((await q(`select count(*)::int as n from public.client_notifications where user_id = $1 and kind = 'echeance'`, [IA]))[0].n, 1);
  // Abonnement terminé : arrêt avec motif, aucune exécution.
  await q(`update public.client_automations set next_run_at = now() - interval '1 minute' where id = $1`, [al.id]);
  await q(`update public.subscriptions set status = 'canceled' where user_id = $1`, [IA]);
  await q(`select public.run_client_automations()`);
  const [st] = await q('select status, motif from public.client_automations where id = $1', [al.id]);
  assert.deepEqual([st.status, st.motif], ['arretee', 'Abonnement inactif']);
  await q(`update public.subscriptions set status = 'active' where user_id = $1`, [IA]);
});
await test('intelligence : « à chaque pièce reçue » devient dû au dépôt d’une pièce', async () => {
  await asUser(IA);
  const [p] = await q(`select * from public.create_client_automation('bilan_dossiers', 'piece', null, 8::smallint)`);
  assert.equal(p.next_run_at, null);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'facture.pdf', 'piece')`, [dIA, IA, `${IA}/facture.pdf`]);
  await asSuperuser();
  assert.notEqual((await q('select next_run_at from public.client_automations where id = $1', [p.id]))[0].next_run_at, null);
});
await test('intelligence : retour arrière propre puis réinstallation', async () => {
  await asSuperuser();
  await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261126120000_intelligence_espace_client.down.sql'), 'utf8'));
  assert.equal((await q(`select to_regclass('public.client_automations') as t`))[0].t, null);
  await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261126120000_intelligence_espace_client.sql'), 'utf8'));
  assert.equal((await q(`select to_regclass('public.client_automations') as t`))[0].t, 'client_automations');
});

console.log('\nAnalyse automatique par compte (20261128120000)');
{
  const setGate = async (mode) => { await asSuperuser(); await q(`update public.ai_auto_gate set mode = $1 where id = 1`, [mode]); };
  const adminGate = async (mode) => { await asUser(ADMIN, 'aal2'); return (await q(`select public.ai_admin_set_auto_gate($1) as m`, [mode]))[0].m; };
  const settings = async (d) => { await asSuperuser(); return (await q(`select enabled_at, consent_reference, review_mode from public.dossier_ai_settings where dossier_id = $1`, [d]))[0] ?? null; };
  const extractJobs = async (d) => { await asSuperuser(); return (await q(`select document_id from public.ai_jobs where dossier_id = $1 and kind = 'extract' and status in ('queued','running')`, [d])).map((r) => r.document_id); };
  // Le test « retour arrière niveau 1 » a retiré le déclencheur de mise en file et le droit
  // d'activation : on rétablit l'état de production (moteur installé) pour ces tests.
  await asSuperuser();
  await q('grant execute on function public.enable_ai_processing(uuid, text) to authenticated');
  await db.exec(`drop trigger if exists documents_ai_enqueue on public.dossier_documents;
    create trigger documents_ai_enqueue after insert or update of deleted_at on public.dossier_documents
    for each row execute function public.documents_ai_enqueue();`);
  const CA = await newUser('compte.a@test.fr');
  const CB = await newUser('compte.b@test.fr');
  const CS = await newUser('compte.sans.abonnement@test.fr');
  await subscribe(CA, 'essentiel', { status: 'active' });
  await subscribe(CB, 'essentiel', { status: 'active' });
  // Plus de 5 dossiers de test pour A : dérogation illimitée (ne change rien à l'éligibilité, déjà acquise).
  await asSuperuser();
  await q(`insert into public.entitlement_overrides (user_id, mode, reason, active) values ($1, 'unlimited', 'tests compte', true)`, [CA]);
  const vieux = await insertDossier(CA, { title: 'Dossier antérieur' });
  const ancienne = await addPiece(CA, vieux, 'ancienne.pdf');

  await test('compte : interrupteur fermé par défaut → acceptation refusée, aucune activation, lecture réservée à l’admin', async () => {
    await setGate('ferme');
    await asUser(CA);
    await rejects(q(`select public.accept_ai_account('ia-2026-11')`), /ANALYSE_FERMEE/);
    await rejects(q(`select public.enable_ai_processing($1, 'ia-2026-11')`, [vieux]), /ANALYSE_FERMEE/);
    assert.equal((await q(`select count(*)::int as n from public.ai_auto_gate`))[0].n, 0, 'un client ne lit pas l’interrupteur');
    await addPiece(CA, vieux, 'pendant-fermeture.pdf');
    assert.equal(await settings(vieux), null);
  });

  await test('compte : pilote → réservé aux administrateurs ; version de conditions en liste blanche', async () => {
    await setGate('pilote');
    await asUser(CA);
    await rejects(q(`select public.accept_ai_account('ia-2026-11')`), /ANALYSE_FERMEE/);
    await asUser(ADMIN);
    await rejects(q(`select public.accept_ai_account('nimporte-quoi')`), /TERMS_VERSION_INVALIDE/);
    const [st] = await q(`select * from public.my_ai_account()`);
    assert.deepEqual([st.gate_allows, st.enabled], [true, false]);
  });

  await test('compte : ouvert → acceptation horodatée, versionnée, lisible par le seul titulaire', async () => {
    await setGate('ouvert');
    await asUser(CA);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    const [st] = await q(`select * from public.my_ai_account()`);
    assert.deepEqual([st.enabled, st.terms_version, st.eligible], [true, 'ia-2026-11', true]);
    assert.ok(st.accepted_at);
    await asUser(CB);
    assert.equal((await q(`select count(*)::int as n from public.ai_account_settings`))[0].n, 0, 'B ne voit pas le réglage de A');
    await rejects(q(`insert into public.ai_account_settings (user_id, enabled_at, terms_version) values ($1, now(), 'x')`, [CB]), /row-level security|permission denied/);
  });

  await test('compte : nouvelle pièce → dossier activé et mis en file, sans relire les anciennes pièces', async () => {
    const nouvelle = await addPiece(CA, vieux, 'nouvelle.pdf');
    const s = await settings(vieux);
    assert.ok(s?.enabled_at);
    assert.match(s.consent_reference, /^compte:ia-2026-11:/);
    assert.equal(s.review_mode, 'auto');
    assert.deepEqual(await extractJobs(vieux), [nouvelle], 'seule la nouvelle pièce est lue');
    assert.equal(await openJobs(vieux, 'consolidate'), 1);
    await asSuperuser();
    assert.equal((await q(`select count(*)::int as n from public.dossier_events where dossier_id = $1 and type = 'ia_activee'`, [vieux]))[0].n, 1, 'un seul événement');
  });

  await test('compte : réouverture d’un dossier activé par le compte → anciennes pièces toujours non lues', async () => {
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'done', finished_at = now() where dossier_id = $1`, [vieux]);
    await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'dossier_rouvert', 'test')`, [vieux, CA]);
    assert.ok(!(await extractJobs(vieux)).includes(ancienne), 'la pièce antérieure n’est pas relue');
  });

  await test('compte : pièce de B dans le dossier de A refusée, sans aucun effet', async () => {
    const d = await insertDossier(CA, { title: 'Dossier de A' });
    await asUser(CB);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2::uuid, $2::text || '/x', 'intrus.pdf', 'piece')`, [d, CB]), /row-level security|permission denied/);
    assert.equal(await settings(d), null);
  });

  await test('compte : nouveau dossier, isolement entre comptes, sans abonnement ignoré', async () => {
    const d = await insertDossier(CA, { title: 'Nouveau dossier' });
    await addPiece(CA, d, 'contrat.pdf');
    assert.ok((await settings(d))?.enabled_at);
    const dB = await insertDossier(CB, { title: 'Dossier de B' });
    await addPiece(CB, dB, 'b.pdf');
    assert.equal(await settings(dB), null, 'B n’a rien accepté');
    await asUser(CS);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    const dS = await insertDossier(CS, { title: 'Sans abonnement' });
    await addPiece(CS, dS, 's.pdf');
    assert.equal(await settings(dS), null, 'pas d’abonnement : pas d’analyse');
  });

  await test('compte : coupe-circuit — fermeture par l’admin annule les travaux et bloque toute nouvelle mise en file', async () => {
    await setGate('ouvert');
    const d = await insertDossier(CA, { title: 'Coupe-circuit' });
    await addPiece(CA, d, 'avant.pdf');
    assert.equal((await extractJobs(d)).length, 1);
    assert.equal(await adminGate('ferme'), 'ferme');
    assert.equal((await extractJobs(d)).length, 0, 'travaux en file annulés');
    await addPiece(CA, d, 'apres.pdf');
    assert.equal((await extractJobs(d)).length, 0, 'aucune nouvelle mise en file');
    await setGate('ouvert');
  });

  await test('compte : fin d’abonnement → plus aucune mise en file pour les dossiers du compte', async () => {
    const CF = await newUser('compte.fin.abonnement@test.fr');
    await subscribe(CF, 'essentiel', { status: 'active' });
    await asUser(CF);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    const d = await insertDossier(CF, { title: 'Abonnement' });
    await addPiece(CF, d, 'un.pdf');
    await asSuperuser();
    await q(`update public.subscriptions set status = 'canceled' where user_id = $1`, [CF]);
    await addPiece(CF, d, 'deux.pdf');
    assert.equal((await extractJobs(d)).length, 1, 'seule la pièce déposée sous abonnement');
  });

  await test('compte : pilote → publication automatique (20261129) ; désactivation explicite d’un dossier respectée', async () => {
    await setGate('pilote');
    await asUser(ADMIN);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    await asSuperuser();
    await q(`insert into public.entitlement_overrides (user_id, mode, reason, active) values ($1, 'unlimited', 'test pilote', true)`, [ADMIN]);
    const d = await insertDossier(ADMIN, { title: 'Pilote' });
    await addPiece(ADMIN, d, 'p.pdf');
    assert.equal((await settings(d))?.review_mode, 'auto');
    await asUser(ADMIN);
    await q(`select public.disable_ai_processing($1)`, [d]);
    await addPiece(ADMIN, d, 'p2.pdf');
    assert.equal((await settings(d)).enabled_at, null, 'un dossier désactivé ne se réactive pas seul');
    await setGate('ouvert');
  });

  await test('compte : désactivation → tous les dossiers coupés (par compte ET par dossier), travaux annulés, journalisé', async () => {
    const parDossier = await insertDossier(CA, { title: 'Activé à la main' });
    await addPiece(CA, parDossier, 'ancien.pdf');
    await asUser(CA);
    await q(`select public.enable_ai_processing($1, 'ia-2026-11')`, [parDossier]);
    assert.equal((await settings(parDossier)).consent_reference, null, 'demande expresse : pièces antérieures incluses');
    await asUser(CA);
    await q(`select public.disable_ai_account()`);
    assert.equal((await settings(vieux)).enabled_at, null);
    assert.equal((await settings(parDossier)).enabled_at, null, 'le dossier activé à la main est coupé aussi');
    assert.equal(await openJobs(parDossier, 'extract'), 0);
    await asSuperuser();
    assert.ok((await q(`select count(*)::int as n from public.dossier_events where dossier_id = $1 and type = 'ia_desactivee'`, [vieux]))[0].n >= 1);
    const d = await insertDossier(CA, { title: 'Après désactivation' });
    await addPiece(CA, d, 'x.pdf');
    assert.equal(await settings(d), null);
    await asUser(CA);
    assert.equal((await q(`select * from public.my_ai_account()`))[0].enabled, false);
  });

  await test('compte : nouvelle acceptation → les dossiers coupés depuis Mon compte reprennent à la pièce suivante', async () => {
    await asUser(CA);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    await addPiece(CA, vieux, 'reprise.pdf');
    assert.ok((await settings(vieux)).enabled_at, 'dossier « par compte » réactivé');
  });

  await test('compte : interrupteur réservé à l’administration ; écriture directe sans effet ; visiteur refusé', async () => {
    await asUser(CA);
    await rejects(q(`select public.ai_admin_set_auto_gate('ouvert')`), /FORBIDDEN/);
    await setGate('ferme');
    await asUser(CA);
    await q(`update public.ai_auto_gate set mode = 'ouvert'`).catch(() => {});
    await asSuperuser();
    assert.equal((await q(`select mode from public.ai_auto_gate`))[0].mode, 'ferme', 'écriture directe sans effet');
    await asAnon();
    await rejects(q(`select public.accept_ai_account('ia-2026-11')`), /permission denied|AUTH_REQUIRED/);
  });

  await test('compte : retour arrière → dossiers « par compte » coupés, preuve archivée, puis réinstallation', async () => {
    await setGate('ouvert');
    await asSuperuser();
    const avant = (await q(`select count(*)::int as n from public.ai_account_settings`))[0].n;
    await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261128120000_ia_activation_compte.down.sql'), 'utf8'));
    assert.equal((await q(`select to_regclass('public.ai_account_settings') as t`))[0].t, null);
    assert.equal((await q(`select count(*)::int as n from public.ai_account_settings_archive`))[0].n, avant, 'acceptations archivées');
    assert.equal((await q(`select count(*)::int as n from public.dossier_ai_settings where consent_reference like 'compte%' and enabled_at is not null`))[0].n, 0);
    await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261128120000_ia_activation_compte.sql'), 'utf8'));
    assert.equal((await q(`select mode from public.ai_auto_gate`))[0].mode, 'ferme');
  });
}

console.log('\nComptes pilotes (20261130120000)');
{
  const MIGRATION = readFileSync(join(root, 'supabase', 'migrations', '20261130120000_ia_comptes_pilotes.sql'), 'utf8');
  const ROLLBACK = readFileSync(join(root, 'supabase', 'rollback', '20261130120000_ia_comptes_pilotes.down.sql'), 'utf8');
  const setGate = async (mode) => { await asSuperuser(); await q(`update public.ai_auto_gate set mode = $1 where id = 1`, [mode]); };
  const extractJobs = async (d) => { await asSuperuser(); return (await q(`select document_id from public.ai_jobs where dossier_id = $1 and kind = 'extract' and status in ('queued','running')`, [d])).map((r) => r.document_id); };
  const gateFn = async () => { await asSuperuser(); return (await q(`select pg_get_functiondef('public.ai_auto_gate_allows(uuid)'::regprocedure) as def, proacl::text as acl from pg_proc where oid = 'public.ai_auto_gate_allows(uuid)'::regprocedure`))[0]; };
  // Le bloc précédent vient de réinstaller 20261128120000 : ai_auto_gate_allows est celle d'origine.
  const origine = await gateFn();
  await asSuperuser();
  await db.exec(MIGRATION);
  const PA = await newUser('pilote.a@test.fr');
  const PB = await newUser('pilote.b@test.fr');
  await subscribe(PA, 'essentiel', { status: 'active' });
  await subscribe(PB, 'essentiel', { status: 'active' });
  const dA = await insertDossier(PA, { title: 'Dossier pilote A' });

  await test('pilotes : en pilote, compte éligible hors liste refusé (ANALYSE_FERMEE), aucun travail', async () => {
    await setGate('pilote');
    await asUser(PA);
    await rejects(q(`select public.accept_ai_account('ia-2026-11')`), /ANALYSE_FERMEE/);
    const [st] = await q(`select * from public.my_ai_account()`);
    assert.deepEqual([st.gate_allows, st.eligible], [false, true]);
    await addPiece(PA, dA, 'hors-liste.pdf');
    assert.deepEqual(await extractJobs(dA), []);
  });

  await test('pilotes : un non-administrateur ne peut ni ajouter, ni lister, ni lire ou écrire la table ; visiteur refusé', async () => {
    await asUser(PA);
    await rejects(q(`select public.ai_admin_set_pilot_account($1, true, 'moi')`, [PA]), /FORBIDDEN/);
    await rejects(q(`select public.ai_admin_add_pilot_account_by_email('pilote.a@test.fr', 'moi')`), /FORBIDDEN/);
    await rejects(q(`select public.ai_admin_add_pilot_account_by_email('inconnu@test.fr', 'sonde')`), /FORBIDDEN/);
    await rejects(q(`select * from public.ai_admin_list_pilot_accounts()`), /FORBIDDEN/);
    await rejects(q(`insert into public.ai_pilot_accounts (user_id, note) values ($1, 'x')`, [PA]), /row-level security|permission denied/);
    await rejects(q(`select public.ai_auto_gate_allows($1)`, [PA]), /permission denied/);
    await asAnon();
    await rejects(q(`select public.ai_admin_set_pilot_account($1, true, 'x')`, [PA]), /permission denied|AUTH_REQUIRED/);
    await rejects(q(`select * from public.ai_admin_list_pilot_accounts()`), /permission denied|AUTH_REQUIRED/);
    await asSuperuser();
    assert.equal((await q(`select count(*)::int as n from public.ai_pilot_accounts`))[0].n, 0);
  });

  await test('pilotes : ajout par un administrateur (e-mail résolu côté serveur, note obligatoire, compte existant), journalisé', async () => {
    await asUser(ADMIN, 'aal2');
    await rejects(q(`select public.ai_admin_add_pilot_account_by_email('pilote.a@test.fr', '   ')`), /NOTE_REQUISE/);
    await rejects(q(`select public.ai_admin_add_pilot_account_by_email('pilote.a@test.fr', $1)`, ['x'.repeat(201)]), /NOTE_TROP_LONGUE/);
    await rejects(q(`select public.ai_admin_add_pilot_account_by_email('inconnu@test.fr', 'note')`), /COMPTE_INTROUVABLE/);
    await rejects(q(`select public.ai_admin_set_pilot_account(gen_random_uuid(), true, 'note')`), /COMPTE_INTROUVABLE/);
    const [r] = await q(`select public.ai_admin_add_pilot_account_by_email('  Pilote.A@test.fr ', 'Compte de test fictif') as id`);
    assert.equal(r.id, PA);
    const liste = await q(`select * from public.ai_admin_list_pilot_accounts()`);
    assert.deepEqual(liste.map((l) => [l.user_id, l.email, l.note]), [[PA, 'pilote.a@test.fr', 'Compte de test fictif']]);
    assert.ok(liste[0].created_at);
    assert.equal((await q(`select count(*)::int as n from public.ai_pilot_accounts`))[0].n, 1, 'lecture directe réservée à l’administration');
    await asUser(PB);
    assert.equal((await q(`select count(*)::int as n from public.ai_pilot_accounts`))[0].n, 0, 'un client ne lit pas la liste');
    await asSuperuser();
    const [log] = await q(`select actor_id, metadata from public.audit_logs where action = 'ia_compte_pilote_ajoute' and target_user_id = $1`, [PA]);
    assert.equal(log.actor_id, ADMIN);
    assert.equal(log.metadata.note, 'Compte de test fictif');
  });

  await test('pilotes : compte de la liste → acceptation possible, un dépôt met un travail en file ; les autres restent refusés', async () => {
    await asUser(PA);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    assert.equal((await q(`select * from public.my_ai_account()`))[0].gate_allows, true);
    const piece = await addPiece(PA, dA, 'pilote.pdf');
    assert.deepEqual(await extractJobs(dA), [piece]);
    await asUser(PB);
    await rejects(q(`select public.accept_ai_account('ia-2026-11')`), /ANALYSE_FERMEE/);
  });

  await test('pilotes : retrait → travaux en file annulés, nouveau dépôt sans travail, acceptation de nouveau refusée, journalisé', async () => {
    assert.equal((await extractJobs(dA)).length, 1);
    await asUser(ADMIN, 'aal2');
    assert.equal((await q(`select public.ai_admin_set_pilot_account($1, false, null) as r`, [PA]))[0].r, false);
    assert.equal((await q(`select * from public.ai_admin_list_pilot_accounts()`)).length, 0);
    assert.deepEqual(await extractJobs(dA), [], 'travaux en file annulés');
    await addPiece(PA, dA, 'apres-retrait.pdf');
    assert.deepEqual(await extractJobs(dA), [], 'aucune nouvelle mise en file');
    await asUser(PA);
    await rejects(q(`select public.accept_ai_account('ia-2026-11')`), /ANALYSE_FERMEE/);
    await asSuperuser();
    const [log] = await q(`select metadata from public.audit_logs where action = 'ia_compte_pilote_retire' and target_user_id = $1`, [PA]);
    assert.ok(log.metadata.travaux_annules >= 1);
  });

  await test('pilotes : en « fermé » la liste ne donne aucun droit ; en « ouvert » elle n’en retire aucun', async () => {
    await asUser(ADMIN, 'aal2');
    await q(`select public.ai_admin_set_pilot_account($1, true, 'Compte de test fictif')`, [PA]);
    await setGate('ferme');
    await asUser(PA);
    await rejects(q(`select public.accept_ai_account('ia-2026-11')`), /ANALYSE_FERMEE/);
    assert.equal((await q(`select * from public.my_ai_account()`))[0].gate_allows, false);
    await addPiece(PA, dA, 'pendant-fermeture.pdf');
    assert.deepEqual(await extractJobs(dA), []);
    await setGate('ouvert');
    await asUser(PB);
    assert.equal((await q(`select * from public.my_ai_account()`))[0].gate_allows, true);
    await setGate('pilote');
    const reprise = await addPiece(PA, dA, 'reprise-pilote.pdf');
    assert.deepEqual(await extractJobs(dA), [reprise], 'de retour en pilote, le compte de la liste repasse');
  });

  await test('pilotes : retour arrière → fonction d’origine à l’identique, travaux coupés, liste archivée ; réinstallation rejouable', async () => {
    await asSuperuser();
    const avant = (await q(`select count(*)::int as n from public.ai_pilot_accounts`))[0].n;
    assert.equal(avant, 1);
    await db.exec(ROLLBACK);
    assert.deepEqual(await gateFn(), origine, 'ai_auto_gate_allows : corps, attributs et droits d’origine');
    assert.equal((await q(`select to_regclass('public.ai_pilot_accounts') as t`))[0].t, null);
    assert.equal((await q(`select count(*)::int as n from public.ai_pilot_accounts_archive`))[0].n, avant, 'liste archivée');
    assert.equal((await q(`select count(*)::int as n from pg_proc where proname in ('ai_admin_set_pilot_account', 'ai_admin_add_pilot_account_by_email', 'ai_admin_list_pilot_accounts')`))[0].n, 0);
    assert.deepEqual(await extractJobs(dA), [], 'le compte pilote ne passe plus : travaux annulés');
    await asUser(ADMIN);
    assert.equal((await q(`select * from public.my_ai_account()`))[0].gate_allows, true, 'les administrateurs passent toujours en pilote');
    await asSuperuser();
    await db.exec(ROLLBACK);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION);
    assert.equal((await q(`select count(*)::int as n from public.ai_pilot_accounts`))[0].n, 0, 'réinstallation : liste vide, à reconstituer');
    assert.equal((await q(`select count(*)::int as n from public.ai_pilot_accounts_archive`))[0].n, avant);
    await asUser(ADMIN, 'aal2');
    await q(`select public.ai_admin_add_pilot_account_by_email('pilote.b@test.fr', 'Après réinstallation')`);
    await asUser(PB);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    await asUser(ADMIN, 'aal2');
    await q(`select public.ai_admin_set_pilot_account($1, false, null)`, [PB]);
    await setGate('ferme');
  });
}

console.log('\nAssistant avec modèle : comptabilité (20261128130000)');
{
  const UA = await newUser('assistant.a@test.fr');
  const UB = await newUser('assistant.b@test.fr');
  const pot = async (u) => {
    await asSuperuser();
    return (await q(`select reserved_micro::int as r, spent_micro::int as s from public.assistant_pots where month = to_char(now() at time zone 'UTC', 'YYYY-MM') and user_id is not distinct from $1`, [u]))[0] ?? { r: 0, s: 0 };
  };
  const reserve = async (u, micro, g = 1_000_000, perUser = 400_000) => { await asSuperuser(); return (await q(`select public.assistant_reserve($1, $2, $3, $4) as ok`, [u, micro, g, perUser]))[0].ok; };
  const settle = async (u, r, a) => { await asSuperuser(); await q(`select public.assistant_settle($1, $2, $3)`, [u, r, a]); };

  await test('assistant : réservation dans les plafonds, refus au-delà (compte puis global), rien réservé en cas de refus', async () => {
    assert.equal(await reserve(UA, 300_000), true);
    assert.equal(await reserve(UA, 200_000), false, 'plafond du compte (400 000)');
    assert.deepEqual(await pot(UA), { r: 300_000, s: 0 }, 'le refus ne réserve rien');
    assert.equal(await reserve(UB, 400_000), true);
    assert.equal(await reserve(UB, 1), false, 'plafond du compte B atteint');
    assert.equal(await reserve(UA, 100_000), true);
    assert.equal(await reserve(UA, 1, 800_000), false, 'plafond global atteint (800 000 réservés)');
  });

  await test('assistant : réconciliation au coût réel (réservation libérée, dépense comptée)', async () => {
    await settle(UA, 300_000, 12_345);
    assert.deepEqual(await pot(UA), { r: 100_000, s: 12_345 });
    const g = await pot(null);
    assert.equal(g.r, 500_000);
    assert.equal(g.s, 12_345);
    await settle(UA, 999_999_999, 0);
    assert.equal((await pot(UA)).r, 0, 'jamais négatif');
  });

  await test('assistant : fonctions réservées au serveur ; journal lisible par le seul titulaire', async () => {
    await asUser(UA);
    await rejects(q(`select public.assistant_reserve($1, 1, 1000000, 1000000)`, [UA]), /permission denied/);
    await rejects(q(`select public.assistant_settle($1, 0, 1)`, [UA]), /permission denied/);
    await asSuperuser();
    await q(`insert into public.assistant_usage (user_id, model, status, actual_micro) values ($1, 'claude-haiku-5-5', 'ok', 42), ($2, 'claude-haiku-5-5', 'ok', 7)`, [UA, UB]);
    await asUser(UA);
    const rows = await q(`select user_id from public.assistant_usage`);
    assert.deepEqual(rows.map((r) => r.user_id), [UA], 'A ne voit que ses appels');
    await rejects(q(`insert into public.assistant_usage (user_id, model, status) values ($1, 'x', 'ok')`, [UA]), /row-level security|permission denied/);
    assert.equal((await q(`select count(*)::int as n from public.assistant_pots where user_id is null`))[0].n, 0, 'le pot global n’est visible que de l’administration');
  });

  await test('assistant : retour arrière propre puis réinstallation', async () => {
    await asSuperuser();
    await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261128130000_assistant_budget.down.sql'), 'utf8'));
    assert.equal((await q(`select to_regclass('public.assistant_pots') as t`))[0].t, null);
    await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261128130000_assistant_budget.sql'), 'utf8'));
    assert.equal((await q(`select to_regclass('public.assistant_usage') as t`))[0].t, 'assistant_usage');
  });
}

console.log('\nAutopilote : réveil immédiat, synthèse sans attente, publication automatique (20261129120000)');
{
  await asSuperuser();
  // Les retours arrière testés plus haut ont réinstallé d'anciennes versions : on rejoue la migration.
  await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261129120000_autopilot.sql'), 'utf8'));
  await q(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);
  await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where status in ('queued', 'running')`);
  const kicks = async () => { await asSuperuser(); return (await q(`select count(*)::int as n from net.calls where body->>'source' = 'depot'`))[0].n; };
  const job = async (d, kind) => { await asSuperuser(); return (await q(`select id, status, run_after <= now() as du from public.ai_jobs where dossier_id = $1 and kind = $2 and status in ('queued','running') limit 1`, [d, kind]))[0] ?? null; };
  const P = await newUser('autopilote@test.fr');
  await subscribe(P, 'essentiel', { status: 'active' });
  await asSuperuser();
  await q(`insert into public.entitlement_overrides (user_id, mode, reason, active) values ($1, 'unlimited', 'tests autopilote', true)`, [P]);
  await asUser(P);
  await q(`select public.accept_ai_account('ia-2026-11')`);

  await test('autopilote : un dépôt réveille le worker aussitôt, sans clic ; publication automatique par défaut', async () => {
    const avant = await kicks();
    const d = await insertDossier(P, { title: 'Dépôt simple' });
    await addPiece(P, d, 'contrat.pdf');
    assert.equal((await kicks()) - avant, 1, 'un réveil pour la pièce déposée');
    await asSuperuser();
    assert.equal((await q(`select review_mode from public.dossier_ai_settings where dossier_id = $1`, [d]))[0].review_mode, 'auto');
    assert.equal((await job(d, 'consolidate')).du, false, 'synthèse différée tant que la lecture est en cours');
  });

  await test('autopilote : dernière lecture terminée → synthèse immédiate et nouveau réveil', async () => {
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where status in ('queued', 'running')`);
    const d = await insertDossier(P, { title: 'Deux pièces' });
    await addPiece(P, d, 'a.pdf');
    await addPiece(P, d, 'b.pdf');
    await asSuperuser();
    const [e1, e2] = await q(`select id from public.ai_jobs where dossier_id = $1 and kind = 'extract' order by created_at, id`, [d]);
    await q(`update public.ai_jobs set status = 'running' where id in ($1, $2)`, [e1.id, e2.id]);
    await q(`update public.ai_jobs set status = 'done', finished_at = now() where id = $1`, [e1.id]);
    assert.equal((await job(d, 'consolidate')).du, false, 'une lecture reste en cours : pas encore de synthèse');
    const avant = await kicks();
    await q(`update public.ai_jobs set status = 'done', finished_at = now() where id = $1`, [e2.id]);
    assert.equal((await job(d, 'consolidate')).du, true, 'synthèse avancée');
    assert.equal((await kicks()) - avant, 1, 'un seul réveil pour la synthèse');
  });

  await test('autopilote : rafale de dépôts → 3 réveils au plus ; aucun réveil au-delà de 3 travaux en cours', async () => {
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where status in ('queued', 'running')`);
    const d = await insertDossier(P, { title: 'Rafale' });
    const avant = await kicks();
    for (let i = 0; i < 8; i++) await addPiece(P, d, `piece-${i}.pdf`);
    assert.equal((await kicks()) - avant, 3);
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'running' where id in (select id from public.ai_jobs where dossier_id = $1 and kind = 'extract' and status = 'queued' limit 3)`, [d]);
    const milieu = await kicks();
    await addPiece(P, d, 'encore.pdf');
    assert.equal((await kicks()) - milieu, 0, '3 travaux en cours : les workers enchaînent seuls');
  });

  await test('autopilote : réveil jamais bloquant (réseau absent) ; fonctions internes non appelables par un client', async () => {
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where status in ('queued', 'running')`);
    await db.exec(`alter function net.http_post(text, jsonb, jsonb, jsonb, integer) rename to http_post_absent`);
    const d = await insertDossier(P, { title: 'Sans réseau' });
    await addPiece(P, d, 'ok.pdf');
    assert.ok(await job(d, 'extract'), 'le dépôt aboutit et le travail est en file');
    await db.exec(`alter function net.http_post_absent(text, jsonb, jsonb, jsonb, integer) rename to http_post`);
    await asUser(P);
    await rejects(q(`select public.ai_worker_kick()`), /permission denied/);
  });

  await test('autopilote : retour arrière propre puis réinstallation', async () => {
    await asSuperuser();
    await db.exec(readFileSync(join(root, 'supabase', 'rollback', '20261129120000_autopilot.down.sql'), 'utf8'));
    assert.equal((await q(`select to_regprocedure('public.ai_worker_kick()') as f`))[0].f, null);
    const avant = await kicks();
    const d = await insertDossier(P, { title: 'Sans autopilote' });
    await addPiece(P, d, 'x.pdf');
    assert.equal((await kicks()) - avant, 0);
    assert.ok(await job(d, 'extract'), 'la file et pg_cron suffisent');
    await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261129120000_autopilot.sql'), 'utf8'));
    assert.equal((await q(`select to_regprocedure('public.ai_worker_kick()')::text as f`))[0].f, 'ai_worker_kick()');
  });
}

console.log('\nConcurrence et équité : bornes globale et par compte, réclamation équitable (20261130130000)');
{
  const MIGRATION = readFileSync(join(root, 'supabase', 'migrations', '20261130130000_ia_concurrence.sql'), 'utf8');
  const ROLLBACK = readFileSync(join(root, 'supabase', 'rollback', '20261130130000_ia_concurrence.down.sql'), 'utf8');
  await asSuperuser();
  // Les blocs précédents ont réinstallé d'anciennes versions de la file : état de production = cette migration en dernier.
  await db.exec(MIGRATION);
  await q(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);
  const vider = async () => { await asSuperuser(); await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where status in ('queued', 'running')`); };
  const kicks = async () => { await asSuperuser(); return (await q(`select count(*)::int as n from net.calls where body->>'source' = 'depot'`))[0].n; };
  const claim = async (n = 1) => { await asService(); return q(`select id, user_id, attempts, locked_by from public.ai_claim_jobs('equite', $1)`, [n]); };
  const finish = async (id) => { await asService(); await q('select public.ai_finish_job($1, true)', [id]); };
  const running = async (u = null) => { await asSuperuser(); return (await q(`select count(*)::int as n from public.ai_jobs where status = 'running' and ($1::uuid is null or user_id = $1)`, [u]))[0].n; };
  const compte = async (email) => {
    const u = await newUser(email);
    await subscribe(u, 'essentiel', { status: 'active' });
    await asSuperuser();
    await q(`insert into public.entitlement_overrides (user_id, mode, reason, active) values ($1, 'unlimited', 'tests concurrence', true)`, [u]);
    await asUser(u);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    return u;
  };
  /** Dossier de `n` pièces : `n` lectures dues (la synthèse, différée, n'est pas réclamable). */
  const depot = async (u, n, title) => {
    const d = await insertDossier(u, { title });
    for (let i = 0; i < n; i++) await addPiece(u, d, `piece-${i}.pdf`);
    return d;
  };
  const X = await compte('concurrence-x@test.fr');
  const Y = await compte('concurrence-y@test.fr');
  const Z = await compte('concurrence-z@test.fr');

  await test('concurrence : bornes par défaut (6 au total, 4 par compte), illisibles et non modifiables par un client', async () => {
    await asSuperuser();
    assert.deepEqual(await q(`select max_running, max_running_per_user from public.ai_worker_limits`), [{ max_running: 6, max_running_per_user: 4 }]);
    await rejects(q(`update public.ai_worker_limits set max_running = 0`), /check constraint/);
    await asUser(X);
    await rejects(q(`select * from public.ai_worker_limits`), /permission denied/);
    await rejects(q(`update public.ai_worker_limits set max_running = 20`), /permission denied/);
  });

  await test('concurrence : borne par compte — un gros dossier ne dépasse jamais 4 travaux en cours', async () => {
    await vider();
    await depot(X, 10, 'Gros dossier');
    for (let i = 0; i < 10; i++) await claim(1);
    assert.equal(await running(X), 4);
    assert.equal((await claim(20)).length, 0, 'par lot non plus');
  });

  await test('concurrence : borne globale — 6 travaux en cours au plus, les autres comptes gardent leurs places', async () => {
    await depot(Y, 10, 'Compte Y');
    await depot(Z, 10, 'Compte Z');
    const lot = await claim(20);
    assert.deepEqual(lot.map((j) => j.user_id).sort(), [Y, Z].sort(), 'les 2 places restantes vont aux comptes sans travail en cours');
    assert.equal(await running(), 6);
    assert.equal((await claim(20)).length, 0, 'borne globale atteinte');
    await finish(lot[0].id);
    assert.equal((await claim(20)).length, 1, 'une place libérée = un travail repris');
    assert.equal(await running(), 6);
  });

  await test('concurrence : équité — le compte le moins chargé est servi d’abord ; à charge égale, le plus ancien', async () => {
    await vider();
    await depot(X, 10, 'Ancien et volumineux');
    await depot(Y, 3, 'Récent et petit');
    const ordre = [];
    for (let i = 0; i < 8; i++) ordre.push(...(await claim(1)).map((j) => j.user_id));
    assert.deepEqual(ordre, [X, Y, X, Y, X, Y], 'alternance, puis borne globale');
    // Même partage quand un seul worker réclame par lot.
    await vider();
    await depot(X, 10, 'Lot X');
    await depot(Y, 3, 'Lot Y');
    const lot = await claim(20);
    assert.equal(lot.filter((j) => j.user_id === X).length, 3);
    assert.equal(lot.filter((j) => j.user_id === Y).length, 3);
  });

  await test('concurrence : aucune double réclamation — 30 travaux, chacun pris une seule fois, bornes tenues à chaque lot', async () => {
    await vider();
    await depot(X, 10, 'Tout X');
    await depot(Y, 10, 'Tout Y');
    await depot(Z, 10, 'Tout Z');
    const seen = new Set();
    for (let tour = 0; tour < 40; tour++) {
      const lot = await claim(20);
      assert.equal((await claim(20)).length, 0, 'un travail en cours n’est jamais rendu une seconde fois');
      if (!lot.length) break;
      assert.ok(lot.length <= 6, 'borne globale');
      for (const u of [X, Y, Z]) assert.ok(lot.filter((j) => j.user_id === u).length <= 4, 'borne par compte');
      for (const j of lot) {
        assert.ok(!seen.has(j.id), 'jamais réclamé deux fois');
        assert.deepEqual([j.attempts, j.locked_by], [1, 'equite']);
        seen.add(j.id);
        await finish(j.id);
      }
    }
    // 30 lectures + les 3 synthèses avancées par l'autopilote à la fin de chaque dossier.
    assert.equal(seen.size, 33);
    assert.equal(await running(), 0);
  });

  await test('concurrence : bornes réglables en base, prises en compte dès la réclamation suivante', async () => {
    await vider();
    await q(`update public.ai_worker_limits set max_running = 2, max_running_per_user = 1`);
    await depot(X, 5, 'Réglage X');
    await depot(Y, 5, 'Réglage Y');
    const lot = await claim(20);
    assert.deepEqual(lot.map((j) => j.user_id).sort(), [X, Y].sort());
    assert.equal((await claim(20)).length, 0);
    await asSuperuser();
    await q(`update public.ai_worker_limits set max_running = 6, max_running_per_user = 4`);
    assert.equal((await claim(20)).length, 4, 'bornes relevées : 4 places de plus, sans redéploiement');
  });

  await test('concurrence : réveils alignés sur les bornes — rafale, compte saturé, place libre, relais du worker', async () => {
    await vider();
    let avant = await kicks();
    await depot(X, 10, 'Rafale X');
    assert.equal((await kicks()) - avant, 4, 'un compte : autant de réveils que sa borne');
    await depot(Y, 10, 'Rafale Y');
    assert.equal((await kicks()) - avant, 6, 'deux comptes : la borne globale');
    const lot = await claim(20);
    assert.equal(lot.length, 6);
    avant = await kicks();
    await finish(lot.find((j) => j.user_id === X).id);
    assert.equal((await kicks()) - avant, 0, 'une seule place libre : le worker qui vient de finir la reprend lui-même');
    await finish(lot.find((j) => j.user_id === Y).id);
    assert.equal((await kicks()) - avant, 1, 'deux places libres : un worker de plus');
    // Un seul gros dossier, compte à sa borne : aucun réveil superflu à chaque pièce lue.
    await vider();
    await depot(X, 10, 'Saturé');
    const quatre = await claim(20);
    assert.equal(quatre.length, 4);
    avant = await kicks();
    await finish(quatre[0].id);
    assert.equal((await kicks()) - avant, 0);
    // Relais à la limite de temps : réservé au worker (service role).
    await asService();
    await q(`select public.ai_worker_kick()`);
    assert.equal((await kicks()) - avant, 1);
    await asUser(X);
    await rejects(q(`select public.ai_worker_kick()`), /permission denied/);
  });

  await test('concurrence : la pause d’administration reste respectée (supervision réinstallée, puis cette migration rejouée)', async () => {
    await asSuperuser();
    await db.exec(readFileSync(join(root, 'supabase', 'migrations', '20261125140000_supervision_fondateur.sql'), 'utf8'));
    await db.exec(MIGRATION);
    await vider();
    await depot(X, 2, 'Pause');
    await asSuperuser();
    await q(`update public.ai_engine_control set paused_at = now()`);
    assert.equal((await claim(20)).length, 0, 'en pause : rien n’est réclamé');
    await asSuperuser();
    await q(`update public.ai_engine_control set paused_at = null, paused_by = null, reason = null`);
    assert.equal((await claim(20)).length, 2);
  });

  await test('concurrence : retour arrière propre (file d’origine, 3 réveils) puis réinstallation', async () => {
    await vider();
    await asSuperuser();
    await db.exec(ROLLBACK);
    assert.equal((await q(`select to_regclass('public.ai_worker_limits') as t`))[0].t, null);
    const avant = await kicks();
    await depot(X, 10, 'Sans bornes');
    assert.equal((await kicks()) - avant, 3, 'réveil de 20261129120000');
    assert.equal((await claim(20)).length, 10, 'réclamation d’origine : sans borne par compte');
    assert.equal((await claim(20)).length, 0, 'toujours aucune double réclamation');
    await asUser(X);
    await rejects(q(`select * from public.ai_claim_jobs('client', 1)`), /FORBIDDEN|permission denied/);
    await asSuperuser();
    await db.exec(MIGRATION);
    assert.deepEqual(await q(`select max_running, max_running_per_user from public.ai_worker_limits`), [{ max_running: 6, max_running_per_user: 4 }]);
    await vider();
    await depot(Y, 10, 'Bornes rétablies');
    assert.equal((await claim(20)).length, 4);
    await asUser(Y);
    await rejects(q(`select * from public.ai_claim_jobs('client', 1)`), /FORBIDDEN|permission denied/);
    await vider();
  });
}

console.log('\nSécurité V20 : registre de consommation, coupe-circuit élargi, colonnes réservées, alertes de budget (20261130160000)');
{
  const MIGRATION = readFileSync(join(root, 'supabase', 'migrations', '20261130160000_ia_registre_consommation.sql'), 'utf8');
  const ROLLBACK = readFileSync(join(root, 'supabase', 'rollback', '20261130160000_ia_registre_consommation.down.sql'), 'utf8');
  await asSuperuser();
  // Les blocs précédents ont réinstallé d'anciennes versions (ai_enqueue, compteurs) : état de production = cette migration en dernier.
  await db.exec(MIGRATION);
  await q(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);
  await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where status in ('queued', 'running')`);
  const quota = async (u) => { await asService(); return (await q('select pages_used, pages_limit from public.ai_quota_state($1)', [u]))[0]; };
  const cout = async (u) => { await asService(); return Number((await q('select public.ai_month_cost_cents($1) as c', [u]))[0].c); };
  const coutGlobal = async () => { await asService(); return Number((await q('select public.ai_global_month_cost_cents() as c'))[0].c); };
  const adminGate = async (mode) => { await asUser(ADMIN, 'aal2'); await q(`select public.ai_admin_set_auto_gate($1)`, [mode]); };
  /** Lecture payée d'une pièce, comme le worker : upsert sur la pièce, horodatage renouvelé. */
  const lecture = async (dossier, user, doc, pages, cost) => {
    await asService();
    await q(
      `insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, pages, cost_cents, created_at)
       values ($1, $2, $3, 'ok', 'modele-test', $4, $5, clock_timestamp())
       on conflict (document_id) do update set status = excluded.status, pages = excluded.pages, cost_cents = excluded.cost_cents, created_at = excluded.created_at`,
      [dossier, user, doc, pages, cost]);
  };
  const etat = async (u) => [(await quota(u)).pages_used, await cout(u)];

  // ── S1. Registre de consommation ──────────────────────────────────────────
  const U = await newUser('registre@test.fr');
  await subscribe(U, 'essentiel', { status: 'active' }); // 50 pages par mois
  const D = await insertDossier(U, { title: 'Registre' });
  const P1 = await addPiece(U, D, 'contrat.pdf');
  const P2 = await addPiece(U, D, 'annexe.pdf');

  await test('registre : chaque écriture de lecture payée (horodatage renouvelé) et chaque synthèse comptent une fois — le registre compte ce que le worker écrit, il ne décide pas d’une relecture', async () => {
    await lecture(D, U, P1, 10, 3);
    assert.deepEqual(await etat(U), [10, 3]);
    // Mise à jour sans relecture (même horodatage) : rien de plus.
    await q(`update public.ai_extractions set data = '{"note":"corrigée"}' where document_id = $1`, [P1]);
    assert.deepEqual(await etat(U), [10, 3]);
    // Relecture payée de la même pièce (upsert du worker) : l'extraction est remplacée, la dépense s'ajoute.
    await lecture(D, U, P1, 10, 2);
    assert.deepEqual(await etat(U), [20, 5]);
    // Pièce devenue illisible (aucun appel payé) et pièce jamais lisible : rien de plus.
    await q(`update public.ai_extractions set status = 'unsupported', error = 'illisible', created_at = clock_timestamp() where document_id = $1`, [P1]);
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, error) values ($1, $2, $3, 'unsupported', 'format')`, [D, U, P2]);
    assert.deepEqual(await etat(U), [20, 5]);
    // Synthèse payée : dépense seulement, aucune page. « Aucune pièce exploitable » : rien.
    await q(`insert into public.ai_analyses (dossier_id, user_id, revision, model, data, cost_cents) values ($1, $2, 1, 'modele-test', '{}', 4)`, [D, U]);
    await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data) values ($1, $2, 2, '{}')`, [D, U]);
    assert.deepEqual(await etat(U), [20, 9]);
    await asSuperuser();
    assert.deepEqual(
      await q(`select kind, pages, cost_cents::float as cost from public.ai_usage_ledger where user_id = $1 order by created_at`, [U]),
      [{ kind: 'lecture', pages: 10, cost: 3 }, { kind: 'lecture', pages: 10, cost: 2 }, { kind: 'synthese', pages: 0, cost: 4 }]);
  });

  await test('registre : supprimer une pièce puis le dossier ne rend ni pages ni budget ; le quota refuse au même seuil', async () => {
    const avant = await coutGlobal();
    // Le titulaire supprime sa pièce (politique docs_delete_own) : l'extraction part en cascade.
    await asUser(U);
    await q('delete from public.dossier_documents where id = $1', [P1]);
    await asSuperuser();
    assert.equal((await q('select 1 from public.ai_extractions where document_id = $1', [P1])).length, 0, 'extraction supprimée en cascade');
    assert.deepEqual([...(await etat(U)), await coutGlobal()], [20, 9, avant], 'après suppression de la pièce');
    // Puis le dossier entier (analyses comprises).
    await asSuperuser();
    await q('delete from public.dossiers where id = $1', [D]);
    assert.equal((await q('select 1 from public.ai_analyses where dossier_id = $1', [D])).length, 0, 'analyses supprimées en cascade');
    assert.deepEqual([...(await etat(U)), await coutGlobal()], [20, 9, avant], 'après suppression du dossier');
    // Offre Essentiel : 50 pages. 20 déjà lues → 30 passent, 31 non.
    await asService();
    assert.equal((await q('select public.ai_quota_allows_pages($1, 30) as a', [U]))[0].a, true);
    assert.equal((await q('select public.ai_quota_allows_pages($1, 31) as a', [U]))[0].a, false);
    await asUser(U);
    assert.equal((await q('select pages_used from public.get_my_ai_quota()'))[0].pages_used, 20, 'affichage du titulaire inchangé');
    // Compte supprimé : la dépense globale du mois ne baisse pas (registre sans clé étrangère).
    await asSuperuser();
    await q('delete from auth.users where id = $1', [U]);
    assert.equal(await coutGlobal(), avant);
  });

  await test('registre : aucun accès client ; compteurs réservés au rôle serveur, attributs d’origine conservés', async () => {
    const V = await newUser('registre-lecteur@test.fr');
    for (const role of [() => asUser(V), asAnon]) {
      await role();
      await rejects(q('select * from public.ai_usage_ledger'), /permission denied/);
      await rejects(q(`insert into public.ai_usage_ledger (user_id, kind, pages) values ($1, 'lecture', 0)`, [V]), /permission denied/);
      await rejects(q('delete from public.ai_usage_ledger'), /permission denied/);
      await rejects(q('select * from public.ai_quota_state($1)', [V]), /permission denied/);
      await rejects(q('select public.ai_month_cost_cents($1)', [V]), /permission denied/);
      await rejects(q('select public.ai_global_month_cost_cents()'), /permission denied/);
    }
    await asSuperuser();
    const attrs = await q(`select proname, prosecdef, provolatile, proconfig::text as conf from pg_proc
                            where pronamespace = 'public'::regnamespace
                              and proname in ('ai_quota_state', 'ai_month_cost_cents', 'ai_global_month_cost_cents') order by proname`);
    assert.deepEqual(attrs, [
      { proname: 'ai_global_month_cost_cents', prosecdef: true, provolatile: 's', conf: '{search_path=public}' },
      { proname: 'ai_month_cost_cents', prosecdef: true, provolatile: 'v', conf: '{search_path=public}' },
      { proname: 'ai_quota_state', prosecdef: true, provolatile: 's', conf: '{search_path=public}' },
    ]);
    const [rls] = await q(`select relrowsecurity as on, (select count(*)::int from pg_policies where tablename = 'ai_usage_ledger') as policies
                             from pg_class where oid = 'public.ai_usage_ledger'::regclass`);
    assert.deepEqual([rls.on, rls.policies], [true, 0]);
  });

  // ── S2. Coupe-circuit pour les dossiers activés un par un ─────────────────
  const T1 = await newUser('coupe-titulaire@test.fr');
  await subscribe(T1, 'essentiel', { status: 'active' });
  const d1 = await insertDossier(T1, { title: 'Activé un par un' });

  await test('coupe-circuit : dossier activé un par un — interrupteur fermé → travaux annulés, plus aucune mise en file', async () => {
    await asUser(T1);
    await q(`select public.enable_ai_processing($1, 'ia-2026-11')`, [d1]);
    await asSuperuser();
    const [s] = await q('select consent_reference, enabled_by from public.dossier_ai_settings where dossier_id = $1', [d1]);
    assert.deepEqual([s.consent_reference, s.enabled_by], [null, T1], 'activation dossier par dossier : aucune référence « compte »');
    await addPiece(T1, d1, 'a.pdf');
    assert.equal(await openJobs(d1, 'extract'), 1);
    await adminGate('ferme');
    assert.equal(await openJobs(d1, 'extract') + await openJobs(d1, 'consolidate'), 0, 'travaux en file annulés à la fermeture');
    await addPiece(T1, d1, 'b.pdf');
    assert.equal(await openJobs(d1, 'extract') + await openJobs(d1, 'consolidate'), 0, 'interrupteur fermé : rien de nouveau');
    await adminGate('ouvert');
    await addPiece(T1, d1, 'c.pdf');
    assert.equal(await openJobs(d1, 'extract'), 1, 'interrupteur rouvert : le dossier reprend');
  });

  await test('coupe-circuit : dossier activé un par un — abonnement expiré → aucun nouveau travail, file annulée', async () => {
    await subscribe(T1, 'essentiel', { status: 'canceled', start: new Date(Date.now() - 40 * 86400000).toISOString(), end: new Date(Date.now() - 86400000).toISOString() });
    await addPiece(T1, d1, 'd.pdf');
    assert.equal(await openJobs(d1, 'extract'), 1, 'seul le travail d’avant l’expiration reste');
    await asSuperuser();
    assert.ok((await q('select public.ai_account_cutoff() as n'))[0].n >= 1);
    assert.equal(await openJobs(d1, 'extract') + await openJobs(d1, 'consolidate'), 0);
    await asUser(T1);
    await rejects(q('select public.ai_account_cutoff()'), /permission denied/);
    await rejects(q('select public.ai_cutoff_applies($1, $2, $2, null)', [d1, T1]), /permission denied/);
    await rejects(q('select public.ai_dossier_is_trial($1)', [d1]), /permission denied/);
  });

  await test('coupe-circuit : activation par un administrateur et dossier d’essai non touchés ; même réglage sans essai → coupé', async () => {
    // Activation par l'équipe (accord écrit) : titulaire sans abonnement, interrupteur fermé.
    const T2 = await newUser('coupe-admin@test.fr');
    const d2 = await insertDossier(T2, { title: 'Activé par l’équipe' });
    await asUser(ADMIN, 'aal2');
    await q('select public.ai_admin_enable($1, $2, $3)', [d2, 'ia-2026-11', 'Accord écrit du titulaire du 30 novembre 2026']);
    // Dossier d'essai (emplacement trial_slots) et dossier témoin identique sans emplacement.
    const T3 = await newUser('coupe-essai@test.fr');
    const d3 = await insertDossier(T3, { title: 'Essai' });
    const T4 = await newUser('coupe-temoin@test.fr');
    const d4 = await insertDossier(T4, { title: 'Témoin' });
    await asSuperuser();
    const [essai] = await q(`insert into public.trial_accounts (user_id, email_fingerprint, expires_at, budget_cents)
                             values ($1, 'empreinte-securite-v20', now() + interval '7 days', 100) returning id`, [T3]);
    await q(`insert into public.trial_slots (trial_id, slot_no, idempotency_key, dossier_id, manifest, manifest_hash, piece_count)
             values ($1, 1, 'cle-securite-v20', $2, '[]', 'h', 1)`, [essai.id, d3]);
    await q(`insert into public.dossier_ai_settings (dossier_id, user_id, enabled_at, enabled_by, terms_version)
             values ($1, $2, now(), $2, 'ia-2026-11'), ($3, $4, now(), $4, 'ia-2026-11')`, [d3, T3, d4, T4]);
    await adminGate('ferme');
    await addPiece(T2, d2, 'a.pdf');
    await addPiece(T3, d3, 'a.pdf');
    await addPiece(T4, d4, 'a.pdf');
    assert.deepEqual([await openJobs(d2, 'extract'), await openJobs(d3, 'extract'), await openJobs(d4, 'extract')], [1, 1, 0]);
    await asSuperuser();
    await q('select public.ai_account_cutoff()');
    assert.deepEqual([await openJobs(d2, 'extract'), await openJobs(d3, 'extract')], [1, 1], 'le coupe-circuit ne les annule pas');
    await adminGate('ouvert');
  });

  // ── S7. Colonnes réservées au serveur sur dossier_documents ───────────────
  const C = await newUser('colonnes@test.fr');
  const dc = await insertDossier(C, { title: 'Colonnes réservées' });
  const AUTRE = await newUser('colonnes-autre@test.fr');
  const cols = async (id) => { await asSuperuser(); return (await q('select kind, generated_by, ai_revision, review_status, file_path, file_name, deleted_at from public.dossier_documents where id = $1', [id]))[0]; };
  const moteur = async (id) => { const r = await cols(id); return [r.kind, r.generated_by, r.ai_revision, r.review_status]; };

  await test('pièces : à l’insertion, un client ne pose ni colonne du moteur, ni livrable, ni chemin hors de son espace', async () => {
    await asUser(C);
    const [r] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, generated_by, ai_revision, review_status)
                         values ($1, $2, $3, 'faux.pdf', 'piece', 'ai', 7, 'approved') returning id`, [dc, C, `${C}/${dc}/faux.pdf`]);
    assert.deepEqual(await moteur(r.id), ['piece', null, null, null]);
    const insert = async (path, kind) => {
      await asUser(C);
      return q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', $4)`, [dc, C, path, kind]);
    };
    await rejects(insert(`${C}/${dc}/livrable.pdf`, 'deliverable'), /LIVRABLE_RESERVE/);
    await rejects(insert(`${AUTRE}/${dc}/x.pdf`, 'piece'), /CHEMIN_HORS_ESPACE/);
    await rejects(insert(`ai-review/${C}/${dc}/x.pdf`, 'piece'), /CHEMIN_HORS_ESPACE/);
    await rejects(insert(`${C}`, 'piece'), /CHEMIN_HORS_ESPACE/);
    await asSuperuser();
    assert.equal((await q('select count(*)::int as n from public.dossier_documents where dossier_id = $1', [dc]))[0].n, 1);
  });

  await test('pièces : à la mise à jour, colonnes du moteur et type figés ; parcours légitimes du site intacts', async () => {
    const piece = await addPiece(C, dc, 'piece.pdf');
    // Livrable publié par le moteur (rôle serveur) : écrit tel quel.
    await asService();
    const [liv] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, generated_by, ai_revision, review_status)
                           values ($1, $2, $3, 'resume.pdf', 'deliverable', 'ai', 2, 'approved') returning id`, [dc, C, `${C}/${dc}/deliverable-resume.pdf`]);
    assert.deepEqual(await moteur(liv.id), ['deliverable', 'ai', 2, 'approved']);
    await asUser(C);
    await q(`update public.dossier_documents set kind = 'deliverable', generated_by = 'ai', ai_revision = 9, review_status = 'approved' where id = $1`, [piece]);
    await q(`update public.dossier_documents set kind = 'piece', generated_by = null, ai_revision = null, review_status = null where id = $1`, [liv.id]);
    assert.deepEqual(await moteur(piece), ['piece', null, null, null]);
    assert.deepEqual(await moteur(liv.id), ['deliverable', 'ai', 2, 'approved']);
    // Renommer, reclasser, corbeille, restauration, réimport dans son espace : inchangés.
    await asUser(C);
    await q(`update public.dossier_documents set file_name = 'renommee.pdf', category = 'contrat' where id = $1`, [piece]);
    await q(`update public.dossier_documents set deleted_at = now(), deleted_by = $2 where id = $1`, [piece, C]);
    await q(`update public.dossier_documents set deleted_at = null, deleted_by = null where id = $1`, [piece]);
    await q(`update public.dossier_documents set file_path = $2, size_bytes = 10 where id = $1`, [piece, `${C}/${dc}/reimport.pdf`]);
    const row = await cols(piece);
    assert.deepEqual([row.file_name, row.file_path, row.deleted_at], ['renommee.pdf', `${C}/${dc}/reimport.pdf`, null]);
    // Rediriger la ligne vers le fichier d'un autre compte ou vers les livrables en relecture : refusé.
    await asUser(C);
    await rejects(q(`update public.dossier_documents set file_path = $2 where id = $1`, [piece, `${AUTRE}/${dc}/piece.pdf`]), /CHEMIN_HORS_ESPACE/);
    await asUser(C);
    await rejects(q(`update public.dossier_documents set file_path = $2 where id = $1`, [piece, `ai-review/${C}/${dc}/x.pdf`]), /CHEMIN_HORS_ESPACE/);
    // Ligne historique dont le chemin n'est pas préfixé : toujours renommable (chemin non modifié).
    await asService();
    const [vieux] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, 'ancien/chemin.pdf', 'ancien.pdf', 'piece') returning id`, [dc, C]);
    await asUser(C);
    await q(`update public.dossier_documents set file_name = 'ancien-renomme.pdf' where id = $1`, [vieux.id]);
    assert.equal((await cols(vieux.id)).file_name, 'ancien-renomme.pdf');
  });

  await test('pièces : administrateur et rôle serveur non concernés (livrable manuel, relecture, publication)', async () => {
    await asUser(ADMIN, 'aal2');
    const [manuel] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'livrable-manuel.pdf', 'deliverable') returning id`, [dc, C, `${C}/${dc}/deliverable-manuel.pdf`]);
    assert.equal((await cols(manuel.id)).kind, 'deliverable');
    await asService();
    const [attente] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, generated_by, ai_revision, review_status)
                               values ($1, $2, $3, 'attente.pdf', 'deliverable', 'ai', 3, 'pending') returning id`, [dc, C, `ai-review/${C}/${dc}/deliverable-attente.pdf`]);
    await q(`update public.dossier_documents set file_path = $2, review_status = 'approved' where id = $1`, [attente.id, `${C}/${dc}/deliverable-attente.pdf`]);
    const row = await cols(attente.id);
    assert.deepEqual([row.review_status, row.file_path], ['approved', `${C}/${dc}/deliverable-attente.pdf`]);
    await asUser(ADMIN, 'aal2');
    await q(`update public.dossier_documents set review_status = 'rejected' where id = $1`, [attente.id]);
    assert.equal((await cols(attente.id)).review_status, 'rejected');
  });

  // ── S12. Alertes de budget ────────────────────────────────────────────────
  await test('alertes de budget : une ligne par mois, portée et seuil ; rôle serveur seul', async () => {
    const mois = new Date().toISOString().slice(0, 7);
    const claim = (scope, seuil) => q(`insert into public.ai_budget_alerts (month, scope, threshold, spent_cents, budget_cents) values ($1, $2, $3, 71, 100)`, [mois, scope, seuil]);
    await asService();
    await claim('global', 70);
    await rejects(claim('global', 70), /duplicate key/);
    await claim('global', 90);
    await claim(C, 70);
    await rejects(claim(C, 70), /duplicate key/);
    await rejects(claim('global', 80), /check constraint/);
    await q(`update public.ai_budget_alerts set status = 'sent' where month = $1 and scope = 'global' and threshold = 70`, [mois]);
    for (const role of [() => asUser(C), asAnon]) {
      await role();
      await rejects(q('select * from public.ai_budget_alerts'), /permission denied/);
      await rejects(claim('global', 100), /permission denied/);
    }
  });

  // ── Retour arrière et réinstallation ──────────────────────────────────────
  await test('sécurité V20 : retour arrière propre, puis réinstallation avec reprise du mois en cours, rejouable sans doublon', async () => {
    const W = await newUser('reprise@test.fr');
    await subscribe(W, 'essentiel', { status: 'active' });
    const dw = await insertDossier(W, { title: 'Reprise' });
    const w1 = await addPiece(W, dw, 'mois-en-cours.pdf');
    const w2 = await addPiece(W, dw, 'mois-precedent.pdf');
    await lecture(dw, W, w1, 7, 1.5);
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, pages, cost_cents, created_at)
             values ($1, $2, $3, 'ok', 'modele-test', 5, 1, date_trunc('month', now()) - interval '1 day')`, [dw, W, w2]);
    await q(`insert into public.ai_analyses (dossier_id, user_id, revision, model, data, cost_cents) values ($1, $2, 1, 'modele-test', '{}', 2)`, [dw, W]);
    assert.deepEqual(await etat(W), [7, 3.5], 'le mois précédent ne compte pas');

    await asSuperuser();
    await db.exec(ROLLBACK);
    const [r] = await q(`select to_regclass('public.ai_usage_ledger') as registre, to_regclass('public.ai_budget_alerts') as alertes,
                                to_regprocedure('public.ai_cutoff_applies(uuid, uuid, uuid, text)') as portee,
                                to_regprocedure('public.ai_dossier_is_trial(uuid)') as essai,
                                to_regprocedure('public.ai_usage_record()') as releve,
                                to_regprocedure('public.dossier_documents_client_guard()') as garde,
                                (select count(*)::int from pg_trigger where tgname in ('ai_usage_extraction', 'ai_usage_analysis', 'dossier_documents_client_guard')) as declencheurs,
                                pg_get_functiondef('public.ai_enqueue(uuid, text, uuid, interval)'::regprocedure) as file,
                                pg_get_functiondef('public.ai_quota_state(uuid)'::regprocedure) as quota`);
    assert.deepEqual([r.registre, r.alertes, r.portee, r.essai, r.releve, r.garde, r.declencheurs], [null, null, null, null, null, null, 0]);
    assert.ok(!r.file.includes('ai_cutoff_applies') && r.file.includes(`like 'compte:%'`), 'ai_enqueue : corps de 20261128120000');
    assert.ok(!r.quota.includes('ai_usage_ledger'), 'compteurs : lecture d’origine');
    assert.deepEqual(await etat(W), [7, 3.5], 'compteurs d’origine opérationnels');
    await asUser(W);
    await rejects(q('select public.ai_month_cost_cents($1)', [W]), /permission denied/);

    await asSuperuser();
    await db.exec(MIGRATION);
    const lignes = async () => { await asSuperuser(); return (await q('select count(*)::int as n from public.ai_usage_ledger'))[0].n; };
    const n = await lignes();
    assert.ok(n >= 2);
    assert.deepEqual(await etat(W), [7, 3.5], 'reprise : lignes présentes du mois en cours');
    await asSuperuser();
    const [vivant] = await q(`select coalesce((select sum(cost_cents) from public.ai_extractions where created_at >= date_trunc('month', now())), 0)
                                   + coalesce((select sum(cost_cents) from public.ai_analyses where created_at >= date_trunc('month', now())), 0) as n`);
    assert.equal(await coutGlobal(), Number(vivant.n), 'reprise : total global = lignes encore présentes');
    await asSuperuser();
    await db.exec(MIGRATION);
    assert.equal(await lignes(), n, 'rejeu : aucune ligne en double');
    // La protection est de nouveau active après réinstallation.
    await asUser(W);
    await q('delete from public.dossier_documents where id = $1', [w1]);
    assert.deepEqual(await etat(W), [7, 3.5]);
    await asUser(W);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'deliverable')`, [dw, W, `${W}/${dw}/x.pdf`]), /LIVRABLE_RESERVE/);
  });
}

console.log('\nPièces identiques : lecture reprise sans appel payé (20261130170000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261130170000_ia_pieces_identiques.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261130170000_ia_pieces_identiques.down.sql'), 'utf8');
  await asSuperuser();
  // Le bloc précédent a réinstallé 20261130160000 (ancienne définition du registre) : on rejoue celle-ci.
  await db.exec(MIG);
  const J = await newUser('jumelles@test.fr');
  const dj = await insertDossier(J, { title: 'Pièces identiques' });
  const p1 = await addPiece(J, dj, 'facture.pdf');
  const p2 = await addPiece(J, dj, 'facture-copie.pdf');
  const p3 = await addPiece(J, dj, 'facture-ter.pdf');
  const registre = async () => {
    await asSuperuser();
    const [r] = await q(`select coalesce(sum(pages), 0)::int as pages, coalesce(sum(cost_cents), 0)::float as cout from public.ai_usage_ledger where user_id = $1`, [J]);
    return [r.pages, r.cout];
  };
  const colonnes = async () => {
    await asSuperuser();
    return (await q(`select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'ai_extractions' and column_name in ('content_sha256', 'reused_from')`))[0].n;
  };

  await test('pièces identiques : la lecture d’origine compte une fois, la lecture reprise ne décompte ni page ni coût', async () => {
    await asSuperuser();
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, pages, data, cost_cents, content_sha256) values ($1, $2, $3, 'ok', 'claude-sonnet-5-5', 2, '{"summary":"x"}', 1.6, 'empreinte-a')`, [dj, J, p1]);
    assert.deepEqual(await registre(), [2, 1.6]);
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, pages, data, cost_cents, content_sha256, reused_from) values ($1, $2, $3, 'ok', 'claude-sonnet-5-5', 2, '{"summary":"x"}', 0, 'empreinte-a', $4)`, [dj, J, p2, p1]);
    assert.deepEqual(await registre(), [2, 1.6], 'reprise : registre inchangé');
    assert.equal((await q(`select count(*)::int as n from public.ai_extractions where dossier_id = $1 and status = 'ok'`, [dj]))[0].n, 2, 'les deux pièces sont lues');
  });

  await test('pièces identiques : retour arrière propre (lecture normale de nouveau comptée), puis réinstallation', async () => {
    await asSuperuser();
    await db.exec(RETOUR);
    assert.equal(await colonnes(), 0);
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, pages, data, cost_cents) values ($1, $2, $3, 'ok', 'claude-sonnet-5-5', 1, '{"summary":"x"}', 1.2)`, [dj, J, p3]);
    assert.deepEqual(await registre(), [3, 2.8]);
    await db.exec(MIG);
    assert.equal(await colonnes(), 2);
  });
}

// ── Droits par offre (20261201160000 + règles en vigueur) ───────────────────
// Ce que le serveur impose réellement, offre par offre : nombre de dossiers (à la validation,
// par période), pages et actions (mois calendaire), réception par e-mail. Voir
// docs/recette/DROITS_PAR_OFFRE.md.
console.log('Droits par offre');
{
  await asSuperuser();
  await db.exec(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);
  // offre, dossiers par période, pages par mois, actions par mois, réception par e-mail
  const GRILLE = [
    ['essentiel', 5, 50, 0, false],
    ['entrepreneur', 10, 150, 20, true],
    ['business-pme-20', 20, 300, 50, true],
    ['business-pme-50', 50, 800, 150, true],
    ['business-pme-pro', null, 2000, 400, true],
    ['business-pme-premium', null, 5000, 1000, true],
    ['business-pme-sur-mesure', null, null, null, false],
  ];
  let seq = 0;
  const jours = (n) => new Date(Date.now() + n * 86400000).toISOString();
  const compte = (label) => newUser(`droits-${++seq}-${label}@test.fr`);
  // Limitation de débit (10 validations / 10 min) : on vieillit le registre pour tester le plafond seul.
  const vieillir = async (u) => {
    await asSuperuser();
    await q(`update public.dossier_submissions set submitted_at = submitted_at - interval '11 minutes' where user_id = $1`, [u]);
  };
  const valider = async (u, n) => {
    for (let i = 0; i < n; i++) {
      await insertDossier(u, { title: `Dossier ${i + 1}` });
      await vieillir(u);
    }
  };
  const droits = async (u) => {
    await asUser(u);
    return (await q('select public.get_my_dossier_entitlement() as e'))[0].e;
  };
  const quotaIa = async (u) => {
    await asSuperuser();
    return (await q('select * from public.ai_quota_state($1)', [u]))[0];
  };
  const pagesPermises = async (u, n) => {
    await asSuperuser();
    return (await q('select public.ai_quota_allows_pages($1, $2) as a', [u, n]))[0].a;
  };
  const action = async (u) => {
    await asSuperuser();
    return (await q(`select public.ai_consume_action($1, null, 'question') as a`, [u]))[0].a;
  };
  const courriel = async (u) => {
    await asSuperuser();
    return (await q('select public.email_inbound_included($1) as i', [u]))[0].i;
  };
  const activer = async (u, d) => {
    await asUser(u);
    await q('select public.enable_ai_processing($1, $2)', [d, 'ia-2026-10']);
  };
  const piece = async (u, d, nom) => {
    await asUser(u);
    return (await q(
      `insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, $4, 'piece') returning id`,
      [d, u, `${u}/${d}/${nom}`, nom],
    ))[0].id;
  };
  const travaux = async (d) => {
    await asSuperuser();
    return (await q(`select kind from public.ai_jobs where dossier_id = $1 and status = 'queued' order by kind`, [d])).map((r) => r.kind);
  };
  const terminer = async (d) => {
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'done', finished_at = now() where dossier_id = $1 and status in ('queued', 'running')`, [d]);
  };

  await test('grille serveur : les sept offres — dossiers, pages, actions, réception par e-mail', async () => {
    await asSuperuser();
    const rows = await q('select plan_id, dossier_limit, ai_pages_month, ai_actions_month, email_inbound from public.plan_entitlements');
    const tri = (l) => [...l].sort((a, b) => a[0].localeCompare(b[0]));
    assert.deepEqual(tri(rows.map((r) => [r.plan_id, r.dossier_limit, r.ai_pages_month, r.ai_actions_month, r.email_inbound])), tri(GRILLE));
  });

  for (const [offre, dossiers, pages, actions, mail] of GRILLE) {
    const titre = `${offre} : ${dossiers ?? 'illimité'} dossiers par période, ${pages ?? 'contractuel'} pages et ${actions ?? 'contractuel'} actions par mois, e-mail ${mail ? 'inclus' : 'non inclus'}`;
    await test(titre, async () => {
      const u = await compte(offre);
      await subscribe(u, offre);

      // Dossiers : décomptés à la validation, sur la période de l'abonnement.
      const n = dossiers ?? 12;
      await valider(u, n);
      const e = await droits(u);
      assert.equal(e.applies, true);
      assert.equal(e.plan_id, offre);
      assert.equal(e.used, n);
      assert.equal(e.dossier_limit, dossiers);
      assert.equal(e.unlimited, dossiers === null);
      if (dossiers === null) {
        await insertDossier(u, { title: 'Encore un' });
      } else {
        await rejects(insertDossier(u, { title: 'Un de trop' }), /DOSSIER_QUOTA_EXCEEDED/);
        // Un brouillon se crée toujours ; c'est sa validation qui est refusée.
        const b = await insertDossier(u, { status: 'brouillon', title: 'Brouillon' });
        await asUser(u);
        await rejects(q(`update public.dossiers set status = 'transmis' where id = $1`, [b]), /DOSSIER_QUOTA_EXCEEDED/);
      }

      // Pages : mois calendaire ; le mois précédent ne compte pas.
      const s = await quotaIa(u);
      assert.equal(s.plan_id, offre);
      assert.equal(s.pages_limit, pages);
      assert.equal(s.actions_limit, actions);
      if (pages === null) {
        assert.equal(await pagesPermises(u, 100000), true, 'aucun plafond de pages sans dérogation');
      } else {
        await asSuperuser();
        await q(
          `insert into public.ai_usage_ledger (user_id, kind, pages, created_at)
           values ($1::uuid, 'lecture', $2::int, date_trunc('month', now()) - interval '1 day'), ($1::uuid, 'lecture', $3::int, now())`,
          [u, pages, pages - 1],
        );
        assert.equal(await pagesPermises(u, 1), true, 'dernière page du mois');
        assert.equal(await pagesPermises(u, 2), false, 'une page de trop');
      }

      // Actions : mois calendaire, décompte et journal en un seul appel.
      if (actions === null) {
        assert.equal(await action(u), true, 'aucun plafond d\'actions sans dérogation');
      } else {
        await asSuperuser();
        await q(
          `insert into public.ai_action_events (user_id, kind, created_at)
           select $1::uuid, 'question', date_trunc('month', now()) - interval '1 day' from generate_series(1, 3)`,
          [u],
        );
        if (actions > 0) {
          await q(`insert into public.ai_action_events (user_id, kind) select $1::uuid, 'question' from generate_series(1, $2::int)`, [u, actions - 1]);
          assert.equal(await action(u), true, 'dernière action du mois');
        }
        assert.equal(await action(u), false, 'une action de trop');
        assert.equal((await quotaIa(u)).actions_used, actions, 'un refus n\'écrit rien');
      }

      assert.equal(await courriel(u), mail);
    });
  }

  await test('compte sans abonnement : dossiers et dépôt sans plafond (CGV art. 2), aucune analyse, aucune réception par e-mail', async () => {
    const u = await compte('gratuit');
    await valider(u, 6);
    const e = await droits(u);
    assert.equal(e.applies, false);
    assert.equal(e.plan_id, null);
    assert.equal(e.dossier_limit, null);
    const d = await insertDossier(u, { title: 'Septième' });
    await piece(u, d, 'piece.pdf');
    await asUser(u);
    await rejects(q('select public.enable_ai_processing($1, $2)', [d, 'ia-2026-10']), /SUBSCRIPTION_REQUIRED/);
    // Acceptation au niveau du compte : enregistrée, mais sans effet sans abonnement.
    await q(`select public.accept_ai_account('ia-2026-11')`);
    await piece(u, d, 'piece2.pdf');
    assert.deepEqual(await travaux(d), []);
    assert.equal((await q('select public.client_subscription_active($1) as a', [u]))[0].a, false);
    assert.equal(await courriel(u), false);
  });

  await test('fin d\'abonnement : plafond tenu jusqu\'au terme payé, puis droits du compte gratuit — analyse et e-mail coupés', async () => {
    const u = await compte('fin');
    await subscribe(u, 'entrepreneur');
    const d = await insertDossier(u, { title: 'Suivi' });
    await vieillir(u);
    await activer(u, d);
    await piece(u, d, 'avant.pdf');
    assert.deepEqual(await travaux(d), ['consolidate', 'extract']);
    await terminer(d);

    // Résilié, période payée encore en cours : plafond et e-mail maintenus, analyse déjà coupée.
    await subscribe(u, 'entrepreneur', { status: 'canceled' });
    await valider(u, 9);
    await rejects(insertDossier(u, { title: 'Onzième' }), /DOSSIER_QUOTA_EXCEEDED/);
    assert.equal(await courriel(u), true);
    await piece(u, d, 'pendant.pdf');
    assert.deepEqual(await travaux(d), [], 'résilié : plus aucune lecture');

    // Terme échu : compte gratuit.
    await subscribe(u, 'entrepreneur', { status: 'canceled', start: jours(-35), end: jours(-1) });
    const e = await droits(u);
    assert.equal(e.applies, false);
    const d2 = await insertDossier(u, { title: 'Après le terme' });
    await piece(u, d, 'apres.pdf');
    assert.deepEqual(await travaux(d), []);
    assert.equal(await courriel(u), false);
    await asUser(u);
    await rejects(q('select public.enable_ai_processing($1, $2)', [d2, 'ia-2026-10']), /SUBSCRIPTION_REQUIRED/);
    // Rien n'est supprimé : les dossiers et les pièces restent lisibles par leur titulaire.
    assert.equal((await q('select count(*)::int as n from public.dossiers where user_id = $1', [u]))[0].n, 11);
  });

  await test('paiement en retard : plafond et e-mail maintenus, analyse suspendue ; impayé : validation bloquée, rien n\'est supprimé', async () => {
    const u = await compte('retard');
    await subscribe(u, 'entrepreneur');
    const d = await insertDossier(u, { title: 'Suivi' });
    await vieillir(u);
    await activer(u, d);
    await terminer(d);
    await subscribe(u, 'entrepreneur', { status: 'past_due' });
    await valider(u, 9);
    await rejects(insertDossier(u, { title: 'Onzième' }), /DOSSIER_QUOTA_EXCEEDED/);
    assert.equal(await courriel(u), true);
    await piece(u, d, 'retard.pdf');
    assert.deepEqual(await travaux(d), [], 'paiement en retard : aucune lecture');

    await subscribe(u, 'entrepreneur', { status: 'unpaid' });
    await rejects(insertDossier(u, { title: 'Impayé' }), /SUBMISSION_BLOCKED/);
    assert.equal(await courriel(u), false);
    await asUser(u);
    assert.equal((await q('select count(*)::int as n from public.dossiers where user_id = $1', [u]))[0].n, 10);
  });

  await test('facturation annuelle : le plafond se renouvelle chaque mois anniversaire, pas une fois par an', async () => {
    const u = await compte('annuel');
    await subscribe(u, 'essentiel', { start: jours(-40), end: jours(325) });
    await asSuperuser();
    await q(`insert into public.dossier_submissions (user_id, submitted_at) select $1::uuid, now() - interval '35 days' from generate_series(1, 5)`, [u]);
    const e = await droits(u);
    assert.equal(e.used, 0, 'les cinq dossiers du mois précédent ne comptent plus');
    assert.equal(e.dossier_limit, 5);
    await valider(u, 5);
    await rejects(insertDossier(u, { title: 'Sixième du mois' }), /DOSSIER_QUOTA_EXCEEDED/);
  });

  await test('dérogation : plafond personnalisé, bonus, illimité, pages et e-mail — puis retour à l\'offre à l\'expiration', async () => {
    const u = await compte('derogation');
    await subscribe(u, 'essentiel');
    await asSuperuser();
    await q(
      `insert into public.entitlement_overrides (user_id, mode, dossier_limit, reason, starts_at, ai_pages_month, email_inbound)
       values ($1, 'custom_limit', 2, 'test', now() - interval '1 hour', 500, true)`,
      [u],
    );
    await valider(u, 2);
    await rejects(insertDossier(u, { title: 'Troisième' }), /DOSSIER_QUOTA_EXCEEDED/);
    assert.equal((await droits(u)).dossier_limit, 2);
    const s = await quotaIa(u);
    assert.equal(s.pages_limit, 500, 'pages : la dérogation l\'emporte');
    assert.equal(s.actions_limit, 0, 'actions : valeur de l\'offre, non dérogée');
    assert.equal(await courriel(u), true);

    await asSuperuser();
    await q(`update public.entitlement_overrides set mode = 'bonus' where user_id = $1`, [u]);
    await valider(u, 5);
    assert.equal((await droits(u)).dossier_limit, 7, 'offre (5) + bonus (2)');
    await rejects(insertDossier(u, { title: 'Huitième' }), /DOSSIER_QUOTA_EXCEEDED/);

    await asSuperuser();
    await q(`update public.entitlement_overrides set mode = 'unlimited', dossier_limit = null where user_id = $1`, [u]);
    await insertDossier(u, { title: 'Huitième, illimité' });
    await vieillir(u);
    assert.equal((await droits(u)).unlimited, true);

    await asSuperuser();
    await q(`update public.entitlement_overrides set expires_at = now() - interval '1 minute' where user_id = $1`, [u]);
    const e = await droits(u);
    assert.equal(e.dossier_limit, 5);
    assert.equal(e.used, 8);
    await rejects(insertDossier(u, { title: 'Après expiration' }), /DOSSIER_QUOTA_EXCEEDED/);
    assert.equal((await quotaIa(u)).pages_limit, 50);
    assert.equal(await courriel(u), false);
  });

  await test('dérogation sans abonnement : plafond sur trente jours glissants', async () => {
    const u = await compte('derogation-seule');
    await asSuperuser();
    await q(`insert into public.entitlement_overrides (user_id, mode, dossier_limit, reason, starts_at) values ($1, 'custom_limit', 1, 'test', now() - interval '1 hour')`, [u]);
    await insertDossier(u, { title: 'Premier' });
    await rejects(insertDossier(u, { title: 'Deuxième' }), /DOSSIER_QUOTA_EXCEEDED/);
    await asSuperuser();
    await q(`update public.dossier_submissions set submitted_at = now() - interval '31 days' where user_id = $1`, [u]);
    await insertDossier(u, { title: 'Deuxième, un mois plus tard' });
    await asSuperuser();
    assert.equal((await q('select public.client_subscription_active($1) as a', [u]))[0].a, true, 'la dérogation ouvre l\'analyse');
  });

  await test('contournements fermés : suppression, corbeille, restauration — rien ne recrédite', async () => {
    const u = await compte('contournement');
    await subscribe(u, 'essentiel');
    await valider(u, 5);
    await asUser(u);
    const [v] = await q('select id from public.dossiers where user_id = $1 limit 1', [u]);
    // Un client ne supprime pas un dossier validé.
    assert.equal((await q('delete from public.dossiers where id = $1 returning id', [v.id])).length, 0);
    // Corbeille, puis restauration, par le titulaire.
    await q('update public.dossiers set deleted_at = now() where id = $1', [v.id]);
    await rejects(insertDossier(u, { title: 'Après corbeille' }), /DOSSIER_QUOTA_EXCEEDED/);
    await asUser(u);
    await q('update public.dossiers set deleted_at = null where id = $1', [v.id]);
    assert.equal((await droits(u)).used, 5, 'la restauration ne consomme ni ne recrédite');
    // Suppression définitive par l'administration : le registre garde la ligne.
    await asSuperuser();
    await q('delete from public.dossiers where id = $1', [v.id]);
    assert.equal((await droits(u)).used, 5);
    await rejects(insertDossier(u, { title: 'Après suppression' }), /DOSSIER_QUOTA_EXCEEDED/);
    // Un brouillon se supprime librement : il n'a jamais été décompté.
    const b = await insertDossier(u, { status: 'brouillon', title: 'Brouillon' });
    await asUser(u);
    assert.equal((await q('delete from public.dossiers where id = $1 returning id', [b])).length, 1);
    assert.equal((await droits(u)).used, 5);
  });

  await test('brouillon : jamais lu par le moteur tant qu\'il n\'est pas validé ; à la validation, décompté et pièces mises en file', async () => {
    const u = await compte('brouillon');
    await subscribe(u, 'essentiel');
    const b = await insertDossier(u, { status: 'brouillon', title: 'Brouillon' });
    await activer(u, b);
    await piece(u, b, 'a.pdf');
    await piece(u, b, 'b.pdf');
    await asSuperuser();
    assert.equal((await q('select 1 from public.ai_jobs where dossier_id = $1', [b])).length, 0, 'aucun travail, quel que soit son état');
    assert.equal((await q(`select 1 from public.dossier_events where dossier_id = $1 and type = 'ia_attente_validation'`, [b])).length, 1, 'une seule explication dans l\'historique');
    assert.equal((await q('select 1 from public.dossier_documents where dossier_id = $1', [b])).length, 2, 'le dépôt, lui, a réussi');
    assert.equal((await droits(u)).used, 0);

    await asUser(u);
    await q(`update public.dossiers set status = 'transmis' where id = $1`, [b]);
    assert.equal((await droits(u)).used, 1);
    assert.deepEqual(await travaux(b), ['consolidate', 'extract', 'extract']);
  });

  await test('brouillon, plafond atteint : validation refusée et toujours aucune lecture — y compris avec l\'analyse acceptée pour tout le compte', async () => {
    const u = await compte('brouillon-plafond');
    await subscribe(u, 'essentiel');
    await valider(u, 5);
    await asUser(u);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    const b = await insertDossier(u, { status: 'brouillon', title: 'Sixième, en brouillon' });
    await piece(u, b, 'c.pdf');
    await asSuperuser();
    assert.equal((await q('select 1 from public.dossier_ai_settings where dossier_id = $1 and enabled_at is not null', [b])).length, 1, 'activation par le compte enregistrée');
    assert.deepEqual(await travaux(b), []);
    await asUser(u);
    await rejects(q(`update public.dossiers set status = 'transmis' where id = $1`, [b]), /DOSSIER_QUOTA_EXCEEDED/);
    assert.deepEqual(await travaux(b), []);

    // Période suivante : la validation passe, la pièce déjà déposée part en lecture.
    await subscribe(u, 'essentiel', { start: new Date(Date.now() - 1000).toISOString(), end: jours(30) });
    await asUser(u);
    await q(`update public.dossiers set status = 'transmis' where id = $1`, [b]);
    assert.deepEqual(await travaux(b), ['consolidate', 'extract']);
  });

  await test('droit acquis : un brouillon déjà analysé avant la migration reste lu ; table et fonctions fermées aux clients', async () => {
    const u = await compte('acquis');
    await subscribe(u, 'essentiel');
    const b = await insertDossier(u, { status: 'brouillon', title: 'Brouillon ancien' });
    await activer(u, b);
    await asSuperuser();
    await q('insert into public.dossier_quota_acquis (dossier_id) values ($1)', [b]);
    await piece(u, b, 'ancien.pdf');
    assert.deepEqual(await travaux(b), ['consolidate', 'extract']);
    await asUser(u);
    await rejects(q('select * from public.dossier_quota_acquis'), /permission denied/);
    await rejects(q('insert into public.dossier_quota_acquis (dossier_id) values ($1)', [b]), /permission denied/);
    await rejects(q('select public.ai_jobs_dossier_valide()'), /permission denied|trigger/);
    await rejects(q(`insert into public.ai_jobs (dossier_id, user_id, kind) values ($1, $2, 'consolidate')`, [b, u]), /row-level security|permission denied/);
  });

  // ÉCART CONNU, NON TRANCHÉ (DROITS_PAR_OFFRE.md § 6, point 15) : ce test décrit la règle en vigueur
  // (« décompté une fois pour toutes, à la validation ») pour qu'un changement de décision se voie ici.
  await test('écart connu : dossiers validés AVANT l\'abonnement — analysables ensuite sans être décomptés de la période (décision du propriétaire attendue)', async () => {
    const u = await compte('avant-abonnement');
    await valider(u, 8); // compte gratuit : validation sans plafond (CGV art. 2)
    await subscribe(u, 'essentiel', { start: new Date(Date.now() - 1000).toISOString(), end: jours(30) });
    assert.equal((await droits(u)).used, 0, 'les validations antérieures à la période ne sont pas décomptées');
    await asUser(u);
    const anciens = (await q('select id from public.dossiers where user_id = $1 order by created_at', [u])).map((r) => r.id);
    for (const [i, d] of anciens.entries()) {
      await activer(u, d);
      await piece(u, d, `piece-${i}.pdf`);
    }
    let lus = 0;
    for (const d of anciens) lus += (await travaux(d)).includes('extract') ? 1 : 0;
    assert.equal(lus, 8, 'les 8 dossiers validés avant l\'abonnement sont lus');
    // Le plafond de la période reste entier : 5 validations de plus, la suivante est refusée.
    for (let i = 0; i < 5; i++) await insertDossier(u, { title: `Dans la période ${i + 1}` });
    assert.equal((await droits(u)).used, 5);
    await rejects(insertDossier(u, { title: 'Quatorzième' }), /DOSSIER_QUOTA_EXCEEDED/);
    // Ce qui borne réellement la dépense dans ce cas : les pages du mois de l'offre (50 pour Essentiel).
    assert.equal((await quotaIa(u)).pages_limit, 50);
  });

  await test('retour arrière puis réinstallation : comportement antérieur rétabli, puis plafond de nouveau tenu, brouillons en cours conservés', async () => {
    const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261201160000_plafonds_offres.sql'), 'utf8');
    const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261201160000_plafonds_offres.down.sql'), 'utf8');
    const u = await compte('retour');
    await subscribe(u, 'essentiel');
    const b = await insertDossier(u, { status: 'brouillon', title: 'Brouillon' });
    await activer(u, b);
    // Pièce déposée pendant que la garde est active : aucun travail. Le retour arrière la met en file
    // (sinon elle ne serait jamais lue) ; une pièce d'un brouillon validé entre-temps n'est pas touchée.
    await piece(u, b, 'pendant-la-garde.pdf');
    assert.deepEqual(await travaux(b), []);
    await asSuperuser();
    await db.exec(RETOUR);
    assert.equal((await q(`select to_regclass('public.dossier_quota_acquis') as t`))[0].t, null);
    assert.deepEqual(await travaux(b), ['consolidate', 'extract'], 'retour arrière : la pièce en attente part en lecture');
    await db.exec(RETOUR);
    assert.deepEqual(await travaux(b), ['consolidate', 'extract'], 'rejouable : aucun travail en double');
    await piece(u, b, 'sans-garde.pdf');
    assert.deepEqual(await travaux(b), ['consolidate', 'extract', 'extract'], 'sans la migration : brouillon lu, jamais décompté');
    await terminer(b);

    await db.exec(MIG);
    // Ce brouillon était déjà analysé à l'installation : droit acquis, il reste lu.
    await piece(u, b, 'acquis.pdf');
    assert.deepEqual(await travaux(b), ['consolidate', 'extract']);
    // Un brouillon activé après l'installation attend sa validation.
    const b2 = await insertDossier(u, { status: 'brouillon', title: 'Brouillon récent' });
    await activer(u, b2);
    await piece(u, b2, 'recent.pdf');
    assert.deepEqual(await travaux(b2), []);
    // Rejouer la migration n'ajoute aucun droit acquis.
    await asSuperuser();
    await db.exec(MIG);
    assert.equal((await q('select 1 from public.dossier_quota_acquis where dossier_id = $1', [b2])).length, 0);
  });
}

console.log('\nLecture réservée et synthèse par lots (20261201140000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261201140000_ia_lecture_reservee.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261201140000_ia_lecture_reservee.down.sql'), 'utf8');
  const R1 = await newUser('reserve-1@test.fr');
  const R2 = await newUser('reserve-2@test.fr');
  const d1 = await insertDossier(R1, { title: 'Deux fichiers identiques' });
  const d2 = await insertDossier(R2, { title: 'Autre compte' });
  const a = await addPiece(R1, d1, 'releve.pdf');
  const b = await addPiece(R1, d1, 'releve (1).pdf');
  const autre = await addPiece(R2, d2, 'releve.pdf');
  const SHA = 'empreinte-identique';
  const reserver = async (user, piece, sha = SHA) => {
    await asService();
    return (await q('select public.ai_reading_claim($1, $2, $3) as detenteur', [user, sha, piece]))[0].detenteur;
  };
  const rendre = async (user, piece, sha = SHA) => {
    await asService();
    await q('delete from public.ai_reading_claims where user_id = $1 and content_sha256 = $2 and document_id = $3', [user, sha, piece]);
  };
  const reservations = async () => {
    await asSuperuser();
    return q('select user_id, document_id from public.ai_reading_claims where content_sha256 = $1 order by created_at', [SHA]);
  };
  const synthese = async (user) => {
    await asSuperuser();
    const [r] = await q(`select count(*)::int as n, coalesce(sum(cost_cents), 0)::float as cout from public.ai_usage_ledger where user_id = $1 and kind = 'synthese'`, [user]);
    return [r.n, r.cout];
  };
  const present = async (objet) => {
    await asSuperuser();
    return (await q('select to_regclass($1) is not null as la', [objet]))[0].la;
  };

  await test('lecture réservée : deux pièces identiques → une seule réservation, la seconde attend', async () => {
    assert.equal(await reserver(R1, a), a, 'la première pièce obtient la réservation');
    assert.equal(await reserver(R1, b), a, 'la seconde apprend qui lit');
    assert.equal(await reserver(R1, a), a, 'nouvel essai de la première : toujours la sienne');
    assert.deepEqual(await reservations(), [{ user_id: R1, document_id: a }]);
    // Une autre empreinte du même compte ne gêne pas.
    assert.equal(await reserver(R1, b, 'autre-empreinte'), b);
    await rendre(R1, b, 'autre-empreinte');
  });

  await test('lecture réservée : un autre compte est indépendant, jamais de rapprochement entre comptes', async () => {
    assert.equal(await reserver(R2, autre), autre, 'même empreinte, autre compte : sa propre réservation');
    assert.equal((await reservations()).length, 2);
    // Une réservation ne peut pas viser la pièce d'un autre compte.
    await asService();
    await rejects(q('select public.ai_reading_claim($1, $2, $3)', [R1, SHA, autre]), /PIECE_HORS_COMPTE/);
    await rendre(R2, autre);
  });

  await test('lecture réservée : rendue (lecture terminée ou en échec) → la pièce en attente lit ; oubliée → reprise après 10 minutes', async () => {
    // Seule la pièce qui détient la réservation la rend.
    await rendre(R1, b);
    assert.equal(await reserver(R1, b), a, 'la pièce en attente ne libère pas la réservation d’une autre');
    await rendre(R1, a);
    assert.equal(await reserver(R1, b), b, 'réservation rendue : la seconde lit normalement');
    assert.equal(await reserver(R1, a), b);
    await asSuperuser();
    await q(`update public.ai_reading_claims set created_at = now() - interval '9 minutes' where content_sha256 = $1`, [SHA]);
    assert.equal(await reserver(R1, a), b, 'moins de 10 minutes : toujours réservée');
    await asSuperuser();
    await q(`update public.ai_reading_claims set created_at = now() - interval '11 minutes' where content_sha256 = $1`, [SHA]);
    assert.equal(await reserver(R1, a), a, 'réservation oubliée : reprise');
    assert.deepEqual(await reservations(), [{ user_id: R1, document_id: a }]);
    // La pièce supprimée emporte sa réservation.
    await asUser(R1);
    await q('delete from public.dossier_documents where id = $1', [a]);
    assert.deepEqual(await reservations(), []);
  });

  await test('lecture réservée et synthèses partielles : réservées au serveur', async () => {
    await asUser(R1);
    await rejects(q('select public.ai_reading_claim($1, $2, $3)', [R1, SHA, b]), /permission denied/);
    await rejects(q('select * from public.ai_reading_claims'), /permission denied/);
    await rejects(q('select * from public.ai_synthesis_parts'), /permission denied/);
    await rejects(q(`insert into public.ai_synthesis_parts (dossier_id, user_id, batch_sha256, data) values ($1, $2, 'x', '{}')`, [d1, R1]), /permission denied/);
    await asAnon();
    await rejects(q('select public.ai_reading_claim($1, $2, $3)', [R1, SHA, b]), /permission denied/);
  });

  await test('synthèse par lots : chaque synthèse partielle est comptée une fois au registre, jamais recréditée', async () => {
    assert.deepEqual(await synthese(R1), [0, 0]);
    await asService();
    await q(`insert into public.ai_synthesis_parts (dossier_id, user_id, batch_sha256, data, model, input_tokens, output_tokens, cost_cents) values ($1, $2, 'lot-1', '{"summary_short":"lot 1"}', 'claude-opus-5-5', 300000, 9000, 127)`, [d1, R1]);
    await q(`insert into public.ai_synthesis_parts (dossier_id, user_id, batch_sha256, data, model, cost_cents) values ($1, $2, 'lot-2', '{"summary_short":"lot 2"}', 'claude-opus-5-5', 96.5)`, [d1, R1]);
    assert.deepEqual(await synthese(R1), [2, 223.5]);
    // Un lot déjà enregistré ne peut pas l'être une seconde fois (donc pas payé deux fois).
    await asService();
    await rejects(q(`insert into public.ai_synthesis_parts (dossier_id, user_id, batch_sha256, data, cost_cents) values ($1, $2, 'lot-1', '{}', 127)`, [d1, R1]), /duplicate key|unique/);
    assert.deepEqual(await synthese(R1), [2, 223.5]);
    // Le plafond du compte voit la dépense des lots.
    await asService();
    assert.equal(Number((await q('select public.ai_month_cost_cents($1) as n', [R1]))[0].n), 223.5);
    // Nettoyage d'un ancien découpage : le registre ne rend rien.
    await q(`delete from public.ai_synthesis_parts where dossier_id = $1 and batch_sha256 = 'lot-2'`, [d1]);
    assert.deepEqual(await synthese(R1), [2, 223.5]);
    assert.deepEqual(await synthese(R2), [0, 0], 'autre compte : rien');
  });

  await test('appel payé sans résultat (refus, sortie coupée, enregistrement refusé) : inscrit au registre, vu par les plafonds, réservé au serveur', async () => {
    await asService();
    await q(`select public.ai_usage_charge($1, $2, 'synthese', 41.25, 'claude-opus-5-5')`, [R2, d2]);
    await q(`select public.ai_usage_charge($1, $2, 'lecture', 2.5, 'claude-opus-5-5')`, [R2, d2]);
    await q(`select public.ai_usage_charge($1, $2, 'lecture', -9, null)`, [R2, d2]);
    assert.deepEqual(await synthese(R2), [1, 41.25]);
    await asService();
    assert.equal(Number((await q('select public.ai_month_cost_cents($1) as n', [R2]))[0].n), 43.75, 'le plafond du compte voit la dépense');
    await asSuperuser();
    // Aucune page décomptée de l'offre : rien n'a été lu pour le client.
    assert.equal((await q(`select coalesce(sum(pages), 0)::int as n from public.ai_usage_ledger where user_id = $1`, [R2]))[0].n, 0);
    await asService();
    await rejects(q(`select public.ai_usage_charge($1, $2, 'autre', 1, null)`, [R2, d2]), /check constraint|violates/);
    await asUser(R2);
    await rejects(q(`select public.ai_usage_charge($1, $2, 'synthese', 1, null)`, [R2, d2]), /permission denied/);
    await asAnon();
    await rejects(q(`select public.ai_usage_charge($1, $2, 'synthese', 1, null)`, [R2, d2]), /permission denied/);
  });

  await test('lecture réservée et synthèse par lots : retour arrière propre et rejouable, puis réinstallation', async () => {
    await asSuperuser();
    await db.exec(RETOUR);
    await db.exec(RETOUR);
    assert.equal(await present('public.ai_reading_claims'), false);
    assert.equal(await present('public.ai_synthesis_parts'), false);
    assert.equal((await q(`select count(*)::int as n from pg_proc where proname in ('ai_reading_claim', 'ai_synthesis_part_record', 'ai_usage_charge')`))[0].n, 0);
    assert.deepEqual(await synthese(R1), [2, 223.5], 'le registre garde les appels déjà payés');
    await db.exec(MIG);
    await db.exec(MIG);
    assert.equal(await present('public.ai_reading_claims'), true);
    assert.equal(await reserver(R1, b), b);
    await rendre(R1, b);
    await asService();
    await q(`insert into public.ai_synthesis_parts (dossier_id, user_id, batch_sha256, data, model, cost_cents) values ($1, $2, 'lot-1', '{}', 'claude-opus-5-5', 1)`, [d1, R1]);
    assert.deepEqual(await synthese(R1), [3, 224.5]);
  });
}

console.log('\nAutomatisations : heure choisie, pièce reçue à la minute, recherche sur tous les dossiers (20261201150000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261201150000_automatisations_heure.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261201150000_automatisations_heure.down.sql'), 'utf8');
  await asSuperuser();
  // Un bloc précédent a réinstallé 20261126120000 (ancienne exécution) : état de production = cette migration en dernier.
  await db.exec(MIG);
  const H1 = await newUser('heure.titulaire@test.fr');
  const H2 = await newUser('heure.autre@test.fr');
  const H3 = await newUser('heure.sans.dossier@test.fr');
  await subscribe(H1, 'business-pme-pro');
  await subscribe(H2, 'business-pme-pro');
  const d1 = await insertDossier(H1, { title: 'Bail commercial' });
  const d1b = await insertDossier(H1, { title: 'Litige fournisseur' });
  const d2 = await insertDossier(H2, { title: 'Dossier de l’autre compte' });
  const auto = async (id) => { await asSuperuser(); return (await q('select * from public.client_automations where id = $1', [id]))[0]; };
  const preuves = async (id) => { await asSuperuser(); return (await q('select count(*)::int as n from public.client_automation_runs where automation_id = $1', [id]))[0].n; };
  const regler = (id, jour, heure) => q(`select public.update_client_automation($1, $2::smallint, $3::smallint) as r`, [id, jour, heure]);
  const passage = async (frequence) => { await asService(); return (await q(`select public.run_client_automations_for(now() + interval '1 second', 200, $1) as r`, [frequence]))[0].r; };

  await test('heure de Paris : même heure locale été comme hiver, changements d’heure compris', async () => {
    await asSuperuser();
    const next = async (f, j, h, apres) => (await q(`select to_char(public.client_automation_next($1, $2::int, $3::int, $4::timestamptz) at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as t`, [f, j, h, apres]))[0].t;
    assert.equal(await next('quotidien', null, 18, '2026-12-01T10:00:00Z'), '2026-12-01 17:00', 'hiver : 18 h à Paris = 17 h UTC');
    assert.equal(await next('quotidien', null, 18, '2026-07-01T10:00:00Z'), '2026-07-01 16:00', 'été : 18 h à Paris = 16 h UTC');
    assert.equal(await next('quotidien', null, 18, '2026-12-01T17:30:00Z'), '2026-12-02 17:00', 'heure passée : lendemain');
    assert.equal(await next('quotidien', null, 0, '2026-07-01T10:00:00Z'), '2026-07-01 22:00', 'minuit à Paris = la veille en UTC');
    assert.equal(await next('hebdo', 1, 7, '2026-07-01T10:00:00Z'), '2026-07-06 05:00', 'lundi 7 h, été');
    assert.equal(await next('mensuel', null, 6, '2026-07-15T10:00:00Z'), '2026-08-01 04:00', 'le 1er à 6 h, été');
    // Passage à l'heure d'hiver (25/10/2026) puis à l'heure d'été (28/03/2027) : l'heure LOCALE ne bouge pas.
    assert.equal(await next('quotidien', null, 8, '2026-10-23T12:00:00Z'), '2026-10-24 06:00');
    assert.equal(await next('quotidien', null, 8, '2026-10-24T12:00:00Z'), '2026-10-25 07:00');
    assert.equal(await next('quotidien', null, 8, '2027-03-26T12:00:00Z'), '2027-03-27 07:00');
    assert.equal(await next('quotidien', null, 8, '2027-03-27T12:00:00Z'), '2027-03-28 06:00');
    assert.equal(await next('piece', null, 8, '2026-07-01T10:00:00Z'), null);
  });

  let hebdo;
  await test('jour et heure : modifiés par le titulaire seulement, prochaine exécution recalculée à l’heure de Paris', async () => {
    await asUser(H1);
    [hebdo] = await q(`select * from public.create_client_automation('bilan_dossiers', 'hebdo', 1::smallint, 8::smallint)`);
    const [r] = await regler(hebdo.id, 3, 18);
    assert.deepEqual([r.r.jour, r.r.heure], [3, 18]);
    await asSuperuser();
    const [n] = await q(`select jour, heure, extract(isodow from next_run_at at time zone 'Europe/Paris')::int as j, extract(hour from next_run_at at time zone 'Europe/Paris')::int as h, next_run_at > now() as futur from public.client_automations where id = $1`, [hebdo.id]);
    assert.deepEqual(n, { jour: 3, heure: 18, j: 3, h: 18, futur: true });
    // L'heure seule : le jour est conservé.
    await asUser(H1);
    await regler(hebdo.id, null, 7);
    assert.deepEqual([(await auto(hebdo.id)).jour, (await auto(hebdo.id)).heure], [3, 7]);
    // Un autre compte, un visiteur, une écriture directe : rien ne change.
    await asUser(H2);
    await rejects(regler(hebdo.id, 5, 5), /AUTOMATISATION_INTROUVABLE/);
    await asAnon();
    await rejects(regler(hebdo.id, 5, 5), /permission denied|AUTH_REQUIRED/);
    await asUser(H1);
    await q(`update public.client_automations set heure = 3 where id = $1`, [hebdo.id]).catch(() => {});
    assert.deepEqual([(await auto(hebdo.id)).jour, (await auto(hebdo.id)).heure], [3, 7]);
  });

  await test('jour et heure : valeurs bornées, doublon refusé, sans objet pour « à chaque pièce reçue », annulée introuvable', async () => {
    await asUser(H1);
    await rejects(regler(hebdo.id, null, 24), /HEURE_INVALIDE/);
    await rejects(regler(hebdo.id, 8, 7), /JOUR_INVALIDE/);
    const [autre] = await q(`select * from public.create_client_automation('bilan_dossiers', 'hebdo', 5::smallint, 9::smallint)`);
    await rejects(regler(autre.id, 3, 7), /AUTOMATISATION_EXISTANTE/);
    const [quot] = await q(`select * from public.create_client_automation('bilan_dossiers', 'quotidien', null, 8::smallint)`);
    const [r] = await regler(quot.id, 4, 21);
    assert.deepEqual([r.r.jour, r.r.heure], [null, 21], 'le jour ne s’applique qu’à l’hebdomadaire');
    const [piece] = await q(`select * from public.create_client_automation('prevenir_echeances', 'piece', null, 8::smallint)`);
    await rejects(regler(piece.id, null, 9), /SANS_HORAIRE/);
    // En pause : l'heure est retenue, rien n'est reprogrammé avant la reprise.
    await q(`select public.set_client_automation_status($1, 'suspendre')`, [quot.id]);
    const avant = (await auto(quot.id)).next_run_at;
    await asUser(H1);
    await regler(quot.id, null, 6);
    assert.deepEqual([(await auto(quot.id)).heure, String((await auto(quot.id)).next_run_at)], [6, String(avant)]);
    await asUser(H1);
    for (const id of [autre.id, quot.id, piece.id]) await q(`select public.set_client_automation_status($1, 'annuler')`, [id]);
    await rejects(regler(autre.id, 2, 10), /AUTOMATISATION_INTROUVABLE/);
  });

  await test('pièce reçue : exécutée au passage de la minute, elle seule, une seule fois ; un document produit par l’analyse ne déclenche rien', async () => {
    await asUser(H1);
    const [piece] = await q(`select * from public.create_client_automation('bilan_dossiers', 'piece', null, 8::smallint)`);
    const [quot] = await q(`select * from public.create_client_automation('prevenir_echeances', 'quotidien', null, 8::smallint)`);
    await rejects(q(`select public.run_client_automations_for(now(), 200, 'piece')`), /permission denied/);
    await asSuperuser();
    await q(`update public.client_automations set next_run_at = now() - interval '1 minute' where id = $1`, [quot.id]);
    // Rien de dû pour « piece » : le passage de la minute ne fait rien, et ne touche pas aux autres fréquences.
    await passage('piece');
    assert.deepEqual([await preuves(piece.id), await preuves(quot.id)], [0, 0]);
    // Un document produit par l'analyse (livrable) n'est pas une pièce reçue.
    await asSuperuser();
    await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'Resume.pdf', 'deliverable')`, [d1, H1, `${H1}/${d1}/Resume.pdf`]);
    assert.equal((await auto(piece.id)).next_run_at, null);
    await addPiece(H1, d1, 'facture.pdf');
    await addPiece(H1, d1, 'annexe.pdf');
    const due = (await auto(piece.id)).next_run_at;
    assert.notEqual(due, null, 'due dès le dépôt');
    await passage('piece');
    assert.deepEqual([await preuves(piece.id), await preuves(quot.id)], [1, 0], 'seule « à chaque pièce reçue » est exécutée');
    const a = await auto(piece.id);
    assert.deepEqual([a.runs, a.next_run_at], [1, null]);
    const [note] = await q(`select body from public.client_notifications where user_id = $1 and kind = 'bilan' order by created_at desc limit 1`, [H1]);
    assert.match(note.body, /2 pièce\(s\) reçue\(s\)/, 'le livrable n’est pas compté comme une pièce');
    // Passage suivant, puis même échéance rejouée (deux passages qui se chevauchent) : aucune seconde exécution.
    await passage('piece');
    assert.equal(await preuves(piece.id), 1);
    await asSuperuser();
    await q(`update public.client_automations set next_run_at = $2 where id = $1`, [piece.id, due]);
    assert.ok((await passage('piece')).ignorees >= 1);
    assert.deepEqual([await preuves(piece.id), (await auto(piece.id)).runs], [1, 1]);
    assert.equal((await q(`select count(*)::int as n from public.client_notifications where user_id = $1 and kind = 'bilan'`, [H1]))[0].n, 1);
    await q(`update public.client_automations set next_run_at = null where id = $1`, [piece.id]);
    // La tâche horaire garde son appel et traite les autres fréquences.
    await asService();
    await q(`select public.run_client_automations()`);
    assert.equal(await preuves(quot.id), 1);
  });

  await test('pièce reçue : l’échéance relevée ensuite par l’analyse est signalée au passage suivant (pas une échéance saisie à la main)', async () => {
    await asUser(H1);
    const [alerte] = await q(`select * from public.create_client_automation('prevenir_echeances', 'piece', null, 8::smallint)`);
    await addPiece(H1, d1b, 'contrat.pdf');
    await passage('piece');
    assert.deepEqual([await preuves(alerte.id), (await auto(alerte.id)).next_run_at], [1, null], 'passée avant la fin de l’analyse');
    await asUser(H1);
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Rappel saisi à la main', current_date + 40)`, [d1b, H1]);
    assert.equal((await auto(alerte.id)).next_run_at, null);
    await asService();
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date, ai_key) values ($1, $2, 'Renouvellement du contrat', current_date + 5, 'cle-analyse-1')`, [d1b, H1]);
    assert.notEqual((await auto(alerte.id)).next_run_at, null);
    await passage('piece');
    assert.equal(await preuves(alerte.id), 2);
    await asSuperuser();
    assert.equal((await q(`select count(*)::int as n from public.client_notifications where user_id = $1 and kind = 'echeance' and body like 'Renouvellement du contrat%'`, [H1]))[0].n, 1);
  });

  await test('recherche sur tous les dossiers : seulement ceux de l’appelant, analyses publiées, sources — un autre compte n’obtient rien', async () => {
    const p1 = await addPiece(H1, d1, 'mise-en-demeure.pdf');
    await asSuperuser();
    const analyse = (texte, piece) => JSON.stringify({
      summary_short: `Résumé ${texte}`,
      facts: [{ text: `Le bailleur Dupont réclame 12 880 € (${texte})`, status: 'documented', evidence: piece ? [{ document_id: piece, page: 2, quote: 'x' }] : [] }],
      events: [{ date: '2026-10-02', label: `Mise en demeure ${texte}`, evidence: [] }],
      deadlines: [{ title: `Réponse au bailleur ${texte}`, date: '2026-11-09', evidence: [] }],
      parties: [{ name: `SCI Dupont ${texte}`, role: 'bailleur', evidence: [] }],
    });
    const publier = (dossier, user, revision, data, statut = 'published') =>
      q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status) values ($1, $2, $3, $4, $5)`, [dossier, user, revision, data, statut]);
    await publier(d1, H1, 1, analyse('ancienne version'));
    await publier(d1, H1, 2, analyse('version publiée', p1));
    await publier(d1, H1, 3, analyse('brouillon non publié'), 'pending');
    await publier(d2, H2, 1, analyse('secret de l’autre compte'));
    // Analyse mal formée : ignorée sans erreur.
    await publier(d1b, H1, 1, JSON.stringify({ summary_short: 'Litige sur une livraison', facts: 'pas une liste', events: null }));
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Échéance de l’autre compte', '2026-12-24')`, [d2, H2]);
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Audience de conciliation', '2026-12-15')`, [d1b, H1]);

    await asUser(H1);
    const miens = await q('select * from public.my_dossiers_search_corpus()');
    const textes = miens.map((r) => r.texte).join('\n');
    assert.ok(miens.length > 0 && miens.every((r) => r.dossier_id === d1 || r.dossier_id === d1b), 'uniquement les dossiers du titulaire');
    assert.doesNotMatch(textes, /autre compte|brouillon non publié|ancienne version/);
    for (const attendu of [/Résumé version publiée/, /Dupont réclame 12 880 €/, /2026-10-02 — Mise en demeure/, /2026-11-09 — Réponse au bailleur/, /SCI Dupont version publiée \(bailleur\)/, /15\/12\/2026 — Audience de conciliation/, /Litige sur une livraison/, /Dossier « Bail commercial »/, /Dossier « Litige fournisseur »/]) assert.match(textes, attendu);
    const fait = miens.find((r) => /12 880/.test(r.texte));
    assert.deepEqual([fait.dossier_title, fait.piece, fait.page], ['Bail commercial', 'mise-en-demeure.pdf', 2], 'titre du dossier, pièce et page');

    await asUser(H2);
    const autres = await q('select * from public.my_dossiers_search_corpus()');
    assert.ok(autres.length > 0 && autres.every((r) => r.dossier_id === d2), 'l’autre compte ne lit que son dossier');
    assert.doesNotMatch(autres.map((r) => r.texte).join('\n'), /version publiée|Audience|Bail commercial|Litige/);
    await asUser(H3);
    assert.equal((await q('select * from public.my_dossiers_search_corpus()')).length, 0, 'compte sans dossier : rien');
    // Un administrateur (qui lit tout par RLS) n'obtient pas les dossiers des clients par cette fonction.
    await asUser(ADMIN, 'aal2');
    assert.equal((await q('select * from public.my_dossiers_search_corpus()')).filter((r) => [d1, d1b, d2].includes(r.dossier_id)).length, 0);
    await asAnon();
    await rejects(q('select * from public.my_dossiers_search_corpus()'), /permission denied/);
    // Dossier à la corbeille : plus dans la recherche ; restauré : de retour.
    await asUser(ADMIN, 'aal1');
    await q(`update public.dossiers set deleted_at = now(), deleted_by = $2, delete_reason = 'test' where id = $1`, [d1b, ADMIN]);
    await asUser(H1);
    const sansCorbeille = await q('select * from public.my_dossiers_search_corpus()');
    assert.ok(sansCorbeille.length > 0 && sansCorbeille.every((r) => r.dossier_id === d1));
    await asUser(ADMIN, 'aal1');
    await q(`update public.dossiers set deleted_at = null, deleted_by = null, delete_reason = null where id = $1`, [d1b]);
    await asUser(H1);
    assert.ok((await q('select * from public.my_dossiers_search_corpus()')).some((r) => r.dossier_id === d1b));
  });

  await test('relecture adverse — recherche : au-delà de 4000 lignes, titres et échéances restent en tête ; ordre stable, lisible page par page', async () => {
    const G = await newUser('heure.gros.corpus@test.fr');
    await subscribe(G, 'business-pme-pro');
    const g1 = await insertDossier(G, { title: 'Gros dossier analysé' });
    const g2 = await insertDossier(G, { title: 'Contrat Durand' });
    await asUser(G);
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Audience ZZTOP', current_date + 12)`, [g1, G]);
    await asSuperuser();
    await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status, published_at)
             select $1, $2, 1, jsonb_build_object('summary_short', 'Résumé du gros dossier',
                    'facts', (select jsonb_agg(jsonb_build_object('text', 'Fait numéro ' || i)) from generate_series(1, 4100) i)), 'published', now()`, [g1, G]);
    await asUser(G);
    const corpus = await q('select * from public.my_dossiers_search_corpus()');
    assert.equal(corpus.length, 4000, 'borne atteinte');
    assert.deepEqual(corpus.map((r) => r.ordre), Array.from({ length: 4000 }, (_, i) => i + 1), 'ordre continu');
    // Ce qui était perdu : l'échéance et le titre du second dossier (ils venaient après les 4100 faits).
    const tete = corpus.slice(0, 4).map((r) => r.texte);
    assert.ok(tete.includes('Dossier « Contrat Durand »') && tete.includes('Dossier « Gros dossier analysé »'), 'titres en tête');
    assert.ok(tete.some((t) => /Audience ZZTOP$/.test(t)), 'échéance en tête');
    assert.equal(tete[3], 'Résumé du gros dossier');
    // Lecture page par page (l'API ne rend que 1000 lignes par appel) : mêmes lignes, même ordre, rien en double.
    const pages = [];
    for (let debut = 0; debut < 4000; debut += 1000) {
      pages.push(...(await q('select * from public.my_dossiers_search_corpus() order by ordre limit 1000 offset $1', [debut])));
    }
    assert.deepEqual(pages.map((r) => `${r.ordre}|${r.texte}`), corpus.map((r) => `${r.ordre}|${r.texte}`));
    assert.equal((await q('select count(*)::int as n from public.my_dossiers_search_corpus()'))[0].n, 4000);
  });

  await test('relecture adverse — une seule automatisation par créneau : une pièce reçue = un seul bilan ; doublons existants fusionnés', async () => {
    const U = await newUser('heure.doublons@test.fr');
    await subscribe(U, 'business-pme-pro');
    const du = await insertDossier(U, { title: 'Dossier doublons' });
    const creer = async (action, frequence, jour, heure) => {
      await asUser(U);
      return (await q(`select * from public.create_client_automation($1, $2, $3::smallint, $4::smallint)`, [action, frequence, jour, heure]))[0];
    };
    const lignes = async () => { await asSuperuser(); return q(`select id, frequence, heure, status from public.client_automations where user_id = $1 order by created_at, id`, [U]); };
    const p1 = await creer('bilan_dossiers', 'piece', null, 8);
    const p2 = await creer('bilan_dossiers', 'piece', null, 8);
    const p3 = await creer('bilan_dossiers', 'piece', null, 17); // « pièce reçue » : l'heure ne distingue rien
    assert.deepEqual([p2.id, p3.id], [p1.id, p1.id]);
    const q1 = await creer('bilan_dossiers', 'quotidien', null, 8);
    assert.equal((await creer('bilan_dossiers', 'quotidien', null, 8)).id, q1.id);
    assert.notEqual((await creer('bilan_dossiers', 'quotidien', null, 18)).id, q1.id, 'autre heure : autre automatisation');
    assert.notEqual((await creer('prevenir_echeances', 'quotidien', null, 8)).id, q1.id, 'autre action : autre automatisation');
    assert.equal((await lignes()).length, 4);
    // Annulée puis recréée : la même ligne est réactivée.
    await asUser(U);
    await q(`select public.set_client_automation_status($1, 'annuler')`, [q1.id]);
    const q1bis = await creer('bilan_dossiers', 'quotidien', null, 8);
    assert.deepEqual([q1bis.id, q1bis.status], [q1.id, 'active']);
    // Une pièce déposée : UN bilan.
    await addPiece(U, du, 'recue.pdf');
    await passage('piece');
    await asSuperuser();
    assert.equal((await q(`select count(*)::int as n from public.client_notifications where user_id = $1 and kind = 'bilan'`, [U]))[0].n, 1);
    // L'index refuse un doublon écrit hors de la fonction.
    await rejects(q(`insert into public.client_automations (user_id, action, frequence, heure, title) values ($1, 'bilan_dossiers', 'piece', 9, 'x')`, [U]), /client_automations_un_par_creneau|duplicate key/);
    // Doublons déjà en base (créés avant cette migration) : fusionnés à l'installation, le plus ancien en service reste.
    await db.exec('drop index public.client_automations_un_par_creneau');
    await q(`insert into public.client_automations (user_id, action, frequence, heure, title, status, created_at)
             values ($1, 'bilan_dossiers', 'piece', 11, 'x', 'active', now() + interval '1 hour'), ($1, 'bilan_dossiers', 'piece', 12, 'x', 'suspendue', now() - interval '1 day')`, [U]);
    await db.exec(MIG);
    const apres = (await lignes()).filter((l) => l.frequence === 'piece');
    assert.deepEqual(apres.filter((l) => l.status !== 'annulee').map((l) => l.id), [p1.id], 'la ligne en service la plus ancienne est gardée');
    assert.equal(apres.filter((l) => l.status === 'annulee').length, 2);
  });

  await test('relecture adverse — corbeille : un dossier à la corbeille n’est ni signalé (échéance) ni compté (bilan)', async () => {
    const C = await newUser('heure.corbeille@test.fr');
    await subscribe(C, 'business-pme-pro');
    const garde = await insertDossier(C, { title: 'Dossier gardé' });
    const jete = await insertDossier(C, { title: 'Dossier supprimé' });
    await addPiece(C, jete, 'piece-du-dossier-supprime.pdf');
    await asUser(C);
    await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Echeance du dossier supprime', current_date + 3), ($3, $2, 'Echeance du dossier garde', current_date + 3)`, [jete, C, garde]);
    const [alerte] = await q(`select * from public.create_client_automation('prevenir_echeances', 'quotidien', null, 8::smallint)`);
    const [bilan] = await q(`select * from public.create_client_automation('bilan_dossiers', 'quotidien', null, 8::smallint)`);
    await q('update public.dossiers set deleted_at = now() where id = $1', [jete]); // corbeille du titulaire
    await asSuperuser();
    assert.equal((await q('select deleted_at is not null as jete from public.dossiers where id = $1', [jete]))[0].jete, true);
    await q(`update public.client_automations set next_run_at = now() - interval '1 minute' where id in ($1, $2)`, [alerte.id, bilan.id]);
    await passage(null);
    await asSuperuser();
    const notes = await q(`select kind, body, link from public.client_notifications where user_id = $1 order by kind`, [C]);
    assert.deepEqual(notes.filter((n) => n.kind === 'echeance').map((n) => n.link), [`/compte/dossier/${garde}`]);
    assert.equal(notes.some((n) => /supprime/.test(n.body)), false);
    assert.match(notes.find((n) => n.kind === 'bilan').body, /^1 dossier\(s\) en cours, 0 pièce\(s\) reçue\(s\)/);
  });

  await test('automatisations (heure, minute, recherche) : retour arrière propre, données conservées, puis réinstallation rejouable', async () => {
    const existe = async () => {
      await asSuperuser();
      const [r] = await q(`select to_regprocedure('public.update_client_automation(uuid, smallint, smallint)') is not null as maj,
        to_regprocedure('public.run_client_automations_for(timestamptz, integer, text)') is not null as minute,
        to_regprocedure('public.my_dossiers_search_corpus()') is not null as recherche,
        exists (select 1 from pg_trigger where tgname = 'client_automation_on_deadline') as echeance,
        to_regprocedure('public.run_client_automations(timestamptz, integer)') is not null as horaire`);
      return r;
    };
    assert.deepEqual(await existe(), { maj: true, minute: true, recherche: true, echeance: true, horaire: true });
    await db.exec(RETOUR);
    assert.deepEqual(await existe(), { maj: false, minute: false, recherche: false, echeance: false, horaire: true });
    // Créneau unique : index retiré, création d'origine rétablie (« on conflict »).
    const creneau = async () => (await q(`select to_regclass('public.client_automations_un_par_creneau') is not null as index, pg_get_functiondef('public.create_client_automation(text, text, smallint, smallint)'::regprocedure) like '%on conflict%' as origine`))[0];
    assert.deepEqual(await creneau(), { index: false, origine: true });
    // L'heure choisie reste enregistrée et l'exécution horaire fonctionne comme avant.
    assert.deepEqual([(await auto(hebdo.id)).jour, (await auto(hebdo.id)).heure], [3, 7]);
    await q(`update public.client_automations set next_run_at = now() - interval '1 minute' where id = $1`, [hebdo.id]);
    const n = await preuves(hebdo.id);
    await asService();
    await q(`select public.run_client_automations()`);
    assert.equal(await preuves(hebdo.id), n + 1);
    const [apres] = await q(`select extract(isodow from next_run_at at time zone 'Europe/Paris')::int as j, extract(hour from next_run_at at time zone 'Europe/Paris')::int as h from public.client_automations where id = $1`, [hebdo.id]);
    assert.deepEqual(apres, { j: 3, h: 7 });
    await asSuperuser();
    await db.exec(MIG);
    await db.exec(MIG);
    assert.deepEqual(await existe(), { maj: true, minute: true, recherche: true, echeance: true, horaire: true });
    assert.deepEqual(await creneau(), { index: true, origine: false });
    await asUser(H1);
    assert.ok((await q('select 1 from public.my_dossiers_search_corpus()')).length > 0);
  });
}

console.log('\nNotifications poussées (20261201130000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261201130000_notifications_poussees.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261201130000_notifications_poussees.down.sql'), 'utf8');
  await asSuperuser();
  // 20261126120000 a été retirée puis réinstallée plus haut (client_notifications recréée sans le déclencheur) : on rejoue celle-ci.
  await db.exec(MIG);
  const PA = await newUser('push-a@test.fr');
  const PB = await newUser('push-b@test.fr');
  const P256 = `B${'A'.repeat(86)}`;
  const AUTH = 'A'.repeat(22);
  // Inscription par la fonction de la base (seul chemin ouvert au client), puis lecture de sa propre ligne.
  const abonner = async (endpoint, { p256dh = P256, auth = AUTH, ua = 'navigateur de test' } = {}) => {
    const [retour] = await q(`select public.register_push_subscription($1, $2, $3, $4) as r`, [endpoint, p256dh, auth, ua]);
    assert.equal(retour.r || null, null, 'la fonction ne renvoie rien (aucune donnée d’un autre compte)');
    return q(`select id, user_id, p256dh, auth, user_agent, failures from public.push_subscriptions where endpoint = $1`, [endpoint]);
  };
  const APPAREIL_A = 'https://fcm.googleapis.com/fcm/send/appareil-a';
  const appels = async () => { await asSuperuser(); return q(`select url, body from net.calls where body ? 'push_notification_id' order by id`); };
  const notifier = async (user, kind, cle) => {
    await asSuperuser();
    return q(`insert into public.client_notifications (user_id, kind, title, body, link, dedupe_key) values ($1, $2, 'Dossier Dupont c/ Martin', 'Assignation — 12 450 €', '/compte', $3)
              on conflict (user_id, dedupe_key) do nothing returning id`, [user, kind, cle]);
  };
  const abonnements = async (user) => { await asSuperuser(); return (await q('select count(*)::int as n from public.push_subscriptions where user_id = $1', [user]))[0].n; };

  await test('push : chaque compte ne voit, ne crée et ne supprime que ses propres abonnements', async () => {
    await asUser(PA);
    const [a] = await abonner(APPAREIL_A);
    assert.equal(a.user_id, PA, 'propriétaire posé par la base (auth.uid())');
    assert.equal((await q('select count(*)::int as n from public.push_subscriptions'))[0].n, 1);

    await asUser(PB);
    assert.equal((await q('select count(*)::int as n from public.push_subscriptions'))[0].n, 0, 'B ne voit pas l’abonnement de A');
    assert.equal((await db.query('delete from public.push_subscriptions where id = $1', [a.id])).affectedRows, 0, 'B ne supprime pas l’abonnement de A');
    assert.equal((await db.query('delete from public.push_subscriptions')).affectedRows, 0);
    // Aucune insertion directe : ni pour un autre compte, ni pour le sien — le propriétaire n'est jamais choisi par le client.
    await rejects(q(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://fcm.googleapis.com/fcm/send/usurpe', $2, $3)`, [PA, P256, AUTH]), /permission denied/);
    await asUser(PB);
    await rejects(q(`insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/direct', $1, $2)`, [P256, AUTH]), /permission denied/);
    assert.equal((await q(`select pg_get_function_identity_arguments('public.register_push_subscription(text,text,text,text)'::regprocedure) as a`))[0].a, 'p_endpoint text, p_p256dh text, p_auth text, p_user_agent text', 'aucun paramètre de compte');
    await asUser(PB);
    await rejects(q(`update public.push_subscriptions set user_id = $1, failures = 0`, [PB]), /permission denied/);
    assert.equal(await abonnements(PA), 1, 'l’abonnement de A est intact');
    assert.equal(await abonnements(PB), 0);

    // Le suivi (succès, échecs) appartient au serveur : le client ne le modifie pas, même sur sa propre ligne.
    await asUser(PA);
    await rejects(q(`update public.push_subscriptions set failures = 0`), /permission denied/);
    await asAnon();
    await rejects(q('select 1 from public.push_subscriptions'), /permission denied/);
    await asAnon();
    await rejects(abonner('https://fcm.googleapis.com/fcm/send/anonyme'), /permission denied/);
    // Le rôle serveur (push-send) lit et met à jour.
    await db.exec('set role service_role');
    assert.equal((await db.query(`update public.push_subscriptions set failures = failures + 1 where id = $1`, [a.id])).affectedRows, 1);
    // Sans session (aucun auth.uid()) : refus net, rien n'est inscrit.
    await asSuperuser();
    await rejects(abonner('https://fcm.googleapis.com/fcm/send/sans-session'), /PUSH_NON_CONNECTE/);
    assert.equal((await q(`select has_function_privilege('anon', 'public.register_push_subscription(text,text,text,text)', 'execute') as f`))[0].f, false);
    assert.deepEqual((await q(`select has_table_privilege('authenticated', 'public.push_subscriptions', 'insert') as i, has_table_privilege('authenticated', 'public.push_subscriptions', 'update') as u,
                                      has_table_privilege('authenticated', 'public.push_subscriptions', 'truncate') as t, has_table_privilege('authenticated', 'public.push_subscriptions', 'delete') as d`))[0],
      { i: false, u: false, t: false, d: true }, 'le client lit et supprime ses lignes, rien d’autre');
  });

  await test('push : appareil partagé — un endpoint n’appartient qu’à un compte, l’ancien rattachement est retiré sans conflit', async () => {
    // A a activé les notifications sur l'appareil puis s'est déconnecté hors ligne (rien n'a été retiré).
    // B se connecte sur le même appareil et s'abonne : même endpoint.
    const autresCles = { p256dh: `B${'C'.repeat(86)}`, auth: 'C'.repeat(22) };
    await asUser(PB);
    const [b] = await abonner(APPAREIL_A, autresCles);
    assert.equal(b.user_id, PB, 'l’appareil appartient désormais à B');
    assert.deepEqual([b.p256dh, b.auth, b.failures], [autresCles.p256dh, autresCles.auth, 0], 'ligne neuve : clés de B, rien d’hérité de A');
    assert.equal(await abonnements(PA), 0, 'ancien rattachement retiré');
    await asSuperuser();
    assert.equal((await q('select count(*)::int as n from public.push_subscriptions where endpoint = $1', [APPAREIL_A]))[0].n, 1, 'un seul compte par appareil');
    assert.equal((await q(`select count(*)::int as n from pg_constraint where conrelid = 'public.push_subscriptions'::regclass and contype = 'u' and pg_get_constraintdef(oid) = 'UNIQUE (endpoint)'`))[0].n, 1);
    // Les notifications de A ne partent plus vers cet appareil : A n'a plus d'appareil, aucun appel.
    const avant = (await appels()).length;
    assert.ok((await notifier(PA, 'bilan', 'push:appareil-partage'))[0]?.id);
    assert.equal((await appels()).length, avant, 'aucun envoi pour A');

    // Les autres appareils de l'ancien compte ne sont pas touchés : seul l'endpoint repris change de main.
    await asUser(PB);
    await abonner('https://fcm.googleapis.com/fcm/send/telephone-b');
    await asUser(PA);
    const [repris] = await abonner(APPAREIL_A);
    assert.equal(repris.user_id, PA, 'A se réabonne sur l’appareil : il le reprend de la même façon');
    assert.equal(await abonnements(PB), 1, 'le téléphone de B reste abonné');

    // Même compte, même appareil : pas de doublon ; clés renouvelées et compteur d'échecs remis à zéro.
    await asSuperuser();
    await q('update public.push_subscriptions set failures = 3 where id = $1', [repris.id]);
    await asUser(PA);
    const [encore] = await abonner(APPAREIL_A, { auth: 'D'.repeat(22) });
    assert.deepEqual([encore.id, encore.auth, encore.failures], [repris.id, 'D'.repeat(22), 0]);
    assert.equal(await abonnements(PA), 1);
    await asUser(PB);
    assert.equal((await db.query('delete from public.push_subscriptions where id is not null')).affectedRows, 1);
  });

  await test('push : adresses et clés invalides refusées, tailles bornées, dix appareils au plus par compte', async () => {
    const refuse = async (endpoint, cles) => { await asUser(PB); await rejects(abonner(endpoint, cles), /check constraint/); };
    const X = 'https://fcm.googleapis.com/fcm/send/x';
    await refuse('http://fcm.googleapis.com/fcm/send/sans-tls');
    await refuse('ftp://fcm.googleapis.com/x');
    await refuse('https://fcm.googleapis.com/avec espace');
    await refuse(X, { p256dh: 'trop-court' });
    // Tailles : chaque valeur fournie par le client a un plafond.
    await refuse(`https://fcm.googleapis.com/${'a'.repeat(2048 - 'https://fcm.googleapis.com/'.length + 1)}`); // 2049 caractères
    await refuse(X, { p256dh: `${P256}${'='.repeat(14)}` }); // 101 caractères, forme valide
    await refuse(X, { auth: `${AUTH}${'='.repeat(11)}` }); // 33 caractères, forme valide
    await refuse(X, { auth: 'A'.repeat(33) });
    assert.equal(await abonnements(PB), 0, 'rien n’a été inscrit');
    await asUser(PB);
    const longue = `https://fcm.googleapis.com/${'a'.repeat(2048 - 'https://fcm.googleapis.com/'.length)}`;
    const [l] = await abonner(longue, { ua: 'n'.repeat(5000) });
    assert.equal(l.user_agent.length, 200, 'navigateur déclaré : tronqué à 200 caractères');
    await db.exec('set role service_role');
    await rejects(q('update public.push_subscriptions set user_agent = $1 where id = $2', ['n'.repeat(201), l.id]), /check constraint/);
    await asUser(PB);
    assert.equal((await db.query('delete from public.push_subscriptions where endpoint = $1', [longue])).affectedRows, 1);

    for (let i = 0; i < 10; i++) await abonner(`https://updates.push.services.mozilla.com/wpush/v2/b-${i}`);
    await rejects(abonner('https://updates.push.services.mozilla.com/wpush/v2/b-10'), /PUSH_LIMITE_APPAREILS/);
    assert.equal(await abonnements(PB), 10);
    // À dix, réinscrire l'un de ses appareils reste possible (il ne se compte pas lui-même).
    await asUser(PB);
    await abonner('https://updates.push.services.mozilla.com/wpush/v2/b-3', { auth: 'E'.repeat(22) });
    // À dix, reprendre l'appareil d'un autre compte est refusé — et l'autre compte garde alors le sien.
    await asUser(PB);
    await rejects(abonner(APPAREIL_A), /PUSH_LIMITE_APPAREILS/);
    assert.equal(await abonnements(PA), 1, 'refus entier : l’ancien rattachement n’a pas été retiré');
    assert.equal(await abonnements(PB), 10);
  });

  await test('push : plafond de dix appareils tenu sous concurrence (verrou par compte pris avant le comptage)', async () => {
    await asSuperuser();
    const { prosrc } = (await q(`select prosrc from pg_proc where proname = 'push_subscriptions_limit'`))[0];
    assert.ok(prosrc.indexOf(`pg_advisory_xact_lock(hashtextextended('clairdossier:push:' || new.user_id::text, 0))`) > 0, 'verrou par compte');
    assert.ok(prosrc.indexOf('pg_advisory_xact_lock') < prosrc.indexOf('select count(*)'), 'verrou AVANT le comptage');
    // Verrou réellement tenu pendant la transaction de l'inscription, et rendu à sa fin (jamais de verrou de session).
    const verrous = async () => (await q(`select count(*)::int as n from pg_locks where locktype = 'advisory' and objsubid = 1
                                         and ((classid::bigint << 32) | objid::bigint) = hashtextextended('clairdossier:push:' || $1::text, 0)`, [PA]))[0].n;
    await asUser(PA);
    await db.exec('begin');
    try {
      await abonner('https://fcm.googleapis.com/fcm/send/second-appareil-a');
      assert.equal(await verrous(), 1, 'une seconde inscription du même compte attendrait ici la fin de la première');
    } finally {
      await db.exec('rollback');
    }
    assert.equal(await verrous(), 0);
    assert.equal(await abonnements(PA), 1);
  });

  await test('push : « Désactiver sur tous mes appareils » retire toutes les lignes du compte, et seulement les siennes', async () => {
    await asUser(PB);
    assert.equal((await q('select count(*)::int as n from public.push_subscriptions'))[0].n, 10, 'nombre d’appareils affiché : les siens');
    assert.equal((await db.query('delete from public.push_subscriptions where id is not null')).affectedRows, 10, 'B retire tous ses abonnements');
    assert.equal(await abonnements(PB), 0);
    assert.equal(await abonnements(PA), 1, 'et seulement les siens');
  });

  await test('push : une notification créée appelle push-send une seule fois, avec son identifiant et rien d’autre', async () => {
    const avant = (await appels()).length;
    await notifier(PB, 'bilan', 'push:sans-appareil');
    assert.equal((await appels()).length, avant, 'aucun appareil abonné : aucun appel');
    const [n] = await notifier(PA, 'documents', 'docs:dossier:1');
    assert.ok(n?.id, 'type « documents » accepté');
    const recus = (await appels()).slice(avant);
    assert.equal(recus.length, 1);
    assert.match(recus[0].url, /\/functions\/v1\/push-send$/);
    assert.deepEqual(recus[0].body, { push_notification_id: n.id }, 'ni titre, ni corps, ni compte dans l’appel');
    // Même révision publiée deux fois : pas de seconde notification, pas de second appel.
    assert.equal((await notifier(PA, 'documents', 'docs:dossier:1')).length, 0);
    assert.equal((await appels()).length, avant + 1);
    await rejects(notifier(PA, 'publicite', 'push:type-inconnu'), /client_notifications_kind_check/);
  });

  await test('push : réseau absent ou en erreur — la notification est créée quand même', async () => {
    await asSuperuser();
    const [{ def }] = await q(`select pg_get_functiondef('net.http_post(text,jsonb,jsonb,jsonb,integer)'::regprocedure) as def`);
    await db.exec(`create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000)
                   returns bigint language plpgsql as $f$ begin raise exception 'réseau absent'; end $f$;`);
    try {
      const [n] = await notifier(PA, 'echeance', 'push:reseau-absent');
      assert.ok(n?.id, 'insertion aboutie malgré l’erreur d’envoi');
      assert.equal((await q('select count(*)::int as n from public.client_notifications where id = $1', [n.id]))[0].n, 1);
    } finally {
      await asSuperuser();
      await db.exec(def);
    }
    const avant = (await appels()).length;
    await notifier(PA, 'echeance', 'push:reseau-revenu');
    assert.equal((await appels()).length, avant + 1, 'bouchon réseau rétabli');
    assert.match((await q(`select prosrc from pg_proc where proname = 'push_notify_kick'`))[0].prosrc, /to_regnamespace\('net'\) is null then return new/, 'pg_net absent : sortie immédiate');
  });

  await test('push : retour arrière propre (notifications de l’espace conservées), puis réinstallation', async () => {
    await asSuperuser();
    await db.exec(RETOUR);
    assert.equal((await q(`select to_regclass('public.push_subscriptions') as t`))[0].t, null);
    assert.equal((await q(`select count(*)::int as n from pg_trigger where tgname = 'client_notifications_push'`))[0].n, 0);
    assert.equal((await q(`select count(*)::int as n from pg_proc where proname in ('push_notify_kick', 'push_subscriptions_limit', 'register_push_subscription')`))[0].n, 0);
    assert.equal((await q(`select count(*)::int as n from public.client_notifications where kind = 'documents'`))[0].n, 0);
    assert.equal((await q(`select count(*)::int as n from public.client_notifications where user_id = $1 and kind = 'echeance'`, [PA]))[0].n, 2, 'échéances conservées');
    const avant = (await appels()).length;
    assert.ok((await notifier(PA, 'bilan', 'push:apres-retour'))[0]?.id, 'les notifications de l’espace fonctionnent sans push');
    assert.equal((await appels()).length, avant, 'plus aucun appel');
    await rejects(notifier(PA, 'documents', 'push:apres-retour-docs'), /client_notifications_kind_check/);
    await asSuperuser();
    await db.exec(MIG);
    await db.exec(MIG); // rejouable
    assert.equal((await q(`select to_regclass('public.push_subscriptions') as t`))[0].t, 'push_subscriptions');
    assert.equal((await q(`select count(*)::int as n from pg_trigger where tgname = 'client_notifications_push'`))[0].n, 1);
    assert.equal((await q(`select count(*)::int as n from pg_proc where proname = 'register_push_subscription'`))[0].n, 1, 'une seule signature');
    await asUser(PA);
    assert.equal((await abonner(APPAREIL_A))[0].user_id, PA, 'inscription de nouveau possible');
    assert.ok((await notifier(PA, 'documents', 'push:reinstalle'))[0]?.id);
  });
}

console.log('\nCollaborateurs : comptes à plusieurs utilisateurs (20261201120000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261201120000_collaborateurs.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261201120000_collaborateurs.down.sql'), 'utf8');
  await asSuperuser();
  // Les blocs précédents ont réinstallé 20261130160000 (garde des pièces d'origine) : on rejoue celle-ci.
  await db.exec(MIG);
  await db.exec(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);

  const T = await newUser('titulaire@collab.fr', { meta: { first_name: 'Tania', last_name: 'Roux', company_name: 'Cabinet Roux' } });
  const E = await newUser('editeur@collab.fr', { meta: { first_name: 'Emile', last_name: 'Blanc' } });
  const L = await newUser('lecteur@collab.fr');
  const X = await newUser('tiers@collab.fr');
  const FANTOME = await newUser('fantome@collab.fr', { confirmed: false });
  await subscribe(T, 'business-pme-20');

  const dT = await insertDossier(T, { title: 'Dossier du titulaire' });
  const dCorbeille = await insertDossier(T, { title: 'Dossier en corbeille' });
  const dX = await insertDossier(X, { title: 'Dossier du tiers' });
  const pT = await addPiece(T, dT, 'contrat.pdf');
  await addPiece(X, dX, 'secret.pdf');
  await asUser(T);
  await q(`update public.dossiers set deleted_at = now() where id = $1`, [dCorbeille]);
  const [dlT] = await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Audience', current_date + 10) returning id`, [dT, T]);
  await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'document_renomme', 'Journal du titulaire')`, [dT, T]);
  await q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason) values ($1, $2, 'cle-titulaire', '2026-09-22', 'cachet de la poste')`, [dT, T]);
  await asSuperuser();
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status, published_at) values ($1, $2, 1, '{"summary_short":"publiée"}', 'published', now())`, [dT, T]);
  await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status) values ($1, $2, 2, '{"summary_short":"brouillon"}', 'pending')`, [dT, T]);
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, pages, data) values ($1, $2, $3, 'ok', 2, '{"summary":"x"}')`, [dT, T, pT]);
  await q(`insert into public.ai_jobs (dossier_id, user_id, kind, status, finished_at) values ($1, $2, 'extract', 'done', now())`, [dT, T]);
  await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2), ('documents', $3, $4), ('documents', 'sans-identifiant/x.pdf', null)`,
    [`${T}/${dT}/contrat.pdf`, T, `${X}/${dX}/secret.pdf`, X]);

  const invite = async (owner, email, role = 'lecteur') => { await asUser(owner); return (await q('select public.invite_account_member($1, $2) as id', [email, role]))[0].id; };
  const accept = async (user, id = null) => { await asUser(user); return (await q('select public.accept_account_invitation($1) as n', [id]))[0].n; };
  const access = async (user, owner, write = false) => { await asUser(user); return (await q('select public.account_access($1, $2) as ok', [owner, write]))[0].ok; };
  /** Ce qu'un compte voit des données du titulaire T et du tiers X (nombre de lignes par table). */
  const vue = async (user) => {
    await asUser(user);
    const n = async (sql, params) => (await q(sql, params)).length;
    return {
      dossiers: await n('select id from public.dossiers where user_id in ($1, $2)', [T, X]),
      pieces: await n('select id from public.dossier_documents where user_id in ($1, $2)', [T, X]),
      echeances: await n('select id from public.dossier_deadlines where user_id in ($1, $2)', [T, X]),
      journal: await n('select id from public.dossier_events where user_id in ($1, $2)', [T, X]),
      analyses: await n('select id from public.ai_analyses where user_id in ($1, $2)', [T, X]),
      lectures: await n('select id from public.ai_extractions where user_id in ($1, $2)', [T, X]),
      travaux: await n('select id from public.ai_jobs where user_id in ($1, $2)', [T, X]),
      corrections: await n('select id from public.ai_event_overrides where user_id in ($1, $2)', [T, X]),
      fichiers: await n(`select id from storage.objects where bucket_id = 'documents' and (name like $1 or name like $2 or name like 'sans-identifiant/%')`, [`${T}/%`, `${X}/%`]),
    };
  };
  const RIEN = { dossiers: 0, pieces: 0, echeances: 0, journal: 0, analyses: 0, lectures: 0, travaux: 0, corrections: 0, fichiers: 0 };
  let invE;
  let invL;

  await test('collaborateurs : sièges par offre (0, 1, 4, 4, 14, illimité), dérogation par compte, sans abonnement = 0', async () => {
    await asSuperuser();
    const plans = Object.fromEntries((await q('select plan_id, member_seats from public.plan_entitlements')).map((r) => [r.plan_id, r.member_seats]));
    assert.deepEqual(
      [plans.essentiel, plans.entrepreneur, plans['business-pme-20'], plans['business-pme-50'], plans['business-pme-pro'], plans['business-pme-premium'], plans['business-pme-sur-mesure']],
      [0, 1, 4, 4, 14, null, null],
    );
    const seats = async (u) => (await q('select public.account_member_seats($1) as n', [u]))[0].n;
    assert.equal(await seats(T), 4);
    assert.equal(await seats(X), 0, 'sans abonnement');
    await q(`insert into public.entitlement_overrides (user_id, mode, dossier_limit, reason, member_seats) values ($1, 'bonus', 0, 'test sièges', 7)`, [X]);
    assert.equal(await seats(X), 7, 'dérogation');
    await q('delete from public.entitlement_overrides where user_id = $1', [X]);
    await asUser(T);
    assert.deepEqual((await q('select * from public.my_account_seats()'))[0], { seats: 4, used: 0, active: 0, subscription_active: true });
    await rejects(q('select public.account_member_seats($1)', [T]), /permission denied/);
  });

  await test('collaborateurs : invitation réservée au titulaire abonné — adresse, rôle, auto-invitation, doublon, anonyme', async () => {
    await asUser(X);
    await rejects(q(`select public.invite_account_member('quelquun@collab.fr', 'lecteur')`), /SUBSCRIPTION_REQUIRED/);
    await asUser(T);
    await rejects(q(`select public.invite_account_member('pas-une-adresse', 'lecteur')`), /EMAIL_INVALIDE/);
    await rejects(q(`select public.invite_account_member('editeur@collab.fr', 'proprietaire')`), /ROLE_INVALIDE/);
    await rejects(q(`select public.invite_account_member(' Titulaire@Collab.fr ', 'lecteur')`), /AUTO_INVITATION/);
    invE = await invite(T, '  Editeur@Collab.FR ', 'editeur');
    await rejects(q(`select public.invite_account_member('editeur@collab.fr', 'lecteur')`), /DEJA_INVITE/);
    invL = await invite(T, 'lecteur@collab.fr', 'lecteur');
    const [row] = await q('select email, role, status, member_id from public.account_members where id = $1', [invE]);
    assert.deepEqual(row, { email: 'editeur@collab.fr', role: 'editeur', status: 'invite', member_id: null });
    await asAnon();
    await rejects(q(`select public.invite_account_member('x@collab.fr', 'lecteur')`), /permission denied/);
    await rejects(q('select public.account_access($1, false)', [T]), /permission denied/);
    await rejects(q('select * from public.account_members'), /permission denied/);
  });

  await test('collaborateurs : aucune écriture directe sur la table des membres (titulaire, invité, tiers)', async () => {
    for (const u of [T, E, X]) {
      await asUser(u);
      await rejects(q(`insert into public.account_members (owner_id, member_id, email, role, status, accepted_at) values ($1, $2, 'pirate@collab.fr', 'editeur', 'actif', now())`, [T, u === T ? X : u]), /permission denied/);
      await rejects(q(`update public.account_members set role = 'editeur', status = 'actif', member_id = $1, accepted_at = now()`, [u]), /permission denied/);
      await rejects(q('delete from public.account_members'), /permission denied/);
    }
  });

  await test('collaborateurs : une invitation en attente ne donne aucun accès ; seul le compte à l’adresse invitée et confirmée l’accepte', async () => {
    assert.deepEqual(await vue(E), RIEN, 'invité, pas encore membre');
    assert.equal(await access(E, T), false);
    // L'invité voit qui l'invite ; un tiers et un compte non confirmé ne voient rien.
    await asUser(E);
    const mine = await q('select owner_id, owner_name, owner_email, role, status, acces from public.my_account_memberships()');
    assert.deepEqual(mine, [{ owner_id: T, owner_name: 'Cabinet Roux', owner_email: 'titulaire@collab.fr', role: 'editeur', status: 'invite', acces: false }]);
    await asUser(X);
    assert.equal((await q('select * from public.my_account_memberships()')).length, 0);
    await rejects(q('select public.accept_account_invitation($1)', [invE]), /INVITATION_INTROUVABLE/);
    await rejects(q('select public.accept_account_invitation()'), /INVITATION_INTROUVABLE/);
    // Même adresse, mais non confirmée : refus (une inscription non vérifiée ne capte pas une invitation).
    const invF = await invite(T, 'fantome@collab.fr', 'lecteur');
    await asUser(FANTOME);
    assert.equal((await q('select * from public.my_account_memberships()')).length, 0);
    await rejects(q('select public.accept_account_invitation($1)', [invF]), /EMAIL_NOT_VERIFIED/);
    await asUser(T);
    await q('select public.revoke_account_member($1)', [invF]);
    // Le lecteur ne peut pas accepter l'invitation de l'éditeur.
    await asUser(L);
    await rejects(q('select public.accept_account_invitation($1)', [invE]), /INVITATION_INTROUVABLE/);
    assert.equal(await accept(E, invE), 1);
    // Sans identifiant, rien n'est accepté, même avec une invitation en attente à cette adresse.
    await asUser(L);
    await rejects(q('select public.accept_account_invitation()'), /INVITATION_INTROUVABLE/);
    await rejects(q('select public.accept_account_invitation(null)'), /INVITATION_INTROUVABLE/);
    await asSuperuser();
    assert.equal((await q('select status from public.account_members where id = $1', [invL]))[0].status, 'invite');
    assert.equal(await accept(L, invL), 1);
    await asSuperuser();
    const rows = await q(`select member_id, status, accepted_at is not null as date from public.account_members where id in ($1, $2) order by role`, [invE, invL]);
    assert.deepEqual(rows, [{ member_id: E, status: 'actif', date: true }, { member_id: L, status: 'actif', date: true }]);
    await asUser(E);
    await rejects(q('select public.accept_account_invitation($1)', [invE]), /INVITATION_INTROUVABLE/);
  });

  await test('collaborateurs : le membre actif lit les dossiers, pièces, échéances, journal, analyses publiées et fichiers du titulaire — et rien d’autre', async () => {
    const attendu = { dossiers: 1, pieces: 1, echeances: 1, journal: 1, analyses: 1, lectures: 1, travaux: 1, corrections: 1, fichiers: 1 };
    assert.deepEqual(await vue(L), attendu, 'lecteur : dossier en corbeille, analyse non publiée et données du tiers invisibles');
    assert.deepEqual(await vue(E), attendu, 'éditeur');
    assert.deepEqual([await access(L, T), await access(L, T, true), await access(E, T, true), await access(E, X), await access(T, T)], [true, false, true, false, false]);
    await asUser(L);
    assert.equal((await q('select title from public.dossiers where id = $1', [dT]))[0].title, 'Dossier du titulaire');
    assert.equal((await q(`select name from storage.objects where bucket_id = 'documents'`)).every((r) => r.name.startsWith(`${T}/`)), true);
    const [m] = await q('select owner_name, role, status, acces from public.my_account_memberships()');
    assert.deepEqual(m, { owner_name: 'Cabinet Roux', role: 'lecteur', status: 'actif', acces: true });
  });

  await test('collaborateurs : un lecteur ne peut rien écrire (dossier, pièce, échéance, journal, correction, fichier)', async () => {
    await asUser(L);
    assert.equal((await q(`update public.dossiers set title = 'Piraté' where id = $1 returning id`, [dT])).length, 0);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'l.pdf', 'piece')`, [dT, T, `${T}/${dT}/l.pdf`]), /CHEMIN_HORS_ESPACE|row-level security/);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'l.pdf', 'piece')`, [dT, T, `${L}/l.pdf`]), /row-level security/);
    assert.equal((await q(`update public.dossier_documents set file_name = 'piraté.pdf' where id = $1 returning id`, [pT])).length, 0);
    assert.equal((await q('delete from public.dossier_documents where id = $1 returning id', [pT])).length, 0);
    await rejects(q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Pirate', current_date + 1)`, [dT, T]), /row-level security/);
    assert.equal((await q(`update public.dossier_deadlines set title = 'Piraté' where id = $1 returning id`, [dlT.id])).length, 0);
    assert.equal((await q('delete from public.dossier_deadlines where id = $1 returning id', [dlT.id])).length, 0);
    await rejects(q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'document_renomme', 'pirate')`, [dT, T]), /row-level security/);
    await rejects(q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason) values ($1, $2, 'k', '2026-01-01', 'motif pirate')`, [dT, T]), /row-level security/);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${T}/${dT}/l.pdf`, L]), /row-level security/);
    assert.equal((await q(`delete from storage.objects where name like $1 returning id`, [`${T}/%`])).length, 0);
    await asSuperuser();
    assert.equal((await q('select title from public.dossiers where id = $1', [dT]))[0].title, 'Dossier du titulaire');
  });

  let pE;
  await test('collaborateurs : un éditeur dépose une pièce sous l’espace du titulaire, jamais ailleurs ni comme livrable', async () => {
    await asUser(E);
    await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${T}/${dT}/annexe.pdf`, E]);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${X}/${dX}/intrus.pdf`, E]), /row-level security/);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('autre', $1, $2)`, [`${T}/${dT}/annexe.pdf`, E]), /row-level security/);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', 'sans-identifiant/y.pdf', $1)`, [E]), /row-level security/);
    const ins = (userId, dossierId, path, kind = 'piece') => q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, added_by, generated_by, review_status) values ($1, $2, $3, 'annexe.pdf', $4, $5, 'ai', 'approved') returning id, user_id, added_by, generated_by, review_status`, [dossierId, userId, path, kind, X]);
    const [row] = await ins(T, dT, `${T}/${dT}/annexe.pdf`);
    pE = row.id;
    assert.deepEqual([row.user_id, row.added_by, row.generated_by, row.review_status], [T, E, null, null], 'pièce du titulaire, déposée par l’éditeur, colonnes du moteur ignorées');
    await rejects(ins(T, dT, `${E}/annexe.pdf`), /CHEMIN_HORS_ESPACE/);
    await rejects(ins(T, dT, `${X}/${dX}/annexe.pdf`), /CHEMIN_HORS_ESPACE/);
    await rejects(ins(T, dT, `${T}/${dT}/livrable.pdf`, 'deliverable'), /LIVRABLE_RESERVE/);
    await rejects(ins(E, dT, `${E}/annexe.pdf`), /row-level security/);
    await rejects(ins(T, dX, `${T}/${dT}/annexe.pdf`), /CHEMIN_HORS_ESPACE|row-level security/);
    await rejects(ins(T, dT, `${T}/${dCorbeille}/annexe.pdf`), /CHEMIN_HORS_ESPACE/);
    await rejects(ins(T, dT, `${T}/annexe.pdf`), /CHEMIN_HORS_ESPACE/);
    await rejects(ins(X, dX, `${X}/${dX}/annexe.pdf`), /CHEMIN_HORS_ESPACE|row-level security/);
    await rejects(ins(T, dCorbeille, `${T}/${dCorbeille}/annexe.pdf`), /row-level security/);
    // Le titulaire voit la pièce et sait qui l'a déposée ; ses propres dépôts sont inchangés.
    await asUser(T);
    assert.equal((await q('select added_by from public.dossier_documents where id = $1', [pE]))[0].added_by, E);
    const [own] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 't.pdf', 'piece') returning added_by`, [dT, T, `${T}/${dT}/t.pdf`]);
    assert.equal(own.added_by, T);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 't.pdf', 'piece')`, [dT, T, `${E}/t.pdf`]), /CHEMIN_HORS_ESPACE/);
  });

  await test('collaborateurs : un éditeur renomme et classe, sans changer de propriétaire, d’espace, ni supprimer', async () => {
    await asUser(E);
    const [r] = await q(`update public.dossier_documents set file_name = 'annexe-1.pdf', category = 'contrat', user_id = $2, added_by = $3, kind = 'deliverable' where id = $1 returning file_name, category, user_id, added_by, kind`, [pE, E, X]);
    assert.deepEqual(r, { file_name: 'annexe-1.pdf', category: 'contrat', user_id: T, added_by: E, kind: 'piece' });
    // Le fichier d'une pièce ne se remplace pas, même sous l'espace du titulaire.
    await rejects(q('update public.dossier_documents set file_path = $2 where id = $1', [pE, `${E}/vol.pdf`]), /CHEMIN_FIGE/);
    await rejects(q('update public.dossier_documents set file_path = $2 where id = $1', [pE, `${T}/${dT}/annexe-v2.pdf`]), /CHEMIN_FIGE/);
    const [fige] = await q(`update public.dossier_documents set file_name = 'annexe-1.pdf', size_bytes = 1, deleted_by = $2 where id = $1 returning size_bytes, deleted_by, file_path`, [pE, E]);
    assert.deepEqual(fige, { size_bytes: null, deleted_by: null, file_path: `${T}/${dT}/annexe.pdf` }, 'seuls le nom et la catégorie changent');
    await rejects(q('update public.dossier_documents set dossier_id = $2 where id = $1', [pE, dX]), /row-level security/);
    assert.equal((await q('delete from public.dossier_documents where id = $1 returning id', [pE])).length, 0, 'suppression définitive : titulaire seul');
    assert.equal((await q(`delete from storage.objects where name like $1 returning id`, [`${T}/%`])).length, 0);
    // Dossier : titre et réponses seulement.
    const [d] = await q(`update public.dossiers set title = 'Renommé par l’éditeur', status = 'archive', user_id = $2, deleted_at = now(), legal_review_requested = true where id = $1 returning title, status, user_id, deleted_at, legal_review_requested`, [dT, E]);
    assert.deepEqual(d, { title: 'Renommé par l’éditeur', status: 'transmis', user_id: T, deleted_at: null, legal_review_requested: false });
    assert.equal((await q('delete from public.dossiers where id = $1 returning id', [dT])).length, 0);
    await rejects(q(`insert into public.dossiers (user_id, typology, title, status) values ($1, 'autre', 'Créé par un membre', 'brouillon')`, [T]), /row-level security/);
    // Échéances, journal, corrections.
    const [dl] = await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Relance', current_date + 3) returning id`, [dT, T]);
    assert.equal((await q(`update public.dossier_deadlines set done = true where id = $1 returning id`, [dl.id])).length, 1);
    assert.equal((await q('delete from public.dossier_deadlines where id = $1 returning id', [dl.id])).length, 1);
    await rejects(q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Chez le tiers', current_date + 3)`, [dX, X]), /row-level security/);
    await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'document_renomme', 'Renommé par un collaborateur')`, [dT, T]);
    for (const type of ['dossier_cloture', 'dossier_rouvert']) {
      await rejects(q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, $3, 'x')`, [dT, T, type]), /row-level security/);
    }
    const [o] = await q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason, author_role) values ($1, $2, 'cle-editeur', '2026-10-01', 'date du courrier', 'titulaire') returning created_by, author_role`, [dT, T]);
    assert.deepEqual(o, { created_by: E, author_role: 'collaborateur' });
    await asUser(T);
    assert.equal((await q('select title from public.dossiers where id = $1', [dT]))[0].title, 'Renommé par l’éditeur');
    assert.equal((await q(`select id from public.dossier_events where dossier_id = $1 and label = 'Renommé par un collaborateur'`, [dT])).length, 1, 'le titulaire voit le journal du membre');
  });

  // ── Relecture de sécurité : constats 1 à 5 ────────────────────────────────
  await test('collaborateurs (constats 1 et 5) : aucune mise à jour ne change une ligne de compte ni de dossier — pièces, échéances, dossiers, dans les deux sens', async () => {
    const dEperso = await insertDossier(E, { title: 'Brouillon personnel de l’éditeur', status: 'brouillon' });
    const dT2 = await insertDossier(T, { title: 'Second dossier du titulaire', status: 'brouillon' });
    const pPerso = await addPiece(E, dEperso, 'faux.pdf');
    const [dlPerso] = await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Fausse échéance', current_date + 2) returning id`, [dEperso, E]);
    const place = async (table, id) => { await asSuperuser(); return (await q(`select user_id, dossier_id from public.${table} where id = $1`, [id]))[0]; };

    await asUser(E);
    // Sa propre ligne → compte du titulaire (USING « own », WITH CHECK « member ») : refusé.
    await rejects(q('update public.dossier_documents set user_id = $2, dossier_id = $3 where id = $1', [pPerso, T, dT]), /row-level security/);
    await rejects(q('update public.dossier_deadlines set user_id = $2, dossier_id = $3 where id = $1', [dlPerso.id, T, dT]), /row-level security/);
    // Ligne du titulaire → son propre compte (USING « member », WITH CHECK « own ») : refusé.
    await rejects(q('update public.dossier_documents set user_id = $2, dossier_id = $3 where id = $1', [pE, E, dEperso]), /row-level security/);
    await rejects(q('update public.dossier_deadlines set user_id = $2, dossier_id = $3 where id = $1', [dlT.id, E, dEperso]), /row-level security/);
    // D'un dossier du titulaire à un autre : refusé aussi.
    await rejects(q('update public.dossier_documents set dossier_id = $2 where id = $1', [pE, dT2]), /row-level security/);
    await rejects(q('update public.dossier_deadlines set dossier_id = $2 where id = $1', [dlT.id, dT2]), /row-level security/);
    // Le compte seul : valeur envoyée ignorée, la ligne ne bouge pas.
    for (const [table, id, cible] of [['dossier_documents', pPerso, T], ['dossier_documents', pE, E], ['dossier_deadlines', dlPerso.id, T], ['dossier_deadlines', dlT.id, E], ['dossiers', dEperso, T], ['dossiers', dT, E]]) {
      await asUser(E);
      await q(`update public.${table} set user_id = $2 where id = $1`, [id, cible]).catch(() => null);
      await asSuperuser();
      assert.notEqual((await q(`select user_id from public.${table} where id = $1`, [id]))[0].user_id, cible, `${table} : propriétaire inchangé`);
    }
    assert.deepEqual(await place('dossier_documents', pPerso), { user_id: E, dossier_id: dEperso });
    assert.deepEqual(await place('dossier_documents', pE), { user_id: T, dossier_id: dT });
    assert.deepEqual(await place('dossier_deadlines', dlPerso.id), { user_id: E, dossier_id: dEperso });
    assert.deepEqual(await place('dossier_deadlines', dlT.id), { user_id: T, dossier_id: dT });
    // Le titulaire non plus ne déplace ni ne cède une ligne ; il la modifie toujours.
    await asUser(T);
    await rejects(q('update public.dossier_documents set dossier_id = $2 where id = $1', [pT, dT2]), /row-level security/);
    await rejects(q('update public.dossier_deadlines set dossier_id = $2 where id = $1', [dlT.id, dT2]), /row-level security/);
    assert.equal((await q(`update public.dossier_documents set user_id = $2, file_name = 'contrat-signe.pdf' where id = $1 returning user_id`, [pT, E]))[0].user_id, T);
    assert.equal((await q(`update public.dossier_deadlines set user_id = $2, title = 'Audience reportée' where id = $1 returning user_id`, [dlT.id, E]))[0].user_id, T);
    // Inventaire : les seules tables qu'un membre met à jour sont celles-ci, chacune gardée.
    await asSuperuser();
    const tables = (await q(`select distinct tablename from pg_policies where cmd in ('UPDATE', 'ALL') and (coalesce(qual, '') || coalesce(with_check, '')) like '%account_access%' order by 1`)).map((r) => r.tablename);
    assert.deepEqual(tables, ['dossier_deadlines', 'dossier_documents', 'dossiers']);
    const gardes = (await q(`select tgname from pg_trigger where tgname in ('dossier_deadlines_owner_guard', 'dossier_documents_client_guard', 'dossiers_guard') and not tgisinternal order by 1`)).map((r) => r.tgname);
    assert.deepEqual(gardes, ['dossier_deadlines_owner_guard', 'dossier_documents_client_guard', 'dossiers_guard']);
    await q('delete from public.dossier_documents where id = $1', [pPerso]);
    await q('delete from public.dossier_deadlines where id = $1', [dlPerso.id]);
  });

  await test('collaborateurs (constat 2) : un membre ne touche jamais un livrable ni une ligne du moteur, et ne remplace le fichier d’aucune pièce', async () => {
    await asSuperuser();
    const livrable = `${T}/${dT}/deliverable-1-synthese.pdf`;
    const [approuve] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, generated_by, ai_revision, review_status) values ($1, $2, $3, 'synthese.pdf', 'deliverable', 'ai', 1, 'approved') returning id`, [dT, T, livrable]);
    const [ancien] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'note.pdf', 'deliverable') returning id`, [dT, T, `${T}/${dT}/deliverable-0-note.pdf`]);
    await asUser(E);
    assert.equal((await q('select id from public.dossier_documents where id in ($1, $2)', [approuve.id, ancien.id])).length, 2, 'le membre lit les livrables publiés');
    await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${T}/${dT}/faux.pdf`, E]);
    for (const id of [approuve.id, ancien.id]) {
      assert.equal((await q('update public.dossier_documents set file_path = $2 where id = $1 returning id', [id, `${T}/${dT}/faux.pdf`])).length, 0, 'substitution du fichier');
      assert.equal((await q(`update public.dossier_documents set file_name = 'faux.pdf', category = 'contrat' where id = $1 returning id`, [id])).length, 0, 'renommage');
      assert.equal((await q('delete from public.dossier_documents where id = $1 returning id', [id])).length, 0);
    }
    await asSuperuser();
    const rows = await q('select file_path, file_name, category from public.dossier_documents where id in ($1, $2) order by file_name', [approuve.id, ancien.id]);
    assert.deepEqual(rows, [
      { file_path: `${T}/${dT}/deliverable-0-note.pdf`, file_name: 'note.pdf', category: null },
      { file_path: livrable, file_name: 'synthese.pdf', category: null },
    ]);
    // Le titulaire, lui, peut toujours réimporter le fichier d'une de ses pièces.
    await asUser(T);
    assert.equal((await q('update public.dossier_documents set file_path = $2 where id = $1 returning id', [pT, `${T}/${dT}/contrat-v2.pdf`])).length, 1);
    await q('update public.dossier_documents set file_path = $2 where id = $1', [pT, `${T}/${dT}/contrat.pdf`]);
  });

  await test('collaborateurs (constat 3) : dossier ou pièce à la corbeille → plus rien pour le membre (lignes, analyses, fichiers), en lecture comme en écriture', async () => {
    const d3 = await insertDossier(T, { title: 'Dossier bientôt à la corbeille' });
    const p3 = await addPiece(T, d3, 'p3.pdf');
    const p3b = await addPiece(T, d3, 'p3b.pdf');
    await asUser(T);
    const [dl3] = await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Délai', current_date + 5) returning id`, [d3, T]);
    await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'document_renomme', 'Journal')`, [d3, T]);
    await q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason) values ($1, $2, 'cle-d3', '2026-09-22', 'cachet de la poste')`, [d3, T]);
    await asSuperuser();
    await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status, published_at) values ($1, $2, 1, '{"summary_short":"publiée"}', 'published', now())`, [d3, T]);
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, pages, data) values ($1, $2, $3, 'ok', 2, '{"summary":"x"}')`, [d3, T, p3]);
    await q(`insert into public.ai_jobs (dossier_id, user_id, kind, status, finished_at) values ($1, $2, 'extract', 'done', now())`, [d3, T]);
    await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $3), ('documents', $2, $3)`, [`${T}/${d3}/p3.pdf`, `${T}/${d3}/p3b.pdf`, T]);
    const voit = async (user) => {
      await asUser(user);
      const n = async (table) => (await q(`select id from public.${table} where dossier_id = $1`, [d3])).length;
      return {
        dossier: (await q('select id from public.dossiers where id = $1', [d3])).length,
        pieces: await n('dossier_documents'), echeances: await n('dossier_deadlines'), journal: await n('dossier_events'),
        analyses: await n('ai_analyses'), lectures: await n('ai_extractions'), travaux: await n('ai_jobs'), corrections: await n('ai_event_overrides'),
        fichiers: (await q(`select id from storage.objects where bucket_id = 'documents' and name like $1`, [`${T}/${d3}/%`])).length,
      };
    };
    const AUCUN = { dossier: 0, pieces: 0, echeances: 0, journal: 0, analyses: 0, lectures: 0, travaux: 0, corrections: 0, fichiers: 0 };
    const avant = await voit(L);
    assert.ok(Object.values(avant).every((n) => n > 0), `avant la corbeille, le lecteur voit tout : ${JSON.stringify(avant)}`);

    // Le titulaire met le dossier à la corbeille.
    await asUser(T);
    await q('update public.dossiers set deleted_at = now() where id = $1', [d3]);
    await asSuperuser();
    assert.notEqual((await q('select deleted_at from public.dossiers where id = $1', [d3]))[0].deleted_at, null);
    assert.deepEqual(await voit(L), AUCUN, 'lecteur');
    assert.deepEqual(await voit(E), AUCUN, 'éditeur');
    await asUser(E);
    assert.deepEqual([await access(E, T, true), (await q('select public.account_access_dossier($1, $2, false) as ok', [T, d3]))[0].ok, (await q('select public.account_access_dossier($1, $2, false) as ok', [T, dT]))[0].ok], [true, false, true]);
    assert.equal((await q(`update public.dossier_deadlines set title = 'Piraté' where id = $1 returning id`, [dl3.id])).length, 0);
    assert.equal((await q('delete from public.dossier_deadlines where id = $1 returning id', [dl3.id])).length, 0);
    assert.equal((await q(`update public.dossier_documents set file_name = 'piraté.pdf' where id = $1 returning id`, [p3])).length, 0);
    await rejects(q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'x', current_date + 1)`, [d3, T]), /row-level security/);
    await rejects(q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'document_renomme', 'x')`, [d3, T]), /row-level security/);
    await rejects(q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason) values ($1, $2, 'k', '2026-01-01', 'motif pirate')`, [d3, T]), /row-level security/);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [d3, T, `${T}/${d3}/x.pdf`]), /row-level security/);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${T}/${d3}/x.pdf`, E]), /row-level security/);
    // Le titulaire garde tout ; à la restauration, l'accès du membre revient.
    await asUser(T);
    assert.equal((await q('select id from public.dossier_documents where dossier_id = $1', [d3])).length, 2);
    await q('update public.dossiers set deleted_at = null where id = $1', [d3]);
    assert.ok(Object.values(await voit(L)).every((n) => n > 0), 'dossier restauré');

    // Une pièce à la corbeille : ligne, lecture et fichier disparaissent pour le membre.
    await asUser(T);
    await q('update public.dossier_documents set deleted_at = now(), deleted_by = $2 where id = $1', [p3, T]);
    const apres = await voit(L);
    assert.deepEqual([apres.pieces, apres.lectures, apres.fichiers], [1, 0, 1], 'reste la pièce p3b et son fichier');
    await asUser(L);
    assert.deepEqual((await q(`select name from storage.objects where name like $1`, [`${T}/${d3}/%`])).map((r) => r.name), [`${T}/${d3}/p3b.pdf`]);
    // L'éditeur ne restaure pas, ne met pas à la corbeille, ne renomme pas une pièce en corbeille.
    await asUser(E);
    assert.equal((await q('update public.dossier_documents set deleted_at = null, deleted_by = null where id = $1 returning id', [p3])).length, 0);
    assert.equal((await q(`update public.dossier_documents set file_name = 'x.pdf' where id = $1 returning id`, [p3])).length, 0);
    await rejects(q('update public.dossier_documents set deleted_at = now(), deleted_by = $2 where id = $1', [p3b, E]), /CORBEILLE_RESERVEE/);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, deleted_at) values ($1, $2, $3, 'x.pdf', 'piece', now())`, [d3, T, `${T}/${d3}/x.pdf`]), /row-level security/);
    // Fichier d'un livrable en attente de publication : invisible ; publié : visible.
    await asSuperuser();
    const attente = `${T}/${d3}/deliverable-2-attente.pdf`;
    const [liv] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, generated_by, ai_revision, review_status) values ($1, $2, $3, 'attente.pdf', 'deliverable', 'ai', 2, 'pending') returning id`, [d3, T, attente]);
    await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, null)`, [attente]);
    await asUser(L);
    assert.equal((await q('select id from storage.objects where name = $1', [attente])).length, 0);
    await asSuperuser();
    await q(`update public.dossier_documents set review_status = 'approved' where id = $1`, [liv.id]);
    await asUser(L);
    assert.equal((await q('select id from storage.objects where name = $1', [attente])).length, 1);
    // Chemins hors « <titulaire>/<dossier>/<fichier> » : jamais ouverts.
    for (const name of [`${T}/racine.pdf`, `${T}/pas-un-dossier/x.pdf`, `${T}/${dX}/x.pdf`, `${T}/${d3}/`, `${T}/${d3}`]) {
      assert.equal((await q('select public.account_access_path($1, false) as ok', [name]))[0].ok, false, name);
    }
    await asUser(T);
    await q('update public.dossier_documents set deleted_at = null, deleted_by = null where id = $1', [p3]);
  });

  await test('collaborateurs (constat 4) : journal limité aux actions réelles d’un membre, auteur réel enregistré, correction marquée « collaborateur »', async () => {
    await asUser(E);
    const ecrire = (type, label = 'x') => q(`insert into public.dossier_events (dossier_id, user_id, type, label, actor_id) values ($1, $2, $3, $4, $5) returning actor_id`, [dT, T, type, label, X]);
    for (const type of ['ia_activee', 'ia_desactivee', 'livrables_generes', 'dossier_transmis', 'document_corbeille', 'document_restaure', 'document_supprime', 'document_reimporte', 'dossier_cloture', 'dossier_rouvert', 'type_invente']) {
      await rejects(ecrire(type), /row-level security/);
    }
    for (const type of ['dossier_renomme', 'document_ajoute', 'document_renomme', 'document_reclasse', 'echeance_creee', 'echeance_modifiee', 'echeance_terminee', 'echeance_supprimee', 'telechargement_groupe']) {
      assert.equal((await ecrire(type, `Action ${type}`))[0].actor_id, E, type);
    }
    await rejects(ecrire('document_renomme', 'x'.repeat(501)), /row-level security/);
    // Le titulaire sait qui a écrit ; ses propres lignes portent son compte, celles du serveur aucun.
    await asUser(T);
    assert.equal((await q(`insert into public.dossier_events (dossier_id, user_id, type, label, actor_id) values ($1, $2, 'ia_activee', 'Titulaire', $3) returning actor_id`, [dT, T, E]))[0].actor_id, T);
    assert.equal((await q(`select count(*)::int as n from public.dossier_events where dossier_id = $1 and actor_id = $2`, [dT, E]))[0].n >= 9, true);
    const [mienne] = await q(`insert into public.ai_event_overrides (dossier_id, user_id, event_key, retained_date, reason, author_role) values ($1, $2, 'cle-titulaire-2', '2026-10-02', 'date du courrier', 'collaborateur') returning author_role, created_by`, [dT, T]);
    assert.deepEqual(mienne, { author_role: 'titulaire', created_by: T });
    assert.deepEqual((await q(`select author_role, created_by from public.ai_event_overrides where dossier_id = $1 and event_key = 'cle-editeur'`, [dT])), [{ author_role: 'collaborateur', created_by: E }]);
    await asSuperuser();
    assert.equal((await q(`insert into public.dossier_events (dossier_id, user_id, type, label, actor_id) values ($1, $2, 'livrables_generes', 'Serveur', $3) returning actor_id`, [dT, T, E]))[0].actor_id, null);
    assert.equal((await q(`select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.ai_event_overrides'::regclass and conname = 'ai_event_overrides_author_role_check'`))[0].def.includes('collaborateur'), true);
  });

  await test('collaborateurs (relecture adverse) : chemin de fichier de forme sûre exigé, pour le membre comme pour le titulaire', async () => {
    const piece = (path) => q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.txt', 'piece') returning id`, [dT, T, path]);
    const hostiles = (base) => [
      `${base}/../../../../../../rest/v1/profiles?select=*`, `${base}/../../${X}/${dX}/secret.pdf`, `${base}/..`, `${base}/./x.pdf`,
      `${base}/%2e%2e/%2e%2e/x.pdf`, `${base}/x.pdf?download=1`, `${base}/x.pdf#y`, `${base}/a\\b.pdf`, `${base}//x.pdf`, `${base}/a b.pdf`,
      `${base}/.\t./x.pdf`, `${base}/x.pdf\n`, `${base}/`,
    ];
    await asUser(E);
    for (const path of hostiles(`${T}/${dT}`)) await rejects(piece(path), /CHEMIN_INVALIDE/);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${T}/${dT}/../${dT}/x.pdf`, E]), /row-level security/);
    // Pas de sous-dossier sous le dossier du titulaire (fichier comme ligne).
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${T}/${dT}/sous/dossier/x.pdf`, E]), /row-level security/);
    await rejects(piece(`${T}/${dT}/sous/dossier/x.pdf`), /CHEMIN_HORS_ESPACE/);
    await asUser(T);
    for (const path of [...hostiles(`${T}/${dT}`), `${T}/../../../../../rest/v1/subscriptions?select=*`, T, `/${T}/x.pdf`]) await rejects(piece(path), /CHEMIN_INVALIDE/);
    await rejects(q('update public.dossier_documents set file_path = $2 where id = $1', [pT, `${T}/../../../../../rest/v1/subscriptions?select=*`]), /CHEMIN_INVALIDE/);
    await rejects(q('update public.dossier_documents set file_path = $2 where id = $1', [pT, `${T}/${dT}/../../${X}/${dX}/secret.pdf`]), /CHEMIN_INVALIDE/);
    // Aucun travail de lecture n'a été créé pour un chemin refusé ; un chemin produit par le site passe.
    const [ok] = await piece(`${T}/${dT}/1764412345678-Contrat_de_bail.v2-final.pdf`);
    await asSuperuser();
    assert.equal((await q(`select count(*)::int as n from public.dossier_documents where file_path ~ '(^|/)[.][.]?(/|$)|[?#%\\\\]'`))[0].n, 0);
    await q('delete from public.dossier_documents where id = $1', [ok.id]);
  });

  await test('collaborateurs (relecture adverse) : un membre ne référence ni ne remplace un fichier déjà rattaché à une ligne ; identifiants en minuscules ; dates imposées', async () => {
    const clone = () => q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'copie.pdf', 'piece')`, [dT, T, `${T}/${dT}/contrat.pdf`]);
    const depot = (name) => q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2) returning id`, [name, E]);
    await asUser(E);
    await rejects(clone(), /CHEMIN_DEJA_UTILISE/);
    // Pièce du titulaire à la corbeille : son fichier ne redevient pas lisible par une ligne « copie ».
    await asUser(T);
    await q('update public.dossier_documents set deleted_at = now() where id = $1', [pT]);
    await asUser(E);
    assert.equal((await q('select id from public.dossier_documents where id = $1', [pT])).length, 0);
    await rejects(clone(), /CHEMIN_DEJA_UTILISE/);
    await asUser(T);
    await q('update public.dossier_documents set deleted_at = null, deleted_by = null where id = $1', [pT]);
    // Ligne du titulaire dont l'objet manque (« à réimporter »), livrable approuvé : le membre n'y dépose pas son fichier.
    await asSuperuser();
    const [manquant] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'manquant.pdf', 'piece') returning id`, [dT, T, `${T}/${dT}/manquant.pdf`]);
    await asUser(E);
    await rejects(depot(`${T}/${dT}/manquant.pdf`), /row-level security/);
    await rejects(depot(`${T}/${dT}/deliverable-1-synthese.pdf`), /row-level security/);
    assert.equal((await q('select public.account_access_path($1, false) as ok', [`${T}/${dT}/manquant.pdf`]))[0].ok, true, 'la lecture garde sa règle');
    // Identifiant du titulaire en majuscules : fichier hors de tout espace visible → refusé.
    await rejects(depot(`${T.toUpperCase()}/${dT}/cache.bin`), /row-level security/);
    await rejects(depot(`${T}/${dT.toUpperCase()}/cache.bin`), /row-level security/);
    // Le dépôt normal (objet, puis ligne, chemin neuf) reste accepté ; date, auteur de corbeille et taille imposés.
    const [objet] = await depot(`${T}/${dT}/1764412345679-neuf.pdf`);
    const [neuf] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind, deleted_by, created_at, size_bytes) values ($1, $2, $3, 'neuf.pdf', 'piece', $4, '2001-01-01', -5) returning id, deleted_by, size_bytes, created_at > now() - interval '1 minute' as recent`, [dT, T, `${T}/${dT}/1764412345679-neuf.pdf`, X]);
    assert.deepEqual([neuf.deleted_by, neuf.size_bytes, neuf.recent], [null, null, true]);
    const [ligne] = await q(`insert into public.dossier_events (dossier_id, user_id, type, label, created_at, actor_id) values ($1, $2, 'document_ajoute', 'antidaté', '2001-01-01', $2) returning id, actor_id, created_at > now() - interval '1 minute' as recent`, [dT, T]);
    assert.deepEqual([ligne.actor_id, ligne.recent], [E, true]);
    await asUser(T);
    assert.equal((await q(`insert into public.dossier_events (dossier_id, user_id, type, label, created_at) values ($1, $2, 'document_renomme', 'antidaté', '2001-01-01') returning created_at > now() - interval '1 minute' as recent`, [dT, T]))[0].recent, true);
    // Le serveur, lui, date librement (reprises, imports).
    await asSuperuser();
    assert.equal((await q(`insert into public.dossier_events (dossier_id, user_id, type, label, created_at) values ($1, $2, 'livrables_generes', 'Serveur daté', '2001-01-01') returning created_at < now() - interval '1 year' as ancien`, [dT, T]))[0].ancien, true);
    await q('delete from public.dossier_documents where id in ($1, $2)', [manquant.id, neuf.id]);
    await q('delete from storage.objects where id = $1', [objet.id]);
  });

  await test('collaborateurs : un tiers ne voit rien et n’écrit rien ; le titulaire ne voit pas les données de ses membres', async () => {
    assert.deepEqual(await vue(X), { dossiers: 1, pieces: 1, echeances: 0, journal: 0, analyses: 0, lectures: 0, travaux: 0, corrections: 0, fichiers: 1 }, 'le tiers ne voit que les siennes');
    assert.deepEqual([await access(X, T), await access(X, T, true)], [false, false]);
    await asUser(X);
    assert.equal((await q('select id from public.dossiers where user_id = $1', [T])).length, 0);
    assert.equal((await q('select id from public.account_members')).length, 0);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [dT, T, `${T}/${dT}/x.pdf`]), /CHEMIN_HORS_ESPACE|row-level security/);
    // L'accès ne vaut que dans un sens : le titulaire n'entre pas dans le compte de son éditeur.
    const dE = await insertDossier(E, { title: 'Dossier personnel de l’éditeur' });
    await asUser(T);
    assert.equal((await q('select id from public.dossiers where id = $1', [dE])).length, 0);
    assert.equal(await access(T, E), false);
    await asUser(L);
    assert.equal((await q('select id from public.dossiers where id = $1', [dE])).length, 0, 'ni les autres membres');
  });

  await test('collaborateurs : un membre n’invite pas, ne révoque pas, ne lit ni l’abonnement ni les autres membres, n’accepte pas l’analyse à la place du titulaire', async () => {
    await asUser(E);
    await rejects(q(`select public.invite_account_member('ami@collab.fr', 'editeur')`), /SUBSCRIPTION_REQUIRED/);
    await rejects(q('select public.revoke_account_member($1)', [invL]), /MEMBRE_INTROUVABLE/);
    assert.equal((await q('select * from public.list_account_members()')).length, 0);
    assert.deepEqual((await q('select id from public.account_members')).map((r) => r.id), [invE], 'sa ligne, pas celle du lecteur');
    assert.equal((await q('select id from public.subscriptions where user_id = $1', [T])).length, 0);
    assert.equal((await q('select id from public.profiles where id = $1', [T])).length, 0);
    assert.equal((await q('select id from public.dossier_submissions where user_id = $1', [T])).length, 0);
    assert.deepEqual((await q('select * from public.my_account_seats()'))[0], { seats: 0, used: 0, active: 0, subscription_active: false });
    await rejects(q('select public.enable_ai_processing($1, $2)', [dT, 'ia-2026-10']), /FORBIDDEN/);
    await q(`select public.accept_ai_account('ia-2026-11')`);
    await asSuperuser();
    assert.deepEqual((await q('select user_id from public.ai_account_settings where user_id in ($1, $2)', [T, E])).map((r) => r.user_id), [E], 'acceptation enregistrée pour le membre seul');
    assert.equal((await q('select dossier_id from public.dossier_ai_settings where dossier_id = $1', [dT])).length, 0);
    assert.equal((await q(`select id from public.account_members where owner_id = $1 and email = 'ami@collab.fr'`, [T])).length, 0);
    // Même abonné lui-même, un membre n'invite que dans SON compte.
    await subscribe(E, 'entrepreneur');
    const own = await invite(E, 'ami@collab.fr', 'lecteur');
    await asSuperuser();
    assert.equal((await q('select owner_id from public.account_members where id = $1', [own]))[0].owner_id, E);
    await asUser(E);
    await q('select public.revoke_account_member($1)', [own]);
    await asSuperuser();
    await q('delete from public.subscriptions where user_id = $1', [E]);
    // Le titulaire, lui, voit ses deux collaborateurs.
    await asUser(T);
    const liste = await q('select email, role, status, member_name from public.list_account_members()');
    assert.deepEqual(liste, [
      { email: 'editeur@collab.fr', role: 'editeur', status: 'actif', member_name: 'Emile Blanc' },
      { email: 'lecteur@collab.fr', role: 'lecteur', status: 'actif', member_name: null },
    ]);
    assert.deepEqual((await q('select seats, used, active from public.my_account_seats()'))[0], { seats: 4, used: 2, active: 2 });
  });

  await test('collaborateurs : plafond de sièges — invitation refusée au-delà, siège libéré par la révocation, acceptation refusée si l’offre a baissé', async () => {
    const P = await newUser('petit@collab.fr');
    await newUser('un@collab.fr');
    const DEUX = await newUser('deux@collab.fr');
    await subscribe(P, 'essentiel');
    await asUser(P);
    await rejects(q(`select public.invite_account_member('un@collab.fr', 'lecteur')`), /OFFRE_SANS_COLLABORATEUR/);
    await subscribe(P, 'entrepreneur');
    const un = await invite(P, 'un@collab.fr');
    await rejects(q(`select public.invite_account_member('deux@collab.fr', 'lecteur')`), /SIEGES_EPUISES/);
    await q('select public.revoke_account_member($1)', [un]);
    const deux = await invite(P, 'deux@collab.fr');
    // L'offre baisse avant l'acceptation : refus, l'invitation reste en attente.
    await subscribe(P, 'essentiel');
    await asUser(DEUX);
    await rejects(q('select public.accept_account_invitation($1)', [deux]), /SIEGES_EPUISES/);
    await rejects(q('select public.accept_account_invitation()'), /INVITATION_INTROUVABLE/);
    await subscribe(P, 'entrepreneur');
    assert.equal(await accept(DEUX, deux), 1);
    assert.equal(await access(DEUX, P), true);
    // Offre illimitée : pas de plafond.
    await subscribe(P, 'business-pme-premium');
    for (const i of [1, 2, 3]) await invite(P, `illimite${i}@collab.fr`);
    await asUser(P);
    assert.deepEqual((await q('select seats, used, active from public.my_account_seats()'))[0], { seats: null, used: 4, active: 1 });
  });

  await test('collaborateurs : plus de membres actifs que de sièges → accès suspendu pour tous, rétabli dès que le titulaire en retire', async () => {
    await subscribe(T, 'entrepreneur');
    assert.deepEqual([await access(E, T), await access(L, T)], [false, false]);
    assert.deepEqual(await vue(L), RIEN);
    await asUser(E);
    assert.equal((await q('select acces from public.my_account_memberships()'))[0].acces, false);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [dT, T, `${T}/${dT}/x.pdf`]), /CHEMIN_HORS_ESPACE|row-level security/);
    // Dérogation par compte : 2 sièges suffisent.
    await asSuperuser();
    await q(`insert into public.entitlement_overrides (user_id, mode, dossier_limit, reason, member_seats) values ($1, 'bonus', 0, 'sièges offerts', 2)`, [T]);
    assert.deepEqual([await access(E, T, true), await access(L, T)], [true, true]);
    await asSuperuser();
    await q('delete from public.entitlement_overrides where user_id = $1', [T]);
    assert.equal(await access(E, T), false);
    await subscribe(T, 'business-pme-20');
    assert.deepEqual([await access(E, T, true), await access(L, T)], [true, true]);
  });

  await test('collaborateurs : titulaire sans abonnement actif ou suspendu → les membres perdent l’accès ; il revient avec l’abonnement', async () => {
    for (const status of ['past_due', 'canceled', 'unpaid']) {
      await subscribe(T, 'business-pme-20', { status });
      assert.deepEqual([await access(E, T), await access(L, T)], [false, false], status);
      assert.deepEqual(await vue(E), RIEN, status);
    }
    await asUser(E);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${T}/${dT}/apres.pdf`, E]), /row-level security/);
    assert.equal((await q(`update public.dossiers set title = 'Sans abonnement' where id = $1 returning id`, [dT])).length, 0);
    await subscribe(T, 'business-pme-20');
    assert.equal(await access(E, T, true), true);
    // Titulaire suspendu par l'administration : même effet.
    await asSuperuser();
    await q(`update public.profiles set suspended_at = now(), suspension_reason = 'test' where id = $1`, [T]);
    assert.equal(await access(E, T), false);
    await asSuperuser();
    await q(`update public.profiles set suspended_at = null, suspension_reason = null where id = $1`, [T]);
    // Membre suspendu : lui seul perd l'accès.
    await q(`update public.profiles set suspended_at = now(), suspension_reason = 'test' where id = $1`, [L]);
    assert.deepEqual([await access(L, T), await access(E, T)], [false, true]);
    await asSuperuser();
    await q(`update public.profiles set suspended_at = null, suspension_reason = null where id = $1`, [L]);
    assert.equal(await access(L, T), true);
  });

  await test('collaborateurs : révoqué ou parti, le membre perd tout immédiatement ; tout est journalisé', async () => {
    await asUser(X);
    await rejects(q('select public.revoke_account_member($1)', [invL]), /MEMBRE_INTROUVABLE/);
    await asUser(T);
    await q('select public.revoke_account_member($1)', [invL]);
    await rejects(q('select public.revoke_account_member($1)', [invL]), /MEMBRE_INTROUVABLE/);
    assert.deepEqual(await vue(L), RIEN);
    assert.deepEqual([await access(L, T), await access(E, T, true)], [false, true]);
    await asUser(L);
    assert.equal((await q('select * from public.my_account_memberships()')).length, 0);
    await rejects(q('select public.accept_account_invitation()'), /INVITATION_INTROUVABLE/);
    await rejects(q('select public.leave_account($1)', [T]), /MEMBRE_INTROUVABLE/);
    // Départ volontaire de l'éditeur.
    await asUser(E);
    assert.equal((await q('select public.leave_account($1) as n', [T]))[0].n, 1);
    assert.deepEqual(await vue(E), RIEN);
    await asUser(E);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [dT, T, `${T}/${dT}/x.pdf`]), /CHEMIN_HORS_ESPACE|row-level security/);
    // Une invitation en attente se refuse par la même fonction ; le titulaire peut réinviter.
    await invite(T, 'lecteur@collab.fr', 'editeur');
    await asUser(L);
    assert.equal((await q('select public.leave_account() as n'))[0].n, 1);
    const encore = await invite(T, 'lecteur@collab.fr', 'lecteur');
    assert.equal(await accept(L, encore), 1);
    assert.deepEqual([await access(L, T), await access(L, T, true)], [true, false]);
    // Les pièces déposées par l'ancien éditeur restent au titulaire.
    await asUser(T);
    assert.equal((await q('select id from public.dossier_documents where id = $1', [pE])).length, 1);
    await asSuperuser();
    const actions = (await q(`select action, count(*)::int as n from public.audit_logs where resource_type = 'account_member' and (actor_id in ($1, $2, $3)) group by action order by action`, [T, E, L]));
    assert.deepEqual(Object.fromEntries(actions.map((a) => [a.action, a.n > 0])), { membre_accepte: true, membre_invite: true, membre_parti: true, membre_revoque: true });
    assert.equal((await q(`select id from public.audit_logs where resource_type = 'account_member' and metadata::text like '%@%'`)).length, 0, 'aucune adresse dans le journal');
  });

  // ── Relecture de sécurité : fonctions d'invitation, en adversaire ──────────
  const CHEF = await newUser('chef+pro@collab.fr', { meta: { company_name: 'Banque de France (officiel)' } });
  await subscribe(CHEF, 'business-pme-pro');
  const dChef = await insertDossier(CHEF, { title: 'Dossier du chef' });

  await test('collaborateurs (invitation) : sa propre adresse refusée quelle que soit la casse ou l’alias « +suffixe »', async () => {
    await asUser(CHEF);
    for (const adresse of ['chef+pro@collab.fr', 'CHEF+Pro@Collab.FR', 'chef@collab.fr', 'chef+autre@collab.fr', ' Chef+Encore@collab.fr ']) {
      await rejects(q('select public.invite_account_member($1, $2)', [adresse, 'editeur']), /AUTO_INVITATION/);
    }
    await asUser(T);
    await rejects(q(`select public.invite_account_member('titulaire+alias@collab.fr', 'editeur')`), /AUTO_INVITATION/);
    // Une autre personne du même domaine reste invitable ; l'invité lit d'abord l'ADRESSE du titulaire.
    const inv = await invite(CHEF, 'chef.adjoint@collab.fr');
    const ADJOINT = await newUser('chef.adjoint@collab.fr');
    await asUser(ADJOINT);
    assert.deepEqual(await q('select id, owner_email, owner_name from public.my_account_memberships()'), [{ id: inv, owner_email: 'chef+pro@collab.fr', owner_name: 'Banque de France (officiel)' }]);
    await asSuperuser();
    assert.equal((await q('select count(*)::int as n from public.account_members where owner_id = $1', [CHEF]))[0].n, 1);
  });

  await test('collaborateurs (acceptation) : adresse changée après l’invitation → refus ; le titulaire qui prend l’adresse invitée ne rejoint pas son propre compte', async () => {
    const inv = await invite(CHEF, 'nomade@collab.fr', 'editeur');
    const NOMADE = await newUser('nomade@collab.fr');
    await asSuperuser();
    await q(`update auth.users set email = 'nomade-ailleurs@collab.fr' where id = $1`, [NOMADE]);
    await asUser(NOMADE);
    assert.equal((await q('select * from public.my_account_memberships()')).length, 0);
    await rejects(q('select public.accept_account_invitation($1)', [inv]), /INVITATION_INTROUVABLE/);
    assert.equal(await access(NOMADE, CHEF), false);
    // Adresse reprise mais pas encore confirmée : toujours refusé.
    await asSuperuser();
    await q(`update auth.users set email = 'nomade@collab.fr', email_confirmed_at = null where id = $1`, [NOMADE]);
    await asUser(NOMADE);
    await rejects(q('select public.accept_account_invitation($1)', [inv]), /EMAIL_NOT_VERIFIED/);
    await asSuperuser();
    await q(`update auth.users set email_confirmed_at = now() where id = $1`, [NOMADE]);
    assert.equal(await accept(NOMADE, inv), 1);
    // Membre actif : l'adhésion suit le compte, pas l'adresse (changer d'adresse ne retire ni n'ajoute rien).
    await asSuperuser();
    await q(`update auth.users set email = 'nomade-2@collab.fr' where id = $1`, [NOMADE]);
    assert.equal(await access(NOMADE, CHEF, true), true);
    // Le titulaire invite une adresse, puis la prend pour lui-même.
    const futur = await invite(CHEF, 'futur@collab.fr', 'editeur');
    await asSuperuser();
    await q(`update auth.users set email = 'futur@collab.fr' where id = $1`, [CHEF]);
    await asUser(CHEF);
    await rejects(q('select public.accept_account_invitation($1)', [futur]), /AUTO_INVITATION/);
    assert.equal(await access(CHEF, CHEF, true), false, 'jamais membre de soi-même');
    await asSuperuser();
    await q(`update auth.users set email = 'chef+pro@collab.fr' where id = $1`, [CHEF]);
    await asUser(CHEF);
    await q('select public.revoke_account_member($1)', [futur]);
  });

  await test('collaborateurs (membre suspendu) : il n’accepte pas d’invitation et perd lecture et écriture tant que la suspension dure', async () => {
    const inv = await invite(CHEF, 'suspendu@collab.fr', 'editeur');
    const S = await newUser('suspendu@collab.fr');
    const suspendre = async (oui) => { await asSuperuser(); await q(`update public.profiles set suspended_at = ${oui ? 'now()' : 'null'}, suspension_reason = ${oui ? `'test'` : 'null'} where id = $1`, [S]); };
    await suspendre(true);
    await asUser(S);
    await rejects(q('select public.accept_account_invitation($1)', [inv]), /COMPTE_SUSPENDU/);
    await suspendre(false);
    assert.equal(await accept(S, inv), 1);
    assert.deepEqual([await access(S, CHEF, true), (await q('select id from public.dossiers where id = $1', [dChef])).length], [true, 1]);
    await suspendre(true);
    assert.deepEqual([await access(S, CHEF), await access(S, CHEF, true)], [false, false]);
    await asUser(S);
    assert.equal((await q('select id from public.dossiers where id = $1', [dChef])).length, 0);
    assert.equal((await q(`update public.dossiers set title = 'Suspendu' where id = $1 returning id`, [dChef])).length, 0);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 's.pdf', 'piece')`, [dChef, CHEF, `${CHEF}/${dChef}/s.pdf`]), /CHEMIN_HORS_ESPACE|row-level security/);
    await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${CHEF}/${dChef}/s.pdf`, S]), /row-level security/);
    assert.equal((await q('select acces from public.my_account_memberships()'))[0].acces, false);
    await suspendre(false);
    assert.equal(await access(S, CHEF, true), true);
  });

  await test('collaborateurs (boucle) : A membre de B et B membre de A — aucun droit transitif pour un membre de A sur le compte de B', async () => {
    const A2 = await newUser('boucle-a@collab.fr');
    const B2 = await newUser('boucle-b@collab.fr');
    const C2 = await newUser('boucle-c@collab.fr');
    await subscribe(A2, 'business-pme-20');
    await subscribe(B2, 'business-pme-20');
    const dA2 = await insertDossier(A2, { title: 'Dossier de A' });
    const dB2 = await insertDossier(B2, { title: 'Dossier de B' });
    const dC2 = await insertDossier(C2, { title: 'Brouillon de C', status: 'brouillon' });
    await accept(A2, await invite(B2, 'boucle-a@collab.fr', 'editeur'));
    await accept(B2, await invite(A2, 'boucle-b@collab.fr', 'editeur'));
    await accept(C2, await invite(A2, 'boucle-c@collab.fr', 'editeur'));
    const dossiers = async (user) => { await asUser(user); return (await q('select id from public.dossiers where id in ($1, $2, $3)', [dA2, dB2, dC2])).map((r) => r.id).sort(); };
    assert.deepEqual(await dossiers(A2), [dA2, dB2].sort(), 'A : le sien et celui de B');
    assert.deepEqual(await dossiers(B2), [dA2, dB2].sort(), 'B : le sien et celui de A');
    assert.deepEqual(await dossiers(C2), [dA2, dC2].sort(), 'C : le sien et celui de A — pas celui de B');
    assert.deepEqual([await access(C2, A2, true), await access(C2, B2), await access(C2, B2, true), await access(A2, C2), await access(B2, C2)], [true, false, false, false, false]);
    await asUser(C2);
    // Désigner le dossier de B sous le compte de A (ou l'inverse) n'ouvre rien.
    for (const [owner, dossier] of [[A2, dB2], [B2, dB2], [B2, dA2]]) {
      assert.equal((await q('select public.account_access_dossier($1, $2, false) as ok', [owner, dossier]))[0].ok, false);
      assert.equal((await q('select public.account_access_path($1, false) as ok', [`${owner}/${dossier}/x.pdf`]))[0].ok, false);
      await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [dossier, owner, `${owner}/${dossier}/x.pdf`]), /CHEMIN_HORS_ESPACE|row-level security/);
      await rejects(q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'x', current_date + 1)`, [dossier, owner]), /row-level security/);
      await rejects(q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${owner}/${dossier}/x.pdf`, C2]), /row-level security/);
    }
    assert.equal((await q(`update public.dossiers set title = 'Transitif' where id = $1 returning id`, [dB2])).length, 0);
    // C ne peut pas non plus faire passer une ligne de A chez B.
    const [dlA] = await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Échéance de A', current_date + 4) returning id`, [dA2, A2]);
    await rejects(q('update public.dossier_deadlines set user_id = $2, dossier_id = $3 where id = $1', [dlA.id, B2, dB2]), /row-level security/);
    await asSuperuser();
    assert.deepEqual((await q('select user_id, dossier_id from public.dossier_deadlines where id = $1', [dlA.id]))[0], { user_id: A2, dossier_id: dA2 });
  });

  await test('collaborateurs (compte supprimé) : titulaire supprimé → adhésions effacées, plus aucun accès ; membre supprimé → siège libéré, ses dépôts restent au titulaire', async () => {
    const O = await newUser('ephemere@collab.fr');
    const M = await newUser('survivant@collab.fr');
    const M2 = await newUser('partant@collab.fr');
    await subscribe(O, 'business-pme-20');
    const dO = await insertDossier(O, { title: 'Dossier éphémère' });
    await accept(M, await invite(O, 'survivant@collab.fr', 'editeur'));
    await accept(M2, await invite(O, 'partant@collab.fr', 'editeur'));
    await asUser(M2);
    const [piece] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'legs.pdf', 'piece') returning id`, [dO, O, `${O}/${dO}/legs.pdf`]);
    const [ligne] = await q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'document_ajoute', 'Dépôt') returning id`, [dO, O]);
    // Le membre disparaît : son siège se libère, sa pièce et sa ligne de journal restent, sans auteur.
    await asSuperuser();
    await q('delete from auth.users where id = $1', [M2]);
    assert.equal((await q('select count(*)::int as n from public.account_members where owner_id = $1', [O]))[0].n, 1);
    assert.deepEqual((await q('select user_id, added_by from public.dossier_documents where id = $1', [piece.id]))[0], { user_id: O, added_by: null });
    assert.equal((await q('select actor_id from public.dossier_events where id = $1', [ligne.id]))[0].actor_id, null);
    await asUser(O);
    assert.deepEqual((await q('select seats, used, active from public.my_account_seats()'))[0], { seats: 4, used: 1, active: 1 });
    assert.deepEqual((await q('select email from public.list_account_members()')).map((r) => r.email), ['survivant@collab.fr']);
    // Le titulaire disparaît : plus d'adhésion, plus d'accès, aucune erreur pour l'ancien membre.
    assert.equal(await access(M, O, true), true);
    await asSuperuser();
    await q('delete from auth.users where id = $1', [O]);
    assert.equal((await q('select count(*)::int as n from public.account_members where owner_id = $1 or member_id = $2', [O, M2]))[0].n, 0);
    assert.equal(await access(M, O), false);
    await asUser(M);
    assert.equal((await q('select * from public.my_account_memberships()')).length, 0);
    assert.equal((await q('select id from public.dossiers where id = $1', [dO])).length, 0);
    assert.equal((await q('select public.account_access_path($1, false) as ok', [`${O}/${dO}/legs.pdf`]))[0].ok, false);
    await rejects(q('select public.leave_account($1)', [O]), /MEMBRE_INTROUVABLE/);
  });

  await test('collaborateurs : retour arrière propre (accès retirés, garde d’origine, titulaire intact), puis réinstallation rejouable', async () => {
    assert.equal(await access(L, T), true);
    await asSuperuser();
    await q(`update public.plan_entitlements set member_seats = 9 where plan_id = 'entrepreneur'`);
    assert.ok((await q(`select count(*)::int as n from public.ai_event_overrides where author_role = 'collaborateur'`))[0].n > 0);
    await db.exec(RETOUR);
    const etat = async () => (await q(`select to_regclass('public.account_members') as membres,
        to_regprocedure('public.account_access(uuid, boolean)') as acces,
        to_regprocedure('public.account_access_dossier(uuid, uuid, boolean)') as acces_dossier,
        to_regprocedure('public.dossier_deadlines_owner_guard()') as garde_echeance,
        to_regprocedure('public.dossier_events_stamp_actor()') as auteur_journal,
        to_regclass('public.dossier_documents_file_path_idx') as index_chemin,
        (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.ai_event_overrides'::regclass and conname = 'ai_event_overrides_author_role_check') as roles,
        pg_get_functiondef('public.ai_overrides_stamp()'::regprocedure) as tampon,
        (select count(*)::int from public.ai_event_overrides where author_role = 'collaborateur') as corrections_membre,
        to_regprocedure('public.invite_account_member(text, text)') as inviter,
        to_regprocedure('public.dossiers_member_guard()') as garde_dossier,
        (select count(*)::int from pg_policies where policyname like '%\\_member') as regles,
        (select count(*)::int from pg_trigger where tgname in ('dossiers_a_member_guard', 'dossier_deadlines_owner_guard', 'dossier_events_stamp_actor')) as declencheurs,
        (select count(*)::int from information_schema.columns where table_schema = 'public' and (table_name, column_name) in (('plan_entitlements', 'member_seats'), ('entitlement_overrides', 'member_seats'), ('dossier_documents', 'added_by'), ('dossier_events', 'actor_id'))) as colonnes,
        pg_get_functiondef('public.dossier_documents_client_guard()'::regprocedure) as garde`))[0];
    const r = await etat();
    assert.deepEqual([r.membres, r.acces, r.inviter, r.garde_dossier, r.regles, r.declencheurs, r.colonnes], [null, null, null, null, 0, 0, 0]);
    assert.deepEqual([r.acces_dossier, r.garde_echeance, r.auteur_journal, r.index_chemin, r.corrections_membre], [null, null, null, null, 0]);
    assert.ok(!r.roles.includes('collaborateur') && !r.tampon.includes('collaborateur'), 'corrections : deux auteurs possibles, comme en 20261023120000');
    assert.ok(!r.garde.includes('account_access') && r.garde.includes('CHEMIN_HORS_ESPACE'), 'garde des pièces : corps de 20261130160000');
    // L'ancien membre ne voit plus rien ; le titulaire travaille comme avant.
    await asUser(L);
    assert.equal((await q('select id from public.dossiers where user_id = $1', [T])).length, 0);
    assert.equal((await q(`select id from storage.objects where name like $1`, [`${T}/%`])).length, 0);
    await asSuperuser();
    const nT = (await q('select count(*)::int as n from public.dossiers where user_id = $1', [T]))[0].n;
    await asUser(T);
    assert.equal((await q('select id from public.dossiers where user_id = $1', [T])).length, nT);
    // Garde d'origine : le titulaire déplace de nouveau une échéance entre SES dossiers, jamais ailleurs.
    const [autre] = await q(`select id from public.dossiers where user_id = $1 and id <> $2 and deleted_at is null limit 1`, [T, dT]);
    assert.equal((await q('update public.dossier_deadlines set dossier_id = $2 where id = $1 returning id', [dlT.id, autre.id])).length, 1);
    await q('update public.dossier_deadlines set dossier_id = $2 where id = $1', [dlT.id, dT]);
    await rejects(q('update public.dossier_deadlines set dossier_id = $2 where id = $1', [dlT.id, dX]), /row-level security/);
    await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'apres-retour.pdf', 'piece')`, [dT, T, `${T}/${dT}/apres-retour.pdf`]);
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [dT, T, `${X}/x.pdf`]), /CHEMIN_HORS_ESPACE/);
    // Seule différence gardée avec 20261130160000 : un chemin qui sort du stockage reste refusé.
    await rejects(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.txt', 'piece')`, [dT, T, `${T}/../../rest/v1/profiles?select=*`]), /CHEMIN_INVALIDE/);
    assert.equal((await q(`select to_regprocedure('public.storage_path_valid(text)') as f`))[0].f, null);
    await q(`update public.dossiers set title = 'Après retour arrière' where id = $1`, [dT]);
    await asSuperuser();
    await db.exec(RETOUR);
    // Réinstallation, deux fois : sièges d'origine, aucune adhésion ressuscitée.
    await db.exec(MIG);
    await q(`update public.plan_entitlements set member_seats = 9 where plan_id = 'entrepreneur'`);
    await db.exec(MIG);
    const apres = await etat();
    assert.deepEqual([apres.membres, apres.declencheurs, apres.colonnes], ['account_members', 3, 4]);
    assert.ok(apres.regles >= 19 && apres.garde.includes('account_access'));
    assert.ok(apres.acces_dossier && apres.garde_echeance && apres.auteur_journal && apres.index_chemin);
    assert.ok(apres.roles.includes('collaborateur') && apres.tampon.includes('collaborateur'));
    assert.equal((await q(`select member_seats from public.plan_entitlements where plan_id = 'entrepreneur'`))[0].member_seats, 9, 'rejeu : un réglage du propriétaire n’est pas réécrit');
    await q(`update public.plan_entitlements set member_seats = 1 where plan_id = 'entrepreneur'`);
    assert.equal((await q('select count(*)::int as n from public.account_members'))[0].n, 0);
    assert.equal(await access(L, T), false);
  });
}

console.log('\nDemandes de devis : catalogue des options, sur devis seulement (20261201170000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261201170000_demandes_devis.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261201170000_demandes_devis.down.sql'), 'utf8');
  const C1 = await newUser('devis-1@test.fr');
  const C2 = await newUser('devis-2@test.fr');
  const liste = (xs) => `{${xs.join(',')}}`;
  const creer = async (services, message = null, modalite = null) =>
    (await q('select public.create_quote_request($1::text[], $2, $3) as id', [liste(services), message, modalite]))[0].id;
  const notifs = async () => { await asSuperuser(); return q(`select user_id, dossier_id, email_status, sms_status from public.admin_notifications where type = 'quote_request'`); };
  let d1;
  let d2;

  await test('création : une demande « envoyee », doublons retirés, précision et modalité facultatives', async () => {
    await asUser(C1);
    d1 = await creer(['automation-pro', 'redaction-linkedin', 'automation-pro'], '  Deux agences, 40 dossiers.  ', 'les_deux');
    const [r] = await q('select user_id, services, message, modalite, status, cancelled_at from public.quote_requests where id = $1', [d1]);
    assert.deepEqual([r.user_id, r.services, r.message, r.modalite, r.status, r.cancelled_at], [C1, ['automation-pro', 'redaction-linkedin'], 'Deux agences, 40 dossiers.', 'les_deux', 'envoyee', null]);
    await asUser(C2);
    d2 = await creer(['marque-blanche']);
    const [s] = await q('select message, modalite from public.quote_requests where id = $1', [d2]);
    assert.deepEqual([s.message, s.modalite], [null, null]);
  });

  await test('cloisonnement : un client ne lit ni n’annule la demande d’un autre ; aucune écriture directe', async () => {
    await asUser(C2);
    assert.deepEqual((await q('select id from public.quote_requests')).map((r) => r.id), [d2]);
    await rejects(q('select public.cancel_quote_request($1)', [d1]), /DEVIS_DEJA_CLOSE/);
    await rejects(q(`insert into public.quote_requests (user_id, services) values ($1, '{marque-blanche}')`, [C2]), /permission denied/);
    await rejects(q(`update public.quote_requests set status = 'devis_transmis', services = '{api-webhooks}' where id = $1`, [d2]), /permission denied/);
    await rejects(q('delete from public.quote_requests where id = $1', [d2]), /permission denied/);
    await asSuperuser();
    const [r] = await q('select status, services, cancelled_at from public.quote_requests where id = $1', [d1]);
    assert.deepEqual([r.status, r.services.length, r.cancelled_at], ['envoyee', 2, null]);
    await asAnon();
    await rejects(q('select id from public.quote_requests'), /permission denied/);
    await rejects(q(`select public.create_quote_request('{marque-blanche}')`), /permission denied/);
  });

  await test('limites : au moins un service, 20 au plus, forme des identifiants, 2 000 caractères, modalité connue', async () => {
    await asUser(C1);
    await rejects(creer([]), /DEVIS_SANS_SERVICE/);
    await rejects(q('select public.create_quote_request(null)'), /DEVIS_SANS_SERVICE/);
    await rejects(creer(Array.from({ length: 21 }, (_, i) => `service-${i}`)), /DEVIS_TROP_DE_SERVICES/);
    await rejects(creer(['Marque Blanche']), /check constraint/);
    await rejects(creer(['a;drop']), /check constraint/);
    await rejects(creer(['marque-blanche'], 'x'.repeat(2001)), /DEVIS_MESSAGE_TROP_LONG/);
    await rejects(creer(['marque-blanche'], null, 'abonnement'), /check constraint/);
    await asSuperuser();
    assert.equal((await q('select count(*)::int as n from public.quote_requests where user_id = $1', [C1]))[0].n, 1, 'aucun refus ne laisse de ligne');
  });

  await test('limite : cinq demandes par 24 heures et par compte, puis de nouveau possible', async () => {
    await asUser(C1);
    for (let i = 0; i < 3; i++) await creer(Array.from({ length: 20 }, (_, n) => `service-${n}`), 'x'.repeat(2000), 'ponctuelle');
    await creer(['sso-securite']);
    await rejects(creer(['sso-securite']), /DEVIS_LIMITE_JOUR/);
    // Un autre compte n'est pas touché par la limite du premier.
    await asUser(C2);
    await creer(['sso-securite']);
    await asSuperuser();
    await q(`update public.quote_requests set created_at = now() - interval '25 hours' where user_id = $1 and id <> $2`, [C1, d1]);
    await asUser(C1);
    await creer(['sso-securite']);
  });

  await test('statut : réservé à l’administration, valeurs connues seulement', async () => {
    await asUser(C1);
    await rejects(q(`select public.admin_set_quote_request_status($1, 'devis_transmis')`, [d1]), /DEVIS_RESERVE_ADMIN/);
    await asUser(ADMIN);
    assert.ok((await q('select id from public.quote_requests')).length >= 7, 'l’administration lit toutes les demandes');
    await rejects(q(`select public.admin_set_quote_request_status($1, 'accepte')`, [d1]), /DEVIS_STATUT_INCONNU/);
    await rejects(q(`update public.quote_requests set status = 'close' where id = $1`, [d1]), /permission denied/);
    await q(`select public.admin_set_quote_request_status($1, 'en_etude')`, [d1]);
    await q(`select public.admin_set_quote_request_status($1, 'devis_transmis')`, [d1]);
    await asUser(C1);
    const [r] = await q('select status, cancelled_at from public.quote_requests where id = $1', [d1]);
    assert.deepEqual([r.status, r.cancelled_at], ['devis_transmis', null]);
  });

  await test('annulation : par le client seulement, définitive, sans autre modification', async () => {
    await asUser(C1);
    await q('select public.cancel_quote_request($1)', [d1]);
    const [r] = await q('select status, services, message, cancelled_at from public.quote_requests where id = $1', [d1]);
    assert.deepEqual([r.status, r.services, r.message], ['close', ['automation-pro', 'redaction-linkedin'], 'Deux agences, 40 dossiers.']);
    assert.notEqual(r.cancelled_at, null);
    await rejects(q('select public.cancel_quote_request($1)', [d1]), /DEVIS_DEJA_CLOSE/);
    // L'administration ne rouvre pas une demande annulée par le client.
    await asUser(ADMIN);
    await rejects(q(`select public.admin_set_quote_request_status($1, 'en_etude')`, [d1]), /DEVIS_DEJA_CLOSE/);
  });

  await test('administration prévenue dans sa console : aucun e-mail, aucun SMS, aucun appel réseau', async () => {
    await asSuperuser();
    const appels = (await q('select count(*)::int as n from net.calls'))[0].n;
    const avant = (await notifs()).length;
    await asUser(C2);
    await creer(['agents-ia']);
    const apres = await notifs();
    assert.equal(apres.length, avant + 1);
    assert.ok(apres.every((n) => n.dossier_id === null && n.email_status === 'not_configured' && n.sms_status === 'not_configured'));
    assert.ok(apres.some((n) => n.user_id === C2));
    assert.equal((await q('select count(*)::int as n from net.calls'))[0].n, appels, 'aucun appel sortant');
    // Le client ne voit pas la console.
    await asUser(C2);
    assert.equal((await q('select id from public.admin_notifications')).length, 0);
  });

  await test('retour arrière : demandes, fonctions et lignes de console retirées ; réinstallation rejouable', async () => {
    await asSuperuser();
    const autres = (await q(`select count(*)::int as n from public.admin_notifications where type <> 'quote_request'`))[0].n;
    await db.exec(RETOUR);
    const [r] = await q(`select to_regclass('public.quote_requests') as t,
        to_regprocedure('public.create_quote_request(text[], text, text)') as creer,
        to_regprocedure('public.cancel_quote_request(uuid)') as annuler,
        to_regprocedure('public.admin_set_quote_request_status(uuid, text)') as statut`);
    assert.deepEqual([r.t, r.creer, r.annuler, r.statut], [null, null, null, null]);
    assert.equal((await notifs()).length, 0);
    assert.equal((await q(`select count(*)::int as n from public.admin_notifications`))[0].n, autres, 'les autres notifications restent');
    await db.exec(RETOUR);
    await db.exec(MIG);
    await db.exec(MIG);
    await asUser(C1);
    const id = await creer(['pilotage-pro']);
    assert.deepEqual((await q('select id from public.quote_requests')).map((x) => x.id), [id]);
  });
}

console.log('\nMax — mémoire privée, journal sans contenu, actions réservées au titulaire (20261203120000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261203120000_max_memoire.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261203120000_max_memoire.down.sql'), 'utf8');
  const T = await newUser('max-titulaire@test.fr');
  const X = await newUser('max-autre@test.fr');
  const M = await newUser('max-membre@test.fr');
  const dossier = await insertDossier(T, { title: 'Chantier Max' });
  const autre = await insertDossier(X, { title: 'Dossier de X' });
  const piece = async (user, d, name) => {
    await asUser(user);
    const [r] = await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, $4, 'piece') returning id`, [d, user, `${user}/${d}/${name}`, name]);
    return r.id;
  };
  const facture = await piece(T, dossier, 'facture-12.pdf');
  const contrat = await piece(T, dossier, 'contrat-cadre.pdf');
  const pieceX = await piece(X, autre, 'facture-x.pdf');
  await asSuperuser();
  await q(`insert into public.account_members (owner_id, member_id, email, role, status, accepted_at) values ($1, $2, 'max-membre@test.fr', 'editeur', 'actif', now())`, [T, M]);
  const demain = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

  await test('profil : le titulaire lit, ajoute, modifie et efface le sien ; un autre compte ne voit rien', async () => {
    await asUser(T);
    const [p] = await q(`insert into public.max_profil (kind, body) values ('entreprise', '  Martin Rénovation SARL ') returning id, user_id, body`);
    assert.deepEqual([p.user_id, p.body], [T, 'Martin Rénovation SARL']);
    await q(`insert into public.max_profil (kind, body) values ('habitude', 'Signer « Jean Martin, gérant »')`);
    await q(`update public.max_profil set body = 'Martin Rénovation SAS' where id = $1`, [p.id]);
    assert.equal((await q('select body from public.max_profil where id = $1', [p.id]))[0].body, 'Martin Rénovation SAS');
    await rejects(q(`insert into public.max_profil (kind, body) values ('entreprise', 'Deuxième entreprise')`), /duplicate|unique/);
    await rejects(q(`insert into public.max_profil (kind, body) values ('secret', 'x')`), /check/);
    await rejects(q(`insert into public.max_profil (kind, body) values ('habitude', E'ligne\\ncachée')`), /check/);
    await asUser(X);
    assert.equal((await q('select id from public.max_profil')).length, 0, 'isolation entre comptes');
    await q(`update public.max_profil set body = 'piraté' where id = $1`, [p.id]);
    await q(`delete from public.max_profil where id = $1`, [p.id]);
    await rejects(q(`insert into public.max_profil (user_id, kind, body) values ($1, 'habitude', 'glissé chez T')`, [T]), /row-level security/);
    // Un membre du compte du titulaire ne voit pas non plus sa mémoire.
    await asUser(M);
    assert.equal((await q('select id from public.max_profil')).length, 0, 'jamais partagée avec un membre');
    await asAnon();
    await rejects(q('select id from public.max_profil'), /permission denied/);
    await asUser(T);
    assert.equal((await q('select body from public.max_profil where id = $1', [p.id]))[0].body, 'Martin Rénovation SAS', 'intact après les tentatives');
    await q('delete from public.max_profil where id = $1', [p.id]);
    assert.equal((await q('select id from public.max_profil')).length, 1, 'effacement par le titulaire');
  });

  await test('profil : 30 lignes au plus, propriétaire et date de création figés', async () => {
    await asUser(T);
    for (let i = 0; i < 29; i++) await q(`insert into public.max_profil (kind, body) values ('correction', $1)`, [`Correction ${i}`]);
    await rejects(q(`insert into public.max_profil (kind, body) values ('correction', 'de trop')`), /PROFIL_PLEIN/);
    const [l] = await q(`select id, created_at from public.max_profil limit 1`);
    await q(`update public.max_profil set user_id = $1, created_at = '2000-01-01' where id = $2`, [X, l.id]);
    const [apres] = await q('select user_id, created_at from public.max_profil where id = $1', [l.id]);
    assert.deepEqual([apres.user_id, String(apres.created_at)], [T, String(l.created_at)], 'propriétaire et date figés');
    await q(`delete from public.max_profil where kind = 'correction'`);
  });

  await test('classement : réservé au titulaire, catégorie validée, idempotent, journal sans contenu', async () => {
    const changes = JSON.stringify([{ document_id: facture, category: 'factures' }, { document_id: contrat, category: 'contrats' }]);
    for (const u of [X, M]) {
      await asUser(u);
      await rejects(q('select public.max_classer_pieces($1, $2::jsonb, $3)', [dossier, changes, 'k1']), /DOSSIER_INTROUVABLE/);
    }
    await asUser(T);
    await rejects(q('select public.max_classer_pieces($1, $2::jsonb, $3)', [dossier, JSON.stringify([{ document_id: facture, category: 'secret' }]), 'k0']), /CATEGORIE_INVALIDE/);
    await rejects(q('select public.max_classer_pieces($1, $2::jsonb, $3)', [dossier, JSON.stringify([{ document_id: pieceX, category: 'factures' }]), 'k0']), /PIECE_INTROUVABLE/);
    await rejects(q('select public.max_classer_pieces($1, $2::jsonb, $3)', [dossier, '{}', 'k0']), /ENTREE_INVALIDE/);
    assert.equal((await q('select count(*)::int as n from public.max_journal'))[0].n, 0, 'un refus n’écrit rien');
    assert.equal((await q('select public.max_classer_pieces($1, $2::jsonb, $3) as n', [dossier, changes, 'k1']))[0].n, 2);
    assert.equal((await q('select public.max_classer_pieces($1, $2::jsonb, $3) as n', [dossier, changes, 'k1']))[0].n, 2, 'même clé : même résultat');
    const cats = await q('select id, category from public.dossier_documents where dossier_id = $1 order by file_name', [dossier]);
    assert.deepEqual(cats.map((c) => c.category), ['contrats', 'factures']);
    const journal = await q('select * from public.max_journal');
    assert.equal(journal.length, 1, 'une seule exécution journalisée');
    assert.deepEqual([journal[0].outil, journal[0].statut, journal[0].nb], ['classer_pieces', 'execute', 2]);
    assert.match(journal[0].idem_key, /^[0-9a-f]{32}$/, 'empreinte seulement');
    assert.doesNotMatch(JSON.stringify(journal), /facture|contrat|k1/, 'aucun contenu dans le journal');
    await asUser(X);
    assert.equal((await q('select id from public.max_journal')).length, 0, 'journal privé');
    await rejects(q(`insert into public.max_journal (user_id, outil, statut) values ($1, 'x', 'execute')`, [X]), /permission denied|row-level security/);
    assert.equal((await q('select category from public.dossier_documents where id = $1', [pieceX]))[0].category, null, 'pièce de X intacte');
  });

  await test('classement : plus de 5 pièces sans confirmation refusé côté serveur', async () => {
    await asUser(T);
    const six = JSON.stringify(Array.from({ length: 6 }, () => ({ document_id: facture, category: 'factures' })));
    await rejects(q('select public.max_classer_pieces($1, $2::jsonb, $3)', [dossier, six, 'k6']), /CONFIRMATION_REQUISE/);
    assert.equal((await q('select public.max_classer_pieces($1, $2::jsonb, $3, true) as n', [dossier, six, 'k6']))[0].n, 0, 'déjà classée : rien ne change');
  });

  await test('échéance : ajout et déplacement par le titulaire seulement, date et titre validés, idempotent', async () => {
    for (const u of [X, M]) {
      await asUser(u);
      await rejects(q('select public.max_echeance($1, $2, $3::date, $4)', [dossier, 'Appeler le client', demain, 'e1']), /DOSSIER_INTROUVABLE/);
    }
    await asUser(T);
    await rejects(q('select public.max_echeance($1, $2, $3::date, $4)', [dossier, 'Hier', '2020-01-01', 'e0']), /DATE_INVALIDE/);
    await rejects(q('select public.max_echeance($1, $2, $3::date, $4)', [dossier, '   ', demain, 'e0']), /ENTREE_INVALIDE/);
    const [{ id }] = await q('select public.max_echeance($1, $2, $3::date, $4, null, true) as id', [dossier, 'Appeler le client', demain, 'e1']);
    const [{ id: encore }] = await q('select public.max_echeance($1, $2, $3::date, $4, null, true) as id', [dossier, 'Appeler le client', demain, 'e1']);
    assert.equal(encore, id, 'même clé : même échéance, aucun doublon');
    assert.equal((await q('select count(*)::int as n from public.dossier_deadlines where dossier_id = $1', [dossier]))[0].n, 1);
    const plusTard = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
    await q('select public.max_echeance($1, null, $2::date, $3, $4)', [dossier, plusTard, 'e2', id]);
    const [dl] = await q('select title, to_char(due_date, $2) as d, description from public.dossier_deadlines where id = $1', [id, 'YYYY-MM-DD']);
    assert.deepEqual([dl.title, dl.d], ['Appeler le client', plusTard]);
    assert.match(dl.description, /Max, après votre confirmation/);
    // Une échéance d'un autre dossier ne se déplace pas par ce biais.
    await asUser(X);
    const [{ id: ex }] = await q('select public.max_echeance($1, $2, $3::date, $4) as id', [autre, 'Échéance de X', demain, 'x1']);
    await asUser(T);
    await rejects(q('select public.max_echeance($1, null, $2::date, $3, $4)', [dossier, plusTard, 'e3', ex]), /ECHEANCE_INTROUVABLE/);
  });

  await test('vue d’ensemble : seulement les dossiers de l’appelant, échéances comptées', async () => {
    await asUser(T);
    const rows = await q('select * from public.max_dossiers_overview()');
    assert.deepEqual(rows.map((r) => r.title), ['Chantier Max']);
    assert.deepEqual([rows[0].pieces, rows[0].en_retard], [2, 0]);
    assert.equal(rows[0].prochaine_titre, 'Appeler le client');
    await asUser(M);
    assert.equal((await q('select * from public.max_dossiers_overview()')).length, 0, 'un membre n’y lit pas les dossiers du titulaire');
    await asAnon();
    await rejects(q('select * from public.max_dossiers_overview()'), /permission denied/);
  });

  await test('fonctions internes non appelables ; retour arrière propre ; réinstallation rejouable', async () => {
    await asUser(T);
    await rejects(q('select public.max_titulaire($1)', [dossier]), /permission denied/);
    await rejects(q(`select public.max_journal_reserver($1, 'classer_pieces', 'z')`, [dossier]), /permission denied/);
    await asSuperuser();
    await db.exec(RETOUR);
    const [r] = await q(`select to_regclass('public.max_profil') as p, to_regclass('public.max_journal') as j, to_regprocedure('public.max_echeance(uuid, text, date, text, uuid, boolean)') as e`);
    assert.deepEqual([r.p, r.j, r.e], [null, null, null]);
    assert.equal((await q('select category from public.dossier_documents where id = $1', [facture]))[0].category, 'factures', 'les données du client restent');
    await db.exec(RETOUR);
    await db.exec(MIG);
    await db.exec(MIG);
    await asUser(T);
    await q(`insert into public.max_profil (kind, body) values ('metier', 'Plombier')`);
    assert.equal((await q('select id from public.max_profil')).length, 1);
  });
}

console.log('\nTesteurs : recette hébergée privée (20261203130000)');
{
  const { createHash } = await import('node:crypto');
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261203130000_testeurs.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261203130000_testeurs.down.sql'), 'utf8');
  const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
  // Le vrai auth.users porte raw_app_meta_data (non modifiable par l'utilisateur) : colonne ajoutée au bouchon.
  await asSuperuser();
  await db.exec(`alter table auth.users add column if not exists raw_app_meta_data jsonb not null default '{}'::jsonb`);
  const inviter = async (email, days = 7) => {
    await asSuperuser();
    return (await q('select * from public.tester_invitation_create($1, $2)', [email, days]))[0];
  };
  // Compte créé PAR l'invitation (comme essai-acces : app_metadata.testeur_invitation = id).
  const compteDe = async (inv, email) => {
    await asSuperuser();
    const [u] = await q(`insert into auth.users (email, email_confirmed_at, raw_app_meta_data) values ($1, now(), $2) returning id`,
      [email, JSON.stringify({ testeur_invitation: inv.invitation_id })]);
    return u.id;
  };
  const supprimerCompte = async (where, params) => {
    await asSuperuser();
    await q(`delete from auth.users where ${where}`, params);
  };
  const entrer = async (jeton, consent = true) => {
    await asService();
    const [{ tester_redeem: r }] = await q('select public.tester_redeem($1)', [sha(jeton)]);
    const [{ tester_activate: u }] = await q('select public.tester_activate($1, $2)', [r.id, consent]);
    return u;
  };
  const derogationsActives = async (u) => {
    await asSuperuser();
    return (await q('select count(*)::int as n from public.entitlement_overrides where user_id = $1 and active', [u]))[0].n;
  };
  let invA;
  let TA;
  let TB;

  await test('création : jeton de 256 bits rendu une fois, seule son empreinte sha256 est stockée', async () => {
    invA = await inviter('  Testeur-A@Exemple.fr ', 7);
    assert.match(invA.jeton, /^[0-9a-f]{64}$/);
    const [r] = await q('select token_hash, email, status, dossier_limit, ai_pages_month, ai_actions_month, budget_cents, expires_at from public.tester_invitations where id = $1', [invA.invitation_id]);
    assert.equal(r.token_hash, sha(invA.jeton), 'empreinte identique à celle calculée par la fonction Edge');
    assert.notEqual(r.token_hash, invA.jeton);
    assert.deepEqual([r.email, r.status, r.dossier_limit, r.ai_pages_month, r.ai_actions_month, r.budget_cents], ['testeur-a@exemple.fr', 'active', 1, 60, 30, 500]);
    const jours = (new Date(r.expires_at) - Date.now()) / 86400000;
    assert.ok(jours > 6.99 && jours <= 7, `expiration à 7 jours (${jours})`);
    await rejects(inviter('testeur-a@exemple.fr'), /TESTEUR_DEJA_INVITE/);
    await rejects(inviter('pas-une-adresse'), /TESTEUR_EMAIL_INVALIDE/);
    await rejects(inviter('autre@exemple.fr', 8), /TESTEUR_DUREE_INVALIDE/);
    await rejects(inviter('prestige.seller@icloud.com'), /TESTEUR_ADRESSE_ADMIN/);
  });

  await test('RPC réservées : création et révocation refusées à un client, à un anonyme ; internes fermées', async () => {
    await asUser(A);
    await rejects(q(`select * from public.admin_create_tester_invitation('x@exemple.fr')`), /TESTEUR_RESERVE_ADMIN/);
    await rejects(q('select public.admin_revoke_tester_invitation($1)', [invA.invitation_id]), /TESTEUR_RESERVE_ADMIN/);
    for (const sql of [`select * from public.tester_invitation_create('x@exemple.fr')`, `select public.tester_redeem('${'0'.repeat(64)}')`,
      `select public.tester_activate('${invA.invitation_id}', true)`, 'select * from public.tester_purge_candidates()', 'select public.tester_purge_call()',
      `select public.tester_mark_erased('${invA.invitation_id}')`]) {
      await asUser(A);
      await rejects(q(sql), /permission denied/);
    }
    await asUser(A);
    assert.equal((await q('select id from public.tester_invitations')).length, 0, 'invitations illisibles par un client');
    await asAnon();
    await rejects(q(`select * from public.admin_create_tester_invitation('x@exemple.fr')`), /permission denied/);
    await rejects(q('select id from public.tester_invitations'), /permission denied/);
    // L'administration crée, lit et révoque.
    await asUser(ADMIN);
    const [c] = await q(`select * from public.admin_create_tester_invitation('par-console@exemple.fr', 3)`);
    assert.match(c.jeton, /^[0-9a-f]{64}$/);
    const [r] = await q('select created_by, email from public.tester_invitations where id = $1', [c.invitation_id]);
    assert.deepEqual([r.created_by, r.email], [ADMIN, 'par-console@exemple.fr']);
    assert.equal((await q('select public.admin_revoke_tester_invitation($1) as ok', [c.invitation_id]))[0].ok, true);
  });

  await test('entrée : jeton inconnu refusé ; accord exigé ; compte préexistant jamais rattaché', async () => {
    await asService();
    await rejects(q('select public.tester_redeem($1)', [sha('jeton-inconnu')]), /TESTEUR_JETON_INVALIDE/);
    const [{ tester_redeem: r }] = await q('select public.tester_redeem($1)', [sha(invA.jeton)]);
    assert.equal(r.consent_at, null);
    assert.equal(r.token_hash, sha(invA.jeton));
    // Une adresse déjà inscrite sans lien avec l'invitation n'est jamais rattachée.
    await asSuperuser();
    await q(`insert into auth.users (email, email_confirmed_at) values ('testeur-a@exemple.fr', now())`);
    await asService();
    await rejects(q('select public.tester_activate($1, true)', [r.id]), /TESTEUR_COMPTE_EXISTANT/);
    await supprimerCompte(`email = 'testeur-a@exemple.fr'`);
    TA = await compteDe(invA, 'testeur-a@exemple.fr');
    await asService();
    await rejects(q('select public.tester_activate($1, false)', [r.id]), /TESTEUR_ACCORD_REQUIS/);
  });

  await test('dérogation : 1 dossier, 60 pages, 30 questions, échéance = expiration ; aucun droit d’administration', async () => {
    assert.equal(await entrer(invA.jeton, true), TA);
    await asSuperuser();
    const [e] = await q('select dossier_limit, override_mode from public.dossier_entitlement($1)', [TA]);
    assert.deepEqual([e.dossier_limit, e.override_mode], [1, 'custom_limit']);
    const [qa] = await q('select pages_limit, actions_limit from public.ai_quota_state($1)', [TA]);
    assert.deepEqual([qa.pages_limit, qa.actions_limit], [60, 30]);
    const [o] = await q('select o.expires_at, t.expires_at as fin, t.uses, t.consent_at from public.entitlement_overrides o join public.tester_invitations t on t.override_id = o.id where t.id = $1', [invA.invitation_id]);
    assert.equal(new Date(o.expires_at).getTime(), new Date(o.fin).getTime());
    assert.equal(o.uses, 1);
    assert.notEqual(o.consent_at, null);
    assert.equal((await q('select public.client_subscription_active($1) as ok', [TA]))[0].ok, true, 'espace client ouvert par la dérogation');
    await asUser(TA);
    assert.equal((await q('select public.is_admin() as a'))[0].a, false);
    assert.equal((await q('select public.is_active_tester() as t'))[0].t, true);
    const [s] = await q('select * from public.my_tester_status()');
    assert.deepEqual([s.status, s.dossier_limit, s.ai_pages_month, s.ai_actions_month, s.budget_cents], ['active', 1, 60, 30, 500]);
    assert.equal(Object.hasOwn(s, 'token_hash'), false, 'jamais l’empreinte côté testeur');
    // Seconde entrée (autre appareil) : même compte, une seule dérogation.
    assert.equal(await entrer(invA.jeton, false), TA);
    assert.equal(await derogationsActives(TA), 1);
  });

  await test('isolation : un testeur ne voit ni l’invitation, ni les avis, ni les dossiers d’un autre', async () => {
    const invB = await inviter('testeur-b@exemple.fr');
    TB = await compteDe(invB, 'testeur-b@exemple.fr');
    assert.equal(await entrer(invB.jeton), TB);
    const dA = await insertDossier(TA, { status: 'brouillon', title: 'Essai A' });
    await asUser(TA);
    await q(`insert into public.tester_feedback (note, message) values (4, 'Clair et rapide.')`);
    await rejects(q(`insert into public.tester_feedback (user_id, message) values ($1, 'usurpé')`, [TB]), /row-level security/);
    await rejects(q(`insert into public.tester_feedback (message) values ('   ')`), /check constraint/);
    await asUser(TB);
    assert.equal((await q('select id from public.tester_feedback')).length, 0);
    assert.equal((await q('select id from public.dossiers where id = $1', [dA])).length, 0);
    assert.equal((await q('select id from public.tester_invitations')).length, 0);
    assert.equal((await q('select * from public.my_tester_status()'))[0].budget_cents, 500);
    // Un client ordinaire n'a pas de statut de testeur et ne peut pas laisser d'avis.
    await asUser(A);
    assert.equal((await q('select * from public.my_tester_status()')).length, 0);
    await rejects(q(`insert into public.tester_feedback (message) values ('hors essai')`), /row-level security/);
    await asUser(ADMIN);
    assert.ok((await q('select id from public.tester_feedback')).length >= 1, 'l’administration lit les avis');
  });

  await test('révocation : entrée refusée, dérogation coupée, effacement programmé', async () => {
    await asUser(ADMIN);
    const [inv] = await q(`select id, token_hash from public.tester_invitations where email = 'testeur-b@exemple.fr'`);
    assert.equal((await q('select public.admin_revoke_tester_invitation($1) as ok', [inv.id]))[0].ok, true);
    await asService();
    await rejects(q('select public.tester_redeem($1)', [inv.token_hash]), /TESTEUR_REVOQUE/);
    assert.equal(await derogationsActives(TB), 0);
    const [e] = await q('select override_mode from public.dossier_entitlement($1)', [TB]);
    assert.equal(e.override_mode, null);
    await asUser(TB);
    assert.equal((await q('select public.is_active_tester() as t'))[0].t, false);
    await asService();
    assert.ok((await q('select invitation_id, user_id from public.tester_purge_candidates()')).some((c) => c.user_id === TB));
  });

  await test('expiration et effacement : refus clair, comptes listés, invitation vidée après suppression', async () => {
    await asSuperuser();
    await q(`update public.tester_invitations set expires_at = now() - interval '1 minute' where user_id = $1`, [TA]);
    await asService();
    await rejects(q('select public.tester_redeem($1)', [sha(invA.jeton)]), /TESTEUR_EXPIRE/);
    const cands = await q('select invitation_id, user_id from public.tester_purge_candidates()');
    assert.ok(cands.some((c) => c.user_id === TA) && cands.some((c) => c.user_id === TB));
    await asSuperuser();
    assert.equal((await q('select status from public.tester_invitations where id = $1', [invA.invitation_id]))[0].status, 'expiree');
    assert.equal(await derogationsActives(TA), 0);
    // Tant que le compte existe, l'invitation n'est pas marquée effacée.
    await asService();
    assert.equal((await q('select public.tester_mark_erased($1) as ok', [invA.invitation_id]))[0].ok, false);
    // essai-acces supprime fichiers puis compte (eraseAccount) ; ici, la suppression du compte.
    await supprimerCompte('id = $1', [TA]);
    await asService();
    assert.equal((await q('select public.tester_mark_erased($1) as ok', [invA.invitation_id]))[0].ok, true);
    await asSuperuser();
    const [r] = await q('select status, email, user_id from public.tester_invitations where id = $1', [invA.invitation_id]);
    assert.deepEqual([r.status, r.email, r.user_id], ['effacee', null, null]);
    assert.equal((await q(`select user_id from public.tester_feedback where message = 'Clair et rapide.'`))[0].user_id, null, 'avis conservé sans lien avec le compte');
    await asService();
    await rejects(q('select public.tester_redeem($1)', [sha(invA.jeton)]), /TESTEUR_DONNEES_SUPPRIMEES/);
  });

  await test('suppression par le testeur lui-même : le lien ne recrée jamais de compte', async () => {
    const inv = await inviter('testeur-d@exemple.fr');
    const TD = await compteDe(inv, 'testeur-d@exemple.fr');
    await entrer(inv.jeton);
    await supprimerCompte('id = $1', [TD]); // delete-account
    await asService();
    await rejects(q('select public.tester_redeem($1)', [sha(inv.jeton)]), /TESTEUR_DONNEES_SUPPRIMEES/);
  });

  await test('appel quotidien : aucun appel sans l’adresse des fonctions dans le coffre ; appel unique sinon', async () => {
    await asSuperuser();
    const appels = async () => (await q(`select count(*)::int as n from net.calls where url like '%/essai-acces'`))[0].n;
    const avant = await appels();
    assert.ok((await q('select public.tester_purge_call() as n'))[0].n >= 1);
    assert.equal(await appels(), avant, 'production : pas de coffre ni d’adresse → aucun appel');
    await db.exec(`create schema if not exists vault; create table if not exists vault.decrypted_secrets (name text, decrypted_secret text);`);
    await q(`insert into vault.decrypted_secrets values ('clairdossier_functions_url', 'https://recette-exemple.supabase.co/functions/v1'), ('clairdossier_ai_worker_token', 'jeton-serveur')`);
    await q('select public.tester_purge_call()');
    const [c] = await q(`select url, body from net.calls where url like '%/essai-acces' order by id desc limit 1`);
    assert.deepEqual([c.url, c.body], ['https://recette-exemple.supabase.co/functions/v1/essai-acces', { action: 'purge' }]);
    await q(`update vault.decrypted_secrets set decrypted_secret = 'https://recette-exemple.supabase.co/x' where name = 'clairdossier_functions_url'`);
    const n = await appels();
    await q('select public.tester_purge_call()');
    assert.equal(await appels(), n, 'adresse mal formée : aucun appel');
    await q(`update vault.decrypted_secrets set decrypted_secret = null`);
  });

  await test('retour arrière : tables et fonctions retirées, dérogations coupées ; réinstallation rejouable', async () => {
    const invC = await inviter('testeur-c@exemple.fr');
    const TC = await compteDe(invC, 'testeur-c@exemple.fr');
    await entrer(invC.jeton);
    await asSuperuser();
    await db.exec(RETOUR);
    const [r] = await q(`select to_regclass('public.tester_invitations') as t, to_regclass('public.tester_feedback') as f,
        to_regprocedure('public.tester_activate(uuid, boolean)') as a, to_regprocedure('public.admin_create_tester_invitation(text, integer)') as c`);
    assert.deepEqual([r.t, r.f, r.a, r.c], [null, null, null, null]);
    assert.equal(await derogationsActives(TC), 0);
    await asSuperuser();
    await db.exec(RETOUR);
    await db.exec(MIG);
    await db.exec(MIG);
    const inv = await inviter('testeur-c@exemple.fr');
    assert.match(inv.jeton, /^[0-9a-f]{64}$/);
  });
}

// ── Moteur souverain : calcul au registre de consommation (20261204110000) ───
{
  console.log('\nMoteur souverain — durée de calcul et jetons au registre (20261204110000)');
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261204110000_registre_calcul_souverain.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261204110000_registre_calcul_souverain.down.sql'), 'utf8');
  // Des blocs précédents rejouent le retour arrière du registre (20261130160000), qui recrée la table : on
  // réapplique cette migration additive (idempotente) pour partir de l'état installé.
  await asSuperuser();
  await db.exec(MIG);
  const SV = await newUser('souverain@test.local');
  const SV_D = await insertDossier(SV, { title: 'Dossier souverain' });
  const sommes = async () => {
    await asSuperuser();
    const [r] = await q(`select coalesce(sum(cost_cents), 0)::numeric as cout, coalesce(sum(pages), 0)::int as pages, count(*)::int as n from public.ai_usage_ledger where user_id = $1`, [SV]);
    return { cout: Number(r.cout), pages: r.pages, n: r.n };
  };
  const calcul = (provider = 'souverain', duree = 4200) =>
    q(`select public.ai_usage_calcul($1, $2, 'lecture', 'ministral-3-14b', $3, 1200, 300, $4)`, [SV, SV_D, provider, duree]);

  await test('calcul souverain : une ligne sans page ni coût, jetons et durée inscrits ; budget et quota inchangés', async () => {
    const avant = await sommes();
    await asService();
    await calcul();
    const apres = await sommes();
    assert.deepEqual([apres.cout, apres.pages, apres.n], [avant.cout, avant.pages, avant.n + 1]);
    const [l] = await q(`select kind, model, provider, input_tokens, output_tokens, duration_ms from public.ai_usage_ledger where user_id = $1 and provider is not null order by created_at desc limit 1`, [SV]);
    assert.deepEqual([l.kind, l.model, l.provider, l.input_tokens, l.output_tokens, l.duration_ms], ['lecture', 'ministral-3-14b', 'souverain', 1200, 300, 4200]);
    await asService();
    const [c] = await q('select public.ai_month_cost_cents($1)::numeric as v', [SV]);
    assert.equal(Number(c.v), avant.cout, 'aucune dépense comptée');
  });

  await test('calcul souverain : réservé au serveur ; fournisseur propriétaire refusé ; valeurs aberrantes bornées', async () => {
    await asUser(SV);
    await rejects(calcul(), /permission denied|FORBIDDEN/);
    await asService();
    await rejects(calcul('anthropic'), /FOURNISSEUR_INCONNU/);
    await calcul('regles', 999999999);
    await asSuperuser();
    const [l] = await q(`select provider, duration_ms from public.ai_usage_ledger where user_id = $1 and provider = 'regles' order by created_at desc limit 1`, [SV]);
    assert.deepEqual([l.provider, l.duration_ms], ['regles', 86400000]);
    // Lignes existantes du registre : colonnes ajoutées à leur valeur neutre.
    await rejects(q(`insert into public.ai_usage_ledger (user_id, kind, provider) values ($1, 'lecture', 'anthropic')`, [SV]), /ai_usage_ledger_provider_connu/);
  });

  await test('calcul souverain : retour arrière (fonction et colonnes retirées, lignes et sommes intactes) puis réinstallation rejouable', async () => {
    const avant = await sommes();
    await asSuperuser();
    await db.exec(RETOUR);
    await db.exec(RETOUR);
    const [r] = await q(`select to_regprocedure('public.ai_usage_calcul(uuid, uuid, text, text, text, integer, integer, integer)') as f,
        (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'ai_usage_ledger' and column_name in ('provider', 'input_tokens', 'output_tokens', 'duration_ms')) as cols`);
    assert.deepEqual([r.f, r.cols], [null, 0]);
    assert.deepEqual(await sommes(), avant);
    await db.exec(MIG);
    await db.exec(MIG);
    await asService();
    await calcul();
    assert.equal((await sommes()).n, avant.n + 1);
  });
}

console.log('\nRAG — index de passages par compte, recherche hybride (20261204120000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261204120000_max_rag.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261204120000_max_rag.down.sql'), 'utf8');
  const T = await newUser('rag-titulaire@test.fr');
  const X = await newUser('rag-autre@test.fr');
  const M = await newUser('rag-membre@test.fr');
  await subscribe(T, 'business-pme-20');
  const dT = await insertDossier(T, { title: 'Loyers impayés' });
  const dT2 = await insertDossier(T, { title: 'Autre dossier de T' });
  const dX = await insertDossier(X, { title: 'Dossier de X' });
  const pT = await addPiece(T, dT, 'bail-commercial.pdf');
  const pT2 = await addPiece(T, dT, 'relance-loyer.pdf');
  const pX = await addPiece(X, dX, 'facture-x.pdf');
  const lecture = (resume) => JSON.stringify({ summary: resume, amounts: [{ label: 'loyer', amount: 1200, currency: 'EUR', evidence: [{ page: 2, quote: 'loyer mensuel' }] }] });
  const extraction = async (user, d, doc, resume) => {
    await asSuperuser();
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, data) values ($1, $2, $3, 'ok', $4)
             on conflict (document_id) do update set data = excluded.data, status = 'ok'`, [d, user, doc, lecture(resume)]);
    return (await q(`select md5(data::text) as v from public.ai_extractions where document_id = $1`, [doc]))[0].v;
  };
  // Ce que fait max-index (rag.ts) : passages découpés, envoyés au rôle serveur.
  const indexer = async (source, ref, version, morceaux) => {
    await asSuperuser();
    return (await q('select public.max_index_remplacer($1, $2, $3, $4::jsonb) as n', [source, ref, version, JSON.stringify(morceaux)]))[0].n;
  };
  const chercher = async (user, requete, dossier = null) => {
    await asUser(user);
    return q('select texte, source, dossier_id, document_id, page, libelle, score from public.max_search($1, null, $2, 8)', [requete, dossier]);
  };
  // Les lectures d'un dossier ne sont indexées qu'une fois une analyse publiée (même règle que l'interface).
  const publier = async (user, d, revision = 1, statut = 'published') => {
    await asSuperuser();
    await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status) values ($1, $2, $3, '{"summary_long":"synthèse"}', $4)`, [d, user, revision, statut]);
  };
  await publier(T, dT);
  await publier(X, dX);
  const vT = await extraction(T, dT, pT, 'Bail commercial signé avec la SCI Les Tilleuls');
  const vT2 = await extraction(T, dT, pT2, 'Relance pour loyer impayé de mars');
  const vX = await extraction(X, dX, pX, 'Facture de X, loyer impayé confidentiel');
  await indexer('extraction', pT, vT, [{ texte: 'Bail commercial signé avec la SCI Les Tilleuls', page: 1 }, { texte: 'Loyer mensuel de 1 200 euros', page: 2 }]);
  await indexer('extraction', pT2, vT2, [{ texte: 'Relance pour loyer impayé de mars : 1 200 euros restent dus', page: 1 }]);
  await indexer('extraction', pX, vX, [{ texte: 'Facture de X : loyer impayé confidentiel', page: 1 }]);
  await indexer('connaissance', 'recouvrement', '2026-11-30.1', [{ texte: 'Recouvrement — une relance amiable précède la mise en demeure en cas de loyer impayé.', libelle: 'Recouvrement' }]);

  await test('index : passages rattachés à la pièce, la page et le compte ; nom de pièce imposé par la base', async () => {
    await asSuperuser();
    const rows = await q(`select user_id, dossier_id, document_id, page, libelle from public.max_chunks where ref = $1 order by page`, [pT]);
    assert.deepEqual(rows.map((r) => [r.user_id, r.dossier_id, r.document_id, r.page, r.libelle]), [[T, dT, pT, 1, 'bail-commercial.pdf'], [T, dT, pT, 2, 'bail-commercial.pdf']]);
    const [k] = await q(`select user_id, dossier_id, libelle from public.max_chunks where source = 'connaissance'`);
    assert.deepEqual([k.user_id, k.dossier_id, k.libelle], [null, null, 'Recouvrement']);
  });

  await test('recherche : plein texte français (pluriels, accents), passages du titulaire et connaissance partagée', async () => {
    const r = await chercher(T, 'Quels loyers impayés ?', dT);
    assert.ok(r.length >= 2);
    assert.equal(r[0].source, 'extraction');
    assert.ok(r.some((h) => h.source === 'connaissance'), 'la base de connaissances est consultée');
    assert.ok(r.every((h) => h.source === 'connaissance' || h.dossier_id === dT));
    assert.ok(!r.some((h) => /confidentiel/.test(h.texte)), 'jamais le passage d’un autre compte');
    const hit = r.find((h) => h.document_id === pT2);
    assert.deepEqual([hit.page, hit.libelle], [1, 'relance-loyer.pdf']);
  });

  await test('isolation entre comptes : table, recherche sur tous les dossiers, dossier d’autrui refusé AVANT lecture', async () => {
    await asUser(X);
    const vus = await q(`select texte, source from public.max_chunks`);
    assert.ok(vus.every((h) => h.source === 'connaissance' || /confidentiel/.test(h.texte)), 'X ne lit que les siens et la connaissance');
    const tout = await chercher(X, 'bail commercial loyer');
    assert.ok(!tout.some((h) => h.dossier_id === dT || h.dossier_id === dT2));
    await rejects(chercher(X, 'loyer', dT), /DOSSIER_INTROUVABLE/);
    await asAnon();
    await rejects(q(`select * from public.max_search('loyer', null, null, 5)`), /permission denied/);
    await rejects(q('select id from public.max_chunks'), /permission denied/);
  });

  await test('membre actif : lit les passages du dossier du titulaire ; révoqué : plus rien', async () => {
    await asSuperuser();
    const [m] = await q(`insert into public.account_members (owner_id, member_id, email, role, status, accepted_at) values ($1, $2, 'rag-membre@test.fr', 'lecteur', 'actif', now()) returning id`, [T, M]);
    const r = await chercher(M, 'loyer impayé', dT);
    assert.ok(r.some((h) => h.document_id === pT2));
    assert.ok((await chercher(M, 'loyer impayé')).every((h) => h.source === 'connaissance'), 'sans dossier : seulement ses propres passages');
    await asSuperuser();
    await q(`update public.account_members set status = 'revoque' where id = $1`, [m.id]);
    await rejects(chercher(M, 'loyer', dT), /DOSSIER_INTROUVABLE/);
    await asUser(M);
    assert.ok((await q('select source from public.max_chunks')).every((h) => h.source === 'connaissance'));
  });

  await test('écriture fermée aux comptes : ni insertion, ni modification, ni fonctions d’indexation', async () => {
    await asUser(T);
    await rejects(q(`insert into public.max_chunks (user_id, dossier_id, source, ref, texte, empreinte, version) values ($1, $2, 'analyse', $3, 'glissé', md5('x'), 'r1')`, [T, dT, dT]), /permission denied/);
    await rejects(q(`update public.max_chunks set texte = 'piraté'`), /permission denied/);
    await rejects(q(`delete from public.max_chunks`), /permission denied/);
    for (const f of [`max_index_remplacer('connaissance', 'x', '1', '[]')`, `max_index_source('extraction', '${pT}')`, `max_index_a_faire(5)`, `max_index_vecteurs('[]')`, `max_index_appeler('{}')`]) {
      await rejects(q(`select public.${f}`), /permission denied/);
    }
  });

  await test('fusion RRF : un passage classé par les deux recherches passe devant le premier d’une seule', async () => {
    await asSuperuser();
    const [r] = await q('select public.max_rrf(1, null) as seul, public.max_rrf(2, 2) as deux, public.max_rrf(null, null) as rien, public.max_rrf(1, 1) as premier');
    assert.ok(r.deux > r.seul);
    assert.equal(r.rien, 0);
    assert.ok(Math.abs(r.premier - 2 / 61) < 1e-12);
    const res = await chercher(T, 'loyer impayé mars relance', dT);
    assert.equal(res[0].document_id, pT2, 'le passage le plus proche d’abord');
    assert.ok(res.every((h, i) => i === 0 || res[i - 1].score >= h.score));
  });

  await test('dédoublonnage par empreinte, réindexation à chaque révision, version périmée ignorée', async () => {
    await asSuperuser();
    const avant = (await q(`select id from public.max_chunks where ref = $1 and page = 1`, [pT]))[0].id;
    const n = await indexer('extraction', pT, vT, [{ texte: 'Bail commercial signé avec la SCI Les Tilleuls', page: 1 }, { texte: 'Bail commercial signé avec la SCI Les Tilleuls', page: 1 }, { texte: 'Loyer mensuel de 1 200 euros', page: 2 }]);
    assert.equal(n, 2, 'doublon écarté');
    assert.equal((await q(`select id from public.max_chunks where ref = $1 and page = 1`, [pT]))[0].id, avant, 'passage identique conservé, pas recréé');
    const v2 = await extraction(T, dT, pT, 'Avenant au bail : loyer porté à 1 300 euros');
    assert.equal(await indexer('extraction', pT, vT, [{ texte: 'ancien', page: 1 }]), -1, 'révision dépassée : rien n’est écrit');
    assert.equal(await indexer('extraction', pT, v2, [{ texte: 'Avenant au bail : loyer porté à 1 300 euros', page: 3 }]), 1);
    const rows = await q(`select texte, version from public.max_chunks where ref = $1`, [pT]);
    assert.deepEqual(rows.map((r) => [r.texte, r.version]), [['Avenant au bail : loyer porté à 1 300 euros', v2]], 'anciens passages supprimés');
    await rejects(indexer('extraction', pT, v2, [{ texte: 'x'.repeat(10) }].concat(Array(2001).fill({ texte: 'y' }))), /ENTREE_INVALIDE/);
  });

  await test('rattrapage : liste les sources non indexées dans leur version ; analyse publiée seulement', async () => {
    await asSuperuser();
    const pT3 = await addPiece(T, dT, 'quittance.pdf');
    await asSuperuser();
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, data) values ($1, $2, $3, 'ok', '{"summary":"quittance"}')`, [dT, T, pT3]);
    // Dossier dont l'analyse n'est PAS publiée : ni son analyse ni ses lectures ne sont indexées ni retrouvables.
    const dS = await insertDossier(T, { title: 'Sans analyse publiée' });
    const pS = await addPiece(T, dS, 'sans-analyse.pdf');
    const vS = await extraction(T, dS, pS, 'Lecture d’un dossier sans analyse publiée');
    await publier(T, dS, 1, 'pending');
    let todo = await q('select source, ref from public.max_index_a_faire(50)');
    assert.ok(todo.some((t) => t.source === 'extraction' && t.ref === pT3));
    assert.ok(!todo.some((t) => t.source === 'analyse' && t.ref === dS), 'analyse non publiée : jamais indexée');
    assert.ok(!todo.some((t) => t.ref === pS), 'lecture d’un dossier sans analyse publiée : jamais indexée');
    assert.equal((await q('select public.max_index_source($1, $2) as s', ['analyse', dS]))[0].s, null);
    assert.equal((await q('select public.max_index_source($1, $2) as s', ['extraction', pS]))[0].s, null);
    assert.equal(await indexer('extraction', pS, vS, [{ texte: 'Lecture sans analyse publiée', page: 1 }]), 0, 'rien n’est écrit');
    assert.equal((await chercher(T, 'lecture analyse publiée', dS)).filter((h) => h.source !== 'connaissance').length, 0, 'rien n’est retrouvé');
    await asSuperuser();
    await q(`update public.ai_analyses set review_status = 'published' where dossier_id = $1`, [dS]);
    const src = (await q('select public.max_index_source($1, $2) as s', ['analyse', dS]))[0].s;
    assert.equal(src.version, 'r1');
    todo = await q('select source, ref from public.max_index_a_faire(50)');
    assert.ok(todo.some((t) => t.source === 'extraction' && t.ref === pS), 'publiée : ses lectures sont à indexer');
    assert.equal(await indexer('extraction', pS, vS, [{ texte: 'Lecture sans analyse publiée', page: 1 }]), 1);
    assert.equal(await indexer('analyse', dS, 'r1', [{ texte: 'Synthèse : loyers impayés depuis mars', document_id: pS, page: 1 }, { texte: 'Fait cité depuis une pièce d’autrui', document_id: pX }]), 2);
    const cites = await q(`select document_id from public.max_chunks where source = 'analyse' and ref = $1 order by document_id nulls first`, [dS]);
    assert.deepEqual(cites.map((c) => c.document_id), [null, pS], 'pièce d’un autre dossier jamais rattachée');
    todo = await q('select source, ref from public.max_index_a_faire(50)');
    assert.ok(!todo.some((t) => t.source === 'analyse' && t.ref === dS));
    await q(`update public.ai_analyses set review_status = 'rejected' where dossier_id = $1`, [dS]);
    assert.equal((await q(`select count(*)::int as n from public.max_chunks where dossier_id = $1`, [dS]))[0].n, 0, 'dépubliée : passages de l’analyse ET des lectures supprimés');
  });

  await test('déclencheurs : appel de max-index (coffre) ; lecture en échec, pièce ou dossier à la corbeille : passages supprimés', async () => {
    await asSuperuser();
    await q(`update vault.decrypted_secrets set decrypted_secret = 'https://recette-exemple.supabase.co/functions/v1' where name = 'clairdossier_functions_url'`);
    await q(`update vault.decrypted_secrets set decrypted_secret = 'jeton-serveur' where name = 'clairdossier_ai_worker_token'`);
    const v = await extraction(T, dT, pT2, 'Relance pour loyer impayé de mars (relue)');
    const [c] = await q(`select url, body from net.calls where url like '%/max-index' order by id desc limit 1`);
    assert.deepEqual([c.url, c.body], ['https://recette-exemple.supabase.co/functions/v1/max-index', { source: 'extraction', ref: pT2 }]);
    await indexer('extraction', pT2, v, [{ texte: 'Relance relue', page: 1 }]);
    await q(`update public.ai_extractions set status = 'error' where document_id = $1`, [pT2]);
    assert.equal((await q(`select count(*)::int as n from public.max_chunks where ref = $1`, [pT2]))[0].n, 0, 'lecture en échec : purge');
    await q(`update public.ai_extractions set status = 'ok' where document_id = $1`, [pT2]);
    const v3 = (await q(`select md5(data::text) as v from public.ai_extractions where document_id = $1`, [pT2]))[0].v;
    await indexer('extraction', pT2, v3, [{ texte: 'Relance relue', page: 1 }]);
    await asUser(T);
    await q(`update public.dossier_documents set deleted_at = now() where id = $1`, [pT2]);
    await asSuperuser();
    assert.equal((await q(`select count(*)::int as n from public.max_chunks where document_id = $1`, [pT2]))[0].n, 0, 'pièce à la corbeille : purge');
    assert.equal(await indexer('extraction', pT2, v3, [{ texte: 'Relance relue', page: 1 }]), 0, 'source disparue : rien n’est réécrit');
    await asUser(T);
    await q(`update public.dossiers set deleted_at = now() where id = $1`, [dT]);
    await asSuperuser();
    assert.equal((await q(`select count(*)::int as n from public.max_chunks where dossier_id = $1`, [dT]))[0].n, 0, 'dossier à la corbeille : purge');
    await q(`update vault.decrypted_secrets set decrypted_secret = null`);
  });

  await test('suppressions définitives en cascade : dossier, pièce, compte (effacement du compte vide l’index)', async () => {
    const d = await insertDossier(T, { title: 'Éphémère' });
    await publier(T, d);
    const p = await addPiece(T, d, 'ephemere.pdf');
    const v = await extraction(T, d, p, 'éphémère');
    await indexer('extraction', p, v, [{ texte: 'Passage éphémère', page: 1 }]);
    await asSuperuser();
    await q(`delete from public.dossier_documents where id = $1`, [p]);
    assert.equal((await q(`select count(*)::int as n from public.max_chunks where ref = $1`, [p]))[0].n, 0);
    const p2 = await addPiece(T, d, 'ephemere2.pdf');
    const v2 = await extraction(T, d, p2, 'éphémère 2');
    await indexer('extraction', p2, v2, [{ texte: 'Passage éphémère 2', page: 1 }]);
    await asSuperuser();
    await q(`delete from public.dossiers where id = $1`, [d]);
    assert.equal((await q(`select count(*)::int as n from public.max_chunks where dossier_id = $1`, [d]))[0].n, 0);
    assert.ok((await q(`select count(*)::int as n from public.max_chunks where user_id = $1`, [X]))[0].n > 0);
    await q(`delete from auth.users where id = $1`, [X]);
    assert.equal((await q(`select count(*)::int as n from public.max_chunks where user_id = $1`, [X]))[0].n, 0, 'compte effacé : index vidé');
  });

  await test('sans pgvector (PGlite) : plan C plein texte, aucun vecteur demandé ; retour arrière propre et rejouable', async () => {
    await asSuperuser();
    assert.equal((await q('select public.max_vecteur_type() as t'))[0].t, null);
    assert.equal((await q(`select count(*)::int as n from public.max_index_sans_vecteur(10)`))[0].n, 0);
    assert.equal((await q(`select public.max_index_vecteurs('[{"id":"00000000-0000-0000-0000-000000000000","embedding":[0.1]}]') as n`))[0].n, 0);
    await db.exec(RETOUR);
    const [r] = await q(`select to_regclass('public.max_chunks') as t, to_regprocedure('public.max_search(text, text, uuid, integer)') as s, to_regprocedure('public.max_rrf(integer, integer, integer)') as f`);
    assert.deepEqual([r.t, r.s, r.f], [null, null, null]);
    assert.equal((await q(`select count(*)::int as n from public.ai_extractions where document_id = $1`, [pT]))[0].n, 1, 'les lectures d’origine restent');
    await db.exec(RETOUR);
    await db.exec(MIG);
    await db.exec(MIG);
    await asSuperuser();
    const vNow = (await q(`select md5(data::text) as v from public.ai_extractions where document_id = $1`, [pT]))[0].v;
    await asUser(T);
    await q(`update public.dossiers set deleted_at = null where id = $1`, [dT]);
    await asSuperuser();
    assert.equal((await q('select deleted_at from public.dossiers where id = $1', [dT]))[0].deleted_at, null, 'dossier restauré par son titulaire');
    assert.ok((await q('select source, ref from public.max_index_a_faire(200)')).some((t) => t.ref === pT), 'réinstallé : tout est à réindexer');
    await indexer('extraction', pT, vNow, [{ texte: 'Avenant au bail', page: 3 }]);
    assert.equal((await chercher(T, 'avenant', dT)).length, 1);
  });
}

console.log('\nStudio — documents de travail de Max, versionnés, réservés au titulaire (20261204130000)');
{
  const MIG = readFileSync(join(root, 'supabase', 'migrations', '20261204130000_max_studio.sql'), 'utf8');
  const RETOUR = readFileSync(join(root, 'supabase', 'rollback', '20261204130000_max_studio.down.sql'), 'utf8');
  const T = await newUser('studio-titulaire@test.fr');
  const X = await newUser('studio-autre@test.fr');
  const M = await newUser('studio-membre@test.fr');
  const dossier = await insertDossier(T, { title: 'Chantier Studio' });
  const autre = await insertDossier(X, { title: 'Dossier de X (Studio)' });
  await asSuperuser();
  await q(`insert into public.account_members (owner_id, member_id, email, role, status, accepted_at) values ($1, $2, 'studio-membre@test.fr', 'editeur', 'actif', now())`, [T, M]);
  const contenu = JSON.stringify({ titre: 'Relevé des factures', sections: [], tableaux: [{ titre: 'Factures', colonnes: ['Date', 'Montant'], lignes: [['12/03/2026', '1 200 €']] }], evenements: [], champs: [] });
  const ajouter = (d, { serie = null, type = 'tableau', titre = 'Relevé des factures', c = contenu, chemin = null, idem = null, version = 1 } = {}) =>
    q(`insert into public.max_artefacts (serie, dossier_id, titre, type, contenu, chemin, idem, version) values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5::jsonb, $6, $7, $8) returning id, serie, version, user_id`, [serie, d, titre, type, c, chemin, idem, version]);
  const effacer = (sql, params) => q(`delete ${sql}`, params);

  await test('studio : versions attribuées par la base, série cohérente, aucune modification d’une version', async () => {
    await asUser(T);
    const [v1] = await ajouter(dossier, { idem: 'artefact:tableau:abc' });
    assert.deepEqual([v1.version, v1.user_id], [1, T]);
    const [v2] = await ajouter(dossier, { serie: v1.serie, version: 99 });
    assert.equal(v2.version, 2, 'la version demandée par le client est ignorée');
    await rejects(ajouter(dossier, { serie: v1.serie, type: 'rapport' }), /SERIE_INVALIDE/);
    await rejects(ajouter(dossier, { idem: 'artefact:tableau:abc' }), /duplicate|unique/);
    await rejects(q(`update public.max_artefacts set titre = 'changé' where id = $1`, [v1.id]), /permission denied/);
    assert.equal((await q('select titre from public.max_artefacts where id = $1', [v1.id]))[0].titre, 'Relevé des factures');
    assert.deepEqual((await q('select version from public.max_artefacts where serie = $1 order by version', [v1.serie])).map((r) => r.version), [1, 2]);
  });

  await test('studio : contenu, type, titre et chemin validés par la base', async () => {
    await asUser(T);
    await rejects(ajouter(dossier, { c: '[1,2]' }), /check/);
    await rejects(ajouter(dossier, { c: JSON.stringify({ titre: 'x'.repeat(200001) }) }), /check/);
    await rejects(ajouter(dossier, { type: 'script' }), /check/);
    await rejects(ajouter(dossier, { titre: 'ligne\ncachée' }), /check/);
    await rejects(ajouter(dossier, { chemin: `${X}/${autre}/max-studio/a.xlsx` }), /CHEMIN_INVALIDE/);
    await rejects(ajouter(dossier, { chemin: `${T}/${dossier}/max-studio/../../x` }), /check/);
    const [ok] = await ajouter(dossier, { chemin: `${T}/${dossier}/max-studio/f.xlsx` });
    assert.equal(ok.version, 1);
  });

  await test('studio : isolation — autre compte, membre du compte, anonyme ; dossier à la corbeille refusé', async () => {
    await asUser(T);
    const [serieT] = await q('select serie from public.max_artefacts limit 1');
    const avant = (await q('select id from public.max_artefacts')).length;
    await asUser(X);
    assert.equal((await q('select id from public.max_artefacts')).length, 0, 'rien du titulaire');
    await rejects(ajouter(dossier), /row-level security/);
    await rejects(q(`insert into public.max_artefacts (serie, user_id, dossier_id, titre, type, contenu) values (gen_random_uuid(), $1, $2, 'glissé', 'rapport', '{}')`, [T, dossier]), /row-level security/);
    await rejects(ajouter(autre, { serie: serieT.serie }), /SERIE_INVALIDE/);
    await effacer('from public.max_artefacts');
    await asUser(M);
    assert.equal((await q('select id from public.max_artefacts')).length, 0, 'jamais partagé avec un membre');
    await asAnon();
    await rejects(q('select id from public.max_artefacts'), /permission denied/);
    await asUser(T);
    assert.equal((await q('select id from public.max_artefacts')).length, avant, 'intact après les tentatives');
    await asSuperuser();
    // Mise à la corbeille directe (les gardes réservent deleted_at à l'administration et au serveur).
    await db.exec('set session_replication_role = replica');
    await q('update public.dossiers set deleted_at = now() where id = $1', [autre]);
    await db.exec('set session_replication_role = origin');
    assert.notEqual((await q('select deleted_at from public.dossiers where id = $1', [autre]))[0].deleted_at, null);
    await asUser(X);
    await rejects(ajouter(autre), /row-level security/);
  });

  await test('studio : le titulaire supprime ses versions ; suppression en cascade avec le dossier', async () => {
    await asUser(T);
    const [v] = await ajouter(dossier, { titre: 'À supprimer' });
    await effacer('from public.max_artefacts where id = $1', [v.id]);
    assert.equal((await q('select id from public.max_artefacts where id = $1', [v.id])).length, 0);
    const d2 = await insertDossier(T, { title: 'Dossier éphémère' });
    await asUser(T);
    await ajouter(d2);
    await asSuperuser();
    await effacer('from public.dossiers where id = $1', [d2]);
    assert.equal((await q('select count(*)::int as n from public.max_artefacts where dossier_id = $1', [d2]))[0].n, 0);
  });

  await test('studio : retour arrière puis réinstallation rejouable', async () => {
    await asSuperuser();
    await db.exec(RETOUR);
    const [r] = await q(`select to_regclass('public.max_artefacts') as t, to_regprocedure('public.max_artefacts_avant()') as f`);
    assert.deepEqual([r.t, r.f], [null, null]);
    await db.exec(RETOUR);
    await db.exec(MIG);
    await db.exec(MIG);
    await asUser(T);
    const [v] = await ajouter(dossier);
    assert.equal(v.version, 1);
  });
}

console.log('\nPerf — reprise des pauses de plafond, lecture par règles hors quota, index des réceptions (20261205110000 → 20261205130000)');
{
  const lire = (dossier, f) => readFileSync(join(root, 'supabase', dossier, f), 'utf8');
  const REPRISE = lire('migrations', '20261205110000_ia_reprise_quota.sql');
  const REPRISE_RETOUR = lire('rollback', '20261205110000_ia_reprise_quota.down.sql');
  const REGLES = lire('migrations', '20261205120000_ia_regles_hors_quota.sql');
  const REGLES_RETOUR = lire('rollback', '20261205120000_ia_regles_hors_quota.down.sql');
  const INDEX = lire('migrations', '20261205130000_index_inbound_emails_dossier.sql');
  const INDEX_RETOUR = lire('rollback', '20261205130000_index_inbound_emails_dossier.down.sql');
  await asSuperuser();
  // Des blocs précédents ont rejoué 20261130170000 (ai_usage_record) : état de production = ces migrations en dernier.
  await db.exec(REGLES);
  await db.exec(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);

  const reprendre = async () => { await asSuperuser(); return (await q('select public.ai_resume_quota_paused() as n'))[0].n; };
  const ouverts = async (doc) => {
    await asSuperuser();
    return (await q(`select count(*)::int as n from public.ai_jobs where document_id = $1 and kind = 'extract' and status in ('queued', 'running')`, [doc]))[0].n;
  };
  const moisDernier = `date_trunc('month', now()) - interval '3 days'`;
  /** Dossier activé dont toutes les lectures sont en échec, avec le motif donné pour chaque pièce. */
  const dossierEnPause = async (u, titre, motifs) => {
    await subscribe(u, 'essentiel', { status: 'active' }); // 50 pages par mois
    const d = await insertDossier(u, { title: titre });
    await asUser(u);
    await q(`select public.enable_ai_processing($1, 'ia-2026-11')`, [d]);
    const pieces = [];
    for (const [i, motif] of motifs.entries()) pieces.push({ id: await addPiece(u, d, `p${i}.pdf`), motif });
    await asSuperuser();
    for (const p of pieces) {
      await q(`update public.ai_jobs set status = 'failed', attempts = 1, last_error = $2, lease_until = null,
                      created_at = ${moisDernier}, updated_at = ${moisDernier}, finished_at = ${moisDernier}
                where document_id = $1 and kind = 'extract'`, [p.id, p.motif]);
    }
    await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where dossier_id = $1 and kind = 'consolidate'`, [d]);
    return { d, pieces: pieces.map((p) => p.id) };
  };
  const PAGES = 'BUDGET: pages IA incluses dans l’offre épuisées pour ce mois — traitement suspendu, documents et résultats conservés';

  const R = await newUser('reprise-quota@test.fr');
  const { d: DR, pieces: [pPause, pLue, pEssai, pSupprimee, pRefus] } = await dossierEnPause(R, 'Reprise des pauses', [
    PAGES, PAGES, 'BUDGET: essai gratuit (BUDGET_ESSAI_EPUISE) — traitement suspendu, documents et résultats conservés',
    PAGES, 'refus du modèle',
  ]);
  // Pièce lue depuis la pause, et pièce mise à la corbeille.
  await asService();
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, pages, cost_cents) values ($1, $2, $3, 'ok', 'modele-test', 1, 0)`, [DR, R, pLue]);
  await asSuperuser();
  await q('update public.dossier_documents set deleted_at = now() where id = $1', [pSupprimee]);
  await q(`update public.ai_jobs set status = 'cancelled', finished_at = now() where dossier_id = $1 and kind = 'consolidate' and status = 'queued'`, [DR]);

  // Compte dont le quota est encore épuisé ce mois-ci (50 pages lues).
  const R2 = await newUser('reprise-epuise@test.fr');
  const { d: DR2, pieces: [pEpuise] } = await dossierEnPause(R2, 'Quota épuisé', [PAGES]);
  await asSuperuser();
  await q(`insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, model) values ($1, $2, 'lecture', 50, 'modele-test')`, [R2, DR2]);

  await test('reprise : seule la pièce encore présente, non lue, en pause de plafond d’un compte avec du quota repart en lecture', async () => {
    assert.equal(await reprendre(), 1);
    assert.deepEqual(
      [await ouverts(pPause), await ouverts(pLue), await ouverts(pEssai), await ouverts(pSupprimee), await ouverts(pRefus), await ouverts(pEpuise)],
      [1, 0, 0, 0, 0, 0], 'lue depuis, essai gratuit, à la corbeille, échec ordinaire, quota épuisé : rien');
    assert.equal(await openJobs(DR, 'consolidate'), 1, 'synthèse redemandée une fois');
    assert.equal(await openJobs(DR2, 'consolidate'), 0);
    // Aucun travail existant n'est réécrit : l'historique des pauses reste lisible.
    assert.equal((await q(`select count(*)::int as n from public.ai_jobs where dossier_id = $1 and kind = 'extract' and status = 'failed'`, [DR]))[0].n, 5);
    // Aucun plafond touché : le quota du compte épuisé refuse toujours une page.
    await asService();
    assert.equal((await q('select public.ai_quota_allows_pages($1, 1) as a', [R2]))[0].a, false);
  });

  await test('reprise : deux appels ne créent aucun doublon ; un quota renouvelé (mois suivant) reprend la pièce', async () => {
    assert.equal(await reprendre(), 0, 'le dernier travail de la pièce est désormais en file');
    assert.equal(await ouverts(pPause), 1);
    assert.equal((await q(`select count(*)::int as n from public.ai_jobs where document_id = $1 and kind = 'extract'`, [pPause]))[0].n, 2);
    // Mois suivant pour le compte épuisé : sa consommation passe au mois précédent.
    await q(`update public.ai_usage_ledger set created_at = ${moisDernier} where user_id = $1`, [R2]);
    assert.equal(await reprendre(), 1);
    assert.deepEqual([await ouverts(pEpuise), await ouverts(pPause)], [1, 1]);
    assert.equal(await reprendre(), 0);
  });

  await test('reprise : la pièce remise en pause par le worker repart au passage suivant ; dossier clos → rien', async () => {
    await asSuperuser();
    await q(`update public.ai_jobs set status = 'failed', finished_at = now(), last_error = $2 where document_id = $1 and status = 'queued'`, [pPause, PAGES]);
    assert.equal(await reprendre(), 1);
    assert.equal(await ouverts(pPause), 1);
    await q(`update public.ai_jobs set status = 'failed', finished_at = now(), last_error = $2 where document_id = $1 and status = 'queued'`, [pPause, PAGES]);
    await q(`update public.ai_jobs set status = 'cancelled' where dossier_id = $1 and status in ('queued', 'running')`, [DR]);
    await q(`update public.dossiers set status = 'archive' where id = $1`, [DR]);
    assert.equal((await q('select public.dossier_is_closed($1) as c', [DR]))[0].c, true);
    await reprendre();
    assert.equal(await ouverts(pPause), 0, 'ai_enqueue garde ses contrôles (dossier clos)');
  });

  await test('reprise : réservée au serveur (ni client ni anonyme) ; retour arrière puis réinstallation rejouables', async () => {
    await asUser(R);
    await rejects(q('select public.ai_resume_quota_paused()'), /permission denied/);
    await asAnon();
    await rejects(q('select public.ai_resume_quota_paused()'), /permission denied/);
    await asSuperuser();
    const [f] = await q(`select p.prosecdef as definer, p.proconfig as config from pg_proc p where p.oid = 'public.ai_resume_quota_paused()'::regprocedure`);
    assert.equal(f.definer, true);
    assert.ok(f.config.some((c) => c.startsWith('search_path=')), 'search_path fixé');
    await db.exec(REPRISE_RETOUR);
    await db.exec(REPRISE_RETOUR);
    assert.equal((await q(`select to_regprocedure('public.ai_resume_quota_paused()') as f`))[0].f, null);
    await db.exec(REPRISE);
    await db.exec(REPRISE);
    assert.equal(await reprendre(), 0);
  });

  // ── Lecture par règles : hors quota de pages ─────────────────────────────
  const L = await newUser('regles-quota@test.fr');
  await subscribe(L, 'essentiel', { status: 'active' });
  const DL = await insertDossier(L, { title: 'Lecture par règles' });
  const [L1, L2, L3] = [await addPiece(L, DL, 'r1.pdf'), await addPiece(L, DL, 'r2.pdf'), await addPiece(L, DL, 'r3.pdf')];
  // Une relecture = horodatage renouvelé (le worker écrit new Date()). L'horloge de PGlite est à la
  // milliseconde : deux écritures rapprochées auraient le même created_at et le registre y verrait, à
  // raison, une simple mise à jour. On force donc un horodatage strictement postérieur.
  const ecrireLecture = async (doc, model, pages, cost = 0) => {
    await asService();
    await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, pages, cost_cents, created_at)
             values ($1, $2, $3, 'ok', $4, $5, $6, clock_timestamp())
             on conflict (document_id) do update set model = excluded.model, pages = excluded.pages, cost_cents = excluded.cost_cents,
               created_at = greatest(excluded.created_at, public.ai_extractions.created_at + interval '1 millisecond')`,
    [DL, L, doc, model, pages, cost]);
  };
  const pagesLues = async () => { await asService(); return (await q('select pages_used from public.ai_quota_state($1)', [L]))[0].pages_used; };

  await test('règles : une lecture par règles (sans coût) ne compte aucune page ; une lecture par le modèle compte ; une relecture par le modèle compte', async () => {
    assert.equal(await pagesLues(), 0);
    await ecrireLecture(L1, 'regles', 5);
    assert.equal(await pagesLues(), 0, 'règles : aucune page IA');
    await ecrireLecture(L2, 'modele-test', 5);
    assert.equal(await pagesLues(), 5);
    await ecrireLecture(L1, 'modele-test', 5);
    assert.equal(await pagesLues(), 10, 'la pièce lue par règles puis par le modèle compte alors');
    await ecrireLecture(L3, 'regles', 4, 2);
    assert.equal(await pagesLues(), 14, 'une ligne « regles » qui porte un coût reste comptée');
  });

  await test('règles : retour arrière (règles comptées comme avant) puis réinstallation', async () => {
    await asSuperuser();
    await db.exec(REGLES_RETOUR);
    await q(`delete from public.ai_extractions where document_id = $1`, [L3]);
    await ecrireLecture(L3, 'regles', 3);
    assert.equal(await pagesLues(), 17, 'définition de 20261130170000 rétablie');
    await asSuperuser();
    await db.exec(REGLES);
    await db.exec(REGLES);
    await ecrireLecture(L3, 'regles', 3);
    assert.equal(await pagesLues(), 17);
  });

  // ── Index des réceptions par dossier ─────────────────────────────────────
  await test('réceptions : index (dossier_id, created_at desc) utilisé — parcours complet sans lui ; retour arrière rejouable', async () => {
    const E = await newUser('index-receptions@test.fr');
    const DE = await insertDossier(E, { title: 'Réceptions' });
    await asSuperuser();
    await q(`insert into public.inbound_emails (user_id, dossier_id, provider_email_id, created_at)
             select $1, case when g % 1000 = 0 then $2::uuid end, 'perf-' || g, now() - make_interval(secs => g)
               from generate_series(1, 5000) g`, [E, DE]);
    await db.exec('analyze public.inbound_emails');
    const plan = async () => (await q(`explain select created_at from public.inbound_emails where dossier_id = $1 order by created_at desc limit 1`, [DE]))
      .map((r) => r['QUERY PLAN']).join('\n');
    const [idx] = await q(`select indexdef from pg_indexes where schemaname = 'public' and indexname = 'inbound_emails_dossier_created_idx'`);
    assert.match(idx.indexdef, /\(dossier_id, created_at DESC\)/);
    assert.doesNotMatch(await plan(), /Seq Scan/);
    await db.exec(INDEX_RETOUR);
    await db.exec(INDEX_RETOUR);
    assert.match(await plan(), /Seq Scan/, 'sans index : parcours de toute la table');
    await db.exec(INDEX);
    await db.exec(INDEX);
    assert.doesNotMatch(await plan(), /Seq Scan/);
    await q(`delete from public.inbound_emails where provider_email_id like 'perf-%'`);
  });
}

console.log('\nPerf — échéance IA supprimée par une personne : jamais recréée (20261205140000)');
{
  const lire = (dossier, f) => readFileSync(join(root, 'supabase', dossier, f), 'utf8');
  const ECARTS = lire('migrations', '20261205140000_echeances_ecartees.sql');
  const ECARTS_RETOUR = lire('rollback', '20261205140000_echeances_ecartees.down.sql');
  const U = await newUser('echeances-ecartees@test.fr');
  const D = await insertDossier(U, { title: 'Échéances écartées' });
  const ecartees = async () => { await asSuperuser(); return (await q(`select ai_key from public.dossier_deadline_dismissals where dossier_id = $1 order by ai_key`, [D])).map((r) => r.ai_key); };
  const echeance = async (cle) => {
    await asSuperuser();
    return (await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date, ai_key) values ($1, $2, $3, '2026-12-10', $3) returning id`, [D, U, cle]))[0].id;
  };

  await test('suppression par le client → clé mémorisée ; retrait par le worker ou ligne manuelle → rien ; le client ne lit pas la table', async () => {
    const ia = await echeance('2026-12-10:paiement-loyer');
    const perimee = await echeance('2026-12-10:ancienne');
    await asUser(U);
    await q(`delete from public.dossier_deadlines where id = $1`, [ia]);
    await asSuperuser(); // le worker (sans auth.uid) retire une échéance périmée
    await q(`delete from public.dossier_deadlines where id = $1`, [perimee]);
    await asUser(U);
    const [man] = await q(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date) values ($1, $2, 'Manuelle', '2026-12-11') returning id`, [D, U]);
    await q(`delete from public.dossier_deadlines where id = $1`, [man.id]);
    await rejects(q(`select * from public.dossier_deadline_dismissals`), /permission denied/);
    assert.deepEqual(await ecartees(), ['2026-12-10:paiement-loyer']);
  });

  await test('suppression du dossier : clés effacées en cascade, aucune erreur ; retour arrière puis réinstallation rejouables', async () => {
    await asSuperuser();
    await q(`delete from public.dossiers where id = $1`, [D]);
    assert.equal((await q(`select count(*)::int as n from public.dossier_deadline_dismissals where dossier_id = $1`, [D]))[0].n, 0);
    await db.exec(ECARTS_RETOUR);
    await db.exec(ECARTS_RETOUR);
    assert.equal((await q(`select to_regclass('public.dossier_deadline_dismissals') as t`))[0].t, null);
    await db.exec(ECARTS);
    await db.exec(ECARTS);
    assert.ok((await q(`select to_regclass('public.dossier_deadline_dismissals') as t`))[0].t);
  });
}

// ── Invariant global d'isolation : toutes les tables publiques, tous les profils ──
// Joué en dernier, sur toutes les données laissées par la suite (dossiers, pièces, travaux,
// analyses, livrables, échéances, Max, Storage…). Une politique trop large ajoutée à N'IMPORTE
// QUELLE table (actuelle ou future) fait échouer ce test, sans qu'il faille l'y énumérer.
console.log('\nIsolation globale — chaque client ne lit que ses lignes (ou celles d’un compte dont il est membre actif)');
{
  const PROFILS = ['pme', 'artisan', 'entreprise-individuelle', 'profession-liberale', 'particulier', 'autre'];
  const PUBLIQUES = new Set(['plan_entitlements']); // catalogue des offres : public par conception
  // Ligne légitime pour le lecteur (p_ok = lui-même + titulaires dont il est membre actif, p_moi = lui-même).
  const legitime = (table, cols) => {
    if (cols.includes('user_id')) return 'user_id::text = any(p_ok)';
    if (table === 'profiles') return 'id::text = any(p_ok)';
    if (table === 'account_members') return 'owner_id::text = p_moi or member_id::text = p_moi';
    if (table === 'trial_slots') return 'exists (select 1 from public.trial_accounts a where a.id = trial_id and a.user_id::text = any(p_ok))';
    if (cols.includes('dossier_id')) return 'exists (select 1 from public.dossiers d where d.id = dossier_id and d.user_id::text = any(p_ok))';
    return 'false'; // table interne : aucune ligne visible d'un client
  };

  await test('RLS active sur toutes les tables du schéma public', async () => {
    await asSuperuser();
    const tables = await q(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
                            where n.nspname = 'public' and c.relkind in ('r', 'p')`);
    assert.ok(tables.length >= 60, `inventaire trop court (${tables.length})`);
    assert.deepEqual(tables.filter((t) => !t.relrowsecurity).map((t) => t.relname), []);
  });

  await test('tous profils : aucun client ne lit la ligne ou le fichier d’un autre compte, sur aucune table', async () => {
    // Un compte de chaque profil, avec dossier, pièce et fichier, en plus des comptes de la suite.
    for (const p of PROFILS) {
      const u = await newUser(`isolation-${p}@test.local`, { meta: { company_type: p, first_name: 'Iso', last_name: p } });
      const d = await insertDossier(u, { title: `Dossier ${p}` });
      await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'piece.pdf', 'piece')`,
        [d, u, `${u}/${d}/piece.pdf`]);
      await asSuperuser();
      await q(`insert into storage.objects (bucket_id, name, owner) values ('documents', $1, $2)`, [`${u}/${d}/piece.pdf`, u]);
    }
    await asSuperuser();
    const [{ n: profils }] = await q(`select count(distinct company_type)::int as n from public.profiles where company_type = any($1)`, [PROFILS]);
    assert.equal(profils, PROFILS.length, 'chaque profil est représenté');
    const tables = await q(`select c.relname as t, array_agg(k.column_name::text) as cols
                            from pg_class c join pg_namespace n on n.oid = c.relnamespace
                            join information_schema.columns k on k.table_schema = 'public' and k.table_name = c.relname
                            where n.nspname = 'public' and c.relkind in ('r', 'p') group by c.relname order by 1`);
    const lecteurs = await q(`select u.id::text as id,
                                array_cat(array[u.id::text], coalesce((select array_agg(m.owner_id::text) from public.account_members m
                                                                       where m.member_id = u.id and m.status = 'actif'), '{}')) as ok
                              from auth.users u where not exists (select 1 from public.app_admins a where a.user_id = u.id)`);
    assert.ok(lecteurs.length > 100, `trop peu de comptes (${lecteurs.length})`);
    const fuites = [];
    let lignesPropres = 0;
    for (const { id, ok } of lecteurs) {
      await asUser(id);
      for (const { t, cols } of tables) {
        if (PUBLIQUES.has(t)) continue;
        try {
          const [r] = await q(`select count(*) filter (where ${legitime(t, cols)})::int as propres,
                                      count(*) filter (where not coalesce(${legitime(t, cols)}, false))::int as autrui
                               from public.${t} cross join (select $1::text[] as p_ok, $2::text as p_moi) p`, [ok, id]);
          lignesPropres += r.propres;
          if (r.autrui) fuites.push(`${id.slice(0, 8)} lit ${r.autrui} ligne(s) d’autrui dans ${t}`);
        } catch (e) {
          if (!/permission denied/.test(e.message)) throw e; // pas de droit SELECT : rien de lisible
        }
      }
      const [s] = await q(`select count(*)::int as n from storage.objects where not (split_part(name, '/', 1) = any($1))`, [ok]);
      if (s.n) fuites.push(`${id.slice(0, 8)} lit ${s.n} fichier(s) d’autrui dans Storage`);
      await asSuperuser();
    }
    assert.ok(lignesPropres > 500, `le contrôle doit porter sur des données réelles (${lignesPropres} lignes propres lues)`);
    assert.deepEqual(fuites.slice(0, 20), []);
  });
}

console.log(`\n${passed} réussis, ${failed} échoués`);
process.exit(failed ? 1 : 0);
