// Dossiers FICTIFS de la démonstration. Rien ici n'est réel : sociétés « Témoin », « Fictive »,
// « Exemple », « Modèle », code postal 00000, domaines .test, téléphones 01 23 45 67 xx.
// Seul le TEXTE des pièces est écrit ici. Résumés, chronologies, échéances, écarts, pièces
// manquantes et relances sont produits par le moteur à partir de ces pièces, jamais écrits à la main.
// Les dates sont relatives au jour du visiteur : c.long(-12) = il y a douze jours, c.long(30) = dans trente jours.
import { courriel, type Calendrier, type PieceFictive } from './pieces.ts';

export type Profil = 'artisan' | 'pme' | 'cabinet';
/** analyse : résultats prêts · en_cours : travaux en file, traités sous les yeux du visiteur · brouillon · archive. */
export type Etat = 'analyse' | 'en_cours' | 'brouillon' | 'archive';

export interface DossierFictif {
  profil: Profil;
  titre: string;
  typologie: string;
  etat: Etat;
  /** Jour de création, relatif au jour de référence. */
  cree: number;
  pieces: PieceFictive[];
}

const pdf = (nom: string, depot: number, lignes: string[]): PieceFictive => ({ nom, depot, contenu: [lignes.join('\n')] });
const txt = (nom: string, depot: number, paragraphes: string[]): PieceFictive => ({ nom, depot, contenu: paragraphes.join('\n\n') });

const ATELIER = 'Atelier Témoin Rénovation SARL';
const ATELIER_SIEGE = "Siège : 12 rue de l'Exemple, 00000 Ville-Fictive.\nTéléphone : 01 23 45 67 01.\nCourriel : contact@atelier-temoin.test";
const JEAN = '"Jean Exemple" <contact@atelier-temoin.test>';
const MUTUELLE = 'Mutuelle Fictive Assurances SAS';
const MUTUELLE_SIEGE = 'Siège : 1 place du Test, 00000 Ville-Fictive.\nTéléphone : 01 23 45 67 03.';
const PME = 'Société Exemple Distribution SAS';
const PME_SIEGE = "Siège : 5 boulevard de l'Essai, 00000 Ville-Fictive.\nTéléphone : 01 23 45 67 10.";
const ALICE = '"Alice Démonstration" <direction@exemple-distribution.test>';
const AVOCATS = 'Démonstration Avocats';
const AVOCATS_SIEGE = 'Siège : 2 rue du Palais-Fictif, 00000 Ville-Fictive.\nTéléphone : 01 23 45 67 20.';
const RECOMMANDE = 'Lettre recommandée avec avis de réception';

