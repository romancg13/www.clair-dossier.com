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
      "Vous. ClairDossier vous guide en 5 étapes (profil, nature, informations, pièces, récapitulatif) et garde votre dossier dans un espace privé. Vous restez maître de son contenu.",
  },
  {
    id: "donnees-securisees",
    question: "Mes données sont-elles vraiment sécurisées ?",
    answer:
      "Les échanges sont chiffrés (HTTPS) et les données chiffrées au repos chez l'hébergeur. Vos pièces sont dans un stockage privé, ouvertes par des liens temporaires après connexion. Chaque compte est isolé. Nos sous-traitants sont nommés sur la page Sécurité.",
  },
  {
    id: "obligation-avocat",
    question: "Dois-je passer par un intermédiaire ?",
    answer:
      "Non. Vous transmettez vous-même votre dossier, à qui vous voulez, quand vous le décidez. Rien n'est envoyé sans votre action.",
  },
  {
    id: "compatible-cabinet",
    question: "Comment je récupère ou partage mes dossiers ?",
    answer:
      "Ouvrez la page du dossier et téléchargez vos pièces. Vous les transmettez ensuite vous-même au destinataire de votre choix. Rien ne part automatiquement.",
  },
  {
    id: "refus-avocat",
    question: "Comment je suis l'avancement de mon dossier ?",
    answer:
      "La page du dossier affiche une ligne d'état, une barre d'avancement et la prochaine action à mener. Vous y retrouvez vos pièces et vos échéances. Une pièce manque ? Ajoutez-la depuis cette page.",
  },
  {
    id: "analyse-automatique",
    question: "L'analyse automatique est-elle disponible sur mon compte ?",
    answer:
      "Pas encore sur tous les comptes : elle ouvre progressivement, compte par compte (phase pilote). Il faut un abonnement actif et votre acceptation expresse, désactivable à tout moment dans « Mon compte ». Sans acceptation, aucune pièce n'est lue. L'analyse est confiée au sous-traitant Anthropic (États-Unis), donc hors de l'Union européenne. Les documents sont générés par intelligence artificielle, sans relecture humaine : ils citent leurs sources et restent à vérifier. Ce n'est pas un conseil juridique. Conditions complètes : CGV, article 6.",
  },
  {
    id: "tarification-cabinet",
    question: "La facturation est par utilisateur ou par dossier ?",
    answer:
      "Par formule, selon le nombre de dossiers. De Essentiel à Business PME 50, le nombre de dossiers est défini ; Pro et Premium sont en dossiers illimités. Un abonnement correspond aujourd'hui à un compte utilisateur.",
  },
  {
    id: "export-possible",
    question: "Puis-je récupérer mes pièces et mon dossier ?",
    answer:
      "Oui. Chaque pièce se télécharge depuis la page du dossier. Si l'analyse est activée, les six documents aussi, un par un ou en un seul fichier .zip. Pour une copie complète de vos données personnelles, demandez un export RGPD via le contact (sous 30 jours).",
  },
  {
    id: "rgpd-donnees",
    question: "Conformité RGPD : comment exercer mes droits sur mes données ?",
    answer:
      "Demandez l'accès, l'export ou la suppression de vos données via le contact. Réponse sous 30 jours.",
  },
];
