/**
 * État du produit (Vague 1 — 5.4) : ce qui est opérationnel, partiel et
 * prévu — généré à partir de ce que le CODE fait réellement (audit du
 * 2026-08-29/30 : routeur, pages, migrations SQL, fonctions edge), pas de
 * ce que dit le marketing. Revu le 2026-09-18 contre l'état de production
 * constaté (sonde anonyme) : migrations 20260829120000, 20260915120000,
 * 20260915150000, 20260916120000, 20260917120000, 20260918100000 NON
 * appliquées ; seule la fonction notify-lead est déployée. Une fonction
 * écrite n'est pas un service activé : elle reste en « partiel ».
 * Le 2026-12-28, trois points seulement ont été revus contre le site en ligne :
 * mesure d'audience, démonstration de l'accueil, analyse automatique (arrêtée dans l’offre hébergée le 30/12/2026).
 * Chacun porte sa date ; la date générale attend une revue complète de la liste.
 * Le 2026-12-30 : fin de l'envoi des pièces à une IA externe (migration 20261230100000). Seules les lignes
 * sur l'analyse, l'installation sur site, les équipes et l'assistance ont été revues ; chacune porte sa date.
 * Équipes, droits, journal et assistance (migrations 20261230110000 et 20261230120000) sont « opérationnels » :
 * ces migrations sont installées en production dans la même fenêtre que ce site, jamais après lui.
 *
 * Règles de tenue :
 *  - toute évolution du produit met à jour cette liste ET la date ;
 *  - un élément n'entre en « opérationnel » que constaté dans le code ;
 *  - cette page est la SEULE source autorisée de l'agent de qualification
 *    (prompts/a1-qualification.system.md) sur les capacités du produit.
 */

export const PRODUCT_STATUS_UPDATED = '2026-09-18';

export type ProductStatusEntry = {
  label: string;
  detail: string;
  /** Où cela se constate (page publique, document, code). */
  verification?: string;
};

export const operational: ProductStatusEntry[] = [
  {
    label: 'Compte gratuit avec confirmation par e-mail',
    detail:
      "Création de compte gratuite, confirmée par e-mail avant connexion. Profil rattaché (structure, type d'activité).",
    verification: '/inscription',
  },
  {
    label: 'Création de dossier guidée en 5 étapes',
    detail:
      'Tunnel adapté au profil (artisan, indépendant, profession libérale, PME) : profil, nature du dossier, informations, pièces, récapitulatif.',
    verification: '/fonctionnalites/creation-guidee',
  },
  {
    label: 'Dépôt de pièces dans un espace privé',
    detail:
      'Stockage dans un bucket privé, droit vérifié à chaque ouverture, isolation par compte appliquée en base (Row Level Security).',
    verification: '/fonctionnalites/depot-de-pieces',
  },
  {
    label: 'Liste « Vos dossiers » et page d’avancement',
    detail:
      'Liste des dossiers du compte ; chaque dossier a sa page d’avancement : statuts, pièces consultables et téléchargeables, échéances renseignées affichées.',
    verification: '/fonctionnalites/suivi-statuts · /fonctionnalites/chronologie',
  },
  {
    label: 'Échéances renseignées et affichées',
    detail:
      'Les dates clés saisies à la création sont conservées et affichées sur la page d’avancement du dossier. (L’envoi de rappels automatiques n’existe pas — voir « Prévu ».)',
    verification: '/fonctionnalites/calendrier-relances',
  },
  {
    label: 'Récapitulatif avant validation',
    detail: 'Relecture complète du dossier (profil, nature, informations, pièces) avant confirmation.',
    verification: '/fonctionnalites/recapitulatif-transmission',
  },
  {
    label: 'Équipes et droits par dossier',
    detail:
      'Vous invitez des collaborateurs et créez des équipes dans « Mon compte ». Vous accordez les droits dossier par dossier : consulter, ajouter, modifier, télécharger, partager, supprimer, gérer. Sans droit, l’accès est refusé ; un retrait vaut dès la requête suivante. (Ligne ajoutée le 30 décembre 2026.)',
    verification: '/securite (Droits d’accès)',
  },
  {
    label: 'Assistance avec votre accord et journal des accès',
    detail:
      'Par défaut, l’équipe ClairDossier ne voit qu’un suivi sans contenu. L’assistance consulte un dossier avec votre accord : une personne nommée, un motif, des dossiers choisis, 48 heures au plus. Ses consultations sont inscrites à votre journal, avec les pièces ouvertes par vos collaborateurs. ClairDossier administre toutefois l’infrastructure hébergée : une intervention technique exceptionnelle reste possible hors de l’application. (Ligne ajoutée le 30 décembre 2026.)',
    verification: '/securite (Assistance)',
  },
  {
    label: 'Transmission déclenchée par vous, jamais automatique',
    detail:
      'Le dossier validé est enregistré dans votre compte ; rien n’est envoyé par e-mail ou WhatsApp. Vous téléchargez vos pièces et transmettez le dossier vous-même au destinataire de votre choix. L’équipe reçoit une notification interne, sans pièce ni contenu de dossier. Aucune pièce n’est envoyée à une intelligence artificielle externe.',
    verification: '/fonctionnalites/transmission-validee · /cgv',
  },
  {
    label: 'Abonnements par Stripe (7 formules)',
    detail:
      'Paiement par liens Stripe hébergés, en mensuel ou annuel (−10 %). Aucune donnée bancaire ne transite par nos serveurs.',
    verification: '/tarifs',
  },
  {
    label: 'Démonstration du parcours en ligne (dossier fictif)',
    detail:
      'L’accueil montre les cinq étapes du parcours sur un dossier fictif, sans inscription. Une démonstration accompagnée de 30 minutes se réserve sur /rendez-vous. (Constaté le 28 décembre 2026.)',
    verification: '/',
  },
  {
    label: 'Mesure d’audience sans cookie',
    detail: 'Active sur les pages publiques, sans cookie ni bandeau. Les espaces privés ne sont pas mesurés. (Constaté le 28 décembre 2026.)',
    verification: '/cookies',
  },
  {
    label: 'Pages publiques lisibles par les moteurs et les IA',
    detail:
      'Chaque page publique est servie en HTML complet (pré-rendu) ; les pages principales sont doublées d’une version .md pour les crawlers IA (llms.txt).',
    verification: '/llms.txt',
  },
];

