// Démonstration isolée (docs/recette/DEMO.md) — garde-fous de compilation.
// Ce que ces tests garantissent : sans le drapeau VITE_DEMO_BACKEND=1, le build de production est
// inchangé (ni src/demo, ni PGlite, ni classe CSS) ; avec lui, rien de la production n'entre dans le build.
import { strict as assert } from 'node:assert';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { autoriserWasm, demoEnv, PROJET_PRODUCTION } from '../scripts/demo/build.mjs';
import { buildDemoDb } from '../scripts/demo/build-db.mjs';
import { DEMO_COMPTES, DEMO_PASSWORD } from '../src/demo/comptes.ts';
import { DEMO_ANON_KEY, DEMO_EMAIL_DOMAIN, DEMO_URL, makeJwt, readJwt, relayTarget, RELAY_PATH } from '../src/demo/server/index.ts';

const root = join(import.meta.dirname, '..');
const lire = (p: string): string => readFileSync(join(root, p), 'utf8');
function* fichiers(dir: string): Generator<string> {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom);
    if (statSync(p).isDirectory()) yield* fichiers(p);
    else yield p;
  }
}
const sources = [...fichiers(join(root, 'src'))].filter((f) => /\.(ts|tsx)$/.test(f));
const horsDemo = sources.filter((f) => !f.includes(`${join('src', 'demo')}`));

