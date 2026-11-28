// Dépôt reprenable des gros fichiers (protocole TUS 1.0.0 de Supabase Storage,
// point d'accès « /storage/v1/upload/resumable »), écrit avec fetch : aucune dépendance.
// Création (POST) → envoi par morceaux de 6 Mo (PATCH) → après une coupure, le serveur
// dit où il en est (HEAD, en-tête Upload-Offset) et l'envoi repart de là.
// Fonctions pures testées dans tests/depot-reprenable.test.ts.

/** Taille de morceau imposée par Supabase Storage (ne pas changer). */
export const MORCEAU_OCTETS = 6 * 1024 * 1024;
/** Au-delà de cette taille, le dépôt passe par le protocole reprenable. */
export const SEUIL_REPRENABLE_OCTETS = MORCEAU_OCTETS;
/** Attentes avant chaque reprise après une coupure (3 tentatives espacées). */
export const REPRISES_MS = [2000, 5000, 10000];

const TUS = '1.0.0';

export const estReprenable = (taille: number): boolean => taille > SEUIL_REPRENABLE_OCTETS;

/** Morceau à envoyer à partir de `offset`, ou null si tout est envoyé. */
export function morceauSuivant(offset: number, taille: number, morceau = MORCEAU_OCTETS): { debut: number; fin: number } | null {
  if (offset >= taille) return null;
  return { debut: offset, fin: Math.min(offset + morceau, taille) };
}

/** Tous les morceaux d'un fichier, dans l'ordre (fin exclue). */
export function decouper(taille: number, morceau = MORCEAU_OCTETS): { debut: number; fin: number }[] {
  const out: { debut: number; fin: number }[] = [];
  for (let m = morceauSuivant(0, taille, morceau); m; m = morceauSuivant(m.fin, taille, morceau)) out.push(m);
  return out;
}

/**
 * Point de reprise d'après l'en-tête Upload-Offset rendu par le serveur.
 * null si la valeur est absente ou incohérente (négative, non entière, au-delà du fichier) :
 * on ne reprend jamais sur une position devinée.
 */
export function offsetDeReprise(entete: string | null | undefined, taille: number): number | null {
  if (entete == null || !/^\d+$/.test(entete.trim())) return null;
  const n = Number(entete.trim());
  return Number.isSafeInteger(n) && n <= taille ? n : null;
}

/** Progression réelle d'un fichier, en pourcentage entier (100 seulement quand tout est envoyé). */
export function progression(offset: number, taille: number): number {
  if (taille <= 0) return 100;
  if (offset >= taille) return 100;
  return Math.max(0, Math.min(99, Math.floor((offset / taille) * 100)));
}

/** « rapport.pdf 42 % · photos.zip 80 % » : gros fichiers en cours d'envoi (rien si aucun). */
export function libelleAvancement(avancement: Record<string, number>): string | null {
  const enCours = Object.entries(avancement).filter(([, p]) => p < 100);
  return enCours.length ? enCours.map(([nom, p]) => `« ${nom} » ${p} %`).join(' · ') : null;
}

const base64 = (texte: string): string => {
  const octets = new TextEncoder().encode(texte);
  let binaire = '';
  for (const o of octets) binaire += String.fromCharCode(o);
  return btoa(binaire);
};

/** En-tête Upload-Metadata : « clé valeurBase64 », séparées par des virgules (norme TUS). */
export function metadonnees(champs: Record<string, string | undefined>): string {
  return Object.entries(champs)
    .filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '')
    .map(([cle, valeur]) => `${cle} ${base64(valeur)}`)
    .join(',');
}

/**
 * Adresse d'envoi rendue à la création (en-tête Location), ramenée sur l'origine du point
 * d'accès : la politique de sécurité du contenu n'autorise que cette origine, et le jeton
 * de l'utilisateur n'est jamais envoyé ailleurs.
 */
