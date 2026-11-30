// Registre UNIQUE des connecteurs, avec leur ÉTAT RÉEL calculé à partir de ce qui existe (code, configuration du
// build, preuves en base). Règle : aucune connexion n'est affichée « connectée » sans preuve d'un échange réel ;
// un code présent mais sans configuration officielle reste « à configurer ». Pur (tests/connecteurs.test.ts).
// Plans : A = API officielle (OAuth), B = connecteur ouvert audité, C = import / export / transfert d'e-mails /
// brouillons. Détail : docs/max/CONNECTEURS.md.

export type EtatConnecteur = "connecte" | "disponible" | "a_configurer" | "fichiers" | "sur_etude";
export const LIBELLE_ETAT: Record<EtatConnecteur, string> = {
  connecte: "Connecté",
  disponible: "Disponible",
  a_configurer: "À configurer",
  fichiers: "Par fichiers",
  sur_etude: "Sur étude",
};

/** Ce que le site sait réellement. `null` : inconnu (table absente, lecture refusée) — jamais compté comme une preuve. */
export interface SourcesConnecteurs {
  /** Sous-domaine de réception configuré au build (VITE_INBOUND_EMAIL_DOMAIN) ; vide : non configuré. */
  domaineReception: string;
  /** Connexion des messageries ouverte au build (VITE_MAIL_CONNECT=1). */
  messagerieOuverte: boolean;
  /** Au moins un e-mail réellement reçu par une adresse de dépôt du titulaire (table inbound_emails). */
  receptionReelle: boolean | null;
  /** Boîtes reliées du titulaire (table mail_connections) : « connected » n'existe qu'après une réception réelle. */
  boites: { provider: string; status: string }[] | null;
}

export interface Connecteur {
  id: string;
  nom: string;
  etat: EtatConnecteur;
  /** Ce que le connecteur permet. */
  permet: string;
  plans: { A: string; B: string; C: string };
  /** « Comment l'utiliser » : présent seulement quand un mode utilisable aujourd'hui existe. */
  usage?: string;
  /** D'où vient l'état affiché (vérifiable). */
  preuve: string;
}

const EXPORT = "Exportez depuis le dossier (PDF, Word, Excel, CSV, calendrier ICS — documents du dossier et documents de travail de Max), puis déposez le fichier dans votre espace. Pour importer : téléchargez le fichier depuis votre espace et ajoutez-le au dossier (« Ajouter des pièces »).";
const PAS_D_API = "API officielle (OAuth) : non développée — aucune connexion directe aujourd’hui.";
const OUVERT = "Connecteur ouvert audité : non retenu à ce jour.";

function messagerie(id: string, nom: string, provider: string, s: SourcesConnecteurs): Connecteur {
  const reliee = (s.boites ?? []).some((b) => b.provider === provider && b.status === "connected");
  const etat: EtatConnecteur = reliee ? "connecte" : s.messagerieOuverte ? "disponible" : "a_configurer";
  return {
    id,
    nom,
    etat,
    permet: "Lire en lecture seule les e-mails choisis et en déposer les pièces jointes dans vos dossiers. Aucun envoi, aucune suppression.",
    plans: {
      A: "Autorisation OAuth officielle en lecture seule : code présent (fonctions mail-oauth et mail-sync), en attente de l’application officielle et de son premier essai réel.",
      B: OUVERT,
      C: "Transfert des e-mails utiles à l’adresse de dépôt du dossier, ou dépôt manuel des pièces jointes.",
    },
    usage: reliee || s.messagerieOuverte ? "Reliez votre boîte depuis la rubrique « Messagerie connectée » de cette page ; « Connecté » n’apparaît qu’après un premier e-mail réellement reçu." : s.domaineReception ? "En attendant : transférez vos e-mails à l’adresse de dépôt du dossier (onglet des pièces, « Recevoir des pièces par e-mail »)." : "En attendant : enregistrez les pièces jointes et ajoutez-les au dossier.",
    preuve: reliee ? "Une boîte reliée a reçu un e-mail réel." : s.messagerieOuverte ? "Connexion ouverte sur ce site ; aucune boîte reliée pour l’instant." : "Applications OAuth officielles non configurées sur ce site.",
  };
}

