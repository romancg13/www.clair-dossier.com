import type { FeatureIconKey } from "../components/icons";

export type Feature = {
  slug: string;
  title: string;
  shortTitle: string;
  icon: FeatureIconKey;
  blurb: string;
  /** Description de la balise meta (120–160 car.) quand la blurb visible n'y tient pas. */
  metaDescription?: string;
  hero: string;
  body: string[];
  bullets: string[];
  /** Groupe d'usage (chantier 12) — une fiche appartient à UN seul groupe. */
  group: FeatureGroupId;
  /** Bénéfice court, en une phrase (carte de /fonctionnalites et accueil). */
  benefit: string;
  /**
   * Exemple concret. Les libellés d'interface cités entre « » sont les
   * libellés RÉELS du produit (vérifiés par tests/features.test.ts).
   */
  example: string;
  /** Ce que la fonctionnalité ne fait PAS aujourd'hui (projet, à l'étude). */
  limit?: string;
  /** Date (AAAA-MM-JJ) d'une révision de fond de cette fiche seule ; sinon, date du dernier commit. */
  updated?: string;
};

/**
 * Quatre groupes d'usage (chantier 12) : ils remplacent la
 * présentation « neuf briques ». Chaque groupe ne décrit que ce qui est
 * réellement disponible (src/data/product-status.ts, DossierFlow,
 * DossierDetail, Account) — le produit ne lit pas les documents (CGV).
 */
export type FeatureGroupId = "creer" | "deposer" | "suivre" | "valider";

export type FeatureGroup = {
  id: FeatureGroupId;
  title: string;
  intro: string;
};

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    id: "creer",
    title: "Monter un dossier complet",
    intro:
      "Cinq étapes guidées, du profil au récapitulatif : un dossier nommé, complet et relu avant d'être enregistré.",
  },
  {
    id: "deposer",
    title: "Retrouver vos pièces et vos dossiers",
    intro:
      "Vos pièces sont rangées par catégorie d'après leur nom de fichier ; tous vos dossiers sont réunis dans « Mon compte ».",
  },
  {
    id: "suivre",
    title: "Savoir où en est chaque dossier",
    intro:
      "Une page par dossier : son état parmi quatre, ses pièces et ses dates, sur un même écran.",
  },
  {
    id: "valider",
    title: "Transmettre en gardant la main",
    intro:
      "Rien ne part automatiquement : vos pièces restent dans un espace privé et vous les transmettez vous-même.",
  },
];

