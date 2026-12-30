/**
 * Organisation, équipes, droits par dossier et journal d'accès (migration 20261230110000).
 *
 * L'interface n'est qu'une commodité : la base décide à chaque requête (dossier_droit, RLS).
 * Tant que la migration est absente, les lectures rendent null et rien ne s'affiche.
 */

export const DROITS = [
  { id: 'consulter', nom: 'Consulter', aide: 'Voir le dossier, ses pièces et ses échéances' },
  { id: 'ajouter', nom: 'Ajouter', aide: 'Déposer de nouvelles pièces' },
  { id: 'modifier', nom: 'Modifier', aide: "Changer les informations, les échéances et l'analyse" },
  { id: 'telecharger', nom: 'Télécharger', aide: "Enregistrer les fichiers d'origine" },
  { id: 'partager', nom: 'Partager', aide: "Ouvrir la consultation à qui n'a encore aucun accès" },
  { id: 'supprimer', nom: 'Supprimer', aide: 'Mettre à la corbeille et restaurer' },
  { id: 'gerer', nom: 'Gérer les accès', aide: 'Donner ou retirer les droits que la personne a elle-même' },
] as const;
export type Droit = (typeof DROITS)[number]['id'];

export const PRIORITES = [
  { id: 1, nom: 'Haute' },
  { id: 2, nom: 'Normale' },
  { id: 3, nom: 'Basse' },
] as const;
export const nomPriorite = (p: number): string => PRIORITES.find((x) => x.id === p)?.nom ?? 'Normale';

export type Role = 'admin' | 'membre';
export interface Organisation {
  organisation_id: string;
  /** null pour le titulaire. */
  membre_id: string | null;
  nom: string;
  /** null tant que l'invitation n'est pas acceptée. */
  titulaire_id: string | null;
  role: 'titulaire' | Role;
  statut: 'invite' | 'actif';
  peut_creer: boolean;
}
/** Compte dont la personne gère les accès : le sien, ou celui d'une organisation dont elle est administratrice. */
export interface Compte {
  titulaireId: string;
  organisationId: string | null;
  nom: string;
  role: 'titulaire' | 'admin';
}
export interface Membre {
  id: string;
  email: string;
  role: Role;
  peut_creer: boolean;
  statut: 'invite' | 'actif';
}
export interface Equipe {
  id: string;
  nom: string;
  priorite: number;
  membres: string[];
}
export interface DossierCompte {
  id: string;
  intitule: string | null;
  cree: string;
  priorite: number;
  prioritePropre: number | null;
}
export type Cible = { type: 'equipe' | 'membre'; id: string; nom: string };
export interface AccesDossier {
  gestion: boolean;
  lignes: (Cible & { droits: Droit[] })[];
  /** Équipes et membres qui n'ont encore aucun droit sur le dossier. */
  disponibles: Cible[];
}

/* ── Appels ─────────────────────────────────────────────────────────────── */

export class ErreurServeur extends Error {
  readonly code: string;
  constructor(message: string, code = '') {
    super(message);
    this.code = code;
  }
}
type Reponse<T> = { data: T | null; error: { message: string; code?: string } | null };

// Import différé : les écrans se rendent et se testent sans le SDK.
async function client() {
  const { supabase } = await import('./supabase');
  return supabase;
}
async function lever<T>(requete: PromiseLike<Reponse<T>>): Promise<T> {
  const { data, error } = await requete;
  if (error) throw new ErreurServeur(error.message, error.code);
  return data as T;
}
export async function appeler<T = void>(nom: string, args?: Record<string, unknown>): Promise<T> {
  const sb = await client();
  return lever<T>(sb.rpc(nom, args));
}

const ABSENTE = ['PGRST202', 'PGRST205', '42883', '42P01'];
const codeDe = (e: unknown): string => (typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : '');
/** Fonction ou table pas encore installée : ce n'est pas une panne. */
export const estAbsente = (e: unknown): boolean => ABSENTE.includes(codeDe(e));
/** Le serveur a refusé : les droits affichés ne sont plus à jour. */
export const estRefus = (e: unknown): boolean => codeDe(e) === '42501';

export async function siInstallee<T>(lecture: Promise<T>): Promise<T | null> {
  try {
    return await lecture;
  } catch (e) {
    if (estAbsente(e)) return null;
    throw e;
  }
}

