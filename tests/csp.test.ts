// Politique de sécurité du contenu posée au build (scripts/lib/csp.ts) : directives, empreintes, couverture des pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildCsp, cspCovers, cspDirectives, inlineScripts, withCsp } from '../scripts/lib/csp.ts';
import { buildNotFoundPage } from '../scripts/prerender.ts';

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const index = lire('index.html');
const SB = 'https://buzgokfmxpmyceppvjpp.supabase.co';

test('CSP : directives de production (aucun script tiers, origines strictement nécessaires)', () => {
  const d = cspDirectives(index, {});
  assert.deepEqual(Object.keys(d), ['default-src', 'script-src', 'style-src', 'img-src', 'font-src', 'connect-src', 'frame-src', 'media-src', 'worker-src', 'manifest-src', 'object-src', 'base-uri', 'form-action']);
  assert.deepEqual(d['default-src'], ["'self'"]);
  assert.deepEqual(d['style-src'], ["'self'", "'unsafe-inline'"]);
  assert.deepEqual(d['img-src'], ["'self'", 'data:', 'blob:', SB]);
  assert.deepEqual(d['font-src'], ["'self'", 'data:']);
  assert.deepEqual(d['connect-src'], ["'self'", SB, 'wss://buzgokfmxpmyceppvjpp.supabase.co', 'https://plausible.io']);
  assert.deepEqual(d['frame-src'], ["'self'", 'blob:', SB]);
  assert.deepEqual(d['media-src'], ["'self'", 'blob:', SB]);
  for (const k of ['worker-src', 'manifest-src', 'base-uri', 'form-action']) assert.deepEqual(d[k], ["'self'"], k);
  assert.deepEqual(d['object-src'], ["'none'"]);
  // script-src : 'self' + empreintes seulement — ni 'unsafe-inline', ni 'unsafe-eval', ni hôte externe.
  assert.equal(d['script-src'][0], "'self'");
  for (const s of d['script-src'].slice(1)) assert.match(s, /^'sha256-[A-Za-z0-9+/]{43}='$/);
  assert.doesNotMatch(buildCsp(index, {}), /unsafe-eval|script-src[^;]*(unsafe-inline|https?:)/);
});

test('CSP : empreinte calculée sur chaque script en ligne exécutable réellement présent ; JSON-LD ignoré', () => {
  const scripts = inlineScripts(index);
  assert.equal(scripts.length, 1, 'index.html porte un seul script en ligne (fin de campagne DROIT10)');
  const attendu = `'sha256-${createHash('sha256').update(scripts[0]).digest('base64')}'`;
  assert.deepEqual(cspDirectives(index, {})['script-src'], ["'self'", attendu]);
  const page = '<meta charset="UTF-8" /><script type="application/ld+json">{"a":1}</script><script type="module" src="/a.js"></script><script src="/b.js"></script><script>x()</script><script type="module">y()</script>';
  assert.deepEqual(inlineScripts(page), ['x()', 'y()']);
  assert.equal(cspDirectives(page, {})['script-src'].length, 3);
});

test('CSP : URL Supabase et hôte de mesure lus dans les variables de build ; recette : dépôt direct autorisé', () => {
  const d = cspDirectives(index, { VITE_SUPABASE_URL: 'https://abc.supabase.co/', VITE_PLAUSIBLE_HOST: 'https://stats.exemple.fr' });
  assert.deepEqual(d['connect-src'], ["'self'", 'https://abc.supabase.co', 'wss://abc.supabase.co', 'https://stats.exemple.fr']);
  assert.ok(d['img-src'].includes('https://abc.supabase.co') && d['frame-src'].includes('https://abc.supabase.co'));
  // Valeur absente ou invalide : valeur de production par défaut, jamais une politique cassée ou élargie.
  for (const v of [undefined, '', 'n’importe quoi', 'javascript:alert(1)', "https://x.fr'; script-src *"]) {
    const sources = cspDirectives(index, { VITE_SUPABASE_URL: v })['connect-src'].join(' ');
    assert.match(sources, /^'self' https:\/\/[a-z0-9.%-]+ wss:\/\/[a-z0-9.%-]+ https:\/\/plausible\.io$/, String(v));
  }
  assert.ok(cspDirectives(index, { VITE_RECETTE: '1' })['connect-src'].includes('https://vercel.com'));
  assert.ok(!buildCsp(index, {}).includes('vercel'));
});

test('CSP : balise posée avant tout script, une seule fois, et vérifiable page par page', () => {
  assert.equal(cspCovers(index), false, 'la source (développement) ne porte aucune politique');
  const page = withCsp(index, {});
  assert.equal(withCsp(page, {}), page, 'idempotent');
  assert.equal((page.match(/http-equiv="Content-Security-Policy"/g) ?? []).length, 1);
  assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<script'));
  assert.ok(cspCovers(page));
  // Pages dérivées par le prérendu : coquille 404 / application, page avec JSON-LD.
  assert.ok(cspCovers(buildNotFoundPage(page)));
  assert.ok(cspCovers(page.replace('</head>', '<script type="application/ld+json">{}</script></head>')));
  // Un script en ligne ajouté après coup n'est pas couvert : le prérendu refuse la page.
  assert.equal(cspCovers(page.replace('</head>', '<script>alert(1)</script></head>')), false);
  assert.throws(() => withCsp('<html><head></head></html>', {}), /charset/);
});

test('CSP : lien court /v couvert (script de redirection autorisé par son empreinte) ; branchements de build en place', () => {
  const v = withCsp(lire('src/shortlink/v.html'), {});
  assert.ok(cspCovers(v));
  assert.equal(cspDirectives(v, {})['script-src'].length, 2);
  const vite = lire('vite.config.ts');
  assert.match(vite, /name: 'csp-meta',\s+apply: 'build'/, 'jamais en développement');
  assert.match(vite, /plugins: \[[^\]]*cspMeta\(\)/);
  assert.match(vite, /withCsp\(gabarit, env\)/);
  const prerendu = lire('scripts/prerender.ts');
  assert.equal((prerendu.match(/writePage\(/g) ?? []).length, 5, 'spa-shell, 404, coquilles et pages publiques passent par le contrôle');
});
