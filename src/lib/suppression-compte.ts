// Suppression du compte par son titulaire : logique pure (testée dans tests/suppression-compte.test.ts).
// L'effacement lui-même est fait par la fonction serveur « delete-account », qui ne se fie qu'au jeton.

/** Mot à saisir ; identique à la constante CONFIRMATION de supabase/functions/delete-account. */
export const MOT_SUPPRESSION = 'SUPPRIMER';

/** Même tolérance que le serveur : espaces autour et casse ignorés. */
export const confirmationValide = (saisie: string): boolean => saisie.trim().toUpperCase() === MOT_SUPPRESSION;

/** Corps exact attendu par la fonction serveur. */
export const corpsSuppression = (): { confirm: string } => ({ confirm: MOT_SUPPRESSION });

/**
 * Requête vers la fonction serveur. Uniquement les en-têtes que sa règle CORS accepte
 * (authorization, apikey, content-type) : le client Supabase en ajoute d'autres, que le
 * navigateur refuserait avant même l'envoi.
 */
export function requeteSuppression(supabaseUrl: string, cle: string, jeton: string): { url: string; init: RequestInit } {
  return {
    url: `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/delete-account`,
    init: {
      method: 'POST',
      headers: { authorization: `Bearer ${jeton}`, apikey: cle, 'content-type': 'application/json' },
      body: JSON.stringify(corpsSuppression()),
    },
  };
}

/** Message lisible selon la réponse du serveur (statut HTTP ; absent = pas de réponse). */
export function messageErreurSuppression(status: number | undefined, contact: string): string {
  if (status === 401 || status === 403) return 'Votre session a expiré. Reconnectez-vous, puis recommencez.';
  if (status === 400) return `Le mot de confirmation n’a pas été reconnu. Saisissez ${MOT_SUPPRESSION}, puis recommencez.`;
  if (status === 404) return `La suppression en ligne n’est pas disponible pour le moment. Écrivez-nous à ${contact} : nous supprimerons votre compte.`;
  if (status === undefined) return 'Connexion interrompue : la suppression n’a pas pu être confirmée. Vérifiez votre connexion, puis recommencez.';
  return `La suppression n’a pas pu être terminée. Recommencez dans un instant ; si le problème continue, écrivez-nous à ${contact}.`;
}