function artisan(c: Calendrier): DossierFictif[] {
  return [
    {
      profil: 'artisan', titre: 'Chantier Maison Témoin — facture impayée', typologie: 'impaye-precontentieux', etat: 'analyse', cree: -20,
      pieces: [
        pdf('Devis D-0041.pdf', -20, [
          ATELIER, ATELIER_SIEGE, 'Devis n° D-0041', `Fait à Ville-Fictive, le ${c.long(-95)}`,
          'Client : Société Fictive Immobilier SAS, 3 avenue du Modèle, 00000 Ville-Fictive.',
          'Objet : rénovation de la maison témoin (menuiseries, isolation, peinture).',
          'Montant total TTC de 18 400,00 €.',
          'Un acompte de 30 % est prévu à la commande : 5 520,00 €.',
          `Bon pour accord, signé par le client le ${c.long(-92)}.`,
        ]),
        pdf('Facture F-0077.pdf', -20, [
          ATELIER, ATELIER_SIEGE, 'Facture n° F-0077', `Fait à Ville-Fictive, le ${c.long(-42)}`,
          'Client : Société Fictive Immobilier SAS.',
          'Objet : solde des travaux de rénovation de la maison témoin.',
          `Travaux réalisés selon le devis n° D-0041 et réceptionnés sans réserve le ${c.long(-45)}.`,
          'Montant total TTC de 18 400,00 €.',
          'Acompte déjà versé de 5 520,00 €.',
          'Le solde restant dû sur la facture est de 12 880,00 €.',
          `Le solde est à régler au plus tard le ${c.long(-12)}.`,
        ]),
        { nom: 'Relance amiable.eml', depot: -9, contenu: courriel(c, {
          de: JEAN, a: '"Société Fictive Immobilier SAS" <compta@societe-fictive.test>', objet: 'Relance amiable — facture F-0077', jour: -9,
          corps: ['Bonjour,', "Sauf erreur de notre part, la facture n° F-0077 n'est pas réglée à ce jour.", 'Le solde restant à payer est de 12 880,00 €.', 'Nous restons à votre disposition pour tout échange.', 'Cordialement,', 'Jean Exemple, gérant — Atelier Témoin Rénovation SARL — 01 23 45 67 01'],
        }) },
        pdf('Courrier de contestation du client.pdf', -6, [
          'Société Fictive Immobilier SAS', 'Siège : 3 avenue du Modèle, 00000 Ville-Fictive.', 'Téléphone : 01 23 45 67 02.', `Ville-Fictive, le ${c.long(-6)}`,
          'Objet : contestation partielle de votre facture F-0077',
          'Monsieur,',
          "Nous contestons une partie de votre facture F-0077 : des défauts de finition ont été constatés sur les menuiseries de l'étage.",
          'Selon notre décompte, le solde de la facture est de 11 880,00 €.',
          `Une réponse de votre part est attendue avant le ${c.long(3)}.`,
          'Mme Claire Modèle, directrice administrative',
        ]),
        pdf('Mise en demeure.pdf', -2, [
          ATELIER, ATELIER_SIEGE, RECOMMANDE, `Ville-Fictive, le ${c.long(-2)}`,
          'Objet : mise en demeure de payer',
          'Madame,',
          'Malgré notre relance, votre règlement ne nous est pas parvenu.',
          'Nous vous mettons en demeure de payer le solde de 12 880,00 €.',
          'Vous disposez de huit jours à compter de la réception de ce courrier.',
          'M. Jean Exemple, gérant',
        ]),
        pdf('Attestation assurance décennale.pdf', -20, [
          MUTUELLE, MUTUELLE_SIEGE, "Attestation d'assurance de responsabilité décennale", `Fait à Ville-Fictive, le ${c.long(-335)}`,
          'Assuré : Atelier Témoin Rénovation SARL.',
          "L'attestation couvre les chantiers de rénovation ouverts pendant sa période de validité.",
          `Votre attestation est à renouveler avant le ${c.long(30)}.`,
        ]),
        { nom: 'Photo fin de chantier.jpg', depot: -20, contenu: '' },
      ],
    },
    {
      profil: 'artisan', titre: 'Fournisseur — livraison de bois incomplète', typologie: 'facture-paiement', etat: 'analyse', cree: -15,
      pieces: [
        txt('Bon de commande BC-118.txt', -15, [
          ATELIER, 'Bon de commande n° BC-118', `Fait à Ville-Fictive, le ${c.long(-30)}`,
          'Commande de 40 panneaux de chêne. Montant total TTC de 3 600,00 €.',
          "Fournisseur : Scierie Fictive Duparc SAS, 8 chemin de l'Essai, 00000 Bourg-Exemple.",
          `Livraison prévue le ${c.long(-16)}.`,
        ]),
        pdf('Facture fournisseur FA-5521.pdf', -13, [
          'Scierie Fictive Duparc SAS', "Siège : 8 chemin de l'Essai, 00000 Bourg-Exemple.", 'Téléphone : 01 23 45 67 04.', 'Facture n° FA-5521', `Fait à Bourg-Exemple, le ${c.long(-14)}`,
          'Client : Atelier Témoin Rénovation SARL.',
          'Objet : fourniture de 40 panneaux de chêne, commande BC-118.',
          `Livraison du ${c.long(-15)} : 40 panneaux de chêne.`,
          'Montant total TTC de 3 600,00 €.',
          `Facture à payer avant le ${c.long(12)}.`,
        ]),
        { nom: 'Réclamation au fournisseur.eml', depot: -12, contenu: courriel(c, {
          de: JEAN, a: '"Scierie Fictive Duparc SAS" <ventes@scierie-fictive.test>', objet: 'Livraison incomplète — commande BC-118', jour: -12,
          corps: ['Bonjour,', `Lors de la livraison du ${c.long(-15)}, 32 panneaux sur 40 ont été livrés.`, 'Nous contestons votre facture FA-5521 pour les 8 panneaux manquants.', 'Merci de nous indiquer la date de livraison du complément.', 'Cordialement,', 'Jean Exemple — Atelier Témoin Rénovation SARL'],
        }) },
        { nom: 'Réponse du fournisseur.eml', depot: -4, contenu: courriel(c, {
          de: '"Scierie Fictive Duparc SAS" <ventes@scierie-fictive.test>', a: JEAN, objet: 'Re: Livraison incomplète — commande BC-118', jour: -4,
          corps: ['Bonjour,', `Nous pouvons livrer les 8 panneaux manquants le ${c.long(8)}.`, 'Les délais de livraison figurent dans le contrat de fourniture joint à ce message.', `Une réponse de votre part est attendue avant le ${c.long(5)}.`, 'Cordialement,', 'Service clients — Scierie Fictive Duparc SAS — 01 23 45 67 04'],
        }) },
      ],
    },
    {
      profil: 'artisan', titre: 'Véhicule utilitaire — assurance', typologie: 'administratif', etat: 'en_cours', cree: 0,
      pieces: [
        pdf("Avis d'échéance assurance.pdf", 0, [
          MUTUELLE, MUTUELLE_SIEGE, "Avis d'échéance — assurance du véhicule utilitaire", `Fait à Ville-Fictive, le ${c.long(-10)}`,
          'Assuré : Atelier Témoin Rénovation SARL. Véhicule immatriculé AA-000-AA.',
          `Cotisation annuelle : 1 240,00 €, à payer avant le ${c.long(20)}.`,
        ]),
        txt("Certificat d'immatriculation (copie).txt", 0, [
          "Certificat d'immatriculation du véhicule utilitaire de l'atelier (copie fictive)", "Véhicule utilitaire immatriculé AA-000-AA, utilisé pour les chantiers de l'atelier.",
          `Première mise en circulation le ${c.court(-900)}.`, 'Titulaire : Atelier Témoin Rénovation SARL.',
        ]),
        pdf("Courrier de l'assureur.pdf", 0, [
          MUTUELLE, MUTUELLE_SIEGE, `Ville-Fictive, le ${c.long(-3)}`,
          'Objet : renouvellement de votre assurance',
          'Monsieur,',
          "L'assurance de votre véhicule utilitaire arrive à son terme annuel.",
          `Une réponse de votre part est attendue avant le ${c.long(15)}.`,
        ]),
      ],
    },
    {
      profil: 'artisan', titre: 'Devis cuisine — en préparation', typologie: 'dossier-client', etat: 'brouillon', cree: -2,
      pieces: [
        txt('Notes de métré.txt', -2, [ATELIER, 'Notes de métré — cuisine (brouillon)', 'Plan de travail : 3,20 m. Meubles hauts : 2,40 m. Hauteur sous plafond : 2,50 m.', 'Devis à préparer.']),
        txt('Demande de la cliente.txt', -2, [ATELIER, 'Demande de la cliente notée au téléphone (fictive)', 'Mme Claire Modèle souhaite une cuisine en chêne clair avec un plan de travail en stratifié.']),
        txt('Liste des fournitures.txt', -1, [ATELIER, 'Liste des fournitures à chiffrer', 'Caissons, façades, plan de travail, quincaillerie, électroménager fourni par la cliente.']),
      ],
    },
    {
      profil: 'artisan', titre: 'Salle de bains — chantier terminé', typologie: 'dossier-client', etat: 'archive', cree: -300,
      pieces: [
        pdf('Devis D-0012.pdf', -295, [
          ATELIER, ATELIER_SIEGE, 'Devis n° D-0012', `Fait à Ville-Fictive, le ${c.long(-290)}`,
          'Client : M. Paul Fictif.', "Objet : rénovation complète d'une salle de bains.", 'Montant total TTC de 9 800,00 €.',
        ]),
        pdf('Facture F-0040 acquittée.pdf', -230, [
          ATELIER, ATELIER_SIEGE, 'Facture n° F-0040', `Fait à Ville-Fictive, le ${c.long(-240)}`,
          'Client : M. Paul Fictif.', "Objet : rénovation complète d'une salle de bains.", 'Montant total TTC de 9 800,00 €.', `Facture acquittée le ${c.long(-225)}.`,
        ]),
        txt('Procès-verbal de réception.txt', -230, [
          ATELIER, 'Procès-verbal de réception des travaux', 'Chantier : rénovation complète de la salle de bains de M. Paul Fictif.',
          `Les travaux sont réceptionnés sans réserve le ${c.long(-242)}.`, 'Signé par le client et par Atelier Témoin Rénovation SARL.',
        ]),
      ],
    },
  ];
}

