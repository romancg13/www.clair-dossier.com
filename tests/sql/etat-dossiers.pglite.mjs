// Tests SQL réels — public.my_dossiers_state() (migration 20261202110000), état réel par dossier de « Mon compte ».
//
// Rejoue TOUTES les migrations sur un PostgreSQL embarqué (PGlite) avec les bouchons Supabase du harnais
// principal (lus dans tests/sql/migrations.pglite.mjs : une seule définition), puis vérifie sous le rôle
// réel `authenticated`, RLS active : comptage des travaux, analyse publiée seulement, cloisonnement entre
// comptes, anonyme refusé, migration rejouable, retour arrière puis réinstallation.
//
//   node tests/sql/etat-dossiers.pglite.mjs

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { PGlite } = process.env.PGLITE_MODULE ? await import(pathToFileURL(process.env.PGLITE_MODULE).href) : await import('@electric-sql/pglite');
const lire = (...p) => readFileSync(join(root, ...p), 'utf8').replace(/create extension if not exists pg_net;/gi, '');
const MIGRATION = '20261202110000_etat_dossiers.sql';

const db = new PGlite();
await db.exec(/const STUBS = `([^]*?)`;/.exec(lire('tests', 'sql', 'migrations.pglite.mjs'))[1]);
const q = async (sql, params) => (await db.query(sql, params)).rows;
const racine = () => db.exec('reset role; reset request.jwt.claims;');
const en = (id) => db.exec(`set role authenticated; set request.jwt.claims = '${JSON.stringify({ sub: id, role: 'authenticated', aal: 'aal1' })}';`);
const compte = async (email) => (await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]))[0].id;

