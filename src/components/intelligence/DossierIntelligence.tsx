// Max — ClairDossier Intelligence dans la page dossier ORIGINALE (Supabase) : UN seul bouton « Max », dans
// l'en-tête du dossier (visible depuis les trois onglets), même composant que la démonstration. Données lues sous RLS (titulaire seulement) ; les actions
// confirmées sont réellement écrites en base : échéance du dossier, ou automatisation exécutée par la base.
// Activé par le build VITE_INTELLIGENCE=1 (inerte sans la migration 20261126120000).
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { signDocument } from "../../lib/document-links";
import { streamAssistant, type StreamOutcome } from "../../lib/assistant-stream";
import { IntelligenceLauncher, type IntelligenceProgress } from "./IntelligencePanel";
import { StudioPanel } from "./StudioPanel";
import { confirmerArtefact } from "../../lib/studio";
import { runAssistant, suggestions, type AutomationRef, type Context, type DeadlineRef, type DossierOverview, type PendingAction, type Reply, type Source } from "../../../supabase/functions/_shared/intelligence/core.ts";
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
  /** Commande rapide : demande pré-remplie dans le champ du panneau (jamais envoyée d'office). */
  draft?: string | null;
  onDraftDone?: () => void;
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
  // Assistant avec modèle côté serveur : seulement si l'analyse est ouverte pour ce compte et acceptée.
  const [serveur, setServeur] = useState(false);
  // Moteur de la dernière réponse : sans serveur avec modèle, ce sont les règles locales.
  const [moteur, setMoteur] = useState<"ia" | "regles">("regles");
  // Max : catégories des pièces, échéances (avec identifiant), automatisations, vue d'ensemble des dossiers.
  // Lecture sous RLS ; table ou fonction absente : la donnée manque (null), Max le dit, rien n'échoue.
  const [extra, setExtra] = useState<{ categories: Record<string, string | null> | null; deadlines: DeadlineRef[] | null; automations: AutomationRef[] | null; overview: DossierOverview[] | null }>({ categories: null, deadlines: null, automations: null, overview: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!p.isOwner) return;
    let live = true;
    void (async () => {
      const [a, h, acc] = await Promise.all([
        supabase.from("ai_analyses").select("coverage,data").eq("dossier_id", p.dossierId).order("revision", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("assistant_turns").select("author,body").eq("dossier_id", p.dossierId).order("created_at", { ascending: true }).limit(40),
        supabase.rpc("my_ai_account"),
      ]);
      if (!live) return;
      // Analyse vide (aucune pièce lisible) = pas d'analyse : jamais transmise aux outils de l'assistant.
      const row = a.error ? null : (a.data as { coverage: CoverageInfo; data: unknown } | null);
      const data = usableAnalysis(row?.data);
      setAnalysis(row && data ? { coverage: row.coverage, data } : null);
      setHistory(h.error ? [] : ((h.data ?? []) as { author: "vous" | "ia"; body: string }[]).map((t) => ({ from: t.author, text: t.body })));
      const compte = Array.isArray(acc.data) ? acc.data[0] : acc.data;
      setServeur(!acc.error && compte?.gate_allows === true && compte?.enabled === true);
    })();
    return () => {
      live = false;
    };
  }, [p.dossierId, p.isOwner]);

  useEffect(() => {
    if (!p.isOwner) return;
    let live = true;
    void (async () => {
      const [docs, dl, au, ov] = await Promise.all([
        supabase.from("dossier_documents").select("id,category").eq("dossier_id", p.dossierId).eq("kind", "piece").is("deleted_at", null).limit(500),
        supabase.from("dossier_deadlines").select("id,title,due_date,done").eq("dossier_id", p.dossierId).limit(200),
        supabase.from("client_automations").select("id,title,status,frequence,jour,heure").neq("status", "annulee").limit(50),
        supabase.rpc("max_dossiers_overview"),
      ]);
      if (!live) return;
      setExtra({
        categories: docs.error ? null : Object.fromEntries(((docs.data ?? []) as { id: string; category: string | null }[]).map((d) => [d.id, d.category])),
        deadlines: dl.error ? null : ((dl.data ?? []) as DeadlineRef[]),
        automations: au.error ? null : ((au.data ?? []) as AutomationRef[]),
        overview: ov.error ? null : ((ov.data ?? []) as DossierOverview[]),
      });
    })();
    return () => {
      live = false;
    };
  }, [p.dossierId, p.isOwner, version]);

  const ctx: Context = useMemo(() => {
    const t = today();
    const names = Object.fromEntries(p.pieces.map((x) => [x.id, x.file_name]));
    return {
      title: p.title,
      today: t,
      analysis: analysis?.data ?? null,
      pieces: extra.categories ? p.pieces.map((x) => ({ ...x, category: extra.categories?.[x.id] ?? null })) : p.pieces,
      attention: analysis?.data?.summary_short
        ? buildAttention({ analysis: analysis.data, coverage: analysis.coverage, today: t, documentNames: names, deadlines: p.deadlines.map((d) => ({ ...d, ai_key: d.ai_key ?? null })) as never })
        : null,
      available: p.available,
      processing: null,
      overview: extra.overview,
      deadlines: extra.deadlines,
      automations: extra.automations,
      // Réponses calculées ici, sur l’appareil : moteur par règles (la réponse du serveur porte son propre moteur).
      fournisseur: "regles",
      rights: { owner: p.isOwner, assistant: true, automations: true },
    };
  }, [analysis, extra, p.available, p.deadlines, p.isOwner, p.pieces, p.title]);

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
      if (a.kind === "artefact") return confirmerArtefact(p.dossierId, p.title, a);
      const max = await confirmMax(p.dossierId, a);
      if (max !== null) {
        setVersion((v) => v + 1);
        if (a.kind === "tache" || a.kind === "echeance") p.onChanged?.();
        return max;
      }
      if (a.kind === "rappel") {
        const date = /^rappel:(\d{4}-\d{2}-\d{2})$/.exec(a.id)?.[1];
        if (!date || date < today()) return "Date de rappel invalide ou passée : rien n’a été enregistré.";
        // « le 10/01/2027 de répondre au bailleur » → « Répondre au bailleur » (la date est déjà celle de l'échéance).
        const brut = (a.detail || "").replace(/[\u0000-\u001f]/g, " ").replace(/^\s*(le\s+)?\d{1,2}\/\d{1,2}(\/\d{2,4})?\s*(de\s+|d['’]\s*)?/i, "").trim();
        const titre = (brut.charAt(0).toUpperCase() + brut.slice(1)).slice(0, 120) || "Rappel";
        const { error } = await supabase.from("dossier_deadlines").insert({ dossier_id: p.dossierId, user_id: p.ownerId, title: titre, due_date: date, description: "Rappel créé par Max, après votre confirmation." });
        if (error) return "Le rappel n’a pas pu être enregistré. Réessayez.";
        p.onChanged?.();
        return `Enregistré : rappel du ${date.split("-").reverse().join("/")} ajouté aux échéances de ce dossier.`;
      }
      const plan = planificationDe(a.workflow);
      if (!plan) return "Cette automatisation n’est pas encore disponible. Vous pouvez demander un bilan régulier de vos dossiers, ou une alerte avant vos échéances.";
      const { error } = await supabase.rpc("create_client_automation", { p_action: plan.action, p_frequence: plan.frequence, p_jour: plan.jour, p_heure: plan.heure });
      if (error) return /SUBSCRIPTION_REQUIRED/.test(error.message) ? "Un abonnement actif est nécessaire pour programmer une automatisation." : "L’automatisation n’a pas pu être enregistrée. Réessayez.";
      return `Enregistré : ${a.title}. Elle s’exécute sur nos serveurs, même application fermée ; vous la retrouvez dans Mon compte, où vous pouvez la suspendre ou l’annuler.`;
    },
    [p],
  );

  // Source citée : la pièce s'ouvre par un lien signé de 5 minutes (RLS du titulaire), jamais un lien durable.
  const openSource = useCallback(async (s: Source) => {
    if (!s.document_id) return;
    const { data } = await supabase.from("dossier_documents").select("file_path").eq("id", s.document_id).eq("dossier_id", p.dossierId).maybeSingle();
    const link = await signDocument((data as { file_path?: string } | null)?.file_path, 300);
    if (link.status === "ok") window.open(link.url, "_blank", "noopener,noreferrer");
  }, [p.dossierId]);

  if (!p.isOwner || history === null) return null;
  return (
    <>
    <StudioPanel dossierId={p.dossierId} dossierTitre={p.title} />
    <IntelligenceLauncher
      moteur={moteur}
      initial={history}
      onSource={(s) => void openSource(s)}
      draft={p.draft}
      onDraftDone={p.onDraftDone}
      suggestions={suggestions(ctx)}
      onFile={p.onFile}
      onConfirm={confirm}
      transport={async (m, onProgress) => {
        // Serveur avec modèle (fonction Edge « assistant », qui écrit lui-même l'historique) quand il est ouvert
        // pour ce compte ; sinon, ou s'il refuse (409 : réglages, interrupteur, abonnement), règles locales.
        if (serveur) {
          const body = { dossier_id: p.dossierId, message: m, available: p.available };
          // Réponse diffusée d'abord. Flux rompu avant tout texte : repli silencieux sur l'appel habituel ;
          // après : on garde ce qui est arrivé (le serveur termine et enregistre la réponse de son côté).
          const flux = await diffuse(body, onProgress);
          if (flux.kind === "reply") { setMoteur("ia"); return flux.reply; }
          if (flux.kind === "failed" && flux.partial) return { text: flux.partial, steps: [], sources: [], files: [], confirm: [], notice: "La réponse a été interrompue avant la fin. Reposez votre question dans un instant." };
          if (flux.kind === "failed") {
            const { data, error } = await supabase.functions.invoke("assistant", { body });
            if (!error && data && typeof data === "object" && typeof (data as Reply).text === "string") { setMoteur("ia"); return data as Reply; }
          }
        }
        const r = runAssistant(m, ctx);
        setMoteur("regles");
        void remember(m, r.text);
        return r;
      }}
    />
    </>
  );
}

