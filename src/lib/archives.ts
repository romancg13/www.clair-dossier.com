import { ACCEPTED_EXTENSIONS } from '../../packages/core/src/index';

/**
 * Dépôt d'une archive ZIP : elle est ouverte dans le navigateur et ses fichiers sont déposés
 * un par un (jamais l'archive elle-même, illisible pour l'analyse). Couvre aussi une archive
 * renommée (« .pdf » qui commence par la signature ZIP).
 */

const MAX_ENTRIES = 250;
const MAX_ENTRY_BYTES = 25 * 1024 * 1024;
/** Taille totale décompressée admise par archive (tout est ouvert en mémoire dans le navigateur). */
export const MAX_TOTAL_BYTES = 300 * 1024 * 1024;
// Archives rangées dans une archive : jamais ouvertes (pas de décompression en cascade).
const NESTED = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz']);
const NESTED_REASON = 'archive rangée dans une archive : déposez son contenu séparément';
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
// Formats bureautiques qui SONT des conteneurs ZIP : jamais ouverts comme archives.
const ZIP_BASED = new Set(['docx', 'xlsx', 'pptx', 'odt', 'ods']);
const MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain' };

const isZip = (head: Uint8Array) => ZIP_MAGIC.every((b, i) => head[i] === b);
const ext = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';

async function isArchive(file: File): Promise<boolean> {
  const e = ext(file.name);
  if (ZIP_BASED.has(e)) return false;
  if (e === 'zip') return true;
  return isZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()));
}

export interface Expanded {
  files: File[];
  /** Entrées non déposées, pour information : nom seul (format non accepté ou fichier vide) ou « nom (motif) ». */
  skipped: string[];
}

/** Remplace chaque archive par ses fichiers acceptés ; les autres fichiers passent tels quels. */
export async function expandArchives(input: File[], maxTotalBytes = MAX_TOTAL_BYTES): Promise<Expanded> {
  const files: File[] = [];
  const skipped: string[] = [];
  for (const file of input) {
    if (!(await isArchive(file))) {
      files.push(file);
      continue;
    }
    const { unzipSync } = await import('fflate');
    const data = new Uint8Array(await file.arrayBuffer());
    const keep = new Set<string>();
    const refused: string[] = [];
    let total = 0;
    let beyond = 0;
    let entries: Record<string, Uint8Array>;
    try {
      // 1er passage : lecture de la table des entrées seulement (rien n'est décompressé),
      // pour appliquer toutes les limites AVANT d'allouer la moindre mémoire.
      unzipSync(data, {
        filter: (f) => {
          const name = f.name.split(/[\\/]/).pop()!; // archives créées sous Windows : barre oblique inverse
          if (f.name.endsWith('/') || f.name.startsWith('__MACOSX/') || name.startsWith('.')) return false;
          const e = ext(name);
          if (NESTED.has(e)) refused.push(`${name} (${NESTED_REASON})`);
          else if (!ACCEPTED_EXTENSIONS.includes(e) || f.originalSize === 0) refused.push(name);
          else if (f.originalSize > MAX_ENTRY_BYTES) refused.push(`${name} (plus de 25 Mo)`);
          else if (keep.size >= MAX_ENTRIES) beyond++;
          else {
            keep.add(f.name);
            total += f.originalSize;
          }
          return false;
        },
      });
      if (total > maxTotalBytes) {
        skipped.push(`${file.name} (archive trop volumineuse une fois ouverte : plus de ${Math.round(maxTotalBytes / 1024 / 1024)} Mo — déposez-la en plusieurs archives)`);
        continue;
      }
      entries = unzipSync(data, { filter: (f) => keep.has(f.name) });
    } catch {
      skipped.push(`${file.name} (archive illisible)`);
      continue;
    }
    skipped.push(...refused);
    if (beyond) skipped.push(`${beyond} fichier${beyond > 1 ? 's' : ''} de ${file.name} (au-delà de ${MAX_ENTRIES} fichiers par archive)`);
    for (const [path, bytes] of Object.entries(entries)) {
      const name = path.split(/[\\/]/).pop()!;
      const e = ext(name);
      if (bytes.length === 0) {
        skipped.push(name);
        continue;
      }
      // Archive renommée à l'intérieur de l'archive (« .pdf » qui commence par la signature ZIP).
      if (isZip(bytes) && !ZIP_BASED.has(e)) {
        skipped.push(`${name} (${NESTED_REASON})`);
        continue;
      }
      files.push(new File([bytes as BlobPart], name, { type: MIME[e] ?? 'application/octet-stream', lastModified: file.lastModified }));
    }
  }
  return { files, skipped };
}
