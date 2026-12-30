import { SRC } from './sources';
import type { BlogPostInput } from './types';

export const preparerRendezVousAvocat: BlogPostInput = {
  slug: 'preparer-rendez-vous-avocat',
  title: "Préparer son rendez-vous avocat : la checklist en 8 étapes",
  metaTitle: "Préparer son rendez-vous avocat : les documents",
  metaDescription:
    "Quels documents apporter à un premier rendez-vous avec un avocat, comment les classer et quoi demander : la liste des pièces et la méthode en 8 étapes.",
  summary:
    "Une consultation chez un avocat a un coût. La passer à reconstruire votre chronologie ou à chercher une facture, c'est du temps perdu. Voici les huit étapes qui transforment un premier rendez-vous brouillon en consultation efficace.",
  author: 'redaction',
  date: '2026-05-20',
  updated: '2026-12-29',
  revisionNote:
    "Ajout d'une réponse courte, de la liste des documents à apporter et des aides possibles pour payer la consultation ; honoraires et preuve des échanges oraux précisés, avec leurs sources officielles.",
  reviewBy: '2027-09-18',
  category: 'Méthode',
  tags: ['rendez-vous', 'méthode', 'consultation', 'préparation'],
  heroImageQuery: 'lawyer desk notes',
  illustration: 'checklist',
  content: [
    {
      type: 'p',
      text:
        "Pour préparer un rendez-vous avec un avocat, apportez une pièce d'identité, les documents liés à l'affaire classés par date, une chronologie d'une page et trois questions écrites. Prévoyez des copies et gardez vos originaux. La liste et les huit étapes ci-dessous vous guident.",
    },
    {
      type: 'p',
      text:
        "Le premier rendez-vous avec un avocat est un moment précieux : il fixe souvent la stratégie de votre dossier. L'avocat fixe librement ses honoraires, en accord avec vous : demandez le prix de la consultation à la prise de rendez-vous. Si vous arrivez avec des pièces en désordre, une partie de l'entretien servira à reconstituer ce que vous auriez pu apporter clé en main.",
    },
    {
      type: 'p',
      text:
        "Cette préparation n'est pas une perte de temps : c'est un investissement. Un peu de travail la veille libère l'entretien pour l'essentiel. Voici les huit étapes que nous recommandons avant un premier rendez-vous.",
    },
    { type: 'h2', text: 'Quels documents apporter ?' },
    {
      type: 'p',
      text:
        "Cette liste couvre les cas les plus courants. Elle ne remplace pas les consignes du cabinet : demandez, à la prise de rendez-vous, s'il faut d'autres pièces et s'il souhaite les recevoir à l'avance.",
    },
    {
      type: 'list',
      items: [
        "Votre pièce d'identité ; pour une entreprise, un extrait Kbis ou un justificatif d'immatriculation.",
        "Le document de départ : contrat, bail, devis signé, règlement ou décision contestée.",
        "Les échanges : courriers, e-mails enregistrés en PDF, messages, avec leur date.",
        "Les preuves de paiement ou d'impayé : factures, relevés, avis de virement.",
        "Tout acte ou courrier officiel reçu, avec son enveloppe ou sa date de réception.",
        "Vos contrats d'assurance (habitation, auto, professionnelle), pour vérifier une garantie de protection juridique.",
        "La chronologie des faits et vos trois questions, sur une page chacune.",
      ],
    },
    {
      type: 'links',
      items: [
        { to: '/blog/organiser-un-dossier/', label: 'Modèle de tableau de suivi', text: 'pour lister vos pièces, vos dates et ce qui manque avant le rendez-vous.' },
      ],
    },
    { type: 'h2', text: 'Les huit étapes' },
    {
      type: 'h3',
      text: '1. Réunir les pièces dans un dossier physique ou un PDF unique',
    },
    {
      type: 'p',
      text:
        "Contrats, courriers reçus, factures, mails, attestations. Tout ce que vous avez en lien avec l'affaire. Pas la peine de trier à ce stade — la quantité brute permet à l'avocat de juger ce qui manque. Si vous avez tout sous format papier, scannez ou photographiez chaque pièce et regroupez le tout. Si tout est numérique, classez les fichiers dans un dossier nommé.",
    },
    {
      type: 'h3',
      text: '2. Établir une chronologie des faits',
    },
    {
      type: 'p',
      text:
        "Sur une feuille A4, tracez une ligne. Aux extrémités, les deux dates limites de votre affaire (par exemple : date du contrat, date de la rupture). Sur cette ligne, placez les évènements dans l'ordre. Une ligne par évènement : date, nature, conséquence éventuelle. Cette chronologie est probablement le document le plus utile que vous puissiez préparer.",
    },
    {
      type: 'quote',
      text:
        "Une chronologie claire permet de consacrer l'entretien à la stratégie plutôt qu'à la reconstitution des faits.",
    },
    {
      type: 'h3',
      text: '3. Lister les évènements oraux non documentés',
    },
    {
      type: 'p',
      text:
        "L'appel téléphonique du chef RH en mars. La conversation dans le bureau du voisin en juillet. Ces évènements oraux comptent : un SMS, un e-mail ou l'attestation d'une personne présente peut parfois les confirmer, et ils éclairent le contexte. Datez-les aussi précisément que possible (semaine, mois) et notez qui était présent.",
    },
    {
      type: 'h3',
      text: '4. Identifier la partie adverse et ses obligations',
    },
    {
      type: 'p',
      text:
        "Qui est en face ? Une personne physique, une société, une administration ? Quel est son rôle ? Si vous avez une copie du contrat, du bail, du règlement intérieur, regardez quelles sont les obligations spécifiques qui peuvent avoir été violées. Vous n'avez pas besoin d'avoir l'analyse juridique : l'avocat la fera. Vous avez besoin de pouvoir indiquer le document qui contient les obligations.",
    },
    {
      type: 'h3',
      text: "5. Quantifier l'enjeu financier",
    },
    {
      type: 'p',
      text:
        "Quelle somme est en jeu ? Indemnité contestée, loyer impayé, préjudice à chiffrer ? Même une fourchette grossière aide l'avocat à proposer une stratégie proportionnée. Bon à savoir : pour une demande en paiement n'excédant pas 5 000 euros, une tentative de résolution amiable (conciliation, médiation ou procédure participative) est en principe exigée avant de saisir le tribunal judiciaire, sauf exceptions (article 750-1 du code de procédure civile).",
    },
    {
      type: 'h3',
      text: '6. Préparer trois questions claires',
    },
    {
      type: 'p',
      text:
        "Pas dix, pas vingt. Trois. Les trois questions auxquelles vous voulez absolument une réponse à la fin de l'entretien. Exemples : quelles sont mes options ? Combien cela peut-il coûter en honoraires ? Quels délais faut-il prévoir ? Notez-les sur la dernière page de votre dossier. À la fin de la consultation, vérifiez que les trois ont été traitées.",
    },
    {
      type: 'h3',
      text: '7. Définir un objectif réaliste',
    },
    {
      type: 'p',
      text:
        "Souhaitez-vous une réparation financière, une reconnaissance, faire cesser un comportement, ou simplement comprendre vos droits avant d'agir ? Ces objectifs orientent la stratégie. Un client qui veut avant tout tourner la page ne fera pas les mêmes choix qu'un client qui veut une décision de justice. L'avocat adapte sa proposition.",
    },
    {
      type: 'h3',
      text: '8. Apporter le dossier complet, en double exemplaire',
    },
    {
      type: 'p',
      text:
        "Un exemplaire que vous gardez, un que vous laissez à l'avocat. Si tout est numérique, demandez-lui par quel canal il préfère recevoir les pièces, et faites un envoi unique et organisé plutôt qu'une série de messages épars. Munissez-vous aussi d'une pièce d'identité : elle peut vous être demandée.",
    },
    { type: 'h2', text: 'Consultation payante, assurance, aides : que vérifier ?' },
    {
      type: 'p',
      text:
        "Trois pistes à vérifier avant le rendez-vous. Votre contrat d'assurance peut comporter une garantie de protection juridique : consultez ses conditions et ses plafonds. L'aide juridictionnelle peut couvrir tout ou partie des frais de justice, selon vos ressources et votre patrimoine, si une assurance ne les prend pas déjà en charge ; ses plafonds peuvent changer d'une année à l'autre, consultez les montants en vigueur. Enfin, une première consultation gratuite est possible, par exemple dans un point-justice ou lors d'une permanence organisée par un barreau ; la suite est payante, sauf prise en charge par une aide ou une assurance.",
    },
    {
      type: 'p',
      text:
        "Si l'avocat vous accompagne ensuite, une convention d'honoraires précise le montant ou le mode de calcul de ses honoraires et les frais envisagés. Elle est obligatoire, sauf urgence, force majeure ou aide juridictionnelle totale. Les fiches officielles sont citées en bas de page.",
    },
    {
      type: 'callout',
      text:
        "Une consultation préparée laisse plus de temps pour parler stratégie, suites possibles et honoraires.",
      tone: 'gold',
    },
  ],
  takeaways: [
    "Une consultation se prépare : pièces réunies, chronologie, trois questions.",
    "La chronologie des faits est le document le plus utile que vous puissiez apporter — même tracée à la main.",
    "Notez vos 3 questions critiques avant le rendez-vous, vérifiez qu'elles ont été traitées à la fin.",
    "L'enjeu financier guide la stratégie ; une fourchette suffit, pas besoin d'un chiffre précis.",
  ],
  faq: [
    {
      q: "Combien dure un premier rendez-vous chez un avocat ?",
      a: "Cela varie selon l'avocat et la complexité du dossier. Demandez la durée prévue à la prise de rendez-vous, et préparez-vous à exposer votre situation en quelques minutes.",
    },
    {
      q: "Faut-il payer le premier rendez-vous ?",
      a: "Cela dépend de l'avocat, qui fixe librement ses honoraires en accord avec vous : demandez le prix à la prise de rendez-vous. Une première consultation gratuite est aussi possible, notamment dans un point-justice ou lors d'une permanence organisée par un barreau.",
    },
    {
      q: "Faut-il apporter les originaux ou des copies ?",
      a: "Apportez des copies à laisser au cabinet et gardez vos originaux chez vous, ou présentez-les seulement si l'avocat veut les voir. Notez dans votre tableau de suivi où se trouve chaque original.",
    },
    {
      q: "Que faire si je n'ai pas tous les documents ?",
      a: "Venez avec ce que vous avez. L'avocat vous indiquera quels documents complémentaires obtenir et comment. Mieux vaut un rendez-vous avec un dossier incomplet bien organisé qu'un dossier complet en désordre.",
    },
  ],
  howTo: {
    name: 'Préparer un rendez-vous avocat',
    description:
      "Méthode en 8 étapes pour arriver chez un avocat avec un dossier structuré et tirer le meilleur parti de la consultation.",
    steps: [
      { name: 'Réunir les pièces', text: 'Regrouper contrats, courriers, factures, mails et attestations dans un dossier physique ou un PDF unique.' },
      { name: 'Établir une chronologie', text: "Sur une feuille A4, tracer la ligne du temps entre les deux dates limites et placer chaque évènement avec date, nature et conséquence." },
      { name: 'Lister les évènements oraux', text: 'Noter les conversations et appels non documentés avec date approximative et personnes présentes.' },
      { name: 'Identifier la partie adverse', text: 'Préciser qui est en face (personne, société, administration) et localiser les documents qui contiennent ses obligations.' },
      { name: "Quantifier l'enjeu financier", text: 'Indiquer une fourchette du montant en jeu pour orienter la stratégie et la proportionnalité des frais.' },
      { name: 'Préparer trois questions', text: 'Sélectionner les trois questions critiques auxquelles vous voulez une réponse à la fin de la consultation.' },
      { name: 'Définir un objectif réaliste', text: 'Décider si vous cherchez une réparation financière, une reconnaissance, un arrêt du comportement ou une simple clarification.' },
      { name: 'Apporter le dossier complet', text: "Préparer deux exemplaires (un pour l'avocat, un pour vous), ou un envoi numérique unique et organisé, par le canal indiqué par l'avocat." },
    ],
  },
  sources: [SRC.spConciliateur, SRC.spPreuve, SRC.honorairesAvocat, SRC.aideJuridictionnelle, SRC.avocatGratuit],
  relatedSlugs: ['organiser-un-dossier', 'chronologie-prud-homale', 'mise-en-demeure'],
};
