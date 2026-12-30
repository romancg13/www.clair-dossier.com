import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { applyOverrides, type AnalysisData, type CoverageInfo, type EventOverride } from "../../../supabase/functions/_shared/analysis-model.ts";
import { AnalysisView } from "./AnalysisView";
import { ChronologyEditor } from "./ChronologyEditor";
import { firstResults, unreadPieces, type ExtractionRow } from "../../lib/ai-first-results";
import { ANALYSE_INDISPONIBLE, erreurAnalyse, lireAnalyse, moteurPret, type AnalyseLocale } from "../../lib/analyse-locale";
import { PAUSE_LIMITE, decomptePieces, empreinteSynthese, garder, piecesEnPause, relireSynthese } from "../../lib/suivi-analyse";

/**
 * Analyse d'un dossier — conteneur branché sur Supabase (RLS titulaire / admin) :
 *   - résultats existants, corrections append-only et exports : toujours accessibles ;
 *   - état réel du moteur local (RPC moteur_etat, migration 20261230100000) ;
 *   - installation sur site seulement : pause, reprise et lecture des pièces non lues
 *     (migration 20261230110000 ; commandes masquées tant qu'elle est absente).
 * Aucun accord de transmission n'est demandé : aucune pièce ne part vers une IA externe.
 * Si le moteur documentaire n'est pas installé en base, le panneau ne s'affiche pas.
 */