export const features: Feature[] = [
  {
    slug: "creation-guidee",
    title: "Création guidée par typologie",
    shortTitle: "Création guidée",
    icon: "form-guide",
    blurb:
      "Un tunnel de création en 5 étapes qui s'adapte à votre profil — artisan, indépendant, profession libérale, PME — et structure votre dossier dès le départ.",
    hero: "Le bon dossier commence par les bonnes étapes. ClairDossier en propose 5, dans l'ordre.",
    body: [
      "La plupart des outils font remplir un formulaire générique d'un seul tenant. Résultat : des informations éparses, mal rangées, qu'il faut ensuite reprendre. Notre approche est inverse — guider la création étape par étape pour ne collecter que ce qui est utile, dans le bon ordre.",
      "Le tunnel se déroule en cinq étapes : votre profil (artisan, indépendant, profession libérale ou PME), la nature du dossier, les informations, le dépôt des documents, puis un récapitulatif avant validation. À l'étape « Nature », vous donnez un nom au dossier — c'est obligatoire, pour le retrouver clairement dans votre liste.",
      "Chaque étape ne demande que ce dont elle a besoin. Vous avancez d'un écran à l'autre sans vous perdre, et vous voyez à tout moment où vous en êtes dans la création.",
      "Le récapitulatif final vous montre l'ensemble de ce que vous avez saisi avant de confirmer. Vous relisez, vous corrigez si besoin, puis vous validez. Rien n'est figé tant que vous n'avez pas confirmé.",
    ],
    bullets: [
      "Tunnel de création en 5 étapes guidées",
      "Adaptation au profil : artisan, indépendant, profession libérale, PME",
      "Nom de dossier obligatoire pour un repérage clair",
      "Récapitulatif complet avant validation finale",
    ],
    group: "creer",
    benefit:
      "Vous ne saisissez que l'utile, dans l'ordre, et chaque dossier porte un nom qui le rend facile à retrouver.",
    example:
      "Un artisan choisit le profil « Artisan », la nature « Facture / paiement » et nomme le dossier « Chantier rue des Lilas ». Il renseigne le débiteur, le montant et l'échéance, puis joint devis et facture. S'il s'interrompt, il reprend son brouillon depuis « Mon compte », sur le même appareil.",
  },
  {
    slug: "depot-de-pieces",
    metaDescription:
      "Déposez contrats, courriers et factures dans un espace privé rattaché au dossier : pièces rangées par catégorie d'après leur nom, téléchargeables à tout moment.",
    title: "Dépôt de pièces dans un espace privé",
    shortTitle: "Dépôt de pièces",
    icon: "scan-ocr",
    blurb:
      "Déposez vos pièces — contrats, courriers, factures — dans un espace privé et sécurisé, rattaché au dossier.",
    hero: "Vos pièces ne sont pas un fourre-tout. ClairDossier les range dans un espace privé, dossier par dossier.",
    body: [
      "Un dossier vit par ses pièces. La première cause de désordre, ce sont des documents éparpillés entre l'e-mail, le téléphone et les fichiers locaux. ClairDossier les rassemble en un seul endroit, rattaché au dossier concerné.",
      "À l'étape de dépôt du tunnel de création, vous ajoutez vos documents — PDF, scans, photos de courriers. Chaque pièce est stockée dans un espace privé propre à votre compte. L'accès est vérifié à chaque ouverture : les fichiers n'ont pas d'adresse publique.",
      "Une fois déposées, vos pièces apparaissent sur la page d'avancement du dossier. Vous les consultez et les téléchargez à tout moment, depuis la liste des pièces du dossier.",
      "Le stockage est isolé par utilisateur : un dossier ne voit que ses propres pièces. Vous gardez la maîtrise de ce que vous déposez, et vous le retrouvez toujours au même endroit.",
    ],
    bullets: [
      "Dépôt des pièces à l'étape dédiée du tunnel de création",
      "Espace de stockage privé, accès vérifié à chaque ouverture",
      "Pièces consultables et téléchargeables depuis le dossier",
      "Isolation des données par utilisateur",
    ],
    group: "deposer",
    benefit:
      "Toutes les pièces d'un dossier au même endroit, rangées par catégorie d'après leur nom de fichier — leur contenu n'est pas lu.",
    example:
      "Vous déposez « devis-signe.pdf » et « facture-0142.pdf » : ils se rangent sous « Devis & commandes » et « Factures & avoirs ». Plus tard, vous ajoutez un courrier avec « Ajouter des pièces », retrouvez un fichier par la recherche et récupérez l'ensemble avec « Tout télécharger (.zip) ».",
  },
  {
    slug: "chronologie",
    title: "Suivi du dossier en 4 états",
    shortTitle: "Avancement",
    icon: "timeline",
    blurb:
      "Un suivi clair en 4 états — dossier créé, traitement en cours, documents disponibles, dossier clôturé — avec pièces et échéances au même endroit.",
    hero: "Où en est mon dossier ? Vous l'ouvrez, vous voyez son état parmi les 4, vous savez.",
    body: [
      "La première chose à faire face à un dossier, c'est de savoir où il en est. ClairDossier répond à cette question avec un suivi dédié, organisé en quatre états cliquables.",
      "Chaque dossier ouvre sur son « Suivi du dossier » : dossier créé, traitement en cours, documents disponibles, dossier clôturé. Chaque étape se déplie pour montrer ce qu'elle recouvre.",
      "Sur cette même page, vos pièces déposées sont listées et téléchargeables, et vos échéances renseignées sont affichées. Tout ce qui concerne le dossier est réuni en un seul écran, sans avoir à chercher ailleurs.",
      "La vue reste fidèle à ce que vous avez saisi : les informations, les documents et les dates que vous avez fournis. Vous gardez une image nette de l'état du dossier à tout moment.",
    ],
    bullets: [
      "Suivi du dossier en 4 états cliquables",
      "Pièces du dossier consultables et téléchargeables",
      "Échéances renseignées affichées sur la page",
      "Une vue unique et fidèle aux informations saisies",
    ],
    group: "suivre",
    benefit:
      "En ouvrant le dossier, vous savez où il en est : état du suivi, pièces et dates sur un même écran.",
    example:
      "Le dossier « Chantier rue des Lilas » affiche ses quatre états, de « Dossier créé » à « Dossier clôturé ». L'état en cours est mis en évidence, et chacun se déplie d'un clic pour montrer ce qu'il recouvre.",
  },
  {
    slug: "transmission-validee",
    metaDescription:
      "Votre dossier validé est enregistré dans votre compte, jamais envoyé automatiquement : vous le transmettez vous-même, au destinataire de votre choix.",
    title: "Transmission validée par vous",
    shortTitle: "Transmission",
    icon: "validate",
    blurb:
      "Votre dossier validé est enregistré dans votre compte, jamais envoyé automatiquement. Vous le transmettez vous-même, au destinataire et au moment de votre choix.",
    hero: "Le dossier ne part jamais tout seul. Il reste dans votre compte tant que vous ne décidez pas de le transmettre.",
    body: [
      "ClairDossier prépare votre dossier ; c'est vous qui choisissez quand et à qui le transmettre. Aucun envoi automatique : rien ne quitte votre espace sans votre action.",
      "Quand votre dossier est prêt, vous retrouvez toutes ses pièces et informations dans votre compte : vous les téléchargez et transmettez le dossier au destinataire de votre choix, par le canal qui vous convient. La transmission est toujours effectuée par vous, explicitement.",
      "Vous gardez ainsi la main du début à la fin : vous construisez le dossier dans le tunnel, vous relisez le récapitulatif, vous validez son enregistrement dans votre compte, puis vous transmettez seulement lorsque tout vous convient.",
      "Ce fonctionnement protège vos données : elles restent dans votre espace privé, et ne sont partagées qu'avec les personnes que vous avez choisies, quand vous l'avez décidé.",
    ],
    bullets: [
      "Transmission décidée et effectuée par vous, jamais automatique",
      "Dossier enregistré dans votre compte, pièces téléchargeables à tout moment",
      "Aucun envoi sans votre action explicite",
      "Données conservées dans votre espace privé jusqu'au partage que vous décidez",
    ],
    group: "valider",
    benefit:
      "Le dossier ne part jamais seul : vous choisissez quand, à qui et par quel canal le transmettre.",
    example:
      "Votre comptable demande les justificatifs : depuis la page du dossier, « Tout télécharger (.zip) » réunit les pièces en un fichier, que vous lui envoyez vous-même, par le canal de votre choix.",
  },
  {
    slug: "suivi-statuts",
    metaDescription:
      "Tous vos dossiers réunis dans votre espace de compte : vous voyez où chacun en est et vous ouvrez le bon d'un clic, avec ses pièces et ses échéances.",
    title: "Liste de vos dossiers en un espace",
    shortTitle: "Mes dossiers",
    icon: "status-track",
    blurb:
      "Tous vos dossiers réunis dans votre espace de compte. D'un coup d'œil, vous voyez lesquels ouvrir et où chacun en est.",
    hero: "Plus besoin de chercher partout. Vos dossiers sont rassemblés dans un seul espace.",
    body: [
      "La première difficulté quand on suit plusieurs affaires, c'est de savoir lesquelles sont en cours et où chacune en est. ClairDossier répond à ce besoin avec une liste claire de vos dossiers, dans votre espace de compte.",
      "Après création de votre compte, gratuite et confirmée par e-mail, vous accédez à votre espace. Chaque dossier que vous créez s'y ajoute, identifié par le nom que vous lui avez donné. Vous ouvrez celui que vous voulez d'un clic.",
      "Depuis la liste, vous entrez sur le suivi de chaque dossier : ses quatre états, ses pièces, ses échéances. Vous passez d'un dossier à l'autre sans rien perdre de vue.",
      "Vos dossiers restent isolés : votre espace ne contient que les vôtres. Cette séparation par utilisateur assure que vos informations ne se mélangent jamais avec celles d'un autre compte.",
    ],
    bullets: [
      "Création de compte gratuite, confirmée par e-mail",
      "Liste de tous vos dossiers dans votre espace",
      "Accès direct à la page d'avancement de chaque dossier",
      "Isolation des données par utilisateur",
    ],
    group: "deposer",
    benefit:
      "Tous vos dossiers au même endroit : vous voyez lesquels sont en cours et vous ouvrez le bon d'un clic.",
    example:
      "Dans « Mon compte », la liste « Vos dossiers » affiche chaque dossier avec son nom et son statut. À partir de quatre dossiers, une recherche et les filtres « Actifs » et « Archivés » apparaissent.",
  },
  {
    slug: "espace-securise",
    title: "Espace privé et sécurisé",
    shortTitle: "Espace sécurisé",
    icon: "message-secure",
    blurb:
      "Vos pièces et informations quittent les SMS et les e-mails dispersés pour un espace privé : accès par authentification, chiffrement en transit et au repos.",
    hero: "Un dossier mérite mieux qu'un fil de SMS. ClairDossier le garde dans un espace privé, sous votre compte.",
    body: [
      "Combien de pièces circulent encore par SMS, par e-mail personnel, par WhatsApp ? C'est un risque de confidentialité et une charge mentale dès qu'il faut retrouver le bon document. ClairDossier rassemble pièces et informations dans un espace privé, rattaché à votre dossier.",
      "L'accès à votre espace passe par une authentification : aucun autre client ne voit vos dossiers. Vous pouvez ouvrir un dossier à un collaborateur ou à une équipe, avec des droits choisis ; sans droit, l'accès est refusé. Les échanges en transit se font en HTTPS, et vos données sont chiffrées au repos côté hébergeur.",
      "Le stockage des pièces est privé : l'accès est vérifié à chaque ouverture d'un fichier, jamais libre. Un droit que vous retirez cesse dès l'ouverture suivante ; un fichier déjà téléchargé ne peut pas être repris. Vos documents restent rangés là où vous les avez déposés, dossier par dossier.",
      "Quand vous le décidez, vous téléchargez vos pièces et transmettez le dossier à la personne de votre choix, par le canal qui vous convient. Le partage n'a lieu que sur votre action explicite — rien ne sort de votre espace sans votre validation.",
    ],
    bullets: [
      "Accès à l'espace par authentification",
      "Chiffrement en transit (HTTPS) et au repos côté hébergeur",
      "Stockage privé des pièces, accès vérifié à chaque ouverture et révocable",
      "Partage uniquement sur transmission validée par vous",
    ],
    group: "valider",
    benefit:
      "Vos pièces quittent les SMS et les e-mails dispersés pour un espace privé, fermé aux autres clients.",
    example:
      "La photo d'un courrier prise avec votre téléphone rejoint le dossier. Pour la revoir, vous vous connectez : l'accès est vérifié à chaque ouverture, jamais donné par une adresse publique.",
  },
  {
    slug: "donnees-protegees",
    title: "Vos données protégées et maîtrisées",
    shortTitle: "Données RGPD",
    icon: "vault",
    blurb:
      "Vos données sont isolées par utilisateur, chiffrées au repos côté hébergeur, accessibles par authentification. Accès, export et suppression sur demande.",
    hero: "Vos données n'appartiennent qu'à vous. Vous pouvez en demander l'accès, l'export ou la suppression.",
    body: [
      "Le RGPD n'est pas une case à cocher. ClairDossier traite vos informations avec le souci de la protection des données, et vous conservez vos droits sur ce qui vous concerne.",
      "Vos données sont hébergées chez notre sous-traitant technique, chiffrées au repos côté hébergeur et transmises en HTTPS. L'isolation par utilisateur assure que vos dossiers restent séparés de ceux des autres comptes ; l'accès se fait par authentification. L'assistance ne consulte un dossier qu'avec votre accord, pour une durée limitée.",
      "Vous gardez la main sur vos droits : accès, export et suppression de vos données. Ces demandes se font par e-mail, à l'adresse de contact, et sont traitées dans un délai raisonnable (jusqu'à 30 jours), sauf obligation légale de conservation.",
      "Tant que vous ne demandez pas de modification, vos données restent là où vous les avez placées, dans votre espace privé. Vous décidez de ce que vous transmettez, et à qui.",
    ],
    bullets: [
      "Chiffrement au repos côté hébergeur, sous-traitants nommés",
      "Isolation des données par utilisateur, accès par authentification",
      "Accès, export et suppression sur demande",
      "Demandes traitées sous 30 jours (sauf obligation légale)",
    ],
    group: "valider",
    benefit:
      "Vos données restent séparées de celles des autres comptes, et vos droits RGPD s'exercent sur simple demande.",
    example:
      "Vous souhaitez une copie de vos données : vous écrivez à l'adresse de contact en précisant votre demande, et la réponse vous parvient sous 30 jours au plus.",
  },
  {
    slug: "calendrier-relances",
    updated: "2026-12-29",
    title: "Suivi des échéances de vos dossiers",
    metaDescription:
      "Suivez les échéances de vos dossiers : paiement, fin de contrat, date limite. Les dates saisies restent affichées à côté des pièces. Sans rappel automatique.",
    shortTitle: "Échéances",
    icon: "timeline",
    blurb:
      "Chaque dossier a ses dates clés. ClairDossier les conserve et les affiche sur la page d'avancement, sous vos yeux à chaque consultation.",
    hero: "Une échéance se garde en vue. ClairDossier l'affiche sur le dossier, là où vous la consultez.",
    body: [
      "Les délais sont au cœur des dossiers : délai de contestation, date d'échéance, paiement, rendez-vous. Les garder en vue, c'est déjà éviter de les laisser passer. ClairDossier conserve ces dates avec le dossier auquel elles se rattachent.",
      "Vous renseignez les échéances connues lors de la création du dossier. Elles sont enregistrées et affichées sur la page d'avancement, à côté des pièces et de l'état du suivi. Vous les retrouvez à chaque fois que vous ouvrez le dossier.",
      "Les dates demandées suivent la nature du dossier. Pour un impayé : la date de la facture, l'échéance de paiement et l'historique des relances que vous avez faites. Pour un dossier du personnel : la date d'embauche et une date limite, comme une fin de contrat ou un entretien. Pour les autres dossiers : une date de référence (contrat, facture, échange) et une date limite.",
      "Vous gardez ainsi vos dates importantes réunies au même endroit que le reste du dossier, plutôt que dispersées dans des notes ou des agendas séparés. Vous décidez ensuite quand et comment transmettre le dossier.",
      "Une habitude simple aide à ne pas laisser passer une date : ouvrez vos dossiers une fois par semaine, à heure fixe, et posez dans votre agenda un rappel quelques jours avant chaque date limite, pas le jour même.",
    ],
    bullets: [
      "Échéances renseignées à la création du dossier",
      "Dates affichées sur la page d'avancement",
      "Échéances réunies avec les pièces et l'état du suivi",
      "Transmission du dossier décidée et déclenchée par vous",
    ],
    group: "suivre",
    benefit:
      "Vos dates clés restent visibles à côté des pièces, là où vous suivez le dossier.",
    example:
      "Vous indiquez l'« Échéance de paiement » en créant un dossier « Impayé / pré-contentieux » : elle apparaît dans l'onglet « Échéances » du dossier, sous « Dates renseignées à la création ».",
    limit:
      "Aucun rappel n'est envoyé à votre place aujourd'hui : cette possibilité est à l'étude.",
  },
  {
    slug: "recapitulatif-transmission",
    metaDescription:
      "Avant de valider, ClairDossier présente un récapitulatif complet du dossier : vous relisez, corrigez si besoin, puis l'enregistrez dans votre compte.",
    title: "Récapitulatif avant transmission",
    shortTitle: "Récapitulatif",
    icon: "ai-brief",
    blurb:
      "Avant de valider, ClairDossier vous présente un récapitulatif complet du dossier. Vous relisez, vous corrigez si besoin, puis vous enregistrez le dossier dans votre compte.",
    hero: "On relit avant de valider. ClairDossier réunit tout le dossier dans un récapitulatif clair.",
    body: [
      "Avant de valider un dossier, il faut être sûr de ce qu'il contient : les informations, les pièces, les échéances. ClairDossier réunit l'ensemble dans une étape de récapitulatif, à la fin du tunnel de création.",
      "Le récapitulatif affiche le profil, la nature du dossier, les informations saisies et les pièces déposées. Vous relisez le tout d'un seul écran, vous revenez en arrière pour corriger si besoin, puis vous validez : le dossier est enregistré dans votre compte. Rien n'est transmis à qui que ce soit sans votre action.",
      "Une fois le dossier enregistré, vous le retrouvez dans votre espace : vous le transmettez quand vous le décidez, à la personne de votre choix, par le canal qui vous convient. Vous gardez la main sur le contenu comme sur l'envoi.",
    ],
    bullets: [
      "Récapitulatif complet à la fin du tunnel de création",
      "Profil, nature, informations et pièces réunis sur un écran",
      "Retour en arrière possible pour corriger avant de valider",
      "Transmission décidée et effectuée par vous, jamais automatique",
    ],
    group: "creer",
    benefit:
      "Vous relisez tout avant d'enregistrer : rien n'est validé à votre place.",
    example:
      "À l'étape 5, le récapitulatif réunit nom, profil, informations et pièces jointes. Vous cliquez sur « Modifier » pour corriger un montant, puis sur « Valider et enregistrer mon dossier ».",
  },
];

