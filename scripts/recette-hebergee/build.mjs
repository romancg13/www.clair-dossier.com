#!/usr/bin/env node
/**
 * Build du site de la RECETTE HÉBERGÉE PRIVÉE — le site ClairDossier normal, branché sur le projet
 * Supabase de recette (docs/recette/RECETTE_HEBERGEE.md). NE DÉPLOIE PAS.
 *
 *   RECETTE_SUPABASE_URL=https://<ref>.supabase.co RECETTE_SUPABASE_ANON_KEY=<clé publique> \
 *     node scripts/recette-hebergee/build.mjs
 *
 *  1. npm run build avec VITE_SUPABASE_URL/ANON de la recette, VITE_INTELLIGENCE=1, VITE_AI_ENGINE=1,
 *     VITE_ESSAI=1 (route /essai), VITE_NOINDEX=1 ;
 *  2. scripts/preview-neutralise.mjs : noindex, bandeau, AUCUN lien Stripe LIVE (échec sinon) ;
 *  3. retrait de CNAME, sitemap et llms.txt ; application installable renommée « ClairDossier Essai » ;
 *  4. contrôles : aucune trace de l'hôte de production, la CSP autorise la recette ;
 *  5. sortie prête pour Vercel : .vercel/recette-hebergee/ (+ vercel.json SPA et en-tête noindex).
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOTE_PROD, vercelJson, verifierRef } from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = join(root, 'dist');
const sortie = join(root, '.vercel', 'recette-hebergee');

const url = (process.env.RECETTE_SUPABASE_URL ?? '').replace(/\/+$/, '');
const anon = process.env.RECETTE_SUPABASE_ANON_KEY ?? '';
const ref = /^https:\/\/([a-z]{20})\.supabase\.co$/.exec(url)?.[1];
try {
  verifierRef(ref);
  // La clé publique doit appartenir au MÊME projet (jamais la clé de production).
  const charge = JSON.parse(Buffer.from(anon.split('.')[1] ?? '', 'base64url').toString('utf8') || '{}');
  if (charge.ref !== ref || charge.role !== 'anon') throw new Error('RECETTE_SUPABASE_ANON_KEY n’est pas la clé publique (anon) du projet de recette.');
} catch (e) {
  console.error(`✖ ${e instanceof Error ? e.message : String(e)}\nUsage : RECETTE_SUPABASE_URL=https://<ref>.supabase.co RECETTE_SUPABASE_ANON_KEY=… node scripts/recette-hebergee/build.mjs`);
  process.exit(2);
}

const env = {
  ...process.env,
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_ANON_KEY: anon,
  VITE_INTELLIGENCE: '1',
  VITE_AI_ENGINE: '1',
  VITE_ESSAI: '1',
  VITE_NOINDEX: '1',
  VITE_RECETTE: '',
  VITE_DEMO_BACKEND: '',
};
const sh = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit', env });

// Le build régénère public/sitemap.xml (dates) : fichier du dépôt rendu à l'identique ensuite.
const plan = join(root, 'public', 'sitemap.xml');
const planAvant = existsSync(plan) ? readFileSync(plan) : null;
try {
  sh('npm run build');
} finally {
  if (planAvant) writeFileSync(plan, planAvant);
}
sh('node scripts/preview-neutralise.mjs --force');
for (const f of ['CNAME', 'sitemap.xml', 'llms.txt']) rmSync(join(dist, f), { force: true });

const manifeste = join(dist, 'manifest.webmanifest');
if (existsSync(manifeste)) {
  const m = JSON.parse(readFileSync(manifeste, 'utf8'));
  Object.assign(m, { id: '/?app=clairdossier-essai', name: 'ClairDossier Essai', short_name: 'CD Essai', description: 'ClairDossier — essai privé, documents fictifs, aucun paiement.' });
  writeFileSync(manifeste, JSON.stringify(m, null, 2));
}

function* textes(dir) {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom);
    if (statSync(p).isDirectory()) yield* textes(p);
    else if (/\.(html|js|mjs|css|json|txt|xml|webmanifest|md)$/.test(nom)) yield p;
  }
}
const fuites = [...textes(dist)].filter((f) => readFileSync(f, 'utf8').includes(HOTE_PROD));
if (fuites.length) {
  console.error(`✖ Hôte de production présent dans le build de recette :\n${fuites.join('\n')}`);
  process.exit(1);
}
const index = readFileSync(join(dist, 'index.html'), 'utf8');
if (!index.includes(`${ref}.supabase.co`)) {
  console.error('✖ La politique de sécurité du contenu ne cite pas le projet de recette.');
  process.exit(1);
}
if (!existsSync(join(dist, 'spa-shell.html'))) {
  console.error('✖ Coquille SPA absente (dist/spa-shell.html).');
  process.exit(1);
}

rmSync(sortie, { recursive: true, force: true });
cpSync(dist, sortie, { recursive: true });
writeFileSync(join(sortie, 'vercel.json'), `${JSON.stringify(vercelJson(), null, 2)}\n`);
console.log(`✔ Site de recette prêt (non déployé) : ${sortie}
  Déploiement (par l'orchestrateur, projet Vercel privé dédié) : npx vercel@<version épinglée> deploy ${sortie} --prod`);
