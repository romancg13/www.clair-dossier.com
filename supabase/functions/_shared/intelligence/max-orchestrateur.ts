// Max — orchestrateur : classe la demande PAR RÈGLES (aucun appel payant), puis choisit UNE compétence.
// Une compétence = des consignes courtes + un sous-ensemble du registre fermé d'outils (core.ts) + les sections
// utiles de la base de connaissances. Le niveau de modèle reste celui de la sélection existante (qualify, E-03),
// relevé au besoin par la compétence (juridique, contrats : jamais le modèle le plus simple).
import type { ToolName } from './core.ts';
import type { Tier } from './assistant-model.ts';

export type CompetenceId = 'documentaire' | 'administratif' | 'juridique' | 'financier' | 'contrats' | 'vigilance' | 'synthese' | 'relance' | 'qualite';

export interface Competence {
  id: CompetenceId;
  libelle: string;
  consignes: string;
  outils: readonly ToolName[];
  /** Niveau de modèle minimal. */
  niveauMin: Tier;
}

/** Outils de lecture disponibles dans toutes les compétences. */
const BASE: ToolName[] = ['resumer', 'rechercher', 'etat', 'generer_document', 'presentation'];
const avec = (...x: ToolName[]): ToolName[] => [...new Set([...BASE, ...x])];

