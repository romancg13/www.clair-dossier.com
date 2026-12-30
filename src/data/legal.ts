export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "list"; items: string[] }
  | { type: "h3"; text: string };

export type LegalSection = {
  id: string;
  title: string;
  blocks: LegalBlock[];
};

export type LegalPage = {
  slug: string;
  title: string;
  metaDescription: string;
  lastUpdate: string;
  intro: string;
  sections: LegalSection[];
};

const mentionsLegales: LegalPage = {
  slug: "mentions-legales",
  title: "Mentions légales",
  metaDescription:
    "Mentions légales de clair-dossier.com : éditeur (siège à Marseille), directeur de la publication, hébergeur, propriété intellectuelle et responsabilité.",
  lastUpdate: "2026-09-18",
  intro:
    "Conformément à la loi pour la confiance dans l'économie numérique (LCEN, n° 2004-575 du 21 juin 2004), il est précisé aux utilisateurs du site clair-dossier.com l'identité des différents intervenants dans le cadre de sa réalisation et de son suivi.",
  sections: [
    {
      id: "editeur",
      title: "Éditeur du site",
      blocks: [
        {
          type: "p",
          text: "Le site clair-dossier.com est édité par Roman Gomes, entrepreneur individuel immatriculé au Répertoire National des Entreprises (RNE) sous le numéro SIREN 105 490 734 (SIRET siège : 105 490 734 00016), dont le siège social est situé Château-Gombert, 13013 Marseille, France.",
        },
        {
          type: "p",
          text: "Code APE : 4791A — Vente à distance sur catalogue général.",
        },
        {
          type: "p",
          text: "TVA non applicable, article 293 B du Code général des impôts (régime de la franchise en base).",
        },
        {
          type: "p",
          text: "Contact : contact.clairdossier@icloud.com — Téléphone et WhatsApp : 07 82 98 36 44.",
        },
        {
          type: "p",
          text: "Réalisation et développement du site : Nouh BENZIDANE — https://nouhbenzidane.fr.",
        },
      ],
    },
    {
      id: "directeur",
      title: "Directeur de la publication",
      blocks: [
        {
          type: "p",
          text: "Le directeur de la publication du site clair-dossier.com est Roman Gomes, en sa qualité d'éditeur du service. Toute correspondance peut lui être adressée à contact.clairdossier@icloud.com.",
        },
      ],
    },
    {
      id: "hebergement",
      title: "Hébergement",
      blocks: [
        {
          type: "p",
          text: "Le site clair-dossier.com est hébergé par Vercel Inc. (440 N Barranca Ave #4133, Covina, CA 91723, États-Unis — https://vercel.com).",
        },
        {
          type: "p",
          text: "Les données client du service ClairDossier — dossiers, pièces, échanges — sont hébergées chez Supabase (base de données, authentification et stockage des pièces), sous-traitant technique, qui assure le chiffrement en transit (HTTPS) et au repos. Les pièces déposées sont stockées dans un espace privé, accessible uniquement par authentification.",
        },
      ],
    },
    {
      id: "propriete",
      title: "Propriété intellectuelle",
      blocks: [
        {
          type: "p",
          text: "L'ensemble des contenus du site (textes, images, vidéos, structure, code source, marques, logos) est la propriété exclusive de l'Éditeur (Roman Gomes, entreprise individuelle exploitant le service sous la marque ClairDossier) ou de ses partenaires, et est protégé par les lois françaises et internationales relatives à la propriété intellectuelle.",
        },
        {
          type: "p",
          text: "Toute reproduction, représentation, modification, publication, adaptation, totale ou partielle, des éléments du site, quel que soit le moyen ou le procédé utilisé, est strictement interdite sauf autorisation écrite préalable de ClairDossier.",
        },
      ],
    },
    {
      id: "responsabilite",
      title: "Limitation de responsabilité",
      blocks: [
        {
          type: "p",
          text: "Les informations diffusées sur le site clair-dossier.com sont présentées à titre indicatif. Elles ne constituent en aucun cas un conseil juridique personnalisé. ClairDossier est un outil de structuration et de suivi documentaire : il n'est ni un cabinet d'avocats, ni un service de conseil juridique. Toute décision juridique doit faire l'objet d'une consultation auprès d'un professionnel du droit.",
        },
        {
          type: "p",
          text: "ClairDossier ne saurait être tenue responsable des dommages directs ou indirects résultant de l'accès au site, de son utilisation ou de l'utilisation des informations qu'il contient.",
        },
      ],
    },
    {
      id: "contact-legal",
      title: "Contact",
      blocks: [
        {
          type: "p",
          text: "Pour toute question relative aux présentes mentions légales : contact.clairdossier@icloud.com. Pour les questions liées à la protection des données personnelles : voir la politique de confidentialité.",
        },
      ],
    },
  ],
};

