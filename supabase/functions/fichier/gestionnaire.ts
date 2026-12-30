// Gestionnaire HTTP de la fonction « fichier » : GET ?document=<uuid>&usage=original|page[&page=<n>].
// Aucune décision ici : la base décide à CHAQUE lecture (piece_ouvrir), avec le jeton de la personne, et écrit
// au journal. Le stockage n'est touché qu'après un accord ; le droit est revérifié juste avant l'envoi.
// Tout refus est neutre (un code) ; aucun nom de fichier, identifiant ni contenu dans les journaux techniques.
import { type PageRendue, Refus, rendrePage } from './rendu.ts';

export type Usage = 'original' | 'page';

export interface Decision {
  autorise: boolean;
  role?: string;
  intervenant?: string;
}

export interface Piece {
  chemin: string;
  nom: string;
  dossier: string;
  /** Titulaire du DOSSIER : le chemin doit être dans son espace. */
  titulaire: string;
  /** Livrable en attente de relecture ou écarté (review_status) : n'existe pour personne ici. */
  masquee: boolean;
}

/** Accès réels dans acces.ts ; remplacés dans les tests et par un serveur unique sur site. */
export interface Deps {
  origines: ReadonlySet<string>;
  /** Origine renvoyée quand celle de l'appelant n'est pas admise. */
  site: string;
  /** piece_ouvrir, avec le jeton de la personne. */
  decider(jeton: string, document: string, usage: Usage, signal: AbortSignal): Promise<Decision>;
  /** Contrôle sans trace, juste avant l'envoi. */
  encoreAutorise(jeton: string, dossier: string, role: string, usage: Usage, signal: AbortSignal): Promise<boolean>;
  /** Lectures avec la clé de service : appelées seulement après un accord. */
  piece(document: string, signal: AbortSignal): Promise<Piece | null>;
  objet(chemin: string, signal: AbortSignal): Promise<Response | null>;
  rendre?: (octets: Uint8Array, nom: string, page: number, filigrane: string | null) => Promise<PageRendue>;
  maintenant?: () => Date;
  delaiMs?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES = new Set(['titulaire', 'membre', 'support']);
const DELAI_MS = 25_000;
/** Même plafond que la lecture du moteur (_shared/engine/reading.ts) ; l'original, transmis en flux, n'en a pas. */
export const OCTETS_MAX = 30 * 1024 * 1024;
const FILE_MAX = 8;

/* ── En-têtes ───────────────────────────────────────────────────────────── */

function entetes(req: Request, deps: Deps): Record<string, string> {
  const origine = req.headers.get('origin');
  return {
    'Access-Control-Allow-Origin': origine && deps.origines.has(origine) ? origine : deps.site,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Expose-Headers': 'X-Pages, Content-Disposition',
    Vary: 'Origin',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Referrer-Policy': 'no-referrer',
  };
}

// Liste fermée : HTML, SVG, XML ou inconnu partent en octets bruts, jamais interprétables par un navigateur.
const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
};

const extension = (s: string) => /\.([a-z0-9]{2,5})$/i.exec(s)?.[1].toLowerCase() ?? '';

/** Nom de téléchargement sans caractère de contrôle, de direction, de chemin ni de guillemet. */
export function nomSur(nom: string, chemin: string): string {
  const propre = nom
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/gu, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  const ext = extension(propre) || extension(chemin);
  const base = [...(extension(propre) ? propre.slice(0, -ext.length - 1) : propre)].slice(0, 120).join('') || 'document';
  return ext ? `${base}.${ext}` : base;
}

