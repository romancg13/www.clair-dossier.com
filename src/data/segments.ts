/**
 * Parcours métier (Vague 1 — 5.1) : cabinets d'avocats, experts-comptables,
 * grands comptes ; packs métier (2026-10) : artisans du BTP, professionnels de
 * l'immobilier (segments de qualification existants « artisan » et « pme »).
 *
 * Règle de contenu ABSOLUE : preuves vérifiables uniquement — chaque preuve
 * cite l'endroit où elle se vérifie (code, CGV, page publique). Aucun logo
 * client, aucun témoignage, aucun chiffre de performance. Un seul appel à
 * l'action : la démonstration (/rendez-vous), jamais « s'abonner ».
 */

export type SegmentProof = {
  title: string;
  body: string;
  /** Où la preuve se vérifie (affiché — c'est l'argument). */
  verification: string;
};

export type SegmentPageData = {
  slug: string;
  /** Segment transmis au parcours de qualification (lib/prospects). */
  segmentId: 'cabinet-avocats' | 'expert-comptable' | 'grand-compte' | 'artisan' | 'pme';
  navLabel: string;
  surtitre: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  promesse: string;
  frictions: Array<{ title: string; body: string }>;
  /** Exemple FICTIF de tableau de suivi (pièce, état), présenté comme tel. */
  exemple: { sujet: string; lignes: Array<[piece: string, etat: string, action: string]> };
  proofs: SegmentProof[];
};

/** Trois temps communs à tous les métiers : ce qui existe aujourd'hui, et ce qui n'existe pas. */
export const SEGMENT_STEPS: Array<{
  title: string;
  body: string;
  statut: string;
  links: Array<{ to: string; label: string }>;
}> = [
  {
    title: 'Collecter les pièces',
    body: "Un dossier par affaire, créé pas à pas. Les pièces y sont déposées dans un espace privé et rangées par catégorie d'après leur nom.",
    statut: 'Disponible',
    links: [
      { to: '/fonctionnalites/creation-guidee/', label: 'Création guidée' },
      { to: '/fonctionnalites/depot-de-pieces/', label: 'Dépôt de pièces' },
    ],
  },
  {
    title: 'Suivre les échéances',
    body: "Les dates que vous renseignez restent affichées sur le dossier, à côté des pièces et de l'état d'avancement.",
    statut: "Disponible · rappels automatiques à l'étude",
    links: [
      { to: '/fonctionnalites/calendrier-relances/', label: 'Échéances' },
      { to: '/fonctionnalites/chronologie/', label: 'Avancement' },
    ],
  },
  {
    title: 'Relire et transmettre',
    body: 'Un récapitulatif réunit tout le dossier. Vous téléchargez ensuite les pièces et les envoyez vous-même, à la personne de votre choix.',
    statut: 'Disponible · rien ne part tout seul',
    links: [
      { to: '/fonctionnalites/recapitulatif-transmission/', label: 'Récapitulatif' },
      { to: '/fonctionnalites/transmission-validee/', label: 'Transmission' },
    ],
  },
];

/** Preuves communes — toutes vérifiables dans le code ou les documents publics. */
const PROOF_ISOLATION: SegmentProof = {
  title: 'Cloisonnement par compte, appliqué par la base',
  body:
    "Chaque dossier et chaque pièce sont rattachés à un compte, et l'isolation est appliquée au niveau de la base de données (Row Level Security) — pas seulement dans l'interface. Un compte ne peut pas lire les données d'un autre, sauf accès ouvert par son titulaire à un collaborateur, à un administrateur ou à l'assistance.",
  verification: 'Vérifiable : migrations SQL publiées dans le dépôt (policies « _own » sur dossiers, documents, stockage).',
};

const PROOF_VALIDATION: SegmentProof = {
  title: 'Validation humaine : rien ne part tout seul',
  body:
    "La transmission d'un dossier reste toujours à la main de son propriétaire : il télécharge ses pièces et transmet lui-même, au destinataire de son choix. Aucun envoi automatique, aucune décision produite sans action humaine.",
  verification: 'Vérifiable : fonctionnalité « Transmission validée par vous » (/fonctionnalites/transmission-validee).',
};

