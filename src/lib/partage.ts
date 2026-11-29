// Partage vers l'application (Android, application installée) : côté page.
// Le service worker (public/sw.js, section « PARTAGE ») reçoit les fichiers et les garde dans
// IndexedDB le temps de la navigation ; ici on les lit UNE fois puis on les efface aussitôt.
// Les constantes doivent rester identiques à celles de public/sw.js (contrôlé par tests/partage.test.ts).

export const PARTAGE_CHEMIN = '/dossier/ajouter';
export const PARTAGE_CHAMP = 'fichiers';
export const PARTAGE_BASE = 'clairdossier-partage';
export const PARTAGE_MAGASIN = 'en-attente';
export const PARTAGE_CLE = 'dernier';
/** Un partage jamais ouvert (connexion abandonnée…) est ignoré et effacé au-delà de ce délai. */
export const PARTAGE_VALIDITE_MS = 30 * 60 * 1000;
/** Bornes d'un partage, appliquées par le service worker (n'importe quelle page peut envoyer ce POST). */
export const PARTAGE_MAX_FICHIERS = 20;
export const PARTAGE_MAX_OCTETS_FICHIER = 25 * 1024 * 1024;
export const PARTAGE_MAX_OCTETS = 200 * 1024 * 1024;

/** Fichiers encore valables d'un enregistrement lu dans IndexedDB (forme inconnue ou périmée → aucun). */
export function fichiersValables(enregistrement: unknown, maintenant: number): File[] {
  const e = enregistrement as { le?: unknown; fichiers?: unknown } | null | undefined;
  if (!e || typeof e.le !== 'number' || !Array.isArray(e.fichiers)) return [];
  if (maintenant - e.le > PARTAGE_VALIDITE_MS || e.le > maintenant + 60_000) return [];
  return e.fichiers.filter((f): f is File => typeof File !== 'undefined' && f instanceof File && f.size > 0);
}

/** Lit puis efface le partage en attente, dans la même transaction. */
function lireEtEffacer(): Promise<File[]> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve([]);
    const ouverture = indexedDB.open(PARTAGE_BASE, 1);
    ouverture.onupgradeneeded = () => ouverture.result.createObjectStore(PARTAGE_MAGASIN);
    ouverture.onerror = () => resolve([]);
    ouverture.onsuccess = () => {
      const base = ouverture.result;
      let lu: unknown = null;
      try {
        const t = base.transaction(PARTAGE_MAGASIN, 'readwrite');
        const magasin = t.objectStore(PARTAGE_MAGASIN);
        const lecture = magasin.get(PARTAGE_CLE);
        lecture.onsuccess = () => {
          lu = lecture.result;
          magasin.delete(PARTAGE_CLE);
        };
        const fin = () => {
          base.close();
          resolve(fichiersValables(lu, Date.now()));
        };
        t.oncomplete = fin;
        t.onerror = t.onabort = fin;
      } catch {
        base.close();
        resolve([]);
      }
    };
  });
}

/** Efface le partage en attente sans le lire (déconnexion, dépôt terminé). Jamais bloquant. */
function effacerEnAttente(): void {
  if (typeof indexedDB === 'undefined') return;
  try {
    const ouverture = indexedDB.open(PARTAGE_BASE, 1);
    ouverture.onupgradeneeded = () => ouverture.result.createObjectStore(PARTAGE_MAGASIN);
    ouverture.onsuccess = () => {
      const base = ouverture.result;
      try {
        const t = base.transaction(PARTAGE_MAGASIN, 'readwrite');
        t.objectStore(PARTAGE_MAGASIN).delete(PARTAGE_CLE);
        t.oncomplete = t.onerror = t.onabort = () => base.close();
      } catch {
        base.close();
      }
    };
  } catch {
    // stockage indisponible : rien à effacer
  }
}

// Une seule lecture par compte : le second montage de React (mode strict) reçoit le même résultat.
// Le résultat ne survit ni à un changement de compte, ni à un dépôt terminé, ni à la déconnexion
// (oublierPartage) : sur un appareil partagé, le compte suivant ne voit jamais les fichiers du précédent.
let lecture: { compte: string; fichiers: Promise<File[]> } | null = null;
export function prendrePartage(compte: string): Promise<File[]> {
  if (lecture?.compte !== compte) lecture = { compte, fichiers: lireEtEffacer() };
  return lecture.fichiers;
}

// Passage de fichiers vers « Nouveau dossier » : en mémoire seulement, le temps d'un changement d'écran,
// et pour le compte qui les a confiés seulement.
let pourNouveauDossier: { compte: string; fichiers: File[] } | null = null;
export function confierAuNouveauDossier(fichiers: File[], compte: string): void {
  pourNouveauDossier = { compte, fichiers };
}
/** Fichiers confiés par CE compte (vidés par oublierPartage une fois le dossier enregistré). */
export const fichiersConfies = (compte: string | undefined): File[] =>
  pourNouveauDossier && pourNouveauDossier.compte === compte ? pourNouveauDossier.fichiers : [];

/**
 * Oublie tout : fichiers lus, fichiers confiés, partage encore en attente dans IndexedDB.
 * Appelé après un dépôt réussi et à la déconnexion.
 */
export function oublierPartage(): void {
  lecture = null;
  pourNouveauDossier = null;
  effacerEnAttente();
}

/**
 * Fichiers venus du service worker : acceptés seulement dans l'application INSTALLÉE (seul cas d'un
 * vrai « Partager → ClairDossier »). Dans un onglet, une page d'un autre site peut envoyer un fichier
 * vers /dossier/ajouter sans aucun geste : il est écarté sans être affiché.
 */
export const partageAccepte = (recus: File[], installee: boolean): File[] => (installee ? recus : []);

/** Dossier coché d'avance : aucun quand les fichiers viennent d'une autre application (le choix doit être un geste). */
export const dossierParDefaut = (parPartage: boolean, premier: string | undefined, nouveau: string): string =>
  parPartage ? '' : (premier ?? nouveau);

/** Taille lisible (« 3,4 Mo ») pour la liste des fichiers reçus. */
export function tailleLisible(octets: number): string {
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}
