/**
 * Garde-fous de l'accueil et de ses démonstrations :
 *  - le flag de repli se lit sans ambiguïté ;
 *  - les données de démonstration restent fictives, étiquetées, et ne mettent
 *    en scène que des libellés RÉELS du produit (X.5 « No fake functionality ») ;
 *  - accueil « Ultra-Tech » (02/12/2026) : démo datée de décembre 2026, six
 *    documents et formats = fichiers réellement produits, pilote IA annoncé,
 *    aucune capacité inexistante, un seul H1, deux CTA, SEO dans les cibles.
 * Les tests sur DEMO (demo-dossier.ts) protègent les chapitres de /fonctionnalites.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { readFlag } from '../src/lib/flag-parse.ts';
import { homeFaq } from '../src/data/faq.ts';
import { DELIVERABLE_CATALOG, KIND_LABEL } from '../supabase/functions/_shared/analysis-model.ts';
import {
  DELIVERABLES,
  DELIVERABLE_FORMATS,
  DEMO_FICTIVE,
  DEMO_UT,
  DOSSIER_TABS,
  JOURNEY,
  TRACKER_DONE,
  TRACKER_UPDATING,
  readingHeadline,
} from '../src/components/landing/demo-ultratech.ts';
import { STATUS_LABELS, STEP_NEXT_ACTIONS, TIMELINE_STEPS } from '../packages/core/src/dossiers.ts';
import {
  BUSINESS_STEPS,
  DEMO,
  DEMO_LABEL,
  DEMO_TIMELINE,
  SCATTERED_DOCS,
  TUNNEL_STEPS,
} from '../src/components/landing/demo-dossier.ts';

test('readFlag : défaut, désactivation explicite, activation', () => {
  assert.equal(readFlag(undefined, true), true);
  assert.equal(readFlag(undefined, false), false);
  assert.equal(readFlag('', true), true);
  for (const off of ['0', 'false', 'FALSE', 'off', 'no', ' no ']) {
    assert.equal(readFlag(off, true), false, `« ${off} » doit désactiver`);
  }
  for (const on of ['1', 'true', 'on', 'yes', 'anything']) {
    assert.equal(readFlag(on, false), true, `« ${on} » doit activer`);
  }
});

test('la démonstration est étiquetée comme telle', () => {
  assert.equal(DEMO.label, DEMO_LABEL);
  assert.match(DEMO_LABEL, /démonstration/i);
});

test('les étapes mises en scène sont celles du produit (DossierDetail / DossierFlow)', () => {
  // La démo de l'accueil affiche le suivi réel de la page dossier : même référence.
  assert.equal(BUSINESS_STEPS, TIMELINE_STEPS);
  assert.deepEqual([...BUSINESS_STEPS], ['Dossier créé', 'Traitement en cours', 'Documents disponibles', 'Dossier clôturé']);
  assert.deepEqual([...TUNNEL_STEPS], ['Profil', 'Nature', 'Informations', 'Pièces', 'Récapitulatif']);
  assert.ok(DEMO.step >= 1 && DEMO.step <= BUSINESS_STEPS.length);
});

test('la frise couvre exactement les quatre états du suivi, dans l’ordre', () => {
  assert.deepEqual(DEMO_TIMELINE.map((e) => e.step), [...TIMELINE_STEPS]);
  assert.ok(Object.values(STATUS_LABELS).includes(DEMO.status), 'le statut de démo doit exister en base');
  assert.equal(DEMO.nextAction, STEP_NEXT_ACTIONS[DEMO.step], 'action affichée = texte réel de la page dossier');
});

test('aucune capacité non opérationnelle n’est mise en scène', () => {
  const text = JSON.stringify({ DEMO, SCATTERED_DOCS, DEMO_TIMELINE }).toLowerCase();
  for (const forbidden of ['rappel envoyé', 'analyse ia', 'extrait automatiquement', 'ocr', 'détecté par l']) {
    assert.ok(!text.includes(forbidden), `mention interdite : « ${forbidden} »`);
  }
  assert.ok(DEMO.fields.length === 5, 'cinq champs réels du tunnel');
});

test('calendrier de démonstration cohérent (octobre 2026 commence un jeudi)', () => {
  const d = new Date(`${DEMO.deadline.iso}T00:00:00Z`);
  assert.equal(d.getUTCDate(), DEMO.deadline.day);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  // getUTCDay : 0 = dimanche → décalage lundi = 0
  assert.equal((first.getUTCDay() + 6) % 7, DEMO.deadline.firstWeekday);
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  assert.equal(days, DEMO.deadline.daysInMonth);
});

/* ── Accueil « Ultra-Tech » ─────────────────────────────────────────────── */