/** RFC 6266 et RFC 5987 : repli ASCII, puis nom complet encodé. */
export function dispositionPiece(nom: string): string {
  const ascii = nom.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\x20-\x7e]|[%;\\"]/g, '_');
  const complet = encodeURIComponent(nom).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${complet}`;
}

/* ── Requête ────────────────────────────────────────────────────────────── */

function lireParametres(req: Request): { document: string; usage: Usage; page: number } {
  const q = new URL(req.url).searchParams;
  const document = q.get('document') ?? '';
  const usage = q.get('usage');
  const page = q.get('page') ?? '1';
  if (!UUID.test(document) || (usage !== 'original' && usage !== 'page') || !/^[1-9]\d{0,4}$/.test(page)) throw new Refus(400, 'bad_request');
  return { document: document.toLowerCase(), usage, page: Number(page) };
}

/** Le chemin lu avec la clé de service reste dans l'espace du titulaire du dossier autorisé. */
export function cheminAdmis(chemin: string, titulaire: string): boolean {
  const s = chemin.split('/');
  return s.length >= 2 && s[0] === titulaire && !s.some((x) => x === '' || x === '.' || x === '..');
}

async function lireBorne(r: Response): Promise<Uint8Array> {
  if (Number(r.headers.get('content-length') ?? 0) > OCTETS_MAX) {
    await r.body?.cancel().catch(() => {});
    throw new Refus(413, 'trop_volumineux');
  }
  const morceaux: Uint8Array[] = [];
  let total = 0;
  for await (const m of (r.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    total += m.byteLength;
    if (total > OCTETS_MAX) throw new Refus(413, 'trop_volumineux');
    morceaux.push(m);
  }
  const tout = new Uint8Array(total);
  let i = 0;
  for (const m of morceaux) {
    tout.set(m, i);
    i += m.byteLength;
  }
  return tout;
}

// Un seul rendu à la fois par instance : la mémoire reste bornée. Au-delà de FILE_MAX demandes, 503.
let file: Promise<unknown> = Promise.resolve();
let enAttente = 0;
async function chacunSonTour<T>(signal: AbortSignal, travail: () => Promise<T>): Promise<T> {
  if (enAttente >= FILE_MAX) throw new Refus(503, 'occupe');
  enAttente++;
  const tour = file.then(() => {
    signal.throwIfAborted();
    return travail();
  });
  file = tour.catch(() => {});
  try {
    return await tour;
  } finally {
    enAttente--;
  }
}

export function texteFiligrane(intervenant: string | undefined, quand: Date): string {
  const heure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(quand);
  const nom = [...(intervenant ?? '').replace(/\s+/g, ' ').trim()].slice(0, 60).join('') || 'Support ClairDossier';
  return `Assistance — ${nom} — ${heure}`;
}

async function servir(req: Request, deps: Deps, tete: Record<string, string>, signal: AbortSignal): Promise<Response> {
  const jeton = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!jeton) throw new Refus(401, 'unauthorized');
  const { document, usage, page } = lireParametres(req);

  const d = await deps.decider(jeton, document, usage, signal);
  const role = d.role ?? '';
  // Le refus de l'original au support est décidé en base ; répété ici pour ne dépendre d'aucune régression.
  if (d.autorise !== true || !ROLES.has(role) || (role === 'support' && usage !== 'page')) throw new Refus(403, 'acces_refuse');

  const x = await deps.piece(document, signal);
  if (!x || x.masquee) throw new Refus(403, 'acces_refuse');
  if (!cheminAdmis(x.chemin, x.titulaire)) throw new Refus(404, 'fichier_absent');
  const lire = async () => {
    const r = await deps.objet(x.chemin, signal);
    if (!r) throw new Refus(404, 'fichier_absent');
    return r;
  };
  // Droit retiré pendant la lecture ou le rendu : rien ne part.
  const confirmer = async () => {
    if (role !== 'titulaire' && !(await deps.encoreAutorise(jeton, x.dossier, role, usage, signal))) throw new Refus(403, 'acces_refuse');
  };
  const nom = nomSur(x.nom, x.chemin);

  if (usage === 'original') {
    const r = await lire();
    try {
      await confirmer();
    } catch (e) {
      await r.body?.cancel().catch(() => {});
      throw e;
    }
    const taille = r.headers.get('content-length');
    return new Response(r.body, {
      headers: { ...tete, 'Content-Type': TYPES[extension(nom)] ?? 'application/octet-stream', 'Content-Disposition': dispositionPiece(nom), ...(taille ? { 'Content-Length': taille } : {}) },
    });
  }

  // ponytail: la pièce est relue à chaque page ; ajouter un cache borné si les gros PDF deviennent lents.
  const image = await chacunSonTour(signal, async () => {
    const octets = await lireBorne(await lire());
    const filigrane = role === 'support' ? texteFiligrane(d.intervenant, (deps.maintenant ?? (() => new Date()))()) : null;
    // ponytail: le WebAssembly occupe le fil d'exécution ; sur site, passer un `rendre` dans un Worker pour l'interrompre.
    return (deps.rendre ?? rendrePage)(octets, nom, page, filigrane);
  });
  await confirmer();
  return new Response(image.png as BodyInit, {
    headers: { ...tete, 'Content-Type': 'image/png', 'Content-Disposition': 'inline', 'X-Pages': String(image.pages) },
  });
}

/** Gestionnaire unique, monté par index.ts (Edge) ou par un serveur sur site. */
export async function gerer(req: Request, deps: Deps): Promise<Response> {
  const tete = entetes(req, deps);
  const refuser = (statut: number, code: string, pages?: number) =>
    new Response(JSON.stringify({ error: code }), { status: statut, headers: { ...tete, 'Content-Type': 'application/json', ...(pages ? { 'X-Pages': String(pages) } : {}) } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: tete });
  if (req.method !== 'GET') return refuser(405, 'method_not_allowed');

  const horloge = new AbortController();
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const expiration = new Promise<never>((_, rejeter) => {
    minuteur = setTimeout(() => {
      rejeter(new Refus(504, 'delai_depasse'));
      horloge.abort();
    }, deps.delaiMs ?? DELAI_MS);
  });
  try {
    return await Promise.race([servir(req, deps, tete, horloge.signal), expiration]);
  } catch (e) {
    if (e instanceof Refus) return refuser(e.statut, e.code, e.pages);
    // Trace impossible, base ou stockage injoignable : aucun accès, et rien d'autre qu'un code au journal technique.
    console.error('[fichier] indisponible');
    return refuser(503, 'indisponible');
  } finally {
    // Le flux d'un original déjà ouvert continue : le délai ne porte que sur la préparation de la réponse.
    clearTimeout(minuteur);
  }
}