export function adresseEnvoi(location: string | null | undefined, pointAcces: string): string | null {
  if (!location) return null;
  try {
    const u = new URL(location, pointAcces);
    const origine = new URL(pointAcces).origin;
    return `${origine}${u.pathname}${u.search}`;
  } catch {
    return null;
  }
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface DepotReprenable {
  /** URL complète du point d'accès « …/storage/v1/upload/resumable ». */
  pointAcces: string;
  bucket: string;
  chemin: string;
  fichier: Blob;
  typeContenu?: string;
  /** Clé publique (anon) du projet. */
  cle: string;
  /** Jeton de session de l'utilisateur, relu avant chaque requête (il peut être renouvelé entre deux morceaux). */
  jeton: () => Promise<string>;
  /** Appelé à chaque avancée réelle confirmée par le serveur. */
  onProgress?: (pourcent: number) => void;
  fetch?: Fetch;
  attendre?: (ms: number) => Promise<void>;
  reprisesMs?: number[];
  morceau?: number;
}

/** Erreur de dépôt portant le statut HTTP : un 4xx est un refus définitif, le reste est réessayable. */
function erreur(message: string, status?: number): Error {
  return Object.assign(new Error(message), status ? { status } : {});
}

const refusDefinitif = (status: number): boolean => status >= 400 && status < 500 && status !== 409 && status !== 423 && status !== 429;

/**
 * Dépose `fichier` par morceaux. Après une coupure réseau ou une erreur serveur, attend,
 * demande au serveur où il en est et reprend à cet endroit — au plus `reprisesMs.length`
 * reprises d'affilée (le compteur repart à zéro dès qu'un morceau passe).
 * Un refus explicite (droits, taille, fichier déjà présent) est remonté tout de suite.
 */
export async function deposerReprenable(d: DepotReprenable): Promise<void> {
  const appel = d.fetch ?? ((url, init) => fetch(url, init));
  const attendre = d.attendre ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const reprises = d.reprisesMs ?? REPRISES_MS;
  const taille = d.fichier.size;
  const entetes = async (): Promise<Record<string, string>> => ({
    authorization: `Bearer ${await d.jeton()}`,
    apikey: d.cle,
    'Tus-Resumable': TUS,
  });

  let echecs = 0;
  /** Exécute une requête ; après un échec réessayable, attend puis rend null (l'appelant resynchronise). */
  async function tenter(requete: () => Promise<Response>): Promise<Response | null> {
    let cause: Error;
    try {
      const r = await requete();
      if (r.ok) return r;
      cause = erreur(`dépôt refusé (${r.status})`, r.status);
      if (refusDefinitif(r.status)) throw cause;
    } catch (e) {
      if (typeof (e as { status?: number }).status === 'number' && refusDefinitif((e as { status: number }).status)) throw e;
      cause = e instanceof Error ? e : erreur('connexion interrompue');
    }
    if (echecs >= reprises.length) throw cause;
    await attendre(reprises[echecs++]);
    return null;
  }

  // 1. Création : le serveur réserve une adresse d'envoi pour ce fichier.
  let adresse: string | null = null;
  while (!adresse) {
    const r = await tenter(async () =>
      appel(d.pointAcces, {
        method: 'POST',
        headers: {
          ...(await entetes()),
          'x-upsert': 'false',
          'Upload-Length': String(taille),
          'Upload-Metadata': metadonnees({
            bucketName: d.bucket,
            objectName: d.chemin,
            contentType: d.typeContenu,
            cacheControl: '3600',
          }),
        },
      }),
    );
    if (!r) continue;
    adresse = adresseEnvoi(r.headers.get('Location'), d.pointAcces);
    if (!adresse) throw erreur('adresse de dépôt absente de la réponse', 500);
  }
  const cible: string = adresse;

  // 2. Envoi par morceaux ; l'offset fait foi côté serveur.
  let offset = 0;
  let aResynchroniser = false;
  d.onProgress?.(progression(0, taille));
  for (;;) {
    if (aResynchroniser) {
      const tete = await tenter(async () => appel(cible, { method: 'HEAD', headers: await entetes() }));
      if (!tete) continue;
      const repris = offsetDeReprise(tete.headers.get('Upload-Offset'), taille);
      if (repris === null) throw erreur('reprise impossible : position inconnue', 500);
      offset = repris;
      aResynchroniser = false;
      d.onProgress?.(progression(offset, taille));
    }
    const m = morceauSuivant(offset, taille, d.morceau);
    if (!m) return;
    const r = await tenter(async () =>
      appel(cible, {
        method: 'PATCH',
        headers: {
          ...(await entetes()),
          'Upload-Offset': String(m.debut),
          'Content-Type': 'application/offset+octet-stream',
        },
        body: d.fichier.slice(m.debut, m.fin),
      }),
    );
    if (!r) {
      aResynchroniser = true;
      continue;
    }
    const suivant = offsetDeReprise(r.headers.get('Upload-Offset'), taille);
    // En-tête illisible (rare) : on demande au serveur plutôt que de supposer.
    if (suivant === null || suivant <= offset) {
      aResynchroniser = true;
      if (echecs >= reprises.length) throw erreur('dépôt interrompu : le serveur ne confirme pas l’avancée', 500);
      echecs++;
      continue;
    }
    offset = suivant;
    echecs = 0;
    d.onProgress?.(progression(offset, taille));
  }
}
