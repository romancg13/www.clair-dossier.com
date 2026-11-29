import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLE_TITRE_PROVISOIRE,
  dateLongue,
  devinerCategorie,
  dossierProche,
  doublonsDuLot,
  nomDePhoto,
  preselectionUrl,
  profilDepuisCompte,
  proposerNomDossier,
  reponsesDuDossier,
} from '../src/lib/dossier-auto.ts';
import { deposerPourCreation, prendreDepotEnAttente } from '../src/lib/depot-rapide.ts';
import { CATEGORIES, PROFILS } from '../packages/core/src/dossiers.ts';

const LE_29 = new Date(2026, 10, 29, 14, 5);
const REPLI = 'Dossier du 29 novembre 2026';

test('date longue en français, « 1er » pour le premier du mois', () => {
  assert.equal(dateLongue(LE_29), '29 novembre 2026');
  assert.equal(dateLongue(new Date(2026, 11, 1)), '1er décembre 2026');
});

test('nom proposé — un fichier : extension retirée, séparateurs nettoyés, majuscule', () => {
  assert.equal(proposerNomDossier(['facture_EDF_octobre-2026.pdf'], LE_29), 'Facture EDF octobre 2026');
  assert.equal(proposerNomDossier(['mise-en-demeure-dupont.docx'], LE_29), 'Mise en demeure dupont');
  assert.equal(proposerNomDossier(['FACTURE_DUPONT (1).PDF'], LE_29), 'Facture Dupont');
});

test('nom proposé — numéros de facture et de contrat reconnus', () => {
  assert.equal(proposerNomDossier(['Facture n° 12345.pdf'], LE_29), 'Facture n° 12345');
  assert.equal(proposerNomDossier(['facture_f-2026-018_Dupont.pdf'], LE_29), 'Facture F-2026-018 Dupont');
  assert.equal(proposerNomDossier(['contrat_C-2026-07_Martin.pdf'], LE_29), 'Contrat C-2026-07 Martin');
  assert.equal(proposerNomDossier(['fact_2026-018.pdf'], LE_29), 'Facture 2026-018');
});

test('nom proposé — repli daté quand le nom du fichier ne dit rien', () => {
  for (const noms of [[], ['IMG_1234.jpg'], ['scan.pdf', 'IMG0001.jpg'], ['Document (2).pdf'], ['20261129_101500.jpg'], ['notes.txt', 'plan.pdf']]) {
    assert.equal(proposerNomDossier(noms, LE_29), REPLI, JSON.stringify(noms));
  }
  // Un type seul ne suffit pas à nommer un dossier : il est daté.
  assert.equal(proposerNomDossier(['facture.pdf'], LE_29), 'Facture du 29 novembre 2026');
});

test('nom proposé — plusieurs fichiers : type dominant et mots communs', () => {
  assert.equal(proposerNomDossier(['facture_dupont_01.pdf', 'facture_dupont_02.pdf', 'devis dupont.pdf'], LE_29), 'Factures dupont');
  assert.equal(proposerNomDossier(['devis_Chantier_Estaque.pdf', 'photo chantier estaque.jpg'], LE_29), 'Dossier Chantier Estaque');
  assert.equal(proposerNomDossier(['facture-janvier.pdf', 'facture-fevrier.pdf'], LE_29), 'Factures du 29 novembre 2026');
});

test('nom proposé — jamais vide, jamais démesuré', () => {
  const long = proposerNomDossier([`${'tres-long-nom-de-fichier-'.repeat(12)}.pdf`], LE_29);
  assert.ok(long.length > 0 && long.length <= 80);
});

