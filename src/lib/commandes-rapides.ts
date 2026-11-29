// Commandes rapides de ClairDossier IA : demandes prêtes à relire, construites depuis une pièce, un document produit
// ou une échéance. Logique pure : la demande est seulement PRÉ-REMPLIE dans le champ, jamais envoyée d'office
// (une question envoyée est décomptée du quota du client).

export type CommandeRapide = { libelle: string; texte: string };

const NOM_MAX = 80;
const TITRE_MAX = 120;
export const RAPPEL_JOURS_AVANT = 7;

// Caractères de contrôle (C0, C1), marques invisibles et de direction du texte, séparateurs de ligne Unicode.
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g;

/** Texte sur une seule ligne, sans caractère de contrôle ni guillemets français (le nom est cité entre « »). */
export function nettoyer(texte: string): string {
  return String(texte ?? "").replace(INVISIBLES, " ").replace(/[«»]/g, " ").replace(/\s+/g, " ").trim();
}

/** Nom nettoyé, coupé à `max` caractères ; l'extension d'un fichier est conservée (« très long nom….pdf »). */
export function nomCourt(nom: string, max = NOM_MAX): string {
  const chars = Array.from(nettoyer(nom));
  if (chars.length <= max) return chars.join("");
  const ext = /\.[A-Za-z0-9]{1,8}$/.exec(chars.join(""))?.[0] ?? "";
  return `${chars.slice(0, max - 1 - ext.length).join("").trimEnd()}…${ext}`;
}

const deux = (n: number) => String(n).padStart(2, "0");

/** Jours écoulés depuis 1970 pour une date AAAA-MM-JJ réelle ; null sinon (31/02, format inattendu). */
function jourDe(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return Math.round(t.getTime() / 86_400_000);
}

/** AAAA-MM-JJ → JJ/MM/AAAA ; null si la date n'existe pas. */
export function dateFr(iso: string): string | null {
  return jourDe(iso) === null ? null : iso.split("-").reverse().join("/");
}

/** Date du rappel, `jours` avant l'échéance, au format JJ/MM/AAAA. Null si l'échéance est invalide ou si le rappel tomberait avant aujourd'hui. */
export function dateRappel(echeance: string, aujourdhui: string, jours = RAPPEL_JOURS_AVANT): string | null {
  const [e, a] = [jourDe(echeance), jourDe(aujourdhui)];
  if (e === null || a === null || e - jours < a) return null;
  const t = new Date((e - jours) * 86_400_000);
  return `${deux(t.getUTCDate())}/${deux(t.getUTCMonth() + 1)}/${t.getUTCFullYear()}`;
}

export function commandesPiece(nomFichier: string): CommandeRapide[] {
  const nom = nomCourt(nomFichier);
  if (!nom) return [];
  return [
    { libelle: "Résumer cette pièce", texte: `Résume la pièce « ${nom} ».` },
    { libelle: "Que dit cette pièce sur les montants et les dates ?", texte: `Que dit la pièce « ${nom} » sur les montants et les dates ?` },
  ];
}

export function commandesDocument(nomDocument: string): CommandeRapide[] {
  const nom = nomCourt(nomDocument);
  return nom ? [{ libelle: "Expliquer ce document", texte: `Explique-moi le document « ${nom} ».` }] : [];
}

/** Commandes d'une échéance ; le rappel n'est proposé que si sa date (J-7) n'est pas déjà passée. */
export function commandesEcheance(echeance: { title: string; due_date: string }, aujourdhui: string): CommandeRapide[] {
  const le = dateFr(echeance.due_date);
  if (!le) return [];
  const titre = nomCourt(echeance.title, TITRE_MAX) || "sans titre";
  const rappel = dateRappel(echeance.due_date, aujourdhui);
  return [
    { libelle: "Que dois-je préparer pour cette échéance ?", texte: `Que dois-je préparer pour l’échéance « ${titre} » du ${le} ?` },
    ...(rappel ? [{ libelle: `Créer un rappel ${RAPPEL_JOURS_AVANT} jours avant`, texte: `Crée un rappel le ${rappel} : préparer l’échéance « ${titre} » du ${le}.` }] : []),
  ];
}
