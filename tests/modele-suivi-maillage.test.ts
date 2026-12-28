// Modèle de suivi téléchargeable, tableaux et liens des articles, maillage des fiches, mesure des clics de rendez-vous.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blogPosts } from '../src/data/blog';
import { blockTexts } from '../src/data/blog/reading';
import { features, nextFeatures } from '../src/data/features';
import { MODELE_SUIVI_COLONNES, MODELE_SUIVI_FICHIER, MODELE_SUIVI_LIGNES, modeleSuiviCsv } from '../src/data/modele-suivi';
import { SEGMENT_STEPS, segmentPages } from '../src/data/segments';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('modèle de suivi : le fichier publié est celui des données, lisible par Excel en français', () => {
  const csv = read(`public${MODELE_SUIVI_FICHIER}`);
  assert.equal(csv, modeleSuiviCsv(), 'relancer npm run gen:md');
  assert.equal(csv.charCodeAt(0), 0xfeff, 'marque UTF-8 absente');
  const lignes = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lignes.length, MODELE_SUIVI_LIGNES.length + 1);
  for (const l of lignes) assert.equal(l.split(';').length, MODELE_SUIVI_COLONNES.length + 1, l);
  for (const l of lignes.slice(1)) assert.match(l, /Exemple fictif, à remplacer$/);
});

test('articles : tableaux réguliers, exemples annoncés fictifs, liens internes avec barre finale', () => {
  let tableaux = 0;
  for (const p of blogPosts) {
    for (const b of p.content) {
      if (b.type === 'table') {
        tableaux += 1;
        for (const r of b.rows) assert.equal(r.length, b.head.length, p.slug);
        assert.match(b.caption, /fictif/i, p.slug);
        assert.ok(blockTexts(b).includes(b.rows[0][0]));
      }
      if (b.type === 'links') for (const l of b.items) assert.match(l.to, /^\/(.*\/|modeles\/[\w-]+\.csv)$/, l.to);
    }
  }
  assert.equal(tableaux, 1);
  const md = read('public/blog/organiser-un-dossier.md');
  assert.match(md, /\| N° \| Date \| Nature \|/);
  assert.match(md, /\]\(https:\/\/www\.clair-dossier\.com\/modeles\/modele-suivi-dossier\.csv\)/);
});

test('maillage : chaque fiche fonctionnalité reçoit trois liens des autres fiches, jamais d’elle-même', () => {
  const recus = new Map(features.map((f) => [f.slug, 0]));
  for (const f of features) {
    for (const n of nextFeatures(f.slug)) {
      assert.notEqual(n.slug, f.slug);
      recus.set(n.slug, recus.get(n.slug)! + 1);
    }
  }
  for (const [slug, n] of recus) assert.equal(n, 3, slug);
});

test('pages métier : exemple complet, étapes vers des fiches existantes, rappels jamais annoncés disponibles', () => {
  for (const s of segmentPages) {
    assert.ok(s.exemple.lignes.length >= 3, s.slug);
    for (const l of s.exemple.lignes) assert.equal(l.length, 3, s.slug);
  }
  const chemins = new Set(features.map((f) => `/fonctionnalites/${f.slug}/`));
  for (const l of SEGMENT_STEPS.flatMap((s) => s.links)) assert.ok(chemins.has(l.to), l.to);
  assert.match(SEGMENT_STEPS[1].statut, /rappels automatiques à l'étude/);
  assert.match(read('src/pages/SegmentPage.tsx'), /Exemple fictif : \$\{/);
});

test('mesure : les quatre liens WhatsApp et e-mail de /rendez-vous sont comptés à part des demandes reçues', () => {
  const page = read('src/pages/RendezVous.tsx');
  assert.equal(page.match(/trackEvent\('clic_rendez_vous', \{ canal: 'whatsapp' \}\)/g)?.length, 2);
  assert.equal(page.match(/trackEvent\('clic_rendez_vous', \{ canal: 'email' \}\)/g)?.length, 2);
});
