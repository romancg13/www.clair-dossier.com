// Espace dossier : état réel (libellés imposés), anciens liens, résumé court, intitulé proposé, priorités visibles,
// auteur d'une correction — et leur branchement DISCRET dans la page dossier ORIGINALE à cinq onglets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ETATS,
  auteurCorrection,
  destinationOnglet,
  etatDossier,
  partiePrincipale,
  prioritesVisibles,
  resumeCourt,
  titreAVerifier,
  titrePropose,
  titreProvisoire,
  type FaitsDossier,
} from '../src/lib/espace-dossier.ts';
import { CLE_TITRE_PROVISOIRE, TITRE_PROVISOIRE_OUI, reponsesDuDossier } from '../src/lib/dossier-auto.ts';

const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8');

const faits = (f: Partial<FaitsDossier> = {}): FaitsDossier => ({
  cloture: false, analyseEnCours: false, reprise: false, pause: null, resultats: false, nouveaux: false,
  aVerifier: 0, lues: 0, deposees: 0, repli: 'Dossier créé', conseil: 'Déposez vos pièces.', ...f,
});

test('état : les cinq libellés imposés, chacun fondé sur un fait réel', () => {
  assert.deepEqual(Object.values(ETATS), [
    'ClairDossier analyse vos documents.',
    'Vos résultats sont prêts.',
    'Tout est à jour.',
    'Une information est à vérifier.',
    'Traitement interrompu. Reprise en cours.',
  ]);
  const analyse = etatDossier(faits({ analyseEnCours: true, lues: 3, deposees: 12 }));
  assert.equal(analyse.libelle, ETATS.analyse);
  assert.equal(analyse.detail, '3 / 12 pièces lues', 'décompte réel, jamais un pourcentage');
  assert.equal(etatDossier(faits({ analyseEnCours: true, lues: 1, deposees: 1 })).detail, '1 / 1 pièce lue');
  assert.equal(etatDossier(faits({ analyseEnCours: true, lues: 0, deposees: 2 })).detail, '0 / 2 pièces lues', 'accord avec les pièces déposées');
  assert.equal(etatDossier(faits({ analyseEnCours: true, lues: 0, deposees: 1 })).detail, '0 / 1 pièce lue');
  // Analyse ouverte aux comptes mais absente de ce dossier : jamais « Traitement en cours. »
  const sansOffre = etatDossier(faits({ repli: 'Traitement en cours', sansAnalyse: 'abonnement' }));
  assert.equal(sansOffre.libelle, 'Dossier enregistré.');
  assert.match(sansOffre.detail ?? '', /abonnement actif/);
  assert.doesNotMatch(`${sansOffre.libelle} ${sansOffre.detail}`, /en cours|tarif|offre/i, 'un droit, pas une vente');
  assert.equal(etatDossier(faits({ repli: 'Traitement en cours', sansAnalyse: 'a_activer' })).detail, "L'analyse automatique n'est pas activée sur ce dossier.");
  assert.equal(etatDossier(faits({ repli: 'Traitement en cours', sansAnalyse: null })).libelle, 'Traitement en cours.', 'analyse non ouverte : libellé du suivi, comme avant');
  assert.equal(etatDossier(faits({ resultats: true, sansAnalyse: 'abonnement' })).libelle, ETATS.aJour, 'des résultats publiés priment');
  assert.equal(etatDossier(faits({ analyseEnCours: true, lues: 9, deposees: 4 })).detail, '4 / 4 pièces lues', 'jamais plus de pièces lues que déposées');
  assert.equal(etatDossier(faits({ analyseEnCours: true })).detail, null, 'aucune pièce : aucun décompte inventé');
  assert.equal(etatDossier(faits({ analyseEnCours: true, reprise: true, lues: 2, deposees: 5 })).libelle, ETATS.reprise);
  assert.equal(etatDossier(faits({ resultats: true, nouveaux: true, aVerifier: 2 })).libelle, ETATS.prets);
  assert.equal(etatDossier(faits({ resultats: true, aVerifier: 2 })).libelle, ETATS.aVerifier);
  assert.equal(etatDossier(faits({ resultats: true })).libelle, ETATS.aJour);
});

