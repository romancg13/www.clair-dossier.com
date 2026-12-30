/**
 * Dossier de démonstration de l'accueil « Ultra-Tech » (décembre 2026).
 *
 * Règles (MASTER_PROMPT X.5 « No fake functionality », VI.4) :
 *  - données fictives, étiquetées comme telles (DEMO_LABEL + DEMO_FICTIVE) ;
 *  - libellés repris du produit RÉEL : suivi (packages/core), catalogue des six
 *    documents et natures de dates (analysis-model.ts), en-tête du suivi
 *    (DossierTracker.tsx), onglets (DossierDetail.tsx) ;
 *  - formats des documents = fichiers réellement produits (deliverables.ts),
 *    vérifié par tests/home-landing.test.ts ;
 *  - l'analyse automatique et l'assistant demandent une installation avec moteur
 *    local : la page le dit en haut (HeroCinematic), puis en entier dans la FAQ
 *    « analyse-automatique » ; ClairDossier IA garde sa propre mention.
 */

import { DELIVERABLE_CATALOG, KIND_LABEL, type DeliverableKey } from '../../../supabase/functions/_shared/analysis-model.ts';
import { DEMO_LABEL, type DemoDocType } from './demo-dossier';

export { DEMO_LABEL };
export const DEMO_FICTIVE = 'Données fictives · décembre 2026';

/** Formats produits par révision (deliverables.ts) : 13 fichiers au total. */
export const DELIVERABLE_FORMATS: Record<DeliverableKey, readonly string[]> = {
  resume: ['pdf', 'docx'],
  dashboard: ['pdf'],
  chronologie: ['pdf', 'xlsx', 'csv'],
  dates: ['xlsx', 'csv'],
  echeances: ['pdf', 'ics', 'xlsx'],
  relances: ['docx', 'pdf'],
};

/** Utilité de chaque document, en quelques mots (fidèle aux descriptions du catalogue). */
export const DELIVERABLE_USE: Record<DeliverableKey, string> = {
  resume: 'L’essentiel, sources citées',
  dashboard: 'Échéances et pièces manquantes',
  chronologie: 'Les faits dans l’ordre',
  dates: 'Corriger une date, historique gardé',
  echeances: 'Dates à tenir, pour votre agenda',
  relances: 'Brouillons, jamais envoyés à votre place',
};

export const DELIVERABLES = DELIVERABLE_CATALOG.map((d) => ({ ...d, formats: DELIVERABLE_FORMATS[d.key], use: DELIVERABLE_USE[d.key] }));

/** Onglets réels de la page dossier (DossierDetail.tsx) ; la démo y ajoute ses compteurs. */
export const DOSSIER_TABS = ["Vue d'ensemble", 'Pièces', 'Échéances', 'Tableau de bord', 'Activité'] as const;

export type UtPiece = { name: string; type: DemoDocType; meta: string };

export const DEMO_UT = {
  // U+2060 (gluon) après chaque trait d'union : la référence ne se coupe pas en fin de ligne.
  title: 'Impayé chantier — facture F-\u20602026-\u2060118',
  category: 'Facture / paiement',
  updated: '2 déc. 2026',
  revision: 2,
  pieces: [
    { name: 'Devis D-2026-071 signé.pdf', type: 'devis', meta: '2 pages · déposé le 1er déc.' },
    { name: 'Facture F-2026-118.pdf', type: 'facture', meta: '1 page · déposée le 1er déc.' },
    { name: 'Accord client — e-mail du 20 nov.pdf', type: 'email', meta: '1 page · déposé le 1er déc.' },
    { name: 'Bon de livraison signé.jpg', type: 'photo', meta: 'photo · déposée le 1er déc.' },
    { name: 'Relance amiable du 27 nov.pdf', type: 'courrier', meta: '1 page · déposée le 1er déc.' },
    { name: 'Relevé bancaire — novembre 2026.pdf', type: 'justificatif', meta: '3 pages · déposé le 2 déc.' },
  ] satisfies UtPiece[],
  /** Pièce arrivée après la première analyse (étape « Actualisation »). */
  newPieceIndex: 5,
  deadlines: [
    {
      date: '5 déc. 2026',
      iso: '2026-12-05',
      title: 'Fin du délai de 8 jours fixé par la relance',
      origin: KIND_LABEL.computed,
      source: 'Relance amiable du 27 nov.pdf',
    },
    {
      date: '15 déc. 2026',
      iso: '2026-12-15',
      title: 'Échéance de paiement de la facture F-\u20602026-\u2060118',
      origin: KIND_LABEL.mentioned,
      source: 'Facture F-2026-118.pdf, p. 1',
    },
  ],
  /** Chronologie : date de l'événement et pièce source. */
  events: [
    { date: '20 nov. 2026', label: 'Accord du client sur le devis', source: 'Accord client — e-mail du 20 nov.pdf' },
    { date: '24 nov. 2026', label: 'Livraison signée sur le chantier', source: 'Bon de livraison signé.jpg' },
    { date: '27 nov. 2026', label: 'Relance amiable, délai de 8 jours', source: 'Relance amiable du 27 nov.pdf' },
  ],
  /** Échange avec l'assistant (outils réels : echeances, preparer_relance). */
  assistant: [
    { from: 'vous', text: 'Quelle est la prochaine échéance ?' },
    {
      from: 'ia',
      text: 'Le 5 décembre 2026 : fin du délai de 8 jours fixé par votre relance du 27 novembre. Date calculée, à vérifier.',
      source: 'Relance amiable du 27 nov.pdf',
    },
    { from: 'vous', text: 'Prépare une relance pour le client.' },
    {
      from: 'ia',
      text: 'Voici le brouillon de relance tiré de votre document « Relances e-mails ». Rien n’est envoyé : relisez-le, puis envoyez-le vous-même.',
      source: 'Facture F-2026-118.pdf',
    },
  ],
} as const;

/** En-tête réel du suivi pendant la lecture (DossierTracker.tsx). */
export const readingHeadline = (done: number, total: number) => `Analyse en cours — ${done}/${total} pièces`;
export const TRACKER_DONE = 'Analyse terminée';
export const TRACKER_UPDATING = 'Mise à jour en cours — vos documents restent disponibles.';

/** Les cinq étapes du parcours montrées par la démonstration (#demonstration). */
export const JOURNEY = [
  {
    id: 'depot',
    title: 'Vous déposez vos documents.',
    body: 'Contrats, factures, courriers, e-mails, photos : tout va dans un espace privé.',
  },
  {
    id: 'traitement',
    title: 'ClairDossier les traite.',
    body: 'Sur une installation avec moteur local, chaque pièce est lue. L’avancement affiché est réel.',
  },
  {
    id: 'analyse',
    title: 'Les informations sont organisées.',
    body: 'Faits, dates et échéances sont classés, chacun relié à sa pièce source.',
  },
  {
    id: 'actualisation',
    title: 'Votre dossier est actualisé.',
    body: 'Une nouvelle pièce relance l’analyse. Vos documents restent disponibles.',
  },
  {
    id: 'resultats',
    title: 'Vous consultez vos résultats.',
    body: 'Six documents à voir ou à télécharger.',
  },
] as const;

/**
 * V3 — les six temps de la séquence cinématique (StoryScene) : l'état de départ,
 * puis le parcours ci-dessus vu de loin. Libellés courts, sans promesse nouvelle.
 */
export const STORY_PHASES = [
  'Documents dispersés',
  'Traitement',
  'Organisation',
  'Analyse',
  'Dossier actualisé',
  'Résultats disponibles',
] as const;
