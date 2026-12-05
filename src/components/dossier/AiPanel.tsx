import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { applyOverrides, type AnalysisData, type CoverageInfo, type EventOverride } from "../../../supabase/functions/_shared/analysis-model.ts";
import { AnalysisView } from "./AnalysisView";
import { ChronologyEditor } from "./ChronologyEditor";
import { firstResults, unreadPieces, type ExtractionRow } from "../../lib/ai-first-results";
import { PAUSE_LIMITE, decomptePieces, empreinteSynthese, garder, piecesEnPause, relireSynthese } from "../../lib/suivi-analyse";

/**
 * Traitement automatique d'un dossier (moteur documentaire IA, migration
 * 20261023120000) — conteneur branché sur Supabase (RLS titulaire / admin) :
 *   - activation explicite et traçable par le titulaire (RPC enable_ai_processing),
 *   - état réel (pièces lues / total, consolidation, pause, erreur),
 *   - dashboard interactif sourcé et chronologie éditable (corrections append-only).
 * Si la migration n'est pas appliquée, le panneau ne s'affiche pas.
 */

/** Version des conditions acceptées à l'activation (journalisée en base). */
export const AI_TERMS_VERSION = "ia-2026-11";

export type AiProgress = {
  processing: boolean;
  detail: string | null;
  enabled: boolean;
  /** Lecture suspendue : limite mensuelle atteinte, ou essai gratuit épuisé (jamais renouvelé). */
  paused: "limite" | "essai" | null;
};

type Props = {
  dossierId: string;
  ownerId: string;
  canManage: boolean;
  isAdmin: boolean;
  closed: boolean;
  pieceCount: number;
  /** Pièces encore présentes (hors corbeille) : seules leurs pauses comptent. */
  pieceIds: readonly string[];
  documentNames: Record<string, string>;
  onProgress?: (p: AiProgress) => void;
  onPublished?: () => void;
};

type Settings = { enabled_at: string | null; terms_version: string | null };
/** Usage du mois et plafonds de l'offre (RPC get_my_ai_quota, migration 20261118) — null si indisponible. */
type QuotaRow = { pages_limit: number | null; actions_limit: number | null; pages_used: number; actions_used: number };
type JobRow = { id: string; kind: "extract" | "consolidate" | "render"; status: string; last_error: string | null; updated_at: string | null; document_id: string | null };
type AnalysisRow = { revision: number; created_at: string; cost_cents: number | string; coverage: CoverageInfo; data: AnalysisData };
type OverrideRow = Omit<EventOverride, "author"> & { author_role: "titulaire" | "equipe" };

/** Suivi en direct : assez court pour que la première pièce lue paraisse aussitôt. */
const POLL_MS = 3_000;

const ERRORS: Record<string, string> = {
  SUBSCRIPTION_REQUIRED: "Un abonnement actif est nécessaire pour activer le traitement automatique.",
  FORBIDDEN: "Seul le titulaire du dossier peut activer ce traitement.",
  DOSSIER_CLOTURE: "Le dossier est clôturé : rouvrez-le pour activer le traitement.",
  AUTH_REQUIRED: "Connectez-vous pour continuer.",
  ANALYSE_FERMEE: "L'analyse automatique n'est pas encore ouverte pour votre compte.",
};

