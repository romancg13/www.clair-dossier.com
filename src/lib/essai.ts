// Recette hébergée privée — logique de la page /essai (testée sous Node : tests/essai.test.ts).
// Aucun import du client Supabase ici : la page fournit fetch, l'adresse et la clé publique.
// Le jeton d'invitation ne quitte la page que vers la fonction essai-acces (POST, jamais dans un journal).

/** Jeton d'invitation : 64 caractères hexadécimaux (voir supabase/functions/essai-acces/logique.ts). */
export function lireJeton(search: string): string | null {
  const v = new URLSearchParams(search).get('jeton')?.trim().toLowerCase() ?? '';
  return /^[0-9a-f]{64}$/.test(v) ? v : null;
}

export type ReponseEssai =
  | { etat: 'consentement'; expiresAt: string | null }
  | { etat: 'connexion'; tokenHash: string }
  | { etat: 'refus'; code: string };

/** Messages de refus, courts et sans détail technique. */
export const MESSAGES_REFUS: Record<string, string> = {
  jeton_invalide: 'Ce lien d’essai n’est pas reconnu. Vérifiez qu’il a été copié en entier.',
  expire: 'Ce lien d’essai a expiré. Les données de test sont effacées à l’échéance.',
  revoque: 'Ce lien d’essai a été désactivé par ClairDossier.',
  efface: 'Les données de cet essai ont été supprimées. Ce lien n’est plus utilisable.',
  epuise: 'Ce lien a été utilisé trop de fois. Demandez un nouveau lien à ClairDossier.',
  compte_existant: 'Un compte existe déjà avec cette adresse : ce lien ne peut pas s’y rattacher.',
  accord_requis: 'Cochez la case d’accord pour commencer l’essai.',
  reseau: 'Connexion impossible pour le moment. Réessayez dans un instant.',
  erreur: 'L’accès n’a pas pu être ouvert. Réessayez dans un instant.',
};
export const messageRefus = (code: string): string => MESSAGES_REFUS[code] ?? MESSAGES_REFUS.erreur;

/**
 * Appel de la fonction essai-acces. En-têtes limités à ceux que sa règle CORS accepte
 * (apikey, content-type) : le client Supabase en ajouterait d'autres, refusés par le navigateur.
 */
export async function appelerEssai(
  o: { fetch: typeof fetch; supabaseUrl: string; anonKey: string },
  jeton: string,
  consentement: boolean,
): Promise<ReponseEssai> {
  let res: Response;
  try {
    res = await o.fetch(`${o.supabaseUrl.replace(/\/+$/, '')}/functions/v1/essai-acces`, {
      method: 'POST',
      headers: { apikey: o.anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ jeton, consentement }),
    });
  } catch {
    return { etat: 'refus', code: 'reseau' };
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    /* corps illisible */
  }
  if (res.ok && typeof body.token_hash === 'string' && body.token_hash) return { etat: 'connexion', tokenHash: body.token_hash };
  if (res.ok && body.consentement_requis === true) {
    return { etat: 'consentement', expiresAt: typeof body.expires_at === 'string' ? body.expires_at : null };
  }
  return { etat: 'refus', code: typeof body.error === 'string' ? body.error : 'erreur' };
}

/** Avis du testeur : message obligatoire (2 000 caractères au plus), note facultative de 1 à 5. */
export const AVIS_MAX = 2000;
export function validerAvis(saisie: { message: string; note: number | null }):
  | { ok: true; avis: { message: string; note: number | null } }
  | { ok: false; erreur: string } {
  const message = saisie.message.trim();
  if (!message) return { ok: false, erreur: 'Écrivez quelques mots avant d’envoyer.' };
  if (message.length > AVIS_MAX) return { ok: false, erreur: `${AVIS_MAX} caractères au plus.` };
  const note = saisie.note;
  if (note !== null && !(Number.isInteger(note) && note >= 1 && note <= 5)) return { ok: false, erreur: 'Note de 1 à 5.' };
  return { ok: true, avis: { message, note } };
}

/** Fichier du testeur (pièce déposée ou rendu livré) tel que lu dans dossier_documents (RLS : les siens). */
export type FichierTesteur = { file_path: string | null; file_name: string | null; kind?: string | null; deleted_at?: string | null };

/**
 * Fichiers à exporter : pièces et rendus non supprimés, rendus préfixés pour les distinguer.
 * `obtenir` fournit le contenu (lien signé du stockage privé), `nommer` le nom de téléchargement
 * (downloadName de document-links) ; l'archive est faite par buildZip.
 */
export function sourcesExport(
  fichiers: FichierTesteur[],
  obtenir: (path: string) => Promise<Blob>,
  nommer: (fileName: string | null, filePath: string) => string,
): Array<{ name: string; getBlob: () => Promise<Blob> }> {
  return fichiers
    .filter((f): f is FichierTesteur & { file_path: string } => Boolean(f.file_path?.trim()) && !f.deleted_at)
    .map((f) => ({
      name: `${f.kind === 'deliverable' ? 'rendu-' : 'piece-'}${nommer(f.file_name, f.file_path)}`,
      getBlob: () => obtenir(f.file_path),
    }));
}

/** Échéance lisible (jour et heure de Paris). */
export function echeanceLisible(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}
