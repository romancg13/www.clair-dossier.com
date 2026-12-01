// Recette hébergée privée — provisionnement (scripts/recette-hebergee/*), sans aucun réseau.
// La neutralisation est rejouée sur une vraie base PostgreSQL embarquée (PGlite) après TOUTES les migrations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import {
  adapterFonction, configAuthRecette, lienEssai, migrationsDuDepot, neutraliserSql, planFonctions, secretsRecette,
  vercelJson, verifierRef, verifierSite, versionMigration,
} from '../scripts/recette-hebergee/lib.mjs';
import { STUBS, applyMigrations, MIGRATIONS_DIR } from './sql/stubs.mjs';

const REF = 'abcdefghijklmnopqrst';
const ANON = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ ref: REF, role: 'anon' })).toString('base64url')}.${'s'.repeat(80)}`;
const SITE = 'https://clairdossier-essai.vercel.app';
const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('projet : refus explicite des deux projets de production ; identifiant de recette vérifié', () => {
  assert.throws(() => verifierRef('buzgokfmxpmyceppvjpp'), /PRODUCTION/);
  assert.throws(() => verifierRef('fqgorejfxfjavyejbaqh'), /PRODUCTION/);
  assert.throws(() => verifierRef('court'), /invalide/);
  assert.throws(() => verifierRef(undefined), /invalide/);
  assert.equal(verifierRef(` ${REF} `), REF);
});

test('site : https, jamais le domaine de production', () => {
  assert.equal(verifierSite(`${SITE}/compte`), SITE);
  assert.throws(() => verifierSite('http://exemple.fr'), /https/);
  assert.throws(() => verifierSite('https://www.clair-dossier.com'), /production/);
  assert.throws(() => verifierSite('https://essai.clair-dossier.com'), /production/);
  assert.throws(() => verifierSite('nimporte'), /invalide/);
});

test('installateur : refus de la production avant tout appel réseau ; plan hors ligne sans jeton', () => {
  const env = { ...process.env, SUPABASE_ACCESS_TOKEN: '' };
  const refus = spawnSync(process.execPath, ['scripts/recette-hebergee/installer.mjs', '--ref=buzgokfmxpmyceppvjpp', `--site=${SITE}`], { env, encoding: 'utf8' });
  assert.equal(refus.status, 2);
  assert.match(refus.stderr, /PRODUCTION/);
  const plan = spawnSync(process.execPath, ['scripts/recette-hebergee/installer.mjs', `--ref=${REF}`, `--site=${SITE}`], { env, encoding: 'utf8' });
  assert.equal(plan.status, 0, plan.stderr);
  assert.match(plan.stdout, /SIMULATION/);
  assert.match(plan.stdout, /stripe-webhook : NON déployée/);
  assert.match(plan.stdout, /essai-acces --no-verify-jwt/);
  const sansJeton = spawnSync(process.execPath, ['scripts/recette-hebergee/installer.mjs', `--ref=${REF}`, `--site=${SITE}`, '--appliquer'], { env, encoding: 'utf8' });
  assert.equal(sansJeton.status, 2);
});

test('migrations : toutes, dans l’ordre, version et nom au format du CLI', () => {
  const f = migrationsDuDepot(MIGRATIONS_DIR);
  assert.deepEqual(f, [...f].sort());
  assert.ok(f.includes('20261203130000_testeurs.sql'));
  assert.deepEqual(versionMigration('20261203130000_testeurs.sql'), { version: '20261203130000', name: 'testeurs' });
  assert.throws(() => versionMigration('notes.sql'));
});

test('fonctions : toutes sauf stripe-webhook ; sans JWT pour email-inbound, stripe-reconcile, push-send, essai-acces', () => {
  const p = planFonctions(new URL('../supabase/functions', import.meta.url).pathname);
  const slugs = p.map((x) => x.slug);
  assert.ok(!slugs.includes('stripe-webhook') && !slugs.includes('_shared'));
  for (const s of ['ai-worker', 'assistant', 'delete-account', 'push-send', 'email-inbound', 'stripe-reconcile', 'essai-acces']) assert.ok(slugs.includes(s), s);
  assert.deepEqual(p.filter((x) => x.sansJwt).map((x) => x.slug).sort(), ['email-inbound', 'essai-acces', 'push-send', 'stripe-reconcile']);
});

test('copies déployées : site de recette ajouté aux origines (assistant, delete-account) ; dépôt intact', () => {
  for (const slug of ['assistant', 'delete-account']) {
    const avant = lire(`supabase/functions/${slug}/index.ts`);
    const { source, remplacements } = adapterFonction(avant, SITE);
    assert.ok(remplacements >= 2, slug);
    assert.ok(source.includes(`ALLOWED_ORIGINS = new Set(["${SITE}", `), slug);
    assert.ok(source.includes(`const SITE = "${SITE}"`), slug);
    assert.ok(!avant.includes(SITE), 'le dépôt n’est pas modifié');
  }
  // Changement d'hôte : nouvel hôte en tête et dans les liens, ancienne origine conservée en CORS.
  const NOUVEAU = 'https://192-0-2-10.sslip.io';
  const { source } = adapterFonction(lire('supabase/functions/assistant/index.ts'), NOUVEAU, SITE);
  assert.ok(source.includes(`ALLOWED_ORIGINS = new Set(["${NOUVEAU}", "${SITE}", `));
  assert.ok(source.includes(`const SITE = "${NOUVEAU}"`));
});

test('secrets : clé Anthropic de l’environnement, budgets serrés, jamais de clé Stripe', () => {
  const tok = 'f'.repeat(64);
  const s = secretsRecette({ ANTHROPIC_API_KEY: 'sk-ant-test', AI_MODEL_EXTRACT: 'claude-sonnet-5-5', STRIPE_SECRET_KEY: 'sk_live_x' }, { workerToken: tok, site: SITE });
  const m = Object.fromEntries(s.map((x) => [x.name, x.value]));
  assert.equal(m.AI_BUDGET_CENTS_GLOBAL_MONTH, '1500');
  assert.equal(m.AI_BUDGET_CENTS_PER_USER_MONTH, '500');
  assert.equal(m.AI_WORKER_TOKEN, tok);
  assert.equal(m.ESSAI_SITE_URL, SITE);
  assert.equal(m.AI_MODEL_EXTRACT, 'claude-sonnet-5-5');
  assert.ok(!Object.keys(m).some((k) => /STRIPE/.test(k)));
  assert.throws(() => secretsRecette({}, { workerToken: tok, site: SITE }), /ANTHROPIC_API_KEY/);
  assert.throws(() => secretsRecette({ ANTHROPIC_API_KEY: 'sk-ant-x' }, { workerToken: '', site: SITE }), /coffre/);
});

test('authentification, lien privé, Vercel : inscription fermée, noindex, SPA', () => {
  assert.deepEqual(configAuthRecette(SITE), { disable_signup: true, site_url: SITE, uri_allow_list: `${SITE}/**` });
  assert.equal(lienEssai(SITE, 'a'.repeat(64)), `${SITE}/essai?jeton=${'a'.repeat(64)}`);
  assert.throws(() => lienEssai(SITE, 'x'));
  const v = vercelJson();
  assert.equal(v.rewrites[0].destination, '/spa-shell.html');
  assert.ok(JSON.stringify(v.headers).includes('noindex'));
});

test('neutralisation (PGlite, toutes migrations) : plus aucune adresse ni clé de production, recette à la place, rejouable', async () => {
  const db = new PGlite();
  await db.exec(STUBS);
  await applyMigrations(db);
  const compte = async (motif: string) =>
    (await db.query<{ n: number }>(`select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc like $1`, [`%${motif}%`])).rows[0].n;
  assert.ok((await compte('buzgokfmxpmyceppvjpp')) > 0, 'des fonctions pointent vers la production avant neutralisation');
  const sql = neutraliserSql(lire('scripts/recette-hebergee/neutraliser.sql'), { ref: REF, anon: ANON });
  await db.exec(sql);
  await db.exec(sql);
  assert.equal(await compte('buzgokfmxpmyceppvjpp'), 0);
  assert.equal(await compte('eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emdva2Zt'), 0, 'clé publique de production remplacée');
  assert.ok((await compte(`${REF}.supabase.co`)) > 0);
  const [{ d }] = (await db.query<{ d: string }>(`select pg_get_functiondef('public.ai_worker_kick()'::regprocedure) as d`)).rows;
  assert.ok(d.includes(`https://${REF}.supabase.co/functions/v1/ai-worker`) && d.includes(ANON));
  assert.match(d, /SECURITY DEFINER/, 'attributs de la fonction conservés');
  assert.throws(() => neutraliserSql('x', { ref: 'buzgokfmxpmyceppvjpp', anon: ANON }), /PRODUCTION/);
  assert.throws(() => neutraliserSql('x', { ref: REF, anon: "court'" }), /invalide/);
  await db.close();
});