const cgv: LegalPage = {
  slug: "cgv",
  title: "Conditions générales de vente",
  metaDescription:
    "Conditions générales de vente du service ClairDossier — souscription, tarifs, durée, résiliation, responsabilité, propriété intellectuelle.",
  lastUpdate: "2026-12-30",
  intro:
    "Les présentes conditions générales de vente (« CGV ») régissent l'accès au service ClairDossier et son utilisation par tout client souscrivant à une offre. La création de compte est gratuite ; seul l'abonnement est payant. Toute souscription emporte acceptation pleine et entière des présentes CGV.",
  sections: [
    {
      id: "objet",
      title: "Article 1 — Objet",
      blocks: [
        {
          type: "p",
          text: "Les présentes CGV ont pour objet de définir les conditions dans lesquelles Roman Gomes, entrepreneur individuel (SIREN 105 490 734), ci-après « ClairDossier » ou « l'Éditeur », fournit au client (ci-après le « Client ») un accès au service ClairDossier (ci-après le « Service »), permettant la création de dossiers, le dépôt de pièces dans un espace privé, le suivi de leur avancement et la mise à disposition des pièces, que le Client transmet lui-même, s'il le souhaite, au destinataire de son choix.",
        },
        {
          type: "p",
          text: "Le Service est un outil de préparation et de gestion documentaire. Il ne constitue ni un cabinet d'avocats, ni un conseil juridique. Aucune transmission de dossier n'a lieu sans la validation explicite du Client.",
        },
      ],
    },
    {
      id: "souscription",
      title: "Article 2 — Création de compte et souscription",
      blocks: [
        {
          type: "p",
          text: "La création de compte est gratuite et s'effectue en ligne via le site clair-dossier.com, avec confirmation par e-mail. Elle permet de créer des dossiers et de déposer des pièces. La souscription à un abonnement est ensuite réalisée par le Client en choisissant un plan parmi les offres proposées.",
        },
        {
          type: "p",
          text: "L'abonnement est souscrit sans engagement de durée minimale. Le Client peut résilier à tout moment, la résiliation prenant effet au terme de la période de facturation en cours.",
        },
      ],
    },
    {
      id: "tarifs",
      title: "Article 3 — Tarifs et facturation",
      blocks: [
        {
          type: "p",
          text: "Les tarifs en vigueur sont ceux publiés sur la page /tarifs du site clair-dossier.com au jour de la souscription. Les prix sont exprimés en euros. TVA non applicable, article 293 B du Code général des impôts (franchise en base) : le prix affiché est le prix payé. Si le régime de TVA de l'Éditeur venait à changer, les factures des périodes postérieures en tiendraient compte, après information du Client.",
        },
        {
          type: "p",
          text: "La facturation est mensuelle, prélevée d'avance le jour anniversaire de la souscription. Tout changement de plan en cours de mois est facturé au prorata des jours restants. Les paiements sont opérés via le prestataire Stripe (Stripe Payments Europe Ltd., Irlande).",
        },
      ],
    },
    {
      id: "duree",
      title: "Article 4 — Durée, résiliation",
      blocks: [
        {
          type: "p",
          text: "Le Service est souscrit pour une durée indéterminée, sans engagement de durée minimale. Le Client peut résilier son abonnement à tout moment ; la demande est adressée via l'espace client ou par e-mail à contact.clairdossier@icloud.com. La résiliation prend effet au terme de la période de facturation en cours ; les sommes versées au-delà sont remboursées au prorata.",
        },
        {
          type: "p",
          text: "À la résiliation, le Client peut demander la récupération de ses données. Une copie lui est transmise sur demande adressée à contact.clairdossier@icloud.com, dans un délai de 30 jours, puis les données sont supprimées ou anonymisées selon les modalités prévues à la politique de confidentialité.",
        },
      ],
    },
    {
      id: "sla",
      title: "Article 5 — Niveau de service",
      blocks: [
        {
          type: "p",
          text: "ClairDossier met en œuvre les moyens raisonnables pour assurer la disponibilité et le bon fonctionnement du Service. Des opérations de maintenance peuvent occasionner des interruptions temporaires ; ClairDossier s'efforce de les annoncer à l'avance et d'en limiter la durée. Le Service est fourni sans garantie de disponibilité chiffrée.",
        },
      ],
    },
    // Information datée, ajoutée AVANT l'article 6 : elle décrit l'état du Service, sans modifier le contrat.
    // Le texte de l'article 6 est figé (tests/coupure-ia-textes.test.ts) ; projet de révision : docs/juridique/.
    {
      id: "information-analyse",
      title: "Information du 30 décembre 2026 sur l'analyse automatique",
      blocks: [
        {
          type: "p",
          text: "Depuis le 30 décembre 2026, aucune pièce n'est transmise à Anthropic ni à une autre intelligence artificielle externe. Dans l'offre hébergée, aucune nouvelle analyse automatique n'est lancée et aucune acceptation n'est demandée ; les dossiers, les pièces et les documents de travail déjà produits restent accessibles. L'analyse par un moteur local n'est proposée que pour une installation sur les serveurs du Client, au cas par cas.",
        },
        {
          type: "p",
          text: "Cette information décrit le fonctionnement actuel du Service. Elle ne modifie pas les présentes CGV : l'article 6 est reproduit ci-dessous dans son texte antérieur, dont la révision est en préparation.",
        },
      ],
    },
    {
      id: "ia",
      title: "Article 6 — Traitement des dossiers",
      blocks: [
        {
          type: "p",
          text: "Le Service organise les dossiers à partir des informations et des pièces renseignées par le Client. Sous réserve d'une acceptation expresse, donnée une seule fois pour l'ensemble du compte, ClairDossier procède à une lecture et à une analyse automatiques des pièces déposées après cette acceptation, afin de produire des documents de travail : résumé, tableau de bord, chronologie, dates, échéances et projets de relances. Les pièces déposées avant l'acceptation ne sont analysées qu'à la demande du Client, dossier par dossier. Sans acceptation, aucune pièce n'est lue. Le Client peut désactiver l'analyse à tout moment depuis son espace « Mon compte » : aucune nouvelle pièce n'est alors analysée et les documents déjà produits restent disponibles jusqu'à la suppression du dossier.",
        },
        {
          type: "p",
          text: "Ces documents sont générés par un système d'intelligence artificielle et signalés comme tels. Ils sont mis à disposition automatiquement, sans relecture humaine préalable par ClairDossier. Ils mentionnent les pièces sur lesquelles ils reposent, signalent les informations incertaines ou manquantes et doivent être vérifiés par le Client. Ils ne constituent ni un conseil juridique, ni un acte juridique, ni une garantie d'exhaustivité. Les projets de relances restent des brouillons. L'analyse est réalisée par le sous-traitant Anthropic, mentionné dans la politique de confidentialité, dans la limite du volume inclus dans l'offre souscrite.",
        },
        {
          type: "p",
          text: "La validation d'un dossier l'enregistre dans le compte du Client : le Service n'envoie pas le dossier à des tiers, ni par e-mail ni par WhatsApp. Toute transmission à un tiers est effectuée par le Client lui-même, à son initiative. ClairDossier ne saurait être tenue responsable de l'usage fait des dossiers une fois transmis par le Client à un tiers.",
        },
      ],
    },
    {
      id: "donnees",
      title: "Article 7 — Données personnelles",
      blocks: [
        {
          type: "p",
          text: "Le traitement des données personnelles est régi par la politique de confidentialité accessible sur le site. Un accord de traitement des données (Data Processing Agreement) est disponible sur simple demande à contact.clairdossier@icloud.com pour les clients professionnels.",
        },
      ],
    },
    {
      id: "responsabilite-cgv",
      title: "Article 8 — Limitation de responsabilité",
      blocks: [
        {
          type: "p",
          text: "La responsabilité de ClairDossier ne peut être engagée qu'en cas de manquement à ses obligations contractuelles. Elle est expressément limitée aux dommages directs et plafonnée au montant des sommes effectivement versées par le Client au titre des douze derniers mois.",
        },
        {
          type: "p",
          text: "ClairDossier ne saurait être tenue responsable des décisions prises par le Client, ni de l'usage fait des dossiers structurés via le Service après leur transmission par le Client à un tiers.",
        },
      ],
    },
    {
      id: "droit",
      title: "Article 9 — Droit applicable et juridiction",
      blocks: [
        {
          type: "p",
          text: "Les présentes CGV sont régies par le droit français. En cas de litige relatif à leur interprétation ou à leur exécution, et à défaut de résolution amiable, la juridiction compétente est déterminée selon les règles de droit commun. Entre commerçants, compétence est attribuée aux juridictions du ressort du siège de l'Éditeur, à Marseille.",
        },
      ],
    },
  ],
};

