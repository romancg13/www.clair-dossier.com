/**
 * Centre de confiance (Vague 1 — 5.3) : données de la page /securite.
 *
 * Règle absolue : chaque affirmation est vérifiée dans le code, les
 * migrations, ou un document publié (CGV, politique de confidentialité).
 * Tout élément non vérifiable reste un TODO EXPLICITE (`todo: true`),
 * affiché comme tel — jamais comblé par une formulation vague.
 *
 * Ce fichier sert aussi d'amorce au registre des sous-traitants (RGPD
 * art. 30) — à formaliser côté conformité.
 */

export const TRUST_UPDATED = '2026-12-30';

export type Subprocessor = {
  name: string;
  finalite: string;
  donnees: string;
  localisation: string;
  localisationTodo?: boolean;
  retention: string;
  dpa: string;
  dpaTodo?: boolean;
};

/** Date depuis laquelle aucune pièce n’est transmise à une IA externe (migration 20261230100000). */
export const COUPURE_IA = '30 décembre 2026';

/** Sous-traitants ACTIFS. Un prestataire qui ne reçoit plus rien passe dans ANCIEN_SOUS_TRAITANT_IA, jamais effacé. */
export const subprocessors: Subprocessor[] = [
  {
    name: 'Supabase',
    finalite: 'Base de données, authentification, stockage privé des pièces, fonctions serveur (dont la notification interne de l’équipe).',
    donnees: 'Comptes et profils, dossiers, pièces déposées, notifications internes.',
    localisation: 'Union européenne — Francfort, Allemagne (région eu-central-1), vérifiée le 28/11/2026.',
    retention: 'Durée du contrat, puis délais de la politique de confidentialité (comptes : 12 mois après résiliation).',
    dpa: 'Accord de traitement des données Supabase, public (supabase.com/legal/dpa) et intégré aux conditions du service.',
  },
  {
    name: 'Stripe Payments Europe Ltd',
    finalite: 'Paiement des abonnements par pages de paiement hébergées (Payment Links).',
    donnees: 'Coordonnées de paiement et de facturation — traitées par Stripe directement, jamais par nos serveurs.',
    localisation: 'Entité européenne (Irlande) ; transferts encadrés par Stripe.',
    retention: 'Données de facturation : 10 ans (obligation légale, C. com. L. 123-22).',
    dpa: 'Accord de traitement des données Stripe (public, stripe.com/legal/dpa).',
  },
  {
    name: 'Resend',
    finalite: 'Envoi des e-mails : confirmation de compte, avis qu’un document de travail est disponible, notifications internes à l’équipe.',
    donnees: 'Adresse e-mail du destinataire et contenu du message. Aucun de ces e-mails ne contient de pièce ni de contenu de dossier.',
    localisation: 'Société américaine — encadrement des transferts (clauses contractuelles types) : à confirmer.',
    localisationTodo: true,
    retention: 'Journaux d’envoi côté prestataire : durée à confirmer.',
    dpa: 'DPA Resend : référence à publier ici.',
    dpaTodo: true,
  },
  {
    name: 'Vercel (Vercel Inc.)',
    finalite: 'Hébergement et diffusion du site public (fichiers statiques) sur le domaine clair-dossier.com.',
    donnees: 'Aucune donnée de dossier — journaux techniques de diffusion (dont l’adresse IP) côté hébergeur.',
    localisation: 'Société américaine, réseau de diffusion mondial (contenu public uniquement) — transferts encadrés par les clauses contractuelles types (décision 2021/914).',
    localisationTodo: false,
    retention: 'Journaux techniques selon la politique de l’hébergeur.',
    dpa: 'Accord de traitement des données de Vercel : https://vercel.com/legal/dpa',
    dpaTodo: false,
  },
  {
    name: 'Plausible Insights OÜ (Plausible Analytics)',
    finalite: 'Mesure d’audience sans cookie du site public (pages vues, provenance, campagnes, appareils, pays).',
    donnees: 'Statistiques agrégées et anonymes ; ni cookie, ni adresse IP conservée. Espaces privés (compte, dossiers, administration) exclus.',
    localisation: 'Société établie en Estonie (Union européenne) ; hébergement dans l’UE selon le fournisseur.',
    retention: 'Statistiques agrégées : durée cible de 25 mois maximum (recommandation CNIL) — à confirmer.',
    dpa: 'Accord de traitement des données Plausible (public, plausible.io/dpa).',
  },
  {
    name: 'WhatsApp (Meta)',
    finalite: 'Canal de contact optionnel : vous choisissez d’écrire à l’équipe par WhatsApp.',
    donnees: 'Uniquement ce que vous décidez d’y écrire ou d’y joindre — régi par les conditions de WhatsApp. Le service n’y envoie jamais vos dossiers.',
    localisation: 'Hors de notre périmètre serveur : rien n’y transite sans votre action explicite.',
    retention: 'Selon vos réglages WhatsApp.',
    dpa: 'Sans objet (canal externe choisi par vous).',
  },
];

