// Dépôt rapide : fichiers choisis dans Mon compte, confiés à « Nouveau dossier ».
// En mémoire seulement (jamais de stockage du navigateur), vidés à la lecture.
let enAttente: File[] = [];

export function deposerPourCreation(files: File[]): void {
  enAttente = [...files];
}

export function prendreDepotEnAttente(): File[] {
  const files = enAttente;
  enAttente = [];
  return files;
}
