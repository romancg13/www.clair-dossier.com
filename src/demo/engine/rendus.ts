// Moteur de DÉMONSTRATION — les six documents, par le code de rendu de la production
// (supabase/functions/_shared/deliverables.ts : mêmes gabarits, mêmes noms, logo et charte).
// Chargé à la demande : pdf-lib n'entre pas dans le site hors démonstration.
import type { AnalysisData, CoverageInfo, DeadlineRow, DeliverableKey, EventOverride, PieceRef } from '../../../supabase/functions/_shared/analysis-model.ts';

export interface DossierRendu {
  title: string;
  revision?: number;
  generatedAt?: Date;
  coverage: CoverageInfo;
  /** Pièces du dossier (nom affiché dans les sources). */
  pieces: PieceRef[];
  overrides?: EventOverride[];
  deadlineRows?: DeadlineRow[];
}

export interface Rendu {
  /** Document du catalogue auquel le fichier appartient (resume, dashboard, chronologie, dates, echeances, relances). */
  cle: DeliverableKey;
  nom: string;
  type: string;
  octets: Uint8Array;
}

/** Les six documents (PDF, DOCX, XLSX, CSV, ICS), marqués « DÉMONSTRATION — DONNÉES FICTIVES ». */
export async function rendus(analyse: AnalysisData, dossier: DossierRendu): Promise<Rendu[]> {
  const { buildDeliverables } = await import('../../../supabase/functions/_shared/deliverables.ts');
  const fichiers = await buildDeliverables({
    title: dossier.title,
    revision: dossier.revision ?? 1,
    generatedAt: dossier.generatedAt ?? new Date(),
    analysis: analyse,
    coverage: dossier.coverage,
    pieces: dossier.pieces,
    overrides: dossier.overrides,
    deadlineRows: dossier.deadlineRows,
    demo: true,
  });
  return fichiers.map((f) => ({ cle: f.key, nom: f.name, type: f.mime, octets: f.bytes }));
}