export const partial: ProductStatusEntry[] = [
  {
    label: 'Quotas de dossiers des formules',
    detail:
      'Le contrôle serveur des plafonds de dossiers (vérification et décompte à la validation, exceptions gérées par l’équipe) est écrit et testé hors production ; il n’est pas activé en production à ce jour. Aucune limite n’est appliquée à un abonné tant que son abonnement n’est pas rattaché.',
  },
  {
    label: 'Rattachement automatique de l’abonnement aux droits',
    detail:
      'Le rattachement de l’abonnement Stripe au compte via un webhook signé est écrit et testé hors production ; il n’est pas activé en production à ce jour. D’ici là, le rapprochement est effectué par l’équipe.',
  },
  {
    label: 'Capture des demandes de contact et de rendez-vous',
    detail:
      'Enregistrement côté serveur des demandes (avec accusé de réception par e-mail) : code écrit et testé hors production, non activé en production à ce jour. D’ici là, les demandes passent par e-mail, téléphone ou WhatsApp.',
  },
  {
    label: 'Gestion documentaire avancée',
    detail:
      'Catégorie de pièce corrigeable, corbeille avec restauration, échéances modifiables et journal d’activité du dossier : code écrit et testé hors production, non activé en production à ce jour. L’interface s’active d’elle-même lorsque la base le permet ; d’ici là, le fonctionnement actuel reste inchangé.',
  },
  {
    label: 'Suppression du compte en libre-service',
    detail:
      'La fonction serveur de suppression est en place, mais aucun bouton ne la propose encore. La suppression du compte et des données se demande par e-mail (voir /securite, « Exercice des droits »).',
  },
  {
    label: 'Installation sur les serveurs du client, avec moteur d’analyse local',
    detail:
      'Distribution installée et essayée hors ligne sur un serveur d’essai, avec des données fictives ; mise en service au cas par cas. Les pièces y sont conservées et analysées sur les serveurs du client. Les documents générés citent leurs sources et restent à vérifier. Aucune mise en service chez un client n’est annoncée à ce jour. (Ligne ajoutée le 30 décembre 2026.)',
    verification: '/securite (La confidentialité de vos données)',
  },
  {
    label: 'Analyse automatique dans l’offre hébergée : arrêtée',
    detail:
      'Depuis le 30 décembre 2026, aucune pièce n’est envoyée à une intelligence artificielle externe et aucune nouvelle analyse n’est lancée. Les dossiers et les résultats déjà produits restent accessibles. (Ligne revue le 30 décembre 2026 ; elle remplace la phase pilote.)',
    verification: '/cgv (information placée avant l’article 6)',
  },
];

export const planned: ProductStatusEntry[] = [
  {
    label: 'Relances automatiques à échéance',
    detail:
      'Aujourd’hui, les échéances sont affichées sur le dossier. L’envoi automatique de rappels est à l’étude ; toute relance restera préparée en brouillon et validée humainement.',
  },
  {
    label: 'Projets de réponse aux e-mails',
    detail: 'Évoqué dans d’anciennes descriptions du service : non disponible à ce jour.',
  },
  {
    label: 'Validation par un professionnel du droit (option)',
    detail:
      'Mentionnée dans certaines descriptions : non disponible à ce jour. C’est vous qui constituez et validez votre dossier ; le cadrage de cette option est en cours d’arbitrage.',
  },
];

/**
 * Offre Entreprise sur devis : SDK Node et Python, SSO SAML 2.0 / OIDC,
 * marque blanche, onboarding sur site (voir /tarifs). Ces éléments sont
 * fournis dans le cadre d'un engagement contractuel cadré — il n'existe pas
 * de module en libre-service dans le produit aujourd'hui.
 */
export const ENTERPRISE_NOTE =
  "Les capacités de l'offre Entreprise (SDK Node et Python, SSO SAML 2.0 / OIDC, marque blanche, onboarding sur site) sont mises en œuvre dans le cadre d'un engagement sur devis, cadré contractuellement — elles ne sont pas des modules en libre-service du produit.";