/**
 * Actions préparées par Max (20261203), enregistrées par les fonctions réservées au titulaire (idempotentes :
 * l'identifiant de l'action est la clé). null : action d'un autre type (rappel, automatisation : traitées plus haut).
 */
async function confirmMax(dossierId: string, a: PendingAction): Promise<string | null> {
  if (a.kind === "classement") {
    if (!a.changes?.length) return "Rien à classer.";
    const { data, error } = await supabase.rpc("max_classer_pieces", { p_dossier: dossierId, p_changes: a.changes, p_idem: a.id, p_confirme: !a.auto });
    if (error) return "Le classement n’a pas pu être appliqué : rien n’a été modifié.";
    const n = typeof data === "number" ? data : 0;
    return n ? `Classé : ${n} pièce${n > 1 ? "s" : ""}. Vous pouvez changer chaque catégorie dans l’onglet des pièces.` : "Ces pièces étaient déjà classées.";
  }
  if (a.kind === "tache" || a.kind === "echeance") {
    if (!a.date) return "Date manquante : rien n’a été enregistré.";
    const { error } = await supabase.rpc("max_echeance", { p_dossier: dossierId, p_titre: a.detail.slice(0, 120), p_date: a.date, p_idem: a.id, p_deadline: a.deadline_id ?? null, p_tache: a.kind === "tache" });
    if (error) return /DATE_INVALIDE/.test(error.message) ? "Date passée ou invalide : rien n’a été enregistré." : "L’échéance n’a pas pu être enregistrée. Réessayez.";
    return `Enregistré : ${a.deadline_id ? "échéance déplacée" : a.kind === "tache" ? "tâche ajoutée" : "échéance ajoutée"} au ${a.date.split("-").reverse().join("/")}.`;
  }
  if (a.kind === "pause") {
    if (!a.automation_id) return "Automatisation introuvable : rien n’a été modifié.";
    const { error } = await supabase.rpc("set_client_automation_status", { p_id: a.automation_id, p_op: "suspendre" });
    return error ? "La mise en pause a échoué : rien n’a été modifié." : "En pause. Vous pouvez la reprendre dans Mon compte.";
  }
  if (a.kind === "memoire") {
    if (!a.memoire) return "Rien à retenir.";
    const body = a.memoire.body.slice(0, 200);
    // Une seule entreprise et un seul métier : la nouvelle valeur remplace l'ancienne.
    if (a.memoire.kind === "entreprise" || a.memoire.kind === "metier") {
      const { data: maj, error: e } = await supabase.from("max_profil").update({ body }).eq("kind", a.memoire.kind).select("id");
      if (!e && maj?.length) return "Retenu. Vous pouvez le modifier ou l’effacer dans Mon compte.";
    }
    const { error } = await supabase.from("max_profil").insert({ kind: a.memoire.kind, body });
    if (!error || /duplicate|unique/.test(error.message)) return "Retenu. Vous pouvez le modifier ou l’effacer dans Mon compte.";
    return /PROFIL_PLEIN/.test(error.message) ? "Mémoire pleine (30 éléments) : effacez-en un dans Mon compte." : "Je n’ai pas pu l’enregistrer. Réessayez.";
  }
  return null;
}
