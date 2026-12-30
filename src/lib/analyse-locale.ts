/**
 * État réel de l'analyse sur cette installation (migrations 20261230100000 puis 20261230110000).
 * Logique pure, sans dépendance réseau : l'appel RPC est reçu en paramètre (testé sous Node).
 * Aucun accord n'est demandé ni enregistré ici : seulement un état, et une commande de pause.
 */

/** Formulation unique quand le moteur local manque, est saturé ou ne répond plus. */
export const ANALYSE_INDISPONIBLE = 'Analyse locale indisponible';

export type EtatMoteur = 'absent' | 'pret' | 'sature' | 'indisponible';

export interface ReglageAnalyse {
  titulaireId: string;
  compteActive: boolean;
  peutReglerCompte: boolean;
  /** null hors d'un dossier. */
  dossierActive: boolean | null;
  peutReglerDossier: boolean;
}

export interface AnalyseLocale {
  mode: 'heberge' | 'sur_site';
  etat: EtatMoteur;
  modele: string | null;
  lectureScans: boolean;
  vuAt: string | null;
  /** null tant que la seconde migration est absente : la commande est masquée. */
  reglage: ReglageAnalyse | null;
}

const ETATS: readonly string[] = ['absent', 'pret', 'sature', 'indisponible'];
const objet = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const texte = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

function lireMoteur(data: unknown): Omit<AnalyseLocale, 'reglage'> | null {
  const o = objet(data);
  if (!o || (o.mode !== 'heberge' && o.mode !== 'sur_site')) return null;
  return {
    mode: o.mode,
    // Valeur inconnue : jamais présentée comme prête.
    etat: ETATS.includes(o.etat as string) ? (o.etat as EtatMoteur) : 'indisponible',
    modele: texte(o.modele),
    lectureScans: o.lecture_scans === true,
    vuAt: texte(o.vu_at),
  };
}

function lireReglage(data: unknown): ReglageAnalyse | null {
  const o = objet(data);
  const titulaireId = texte(o?.titulaire_id);
  if (!o || !titulaireId) return null;
  return {
    titulaireId,
    compteActive: o.compte_active === true,
    peutReglerCompte: o.peut_regler_compte === true,
    dossierActive: typeof o.dossier_active === 'boolean' ? o.dossier_active : null,
    peutReglerDossier: o.peut_regler_dossier === true,
  };
}

type AppelRpc = (nom: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

/**
 * null = état non disponible (migration absente ou lecture impossible).
 * mon_analyse absente (PGRST202) ou en erreur : l'état reste affiché, sans commande.
 */
export async function lireAnalyse(rpc: AppelRpc, dossierId: string | null = null): Promise<AnalyseLocale | null> {
  const [etat, reglage] = await Promise.all([rpc('moteur_etat'), rpc('mon_analyse', { p_dossier: dossierId })]);
  const moteur = etat.error ? null : lireMoteur(etat.data);
  return moteur && { ...moteur, reglage: reglage.error ? null : lireReglage(reglage.data) };
}

/** Le moteur local est installé et répond : seul cas où une analyse ou une réponse du modèle est possible. */
export function moteurPret(a: AnalyseLocale | null): boolean {
  return a?.mode === 'sur_site' && a.etat === 'pret';
}

const ERREURS: Record<string, string> = {
  ANALYSE_LOCALE_ABSENTE: ANALYSE_INDISPONIBLE + '.',
  ANALYSE_EN_PAUSE: "L'analyse est en pause : reprenez-la d'abord.",
  FORBIDDEN: "Vous n'avez pas le droit de modifier ce réglage.",
};

export function erreurAnalyse(message: string): string {
  const code = Object.keys(ERREURS).find((k) => message.includes(k));
  return code ? ERREURS[code] : "L'opération n'a pas abouti. Réessayez dans un instant.";
}
