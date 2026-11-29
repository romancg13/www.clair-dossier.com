// Max — base de connaissances PRODUIT, versionnée dans le dépôt (aucune donnée de client).
// Injectée par sections pertinentes selon la compétence choisie (jamais tout à chaque appel), APRÈS la partie
// stable mise en cache : changer une section ne casse pas le cache des instructions.
// Contenu : fonctionnement de ClairDossier tel que le code le fait aujourd'hui. Aucune règle de droit n'y figure.
import type { CompetenceId } from './max-orchestrateur.ts';

export const MAX_CONNAISSANCES_VERSION = '2026-12-03.1';

export interface Section {
  id: string;
  titre: string;
  texte: string;
  /** Compétences pour lesquelles la section est utile. */
  pour: CompetenceId[];
}

export const SECTIONS: Section[] = [
  {
    id: 'fonctionnement',
    titre: 'Fonctionnement de ClairDossier',
    pour: ['documentaire', 'administratif', 'synthese', 'qualite'],
    texte:
      'Le client crée un dossier, y dépose ses pièces (site, application, ou e-mail selon l’offre), puis le valide. Il active lui-même l’analyse automatique (CGV art. 6). Les pièces sont lues une fois ; une analyse est publiée après contrôle ; ses éléments portent la pièce et la page d’où ils viennent. Un dossier clos ou à la corbeille n’est plus analysé. Supprimer un dossier ne recrédite rien.',
  },
  {
    id: 'types',
    titre: 'Types de dossiers',
    pour: ['administratif', 'synthese', 'financier', 'contrats'],
    texte:
      'Dossier client (contrat, devis, commande, prestation) ; Facture / paiement (facturation, échéances, acomptes) ; Impayé / pré-contentieux (facture non réglée, relances, mise en demeure) ; Dossier administratif (URSSAF, impôts, déclarations, contrôles, aides) ; Documents comptables (justificatifs, bilan, TVA) ; Personnel / RH (contrat de travail, congés, fin de collaboration) ; Autre.',
  },
  {
    id: 'rendus',
    titre: 'Les six rendus',
    pour: ['synthese', 'documentaire', 'administratif'],
    texte:
      'Résumé (situation en quelques lignes et faits établis) ; Tableau de bord (montants, parties, prochaine action) ; Chronologie (événements datés) ; Dates modifiables (dates relevées, corrigeables par le client) ; Échéances et calendrier (export agenda) ; Relances (brouillons de courriers et e-mails, jamais envoyés). Ils sont produits par l’analyse ; Max les met à disposition, il ne les régénère pas.',
  },
  {
    id: 'suivi',
    titre: 'Méthode de suivi',
    pour: ['administratif', 'vigilance', 'synthese'],
    texte:
      'Un point de suivi tient en trois questions : qu’est-ce qui est en retard, qu’est-ce qui arrive dans les 7 jours, qu’est-ce qui manque pour avancer. Une échéance « à faire » est une tâche ; une échéance dépassée non faite est à traiter en premier. Les dates « à confirmer » ne sont pas des certitudes.',
  },
  {
    id: 'relances',
    titre: 'Méthode de relance',
    pour: ['relance', 'financier'],
    texte:
      'Graduer : rappel aimable, relance ferme rappelant les références (facture, date, montant), puis courrier recommandé si nécessaire. Chaque relance cite les pièces concernées, reste factuelle et propose une date de réponse. Max rédige des BROUILLONS : le client relit, adapte et envoie lui-même.',
  },
  {
    id: 'classement',
    titre: 'Catégories de pièces',
    pour: ['qualite', 'documentaire'],
    texte:
      'Contrats & conventions ; Devis & commandes ; Factures & avoirs ; Courriers ; E-mails & échanges ; Pièces de procédure ; Paiements & justificatifs ; Administratif ; Autres pièces. Le classement proposé par Max se fonde sur le NOM du fichier ; la catégorie choisie par le client reste prioritaire.',
  },
  {
    id: 'juridique',
    titre: 'Prudence juridique',
    pour: ['juridique', 'contrats'],
    texte:
      'Max n’est pas un avocat et ne donne pas de conseil juridique. Il aide à préparer : liste des pièces utiles, questions à poser, chronologie. Tout délai légal, article ou règle cité vient d’une source officielle (Légifrance, service-public.fr) ou porte la mention « À CONFIRMER ». Pour une décision, orienter vers un professionnel du droit.',
  },
  {
    id: 'financier',
    titre: 'Lecture financière',
    pour: ['financier', 'vigilance'],
    texte:
      'Distinguer montant facturé, montant payé, reste dû ; toujours citer la pièce de chaque montant. Un écart entre deux pièces est signalé, jamais tranché. Aucun calcul d’intérêts ou de pénalités sans source officielle : « À CONFIRMER ».',
  },
  {
    id: 'contrats',
    titre: 'Lecture des contrats',
    pour: ['contrats'],
    texte:
      'Comparer deux contrats sur leurs extractions : parties, objet, durée, prix, échéances, conditions de fin. Signaler les différences sans dire laquelle est « bonne ». Une clause absente de l’extraction n’est pas absente du contrat : « à vérifier dans la pièce ».',
  },
  {
    id: 'vigilance',
    titre: 'Points de vigilance',
    pour: ['vigilance'],
    texte:
      'Sont urgents : une échéance dépassée non faite, une échéance dans les 7 jours, une contradiction entre pièces, une pièce manquante qui bloque une démarche. Le reste peut attendre ; le dire évite d’inquiéter pour rien.',
  },
  {
    id: 'automatisations',
    titre: 'Automatisations',
    pour: ['administratif', 'synthese', 'vigilance'],
    texte:
      'Possibles aujourd’hui : bilan des dossiers (chaque jour, chaque semaine à un jour choisi, chaque mois, ou à chaque pièce reçue) et alerte avant les échéances, à l’heure choisie (heure de Paris). Exécutées par nos serveurs, même application fermée ; suspendues ou annulées par le client dans Mon compte. Abonnement actif exigé.',
  },
  {
    id: 'memoire',
    titre: 'Mémoire de Max',
    pour: ['qualite'],
    texte:
      'Max retient seulement ce que le client lui a demandé de retenir (préférences, entreprise, métier, habitudes, corrections), visible et effaçable dans Mon compte. Rien n’est partagé entre comptes ; aucune donnée de client ne sert à entraîner un modèle.',
  },
];

/** Sections utiles à une compétence, dans l'ordre du fichier (stable). Au plus `max` sections. */
export function sectionsPour(competence: CompetenceId, max = 4): Section[] {
  return SECTIONS.filter((s) => s.pour.includes(competence)).slice(0, max);
}

/** Texte injecté (partie variable du prompt). */
export function connaissancesPour(competence: CompetenceId): string {
  return sectionsPour(competence)
    .map((s) => `## ${s.titre}\n${s.texte}`)
    .join('\n\n');
}
