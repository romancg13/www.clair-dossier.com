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
