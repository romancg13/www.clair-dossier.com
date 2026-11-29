#!/usr/bin/env node
/**
 * Build de la DÉMONSTRATION ISOLÉE (« npm run build:demo », docs/recette/DEMO.md) : le vrai site, branché
 * sur un serveur qui tourne entièrement dans le navigateur. Jamais la production.
 *
 *   1. build habituel du site (npm run build), avec les drapeaux de démonstration et SANS aucune
 *      variable VITE_SUPABASE_* de l'environnement : l'adresse est https://demo.invalid ;
 *   2. garde : échec si l'identifiant du projet Supabase de production apparaît dans la sortie ;
 *   3. image de base (scripts/demo/build-db.mjs) dans dist/demo/, puis vérification de cette image
 *      (scripts/demo/verifier.mjs) : le build échoue si le parcours ne passe pas ;
 *   4. coquille de la route /demonstration ;
 *   5. neutralisation (scripts/preview-neutralise.mjs : noindex, aucun lien de paiement LIVE) ;
 *   6. politique de sécurité du contenu : autorisation du WebAssembly (base embarquée), et le bandeau
 *      statique de prévisualisation laisse la place au bandeau de la démonstration (un seul bandeau).
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_ANON_KEY, DEMO_URL } from '../../src/demo/server/core.ts';

const racine = fileURLToPath(new URL('../..', import.meta.url));
const dist = join(racine, 'dist');
/** Identifiant du projet Supabase de production : ne doit apparaître nulle part dans la sortie. */
export const PROJET_PRODUCTION = 'buzgokfmxpmyceppvjpp';

/**
 * Environnement du build : rien de la production n'y entre. Toute variable VITE_SUPABASE_* reçue est
 * écartée ; les valeurs posées ici priment sur d'éventuels fichiers .env (règle de Vite).
 */
export function demoEnv(base = process.env) {
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => !/^VITE_SUPABASE/.test(k) && k !== 'BLOB_READ_WRITE_TOKEN'));
  return {
    ...env,
    VITE_DEMO_BACKEND: '1',
    VITE_INTELLIGENCE: '1',
    VITE_AI_ENGINE: '1',
    VITE_INBOUND_EMAIL_DOMAIN: '',
    VITE_ENABLE_PROSPECT_CAPTURE: 'true',
    VITE_SUPABASE_URL: DEMO_URL,
    VITE_SUPABASE_ANON_KEY: DEMO_ANON_KEY,
    // Ni mesure d'audience, ni recette hébergée, ni ancienne démonstration statique dans ce build.
    VITE_PLAUSIBLE_DOMAIN: '',
    VITE_RECETTE: '',
    VITE_DEMO: '',
  };
}

function* fichiers(dir) {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom);
    if (statSync(p).isDirectory()) yield* fichiers(p);
    else yield p;
  }
}

function lancer(commande, args, env) {
  const r = spawnSync(commande, args, { cwd: racine, env, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`build:demo : échec de « ${commande} ${args.join(' ')} »`);
    process.exit(r.status ?? 1);
  }
}

/** Autorise le WebAssembly dans la politique de sécurité du contenu d'une page (démonstration seulement). */
export function autoriserWasm(html) {
  return html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src 'self')(?! 'wasm-unsafe-eval')/, "$1 'wasm-unsafe-eval'");
}
const BANDEAU_STATIQUE = /<div role="note" style="position:fixed;[^"]*">Prévisualisation privée[^<]*<\/div>/;

/**
 * Copies parasites du système de fichiers (« index 2.html », « sitemap 4.xml »… : dossier synchronisé du poste
 * de travail). Jamais produites par le build : retirées de la sortie, pour qu'elles ne soient ni contrôlées ni publiées.
 */
export const estParasite = (chemin) => / \d+(\.[A-Za-z0-9]+)?$/.test(chemin);
function retirerParasites() {
  let n = 0;
  for (const f of [...fichiers(dist)]) {
    if (!estParasite(f)) continue;
    rmSync(f, { force: true });
    n++;
  }
  if (n) console.log(`build:demo : ${n} copie(s) parasite(s) retirée(s) de dist/`);
}

async function main() {
  const env = demoEnv();
  lancer('npm', ['run', 'build'], env);
  retirerParasites();

  const fuites = [...fichiers(dist)].filter((f) => /\.(html|js|mjs|css|json|txt|xml|webmanifest)$/.test(f) && readFileSync(f, 'utf8').includes(PROJET_PRODUCTION));
  if (fuites.length) {
    console.error(`build:demo : ÉCHEC — le projet Supabase de production apparaît dans :\n${fuites.join('\n')}`);
    process.exit(1);
  }

  lancer('node', ['--import', 'tsx', 'scripts/demo/build-db.mjs', '--out=dist/demo'], env);
  // L'image réellement produite est rechargée et vérifiée (connexion, création, dépôt, plafond, cloisonnement, administration).
  lancer('node', ['--import', 'tsx', 'scripts/demo/verifier.mjs', '--dir=dist/demo'], env);

  // /demonstration : même coquille que les autres routes de l'application (noindex, #root vide).
  mkdirSync(join(dist, 'demonstration'), { recursive: true });
  copyFileSync(join(dist, 'compte', 'index.html'), join(dist, 'demonstration', 'index.html'));

  lancer('node', ['scripts/preview-neutralise.mjs', '--pwa=demo', ...(process.env.VERCEL ? [] : ['--force'])], env);

  let pages = 0;
  for (const f of fichiers(dist)) {
    if (!f.endsWith('.html')) continue;
    const avant = readFileSync(f, 'utf8');
    const apres = autoriserWasm(avant).replace(BANDEAU_STATIQUE, '');
    if (apres !== avant) {
      writeFileSync(f, apres);
      pages++;
    }
  }
  // Repère de publication lu par la page Sécurité : en production, le déploiement l'écrit après typage, tests et
  // construction. Ici, aucun contrôle de publication n'est revendiqué : le fichier existe (pas d'erreur 404 dans la
  // console) mais ne porte ni commit ni date — la page affiche « Information indisponible », ce qui est exact.
  writeFileSync(join(dist, 'version.json'), '{"demonstration":true}\n');

  const manifeste = join(dist, 'manifest.webmanifest');
  if (existsSync(manifeste)) {
    const m = JSON.parse(readFileSync(manifeste, 'utf8'));
    writeFileSync(manifeste, JSON.stringify({ ...m, start_url: '/demonstration?source=application' }, null, 2));
  }

  retirerParasites();
  console.log(`build:demo : ${pages} page(s) ajustée(s) (WebAssembly autorisé, bandeau unique). Essayer : node scripts/demo/servir.mjs, puis ouvrir http://localhost:4317/demonstration`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