export const COMPETENCES: Record<CompetenceId, Competence> = {
  documentaire: {
    id: 'documentaire',
    libelle: 'Documentaire',
    consignes: 'Retrouve l’information dans les analyses publiées et les extractions (jamais dans les pièces brutes). Cite la pièce et la page. Si rien n’est relevé, dis-le et indique quelle pièce vérifier.',
    outils: avec('comparer', 'chercher_dans_mes_dossiers', 'classer_pieces'),
    niveauMin: 'simple',
  },
  administratif: {
    id: 'administratif',
    libelle: 'Administratif',
    consignes: 'Organise : échéances, tâches, rappels, automatisations. Toute création ou modification est préparée puis confirmée par le client. Une date passée est redemandée.',
    outils: avec('prochaines_demarches', 'echeances', 'creer_rappel', 'creer_tache', 'proposer_echeance', 'automatiser', 'consulter_automatisations', 'pause_automatisation'),
    niveauMin: 'simple',
  },
  juridique: {
    id: 'juridique',
    libelle: 'Juridique (aide à la préparation)',
    consignes: 'Aide à préparer, ne conseille pas. Aucun délai ni texte de loi sans source officielle (Légifrance, service-public.fr) : sinon « À CONFIRMER ». Termine par l’invitation à faire vérifier par un professionnel du droit.',
    outils: avec('echeances', 'prochaines_demarches', 'comparer'),
    niveauMin: 'courant',
  },
  financier: {
    id: 'financier',
    libelle: 'Financier',
    consignes: 'Distingue facturé, payé, reste dû ; chaque montant avec sa pièce. Signale les écarts sans trancher. Aucun calcul d’intérêts ou de pénalités : « À CONFIRMER ».',
    outils: avec('echeances', 'comparer', 'preparer_relance', 'chercher_dans_mes_dossiers'),
    niveauMin: 'simple',
  },
  contrats: {
    id: 'contrats',
    libelle: 'Contrats',
    consignes: 'Compare sur les extractions : parties, objet, durée, prix, échéances, conditions de fin. Signale les différences sans dire laquelle est la bonne. Une clause non relevée est « à vérifier dans la pièce ».',
    outils: avec('comparer', 'echeances', 'proposer_echeance'),
    niveauMin: 'courant',
  },
  vigilance: {
    id: 'vigilance',
    libelle: 'Vigilance',
    consignes: 'Dis ce qui est urgent, dans l’ordre : dépassé, sous 7 jours, contradiction, pièce manquante. Le reste : « peut attendre ». Pas d’alarme inutile.',
    outils: avec('prochaines_demarches', 'echeances', 'rapport_dossiers', 'creer_rappel'),
    niveauMin: 'simple',
  },
  synthese: {
    id: 'synthese',
    libelle: 'Synthèse',
    consignes: 'Réponds en 3 à 6 lignes : situation, prochaine échéance, prochaine action. Détail seulement sur demande.',
    outils: avec('prochaines_demarches', 'echeances', 'rapport_dossiers', 'automatiser', 'consulter_automatisations', 'pause_automatisation', 'chercher_dans_mes_dossiers'),
    niveauMin: 'simple',
  },
  relance: {
    id: 'relance',
    libelle: 'Relance',
    consignes: 'Rédige des BROUILLONS gradués (aimable, ferme, recommandé), factuels, avec les références des pièces et une date de réponse. Jamais envoyé : le client relit et envoie lui-même.',
    outils: avec('preparer_relance', 'preparer_courrier', 'echeances', 'creer_rappel'),
    niveauMin: 'simple',
  },
  qualite: {
    id: 'qualite',
    libelle: 'Qualité du dossier',
    consignes: 'Range et fiabilise : classement des pièces d’après leur nom (sans remplacer le choix du client), doublons, éléments manquants, mémoire des préférences que le client demande explicitement de retenir.',
    outils: avec('classer_pieces', 'retenir', 'comparer'),
    niveauMin: 'simple',
  },
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'");

/** Règles dans l'ordre : la première qui correspond gagne ; « documentaire » par défaut. */
const REGLES: [CompetenceId, RegExp][] = [
  ['qualite', /^(max[\s,:]+)?(retiens|souviens-toi|memorise|n'oublie pas|garde en memoire)\b|\b(classe\w*|range\w*|reclasse\w*|categori\w*|doublons?|qualite)\b/],
  ['relance', /\b(relance\w*|mise en demeure|courriers?|lettres?|rappel de paiement)\b/],
  ['contrats', /\b(contrats?|clauses?|avenants?|bail|baux|resiliation|cgv|conventions?)\b/],
  ['juridique', /\b(juridique\w*|loi|lois|articles? (l|r|d)?\s?\d|code (civil|du travail|de commerce|de la consommation)|tribunal|prescription|recours|delai legal|droits?|avocats?|huissier|commissaire de justice|injonction|prud'?hom\w*|contentieux|legal\w*)\b/],
  ['financier', /\b(montants?|factures?|paiements?|impayes?|sommes?|euros?|tva|reste du|acomptes?|virements?|budget|devis|avoirs?)\b|€/],
  ['vigilance', /\b(urgen\w*|risques?|attention|alertes?|retards?|manqu\w*|vigilan\w*|bloqu\w*|oubli\w*)\b/],
  ['documentaire', /\b(cherche\w*|recherche\w*|trouve\w*|retrouve\w*|ou (est|figure|apparait))\b/],
  ['synthese', /\b(resume\w*|synthese|bilan|rapport|point|en bref|de quoi|explique\w*|situation)\b|\b(mes|tous mes) dossiers\b/],
  ['administratif', /\b(echeances?|taches?|rappel\w*|demarches?|delais?|dates?|calendrier|automatis\w*|chaque|tous les|etat|avancement|ou en est|a faire|pause|suspend\w*)\b/],
];

/** Classement gratuit d'une demande (aucun appel au modèle). */
export function classerDemande(message: string): CompetenceId {
  const t = norm(message);
  return REGLES.find(([, re]) => re.test(t))?.[0] ?? 'documentaire';
}

const RANG: Record<Tier, number> = { simple: 0, courant: 1, avance: 2 };

/** Niveau de modèle : la sélection existante (complexité de la demande), relevée au minimum de la compétence. */
export function niveauPour(competence: CompetenceId, qualifie: Tier): Tier {
  const min = COMPETENCES[competence].niveauMin;
  return RANG[qualifie] >= RANG[min] ? qualifie : min;
}

/** Outils proposés au modèle : ceux de la compétence, plus ceux que les règles ont reconnus dans la demande. */
export function outilsPour(competence: CompetenceId, reconnus: readonly ToolName[]): ToolName[] {
  return [...new Set([...COMPETENCES[competence].outils, ...reconnus])];
}
