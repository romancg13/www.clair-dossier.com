// Ce qui part avec une organisation, ce qui reste, et pourquoi. Aucune table n'est ignorée en silence :
// une table absente des deux listes bloque l'export (tests/migration-organisation.test.ts vérifie aussi
// que chaque table créée par supabase/migrations est classée).
//
// Une organisation = le compte titulaire (dossiers.user_id) et les personnes rattachées à lui.

/** Ensembles d'identifiants : table, colonne lue, et condition (colonne, ensemble parent). */
export const ENSEMBLES = {
  organisations: { table: 'public.organisations', colonne: 'id', par: ['titulaire_id', 'titulaire'] },
  // Collaborateurs, quel que soit leur statut : l'historique d'un membre retiré reste attribué.
  membres: { table: 'public.organisation_membres', colonne: 'user_id', par: ['organisation_id', 'organisations'] },
  dossiers: { table: 'public.dossiers', colonne: 'id', par: ['user_id', 'titulaire'] },
  equipes: { table: 'public.equipes', colonne: 'id', par: ['organisation_id', 'organisations'] },
  connexions: { table: 'public.mail_connections', colonne: 'id', par: ['user_id', 'titulaire'] },
  essais: { table: 'public.trial_accounts', colonne: 'id', par: ['user_id', 'titulaire'] },
  // comptes = titulaire + membres (union, traitée à part)
};

/** Une clé étrangère vers ces tables ne sort jamais de l'organisation : vidée si facultative, ligne écartée sinon. */
export const LIENS_BORNES = { 'auth.users': 'comptes', 'public.dossiers': 'dossiers' };

const PAR_TITULAIRE = [['user_id', 'titulaire']];
const PAR_DOSSIER = [['dossier_id', 'dossiers']];
const PAR_LES_DEUX = [['user_id', 'titulaire'], ['dossier_id', 'dossiers']];
const ID = ['id'];

/**
 * Tables reprises, parents avant enfants (ordre d'insertion ; l'annulation suit l'ordre inverse).
 *   cle        colonnes de la clé primaire (ou unique)
 *   par        conditions de rattachement, reliées par OU
 *   colonnes   liste fermée (auth.users seulement) ; sinon toutes les colonnes non calculées
 *   exclure    lignes laissées sur place, comptées dans le rapport
 *   constantes / masquer / prefixer : seules valeurs adaptées, appliquées des deux côtés d'une comparaison
 */
