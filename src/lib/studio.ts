// Max Studio — accès aux documents de travail (table public.max_artefacts, migration 20261204130000) sous la
// session du titulaire (RLS). Table absente : le Studio se masque, rien n'échoue.
import { supabase } from "./supabase";
import { DOCS_BUCKET } from "./document-links";
import { cheminArtefact, type ArtefactLigne } from "./studio-modele";
import { validerContenu, type ArtefactFormat, type ArtefactProposition } from "../../supabase/functions/_shared/intelligence/studio.ts";
import { rendreArtefact } from "../../supabase/functions/_shared/intelligence/studio-rendu.ts";
import type { PendingAction } from "../../supabase/functions/_shared/intelligence/core.ts";

export type { ArtefactLigne } from "./studio-modele";

const COLS = "id,serie,dossier_id,titre,type,contenu,version,chemin,created_at";

/** Ouvre le Studio d'un dossier (sur une série précise, si donnée). Écouté par StudioPanel. */
export const STUDIO_EVENT = "clairdossier:studio";
export function ouvrirStudio(dossierId: string, serie?: string) {
  window.dispatchEvent(new CustomEvent(STUDIO_EVENT, { detail: { dossierId, serie } }));
}

/** Versions des documents de travail du dossier ; null si la table n'est pas installée (ou lecture refusée). */
export async function listerArtefacts(dossierId: string): Promise<ArtefactLigne[] | null> {
  const { data, error } = await supabase.from("max_artefacts").select(COLS).eq("dossier_id", dossierId).order("created_at", { ascending: false }).limit(300);
  return error ? null : ((data ?? []) as ArtefactLigne[]);
}

/**
 * Enregistre une version (la base attribue le numéro) : contenu revalidé, copie du fichier principal déposée
 * sous le dossier du titulaire, puis ligne insérée. Copie impossible : la version est enregistrée sans copie (le
 * fichier reste téléchargeable, regénéré depuis le contenu). Insertion refusée : la copie est retirée.
 */
export async function enregistrerArtefact(o: { dossierId: string; dossierTitre: string; proposition: ArtefactProposition; serie?: string; idem?: string }): Promise<{ ok: true; ligne: ArtefactLigne } | { ok: false; message: string }> {
  const v = validerContenu(o.proposition.type, o.proposition.contenu);
  if (!v.ok) return { ok: false, message: `Document invalide : ${v.erreurs.join(" ")}` };
  const userId = (await supabase.auth.getSession().catch(() => null))?.data.session?.user.id;
  if (!userId) return { ok: false, message: "Session expirée : reconnectez-vous." };
  const id = crypto.randomUUID();
  const { chemin, format } = cheminArtefact(userId, o.dossierId, id, o.proposition.type);
  let depose: string | null = null;
  try {
    const f = await rendreArtefact(o.proposition.type, v.contenu, 1, format, { dossier: o.dossierTitre });
    const up = await supabase.storage.from(DOCS_BUCKET).upload(chemin, new Blob([f.octets as BlobPart], { type: f.mime }), { upsert: false, contentType: f.mime });
    if (!up.error) depose = chemin;
  } catch {
    depose = null;
  }
  const { data, error } = await supabase
    .from("max_artefacts")
    .insert({ id, serie: o.serie ?? id, user_id: userId, dossier_id: o.dossierId, titre: v.contenu.titre, type: o.proposition.type, contenu: v.contenu, chemin: depose, idem: o.idem ?? null })
    .select(COLS)
    .single();
  if (error || !data) {
    if (depose) await supabase.storage.from(DOCS_BUCKET).remove([depose]).catch(() => undefined);
    if (error && /duplicate|unique/i.test(error.message)) return { ok: false, message: "Ce document est déjà enregistré." };
    return { ok: false, message: "Le document n’a pas pu être enregistré : rien n’a été modifié." };
  }
  return { ok: true, ligne: data as ArtefactLigne };
}

/** Fichier d'une version, généré dans le navigateur depuis son contenu (même code que la copie enregistrée). */
export async function telechargerArtefact(l: ArtefactLigne, format: ArtefactFormat, dossierTitre: string): Promise<boolean> {
  try {
    const f = await rendreArtefact(l.type, l.contenu, l.version, format, { dossier: dossierTitre, stamp: new Date(l.created_at) });
    const url = URL.createObjectURL(new Blob([f.octets as BlobPart], { type: f.mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = f.nom;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return true;
  } catch {
    return false;
  }
}

/** Confirmation d'une proposition de Max (panneau Max) : enregistrement idempotent, puis ouverture du Studio. */
export async function confirmerArtefact(dossierId: string, dossierTitre: string, a: PendingAction): Promise<string> {
  if (!a.artefact) return "Document manquant : rien n’a été enregistré.";
  const r = await enregistrerArtefact({ dossierId, dossierTitre, proposition: a.artefact, idem: a.id.slice(0, 120) });
  if (!r.ok) return r.message;
  ouvrirStudio(dossierId, r.ligne.serie);
  return `Enregistré dans le dossier : « ${r.ligne.titre} » (version ${r.ligne.version}).${r.ligne.chemin ? "" : " La copie du fichier n’a pas pu être déposée ; le document reste téléchargeable depuis le Studio."}`;
}