export const ERREURS: Record<string, string> = {
  AUTH_REQUIRED: 'Votre session a expiré ou votre compte est suspendu. Reconnectez-vous.',
  FORBIDDEN: "Vous n'avez pas le droit de faire cette modification.",
  NOM_INVALIDE: 'Indiquez un nom.',
  NOM_DEJA_PRIS: 'Une équipe porte déjà ce nom.',
  EMAIL_INVALIDE: 'Cette adresse e-mail n’est pas valide.',
  EMAIL_TITULAIRE: 'Cette adresse est celle du titulaire du compte.',
  ROLE_INVALIDE: 'Choisissez un rôle.',
  LIMITE_MEMBRES: 'La limite de 500 membres est atteinte.',
  DEJA_MEMBRE: 'Cette adresse est déjà membre ou déjà invitée.',
  INVITATION_INTROUVABLE: "Cette invitation n'est plus valable.",
  REPONSE_REQUISE: 'Choisissez une réponse.',
  PRIORITE_INVALIDE: 'Choisissez une priorité.',
  EQUIPE_INTROUVABLE: "Cette équipe n'existe plus.",
  MEMBRE_INTROUVABLE: "Cette personne n'est plus membre de l'organisation.",
  CIBLE_INVALIDE: "Cette équipe ou ce membre n'existe plus.",
  DROIT_INVALIDE: 'Ce droit n’existe pas.',
  CONSULTER_REQUIS: 'Le droit « Consulter » est nécessaire aux autres droits.',
  INTERVENANT_INVALIDE: "Cet intervenant ne peut plus recevoir d'accès.",
  MOTIF_INVALIDE: 'Indiquez un motif de 10 à 300 caractères.',
  DUREE_INVALIDE: 'Cette durée n’est pas permise.',
  PERIMETRE_REQUIS: 'Choisissez au moins un dossier.',
  PERIMETRE_INVALIDE: "Un des dossiers choisis n'est plus disponible, ou vous en avez choisi plus de 50.",
  DEMANDE_CLOSE: "Cette demande n'est plus en attente.",
};
export function messageErreur(e: unknown): string {
  const message = e instanceof Error ? e.message : '';
  return ERREURS[message] ?? (estRefus(e) ? ERREURS.FORBIDDEN : "L'opération n'a pas abouti. Vérifiez votre connexion, puis réessayez.");
}

const LOT = 1000; // plafond de lignes par réponse de l'API
async function toutLire<T>(page: (de: number, a: number) => PromiseLike<Reponse<T[]>>): Promise<T[]> {
  let tout: T[] = [];
  for (;;) {
    const lot = await lever(page(tout.length, tout.length + LOT - 1));
    tout = [...tout, ...lot];
    if (lot.length < LOT) return tout;
  }
}

/* ── Lectures ───────────────────────────────────────────────────────────── */

/** null = migration absente. */
export const lireOrganisations = (): Promise<Organisation[] | null> => siInstallee(appeler<Organisation[]>('mes_organisations'));

/** Droits de la personne sur ce dossier. null = migration absente : l'écran garde ses règles d'avant. */
export const lireMesDroits = (dossierId: string): Promise<Droit[] | null> =>
  siInstallee(appeler<Droit[]>('mes_droits', { p_dossier: dossierId }));

export async function lireEquipes(organisationId: string): Promise<{ membres: Membre[]; equipes: Equipe[] }> {
  const sb = await client();
  const [membres, equipes] = await Promise.all([
    lever<Membre[]>(
      sb.from('organisation_membres').select('id,email,role,peut_creer,statut').eq('organisation_id', organisationId).neq('statut', 'retire').order('email'),
    ),
    lever<(Omit<Equipe, 'membres'> & { equipe_membres: { membre_id: string }[] })[]>(
      sb.from('equipes').select('id,nom,priorite,equipe_membres(membre_id)').eq('organisation_id', organisationId).order('nom'),
    ),
  ]);
  return { membres, equipes: equipes.map(({ equipe_membres, ...e }) => ({ ...e, membres: equipe_membres.map((x) => x.membre_id) })) };
}

export async function lireDossiers(compte: Compte): Promise<DossierCompte[]> {
  const sb = await client();
  if (compte.organisationId) {
    type Ligne = { dossier_id: string; intitule: string | null; created_at: string; priorite: number; priorite_propre: number | null };
    const lignes = await toutLire<Ligne>((de, a) =>
      sb.rpc('organisation_dossiers', { p_organisation: compte.organisationId }).order('created_at', { ascending: false }).order('dossier_id').range(de, a),
    );
    return lignes.map((d) => ({ id: d.dossier_id, intitule: d.intitule, cree: d.created_at, priorite: d.priorite, prioritePropre: d.priorite_propre }));
  }
  // Compte sans organisation : ses propres dossiers.
  const lignes = await toutLire<{ id: string; title: string | null; created_at: string }>((de, a) =>
    sb.from('dossiers').select('id,title,created_at').eq('user_id', compte.titulaireId).is('deleted_at', null).order('created_at', { ascending: false }).order('id').range(de, a),
  );
  return lignes.map((d) => ({ id: d.id, intitule: d.title, cree: d.created_at, priorite: 2, prioritePropre: null }));
}

