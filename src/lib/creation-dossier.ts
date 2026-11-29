// Enregistrement d'un dossier : décision après la réponse du serveur (idempotence, refus).
// Les accès à la base sont injectés : la règle est testée sans réseau (tests/creation-dossier.test.ts).
// Les contrôles eux-mêmes (droits, plafond de l'offre, clé unique) restent ceux du serveur.
import { parseSubmissionError } from '../../packages/core/src/quota';

export type LigneDossier = Record<string, unknown>;

export type AccesDossiers = {
  inserer(ligne: LigneDossier): Promise<{ id: string | null; error: unknown }>;
  /** Dossier déjà enregistré avec cette clé (double clic, double onglet, réponse perdue). */
  retrouver(cle: string): Promise<string | null>;
  /** Nombre de pièces du dossier, ou null si inconnu. */
  compterPieces(dossierId: string): Promise<number | null>;
};

export type Enregistrement =
  | { etat: 'enregistre'; dossierId: string; dejaDepose: boolean }
  | { etat: 'refuse'; message: string | null; quota: boolean };

/**
 * Insère le dossier. `cle` (identifiant du brouillon) rend l'opération rejouable : un second envoi
 * retrouve le dossier au lieu d'en créer un autre. Ses pièces sont alors considérées déjà déposées,
 * sauf si le dossier est constaté VIDE (première réponse perdue en route) : le lot part, rien n'est perdu.
 */
export async function enregistrerDossier(ligne: LigneDossier, cle: string | null, acces: AccesDossiers): Promise<Enregistrement> {
  const { id, error } = await acces.inserer(cle ? { ...ligne, client_request_id: cle } : ligne);
  if (!error) {
    return id ? { etat: 'enregistre', dossierId: id, dejaDepose: false } : { etat: 'refuse', message: null, quota: false };
  }
  const refus = parseSubmissionError(error);
  if (refus?.kind === 'duplicate' && cle) {
    const existant = await acces.retrouver(cle);
    if (!existant) return { etat: 'refuse', message: null, quota: false };
    return { etat: 'enregistre', dossierId: existant, dejaDepose: (await acces.compterPieces(existant)) !== 0 };
  }
  return { etat: 'refuse', message: refus?.message ?? null, quota: refus?.kind === 'quota' };
}
