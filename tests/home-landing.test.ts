/**
 * Garde-fous de l'accueil et de ses démonstrations :
 *  - le flag de repli se lit sans ambiguïté ;
 *  - les données de démonstration restent fictives, étiquetées, et ne mettent
 *    en scène que des libellés RÉELS du produit (X.5 « No fake functionality ») ;
 *  - accueil « Ultra-Tech » (02/12/2026) : démo datée de décembre 2026, six
 *    documents et formats = fichiers réellement produits, condition d'analyse annoncée,
 *    aucune capacité inexistante, un seul H1, deux CTA, SEO dans les cibles.
 * Les tests sur DEMO (demo-dossier.ts) protègent les chapitres de /fonctionnalites.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { readFlag } from '../src/lib/flag-parse.ts';
import { ACCES_IA } from '../src/data/acces-ia.ts';
import { homeFaq } from '../src/data/faq.ts';
import { DELIVERABLE_CATALOG, KIND_LABEL } from '../supabase/functions/_shared/analysis-model.ts';
import {
  DELIVERABLES,
  DELIVERABLE_FORMATS,
  DEMO_FICTIVE,
  DEMO_UT,
  DOSSIER_TABS,
  JOURNEY,
  STORY_PHASES,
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
import { CINEMATIC_SCENES } from '../src/components/landing/cinematics/scenes.ts';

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
const HOME_FILES = ['HomeCinematic.tsx', 'HeroCinematic.tsx', 'StoryScene.tsx', 'DemoParcours.tsx', 'ProductChapters.tsx', 'TrustChapter.tsx', 'FinalCinematic.tsx'].map(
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
    if (/DemoParcours|HeroCinematic|ProductChapters|StoryScene/.test(f)) assert.match(src(f), /DEMO_LABEL|DEMO_FICTIVE/, `${f} étiquette sa démo`);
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
    'certifi', 'iso 27001', 'hds', 'relances automatiques', 'relance envoyée', 'texte intégral', 'validé par un avocat',
  ]) {
    assert.ok(!text.includes(forbidden), `mention interdite sur l’accueil : « ${forbidden} »`);
  }
  // Texte affiché seulement : les lignes de style (dégradés, largeurs, classes) et les marges
  // d'observation du défilement (V3 : nearMargin, offsets 'start 90%') contiennent des « % » techniques.
  const visible = homeText().split('\n').filter((l) => !/gradient\(|style=|className=|width:|Margin="|\['start /.test(l)).join('\n');
  assert.doesNotMatch(visible, /\d\s?%|\d+\s?(?:secondes|minutes|heures)\b|\bx\d+\b/i, 'aucune statistique ni promesse de délai');
  // Coupure du 30/12/2026 : plus aucun envoi à une IA externe, donc plus de sous-traitant d'IA annoncé ici.
  assert.doesNotMatch(homeText(), /Anthropic/i);
  assert.match(src(`${LANDING}/TrustChapter.tsx`), /Aucune pièce envoyée à une IA externe/);
  assert.match(src(`${LANDING}/TrustChapter.tsx`), /30 décembre 2026/);
  // L'accès réel de l'administration à l'offre hébergée n'est pas passé sous silence.
  assert.match(src(`${LANDING}/TrustChapter.tsx`), /L’administration de ClairDossier peut y accéder/);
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

test('Coupure de l’IA externe : l’accueil dit la condition réelle et ne demande plus aucun accord', () => {
  const hero = src(`${LANDING}/HeroCinematic.tsx`).replace(/\s+/g, ' ');
  // Pas de fausse promesse (L.121-3) : la restriction est sur la même ligne que « Compte gratuit », collée aux CTA.
  assert.match(hero, /Compte gratuit · Sans engagement · Analyse réservée à une installation sur vos serveurs/);
  for (const must of ['sans nouvelle analyse', 'moteur local', 'au cas par cas', 'CGV, information du 30 décembre 2026']) {
    assert.ok(hero.includes(must), `hero : ${must}`);
  }
  const text = homeVisible().replace(/\s+/g, ' ');
  // L'ancien parcours d'accord et le pilote ne sont plus annoncés nulle part, métadonnées comprises.
  const tout = `${text}\n${src(`${LANDING}/HomeCinematic.tsx`)}\n${ACCES_IA}`;
  assert.doesNotMatch(tout, /pilote|ouverture progressive|acceptation expresse|abonnement actif|analyse activée/i);
  assert.equal(count(text, 'installation sur vos serveurs, l’analyse reste sur place'), 1, 'dit dans le chapitre Sécurité');
  // Restrictions qui restent là où la capacité est montrée (L.121-1 : pas d'omission).
  const chapters = src(`${LANDING}/ProductChapters.tsx`).replace(/\s+/g, ' ');
  assert.match(chapters, /Automatisé, avec le moteur local/, 'automatisation : condition');
  assert.match(chapters, /Réservé à une installation sur les serveurs du client/, 'ClairDossier IA : jamais « disponible pour tous »');
  assert.doesNotMatch(text.toLowerCase(), /disponible pour tous|pour tous les comptes/);
  for (const f of ['HeroCinematic.tsx', 'StoryScene.tsx', 'DemoParcours.tsx', 'ProductChapters.tsx']) {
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
  assert.match(JOURNEY[1].body, /^Sur une installation avec moteur local, chaque pièce est lue\./);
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
  // V3 : la phrase principale remplace celle du hero V2 (pas de doublon de psychologie inversée).
  assert.equal(count(text, 'Vous n’avez pas besoin d’un outil de plus.'), 0);
  assert.equal(count(text, 'Vous avez besoin de retrouver vos dossiers plus rapidement.'), 0);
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
  assert.match(hero, /Vos documents\. Nos analyses\.\{' '\}/);
  assert.match(hero, /Votre temps retrouvé\./);
  assert.match(hero, /Déposez vos documents\. ClairDossier les organise, les analyse et vous aide à suivre vos échéances\./);
  assert.match(hero, /Vous n’avez pas besoin de mieux gérer vos dossiers\. Vous avez besoin de moins avoir à les gérer\./);
  assert.match(hero, /Créer un dossier/);
  assert.match(hero, /Voir la démonstration/);
  assert.match(hero, /export const DEMO_ANCHOR = 'demonstration'/);
  assert.match(hero, /href=\{`#\$\{DEMO_ANCHOR\}`\}/);
  assert.equal(hero.match(/<(?:Link|a)\b/g)?.length, 3, 'deux CTA + le renvoi aux CGV');
  assert.match(src(`${LANDING}/DemoParcours.tsx`), /id=\{DEMO_ANCHOR\}/);
  const final = src(`${LANDING}/FinalCinematic.tsx`).replace(/\s+/g, ' ');
  assert.match(final, /ClairDossier — <span[^>]*>Votre intelligence professionnelle\. Votre temps retrouvé\.<\/span>/);
  assert.doesNotMatch(final, /Moins de temps à chercher|Plus de temps pour votre activité/, 'ancien titre V2 remplacé (doublon de la signature)');
  assert.match(final, /Vos documents, vos informations et vos échéances réunis au même endroit\. ClairDossier s’occupe du travail répétitif pour vous laisser avancer\./);
  assert.match(final, /Créer mon premier dossier/);
  assert.match(final, /to="\/connexion"/, 'lien de connexion conservé');
  const trust = src(`${LANDING}/TrustChapter.tsx`);
  for (const lien of ['to="/cgv/"', 'to="/politique-confidentialite/"', 'to="/securite/"']) assert.ok(trust.includes(lien), `lien légal : ${lien}`);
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
  for (const must of [
    'pas dans l\'offre hébergée', '30 décembre 2026', 'aucune pièce n\'est envoyée à une intelligence artificielle externe',
    'résultats déjà produits restent accessibles', 'serveurs du client', 'moteur local', 'au cas par cas', 'citent leurs sources',
    'à vérifier', 'pas un conseil juridique', 'article 6 des CGV',
  ]) {
    assert.ok(ia.includes(must), `mention obligatoire dans la FAQ IA : ${must}`);
  }
  assert.doesNotMatch(JSON.stringify(homeFaq), /pilote|acceptation|Anthropic/i, 'aucun accord demandé, aucun envoi externe');
  // V2 : réponses courtes (la FAQ IA, seule version complète de la condition, est la plus longue).
  for (const e of homeFaq) assert.ok(e.answer.split(/\s+/).length <= (e.id === 'analyse-automatique' ? 90 : 50), `réponse courte : ${e.id}`);
  assert.ok(!faq.includes('jamais pénalisé'), 'aucune allégation non démontrée');
});

/* ── V3 : cinématiques historiques réintégrées dans la V2 ──────────────── */

