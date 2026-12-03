/**
 * Computation déterministe des délais — jamais confiée au modèle.
 *
 * Procédure civile : articles 640 à 642 et 643-644 du code de procédure civile (texte lu sur Légifrance le 02/12/2026,
 * chapitre « La computation des délais », LEGISCTA000006135898) ; jours fériés : code du travail L3133-1
 * (Alsace-Moselle : L3134-13, vendredi saint et 26 décembre).
 * - 641 : le jour de l'acte qui fait courir un délai en jours ne compte pas ; un délai en mois ou années expire le jour
 *   du dernier mois portant le même quantième, à défaut le dernier jour du mois ; mois puis jours.
 * - 642 : expiration le dernier jour à vingt-quatre heures ; samedi, dimanche, jour férié ou chômé → premier jour ouvrable.
 * - 643 / 644 : allongements de distance (comparution, appel, opposition, tierce opposition, révision, cassation) :
 *   signalés, jamais ajoutés (le siège de la juridiction n'est pas connu).
 *
 * Ces règles ne valent QUE pour les délais de procédure civile. Délais contractuels et administratifs : simple addition
 * calendaire, sans report ni allongement, et toujours « à confirmer ».
 * Non implémentés : juridictions d'outre-mer (644), cas particuliers de 643 (tierce opposition, notification faite en
 * France), jours fériés locaux d'outre-mer ; l'Alsace-Moselle n'est appliquée que si elle est indiquée. La durée et le point
 * de départ viennent de l'analyse : un résultat n'est jamais une validation juridique (echeances.ts le marque « à confirmer »).
 */

export type Regime = 'procedure_civile' | 'contractuel' | 'administratif' | 'autre';
export type Unite = 'jour' | 'mois' | 'an';
export type Residence = 'metropole' | 'outre_mer' | 'etranger';
export type ActeDistance = 'comparution' | 'appel' | 'opposition' | 'tierce_opposition' | 'revision' | 'cassation';

export interface Computation {
  start_date: string; // AAAA-MM-JJ : acte, événement, décision ou notification qui fait courir le délai (CPC 640)
  amount: number;
  unit: Unite;
  regime: Regime;
  /** Acte concerné par les allongements de distance (643) ; null si aucun ou inconnu. */
  acte?: ActeDistance | null;
  /** Résidence de la partie, pour 643 (juridiction de métropole) ; null si inconnue. */
  residence?: Residence | null;
  alsace_moselle?: boolean | null;
}

