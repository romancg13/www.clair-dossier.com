/**
 * Critères de choix affichés sur /fonctionnalites et dans sa version .md.
 * Chaque état suit src/data/product-status.ts (disponible, au cas par cas, à l'étude)
 * et src/data/pricing.ts (utilisateurs par formule) : les faire évoluer ensemble.
 */
export const CRITERES_TITRE = 'Choisir un logiciel de gestion de dossiers : sept points à vérifier';

export const CRITERES_INTRO =
  "Posez ces questions à chaque éditeur, nous compris. Voici nos réponses, y compris quand c'est non.";

export const CRITERES_TETE = ['Votre question', 'ClairDossier aujourd’hui', 'État'] as const;

export const CRITERES_LOGICIEL: readonly (readonly [string, string, string])[] = [
  ['Où sont rangées les pièces ?', 'Dans un espace privé, par dossier et par catégorie.', 'Disponible'],
  ['Puis-je voir où en est chaque dossier ?', 'Oui : la liste de vos dossiers, et un état parmi quatre pour chacun.', 'Disponible'],
  ['Les dates importantes restent-elles visibles ?', 'Oui : celles que vous saisissez à la création s’affichent sur le dossier.', 'Disponible'],
  ['Qui envoie le dossier ?', 'Vous. Vous relisez un récapitulatif, téléchargez les pièces et les transmettez vous-même.', 'Disponible'],
  ['Vais-je recevoir un rappel avant une échéance ?', 'Non. Gardez un rappel dans votre agenda.', 'À l’étude'],
  ['Le logiciel lit-il mes documents ?', 'Non dans l’offre hébergée. Oui dans une installation sur vos serveurs, avec un moteur local.', 'Au cas par cas'],
  ['Peut-on être plusieurs sur le même compte ?', 'Un abonnement correspond à un compte utilisateur. À plusieurs : sur devis.', 'Sur devis'],
];
