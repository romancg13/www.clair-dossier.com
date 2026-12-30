import { useCallback } from 'react';
import { estRefus, lireMesDroits, type Droit } from '../../lib/organisation';
import { useLecture } from './commun';

/**
 * Droits de la personne sur un dossier, relus au retour sur l'onglet et après un refus du serveur.
 *   undefined : lecture en cours (ou impossible, voir `erreur`) → n'ouvrir aucune commande ;
 *   null      : migration absente → garder les règles d'avant ;
 *   []        : aucun accès.
 * Affichage seulement : la base décide à chaque requête. Le titulaire a toujours tous les droits.
 */
export function useMesDroits(dossierId: string | undefined) {
  const { valeur: droits, erreur, relire } = useLecture<Droit[] | null>(dossierId ?? null, () => lireMesDroits(dossierId ?? ''));
  /** `avant` : réponse à donner tant que la migration est absente. */
  const peut = useCallback((droit: Droit, avant = false) => (droits === null ? avant : (droits?.includes(droit) ?? false)), [droits]);
  /** À appeler avec l'erreur d'une action : un refus (42501) relit les droits. Rend true si c'en était un. */
  const signaler = useCallback(
    (e: unknown) => {
      if (!estRefus(e)) return false;
      void relire();
      return true;
    },
    [relire],
  );
  return { droits, erreur, relire, peut, signaler };
}
