// Liens internes : les pages publiques sont servies avec une barre oblique finale (/tarifs/).
// Un lien sans barre passe par une redirection à chaque clic et à chaque passage de robot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { internalHref } from '../src/lib/seo.tsx';

test('internalHref : ajoute la barre finale au chemin, garde paramètres et ancre', () => {
  assert.equal(internalHref('/tarifs'), '/tarifs/');
  assert.equal(internalHref('/fonctionnalites/chronologie'), '/fonctionnalites/chronologie/');
  assert.equal(internalHref('/securite#dpa'), '/securite/#dpa');
  assert.equal(internalHref('/rendez-vous?segment=pme'), '/rendez-vous/?segment=pme');
  assert.equal(internalHref('/contact?topic=commercial#form'), '/contact/?topic=commercial#form');
});

test('internalHref : laisse inchangés accueil, chemins déjà corrects, fichiers, routes privées et liens hors site', () => {
  for (const inchange of [
    '/',
    '/#demonstration',
    '/blog/',
    '/securite/#dpa',
    '/rendez-vous/?segment=pme',
    '/llms.txt',
    '/blog/x.md',
    '/sitemap.xml',
    '/investisseurs/dossier.pdf',
    // Routes privées : le parcours d'authentification n'est pas touché (tests/cta.test.ts).
    '/inscription?next=%2Fdossier%2Fnouveau',
    '/connexion',
    '/compte',
    '/compte/dossier/42',
    '/dossier/nouveau',
    '/admin',
    // Hors site ou hors chemin.
    'https://www.clair-dossier.com/tarifs',
    '//exemple.fr/page',
    'mailto:contact@exemple.fr',
    'tel:+33700000000',
    '#ancre',
    '',
  ]) {
    assert.equal(internalHref(inchange), inchange, inchange);
  }
});

test('internalHref : appliquer deux fois ne change rien de plus', () => {
  for (const lien of ['/tarifs', '/securite#dpa', '/rendez-vous?segment=artisan', '/blog/mise-en-demeure']) {
    assert.equal(internalHref(internalHref(lien)), internalHref(lien));
  }
});

/* ── Lecture des sources : aucun lien interne public écrit sans barre finale ─── */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = fileURLToPath(new URL('../', import.meta.url));

/**
 * Hors périmètre : espace client, parcours d'authentification, administration, recette.
 * Ces écrans sont privés, jamais pré-rendus ni indexés ; ils ne sont pas modifiés ici.
 */
const HORS_PERIMETRE = [
  'src/recette/',
  'src/components/admin/',
  'src/components/account/',
  'src/components/dossier/',
  'src/components/intelligence/',
  'src/components/RequireAuth.tsx',
  'src/pages/Account.tsx',
  'src/pages/AdminConsole.tsx',
  'src/pages/DossierDetail.tsx',
  'src/pages/DossierFlow.tsx',
  'src/pages/Login.tsx',
  'src/pages/Signup.tsx',
];

/**
 * Fichiers de tarifs gelés (tests/paiements-geles.test.ts) et page des documents légaux :
 * non modifiables sans décision écrite du propriétaire. Leurs liens sans barre finale sont tolérés À LA CHAÎNE PRÈS ;
 * le jour où un fichier est dégelé et corrigé, retirer sa ligne ici.
 */
const FICHIERS_GELES: Record<string, string[]> = {
  'src/pages/Pricing.tsx': ['/contact', '/contact?topic=commercial'],
  'src/components/landing/PricingCinematic.tsx': ['/tarifs'],
  'src/components/sections/PricingPreview.tsx': ['/tarifs'],
  'src/data/pricing.ts': ['/contact?plan=sur-mesure'],
  'src/pages/LegalPage.tsx': ['/${p.slug}'],
};

/** Listes de liens gardées sans barre (comparées à l'adresse courante) et rendues par internalHref(). */
const LISTES_RENDUES_PAR_INTERNALHREF = ['src/components/Nav.tsx', 'src/components/Footer.tsx'];

// Attribut JSX : to="…", href='…', to={`…`}, to={"…"}.
const ATTRIBUT = /\b(?:to|href)=(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\}|\{"([^"]*)"\}|\{'([^']*)'\})/g;
// Entrée d'une liste de liens : { to: '…' }, href: "…", ctaHref: "…".
const PROPRIETE = /\b(?:to|href|ctaHref)\s*:\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/g;