test('état : sans analyse ni résultat, le libellé neutre du suivi — jamais « analyse », jamais « prêts »', () => {
  const neutre = etatDossier(faits({ aVerifier: 3, lues: 0, deposees: 4 }));
  assert.deepEqual(neutre, { libelle: 'Dossier créé.', detail: 'Déposez vos pièces.', ton: 'neutre' });
  // Une reprise sans travail ouvert n'est pas une reprise « en cours ».
  assert.equal(etatDossier(faits({ reprise: true })).libelle, 'Dossier créé.');
  assert.equal(etatDossier(faits({ cloture: true, analyseEnCours: true, resultats: true, repli: 'Dossier clôturé' })).libelle, 'Dossier clôturé.');
});

test('état : limite ou droits épuisés — phrase simple, pièces et résultats conservés, aucune offre commerciale', () => {
  for (const pause of ['limite', 'droits'] as const) {
    const e = etatDossier(faits({ pause, resultats: true, nouveaux: true }));
    assert.equal(e.detail, 'Vos pièces et vos résultats sont conservés.');
    assert.doesNotMatch(`${e.libelle} ${e.detail}`, /offre supérieure|abonn|tarif|€|passez/i);
    assert.ok(!Object.values(ETATS).includes(e.libelle as never));
  }
  // Des travaux réellement ouverts priment : l'analyse a repris.
  assert.equal(etatDossier(faits({ pause: 'limite', analyseEnCours: true })).libelle, ETATS.analyse);
});

test('anciens liens : les cinq onglets mènent au bon endroit des trois nouveaux', () => {
  assert.deepEqual(destinationOnglet('', ''), { onglet: 'apercu', ancre: null });
  assert.deepEqual(destinationOnglet('?onglet=apercu', ''), { onglet: 'apercu', ancre: null });
  assert.deepEqual(destinationOnglet('?onglet=pieces', ''), { onglet: 'documents', ancre: 'pieces' });
  assert.deepEqual(destinationOnglet('?onglet=dashboard', ''), { onglet: 'documents', ancre: 'resultats' });
  assert.deepEqual(destinationOnglet('?onglet=echeances', ''), { onglet: 'suivi', ancre: 'echeances' });
  assert.deepEqual(destinationOnglet('?onglet=activite', ''), { onglet: 'suivi', ancre: 'activite' });
  // Nouveaux noms, ancre, accents, paramètre « tab ».
  assert.deepEqual(destinationOnglet('?onglet=documents', ''), { onglet: 'documents', ancre: null });
  assert.deepEqual(destinationOnglet('', '#%C3%89ch%C3%A9ances'), { onglet: 'suivi', ancre: 'echeances' });
  assert.deepEqual(destinationOnglet('?tab=Tableau%20de%20bord', ''), { onglet: 'documents', ancre: 'resultats' });
  assert.deepEqual(destinationOnglet('?onglet=suivi', '#pieces'), { onglet: 'suivi', ancre: null }, 'le paramètre prime sur l’ancre');
  // Valeur inconnue ou piégée : vue d'ensemble, jamais d'erreur.
  for (const v of ['?onglet=constructor', '?onglet=__proto__', '?onglet=', '?onglet=%E0%A4%A']) assert.equal(destinationOnglet(v, '').onglet, 'apercu');
  assert.equal(destinationOnglet('', '#%E0%A4%A').onglet, 'apercu');
});

test('résumé court : quatre phrases au plus, tirées du texte publié, rien s’il n’y en a pas', () => {
  assert.equal(resumeCourt(null), null);
  assert.equal(resumeCourt('   '), null);
  assert.equal(resumeCourt('Une seule phrase sans point'), 'Une seule phrase sans point');
  const six = 'Un. Deux ! Trois ? Quatre… Cinq. Six.';
  assert.equal(resumeCourt(six), 'Un. Deux ! Trois ? Quatre…');
  assert.equal(resumeCourt(six, 2), 'Un. Deux !');
  // Abréviations, initiales et nombres ne coupent pas une phrase.
  const t = 'M. Dupont doit 1.500 € à la société A. Martin (cf. art. 6 du contrat). Il conteste la facture n. 12. La relance date du 3 mai. Rien d’autre. Fin.';
  assert.equal(resumeCourt(t), 'M. Dupont doit 1.500 € à la société A. Martin (cf. art. 6 du contrat). Il conteste la facture n. 12. La relance date du 3 mai. Rien d’autre.');
  assert.equal(resumeCourt('Ligne une.\n\nLigne deux.'), 'Ligne une. Ligne deux.');
});