export type LigneDroits = { equipe_id: string | null; membre_id: string | null; droits: Droit[] };
export type Destinataire = { equipe_id: string | null; membre_id: string | null; nom: string };

export async function lireAcces(dossierId: string): Promise<AccesDossier> {
  const sb = await client();
  const [droits, destinataires, gestion] = await Promise.all([
    lever<LigneDroits[]>(sb.from('dossier_droits').select('equipe_id,membre_id,droits').eq('dossier_id', dossierId)),
    appeler<Destinataire[]>('dossier_destinataires', { p_dossier: dossierId }),
    appeler<boolean>('dossier_gere', { p_dossier: dossierId }),
  ]);
  return { gestion: gestion === true, ...composerAcces(droits, destinataires) };
}

export function reglerDroits(dossierId: string, cible: Cible, droits: Droit[]): Promise<void> {
  return appeler('dossier_droits_regler', {
    p_dossier: dossierId,
    p_equipe: cible.type === 'equipe' ? cible.id : null,
    p_membre: cible.type === 'membre' ? cible.id : null,
    p_droits: droits,
  });
}

/* ── Règles d'affichage (la base reste seule juge) ──────────────────────── */

/**
 * Comptes dont la personne peut régler les accès. Son propre compte y figure s'il a une organisation,
 * s'il porte des dossiers, ou si elle n'a rejoint aucune organisation.
 */
export function comptesGeres(organisations: Organisation[], userId: string, possedeDossiers: boolean): Compte[] {
  const actives = organisations.filter((o) => o.statut === 'actif');
  const sienne = actives.find((o) => o.role === 'titulaire');
  const propre: Compte[] =
    sienne || possedeDossiers || actives.length === 0
      ? [{ titulaireId: userId, organisationId: sienne?.organisation_id ?? null, nom: sienne?.nom ?? 'Mon compte', role: 'titulaire' }]
      : [];
  const administrees = actives.flatMap((o): Compte[] =>
    o.role === 'admin' && o.titulaire_id ? [{ titulaireId: o.titulaire_id, organisationId: o.organisation_id, nom: o.nom, role: 'admin' }] : [],
  );
  return [...propre, ...administrees];
}

export type OrganisationOuCreer = Organisation & { titulaire_id: string };
/** Organisations pour lesquelles la personne peut créer un dossier (même règle que organisation_peut_creer). */
export const organisationsOuCreer = (organisations: Organisation[] | null | undefined): OrganisationOuCreer[] =>
  (organisations ?? []).filter((o): o is OrganisationOuCreer => o.role !== 'titulaire' && o.statut === 'actif' && o.peut_creer && o.titulaire_id !== null);

/** Propriétaire du dossier à créer : le choix fait, sinon la première organisation, sinon la personne elle-même. */
export const proprietaireCreation = (ouvertes: OrganisationOuCreer[], choisi: string | null, userId: string): string =>
  choisi !== null && (choisi === userId || ouvertes.some((o) => o.titulaire_id === choisi)) ? choisi : (ouvertes.at(0)?.titulaire_id ?? userId);

const ordonner = (droits: readonly Droit[]): Droit[] => DROITS.map((d) => d.id).filter((d) => droits.includes(d));

/** « Consulter » est imposé : les six autres droits n'ont aucun effet sans lui. */
export function basculerDroit(droits: readonly Droit[], droit: Droit): Droit[] {
  const suite = droits.includes(droit) ? droits.filter((d) => d !== droit) : [...droits, droit];
  return ordonner([...suite, 'consulter']);
}

/**
 * Droits que l'appelant peut donner ou retirer à cette cible (mêmes règles que dossier_droits_regler) ;
 * liste vide = ligne en lecture seule. `actuels` null = la cible n'a encore aucun droit.
 */