test('catégorie devinée parmi les typologies existantes, repli sur « autre »', () => {
  const ids = CATEGORIES.map((c) => c.id);
  const cas: [string[], string][] = [
    [['facture_F-2026-018.pdf', 'rib.pdf'], 'facture-paiement'],
    [['facture_impayee_dupont.pdf'], 'impaye-precontentieux'],
    [['Mise en demeure Martin.pdf', 'facture.pdf', 'relance 2.pdf'], 'impaye-precontentieux'],
    [['contrat de travail martin.pdf'], 'rh'],
    [['bulletin_paie_octobre.pdf'], 'rh'],
    [['devis_chantier.pdf', 'bon de commande.pdf'], 'dossier-client'],
    [['URSSAF_appel_cotisations.pdf', 'attestation.pdf'], 'administratif'],
    [['bilan 2025.pdf', 'declaration_TVA.pdf', 'grand-livre.pdf'], 'comptable'],
    [['IMG_1234.jpg'], 'autre'],
    [[], 'autre'],
  ];
  for (const [noms, attendu] of cas) {
    const trouve = devinerCategorie(noms, 'artisan');
    assert.equal(trouve, attendu, JSON.stringify(noms));
    assert.ok(ids.includes(trouve));
  }
});

test('catégorie devinée — le profil départage une égalité', () => {
  const noms = ['urssaf.pdf', 'facture.pdf'];
  assert.equal(devinerCategorie(noms, 'artisan'), 'facture-paiement');
  assert.equal(devinerCategorie(noms, 'autre'), 'administratif');
  assert.equal(devinerCategorie(noms), 'facture-paiement');
});

test('profil repris du compte : jamais redemandé, valeurs du tunnel uniquement', () => {
  const profils = PROFILS.map((p) => p.id);
  for (const type of ['pme', 'artisan', 'entreprise-individuelle', 'profession-liberale', 'particulier', 'autre']) {
    assert.ok(profils.includes(profilDepuisCompte(type)!), type);
  }
  assert.equal(profilDepuisCompte('artisan'), 'artisan');
  assert.equal(profilDepuisCompte('pme'), 'entreprise-pme');
  assert.equal(profilDepuisCompte(null), undefined);
  assert.equal(profilDepuisCompte('inconnu'), undefined);
});

test('anciennes adresses : ?profil= et ?type= pré-sélectionnent, valeurs inconnues ignorées', () => {
  assert.deepEqual(preselectionUrl(new URLSearchParams('profil=artisan&type=rh')), { profil: 'artisan', typology: 'rh' });
  assert.deepEqual(preselectionUrl(new URLSearchParams('typologie=comptable')), { typology: 'comptable' });
  assert.deepEqual(preselectionUrl(new URLSearchParams('profil=pirate&type=<script>')), {});
  assert.deepEqual(preselectionUrl(new URLSearchParams('brouillon=abc')), {});
});

test('dossier proche : même nom ou presque, parmi les dossiers actifs seulement', () => {
  const dossiers = [
    { id: 'a', title: 'Chantier Estaque — devis D-2026-018', status: 'transmis' },
    { id: 'b', title: 'Factures Dupont', status: 'archive' },
    { id: 'c', title: 'Factures Dupont', status: 'en-cours', deleted_at: '2026-11-01' },
    { id: 'd', title: 'Facture DUPONT', status: 'en-cours' },
    { id: 'e', title: 'Dossier du 28 novembre 2026', status: 'transmis' },
    { id: 'f', title: null, status: 'transmis' },
  ];
  assert.equal(dossierProche('factures dupont', dossiers)?.id, 'd', 'archivé et supprimé écartés, pluriel et casse ignorés');
  assert.equal(dossierProche('Chantier Estaque devis D-2026-018', dossiers)?.id, 'a');
  assert.equal(dossierProche('Dossier du 29 novembre 2026', dossiers), null, 'une autre date n’est pas le même dossier');
  assert.equal(dossierProche('Contrat Martin', dossiers), null);
  assert.equal(dossierProche('Dupont', dossiers), null, 'un seul mot commun ne suffit pas');
  assert.equal(dossierProche('', dossiers), null);
});

test('doublons du lot : même nom et même taille, le premier exemplaire n’est pas signalé', () => {
  const lot = [
    { name: 'facture.pdf', size: 100 },
    { name: 'Facture.PDF', size: 100 },
    { name: 'facture.pdf', size: 250 },
    { name: 'devis.pdf', size: 100 },
  ];
  assert.deepEqual(doublonsDuLot(lot), [false, true, false, false]);
});