export type AiProgress = {
  processing: boolean;
  detail: string | null;
  /** Analyse possible sur ce dossier : installation sur site, sans pause. */
  enabled: boolean;
  /** Lecture suspendue : « essai » épuisé, sinon « limite » (limite mensuelle, pause, moteur absent ou en panne). */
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

/** Usage du mois et plafonds de l'offre (RPC get_my_ai_quota, migration 20261118) — null si indisponible. */
type QuotaRow = { pages_limit: number | null; actions_limit: number | null; pages_used: number; actions_used: number };
type JobRow = { id: string; kind: "extract" | "consolidate" | "render"; status: string; last_error: string | null; updated_at: string | null; document_id: string | null };
type AnalysisRow = { revision: number; created_at: string; cost_cents: number | string; coverage: CoverageInfo; data: AnalysisData };
type OverrideRow = Omit<EventOverride, "author"> & { author_role: "titulaire" | "equipe" };

/** Suivi en direct : assez court pour que la première pièce lue paraisse aussitôt. */
const POLL_MS = 3_000;

export function AiPanel({ dossierId, ownerId, canManage, isAdmin, closed, pieceCount, pieceIds, documentNames, onProgress, onPublished }: Props) {
  const [available, setAvailable] = useState<boolean | null>(null);
  // Ancien réglage du dossier : conservé en base comme historique, il n'ouvre plus aucun traitement.
  const [dejaTraite, setDejaTraite] = useState(false);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [extracted, setExtracted] = useState(0);
  // Lectures pièce par pièce (premiers résultats) ; affichées seulement en publication automatique.
  const [extractions, setExtractions] = useState<ExtractionRow[]>([]);
  const [autoReview, setAutoReview] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisRow | null>(null);
  const [overrides, setOverrides] = useState<OverrideRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaRow | null>(null);
  const [moteur, setMoteur] = useState<AnalyseLocale | null>(null);

  // Suivi allégé : pendant le traitement, le contenu de la synthèse (volumineux) n'est relu que s'il a pu changer.
  const suivi = useRef<{ dossier: string; enCours: boolean; empreinte: string } | null>(null);

  const load = useCallback(async () => {
    const s = await supabase.from("dossier_ai_settings").select("enabled_at").eq("dossier_id", dossierId).maybeSingle();
    if (s.error) {
      setAvailable(false);
      return;
    }
    setDejaTraite(Boolean((s.data as { enabled_at: string | null } | null)?.enabled_at));
    const leger = suivi.current?.dossier === dossierId && suivi.current.enCours;
    const [j, x, a, o, xr, rm, etat, qr] = await Promise.all([
      supabase.from("ai_jobs").select("id,kind,status,last_error,updated_at,document_id").eq("dossier_id", dossierId).order("created_at", { ascending: false }).limit(400),
      supabase.from("ai_extractions").select("id", { count: "exact", head: true }).eq("dossier_id", dossierId).in("status", ["ok", "unsupported"]),
      supabase.from("ai_analyses").select(leger ? "revision,created_at,cost_cents,coverage" : "revision,created_at,cost_cents,coverage,data").eq("dossier_id", dossierId).order("revision", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("ai_event_overrides").select("event_key,retained_date,label,hidden,reason,author_role,created_at").eq("dossier_id", dossierId).order("created_at"),
      supabase.from("ai_extractions").select("document_id,status,error,created_at,doc_type:data->>document_type,summary:data->>summary,dates:data->dates").eq("dossier_id", dossierId).order("created_at", { ascending: false }).limit(60),
      supabase.from("dossier_ai_settings").select("review_mode").eq("dossier_id", dossierId).maybeSingle(),
      lireAnalyse((nom, args) => supabase.rpc(nom, args), dossierId),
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
    setMoteur(garder(etat));
    if (qr) {
      const row = Array.isArray(qr.data) ? (qr.data[0] as QuotaRow | undefined) : (qr.data as QuotaRow | null);
      setQuota(garder(qr.error ? null : row ?? null));
    }
    // En dernier : le panneau n'apparaît qu'avec son état réel, jamais avec un état provisoire.
    setAvailable(true);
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
  const surSite = moteur?.mode === "sur_site";
  const reglage = moteur?.reglage ?? null;
  const actif = surSite && reglage?.dossierActive === true;
  const pret = moteurPret(moteur);
  const detail = !actif
    ? null
    : !pret
      ? ANALYSE_INDISPONIBLE
      : budgetPaused
        ? `${PAUSE_LIMITE} ${decomptePieces(read, pieceCount) ?? ""}`.trim()
        : reading
          ? `${Math.min(extracted, pieceCount)}/${pieceCount} pièce${pieceCount > 1 ? "s" : ""} lue${pieceCount > 1 ? "s" : ""} — l’analyse suit`
          : hasOpen
            ? "Analyse et préparation de vos documents en cours."
            : null;

  const paused = !actif || !pret ? "limite" : budgetPaused ? (essai ? "essai" : "limite") : null;
  useEffect(() => {
    onProgress?.({ processing: actif && pret && hasOpen, detail, enabled: actif, paused });
  }, [actif, pret, hasOpen, detail, paused, onProgress]);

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
  const unread = useMemo(() => unreadPieces(extractions, documentNames), [extractions, documentNames]);

  /** Pause, reprise ou lecture des pièces non lues : commandes de l'installation sur site, refusées par la base ailleurs. */
  const commander = async (nom: "analyse_dossier_regler" | "analyse_lancer", args: { p_dossier: string; p_active?: boolean }) => {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.rpc(nom, args);
    if (e) setError(erreurAnalyse(e.message));
    await load();
    setBusy(false);
  };

  const saveOverride = async (eventKey: string, change: { retained_date: string | null; hidden: boolean; reason: string }) => {
    const { error: e } = await supabase.from("ai_event_overrides").insert({ dossier_id: dossierId, user_id: ownerId, event_key: eventKey, ...change });
    if (e) throw e;
    await load();
  };

  if (available !== true) return null;
  // Offre hébergée, dossier jamais analysé : rien à montrer ici (l'explication est dans Mon compte).
  if (!isAdmin && !surSite && !dejaTraite && !analysis) return null;
  const reglable = surSite && !closed && reglage?.peutReglerDossier === true;
  // Le réglage du compte prime : un dossier ne peut pas être repris seul pendant la pause générale.
  const dossierEnPause = reglage?.compteActive === true && reglage.dossierActive === false;
  const bouton = "inline-flex min-h-11 items-center rounded-full border hairline-strong bg-white px-4 py-2 text-xs font-semibold text-navy-900 transition-colors hover:border-gold-500 disabled:opacity-60";

  return (
    <div className="space-y-5">
      <section aria-labelledby="ai-panel-title" className="rounded-2xl border hairline bg-cream-50/60 p-5 sm:p-6">
        <h3 id="ai-panel-title" className="font-display text-lg text-navy-900">
          Analyse du dossier
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          {closed
            ? "Dossier clôturé : aucune nouvelle analyse. Les résultats existants restent accessibles."
            : moteur === null
              ? "État de l'analyse non disponible. Les résultats existants et les fonctions manuelles restent accessibles."
              : !surSite
                ? "Les résultats existants restent accessibles. Aucune pièce n'est transmise à une IA externe ; une nouvelle analyse exige une installation sur les serveurs de votre entreprise."
                : !pret
                  ? `${ANALYSE_INDISPONIBLE}. Les résultats existants et les fonctions manuelles restent accessibles.`
                  : actif
                    ? "Vos pièces sont lues sur les serveurs de votre entreprise. Les documents produits doivent être vérifiés."
                    : dossierEnPause
                      ? "Analyse en pause sur ce dossier : les nouvelles pièces ne sont pas lues."
                      : reglage
                        ? "Analyse en pause pour toute l'organisation (réglage dans Mon compte) : les nouvelles pièces ne sont pas lues."
                        : "Les nouvelles pièces ne sont pas lues sur ce dossier."}
        </p>
        <p role="status" className="mt-2 font-mono text-xs text-gold-700 empty:hidden">
          {pret ? detail : null}
        </p>
        {actif && quota && quota.pages_limit !== null && quota.pages_limit > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            Pages incluses ce mois-ci : {Math.min(quota.pages_used, quota.pages_limit)} / {quota.pages_limit} utilisées
            {quota.actions_limit !== null && quota.actions_limit > 0
              ? ` · questions à l’assistant : ${Math.min(quota.actions_used, quota.actions_limit)} / ${quota.actions_limit}`
              : ""}
          </p>
        )}
        {reglable && (
          <div className="mt-4 flex flex-wrap gap-2" aria-busy={busy}>
            {actif && pret && !hasOpen && pieceCount > extracted && (
              <button type="button" onClick={() => void commander("analyse_lancer", { p_dossier: dossierId })} disabled={busy} className={bouton}>
                Analyser les pièces non lues
              </button>
            )}
            {(actif || dossierEnPause) && (
              <button type="button" onClick={() => void commander("analyse_dossier_regler", { p_dossier: dossierId, p_active: !actif })} disabled={busy} className={bouton}>
                {actif ? "Mettre l'analyse en pause" : "Reprendre l'analyse"}
              </button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {actif && pret && analysis && !analysis.data?.summary_short && !hasOpen && (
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
            {failed.length} étape{failed.length > 1 ? "s" : ""} n'{failed.length > 1 ? "ont" : "a"} pas pu aboutir après plusieurs tentatives ; les résultats déjà fiables restent disponibles.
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
