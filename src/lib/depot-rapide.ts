// Dépôt rapide : les fichiers choisis sur « Mon compte » sont repris par la création de dossier (/dossier/nouveau).
// Réserve en mémoire seulement — jamais de stockage persistant : vidée à la lecture, perdue au rechargement de la page.
let enAttente: File[] = [];

/** À appeler juste avant de naviguer vers /dossier/nouveau. */
export function deposerPourCreation(files: File[]): void {
  enAttente = [...files];
}

/** Rend les fichiers déposés et vide la réserve : un second appel rend une liste vide. */
export function prendreDepotEnAttente(): File[] {
  const files = enAttente;
  enAttente = [];
  return files;
}