/** Traitement passé : information conservée pour les personnes concernées, hors de la liste des sous-traitants actifs. */
export const ANCIEN_SOUS_TRAITANT_IA =
  `Anthropic (États-Unis) ne reçoit plus aucune donnée depuis le ${COUPURE_IA}. Auparavant, il analysait les pièces des seuls comptes qui l’avaient accepté (CGV, article 6), sous clauses contractuelles types de la Commission européenne. D’après ses engagements publics, consultés le 28/11/2026, il supprime ces données sous 30 jours, sauf exceptions prévues par ses conditions, et ne s’en sert pas pour entraîner ses modèles.`;

/**
 * « La confidentialité de vos données » : trois rubriques affichées sur /securite et reprises dans securite.md.
 * Offre hébergée et installation sur les serveurs du client sont toujours distinguées ; ce qui n’est pas
 * encore en service dans l’offre hébergée est dit « en préparation ».
 */
export type RubriqueConfidentialite = { id: string; title: string; hebergee: string[]; surSite: string[] };

export const CONFIDENTIALITE: RubriqueConfidentialite[] = [
  {
    id: 'stockage-analyse',
    title: 'Stockage et analyse',
    hebergee: [
      'Vos dossiers et vos pièces sont conservés chez Supabase, à Francfort (Union européenne), dans un stockage privé.',
      `Depuis le ${COUPURE_IA}, aucune pièce n’est envoyée à une intelligence artificielle externe. Aucune nouvelle analyse automatique n’est lancée.`,
      'Vos dossiers, vos pièces et les résultats déjà produits restent accessibles.',
    ],
    surSite: [
      'Les dossiers et les pièces sont conservés sur les serveurs du client. L’analyse y est faite par un moteur local.',
      'Si ce moteur n’est pas disponible, l’application affiche « Analyse locale indisponible ». Rien n’est envoyé ailleurs.',
      'Chaque résultat cite ses sources, signale ce qui est incertain et reste à vérifier par une personne.',
      'La distribution est installable. Sa mise en service se décide au cas par cas.',
    ],
  },
  {
    id: 'droits-acces',
    title: 'Droits d’accès',
    hebergee: [
      'Chaque compte client ne voit que ses propres dossiers. La base de données l’impose, y compris pour les pièces.',
      'Les équipes et les droits par dossier sont en préparation.',
    ],
    surSite: [
      'Le client crée ses équipes et accorde les droits dossier par dossier : consulter, ajouter, modifier, télécharger, partager, supprimer, gérer.',
      'Sans droit accordé, l’accès est refusé.',
      'Un journal enregistre les accès, sans le contenu des pièces.',
    ],
  },
  {
    id: 'assistance',
    title: 'Assistance',
    hebergee: [
      'Les comptes d’administration désignés par ClairDossier peuvent techniquement consulter vos dossiers et vos pièces pour vous aider.',
      'Ces consultations ne sont pas encore enregistrées une par une et vous ne pouvez pas encore en voir la liste.',
      'L’autorisation d’assistance temporaire, donnée par vous, est en préparation.',
    ],
    surSite: [
      'Par défaut, l’assistance ne voit aucun dossier.',
      'Un responsable du client peut autoriser une personne nommée, pour un motif, des dossiers choisis et une durée limitée. Il peut retirer cet accès à tout moment.',
      'Chaque ouverture est inscrite au journal du client.',
    ],
  },
];