const politiqueConfidentialite: LegalPage = {
  slug: "politique-confidentialite",
  title: "Politique de confidentialité",
  metaDescription:
    "Politique de confidentialité ClairDossier — données collectées, finalités, base légale, durées de conservation, vos droits RGPD.",
  lastUpdate: "2026-12-30",
  intro:
    "ClairDossier traite des données personnelles dans le strict respect du Règlement général sur la protection des données (RGPD) et de la loi française Informatique et Libertés. Cette politique décrit les données collectées, leurs finalités, et les droits dont vous disposez.",
  sections: [
    {
      id: "information-analyse",
      title: "Information du 30 décembre 2026 sur l'analyse automatique",
      blocks: [
        {
          type: "p",
          text: "Depuis le 30 décembre 2026, aucune pièce n'est transmise à Anthropic ni à une autre intelligence artificielle externe. Dans l'offre hébergée, aucune nouvelle analyse automatique n'est lancée et aucun accord n'est demandé pour cela ; vos dossiers, vos pièces et les documents de travail déjà produits restent accessibles. Dans une installation sur les serveurs du client, proposée au cas par cas, l'analyse est faite par un moteur local, sur ces serveurs.",
        },
        {
          type: "p",
          text: "Avant cette date, les comptes qui l'avaient accepté ont pu faire analyser des pièces par Anthropic, aux États-Unis. La trace de ces acceptations est conservée comme preuve. Les passages ci-dessous qui mentionnent Anthropic ou l'acceptation de l'analyse décrivent ces traitements passés ; ils sont conservés pour votre information.",
        },
      ],
    },
    {
      id: "responsable",
      title: "Responsable du traitement",
      blocks: [
        {
          type: "p",
          text: "Le responsable du traitement des données personnelles collectées sur clair-dossier.com est Roman Gomes, entrepreneur individuel, SIREN 105 490 734, dont le siège est situé Château-Gombert, 13013 Marseille. Pour toute question relative à la protection de vos données : contact.clairdossier@icloud.com.",
        },
      ],
    },
    {
      id: "donnees-collectees",
      title: "Données collectées",
      blocks: [
        {
          type: "p",
          text: "Nous collectons les catégories de données suivantes :",
        },
        {
          type: "list",
          items: [
            "Données de compte : nom, prénom, adresse électronique, numéro de téléphone (facultatif), type d'activité, structure professionnelle éventuelle, mot de passe (conservé sous forme hachée par le prestataire d'authentification, jamais en clair).",
            "Données de dossier : informations renseignées par vous dans le cadre de la constitution d'un dossier juridique (typologie, contexte, dates, pièces jointes) et, si vous avez accepté l'analyse automatique, les documents de travail produits à partir de vos pièces (résumé, chronologie, dates, échéances, projets de relances).",
            "Données de paiement : traitées par notre prestataire Stripe (les coordonnées bancaires ne transitent jamais par nos serveurs).",
            "Échanges avec l'assistant et préférences de travail que vous lui indiquez ; rappels, bilans et alertes que vous programmez, et les notifications qui en résultent. Ils sont conservés avec le dossier ou le compte et supprimés avec lui.",
            "Données techniques : adresse IP, type de navigateur, journaux de connexion, conservés à des fins de sécurité.",
            "Mesure d'audience sans cookie (Plausible Analytics) : pages publiques consultées, provenance (site référent, paramètres de campagne UTM), type d'appareil, navigateur et pays, sous forme de statistiques agrégées et anonymes ; ni cookie, ni identifiant persistant, ni adresse IP conservée. Les espaces privés (compte, dossiers, administration) sont exclus de la mesure. Le lien court de campagne clair-dossier.com/v alimente en outre un compteur de clics journalier agrégé, sans aucune donnée personnelle en base.",
          ],
        },
      ],
    },
    {
      id: "finalites",
      title: "Finalités du traitement",
      blocks: [
        {
          type: "p",
          text: "Depuis le 30 décembre 2026, la finalité « lire et analyser automatiquement les pièces » n'est plus mise en œuvre dans l'offre hébergée, assistant compris. Les autres finalités sont inchangées.",
        },
        {
          type: "list",
          items: [
            "Fournir le Service ClairDossier (gestion du compte, création et suivi des dossiers, dépôt des pièces).",
            "Assurer la facturation et la gestion du contrat.",
            "Mettre vos pièces à votre disposition (consultation, téléchargement), afin que vous puissiez transmettre vous-même votre dossier au destinataire de votre choix.",
            "Informer l'équipe ClairDossier d'une nouvelle inscription ou d'un nouveau dossier, par une notification interne qui ne contient ni pièce ni contenu de dossier.",
            "Si vous l'avez acceptée : lire et analyser automatiquement les pièces déposées pour produire vos documents de travail, et répondre à vos questions sur vos dossiers (assistant). Sans acceptation, aucune pièce n'est lue ; vous pouvez désactiver l'analyse à tout moment dans « Mon compte ».",
            "Exécuter les rappels, bilans et alertes d'échéance que vous avez programmés : ils sont établis par nos serveurs à partir des échéances de vos dossiers et peuvent être suspendus à tout moment.",
            "Répondre aux demandes de contact et d'assistance.",
            "Garantir la sécurité du service et prévenir les fraudes.",
          ],
        },
      ],
    },
    {
      id: "base-legale",
      title: "Base légale",
      blocks: [
        {
          type: "p",
          text: "Le traitement repose principalement sur l'exécution du contrat conclu avec vous (article 6.1.b du RGPD). Pour les finalités liées à la sécurité et à la prévention des fraudes, nous nous fondons sur notre intérêt légitime (article 6.1.f). Le traitement des données issues du formulaire de contact repose sur votre consentement explicite (article 6.1.a).",
        },
      ],
    },
    {
      id: "destinataires",
      title: "Destinataires des données",
      blocks: [
        {
          type: "p",
          text: "Depuis le 30 décembre 2026, Anthropic ne reçoit plus aucune donnée. Sa mention ci-dessous concerne les transmissions antérieures et les engagements de conservation annoncés à ce moment-là.",
        },
        {
          type: "p",
          text: "Vos données sont accessibles aux équipes ClairDossier strictement habilitées dans le cadre de leurs missions. Sont également destinataires, pour les seules opérations nécessaires :",
        },
        {
          type: "list",
          items: [
            "Supabase, sous-traitant technique : base de données, authentification, stockage des pièces et fonctions serveur (hébergement dans l'Union européenne, à Francfort).",
            "Stripe Payments Europe Ltd. (gestion des paiements) — Irlande.",
            "Resend, pour l'envoi des e-mails : confirmation de compte, avis qu'un document de travail est disponible (sans contenu de dossier), notifications internes à l'équipe.",
            "Anthropic, sous-traitant d'intelligence artificielle, uniquement si vous avez accepté l'analyse automatique : contenu des pièces analysées et extraits utiles à vos questions. Traitement aux États-Unis.",
            "Vercel, pour l'hébergement et la diffusion du site public : journaux techniques de connexion, dont l'adresse IP.",
            "Plausible Insights OÜ (Estonie, Union européenne), pour la mesure d'audience sans cookie du site public.",
            "WhatsApp (Meta), uniquement si vous choisissez de contacter l'équipe par ce canal.",
            "Les destinataires auxquels vous choisissez de transmettre vous-même vos pièces, en dehors du Service.",
          ],
        },
        {
          type: "p",
          text: "Resend et Vercel sont des sociétés établies aux États-Unis. Pour Vercel, le transfert est encadré par les clauses contractuelles types de la Commission européenne (décision 2021/914), intégrées à son accord de traitement des données (https://vercel.com/legal/dpa) ; pour Resend, l'encadrement est en cours de confirmation et sera précisé ici. Pour Anthropic, le transfert vers les États-Unis est encadré par les clauses contractuelles types de la Commission européenne, intégrées à l'accord de traitement des données d'Anthropic ; d'après ses engagements publics, Anthropic n'utilise pas ces données pour entraîner ses modèles et les supprime sous 30 jours, sauf exceptions prévues par ses conditions (obligations légales, lutte contre les abus). Les pièces peuvent mentionner des tiers : il vous appartient de ne déposer que les documents que vous êtes en droit de nous confier. La liste détaillée des sous-traitants (finalité, données, localisation, conservation) est publiée sur la page Sécurité du site.",
        },
        {
          type: "p",
          text: "Aucune donnée n'est cédée à des tiers à des fins commerciales.",
        },
      ],
    },
    {
      id: "conservation",
      title: "Durée de conservation",
      blocks: [
        {
          type: "p",
          text: "Depuis le 30 décembre 2026, aucune nouvelle analyse n'est produite dans l'offre hébergée. Les durées ci-dessous restent applicables aux documents déjà produits.",
        },
        {
          type: "list",
          items: [
            "Données de compte : pendant toute la durée du contrat, puis 12 mois après résiliation.",
            "Données de dossier : pendant la durée du contrat ; à la résiliation, une copie peut vous être transmise sur demande dans un délai de 30 jours, puis les données sont anonymisées ou supprimées.",
            "Analyses et documents de travail produits automatiquement : conservés avec le dossier et supprimés avec lui ; journaux techniques de l'analyse, sans contenu : 90 jours.",
            "Données de facturation : conservées 10 ans à des fins légales (Code de commerce, article L. 123-22).",
            "Journaux de connexion : 12 mois (loi pour la confiance dans l'économie numérique).",
          ],
        },
      ],
    },
    {
      id: "vos-droits",
      title: "Vos droits",
      blocks: [
        {
          type: "p",
          text: "Depuis le 30 décembre 2026, il n'y a plus d'analyse automatique à désactiver dans l'offre hébergée. Vos autres droits, y compris l'effacement des documents déjà produits, s'exercent comme indiqué ci-dessous.",
        },
        {
          type: "p",
          text: "Vous disposez des droits suivants sur vos données, exerçables sur demande :",
        },
        {
          type: "list",
          items: [
            "Droit d'accès et de rectification.",
            "Droit à l'effacement (« droit à l'oubli »).",
            "Droit à la portabilité de vos données (copie transmise sur demande).",
            "Droit d'opposition au traitement.",
            "Droit de limitation du traitement.",
            "Droit de retirer votre consentement, notamment en désactivant l'analyse automatique dans « Mon compte ».",
          ],
        },
        {
          type: "p",
          text: "Pour exercer ces droits, contactez-nous à contact.clairdossier@icloud.com en précisant votre demande. Une réponse vous est apportée sous 30 jours maximum. Si la réponse ne vous satisfait pas, vous pouvez introduire une réclamation auprès de la CNIL (www.cnil.fr).",
        },
      ],
    },
    {
      id: "securite",
      title: "Sécurité",
      blocks: [
        {
          type: "p",
          text: "Précision du 30 décembre 2026 : dans l'offre hébergée, l'application ne montre par défaut à l'équipe ClairDossier ni le titre, ni les réponses, ni les pièces d'un dossier, mais un suivi sans contenu (numéro, statut, dates, nombre de pièces). Pour l'assistance, une personne nommée ne consulte un dossier qu'avec l'accord du client, pour un motif, des dossiers et une durée limités ; cet accord peut être retiré à tout moment. Un journal des accès, propre à chaque client, conserve le nom de la personne, l'action, la date et la référence du dossier ou de la pièce, jamais son contenu. ClairDossier administre toutefois la base de données et le stockage chez son hébergeur : une intervention technique exceptionnelle reste possible hors de l'application et ne figurerait pas dans ce journal. Détail sur la page Sécurité du site, rubrique « Assistance ».",
        },
        {
          type: "p",
          text: "Vos données sont protégées par un chiffrement en transit (HTTPS) et au repos assuré par notre hébergeur. Les pièces sont conservées dans un espace de stockage privé, accessible uniquement par authentification. Les données sont isolées par utilisateur : chaque client n'accède qu'aux siennes. L'accès aux données côté support est strictement limité à un administrateur habilité.",
        },
      ],
    },
  ],
};