// Comptes d'administration attendus par les migrations, comme en production.
await compte('prestige.seller@icloud.com');
await compte('j.gomes@avocats-gojuris.fr');
for (const f of readdirSync(join(root, 'supabase', 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
  try {
    await db.exec(lire('supabase', 'migrations', f));
  } catch (e) {
    console.error(`✖ Échec de la migration ${f} : ${e.message}`);
    process.exit(1);
  }
}
await db.exec(lire('supabase', 'migrations', MIGRATION)); // rejouable

const A = await compte('etat-a@test.local');
const B = await compte('etat-b@test.local');
const dossier = async (user, title) => (await q(`insert into public.dossiers (user_id, typology, title, status) values ($1, 'autre', $2, 'transmis') returning id`, [user, title]))[0].id;
const travail = (d, user, kind, status, attempts, extra = {}) =>
  q(`insert into public.ai_jobs (dossier_id, user_id, kind, status, attempts, last_error, finished_at) values ($1, $2, $3, $4, $5, $6, $7)`, [d, user, kind, status, attempts, extra.erreur ?? null, extra.fini ?? null]);
const analyse = (d, user, revision, statut, le) =>
  q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status, published_at, created_at) values ($1, $2, $3, '{}', $4, $5, $5)`, [d, user, revision, statut, le]);

const vide = await dossier(A, 'Jamais analysé');
const enCours = await dossier(A, 'En cours');
const reprise = await dossier(A, 'Reprise');
const pret = await dossier(A, 'Prêt');
const echec = await dossier(A, 'Échec');
const relecture = await dossier(A, 'En relecture');
const corbeille = await dossier(A, 'Supprimé');
// Mise à la corbeille par le titulaire lui-même : seule voie acceptée par la garde de la base.
await en(A);
await q(`update public.dossiers set deleted_at = now() where id = $1`, [corbeille]);
await racine();
const autre = await dossier(B, 'Dossier de B');

await travail(enCours, A, 'extract', 'queued', 0);
await travail(enCours, A, 'consolidate', 'running', 1);
await travail(reprise, A, 'extract', 'queued', 2, { erreur: 'timeout' });
await travail(reprise, A, 'consolidate', 'running', 2);
await analyse(pret, A, 1, 'published', '2026-11-20T10:00:00Z');
await analyse(pret, A, 2, 'published', '2026-11-25T10:00:00Z');
await travail(pret, A, 'render', 'failed', 3, { erreur: 'ancien échec', fini: '2026-11-22T10:00:00Z' }); // antérieur à la dernière publication
await travail(pret, A, 'render', 'done', 1, { fini: '2026-11-25T10:00:00Z' });
await analyse(echec, A, 1, 'published', '2026-11-20T10:00:00Z');
await travail(echec, A, 'extract', 'failed', 3, { erreur: 'lecture impossible', fini: '2026-11-26T10:00:00Z' });
await travail(echec, A, 'consolidate', 'failed', 1, { erreur: 'BUDGET: plafond atteint', fini: '2026-11-27T10:00:00Z' }); // pause de budget : pas un échec
await q(`insert into public.ai_analyses (dossier_id, user_id, revision, data, review_status) values ($1, $2, 1, '{}', 'pending')`, [relecture, A]);
await travail(corbeille, A, 'extract', 'queued', 0);
await travail(autre, B, 'extract', 'queued', 0);
await analyse(autre, B, 1, 'published', '2026-11-28T10:00:00Z');

let echoues = 0;
const test = async (nom, fn) => {
  try {
    await fn();
    console.log(`  ✔ ${nom}`);
  } catch (e) {
    echoues++;
    console.log(`  ✖ ${nom}\n      ${e.message.split('\n').slice(0, 6).join(' | ')}`);
  } finally {
    await racine();
  }
};
const etats = async (user) => {
  await en(user);
  return Object.fromEntries((await q('select * from public.my_dossiers_state()')).map((r) => [r.dossier_id, r]));
};

console.log('État des dossiers (my_dossiers_state)');
await test('travaux ouverts, reprises et échecs comptés ; analyse publiée seulement', async () => {
  const e = await etats(A);
  assert.deepEqual([e[enCours].en_cours, e[enCours].reprises, e[enCours].echecs, e[enCours].publie_le], [2, 0, 0, null]);
  assert.deepEqual([e[reprise].en_cours, e[reprise].reprises], [2, 2], 'nouvelle tentative programmée ou lancée');
  assert.deepEqual([e[pret].en_cours, e[pret].echecs], [0, 0], 'un échec antérieur à la dernière publication ne compte plus');
  assert.equal(new Date(e[pret].publie_le).toISOString(), '2026-11-25T10:00:00.000Z', 'dernière publication');
  assert.equal(e[echec].echecs, 1, 'échec récent compté, pause de budget ignorée');
  assert.equal(e[vide], undefined, 'dossier jamais analysé : aucune ligne');
  assert.equal(e[relecture], undefined, 'analyse en relecture : jamais annoncée comme prête');
  assert.equal(e[corbeille], undefined, 'dossier à la corbeille : absent');
});
await test('cloisonnement : chacun ne lit que ses dossiers, anonyme refusé', async () => {
  const a = await etats(A);
  assert.equal(a[autre], undefined);
  const b = await etats(B);
  assert.deepEqual(Object.keys(b), [autre]);
  assert.equal(b[autre].en_cours, 1);
  await racine();
  await db.exec(`set role anon; set request.jwt.claims = '{"role":"anon"}';`);
  await assert.rejects(q('select * from public.my_dossiers_state()'), /permission denied/);
});
await test('retour arrière puis réinstallation : la fonction disparaît puis revient, aucune donnée touchée', async () => {
  const avant = (await q('select count(*)::int as n from public.ai_jobs'))[0].n;
  await db.exec(lire('supabase', 'rollback', MIGRATION.replace('.sql', '.down.sql')));
  assert.equal((await q(`select count(*)::int as n from pg_proc where proname = 'my_dossiers_state'`))[0].n, 0);
  await db.exec(lire('supabase', 'migrations', MIGRATION));
  assert.equal((await q('select count(*)::int as n from public.ai_jobs'))[0].n, avant);
  assert.equal((await etats(A))[enCours].en_cours, 2);
});

console.log(echoues ? `\n${echoues} échoué(s)` : '\nTout est vert');
process.exit(echoues ? 1 : 0);