/** Durées de conservation — reprises de la politique de confidentialité publiée (/politique-confidentialite). */
export const retentionRows = [
  { label: 'Données de compte', value: 'Durée du contrat, puis 12 mois après résiliation.' },
  {
    label: 'Données de dossier',
    value: 'Durée du contrat ; à la résiliation, copie transmise sur demande sous 30 jours, puis suppression ou anonymisation.',
  },
  { label: 'Données de facturation', value: '10 ans (Code de commerce, art. L. 123-22).' },
  { label: 'Journaux de connexion', value: '12 mois (LCEN).' },
];

/** Journal daté des changements de sécurité — chaque entrée est vérifiable (migrations SQL, configuration, commits). */
export const securityChangelog: Array<{ date: string; entry: string }> = [
  {
    date: '2026-12-30',
    entry:
      'Envoi de pièces vers une intelligence artificielle externe supprimé : dans l’offre hébergée, la base refuse toute nouvelle analyse. Les acceptations passées et les résultats déjà produits sont conservés. Équipes, droits par dossier, journal des accès et autorisation d’assistance temporaire : inclus dans l’installation sur site, en préparation pour l’offre hébergée.',
  },
  {
    date: '2026-09-18',
    entry:
      'Tests SQL de cloisonnement entre comptes rejoués hors production sur l’ensemble des migrations du dépôt ; le relevé daté alimente les indicateurs de cette page.',
  },
  {
    date: '2026-08-30',
    entry:
      'Pré-rendu des pages publiques. En-têtes HTTP renforcés (HSTS, CSP stricte, nosniff, anti-framing) préparés pour une cible d’hébergement alternative, non active sur le domaine à ce jour. Capture des demandes de contact conçue (table verrouillée sans accès public direct, écriture par fonction serveur validée, limitation de débit par hachés salés) : écrite, non activée en production.',
  },
  {
    date: '2026-08-23',
    entry:
      'Baseline de sécurité et matrice de non-régression établies (inventaire complet du code, des accès et des flux Stripe/Supabase).',
  },
  {
    date: '2026-06-21',
    entry:
      'Accès support restreint à un administrateur unique : liste d’admins hors d’atteinte des utilisateurs (aucune policy applicative), vérification par fonction dédiée, politiques de lecture additives — l’isolation entre clients reste inchangée.',
  },
  {
    date: '2026-06-15',
    entry:
      'Isolation par utilisateur appliquée en base dès l’initialisation (Row Level Security sur dossiers, documents, profils et stockage) ; bucket de pièces privé, accès par liens signés temporaires.',
  },
];

/** Éléments non vérifiables à ce jour — affichés comme TODO, jamais comblés par du flou. */
export const openTodos: string[] = [
  'DPA ClairDossier téléchargeable directement depuis cette page (aujourd’hui : envoyé par e-mail sur simple demande).',
  'Analyse d’impact (AIPD) : projet à reprendre pour le moteur local et l’installation chez le client, conclusion à signer.',
  'Offre hébergée : consultations des dossiers par l’administration non enregistrées une par une, connexion d’administration sans second facteur.',
  'CGV, article 6, et politique de confidentialité : révision en préparation après la fin des envois vers une IA externe.',
  'Procédure d’incident rédigée et publiée (l’engagement réglementaire s’applique déjà — voir Continuité).',
  'Test de restauration des sauvegardes : à réaliser puis dater ici.',
  'Encadrement des transferts hors Union européenne (Resend) : mécanisme à confirmer puis afficher.',
];
