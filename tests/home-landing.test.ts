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
  assert.match(src(`${LANDING}/TrustChapter.tsx`), /Anthropic \(États-Unis\)/, 'transfert vers le sous-traitant d’IA dit explicitement');
  assert.match(src(`${LANDING}/TrustChapter.tsx`), /hors UE/, 'transfert hors UE nommé');
});

/** Texte affiché par les sections (hors métadonnées SEO de HomeCinematic) : sans commentaires (les en-têtes documentent les règles). */
const homeVisible = () =>
  [...HOME_FILES.filter((f) => !f.endsWith('HomeCinematic.tsx')).map(src), JSON.stringify(DEMO_UT)]
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !/^\s*\/\//.test(l) && !/^\s*\{\/\*/.test(l))
    .join('\n');
const count = (text: string, needle: string | RegExp) => text.split(needle).length - 1;

test('V2 : la condition du pilote est dite une fois en haut, puis en entier dans la FAQ', () => {
  const hero = src(`${LANDING}/HeroCinematic.tsx`);
  // Courte et visible : ouverture progressive + abonnement + acceptation expresse + renvoi CGV, dans le hero.
  for (const must of ['ouverture progressive', 'sur abonnement', 'acceptation expresse', 'CGV, art.']) {
    assert.ok(hero.replace(/\s+/g, ' ').includes(must), `hero : ${must}`);
  }
  // Pas de fausse gratuité (L.121-3) : la restriction est sur la même ligne que « Compte gratuit », collée aux CTA.
  assert.match(hero.replace(/\s+/g, ' '), /Compte gratuit · Sans engagement · Analyse sur abonnement, en ouverture progressive/);
  // Pas de répétition ailleurs sur la page (FAQ exceptée) : une seule occurrence dans les composants.
  const text = homeVisible().replace(/\s+/g, ' ');
  assert.equal(count(text, 'sur abonnement'), 1, '« sur abonnement » : une fois (hero)');
  assert.equal(count(text, 'abonnement actif'), 0, '« abonnement actif » : seulement dans la FAQ');
  assert.equal(count(text, /ouverture progressive/gi), 1, '« ouverture progressive » : une fois (hero)');
  assert.equal(count(text, 'acceptation expresse'), 1, '« acceptation expresse » : une fois (hero), la version complète est dans la FAQ');
  assert.doesNotMatch(src(`${LANDING}/DemoParcours.tsx`), /PILOTE|Ouverture progressive/, 'la démonstration ne répète plus la condition');
  assert.doesNotMatch(src(`${LANDING}/ProductChapters.tsx`), /const PILOTE\b|Ouverture progressive/);
  // Restrictions qui restent là où la capacité est montrée (L.121-1 : pas d'omission).
  const chapters = src(`${LANDING}/ProductChapters.tsx`).replace(/\s+/g, ' ');
  assert.match(chapters, /une fois l’analyse activée/, 'automatisation : condition d’activation');
  assert.match(chapters, /En pilote : réservé à certains comptes/, 'ClairDossier IA : jamais « disponible pour tous »');
  assert.doesNotMatch(text.toLowerCase(), /disponible pour tous|pour tous les comptes/);
  for (const f of ['HeroCinematic.tsx', 'DemoParcours.tsx', 'ProductChapters.tsx']) {
    const t = src(`${LANDING}/${f}`).replace(/\s+/g, ' ');
    assert.match(t, /génér(?:é|ée)s? par intelligence artificielle/i, `${f} : mention IA là où un résultat généré est montré`);
    assert.match(t, /à vérifier/, `${f} : vérification humaine`);
  }
});