test('photo prise au téléphone : nom daté et unique dans le lot', () => {
  assert.equal(nomDePhoto('image.jpg', LE_29, 1), 'photo-2026-11-29-14h05-1.jpg');
  assert.equal(nomDePhoto('image', LE_29, 2), 'photo-2026-11-29-14h05-2.jpg');
  assert.notEqual(nomDePhoto('image.jpg', LE_29, 1), nomDePhoto('image.jpg', LE_29, 2));
});

test('réponses enregistrées : nom provisoire marqué seulement s’il n’a pas été saisi', () => {
  const propose = reponsesDuDossier({ situation: '  Solde impayé ', amount: '' }, 'artisan', false);
  assert.deepEqual(propose, { situation: 'Solde impayé', profil: 'artisan', [CLE_TITRE_PROVISOIRE]: 'oui' });
  const saisi = reponsesDuDossier({ [CLE_TITRE_PROVISOIRE]: 'oui' }, undefined, true);
  assert.deepEqual(saisi, {});
  // La page dossier lit chaque réponse comme un texte (v.trim()) : jamais de booléen.
  for (const v of Object.values(propose)) assert.equal(typeof v, 'string');
});

test('dépôt rapide : en mémoire, vidé à la lecture', () => {
  const f = [new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')];
  deposerPourCreation(f);
  assert.deepEqual(prendreDepotEnAttente().map((x) => x.name), ['a.pdf', 'b.pdf']);
  assert.deepEqual(prendreDepotEnAttente(), []);
  const source = readFileSync(new URL('../src/lib/depot-rapide.ts', import.meta.url), 'utf8');
  assert.ok(!/localStorage|sessionStorage|indexedDB|caches\./.test(source), 'aucun stockage du navigateur');
});

test('parcours de création : deux étapes, aucun champ obligatoire, contrôles serveur conservés', () => {
  const page = readFileSync(new URL('../src/pages/DossierFlow.tsx', import.meta.url), 'utf8');
  const etapes = readFileSync(new URL('../src/components/dossier/CreationEtapes.tsx', import.meta.url), 'utf8');
  const tout = page + etapes;
  assert.match(page, /Création dossier · \{.*\/ 2/s, 'compteur sur deux étapes');
  assert.ok(!/\/ 5/.test(page), 'plus de compteur sur cinq étapes');
  assert.ok(!/\brequired\b|aria-required/.test(tout), 'aucun champ obligatoire');
  // Idempotence, plafond de l'offre, anti-double clic et file de dépôt : inchangés.
  // (la décision après la réponse du serveur est testée dans tests/creation-dossier.test.ts)
  assert.match(page, /enregistrerDossier\(/);
  assert.match(page, /isUuid\(draft\.id\) \? draft\.id : null/);
  assert.match(page, /\.eq\("client_request_id", requete\)/);
  assert.match(page, /submittingRef\.current\) return/);
  assert.match(page, /runQueue\(/);
  assert.match(page, /uploadVerified\(/);
  // Repli sans document, second niveau replié, reprise des fichiers confiés.
  assert.match(tout, /Créer sans document pour l’instant/);
  assert.match(tout, /Préciser \(facultatif\)/);
  assert.match(page, /prendreDepotEnAttente\(\)/);
  assert.match(tout, /Ajouter à ce dossier/);
  assert.match(tout, /Créer un nouveau dossier/);
  // Photo depuis le téléphone et glisser-déposer.
  assert.match(etapes, /capture="environment"/);
  assert.match(etapes, /onDrop=/);
  // Aucune pièce gardée par le navigateur.
  assert.ok(!/localStorage|sessionStorage|indexedDB/.test(tout));
  // Arrivée directe sur le dossier après la création.
  assert.match(page, /navigate\(`\/compte\/dossier\/\$\{dossierId\}`/);
});