const cookies: LegalPage = {
  slug: "cookies",
  title: "Cookies",
  metaDescription:
    "Politique cookies ClairDossier : uniquement le stockage strictement nécessaire au service, aucun cookie marketing ou publicitaire, audience mesurée sans cookie.",
  lastUpdate: "2026-11-04",
  intro:
    "Le site clair-dossier.com utilise un nombre minimal de cookies, strictement nécessaires au fonctionnement du service. Aucun cookie marketing, publicitaire ou de mesure d'audience n'est déposé ; la mesure d'audience du site public fonctionne sans cookie.",
  sections: [
    {
      id: "cest-quoi",
      title: "Qu'est-ce qu'un cookie ?",
      blocks: [
        {
          type: "p",
          text: "Un cookie est un petit fichier déposé sur votre terminal (ordinateur, tablette, smartphone) lorsque vous consultez un site web. Il permet au site de mémoriser certaines informations sur votre visite (préférences d'affichage, état de connexion, panier, etc.).",
        },
      ],
    },
    {
      id: "cookies-utilises",
      title: "Cookies utilisés par ClairDossier",
      blocks: [
        {
          type: "p",
          text: "En l'état actuel du site, aucun cookie n'est déposé par nos soins : les informations strictement nécessaires au fonctionnement sont conservées dans le stockage local de votre navigateur (localStorage), exempté de consentement préalable au sens de l'article 82 de la loi Informatique et Libertés et de la délibération CNIL n° 2020-091 lorsqu'il est strictement nécessaire :",
        },
        {
          type: "list",
          items: [
            "clairdossier-auth (stockage local du navigateur) — maintient votre session authentifiée. Conservé jusqu'à déconnexion ou expiration de la session.",
            "Brouillon de formulaire de création de dossier (stockage local) — évite de perdre votre saisie en cas de rechargement ; supprimé après envoi.",
          ],
        },
      ],
    },
    {
      id: "cookies-tiers",
      title: "Cookies tiers",
      blocks: [
        {
          type: "p",
          text: "Aucun cookie tiers n'est déposé par défaut. Si vous utilisez le portail de paiement Stripe, ce dernier peut déposer ses propres cookies de sécurité dans le cadre strict du traitement de votre paiement (politique Stripe : stripe.com/cookies-policy).",
        },
        {
          type: "p",
          text: "Mesure d'audience : nous utilisons Plausible Analytics (Plausible Insights OÜ, Union européenne), qui ne dépose aucun cookie, ne lit aucun identifiant sur votre terminal, ne conserve pas votre adresse IP et ne suit pas votre navigation d'un site à l'autre. Il produit uniquement des statistiques agrégées et anonymes, pour notre seul compte (pages publiques vues, provenance, campagnes, appareils, pays) ; les espaces privés (compte, dossiers, administration) sont exclus. Conformément aux recommandations de la CNIL sur les outils de mesure d'audience exemptés de consentement, aucune bannière n'est donc affichée. Vous pouvez vous y opposer en bloquant le domaine plausible.io dans votre navigateur ou votre bloqueur de contenu, sans aucune conséquence sur le service.",
        },
      ],
    },
    {
      id: "gestion",
      title: "Gérer vos cookies",
      blocks: [
        {
          type: "p",
          text: "Vous pouvez configurer votre navigateur pour refuser tout ou partie des cookies. Cette configuration ne nous est pas signalée et peut affecter le fonctionnement du service (notamment la connexion à votre espace).",
        },
        {
          type: "list",
          items: [
            "Chrome : Paramètres → Confidentialité et sécurité → Cookies.",
            "Firefox : Paramètres → Vie privée et sécurité → Cookies et données de sites.",
            "Safari : Préférences → Confidentialité → Gérer les données de sites web.",
            "Edge : Paramètres → Cookies et autorisations de sites.",
          ],
        },
      ],
    },
  ],
};

export const legalPages: Record<string, LegalPage> = {
  "mentions-legales": mentionsLegales,
  cgv,
  "politique-confidentialite": politiqueConfidentialite,
  cookies,
};