const PROOF_NO_AI_READING: SegmentProof = {
  title: 'Aucune pièce envoyée à une IA externe',
  body:
    "Le service organise les dossiers à partir de ce que vous saisissez. Depuis le 30 décembre 2026, aucune pièce n'est envoyée à une intelligence artificielle externe et l'offre hébergée ne lance plus d'analyse automatique. Dans une installation sur vos serveurs, étudiée au cas par cas, l'analyse est faite par un moteur local.",
  verification: 'Vérifiable : information placée avant l’article 6 des CGV (/cgv) et page Sécurité (/securite).',
};

const PROOF_STORAGE: SegmentProof = {
  title: 'Pièces dans un espace privé, accès vérifié à chaque ouverture',
  body:
    "Les documents sont stockés dans un bucket privé, jamais exposés publiquement : l'accès est vérifié à chaque ouverture, et un droit donné à un collaborateur peut être retiré.",
  verification: 'Vérifiable : /fonctionnalites/depot-de-pieces et politique de stockage (migrations du bucket documents).',
};

const PROOF_HONESTY: SegmentProof = {
  title: 'Un état du produit public, tenu à jour',
  body:
    "Ce qui est opérationnel, partiel ou prévu est publié tel quel, daté, et généré à partir de ce que le code fait réellement — pas de ce que le marketing voudrait.",
  verification: 'Vérifiable : /etat-du-produit.',
};

