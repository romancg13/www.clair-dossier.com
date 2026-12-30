import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { readFileSync } from 'node:fs';

import { appShellRoutes, buildSpaShell } from '../scripts/prerender.ts';
import { publicRoutes } from '../src/data/routes.ts';
import { isPrivatePath } from '../src/lib/seo.tsx';

test('coquilles d’application : routes privées uniquement, jamais une page publique', () => {
  const shells = appShellRoutes({});
  const publics = new Set(publicRoutes().map((r) => r.path));
  assert.deepEqual(shells, ['/inscription', '/connexion', '/compte', '/dossier/nouveau', '/admin']);
  for (const path of shells) {
    assert.ok(isPrivatePath(path), `${path} doit rester privée (noindex à l'exécution)`);
    assert.ok(!publics.has(path), `${path} ne doit pas être une route publique prérendue`);
  }
});

test('/demo n’existe que dans un build VITE_DEMO=1', () => {
  assert.ok(!appShellRoutes({}).includes('/demo'));
  assert.ok(appShellRoutes({ VITE_DEMO: '1' }).includes('/demo'));
});

test('coquille SPA (spa-shell.html) : noindex, sans canonique — jamais une copie indexable de l’accueil', () => {
  const lire = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  const gabarit = lire('index.html');
  // Le gabarit des pages publiques reste indexable, avec sa canonique.
  assert.match(gabarit, /<meta name="robots" content="index, follow/);
  assert.match(gabarit, /<link rel="canonical" href="https:\/\/www\.clair-dossier\.com\/" \/>/);
  const coquille = buildSpaShell(gabarit);
  assert.equal((coquille.match(/<meta name="robots" content="noindex, follow"/g) ?? []).length, 1);
  assert.doesNotMatch(coquille, /name="robots" content="index/);
  assert.doesNotMatch(coquille, /rel="canonical"/);
  assert.match(coquille, /<div id="root"><\/div>/, 'coquille vierge : rendu côté client');
  // Sans balise à remplacer, le build s'arrête au lieu d'écrire une coquille indexable.
  assert.throws(() => buildSpaShell('<html><head></head><body></body></html>'), /robots/);
  // Le pré-rendu écrit la coquille dérivée et garde `template` pour la 404 et les pages publiques.
  const prerendu = lire('scripts/prerender.ts');
  assert.match(prerendu, /const coquille = buildSpaShell\(template\);\s+writePage\(join\(dist, 'spa-shell\.html'\), coquille\);/);
  assert.match(prerendu, /const notFound = buildNotFoundPage\(template\);/);
  assert.doesNotMatch(prerendu, /template = buildSpaShell/);
});
