import { supabase } from './supabase';
import { erreurDevis, parseDemandes, type Demande, type DemandeStatut, type Modalite } from './options-catalogue';

/**
 * Demandes de devis (migration 20261201170000) : appels au serveur.
 * Migration absente ou erreur réseau → null : l'écran renvoie alors vers la page Contact,
 * sans message d'erreur. Aucun e-mail n'est envoyé, aucun montant n'est manipulé.
 */

const COLONNES = 'id,user_id,services,message,modalite,status,cancelled_at,created_at';

/** Demandes d'un compte (les siennes), ou toutes pour l'administration ; null si indisponible. */
export async function chargerDemandes(userId?: string): Promise<Demande[] | null> {
  try {
    const base = supabase.from('quote_requests').select(COLONNES);
    const { data, error } = await (userId ? base.eq('user_id', userId) : base).order('created_at', { ascending: false }).limit(userId ? 20 : 200);
    return error ? null : parseDemandes(data);
  } catch {
    return null;
  }
}

/** null : demande enregistrée ; sinon la phrase à afficher. */
async function appeler(fonction: string, args: Record<string, unknown>): Promise<string | null> {
  try {
    const { error } = await supabase.rpc(fonction, args);
    return error ? erreurDevis(error.message) : null;
  } catch {
    return erreurDevis(undefined);
  }
}

export const envoyerDemande = (d: { services: string[]; message: string | null; modalite: Modalite | null }): Promise<string | null> =>
  appeler('create_quote_request', { p_services: d.services, p_message: d.message, p_modalite: d.modalite });

export const annulerDemande = (id: string): Promise<string | null> => appeler('cancel_quote_request', { p_id: id });

/** Réservé à l'administration (refusé par la base pour tout autre compte). */
export const changerStatutDemande = (id: string, statut: DemandeStatut): Promise<string | null> =>
  appeler('admin_set_quote_request_status', { p_id: id, p_status: statut });
