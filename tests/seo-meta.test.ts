/**
 * Métadonnées SEO portées par les données (blog, segments, pages légales,
 * fonctionnalités) et fichiers destinés aux robots (robots.txt, llms.txt).
 * Les pages à métadonnées codées en dur sont contrôlées au pré-rendu
 * (scripts/prerender.ts, avertissements « prerender (SEO) »).
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { blogPosts } from '../src/data/blog/index.ts';
import { features } from '../src/data/features.ts';
import { legalPages } from '../src/data/legal.ts';
import { segmentPages } from '../src/data/segments.ts';
import { formatTitle } from '../src/lib/seo.tsx';

const TITLE_MAX = 65;
const DESC_MIN = 120;
const DESC_MAX = 160;

const metas = [
  ...blogPosts.map((p) => ({ id: `/blog/${p.slug}`, title: p.metaTitle, description: p.metaDescription })),
  ...segmentPages.map((s) => ({ id: `/${s.slug}`, title: s.metaTitle, description: s.metaDescription })),
  ...Object.values(legalPages).map((l) => ({ id: `/${l.slug}`, title: l.title, description: l.metaDescription })),
  ...features.map((f) => ({ id: `/fonctionnalites/${f.slug}`, title: f.title, description: f.metaDescription ?? f.blurb })),
];

test('titres complets ≤ 65 caractères et uniques', () => {
  const seen = new Set<string>();
  for (const m of metas) {
    const full = formatTitle(m.title);
    assert.ok(full.length <= TITLE_MAX, `${m.id} : titre de ${full.length} caractères`);
    assert.ok(!seen.has(full), `${m.id} : titre dupliqué`);
    seen.add(full);
  }
});

test('descriptions entre 120 et 160 caractères', () => {
  for (const m of metas) {
    const n = m.description.length;
    assert.ok(n >= DESC_MIN && n <= DESC_MAX, `${m.id} : description de ${n} caractères`);
  }
});

const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');

test('robots.txt : espaces privés exclus, robots de recherche IA autorisés, choix d’entraînement conservé', () => {
  for (const p of ['/dossier/', '/compte', '/admin', '/connexion', '/inscription', '/investisseurs/']) {
    assert.match(robots, new RegExp(`^Disallow: ${p}$`, 'm'), `Disallow ${p} manquant`);
  }
  // Un seul groupe : chaque robot nommé reçoit « Allow: / » et les mêmes Disallow.
  assert.equal((robots.match(/^Allow: \/$/gm) ?? []).length, 1);
  for (const bot of ['*', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot', 'GPTBot', 'Google-Extended']) {
    assert.ok(robots.includes(`User-agent: ${bot}\n`), `${bot} absent`);
  }
  assert.match(robots, /^Sitemap: https:\/\/www\.clair-dossier\.com\/sitemap\.xml$/m);
});

const llms = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');

test('llms.txt : daté, analyse IA locale seulement (information du 30/12/2026), prix nets, tous les articles cités', () => {
  assert.match(llms, /Mis à jour le \d{1,2} \S+ \d{4}/);
  assert.match(llms, /CGV, article 6/);
  assert.match(llms, /Depuis le 30 décembre 2026, aucune pièce n'est envoyée à une intelligence artificielle externe/);
  assert.doesNotMatch(llms, /ouverture progressive|phase pilote|acceptation expresse/i);
  assert.match(llms, /293 B du CGI/);
  assert.doesNotMatch(llms, /\bHT\b/, 'les prix sont nets (TVA non applicable)');
  for (const p of blogPosts) assert.ok(llms.includes(`/blog/${p.slug}/`), `article ${p.slug} absent`);
  for (const f of features) assert.ok(llms.includes(f.slug), `fonctionnalité ${f.slug} absente`);
});