function pme(c: Calendrier): DossierFictif[] {
  return [
    {
      profil: 'pme', titre: 'Contrat client et avenant — Magasins Témoin', typologie: 'dossier-client', etat: 'analyse', cree: -40,
      pieces: [
        pdf('Contrat de distribution C-0014.pdf', -40, [
          'Contrat de distribution n° C-0014',
          'Entre Société Exemple Distribution SAS, le prestataire, et Magasins Témoin SARL, le client.',
          `Fait à Ville-Fictive, le ${c.long(-400)}`,
          'Objet : distribution de fournitures de bureau dans les magasins du client.',
          'Le client verse une redevance mensuelle de 2 500,00 €.',
          'Le contrat est conclu pour douze mois et se renouvelle par accord écrit.',
          'Mme Alice Démonstration, présidente, pour Société Exemple Distribution SAS.',
        ]),
        pdf('Avenant n° 1.pdf', -8, [
          'Magasins Témoin SARL', 'Avenant n° 1 au contrat de distribution : nouvelle redevance mensuelle.', `Fait à Ville-Fictive, le ${c.long(-10)}`,
          `Le présent avenant modifie le contrat de distribution n° C-0014, signé le ${c.long(-398)}.`,
          `La redevance mensuelle passe à 2 800,00 € le ${c.long(20)}.`,
          `Votre réponse, avec l'avenant signé, est attendue avant le ${c.long(5)}.`,
          'M. Paul Fictif, directeur des achats.',
        ]),
        { nom: 'Courriel du client.eml', depot: -3, contenu: courriel(c, {
          de: '"Paul Fictif" <achats@magasins-temoin.test>', a: ALICE, objet: "Signature de l'avenant", jour: -3,
          corps: ['Bonjour,', `Nous vous proposons un rendez-vous le ${c.long(9)} pour signer l'avenant.`, 'Cordialement,', 'Paul Fictif — Magasins Témoin SARL — 01 23 45 67 11'],
        }) },
      ],
    },
    {
      profil: 'pme', titre: 'Renouvellement du bail commercial', typologie: 'bail', etat: 'analyse', cree: -25,
      pieces: [
        pdf('Bail commercial B-0003.pdf', -25, [
          'Bail commercial n° B-0003',
          'Entre SCI du Modèle, le bailleur, et Société Exemple Distribution SAS, le preneur.',
          `Fait à Ville-Fictive, le ${c.long(-3100)}`,
          "Locaux : entrepôt et bureaux, 5 boulevard de l'Essai, 00000 Ville-Fictive.",
          'Loyer annuel : 24 000,00 € hors taxes, payable par trimestre.',
          'Le preneur verse un dépôt de garantie de 6 000,00 €.',
          `Le bail prend fin le ${c.long(185)}.`,
        ]),
        pdf('Courrier du bailleur.pdf', -18, [
          'SCI du Modèle', 'Siège : 9 rue du Spécimen, 00000 Ville-Fictive.', 'Téléphone : 01 23 45 67 12.', RECOMMANDE, `Ville-Fictive, le ${c.long(-20)}`,
          'Objet : renouvellement du bail commercial B-0003',
          'Madame,',
          `Le bail signé le ${c.long(-3100)} arrive à son terme.`,
          'Nous vous proposons son renouvellement avec un loyer annuel de 26 400,00 € hors taxes.',
          `Une réponse de votre part est attendue avant le ${c.long(30)}.`,
          'M. Bernard Exemple, gérant de la SCI du Modèle',
        ]),
        pdf("Avis d'échéance du trimestre.pdf", -10, [
          "Avis d'échéance — loyer du trimestre", 'SCI du Modèle', `Fait à Ville-Fictive, le ${c.long(-34)}`,
          'Locataire : Société Exemple Distribution SAS.',
          "Cet avis concerne le loyer trimestriel de l'entrepôt et des bureaux.",
          'Le loyer hors taxes du trimestre est de 6 000,00 €.',
          `Ce loyer est exigible le ${c.long(-4)}.`,
        ]),
      ],
    },
    {
      profil: 'pme', titre: 'Litige de livraison — Transports Essai', typologie: 'litige-commercial', etat: 'en_cours', cree: 0,
      pieces: [
        txt('Bon de livraison BL-7781.txt', 0, [
          'Transports Essai Rapide SARL', 'Bon de livraison n° BL-7781',
          `Livraison du ${c.court(-6)} : 12 colis annoncés, 10 colis reçus.`, 'Réserves portées sur le bon par le réceptionnaire : 2 colis manquants.',
        ]),
        pdf('Lettre de réserves.pdf', 0, [
          PME, PME_SIEGE, RECOMMANDE, `Ville-Fictive, le ${c.long(-5)}`,
          'Objet : réserves sur la livraison BL-7781',
          'Monsieur,',
          `Lors de la livraison du ${c.long(-6)}, 2 colis sur 12 manquaient.`,
          'La valeur des colis manquants est de 1 450,00 €.',
          'Mme Alice Démonstration, présidente',
        ]),
        { nom: 'Réponse du transporteur.eml', depot: 0, contenu: courriel(c, {
          de: '"Transports Essai Rapide SARL" <litiges@transports-essai.test>', a: ALICE, objet: 'Vos réserves — livraison BL-7781', jour: -2,
          corps: ['Bonjour,', 'Nous avons bien reçu vos réserves.', `Une réponse de votre part est attendue avant le ${c.long(10)} : merci de nous adresser la facture des marchandises.`, 'Cordialement,', 'Service litiges — Transports Essai Rapide SARL — 01 23 45 67 13'],
        }) },
      ],
    },
    {
      profil: 'pme', titre: "Ressources humaines — fin de période d'essai", typologie: 'rh', etat: 'analyse', cree: -12,
      pieces: [
        pdf('Contrat de travail.pdf', -12, [
          'Contrat de travail à durée indéterminée',
          'Entre Société Exemple Distribution SAS, employeur, et M. Louis Spécimen, salarié.',
          `Fait à Ville-Fictive, le ${c.long(-50)}`,
          'Poste : préparateur de commandes.',
          `La période d'essai prend fin le ${c.long(10)}.`,
        ]),
        txt('Note interne.txt', -8, [
          PME, 'Note interne — ressources humaines (fictive)', `Note rédigée le ${c.court(-8)} par la direction.`,
          'M. Louis Spécimen donne satisfaction sur son poste de préparateur de commandes.', `Nous proposons un rendez-vous de suivi le ${c.court(6)}.`,
        ]),
        { nom: 'Courriel du salarié.eml', depot: -7, contenu: courriel(c, {
          de: '"Louis Spécimen" <louis.specimen@exemple-distribution.test>', a: ALICE, objet: 'Entretien de suivi', jour: -7,
          corps: ['Bonjour,', "Je vous confirme ma disponibilité pour l'entretien de suivi.", 'Cordialement,', 'Louis Spécimen'],
        }) },
      ],
    },
    {
      profil: 'pme', titre: "Appel d'offres — mairie de Ville-Fictive", typologie: 'administratif', etat: 'brouillon', cree: -1,
      pieces: [
        txt('Cahier des charges (extrait).txt', -1, ['Mairie de Ville-Fictive', "Appel d'offres fictif — fournitures de bureau", 'Lot unique : fournitures de bureau pour les services municipaux.', 'Dossier de réponse à préparer.']),
        txt('Liste des pièces à fournir.txt', -1, [PME, 'Pièces à fournir (liste fictive)', 'Présentation de la société, références, offre de prix, attestations.']),
        txt('Notes de préparation.txt', -1, [PME, 'Notes de préparation (brouillon)', "Répartir la rédaction entre l'équipe commerciale et la direction."]),
      ],
    },
  ];
}

