// « Mon compte : les dossiers d'abord ». Ordre de la page : créer un dossier, mes dossiers, ce qui nécessite mon
// attention, assistant, personnaliser, paramètres du compte (second niveau, repliés). Rien n'est supprimé :
// chaque fonction d'origine reste à deux clics au plus (ordre et accès vérifiés par tests/compte-accueil.test.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchMyEntitlement, isGenericTitle } from '../lib/dossier-workspace';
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
import { AiAccountPanel } from '../components/account/AiAccountConsent';
import { DeleteAccount } from '../components/account/DeleteAccount';
import { Collaborators, SharedBy } from '../components/account/Collaborators';
import { Attention, useAttention } from '../components/account/Attention';
import { CreerDossier } from '../components/account/CreerDossier';
import { useMemberships } from '../lib/collaborators';
import { readVisit } from '../lib/last-visit';
import { estInstallee } from '../lib/pwa';
import { ANCRES_PARAMETRES, ETATS, correspond, elementsAttention, etatDossier, lireDernierDossier, memoriserDernierDossier, type Element } from '../lib/compte-accueil';
import { greeting, parseDossierEntitlement, profileNeedsCompletion, type DossierEntitlement } from '../../packages/core/src/index';

// ClairDossier Intelligence (assistant, automatisations, recherche dans le contenu) : build VITE_INTELLIGENCE=1 + migration 20261126120000.
const INTELLIGENCE = import.meta.env.VITE_INTELLIGENCE === '1';
/** Dossiers affichés d'emblée (les plus récents) ; le reste derrière « Voir tous mes dossiers ». */
const RECENTS = 5;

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

const discret = 'inline-flex min-h-11 items-center text-sm font-medium text-navy-900 underline underline-offset-4 hover:text-gold-700';
const repli = 'flex min-h-11 cursor-pointer items-center font-semibold text-navy-900';

