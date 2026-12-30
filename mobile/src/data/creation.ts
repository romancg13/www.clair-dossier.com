/**
 * Création depuis le mobile : l'application n'affiche que les dossiers de la personne, jamais ceux d'une organisation.
 * Un collaborateur sans dossier à lui crée presque toujours pour son organisation : il est renvoyé vers le site,
 * qui demande à qui appartiendra le dossier. Tous les autres créent comme avant, dans leur propre compte.
 */
export class CreationRefusee extends Error {
  constructor() {
    super("Vous êtes collaborateur d'une organisation : créez ses dossiers depuis le site clair-dossier.com. Rien n'a été enregistré ici.");
    this.name = 'CreationRefusee';
  }
}

type Erreur = { code?: string; message: string } | null;
type Appartenance = { role: string; statut: string; peut_creer: boolean };

/** Fonction pas encore installée sur la base : comportement d'avant. */
const ABSENTE = ['PGRST202', '42883'];

/** Lève CreationRefusee, ou l'erreur de lecture : jamais de création dans le doute. */
export async function verifierCreation(lire: {
  organisations: () => PromiseLike<{ data: unknown; error: Erreur }>;
  /** Dossiers de la personne, corbeille comprise. */
  dossiers: () => PromiseLike<{ count: number | null; error: Erreur }>;
}): Promise<void> {
  const { data, error } = await lire.organisations();
  if (error && ABSENTE.includes(error.code ?? '')) return;
  if (error) throw error;
  const appartenances = (data as Appartenance[] | null) ?? [];
  if (!appartenances.some((o) => o.role !== 'titulaire' && o.statut === 'actif' && o.peut_creer)) return;
  const siens = await lire.dossiers();
  if (siens.error) throw siens.error;
  if (!siens.count) throw new CreationRefusee();
}