/**
 * Anciennes adresses (positionnement historique) → slugs actuels.
 * Les redirections 301 côté hébergeur (netlify.toml) et côté client
 * (FeatureDetail) s'appuient sur cette même carte. Ne jamais supprimer une
 * entrée : une URL indexée doit rester redirigée en permanence (VII.1).
 */
export const LEGACY_FEATURE_SLUGS: Record<string, string> = {
  "pieces-ocr": "depot-de-pieces",
  "validation-avocat": "transmission-validee",
  "messagerie-securisee": "espace-securise",
  "coffre-fort": "donnees-protegees",
  "reponse-auto-mails": "recapitulatif-transmission",
};

export function getFeatureBySlug(
  slug: string | undefined,
): Feature | undefined {
  if (!slug) return undefined;
  return features.find((f) => f.slug === slug);
}

/**
 * Trois fiches suivantes du catalogue, en boucle : chaque fiche reçoit ainsi
 * exactement trois liens (certaines n'en recevaient aucun des autres fiches).
 */
export function nextFeatures(slug: string): Feature[] {
  const i = features.findIndex((f) => f.slug === slug);
  return [1, 2, 3].map((n) => features[(i + n) % features.length]);
}

/** Les quatre groupes, dans l'ordre, chacun avec ses fiches (ordre de `features`). */
export function featuresByGroup(): Array<FeatureGroup & { features: Feature[] }> {
  return FEATURE_GROUPS.map((g) => ({
    ...g,
    features: features.filter((f) => f.group === g.id),
  }));
}

export function getFeatureGroup(id: FeatureGroupId): FeatureGroup {
  const group = FEATURE_GROUPS.find((g) => g.id === id);
  if (!group) throw new Error(`Groupe de fonctionnalités inconnu : ${id}`);
  return group;
}
