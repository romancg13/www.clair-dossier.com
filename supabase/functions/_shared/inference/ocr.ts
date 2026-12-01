// Lecture des caractères (OCR) d'un scan ou d'une photo par la passerelle souveraine (POST /v1/ocr, Tesseract sur le
// serveur auto-hébergé) : le texte reconnu devient le texte de la pièce, puis suit la lecture souveraine habituelle.
// Pur (fetch injecté, toujours gardé) : utilisé par ai-worker et testé sous Node. Aucun octet ne part ailleurs que
// vers les moteurs configurés (MAX_INFERENCE_URL, _B) ; aucun détail de la pièce dans les motifs d'échec.
import type { PreparedPiece } from '../engine/reading.ts';
import { ErreurHoteInterdit, garderFetch, type Moteur } from './souverain.ts';

/** Texte reconnu en dessous duquel la pièce est jugée sans texte (page blanche, photo d'objet). */
export const OCR_MIN_CARACTERES = 40;
/** Caractères gardés par page reconnue (une page A4 dense ≈ 5 000) : borne contre une réponse démesurée. */
const PAGE_MAX_CARACTERES = 50_000;
export const MOTIF_OCR_VIDE = 'Pièce numérisée ou photo sans texte reconnaissable : la pièce est conservée ; une version plus nette pourra être lue.';
/** Pages d'un PDF numérisé lues au plus : MÊME valeur que `ocrPagesMax` de la passerelle (scripts/max-souverain). */
export const OCR_PAGES_MAX = 15;
export const MOTIF_OCR_PAGES = `Pièce numérisée de plus de ${OCR_PAGES_MAX} pages : la lecture des caractères n'en lit pas davantage ; la pièce est conservée ; découpée en parties de ${OCR_PAGES_MAX} pages au plus, elle pourra être lue en entier.`;
export const MOTIF_OCR_REFUS = 'Pièce numérisée ou photo trop lourde ou trop longue à lire pour la lecture des caractères : la pièce est conservée ; une version plus légère ou découpée pourra être lue.';

export type LectureOcr =
  | { ok: true; pages: string[]; dureeMs: number }
  /**
   * `reessayer` : panne passagère (moteur injoignable, délai réseau, 429/5xx). Sinon refus définitif : `motifClient`
   * (pièce refusée par le moteur : 400/413/415/422 — la renvoyer donnerait le même refus) ou lecture non installée.
   */
  | { ok: false; reessayer: boolean; motif: string; motifClient?: string };

type Fetch = typeof fetch;

/** Lit les caractères d'un scan (PDF) ou d'une photo : moteur principal puis secours, dans le délai imparti. */
export async function lireCaracteres(o: { moteurs: Moteur[]; fetch: Fetch; octets: Uint8Array; type: string; delaiMs: number; now?: () => number }): Promise<LectureOcr> {
  const f = garderFetch(o.fetch);
  const now = o.now ?? (() => Date.now());
  const t0 = now();
  const fin = t0 + o.delaiMs;
  let passagere = false;
  for (const m of o.moteurs) {
    const restant = fin - now();
    if (restant < 1_000) break;
    let res: Response;
    try {
      res = await f(`${m.url}/v1/ocr`, { method: 'POST', headers: { Authorization: `Bearer ${m.jeton}`, 'Content-Type': o.type }, body: o.octets as BodyInit, signal: AbortSignal.timeout(restant) });
    } catch (e) {
      if (e instanceof ErreurHoteInterdit) throw e;
      passagere = true;
      continue;
    }
    // 404 (passerelle antérieure) ou 501 (Tesseract absent) : lecture des caractères non installée sur ce moteur.
    if (res.status === 404 || res.status === 501) {
      await res.body?.cancel();
      continue;
    }
    // Refus propre à la pièce (trop lourde, type, trop longue à lire) : définitif, aucun nouvel essai ni envoi au secours.
    if ([400, 413, 415, 422].includes(res.status)) {
      await res.body?.cancel();
      return { ok: false, reessayer: false, motif: `lecture des caractères refusée (HTTP ${res.status})`, motifClient: MOTIF_OCR_REFUS };
    }
    if (!res.ok) {
      await res.body?.cancel();
      passagere = true;
      continue;
    }
    try {
      const corps = (await res.json()) as { pages?: unknown };
      if (!Array.isArray(corps.pages) || !corps.pages.every((p) => typeof p === 'string')) throw new Error('forme');
      return { ok: true, pages: (corps.pages as string[]).map((p) => p.slice(0, PAGE_MAX_CARACTERES)), dureeMs: now() - t0 };
    } catch {
      passagere = true;
    }
  }
  return passagere
    ? { ok: false, reessayer: true, motif: 'lecture des caractères momentanément indisponible' }
    : { ok: false, reessayer: false, motif: 'lecture des caractères non installée' };
}

/** Attente avant de reprendre une lecture des caractères en panne passagère : 15 min, puis 2 h. */
export const OCR_REPRISE_MS = [15 * 60_000, 2 * 60 * 60_000] as const;

/** Délai de reprise après l'essai n° `essai` (compté à la réclamation), ou null au dernier essai (lecture reportée). */
export function repriseOcr(essai: number, essaisMax: number): number | null {
  if (essai >= essaisMax) return null;
  return OCR_REPRISE_MS[Math.min(Math.max(essai, 1), OCR_REPRISE_MS.length) - 1];
}

/**
 * Lecture incomplète : PDF numérisé de plus de OCR_PAGES_MAX pages (vérifié AVANT l'envoi), ou moins de pages lues que
 * la pièce n'en compte (vérifié après, `lues`). Motif à donner au client, ou null. Jamais de lecture partielle.
 */
export function pagesNonLues(piece: PreparedPiece, lues?: number): string | null {
  const total = piece.pages ?? 1;
  return total > OCR_PAGES_MAX || (lues !== undefined && lues < total) ? MOTIF_OCR_PAGES : null;
}

/**
 * Pièce lisible par le moteur souverain à partir du texte reconnu : repères [page N] conservés (pages lues dans
 * l'ordre, à partir de 1). null si le texte reconnu est trop maigre pour être lu sans supposition.
 */
export function pieceDepuisOcr(piece: PreparedPiece, pages: string[]): PreparedPiece | null {
  const textes = pages.map((p) => p.replace(/[ \t]+\n/g, '\n').trim());
  if (textes.join('').replace(/\s/g, '').length < OCR_MIN_CARACTERES) return null;
  return { ...piece, pageTexts: textes, text: null, needsVision: false };
}
