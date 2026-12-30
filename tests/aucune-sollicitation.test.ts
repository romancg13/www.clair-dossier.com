// Mission du 30/12/2026 : plus aucune demande de transmission à une IA externe, sur aucun écran ni aucun compte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfidentialiteDonnees } from '../src/components/account/ConfidentialiteDonnees.tsx';
import type { AnalyseLocale } from '../src/lib/analyse-locale.ts';

const racine = new URL('../', import.meta.url);
const lire = (p: string) => readFileSync(new URL(p, racine), 'utf8');
const sources = ['src', 'mobile/app'].flatMap((d) =>
  readdirSync(new URL(`${d}/`, racine), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(tsx?|css|json)$/.test(f))
    .map((f) => `${d}/${f}`),
);

// Information légale : traitements passés, registre des sous-traitants. Aucun autre fichier ne nomme ce fournisseur.
const INFORMATION_LEGALE = ['src/data/legal.ts', 'src/data/trust.ts'];

test('sources du site et du mobile : aucune demande d’accord, aucun appel qui en enregistre un', () => {
  assert.ok(sources.length > 100 && sources.some((f) => f.startsWith('mobile/app/')), 'les deux arborescences sont lues');
  for (const f of sources) {
    const s = lire(f);
    assert.doesNotMatch(s, /accept_ai_account|enable_ai_processing|ai_admin_enable/, f);
    assert.doesNotMatch(s, /j['’]autorise/i, f);
    if (!INFORMATION_LEGALE.includes(f)) assert.doesNotMatch(s, /anthropic/i, f);
  }
});

test('connexion : aucun composant de demande, ni monté ni chargé à la demande', () => {
  for (const f of ['src/components/account/AiAccountConsent.tsx', 'src/components/admin/AiAutoGateControl.tsx', 'src/lib/ai-account.ts', 'src/lib/ai-account-model.ts']) {
    assert.equal(existsSync(new URL(f, racine)), false, `${f} est supprimé`);
  }
  for (const f of sources) assert.doesNotMatch(lire(f), /AiAccountConsent|AiAccountPanel|AiAutoGateControl|shouldAskAiConsent/, f);
  const garde = lire('src/components/RequireAuth.tsx');
  assert.doesNotMatch(garde, /lazy\(|import\(|Suspense|role="dialog"|analyse/i);
  assert.match(garde, /return <Fragment key=\{session\?\.user\.id \?\? 'anonyme'\}>\{children\}<\/Fragment>;/, 'la page seule, remontée au changement de compte');
});

const site: AnalyseLocale = {
  mode: 'sur_site',
  etat: 'pret',
  modele: 'modele-local',
  lectureScans: true,
  vuAt: null,
  reglage: { titulaireId: 'u1', compteActive: true, peutReglerCompte: true, dossierActive: null, peutReglerDossier: false },
};
const rendre = (analyse: AnalyseLocale | null | undefined, props: Partial<Parameters<typeof ConfidentialiteDonnees>[0]> = {}) =>
  renderToStaticMarkup(createElement(ConfidentialiteDonnees, { analyse, pending: false, error: null, onRegler: () => {}, ...props })).replaceAll('&#x27;', "'");

test('« La confidentialité de vos données » : trois rubriques et aucune demande d’accord, quel que soit l’état', () => {
  const cas: [string, AnalyseLocale | null | undefined][] = [
    ['lecture', undefined],
    ['non disponible', null],
    ['hébergé', { ...site, mode: 'heberge', etat: 'absent', modele: null, reglage: null }],
    ['prêt', site],
    ['saturé', { ...site, etat: 'sature' }],
    ['indisponible', { ...site, etat: 'indisponible' }],
  ];
  for (const [nom, analyse] of cas) {
    const h = rendre(analyse);
    assert.match(h, /<h2[^>]*>La confidentialité de vos données<\/h2>/, nom);
    assert.deepEqual([...h.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1]), ['Stockage et analyse', "Droits d'accès", 'Assistance'], nom);
    assert.doesNotMatch(h, /<input|checkbox|role="dialog"|accepte|autoris|consent|anthropic/i, nom);
    assert.match(h, /role="status"/, `${nom} : état annoncé au lecteur d'écran`);
  }
});

test('état non disponible et offre hébergée : aucune commande, aucune promesse de stockage sur site', () => {
  const inconnu = rendre(null);
  assert.match(inconnu, /État non disponible/);
  assert.doesNotMatch(inconnu, /<button/);
  // Même si la base renvoyait un droit de réglage, rien n'est à régler dans l'offre hébergée.
  const heberge = rendre({ ...site, mode: 'heberge', etat: 'absent' });
  assert.match(heberge, /Aucune pièce n'est transmise à une IA externe/);
  assert.match(heberge, /exige une installation sur les serveurs de votre entreprise/);
  assert.match(heberge, /résultats existants restent accessibles/);
  assert.doesNotMatch(heberge, /<button|est installé sur les serveurs|vos pièces y sont conservées/);
});

test('installation sur site : pause, reprise, panne et droits', () => {
  assert.match(rendre(site), /Analyse locale prête[^]*<button type="button"[^>]*>Mettre l'analyse en pause<\/button>/);
  const pause = rendre({ ...site, reglage: { ...site.reglage!, compteActive: false } });
  assert.match(pause, /Analyse locale en pause[^]*>Reprendre l'analyse<\/button>/);
  for (const etat of ['absent', 'sature', 'indisponible'] as const) {
    const h = rendre({ ...site, etat });
    assert.match(h, /Analyse locale indisponible/, etat);
    assert.match(h, /restent utilisables/, `${etat} : fonctions manuelles conservées`);
    assert.doesNotMatch(h, /Analyse locale prête/, etat);
  }
  assert.doesNotMatch(rendre({ ...site, reglage: null }), /<button/, 'seconde migration absente : commande masquée');
  assert.doesNotMatch(rendre({ ...site, reglage: { ...site.reglage!, peutReglerCompte: false } }), /<button/, 'sans droit : commande masquée');
  assert.match(rendre(site, { pending: true }), /<button[^>]*disabled=""[^>]*aria-busy="true"/);
  assert.match(rendre(site, { error: 'Échec' }), /role="alert"[^>]*>Échec</);
});

test('texte par défaut des droits : vrai avec ou sans la gestion des accès', () => {
  const h = rendre(site);
  assert.match(h, /gestion des accès n'a pas pu être lue/);
  assert.match(h, /Si cette gestion n'est pas installée ici, les administrateurs de la plateforme peuvent consulter vos dossiers/);
});

test('emplacements « Droits d’accès » et « Assistance » : contenu fourni à la place du texte par défaut', () => {
  const h = rendre(site, { droitsAcces: 'EQUIPES', assistance: 'ACCES_TEMPORAIRES' });
  assert.match(h, /EQUIPES/);
  assert.match(h, /ACCES_TEMPORAIRES/);
  assert.doesNotMatch(h, /administrateurs de la plateforme|gestion des accès n'a pas|mailto:/);
});

test('panneau et assistant du dossier : analyse seulement avec le moteur local, jamais d’activation', () => {
  const panneau = lire('src/components/dossier/AiPanel.tsx');
  assert.doesNotMatch(panneau, /type="checkbox"|terms_version|AI_TERMS_VERSION/);
  assert.match(panneau, /const actif = surSite && reglage\?\.dossierActive === true;/);
  assert.match(panneau, /const reglable = surSite && !closed && reglage\?\.peutReglerDossier === true;/);
  const assistant = lire('src/components/intelligence/DossierIntelligence.tsx');
  assert.match(assistant, /const actif = moteur\?\.mode === "sur_site" && moteur\.reglage\?\.dossierActive === true;\s*if \(actif && moteurPret\(moteur\)\) \{/);
  assert.equal(assistant.match(/streamAssistant\(/g)?.length, 1, 'un seul appel au modèle, derrière cette condition');
});
