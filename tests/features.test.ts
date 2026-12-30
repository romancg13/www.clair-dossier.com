import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CRITERES_LOGICIEL, CRITERES_TITRE } from '../src/data/criteres-logiciel';
import { FEATURE_GROUPS, features } from '../src/data/features';

const SLUGS = [
  'creation-guidee', 'depot-de-pieces', 'chronologie', 'transmission-validee', 'suivi-statuts',
  'espace-securise', 'donnees-protegees', 'calendrier-relances', 'recapitulatif-transmission',
];

test('fonctionnalités : les neuf fiches et leurs URL sont préservées', () => {
  assert.deepEqual(features.map((f) => f.slug).sort(), [...SLUGS].sort());
});

test('fonctionnalités : 4 groupes, chaque fiche dans exactement un groupe', () => {
  assert.equal(FEATURE_GROUPS.length, 4);
  const ids = new Set(FEATURE_GROUPS.map((g) => g.id));
  for (const f of features) assert.ok(ids.has(f.group), f.slug);
});

test('fonctionnalités : aucune capacité inventée dans les textes publics', () => {
  const text = JSON.stringify(features).toLowerCase();
  for (const banned of ['signature électronique', 'relance automatique', "l'ia analyse", 'analyse ia', 'conseil automatisé']) {
    assert.ok(!text.includes(banned), banned);
  }
});

test('critères de choix : rappels, lecture et comptes à plusieurs jamais annoncés disponibles, fiches liées depuis l’accueil et le kit', () => {
  const etat = (question: RegExp) => CRITERES_LOGICIEL.find(([q]) => question.test(q))?.[2];
  assert.equal(etat(/rappel/i), 'À l’étude');
  assert.equal(etat(/lit-il/i), 'Au cas par cas');
  assert.equal(etat(/plusieurs/i), 'Sur devis');
  assert.match(CRITERES_TITRE, new RegExp(`${['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'][CRITERES_LOGICIEL.length]} points`));
  const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  for (const slug of ['calendrier-relances', 'recapitulatif-transmission', 'transmission-validee']) {
    for (const p of ['src/components/landing/DemoParcours.tsx', 'src/data/blog/kit-documentaire.ts']) {
      assert.ok(lire(p).includes(`/fonctionnalites/${slug}/`), `${p} : ${slug}`);
    }
  }
});
