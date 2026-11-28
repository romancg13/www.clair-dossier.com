export type FaqEntry = {
  id: string;
  question: string;
  answer: string;
};

export const homeFaq: FaqEntry[] = [
  {
    id: "qui-valide",
    question: "Qui prépare les dossiers sur ClairDossier ?",
    answer:
      "C'est vous. ClairDossier vous guide pour constituer votre dossier en 5 étapes (profil, nature, informations, dépôt des pièces, récapitulatif) et le garder organisé. L'outil structure et conserve votre dossier dans un espace privé ; vous restez seul maître de son contenu et de ce que vous en faites.",
  },
  {
    id: "donnees-securisees",
    question: "Mes données sont-elles vraiment sécurisées ?",
    answer:
      "Vos échanges passent en HTTPS (chiffrement en transit) et vos données sont chiffrées au repos côté hébergeur. Vos pièces sont déposées dans un stockage privé, accessible uniquement après authentification, via des liens temporaires. Chaque compte est isolé des autres, et nos sous-traitants techniques sont nommés sur la page Sécurité.",
  },
  {
    id: "obligation-avocat",
    question: "Suis-je obligé de passer par un tiers via ClairDossier ?",
    answer:
      "Non. ClairDossier vous sert à constituer et organiser votre dossier, enregistré dans votre compte. Vous le transmettez ensuite vous-même, quand vous le décidez, au destinataire de votre choix. Rien n'est envoyé sans votre action explicite, et vous n'êtes obligé de passer par aucun intermédiaire imposé.",
  },
  {
    id: "compatible-cabinet",
    question: "Comment je récupère ou partage mes dossiers ?",
    answer:
      "Depuis la liste de vos dossiers, ouvrez la page détail « Suivi du dossier » : vous y consultez les 4 états du suivi, téléchargez chaque pièce et voyez les échéances. Quand vous le souhaitez, vous téléchargez vos pièces et transmettez le dossier vous-même au destinataire de votre choix — rien ne part automatiquement.",
  },
  {
    id: "refus-avocat",
    question: "Comment je suis l'avancement de mon dossier ?",
    answer:
      "La page détail « Suivi du dossier » affiche 4 états cliquables : dossier créé, traitement en cours, documents disponibles, dossier clôturé. Vous y voyez où en est votre dossier, les pièces déjà déposées (téléchargeables) et les échéances à venir. Si une pièce manque, vous complétez le dossier directement depuis l'app, puis vous le transmettez quand il est prêt.",
  },
  {
    id: "tarification-cabinet",
    question: "La facturation est par utilisateur ou par dossier ?",
    answer:
      "Par formule, selon le nombre de dossiers. Les formules Essentiel à Business PME 50 incluent un nombre défini de dossiers ; les plans Pro et Premium passent en dossiers illimités. Chaque abonnement correspond aujourd'hui à un compte utilisateur. Vous montez en gamme quand votre volume augmente — jamais pénalisé à l'usage.",
  },
  {
    id: "export-possible",
    question: "Puis-je récupérer mes pièces et mon dossier ?",
    answer:
      "Oui. Depuis la page détail du dossier, chaque pièce déposée est téléchargeable. Vous pouvez ainsi transmettre le dossier au destinataire de votre choix, au moment où vous le décidez. Pour une copie complète de vos données personnelles, une demande d'export RGPD est possible via le contact (traitement sous 30 jours).",
  },
  {
    id: "rgpd-donnees",
    question: "Conformité RGPD : comment exercer mes droits sur mes données ?",
    answer:
      "Vos données sont chiffrées au repos chez notre hébergeur, et chaque compte est isolé des autres. Vous gardez vos droits d'accès, d'export et de suppression : il suffit d'en faire la demande via le contact. Une demande est traitée dans un délai raisonnable, sous 30 jours.",
  },
];