test('titre provisoire : proposition « type — partie principale », seulement si elle est claire', () => {
  // Une seule convention : ce que la création rapide écrit réellement (reponsesDuDossier), lu tel quel par la page du dossier.
  assert.equal(titreProvisoire(reponsesDuDossier({}, undefined, false)), true);
  assert.equal(titreProvisoire({ [CLE_TITRE_PROVISOIRE]: TITRE_PROVISOIRE_OUI }), true);
  assert.equal(titreProvisoire(reponsesDuDossier({}, undefined, true)), false, 'titre saisi : rien à proposer');
  for (const a of [null, undefined, {}, { titre_provisoire: false }, { titre_provisoire: true }, { titre_provisoire: 'true' }, { titre_provisoire: 1 }]) assert.equal(titreProvisoire(a as never), false);

  assert.equal(partiePrincipale([{ name: 'Société Durand', role: 'débiteur' }, { name: 'Martin' }]), 'Société Durand');
  assert.equal(partiePrincipale([{ name: 'Incertain SARL', unverified: true }, { name: 'Durand SAS' }]), 'Durand SAS', 'une partie sourcée d’abord');
  assert.equal(partiePrincipale([{ name: 'Seule SARL', unverified: true }]), 'Seule SARL');
  // Sortie de modèle = donnée non fiable : rien d'invisible, pas de guillemets, pas de nom vide ou démesuré.
  assert.equal(partiePrincipale([{ name: ' «Durand»‮\n SAS ' }]), 'Durand SAS');
  for (const p of [null, 'x', [], [{}], [{ name: 42 }], [{ name: '—' }], [{ name: 'x'.repeat(61) }]]) assert.equal(partiePrincipale(p), null);

  assert.equal(titrePropose('Impayé / pré-contentieux', 'Durand SAS', 'Mon dossier'), 'Impayé / pré-contentieux — Durand SAS');
  assert.equal(titrePropose('Bail', 'Durand SAS', ' bail — durand sas '), null, 'déjà le titre : rien à proposer');
  assert.equal(titrePropose('', 'Durand SAS', null), null);
  assert.equal(titrePropose('Bail', null, null), null);
  assert.ok((titrePropose('T'.repeat(100), 'P'.repeat(60), null) ?? '').length <= 120);
});

test('à vérifier : toutes les urgences, trois priorités au plus, le reste derrière « Voir tout »', () => {
  const p = (level: string, n: number) => Array.from({ length: n }, (_, i) => ({ level, id: `${level}${i}` }));
  const { visibles, reste } = prioritesVisibles([...p('urgent', 2), ...p('important', 2), ...p('a_confirmer', 4)]);
  assert.deepEqual(visibles.map((i) => i.id), ['urgent0', 'urgent1', 'important0', 'important1', 'a_confirmer0']);
  assert.deepEqual(reste.map((i) => i.id), ['a_confirmer1', 'a_confirmer2', 'a_confirmer3']);
  assert.deepEqual(prioritesVisibles(p('important', 3)).reste, []);
  assert.equal(titreAVerifier(1), 'Une information est à vérifier');
  assert.equal(titreAVerifier(4), '4 informations sont à vérifier');
});

test('chronologie : l’auteur d’une correction distingue titulaire, collaborateur et équipe', () => {
  assert.equal(auteurCorrection('titulaire'), 'Titulaire');
  assert.equal(auteurCorrection('collaborateur'), 'Collaborateur');
  assert.equal(auteurCorrection('equipe'), 'Équipe ClairDossier');
  assert.equal(auteurCorrection(undefined), 'Titulaire');
  const panneau = lire('../src/components/dossier/AiPanel.tsx');
  assert.match(panneau, /author_role: "titulaire" \| "equipe" \| "collaborateur"/);
  assert.match(panneau, /author: auteurCorrection\(o\.author_role\)/);
});

