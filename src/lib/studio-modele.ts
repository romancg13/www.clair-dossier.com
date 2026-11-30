// Max Studio — logique pure côté site (testée sous Node : tests/max-studio.test.ts).
import { FORMATS_TYPE, type ArtefactContenu, type ArtefactFormat, type ArtefactType } from "../../supabase/functions/_shared/intelligence/studio.ts";

/** Une version enregistrée (table public.max_artefacts). */
export type ArtefactLigne = {
  id: string;
  serie: string;
  dossier_id: string;
  titre: string;
  type: ArtefactType;
  contenu: ArtefactContenu;
  version: number;
  chemin: string | null;
  created_at: string;
};

/** Une série = un document et toutes ses versions, la plus récente d'abord ; séries les plus récentes d'abord. */
export type Serie = { serie: string; derniere: ArtefactLigne; versions: ArtefactLigne[] };
export function seriesDe(lignes: ArtefactLigne[]): Serie[] {
  const par = new Map<string, ArtefactLigne[]>();
  for (const l of lignes) par.set(l.serie, [...(par.get(l.serie) ?? []), l]);
  return [...par.entries()]
    .map(([serie, vs]) => {
      const versions = [...vs].sort((a, b) => b.version - a.version);
      return { serie, derniere: versions[0], versions };
    })
    .sort((a, b) => b.derniere.created_at.localeCompare(a.derniere.created_at));
}

/** Copie enregistrée : <titulaire>/<dossier>/max-studio/<id>.<format principal> (contrôlé aussi par la base). */
export function cheminArtefact(userId: string, dossierId: string, id: string, type: ArtefactType): { chemin: string; format: ArtefactFormat } {
  const format = FORMATS_TYPE[type][0];
  return { chemin: `${userId}/${dossierId}/max-studio/${id}.${format}`, format };
}

/** Section ↔ texte modifiable : une ligne par paragraphe, « - » en tête pour un point de liste. */
export const sectionEnTexte = (s: { texte: string[]; puces: string[] }) => [...s.texte, ...s.puces.map((p) => `- ${p}`)].join("\n");
export function texteEnSection(titre: string, texte: string): { titre: string; texte: string[]; puces: string[] } {
  const lignes = texte.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return { titre, texte: lignes.filter((l) => !/^[-•]\s/.test(l)), puces: lignes.filter((l) => /^[-•]\s/.test(l)).map((l) => l.replace(/^[-•]\s+/, "")) };
}
