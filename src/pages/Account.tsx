import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { isGenericTitle } from '../lib/dossier-workspace';
import {
  checkAdminDeleteEnabled,
  checkSuperAdmin,
  clientTrashEnabled,
  createSingleFlight,
  hasDossierTrash,
  ownerIdentity,
  trashMenuState,
  trashThenRemove,
  trashWithServerCheck,
  type TrashMenuState,
} from '../lib/admin';
import { DossierCardMenu } from '../components/account/DossierCardMenu';
import { ConfirmDeleteDialog } from '../components/account/ConfirmDeleteDialog';
import { hasDeadlines, deadlineStatus } from '../lib/dossier-workspace';
import { Seo } from '../lib/seo';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { ArrowRightIcon } from '../components/icons';
import { useMyProfile } from '../lib/profile';
import { DraftsPanel, ProfilePanel, SubscriptionPanel } from '../components/account/AccountPanels';
import { MailConnect } from '../components/account/MailConnect';
import { PersonalizeSpace } from '../components/account/PersonalizeSpace';
import { InstallApp } from '../components/pwa/InstallApp';
import { PushToggle } from '../components/pwa/PushToggle';
import { EspaceIntelligence } from '../components/intelligence/EspaceIntelligence';
import { useRechercheDossiers } from '../components/intelligence/RechercheDossiers';
import { memoriserDernierDossier } from '../lib/compte-accueil';
import { deposerPourCreation } from '../lib/depot-rapide';
import { NEW_DOSSIER_PATH } from '../lib/cta';
import { AiAccountPanel } from '../components/account/AiAccountConsent';
import { DeleteAccount } from '../components/account/DeleteAccount';
import { Connecteurs } from '../components/account/Connecteurs';
import { Collaborators, SharedBy } from '../components/account/Collaborators';

// ClairDossier Intelligence (centre d'actions, automatisations, préférences) : build VITE_INTELLIGENCE=1 + migration 20261126120000.
const INTELLIGENCE = import.meta.env.VITE_INTELLIGENCE === '1';
import { greeting } from '../../packages/core/src/index';

type DossierRow = {
  id: string;
  user_id: string;
  typology: string;
  title: string | null;
  status: string;
  created_at: string;
  deleted_at?: string | null;
  deleted_by?: string | null;
};

type ProfileRow = { id: string; company_name: string | null; full_name: string | null };

const STATUS_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  transmis: 'Transmis',
  'en-cours': 'En cours',
  valide: 'Validé',
  archive: 'Archivé',
};