/** Texte affiché, apostrophes typographiques ramenées à l'apostrophe droite (comparaison exacte). */
const flat = (t: string) => t.replace(/\s+/g, ' ').replace(/’/g, "'");
const PHRASE = "Vous n'avez pas besoin de mieux gérer vos dossiers. Vous avez besoin de moins avoir à les gérer.";
const SIGNATURE = 'ClairDossier — Votre intelligence professionnelle. Votre temps retrouvé.';
/** Texte d'un JSX sans balises (une phrase coupée par un <span> se lit d'un seul tenant). */
const jsxText = (t: string) => flat(t.replace(/<[^>]+>/g, '').replace(/\{' '\}/g, ' '));

test('V3 : phrase principale et signature, exactes et une seule fois chacune', () => {
  const text = jsxText(homeVisible());
  assert.equal(count(text, PHRASE), 1, 'phrase principale : une fois');
  assert.equal(count(text, SIGNATURE), 1, 'signature : une fois');
  // Phrase principale dans le hero, juste sous le H1 ; signature dans la conclusion.
  const hero = jsxText(src(`${LANDING}/HeroCinematic.tsx`));
  assert.ok(hero.includes(PHRASE), 'phrase principale dans le hero');
  assert.ok(hero.indexOf(PHRASE) > hero.indexOf('pour vous faire gagner du temps.'), 'après le H1');
  assert.ok(hero.indexOf(PHRASE) < hero.indexOf('Créer un dossier'), 'avant les CTA');
  assert.ok(jsxText(src(`${LANDING}/FinalCinematic.tsx`)).includes(SIGNATURE), 'signature dans la conclusion');
  // Ni l'une ni l'autre dans les métadonnées ou ailleurs dans le code de l'accueil.
  assert.equal(count(flat(src(`${LANDING}/HomeCinematic.tsx`)), 'moins avoir à les gérer'), 0);
  assert.equal(count(flat(src(`${LANDING}/HomeCinematic.tsx`)), 'intelligence professionnelle'), 0);
  // Conclusion : CTA et connexion conservés.
  const final = src(`${LANDING}/FinalCinematic.tsx`);
  assert.match(final, /Créer mon premier dossier/);
  assert.match(final, /to="\/connexion"/);
});