export const segmentPages: SegmentPageData[] = [
  {
    slug: 'cabinets-avocats',
    segmentId: 'cabinet-avocats',
    navLabel: "Cabinets d'avocats",
    surtitre: 'Parcours dédié · cabinets d’avocats',
    title: 'Des dossiers clients qui arrivent déjà structurés.',
    metaTitle: "Cabinets d'avocats : dossiers clients structurés",
    metaDescription:
      "ClairDossier pour les cabinets d'avocats : dossiers clients constitués, datés et ordonnés avant le premier rendez-vous. Aucune pièce envoyée à une IA externe.",
    promesse:
      "Le temps passé à réclamer des pièces, reconstituer une chronologie ou trier une boîte mail n'est pas du temps de droit. ClairDossier fait arriver le dossier constitué : pièces déposées, dates renseignées, récapitulatif relu — par le client, avant vous.",
    frictions: [
      {
        title: 'Des pièces éparpillées entre e-mails, SMS et papier',
        body:
          "Les pièces d'un même dossier arrivent par cinq canaux différents, en plusieurs fois, sans nommage. Chaque pièce manquante coûte un aller-retour.",
      },
      {
        title: 'Un premier rendez-vous consommé par la collecte',
        body:
          "La première heure sert trop souvent à comprendre ce qui existe, ce qui manque et dans quel ordre les faits se sont produits — pas à conseiller.",
      },
      {
        title: 'Le secret professionnel face aux outils grand public',
        body:
          "Faire transiter des pièces de dossier par des messageries personnelles ou des drives partagés crée un risque de confidentialité que le cabinet porte.",
      },
    ],
    exemple: {
      sujet: "un litige commercial avant le premier rendez-vous",
      lignes: [
        ["Contrat signé", "Reçu", "—"],
        ["Échanges d'e-mails avec le fournisseur", "Reçus", "Classer par date"],
        ["Preuve des paiements", "À demander", "Demander les avis de virement"],
        ["Chronologie des faits", "À relire", "Validation par le client"],
      ],
    },
    proofs: [PROOF_ISOLATION, PROOF_NO_AI_READING, PROOF_VALIDATION, PROOF_STORAGE, PROOF_HONESTY],
  },
  {
    slug: 'experts-comptables',
    segmentId: 'expert-comptable',
    navLabel: 'Experts-comptables',
    surtitre: 'Parcours dédié · experts-comptables',
    title: 'Les justificatifs de vos clients, réunis et datés.',
    metaTitle: 'Experts-comptables : justificatifs clients réunis',
    metaDescription:
      'ClairDossier pour les experts-comptables : chaque client dépose ses justificatifs dans un espace privé, échéances visibles, dossier transmis une fois complet.',
    promesse:
      "La relance de justificatifs est le travail le plus répétitif du cabinet. ClairDossier donne à chaque client un espace structuré où déposer ses pièces et renseigner ses échéances — et le dossier vous est transmis quand il est complet, pas pièce par pièce.",
    frictions: [
      {
        title: 'La chasse aux justificatifs, chaque mois',
        body:
          "Relancer, re-relancer, recevoir la moitié des pièces, dans trois formats : la collecte reste le premier goulot d'étranglement des cabinets.",
      },
      {
        title: 'Des échéances portées de tête',
        body:
          "Dates de dépôt, échéances fiscales et sociales par client : quand elles vivent dans des fichiers séparés, la charge mentale est permanente.",
      },
      {
        title: 'Des documents clients dans des canaux non maîtrisés',
        body:
          "Pièces reçues par e-mail personnel ou messagerie : le cabinet devient dépositaire de données qu'il n'a pas choisi d'héberger là.",
      },
    ],
    exemple: {
      sujet: "les justificatifs du mois d'un client",
      lignes: [
        ["Factures d'achat", "Reçues", "—"],
        ["Relevé bancaire", "Reçu", "—"],
        ["Justificatifs de frais", "À demander", "Demander les deux notes manquantes"],
        ["Contrat de location du véhicule", "À vérifier", "Contrôler la date de renouvellement"],
      ],
    },
    proofs: [PROOF_ISOLATION, PROOF_STORAGE, PROOF_VALIDATION, PROOF_NO_AI_READING, PROOF_HONESTY],
  },
  {
    slug: 'grands-comptes',
    segmentId: 'grand-compte',
    navLabel: 'Grands comptes',
    surtitre: 'Parcours dédié · structures à fort volume documentaire',
    title: 'Un cadre unique pour vos dossiers à fort volume.',
    metaTitle: 'Grands comptes : dossiers à fort volume',
    metaDescription:
      "ClairDossier pour les grands comptes : dossiers cloisonnés par compte, transmission validée par vous, état du produit public. Démonstration sur rendez-vous.",
    promesse:
      "À partir d'un certain volume, le sujet n'est plus l'outil mais le cadre : qui accède à quoi, ce qui est appliqué techniquement plutôt que promis, et ce que le produit fait réellement aujourd'hui. C'est exactement ce que nous montrons en démonstration — preuves à l'appui.",
    frictions: [
      {
        title: 'Des engagements commerciaux difficiles à vérifier',
        body:
          "Les plaquettes promettent ; vos équipes sécurité et achats veulent vérifier. Chaque affirmation invérifiable coûte un cycle de questions-réponses.",
      },
      {
        title: 'Le cloisonnement interne entre entités et services',
        body:
          "Plusieurs services, plusieurs périmètres : la séparation des accès doit être une propriété du système, pas une consigne d'usage.",
      },
      {
        title: "L'intégration au système d'information existant",
        body:
          "Un outil de plus n'est acceptable que s'il s'insère dans vos processus — exigences à cadrer en démonstration, sur vos cas réels.",
      },
    ],
    exemple: {
      sujet: "le renouvellement d'un contrat fournisseur",
      lignes: [
        ["Contrat en cours et avenants", "Reçus", "—"],
        ["Attestation d'assurance du fournisseur", "Expirée", "Demander la version à jour"],
        ["Comparatif des offres", "À relire", "Validation par le service achats"],
        ["Date de préavis", "Renseignée", "Décider avant l'échéance"],
      ],
    },
    proofs: [PROOF_ISOLATION, PROOF_HONESTY, PROOF_VALIDATION, PROOF_NO_AI_READING, PROOF_STORAGE],
  },
];

