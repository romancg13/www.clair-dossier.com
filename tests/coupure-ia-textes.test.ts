/**
 * Textes publics après la fin de l'envoi des pièces à une IA externe (30/12/2026) :
 * le contrat publié n'est pas réécrit, l'information datée est là, la limite de l'offre
 * hébergée n'est pas passée sous silence, et plus rien ne demande d'accord pour une IA externe.
 */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { blogPosts } from '../src/data/blog';
import { homeFaq } from '../src/data/faq';
import { legalPages } from '../src/data/legal';
import { operational, partial, planned } from '../src/data/product-status';
import { segmentPages } from '../src/data/segments';
import { ANCIEN_SOUS_TRAITANT_IA, CONFIDENTIALITE, openTodos, subprocessors } from '../src/data/trust';
import { NOTICE_SUR_SITE, PAGE_SUR_SITE } from '../src/lib/flags.ts';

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

test('« La confidentialité de vos données » : trois rubriques, deux situations, accord du client et limite de l’offre hébergée', () => {
  assert.deepEqual(CONFIDENTIALITE.map((r) => r.title), ['Stockage et analyse', 'Droits d’accès', 'Assistance']);
  for (const r of CONFIDENTIALITE) assert.ok(r.hebergee.length > 0 && r.surSite.length > 0, r.id);
  const assistance = CONFIDENTIALITE[2].hebergee.join(' ');
  assert.match(assistance, /Par défaut, l’équipe ClairDossier ne voit ni le titre, ni les réponses, ni les pièces/);
  assert.match(assistance, /votre accord : une personne nommée, un motif, des dossiers choisis et une durée de 48 heures au plus/);
  assert.match(assistance, /ClairDossier administre la base de données et le stockage[^]*intervention technique exceptionnelle reste donc possible hors de l’application, sans cet accord et sans trace dans votre journal/);
  const droits = CONFIDENTIALITE[1].hebergee.join(' ');
  assert.match(droits, /consulter, ajouter, modifier, télécharger, partager, supprimer, gérer/);
  assert.match(droits, /Vos propres lectures n’y figurent pas, ni les ajouts et modifications/);
  assert.match(CONFIDENTIALITE[0].surSite.join(' '), /cas par cas/);
  const page = lire('src/pages/Security.tsx');
  for (const ancre of ['conformite', 'dpa', 'sous-traitants', 'conservation', 'secret-professionnel', 'continuite', 'journal']) {
    assert.ok(page.includes(`id="${ancre}"`), `ancre conservée : #${ancre}`);
  }
});

test('Droits et assistance : les textes suivent ce que les migrations imposent', () => {
  const equipes = lire('supabase/migrations/20261230110000_equipes_droits_journal.sql');
  const assistance = lire('supabase/migrations/20261230120000_assistance_controlee.sql');
  // Suivi sans contenu : ni titre, ni réponses, ni nom de pièce dans les colonnes rendues à l'administration.
  const suivi = /function public\.admin_dossiers_suivi\(\)\s*returns table \(([^]*?)\)\s*language/.exec(equipes)?.[1] ?? '';
  assert.match(suivi, /reference text[^]*status text[^]*pieces integer/);
  assert.doesNotMatch(suivi, /title|titre|answers|file_name/);
  // 48 heures au plus ; aucun original au support ; lectures du titulaire hors journal.
  assert.match(assistance, /duree_minutes between 5 and 2880/);
  assert.match(assistance, /v_acces := case when x\.deleted_at is null and p_usage = 'page'/);
  assert.match(assistance, /if auth\.uid\(\) <> x\.user_id then\s*perform public\.journal_ecrire/);
});

test('Limite de l’offre hébergée : dite partout où l’assistance sur accord est annoncée', () => {
  const limite = /(accès|intervention) technique exceptionnel/;
  const confidentialite = JSON.stringify(section('politique-confidentialite', 'securite')?.blocks[0]);
  const textes: Record<string, string> = {
    confidentialite,
    faq: homeFaq.find((f) => f.id === 'donnees-securisees')?.answer ?? '',
    etat: operational.find((e) => /^Assistance/.test(e.label))?.detail ?? '',
    accueil: lire('src/components/landing/TrustChapter.tsx'),
    securite: lire('src/pages/Security.tsx'),
    ...Object.fromEntries(['llms.txt', 'index.md', 'securite.md'].map((f) => [f, lire(`public/${f}`)])),
  };
  for (const [nom, t] of Object.entries(textes)) {
    assert.match(t, /accord/, nom);
    assert.match(t, limite, nom);
    assert.doesNotMatch(t, /peuvent techniquement (lire|consulter)|peut techniquement (les )?consulter|pas encore enregistrées/, nom);
  }
  assert.ok(openTodos.some((t) => /second facteur/.test(t)));
  assert.doesNotMatch(JSON.stringify([CONFIDENTIALITE, operational, partial, planned]) + textes['llms.txt'], /en préparation/);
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

test('installation sur site : une notice remplace les textes publics de l’offre hébergée', () => {
  for (const p of ['/securite', '/mentions-legales/', '/cgv', '/politique-confidentialite', '/cookies']) {
    assert.ok(NOTICE_SUR_SITE.test(p) && PAGE_SUR_SITE.test(p), p);
  }
  for (const p of ['/compte', '/connexion', '/dossier/nouveau']) assert.ok(!NOTICE_SUR_SITE.test(p), p);
  for (const r of CONFIDENTIALITE) assert.doesNotMatch(r.surSite.join(' '), /Supabase|Vercel|Stripe|Francfort/, r.id);
});
