// ClairDossier Intelligence dans la page dossier ORIGINALE (Supabase) : bouton « ClairDossier IA » à droite de
// « Vos résultats », même composant que la démonstration. Données lues sous RLS (titulaire seulement) ; les actions
// confirmées sont réellement écrites en base : échéance du dossier, ou automatisation exécutée par la base.
// Activé par le build VITE_INTELLIGENCE=1 (inerte sans la migration 20261126120000).
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { ANALYSE_INDISPONIBLE, lireAnalyse, moteurPret, type AnalyseLocale } from "../../lib/analyse-locale";
import { streamAssistant, type StreamOutcome } from "../../lib/assistant-stream";
import { IntelligenceLauncher, type IntelligenceProgress } from "./IntelligencePanel";
import { runAssistant, suggestions, type Context, type PendingAction, type Reply } from "../../../supabase/functions/_shared/intelligence/core.ts";
import { planificationDe } from "../../../supabase/functions/_shared/intelligence/planification.ts";
import { buildAttention } from "../../../supabase/functions/_shared/attention.ts";
import { usableAnalysis, type AnalysisData, type CoverageInfo, type DeliverableKey } from "../../../supabase/functions/_shared/analysis-model.ts";

type Props = {
  dossierId: string;
  ownerId: string;
  title: string;
  /** Seul le titulaire converse avec l'assistant de son dossier. */
  isOwner: boolean;
  pieces: { id: string; file_name: string }[];
  available: DeliverableKey[];
  deadlines: { title: string; due_date: string; priority: string; done: boolean; ai_key?: string | null }[];
  onFile: (key: DeliverableKey) => void;
  /** Appelé après création réelle d'une échéance (rafraîchit la page). */
  onChanged?: () => void;
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Appel diffusé de la fonction « assistant » : même configuration publique que src/lib/supabase, jeton de la session courante. */
async function diffuse(body: Record<string, unknown>, onProgress?: IntelligenceProgress): Promise<StreamOutcome> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  const token = (await supabase.auth.getSession().catch(() => null))?.data.session?.access_token;
  if (!url || !anonKey || !token) return { kind: "failed", partial: "" };
  return streamAssistant({ url, anonKey, token, body, onProgress });
}