export function droitsAccordables(gestion: boolean, mesDroits: readonly Droit[], actuels: readonly Droit[] | null): Droit[] {
  if (gestion) return DROITS.map((d) => d.id);
  if (mesDroits.includes('gerer')) return (actuels ?? []).every((d) => mesDroits.includes(d)) ? ordonner(mesDroits) : [];
  return mesDroits.includes('partager') && actuels === null ? ['consulter'] : [];
}

export const droitsEnClair = (droits: readonly Droit[]): string =>
  DROITS.filter((d) => droits.includes(d.id))
    .map((d) => d.nom)
    .join(', ');

export function composerAcces(droits: LigneDroits[], destinataires: Destinataire[]): Omit<AccesDossier, 'gestion'> {
  const cible = (x: { equipe_id: string | null; membre_id: string | null }, nom: string): Cible =>
    x.equipe_id ? { type: 'equipe', id: x.equipe_id, nom } : { type: 'membre', id: x.membre_id ?? '', nom };
  const tous = destinataires.map((d) => cible(d, d.nom)).sort((a, b) => a.type.localeCompare(b.type) || a.nom.localeCompare(b.nom, 'fr'));
  const lignes = droits.map((l) => {
    const c = cible(l, '');
    return { ...c, nom: tous.find((t) => t.id === c.id)?.nom ?? (c.type === 'equipe' ? 'Équipe' : 'Membre'), droits: ordonner(l.droits) };
  });
  return {
    lignes: lignes.sort((a, b) => a.type.localeCompare(b.type) || a.nom.localeCompare(b.nom, 'fr')),
    disponibles: tous.filter((t) => !lignes.some((l) => l.id === t.id)),
  };
}

export const reference = (id: string): string => id.slice(0, 8).toUpperCase();
export const nomDossier = (d: Pick<DossierCompte, 'id' | 'intitule'>): string => d.intitule?.trim() || `Dossier ${reference(d.id)}`;
export const dateHeure = (iso: string): string => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const sansAccent = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const filtrerDossiers = (dossiers: DossierCompte[], recherche: string): DossierCompte[] =>
  dossiers.filter((d) => sansAccent(nomDossier(d)).includes(sansAccent(recherche.trim())));

/* ── Journal ────────────────────────────────────────────────────────────── */

export interface LigneJournal {
  rang: number;
  at: string;
  acteur_nom: string | null;
  acteur_type: 'titulaire' | 'membre' | 'support' | 'systeme';
  action: string;
  ressource_type: string;
  ressource_id: string | null;
  resultat: 'accorde' | 'refuse' | 'information';
  motif: string | null;
  empreinte: string;
}
export const FILTRES_JOURNAL = [
  { id: 'tout', nom: 'Tout' },
  { id: 'assistance', nom: "Accès de l'assistance" },
  { id: 'droits', nom: 'Membres et droits' },
  { id: 'refus', nom: 'Refus' },
] as const;
export type FiltreJournal = (typeof FILTRES_JOURNAL)[number]['id'];

const ACTIONS_DROITS: Record<string, string> = {
  organisation_enregistree: 'Organisation enregistrée',
  membre_invite: 'Invitation créée',
  membre_accepte: 'Invitation acceptée',
  membre_decline: 'Invitation refusée',
  membre_regle: 'Rôle modifié',
  membre_retire: 'Membre retiré',
  equipe_enregistree: 'Équipe enregistrée',
  equipe_supprimee: 'Équipe supprimée',
  equipe_membre_ajoute: "Membre ajouté à l'équipe",
  equipe_membre_retire: "Membre retiré de l'équipe",
  droits_dossier: 'Droits modifiés',
  priorite_dossier: 'Priorité modifiée',
};
export const ACTIONS: Record<string, string> = {
  ...ACTIONS_DROITS,
  analyse_reprise: 'Analyse reprise',
  analyse_pause: 'Analyse mise en pause',
  journal_purge: 'Anciennes lignes effacées (durée de conservation)',
  assistance_demandee: "Accès demandé par l'assistance",
  assistance_accordee: "Accès accordé à l'assistance",
  assistance_refusee: "Accès refusé à l'assistance",
  assistance_revoquee: "Accès de l'assistance révoqué",
  assistance_expiree: "Accès de l'assistance arrivé à son terme",
  assistance_demande_expiree: "Demande de l'assistance expirée sans réponse",
  dossier_consulte: 'Consultation du dossier',
  piece_consultee: "Consultation d'une pièce",
  piece_telechargement: "Téléchargement d'une pièce",
};
export const libelleAction = (action: string): string => ACTIONS[action] ?? action.replaceAll('_', ' ');
const ACTEURS = { titulaire: 'Titulaire', membre: 'Membre', support: 'Assistance', systeme: 'Automatique' } as const;
export const acteurLisible = (l: Pick<LigneJournal, 'acteur_nom' | 'acteur_type'>): string =>
  l.acteur_nom ? `${l.acteur_nom} (${ACTEURS[l.acteur_type].toLowerCase()})` : ACTEURS[l.acteur_type];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** Ressource et motif, identifiants remplacés par leur nom quand la personne a le droit de le connaître. */
