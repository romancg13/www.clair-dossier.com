// Honnêteté de la démonstration : chaque fonction simulée ou indisponible est dite là où le visiteur la
// rencontre, en une phrase. Source unique : le bandeau (phrase de la page), les mentions posées près des
// blocs concernés (Couche.tsx) et le récapitulatif de /demonstration lisent ce fichier.

/** Phrase du bandeau selon la page ; null : phrase générale. */
export function noteDePage(chemin: string): string | null {
  if (/^\/(connexion|inscription|mot-de-passe-oublie|reinitialisation)/.test(chemin)) return 'Démonstration : connexion simulée. Aucun e-mail n’est envoyé.';
  if (chemin === '/tarifs') return 'Démonstration : paiement neutralisé. Rien ne peut être souscrit ici.';
  if (chemin === '/contact') return 'Démonstration : votre demande reste dans ce navigateur. Aucun e-mail n’est envoyé.';
  if (chemin === '/dossier/nouveau' || /^\/compte\/dossier\//.test(chemin)) return 'Démonstration : vos pièces restent dans ce navigateur. Elles sont lues par des règles, sans modèle d’IA.';
  if (/^\/admin/.test(chemin)) return 'Démonstration : console sur les seules données fictives.';
  return null;
}
export const NOTE_GENERALE = 'Démonstration — données fictives. Rien n’est envoyé ni facturé.';

/**
 * Mentions posées dans la page, à côté du bloc concerné. `dans` : sélecteur du bloc ; `si` : texte qui doit
 * s'y trouver (le bloc existe sous plusieurs formes) ; `texte` : la phrase affichée.
 */
export const MENTIONS: { cle: string; dans: string; si?: RegExp; texte: string }[] = [
  {
    cle: 'accord',
    dans: 'dialog[open]',
    si: /analyse automatique/i,
    texte: 'Démonstration : rien n’est transmis. Vos pièces sont lues par des règles, dans ce navigateur, sans modèle d’IA.',
  },
  { cle: 'abonnement', dans: '#abonnement', si: /abonnement/i, texte: 'Démonstration : abonnement fictif. Le paiement et le portail de facturation sont neutralisés.' },
  {
    cle: 'analyse',
    dans: 'section[aria-labelledby="ia-compte-titre"]',
    si: /Active|Désactivée/,
    texte: 'Démonstration : la lecture est faite par des règles, dans ce navigateur. Aucun contenu n’est transmis.',
  },
  {
    cle: 'assistant',
    dans: '[role="dialog"][aria-labelledby="ia-title"]',
    texte: 'Démonstration : l’assistant répond par des règles, dans ce navigateur, sans modèle d’IA.',
  },
  {
    cle: 'automatisations',
    dans: 'section[aria-labelledby="automatisations"]',
    texte: 'Démonstration : les automatisations s’exécutent dans ce navigateur, tant que la page est ouverte — pas sur un serveur.',
  },
  { cle: 'notifications', dans: 'section[aria-labelledby="push-titre"]', texte: 'Démonstration : les notifications sur l’appareil demandent un serveur. Elles ne sont pas envoyées ici.' },
  {
    cle: 'options',
    dans: '#options-catalogue',
    texte: 'Démonstration : la demande de devis est enregistrée ici, aucun e-mail n’est envoyé. Les services « Sur étude » ne sont pas encore proposés.',
  },
  {
    cle: 'suppression',
    dans: 'section[aria-labelledby="supprimer-compte-titre"]',
    texte: 'Démonstration : la suppression est réelle ici aussi. « Réinitialiser » rétablit les profils fictifs.',
  },
];

/** Récapitulatif de /demonstration. */
export const REEL = [
  'Les pages : ce sont celles du site, sans modification.',
  'La base : les vraies règles d’accès, plafonds d’offre, files de travaux et déclencheurs, dans une base PostgreSQL embarquée dans ce navigateur.',
  'Le parcours : création de dossier, dépôt, états, six documents, échéances, corrections, collaborateurs, demandes de devis, console d’administration.',
  'Les six documents : produits par le code de rendu du service (PDF, Word, Excel, CSV, calendrier).',
];
export const SIMULE = [
  'Connexion et e-mails : aucun e-mail n’est envoyé ; un compte créé est confirmé tout de suite ; mot de passe unique affiché ci-dessous.',
  'Paiement : neutralisé. Les abonnements des profils sont fictifs.',
  'Analyse : les pièces sont lues par des règles, sans modèle d’IA. Textes, PDF, courriels, Word et Excel sont lus ; photos et documents numérisés ne le sont pas. En service réel, l’analyse est faite par le modèle et plus complète.',
  'Assistant : il répond par des règles, sans modèle.',
  'Notifications sur l’appareil : indisponibles sans serveur (le réglage n’est pas affiché). Les notifications dans l’espace client fonctionnent.',
  'Messagerie entrante : non reliée (le bloc n’est pas affiché).',
  'Automatisations : exécutées dans ce navigateur, tant que la page est ouverte.',
  'Réseaux sociaux et autres services « Sur étude » : présentés au catalogue, pas encore proposés.',
  'Fichiers : gardés dans ce navigateur, jamais envoyés. Tâches planifiées : chaque minute, sans attendre l’heure prévue.',
];
