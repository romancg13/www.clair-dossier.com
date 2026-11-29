/**
 * Pages publiques plus simples (2026-11-29) — garde-fous du parcours :
 *  - l'accueil dit QUOI en une phrase, montre trois temps et nomme les six
 *    documents du catalogue réel ;
 *  - l'analyse automatique n'est jamais annoncée sans sa condition ;
 *  - un seul bouton principal par écran d'accueil, le reste en liens ;
 *  - l'inscription garde les champs exigés par validateSignup, sans plus.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { DELIVERABLE_CATALOG } from '../supabase/functions/_shared/analysis-model.ts';
import { partial, planned } from '../src/data/product-status.ts';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;

const home = read('../src/components/landing/HomeCinematic.tsx');
const hero = read('../src/components/landing/HeroCinematic.tsx');
const troisTemps = read('../src/components/landing/TroisTemps.tsx');
const final = read('../src/components/landing/FinalCinematic.tsx');

test('accueil : un seul H1 et le message principal juste dessous', () => {
  assert.equal(count(hero, /<h1\b/g), 1);
  assert.ok(
    hero.includes('Déposez vos documents. ClairDossier les analyse, les organise et les suit.'),
    'message principal imposé',
  );
  assert.ok(hero.indexOf('<h1') < hero.indexOf('Déposez vos documents.'), 'sous le H1');
  for (const other of [home, troisTemps, final]) assert.equal(count(other, /<h1\b/g), 0);
});

test('accueil : un bouton principal et un lien secondaire, en tête comme en fin de page', () => {
  for (const [name, src] of [['hero', hero], ['final', final]] as const) {
    assert.equal(count(src, /cd-btn-primary/g), 1, `${name} : un seul bouton principal`);
    // Aucun second bouton « pilule » : le secondaire est un lien souligné.
    assert.equal(count(src, /rounded-full border [^"]*px-6 py-3\.5/g), 0, `${name} : pas de second bouton`);
  }
  assert.match(hero, /Voir comment ça marche/);
});

test('accueil : une seule section « comment ça marche », trois temps', () => {
  assert.equal(count(home, /<TroisTemps \/>/g), 1);
  // Les quatre chapitres « trois gestes » ne sont plus montés sur l'accueil.
  assert.doesNotMatch(home, /<(StoryScene|ChapterStructure|ChapterDeadlines|ChapterOverview) \/>/);
  assert.equal(count(troisTemps, /<Temps\b/g), 3);
  for (const titre of ['Déposez vos documents', 'ClairDossier travaille', 'Retrouvez vos résultats']) {
    assert.ok(troisTemps.includes(`titre="${titre}"`), titre);
  }
});

test('les six documents portent les noms exacts du catalogue', () => {
  assert.equal(DELIVERABLE_CATALOG.length, 6);
  for (const { label } of DELIVERABLE_CATALOG) {
    assert.ok(troisTemps.includes(`nom: '${label}'`), `« ${label} » nommé sur l'accueil`);
  }
  assert.equal(count(troisTemps, /\{ nom: '/g), 6, 'six documents, pas un de plus');
});

test('analyse automatique : toujours avec sa condition, jamais de promesse en plus', () => {
  assert.match(troisTemps, /avec votre accord, là où le service est ouvert/);
  assert.match(troisTemps, /to="\/etat-du-produit"/);
  assert.match(hero, /Analyse avec votre accord/);
  // Les relances restent des brouillons : rien n'est envoyé seul.
  assert.match(troisTemps, /Rien n’est envoyé sans vous/);
  // L'état du produit le dit aussi, en « partiel » (ouverture progressive).
  const entry = partial.find((e) => e.label === 'Analyse automatique des documents');
  assert.ok(entry, 'entrée « partiel » dans l’état du produit');
  for (const { label } of DELIVERABLE_CATALOG) assert.ok(entry.detail.includes(label), label);
  assert.match(entry.detail, /accord exprès/);
  assert.match(entry.detail, /pas encore proposé à tous les comptes/);
  // Ce qui reste « prévu » n'est pas annoncé comme acquis sur l'accueil.
  const accueil = [hero, troisTemps, final].join('\n').toLowerCase();
  for (const banned of ['relance automatique', 'rappel automatique', 'envoi automatique', 'validation par un professionnel']) {
    assert.ok(!accueil.includes(banned), banned);
  }
  assert.ok(planned.some((p) => p.label.startsWith('Relances automatiques')), 'toujours « prévu »');
});

test('second niveau : replié à l’écran, présent dans le HTML (balises <details>)', () => {
  assert.match(troisTemps, /<details\b/);
  const features = read('../src/pages/FeaturesIndex.tsx');
  assert.equal(count(features, /<Disclosure\b/g), 3);
  assert.equal(count(features, /<h1\b/g), 1);
  assert.match(read('../src/pages/SegmentPage.tsx'), /<details\b/);
  // /securite : les indicateurs techniques gardent leur ancre, dans un bloc replié.
  assert.match(read('../src/pages/Security.tsx'), /<Disclosure id="indicateurs"/);
});

test('inscription : champs exigés conservés, téléphone au second niveau, un seul bouton d’envoi', () => {
  const signup = read('../src/pages/Signup.tsx');
  for (const name of ['companyType', 'firstName', 'lastName', 'companyName', 'email', 'password', 'phone', 'cgv']) {
    assert.ok(signup.includes(`name="${name}"`), name);
  }
  const fold = signup.slice(signup.indexOf('<details'), signup.indexOf('</details>'));
  assert.ok(fold.includes('name="phone"'), 'téléphone replié');
  assert.equal(count(fold, /name="/g), 1, 'rien d’obligatoire dans le bloc replié');
  // Un bouton d'envoi par écran (formulaire, puis vérification du code).
  assert.equal(count(signup, /type="submit"/g), 2);
  assert.doesNotMatch(signup, /Champs obligatoires/);
  const login = read('../src/pages/Login.tsx');
  assert.equal(count(login, /<input\b/g), 2);
  assert.equal(count(login, /type="submit"/g), 1);
});

test('contact : trois moyens directs, un formulaire court, aucune promesse de délai en titre', () => {
  const contact = read('../src/pages/Contact.tsx');
  const h1 = contact.slice(contact.indexOf('<h1'), contact.indexOf('</h1>'));
  assert.doesNotMatch(h1, /heure|minute/);
  assert.match(contact, /buildWhatsAppUrl\(/);
  assert.match(contact, /href=\{PHONE_HREF\}/);
  assert.match(contact, /mailto:/);
  // Le sujet tient dans une liste déroulante : plus de grille de boutons.
  assert.doesNotMatch(contact, /aria-pressed/);
  assert.equal(count(contact, /type="submit"/g), 2, 'un bouton par parcours (WhatsApp / partenaire)');
});
