export type Workspace = {
  id: "client" | "avocat" | "cabinet";
  label: string;
  title: string;
  description: string;
  capabilities: string[];
  /** Données structurées pour le mockup SVG/JSX custom du workspace. */
  mockup: {
    kicker: string;
    title: string;
    rows: Array<{
      label: string;
      value: string;
      tone?: "normal" | "gold" | "navy";
    }>;
    footnote?: string;
  };
};

export const workspaces: Workspace[] = [
  {
    id: "client",
    label: "Vous",
    title: "Votre dossier, vos décisions.",
    description:
      "Vous construisez votre dossier à votre rythme. Vous voyez en permanence où il en est, qui agit, ce qui est attendu de vous.",
    capabilities: [
      "Création guidée en 5 étapes (profil, nature, informations, pièces, récapitulatif)",
      "Suivi du dossier en 4 étapes, du dépôt à la clôture",
      "Transmission décidée et effectuée par vous, jamais automatique",
      "Récupération de vos pièces et données sur demande",
    ],
    mockup: {
      kicker: "Aperçu dossier",
      title: "Suivi du dossier",
      rows: [
        { label: "Étape", value: "Dépôt des pièces", tone: "gold" },
        { label: "Pièces déposées", value: "7 / 9" },
        { label: "Échéance", value: "affichée sur le dossier" },
        { label: "Transmission", value: "à votre validation", tone: "navy" },
        { label: "Stockage", value: "espace privé sécurisé" },
      ],
      footnote: "Rien n'est transmis sans votre validation explicite.",
    },
  },
  {
    id: "avocat",
    label: "Validation",
    title: "Une aide côté support, seulement avec votre accord.",
    description:
      "Par défaut, l'assistance ne voit pas le contenu de vos dossiers. Si vous avez besoin d'aide, vous ouvrez un accès à une personne nommée, pour des dossiers choisis et une durée limitée.",
    capabilities: [
      "Accès accordé par vous, pour un motif précis",
      "Consultation du dossier et des pièces, page par page",
      "Aucun fichier d'origine remis à l'assistance",
      "Accès retiré quand vous le décidez, consultations inscrites à votre journal",
    ],
    mockup: {
      kicker: "Assistance · Accès temporaire",
      title: "Accès accordé par vous",
      rows: [
        { label: "Personne", value: "nommée" },
        { label: "Dossiers", value: "choisis par vous", tone: "navy" },
        { label: "Pièces", value: "page par page" },
        { label: "Durée", value: "48 heures au plus" },
        { label: "Retrait", value: "à tout moment", tone: "gold" },
      ],
      footnote: "Sans accord, l'assistance voit un suivi sans contenu.",
    },
  },
  {
    id: "cabinet",
    label: "Entreprise",
    title: "Tous vos dossiers, au même endroit.",
    description:
      "Artisan, indépendant, profession libérale ou PME : retrouvez la liste de vos dossiers et l'avancement de chacun depuis un seul espace. Pour travailler à plusieurs, vous ouvrez chaque dossier aux collaborateurs de votre choix.",
    capabilities: [
      "Liste de tous vos dossiers avec leur étape en cours",
      "Page détail « Suivi du dossier » pour chaque dossier",
      "Équipes et droits accordés dossier par dossier, refusés par défaut",
      "Pièces téléchargeables et transmission à votre main, dossier par dossier",
    ],
    mockup: {
      kicker: "Vos dossiers · vue d'ensemble",
      title: "Liste des dossiers",
      rows: [
        { label: "Dossiers du compte", value: "tous regroupés", tone: "navy" },
        { label: "Avancement", value: "étape affichée par dossier" },
        { label: "Pièces", value: "téléchargeables par dossier", tone: "gold" },
        { label: "Échéances", value: "affichées sur chaque dossier" },
        { label: "Visibilité", value: "vous et vos collaborateurs autorisés" },
      ],
      footnote:
        "Aucun autre client ne voit vos dossiers, sauf accès ouvert par vous.",
    },
  },
];