function cabinet(c: Calendrier): DossierFictif[] {
  return [
    {
      profil: 'cabinet', titre: 'Société Témoin Bâtiment — recouvrement de facture', typologie: 'recouvrement', etat: 'analyse', cree: -30,
      pieces: [
        pdf("Convention d'honoraires.pdf", -29, [
          "Convention d'honoraires entre le cabinet et sa cliente (document fictif)", 'Entre Démonstration Avocats et Société Témoin Bâtiment SARL.', `Fait à Ville-Fictive, le ${c.long(-29)}`,
          'Mission : recouvrement amiable puis judiciaire de la facture F-0310.',
          'Honoraires forfaitaires : 1 800,00 € hors taxes.',
        ]),
        pdf('Facture F-0310.pdf', -30, [
          'Société Témoin Bâtiment SARL', 'Siège : 7 allée du Prototype, 00000 Ville-Fictive.', 'Téléphone : 01 23 45 67 21.', 'Facture n° F-0310', `Fait à Ville-Fictive, le ${c.long(-100)}`,
          'Client : Promotion Fictive Habitat SAS.',
          "Objet : travaux de gros œuvre, résidence de l'Exemple.",
          'Montant total TTC de 8 450,00 €.',
          'Le solde restant dû sur la facture est de 8 450,00 €.',
          `Le solde est à régler au plus tard le ${c.long(-70)}.`,
        ]),
        pdf('Mise en demeure.pdf', -24, [
          AVOCATS, AVOCATS_SIEGE, RECOMMANDE, `Ville-Fictive, le ${c.long(-25)}`,
          'Objet : mise en demeure de payer — votre facture F-0310',
          'Madame, Monsieur,',
          'Nous intervenons pour Société Témoin Bâtiment SARL.',
          'Nous vous mettons en demeure de payer le solde de 8 450,00 €.',
          `Le paiement doit nous parvenir au plus tard le ${c.long(-10)}.`,
          'Mme Camille Spécimen, avocate',
        ]),
        { nom: 'Réponse du débiteur.eml', depot: -5, contenu: courriel(c, {
          de: '"Promotion Fictive Habitat SAS" <direction@promotion-fictive.test>', a: '"Camille Spécimen" <c.specimen@demonstration-avocats.test>', objet: 'Votre mise en demeure', jour: -5,
          corps: ['Maître,', 'Nous contestons le montant : selon nous, le solde de la facture est de 7 950,00 €.', 'Nous sommes prêts à payer en deux versements.', `Une réponse de votre part est attendue avant le ${c.long(4)}.`, 'Cordialement,', 'La direction — Promotion Fictive Habitat SAS — 01 23 45 67 22'],
        }) },
        txt('Avis du greffe.txt', -4, [
          'Tribunal de commerce de Ville-Fictive — greffe (document fictif)', 'Affaire : Société Témoin Bâtiment SARL contre Promotion Fictive Habitat SAS.',
          `Vous devez déposer vos conclusions au plus tard le ${c.long(30)}.`,
        ]),
      ],
    },
    {
      profil: 'cabinet', titre: 'Mme Lucie Témoin — restitution du dépôt de garantie', typologie: 'bail', etat: 'analyse', cree: -15,
      pieces: [
        pdf('Contrat de location L-0008.pdf', -15, [
          'Contrat de location n° L-0008',
          'Entre M. Henri Modèle, le bailleur, et Mme Lucie Témoin, la locataire.',
          `Fait à Ville-Fictive, le ${c.long(-800)}`,
          "Logement : appartement, 4 rue de l'Échantillon, 00000 Ville-Fictive.",
          'La locataire verse un dépôt de garantie de 950,00 €.',
        ]),
        txt('État des lieux de sortie.txt', -14, [
          'État des lieux de sortie établi entre le bailleur et la locataire (fictif)', "Logement : appartement, 4 rue de l'Échantillon, 00000 Ville-Fictive.",
          `État des lieux réalisé le ${c.long(-75)} avec la locataire et le bailleur.`,
          'Le logement est rendu propre. Une trace est notée sur un mur du séjour.',
        ]),
        pdf('Courrier au bailleur.pdf', -13, [
          AVOCATS, AVOCATS_SIEGE, RECOMMANDE, `Ville-Fictive, le ${c.long(-40)}`,
          'Objet : restitution du dépôt de garantie de Mme Lucie Témoin',
          'Monsieur,',
          "Le dépôt de garantie de 950,00 € n'a pas été restitué à ce jour.",
          'Nous vous remercions de bien vouloir procéder à sa restitution.',
          'Mme Camille Spécimen, avocate',
        ]),
        pdf('Réponse du bailleur.pdf', -6, [
          'M. Henri Modèle', "Adresse : 6 impasse de l'Essai, 00000 Ville-Fictive.", 'Téléphone : 01 23 45 67 23.', `Ville-Fictive, le ${c.long(-7)}`,
          'Objet : dépôt de garantie',
          'Maître,',
          'Je retiens 400,00 € sur le dépôt de garantie pour la remise en peinture du séjour.',
          'Je propose de restituer 550,00 €.',
          `Sans réponse de votre part avant le ${c.long(6)}, je considérerai ce décompte comme accepté.`,
        ]),
      ],
    },
    {
      profil: 'cabinet', titre: 'Société Modèle Services — dossier clos', typologie: 'litige-commercial', etat: 'archive', cree: -420,
      pieces: [
        pdf("Protocole d'accord.pdf", -380, [
          "Protocole d'accord transactionnel entre les deux sociétés (document fictif)", 'Entre Société Modèle Services SAS et Fournitures Essai SARL.', `Fait à Ville-Fictive, le ${c.long(-380)}`,
          'Fournitures Essai SARL règle à la signature la somme de 3 200,00 €.',
        ]),
        txt('Quittance.txt', -365, ['Société Modèle Services SAS', 'Quittance (fictive)', `Société Modèle Services SAS reconnaît avoir reçu la somme de 3 200,00 € le ${c.long(-365)}.`, 'Le litige entre les deux sociétés est clos par ce paiement.']),
        pdf('Lettre de clôture.pdf', -360, [
          AVOCATS, AVOCATS_SIEGE, `Ville-Fictive, le ${c.long(-360)}`,
          'Objet : clôture de votre dossier',
          'Madame,',
          'Le protocole a été exécuté. Nous clôturons votre dossier.',
        ]),
      ],
    },
  ];
}

/** Tous les dossiers fictifs, datés par rapport au jour de référence du calendrier. */
export function catalogue(c: Calendrier): DossierFictif[] {
  return [...artisan(c), ...pme(c), ...cabinet(c)];
}
