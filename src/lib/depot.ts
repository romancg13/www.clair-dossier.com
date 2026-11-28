// Dépôt de pièces : format réel d'un fichier (signature) et file d'attente de dépôt.
// Fonctions pures, sans dépendance — testées dans tests/depot.test.ts.

export type RealFormat = 'pdf' | 'png' | 'jpeg' | 'zip';

/** Octets lus en tête de fichier (la norme PDF tolère un préambule avant « %PDF- »). */
export const SIGNATURE_BYTES = 1024;

const startsWith = (head: Uint8Array, sig: number[]) => sig.every((b, i) => head[i] === b);
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/** Format réel d'après les premiers octets, ou null si la signature n'est pas reconnue. */
export function sniffFormat(head: Uint8Array): RealFormat | null {
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
  if (startsWith(head, PDF)) return 'pdf';
  return null;
}

/** Un PDF valide peut porter quelques octets avant son en-tête : toléré pour un « .pdf » seulement. */
function hasPdfHeader(head: Uint8Array): boolean {
  for (let i = 1; i + PDF.length <= head.length; i++) {
    if (PDF.every((b, j) => head[i + j] === b)) return true;
  }
  return false;
}

// Extension → format attendu. Les extensions absentes (txt, doc, webp) n'ont pas de
// signature contrôlée ici : elles sont refusées seulement si le contenu est d'un autre format connu.
const EXPECTED: Record<string, RealFormat> = { pdf: 'pdf', png: 'png', jpg: 'jpeg', jpeg: 'jpeg', docx: 'zip' };
const LABEL: Record<RealFormat, string> = { pdf: 'un PDF', png: 'une image PNG', jpeg: 'une image JPEG', zip: 'une archive ZIP' };

/** Message de refus (français) si le contenu ne correspond pas à l'extension, sinon null. */
export function signatureError(name: string, head: Uint8Array): string | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const real = sniffFormat(head);
  const expected = EXPECTED[ext];
  if (real === expected || (!expected && !real)) return null;
  if (expected === 'pdf' && !real && hasPdfHeader(head)) return null;
  return real
    ? `« ${name} » : le contenu est ${LABEL[real]}, pas un fichier .${ext}. Redonnez-lui la bonne extension puis déposez-le à nouveau.`
    : `« ${name} » : le contenu ne correspond pas à un fichier .${ext} (fichier abîmé ou renommé).`;
}

/** Lit l'en-tête d'un fichier et contrôle sa signature. */
export async function fileSignatureError(file: File): Promise<string | null> {
  return signatureError(file.name, new Uint8Array(await file.slice(0, SIGNATURE_BYTES).arrayBuffer()));
}

/** Échec réseau ou serveur (réessayable) : tout sauf un refus explicite 4xx (taille, droits, doublon). */
export function isNetworkFailure(err: unknown): boolean {
  const e = err as { status?: number; statusCode?: string | number } | null;
  const s = Number(e?.status ?? e?.statusCode);
  return !(s >= 400 && s < 500);
}

export interface QueueResult<T, R> {
  ok: { item: T; value: R }[];
  failed: { item: T; error: unknown }[];
}

/**
 * Traite `items` avec au plus `concurrency` tâches simultanées. Un échec ne bloque pas
 * les suivants : chaque élément finit dans `ok` ou `failed` (ordre d'entrée conservé).
 * `worker` reçoit le numéro de tentative (0, puis 1… jusqu'à `retries`).
 */
export async function runQueue<T, R>(
  items: T[],
  worker: (item: T, attempt: number, index: number) => Promise<R>,
  opts: {
    concurrency?: number;
    retries?: number;
    shouldRetry?: (err: unknown) => boolean;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<QueueResult<T, R>> {
  const { concurrency = 3, retries = 1, shouldRetry = isNetworkFailure, onProgress } = opts;
  const results: ({ value: R } | { error: unknown })[] = new Array(items.length);
  let next = 0;
  let done = 0;
  async function lane() {
    while (next < items.length) {
      const i = next++;
      for (let attempt = 0; ; attempt++) {
        try {
          results[i] = { value: await worker(items[i], attempt, i) };
          onProgress?.(++done, items.length);
          break;
        } catch (error) {
          if (attempt < retries && shouldRetry(error)) continue;
          results[i] = { error };
          break;
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
  const out: QueueResult<T, R> = { ok: [], failed: [] };
  results.forEach((r, i) => {
    if ('value' in r) out.ok.push({ item: items[i], value: r.value });
    else out.failed.push({ item: items[i], error: r.error });
  });
  return out;
}
