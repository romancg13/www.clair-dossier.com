import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Seo } from "../lib/seo";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import {
  checkSuperAdmin,
  hasAdminNotes,
  hasAuditLogs,
  logAudit,
  fetchAdminEntitlements,
  hasAutomationEngine,
  type AdminEntitlementRow,
} from "../lib/admin";
import {
  ClientEntitlementPanel,
  NewDossiersSection,
  NotificationsSection,
  SubscriptionsTable,
} from "../components/admin/AdminAutomation";
import { AdminRequests } from "../components/admin/AdminRequests";
import { AdminRevenue } from "../components/admin/AdminRevenue";
import { AdminCampaign } from "../components/admin/AdminCampaign";
import { AdminPrivateAi } from "../components/admin/AdminPrivateAi";
import { AdminSupervision } from "../components/admin/AdminSupervision";
import { AssistanceIntervenant } from "../components/assistance/AssistanceIntervenant";
import {
  COLONNES_REPLI,
  STATUS_LABELS,
  chargerSuivi,
  dossiersValides,
  intakeBucket,
  type ActionSuivi,
  type SuiviDossier,
} from "../components/admin/suivi";

/**
 * Console d'administration (/admin) — réservée à l'admin global.
 *
 * La garde frontend (redirection) n'est qu'un confort : CHAQUE requête émise
 * ici est validée côté base par la RLS (is_admin / is_super_admin en
 * SECURITY DEFINER). Un utilisateur normal qui atteindrait cette route ne
 * lirait rien : toutes les listes reviendraient vides et toute écriture
 * serait refusée par PostgreSQL. Aucune élévation de privilège côté client.
 *
 * Aucun contenu de dossier n'est lu ici : ni titre, ni pièce, ni analyse (voir suivi.ts).
 * Le seul chemin vers un dossier est l'onglet Assistance, sur accord du client.
 */

type ProfileRow = {
  id: string;
  full_name: string | null;
  company_name: string | null;
  company_type: string | null;
  phone: string | null;
  created_at: string;
};

type AuditRow = {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  target_user_id: string | null;
  created_at: string;
};

type NoteRow = { id: string; target_user_id: string; body: string; created_at: string };

