/**
 * Modèle de tableau de suivi d'un dossier (pièces, événements, échéances).
 * Source unique du tableau affiché dans /blog/organiser-un-dossier/ et du
 * fichier public/modeles/modele-suivi-dossier.csv (écrit par `npm run gen:md`).
 * Toutes les lignes sont FICTIVES : elles reprennent l'exemple de l'article.
 */
export const MODELE_SUIVI_FICHIER = '/modeles/modele-suivi-dossier.csv';

export const MODELE_SUIVI_COLONNES = [
  'N°',
  'Date',
  'Nature',
  'Objet',
  'Interlocuteur',
  'Nom du fichier',
  'État',
  'Prochaine action',
] as const;

/** Une ligne = une pièce, un événement ou une échéance. */
export const MODELE_SUIVI_LIGNES: string[][] = [
  ['1', '2026-01-10', 'Pièce', 'Devis signé', 'Client Martin', '2026-01-10_devis-signe_client-martin.pdf', 'Classée', '—'],
  ['2', '2026-01-26', 'Événement', 'Fin des travaux, photos prises', 'Sonia', '2026-01-26_photos-fin-travaux.pdf', 'Prouvé', '—'],
  ['3', '2026-01-28', 'Pièce', 'Facture de solde', 'Sonia', '2026-01-28_facture-solde_client-martin.pdf', 'Classée', '—'],
  ['4', '2026-02-12', 'Événement', 'Relance par téléphone', 'Client Martin', '', 'Sans preuve', 'Retrouver le SMS de confirmation'],
  ['5', '', 'Pièce', 'Procès-verbal de réception signé', 'Client Martin', '', 'Manquante', 'Demander une copie'],
  ['6', '2026-02-28', 'Échéance', 'Paiement prévu sur la facture', 'Client Martin', '2026-01-28_facture-solde_client-martin.pdf', 'À venir', 'Vérifier le relevé bancaire'],
];

/** Colonnes montrées dans l'article : l'essentiel, lisible sur un téléphone. */
const COLONNES_AFFICHEES = [0, 1, 2, 3, 6, 7];
const choisir = (ligne: readonly string[]) => COLONNES_AFFICHEES.map((i) => ligne[i]);

export const modeleSuiviApercu = {
  caption: 'Exemple fictif : le dossier de Sonia, menuisière. Une ligne par pièce, événement ou échéance.',
  head: choisir(MODELE_SUIVI_COLONNES),
  rows: MODELE_SUIVI_LIGNES.map((l) => choisir(l).map((c) => c || 'à dater')),
};

/** CSV lu directement par Excel en français : séparateur « ; », BOM UTF-8, fins de ligne Windows. */
export function modeleSuiviCsv(): string {
  const cellule = (v: string) => (/[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lignes = [
    [...MODELE_SUIVI_COLONNES, 'Remarque'],
    ...MODELE_SUIVI_LIGNES.map((l) => [...l, 'Exemple fictif, à remplacer']),
  ];
  return `\uFEFF${lignes.map((l) => l.map(cellule).join(';')).join('\r\n')}\r\n`;
}
