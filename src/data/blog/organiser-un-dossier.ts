import { MODELE_SUIVI_FICHIER, modeleSuiviApercu } from '../modele-suivi';
import { SRC } from './sources';
import type { BlogPostInput } from './types';

export const organiserUnDossier: BlogPostInput = {
  slug: 'organiser-un-dossier',
  title: 'Organiser un dossier : une méthode simple en quatre temps',
  metaTitle: 'Organiser un dossier : 4 étapes et modèle gratuit',
  metaDescription:
    'Rassembler, nommer, dater, vérifier : la méthode pour constituer un dossier complet, avec un tableau de suivi à télécharger et les pièces utiles par métier.',
  summary:
    'Contrat dans un tiroir, factures dans une boîte mail, photos sur un téléphone : avant de chercher un argument, il faut retrouver ses pièces. Quatre temps suffisent pour obtenir un dossier lisible.',
  author: 'redaction',
  date: '2026-09-18',
  updated: '2026-12-29',
  revisionNote:
    'Ajout d’une réponse courte, d’un modèle de tableau de suivi à télécharger, des pièces utiles par métier et de deux questions fréquentes. Valeur des copies numériques précisée.',
  reviewBy: '2027-09-18',
  category: 'Méthode',
  tags: ['organisation', 'dossier', 'méthode', 'classement'],
  illustration: 'dossier',
  content: [
    {
      type: 'p',
      text:
        "Pour organiser un dossier, rassemblez toutes les pièces au même endroit, donnez à chaque fichier un nom qui commence par sa date, listez les événements dans l'ordre, puis vérifiez ce qui manque. Un tableau d'une page suffit pour suivre l'ensemble : pièces reçues, dates clés, prochaine action. Vous pouvez télécharger le nôtre plus bas, sans inscription.",
    },
    {
      type: 'p',
      text:
        "Un dossier commence presque toujours dans le désordre : un impayé, un sinistre, un contrôle, la fin d'un contrat. Les pièces sont dispersées entre papiers, e-mails et téléphone. Or, en procédure civile, c'est à chaque partie de prouver les faits dont dépend sa demande (article 9 du code de procédure civile). Un dossier organisé, c'est d'abord des preuves que l'on retrouve.",
    },
    { type: 'h2', text: '1. Rassembler sans trier' },
    {
      type: 'p',
      text:
        "Réunissez tout au même endroit : un dossier sur votre ordinateur ou une boîte pour le papier. Contrats, devis, factures, courriers, e-mails enregistrés en PDF, captures d'écran, photos. À ce stade, ne jugez pas l'importance des pièces : celle que l'on écarte trop tôt est souvent celle qui manque ensuite.",
    },
    { type: 'h2', text: '2. Nommer chaque pièce' },
    {
      type: 'p',
      text:
        "Un nom de fichier doit se comprendre sans ouvrir le fichier. Une convention simple suffit : date du document, nature, émetteur. Par exemple : 2026-03-14_facture_menuiserie-dupont.pdf. En plaçant la date au format année-mois-jour en tête, l'ordre alphabétique devient l'ordre chronologique.",
    },
    {
      type: 'list',
      items: [
        'Un fichier par pièce, plutôt qu’un grand PDF fourre-tout.',
        'Des versions numérotées (v1, v2) pour un même document, jamais écrasées.',
        'Les originaux papier importants rangés à part, dans le même ordre.',
      ],
    },
    { type: 'h2', text: '3. Dater les événements' },
    {
      type: 'p',
      text:
        "Sur une page, listez les événements dans l'ordre : une ligne par événement, avec la date, ce qui s'est passé et la pièce qui le prouve. Distinguez la date de l'événement de celle du document : un courrier écrit le 2 mai peut relater un rendez-vous du 28 avril. Un échange oral sans trace écrite se note aussi, en précisant qu'il n'est pas documenté.",
    },
    { type: 'h2', text: '4. Vérifier et sécuriser' },
    {
      type: 'p',
      text:
        "Relisez la chronologie : chaque ligne importante a-t-elle sa pièce ? Les trous désignent les documents à demander, comme un relevé, une attestation ou la copie d'un courrier envoyé. Gardez ensuite une sauvegarde sur un second support : la CNIL conseille d'en garder au moins une dans un lieu différent.",
    },
    {
      type: 'p',
      text:
        "Un document électronique a la même force probante que le papier, à condition que son auteur puisse être identifié et que son intégrité soit garantie (article 1366 du code civil). Le scan ou la photo d'un papier n'est, lui, qu'une copie : il ne vaut preuve que s'il est fiable, et l'original peut être demandé s'il existe encore (article 1379). Numérisez, mais gardez vos originaux.",
    },
    { type: 'h2', text: 'Le modèle de tableau de suivi, à télécharger' },
    {
      type: 'p',
      text:
        "Un seul tableau réunit ce que l'on cherche d'habitude à trois endroits : les pièces, la chronologie et les échéances. La colonne « État » montre ce qui manque, la colonne « Prochaine action » dit quoi faire ensuite. Le fichier contient aussi l'interlocuteur et le nom de chaque fichier.",
    },
    { type: 'table', ...modeleSuiviApercu },
    {
      type: 'links',
      items: [
        {
          to: MODELE_SUIVI_FICHIER,
          label: 'Télécharger le modèle de suivi (CSV)',
          text: "s'ouvre dans Excel, LibreOffice ou Google Sheets. Remplacez les lignes d'exemple, toutes fictives, par les vôtres.",
        },
      ],
    },
    { type: 'h2', text: 'Un exemple concret' },
    {
      type: 'p',
      text:
        "Exemple fictif. Sonia, menuisière, n'a pas été payée pour un chantier. Elle réunit le devis signé, deux factures, trois e-mails et les photos de fin de travaux, puis renomme chaque fichier, par exemple 2026-01-10_devis-signe_client-martin.pdf. Elle écrit ensuite six lignes de chronologie. En relisant, elle constate que sa relance téléphonique de février n'est prouvée par rien : elle retrouve le SMS de confirmation et l'ajoute. Son dossier tient désormais sur une page et un dossier de fichiers, prêt à être montré à un conseil ou à un conciliateur de justice.",
    },
    { type: 'h2', text: 'Quelles pièces suivre selon votre métier ?' },
    {
      type: 'p',
      text:
        'Le tableau reste le même ; seules les pièces changent. Voici des points de départ, à compléter selon votre situation.',
    },
    {
      type: 'links',
      items: [
        { to: '/artisans-btp/', label: 'Artisan du bâtiment', text: 'devis signé, avenants, photos datées, facture, procès-verbal de réception, relances.' },
        { to: '/professionnels-immobilier/', label: 'Syndic ou gestionnaire', text: "procès-verbal d'assemblée, devis comparés, attestation d'assurance de l'entreprise, facture, réception des travaux." },
        { to: '/cabinets-avocats/', label: "Cabinet d'avocats", text: 'contrat ou acte en cause, courriers échangés, justificatifs de paiement, chronologie des faits.' },
        { to: '/experts-comptables/', label: 'Expert-comptable', text: "factures d'achat et de vente, relevés bancaires, justificatifs de frais, contrats en cours." },
      ],
    },
    { type: 'h2', text: 'Quand le tableau ne suffit plus' },
    {
      type: 'p',
      text:
        "Un tableur convient quand vous avez peu de dossiers. Ensuite, les fichiers et le tableau finissent par vivre chacun de leur côté. ClairDossier garde ensemble les pièces, les dates et l'état du dossier. Voici ce qui est disponible, au cas par cas ou encore à l'étude.",
    },
    {
      type: 'links',
      items: [
        { to: '/fonctionnalites/depot-de-pieces/', label: 'Dépôt de pièces', text: 'disponible : un espace privé par dossier, pièces rangées par catégorie.' },
        { to: '/fonctionnalites/calendrier-relances/', label: 'Échéances', text: "disponible : vos dates restent affichées sur le dossier. L'envoi automatique de rappels est à l'étude." },
        { to: '/fonctionnalites/recapitulatif-transmission/', label: 'Récapitulatif', text: "disponible : vous relisez tout le dossier avant de l'enregistrer." },
        { to: '/fonctionnalites/transmission-validee/', label: 'Transmission', text: 'disponible : vous téléchargez les pièces et les envoyez vous-même ; rien ne part tout seul.' },
        { to: '/etat-du-produit/', label: 'Analyse automatique des pièces', text: "au cas par cas : dans une installation sur vos serveurs, par un moteur local. L'offre hébergée n'en lance pas." },
        { to: '/fonctionnalites/', label: 'Logiciel de gestion de dossiers', text: 'les sept points à vérifier avant de choisir, avec nos réponses.' },
      ],
    },
    {
      type: 'callout',
      text:
        "ClairDossier vous aide à rassembler vos pièces, les informations et les échéances que vous renseignez, avec un récapitulatif relu avant validation. L'offre hébergée ne lit pas vos documents automatiquement, et la plateforme ne donne pas de conseil juridique : pour analyser votre situation, adressez-vous à un professionnel du droit.",
      tone: 'gold',
    },
  ],
  takeaways: [
    'Rassemblez tout au même endroit avant de trier.',
    'Nommez chaque fichier « date_nature_émetteur », avec la date au format année-mois-jour.',
    'Une chronologie d’une page : une ligne par événement, avec la pièce qui le prouve.',
    'Repérez les trous, complétez, puis sauvegardez sur un second support, sans jeter les originaux.',
  ],
  faq: [
    {
      q: 'Que doit contenir un dossier complet ?',
      a: "Les pièces qui prouvent chaque fait important, une chronologie d'une page, les coordonnées des interlocuteurs, les échéances à venir et la liste de ce qui manque encore. Un dossier est complet quand une personne qui ne le connaît pas peut le comprendre sans vous appeler.",
    },
    {
      q: 'Constituer, instruire, finaliser un dossier : quelle différence ?',
      a: "Constituer un dossier, c'est réunir et classer les pièces. L'instruire, c'est l'examiner pour préparer une décision : c'est souvent le rôle de l'administration, du cabinet ou du service qui le reçoit. Le finaliser, c'est vérifier qu'il ne manque rien, le relire, puis le transmettre.",
    },
    {
      q: 'Faut-il imprimer les e-mails ?',
      a: "Pas nécessairement. Enregistrez-les en PDF en conservant l'expéditeur, le destinataire et la date, et nommez-les comme vos autres pièces. Gardez aussi le message d'origine dans votre messagerie.",
    },
    {
      q: 'Combien de temps garder les pièces une fois le dossier clos ?',
      a: "Cela dépend de leur nature : voir notre article sur la conservation des documents, qui reprend les durées publiées par l'administration et les textes de référence.",
    },
  ],
  sources: [SRC.cpc9, SRC.codeCivil1366, SRC.spOriginalCopie, SRC.cnilSauvegarder],
  relatedSlugs: ['conservation-documents', 'preparer-rendez-vous-avocat', 'kit-documentaire-checklists'],
};