/** Liens internes publics écrits sans barre finale dans un source (les ${…} valent un segment quelconque). */
function liensSansBarre(source: string, { proprietes = true } = {}): string[] {
  const trouves: string[] = [];
  for (const motif of proprietes ? [ATTRIBUT, PROPRIETE] : [ATTRIBUT]) {
    for (const m of source.matchAll(motif)) {
      const lien = m.slice(1).find((v) => v !== undefined) ?? '';
      const concret = lien.replace(/\$\{[^}]*\}/g, 'x');
      if (internalHref(concret) !== concret) trouves.push(lien);
    }
  }
  return trouves;
}

function fichiersSources(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return fichiersSources(chemin);
    return /\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts') ? [chemin] : [];
  });
}
const relatif = (chemin: string) => relative(RACINE, chemin).split(sep).join('/');
const lire = (rel: string) => readFileSync(join(RACINE, rel), 'utf8');

test('détecteur : reconnaît un lien public sans barre, ignore ce qui est correct, privé ou hors site', () => {
  assert.deepEqual(liensSansBarre('<Link to="/blog" className="x">'), ['/blog']);
  assert.deepEqual(liensSansBarre("<a href='/cgv'>"), ['/cgv']);
  assert.deepEqual(liensSansBarre('<Link to={`/blog/${post.slug}`}>'), ['/blog/${post.slug}']);
  assert.deepEqual(liensSansBarre('<Link to={"/tarifs"}>'), ['/tarifs']);
  assert.deepEqual(liensSansBarre("{ to: '/securite#dpa', label: 'DPA' }"), ['/securite#dpa']);
  assert.deepEqual(liensSansBarre('ctaHref: "/contact?plan=sur-mesure",'), ['/contact?plan=sur-mesure']);
  for (const correct of [
    '<Link to="/blog/">',
    '<Link to="/">',
    '<Link to={`/blog/${post.slug}/`}>',
    '<Link to={`/rendez-vous/?segment=${id}`}>',
    "{ to: '/securite/#dpa', label: 'DPA' }",
    '<Link to="/connexion">',
    '<Link to={`/compte/dossier/${d.id}`}>',
    '<Navigate to={`/connexion?next=${next}`} replace />',
    '<a href="#acces">',
    '<a href="https://clairnova.fr">',
    '<a href="mailto:contact@exemple.fr">',
    '<a href="/llms.txt">',
    '<Link to={item.to}>',
  ]) {
    assert.deepEqual(liensSansBarre(correct), [], correct);
  }
});

test('sources publiques : aucun lien interne public écrit sans barre finale', () => {
  const fautes: string[] = [];
  for (const chemin of fichiersSources(join(RACINE, 'src'))) {
    const rel = relatif(chemin);
    if (HORS_PERIMETRE.some((p) => rel === p || rel.startsWith(p))) continue;
    if (rel in FICHIERS_GELES) continue;
    const proprietes = !LISTES_RENDUES_PAR_INTERNALHREF.includes(rel);
    for (const lien of liensSansBarre(lire(rel), { proprietes })) fautes.push(`${rel} : ${lien}`);
  }
  assert.deepEqual(fautes, [], 'écrire la barre finale dans le lien (/tarifs/) ou le rendre par internalHref()');
});

test('fichiers gelés : seuls liens sans barre tolérés, à la chaîne près', () => {
  for (const [rel, toleres] of Object.entries(FICHIERS_GELES)) {
    const trouves = [...new Set(liensSansBarre(lire(rel)))].sort();
    assert.deepEqual(trouves, [...toleres].sort(), rel);
  }
});

test('menu, pied de page et pages de parcours : liens calculés rendus avec la barre finale', () => {
  for (const rel of LISTES_RENDUES_PAR_INTERNALHREF) {
    const source = lire(rel);
    assert.match(source, /to=\{internalHref\(item\.to\)\}/, `${rel} : liste rendue par internalHref()`);
    assert.doesNotMatch(source, /to=\{item\.to\}/, `${rel} : plus de lien rendu tel quel`);
  }
  // Rubrique active du menu : calculée sur l'adresse sans sa barre finale (pré-rendu et navigateur d'accord).
  const nav = lire('src/components/Nav.tsx');
  assert.match(nav, /pathname\.replace\(\/\\\/\+\$\/, ''\) \|\| '\/'/);
  assert.match(nav, /aria-current=\{estActif\(item\.to\) \? 'page' : undefined\}/);
  assert.doesNotMatch(nav, /NavLink/, 'NavLink compare /tarifs à /tarifs/ : remplacé par Link + aria-current');
  // Lien de démonstration des pages de parcours : paramètre conservé derrière la barre.
  assert.match(lire('src/pages/SegmentPage.tsx'), /const rdvHref = `\/rendez-vous\/\?segment=\$\{data\.segmentId\}`;/);
});