test('page dossier ORIGINALE : les cinq onglets historiques, un seul assistant à droite de « Vos résultats »', () => {
  const page = lire('../src/pages/DossierDetail.tsx');
  assert.deepEqual([...page.matchAll(/id: "(\w+)",\s*label: [`"]([^`"$(]+)/g)].map((m) => [m[1], m[2].trim()]), [
    ['apercu', "Vue d'ensemble"],
    ['pieces', 'Pièces'],
    ['echeances', 'Échéances'],
    ['dashboard', 'Tableau de bord'],
    ['activite', 'Activité'],
  ]);
  // Un seul assistant, dans la barre des résultats (actions de DeliverablesGrid) ; aucune seconde instance.
  assert.equal(page.split('<DossierIntelligence').length, 2);
  assert.ok(page.indexOf('<DossierIntelligence') > page.indexOf('<DeliverablesGrid'), 'à droite de « Vos résultats »');
  assert.doesNotMatch(page, /\bbare\b/);
  // Une commande rapide lancée d'un autre onglet ouvre CET assistant : une icône par ligne, aucune rangée de boutons.
  assert.match(page, /setActiveTab\("dashboard"\);\s*setIaDraft\(texte\);/);
  assert.match(page, /rowAction=\{/);
  assert.doesNotMatch(page, /Expliquer avec ClairDossier IA :/);
  // Télécharger ou ouvrir un document : un lien signé, rien d'autre (aucun appel de fonction serveur).
  const liens = page.slice(page.indexOf('const deliverableFiles'), page.indexOf('const openDeadlines'));
  assert.match(liens, /signDocument\(/);
  assert.doesNotMatch(liens, /\.rpc\(|functions\.invoke|\.insert\(|\.update\(/);
  const zip = page.slice(page.indexOf('async function downloadZip'), page.indexOf('async function handleValidate'));
  assert.doesNotMatch(zip, /\.rpc\(|functions\.invoke|enable_ai_processing/);
});

test('page dossier : ligne d’état réel, titre provisoire, dernier dossier, versions précédentes — invisibles sans objet', () => {
  const page = lire('../src/pages/DossierDetail.tsx');
  // État : libellés imposés seulement, tirés de la logique testée ci-dessus ; affiché quand l'analyse a quelque chose à dire.
  assert.match(page, /etatDossier\(\{/);
  for (const libelle of Object.values(ETATS)) assert.ok(!page.includes(libelle), `libellé écrit en dur dans la page : ${libelle}`);
  assert.match(page, /const etatVisible = aiActive && etat\.ton !== "neutre";/);
  assert.match(page, /\{etatVisible && \(/);
  assert.match(page, /onCount=\{setVerifier\}/);
  // Titre provisoire : proposé une seule fois, jamais appliqué d'office.
  assert.match(page, /Renommer en « \{proposition\} » \?/);
  assert.match(page, /titrePropose\(TYPOLOGY_LABELS\[dossier\.typology\], aiProgress\.party, dossier\.title\)/);
  assert.match(page, /if \(row\) memoriserDernierDossier\(row\.id\);/);
  // Versions précédentes : repliées dans le tableau de bord, montées à l'ouverture seulement.
  const tableau = page.slice(page.indexOf('{activeTab === "dashboard" && ('));
  assert.match(tableau, /<details[^>]*open=\{prevOpen\}[\s\S]*Versions précédentes \(\{previousVersions\.length\}\)[\s\S]*\{prevOpen && \(/);
});

test('analyse : actualisation automatique seulement tant que des travaux sont ouverts ; aucun bouton « Actualiser »', () => {
  const panneau = lire('../src/components/dossier/AiPanel.tsx');
  // Interrogation seulement si des travaux sont ouverts ET l'onglet visible ; arrêt sinon ; relecture au retour sur l'onglet.
  assert.match(panneau, /if \(hidden\) return;\s*if \(!hasOpen\) return;\s*const id = setInterval\(\(\) => void load\(\), POLL_MS\);\s*return \(\) => clearInterval\(id\);\s*\}, \[hidden, hasOpen, load\]\);/);
  assert.match(panneau, /if \(wasHidden\.current && !hidden && hasOpen\) void load\(\);/);
  assert.equal(panneau.match(/setInterval\(/g)?.length, 1, 'une seule interrogation périodique');
  assert.doesNotMatch(panneau, /Actualiser|Rafraîchir/i);
  assert.doesNotMatch(lire('../src/pages/DossierDetail.tsx'), /Actualiser|Rafraîchir|Lancer l'analyse/i);
  // Faits réels transmis à l'état de la page : lues = réellement lues ; pause seulement après un refus non suivi d'un succès.
  assert.match(panneau, /\.eq\("dossier_id", dossierId\)\.eq\("status", "ok"\)/);
  // Synthèse : refus non suivi d'une synthèse aboutie ; pièces : DERNIÈRE lecture refusée (piecesEnPause, testée dans perf-interface).
  assert.match(panneau, /const synthesePausee = budgetAt !== "" && budgetAt > latest\(\(j\) => j\.kind === "consolidate" && j\.status === "done"\);/);
  assert.match(panneau, /const budgetPaused = synthesePausee \|\| piecesEnPause\(jobs, enLigne\) > 0;/);
  // Sans abonnement actif : dit en clair, aucune case à cocher ni bouton inutilisable.
  assert.match(panneau, /gateAllows && sansDroit && \(/);
  assert.match(panneau, /gateAllows && !sansDroit && \(/);
});