const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const LANDING = 'src/components/landing';
/** Fichiers rendus par l'accueil (HomeCinematic et ce qu'il monte), hors tarifs gelés. */
const HOME_FILES = ['HomeCinematic.tsx', 'HeroCinematic.tsx', 'DemoParcours.tsx', 'ProductChapters.tsx', 'TrustChapter.tsx', 'FinalCinematic.tsx'].map(
  (f) => `${LANDING}/${f}`,
);
const homeText = () => [...HOME_FILES.map(src), JSON.stringify(DEMO_UT)].join('\n');

test('Ultra-Tech : démo fictive, étiquetée et datée de décembre 2026', () => {
  assert.match(DEMO_FICTIVE, /fictives/i);
  assert.match(DEMO_FICTIVE, /décembre 2026/);
  for (const d of DEMO_UT.deadlines) {
    assert.match(d.iso, /^2026-12-\d{2}$/, 'échéance actuelle (décembre 2026)');
    const affichee = new Date(`${d.iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    assert.equal(d.date, affichee, 'date affichée = date ISO');
    assert.ok((Object.values(KIND_LABEL) as string[]).includes(d.origin), `nature de date réelle : ${d.origin}`);
    assert.ok(DEMO_UT.pieces.some((p) => d.source.startsWith(p.name)), 'source = pièce du dossier');
  }
  for (const e of DEMO_UT.events) assert.ok(DEMO_UT.pieces.some((p) => p.name === e.source), `source réelle : ${e.source}`);
  for (const t of DEMO_UT.assistant) if ('source' in t) assert.ok(DEMO_UT.pieces.some((p) => p.name === t.source));
  for (const f of HOME_FILES.filter((f) => !f.endsWith('HomeCinematic.tsx'))) {
    if (/DemoParcours|HeroCinematic|ProductChapters/.test(f)) assert.match(src(f), /DEMO_LABEL|DEMO_FICTIVE/, `${f} étiquette sa démo`);
  }
});

test('Ultra-Tech : les six documents et leurs formats sont ceux réellement produits (13 fichiers)', () => {
  assert.deepEqual(DELIVERABLES.map((d) => d.label), DELIVERABLE_CATALOG.map((d) => d.label));
  const produits: Record<string, string[]> = {};
  for (const m of src('supabase/functions/_shared/deliverables.ts').matchAll(/files\.push\(\{ key: '(\w+)', name: name\('\w+', '(\w+)'\)/g)) {
    (produits[m[1]] ??= []).push(m[2]);
  }
  assert.deepEqual(
    Object.fromEntries(Object.entries(DELIVERABLE_FORMATS).map(([k, v]) => [k, [...v].sort()])),
    Object.fromEntries(Object.entries(produits).map(([k, v]) => [k, v.sort()])),
  );
  assert.equal(Object.values(DELIVERABLE_FORMATS).flat().length, 13);
  assert.match(src(`${LANDING}/HeroCinematic.tsx`), /DELIVERABLES\.map/, 'les six documents sont visibles dès le hero');
});

test('Ultra-Tech : libellés d’interface repris du produit réel', () => {
  const detail = src('src/pages/DossierDetail.tsx');
  for (const tab of DOSSIER_TABS) assert.ok(detail.includes(`label: "${tab}"`) || detail.includes(`label: \`${tab}`), `onglet réel : ${tab}`);
  const tracker = src('src/components/dossier/DossierTracker.tsx');
  assert.equal(readingHeadline(3, 5), 'Analyse en cours — 3/5 pièces');
  assert.ok(tracker.includes('`Analyse en cours — ${progress.done}/${progress.total} pièces`'));
  assert.ok(tracker.includes(`"${TRACKER_DONE}"`));
  assert.ok(tracker.includes(`"${TRACKER_UPDATING}"`));
  assert.match(src(`${LANDING}/DemoParcours.tsx`), /<DeliverablesGrid/, 'composant réel de l’espace client');
  assert.deepEqual(JOURNEY.map((s) => s.title), ['Dépôt', 'Traitement', 'Analyse et organisation', 'Actualisation', 'Consultation des résultats']);
});

