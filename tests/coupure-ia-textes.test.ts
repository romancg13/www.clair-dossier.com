/**
 * Textes publics après la fin de l'envoi des pièces à une IA externe (30/12/2026) :
 * le contrat publié n'est pas réécrit, l'information datée est là, l'accès réel de
 * l'administration n'est pas passé sous silence, et plus rien ne demande d'accord.
 */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { blogPosts } from '../src/data/blog';
import { legalPages } from '../src/data/legal';
import { operational, partial, planned } from '../src/data/product-status';
import { segmentPages } from '../src/data/segments';
import { ANCIEN_SOUS_TRAITANT_IA, CONFIDENTIALITE, subprocessors } from '../src/data/trust';

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const section = (page: string, id: string) => legalPages[page].sections.find((s) => s.id === id);

/** Empreinte des textes contractuels publiés avant la coupure (commit 7a0bbe1). Ne changer que sur décision écrite du propriétaire. */
const empreinte = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

test('CGV article 6 et bases légales : texte publié inchangé', () => {
  assert.equal(empreinte(section('cgv', 'ia')), '1b9b8b90e587bb3c9818f635b435402bfed3850d2d663f9e91eca10a6578b954');
  assert.equal(empreinte(section('politique-confidentialite', 'base-legale')), 'd10169669cc96336421095348fcbf7fbd16ce3ba07585b753dec28fd0a6edcd6');
});

test('CGV : l’information datée précède l’article 6 et dit qu’elle ne modifie pas le contrat', () => {
  const ids = legalPages.cgv.sections.map((s) => s.id);
  assert.equal(ids.indexOf('information-analyse') + 1, ids.indexOf('ia'));
  const info = JSON.stringify(section('cgv', 'information-analyse'));
  assert.match(info, /Depuis le 30 décembre 2026, aucune pièce n'est transmise à Anthropic/);
  assert.match(info, /ne modifie pas les présentes CGV/);
});

test('Confidentialité : chaque passage concerné commence par l’information datée, le passé reste décrit', () => {
  for (const id of ['information-analyse', 'finalites', 'destinataires', 'conservation', 'vos-droits', 'securite']) {
    assert.match(JSON.stringify(section('politique-confidentialite', id)?.blocks[0]), /30 décembre 2026/, id);
  }
  const page = JSON.stringify(legalPages['politique-confidentialite']);
  for (const passe of ['clauses contractuelles types', 'supprime sous 30 jours', 'La trace de ces acceptations est conservée']) {
    assert.ok(page.includes(passe), passe);
  }
});

test('Sous-traitants actifs : plus d’IA externe ; le traitement passé reste annoncé', () => {
  assert.ok(!JSON.stringify(subprocessors).includes('Anthropic'));
  for (const actif of ['Supabase', 'Stripe', 'Resend', 'Vercel', 'Plausible', 'WhatsApp']) {
    assert.ok(subprocessors.some((s) => s.name.includes(actif)), actif);
  }
  for (const f of ['src/pages/Security.tsx', 'scripts/gen-markdown.ts']) assert.match(lire(f), /ANCIEN_SOUS_TRAITANT_IA/, f);
  assert.ok(lire('public/securite.md').includes(ANCIEN_SOUS_TRAITANT_IA));
});

test('« La confidentialité de vos données » : trois rubriques, deux situations, accès réel de l’administration', () => {
  assert.deepEqual(CONFIDENTIALITE.map((r) => r.title), ['Stockage et analyse', 'Droits d’accès', 'Assistance']);
  for (const r of CONFIDENTIALITE) assert.ok(r.hebergee.length > 0 && r.surSite.length > 0, r.id);
  const assistance = CONFIDENTIALITE[2].hebergee.join(' ');
  assert.match(assistance, /peuvent techniquement consulter vos dossiers/);
  assert.match(assistance, /pas encore enregistrées/);
  assert.match(CONFIDENTIALITE[0].surSite.join(' '), /cas par cas/);
  const page = lire('src/pages/Security.tsx');
  for (const ancre of ['conformite', 'dpa', 'sous-traitants', 'conservation', 'secret-professionnel', 'continuite', 'journal']) {
    assert.ok(page.includes(`id="${ancre}"`), `ancre conservée : #${ancre}`);
  }
});

test('Aucun autre texte public n’annonce de pilote, d’accord à donner ou d’administrateur unique', () => {
  const textes = [
    JSON.stringify([operational, partial.filter((e) => !/arrêtée/.test(e.label)), planned, segmentPages, blogPosts]),
    ...['src/data/authors.ts', 'src/data/workspaces.ts', 'src/data/criteres-logiciel.ts', 'src/pages/SegmentPage.tsx',
      'src/components/sections/SecurityBlock.tsx', 'public/llms.txt'].map(lire),
  ].join('\n');
  assert.doesNotMatch(textes, /phase pilote|en pilote|acceptation expresse|accord exprès|accepté l'analyse|administrateur unique/i);
  assert.doesNotMatch(textes, /Anthropic/);
});