/** Date du jour, à l'heure de l'appareil (AAAA-MM-JJ). */
function aujourdhui(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function Account() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { hash, key: locationKey } = useLocation();
  const [params] = useSearchParams();
  const paidPlan = params.get('paid');
  const [search, setSearch] = useState('');
  const [toutVoir, setToutVoir] = useState(false);
  const [archivesOuvertes, setArchivesOuvertes] = useState(false);
  const [assistantOuvert, setAssistantOuvert] = useState(false);
  const [parametresOuverts, setParametresOuverts] = useState(false);
  // Les paramètres ne sont montés (et ne chargent leurs données) qu'à la première ouverture.
  const [parametresMontes, setParametresMontes] = useState(false);
  const [ancre, setAncre] = useState<{ id: string; cle: string } | null>(null);
  const [dernier] = useState(() => lireDernierDossier());
  const [ent, setEnt] = useState<DossierEntitlement | null>(null);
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
  const attention = useAttention(reloadKey);
  const recherche = useRechercheDossiers(INTELLIGENCE);
  const memberships = useMemberships(user?.id);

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

  // Abonnement : seul un blocage (paiement en attente, suspension) remonte dans « attention » ; le détail est dans les paramètres.
  useEffect(() => {
    let active = true;
    void fetchMyEntitlement().then((raw) => active && setEnt(parseDossierEntitlement(raw)));
    return () => {
      active = false;
    };
  }, []);

  // Liens internes (#dossiers, #assistant, #parametres, #installer…) : ouvrir le bon niveau…
  useEffect(() => {
    const id = hash.slice(1);
    if (!id || loading) return;
    if (id === 'dossiers') setToutVoir(true);
    else if (id === 'archives') setArchivesOuvertes(true);
    else if (id === 'assistant') setAssistantOuvert(true);
    else if (ANCRES_PARAMETRES.includes(id)) ouvrirParametres(true);
    else if (id !== 'personnaliser') return; // ancre étrangère à la page (lien d'évitement « #main ») : rien à ouvrir
    setAncre({ id, cle: locationKey });
  }, [hash, locationKey, loading]);
  // … puis y amener l'écran, une fois le contenu replié réellement affiché.
  useEffect(() => {
    if (!ancre) return;
    const frame = requestAnimationFrame(() => document.getElementById(ancre.id)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [ancre, parametresMontes]);

  function ouvrirParametres(ouvert: boolean) {
    setParametresOuverts(ouvert);
    if (ouvert) setParametresMontes(true);
  }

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

  async function handleSignOut() {
    await signOut();
    navigate('/');
  }

  /* ── Mes dossiers : récents d'abord, dernier consulté en tête, archives à part ── */
  const today = aujourdhui();
  const q = search.trim();
  const archives = dossiers.filter((d) => d.status === 'archive');
  const corbeille = clientTrash ? trashed : [];
  const repris = q ? undefined : dossiers.find((d) => d.id === dernier && d.status !== 'archive');
  // Une recherche porte sur tous les dossiers, archives comprises ; sinon, les dossiers actifs.
  const trouves = q
    ? dossiers.filter((d) => correspond(q, [d.title, d.typology, STATUS_LABELS[d.status]]))
    : dossiers.filter((d) => d.status !== 'archive');
  const ordonnes = repris ? [repris, ...trouves.filter((d) => d !== repris)] : trouves;
  const visibles = q || toutVoir ? ordonnes : ordonnes.slice(0, RECENTS);
  const passages = q.length >= 3 ? recherche.chercher(q) : [];
  // Dernière visite de chaque dossier sur cet appareil : distingue « résultats prêts » de « tout est à jour ».
  const vus = useMemo(() => Object.fromEntries(dossiers.map((d) => [d.id, readVisit(d.id)?.at ?? null])), [dossiers]);
  const enRetard = new Set(attention.echeances.filter((e) => e.due_date < today).map((e) => e.dossier_id));

  /* ── Ce qui nécessite mon attention : une seule liste, sans doublon ── */
  const aDecider: Omit<Element, 'niveau'>[] = [];
  if (ent?.blockedReason === 'payment') aDecider.push({ cle: 'paiement', titre: 'Paiement en attente', detail: 'La création de nouveaux dossiers est suspendue.', to: '/compte#abonnement' });
  if (ent?.blockedReason === 'suspended') aDecider.push({ cle: 'suspension', titre: 'Compte suspendu', detail: "Contactez l'assistance ClairDossier.", to: '/compte#abonnement' });
  if (memberships.some((m) => m.status === 'invite')) aDecider.push({ cle: 'invitation', titre: 'Invitation à rejoindre un compte', detail: 'À accepter ou à refuser.', to: '/compte#collaborateurs' });
  const elements = elementsAttention({
    echeances: attention.echeances,
    notes: attention.notes,
    automatisations: attention.automatisations,
    aDecider,
    titres: Object.fromEntries(dossiers.map((d) => [d.id, d.title || d.typology])),
    today,
  });
  const ouvrir = (to: string) => {
    const id = /^\/compte\/dossier\/([^/?#]+)/.exec(to)?.[1];
    if (id) memoriserDernierDossier(id);
  };

  // L'assistant répond dans un dossier dont on est titulaire : le dernier consulté, sinon le plus récent.
  const miens = dossiers.filter((d) => d.user_id === user?.id && d.status !== 'archive');
  const cible = miens.find((d) => d.id === dernier) ?? miens[0];
  const abonnement = (
    <div id="abonnement" className="scroll-mt-24">
      <SubscriptionPanel paidReturn={Boolean(paidPlan)} />
    </div>
  );

  const ligne = (d: DossierRow, enAvant = false) => {
    const etat = d.status === 'archive' ? null : etatDossier(attention.etats[d.id], vus[d.id] ?? null, enRetard.has(d.id));
    return (
      <li key={d.id} className="flex items-center gap-2">
        <Link
          to={`/compte/dossier/${d.id}`}
          onClick={() => memoriserDernierDossier(d.id)}
          className={`group flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl border bg-white p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-500 hover:shadow-card-hover sm:p-5 ${enAvant ? 'border-gold-500' : 'hairline'}`}
        >
          <div className="min-w-0">
            <p className="break-words font-display text-lg font-semibold text-navy-900">
              {d.title || d.typology}{isGenericTitle(d.title) ? ' · à renommer' : ''}
            </p>
            {/* UNE ligne d'état réel : libellé imposé si le moteur a quelque chose à dire, sinon le statut du dossier. */}
            <p className="mt-0.5 text-sm text-slate-600">{etat ? ETATS[etat] : (STATUS_LABELS[d.status] ?? d.status)}</p>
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
          <span className="flex shrink-0 items-center gap-2 text-sm font-semibold text-navy-900">
            {enAvant && 'Reprendre'}
            <ArrowRightIcon
              width={16}
              height={16}
              strokeWidth={2}
              className="text-slate-400 transition-all group-hover:translate-x-0.5 group-hover:text-gold-700"
            />
          </span>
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
    );
  };

  return (
    <>
      <Seo title="Mon compte" description="Votre espace ClairDossier." path="/compte" noindex />
      <section className="bg-cream-50">
        <div className="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12 lg:px-12">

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

          {/* Retour de paiement : la confirmation reste visible d'emblée (sinon l'abonnement est dans les paramètres). */}
          {paidPlan && abonnement}

          <h1 className="font-display text-3xl font-semibold leading-[1.05] text-navy-900 sm:text-4xl">{greeting(profile)}</h1>
          {profile && extended && profileNeedsCompletion(profile) && (
            <p className="mt-1 text-sm text-slate-600">
              Votre profil est incomplet.{' '}
              <Link to="/compte#profil" className="font-medium text-navy-900 underline underline-offset-4 hover:text-gold-700">
                Le compléter
              </Link>
            </p>
          )}

          {/* Urgence visible d'emblée : une seule ligne quand une échéance est dépassée (détail dans le bloc d'attention). */}
          {!isAdmin && enRetard.size > 0 && (
            <a href="#attention" className="mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-800">
              <span aria-hidden="true">●</span>
              {attention.echeances.filter((e) => e.due_date < today).length === 1
                ? '1 échéance en retard'
                : `${attention.echeances.filter((e) => e.due_date < today).length} échéances en retard`}
              <span className="ml-auto underline underline-offset-4">Voir</span>
            </a>
          )}

          {/* 1. Créer un dossier */}
          <CreerDossier />

          {/* 2. Mes dossiers */}
          <section id="dossiers" aria-labelledby="dossiers-titre" className="mt-8 scroll-mt-24">
            <h2 id="dossiers-titre" className="font-display text-2xl font-semibold text-navy-900">
              {isAdmin ? `Tous les dossiers (${dossiers.length})` : 'Mes dossiers'}
            </h2>

            {(dossiers.length >= 4 || (INTELLIGENCE && dossiers.length > 0)) && (
              <div className="mt-3">
                <label htmlFor="dossier-search" className="sr-only">
                  Rechercher dans mes dossiers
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
                  className="min-h-11 w-full rounded-full border hairline-strong bg-white px-4 py-2 text-sm text-navy-900 placeholder:text-slate-500 sm:w-96"
                />
              </div>
            )}

            {loading ? (
              <p className="mt-6 text-sm text-slate-500">Chargement…</p>
            ) : loadError ? (
              <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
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
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                {isAdmin ? 'Aucun dossier sur la plateforme pour le moment.' : "Vous n'avez pas encore de dossier."}
              </p>
            ) : (
              <>
                <ul className="mt-4 space-y-3">{visibles.map((d) => ligne(d, d === repris))}</ul>
                {ordonnes.length > visibles.length && (
                  <button type="button" onClick={() => setToutVoir(true)} className={`mt-2 ${discret}`}>
                    Voir tous mes dossiers ({ordonnes.length})
                  </button>
                )}
                <div aria-live="polite">
                  {q && trouves.length === 0 && passages.length === 0 && <p className="mt-4 text-sm text-slate-600">Aucun dossier ne correspond.</p>}
                  {q.length >= 3 && recherche.mention && <p className="mt-2 text-xs text-slate-500">{recherche.mention}</p>}
                  {passages.length > 0 && (
                    <>
                      <h3 className="mt-5 font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500">Dans vos documents</h3>
                      <ul className="mt-1 divide-y divide-cream-200">
                        {passages.map((h, i) => (
                          <li key={`${h.dossier_id}-${i}`} className="py-2.5 text-sm">
                            <Link to={h.to} onClick={() => ouvrir(h.to)} className="font-semibold text-navy-900 hover:text-gold-700">
                              {h.title}
                            </Link>
                            <span className="block text-slate-700">{h.extrait}</span>
                            {h.source && <span className="block text-xs text-slate-500">Source : {h.source}</span>}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              </>
            )}

            {/* Brouillons en cours sur cet appareil, au plus près de la liste. */}
            <DraftsPanel />

            {archives.length + corbeille.length > 0 && (
              <details
                id="archives"
                open={archivesOuvertes}
                onToggle={(e) => setArchivesOuvertes(e.currentTarget.open)}
                className="mt-4 scroll-mt-24"
              >
                <summary className={`text-sm ${repli}`}>Archives et corbeille ({archives.length + corbeille.length})</summary>
                {archives.length > 0 && <ul className="mt-2 space-y-3">{archives.map((d) => ligne(d))}</ul>}
                {corbeille.length > 0 && (
                  <div className="mt-6">
                    <h3 className="font-display text-xl font-semibold text-navy-900">Corbeille</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Dossiers supprimés, pièces et échéances conservées. Restaurez-les à tout moment.
                    </p>
                    {restoreError && (
                      <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {restoreError}
                      </p>
                    )}
                    <ul className="mt-4 space-y-2">
                      {corbeille.map((d) => (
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
              </details>
            )}
          </section>

          {/* 3. Ce qui nécessite mon attention (ou « Tout est à jour. » sur une ligne) */}
          {!isAdmin && !loading && !loadError && attention.pret && (
            <Attention elements={elements} aDesNotes={attention.notes.length > 0} onLu={() => void attention.marquerLu()} onOuvrir={ouvrir} />
          )}

          {/* 4. Assistant ClairDossier : une ligne, jamais ouverte d'office */}
          {INTELLIGENCE && (
            <details
              id="assistant"
              open={assistantOuvert}
              onToggle={(e) => setAssistantOuvert(e.currentTarget.open)}
              className="mt-8 scroll-mt-24 rounded-2xl border hairline bg-white px-5"
            >
              <summary className={repli}>Assistant ClairDossier</summary>
              <div className="space-y-5 pb-5">
                <div>
                  <p className="text-sm leading-relaxed text-slate-600">
                    ClairDossier IA se trouve dans chaque dossier, à côté de vos résultats.
                    {!cible && ' Créez votre premier dossier pour l’utiliser.'}
                  </p>
                  {cible && (
                    <Link to={`/compte/dossier/${cible.id}`} onClick={() => memoriserDernierDossier(cible.id)} className={discret}>
                      Ouvrir « {cible.title || cible.typology} »
                    </Link>
                  )}
                </div>
                {assistantOuvert && <EspaceIntelligence onChange={() => void attention.recharger()} />}
              </div>
            </details>
          )}

          {/* 5. Personnaliser mon espace : le seul point d'accès aux options de l'espace client (catalogue sur devis ;
              masquable au build par VITE_OPTIONS_CATALOGUE=0). */}
          <div id="personnaliser" className="mt-4 scroll-mt-24">
            <PersonalizeSpace />
          </div>

          {/* 6. Paramètres du compte : second niveau, replié par défaut */}
          <details
            id="parametres"
            open={parametresOuverts}
            onToggle={(e) => ouvrirParametres(e.currentTarget.open)}
            className="mt-8 scroll-mt-24 border-t hairline pt-2"
          >
            <summary className={`font-display text-xl ${repli}`}>Paramètres du compte</summary>
            {parametresMontes && (
              <div className="pb-2">
                <div id="profil" className="scroll-mt-24">
                  {profile && extended && (
                    <ProfilePanel profile={profile} accountEmail={user?.email ?? null} onSaved={() => void reloadProfile()} />
                  )}
                </div>
                {/* Messagerie : inerte sans VITE_MAIL_CONNECT=1 et sans la migration 20261125130000. */}
                {profile && extended && <MailConnect />}
                {!paidPlan && abonnement}
                <div id="collaborateurs" className="scroll-mt-24">
                  {user && <Collaborators userId={user.id} />}
                </div>
                {/* Analyse automatique par compte : masquée tant que l'interrupteur serveur ne l'autorise pas. */}
                {user && (
                  <div className="mt-6">
                    <AiAccountPanel userId={user.id} />
                  </div>
                )}
                {INTELLIGENCE && (
                  <Link to="/compte#assistant" className={`mt-2 ${discret}`}>
                    Réglages de l'assistant : automatisations et préférences
                  </Link>
                )}
                <PushToggle />
                {/* Application installable : même espace, depuis l'écran d'accueil (ancre #installer, dégagée de l'en-tête). */}
                <div className="[&>section]:scroll-mt-24">
                  <InstallApp />
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex min-h-11 items-center rounded-full bg-cream-100 px-5 text-sm font-medium text-navy-900 transition-colors hover:bg-cream-200"
                  >
                    Se déconnecter
                  </button>
                  <Link to="/securite" className={discret}>
                    Sécurité de vos données
                  </Link>
                </div>
                <DeleteAccount />
              </div>
            )}
          </details>

          {/* Accès court : l'installation reste facile à trouver. */}
          {!estInstallee() && (
            <Link to="/compte#installer" className={`mt-4 ${discret}`}>
              Installer l'application
            </Link>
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
        </div>
      </section>
    </>
  );
}
