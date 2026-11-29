import type { DossierEntitlement } from '../../packages/core/src/quota';

/**
 * Catalogue unique des options de ClairDossier : « Personnaliser mon espace ».
 * Tout est SUR DEVIS : aucun prix, aucun abonnement additionnel, aucun paiement, aucun lien.
 * Données et logique pure (testées dans tests/options-catalogue.test.ts) ; les appels au
 * serveur vivent dans ./devis.ts. Référence : docs/options/CATALOGUE.md.
 *
 * Deux statuts, jamais « inclus » ni « connecté » :
 *   devis  = prestation réalisable à partir de ce que le produit fait déjà ;
 *   etude  = projet qui demande un cadrage avant tout engagement.
 * Les identifiants sont stables : ils sont enregistrés dans public.quote_requests.services.
 */

export type ServiceStatut = 'devis' | 'etude';

export type OptionService = {
  id: string;
  nom: string;
  /** Une phrase au plus. */
  phrase: string;
  statut: ServiceStatut;
};

export type OptionCategorie = { id: string; nom: string; services: readonly OptionService[] };

export const STATUT_LABELS: Record<ServiceStatut, string> = {
  devis: 'Disponible sur devis',
  etude: 'Sur étude',
};

export const DEJA_COMPRIS = 'Déjà compris dans votre offre';

