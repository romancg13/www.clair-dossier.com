#!/usr/bin/env node
/**
 * Provisionnement reproductible de la RECETTE HÉBERGÉE PRIVÉE (docs/recette/RECETTE_HEBERGEE.md).
 * Jamais la production : refus explicite des projets buzgokfmxpmyceppvjpp et fqgorejfxfjavyejbaqh.
 *
 *   export SUPABASE_ACCESS_TOKEN=sbp_…        (jeton du compte qui possède le projet de RECETTE)
 *   export ANTHROPIC_API_KEY=sk-ant-…         (clé de RECETTE, jamais affichée)
 *   node scripts/recette-hebergee/installer.mjs --ref=<ref recette> --site=https://<site recette>            (simulation)
 *   node scripts/recette-hebergee/installer.mjs --ref=<ref recette> --site=https://<site recette> --appliquer
 *
 * Changement d'hôte du site : --seulement=fonctions [--site-precedent=https://<ancien site>] ne fait que l'étape 6,
 * pour les seules fonctions qui portent une origine (CORS) ; ni migration, ni coffre, ni secret, ni authentification,
 * et ANTHROPIC_API_KEY n'est pas exigée. L'ancienne origine reste autorisée si elle est fournie.
 *
 * Étapes (idempotentes, rejouables) :
 *   1. extensions pg_cron / pg_net ;
 *   2. TOUTES les migrations du dépôt, dans l'ordre, seulement celles absentes de
 *      supabase_migrations.schema_migrations, chacune inscrite après application ;
 *   3. neutralisation (neutraliser.sql) : adresses et clé de production remplacées par celles de la
 *      recette dans les fonctions et tâches pg_cron, rapprochement Stripe désactivé ;
 *   4. interrupteur d'analyse sur « ouvert » DANS LA RECETTE ;
 *   5. coffre : jeton du worker (généré dans Postgres) et adresse des fonctions (effacement des testeurs) ;
 *   6. fonctions Edge (copies adaptées : site de recette en CORS), sans stripe-webhook ;
 *   7. secrets (ANTHROPIC_API_KEY, AI_WORKER_TOKEN, ESSAI_SITE_URL, budgets, AI_MODEL_*), aucune clé Stripe ;
 *   8. authentification : inscription libre fermée, site et redirections de la recette.
 * Simulation par défaut : sans --appliquer, uniquement des lectures (ou un plan hors ligne sans jeton).
 */
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adapterFonction, BUDGETS, configAuthRecette, litteral, migrationsDuDepot, neutraliserSql, planFonctions,
  secretsRecette, verifierRef, verifierSite, versionMigration,
} from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (nom) => process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3);
const APPLIQUER = process.argv.includes('--appliquer');
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN ?? '';
const FONCTIONS_SEULES = arg('seulement') === 'fonctions';

let REF;
let SITE;
let PRECEDENT = null;
try {
  if (arg('seulement') !== undefined && !FONCTIONS_SEULES) throw new Error('--seulement : seule la valeur « fonctions » est acceptée.');
  REF = verifierRef(arg('ref') ?? process.env.RECETTE_SUPABASE_REF);
  SITE = verifierSite(arg('site') ?? process.env.RECETTE_SITE_URL);
  if (arg('site-precedent')) PRECEDENT = verifierSite(arg('site-precedent'));
} catch (e) {
  console.error(`✖ ${e.message}\nUsage : node scripts/recette-hebergee/installer.mjs --ref=<ref recette> --site=https://<site recette> [--appliquer]`);
  process.exit(2);
}
const API = `https://api.supabase.com/v1/projects/${REF}`;
const MIGRATIONS = join(root, 'supabase', 'migrations');
const FONCTIONS = join(root, 'supabase', 'functions');

