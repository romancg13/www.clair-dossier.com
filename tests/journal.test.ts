import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blogPosts, journalReviewAlerts } from '../src/data/blog';
import { readingMinutes } from '../src/data/blog/reading';

test('journal : durée de lecture calculée depuis le texte, jamais codée en dur', () => {
  for (const p of blogPosts) {
    assert.ok(p.wordCount > 150, `${p.slug} : texte trop court`);
    assert.equal(p.readMinutes, readingMinutes(p.wordCount));
  }
});

test('journal : les trois contenus demandés sont publiés, sans doublon de slug', () => {
  const slugs = blogPosts.map((p) => p.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const s of ['organiser-un-dossier', 'conservation-documents', 'rgpd-legaltech']) assert.ok(slugs.includes(s), s);
});

test('journal : dates honnêtes et sources officielles sur les articles révisés', () => {
  for (const p of blogPosts) {
    assert.match(p.date, /^\d{4}-\d{2}-\d{2}$/);
    if (p.updated) {
      assert.ok(p.updated >= p.date, `${p.slug} : mise à jour antérieure à la publication`);
      assert.ok((p.sources ?? []).length > 0, `${p.slug} : révisé sans source`);
    }
    assert.notEqual(p.author, '', 'auteur requis');
  }
});

test('journal : alerte de révision pour les articles non revus', () => {
  const alerts = journalReviewAlerts('2026-09-19');
  const slugs = alerts.map((a) => a.slug);
  for (const s of ['ia-droit', 'mediation-contentieux', 'mise-en-demeure']) assert.ok(slugs.includes(s), s);
  assert.ok(!slugs.includes('organiser-un-dossier'));
});

test('journal : règles juridiques relues le 29/12/2026 — un scan est une copie, aucun plafond d’aide chiffré, tribunal nommé', () => {
  const texte = (slug: string) => JSON.stringify(blogPosts.find((p) => p.slug === slug));
  const rdv = texte('preparer-rendez-vous-avocat');
  const organiser = texte('organiser-un-dossier');
  // Un scan relève de l'article 1379 (copie), jamais de 1366 (écrit électronique d'origine).
  for (const t of [organiser, texte('conservation-documents')]) assert.match(t, /copie[^"]*article 1379/);
  assert.doesNotMatch(texte('conservation-documents'), /copie numérique[^"]*article 1366/);
  // Les plafonds de l'aide juridictionnelle changent : la page renvoie aux montants en vigueur, sans chiffre.
  assert.match(rdv, /consultez les montants en vigueur/);
  assert.deepEqual([...rdv.matchAll(/\d[\d\s ]*(?:euros|€)/g)].map((m) => m[0]), ['5 000 euros']);
  assert.match(rdv, /5 000 euros[^"]*tribunal judiciaire[^"]*750-1/);
  // Version de l'article 750-1 remplacée au 1er octobre 2023 : ne plus la citer.
  assert.doesNotMatch(rdv, /LEGIARTI000039501708/);
});
