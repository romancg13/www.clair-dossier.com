import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { zipSync } from "fflate";
import { safeEntryName } from "../lib/deliverables-zip";
import { pendantDepot } from "../lib/pwa";
import { Seo } from "../lib/seo";
import { useAuth } from "../lib/auth";
import { ROLE_LABELS, canWriteShared, loadMemberships, sharedAccess, sharedLabel, type Membership } from "../lib/collaborators";
import { supabase } from "../lib/supabase";
import { ArrowRightIcon } from "../components/icons";
import { hasDossierTrash, logAudit } from "../lib/admin";
import { hasQuotaEngine } from "../lib/dossier-workspace";
import { SectionBoundary } from "../components/SectionBoundary";
import { expandArchives } from "../lib/archives";
import { fileSignatureError, runQueue } from "../lib/depot";
import { AI_IDLE, AiPanel, type AiProgress } from "../components/dossier/AiPanel";
import { DossierAttention } from "../components/dossier/DossierAttention";
import { EmailInbox } from "../components/dossier/EmailInbox";
import { DossierTracker } from "../components/dossier/DossierTracker";
import { DeliverablesGrid, type DeliverableFile } from "../components/dossier/DeliverablesGrid";
import { DossierIntelligence } from "../components/intelligence/DossierIntelligence";
import { CommandesRapides } from "../components/intelligence/IntelligencePanel";
import { commandesDocument, commandesEcheance, commandesPiece } from "../lib/commandes-rapides";
import { deliverableKeyFromName, deliverableKeyOf } from "../../supabase/functions/_shared/analysis-model.ts";
// Statuts, typologies, étapes et libellés de réponses : source unique partagée
// avec l'application mobile (packages/core) — mêmes libellés des deux côtés.
import {
  STATUS_LABELS,
  TYPOLOGY_LABELS,
  TIMELINE_STEPS as TIMELINE,
  STEP_NEXT_ACTIONS,
  trackingStep,
  answerLabel as labelFor,
  isDateKey,
  parseSubmissionError,
} from "../../packages/core/src/index";
import {
  ACCEPT_ATTR,
  CATEGORY_LABELS,
  PIECE_CATEGORIES,
  deadlineStatus,
  effectiveCategory,
  formatBytes,
  hasAiDocMeta,
  hasDeadlines,
  hasDocExtras,
  hasEvents,
  isGenericTitle,
  logDossierEvent,
  sanitizeFileName,
  validateUpload,
  duplicateWarning,
} from "../lib/dossier-workspace";
import {
  LINK_MAX_AGE_MS,
  displayExt,
  downloadName,
  locateMissingObject,
  signDocument,
  uploadErrorMessage,
  uploadVerified,
  withDownload,
  type LinkState,
} from "../lib/document-links";
import { libelleAvancement } from "../lib/depot-reprenable";
import { etatDossier, prochaineEcheance, titrePropose, titreProvisoire, type EtatDossier } from "../lib/espace-dossier";
import { readVisit } from "../lib/last-visit";
import { CLE_TITRE_PROVISOIRE } from "../lib/dossier-auto";
import { memoriserDernierDossier } from "../lib/compte-accueil";

/**
 * Moteur documentaire IA exposé aux clients : jamais par défaut. La migration
 * seule ne suffit pas — les CGV (art. 6) excluent l'analyse automatique tant
 * que le propriétaire n'a pas validé le nouveau texte. Activation : build avec
 * VITE_AI_ENGINE=1 (voir docs/MOTEUR_IA.md).
 */
const AI_ENGINE = import.meta.env.VITE_AI_ENGINE === "1";
// ClairDossier IA à droite de « Vos résultats » : build VITE_INTELLIGENCE=1 + migration 20261126120000.
const INTELLIGENCE = import.meta.env.VITE_INTELLIGENCE === "1";

type DossierRow = {
  id: string;
  user_id: string;
  typology: string;
  title: string | null;
  status: string;
  answers: Record<string, string> | null;
  legal_review_requested: boolean;
  created_at: string;
  /** Étape forcée par l'administration (migration 20260917120000), sinon déduite du statut. */
  current_step?: number | null;
  admin_seen_at?: string | null;
  /** Corbeille console (migration 20260915150000) — visible ici pour l'admin seulement. */
  deleted_at?: string | null;
};

type DocumentRow = {
  id: string;
  file_name: string;
  file_path: string;
  kind: string; // 'piece' (déposée par le client) | 'deliverable' (livrée par ClairDossier)
  size_bytes: number | null;
  created_at: string;
  category: string | null;
  deleted_at: string | null;
  /** 'ai' = généré par le moteur documentaire (migration 20261023), null = déposé à la main. */
  generated_by?: string | null;
};

type DeadlineRow = {
  id: string;
  title: string;
  description: string | null;
  due_date: string;
  due_time: string | null;
  priority: "haute" | "normale" | "basse";
  done: boolean;
  /** Clé de l'échéance proposée par l'analyse : la relie à sa source même après correction de la date. */
  ai_key?: string | null;
};

type EventRow = { id: string; type?: string; label: string; created_at: string };

function fmtDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  if (!withTime) return date;
  return `${date} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

function fmtShort(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const DOC_COLS_BASE = "id,file_name,file_path,kind,size_bytes,created_at";

/** Longues listes : pièces affichées par tranche (les plus récentes d'abord, tri par défaut). */
const PIECES_PAGE = 50;
/** Nombre de fichiers nommés dans un message de dépôt (au-delà : « … »). */
const UPLOAD_NOTES_SHOWN = 5;

type TabId = "apercu" | "pieces" | "echeances" | "dashboard" | "activite";

/** Titre provisoire déjà proposé sur cet appareil (repère local, si l'écriture du dossier est refusée). */
const TITRE_PROPOSE = "clairdossier_titre_propose:";
/** Pastille de la ligne d'état réel (affichée seulement quand le moteur a quelque chose à dire). */
const TON_DOT: Record<EtatDossier["ton"], string> = {
  travail: "bg-gold-500 motion-safe:animate-pulse",
  pret: "bg-emerald-600",
  attention: "bg-amber-500",
  neutre: "bg-slate-400",
};

/* ── Ligne document : nom + méta, actions sobres, menu ••• ─────────────── */
function DocRow({
  doc,
  link,
  onRefreshLink,
  onReimport,
  selected,
  onToggleSelect,
  onRename,
  onRecategorize,
  onTrash,
  onDelete,
  busy,
  showCategory = true,
  onAsk,
}: {
  doc: DocumentRow;
  /** undefined = lien pas encore demandé : il est signé au clic, jamais au chargement. */
  link?: LinkState;
  /** Génère un lien signé frais (premier clic, lien expiré ou erreur transitoire). */
  onRefreshLink?: () => Promise<LinkState>;
  /** Remplace le fichier absent du stockage (même ligne, même nom). */
  onReimport?: (file: File) => void;
  selected?: boolean;
  onToggleSelect?: () => void;
  onRename?: () => void;
  onRecategorize?: (cat: string) => void;
  onTrash?: () => void;
  onDelete?: () => void;
  busy?: boolean;
  showCategory?: boolean;
  /** Commandes rapides ClairDossier IA (titulaire seulement) : pré-remplit la demande, sans l'envoyer. */
  onAsk?: (texte: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const dlName = downloadName(doc.file_name, doc.file_path);
  const viewHref = link?.status === "ok" ? link.url : undefined;
  const dlHref = viewHref ? withDownload(viewHref, dlName) : undefined;
  const isDeliverable = doc.kind === "deliverable";
  const ext = displayExt(doc.file_name, doc.file_path);

  // Lien signé au clic (premier accès ou lien trop ancien) : jamais d'URL expirée, aucune
  // signature au chargement de la page.
  async function openFresh(e: MouseEvent, download: boolean) {
    if (link?.status === "ok" && Date.now() - link.at < LINK_MAX_AGE_MS) return;
    if (!onRefreshLink) return;
    e.preventDefault();
    const w = download ? null : window.open("about:blank", "_blank");
    const next = await onRefreshLink();
    if (next.status !== "ok") {
      w?.close();
      return;
    }
    const target = download ? withDownload(next.url, dlName) : next.url;
    if (w) {
      w.opener = null;
      w.location.href = target;
    } else window.location.assign(target);
  }
  const cat = effectiveCategory(doc.file_name, doc.category);
  const hasMenu = Boolean(onRename || onRecategorize || onTrash || onDelete);

  return (
    <li
      className={`rounded-xl border px-4 py-3 text-sm ${
        isDeliverable ? "hairline-gold bg-gold-500/5" : "hairline bg-cream-50"
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        {onToggleSelect && (
          <input
            type="checkbox"
            checked={Boolean(selected)}
            onChange={onToggleSelect}
            aria-label={`Sélectionner ${doc.file_name}`}
            className="h-5 w-5 shrink-0 accent-[#0d1b3d]"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-navy-900">{doc.file_name}</p>
          <p className="mt-0.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-slate-500">
            {showCategory && !isDeliverable ? `${CATEGORY_LABELS[cat]} · ` : ""}
            {fmtShort(doc.created_at)}
            {ext ? ` · ${ext}` : ""}
            {doc.size_bytes ? ` · ${formatBytes(doc.size_bytes)}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {!link || viewHref ? (
            <>
              <a
                href={viewHref ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => void openFresh(e, false)}
                className="inline-flex min-h-[40px] items-center font-medium text-navy-900 border-b hairline-gold transition-colors hover:text-gold-700"
              >
                Visualiser
              </a>
              <a
                href={dlHref ?? "#"}
                download={dlName}
                onClick={(e) => void openFresh(e, true)}
                className="inline-flex min-h-[40px] items-center font-medium text-navy-900 border-b hairline-gold transition-colors hover:text-gold-700"
              >
                Télécharger
              </a>
            </>
          ) : link.status === "missing" ? (
            <>
              <span className="text-xs font-medium text-gold-700">Fichier à réimporter</span>
              {onReimport && (
                <label className="inline-flex min-h-[40px] cursor-pointer items-center font-medium text-navy-900 border-b hairline-gold transition-colors hover:text-gold-700">
                  Réimporter
                  <input
                    type="file"
                    className="hidden"
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (f) onReimport(f);
                    }}
                  />
                </label>
              )}
            </>
          ) : (
            <>
              <span className="text-xs text-slate-500">Lien momentanément indisponible</span>
              {onRefreshLink && (
                <button
                  type="button"
                  disabled={retrying}
                  onClick={async () => {
                    setRetrying(true);
                    await onRefreshLink();
                    setRetrying(false);
                  }}
                  className="inline-flex min-h-[40px] items-center font-medium text-navy-900 border-b hairline-gold transition-colors hover:text-gold-700 disabled:opacity-60"
                >
                  {retrying ? "…" : "Réessayer"}
                </button>
              )}
            </>
          )}
          {onAsk && (
            <CommandesRapides
              commandes={isDeliverable ? commandesDocument(doc.file_name) : commandesPiece(doc.file_name)}
              sujet={doc.file_name}
              onChoose={onAsk}
            />
          )}
          {hasMenu && (
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-label={`Autres actions pour ${doc.file_name}`}
              disabled={busy}
              className="grid min-h-[40px] min-w-[40px] place-items-center rounded-full px-2 font-semibold text-slate-500 transition-colors hover:bg-cream-100 hover:text-navy-900 disabled:opacity-50"
            >
              •••
            </button>
          )}
        </div>
      </div>
      {menuOpen && hasMenu && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t hairline pt-3">
          {onRename && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onRename();
              }}
              className="rounded-full border hairline-strong bg-white px-3 py-1.5 text-xs font-medium text-navy-900 transition-colors hover:bg-cream-100"
            >
              Renommer
            </button>
          )}
          {onRecategorize && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-500">
              Catégorie
              <select
                value={cat}
                onChange={(e) => {
                  setMenuOpen(false);
                  onRecategorize(e.target.value);
                }}
                className="rounded-lg border hairline-strong bg-white px-2 py-1.5 text-xs text-navy-900"
              >
                {PIECE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {onTrash && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onTrash();
              }}
              className="rounded-full border hairline-strong bg-white px-3 py-1.5 text-xs font-medium text-navy-900 transition-colors hover:bg-cream-100"
            >
              Mettre à la corbeille
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
            >
              Supprimer définitivement
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function DossierDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [dossier, setDossier] = useState<DossierRow | null>(null);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [links, setLinks] = useState<Record<string, LinkState>>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [trashCap, setTrashCap] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState<string | null>(null);
  const [shared, setShared] = useState<Membership | null>(null);
  // Commande rapide ClairDossier IA en attente : demande pré-remplie dans le panneau, jamais envoyée d'office.
  const [iaDraft, setIaDraft] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiProgress, setAiProgress] = useState<AiProgress>(AI_IDLE);
  // Nombre de points à vérifier (0 sans analyse) : rapporté par le bloc d'attention.
  const [verifier, setVerifier] = useState(0);
  const [prevOpen, setPrevOpen] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("apercu");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Capacités (migration gestion documentaire appliquée ou non).
  const [docExtras, setDocExtras] = useState(false);
  const [docAiMeta, setDocAiMeta] = useState(false);
  const [deadlinesOn, setDeadlinesOn] = useState(false);
  const [eventsOn, setEventsOn] = useState(false);

  // Renommage du dossier (inline).
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  // Pièces : recherche, filtre catégorie, tri, sélection, corbeille, upload.
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("tous");
  const [sortBy, setSortBy] = useState<"recent" | "ancien" | "nom">("recent");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [trashOpen, setTrashOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  // Gros fichiers (> 6 Mo, dépôt reprenable) : pourcentage réellement reçu par le serveur, par fichier.
  const [bigProgress, setBigProgress] = useState<Record<string, number>>({});
  // Fichiers dont le dépôt a échoué : conservés pour un nouvel essai, jamais perdus.
  const [failedUploads, setFailedUploads] = useState<File[]>([]);
  const [shownPieces, setShownPieces] = useState(PIECES_PAGE);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Échéances.
  const [deadlines, setDeadlines] = useState<DeadlineRow[]>([]);
  const [dlTitle, setDlTitle] = useState("");
  const [dlDate, setDlDate] = useState("");
  const [dlTime, setDlTime] = useState("");
  const [dlPriority, setDlPriority] = useState<DeadlineRow["priority"]>("normale");
  const [dlDescription, setDlDescription] = useState("");
  const [dlSaving, setDlSaving] = useState(false);
  const [dlEditing, setDlEditing] = useState<string | null>(null);

  // Activité.
  const [events, setEvents] = useState<EventRow[]>([]);

  // Repères lus une fois par dossier, à l'arrivée : dernière visite (résultats « prêts » ou « à jour »),
  // intitulé déjà proposé sur cet appareil.
  const lastVisit = useMemo(() => (id ? readVisit(id) : null), [id]);
  const titreDejaPropose = useMemo(() => {
    try {
      return localStorage.getItem(`${TITRE_PROPOSE}${id}`) === "1";
    } catch {
      return false;
    }
  }, [id]);

  const ownerId = dossier?.user_id ?? null;
  // Dossier d'un autre compte ouvert par un collaborateur : son rôle décide des actions proposées
  // (la base applique les mêmes règles). Le journal et les échéances restent ceux du titulaire.
  const isMember = Boolean(dossier && user && !isAdmin && dossier.user_id !== user.id);
  // Commandes rapides : seulement pour le titulaire, et seulement quand l'assistant est affiché.
  // Une commande lancée d'un autre onglet ouvre l'UNIQUE assistant, à droite de « Vos résultats ».
  const askIa =
    INTELLIGENCE && user && dossier?.user_id === user.id
      ? (texte: string) => {
          setActiveTab("dashboard");
          setIaDraft(texte);
        }
      : undefined;
  const canWrite = !isMember || canWriteShared(shared);
  const journalUser = isMember && dossier ? dossier.user_id : (user?.id ?? "");
  // Corbeille et remplacement du fichier d'une pièce : titulaire (ou équipe) seulement. La base les
  // refuse à un collaborateur (CORBEILLE_RESERVEE, CHEMIN_FIGE) : ces actions ne lui sont pas proposées.
  const canManage = canWrite && !isMember;

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    (async () => {
      const [extras, aiMeta, dlOk, evOk, trashAware, quotaAware] = await Promise.all([
        hasDocExtras(),
        hasAiDocMeta(),
        hasDeadlines(),
        hasEvents(),
        hasDossierTrash(),
        hasQuotaEngine(),
      ]);
      if (!active) return;
      setDocExtras(extras);
      setDocAiMeta(aiMeta);
      setDeadlinesOn(dlOk);
      setEventsOn(evOk);
      setTrashCap(trashAware);

      // La RLS limite déjà la lecture au propriétaire — le filtre id suffit. Le statut admin est lu en même temps.
      const [{ data }, { data: adminFlag }] = await Promise.all([
        supabase
          .from("dossiers")
          .select(
            `id,user_id,typology,title,status,answers,legal_review_requested,created_at${trashAware ? ",deleted_at" : ""}${quotaAware ? ",current_step,admin_seen_at" : ""}`,
          )
          .eq("id", id)
          .maybeSingle(),
        supabase.rpc("is_admin"),
      ]);
      if (!active) return;
      let row = (data as (DossierRow & { deleted_at?: string | null }) | null) ?? null;
      const admin = adminFlag === true;
      // Dossier en corbeille : invisible pour le client (l'admin le gère depuis /admin).
      if (row?.deleted_at && !admin) row = null;
      setDossier(row);
      if (!active) return;
      // « Mon compte » retient le dernier dossier réellement ouvert, quelle que soit la porte d'entrée.
      if (row) memoriserDernierDossier(row.id);
      setIsAdmin(admin);
      const mine = row && !admin && user && row.user_id !== user.id ? await loadMemberships(user.id, true) : null;
      if (!active) return;
      setShared(row ? sharedAccess(mine ?? [], row.user_id) : null);
      // Dossier d'un client ouvert par l'administration : il quitte « Nouveau ».
      if (admin && row && row.user_id !== user?.id && quotaAware && !row.admin_seen_at) {
        void supabase.from("dossiers").update({ admin_seen_at: new Date().toISOString() }).eq("id", row.id);
      }
      if (admin && row) {
        if (row.user_id === user?.id) {
          setOwnerEmail(user?.email ?? null);
        } else {
          const { data: em } = await supabase.rpc("admin_user_emails");
          const found = (em as { id: string; email: string }[] | null)?.find(
            (e) => e.id === row.user_id,
          );
          if (!active) return;
          setOwnerEmail(found?.email ?? null);
        }
      }

      if (row) {
        await Promise.all([
          reloadDocuments(row.id, extras, aiMeta, (v) => {
            if (active) {
              setDocuments(v);
            }
          }),
          dlOk ? reloadDeadlines(row.id, (v) => active && setDeadlines(v), aiMeta) : Promise.resolve(),
          evOk ? reloadEvents(row.id, (v) => active && setEvents(v)) : Promise.resolve(),
        ]);
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function reloadDocuments(
    dossierId: string,
    extras: boolean,
    aiMeta: boolean,
    apply: (v: DocumentRow[]) => void,
  ) {
    const cols = `${DOC_COLS_BASE}${extras ? ",category,deleted_at" : ""}${aiMeta ? ",generated_by" : ""}`;
    const { data: docs } = await supabase
      .from("dossier_documents")
      .select(cols)
      .eq("dossier_id", dossierId)
      .order("created_at", { ascending: true });
    const raw = (docs as unknown as Partial<DocumentRow>[] | null) ?? [];
    const list: DocumentRow[] = raw.map((d) => ({
      id: d.id as string,
      file_name: d.file_name as string,
      file_path: d.file_path as string,
      kind: (d.kind as string) ?? "piece",
      size_bytes: d.size_bytes ?? null,
      created_at: (d.created_at as string) ?? new Date(0).toISOString(),
      category: d.category ?? null,
      deleted_at: d.deleted_at ?? null,
      generated_by: d.generated_by ?? null,
    }));
    // Aucun lien n'est signé ici : chaque lien est généré au clic (refreshLink), à partir
    // du chemin stable stocké en base — un dossier de 250 pièces s'ouvre sans 250 signatures.
    apply(list);
  }

  // ai_key n'existe qu'avec la migration IA (20261023120000) : lue seulement si la sonde hasAiDocMeta (même migration) l'a trouvée.
  async function reloadDeadlines(dossierId: string, apply: (v: DeadlineRow[]) => void, aiMeta = docAiMeta) {
    const { data } = await supabase
      .from("dossier_deadlines")
      .select(`id,title,description,due_date,due_time,priority,done${aiMeta ? ",ai_key" : ""}`)
      .eq("dossier_id", dossierId)
      .order("due_date", { ascending: true });
    apply((data as DeadlineRow[] | null) ?? []);
  }

  async function reloadEvents(dossierId: string, apply: (v: EventRow[]) => void) {
    const { data } = await supabase
      .from("dossier_events")
      .select("id,type,label,created_at")
      .eq("dossier_id", dossierId)
      .order("created_at", { ascending: false })
      .limit(200);
    apply((data as EventRow[] | null) ?? []);
  }

  async function refreshDocs() {
    if (!dossier) return;
    await reloadDocuments(dossier.id, docExtras, docAiMeta, setDocuments);
  }

  // Lien signé à la demande. Fichier introuvable : recherche du chemin réel dans le
  // dossier de stockage puis mise à jour de la ligne ; sinon « à réimporter ».
  async function refreshLink(doc: DocumentRow): Promise<LinkState> {
    let state = await signDocument(doc.file_path);
    if (state.status === "missing" && dossier) {
      const referenced = new Set(documents.map((d) => d.file_path));
      const found = await locateMissingObject(doc, dossier.user_id, dossier.id, referenced);
      if (found) {
        setDocuments((ds) => ds.map((d) => (d.id === doc.id ? { ...d, file_path: found } : d)));
        state = await signDocument(found);
      }
    }
    setLinks((l) => ({ ...l, [doc.id]: state }));
    return state;
  }

  // Remplace le fichier d'une ligne dont l'objet est absent du stockage :
  // dépôt vérifié sous un nouveau chemin, puis mise à jour de la ligne.
  async function handleReimport(doc: DocumentRow, file: File) {
    if (!dossier || !user) return;
    const err = validateUpload(file) ?? (await fileSignatureError(file));
    if (err) {
      setActionError(err);
      return;
    }
    setBusyId(doc.id);
    setActionError(null);
    const prefix = doc.kind === "deliverable" ? "deliverable-" : "";
    const path = `${dossier.user_id}/${dossier.id}/${prefix}${Date.now()}-${sanitizeFileName(file.name)}`;
    try {
      await pendantDepot(() => uploadVerified(path, file, null));
      const { data, error } = await supabase
        .from("dossier_documents")
        .update({ file_path: path, size_bytes: file.size })
        .eq("id", doc.id)
        .select("id");
      if (error || !data?.length) {
        await supabase.storage.from("documents").remove([path]);
        throw error ?? new Error("mise à jour refusée");
      }
      // Nouveau chemin : l'ancien état de lien (« à réimporter ») ne vaut plus.
      setLinks((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== doc.id)));
      await refreshDocs();
      void logDossierEvent(dossier.id, journalUser, "document_reimporte", `« ${doc.file_name} »`).then(
        refreshEvents,
      );
    } catch (e) {
      setActionError(uploadErrorMessage(e, "La réimportation a échoué. Réessayez."));
    } finally {
      setBusyId(null);
    }
  }

  async function refreshEvents() {
    if (dossier && eventsOn) await reloadEvents(dossier.id, setEvents);
  }

  const answers = dossier?.answers ?? {};
  const answerEntries = Object.entries(answers).filter(([, v]) => v?.trim());
  const dateEntries = answerEntries.filter(([k]) => isDateKey(k));
  const situation = answers.situation?.trim();
  const pieces = documents.filter((d) => d.kind !== "deliverable" && !d.deleted_at);
  const trashed = documents.filter((d) => d.kind !== "deliverable" && Boolean(d.deleted_at));
  const deliverables = documents.filter((d) => d.kind === "deliverable" && !d.deleted_at);
  // Versions précédentes des documents générés : remplacées à chaque publication, conservées (corbeille du moteur).
  const previousVersions = documents
    .filter((d) => d.kind === "deliverable" && d.generated_by === "ai" && Boolean(d.deleted_at))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  // Rendus du catalogue (grille des six documents), générés ou produits à la main :
  // le TYPE ENREGISTRÉ fait foi (generated_by='ai' → nom strict, puis alias
  // historiques, sinon « Autres documents ») ; sans type enregistré, le nom
  // strict « <slug>-r<n>.<ext> » conserve le comportement historique (rendus
  // manuels de l'équipe affichés dans la même grille). Jamais de déplacement
  // de fichier : seul l'affichage est unifié.
  const gridKeyOf = (d: DocumentRow) =>
    d.generated_by === "ai" ? deliverableKeyFromName(d.file_name) : deliverableKeyOf(d.file_name);
  const aiDeliverables = deliverables.filter((d) => d.generated_by === "ai" || gridKeyOf(d));
  const gridDeliverables = aiDeliverables.filter((d) => gridKeyOf(d));
  // Généré mais intitulé hors catalogue (alias inconnu) : « Autres documents »,
  // mêmes liens privés, jamais présenté comme un dépôt manuel de l'équipe.
  const otherGenerated = aiDeliverables.filter((d) => !gridKeyOf(d));
  const manualDeliverables = deliverables.filter((d) => !aiDeliverables.includes(d));
  // L'IA ne change l'écran que des dossiers où elle est activée ou a déjà produit des documents.
  const aiActive = AI_ENGINE && (aiProgress.enabled || aiDeliverables.length > 0);
  // Clôture = dernier événement de cycle de vie (journal), à défaut statut historique « archive ».
  const lifecycle = events.find((e) => e.type === "dossier_cloture" || e.type === "dossier_rouvert");
  const closed = lifecycle ? lifecycle.type === "dossier_cloture" : dossier?.status === "archive";
  // Moteur éteint (production) : les seuls documents livrés sont ceux que l'équipe dépose
  // sous leur nom d'origine ; ils annoncent « Documents disponibles », comme avant.
  const step = dossier
    ? trackingStep({
        status: dossier.status,
        forcedStep: dossier.current_step,
        // IA active sur ce dossier : règle du catalogue (C04) ; sinon tous les dépôts de l'équipe comptent.
        hasDeliverables: (aiActive ? aiDeliverables : deliverables).length > 0,
        processing: aiProgress.processing,
        closed,
      })
    : 1;
  const deliverableFiles: DeliverableFile[] = gridDeliverables.map((d) => ({
    key: gridKeyOf(d)!,
    name: d.file_name,
    open: async () => {
      const l = await signDocument(d.file_path, 300);
      if (l.status === "ok") window.open(l.url, "_blank", "noopener,noreferrer");
      else setActionError("Ce fichier n'est pas accessible pour le moment. Réessayez.");
    },
    download: async () => {
      const l = await signDocument(d.file_path, 300);
      if (l.status === "ok") window.location.assign(withDownload(l.url, d.file_name));
      else setActionError("Ce fichier n'est pas accessible pour le moment. Réessayez.");
    },
  }));

  const openDeadlines = deadlines.filter((d) => !d.done);
  // Prochaine échéance réelle (à venir) ; à défaut, la plus ancienne en retard, dite dépassée.
  const next = prochaineEcheance(deadlines, new Date().toLocaleDateString("sv-SE"));
  const nextDeadline = next?.echeance;

  const lastActivity = useMemo(() => {
    const times = [
      ...(dossier ? [dossier.created_at] : []),
      ...documents.map((d) => d.created_at),
      ...events.map((e) => e.created_at),
    ]
      .map((t) => new Date(t).getTime())
      .filter((t) => Number.isFinite(t) && t > 0);
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
  }, [dossier, documents, events]);

  const genericTitle = isGenericTitle(dossier?.title);
  const displayTitle = genericTitle
    ? dossier?.title?.trim() || TYPOLOGY_LABELS[dossier?.typology ?? ""] || "Dossier sans nom"
    : (dossier?.title as string);

  /* ── Pièces : liste filtrée / triée / groupée ─────────────────────────── */
  const filteredPieces = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = pieces;
    if (q) {
      list = list.filter(
        (d) =>
          d.file_name.toLowerCase().includes(q) ||
          CATEGORY_LABELS[effectiveCategory(d.file_name, d.category)].toLowerCase().includes(q),
      );
    }
    if (catFilter !== "tous") {
      list = list.filter((d) => effectiveCategory(d.file_name, d.category) === catFilter);
    }
    const sorted = list.slice();
    if (sortBy === "recent") sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (sortBy === "ancien") sorted.sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (sortBy === "nom") sorted.sort((a, b) => a.file_name.localeCompare(b.file_name, "fr"));
    return sorted;
  }, [pieces, search, catFilter, sortBy]);

  // Recherche, filtre ou tri : la liste repart de la première tranche.
  useEffect(() => setShownPieces(PIECES_PAGE), [search, catFilter, sortBy]);
  // Seule la tranche affichée est rendue ; recherche, tri, sélection et compteurs portent sur tout.
  const visiblePieces = useMemo(() => filteredPieces.slice(0, shownPieces), [filteredPieces, shownPieces]);
  const hiddenPieces = filteredPieces.length - visiblePieces.length;

  const groupedPieces = useMemo(() => {
    const groups = new Map<string, DocumentRow[]>();
    const totals = new Map<string, number>();
    filteredPieces.forEach((d, i) => {
      const c = effectiveCategory(d.file_name, d.category);
      totals.set(c, (totals.get(c) ?? 0) + 1);
      if (i >= shownPieces) return;
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c)!.push(d);
    });
    return PIECE_CATEGORIES.filter((c) => groups.has(c.id)).map((c) => ({
      id: c.id,
      label: c.label,
      docs: groups.get(c.id)!,
      total: totals.get(c.id)!,
    }));
  }, [filteredPieces, shownPieces]);

  const grouping = !search.trim() && catFilter === "tous";

  /* ── Actions ──────────────────────────────────────────────────────────── */

  // Le titre n'est plus provisoire (proposition acceptée ou refusée, dossier renommé à la main) : le repère est
  // retiré du dossier — et retenu sur cet appareil si cette écriture est refusée — pour ne proposer qu'UNE fois.
  async function finTitreProvisoire(d: DossierRow) {
    if (!titreProvisoire(d.answers)) return setDossier(d);
    const reste = Object.fromEntries(Object.entries(d.answers ?? {}).filter(([k]) => k !== CLE_TITRE_PROVISOIRE));
    setDossier({ ...d, answers: reste });
    try {
      localStorage.setItem(`${TITRE_PROPOSE}${d.id}`, "1");
    } catch {
      /* stockage indisponible : le repère du dossier suffit */
    }
    await supabase.from("dossiers").update({ answers: reste }).eq("id", d.id);
  }

  async function handleRenameDossier(proposed?: string) {
    if (!dossier || !user) return;
    const value = (proposed ?? renameValue).trim();
    if (!value) return;
    setActionError(null);
    const { error } = await supabase
      .from("dossiers")
      .update({ title: value, updated_at: new Date().toISOString() })
      .eq("id", dossier.id);
    if (error) {
      setActionError("Le renommage a échoué. Réessayez.");
      return;
    }
    void finTitreProvisoire({ ...dossier, title: value });
    setRenaming(false);
    void logDossierEvent(dossier.id, journalUser, "dossier_renomme", `« ${value} »`).then(refreshEvents);
  }

  // Dépôt en file d'attente : 3 fichiers en parallèle au plus, un nouvel essai par fichier
  // après une coupure réseau. Un échec n'arrête pas les suivants ; les fichiers non déposés
  // restent proposés (« Réessayer ») et chaque refus est nommé avec son motif.
  async function handleUpload(input: File[]) {
    if (input.length === 0 || !dossier || !user || !ownerId) return;
    setActionError(null);
    setFailedUploads([]);
    // Archive ZIP (même renommée) : ouverte ici, ses fichiers sont déposés un par un.
    const { files, skipped } = await expandArchives(input);
    const refused: string[] = [];
    const accepted: File[] = [];
    for (const f of files) {
      // Extension, taille, puis format réel (signature) : un fichier renommé est refusé.
      const err = validateUpload(f) ?? (await fileSignatureError(f));
      if (err) refused.push(err);
      else accepted.push(f);
    }
    // Doublons : avertir, jamais bloquer (§ le client peut ajouter quand même).
    for (const f of accepted) {
      const warn = duplicateWarning(f, documents.filter((d) => d.kind !== "deliverable"));
      if (warn && !window.confirm(`${warn}\n\nAjouter quand même ?`)) return;
    }
    const notes = [
      ...refused.slice(0, UPLOAD_NOTES_SHOWN),
      ...(refused.length > UPLOAD_NOTES_SHOWN
        ? [`… et ${refused.length - UPLOAD_NOTES_SHOWN} autre(s) fichier(s) refusé(s).`]
        : []),
      ...(skipped.length
        ? [
            `Non déposés depuis l'archive (format non accepté, sauf mention) : ${skipped.slice(0, UPLOAD_NOTES_SHOWN).join(", ")}${skipped.length > UPLOAD_NOTES_SHOWN ? "…" : ""}.`,
          ]
        : []),
    ];
    if (accepted.length === 0) {
      setActionError(notes.join(" ") || "Aucun fichier exploitable dans ce dépôt.");
      return;
    }
    const total = accepted.length;
    const base = Date.now();
    setUploading(true);
    setUploadProgress({ done: 0, total });
    setBigProgress({});
    try {
      // Dépôt signalé à l'application installée : aucune mise à jour ne recharge la page pendant l'envoi.
      const { ok, failed } = await pendantDepot(() => runQueue(
        accepted,
        (file, attempt, i) =>
          // Chemin unique par fichier ET par tentative (même format « horodatage-nom »).
          uploadVerified(
            `${ownerId}/${dossier.id}/${base + attempt * total + i}-${sanitizeFileName(file.name)}`,
            file,
            {
              dossier_id: dossier.id,
              user_id: ownerId,
              file_name: file.name,
              size_bytes: file.size,
              kind: "piece",
            },
            (pourcent) => setBigProgress((a) => ({ ...a, [file.name]: pourcent })),
          ),
        { onProgress: (done) => setUploadProgress({ done, total }) },
      ));
      await refreshDocs();
      if (ok.length) setActiveTab("pieces");
      setFailedUploads(failed.map((f) => f.item));
      if (failed.length) {
        const named = failed
          .slice(0, UPLOAD_NOTES_SHOWN)
          .map((f) => `« ${f.item.name} » : ${uploadErrorMessage(f.error, "connexion interrompue.")}`);
        notes.unshift(
          `${ok.length} / ${total} déposées. ${failed.length} fichier(s) en attente — ${named.join(" ")}${failed.length > UPLOAD_NOTES_SHOWN ? " …" : ""}`,
        );
      } else if (notes.length) {
        notes.unshift(`${ok.length} / ${total} déposées.`);
      }
      setActionError(notes.length ? notes.join(" ") : null);
    } finally {
      setUploading(false);
      setUploadProgress(null);
      setBigProgress({});
    }
  }

  async function handleRenameDoc(doc: DocumentRow) {
    if (!dossier || !user) return;
    const next = window.prompt("Nouveau nom du document :", doc.file_name)?.trim();
    if (!next || next === doc.file_name) return;
    setBusyId(doc.id);
    const { error } = await supabase
      .from("dossier_documents")
      .update({ file_name: next })
      .eq("id", doc.id);
    setBusyId(null);
    if (error) {
      setActionError("Le renommage a échoué. Réessayez.");
      return;
    }
    await refreshDocs();
    void logDossierEvent(dossier.id, journalUser, "document_renomme", `« ${next} »`).then(refreshEvents);
  }

  async function handleRecategorize(doc: DocumentRow, cat: string) {
    if (!dossier || !user) return;
    setBusyId(doc.id);
    const { error } = await supabase
      .from("dossier_documents")
      .update({ category: cat })
      .eq("id", doc.id);
    setBusyId(null);
    if (error) {
      setActionError("Le changement de catégorie a échoué. Réessayez.");
      return;
    }
    await refreshDocs();
    void logDossierEvent(
      dossier.id,
      journalUser,
      "document_reclasse",
      `« ${doc.file_name} » → ${CATEGORY_LABELS[cat]}`,
    ).then(refreshEvents);
  }

  async function handleTrash(doc: DocumentRow) {
    if (!dossier || !user) return;
    if (!window.confirm(`Mettre « ${doc.file_name} » à la corbeille ? Vous pourrez le restaurer.`))
      return;
    setBusyId(doc.id);
    const { error } = await supabase
      .from("dossier_documents")
      .update({ deleted_at: new Date().toISOString(), deleted_by: user.id })
      .eq("id", doc.id);
    setBusyId(null);
    if (error) {
      setActionError("La mise à la corbeille a échoué. Réessayez.");
      return;
    }
    setSelectedIds((s) => {
      const n = new Set(s);
      n.delete(doc.id);
      return n;
    });
    await refreshDocs();
    void logDossierEvent(dossier.id, journalUser, "document_corbeille", `« ${doc.file_name} »`).then(
      refreshEvents,
    );
  }

  async function handleRestore(doc: DocumentRow) {
    if (!dossier || !user) return;
    setBusyId(doc.id);
    const { error } = await supabase
      .from("dossier_documents")
      .update({ deleted_at: null, deleted_by: null })
      .eq("id", doc.id);
    setBusyId(null);
    if (error) {
      setActionError("La restauration a échoué. Réessayez.");
      return;
    }
    await refreshDocs();
    void logDossierEvent(dossier.id, journalUser, "document_restaure", `« ${doc.file_name} »`).then(
      refreshEvents,
    );
  }

  // Suppression DÉFINITIVE (fichier storage + ligne). Réservée à la corbeille
  // (client) et aux livrables (admin) ; toujours confirmée.
  async function handleHardDelete(doc: DocumentRow) {
    if (!dossier || !user) return;
    if (!window.confirm(`Supprimer définitivement « ${doc.file_name} » ? Cette action est irréversible.`))
      return;
    setBusyId(doc.id);
    setActionError(null);
    try {
      await supabase.storage.from("documents").remove([doc.file_path]);
      const del = await supabase.from("dossier_documents").delete().eq("id", doc.id);
      if (del.error) throw del.error;
      await refreshDocs();
      void logDossierEvent(dossier.id, journalUser, "document_supprime", `« ${doc.file_name} »`).then(
        refreshEvents,
      );
    } catch {
      setActionError("La suppression a échoué. Réessayez.");
    } finally {
      setBusyId(null);
    }
  }

  // Fallback historique (migration non appliquée) : suppression directe confirmée.
  async function handleLegacyDelete(doc: DocumentRow) {
    await handleHardDelete(doc);
  }

  async function downloadZip(docs: DocumentRow[], zipName: string) {
    if (docs.length === 0) return;
    setZipping(true);
    try {
      const entries: Record<string, Uint8Array> = {};
      const used = new Set<string>();
      // Lien signé à chaque export (jamais d'URL expirée), 3 fichiers en parallèle au plus.
      const { ok, failed } = await runQueue(docs, async (d) => {
        const state = await signDocument(d.file_path);
        const res = state.status === "ok" ? await fetch(state.url) : null;
        if (!res?.ok) throw Object.assign(new Error("indisponible"), { status: 404 });
        return new Uint8Array(await res.arrayBuffer());
      });
      const skipped = failed.length;
      for (const { item: d, value: buf } of ok) {
        // Nom d'entrée assaini : ni chemin, ni caractère de contrôle (un nom de pièce ne sort jamais de l'archive).
        let name = safeEntryName(downloadName(d.file_name, d.file_path));
        while (used.has(name)) name = `copie-${name}`;
        used.add(name);
        entries[name] = buf;
      }
      if (Object.keys(entries).length === 0) {
        setActionError("Téléchargement indisponible pour le moment.");
        return;
      }
      if (skipped > 0)
        setActionError(
          `${skipped} fichier(s) non inclus dans l'archive (à réimporter ou momentanément indisponibles).`,
        );
      const zipped = zipSync(entries, { level: 0 });
      const blob = new Blob([zipped as BlobPart], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      if (dossier && user)
        void logDossierEvent(dossier.id, journalUser, "telechargement_groupe", `${docs.length} pièce(s)`).then(
          refreshEvents,
        );
    } finally {
      setZipping(false);
    }
  }

  /**
   * Validation d'un brouillon (dossier créé dans l'application mobile) : il est alors décompté de
   * l'offre — ou refusé si le plafond est atteint, dit en clair — et la lecture automatique de ses
   * pièces peut commencer (migration 20261201160000). Titulaire seulement.
   */
  async function handleValidate() {
    if (!dossier) return;
    setLifecycleBusy(true);
    setActionError(null);
    const { data, error } = await supabase
      .from("dossiers")
      .update({ status: "transmis" })
      .eq("id", dossier.id)
      .select("id");
    setLifecycleBusy(false);
    if (error || !data?.length) {
      setActionError(
        parseSubmissionError(error)?.message ?? "Votre dossier n'a pas pu être validé. Vérifiez votre connexion puis réessayez.",
      );
      return;
    }
    setDossier({ ...dossier, status: "transmis" });
    void reloadEvents(dossier.id, setEvents);
  }

  // Admin : livrer le travail au client (inchangé).
  /** Clôture / réouverture : un événement du journal (jamais une écriture sur le dossier). */
  async function toggleClosed() {
    if (!dossier) return;
    const type = closed ? "dossier_rouvert" : "dossier_cloture";
    if (!closed && !window.confirm("Clôturer ce dossier ? Pièces et documents resteront accessibles ; vous pourrez le rouvrir.")) return;
    setLifecycleBusy(true);
    setActionError(null);
    const { error } = await supabase.from("dossier_events").insert({
      dossier_id: dossier.id,
      user_id: dossier.user_id,
      type,
      label: closed ? "Dossier rouvert" : "Dossier clôturé",
    });
    if (error) setActionError("La clôture n'a pas pu être enregistrée. Réessayez.");
    await reloadEvents(dossier.id, setEvents);
    setLifecycleBusy(false);
  }

  async function handleDeliver(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || !dossier) return;
    setActionError(null);
    setDelivering(true);
    try {
      await pendantDepot(async () => {
        for (const file of Array.from(fileList)) {
          const path = `${dossier.user_id}/${dossier.id}/deliverable-${Date.now()}-${sanitizeFileName(file.name)}`;
          await uploadVerified(path, file, {
            dossier_id: dossier.id,
            user_id: dossier.user_id,
            file_name: file.name,
            size_bytes: file.size,
            kind: "deliverable",
          });
        }
      });
      await refreshDocs();
    } catch (e) {
      await refreshDocs();
      setActionError(uploadErrorMessage(e, "L'envoi du livrable a échoué. Réessayez."));
    } finally {
      setDelivering(false);
    }
  }

  /* ── Échéances : CRUD ─────────────────────────────────────────────────── */

  function resetDeadlineForm() {
    setDlTitle("");
    setDlDate("");
    setDlTime("");
    setDlPriority("normale");
    setDlDescription("");
    setDlEditing(null);
  }

  async function handleSaveDeadline() {
    if (!dossier || !user || !dlTitle.trim() || !dlDate) return;
    setDlSaving(true);
    setActionError(null);
    const payload = {
      title: dlTitle.trim(),
      description: dlDescription.trim() || null,
      due_date: dlDate,
      due_time: dlTime || null,
      priority: dlPriority,
      updated_at: new Date().toISOString(),
    };
    const res = dlEditing
      ? await supabase.from("dossier_deadlines").update(payload).eq("id", dlEditing)
      : await supabase.from("dossier_deadlines").insert({
          ...payload,
          dossier_id: dossier.id,
          user_id: journalUser,
        });
    setDlSaving(false);
    if (res.error) {
      setActionError("L'enregistrement de l'échéance a échoué. Réessayez.");
      return;
    }
    await reloadDeadlines(dossier.id, setDeadlines);
    void logDossierEvent(
      dossier.id,
      journalUser,
      dlEditing ? "echeance_modifiee" : "echeance_creee",
      `« ${payload.title} » (${fmtShort(dlDate)})`,
    ).then(refreshEvents);
    resetDeadlineForm();
  }

  async function handleToggleDeadline(d: DeadlineRow) {
    if (!dossier || !user) return;
    const { error } = await supabase
      .from("dossier_deadlines")
      .update({ done: !d.done, updated_at: new Date().toISOString() })
      .eq("id", d.id);
    if (error) {
      setActionError("La mise à jour a échoué. Réessayez.");
      return;
    }
    await reloadDeadlines(dossier.id, setDeadlines);
    if (!d.done)
      void logDossierEvent(dossier.id, journalUser, "echeance_terminee", `« ${d.title} »`).then(
        refreshEvents,
      );
  }

  async function handleDeleteDeadline(d: DeadlineRow) {
    if (!dossier || !user) return;
    if (!window.confirm(`Supprimer l'échéance « ${d.title} » ?`)) return;
    const { error } = await supabase.from("dossier_deadlines").delete().eq("id", d.id);
    if (error) {
      setActionError("La suppression a échoué. Réessayez.");
      return;
    }
    await reloadDeadlines(dossier.id, setDeadlines);
    void logDossierEvent(dossier.id, journalUser, "echeance_supprimee", `« ${d.title} »`).then(
      refreshEvents,
    );
  }

  /* ── Activité : événements réels + repères synthétiques ───────────────── */
  const activityItems = useMemo(() => {
    const items: { key: string; label: string; at: string }[] = [];
    if (dossier) items.push({ key: "created", label: "Dossier créé", at: dossier.created_at });
    for (const d of documents) {
      items.push({
        key: `doc-${d.id}`,
        label:
          d.kind === "deliverable"
            ? `Travail livré par ClairDossier — « ${d.file_name} »`
            : `Document ajouté — « ${d.file_name} »`,
        at: d.created_at,
      });
    }
    for (const e of events) items.push({ key: `ev-${e.id}`, label: e.label, at: e.created_at });
    return items.sort((a, b) => b.at.localeCompare(a.at));
  }, [dossier, documents, events]);

  const activityGroups = useMemo(() => {
    const today = new Date().toDateString();
    const yesterday = new Date(Date.now() - 86400000).toDateString();
    const groups: { label: string; items: typeof activityItems }[] = [];
    for (const item of activityItems) {
      const d = new Date(item.at).toDateString();
      const label = d === today ? "Aujourd’hui" : d === yesterday ? "Hier" : fmtDate(item.at);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(item);
      else groups.push({ label, items: [item] });
    }
    return groups;
  }, [activityItems]);

  const selectedDocs = filteredPieces.filter((d) => selectedIds.has(d.id));

  /* ── État réel du dossier : une ligne, fondée sur des faits (voir src/lib/espace-dossier.ts) ── */
  const lastResultAt = deliverables.reduce((max, d) => Math.max(max, Date.parse(d.created_at) || 0), 0);
  const etat = etatDossier({
    cloture: closed,
    analyseEnCours: aiProgress.processing,
    reprise: aiProgress.retrying,
    pause: aiProgress.paused,
    resultats: aiDeliverables.length > 0,
    // Publiés depuis la dernière visite sur cet appareil (ou première visite) : « prêts » ; sinon « à jour ».
    nouveaux: !lastVisit || lastResultAt > Date.parse(lastVisit.at),
    aVerifier: verifier,
    lues: aiProgress.read,
    deposees: aiProgress.enabled ? pieces.length : 0,
    repli: TIMELINE[step - 1],
  });
  // Ligne d'état affichée seulement quand l'analyse automatique a quelque chose à dire : sans elle, l'en-tête
  // historique (étape du suivi) et « Ce que vous devez faire maintenant » disent déjà tout.
  const etatVisible = aiActive && etat.ton !== "neutre";

  // Titre provisoire (création rapide) : « type de dossier — partie principale » tiré de l'analyse publiée.
  const proposition =
    dossier && canWrite && !titreDejaPropose && titreProvisoire(dossier.answers)
      ? titrePropose(TYPOLOGY_LABELS[dossier.typology], aiProgress.party, dossier.title)
      : null;

  const TABS: { id: TabId; label: string }[] = [
    { id: "apercu", label: "Vue d'ensemble" },
    { id: "pieces", label: `Pièces${pieces.length ? ` (${pieces.length})` : ""}` },
    {
      id: "echeances",
      label: `Échéances${deadlinesOn && openDeadlines.length ? ` (${openDeadlines.length})` : ""}`,
    },
    {
      id: "dashboard",
      label: `Tableau de bord${deliverables.length ? ` (${deliverables.length})` : ""}`,
    },
    { id: "activite", label: "Activité" },
  ];

  return (
    <>
      <Seo
        title="Détail du dossier"
        description="Le détail de votre dossier ClairDossier."
        path="/compte"
        noindex
      />

      <section className="bg-cream-50">
        <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8 lg:px-12">
          <Link
            to="/compte"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-navy-900"
          >
            ← Retour à mes dossiers
          </Link>

          {loading ? (
            <p className="mt-10 text-sm text-slate-500">Chargement…</p>
          ) : !dossier ? (
            <div className="mt-8 rounded-2xl border hairline bg-white p-8 text-center shadow-card">
              <h1 className="font-display text-2xl font-semibold text-navy-900">
                Dossier introuvable
              </h1>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-500">
                Ce dossier n'existe pas ou ne fait pas partie de votre compte.
              </p>
              <Link
                to="/compte"
                className="sheen mt-7 inline-flex items-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5"
              >
                Revenir à mes dossiers
                <ArrowRightIcon width={14} height={14} strokeWidth={2} />
              </Link>
            </div>
          ) : (
            <>
              {/* ── En-tête : titre ≠ catégorie ───────────────────────── */}
              <div className="mt-8 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  {renaming ? (
                    <form
                      className="flex flex-wrap items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameDossier();
                      }}
                    >
                      <label htmlFor="rename-dossier" className="sr-only">
                        Nom du dossier
                      </label>
                      <input
                        id="rename-dossier"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        autoFocus
                        maxLength={120}
                        className="w-72 max-w-full rounded-xl border hairline-strong bg-white px-4 py-2.5 font-display text-xl font-semibold text-navy-900"
                      />
                      <button
                        type="submit"
                        className="rounded-full bg-navy-900 px-4 py-2 text-xs font-semibold text-cream-50 transition-colors hover:bg-navy-800"
                      >
                        Enregistrer
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenaming(false)}
                        className="text-xs font-medium text-slate-500 hover:text-navy-900"
                      >
                        Annuler
                      </button>
                    </form>
                  ) : (
                    <h1 className="font-display text-4xl font-semibold leading-[1.05] text-navy-900">
                      {displayTitle}
                    </h1>
                  )}

                  {/* Titre provisoire : intitulé tiré de l'analyse publiée, proposé une seule fois — jamais appliqué d'office. */}
                  {proposition && !renaming && (
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                      Renommer en « {proposition} » ?
                      <button
                        type="button"
                        onClick={() => void handleRenameDossier(proposition)}
                        className="text-xs font-medium text-navy-900 border-b hairline-gold pb-0.5 transition-colors hover:text-gold-700"
                      >
                        Oui
                      </button>
                      <button
                        type="button"
                        onClick={() => void finTitreProvisoire(dossier)}
                        className="text-xs font-medium text-slate-500 hover:text-navy-900"
                      >
                        Garder
                      </button>
                    </p>
                  )}

                  <p className="mt-3 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">
                    {TYPOLOGY_LABELS[dossier.typology] ?? dossier.typology}
                    {" · "}Étape {step}/{TIMELINE.length} · {TIMELINE[step - 1]}
                  </p>
                  {/* État réel : le libellé seul est annoncé ; le décompte (pièces lues / déposées) change sans être relu. */}
                  {etatVisible && (
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-navy-900">
                      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${TON_DOT[etat.ton]}`} />
                      <span role="status" className="font-medium">{etat.libelle}</span>
                      {etat.detail && <span className="text-slate-500">{etat.detail}</span>}
                    </p>
                  )}
                  {isAdmin && (
                    <p className="mt-1 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-gold-700">
                      Propriétaire · {ownerEmail ?? `${dossier.user_id.slice(0, 8)}…`}
                    </p>
                  )}
                  {shared && (
                    <p className="mt-1 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-gold-700">
                      {sharedLabel(shared)} · {ROLE_LABELS[shared.role]}
                    </p>
                  )}
                  <p className="mt-1 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">
                    Créé le {fmtDate(dossier.created_at)}
                    {lastActivity && lastActivity !== dossier.created_at
                      ? ` · Dernière activité le ${fmtDate(lastActivity)}`
                      : ""}
                  </p>

                  {!renaming && canWrite && (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setRenameValue(genericTitle ? "" : (dossier.title ?? ""));
                          setRenaming(true);
                        }}
                        className="text-xs font-medium text-navy-900 border-b hairline-gold pb-0.5 transition-colors hover:text-gold-700"
                      >
                        Renommer le dossier
                      </button>
                      {genericTitle && !proposition && (
                        <span className="text-xs text-slate-500">
                          Donnez-lui un nom parlant, ex. « Recouvrement — Société X ».
                        </span>
                      )}
                      {isAdmin && trashCap && !dossier.deleted_at && (
                        <button
                          type="button"
                          onClick={async () => {
                            const reason = window.prompt(
                              `Mettre le dossier « ${displayTitle} » à la corbeille de la console ?\nMotif (visible dans l'audit) :`,
                              "",
                            );
                            if (reason === null) return;
                            setActionError(null);
                            // Champ re-lu : la corbeille d'un dossier de tiers est réservée au
                            // super admin (déclencheur + RLS) — jamais de faux succès.
                            const { data: rows, error } = await supabase
                              .from("dossiers")
                              .update({
                                deleted_at: new Date().toISOString(),
                                deleted_by: user?.id,
                                delete_reason: reason || null,
                              })
                              .eq("id", dossier.id)
                              .select("id,deleted_at");
                            if (error || !(rows as { deleted_at: string | null }[] | null)?.[0]?.deleted_at) {
                              setActionError(
                                "Mise à la corbeille refusée par le serveur (action réservée au super administrateur) : rien n'a été modifié.",
                              );
                              return;
                            }
                            void logAudit("dossier_corbeille", "dossier", dossier.id, dossier.user_id, {
                              motif: reason || "",
                              depuis: "detail",
                            });
                            navigate("/admin");
                          }}
                          className="text-xs font-medium text-red-600 hover:text-red-700"
                        >
                          Mettre à la corbeille (console)
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <span className="rounded-full bg-gold-500/12 px-3 py-1.5 font-mono text-[0.7rem] font-medium text-navy-900 border hairline-gold">
                  {STATUS_LABELS[dossier.status] ?? dossier.status}
                </span>
              </div>

              {actionError && (
                <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {actionError}
                </p>
              )}

              {dossier.status === "brouillon" && dossier.user_id === user?.id && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border hairline-gold bg-cream-50/60 px-4 py-3">
                  <p className="text-sm text-slate-700">
                    Ce dossier est un brouillon. Validez-le pour lancer la lecture automatique de vos pièces : il est
                    alors compté dans les dossiers de votre offre.
                  </p>
                  <button
                    type="button"
                    disabled={lifecycleBusy}
                    onClick={() => void handleValidate()}
                    className="rounded-full bg-navy-900 px-4 py-2 text-xs font-semibold text-cream-50 transition-colors hover:bg-navy-800 disabled:opacity-60"
                  >
                    Valider ce dossier
                  </button>
                </div>
              )}

              {/* Boîte d'attention (règles fixes, sans IA) : n'apparaît que si une analyse existe. */}
              {AI_ENGINE && (
                <div className="mt-6 empty:hidden">
                  <SectionBoundary>
                    <DossierAttention dossierId={dossier.id} documents={[...pieces, ...deliverables]} deadlines={deadlines} refreshKey={deliverables.length} onCount={setVerifier} paused={aiProgress.paused === "droits" ? null : aiProgress.paused} />
                  </SectionBoundary>
                </div>
              )}

              {/* ── Onglets (boutons de section : aria-pressed, pattern du
                     filtre de src/pages/Account.tsx — pas de role="tab" sans
                     tabpanel associé) ─────────────────────────────────── */}
              <div className="mt-8 flex gap-1 overflow-x-auto whitespace-nowrap border-b hairline">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={activeTab === t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={`-mb-px shrink-0 rounded-t-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                      activeTab === t.id
                        ? "border-b-2 border-gold-500 text-navy-900"
                        : "text-slate-500 hover:text-navy-900"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {activeTab === "apercu" && (
                <>
                  {/* Résumé express (statut et étape : déjà dans l'en-tête). */}
                  <div className="mt-8 grid gap-3 sm:grid-cols-2">
                    {[
                      { k: "Pièces", v: `${pieces.length} déposée${pieces.length > 1 ? "s" : ""}` },
                      {
                        k: next?.depassee ? "Échéance dépassée" : "Prochaine échéance",
                        v: nextDeadline
                          ? `${fmtShort(`${nextDeadline.due_date}T00:00:00`)} · ${nextDeadline.title}`
                          : dateEntries[0]?.[1] ?? "Aucune",
                      },
                    ].map((c) => (
                      <div key={c.k} className="rounded-xl border hairline bg-white p-4">
                        <p className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500">
                          {c.k}
                        </p>
                        <p className="mt-1.5 truncate text-sm font-medium text-navy-900" title={c.v}>
                          {c.v}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Ce que vous devez faire maintenant + CTA contextuel. */}
                  <div className="mt-6 rounded-2xl border hairline-gold bg-gold-500/10 p-7 shadow-card sm:p-9">
                    <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                      Ce que vous devez faire maintenant
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-navy-900">
                      {STEP_NEXT_ACTIONS[step]}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab("pieces")}
                      className="mt-5 inline-flex items-center gap-2 rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800"
                    >
                      {canWrite ? "Ajouter des pièces" : "Voir les pièces"}
                      <ArrowRightIcon width={14} height={14} strokeWidth={2} />
                    </button>
                  </div>

                  {/* Suivi du dossier : 4 étapes fondées sur les événements réels. */}
                  <div className="mt-6">
                    <DossierTracker
                      step={step}
                      detail={aiProgress.detail}
                      updating={aiProgress.processing && aiDeliverables.length > 0}
                    />
                    {eventsOn && (isAdmin || dossier.user_id === user?.id) && (
                      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                        {!closed && (
                          <p className="text-xs text-slate-500">Vous pourrez rouvrir le dossier à tout moment.</p>
                        )}
                        <button
                          type="button"
                          disabled={lifecycleBusy}
                          onClick={() => void toggleClosed()}
                          className="rounded-full border hairline-strong px-4 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-cream-100 disabled:opacity-60"
                        >
                          {closed ? "Rouvrir le dossier" : "Clôturer le dossier"}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeTab === "pieces" && (
                <div className="mt-6 rounded-2xl border hairline bg-white p-7 shadow-card sm:p-9">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                      Pièces du dossier
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {pieces.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadZip(pieces, `pieces-${dossier.title || dossier.id}.zip`)
                          }
                          disabled={zipping}
                          className="shrink-0 rounded-full border hairline-strong bg-white px-4 py-2 text-xs font-medium text-navy-900 transition-colors hover:bg-cream-100 disabled:opacity-60"
                        >
                          {zipping ? "Préparation…" : "Tout télécharger (.zip)"}
                        </button>
                      )}
                      {canWrite && (
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-gold-500 px-4 py-2 text-xs font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5">
                        {uploading
                          ? uploadProgress
                            ? `Dépôt en cours… ${uploadProgress.done} / ${uploadProgress.total} déposées`
                            : "Dépôt en cours…"
                          : "Ajouter des pièces"}
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          accept={`${ACCEPT_ATTR},.zip`}
                          className="hidden"
                          disabled={uploading}
                          onChange={(e) => {
                            void handleUpload(Array.from(e.target.files ?? []));
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                      )}
                    </div>
                  </div>

                  {uploading && libelleAvancement(bigProgress) && (
                    <p role="status" aria-live="polite" className="mt-4 rounded-xl bg-cream-100 px-4 py-3 text-sm text-navy-900">
                      Envoi en cours : {libelleAvancement(bigProgress)}. En cas de coupure, l'envoi reprend tout seul.
                    </p>
                  )}

                  {failedUploads.length > 0 && !uploading && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-cream-100 px-4 py-3 text-sm">
                      <span className="font-medium text-navy-900">
                        {failedUploads.length} fichier{failedUploads.length > 1 ? "s" : ""} non déposé
                        {failedUploads.length > 1 ? "s" : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleUpload(failedUploads)}
                        className="rounded-full border hairline-strong bg-white px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-cream-50"
                      >
                        Réessayer
                      </button>
                      <button
                        type="button"
                        onClick={() => setFailedUploads([])}
                        className="text-xs font-medium text-slate-500 hover:text-navy-900"
                      >
                        Abandonner
                      </button>
                    </div>
                  )}

                  {pieces.length > 0 && (
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      <label htmlFor="piece-search" className="sr-only">
                        Rechercher un document
                      </label>
                      <input
                        id="piece-search"
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Rechercher un document…"
                        className="w-full sm:w-64 rounded-full border hairline-strong bg-cream-50 px-4 py-2 text-sm text-navy-900 placeholder:text-slate-500"
                      />
                      <label htmlFor="piece-sort" className="sr-only">
                        Trier les documents
                      </label>
                      <select
                        id="piece-sort"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                        className="rounded-full border hairline-strong bg-cream-50 px-3 py-2 text-sm text-navy-900"
                      >
                        <option value="recent">Plus récentes</option>
                        <option value="ancien">Plus anciennes</option>
                        <option value="nom">Nom (A → Z)</option>
                      </select>
                      <select
                        aria-label="Filtrer par catégorie"
                        value={catFilter}
                        onChange={(e) => setCatFilter(e.target.value)}
                        className="rounded-full border hairline-strong bg-cream-50 px-3 py-2 text-sm text-navy-900"
                      >
                        <option value="tous">Toutes les catégories</option>
                        {PIECE_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {selectedDocs.length > 0 && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-cream-100 px-4 py-3 text-sm">
                      <span className="font-medium text-navy-900">
                        {selectedDocs.length} sélectionnée{selectedDocs.length > 1 ? "s" : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadZip(selectedDocs, `selection-${dossier.title || dossier.id}.zip`)
                        }
                        disabled={zipping}
                        className="rounded-full border hairline-strong bg-white px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-cream-50 disabled:opacity-60"
                      >
                        Télécharger la sélection
                      </button>
                      {docExtras && canManage && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Mettre ${selectedDocs.length} pièce(s) à la corbeille ?`,
                              )
                            )
                              return;
                            for (const d of selectedDocs) {
                              await supabase
                                .from("dossier_documents")
                                .update({ deleted_at: new Date().toISOString(), deleted_by: user?.id })
                                .eq("id", d.id);
                            }
                            setSelectedIds(new Set());
                            await refreshDocs();
                          }}
                          className="rounded-full border hairline-strong bg-white px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-cream-50"
                        >
                          Mettre à la corbeille
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedIds(new Set())}
                        className="text-xs font-medium text-slate-500 hover:text-navy-900"
                      >
                        Tout désélectionner
                      </button>
                    </div>
                  )}

                  {pieces.length === 0 ? (
                    <p className="mt-4 text-sm leading-relaxed text-slate-500">
                      Aucune pièce n'a encore été déposée sur ce dossier. Déposez vos premiers
                      documents avec « Ajouter des pièces ».
                    </p>
                  ) : grouping ? (
                    <div className="mt-5 space-y-3">
                      {groupedPieces.map((g) => (
                        <details key={g.id} open className="group rounded-xl border hairline">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 transition-colors hover:bg-cream-50">
                            <span className="text-sm font-medium text-navy-900">
                              {g.label} ({g.docs.length < g.total ? `${g.docs.length} sur ${g.total}` : g.total})
                            </span>
                            <span
                              aria-hidden="true"
                              className="text-slate-500 transition-transform group-open:rotate-90"
                            >
                              ›
                            </span>
                          </summary>
                          <ul className="space-y-2 px-3 pb-3">
                            {g.docs.map((doc) => (
                              <DocRow
                                key={doc.id}
                                doc={doc}
                                link={links[doc.id]}
                                onRefreshLink={() => refreshLink(doc)}
                                onReimport={canManage ? (f) => void handleReimport(doc, f) : undefined}
                                selected={selectedIds.has(doc.id)}
                                onToggleSelect={() =>
                                  setSelectedIds((s) => {
                                    const n = new Set(s);
                                    if (n.has(doc.id)) n.delete(doc.id);
                                    else n.add(doc.id);
                                    return n;
                                  })
                                }
                                onRename={docExtras && canWrite ? () => handleRenameDoc(doc) : undefined}
                                onRecategorize={
                                  docExtras && canWrite ? (c) => handleRecategorize(doc, c) : undefined
                                }
                                onTrash={docExtras && canManage ? () => handleTrash(doc) : undefined}
                                onDelete={!docExtras && !isMember ? () => handleLegacyDelete(doc) : undefined}
                                busy={busyId === doc.id}
                                onAsk={askIa}
                                showCategory={false}
                              />
                            ))}
                          </ul>
                        </details>
                      ))}
                    </div>
                  ) : (
                    <ul className="mt-5 space-y-2">
                      {filteredPieces.length === 0 ? (
                        <p className="text-sm text-slate-500">
                          Aucun document ne correspond à cette recherche.
                        </p>
                      ) : (
                        visiblePieces.map((doc) => (
                          <DocRow
                            key={doc.id}
                            doc={doc}
                            link={links[doc.id]}
                            onRefreshLink={() => refreshLink(doc)}
                            onReimport={canManage ? (f) => void handleReimport(doc, f) : undefined}
                            selected={selectedIds.has(doc.id)}
                            onToggleSelect={() =>
                              setSelectedIds((s) => {
                                const n = new Set(s);
                                if (n.has(doc.id)) n.delete(doc.id);
                                else n.add(doc.id);
                                return n;
                              })
                            }
                            onRename={docExtras && canWrite ? () => handleRenameDoc(doc) : undefined}
                            onRecategorize={docExtras && canWrite ? (c) => handleRecategorize(doc, c) : undefined}
                            onTrash={docExtras && canManage ? () => handleTrash(doc) : undefined}
                            onDelete={!docExtras && !isMember ? () => handleLegacyDelete(doc) : undefined}
                            busy={busyId === doc.id}
                            onAsk={askIa}
                          />
                        ))
                      )}
                    </ul>
                  )}

                  {hiddenPieces > 0 && (
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setShownPieces((n) => n + PIECES_PAGE)}
                        className="rounded-full border hairline-strong bg-white px-4 py-2 text-xs font-medium text-navy-900 transition-colors hover:bg-cream-100"
                      >
                        Afficher les {Math.min(PIECES_PAGE, hiddenPieces)} suivantes
                      </button>
                      <p className="text-xs text-slate-500">
                        {visiblePieces.length} pièces affichées sur {filteredPieces.length}
                      </p>
                    </div>
                  )}

                  {/* Corbeille (restaurable) — visible seulement si non vide. */}
                  {docExtras && canWrite && trashed.length > 0 && (
                    <details
                      className="group mt-6 rounded-xl border hairline bg-cream-50"
                      open={trashOpen}
                      onToggle={(e) => setTrashOpen((e.target as HTMLDetailsElement).open)}
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                        <span className="text-sm font-medium text-slate-500">
                          Corbeille ({trashed.length})
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-slate-500 transition-transform group-open:rotate-90"
                        >
                          ›
                        </span>
                      </summary>
                      <ul className="space-y-2 px-3 pb-3">
                        {trashed.map((doc) => (
                          <li
                            key={doc.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border hairline bg-white px-4 py-3 text-sm"
                          >
                            <span className="min-w-0 flex-1 truncate text-slate-500">
                              {doc.file_name}
                            </span>
                            <div className="flex shrink-0 items-center gap-3">
                              <button
                                type="button"
                                onClick={() => handleRestore(doc)}
                                disabled={busyId === doc.id}
                                className="text-xs font-medium text-navy-900 border-b hairline-gold pb-0.5 hover:text-gold-700 disabled:opacity-50"
                              >
                                Restaurer
                              </button>
                              {!isMember && (
                              <button
                                type="button"
                                onClick={() => handleHardDelete(doc)}
                                disabled={busyId === doc.id}
                                className="text-xs font-medium text-red-600 hover:text-red-700 disabled:opacity-50"
                              >
                                Supprimer définitivement
                              </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}

                  <EmailInbox dossierId={dossier.id} isOwner={dossier.user_id === user?.id} />

                  <p className="mt-5 border-t hairline pt-4 text-xs leading-relaxed text-slate-500">
                    Formats acceptés : PDF, JPG, PNG, WEBP, DOC, DOCX, TXT — 25 Mo maximum par
                    fichier. Le classement par catégorie est déduit du nom du fichier, sans aucune
                    lecture du contenu ; vous pouvez le corriger à tout moment.
                  </p>
                </div>
              )}

              {/* Suivi du traitement : monté quel que soit l'onglet (l'état et l'actualisation continuent),
                  affiché dans le tableau de bord. Une erreur de ce bloc ne bloque jamais le dossier. */}
              {AI_ENGINE && (
                <div hidden={activeTab !== "dashboard"} className="mt-6">
                  <SectionBoundary fallback={<p className="rounded-2xl border hairline bg-cream-50/60 p-4 text-sm text-slate-600">Le suivi du traitement est momentanément indisponible. Vos pièces et vos documents restent accessibles.</p>}>
                    <AiPanel
                      dossierId={dossier.id}
                      ownerId={dossier.user_id}
                      canManage={isAdmin || dossier.user_id === user?.id}
                      isAdmin={isAdmin}
                      closed={closed}
                      pieceCount={pieces.length}
                      pieceIds={pieces.map((d) => d.id)}
                      documentNames={Object.fromEntries(documents.map((d) => [d.id, d.file_name]))}
                      onProgress={setAiProgress}
                      onPublished={() => {
                        void refreshDocs();
                        void reloadDeadlines(dossier.id, setDeadlines);
                      }}
                    />
                  </SectionBoundary>
                </div>
              )}

              {activeTab === "dashboard" && (
                <div className="mt-6 space-y-6">

                  <div className="rounded-2xl border hairline bg-white p-6 shadow-card sm:p-8">
                  <DeliverablesGrid
                    files={deliverableFiles}
                    caption={aiDeliverables.length ? `Dernière version publiée le ${fmtDate(aiDeliverables[aiDeliverables.length - 1].created_at)}` : null}
                    emptyLabel={aiProgress.processing ? "En préparation…" : "Pas encore disponibles."}
                    catalogHint={aiActive}
                    actions={
                      INTELLIGENCE ? (
                        <SectionBoundary>
                        <DossierIntelligence
                          dossierId={dossier.id}
                          ownerId={dossier.user_id}
                          title={dossier.title || "Dossier"}
                          isOwner={dossier.user_id === user?.id}
                          pieces={pieces.map((d) => ({ id: d.id, file_name: d.file_name }))}
                          available={[...new Set(deliverableFiles.map((f) => f.key))]}
                          deadlines={deadlines}
                          onFile={(k) => void deliverableFiles.find((f) => f.key === k)?.download()}
                          onChanged={() => void reloadDeadlines(dossier.id, setDeadlines)}
                          draft={iaDraft}
                          onDraftDone={() => setIaDraft(null)}
                        />
                        </SectionBoundary>
                      ) : undefined
                    }
                    rowAction={
                      askIa
                        ? (d) => <CommandesRapides commandes={commandesDocument(d.label)} sujet={d.label} onChoose={askIa} />
                        : undefined
                    }
                    busy={zipping}
                    onDownloadAll={() => downloadZip(deliverables, `documents-${dossier.title || dossier.id}.zip`)}
                  />

                  {/* Versions précédentes des documents générés : conservées, montrées sur demande seulement. */}
                  {previousVersions.length > 0 && (
                    <details className="mt-3" open={prevOpen} onToggle={(e) => setPrevOpen(e.currentTarget.open)}>
                      <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-navy-900">
                        Versions précédentes ({previousVersions.length})
                      </summary>
                      {prevOpen && (
                        <ul className="mt-2 space-y-2">
                          {/* ponytail: les PIECES_PAGE fichiers les plus récents ; pagination si des dossiers en accumulent davantage. */}
                          {previousVersions.slice(0, PIECES_PAGE).map((doc) => (
                            <DocRow
                              key={doc.id}
                              doc={doc}
                              link={links[doc.id]}
                              onRefreshLink={() => refreshLink(doc)}
                              showCategory={false}
                            />
                          ))}
                        </ul>
                      )}
                    </details>
                  )}

                  {otherGenerated.length > 0 && (
                    <div className="mt-8 border-t hairline pt-6">
                      <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                        Autres documents
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-slate-500">
                        Documents générés pour ce dossier dont l'intitulé ne correspond pas au
                        catalogue ci-dessus — conservés tels quels.
                      </p>
                      <ul className="mt-4 space-y-2">
                        {otherGenerated.map((doc) => (
                          <DocRow
                            key={doc.id}
                            doc={doc}
                            link={links[doc.id]}
                            onRefreshLink={() => refreshLink(doc)}
                            onReimport={isAdmin ? (f) => void handleReimport(doc, f) : undefined}
                            onDelete={isAdmin ? () => handleHardDelete(doc) : undefined}
                            busy={busyId === doc.id}
                            onAsk={askIa}
                            showCategory={false}
                          />
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Analyse automatique active : le client ne voit ce bloc que s'il contient un document (aucune attente d'un dépôt manuel). */}
                  {(isAdmin || !aiActive || manualDeliverables.length > 0) && (
                  <div className="mt-8 border-t hairline pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                      {aiActive ? "Autres documents" : "Documents déposés par l'équipe ClairDossier"}
                    </p>
                  </div>

                  {manualDeliverables.length === 0 ? (
                    <p className="mt-4 text-sm leading-relaxed text-slate-500">
                      {isAdmin
                        ? "Aucun document déposé manuellement. Vous pouvez en ajouter ci-dessous : le client y accédera depuis son espace."
                        : "Les documents déposés par l'équipe ClairDossier apparaîtront ici."}
                    </p>
                  ) : (
                    <ul className="mt-5 space-y-2">
                      {manualDeliverables.map((doc) => (
                        <DocRow
                          key={doc.id}
                          doc={doc}
                          link={links[doc.id]}
                          onRefreshLink={() => refreshLink(doc)}
                          onReimport={isAdmin ? (f) => void handleReimport(doc, f) : undefined}
                          onDelete={isAdmin ? () => handleHardDelete(doc) : undefined}
                          busy={busyId === doc.id}
                          onAsk={askIa}
                          showCategory={false}
                        />
                      ))}
                    </ul>
                  )}

                  {isAdmin && (
                    <div className="mt-6 border-t hairline pt-5">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-gold-500 px-5 py-2.5 text-sm font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5">
                        {delivering ? "Envoi…" : "Déposer un document pour le client"}
                        {!delivering && <ArrowRightIcon width={14} height={14} strokeWidth={2} />}
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          disabled={delivering}
                          onChange={(e) => {
                            void handleDeliver(e.target.files);
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                      <p className="mt-2 text-xs leading-relaxed text-slate-500">
                        Les fichiers déposés ici sont visibles et téléchargeables par le client
                        depuis son espace.
                      </p>
                    </div>
                  )}
                  </div>
                  )}
                  </div>
                </div>
              )}

              {activeTab === "echeances" && (
                <div className="mt-6 rounded-2xl border hairline bg-white p-7 shadow-card sm:p-9">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                    Échéances
                  </p>

                  {deadlinesOn ? (
                    <>
                      {/* Ajout / modification d'une échéance. */}
                      {canWrite && (
                      <form
                        className="mt-5 grid gap-3 rounded-xl bg-cream-50 p-5 sm:grid-cols-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveDeadline();
                        }}
                      >
                        <div className="sm:col-span-2">
                          <label
                            htmlFor="dl-title"
                            className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500"
                          >
                            {dlEditing ? "Modifier l'échéance" : "Ajouter une échéance"}
                          </label>
                          <input
                            id="dl-title"
                            value={dlTitle}
                            onChange={(e) => setDlTitle(e.target.value)}
                            placeholder="Ex. Échéance de paiement, audience, fin de préavis…"
                            required
                            maxLength={140}
                            className="mt-1.5 w-full rounded-xl border hairline-strong bg-white px-4 py-2.5 text-sm text-navy-900 placeholder:text-slate-500"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="dl-date"
                            className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500"
                          >
                            Date
                          </label>
                          <input
                            id="dl-date"
                            type="date"
                            value={dlDate}
                            onChange={(e) => setDlDate(e.target.value)}
                            required
                            className="mt-1.5 w-full rounded-xl border hairline-strong bg-white px-4 py-2.5 text-sm text-navy-900"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="dl-time"
                              className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500"
                            >
                              Heure (option)
                            </label>
                            <input
                              id="dl-time"
                              type="time"
                              value={dlTime}
                              onChange={(e) => setDlTime(e.target.value)}
                              className="mt-1.5 w-full rounded-xl border hairline-strong bg-white px-3 py-2.5 text-sm text-navy-900"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="dl-priority"
                              className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500"
                            >
                              Priorité
                            </label>
                            <select
                              id="dl-priority"
                              value={dlPriority}
                              onChange={(e) =>
                                setDlPriority(e.target.value as DeadlineRow["priority"])
                              }
                              className="mt-1.5 w-full rounded-xl border hairline-strong bg-white px-3 py-2.5 text-sm text-navy-900"
                            >
                              <option value="haute">Haute</option>
                              <option value="normale">Normale</option>
                              <option value="basse">Basse</option>
                            </select>
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <label
                            htmlFor="dl-desc"
                            className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500"
                          >
                            Description (option)
                          </label>
                          <input
                            id="dl-desc"
                            value={dlDescription}
                            onChange={(e) => setDlDescription(e.target.value)}
                            maxLength={300}
                            className="mt-1.5 w-full rounded-xl border hairline-strong bg-white px-4 py-2.5 text-sm text-navy-900"
                          />
                        </div>
                        <div className="flex items-center gap-3 sm:col-span-2">
                          <button
                            type="submit"
                            disabled={dlSaving || !dlTitle.trim() || !dlDate}
                            className="rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800 disabled:opacity-60"
                          >
                            {dlSaving
                              ? "Enregistrement…"
                              : dlEditing
                                ? "Enregistrer la modification"
                                : "Ajouter l'échéance"}
                          </button>
                          {dlEditing && (
                            <button
                              type="button"
                              onClick={resetDeadlineForm}
                              className="text-xs font-medium text-slate-500 hover:text-navy-900"
                            >
                              Annuler
                            </button>
                          )}
                        </div>
                      </form>
                      )}

                      {deadlines.length === 0 ? (
                        <p className="mt-5 text-sm leading-relaxed text-slate-500">
                          Aucune échéance enregistrée. Ajoutez une date importante pour la garder
                          sous les yeux à chaque consultation du dossier.
                        </p>
                      ) : (
                        (["retard", "a-venir", "terminee"] as const).map((bucket) => {
                          const items = deadlines.filter(
                            (d) => deadlineStatus(d.due_date, d.done) === bucket,
                          );
                          if (items.length === 0) return null;
                          const titles = {
                            retard: "En retard",
                            "a-venir": "À venir",
                            terminee: "Terminées",
                          } as const;
                          return (
                            <div key={bucket} className="mt-6">
                              <p
                                className={`font-mono text-[0.65rem] uppercase tracking-[0.16em] ${
                                  bucket === "retard" ? "text-red-600" : "text-slate-500"
                                }`}
                              >
                                {titles[bucket]} ({items.length})
                              </p>
                              <ul className="mt-2 space-y-2">
                                {items.map((d) => (
                                  <li
                                    key={d.id}
                                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                                      bucket === "retard"
                                        ? "border-red-200 bg-red-50"
                                        : "hairline bg-cream-50"
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={`font-medium ${
                                          d.done ? "text-slate-500 line-through" : "text-navy-900"
                                        }`}
                                      >
                                        {d.title}
                                        {d.priority === "haute" && !d.done && (
                                          <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 font-mono text-[0.6rem] uppercase tracking-[0.1em] text-red-700">
                                            Haute
                                          </span>
                                        )}
                                      </p>
                                      <p className="mt-0.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-slate-500">
                                        {fmtShort(`${d.due_date}T00:00:00`)}
                                        {d.due_time ? ` · ${d.due_time.slice(0, 5)}` : ""}
                                        {d.description ? ` · ${d.description}` : ""}
                                      </p>
                                    </div>
                                    {askIa && !d.done && (
                                      <CommandesRapides
                                        commandes={commandesEcheance(d, new Date().toLocaleDateString("fr-CA"))}
                                        sujet={d.title}
                                        onChoose={askIa}
                                      />
                                    )}
                                    {canWrite && (
                                    <div className="flex shrink-0 items-center gap-3">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleDeadline(d)}
                                        className="text-xs font-medium text-navy-900 border-b hairline-gold pb-0.5 hover:text-gold-700"
                                      >
                                        {d.done ? "Rouvrir" : "Terminer"}
                                      </button>
                                      {!d.done && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDlEditing(d.id);
                                            setDlTitle(d.title);
                                            setDlDate(d.due_date);
                                            setDlTime(d.due_time?.slice(0, 5) ?? "");
                                            setDlPriority(d.priority);
                                            setDlDescription(d.description ?? "");
                                          }}
                                          className="text-xs font-medium text-navy-900 border-b hairline-gold pb-0.5 hover:text-gold-700"
                                        >
                                          Modifier
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteDeadline(d)}
                                        className="text-xs font-medium text-red-600 hover:text-red-700"
                                      >
                                        Supprimer
                                      </button>
                                    </div>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          );
                        })
                      )}

                      <p className="mt-6 text-xs leading-relaxed text-slate-500">
                        Rappels automatiques : à l'étude — aucune échéance n'est créée
                        automatiquement à votre place.
                      </p>
                    </>
                  ) : null}

                  {/* Dates renseignées à la création (toujours affichées). */}
                  {dateEntries.length > 0 && (
                    <div className={deadlinesOn ? "mt-6 border-t hairline pt-5" : "mt-5"}>
                      <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-slate-500">
                        Dates renseignées à la création
                      </p>
                      <dl className="mt-2 divide-y hairline border-y hairline">
                        {dateEntries.map(([key, value]) => (
                          <div
                            key={key}
                            className="flex flex-col gap-1 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                          >
                            <dt className="text-sm font-medium text-slate-500">{labelFor(key)}</dt>
                            <dd className="max-w-md text-sm text-navy-900 sm:text-right">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  {!deadlinesOn && dateEntries.length === 0 && (
                    <p className="mt-4 text-sm leading-relaxed text-slate-500">
                      Aucune échéance renseignée sur ce dossier.
                    </p>
                  )}

                  {situation && (
                    <div className="mt-6 rounded-xl bg-cream-100 p-5">
                      <p className="font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500">
                        Situation
                      </p>
                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-navy-900">
                        {situation}
                      </p>
                    </div>
                  )}

                  {dossier.legal_review_requested && (
                    <p className="mt-6 inline-flex items-center gap-2 rounded-full border hairline-gold bg-gold-500/10 px-4 py-2 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-gold-700">
                      Préavis juridique demandé
                    </p>
                  )}
                </div>
              )}

              {activeTab === "activite" && (
                <div className="mt-6 rounded-2xl border hairline bg-white p-7 shadow-card sm:p-9">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                    Activité du dossier
                  </p>
                  {activityGroups.length === 0 ? (
                    <p className="mt-4 text-sm text-slate-500">
                      L'activité du dossier apparaîtra ici.
                    </p>
                  ) : (
                    <div className="mt-5 space-y-6">
                      {activityGroups.map((g) => (
                        <div key={g.label}>
                          <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-slate-500">
                            {g.label}
                          </p>
                          <ul className="mt-2 space-y-1.5">
                            {g.items.map((item) => (
                              <li key={item.key} className="flex items-baseline gap-3 text-sm">
                                <span className="shrink-0 font-mono text-[0.68rem] text-slate-500">
                                  {new Date(item.at).toLocaleTimeString("fr-FR", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                                <span className="text-navy-900">{item.label}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── Garanties : validation humaine + aide à la préparation ── */}
              <div className="mt-6 rounded-2xl border hairline bg-white p-7 shadow-card sm:p-9">
                <p className="text-sm leading-relaxed text-slate-500">
                  <span className="font-medium text-navy-900">
                    Aucun envoi ne sera effectué sans votre confirmation.
                  </span>{" "}
                  ClairDossier vous aide à préparer et organiser votre dossier. Toute fonction
                  d'ordre juridique reste une aide à la préparation et doit pouvoir être vérifiée ou
                  validée par un professionnel habilité lorsque cela est nécessaire.
                </p>
              </div>

              <div className="mt-8">
                <Link
                  to="/compte"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-900 border-b hairline-gold pb-0.5 transition-colors hover:text-gold-700"
                >
                  ← Retour à mes dossiers
                </Link>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}
