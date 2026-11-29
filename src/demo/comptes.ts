// Comptes fictifs de la démonstration isolée. Source unique : lue par le jeu de données de départ
// (src/demo/seed) et par l'écran d'entrée (src/demo/ui). Aucune personne ni société réelle.
import { DEMO_EMAIL_DOMAIN } from './server/core';

/** Mot de passe unique des comptes fictifs : affiché à l'écran d'entrée, sans valeur hors de la démonstration. */
export const DEMO_PASSWORD = 'demonstration';

export interface DemoCompte {
  cle: 'artisan' | 'pme' | 'avocat' | 'collaborateur' | 'sans-abonnement' | 'nouveau' | 'admin';
  email: string;
  /** Libellé du bouton de l'écran d'entrée. */
  titre: string;
  /** Une phrase : ce que ce profil permet d'essayer. */
  detail: string;
  /** Offre fictive (identifiant de src/data/pricing.ts), ou null sans abonnement. */
  offre: string | null;
  /** Page ouverte après la connexion en un clic. */
  arrivee: '/compte' | '/admin';
  /** Données d'inscription (mêmes champs que le formulaire du site). */
  profil: { first_name: string; last_name: string; company_name: string | null; company_type: string; phone: string };
}

const email = (nom: string): string => `${nom}@${DEMO_EMAIL_DOMAIN}`;

export const DEMO_COMPTES: DemoCompte[] = [
  {
    cle: 'artisan',
    email: email('artisan'),
    titre: 'Artisan',
    detail: 'Offre Entrepreneur. Plusieurs dossiers en cours.',
    offre: 'entrepreneur',
    arrivee: '/compte',
    profil: { first_name: 'Lucas', last_name: 'Bernard', company_name: 'Bernard Rénovation (fictif)', company_type: 'artisan', phone: '+33 1 99 00 00 01' },
  },
  {
    cle: 'pme',
    email: email('pme'),
    titre: 'PME',
    detail: 'Offre Business PME 20. Un collaborateur invité.',
    offre: 'business-pme-20',
    arrivee: '/compte',
    profil: { first_name: 'Claire', last_name: 'Moreau', company_name: 'Atelier Moreau SAS (fictif)', company_type: 'pme', phone: '+33 1 99 00 00 02' },
  },
  {
    cle: 'avocat',
    email: email('cabinet'),
    titre: 'Cabinet d’avocat',
    detail: 'Offre Pro. Dossiers sans plafond.',
    offre: 'business-pme-pro',
    arrivee: '/compte',
    profil: { first_name: 'Élise', last_name: 'Garnier', company_name: 'Cabinet Garnier (fictif)', company_type: 'profession-liberale', phone: '+33 1 99 00 00 03' },
  },
  {
    cle: 'collaborateur',
    email: email('collaborateur'),
    titre: 'Collaborateur',
    detail: 'Membre du compte PME. Voit les dossiers partagés.',
    offre: null,
    arrivee: '/compte',
    profil: { first_name: 'Hugo', last_name: 'Petit', company_name: null, company_type: 'autre', phone: '+33 1 99 00 00 04' },
  },
  {
    cle: 'sans-abonnement',
    email: email('sans-abonnement'),
    titre: 'Compte sans abonnement',
    detail: 'Pour voir ce qui est proposé sans offre active.',
    offre: null,
    arrivee: '/compte',
    profil: { first_name: 'Nadia', last_name: 'Roux', company_name: null, company_type: 'entreprise-individuelle', phone: '+33 1 99 00 00 05' },
  },
  {
    cle: 'nouveau',
    email: email('nouveau'),
    titre: 'Nouveau client',
    detail: 'Offre Essentiel. Compte vide, pour tout créer de zéro.',
    offre: 'essentiel',
    arrivee: '/compte',
    profil: { first_name: 'Thomas', last_name: 'Lefèvre', company_name: 'Lefèvre Conseil (fictif)', company_type: 'entreprise-individuelle', phone: '+33 1 99 00 00 06' },
  },
  {
    cle: 'admin',
    email: email('administrateur'),
    titre: 'Administrateur de démonstration',
    detail: 'Console d’administration, sur les seules données fictives.',
    offre: null,
    arrivee: '/admin',
    profil: { first_name: 'Admin', last_name: 'Démonstration', company_name: null, company_type: 'autre', phone: '+33 1 99 00 00 07' },
  },
];