export const CATALOGUE: readonly OptionCategorie[] = [
  {
    id: 'communication',
    nom: 'Communication et visibilité',
    services: [
      { id: 'redaction-linkedin', nom: 'Rédaction de publications LinkedIn', phrase: 'Des publications dans votre ton, validées par vous avant toute diffusion.', statut: 'etude' },
      { id: 'programmation-linkedin', nom: 'Programmation automatisée des publications LinkedIn', phrase: 'Préparer à l’avance la date de vos publications validées.', statut: 'etude' },
      { id: 'publication-reseaux', nom: 'Publication sur les réseaux autorisés', phrase: 'Publier sur vos comptes, uniquement avec votre autorisation.', statut: 'etude' },
      { id: 'calendrier-editorial', nom: 'Calendrier éditorial personnalisé', phrase: 'Un planning de sujets adapté à votre activité.', statut: 'etude' },
      { id: 'redaction-facebook-instagram', nom: 'Rédaction de publications Facebook et Instagram', phrase: 'Des textes adaptés à chaque réseau, validés par vous.', statut: 'etude' },
      { id: 'contenus-visuels', nom: 'Création de contenus et visuels professionnels', phrase: 'Des textes et des visuels à votre image.', statut: 'etude' },
      { id: 'communications-commerciales', nom: 'Préparation de réponses et communications commerciales', phrase: 'Des projets de réponse et de message, prêts à relire.', statut: 'devis' },
    ],
  },
  {
    id: 'automatisation',
    nom: 'Automatisation avancée',
    services: [
      { id: 'automation-pro', nom: 'Automation Pro', phrase: 'Des suivis réguliers qui s’enchaînent sur plusieurs dossiers.', statut: 'devis' },
      { id: 'automatisations-personnalisees', nom: 'Automatisations personnalisées', phrase: 'Vos propres règles de suivi, réglées pour vous.', statut: 'devis' },
      { id: 'connexion-logiciels', nom: 'Connexion de logiciels professionnels', phrase: 'Relier ClairDossier aux outils que vous utilisez déjà.', statut: 'etude' },
      { id: 'messagerie-intelligente', nom: 'Gestion intelligente de la messagerie', phrase: 'Trier vos messages professionnels et préparer les réponses.', statut: 'etude' },
      { id: 'classement-emails', nom: 'Classement automatique des e-mails', phrase: 'Ranger chaque e-mail dans le bon dossier.', statut: 'etude' },
      { id: 'relances-recurrentes', nom: 'Relances récurrentes personnalisées', phrase: 'Des relances préparées à votre rythme, jamais envoyées sans vous.', statut: 'devis' },
      { id: 'agents-ia', nom: 'Agents IA spécialisés', phrase: 'Un assistant préparé pour une tâche précise de votre métier.', statut: 'etude' },
      { id: 'workflows-entreprise', nom: 'Workflows adaptés à l’entreprise', phrase: 'Vos étapes de travail, reproduites dans votre espace.', statut: 'etude' },
    ],
  },
  {
    id: 'pilotage',
    nom: 'Pilotage et vigilance',
    services: [
      { id: 'vigilance-pro', nom: 'Vigilance Pro', phrase: 'Vos contrats et vos renouvellements suivis de près.', statut: 'devis' },
      { id: 'pilotage-pro', nom: 'Pilotage Pro', phrase: 'Tous vos dossiers en un coup d’œil.', statut: 'devis' },
      { id: 'surveillance-contrats', nom: 'Surveillance des contrats', phrase: 'Les dates et les clauses importantes de vos contrats, suivies pour vous.', statut: 'devis' },
      { id: 'surveillance-renouvellements', nom: 'Surveillance des renouvellements', phrase: 'Un suivi dédié de tous vos contrats à renouveler.', statut: 'devis' },
      { id: 'comparaison-versions', nom: 'Comparaison de versions de contrats', phrase: 'Ce qui a changé entre deux versions d’un contrat.', statut: 'etude' },
      { id: 'alertes-personnalisees', nom: 'Alertes personnalisées', phrase: 'Des alertes sur vos propres critères.', statut: 'devis' },
      { id: 'rapports-automatiques', nom: 'Rapports automatiques', phrase: 'Un rapport régulier, au format qui vous convient.', statut: 'devis' },
      { id: 'bilans-multidossiers', nom: 'Bilans multidossiers', phrase: 'Un bilan régulier de tous vos dossiers.', statut: 'devis' },
      { id: 'tableaux-de-bord', nom: 'Tableaux de bord sur mesure', phrase: 'Les chiffres qui comptent pour votre activité.', statut: 'etude' },
      { id: 'exports-consolides', nom: 'Exports consolidés', phrase: 'Tous vos dossiers réunis dans un seul export.', statut: 'devis' },
    ],
  },
  {
    id: 'solutions',
    nom: 'Solutions personnalisées',
    services: [
      { id: 'configuration-activite', nom: 'Configuration selon l’activité', phrase: 'Votre espace réglé pour votre métier.', statut: 'devis' },
      { id: 'modeles-documentaires', nom: 'Modèles documentaires personnalisés', phrase: 'Vos documents types, à votre présentation.', statut: 'devis' },
      { id: 'integration-crm', nom: 'Intégration CRM et logiciels de gestion', phrase: 'Vos dossiers reliés à votre outil de gestion.', statut: 'etude' },
      { id: 'api-webhooks', nom: 'API et webhooks dédiés', phrase: 'Un accès technique réservé à vos équipes.', statut: 'etude' },
      { id: 'personnalisation-graphique', nom: 'Personnalisation graphique', phrase: 'Vos couleurs et votre logo sur vos documents.', statut: 'etude' },
      { id: 'marque-blanche', nom: 'Marque blanche', phrase: 'ClairDossier sous votre nom, pour vos propres clients.', statut: 'etude' },
      { id: 'sso-securite', nom: 'SSO et sécurité renforcée', phrase: 'Connexion unique et journal de sécurité renforcé.', statut: 'etude' },
      { id: 'accompagnement-prise-en-main', nom: 'Accompagnement à la prise en main', phrase: 'Une formation pour vous et votre équipe, sur place ou à distance.', statut: 'devis' },
      { id: 'reprise-dossiers', nom: 'Reprise de vos dossiers existants', phrase: 'Vos dossiers en cours, repris et rangés pour vous.', statut: 'devis' },
      { id: 'developpements-specifiques', nom: 'Développements spécifiques', phrase: 'Une fonction créée pour votre besoin.', statut: 'etude' },
    ],
  },
];

