// Création d'un dossier sans questions : nom proposé, catégorie devinée, dossier proche,
// doublons du lot. Fonctions pures, sans réseau ni appel payant : seuls les NOMS de fichiers
// sont utilisés (jamais leur contenu). Testées dans tests/dossier-auto.test.ts.
import { CATEGORIES, PROFILS, type Category, type Profil } from '../../packages/core/src/dossiers';
import { normalizeLabel } from '../../packages/core/src/documents';

/** Clé additive de `dossiers.answers` : le nom a été proposé, il peut être affiné après l'analyse. */
export const CLE_TITRE_PROVISOIRE = 'titre_provisoire';
/** Valeur écrite (texte : toutes les valeurs de `answers` sont lues comme des chaînes). */
export const TITRE_PROVISOIRE_OUI = 'oui';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const LONGUEUR_MAX = 80;

/** « 29 novembre 2026 », « 1er décembre 2026 ». */
export function dateLongue(d: Date): string {
  return `${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`;
}

/* ── Nom proposé ─────────────────────────────────────────────────────────── */

// Mots sans valeur dans un nom de fichier (appareil photo, scanner, copies).
const BRUIT = new Set([
  'img', 'image', 'images', 'photo', 'photos', 'scan', 'scans', 'scanner', 'scanne', 'document', 'documents',
  'doc', 'docs', 'fichier', 'file', 'numerisation', 'capture', 'screenshot', 'whatsapp', 'pxl', 'dsc', 'dscn',
  'untitled', 'nouveau', 'nouvelle', 'new', 'copie', 'copy', 'final', 'finale', 'version', 'pdf', 'jpg', 'jpeg',
  'png', 'signed', 'signe', 'tmp',
]);
const LIAISON = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'a', 'au', 'aux', 'en', 'pour', 'd', 'l']);
const INTRO_NUMERO = new Set(['n', 'no', 'num', 'numero', 'ref', 'reference']);
// Type de document reconnu → [singulier, pluriel].
const TYPES: Record<string, [string, string]> = {
  facture: ['Facture', 'Factures'], fact: ['Facture', 'Factures'], invoice: ['Facture', 'Factures'],
  devis: ['Devis', 'Devis'], contrat: ['Contrat', 'Contrats'], avenant: ['Avenant', 'Avenants'],
  commande: ['Commande', 'Commandes'], avoir: ['Avoir', 'Avoirs'], courrier: ['Courrier', 'Courriers'],
  lettre: ['Courrier', 'Courriers'], relance: ['Relance', 'Relances'], releve: ['Relevé', 'Relevés'],
  bulletin: ['Bulletin', 'Bulletins'], attestation: ['Attestation', 'Attestations'],
  quittance: ['Quittance', 'Quittances'], bail: ['Bail', 'Baux'],
};

const sansPluriel = (n: string) => (n.length > 3 && n.endsWith('s') && !TYPES[n] ? n.slice(0, -1) : n);
const typeDe = (norme: string) => TYPES[norme] ?? TYPES[sansPluriel(norme)];
// Numéro de pièce : « F-2026-018 », « FA0123 », « 2026-018 » (lettres courtes et/ou tirets autour de chiffres).
const estReference = (m: string) => /^[a-z]{0,4}-?\d+(?:-\d+)*$/i.test(m) && /[a-z-]/i.test(m);
const estNombre = (m: string) => /^\d+$/.test(m);
const estAnnee = (m: string) => /^(19|20)\d{2}$/.test(m);

type Mot = { texte: string; norme: string };