export interface ComputedDate {
  date: string | null;
  certain: boolean; // false = « à confirmer »
  steps: string[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
/** Date du calendrier réelle au format AAAA-MM-JJ (« 2026-02-30 » refusée). */
export const isRealDay = (s: string) => ISO.test(s) && iso(utc(s)) === s;
const daysInMonth =(y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

/** Même quantième n mois plus tard, sinon dernier jour du mois (CPC 641 al. 2). */
export function addMonths(d: Date, n: number): Date {
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + n;
  const y = Math.floor(total / 12), m0 = total % 12;
  return new Date(Date.UTC(y, m0, Math.min(d.getUTCDate(), daysInMonth(y, m0))));
}

/** Dimanche de Pâques, comput grégorien (Meeus/Jones/Butcher). */
export function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const t = h + l - 7 * m + 114;
  return new Date(Date.UTC(y, Math.floor(t / 31) - 1, (t % 31) + 1));
}

/** Jours fériés légaux (L3133-1), plus vendredi saint et 26 décembre en Alsace-Moselle (L3134-13 ; vendredi saint selon les communes, à vérifier). */
export function holidays(y: number, alsaceMoselle = false): Set<string> {
  const e = easter(y);
  const set = new Set([`${y}-01-01`, `${y}-05-01`, `${y}-05-08`, `${y}-07-14`, `${y}-08-15`, `${y}-11-01`, `${y}-11-11`, `${y}-12-25`,
    iso(addDays(e, 1)), iso(addDays(e, 39)), iso(addDays(e, 50))]);
  if (alsaceMoselle) { set.add(iso(addDays(e, -2))); set.add(`${y}-12-26`); }
  return set;
}

const isNonWorking = (d: Date, am: boolean) => d.getUTCDay() === 0 || d.getUTCDay() === 6 || holidays(d.getUTCFullYear(), am).has(iso(d));

/** Allongement de distance possible (CPC 643, juridiction de métropole) : +1 mois outre-mer, +2 mois étranger — signalé seulement. */
const distanceMonths = (c: Computation) => (c.acte && c.residence === 'outre_mer' ? 1 : c.acte && c.residence === 'etranger' ? 2 : 0);

/** Date d'expiration d'un délai, avec le détail du calcul ; jamais une date sans données de départ valides. */
export function computeDeadline(c: Computation): ComputedDate {
  const steps: string[] = [];
  // Aller-retour exigé : le moteur JS reporte un « 30 février » au 2 mars au lieu de le refuser.
  if (!isRealDay(c.start_date) || !Number.isInteger(c.amount) || c.amount <= 0 || c.amount > 3650) {
    return { date: null, certain: false, steps: ['Données de calcul incomplètes : date de départ ou durée manquante.'] };
  }
  const start = utc(c.start_date);
  const unitLabel = c.unit === 'jour' ? 'jour(s)' : c.unit === 'mois' ? 'mois' : 'an(s)';
  if (c.regime !== 'procedure_civile') {
    const end = c.unit === 'jour' ? addDays(start, c.amount) : addMonths(start, c.amount * (c.unit === 'an' ? 12 : 1));
    steps.push(`${c.amount} ${unitLabel} à compter du ${c.start_date} : ${iso(end)} (addition calendaire).`);
    steps.push(c.regime === 'contractuel'
      ? 'Délai contractuel : les règles de procédure civile (CPC 640 à 642) ne s’appliquent pas de plein droit ; vérifier les stipulations du contrat (report d’un samedi, dimanche ou jour férié non appliqué).'
      : 'Délai administratif ou autre : règle de computation propre non vérifiée ; date à confirmer.');
    return { date: iso(end), certain: false, steps };
  }
  // Allongement de distance JAMAIS ajouté : il dépend du siège de la juridiction (643 métropole, 644 outre-mer), inconnu
  // ici ; l'ajouter à tort repousserait la date. La date retenue est la plus prudente (la plus proche).
  const ext = distanceMonths(c);
  let end = c.unit === 'jour' ? addDays(start, c.amount) : addMonths(start, c.amount * (c.unit === 'an' ? 12 : 1));
  steps.push(c.unit === 'jour'
    ? `CPC 641 : ${c.amount} jour(s), le jour du ${c.start_date} ne compte pas.`
    : `CPC 641 : ${c.amount} ${unitLabel} à compter du ${c.start_date}, même quantième ou dernier jour du mois.`);
  if (ext) steps.push(`Partie résidant ${c.residence === 'etranger' ? 'à l’étranger' : 'outre-mer'} : un allongement de distance peut s’ajouter (CPC 643 ou 644 selon le siège de la juridiction, jusqu’à ${ext} mois devant une juridiction de métropole) ; non ajouté, date la plus prudente retenue.`);
  steps.push(`Terme : ${iso(end)} à 24 h (CPC 642 al. 1).`);
  const am = Boolean(c.alsace_moselle);
  if (isNonWorking(end, am)) {
    while (isNonWorking(end, am)) end = addDays(end, 1);
    steps.push(`CPC 642 al. 2 : samedi, dimanche ou jour férié, prorogé au ${iso(end)}.`);
  }
  // `certain` ne porte que sur le calcul : complet pour les données fournies. Résidence inconnue pour un acte concerné,
  // ou partie hors métropole sans acte identifié : allongements de distance non écartés.
  const certain = !ext && (c.residence === 'metropole' || (c.acte ? c.residence != null : c.residence == null));
  if (!certain && !ext) steps.push(c.acte
    ? 'Résidence de la partie inconnue : vérifier les allongements de distance (CPC 643-644).'
    : 'Partie résidant hors métropole sans acte identifié : vérifier les allongements de distance (CPC 643-644).');
  if (c.alsace_moselle == null) steps.push('Calendrier national appliqué (Alsace-Moselle : vendredi saint et 26 décembre en plus).');
  return { date: iso(end), certain, steps };
}
