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

test('création : le propriétaire choisi est envoyé, puis celui rendu par la base sert aux fichiers et à l’écran de fin', () => {
  const s = lire('src/pages/DossierFlow.tsx');
  assert.match(s, /\.insert\(\{\s*user_id: proprietaire,/);
  assert.match(s, /uploadFiles\(dossierId, titulaire\)/);
  assert.match(s, /organisation: nomOrganisation\(titulaire\)/);
  assert.match(s, /saved\.organisation\s*\?/);
});

test('Mon compte : la liste des dossiers est relue après un départ ou une invitation acceptée', () => {
  assert.match(lire('src/pages/Account.tsx'), /usePanneauxAcces\([^\n]*setReloadKey\(\(k\) => k \+ 1\)\)/);
  assert.match(lire('src/components/organisation/usePanneauxAcces.tsx'), /await lecture\.relire\(\);\s*onChange\(\);/);
});

test('console : une étape forcée peut revenir au suivi automatique', () => {
  assert.match(lire('src/components/admin/AdminAutomation.tsx'), /<option value="">Étape : automatique<\/option>/);
});

test('dépôt au clavier : aucun champ de fichier retiré de l’ordre de tabulation, focus visible sur l’étiquette', () => {
  for (const f of ['src/pages/DossierFlow.tsx', 'src/pages/DossierDetail.tsx']) {
    const champs = [...lire(f).matchAll(/<label className="([^"]*)">(?:(?!<label)[^])*?<input\b(?:(?!<label)[^])*?type="file"([^]*?)\/>/g)];
    assert.ok(champs.length, f);
    for (const [, etiquette, champ] of champs) {
      assert.match(champ, /className="sr-only"/, f);
      assert.match(etiquette, /\brelative\b.*has-focus-visible:outline-2/, f);
    }
    assert.equal(champs.length, lire(f).split('type="file"').length - 1, `${f} : tous les champs sont vérifiés`);
  }
});

test('textes : l’accès aux pièces est vérifié à chaque ouverture, plus de « lien signé » annoncé', () => {
  for (const f of ['src/data/features.ts', 'src/data/segments.ts', 'src/components/sections/SecurityBlock.tsx', 'src/components/landing/TrustChapter.tsx']) {
    assert.doesNotMatch(lire(f), /liens? (?:temporaires?|signés?)/i, f);
    assert.match(lire(f), /vérifié à chaque ouverture/, f);
  }
  const mobile = lire('mobile/app/parametres/confidentialite.tsx');
  assert.doesNotMatch(mobile, /administrateurs de la plateforme peuvent/);
  assert.match(mobile, /votre accord/);
});