export function Account() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [params] = useSearchParams();
  const paidPlan = params.get('paid');
  // Échéances dépassées (toutes, pas seulement les 5 de « À faire ») : une seule ligne d'urgence en tête.
  const [lateCount, setLateCount] = useState(0);
  // Fichiers glissés sur « Vos dossiers » : création rapide, sans bouton de plus.
  const [survol, setSurvol] = useState(false);
  const [todo, setTodo] = useState<{ id: string; dossier_id: string; title: string; due_date: string; late: boolean }[]>([]);
  const [filter, setFilter] = useState<'tous' | 'actifs' | 'archives'>('tous');
  const [search, setSearch] = useState('');
  const [dossiers, setDossiers] = useState<DossierRow[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [ownerProfiles, setOwnerProfiles] = useState<Record<string, ProfileRow>>({});
  const [menu, setMenu] = useState<TrashMenuState>({ kind: 'hidden' });
  // Corbeille du propriétaire : menu « Supprimer » sur ses dossiers + section Corbeille.
  const [clientTrash, setClientTrash] = useState(false);
  const [trashed, setTrashed] = useState<DossierRow[]>([]);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [toTrash, setToTrash] = useState<DossierRow | null>(null);
  const [trashPending, setTrashPending] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);
  const trashTrigger = useRef<HTMLButtonElement | null>(null);
  const singleFlight = useRef(createSingleFlight());
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  // Une erreur réseau/RLS ne doit pas s'afficher comme « aucun dossier »
  // (état vide trompeur) : on la distingue et on propose de réessayer.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { profile, extended, reload: reloadProfile } = useMyProfile(user?.id);
  // Recherche étendue au contenu de tous les dossiers (build VITE_INTELLIGENCE=1) ; sinon titres seulement.
  const recherche = useRechercheDossiers(INTELLIGENCE);

  useEffect(() => {
    let active = true;
    (async () => {
      // Statut admin (renvoie un booléen pour l'appelant courant uniquement).
      const { data: adminFlag } = await supabase.rpc('is_admin');
      const admin = adminFlag === true;

      // Les politiques RLS renvoient automatiquement TOUS les dossiers à l'admin,
      // et uniquement les siens à un utilisateur normal.
      const trashAware = await hasDossierTrash();
      const { data: rawRows, error: dossiersError } = await supabase
        .from('dossiers')
        .select(`id,user_id,typology,title,status,created_at${trashAware ? ',deleted_at,deleted_by' : ''}`)
        .order('created_at', { ascending: false });
      if (dossiersError) throw dossiersError;
      const allRows = (rawRows as unknown as DossierRow[] | null) ?? [];
      const data = allRows.filter((r) => !r.deleted_at);
      const ownTrash = trashAware && (await clientTrashEnabled());
      if (active) {
        setClientTrash(ownTrash);
        setTrashed(allRows.filter((r) => r.deleted_at && r.user_id === user?.id));
      }
      if (admin) {
        const [superAdmin, server] = await Promise.all([checkSuperAdmin(), checkAdminDeleteEnabled()]);
        if (active) setMenu(trashMenuState({ isAdmin: true, superAdmin, trashColumn: trashAware, server }));
      }

      // « À faire » : échéances ouvertes de l'utilisateur (si la table existe).
      if (await hasDeadlines()) {
        const { data: dls } = await supabase
          .from('dossier_deadlines')
          .select('id,dossier_id,title,due_date,done')
          .eq('done', false)
          .order('due_date', { ascending: true })
          .limit(5);
        if (active && dls) {
          setTodo(
            (dls as { id: string; dossier_id: string; title: string; due_date: string; done: boolean }[]).map((d) => ({
              id: d.id,
              dossier_id: d.dossier_id,
              title: d.title,
              due_date: d.due_date,
              late: deadlineStatus(d.due_date, d.done) === 'retard',
            })),
          );
        }
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const { count } = await supabase
          .from('dossier_deadlines')
          .select('id', { count: 'exact', head: true })
          .eq('done', false)
          .lt('due_date', today);
        if (active) setLateCount(count ?? 0);
      }

      const ownerMap: Record<string, string> = {};
      const emailMap: Record<string, string> = {};
      if (admin) {
        const { data: profs } = await supabase.from('profiles').select('id,company_name,full_name');
        const profMap: Record<string, ProfileRow> = {};
        (profs as ProfileRow[] | null)?.forEach((p) => {
          profMap[p.id] = p;
          const name = p.company_name || p.full_name;
          if (name) ownerMap[p.id] = name;
        });
        if (active) setOwnerProfiles(profMap);
        // Identité (e-mail) du propriétaire — réservé à l'admin (fonction gardée par is_admin()).
        const { data: em } = await supabase.rpc('admin_user_emails');
        (em as { id: string; email: string }[] | null)?.forEach((e) => {
          emailMap[e.id] = e.email;
        });
      }

      if (!active) return;
      setIsAdmin(admin);
      setOwners(ownerMap);
      setEmails(emailMap);
      setDossiers((data as DossierRow[] | null) ?? []);
      setLoadError(null);
      setLoading(false);
    })().catch(() => {
      if (!active) return;
      setLoadError('Impossible de charger vos dossiers pour le moment. Vérifiez votre connexion, puis réessayez.');
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  // Liens internes (#abonnement, #collaborateurs, #installer, #personnaliser…) : la section est amenée à l'écran
  // une fois la page chargée (le routeur ne le fait pas de lui-même).
  useEffect(() => {
    const cible = hash.slice(1);
    if (!cible || loading) return;
    const frame = requestAnimationFrame(() => document.getElementById(cible)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [hash, loading]);

  const glisser = (e: DragEvent, actif: boolean) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setSurvol(actif);
  };
  const deposer = (e: DragEvent) => {
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length === 0) return;
    e.preventDefault();
    setSurvol(false);
    deposerPourCreation(files);
    navigate(NEW_DOSSIER_PATH);
  };

  async function confirmTrash(reason: string) {
    const d = toTrash;
    if (!d || !user) return;
    setTrashError(null);
    setTrashPending(true);
    const outcome = await singleFlight.current(() =>
      trashThenRemove(
        () =>
          trashWithServerCheck({
            update: async () => {
              const { data, error } = await supabase
                .from('dossiers')
                .update(
                  asAdmin(d)
                    ? { deleted_at: new Date().toISOString(), deleted_by: user.id, delete_reason: reason || null }
                    : { deleted_at: new Date().toISOString() },
                )
                .eq('id', d.id)
                .select('deleted_at');
              return { rows: data as { deleted_at: string | null }[] | null, error };
            },
            reread: async () => {
              const { data, error } = await supabase.from('dossiers').select('deleted_at').eq('id', d.id).maybeSingle();
              return { row: data as { deleted_at: string | null } | null, error };
            },
          }),
        () => {
          setDossiers((rows) => rows.filter((r) => r.id !== d.id));
          if (d.user_id === user.id) setTrashed((t) => [{ ...d, deleted_at: new Date().toISOString(), deleted_by: user.id }, ...t]);
        },
      ),
    );
    setTrashPending(false);
    if (!outcome) return;
    if (outcome.ok) {
      setToTrash(null);
      trashTrigger.current?.focus();
    } else {
      setTrashError(outcome.error);
    }
  }

  /** Super admin confirmé par le serveur → corbeille d'administration ; sinon corbeille du propriétaire. */
  function asAdmin(d: DossierRow): boolean {
    return menu.kind === 'enabled' && !(clientTrash && d.user_id === user?.id && !isAdmin);
  }

  function cardMenu(d: DossierRow): TrashMenuState {
    if (menu.kind === 'enabled') return menu;
    if (clientTrash && d.user_id === user?.id) return { kind: 'enabled' };
    return menu;
  }

  async function restore(d: DossierRow) {
    if (restoring) return;
    setRestoring(d.id);
    setRestoreError(null);
    const { data, error } = await supabase
      .from('dossiers')
      .update(isAdmin && menu.kind === 'enabled' ? { deleted_at: null, deleted_by: null, delete_reason: null } : { deleted_at: null })
      .eq('id', d.id)
      .select('deleted_at');
    const row = (data as { deleted_at: string | null }[] | null)?.[0];
    setRestoring(null);
    if (error || !row || row.deleted_at !== null) {
      setRestoreError("Restauration refusée par le serveur : le dossier reste dans la corbeille.");
      return;
    }
    setTrashed((t) => t.filter((x) => x.id !== d.id));
    setDossiers((rows) => [{ ...d, deleted_at: null, deleted_by: null }, ...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)));
  }

  const passages = search.trim().length >= 3 ? recherche.chercher(search.trim()) : [];

  async function handleSignOut() {
    await signOut();
    navigate('/');
  }

  return (
    <>
      <Seo title="Mon compte" description="Votre espace ClairDossier." path="/compte" noindex />
      <section className="bg-cream-50">
        <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8 lg:px-12">

          {isAdmin && (
            <div className="mb-8 rounded-2xl border border-navy-900 bg-navy-900 p-5 text-cream-50">
              <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-500">
                Espace administrateur
              </p>
              <p className="mt-2 text-sm text-cream-50/85">
                Vous voyez l'intégralité des dossiers de la plateforme. Cliquez un dossier pour son suivi et ses pièces.
              </p>
              <Link
                to="/admin"
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-gold-500 px-4 py-2 text-xs font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5"
              >
                Ouvrir la console d'administration →
              </Link>
            </div>
          )}

          {/* Urgence visible d'emblée : une seule ligne quand une échéance est dépassée (détail dans « À faire »). */}
          {!isAdmin && lateCount > 0 && (
            <a href="#a-faire" className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">
              <span aria-hidden="true">●</span>
              {lateCount === 1 ? '1 échéance en retard' : `${lateCount} échéances en retard`}
              <span className="ml-auto underline underline-offset-4">Voir</span>
            </a>
          )}

          {!isAdmin && todo.length > 0 && (
            <div id="a-faire" className="mb-8 scroll-mt-24 rounded-2xl border hairline-gold bg-gold-500/10 p-5">
              <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
                À faire
              </p>
              <ul className="mt-3 space-y-2">
                {todo.map((t) => (
                  <li key={t.id}>
                    <Link
                      to={`/compte/dossier/${t.dossier_id}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm text-navy-900 hover:text-gold-700"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                      <span className={`font-mono text-[0.65rem] uppercase tracking-[0.1em] ${t.late ? 'text-red-600' : 'text-slate-500'}`}>
                        {t.late ? 'En retard · ' : ''}
                        {new Date(`${t.due_date}T00:00:00`).toLocaleDateString('fr-FR')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">
                {isAdmin ? 'Administration' : 'Mon compte'}
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] text-navy-900">
                {greeting(profile)}
              </h1>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-full bg-cream-100 px-5 py-2.5 text-sm font-medium text-navy-900 transition-colors hover:bg-cream-200"
            >
              Se déconnecter
            </button>
          </div>

          {profile && extended && (
            <div id="profil" className="scroll-mt-24">
            <ProfilePanel profile={profile} accountEmail={user?.email ?? null} onSaved={() => void reloadProfile()} />
            </div>
          )}
          {/* Inerte sans VITE_MAIL_CONNECT=1 et sans la migration 20261125130000. */}
          {profile && extended && <MailConnect />}
          {/* Aperçu des options : inerte sans VITE_OPTIONS_PREVIEW=1. */}
          {/* Le seul point d'accès aux options de l'espace client : catalogue sur devis, replié. */}
          <div id="personnaliser" className="scroll-mt-24">
            <PersonalizeSpace />
          </div>
          {/* Application installable : même espace, depuis l'écran d'accueil. */}
          <InstallApp />
          <PushToggle />

          {/* Analyse automatique par compte : masquée tant que l'interrupteur serveur ne l'autorise pas. */}
          {user && (
            <div className="mt-6">
              <AiAccountPanel userId={user.id} />
            </div>
          )}

          {INTELLIGENCE && (
            <div id="assistant" className="mt-6 scroll-mt-24">
              <EspaceIntelligence />
            </div>
          )}

          <div id="abonnement" className="scroll-mt-24">
            <SubscriptionPanel paidReturn={Boolean(paidPlan)} />
          </div>
          <div id="collaborateurs" className="scroll-mt-24">
            {user && <Collaborators userId={user.id} />}
          </div>

          <DraftsPanel />

          {/* Vos dossiers : des fichiers glissés ici partent vers la création rapide (rien d'affiché sans glisser). */}
          <div
            id="dossiers"
            onDragOver={(e) => glisser(e, true)}
            onDragLeave={(e) => glisser(e, false)}
            onDrop={deposer}
            className={`scroll-mt-24 rounded-2xl transition-shadow ${survol ? 'ring-2 ring-gold-500 ring-offset-4 ring-offset-cream-50' : ''}`}
          >
          <div className="mt-10 flex items-center justify-between gap-4">
            <h2 className="font-display text-2xl font-semibold text-navy-900">
              {isAdmin ? `Tous les dossiers (${dossiers.length})` : 'Vos dossiers'}
            </h2>
            <Link
              to="/dossier/nouveau"
              className="sheen inline-flex items-center gap-2 rounded-full bg-gold-500 px-5 py-3 text-sm font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5"
            >
              Créer un dossier
              <ArrowRightIcon width={14} height={14} strokeWidth={2} />
            </Link>
          </div>

          {(dossiers.length >= 4 || (INTELLIGENCE && dossiers.length > 0)) && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <label htmlFor="dossier-search" className="sr-only">
                Rechercher un dossier
              </label>
              <input
                id="dossier-search"
                type="search"
                value={search}
                onChange={(e) => {
                  recherche.preparer(); // au cas où le champ est rempli sans avoir reçu le focus
                  setSearch(e.target.value);
                }}
                onFocus={recherche.preparer}
                maxLength={200}
                placeholder={INTELLIGENCE ? 'Rechercher dans mes dossiers…' : 'Rechercher un dossier…'}
                className="w-full sm:w-64 rounded-full border hairline-strong bg-white px-4 py-2 text-sm text-navy-900 placeholder:text-slate-500"
              />
              {(['tous', 'actifs', 'archives'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  aria-pressed={filter === f}
                  className={`rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
                    filter === f ? 'bg-navy-900 text-cream-50' : 'border hairline-strong bg-white text-navy-900 hover:bg-cream-100'
                  }`}
                >
                  {f === 'tous' ? 'Tous' : f === 'actifs' ? 'Actifs' : 'Archivés'}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <p className="mt-8 text-sm text-slate-500">Chargement…</p>
          ) : loadError ? (
            <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
              <p role="alert" className="text-sm leading-relaxed text-red-700">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setReloadKey((k) => k + 1);
                }}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-navy-900 px-5 py-3 text-sm font-medium text-cream-50 transition-colors hover:bg-navy-800"
              >
                Réessayer
              </button>
            </div>
          ) : dossiers.length === 0 ? (
            <div className="mt-6 rounded-2xl border hairline bg-white p-8 text-center shadow-card">
              <p className="text-sm leading-relaxed text-slate-500">
                {isAdmin
                  ? "Aucun dossier sur la plateforme pour le moment."
                  : "Vous n'avez pas encore de dossier."}
              </p>
              <Link
                to="/dossier/nouveau"
                className="sheen mt-5 inline-flex items-center gap-2 rounded-full bg-gold-500 px-5 py-3 text-sm font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5"
              >
                Créer votre premier dossier
                <ArrowRightIcon width={14} height={14} strokeWidth={2} />
              </Link>
            </div>
          ) : (
            <ul className="mt-6 space-y-3">
              {dossiers
                .filter((d) => (filter === 'actifs' ? d.status !== 'archive' : filter === 'archives' ? d.status === 'archive' : true))
                .filter((d) => {
                  const q = search.trim().toLowerCase();
                  if (!q) return true;
                  return [d.title, d.typology, STATUS_LABELS[d.status]].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
                })
                .map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <Link
                    to={`/compte/dossier/${d.id}`}
                    onClick={() => memoriserDernierDossier(d.id)}
                    className="group flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 rounded-2xl border hairline bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-500 hover:shadow-card-hover"
                  >
                    <div>
                      <p className="font-display text-lg font-semibold text-navy-900">
                        {d.title || d.typology}{isGenericTitle(d.title) ? ' · à renommer' : ''}
                      </p>
                      <p className="mt-0.5 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">
                        {!isAdmin && <SharedBy ownerId={d.user_id} userId={user?.id} />}
                        {isAdmin && (
                          <span className="text-gold-700">
                            {[owners[d.user_id], emails[d.user_id]].filter(Boolean).join(' · ') ||
                              `${d.user_id.slice(0, 8)}…`}{' '}
                            ·{' '}
                          </span>
                        )}
                        {new Date(d.created_at).toLocaleDateString('fr-FR')}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-gold-500/12 px-3 py-1.5 font-mono text-[0.7rem] font-medium text-navy-900 border hairline-gold">
                        {STATUS_LABELS[d.status] ?? d.status}
                      </span>
                      <ArrowRightIcon
                        width={16}
                        height={16}
                        strokeWidth={2}
                        className="text-slate-400 transition-all group-hover:translate-x-0.5 group-hover:text-gold-700"
                      />
                    </div>
                  </Link>
                  {cardMenu(d).kind !== 'hidden' && (
                    <DossierCardMenu
                      dossierLabel={d.title || d.typology}
                      state={cardMenu(d) as Exclude<TrashMenuState, { kind: 'hidden' }>}
                      onDelete={(trigger) => {
                        trashTrigger.current = trigger;
                        setTrashError(null);
                        setToTrash(d);
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {/* Recherche dans le contenu de tous les dossiers (analyses publiées, échéances) : rien sans saisie. */}
          {passages.length > 0 && (
            <div aria-live="polite" className="mt-6">
              <h3 className="font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500">Dans vos documents</h3>
              <ul className="mt-1 divide-y divide-cream-200">
                {passages.map((h, i) => (
                  <li key={`${h.dossier_id}-${i}`} className="py-2.5 text-sm">
                    <Link to={h.to} onClick={() => memoriserDernierDossier(h.dossier_id)} className="font-semibold text-navy-900 hover:text-gold-700">
                      {h.title}
                    </Link>
                    <span className="block text-slate-700">{h.extrait}</span>
                    {h.source && <span className="block text-xs text-slate-500">Source : {h.source}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {search.trim().length >= 3 && recherche.mention && <p className="mt-2 text-xs text-slate-500">{recherche.mention}</p>}
          </div>
          {clientTrash && trashed.length > 0 && (
            <div className="mt-12">
              <h2 className="font-display text-2xl font-semibold text-navy-900">Corbeille</h2>
              <p className="mt-1 text-sm text-slate-500">
                Dossiers supprimés, pièces et échéances conservées. Restaurez-les à tout moment.
              </p>
              {restoreError && (
                <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {restoreError}
                </p>
              )}
              <ul className="mt-4 space-y-2">
                {trashed.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border hairline bg-white p-4">
                    <div className="min-w-0">
                      <p className="break-words font-medium text-navy-900">{d.title || d.typology}</p>
                      <p className="mt-0.5 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">
                        Supprimé le {d.deleted_at ? new Date(d.deleted_at).toLocaleDateString('fr-FR') : '—'}
                      </p>
                    </div>
                    {d.deleted_by === user?.id ? (
                      <button
                        type="button"
                        onClick={() => void restore(d)}
                        disabled={restoring === d.id}
                        className="inline-flex min-h-[44px] items-center rounded-full border hairline-strong bg-white px-4 text-sm font-medium text-navy-900 transition-colors hover:bg-cream-100 disabled:opacity-60"
                      >
                        {restoring === d.id ? 'Restauration…' : 'Restaurer'}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">Retiré par l'équipe ClairDossier — contactez-nous pour le récupérer.</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {toTrash && (
            <ConfirmDeleteDialog
              open
              audience={asAdmin(toTrash) ? 'admin' : 'client'}
              dossierTitle={toTrash.title || toTrash.typology}
              owner={ownerIdentity({
                companyName: ownerProfiles[toTrash.user_id]?.company_name,
                fullName: ownerProfiles[toTrash.user_id]?.full_name,
                email: emails[toTrash.user_id],
                userId: toTrash.user_id,
              })}
              meta={`Créé le ${new Date(toTrash.created_at).toLocaleDateString('fr-FR')} · ${STATUS_LABELS[toTrash.status] ?? toTrash.status}`}
              pending={trashPending}
              error={trashError}
              onConfirm={(reason) => void confirmTrash(reason)}
              onCancel={() => {
                if (trashPending) return;
                setToTrash(null);
                trashTrigger.current?.focus();
              }}
            />
          )}
          <Connecteurs />
          {/* Droit à l'effacement : au second niveau, en bas de page, jamais mis en avant. */}
          <details className="mt-12 text-sm">
            <summary className="inline-flex cursor-pointer items-center text-slate-500 underline underline-offset-4 hover:text-navy-900">
              Suppression du compte
            </summary>
            <DeleteAccount />
          </details>
        </div>
      </section>
    </>
  );
}