export function DossierIntelligence(p: Props) {
  const [analysis, setAnalysis] = useState<{ coverage: CoverageInfo; data: AnalysisData } | null>(null);
  const [history, setHistory] = useState<{ from: "vous" | "ia"; text: string }[] | null>(null);
  // Assistant avec modèle : seulement le moteur local d'une installation sur site ; sinon, règles exécutées ici.
  const [moteur, setMoteur] = useState<AnalyseLocale | null>(null);

  useEffect(() => {
    if (!p.isOwner) return;
    let live = true;
    void (async () => {
      const [a, h, etat] = await Promise.all([
        supabase.from("ai_analyses").select("coverage,data").eq("dossier_id", p.dossierId).order("revision", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("assistant_turns").select("author,body").eq("dossier_id", p.dossierId).order("created_at", { ascending: true }).limit(40),
        lireAnalyse((nom, args) => supabase.rpc(nom, args), p.dossierId),
      ]);
      if (!live) return;
      // Analyse vide (aucune pièce lisible) = pas d'analyse : jamais transmise aux outils de l'assistant.
      const row = a.error ? null : (a.data as { coverage: CoverageInfo; data: unknown } | null);
      const data = usableAnalysis(row?.data);
      setAnalysis(row && data ? { coverage: row.coverage, data } : null);
      setHistory(h.error ? [] : ((h.data ?? []) as { author: "vous" | "ia"; body: string }[]).map((t) => ({ from: t.author, text: t.body })));
      setMoteur(etat);
    })();
    return () => {
      live = false;
    };
  }, [p.dossierId, p.isOwner]);

  const ctx: Context = useMemo(() => {
    const t = today();
    const names = Object.fromEntries(p.pieces.map((x) => [x.id, x.file_name]));
    return {
      title: p.title,
      today: t,
      analysis: analysis?.data ?? null,
      pieces: p.pieces,
      attention: analysis?.data?.summary_short
        ? buildAttention({ analysis: analysis.data, coverage: analysis.coverage, today: t, documentNames: names, deadlines: p.deadlines.map((d) => ({ ...d, ai_key: d.ai_key ?? null })) as never })
        : null,
      available: p.available,
      processing: null,
      rights: { owner: p.isOwner, assistant: true, automations: true },
    };
  }, [analysis, p.available, p.deadlines, p.isOwner, p.pieces, p.title]);

  const remember = useCallback(
    async (q: string, a: string) => {
      await supabase.from("assistant_turns").insert([
        { user_id: p.ownerId, dossier_id: p.dossierId, author: "vous", body: q.slice(0, 4000) },
        { user_id: p.ownerId, dossier_id: p.dossierId, author: "ia", body: a.slice(0, 4000) || "…" },
      ]);
    },
    [p.dossierId, p.ownerId],
  );

  const confirm = useCallback(
    async (a: PendingAction): Promise<string> => {
      if (a.kind === "rappel") {
        const date = /^rappel:(\d{4}-\d{2}-\d{2})$/.exec(a.id)?.[1];
        if (!date || date < today()) return "Date de rappel invalide ou passée : rien n’a été enregistré.";
        // « le 10/01/2027 de répondre au bailleur » → « Répondre au bailleur » (la date est déjà celle de l'échéance).
        const brut = (a.detail || "").replace(/[\u0000-\u001f]/g, " ").replace(/^\s*(le\s+)?\d{1,2}\/\d{1,2}(\/\d{2,4})?\s*(de\s+|d['’]\s*)?/i, "").trim();
        const titre = (brut.charAt(0).toUpperCase() + brut.slice(1)).slice(0, 120) || "Rappel";
        const { error } = await supabase.from("dossier_deadlines").insert({ dossier_id: p.dossierId, user_id: p.ownerId, title: titre, due_date: date, description: "Rappel créé depuis ClairDossier IA, après votre confirmation." });
        if (error) return "Le rappel n’a pas pu être enregistré. Réessayez.";
        p.onChanged?.();
        return `Enregistré : rappel du ${date.split("-").reverse().join("/")} ajouté aux échéances de ce dossier.`;
      }
      const plan = planificationDe(a.workflow);
      if (!plan) return "Cette automatisation n’est pas encore disponible. Vous pouvez demander un bilan régulier de vos dossiers, ou une alerte avant vos échéances.";
      const { error } = await supabase.rpc("create_client_automation", { p_action: plan.action, p_frequence: plan.frequence, p_jour: plan.jour, p_heure: plan.heure });
      if (error) return /SUBSCRIPTION_REQUIRED/.test(error.message) ? "Un abonnement actif est nécessaire pour programmer une automatisation." : "L’automatisation n’a pas pu être enregistrée. Réessayez.";
      return `Enregistré : ${a.title}. Elle s’exécute côté serveur, même application fermée ; vous la retrouvez dans Mon compte, où vous pouvez la suspendre ou l’annuler.`;
    },
    [p],
  );

  if (!p.isOwner || history === null) return null;
  return (
    <IntelligenceLauncher
      initial={history}
      suggestions={suggestions(ctx)}
      onFile={p.onFile}
      onConfirm={confirm}
      transport={async (m, onProgress) => {
        // Moteur local (fonction « assistant » de l'installation, qui écrit elle-même l'historique) quand il est prêt
        // et que ce dossier n'est pas en pause ; sinon, ou s'il refuse, règles exécutées dans ce navigateur. Jamais de relais externe.
        let occupe = false;
        const actif = moteur?.mode === "sur_site" && moteur.reglage?.dossierActive === true;
        if (actif && moteurPret(moteur)) {
          const body = { dossier_id: p.dossierId, message: m, available: p.available };
          // Réponse diffusée d'abord. Flux rompu avant tout texte : repli silencieux sur l'appel habituel ;
          // après : on garde ce qui est arrivé (le serveur termine et enregistre la réponse de son côté).
          const flux = await diffuse(body, onProgress);
          if (flux.kind === "reply") return flux.reply;
          occupe = flux.kind === "refused" && flux.code === "moteur_occupe";
          if (flux.kind === "failed" && flux.partial) return { text: flux.partial, steps: [], sources: [], files: [], confirm: [], notice: "La réponse a été interrompue avant la fin. Reposez votre question dans un instant." };
          if (flux.kind === "failed") {
            const { data, error } = await supabase.functions.invoke("assistant", { body });
            if (!error && data && typeof data === "object" && typeof (data as Reply).text === "string") return data as Reply;
          }
        }
        const r = runAssistant(m, ctx);
        void remember(m, r.text);
        // Panne, refus ou moteur occupé : dit clairement, la réponse par règles reste donnée.
        const cause = occupe ? "Une analyse est en cours : réessayez dans quelques minutes" : ANALYSE_INDISPONIBLE;
        return actif ? { ...r, notice: `${cause}. Réponse établie à partir des résultats existants.` } : r;
      }}
    />
  );
}
