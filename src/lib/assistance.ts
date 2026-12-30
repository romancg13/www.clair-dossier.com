/**
 * Accès temporaires de l'assistance, côté client (migration 20261230120000).
 * Le client fixe l'intervenant, le motif, les dossiers et la durée ; l'heure est vérifiée par la base.
 */
import { appeler, siInstallee } from './organisation';

export interface AccesAssistance {
  id: string;
  intervenant_id: string;
  intervenant: string;
  motif: string;
  dossiers: string[];
  duree_minutes: number;
  /** État réel à l'instant de la lecture (l'expiration est calculée par la base). */
  statut: 'demandee' | 'accordee' | 'refusee' | 'revoquee' | 'expiree';
  demande_at: string;
  decide_at: string | null;
  expire_at: string | null;
  clos_at: string | null;
}
export type Intervenant = { intervenant_id: string; nom: string };

export const DUREES = [
  { minutes: 60, nom: '1 heure' },
  { minutes: 240, nom: '4 heures' },
  { minutes: 1440, nom: '24 heures' },
  { minutes: 2880, nom: '48 heures' },
];
export const MAX_DOSSIERS = 50;
export const MOTIF_MIN = 10;
export const MOTIF_MAX = 300;
const JOUR = 86_400_000;
const VALIDITE_DEMANDE = 7 * JOUR; // même délai que assistance_decider

export function dureeEnClair(minutes: number): string {
  const connue = DUREES.find((d) => d.minutes === minutes);
  if (connue) return connue.nom;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** Durées proposées pour une demande : jamais plus que ce qui est demandé. */
export function dureesPermises(demande: number): typeof DUREES {
  const permises = DUREES.filter((d) => d.minutes < demande);
  return [...permises, { minutes: demande, nom: dureeEnClair(demande) }];
}

export function classer(liste: AccesAssistance[], maintenant: number) {
  const enAttente = (a: AccesAssistance) => a.statut === 'demandee' && maintenant - Date.parse(a.demande_at) < VALIDITE_DEMANDE;
  return {
    demandes: liste.filter(enAttente),
    enCours: liste.filter((a) => a.statut === 'accordee'),
    historique: liste.filter((a) => a.statut !== 'accordee' && !enAttente(a)),
  };
}

export function issue(a: AccesAssistance): string {
  if (a.statut === 'refusee') return 'Demande refusée';
  if (a.statut === 'revoquee') return a.decide_at ? 'Accès révoqué' : 'Demande retirée';
  return a.decide_at ? 'Accès arrivé à son terme' : 'Demande expirée sans réponse';
}

/** Délai avant de relire la liste : juste après la prochaine heure de fin. null = rien à attendre. */
export function delaiRelecture(liste: AccesAssistance[], maintenant: number): number | null {
  const fins = liste.flatMap((a) => (a.statut === 'accordee' && a.expire_at ? [Date.parse(a.expire_at) - maintenant] : []));
  return fins.length ? Math.max(Math.min(...fins), 5000) + 1000 : null;
}

/** null = migration absente. */
export const lireAssistance = (titulaireId: string): Promise<AccesAssistance[] | null> =>
  siInstallee(appeler<AccesAssistance[]>('assistance_liste', { p_titulaire: titulaireId }));

export const lireIntervenants = (titulaireId: string): Promise<Intervenant[]> => appeler('assistance_intervenants', { p_titulaire: titulaireId });

export const accorder = (titulaireId: string, intervenantId: string, motif: string, minutes: number, dossiers: string[]): Promise<string> =>
  appeler('assistance_accorder', { p_titulaire: titulaireId, p_intervenant: intervenantId, p_motif: motif, p_minutes: minutes, p_dossiers: dossiers });

export const accepter = (accesId: string, dossiers: string[], minutes: number): Promise<void> =>
  appeler('assistance_decider', { p_acces: accesId, p_accepter: true, p_dossiers: dossiers, p_minutes: minutes });

export const refuser = (accesId: string): Promise<void> => appeler('assistance_decider', { p_acces: accesId, p_accepter: false });

export const revoquer = (accesId: string): Promise<void> => appeler('assistance_revoquer', { p_acces: accesId });