export function AiPanel({ dossierId, ownerId, canManage, isAdmin, closed, pieceCount, pieceIds, documentNames, onProgress, onPublished }: Props) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [extracted, setExtracted] = useState(0);
  // Lectures pièce par pièce (premiers résultats) ; affichées seulement en publication automatique.
  const [extractions, setExtractions] = useState<ExtractionRow[]>([]);
  const [autoReview, setAutoReview] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisRow | null>(null);
  const [overrides, setOverrides] = useState<OverrideRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [quota, setQuota] = useState<QuotaRow | null>(null);
  // Interrupteur serveur (20261128120000) et acceptation par compte ; null si la migration est absente.
  const [account, setAccount] = useState<{ gateAllows: boolean; enabled: boolean } | null>(null);

  // Suivi allégé : pendant le traitement, le contenu de la synthèse (volumineux) n'est relu que s'il a pu changer.
  const suivi = useRef<{ dossier: string; enCours: boolean; empreinte: string } | null>(null);

  const load = useCallback(async () => {
    const s = await supabase.from("dossier_ai_settings").select("enabled_at,terms_version").eq("dossier_id", dossierId).maybeSingle();
    if (s.error) {
      setAvailable(false);
      return;
    }
    setAvailable(true);
    setSettings(garder<Settings | null>((s.data as Settings | null) ?? { enabled_at: null, terms_version: null }));
    const leger = suivi.current?.dossier === dossierId && suivi.current.enCours;
    const [j, x, a, o, xr, rm, acc, qr] = await Promise.all([
      supabase.from("ai_jobs").select("id,kind,status,last_error,updated_at,document_id").eq("dossier_id", dossierId).order("created_at", { ascending: false }).limit(400),
      supabase.from("ai_extractions").select("id", { count: "exact", head: true }).eq("dossier_id", dossierId).in("status", ["ok", "unsupported"]),
      supabase.from("ai_analyses").select(leger ? "revision,created_at,cost_cents,coverage" : "revision,created_at,cost_cents,coverage,data").eq("dossier_id", dossierId).order("revision", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("ai_event_overrides").select("event_key,retained_date,label,hidden,reason,author_role,created_at").eq("dossier_id", dossierId).order("created_at"),
      supabase.from("ai_extractions").select("document_id,status,error,created_at,doc_type:data->>document_type,summary:data->>summary,dates:data->dates").eq("dossier_id", dossierId).order("created_at", { ascending: false }).limit(60),
      supabase.from("dossier_ai_settings").select("review_mode").eq("dossier_id", dossierId).maybeSingle(),
      supabase.rpc("my_ai_account"),
      // Usage restant de l'offre : lecture du TITULAIRE uniquement (la RPC renvoie
      // le quota du compte connecté). Migration 20261118 absente → rien d'affiché.
      isAdmin ? Promise.resolve(null) : supabase.rpc("get_my_ai_quota"),
    ]);
    const travaux = (j.data as JobRow[] | null) ?? [];
    const enCours = travaux.some((t) => t.status === "queued" || t.status === "running");
    const entete = (a.data as unknown as AnalysisRow | null) ?? null;
    const empreinte = empreinteSynthese(entete, travaux);
    // undefined = synthèse affichée conservée (rien de nouveau, ou relecture impossible : nouvel essai au prochain passage).
    let synthese: AnalysisRow | null | undefined;
    if (!leger) synthese = entete;
    else if (a.error) synthese = undefined;
    else if (!entete) synthese = null;
    else if (relireSynthese(enCours, empreinte, suivi.current?.empreinte)) {
      const d = await supabase.from("ai_analyses").select("data").eq("dossier_id", dossierId).eq("revision", entete.revision).maybeSingle();
      synthese = d.error || !d.data ? undefined : { ...entete, data: (d.data as { data: AnalysisData }).data };
    }
    suivi.current = { dossier: dossierId, enCours, empreinte: synthese === undefined ? (suivi.current?.empreinte ?? "") : empreinte };
    setExtractions(garder(xr.error ? [] : ((xr.data as unknown as ExtractionRow[] | null) ?? [])));
    setAutoReview(!rm.error && (rm.data as { review_mode?: string } | null)?.review_mode === "auto");
    setJobs(garder(travaux));
    setExtracted(x.count ?? 0);
    if (synthese !== undefined) setAnalysis(garder(synthese));
    setOverrides(garder((o.data as OverrideRow[] | null) ?? []));
    const accRow = Array.isArray(acc.data) ? acc.data[0] : acc.data;
    setAccount(garder(acc.error || !accRow ? null : { gateAllows: accRow.gate_allows === true, enabled: accRow.enabled === true }));
    if (qr) {
      const row = Array.isArray(qr.data) ? (qr.data[0] as QuotaRow | undefined) : (qr.data as QuotaRow | null);
      setQuota(garder(qr.error ? null : row ?? null));
    }
  }, [dossierId, isAdmin]);

  // Rechargé à chaque nouvelle pièce : le traitement démarre côté serveur dès le dépôt.
  useEffect(() => {
    void load();
  }, [load, pieceCount]);

  const open = jobs.filter((j) => j.status === "queued" || j.status === "running");
  const hasOpen = open.length > 0;
  // Onglet du navigateur caché : aucune interrogation ; au retour, relecture immédiate puis reprise du suivi.
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  const wasHidden = useRef(hidden);
  useEffect(() => {
    if (wasHidden.current && !hidden && hasOpen) void load();
    wasHidden.current = hidden;
  }, [hidden, hasOpen, load]);
  // Suivi en direct tant que des travaux sont ouverts ; l'état vit en base (reprise après fermeture du navigateur).
  useEffect(() => {
    if (hidden) return;
    if (!hasOpen) return;
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [hidden, hasOpen, load]);

  // En pause : la dernière lecture d'au moins une pièce a été refusée pour limite atteinte (pièce par pièce),
  // ou la dernière synthèse l'a été sans synthèse aboutie depuis.
  const latest = (keep: (j: JobRow) => boolean) => jobs.filter(keep).reduce((max, j) => ((j.updated_at ?? "") > max ? (j.updated_at ?? "") : max), "");
  const budgetAt = latest((j) => j.kind === "consolidate" && j.status === "failed" && (j.last_error ?? "").startsWith("BUDGET"));
  const enLigne = new Set(pieceIds);
  const synthesePausee = budgetAt !== "" && budgetAt > latest((j) => j.kind === "consolidate" && j.status === "done");
  const budgetPaused = synthesePausee || piecesEnPause(jobs, enLigne) > 0;
  // Essai gratuit : jamais renouvelé (la reprise quotidienne l'exclut) — aucune reprise automatique à promettre.
  const essai =
    piecesEnPause(jobs, enLigne, "BUDGET: essai") > 0 ||
    (synthesePausee && jobs.some((j) => j.kind === "consolidate" && j.updated_at === budgetAt && (j.last_error ?? "").startsWith("BUDGET: essai")));
  const failed = jobs.filter((j) => j.status === "failed" && !(j.last_error ?? "").startsWith("BUDGET"));
  const reading = open.some((j) => j.kind === "extract");
  const read = Math.min(extracted, pieceCount);
  const detail = !settings?.enabled_at
    ? null
    : budgetPaused
      ? `${PAUSE_LIMITE} ${decomptePieces(read, pieceCount) ?? ""}`.trim()
      : reading
        ? `${Math.min(extracted, pieceCount)}/${pieceCount} pièce${pieceCount > 1 ? "s" : ""} lue${pieceCount > 1 ? "s" : ""} — l’analyse suit`
        : hasOpen
          ? "Analyse et préparation de vos documents en cours."
          : null;

  const paused = !settings?.enabled_at ? null : budgetPaused ? (essai ? "essai" : "limite") : null;
  useEffect(() => {
    onProgress?.({ processing: Boolean(settings?.enabled_at) && hasOpen, detail, enabled: Boolean(settings?.enabled_at), paused });
  }, [settings, hasOpen, detail, paused, onProgress]);

  // Rafraîchit documents et échéances de la page dès qu'une révision paraît (la PREMIÈRE comprise)
  // et à la fin des travaux (les documents sont publiés juste après l'analyse).
  const seen = useRef<{ revision: number | null; open: boolean } | null>(null);
  useEffect(() => {
    if (available !== true) return;
    const now = { revision: analysis?.revision ?? null, open: hasOpen };
    const before = seen.current;
    seen.current = now;
    if (before && (before.revision !== now.revision || (before.open && !now.open))) onPublished?.();
  }, [available, analysis, hasOpen, onPublished]);

  const history: EventOverride[] = useMemo(
    () => overrides.map((o) => ({ ...o, author: o.author_role === "equipe" ? "Équipe ClairDossier" : "Titulaire du dossier" })),
    [overrides],
  );
  const events = useMemo(() => applyOverrides(analysis?.data?.events ?? [], history), [analysis, history]);

  // Premiers résultats : seulement pendant le traitement, et jamais avant une relecture manuelle.
  const first = useMemo(
    () => (hasOpen && autoReview ? firstResults(extractions, documentNames, analysis?.created_at ?? null) : []),
    [hasOpen, autoReview, extractions, documentNames, analysis],
  );
  const unread = useMemo(() => (settings?.enabled_at ? unreadPieces(extractions, documentNames) : []), [settings, extractions, documentNames]);

  const toggle = async (enable: boolean) => {
    setBusy(true);
    setError(null);
    const { error: e } = enable
      ? await supabase.rpc("enable_ai_processing", { p_dossier: dossierId, p_terms_version: AI_TERMS_VERSION })
      : await supabase.rpc("disable_ai_processing", { p_dossier: dossierId });
    if (e) {
      const code = Object.keys(ERRORS).find((k) => e.message.includes(k));
      setError(code ? ERRORS[code] : "L'opération n'a pas abouti. Réessayez dans un instant.");
    }
    await load();
    setBusy(false);
  };

  const saveOverride = async (eventKey: string, change: { retained_date: string | null; hidden: boolean; reason: string }) => {
    const { error: e } = await supabase.from("ai_event_overrides").insert({ dossier_id: dossierId, user_id: ownerId, event_key: eventKey, ...change });
    if (e) throw e;
    await load();
  };

  if (available !== true) return null;
  // Tant que l'analyse n'est pas ouverte pour ce compte, rien n'est proposé au client (aucun bouton inutilisable).
  const gateAllows = account?.gateAllows === true;
  if (!isAdmin && !gateAllows && !settings?.enabled_at && !analysis) return null;

  return (
    <div className="space-y-5">
      <section aria-labelledby="ai-panel-title" className="rounded-2xl border hairline bg-cream-50/60 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id="ai-panel-title" className="font-display text-lg text-navy-900">
              Traitement automatique
            </h3>
            {/* Explication utile avant la première analyse ; ensuite, les résultats parlent d'eux-mêmes. */}
            {(!settings?.enabled_at || !analysis) && (
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                {settings?.enabled_at
                  ? "Vos pièces sont lues et consolidées automatiquement ; vos documents paraissent ici dès qu'ils sont prêts et sont actualisés à chaque nouvelle pièce."
                  : "Sur activation, ClairDossier lit vos pièces et prépare vos documents : résumé, tableau de bord, chronologie, dates, échéances et projets de relance."}
              </p>
            )}
            {detail && <p className="mt-2 font-mono text-xs text-gold-700">{detail}</p>}
            {settings?.enabled_at && quota && quota.pages_limit !== null && (
              <p className="mt-2 text-xs text-slate-500">
                Pages incluses ce mois-ci : {Math.min(quota.pages_used, quota.pages_limit)} / {quota.pages_limit} utilisées
                {quota.actions_limit !== null && quota.actions_limit > 0
                  ? ` · questions à l’assistant : ${Math.min(quota.actions_used, quota.actions_limit)} / ${quota.actions_limit}`
                  : ""}
              </p>
            )}
          </div>
          {canManage && settings?.enabled_at && (
            <button type="button" onClick={() => void toggle(false)} disabled={busy} className="rounded-full border hairline px-4 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-white disabled:opacity-60">
              Désactiver
            </button>
          )}
        </div>

        {!settings?.enabled_at && canManage && !closed && gateAllows && (
          <div className="mt-4 space-y-3">
            <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
              <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                {account?.enabled ? "Je demande aussi l'analyse des pièces déjà déposées dans ce dossier : leur contenu est transmis" : "Je demande le traitement automatique de ce dossier : le contenu des pièces déposées est transmis"} à notre prestataire
                d'intelligence artificielle (sous-traitant) pour produire des documents de travail. Ces documents sont générés
                par intelligence artificielle, doivent être vérifiés et ne constituent pas un conseil juridique. Je peux désactiver ce traitement à
                tout moment ; les pièces ajoutées ensuite ne seront plus lues.
              </span>
            </label>
            <button type="button" onClick={() => void toggle(true)} disabled={!consent || busy} className="rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800 disabled:opacity-50">
              {busy ? "Activation…" : account?.enabled ? "Analyser les pièces déjà déposées" : "Activer le traitement automatique"}
            </button>
          </div>
        )}
        {!settings?.enabled_at && (!canManage || closed) && (
          <p className="mt-3 text-sm text-slate-500">{closed ? "Dossier clôturé : aucun traitement." : "Le traitement automatique n'est pas activé sur ce dossier."}</p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {settings?.enabled_at && analysis && !analysis.data?.summary_short && !hasOpen && (
          <p className="mt-3 text-sm text-amber-800">
            Aucune pièce de ce dossier n'a pu être lue. Déposez vos documents eux-mêmes, en PDF, image (JPG, PNG), Word ou texte : l'analyse
            reprend automatiquement.
          </p>
        )}
        {unread.length > 0 && analysis?.data?.summary_short && (
          <div className="mt-3 text-sm text-amber-800">
            <p>
              {unread.length} pièce{unread.length > 1 ? "s" : ""} n'{unread.length > 1 ? "ont" : "a"} pas pu être lue{unread.length > 1 ? "s" : ""} ; le reste du dossier est analysé normalement.
            </p>
            <ul className="mt-1 list-disc pl-5">
              {unread.map((u) => (
                <li key={u.id}>
                  {u.name} — {u.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        {failed.length > 0 && !hasOpen && (
          <p className="mt-3 text-sm text-amber-800">
            {failed.length} étape{failed.length > 1 ? "s" : ""} n'{failed.length > 1 ? "ont" : "a"} pas pu aboutir après plusieurs tentatives ; les résultats déjà fiables restent disponibles et l'équipe ClairDossier est informée.
          </p>
        )}
        {isAdmin && failed.length > 0 && (
          <details className="mt-3 text-xs text-slate-600">
            <summary className="cursor-pointer font-semibold">Diagnostic (administration)</summary>
            <ul className="mt-2 space-y-1">
              {failed.map((j) => (
                <li key={j.id}>
                  {j.kind} — {j.last_error ?? "erreur inconnue"}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {first.length > 0 && (
        <section aria-labelledby="ai-first-title" aria-live="polite" className="rounded-2xl border hairline-gold bg-white p-5 shadow-card sm:p-6">
          <h3 id="ai-first-title" className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
            Premiers résultats
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Lecture pièce par pièce, générée par intelligence artificielle, à vérifier. La synthèse du dossier et vos documents suivent dans quelques instants.
          </p>
          <ul className="mt-4 space-y-4">
            {first.map((r) => (
              <li key={r.id} className="border-l-2 border-gold-500/50 pl-4">
                <p className="text-sm font-medium text-navy-900">
                  {r.name}
                  {r.type && <span className="ml-2 font-normal text-slate-500">· {r.type}</span>}
                </p>
                {r.summary && <p className="mt-1 text-sm leading-relaxed text-slate-700">{r.summary}</p>}
                {r.deadlines.map((d) => (
                  <p key={`${d.date}-${d.label}`} className="mt-1 text-xs text-navy-900">
                    <span className="font-mono text-gold-700">{d.date}</span> — {d.label}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      {analysis?.data?.summary_short && (
        <section className="rounded-2xl border hairline bg-white p-5 shadow-card sm:p-6">
          <AnalysisView
            analysis={analysis.data}
            coverage={analysis.coverage}
            revision={analysis.revision}
            createdAt={analysis.created_at}
            today={new Date().toLocaleDateString("sv-SE")}
            documentNames={documentNames}
            costLabel={isAdmin ? `Coût estimé de cette révision : ${(Number(analysis.cost_cents) / 100).toFixed(2)} €.` : null}
          />
        </section>
      )}
      {events.length > 0 && <ChronologyEditor events={events} history={history} documentNames={documentNames} canEdit={canManage && !closed} onSave={saveOverride} />}
    </div>
  );
}