const ok = (m) => console.log(`  ✔ ${m}`);
const plan = (m) => console.log(`  · ${m}`);
let echec = 0;
const ko = (m) => {
  console.log(`  ✖ ${m}`);
  echec = 1;
};

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* réponse non JSON */
  }
  // Jamais le jeton ni le corps envoyé dans l'erreur.
  if (!res.ok) throw new Error(`${method} ${path} → HTTP ${res.status}${json?.message ? ` — ${String(json.message).slice(0, 300)}` : ''}`);
  return json;
}
const sqlLire = (query) => api('/database/query', { method: 'POST', body: { query, read_only: true } });
const sqlEcrire = (query) => api('/database/query', { method: 'POST', body: { query } });

const fichiers = migrationsDuDepot(MIGRATIONS);
const fonctions = planFonctions(FONCTIONS);

console.log(`Recette hébergée — projet ${REF} — site ${SITE}${PRECEDENT ? ` (+ ${PRECEDENT})` : ''}${FONCTIONS_SEULES ? ' — FONCTIONS SEULEMENT' : ''} — ${APPLIQUER ? 'APPLICATION' : 'SIMULATION (aucune modification)'}`);

if (!TOKEN) {
  if (APPLIQUER) {
    console.error('✖ SUPABASE_ACCESS_TOKEN absent : export SUPABASE_ACCESS_TOKEN=sbp_… (compte du projet de RECETTE), puis relancer.');
    process.exit(2);
  }
  console.log('\nPlan hors ligne (aucun jeton : rien n’est lu ni modifié) :');
  if (FONCTIONS_SEULES) {
    etapeFonctions();
    process.exit(echec);
  }
  plan('extensions pg_cron, pg_net');
  plan(`${fichiers.length} migrations, de ${fichiers[0]} à ${fichiers.at(-1)} (celles déjà inscrites sont ignorées)`);
  plan('neutralisation : hôte et clé de production → recette ; rapprochement Stripe désactivé');
  plan("interrupteur d'analyse : « ouvert » (recette seulement)");
  plan('coffre : clairdossier_ai_worker_token (généré), clairdossier_functions_url');
  for (const f of fonctions) plan(`fonction ${f.slug}${f.sansJwt ? ' --no-verify-jwt' : ''}`);
  plan('fonction stripe-webhook : NON déployée');
  plan(`secrets : ANTHROPIC_API_KEY (environnement), AI_WORKER_TOKEN, ESSAI_SITE_URL, ${Object.keys(BUDGETS).join(', ')}, AI_MODEL_* si fournis`);
  plan(`authentification : ${JSON.stringify(configAuthRecette(SITE))}`);
  process.exit(0);
}

async function etapeProjet() {
  console.log('\n── 0. Projet ──');
  const p = await api('');
  if (p?.ref && p.ref !== REF) throw new Error('Réponse inattendue de l’API (référence différente).');
  ok(`projet accessible : ${p?.name ?? REF} (${p?.region ?? 'région inconnue'})`);
  const cles = (await api('/api-keys')) ?? [];
  const anon = cles.find((k) => k.name === 'anon')?.api_key ?? '';
  if (!anon) throw new Error('Clé publique « anon » introuvable (GET /api-keys).');
  return anon;
}

async function etapeExtensions() {
  console.log('\n── 1. Extensions ──');
  if (!APPLIQUER) return plan('create extension pg_cron, pg_net (si absentes)');
  await sqlEcrire('create extension if not exists pg_cron with schema pg_catalog; create extension if not exists pg_net with schema extensions;');
  ok('pg_cron et pg_net présentes');
}