test('les trois points d’entrée du site ne chargent la démonstration que derrière le drapeau, par import dynamique', () => {
  const attendu: Record<string, RegExp> = {
    'src/lib/supabase.ts': /import\.meta\.env\.VITE_DEMO_BACKEND === '1' \? \(input, init\) => import\('\.\.\/demo\/fetch'\)/,
    'src/main.tsx': /if \(import\.meta\.env\.VITE_DEMO_BACKEND === '1'\) void import\('\.\/demo\/mount'\)/,
    'src/App.tsx': /import\.meta\.env\.VITE_DEMO_BACKEND === '1'\s*\? lazy\(\(\) => import\('\.\/demo\/ui\/Entree'\)/,
  };
  for (const [fichier, motif] of Object.entries(attendu)) {
    const src = lire(fichier);
    assert.match(src, motif, fichier);
    assert.equal(src.match(/demo\//g)?.length, src.match(/import\('\.{1,2}\/demo\//g)?.length, `${fichier} : aucune autre référence à src/demo`);
    assert.doesNotMatch(src, /^import .*['"]\.{1,2}\/(lib\/)?\.?\.?\/?demo\//m, `${fichier} : aucun import statique de src/demo`);
  }
});

test('aucun autre fichier du site n’importe src/demo, et PGlite n’est jamais importé par l’empaqueteur', () => {
  const entrees = ['supabase.ts', 'main.tsx', 'App.tsx'];
  for (const f of horsDemo) {
    if (entrees.some((e) => f.endsWith(join('src', 'lib', e)) || f.endsWith(join('src', e)))) continue;
    // Seule exception : src/demo/fixture.ts, données de l'ancienne page /demo (antérieures à la démonstration isolée).
    assert.doesNotMatch(readFileSync(f, 'utf8'), /(from |import\()['"][./]+\/demo\/(?!fixture['"])/, `${f} référence src/demo`);
  }
  for (const f of sources) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/^\s*import\s+(type\s+)?[^;]*?['"]@electric-sql\/pglite['"]/gm)) {
      assert.ok(m[1], `${f} : PGlite importé autrement que par « import type » (il doit rester hors du bundle)`);
    }
    // « typeof import('…') » est une annotation de type, effacée à la compilation.
    assert.doesNotMatch(src, /(?<!typeof )import\(\s*['"]@electric-sql\/pglite/, `${f} : import dynamique statiquement résolu de PGlite`);
  }
  assert.match(lire('src/demo/runtime.ts'), /import\(\/\* @vite-ignore \*\/ actif\(manifeste\.moteur\.module\)\)/, 'moteur chargé par son adresse');
  const pkg = JSON.parse(lire('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string>; scripts: Record<string, string> };
  assert.ok(pkg.devDependencies['@electric-sql/pglite'], 'PGlite en devDependency');
  assert.equal(pkg.dependencies['@electric-sql/pglite'], undefined);
  assert.equal(pkg.scripts['build:demo'], 'node --import tsx scripts/demo/build.mjs');
});

test('feuille de style : les classes de src/demo ne sont générées que dans le build de démonstration', () => {
  assert.match(lire('src/index.css'), /^@source not "\.\/demo"; \/\* VITE_DEMO_BACKEND \*\/$/m);
});

test('environnement du build : aucune variable Supabase de production, adresse réservée, drapeaux posés', () => {
  const env = demoEnv({
    PATH: '/usr/bin',
    VITE_SUPABASE_URL: `https://${PROJET_PRODUCTION}.supabase.co`,
    VITE_SUPABASE_ANON_KEY: 'cle-de-production',
    VITE_SUPABASE_AUTRE: 'x',
    VITE_PLAUSIBLE_DOMAIN: 'www.clair-dossier.com',
    VITE_RECETTE: '1',
    BLOB_READ_WRITE_TOKEN: 'jeton',
    VITE_INBOUND_EMAIL_DOMAIN: 'depot.clair-dossier.com',
  });
  assert.equal(env.VITE_SUPABASE_URL, 'https://demo.invalid');
  assert.equal(env.VITE_SUPABASE_URL, DEMO_URL);
  assert.equal(env.VITE_SUPABASE_ANON_KEY, DEMO_ANON_KEY);
  assert.deepEqual(readJwt(DEMO_ANON_KEY), { iss: 'clairdossier-demonstration', ref: 'demo', role: 'anon' });
  assert.equal(env.VITE_SUPABASE_AUTRE, undefined);
  assert.equal(env.BLOB_READ_WRITE_TOKEN, undefined);
  assert.deepEqual(
    [env.VITE_DEMO_BACKEND, env.VITE_INTELLIGENCE, env.VITE_AI_ENGINE, env.VITE_INBOUND_EMAIL_DOMAIN, env.VITE_PLAUSIBLE_DOMAIN, env.VITE_RECETTE, env.VITE_DEMO],
    ['1', '1', '1', '', '', '', ''],
  );
  assert.equal(env.PATH, '/usr/bin');
  assert.ok(!JSON.stringify(env).includes(PROJET_PRODUCTION) && !JSON.stringify(env).includes('cle-de-production'));
});

test('build Vercel : CLAIRDOSSIER_DEMO_COMPLETE=1 lance le build de démonstration, avant toute autre branche', () => {
  const src = lire('scripts/vercel-build.mjs');
  const demo = src.indexOf("process.env.CLAIRDOSSIER_DEMO_COMPLETE === '1'");
  assert.ok(demo > 0 && demo < src.indexOf('process.env.BLOB_READ_WRITE_TOKEN)'));
  assert.match(src, /CLAIRDOSSIER_DEMO_COMPLETE === '1'\) \{[^}]*sh\('npm run build:demo'\)/s);
  const build = lire('scripts/demo/build.mjs');
  assert.match(build, /preview-neutralise\.mjs', '--pwa=demo'/, 'sortie neutralisée par le script existant');
  assert.match(build, /verifier\.mjs/, 'image vérifiée pendant le build');
});

test('politique de sécurité du contenu : WebAssembly autorisé une seule fois, et seulement dans la politique', () => {
  const page = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'sha256-abc='; style-src 'self'" /><p>script-src 'self'</p>`;
  const une = autoriserWasm(page);
  assert.match(une, /script-src 'self' 'wasm-unsafe-eval' 'sha256-abc='/);
  assert.equal(autoriserWasm(une), une);
  assert.ok(une.endsWith("<p>script-src 'self'</p>"));
});

test('image de base : jamais écrite dans public/ ni dans le dépôt', async () => {
  for (const out of ['public/demo', 'src/demo/base', '../ailleurs', 'docs']) await assert.rejects(buildDemoDb(out), /sortie refusée/, out);
});

test('comptes fictifs : domaine réservé aux essais, abonnements manifestement faux, mot de passe unique', () => {
  assert.equal(DEMO_COMPTES.length, 7);
  assert.equal(new Set(DEMO_COMPTES.map((c) => c.email)).size, 7);
  for (const c of DEMO_COMPTES) assert.ok(c.email.endsWith(`@${DEMO_EMAIL_DOMAIN}`), c.email);
  assert.match(DEMO_EMAIL_DOMAIN, /\.test$/, 'domaine de premier niveau réservé (RFC 2606)');
  assert.deepEqual(DEMO_COMPTES.filter((c) => c.offre).map((c) => [c.cle, c.offre]), [['artisan', 'entrepreneur'], ['pme', 'business-pme-20'], ['avocat', 'business-pme-pro'], ['nouveau', 'essentiel']]);
  assert.ok(DEMO_PASSWORD.length >= 6);
  const seed = lire('src/demo/seed/index.ts');
  assert.match(seed, /`demo_cus_\$\{c\.cle\}`, `demo_sub_\$\{c\.cle\}`, `demo_price_\$\{c\.offre\}`/);
  assert.doesNotMatch(seed, /sub_[0-9A-Za-z]{10,}|cus_[0-9A-Za-z]{10,}|price_[0-9A-Za-z]{10,}/, 'aucun identifiant Stripe réel');
});

test('liens signés : la page relais lit la même base de fichiers que le site, et son adresse se relit côté serveur', () => {
  const relais = lire('scripts/demo/relais/fichier.js');
  const runtime = lire('src/demo/runtime.ts');
  for (const nom of ["'clairdossier-demo-version'", 'clairdossier-demo-fichiers-${version}']) {
    assert.ok(relais.includes(nom) && runtime.includes(nom), nom);
  }
  assert.match(relais, /objectStore\('f'\)/);
  assert.match(runtime, /createObjectStore\('f'\)/);
  const jeton = makeJwt({ url: 'documents/abc/déf ghi.pdf', exp: 1 });
  const cible = relayTarget(new URL(`https://exemple.test/${RELAY_PATH}?t=${jeton}&download=${encodeURIComponent('Facture n°1.pdf')}`));
  assert.equal(cible, `${DEMO_URL}/storage/v1/object/sign/documents/abc/d%C3%A9f%20ghi.pdf?token=${jeton}&download=Facture%20n%C2%B01.pdf`);
  assert.equal(relayTarget(new URL(`https://exemple.test/${RELAY_PATH}`)), null);
  assert.equal(relayTarget(new URL(`https://exemple.test/autre.html?t=${jeton}`)), null);
});

test('dist/ (si un build est présent) : production sans trace de la démonstration ; démonstration sans trace de la production', (t) => {
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) return t.skip('aucun build présent');
  const tous = [...fichiers(dist)];
  const textes = tous.filter((f) => /\.(html|js|mjs|css|json|txt|xml|webmanifest)$/.test(f));
  if (existsSync(join(dist, 'demo', 'manifeste.json'))) {
    for (const f of textes) {
      const src = readFileSync(f, 'utf8');
      assert.ok(!src.includes(PROJET_PRODUCTION), `${f} : projet Supabase de production`);
      assert.doesNotMatch(src, /https:\/\/buy\.stripe\.com\/[A-Za-z0-9]/, `${f} : lien de paiement LIVE`);
    }
    for (const page of ['index.html', join('demonstration', 'index.html'), join('compte', 'index.html')]) {
      const html = readFileSync(join(dist, page), 'utf8');
      assert.match(html, /<meta name="robots" content="noindex, nofollow"/, page);
      assert.match(html, /script-src 'self' 'wasm-unsafe-eval'/, page);
      assert.match(html, /connect-src 'self' https:\/\/demo\.invalid /, page);
    }
    assert.equal(readFileSync(join(dist, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
  } else {
    assert.deepEqual(tous.filter((f) => /pglite|\.wasm$|[\\/]demo[\\/]manifeste/.test(f)), [], 'aucun fichier du moteur dans un build de production');
    for (const f of textes.filter((x) => /[\\/]assets[\\/]/.test(x))) {
      assert.doesNotMatch(readFileSync(f, 'utf8'), /demo\.invalid|clairdossier-demo|mountDemo|demo\/manifeste/, `${f} : trace de la démonstration`);
    }
  }
});
