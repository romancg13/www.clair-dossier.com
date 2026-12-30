/**
 * Suivi des dossiers par l'administration de la plateforme : référence neutre, état, dates, nombre de pièces.
 * Aucun titre, aucune catégorie, aucun nom de pièce. Source : admin_dossiers_suivi() (migration
 * 20261230110000). Tant qu'elle est absente, repli en LECTURE SEULE sur l'identifiant, l'état et les dates.
 * Module sans dépendance au client Supabase : testé dans tests/admin-console.test.ts.
 */
import { isMissingFunction } from "../../lib/admin";

export type SuiviDossier = {
  id: string;
  user_id: string;
  reference: string;
  status: string;
  created_at: string;
  submitted_at: string | null;
  deleted_at: string | null;
  current_step: string | null;
  admin_seen_at: string | null;
  taken_at: string | null;
  /** null = nombre inconnu (repli). */
  pieces: number | null;
};

/** Paramètres de admin_dossier_suivre : un champ absent n'est pas modifié. */
export type ActionSuivi = { p_status?: string; p_etape?: string; p_prendre?: boolean; p_vu?: boolean };

export type Suivi = { dossiers: SuiviDossier[]; lectureSeule: boolean; erreur: boolean };

type Reponse = { data: unknown; error: { code?: string; message?: string } | null };

/** Colonnes du repli : identifiants, état et dates seulement. */
export const COLONNES_REPLI = "id,user_id,status,created_at,submitted_at,deleted_at,admin_seen_at,taken_at";

export const STATUS_LABELS: Record<string, string> = {
  brouillon: "Brouillon",
  complete: "Complété",
  transmis: "Transmis",
  "en-cours": "En cours",
  valide: "Validé",
  archive: "Archivé",
};

export function referenceDossier(id: string): string {
  return `Dossier ${id.slice(0, 8).toUpperCase()}`;
}

/** Ne recopie que les champs prévus : un champ de contenu reçu par erreur n'atteint jamais l'écran. */
function versSuivi(ligne: Record<string, unknown>): SuiviDossier {
  const texte = (cle: string) => (ligne[cle] == null ? null : String(ligne[cle]));
  const id = String(ligne.id);
  return {
    id,
    user_id: String(ligne.user_id),
    reference: referenceDossier(id),
    status: String(ligne.status),
    created_at: String(ligne.created_at),
    submitted_at: texte("submitted_at"),
    deleted_at: texte("deleted_at"),
    current_step: texte("current_step"),
    admin_seen_at: texte("admin_seen_at"),
    taken_at: texte("taken_at"),
    pieces: typeof ligne.pieces === "number" ? ligne.pieces : null,
  };
}

export async function chargerSuivi(lire: { suivi: () => PromiseLike<Reponse>; repli: () => PromiseLike<Reponse> }): Promise<Suivi> {
  const r = await lire.suivi();
  const lectureSeule = isMissingFunction(r.error);
  const { data, error } = lectureSeule ? await lire.repli() : r;
  const lignes = Array.isArray(data) && !error ? (data as Record<string, unknown>[]) : [];
  return { dossiers: lignes.map(versSuivi), lectureSeule, erreur: Boolean(error) };
}

export type IntakeFilter = "nouveau" | "a-traiter" | "en-cours" | "termine" | "archive";

/** Classement administratif d'un dossier validé (dérivé, jamais stocké). */
export function intakeBucket(d: Pick<SuiviDossier, "status" | "admin_seen_at">): IntakeFilter {
  if (d.status === "archive") return "archive";
  if (d.status === "valide") return "termine";
  if (d.status === "en-cours") return "en-cours";
  if (!d.admin_seen_at) return "nouveau";
  return "a-traiter";
}

/** File de suivi : dossiers validés et présents, du plus récent au plus ancien. */
export function dossiersValides(dossiers: readonly SuiviDossier[]): SuiviDossier[] {
  return dossiers
    .filter((d) => d.submitted_at && !d.deleted_at)
    .sort((a, b) => Date.parse(b.submitted_at ?? "") - Date.parse(a.submitted_at ?? ""));
}
