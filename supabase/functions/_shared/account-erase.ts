// Suppression d'un compte par son titulaire : effacement des fichiers PUIS du compte.
// Logique sans dépendance (testée dans tests/suppression-compte-serveur.test.ts) ; la fonction
// supabase/functions/delete-account fournit le stockage et la suppression de l'utilisateur.
//
// Règle : le compte n'est supprimé que si TOUS ses fichiers l'ont été. Une erreur du stockage
// (liste ou retrait) arrête tout avant la suppression du compte : sinon les pièces resteraient
// dans le bucket sans titulaire, et l'utilisateur — qui n'existe plus — ne pourrait pas relancer.
// Un second appel reprend où le premier s'est arrêté (retirer un fichier déjà retiré ne gêne pas).

type StorageError = { message: string } | null;
type StorageEntry = { name: string; id: string | null; metadata: unknown };

/** Les deux appels du bucket privé dont on a besoin (admin.storage.from('documents')). */
export type BucketApi = {
  list(prefix: string, options: { limit: number; offset: number }): Promise<{ data: StorageEntry[] | null; error: StorageError }>;
  remove(paths: string[]): Promise<{ error: StorageError }>;
};

/** Taille d'une page de liste (maximum du stockage) et d'un lot de retrait. */
export const LIST_PAGE = 1000;
export const REMOVE_BATCH = 100;
/** Arborescence attendue : <compte>/<dossier>/<fichier>. Au-delà de cette profondeur : erreur, jamais un oubli silencieux. */
const MAX_DEPTH = 16;

/** Tous les fichiers d'un préfixe, page par page et dossier par dossier. Lève une erreur si une liste échoue. */
export async function listAll(bucket: Pick<BucketApi, 'list'>, prefix: string, depth = 0): Promise<string[]> {
  if (depth > MAX_DEPTH) throw new Error('arborescence trop profonde');
  const files: string[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await bucket.list(prefix, { limit: LIST_PAGE, offset });
    if (error || !data) throw new Error(`liste impossible : ${error?.message ?? 'réponse vide'}`);
    for (const entry of data) {
      const path = `${prefix}/${entry.name}`;
      // Un « dossier » n'a pas de métadonnées de fichier.
      if (entry.id === null || entry.metadata === null) files.push(...(await listAll(bucket, path, depth + 1)));
      else files.push(path);
    }
    if (data.length < LIST_PAGE) return files;
  }
}

/**
 * Retire tous les fichiers du titulaire : son espace ENTIER, listé récursivement (pièces, livrables, copies Max Studio
 * <compte>/<dossier>/max-studio/…), puis les livrables en attente de relecture
 * (préfixe du moteur, hors de son espace). Lève une erreur si une liste ou un retrait échoue.
 */
export async function purgeAccountFiles(bucket: BucketApi, userId: string): Promise<number> {
  const paths = [...(await listAll(bucket, userId)), ...(await listAll(bucket, `ai-review/${userId}`))];
  for (let i = 0; i < paths.length; i += REMOVE_BATCH) {
    const { error } = await bucket.remove(paths.slice(i, i + REMOVE_BATCH));
    if (error) throw new Error(`retrait impossible : ${error.message}`);
  }
  return paths.length;
}

export type EraseOutcome = 'deleted' | 'storage_failed' | 'delete_failed';

/**
 * Fichiers d'abord, compte ensuite — et le compte SEULEMENT si le stockage est vide.
 * `beforeUser` : nettoyages annexes sans conséquence s'ils échouent (jetons de notification).
 */
export async function eraseAccount(steps: {
  bucket: BucketApi;
  userId: string;
  beforeUser?: () => Promise<unknown>;
  deleteUser: () => Promise<{ error: StorageError }>;
  log?: (message: string) => void;
}): Promise<EraseOutcome> {
  const log = steps.log ?? (() => {});
  try {
    await purgeAccountFiles(steps.bucket, steps.userId);
  } catch (error) {
    log(`erreur stockage — ${error instanceof Error ? error.message : 'inconnue'}`);
    return 'storage_failed';
  }
  try {
    await steps.beforeUser?.();
  } catch {
    // sans effet sur la suppression du compte
  }
  const { error } = await steps.deleteUser();
  if (error) {
    log(`échec suppression utilisateur — ${error.message}`);
    return 'delete_failed';
  }
  return 'deleted';
}