test('V3 : aucun ancien texte obsolète ni la démo d’octobre 2026 sur l’accueil', () => {
  const text = flat(homeText());
  for (const obsolete of [
    'Des documents dispersés', 'Un dossier clair', 'Trois gestes', 'Cinq étapes guidées', 'Rappels automatiques : à l\'étude',
    'à l\'étude', 'jamais automatique', 'Transmission par vous', 'Vos documents sont partout', 'Chaque pièce trouve sa place',
    'octobre 2026', 'oct. 2026', 'Voir comment ça fonctionne',
  ]) {
    assert.ok(!text.includes(obsolete), `texte obsolète sur l'accueil : « ${obsolete} »`);
  }
  // La démo d'octobre (demo-dossier.ts : SCATTERED_DOCS, DEMO) ne sert plus l'accueil ; seul le libellé est partagé.
  for (const f of HOME_FILES) assert.doesNotMatch(src(f), /SCATTERED_DOCS|\bDEMO\b(?!_)/, `${f} : démo d'octobre`);
});

test('V3 : une seule séquence cinématique, six temps, sur le dossier fictif V2', () => {
  assert.deepEqual([...STORY_PHASES], [
    'Documents dispersés', 'Traitement', 'Organisation', 'Analyse', 'Dossier actualisé', 'Résultats disponibles',
  ]);
  const story = src(`${LANDING}/StoryScene.tsx`);
  assert.match(story, /DEMO_UT\.pieces/, 'pièces du dossier fictif de décembre 2026');
  assert.match(story, /DEMO_UT\.newPieceIndex/, 'la pièce tardive déclenche l’actualisation');
  assert.match(story, /DELIVERABLES\.map/, 'résultats : les six documents réels');
  // Une seule scène épinglée sur toute la page, de hauteur raisonnable.
  const all = HOME_FILES.map(src).join('\n');
  assert.equal(count(all, 'sticky top-0'), 1, 'une seule scène épinglée');
  const vh = [...all.matchAll(/h-\[(\d+)vh\]/g)].map((m) => Number(m[1]));
  assert.deepEqual(vh, [220], 'épinglage : 220 vh au plus');
  // Montée entre le hero et la démonstration ; les deux scènes 3D : hero + story, rien d'autre.
  const home = src(`${LANDING}/HomeCinematic.tsx`);
  assert.match(home, /<HeroCinematic \/>\s*<StoryScene \/>\s*<DemoParcours \/>/);
  assert.deepEqual(Object.entries(CINEMATIC_SCENES).filter(([, e]) => e.enabled).map(([id]) => id).sort(), ['hero', 'story']);
  assert.equal(count(all, '<CinematicGate'), 2, 'deux portes 3D : hero et séquence');
  assert.match(src(`${LANDING}/HeroCinematic.tsx`), /<CinematicGate load=\{CINEMATIC_SCENES\.hero\.load\}[^>]*priority="hero"/);
  assert.match(story, /<CinematicGate load=\{CINEMATIC_SCENES\.story\.load\}/);
  assert.doesNotMatch(src(`${LANDING}/FinalCinematic.tsx`), /CinematicGate|motion/, 'conclusion statique');
});