export function detailLisible(l: LigneJournal, noms: ReadonlyMap<string, string>): string {
  const nommer = (id: string) => noms.get(id) ?? `référence ${reference(id)}`;
  const ressource = l.ressource_id && ['dossier', 'piece', 'equipe', 'membre'].includes(l.ressource_type) ? nommer(l.ressource_id) : '';
  let motif = l.motif ?? '';
  // Le motif d'assistance est un texte libre : il est affiché tel quel.
  if (!l.action.startsWith('assistance')) {
    motif = motif
      .replace(UUID, nommer)
      .replace(/^rôle admin\b/, 'rôle administrateur')
      .replace(/^priorité ([123])$/, (_, p: string) => `priorité ${nomPriorite(Number(p)).toLowerCase()}`);
  }
  return [ressource, motif].filter(Boolean).join(' — ');
}

const COLONNES = 'rang,at,acteur_nom,acteur_type,action,ressource_type,ressource_id,resultat,motif,empreinte';
export async function lireJournal(titulaireId: string, filtre: FiltreJournal, avantRang: number | null, limite: number): Promise<LigneJournal[]> {
  const sb = await client();
  let q = sb.from('journal_acces').select(COLONNES).eq('titulaire_id', titulaireId);
  if (filtre === 'assistance') q = q.or('acteur_type.eq.support,action.like.assistance_*');
  if (filtre === 'droits') q = q.in('action', Object.keys(ACTIONS_DROITS));
  if (filtre === 'refus') q = q.eq('resultat', 'refuse');
  if (avantRang !== null) q = q.lt('rang', avantRang);
  return lever<LigneJournal[]>(q.order('rang', { ascending: false }).limit(limite));
}

export async function lireToutJournal(titulaireId: string, filtre: FiltreJournal): Promise<LigneJournal[]> {
  let tout: LigneJournal[] = [];
  for (;;) {
    const lot = await lireJournal(titulaireId, filtre, tout.at(-1)?.rang ?? null, LOT);
    tout = [...tout, ...lot];
    if (lot.length < LOT) return tout;
  }
}

/** Noms affichables des pièces : la RLS ne rend que celles que la personne peut consulter. */
export async function lireNomsPieces(ids: string[]): Promise<[string, string][]> {
  if (ids.length === 0) return [];
  const sb = await client();
  const lignes = await lever<{ id: string; file_name: string }[]>(sb.from('dossier_documents').select('id,file_name').in('id', ids));
  return lignes.map((p) => [p.id, p.file_name]);
}

export type Verification = { intact: boolean; lignes: number; rupture_au_rang?: number };
export const verifierJournal = (titulaireId: string): Promise<Verification> => appeler('journal_verifier', { p_titulaire: titulaireId });

/** Une cellule qui commence comme une formule est neutralisée : un motif saisi par un tiers ne s'exécute pas à l'ouverture. */
export function celluleCsv(valeur: string | number | null): string {
  const texte = valeur === null ? '' : String(valeur);
  const sur = /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(texte) ? `'${texte}` : texte;
  return `"${sur.replaceAll('"', '""')}"`;
}
/** Lignes exactes du journal : identifiants techniques, sans titre de dossier ni nom de pièce. */
export function journalCsv(lignes: LigneJournal[]): string {
  const entete = ['N°', 'Date (UTC)', 'Auteur', "Type d'auteur", 'Action', 'Objet', 'Identifiant', 'Résultat', 'Motif', 'Empreinte'];
  const corps = lignes.map((l) => [
    l.rang,
    new Date(l.at).toISOString(),
    l.acteur_nom,
    ACTEURS[l.acteur_type],
    libelleAction(l.action),
    l.ressource_type,
    l.ressource_id,
    l.resultat === 'refuse' ? 'refusé' : l.resultat === 'accorde' ? 'accordé' : 'information',
    l.motif,
    l.empreinte,
  ]);
  return `\uFEFF${[entete, ...corps].map((r) => r.map(celluleCsv).join(';')).join('\r\n')}\r\n`;
}