const SECTIONS = [
  { id: "dashboard", label: "Tableau de bord" },
  { id: "nouveaux", label: "Nouveaux dossiers" },
  { id: "clients", label: "Clients" },
  { id: "dossiers", label: "Dossiers" },
  { id: "assistance", label: "Assistance" },
  { id: "corbeille", label: "Corbeille" },
  { id: "activite", label: "Activité" },
  { id: "notifications", label: "Notifications" },
  { id: "demandes", label: "Demandes & Journal" },
  { id: "ia", label: "IA privée" },
  { id: "supervision", label: "Supervision" },
  { id: "abonnements", label: "Abonnements" },
  { id: "diagnostic", label: "Diagnostic" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

function fmt(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border hairline bg-white p-6 shadow-card ${className}`}>
      {children}
    </div>
  );
}

function Stat({ label, value, warn = false }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div className="rounded-xl border hairline bg-white p-4">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className={`mt-1.5 font-display text-2xl font-semibold ${warn ? "text-red-600" : "text-navy-900"}`}>
        {value}
      </p>
    </div>
  );
}

export function AdminConsole() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [section, setSection] = useState<SectionId>("dashboard");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Capacités (migrations appliquées ou non).
  const [caps, setCaps] = useState({ audit: false, notes: false });
  const [capsReady, setCapsReady] = useState(false);
  const [automation, setAutomation] = useState(false);
  const [entitlements, setEntitlements] = useState<AdminEntitlementRow[] | null>(null);

  // Données.
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [dossiers, setDossiers] = useState<SuiviDossier[]>([]);
  // Fonctions de suivi absentes de la base : états et dates en lecture seule, pas d'assistance.
  const [lectureSeule, setLectureSeule] = useState(true);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [clientOpen, setClientOpen] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    (async () => {
      const { data } = await supabase.rpc("is_admin");
      if (!active) return;
      if (data !== true) {
        setAllowed(false);
        navigate("/compte", { replace: true });
        return;
      }
      setAllowed(true);
      const [sa, auditOk, notesOk] = await Promise.all([
        checkSuperAdmin(),
        hasAuditLogs(),
        hasAdminNotes(),
      ]);
      if (!active) return;
      setSuperAdmin(sa);
      setCaps({ audit: auditOk, notes: notesOk });
      setCapsReady(true);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id]);

  // Les données (dossiers, profils, e-mails…) ne sont demandées qu'une fois le
  // rôle admin confirmé par la base (is_admin) et les capacités détectées.
  useEffect(() => {
    if (!allowed || !capsReady) return;
    let active = true;
    (async () => {
      await reloadAll(caps.audit, caps.notes, (fn) => active && fn());
      if (active) setLoading(false);
      void logAudit("admin_console_ouverte", "console");
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, capsReady]);

  async function reloadAll(
    auditOk: boolean,
    notesOk: boolean,
    guard: (fn: () => void) => void = (fn) => fn(),
  ) {
    const [p, em, suivi, au, no] = await Promise.all([
      supabase.from("profiles").select("id,full_name,company_name,company_type,phone,created_at"),
      supabase.rpc("admin_user_emails"),
      chargerSuivi({
        suivi: () => supabase.rpc("admin_dossiers_suivi"),
        repli: () => supabase.from("dossiers").select(COLONNES_REPLI).order("created_at", { ascending: false }),
      }),
      auditOk
        ? supabase
            .from("audit_logs")
            .select("id,action,resource_type,resource_id,target_user_id,created_at")
            .order("created_at", { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [] }),
      notesOk
        ? supabase
            .from("admin_notes")
            .select("id,target_user_id,body,created_at")
            .order("created_at", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [] }),
    ]);
    const ents = await fetchAdminEntitlements();
    const automationOk = await hasAutomationEngine();
    guard(() => {
      setEntitlements(ents);
      setAutomation(automationOk);
      setProfiles((p.data as ProfileRow[] | null) ?? []);
      const map: Record<string, string> = {};
      for (const e of (em.data as { id: string; email: string }[] | null) ?? []) map[e.id] = e.email;
      setEmails(map);
      setDossiers(suivi.dossiers);
      setLectureSeule(suivi.lectureSeule);
      if (suivi.erreur) setError("Le suivi des dossiers est momentanément indisponible.");
      setAudit((au.data as AuditRow[] | null) ?? []);
      setNotes((no.data as NoteRow[] | null) ?? []);
    });
  }

  async function refresh() {
    await reloadAll(caps.audit, caps.notes);
  }

  const activeDossiers = dossiers.filter((d) => !d.deleted_at);
  const trashedDossiers = dossiers.filter((d) => d.deleted_at);
  const newCount = automation ? dossiersValides(dossiers).filter((d) => intakeBucket(d) === "nouveau").length : 0;
  const pieces = lectureSeule ? "—" : activeDossiers.reduce((n, d) => n + (d.pieces ?? 0), 0);

  const q = query.trim().toLowerCase();
  const matchProfile = (p: ProfileRow) =>
    !q ||
    [p.full_name, p.company_name, emails[p.id], p.id, p.phone]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  const matchDossier = (d: SuiviDossier) =>
    !q ||
    [d.reference, d.id, emails[d.user_id]]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));

  const profileIds = new Set(profiles.map((p) => p.id));
  const dossiersSansProfil = activeDossiers.filter((d) => !profileIds.has(d.user_id));

  /* ── Suivi ─────────────────────────────────────────────────────────────── */

  async function suivre(d: SuiviDossier, changement: ActionSuivi, action: string, meta?: Record<string, string>): Promise<boolean> {
    const { error: e } = await supabase.rpc("admin_dossier_suivre", { p_dossier: d.id, ...changement });
    if (e) {
      setError("Modification refusée par le serveur : rien n'a été modifié.");
      return false;
    }
    void logAudit(action, "dossier", d.id, d.user_id, meta);
    await refresh();
    return true;
  }

  /* ── Clients ──────────────────────────────────────────────────────────── */

  async function sendReset(email: string, userId: string) {
    const { error: e } = await supabase.auth.resetPasswordForEmail(email);
    if (e) {
      setError("Envoi du lien de réinitialisation refusé (limite de débit ?).");
      return;
    }
    setNotice(`Lien de réinitialisation envoyé à ${email}.`);
    void logAudit("reset_password_envoye", "utilisateur", userId, userId);
  }

  async function addNote(targetUserId: string) {
    const body = noteDraft.trim();
    if (!body || !user) return;
    const { error: e } = await supabase.from("admin_notes").insert({
      target_user_id: targetUserId,
      author_id: user.id,
      body,
    });
    if (e) {
      setError("Note refusée (migration super admin appliquée ?).");
      return;
    }
    setNoteDraft("");
    void logAudit("note_interne_ajoutee", "utilisateur", targetUserId, targetUserId);
    await refresh();
  }

  if (authLoading || allowed === null) {
    return (
      <section className="bg-cream-50">
        <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
          <p className="text-sm text-slate-500">Vérification des autorisations…</p>
        </div>
      </section>
    );
  }
  if (!allowed) return null;

  return (
    <>
      <Seo title="Console d'administration" description="Administration ClairDossier." path="/compte" noindex />
      <section className="bg-cream-50">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 lg:px-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">
                Console d'administration
              </p>
              <h1 className="mt-2 font-display text-3xl font-semibold text-navy-900">
                {superAdmin ? "Super admin" : "Support"} · ClairDossier
              </h1>
              {!caps.audit && (
                <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-500">
                  Le journal d'audit s'active après application de la migration « super admin » (dossier supabase/migrations).
                </p>
              )}
            </div>
            <Link
              to="/compte"
              className="rounded-full border hairline-strong bg-white px-4 py-2 text-sm font-medium text-navy-900 transition-colors hover:bg-cream-100"
            >
              ← Mon compte
            </Link>
          </div>

          {(error || notice) && (
            <p
              role={error ? "alert" : "status"}
              className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                error ? "border-red-200 bg-red-50 text-red-700" : "hairline-gold bg-gold-500/10 text-navy-900"
              }`}
            >
              {error ?? notice}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                }}
                className="ml-3 text-xs underline"
              >
                Fermer
              </button>
            </p>
          )}

          {/* Recherche globale */}
          <div className="mt-6">
            <label htmlFor="admin-search" className="sr-only">
              Recherche globale
            </label>
            <input
              id="admin-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un client, un e-mail, une référence de dossier…"
              className="w-full max-w-xl rounded-full border hairline-strong bg-white px-5 py-3 text-sm text-navy-900 placeholder:text-slate-500"
            />
          </div>

          {/* Navigation sections (aria-pressed : boutons de section, pas de
              role="tab" sans tabpanel associé) */}
          <div className="mt-6 flex gap-1 overflow-x-auto whitespace-nowrap border-b hairline">
            {SECTIONS.filter((s) => s.id !== "assistance" || !lectureSeule).map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={section === s.id}
                onClick={() => setSection(s.id)}
                className={`-mb-px shrink-0 rounded-t-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                  section === s.id
                    ? "border-b-2 border-gold-500 text-navy-900"
                    : "text-slate-500 hover:text-navy-900"
                }`}
              >
                {s.label}
                {s.id === "nouveaux" && newCount > 0 ? ` (${newCount})` : ""}
                {s.id === "corbeille" && trashedDossiers.length > 0 ? ` (${trashedDossiers.length})` : ""}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="mt-8 text-sm text-slate-500">Chargement des données…</p>
          ) : (
            <>
              {section === "dashboard" && (
                <div className="mt-8 space-y-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/dossier/nouveau"
                      className="rounded-full bg-gold-500 px-4 py-2 text-xs font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5"
                    >
                      + Dossier
                    </Link>
                    {(
                      [
                        ["corbeille", "Corbeille"],
                        ["diagnostic", "Diagnostic"],
                        ["clients", "Clients"],
                        ["activite", "Activité"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSection(id)}
                        className="rounded-full border hairline-strong bg-white px-4 py-2 text-xs font-medium text-navy-900 hover:bg-cream-100"
                      >
                        {label}
                      </button>
                    ))}
                    <span className="ml-auto font-mono text-[0.65rem] uppercase tracking-[0.12em] text-slate-500">
                      Base de données : {profiles.length + dossiers.length > 0 || emails ? "opérationnelle" : "à vérifier"} · Stripe : voir dashboard
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <Stat label="Clients" value={profiles.length} />
                    <Stat label="Dossiers actifs" value={activeDossiers.length} />
                    <Stat label="Pièces" value={pieces} />
                    <Stat label="Corbeille dossiers" value={trashedDossiers.length} />
                    <Stat label="Dossiers sans profil" value={dossiersSansProfil.length} warn={dossiersSansProfil.length > 0} />
                    <Stat label="Actions admin (100 dern.)" value={caps.audit ? audit.length : "—"} />
                  </div>
                  <AdminCampaign />
                  <Card>
                    <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                      Derniers dossiers
                    </p>
                    <ul className="mt-4 space-y-2">
                      {activeDossiers.slice(0, 8).map((d) => (
                        <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="min-w-0 flex-1 font-medium text-navy-900">{d.reference}</span>
                          <span className="font-mono text-[0.62rem] uppercase tracking-[0.1em] text-slate-500">
                            {emails[d.user_id] ?? "—"} · {fmt(d.created_at)} ·{" "}
                            {STATUS_LABELS[d.status] ?? d.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                </div>
              )}

              {section === "nouveaux" &&
                (automation ? (
                  <NewDossiersSection
                    dossiers={dossiers}
                    lectureSeule={lectureSeule}
                    suivre={suivre}
                    userId={user?.id}
                    emails={emails}
                    names={Object.fromEntries(profiles.map((pr) => [pr.id, pr.full_name || pr.company_name || ""]))}
                    onViewClient={(uid) => {
                      setSection("clients");
                      setClientOpen(uid);
                      setQuery(emails[uid] ?? "");
                    }}
                    onError={setError}
                    onNotice={setNotice}
                  />
                ) : (
                  <Card className="mt-8">
                    <p className="text-sm text-slate-500">
                      La file des nouveaux dossiers s'active après application de la migration
                      « automatisation » (voir TODO_ADMIN.md). En attendant, l'onglet Dossiers liste tout.
                    </p>
                  </Card>
                ))}

              {section === "notifications" &&
                (automation ? (
                  <NotificationsSection
                    userId={user?.id}
                    emails={emails}
                    names={Object.fromEntries(profiles.map((pr) => [pr.id, pr.full_name || pr.company_name || ""]))}
                    onError={setError}
                    onNotice={setNotice}
                  />
                ) : (
                  <Card className="mt-8">
                    <p className="text-sm text-slate-500">
                      Les notifications internes s'activent après application de la migration « automatisation ».
                    </p>
                  </Card>
                ))}

              {section === "demandes" && <AdminRequests onError={setError} />}
              {section === "assistance" && !lectureSeule && <AssistanceIntervenant dossiers={dossiers} />}
              {section === "ia" && <AdminPrivateAi emails={emails} onError={setError} />}
              {section === "supervision" && <AdminSupervision emails={emails} onError={setError} />}

              {section === "clients" && (
                <div className="mt-8 space-y-3">
                  {profiles.filter(matchProfile).map((p) => {
                    const clientDossiers = activeDossiers.filter((d) => d.user_id === p.id);
                    const clientNotes = notes.filter((n) => n.target_user_id === p.id);
                    const open = clientOpen === p.id;
                    const email = emails[p.id];
                    return (
                      <Card key={p.id}>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-navy-900">
                              {p.full_name || p.company_name || email || p.id.slice(0, 8)}
                              {p.company_name && p.full_name ? ` · ${p.company_name}` : ""}
                            </p>
                            <p className="mt-0.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-slate-500">
                              {email ?? "e-mail indisponible"} · inscrit le {fmt(p.created_at)} ·{" "}
                              {clientDossiers.length} dossier{clientDossiers.length > 1 ? "s" : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {email && (
                              <button
                                type="button"
                                onClick={() => sendReset(email, p.id)}
                                className="rounded-full border hairline-strong bg-white px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-cream-100"
                              >
                                Réinitialiser le mot de passe
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setClientOpen(open ? null : p.id)}
                              aria-expanded={open}
                              className="rounded-full bg-navy-900 px-3 py-1.5 text-xs font-semibold text-cream-50 hover:bg-navy-800"
                            >
                              {open ? "Fermer" : "Détail"}
                            </button>
                          </div>
                        </div>
                        {open && (
                          <div className="mt-4 border-t hairline pt-4">
                            <ClientEntitlementPanel
                              row={entitlements?.find((r) => r.user_id === p.id)}
                              email={email ?? null}
                              superAdmin={superAdmin}
                              onChanged={() => void refresh()}
                              onError={setError}
                              onNotice={setNotice}
                            />
                            <p className="mt-4 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-slate-500">
                              Dossiers (suivi sans contenu)
                            </p>
                            <ul className="mt-2 space-y-1.5">
                              {clientDossiers.length === 0 && (
                                <li className="text-sm text-slate-500">Aucun dossier actif.</li>
                              )}
                              {clientDossiers.map((d) => (
                                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                  <span className="min-w-0 flex-1 text-navy-900">{d.reference}</span>
                                  <span className="font-mono text-[0.62rem] text-slate-500">
                                    {STATUS_LABELS[d.status] ?? d.status}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            {caps.notes && (
                              <div className="mt-4">
                                <p className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-slate-500">
                                  Notes internes (jamais visibles par le client)
                                </p>
                                <ul className="mt-2 space-y-1.5">
                                  {clientNotes.map((n) => (
                                    <li key={n.id} className="rounded-lg bg-cream-50 px-3 py-2 text-sm text-navy-900">
                                      <span className="font-mono text-[0.6rem] text-slate-500">{fmt(n.created_at)}</span>{" "}
                                      {n.body}
                                    </li>
                                  ))}
                                </ul>
                                <form
                                  className="mt-2 flex gap-2"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    void addNote(p.id);
                                  }}
                                >
                                  <input
                                    value={noteDraft}
                                    onChange={(e) => setNoteDraft(e.target.value)}
                                    placeholder="Ajouter une note interne…"
                                    aria-label="Note interne"
                                    className="flex-1 rounded-full border hairline-strong bg-white px-4 py-2 text-sm"
                                  />
                                  <button
                                    type="submit"
                                    className="rounded-full bg-navy-900 px-4 py-2 text-xs font-semibold text-cream-50 hover:bg-navy-800"
                                  >
                                    Noter
                                  </button>
                                </form>
                              </div>
                            )}
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              )}

              {section === "dossiers" && (
                <div className="mt-8 space-y-2">
                  {activeDossiers.filter(matchDossier).map((d) => (
                    <Card key={d.id} className="!p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-navy-900">{d.reference}</p>
                          <p className="mt-0.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-slate-500">
                            {emails[d.user_id] ?? d.user_id.slice(0, 8)} · {fmt(d.created_at)} ·{" "}
                            {d.pieces === null ? "nombre de pièces inconnu" : `${d.pieces} pièce${d.pieces > 1 ? "s" : ""}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="sr-only" htmlFor={`st-${d.id}`}>
                            Statut du dossier
                          </label>
                          <select
                            id={`st-${d.id}`}
                            value={d.status}
                            // Brouillon : seul le client le valide.
                            disabled={lectureSeule || !d.submitted_at}
                            onChange={(e) => void suivre(d, { p_status: e.target.value }, "dossier_statut", { ancien: d.status, nouveau: e.target.value })}
                            className="rounded-full border hairline-strong bg-white px-3 py-1.5 text-xs text-navy-900"
                          >
                            {Object.entries(STATUS_LABELS).map(([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              )}

              {section === "corbeille" && (
                <Card className="mt-8">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                    Dossiers dans la corbeille ({trashedDossiers.length})
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    Le client restaure un dossier depuis son compte. L'effacement définitif d'un dossier validé se demande à l'équipe.
                  </p>
                  <ul className="mt-3 space-y-2">
                    {trashedDossiers.filter(matchDossier).map((d) => (
                      <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border hairline bg-cream-50 px-4 py-3 text-sm">
                        <span className="text-navy-900">{d.reference}</span>
                        <span className="font-mono text-[0.62rem] text-slate-500">
                          {emails[d.user_id] ?? "—"} · mis à la corbeille le {d.deleted_at ? fmt(d.deleted_at) : "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {section === "activite" && (
                <Card className="mt-8">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                    Journal d'audit admin (non effaçable depuis l'interface)
                  </p>
                  {!caps.audit ? (
                    <p className="mt-3 text-sm text-slate-500">
                      Le journal s'active après application de la migration super admin.
                    </p>
                  ) : audit.length === 0 ? (
                    <p className="mt-3 text-sm text-slate-500">Aucune action enregistrée.</p>
                  ) : (
                    <ul className="mt-4 space-y-1.5">
                      {audit.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-baseline gap-3 text-sm">
                          <span className="font-mono text-[0.65rem] text-slate-500">
                            {new Date(a.created_at).toLocaleString("fr-FR")}
                          </span>
                          <span className="text-navy-900">
                            {a.action.replaceAll("_", " ")} · {a.resource_type}
                            {a.target_user_id ? ` · ${emails[a.target_user_id] ?? a.target_user_id.slice(0, 8)}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}

              {section === "abonnements" && (
                <Card className="mt-8">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                    Abonnements
                  </p>
                  {entitlements ? (
                    <>
                      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500">
                        <strong className="text-navy-900">Stripe est la source de vérité financière</strong> :
                        ces lignes sont recopiées par le webhook signé (offre, statut, période). Changements
                        d'offre, remboursements et résiliations se font dans le dashboard Stripe ; les
                        exceptions de quota se règlent dans la fiche client.
                      </p>
                      <AdminRevenue
                        recentSignupIds={profiles
                          .filter((p) => Date.now() - Date.parse(p.created_at) < 30 * 86_400_000)
                          .map((p) => p.id)}
                      />
                      <SubscriptionsTable rows={entitlements} />
                    </>
                  ) : (
                    <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500">
                      Les paiements passent par des Stripe Payment Links : <strong className="text-navy-900">Stripe est la source de vérité financière</strong>. La synchronisation des
                      abonnements s'active après application de la migration « automatisation » et
                      configuration du webhook Stripe. Gérez clients, factures, remboursements et
                      résiliations directement dans le dashboard Stripe.
                    </p>
                  )}
                  <a
                    href="https://dashboard.stripe.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 hover:bg-navy-800"
                  >
                    Ouvrir le dashboard Stripe ↗
                  </a>
                </Card>
              )}

              {section === "diagnostic" && (
                <Card className="mt-8">
                  <p className={`text-sm font-medium ${dossiersSansProfil.length ? "text-red-600" : "text-navy-900"}`}>
                    Dossiers dont le propriétaire n'a pas de profil — {dossiersSansProfil.length}
                  </p>
                  {dossiersSansProfil.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm text-slate-500">
                      {dossiersSansProfil.slice(0, 10).map((d) => (
                        <li key={d.id}>{d.reference}</li>
                      ))}
                      {dossiersSansProfil.length > 10 && <li>… et {dossiersSansProfil.length - 10} de plus.</li>}
                    </ul>
                  )}
                  <p className="mt-4 text-xs leading-relaxed text-slate-500">
                    Aucune correction automatique. Titres et classement des pièces ne sont plus contrôlés ici : ils
                    appartiennent au client. Les volumes de stockage se lisent dans l'onglet Supervision.
                  </p>
                </Card>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}