test('V3 : 3D en chargement différé, jamais sur le chemin critique', () => {
  // Aucun import statique du moteur 3D ni d'une scène depuis l'accueil : uniquement des import() dynamiques.
  for (const f of [...HOME_FILES, `${LANDING}/cinematics/CinematicGate.tsx`, `${LANDING}/cinematics/scenes.ts`]) {
    assert.doesNotMatch(src(f), /^import[^;]*from ['"](?:three|@react-three\/[\w-]+|\.\/cinematics\/scenes\/|\.\/scenes\/)/m, `${f} : import statique 3D`);
  }
  for (const e of Object.values(CINEMATIC_SCENES)) assert.match(String(e.load), /import\(/, 'scène chargée par import()');
  const gate = src(`${LANDING}/cinematics/CinematicGate.tsx`);
  assert.match(gate, /requestIdleCallback/, 'hero : après chargement + inactivité');
  assert.match(gate, /addEventListener\('load'/);
  assert.match(gate, /afterFirstInteraction/, 'tactile : après la première interaction');
  // Toute scène (hero ou non) attend load + inactivité avant d'être armée ; les autres attendent aussi l'approche.
  assert.match(gate, /const cancelArm = \(coarse \? afterFirstInteraction : afterLoad\)\(\(\) => setArmed\(true\)\);\s*if \(priority === 'hero'\) return cancelArm;/);
  assert.match(gate, /if \(!enabled \|\| !armed \|\| !near\)/, 'import seulement si armé ET proche');
  assert.match(gate, /new IntersectionObserver/, 'séquence : à l’approche seulement');
  assert.match(gate, /lazy\(\(\) =>/, 'import différé via React.lazy');
  assert.match(gate, /quality\.tier !== 'fallback'/, 'appareil non capable : rien n’est chargé');
  assert.match(gate, /MAX_LIVE = 2/, 'au plus deux contextes WebGL');
  // Arrêt hors écran et aucun clic capté.
  const canvas = src(`${LANDING}/cinematics/CinematicCanvas.tsx`);
  assert.match(canvas, /frameloop=\{visible \? 'always' : 'never'\}/, 'rendu suspendu hors écran');
  assert.match(canvas, /pointerEvents: 'none'/);
  assert.match(gate, /pointer-events-none absolute inset-0/);
  for (const f of ['HeroCinematic.tsx', 'StoryScene.tsx']) {
    assert.match(src(`${LANDING}/${f}`), /<motion\.div aria-hidden="true" className="pointer-events-none absolute inset-0[^"]*"/, `${f} : calque 3D inerte`);
  }
  // Le H1 reste du texte pré-rendu, sans animation (élément LCP), devant la couche 3D.
  const hero = src(`${LANDING}/HeroCinematic.tsx`);
  assert.match(hero, /<h1 className="mt-6 font-display[^"]*">/);
  assert.doesNotMatch(hero, /<h1[^>]*(?:rise-in|motion|style=)/);
  assert.match(hero, /className="relative z-10 mx-auto/, 'contenu au-dessus du calque 3D');
});

test('V3 : mouvement réduit et repli sans WebGL', () => {
  const story = src(`${LANDING}/StoryScene.tsx`);
  // Scène épinglée seulement sur ordinateur avec mouvement autorisé ; sinon composition statique.
  assert.match(story, /cinematic \? <PinnedScene \/> : <StaticScene \/>/);
  const hook = src(`${LANDING}/useCinematic.ts`);
  assert.match(hook, /return desktop && !reduce;/);
  assert.match(hook, /p: reduce \? done : scrollYProgress/, 'mouvement réduit : état final immédiat');
  assert.match(story, /useSectionProgress\(ref/, 'version statique : regroupement lié au défilement, figé en motion réduite');
  // La version statique garde le contenu : six pièces, état du dossier, étiquette fictive.
  const staticPart = story.slice(story.indexOf('function StaticScene'));
  for (const must of ['PIECES.map', 'STORY_PHASES.map', 'TRACKER_DONE', 'DEMO_FICTIVE', 'DemoBadge']) {
    assert.ok(staticPart.includes(must), `repli statique : ${must}`);
  }
  // Aucun écran de chargement : la porte rend un conteneur vide tant que la scène n'est pas prête.
  const gate = src(`${LANDING}/cinematics/CinematicGate.tsx`);
  assert.match(gate, /<Suspense fallback=\{null\}>/);
  assert.match(gate, /forceFallback\(`import 3D impossible/, 'import en échec : repli définitif');
});