test('Ultra-Tech : aucune capacité inexistante ni chiffre inventé', () => {
  const text = homeText().toLowerCase();
  for (const forbidden of [
    'rappel envoyé', 'rappels automatiques', 'rappel par e-mail', 'analyse ia', 'extrait automatiquement', 'ocr', 'détecté par l',
    'souverain', 'max souverain', 'synchronisation', 'gmail', 'outlook', 'collaborateurs', 'plusieurs utilisateurs', 'marque blanche',
    'certifi', 'iso 27001', 'hds', 'relances automatiques', 'relance envoyée', 'texte intégral', 'validé par un avocat', 'cinematicgate',
  ]) {
    assert.ok(!text.includes(forbidden), `mention interdite sur l’accueil : « ${forbidden} »`);
  }
  // Texte affiché seulement : les lignes de style (dégradés, largeurs, classes) contiennent des « % » techniques.
  const visible = homeText().split('\n').filter((l) => !/gradient\(|style=|className=|width:/.test(l)).join('\n');
  assert.doesNotMatch(visible, /\d\s?%|\d+\s?(?:secondes|minutes|heures)\b|\bx\d+\b/i, 'aucune statistique ni promesse de délai');
  assert.match(src(`${LANDING}/HeroCinematic.tsx`), /ouverture progressive/, 'pilote annoncé à côté de la promesse');
  assert.match(src(`${LANDING}/ProductChapters.tsx`), /Ouverture progressive/);
  assert.match(src(`${LANDING}/ProductChapters.tsx`), /En pilote/);
  assert.match(src(`${LANDING}/TrustChapter.tsx`), /Anthropic \(États-Unis\)/, 'transfert vers le sous-traitant d’IA dit explicitement');
});

test('Ultra-Tech : un seul H1, deux CTA, ancre de démonstration, tarifs gelés réutilisés', () => {
  const h1 = [...HOME_FILES, `${LANDING}/PricingCinematic.tsx`, 'src/components/sections/FaqBlock.tsx'].reduce((n, f) => n + (src(f).match(/<h1\b/g)?.length ?? 0), 0);
  assert.equal(h1, 1);
  const hero = src(`${LANDING}/HeroCinematic.tsx`);
  assert.match(hero, /Vos documents sont déposés\./);
  assert.match(hero, /Créer un dossier/);
  assert.match(hero, /Découvrir la démonstration/);
  assert.match(hero, /export const DEMO_ANCHOR = 'demonstration'/);
  assert.match(hero, /href=\{`#\$\{DEMO_ANCHOR\}`\}/);
  assert.equal(hero.match(/<(?:Link|a)\b/g)?.length, 3, 'deux CTA + le renvoi aux CGV');
  assert.match(src(`${LANDING}/DemoParcours.tsx`), /id=\{DEMO_ANCHOR\}/);
  assert.match(src(`${LANDING}/FinalCinematic.tsx`), /Votre intelligence professionnelle\./);
  const home = src(`${LANDING}/HomeCinematic.tsx`);
  assert.match(home, /<PricingCinematic \/>/, 'section tarifs gelée, réutilisée telle quelle');
  assert.doesNotMatch(home, /pricing'/, 'l’accueil n’importe pas pricing.ts directement');
});

test('Ultra-Tech : SEO de la page (title, description, JSON-LD, FAQ)', () => {
  const home = src(`${LANDING}/HomeCinematic.tsx`);
  const title = home.match(/const HOME_TITLE = '([^']+)'/)?.[1] ?? '';
  const description = home.match(/const HOME_DESCRIPTION =\s*'([^']+)'/)?.[1] ?? '';
  assert.ok(title.includes('ClairDossier') && title.length <= 70, `title : ${title.length} caractères`);
  assert.ok(description.length >= 50 && description.length <= 160, `description : ${description.length} caractères`);
  assert.match(home, /price: '19'/, 'prix de l’offre JSON-LD inchangé');
  assert.match(home, /applicationCategory: 'BusinessApplication'/);
  assert.match(home, /'@type': 'FAQPage'/);
  const ids = home.match(/const HOME_FAQ_IDS = \[([^\]]+)\]/)?.[1].match(/'([^']+)'/g)?.map((s) => s.slice(1, -1)) ?? [];
  assert.ok(ids.length >= 4);
  for (const id of ids) assert.ok(homeFaq.some((e) => e.id === id), `entrée FAQ existante : ${id}`);
  const faq = JSON.stringify(homeFaq).toLowerCase();
  assert.ok(!faq.includes('cliquables'), 'le suivi n’a plus d’états cliquables');
  const ia = homeFaq.find((e) => e.id === 'analyse-automatique')?.answer ?? '';
  for (const must of ['pilote', 'acceptation expresse', 'abonnement actif', 'aucune pièce n\'est lue', 'à vérifier', 'Anthropic']) {
    assert.ok(ia.includes(must), `mention obligatoire dans la FAQ IA : ${must}`);
  }
});
