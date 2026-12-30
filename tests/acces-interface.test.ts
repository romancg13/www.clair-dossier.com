// Branchements de l'interface : droits par dossier, textes sur l'administration, installation sur site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmDeleteDialog } from '../src/components/account/ConfirmDeleteDialog.tsx';
import { PAGE_SUR_SITE, SUR_SITE } from '../src/lib/flags.ts';

// Le client Supabase lit import.meta.env (absent hors Vite) : remplacé, aucun appel réseau.
registerHooks({ resolve: (s, c, next) => (s === './supabase' ? { url: 'data:text/javascript,export const supabase = {}', shortCircuit: true } : next(s, c)) });
const { depotRefuse } = await import('../src/lib/document-links.ts');

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('sur site : les pages ouvertes sont celles de la façade ; tarifs, inscription et accueil mènent au compte', () => {
  const app = lire('deploy/sur-site/facade/Caddyfile').match(/@app path (.+)/)?.[1].split(' ') ?? [];
  const pages = app.filter((p) => /^\/[a-z/-]+\*$/.test(p) && !p.startsWith('/assets')).map((p) => p.slice(0, -1));
  assert.ok(pages.length >= 8, `pages de la façade introuvables : ${pages}`);
  for (const p of [...pages, '/compte/dossier/11111111-1111-4111-8111-111111111111']) {
    assert.match(p, PAGE_SUR_SITE);
    assert.match(`${p}/`, PAGE_SUR_SITE);
  }
  for (const p of ['/', '/tarifs', '/inscription', '/admin', '/contact', '/blog/x', '/compte/autre', '/securite/x']) assert.doesNotMatch(p, PAGE_SUR_SITE);
  assert.match(lire('deploy/sur-site/application/Dockerfile'), /VITE_INSTALLATION=sur_site/);
  assert.equal(SUR_SITE, false, 'offre hébergée par défaut');
  assert.match(lire('src/App.tsx'), /if \(SUR_SITE && !PAGE_SUR_SITE\.test\(pathname\)\)/);
  assert.match(lire('src/pages/Account.tsx'), /\{!SUR_SITE && <SubscriptionPanel/);
  assert.match(lire('src/lib/analytics.ts'), /const DOMAIN = SUR_SITE \? undefined :/);
});

test('dossier : chaque commande suit son droit ; sans la migration, liens signés inchangés', () => {
  const s = lire('src/pages/DossierDetail.tsx');
  for (const droit of ['ajouter', 'modifier', 'telecharger', 'supprimer']) assert.ok(s.includes(`autorise("${droit}")`), droit);
  assert.match(s, /droits === null\s*\? \{ onRefreshLink/);
  assert.match(s, /droits\?\.length \? \[\{ id: "acces"/);
  assert.match(lire('src/pages/Account.tsx'), /<ConfidentialiteDonnees.*\{\.\.\.panneaux\}/);
  for (const e of [{ status: 403 }, { statusCode: '403' }, { code: '42501' }, { message: 'new row violates row-level security policy' }]) assert.ok(depotRefuse(e), JSON.stringify(e));
  for (const e of [null, { status: 500 }, { message: 'Failed to fetch' }]) assert.equal(depotRefuse(e), false, JSON.stringify(e));
});

test('administration : aucun titre ni lien de dossier client, aucune promesse de restauration', () => {
  const ia = lire('src/components/admin/AdminPrivateAi.tsx');
  assert.doesNotMatch(ia, /r\.title|r\.typology|\/compte\/dossier\//);
  const html = renderToStaticMarkup(
    createElement(ConfirmDeleteDialog, { open: true, audience: 'admin', dossierTitle: 'Dossier fictif', owner: null, meta: 'x', pending: false, error: null, onConfirm: () => {}, onCancel: () => {} } as Parameters<typeof ConfirmDeleteDialog>[0]),
  );
  assert.match(html, /aucune\s+suppression définitive/);
  assert.doesNotMatch(html, /restaurable|restaur/);
  assert.doesNotMatch(lire('src/pages/Account.tsx'), /intégralité des dossiers|pour le récupérer|à tout moment/);
  assert.doesNotMatch(lire('src/pages/DemoDossier.tsx'), /Activer le traitement|Activez le traitement|conditions ia-/);
});