export const SERVICES: readonly OptionService[] = CATALOGUE.flatMap((c) => c.services);
const PAR_ID = new Map(SERVICES.map((s) => [s.id, s]));

/** Nom lisible d'un identifiant enregistré ; l'identifiant lui-même s'il a quitté le catalogue. */
export const nomService = (id: string): string => PAR_ID.get(id)?.nom ?? id;

/* ── Ce que l'offre du client comprend déjà ─────────────────────────────── */

/** Lu depuis la réponse du serveur (get_my_dossier_entitlement) ; jamais calculé ici. */
export type Offre = {
  planId: string | null;
  /** Abonnement en cours, sans suspension ni impayé. */
  active: boolean;
  /** Espace d'intelligence en service dans ce site (build VITE_INTELLIGENCE=1). */
  intelligence: boolean;
};

export function offreDepuisDroits(e: DossierEntitlement | null, intelligence: boolean): Offre | null {
  if (!e) return null;
  const active = !e.blockedReason && (e.subscriptionStatus === 'active' || e.subscriptionStatus === 'trialing');
  return { planId: e.planId, active, intelligence };
}

/**
 * Prestations qui correspondent à un droit déjà compris dans une offre : jamais proposées sur devis.
 *   bilans-multidossiers          = « Bilan régulier des dossiers » (toutes les offres, espace d'intelligence) ;
 *   accompagnement-prise-en-main  = « Accompagnement dédié » de l'offre personnalisée.
 * Une ligne par correspondance certaine ; dans le doute, la prestation reste demandable.
 */
const DROITS_INCLUS: Record<string, (o: Offre) => boolean> = {
  'bilans-multidossiers': (o) => o.intelligence,
  'accompagnement-prise-en-main': (o) => o.planId === 'business-pme-sur-mesure',
};

/** Offre inconnue ou inactive : rien n'est annoncé comme compris. */
export function dejaCompris(serviceId: string, offre: Offre | null): boolean {
  if (!offre?.active) return false;
  return DROITS_INCLUS[serviceId]?.(offre) ?? false;
}

/* ── Sélection et demande ───────────────────────────────────────────────── */

export const MAX_SERVICES = 20;
export const MAX_MESSAGE = 2000;

export type Modalite = 'ponctuelle' | 'reguliere' | 'les_deux';
export const MODALITES: readonly { id: Modalite; label: string }[] = [
  { id: 'ponctuelle', label: 'Mise en place ponctuelle' },
  { id: 'reguliere', label: 'Prestation régulière' },
  { id: 'les_deux', label: 'Les deux' },
];
const estModalite = (v: unknown): v is Modalite => MODALITES.some((m) => m.id === v);

/** Coche ou décoche un service ; renvoie une nouvelle sélection. */
export function basculer(selection: readonly string[], id: string): string[] {
  return selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
}

/** Services réellement demandés : connus du catalogue, sans doublon, dans son ordre, hors droits déjà compris. */
export function servicesDemandes(selection: readonly string[], offre: Offre | null): string[] {
  const choisis = new Set(selection);
  return SERVICES.filter((s) => choisis.has(s.id) && !dejaCompris(s.id, offre)).map((s) => s.id);
}

export type DemandePrete =
  | { ok: true; services: string[]; message: string | null; modalite: Modalite | null }
  | { ok: false; erreur: string };

export function preparerDemande(selection: readonly string[], message: string, modalite: string | null, offre: Offre | null): DemandePrete {
  const services = servicesDemandes(selection, offre);
  if (services.length === 0) return { ok: false, erreur: 'Cochez au moins un service.' };
  if (services.length > MAX_SERVICES) return { ok: false, erreur: `Une demande peut réunir ${MAX_SERVICES} services au plus.` };
  const texte = message.trim();
  if (texte.length > MAX_MESSAGE) return { ok: false, erreur: 'Votre précision est trop longue. Raccourcissez-la un peu.' };
  return { ok: true, services, message: texte || null, modalite: estModalite(modalite) ? modalite : null };
}