const parFichiers = (id: string, nom: string, permet: string): Connecteur => ({ id, nom, etat: "fichiers", permet, plans: { A: PAS_D_API, B: OUVERT, C: "Import et export de fichiers (disponible)." }, usage: EXPORT, preuve: "Aucun code de connexion directe ; l’export de fichiers est en service." });
const surEtude = (id: string, nom: string, permet: string, c: string): Connecteur => ({ id, nom, etat: "sur_etude", permet, plans: { A: "API officielle : sur étude, sur devis.", B: OUVERT, C: c }, preuve: "Aucun code ; proposé sur étude dans le catalogue des options." });

/** Les connecteurs et leur état réel, dans l'ordre d'affichage. */
export function connecteurs(s: SourcesConnecteurs): Connecteur[] {
  const reception = Boolean(s.domaineReception);
  return [
    {
      id: "reception-email",
      nom: "Réception des pièces par e-mail",
      etat: !reception ? "a_configurer" : s.receptionReelle ? "connecte" : "disponible",
      permet: "Une adresse de dépôt propre à chaque dossier : les pièces jointes des e-mails transférés y arrivent directement.",
      plans: { A: "Réception entrante signée (Resend Inbound) : code présent (fonction email-inbound).", B: "Autre service de réception entrante, ouvert et audité : non retenu.", C: "Dépôt manuel des pièces dans le dossier." },
      usage: reception ? "Dans un dossier, onglet des pièces, « Recevoir des pièces par e-mail » : transférez vos pièces à l’adresse de dépôt affichée." : "En attendant : ajoutez vos pièces au dossier par « Ajouter des pièces ».",
      preuve: !reception ? "Domaine de réception non configuré sur ce site." : s.receptionReelle ? "Au moins un e-mail réellement reçu." : "Domaine configuré ; aucun e-mail reçu pour l’instant.",
    },
    messagerie("gmail", "Gmail / Google Workspace", "gmail", s),
    messagerie("outlook", "Outlook / Microsoft 365", "microsoft", s),
    parFichiers("google-drive", "Google Drive", "Ranger vos documents ClairDossier dans votre Drive, ou en déposer dans un dossier."),
    parFichiers("onedrive", "OneDrive", "Ranger vos documents ClairDossier dans OneDrive, ou en déposer dans un dossier."),
    parFichiers("dropbox", "Dropbox", "Ranger vos documents ClairDossier dans Dropbox, ou en déposer dans un dossier."),
    parFichiers("sharepoint", "SharePoint", "Partager vos documents ClairDossier dans l’espace de votre équipe."),
    { ...parFichiers("calendrier", "Google Agenda, Outlook, Apple Calendrier", "Retrouver vos échéances dans votre agenda."), usage: "Téléchargez « Échéances et calendrier » (fichier ICS) ou un calendrier préparé par Max, puis importez-le dans votre agenda. Un fichier importé ne se met pas à jour tout seul : réimportez-le après un changement." },
    parFichiers("docs-sheets", "Google Docs et Sheets", "Retravailler un courrier (Word) ou un tableau (Excel, CSV) dans Google Docs ou Sheets."),
    parFichiers("word-excel", "Microsoft Word et Excel", "Retravailler un courrier (Word) ou un tableau (Excel, CSV) avec Microsoft 365."),
    surEtude("canva", "Canva", "Mettre en forme des visuels à partir de vos documents.", "Export PDF ou image, puis import dans Canva."),
    surEtude("reseaux-sociaux", "LinkedIn, Facebook, Instagram", "Préparer des publications validées par vous avant toute diffusion.", "Brouillons à copier vous-même ; aucune publication par ClairDossier."),
    surEtude("crm-compta", "CRM et logiciels de comptabilité", "Relier vos dossiers à votre outil de gestion.", "Export CSV ou Excel, puis import dans votre logiciel."),
    surEtude("webhooks", "Webhooks et API", "Un accès technique réservé à vos équipes.", "Export de fichiers."),
  ];
}