test('V2 : textes simplifiés — parcours, listes courtes, six documents avec leur utilité', () => {
  assert.deepEqual(
    JOURNEY.map((s, i) => `${i + 1}. ${s.title}`),
    [
      '1. Vous déposez vos documents.',
      '2. ClairDossier les traite.',
      '3. Les informations sont organisées.',
      '4. Votre dossier est actualisé.',
      '5. Vous consultez vos résultats.',
    ],
  );
  for (const s of JOURNEY) assert.ok(s.body.split(/\s+/).length <= 14, `étape courte : ${s.body}`);
  // La lecture des pièces est montrée avec sa condition (L.121-2), sans répéter l'avertissement complet.
  assert.match(JOURNEY[1].body, /^Une fois l’analyse activée, chaque pièce est lue\./);
  // « Cinq étapes » désigne le seul parcours de la démonstration, pas la création guidée.
  assert.doesNotMatch(src(`${LANDING}/ProductChapters.tsx`), /Cinq étapes/);
  const chapters = src(`${LANDING}/ProductChapters.tsx`);
  const items = (name: string) => chapters.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\];`))?.[1].match(/^\s{2}['{]/gm)?.length ?? 0;
  assert.equal(items('AUTOMATIQUE'), 4, 'automatisation : 4 points');
  assert.equal(items('SOUS_ACCORD'), 4, 'limites : 4 points');
  assert.equal(items('CAPACITES'), 4, 'ClairDossier IA : 4 usages');
  for (const limite of ['brouillons', 'Aucun paiement', 'sans votre validation', 'votre contrôle ou celui de votre professionnel']) {
    assert.ok(chapters.includes(limite), `limite conservée : ${limite}`);
  }
  assert.equal(DEMO_UT.assistant.length, 4, 'exemples questions/réponses conservés');
  // Six documents, formats inchangés, chacun avec son utilité en quelques mots, affichée dans le hero.
  assert.equal(DELIVERABLES.length, 6);
  for (const d of DELIVERABLES) {
    assert.ok(d.use && d.use.split(/\s+/).length <= 9, `utilité courte : ${d.label}`);
    assert.ok(d.formats.length > 0);
  }
  assert.match(DELIVERABLES.find((d) => d.key === 'relances')?.use ?? '', /brouillons.*jamais envoyés/i);
  assert.match(src(`${LANDING}/HeroCinematic.tsx`), /\{d\.use\}/);
});

test('V2 : psychologie inversée sobre, une fois chacune, sans fausse urgence ni rareté', () => {
  const text = homeVisible().replace(/\s+/g, ' ');
  assert.equal(count(text, 'Si votre organisation actuelle vous fait gagner du temps, gardez-la.'), 1);
  assert.equal(count(text, 'Si elle vous en fait perdre, découvrez ClairDossier.'), 1);
  assert.equal(count(text, 'Vous n’avez pas besoin d’un outil de plus.'), 1);
  assert.equal(count(text, 'Vous avez besoin de retrouver vos dossiers plus rapidement.'), 1);
  for (const pression of [
    'dernières places', 'places limitées', 'offre limitée', 'plus que', 'dépêchez', 'vite !', 'urgent', 'aujourd’hui seulement',
    'avant qu’il ne soit trop tard', 'ne ratez pas', 'en stock', 'expire', 'gratuit pour toujours', '100 %',
  ]) {
    assert.ok(!new RegExp(`(?:^|[^\\p{L}])${pression}(?:$|[^\\p{L}])`, 'u').test(text.toLowerCase()), `pression commerciale interdite : « ${pression} »`);
  }
});

test('Ultra-Tech : un seul H1, deux CTA, ancre de démonstration, tarifs gelés réutilisés', () => {
  const h1 = [...HOME_FILES, `${LANDING}/PricingCinematic.tsx`, 'src/components/sections/FaqBlock.tsx'].reduce((n, f) => n + (src(f).match(/<h1\b/g)?.length ?? 0), 0);
  assert.equal(h1, 1);
  const hero = src(`${LANDING}/HeroCinematic.tsx`);
  assert.match(hero, /ClairDossier organise et analyse vos documents\{' '\}/);
  assert.match(hero, /pour vous faire gagner du temps\./);
  assert.match(hero, /Créer un dossier/);
  assert.match(hero, /Découvrir la démonstration/);
  assert.match(hero, /export const DEMO_ANCHOR = 'demonstration'/);
  assert.match(hero, /href=\{`#\$\{DEMO_ANCHOR\}`\}/);
  assert.equal(hero.match(/<(?:Link|a)\b/g)?.length, 3, 'deux CTA + le renvoi aux CGV');
  assert.match(src(`${LANDING}/DemoParcours.tsx`), /id=\{DEMO_ANCHOR\}/);
  const final = src(`${LANDING}/FinalCinematic.tsx`).replace(/\s+/g, ' ');
  assert.match(final, /Moins de temps à chercher\. <span[^>]*>Plus de temps pour votre activité\.<\/span>/);
  assert.match(final, /Vos documents, vos informations et vos échéances réunis au même endroit\. ClairDossier s’occupe du travail répétitif pour vous laisser avancer\./);
  assert.match(final, /Créer mon premier dossier/);
  assert.match(final, /to="\/connexion"/, 'lien de connexion conservé');
  const trust = src(`${LANDING}/TrustChapter.tsx`);
  for (const lien of ['to="/cgv"', 'to="/politique-confidentialite"', 'to="/securite"']) assert.ok(trust.includes(lien), `lien légal : ${lien}`);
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
  for (const must of ['hors de l\'Union européenne', 'sans relecture humaine', 'CGV, article 6', 'pas un conseil juridique']) {
    assert.ok(ia.includes(must), `FAQ IA, version complète : ${must}`);
  }
  // V2 : réponses courtes (la FAQ IA, seule version complète de la condition, est la plus longue).
  for (const e of homeFaq) assert.ok(e.answer.split(/\s+/).length <= (e.id === 'analyse-automatique' ? 90 : 50), `réponse courte : ${e.id}`);
  assert.ok(!faq.includes('jamais pénalisé'), 'aucune allégation non démontrée');
});