/* ── Demandes enregistrées (public.quote_requests) ──────────────────────── */

export type DemandeStatut = 'envoyee' | 'en_etude' | 'devis_transmis' | 'close';
export const STATUTS_DEMANDE: readonly DemandeStatut[] = ['envoyee', 'en_etude', 'devis_transmis', 'close'];

export type Demande = {
  id: string;
  userId: string;
  services: string[];
  message: string | null;
  modalite: Modalite | null;
  statut: DemandeStatut;
  annulee: boolean;
  creeLe: string;
};

/** Lignes de la base → demandes typées ; toute ligne inexploitable est écartée. */
export function parseDemandes(data: unknown): Demande[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row): Demande[] => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.user_id !== 'string' || typeof r.created_at !== 'string') return [];
    if (!STATUTS_DEMANDE.includes(r.status as DemandeStatut)) return [];
    return [
      {
        id: r.id,
        userId: r.user_id,
        services: Array.isArray(r.services) ? r.services.filter((s): s is string => typeof s === 'string') : [],
        message: typeof r.message === 'string' && r.message ? r.message : null,
        modalite: estModalite(r.modalite) ? r.modalite : null,
        statut: r.status as DemandeStatut,
        annulee: typeof r.cancelled_at === 'string',
        creeLe: r.created_at,
      },
    ];
  });
}

/** Statut en clair pour le client : un mot, puis une phrase. */
export function statutEnClair(d: Pick<Demande, 'statut' | 'annulee'>): { mot: string; phrase: string } {
  if (d.annulee) return { mot: 'Annulée', phrase: 'Vous avez annulé cette demande.' };
  switch (d.statut) {
    case 'envoyee':
      return { mot: 'Envoyée', phrase: 'Nous avons bien reçu votre demande.' };
    case 'en_etude':
      return { mot: 'À l’étude', phrase: 'Nous étudions votre demande.' };
    case 'devis_transmis':
      return { mot: 'Devis transmis', phrase: 'Un devis vous a été transmis. Rien n’est engagé sans votre accord.' };
    default:
      return { mot: 'Terminée', phrase: 'Cette demande est terminée.' };
  }
}

export const peutAnnuler = (d: Pick<Demande, 'statut'>): boolean => d.statut !== 'close';

/** Une demande en cours, pour la ligne de suivi sous le bouton. */
export const demandeEnCours = (demandes: readonly Demande[]): Demande | null => demandes.find((d) => d.statut !== 'close') ?? null;

/** Refus de la base → phrase simple. Aucun détail technique n'est montré. */
export function erreurDevis(message: string | undefined): string {
  const m = message ?? '';
  if (m.includes('DEVIS_LIMITE_JOUR')) return 'Vous avez déjà envoyé plusieurs demandes aujourd’hui. Réessayez demain, ou écrivez-nous depuis la page Contact.';
  if (m.includes('DEVIS_TROP_DE_SERVICES')) return `Une demande peut réunir ${MAX_SERVICES} services au plus.`;
  if (m.includes('DEVIS_SANS_SERVICE')) return 'Cochez au moins un service.';
  if (m.includes('DEVIS_MESSAGE_TROP_LONG')) return 'Votre précision est trop longue. Raccourcissez-la un peu.';
  if (m.includes('DEVIS_NON_CONNECTE')) return 'Votre session a expiré. Reconnectez-vous, puis recommencez.';
  if (m.includes('DEVIS_DEJA_CLOSE')) return 'Cette demande est déjà terminée.';
  return 'La demande n’a pas pu être enregistrée. Réessayez dans un instant.';
}
