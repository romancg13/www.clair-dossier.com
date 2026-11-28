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

// Une seule lecture par chargement de page : le second montage de React (mode strict) reçoit le même résultat.
let lecture: Promise<File[]> | null = null;
export function prendrePartage(): Promise<File[]> {
  return (lecture ??= lireEtEffacer());
}

// Passage de fichiers vers « Nouveau dossier » : en mémoire seulement, le temps d'un changement d'écran.
let pourNouveauDossier: File[] = [];
export function confierAuNouveauDossier(fichiers: File[]): void {
  pourNouveauDossier = fichiers;
}
/** Fichiers confiés (vidés par confierAuNouveauDossier([]) une fois le dossier enregistré). */
export const fichiersConfies = (): File[] => pourNouveauDossier;

/** Taille lisible (« 3,4 Mo ») pour la liste des fichiers reçus. */
export function tailleLisible(octets: number): string {
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}