/** Packs métier (2026-10) — mêmes règles : aucune promesse hors de ce que le produit fait. */
segmentPages.push(
  {
    slug: 'artisans-btp',
    segmentId: 'artisan',
    navLabel: 'Artisans du BTP',
    surtitre: 'Parcours dédié · artisans du bâtiment',
    title: 'Chaque chantier a son dossier, chaque facture sa trace.',
    metaTitle: 'Artisans du BTP : chantiers, factures et impayés',
    metaDescription:
      "ClairDossier pour les artisans du BTP : devis, factures, attestations et relances d'un chantier dans un dossier daté, prêt à transmettre en cas d'impayé.",
    promesse:
      "Devis signé, photos, factures, relances : les pièces d'un chantier sont partout — téléphone, camionnette, boîte mail. ClairDossier les réunit dans un dossier daté, que vous transmettez vous-même à votre comptable ou à votre avocat le jour où vous en avez besoin.",
    frictions: [
      {
        title: 'Des pièces de chantier dispersées',
        body:
          "Le devis est dans un e-mail, l'avenant sur papier, les photos sur le téléphone. Au moment de facturer ou de justifier, il faut tout retrouver.",
      },
      {
        title: 'Un impayé repoussé faute de dossier',
        body:
          "Quand une facture reste impayée, il faut réunir le devis signé, la facture et l'historique des relances. Sans dossier prêt, la démarche attend — et le délai joue contre vous.",
      },
      {
        title: 'Les mêmes justificatifs redemandés',
        body:
          "Attestation d'assurance, avis de situation, attestations administratives : chaque nouveau client ou donneur d'ordre redemande les mêmes documents.",
      },
    ],
    exemple: {
      sujet: "une rénovation de cuisine",
      lignes: [
        ["Devis signé", "Reçu", "—"],
        ["Photos avant et après travaux", "Reçues", "Vérifier les dates"],
        ["Procès-verbal de réception", "À demander", "Le faire signer au client"],
        ["Facture de solde", "Envoyée", "Vérifier le paiement à l'échéance"],
      ],
    },
    proofs: [PROOF_ISOLATION, PROOF_VALIDATION, PROOF_STORAGE, PROOF_NO_AI_READING, PROOF_HONESTY],
  },
  {
    slug: 'professionnels-immobilier',
    segmentId: 'pme',
    navLabel: 'Immobilier',
    surtitre: 'Parcours dédié · agences, syndics et gestionnaires',
    title: 'Des dossiers complets avant la signature.',
    metaTitle: 'Immobilier et syndics : dossiers complets, datés',
    metaDescription:
      'ClairDossier pour agences, syndics et gestionnaires : pièces, devis et échéances de chaque affaire dans un dossier privé, daté, prêt à transmettre.',
    promesse:
      "Vente, location, travaux votés en assemblée : mandats, diagnostics, devis et échanges mobilisent des dizaines de documents. ClairDossier donne à chaque affaire un dossier privé, daté et ordonné — et c'est vous qui décidez quand et à qui le transmettre.",
    frictions: [
      {
        title: 'Des pièces qui arrivent au compte-gouttes',
        body:
          "Chaque partie envoie ses documents en plusieurs fois, par des canaux différents. Savoir ce qui manque prend plus de temps que de le réclamer.",
      },
      {
        title: 'Des documents personnels dans les boîtes mail',
        body:
          "Pièces d'identité et justificatifs transitent par des messageries qui ne sont pas faites pour cela : le risque de confidentialité pèse sur le professionnel.",
      },
      {
        title: "Retrouver l'historique d'une affaire",
        body:
          "Des mois plus tard, il faut reconstituer qui a fourni quoi, et quand. Sans dossier daté, la réponse dépend de la mémoire de chacun.",
      },
    ],
    exemple: {
      sujet: "le ravalement d'une copropriété, suivi par un syndic",
      lignes: [
        ["Procès-verbal de l'assemblée générale", "Reçu", "—"],
        ["Devis des entreprises", "Reçus", "Joindre le comparatif"],
        ["Attestation d'assurance de l'entreprise", "À demander", "Relancer l'entreprise"],
        ["Procès-verbal de réception des travaux", "À venir", "Fixer la date de visite"],
      ],
    },
    proofs: [PROOF_ISOLATION, PROOF_STORAGE, PROOF_VALIDATION, PROOF_NO_AI_READING, PROOF_HONESTY],
  },
);

export function getSegmentPage(slug: string | undefined): SegmentPageData | undefined {
  if (!slug) return undefined;
  return segmentPages.find((s) => s.slug === slug);
}