export const TABLES = [
  // Ni mot de passe, ni jeton, ni facteur de double authentification : ils se recréent sur site.
  { nom: 'auth.users', cle: ID, par: [['id', 'comptes']],
    colonnes: ['id', 'aud', 'role', 'email', 'email_confirmed_at', 'raw_app_meta_data', 'raw_user_meta_data', 'created_at', 'banned_until', 'is_sso_user', 'is_anonymous'] },
  // Un collaborateur garde son nom et une éventuelle suspension ; ses coordonnées personnelles ne suivent pas.
  { nom: 'public.profiles', cle: ID, par: [['id', 'comptes']], masquer: ['company_name', 'company_type', 'phone', 'billing_email'] },
  { nom: 'public.organisations', cle: ID, par: [['titulaire_id', 'titulaire']] },
  { nom: 'public.organisation_membres', cle: ID, par: [['organisation_id', 'organisations']] },
  { nom: 'public.equipes', cle: ID, par: [['organisation_id', 'organisations']] },
  { nom: 'public.equipe_membres', cle: ['equipe_id', 'membre_id'], par: [['equipe_id', 'equipes']] },
  { nom: 'public.subscriptions', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.entitlement_overrides', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.dossiers', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.dossier_documents', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.dossier_droits', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.dossier_deadlines', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.dossier_deadline_dismissals', cle: ['dossier_id', 'ai_key'], par: PAR_DOSSIER },
  { nom: 'public.dossier_events', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.dossier_submissions', cle: ID, par: PAR_LES_DEUX },
  { nom: 'public.dossier_ai_settings', cle: ['dossier_id'], par: PAR_DOSSIER },
  { nom: 'public.ai_account_settings', cle: ['user_id'], par: PAR_TITULAIRE },
  { nom: 'public.analyse_choix', cle: ID, par: PAR_TITULAIRE },
  // Travaux terminés seulement : rien n'est remis en file. Le préfixe empêche ai_resume_quota_paused()
  // (tâche quotidienne) de relancer sur site une lecture suspendue pour plafond sur l'instance hébergée.
  { nom: 'public.ai_jobs', cle: ID, par: PAR_DOSSIER, exclure: { colonne: 'status', valeurs: ['queued', 'running'] },
    prefixer: { colonne: 'last_error', debut: 'BUDGET:', prefixe: 'Repris de l’instance hébergée. ' } },
  { nom: 'public.ai_extractions', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.ai_analyses', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.ai_event_overrides', cle: ID, par: PAR_DOSSIER },
  // Reprise utile : la ligne (dossier, révision) empêche un second e-mail pour les mêmes livrables.
  { nom: 'public.ai_notifications', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.ai_action_events', cle: ID, par: PAR_LES_DEUX },
  { nom: 'public.ai_usage_ledger', cle: ID, par: PAR_LES_DEUX },
  { nom: 'public.piece_textes', cle: ['document_id', 'page'], par: PAR_DOSSIER },
  { nom: 'public.assistant_turns', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.assistant_preferences', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.assistant_pots', cle: ['month', 'user_id'], par: PAR_TITULAIRE },
  { nom: 'public.assistant_usage', cle: ID, par: PAR_LES_DEUX },
  { nom: 'public.client_notifications', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.client_automations', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.client_automation_runs', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.inbound_addresses', cle: ID, par: PAR_DOSSIER },
  { nom: 'public.inbound_emails', cle: ID, par: PAR_LES_DEUX },
  // Boîtes reliées : historique conservé, liaison coupée (les jetons ne quittent pas l'instance hébergée).
  { nom: 'public.mail_connections', cle: ID, par: PAR_TITULAIRE,
    constantes: { status: 'revoked', sync_cursor: null, subscription_id: null, watch_expires_at: null } },
  { nom: 'public.mail_messages', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.mail_connection_events', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.trial_accounts', cle: ID, par: PAR_TITULAIRE },
  { nom: 'public.trial_slots', cle: ID, par: [['trial_id', 'essais']] },
  { nom: 'public.trial_events', cle: ID, par: [['user_id', 'titulaire'], ['trial_id', 'essais']] },
  { nom: 'public.journal_acces', cle: ['titulaire_id', 'rang'], par: [['titulaire_id', 'titulaire']] },
  { nom: 'public.journal_ancres', cle: ['titulaire_id'], par: [['titulaire_id', 'titulaire']] },
];

const GLOBAL = 'réglage ou référence propre à chaque instance, créé par les migrations';
const EDITEUR = 'donnée d’exploitation de l’éditeur, sans rattachement à une organisation';

/** Tables laissées sur place. `par` permet de compter les lignes concernées et de protéger l'annulation. */
export const NON_REPRISES = [
  { nom: 'public.app_admins', par: [['user_id', 'comptes']], raison: 'droits d’exploitation de la plateforme hébergée : jamais transférés' },
  { nom: 'public.audit_logs', par: [['target_user_id', 'titulaire']], raison: 'registre des gestes de l’éditeur, attribués à ses propres comptes ; reste consultable sur l’instance hébergée' },
  { nom: 'public.admin_notes', par: [['target_user_id', 'titulaire']], raison: 'notes internes de l’éditeur' },
  { nom: 'public.admin_notifications', par: [['user_id', 'titulaire']], raison: 'alertes d’exploitation de l’éditeur ; les reprendre pourrait provoquer un envoi' },
  { nom: 'public.device_push_tokens', par: [['user_id', 'comptes']], raison: 'jetons d’appareil liés à l’application hébergée ; recréés à la connexion' },
  { nom: 'public.mail_connection_tokens', par: [['connection_id', 'connexions']], raison: 'secrets chiffrés avec la clé de l’instance hébergée ; il n’y a pas de boîte reliée sur site' },
  { nom: 'public.assistance_acces', par: [['titulaire_id', 'titulaire']], raison: 'accès du support accordés sur l’instance hébergée : aucun ne se prolonge sur site ; leur trace reste dans journal_acces' },
  { nom: 'public.ai_pilot_accounts', par: [['user_id', 'titulaire']], raison: 'ancienne liste pilote de l’analyse externe, fermée' },
  { nom: 'public.ai_budget_alerts', raison: 'alertes de dépense de l’éditeur' },
  { nom: 'public.prospects', raison: EDITEUR },
  { nom: 'public.prospect_rate_limits', raison: EDITEUR },
  { nom: 'public.campaign_clicks', raison: EDITEUR },
  { nom: 'public.stripe_events', raison: EDITEUR },
  { nom: 'public.ai_health_reports', raison: EDITEUR },
  { nom: 'public.plan_entitlements', raison: GLOBAL },
  { nom: 'public.installation', raison: GLOBAL },
  { nom: 'public.trial_settings', raison: GLOBAL },
  { nom: 'public.ai_auto_gate', raison: GLOBAL },
  { nom: 'public.ai_engine_control', raison: GLOBAL },
  { nom: 'public.ai_worker_limits', raison: GLOBAL },
];

const CLASSEES = new Set([...TABLES, ...NON_REPRISES].map((t) => t.nom));
/** Tables du schéma public que personne n'a classées. */
export const tablesInconnues = (noms) => noms.filter((n) => n.startsWith('public.') && !CLASSEES.has(n)).sort();

/** Copies qui subsistent après un transfert réussi. L'outil n'en efface aucune. */
export const COPIES_RESIDUELLES = [
  { copie: 'Base de données hébergée', contenu: 'dossiers, textes extraits, analyses, journal, comptes', acteur: 'Éditeur (propriétaire du projet Supabase), sur demande écrite du client', geste: 'effacement du compte après validation du transfert ; aucune commande ici ne le fait' },
  { copie: 'Stockage hébergé (compartiment « documents »)', contenu: 'pièces d’origine et livrables', acteur: 'Éditeur, sur demande écrite du client', geste: 'effacement avec le compte, puis contrôle que le préfixe du titulaire est vide' },
  { copie: 'Sauvegardes quotidiennes Supabase', contenu: 'copie de la base à chaque date', acteur: 'Éditeur', geste: 'expiration selon la durée de rétention du projet (À CONFIRMER dans le tableau de bord) ; pas d’effacement ciblé possible' },
  { copie: 'Journaux Supabase et de l’hébergeur du site', contenu: 'adresses IP, URL appelées, identifiants', acteur: 'Éditeur', geste: 'expiration selon la rétention de l’offre (À CONFIRMER)' },
  { copie: 'E-mails envoyés ou reçus par Resend', contenu: 'adresses, objets, corps des messages, pièces jointes reçues', acteur: 'Éditeur (compte Resend)', geste: 'vérifier la rétention et demander l’effacement (À CONFIRMER)' },
  { copie: 'Boîtes de messagerie reliées', contenu: 'autorisation donnée à l’instance hébergée', acteur: 'Client, dans son compte Google ou Microsoft', geste: 'retirer l’autorisation de l’application' },
  { copie: 'Ancien fournisseur d’IA', contenu: 'pièces transmises avant la coupure des envois externes, le cas échéant', acteur: 'Éditeur', geste: 'vérifier la rétention contractuelle et demander l’effacement (À CONFIRMER)' },
  { copie: 'Prestataire de paiement (Stripe)', contenu: 'identité de facturation, abonnements, factures', acteur: 'Éditeur', geste: 'conservation comptable obligatoire ; durée À CONFIRMER' },
  { copie: 'Navigateurs et PWA', contenu: 'fichiers de l’application en cache, session, pièces téléchargées', acteur: 'Chaque utilisateur, ou l’administrateur du parc', geste: 'se déconnecter de l’adresse hébergée, retirer l’application installée, vider les données du site' },
  { copie: 'Dossier d’export de cet outil', contenu: 'copie complète de l’organisation', acteur: 'Personne qui a lancé l’export', geste: 'conserver chiffré jusqu’à la fin du délai de retour arrière, puis effacer le dossier et la phrase' },
];