async function etapeMigrations() {
  console.log('\n── 2. Migrations ──');
  const table = await sqlLire("select to_regclass('supabase_migrations.schema_migrations') as t");
  const inscrites = new Set(
    table?.[0]?.t ? ((await sqlLire('select version from supabase_migrations.schema_migrations')) ?? []).map((r) => r.version) : [],
  );
  const manquantes = fichiers.filter((f) => !inscrites.has(versionMigration(f).version));
  ok(`${fichiers.length - manquantes.length}/${fichiers.length} déjà inscrites`);
  if (!manquantes.length) return;
  if (!APPLIQUER) return plan(`${manquantes.length} à appliquer : ${manquantes.join(', ')}`);
  await sqlEcrire(
    'create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);',
  );
  for (const f of manquantes) {
    const { version, name } = versionMigration(f);
    process.stdout.write(`  → ${f}… `);
    try {
      await sqlEcrire(readFileSync(join(MIGRATIONS, f), 'utf8'));
    } catch (e) {
      console.log('ÉCHEC');
      throw new Error(`${f} : ${e.message} — ARRÊT (les suivantes ne sont pas appliquées ; relancer après correction).`);
    }
    await sqlEcrire(`insert into supabase_migrations.schema_migrations (version, name) values (${litteral(version)}, ${litteral(name)}) on conflict (version) do nothing`);
    console.log('OK, inscrite');
  }
}

async function etapeNeutralisation(anon) {
  console.log('\n── 3. Neutralisation (aucun appel vers la production) ──');
  const sql = neutraliserSql(readFileSync(join(root, 'scripts', 'recette-hebergee', 'neutraliser.sql'), 'utf8'), { ref: REF, anon });
  const reste = await sqlLire(
    "select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc like '%buzgokfmxpmyceppvjpp%'",
  );
  plan(`${reste?.[0]?.n ?? 0} fonction(s) pointent vers la production avant neutralisation`);
  if (!APPLIQUER) return plan('neutraliser.sql serait appliqué');
  await sqlEcrire(sql);
  ok('fonctions et tâches pg_cron réécrites vers la recette (vérifié par le script lui-même)');
}

let JETON_WORKER = '';
async function etapeReglages() {
  console.log('\n── 4–5. Interrupteur d’analyse et coffre ──');
  if (!APPLIQUER) return plan("ai_auto_gate → 'ouvert' ; coffre : clairdossier_ai_worker_token, clairdossier_functions_url");
  await sqlEcrire("update public.ai_auto_gate set mode = 'ouvert', updated_at = now() where id = 1 and mode <> 'ouvert'");
  ok("analyse automatique : « ouvert » (recette)");
  const url = `https://${REF}.supabase.co/functions/v1`;
  // Jeton généré ici (jamais affiché) puis écrit dans le coffre : la lecture déchiffrée du coffre par l'API de
  // gestion est refusée sur les projets récents (permission denied for function _crypto_aead_det_decrypt).
  JETON_WORKER = randomBytes(32).toString('hex');
  await sqlEcrire(`do $$ begin
    if exists (select 1 from vault.secrets where name = 'clairdossier_ai_worker_token') then
      perform vault.update_secret(id, ${litteral(JETON_WORKER)}) from vault.secrets where name = 'clairdossier_ai_worker_token';
    else
      perform vault.create_secret(${litteral(JETON_WORKER)}, 'clairdossier_ai_worker_token', 'Appels pg_cron -> fonctions (recette ClairDossier)');
    end if;
    if exists (select 1 from vault.secrets where name = 'clairdossier_functions_url') then
      perform vault.update_secret(id, ${litteral(url)}) from vault.secrets where name = 'clairdossier_functions_url';
    else
      perform vault.create_secret(${litteral(url)}, 'clairdossier_functions_url', 'Adresse des fonctions de la recette (effacement des testeurs)');
    end if;
  end $$`);
  ok('coffre : jeton du worker et adresse des fonctions en place');
}

