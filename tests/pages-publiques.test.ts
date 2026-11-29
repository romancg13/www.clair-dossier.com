/**
 * Site public ORIGINAL (décision du fondateur, 2026-11-29) — garde-fous :
 *  - les pages publiques, l'accueil et ses animations, la navigation, le logo et l'en-tête sont ceux de la
 *    production 62f010e, octet pour octet (empreintes dans tests/site-original.json) ;
 *  - la refonte écartée (accueil « trois temps », navigation client à quatre entrées) n'est plus montée ;
 *  - l'état du produit continue de dire, avec sa condition, ce que fait l'analyse automatique.
 * Modifier une de ces pages = décision écrite du fondateur, puis mise à jour de tests/site-original.json.
 */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { DELIVERABLE_CATALOG } from '../supabase/functions/_shared/analysis-model.ts';
import { partial, planned } from '../src/data/product-status.ts';

const racine = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, racine), 'utf8');
const gel = JSON.parse(read('tests/site-original.json')) as { reference: string; fichiers: Record<string, string> };

test('site public : chaque fichier gelé est identique à la production 62f010e', () => {
  assert.equal(gel.reference, '62f010e');
  const fichiers = Object.entries(gel.fichiers);
  assert.ok(fichiers.length >= 80, 'pages publiques, accueil, sections, navigation, logo');
  for (const [fichier, empreinte] of fichiers) {
    assert.ok(existsSync(new URL(fichier, racine)), `${fichier} : supprimé`);
    assert.equal(createHash('sha256').update(readFileSync(new URL(fichier, racine))).digest('hex'), empreinte, `${fichier} : modifié`);
  }
  for (const page of ['src/pages/Home.tsx', 'src/pages/FeaturesIndex.tsx', 'src/pages/Security.tsx', 'src/pages/Contact.tsx', 'src/pages/Signup.tsx', 'src/pages/Login.tsx', 'src/components/landing/HeroCinematic.tsx', 'src/components/Nav.tsx', 'src/components/Logo.tsx']) {
    assert.ok(gel.fichiers[page], `${page} figure dans le gel`);
  }
});

test('accueil : la mise en scène d’origine, sans la section « trois temps » écartée', () => {
  const home = read('src/components/landing/HomeCinematic.tsx');
  assert.match(home, /<StoryScene \/>/);
  assert.doesNotMatch(home, /TroisTemps/);
  assert.ok(!existsSync(new URL('src/components/landing/TroisTemps.tsx', racine)));
  assert.ok(!existsSync(new URL('src/components/account/ClientNav.tsx', racine)));
});

test('analyse automatique : l’état du produit la dit avec sa condition, jamais comme acquise pour tous', () => {
  const entry = partial.find((e) => e.label === 'Analyse automatique des documents');
  assert.ok(entry, 'entrée « partiel » dans l’état du produit');
  for (const { label } of DELIVERABLE_CATALOG) assert.ok(entry.detail.includes(label), label);
  assert.match(entry.detail, /accord exprès/);
  assert.match(entry.detail, /pas encore proposé à tous les comptes/);
  assert.ok(planned.some((p) => p.label.startsWith('Relances automatiques')), 'toujours « prévu »');
});