/** Mots utiles d'un nom de fichier, dans l'ordre, prêts à afficher. */
function motsUtiles(nom: string): Mot[] {
  const brut = nom
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[°º]/g, ' ')
    .split(/[\s_.,;()[\]{}+#@&=~]+/)
    .flatMap((m) => (estReference(m) ? [m] : m.split('-')))
    .filter(Boolean);
  const mots: Mot[] = [];
  let apresType = false; // un type vient d'être lu (éventuellement suivi de « n° »)
  for (const m of brut) {
    const norme = normalizeLabel(m);
    if (apresType && INTRO_NUMERO.has(norme)) continue; // « facture n° 12 » : le numéro suit
    const type = typeDe(norme);
    if (estReference(m)) {
      // « IMG1234 », « scan0001 », « v2 » : numérotation d'appareil ou de version, pas une référence.
      const prefixe = norme.replace(/[^a-z]/g, '');
      if (!BRUIT.has(prefixe) && prefixe !== 'v') mots.push({ texte: m.toUpperCase(), norme });
    } else if (estNombre(m)) {
      if (apresType && m.length >= 2) mots.push({ texte: `n° ${m}`, norme });
      else if (estAnnee(m)) mots.push({ texte: m, norme });
    } else if (LIAISON.has(norme) || (norme.length > 1 && !BRUIT.has(norme))) {
      // « fact » → « Facture » ; « FACTURE » → « Facture » ; les sigles courts (EDF, TVA) restent tels quels.
      const abrege = norme === 'fact' || norme === 'invoice';
      const texte = abrege && type ? type[0] : m.length > 4 && m === m.toUpperCase() ? m[0] + m.slice(1).toLowerCase() : m;
      mots.push({ texte, norme });
    }
    apresType = Boolean(type);
  }
  // Un mot de liaison n'a de sens qu'entre deux mots.
  while (mots.length && LIAISON.has(mots[0].norme)) mots.shift();
  while (mots.length && LIAISON.has(mots[mots.length - 1].norme)) mots.pop();
  return mots;
}

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
function borner(t: string): string {
  if (t.length <= LONGUEUR_MAX) return t;
  const coupe = t.slice(0, LONGUEUR_MAX);
  return coupe.slice(0, Math.max(coupe.lastIndexOf(' '), 20)).trim();
}

/**
 * Nom compréhensible d'après les noms de fichiers ; repli « Dossier du 29 novembre 2026 ».
 * ponytail: règles simples sur les noms (aucune lecture du contenu) ; le nom est marqué
 * provisoire pour être affiné après l'analyse.
 */
export function proposerNomDossier(noms: string[], date: Date): string {
  const repli = `Dossier du ${dateLongue(date)}`;
  const parFichier = noms.map(motsUtiles).filter((m) => m.length);
  if (!parFichier.length) return repli;

  if (parFichier.length === 1) {
    const mots = parFichier[0];
    const pleins = mots.filter((m) => !LIAISON.has(m.norme));
    if (!pleins.some((m) => /[a-z]{3}/.test(m.norme))) return repli;
    const type = typeDe(pleins[0].norme);
    if (pleins.length === 1 && type) return `${type[0]} du ${dateLongue(date)}`;
    return borner(majuscule(mots.map((m) => m.texte).join(' ')));
  }

  const seuil = Math.max(2, Math.ceil(parFichier.length * 0.6));
  const frequence = new Map<string, { texte: string; n: number }>();
  const types = new Map<string, number>();
  for (const mots of parFichier) {
    const vus = new Set<string>();
    const typesVus = new Set<string>();
    for (const m of mots) {
      const type = typeDe(m.norme);
      if (type) typesVus.add(type[1]);
      else if (!LIAISON.has(m.norme) && !estReference(m.norme) && !/^n° /.test(m.texte) && !estAnnee(m.norme) && m.norme.length >= 3) {
        const cle = sansPluriel(m.norme);
        if (!vus.has(cle)) frequence.set(cle, { texte: frequence.get(cle)?.texte ?? m.texte, n: (frequence.get(cle)?.n ?? 0) + 1 });
        vus.add(cle);
      }
    }
    for (const t of typesVus) types.set(t, (types.get(t) ?? 0) + 1);
  }
  const communs = [...frequence.values()].filter((f) => f.n >= seuil).slice(0, 3).map((f) => f.texte);
  const dominant = [...types.entries()].sort((a, b) => b[1] - a[1]).find(([, n]) => n >= seuil)?.[0];
  if (communs.length) return borner(majuscule(`${dominant ?? 'Dossier'} ${communs.join(' ')}`));
  return dominant ? `${dominant} du ${dateLongue(date)}` : repli;
}

/* ── Catégorie devinée ───────────────────────────────────────────────────── */

// Ordre = priorité en cas d'égalité (le plus précis d'abord). Motifs testés sur le nom sans accents.
const INDICES: [Category, RegExp[]][] = [
  ['impaye-precontentieux', [/impaye/, /mise[-_ ]?en[-_ ]?demeure/, /relance/, /recouvrement/, /injonction/, /litige/, /contentieux/, /huissier/, /commissaire[-_ ]de[-_ ]justice/, /assignation/]],
  ['rh', [/contrat[-_ ]de[-_ ]travail/, /bulletin/, /fiche[-_ ]de[-_ ]paie/, /\bpaie\b/, /salarie/, /conge/, /licenciement/, /rupture[-_ ]conventionnelle/, /\bcd[id]\b/, /dpae/, /embauche/, /solde[-_ ]de[-_ ]tout[-_ ]compte/, /arret[-_ ]maladie/]],
  ['facture-paiement', [/facture/, /fact[-_ ]?\d/, /invoice/, /\bavoir\b/, /acompte/, /paiement/, /reglement/, /virement/, /echeancier/, /\brib\b/]],
  ['comptable', [/bilan/, /\btva\b/, /compta/, /grand[-_ ]livre/, /\bfec\b/, /liasse/, /releve/, /note[-_ ]?de[-_ ]?frais/, /justificatif/, /balance/]],
  ['administratif', [/urssaf/, /impot/, /\bcfe\b/, /kbis/, /declaration/, /attestation/, /prefecture/, /controle/, /subvention/, /\bcaf\b/, /\bcpam\b/, /assurance/, /certificat/]],
  ['dossier-client', [/devis/, /contrat/, /commande/, /proposition/, /cahier[-_ ]des[-_ ]charges/, /\bcgv\b/, /prestation/, /chantier/, /client/]],
];

/**
 * Catégorie la plus probable parmi les typologies existantes ; repli « autre » (typologie générale).
 * Chaque fichier compte une fois par catégorie. À égalité : pour un profil « autre »
 * (association, particulier) l'administratif passe d'abord, sinon l'ordre de INDICES.
 */
export function devinerCategorie(noms: string[], profil?: string | null): Category {
  const lus = noms.map((n) => normalizeLabel(n).replace(/[_\s]+/g, ' '));
  const scores = INDICES.map(([id, motifs]) => ({ id, n: lus.filter((n) => motifs.some((m) => m.test(n))).length }));
  const max = Math.max(0, ...scores.map((s) => s.n));
  if (!max) return 'autre';
  const exAequo = scores.filter((s) => s.n === max).map((s) => s.id);
  return profil === 'autre' && exAequo.includes('administratif') ? 'administratif' : exAequo[0];
}

/* ── Profil et anciens paramètres d'URL ──────────────────────────────────── */

const PROFIL_DU_COMPTE: Record<string, Profil> = {
  artisan: 'artisan',
  pme: 'entreprise-pme',
  'entreprise-individuelle': 'entreprise-pme',
  'profession-liberale': 'profession-liberale',
  particulier: 'autre',
  autre: 'autre',
};

/** Profil du dossier d'après le « Vous êtes » de l'inscription : jamais redemandé. */
export function profilDepuisCompte(companyType: string | null | undefined): Profil | undefined {
  return companyType ? PROFIL_DU_COMPTE[companyType] : undefined;
}

/** Anciennes adresses « ?profil=…&type=… » : pré-sélection silencieuse, valeurs inconnues ignorées. */
export function preselectionUrl(params: URLSearchParams): { profil?: Profil; typology?: Category } {
  const profil = PROFILS.find((p) => p.id === params.get('profil'))?.id;
  const type = params.get('type') ?? params.get('typologie') ?? params.get('categorie');
  const typology = CATEGORIES.find((c) => c.id === type)?.id;
  return { ...(profil ? { profil } : {}), ...(typology ? { typology } : {}) };
}

/* ── Dossier au nom très proche ──────────────────────────────────────────── */

export type DossierExistant = { id: string; title: string | null; status?: string | null; deleted_at?: string | null };

const motsDuTitre = (t: string) => normalizeLabel(t).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map(sansPluriel);

/**
 * Premier dossier ACTIF (ni supprimé ni archivé) au nom identique ou presque (mêmes mots à 75 %,
 * deux mots communs au moins). Sert à PROPOSER « Ajouter à ce dossier » : jamais de fusion d'office.
 */
export function dossierProche<T extends DossierExistant>(titre: string, dossiers: T[]): T | null {
  const a = motsDuTitre(titre);
  if (a.join('').length < 3) return null;
  const mots = new Set(a);
  for (const d of dossiers) {
    if (d.deleted_at || d.status === 'archive' || !d.title) continue;
    const b = motsDuTitre(d.title);
    if (a.join(' ') === b.join(' ')) return d;
    const autres = new Set(b);
    const communs = [...mots].filter((m) => autres.has(m)).length;
    if (communs >= 2 && communs / new Set([...mots, ...autres]).size >= 0.75) return d;
  }
  return null;
}

/* ── Lot de fichiers ─────────────────────────────────────────────────────── */

/** Pour chaque fichier : vrai s'il répète un fichier précédent du lot (même nom, même taille). */
export function doublonsDuLot(fichiers: { name: string; size: number }[]): boolean[] {
  const vus = new Set<string>();
  return fichiers.map((f) => {
    const cle = `${f.name.trim().toLowerCase()}|${f.size}`;
    const doublon = vus.has(cle);
    vus.add(cle);
    return doublon;
  });
}

/** Nom d'une photo prise depuis le téléphone (l'appareil les nomme toutes « image.jpg »). */
export function nomDePhoto(nomOrigine: string, date: Date, rang: number): string {
  const ext = /\.([a-z0-9]{2,5})$/i.exec(nomOrigine)?.[1].toLowerCase() ?? 'jpg';
  const deux = (n: number) => String(n).padStart(2, '0');
  return `photo-${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}-${deux(date.getHours())}h${deux(date.getMinutes())}-${rang}.${ext}`;
}

/* ── Réponses enregistrées ───────────────────────────────────────────────── */

/** `dossiers.answers` : réponses non vides, profil, et marque « nom provisoire » si rien n'a été saisi. */
export function reponsesDuDossier(reponses: Record<string, string>, profil: string | undefined, titreSaisi: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(reponses)) {
    if (k !== CLE_TITRE_PROVISOIRE && (v ?? '').trim()) out[k] = v.trim();
  }
  if (profil) out.profil = profil;
  if (!titreSaisi) out[CLE_TITRE_PROVISOIRE] = TITRE_PROVISOIRE_OUI;
  return out;
}