function etapeFonctions() {
  console.log('\n── 6. Fonctions Edge (copies adaptées au site de recette) ──');
  const tmp = mkdtempSync(join(tmpdir(), 'recette-fonctions-'));
  mkdirSync(join(tmp, 'supabase'), { recursive: true });
  cpSync(join(root, 'supabase', 'config.toml'), join(tmp, 'supabase', 'config.toml'));
  cpSync(FONCTIONS, join(tmp, 'supabase', 'functions'), { recursive: true });
  for (const { slug, sansJwt } of fonctions) {
    const index = join(tmp, 'supabase', 'functions', slug, 'index.ts');
    const { source, remplacements } = adapterFonction(readFileSync(index, 'utf8'), SITE, PRECEDENT);
    // Fonctions seules : celles sans origine à adapter ne sont pas redéployées (code en place inchangé).
    if (FONCTIONS_SEULES && !remplacements) {
      plan(`${slug} : aucune origine à adapter, non redéployée`);
      continue;
    }
    writeFileSync(index, source);
    const args = ['-y', 'supabase@2', 'functions', 'deploy', slug, '--use-api', '--project-ref', REF, '--workdir', tmp];
    if (sansJwt) args.push('--no-verify-jwt');
    if (!APPLIQUER) {
      plan(`${slug}${sansJwt ? ' --no-verify-jwt' : ''} (${remplacements} adaptation(s) au site de recette)`);
      continue;
    }
    const r = spawnSync('npx', args, { cwd: tmp, stdio: 'inherit', env: { ...process.env, SUPABASE_ACCESS_TOKEN: TOKEN } });
    if (r.status !== 0) ko(`${slug} : déploiement en échec (code ${r.status})`);
    else ok(`${slug} déployée`);
  }
  plan('stripe-webhook : non déployée (aucun paiement en recette)');
}

async function etapeSecrets() {
  console.log('\n── 7. Secrets (noms seulement, jamais les valeurs) ──');
  if (!APPLIQUER) {
    const presents = new Set(((await api('/secrets')) ?? []).map((s) => s.name));
    for (const n of ['ANTHROPIC_API_KEY', 'AI_WORKER_TOKEN', 'ESSAI_SITE_URL', ...Object.keys(BUDGETS)]) plan(`${n} : ${presents.has(n) ? 'présent' : 'absent'}`);
    if (!process.env.ANTHROPIC_API_KEY) plan('ANTHROPIC_API_KEY absente de l’environnement : à exporter avant --appliquer');
    return;
  }
  if (!JETON_WORKER) ko('jeton du worker absent : l’étape du coffre doit précéder les secrets');
  const liste = secretsRecette(process.env, { workerToken: JETON_WORKER, site: SITE });
  await api('/secrets', { method: 'POST', body: liste });
  ok(`${liste.length} secret(s) posé(s) : ${liste.map((s) => s.name).join(', ')}`);
}

async function etapeAuth() {
  console.log('\n── 8. Authentification ──');
  const patch = configAuthRecette(SITE);
  if (!APPLIQUER) return plan(`serait réglé : ${JSON.stringify(patch)}`);
  await api('/config/auth', { method: 'PATCH', body: patch });
  const cfg = await api('/config/auth');
  if (cfg?.disable_signup === true && cfg?.site_url === SITE) ok('inscription libre fermée, site de recette en place (relu)');
  else ko('réglages d’authentification non confirmés à la relecture');
}

try {
  const anon = await etapeProjet();
  if (FONCTIONS_SEULES) {
    etapeFonctions();
    process.exit(echec);
  }
  await etapeExtensions();
  await etapeMigrations();
  await etapeNeutralisation(anon);
  await etapeReglages();
  etapeFonctions();
  await etapeSecrets();
  await etapeAuth();
  console.log(`\nPour le build du site de recette (valeurs PUBLIQUES) :
  RECETTE_SUPABASE_URL=https://${REF}.supabase.co
  RECETTE_SUPABASE_ANON_KEY=${anon}
Puis : node scripts/recette-hebergee/inviter.mjs <email> --ref=${REF} --site=${SITE}`);
} catch (e) {
  ko(e instanceof Error ? e.message : String(e));
}
process.exit(echec);
