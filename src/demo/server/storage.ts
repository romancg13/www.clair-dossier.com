// Stockage de démonstration : mêmes adresses que Supabase Storage (envoi simple, envoi reprenable TUS,
// présence, lecture, lien signé, liste, suppression). Les fichiers restent dans le navigateur (DemoFiles) ;
// la table storage.objects est tenue à jour et CHAQUE accès est vérifié en base sous le rôle de
// l'appelant : ce sont les politiques d'accès des migrations qui autorisent ou refusent, comme en production.
import { asRole, claimsOf, HttpError, json, makeJwt, readJwt, type Claims, type Db, type DemoFiles, type Tx } from './core';

/** Même plafond que supabase/config.toml ([storage] file_size_limit = "50MiB"). */
export const MAX_OBJECT_BYTES = 50 * 1024 * 1024;

const refuse = (status: number, statusCode: string, error: string, message: string): HttpError => new HttpError(status, { statusCode, error, message });
const notFound = (): HttpError => refuse(400, '404', 'not_found', 'Object not found');
const tooLarge = (): HttpError => refuse(413, '413', 'Payload too large', 'The object exceeded the maximum allowed size');

/** Erreur PostgreSQL d'une écriture dans storage.objects → refus au format de Supabase Storage. */
function storageError(e: unknown): never {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === '42501') throw refuse(400, '403', 'Unauthorized', 'new row violates row-level security policy');
  if (code === '23505') throw refuse(400, '409', 'Duplicate', 'The resource already exists');
  throw e;
}

interface ObjectRow {
  id: string;
  name: string;
  bucket_id: string;
  metadata: { size?: number; mimetype?: string } | null;
  created_at: unknown;
  updated_at: unknown;
}

const key = (bucket: string, name: string): string => `${bucket}/${name}`;

function splitPath(rest: string[]): { bucket: string; name: string } {
  const [bucket, ...segments] = rest;
  const name = segments.join('/');
  if (!bucket || !name) throw notFound();
  return { bucket, name };
}

async function writeObject(tx: Tx, files: DemoFiles, bucket: string, name: string, data: Blob, type: string, upsert: boolean): Promise<string> {
  if (data.size > MAX_OBJECT_BYTES) throw tooLarge();
  if (!(await tx.query('select 1 from storage.buckets where id = $1', [bucket])).rows.length) throw refuse(400, '404', 'Bucket not found', 'Bucket not found');
  const metadata = JSON.stringify({ size: data.size, mimetype: type || 'application/octet-stream', cacheControl: 'max-age=3600' });
  try {
    const row = (
      await tx.query<{ id: string }>(
        `insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, auth.uid(), $3::jsonb)
         ${upsert ? 'on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now()' : ''} returning id`,
        [bucket, name, metadata],
      )
    ).rows[0];
    await files.put(key(bucket, name), data.type === type ? data : new Blob([data], { type }));
    return row.id;
  } catch (e) {
    storageError(e);
  }
}

/** Ligne visible par l'appelant (politique de lecture), sinon « introuvable » — sans distinguer absent et interdit. */
async function visible(tx: Tx, bucket: string, name: string): Promise<ObjectRow> {
  const row = (await tx.query<ObjectRow>('select id, name, bucket_id, metadata, created_at, updated_at from storage.objects where bucket_id = $1 and name = $2', [bucket, name])).rows[0];
  if (!row) throw notFound();
  return row;
}

async function serve(files: DemoFiles, row: ObjectRow, download: string | null, head: boolean): Promise<Response> {
  const blob = await files.get(key(row.bucket_id, row.name));
  if (!blob) throw notFound();
  const headers: Record<string, string> = { 'content-type': row.metadata?.mimetype || blob.type || 'application/octet-stream', 'content-length': String(blob.size) };
  if (download !== null) headers['content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(download || row.name.split('/').pop() || 'document')}`;
  return new Response(head ? null : blob, { status: 200, headers });
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null);

// ── Envoi reprenable (TUS 1.0.0) : morceaux gardés en mémoire jusqu'au dernier ──
interface Upload {
  bucket: string;
  name: string;
  type: string;
  size: number;
  upsert: boolean;
  chunks: Blob[];
  offset: number;
}
const TUS = { 'tus-resumable': '1.0.0' };

function tusMetadata(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of (header ?? '').split(',')) {
    const [k, v] = pair.trim().split(/\s+/);
    if (!k) continue;
    try {
      out[k] = v ? new TextDecoder().decode(Uint8Array.from(atob(v), (c) => c.charCodeAt(0))) : '';
    } catch {
      /* valeur illisible : ignorée */
    }
  }
  return out;
}

export interface StorageEnv {
  db: Db;
  files: DemoFiles;
  now: () => number;
}

export function createStorage(env: StorageEnv): (req: Request, path: string, query: URLSearchParams) => Promise<Response> {
  const { db, files, now } = env;
  const uploads = new Map<string, Upload>();
  let seq = 0;

  async function resumable(req: Request, claims: Claims, id: string | undefined): Promise<Response> {
    if (req.method === 'POST' && !id) {
      const meta = tusMetadata(req.headers.get('upload-metadata'));
      const size = Number(req.headers.get('upload-length'));
      if (!meta.bucketName || !meta.objectName || !Number.isSafeInteger(size) || size < 0) throw refuse(400, '400', 'invalid_request', 'Upload-Length ou Upload-Metadata manquant');
      if (size > MAX_OBJECT_BYTES) throw tooLarge();
      const up: Upload = { bucket: meta.bucketName, name: meta.objectName, type: meta.contentType || 'application/octet-stream', size, upsert: req.headers.get('x-upsert') === 'true', chunks: [], offset: 0 };
      // Droit d'écriture vérifié tout de suite (comme Supabase) : insertion d'essai, annulée.
      const probe = new Error('annulation');
      await asRole(db, claims, async (tx) => {
        try {
          await tx.query('insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid())', [up.bucket, up.name]);
        } catch (e) {
          if (!(up.upsert && (e as { code?: string }).code === '23505')) storageError(e);
        }
        throw probe;
      }).catch((e) => {
        if (e !== probe) throw e;
      });
      const uploadId = `${now().toString(36)}-${++seq}`;
      uploads.set(uploadId, up);
      return new Response(null, { status: 201, headers: { ...TUS, location: `${new URL(req.url).origin}/storage/v1/upload/resumable/${uploadId}`, 'upload-offset': '0' } });
    }
    const up = id ? uploads.get(id) : undefined;
    if (!up) throw refuse(404, '404', 'not_found', 'Upload not found');
    if (req.method === 'HEAD') return new Response(null, { status: 200, headers: { ...TUS, 'upload-offset': String(up.offset), 'upload-length': String(up.size), 'cache-control': 'no-store' } });
    if (req.method !== 'PATCH') throw refuse(405, '405', 'method_not_allowed', 'Méthode non autorisée');
    if (Number(req.headers.get('upload-offset')) !== up.offset) throw refuse(409, '409', 'conflict', 'Upload-Offset conflict');
    const chunk = await req.blob();
    if (up.offset + chunk.size > up.size) throw tooLarge();
    up.chunks.push(chunk);
    up.offset += chunk.size;
    if (up.offset === up.size) {
      await asRole(db, claims, (tx) => writeObject(tx, files, up.bucket, up.name, new Blob(up.chunks, { type: up.type }), up.type, up.upsert));
      uploads.delete(id!);
    }
    return new Response(null, { status: 204, headers: { ...TUS, 'upload-offset': String(up.offset) } });
  }

  /** `path` : ce qui suit « /storage/v1 ». */
  return async function handleStorage(req: Request, path: string, query: URLSearchParams): Promise<Response> {
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    const [area, kind, ...rest] = parts;

    // Lien signé : le jeton du lien fait foi (émis après vérification du droit de lecture), pas la session.
    if (area === 'object' && kind === 'sign' && (req.method === 'GET' || req.method === 'HEAD')) {
      const { bucket, name } = splitPath(rest);
      const t = readJwt(query.get('token'));
      if (!t || t.url !== key(bucket, name) || typeof t.exp !== 'number' || t.exp * 1000 <= now()) throw refuse(400, '400', 'InvalidJWT', 'jwt expired');
      return asRole(db, null, async (tx) => serve(files, await visible(tx, bucket, name), query.get('download'), req.method === 'HEAD'));
    }

    const claims = claimsOf(req, now());
    if (area === 'upload' && kind === 'resumable') return resumable(req, claims, rest[0]);
    if (area !== 'object') throw refuse(404, '404', 'not_found', 'Adresse de stockage non disponible dans la démonstration.');

    if (kind === 'sign' && req.method === 'POST') {
      const { bucket, name } = splitPath(rest);
      const b = (await req.json().catch(() => ({}))) as { expiresIn?: unknown };
      const ttl = Number(b.expiresIn) > 0 ? Number(b.expiresIn) : 3600;
      await asRole(db, claims, (tx) => visible(tx, bucket, name));
      const token = makeJwt({ url: key(bucket, name), iat: Math.floor(now() / 1000), exp: Math.floor(now() / 1000) + ttl });
      // Chemin NON encodé : le client du site applique encodeURI lui-même (comme avec Supabase Storage).
      return json({ signedURL: `/object/sign/${bucket}/${name}?token=${token}` });
    }

    if (kind === 'list' && req.method === 'POST') {
      const bucket = rest[0] ?? '';
      const b = (await req.json().catch(() => ({}))) as { prefix?: unknown; limit?: unknown; offset?: unknown; search?: unknown };
      const prefix = typeof b.prefix === 'string' ? b.prefix.replace(/^\/+|\/+$/g, '') : '';
      const base = prefix ? `${prefix}/` : '';
      const rows = await asRole(db, claims, async (tx) => (await tx.query<ObjectRow>('select id, name, bucket_id, metadata, created_at, updated_at from storage.objects where bucket_id = $1 and starts_with(name, $2) order by name', [bucket, base])).rows);
      const seen = new Map<string, Record<string, unknown>>();
      for (const r of rows) {
        const [first, ...deeper] = r.name.slice(base.length).split('/');
        if (!first || seen.has(first)) continue;
        if (typeof b.search === 'string' && b.search && !first.includes(b.search)) continue;
        seen.set(first, deeper.length
          ? { name: first, id: null, updated_at: null, created_at: null, last_accessed_at: null, metadata: null }
          : { name: first, id: r.id, updated_at: iso(r.updated_at), created_at: iso(r.created_at), last_accessed_at: iso(r.updated_at), metadata: r.metadata });
      }
      const offset = Number(b.offset) > 0 ? Number(b.offset) : 0;
      const limit = Number(b.limit) > 0 ? Number(b.limit) : 100;
      return json([...seen.values()].slice(offset, offset + limit));
    }

    // Suppression groupée : DELETE /object/<bucket> { prefixes: [chemins] } — seules les lignes que la politique laisse supprimer partent.
    if (req.method === 'DELETE' && kind && !rest.length) {
      const b = (await req.json().catch(() => ({}))) as { prefixes?: unknown };
      const names = Array.isArray(b.prefixes) ? b.prefixes.filter((p): p is string => typeof p === 'string') : [];
      const gone = await asRole(db, claims, async (tx) => (await tx.query<ObjectRow>('delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning id, name, bucket_id, metadata, created_at, updated_at', [kind, names])).rows);
      for (const r of gone) await files.delete(key(r.bucket_id, r.name));
      return json(gone.map((r) => ({ id: r.id, name: r.name, bucket_id: r.bucket_id, metadata: r.metadata, created_at: iso(r.created_at), updated_at: iso(r.updated_at) })));
    }

    // /object/<bucket>/<chemin> (et la variante « authenticated ») : envoi, présence, lecture.
    const { bucket, name } = splitPath(kind === 'authenticated' || kind === 'info' ? rest : [kind ?? '', ...rest]);
    if (req.method === 'POST' || req.method === 'PUT') {
      let data: Blob;
      let type = req.headers.get('content-type') ?? '';
      if (type.includes('multipart/form-data')) {
        const part = [...(await req.formData()).values()].find((v): v is File => typeof v !== 'string');
        if (!part) throw refuse(400, '400', 'invalid_request', 'Fichier manquant');
        data = part;
        type = part.type;
      } else data = await req.blob();
      const upsert = req.method === 'PUT' || req.headers.get('x-upsert') === 'true';
      const id = await asRole(db, claims, (tx) => writeObject(tx, files, bucket, name, data, type, upsert));
      return json({ Id: id, Key: key(bucket, name) });
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const row = await asRole(db, claims, (tx) => visible(tx, bucket, name));
      if (kind === 'info') return json({ id: row.id, name: row.name, bucket_id: row.bucket_id, size: row.metadata?.size ?? null, content_type: row.metadata?.mimetype ?? null, created_at: iso(row.created_at) });
      return serve(files, row, query.get('download'), req.method === 'HEAD');
    }
    throw refuse(405, '405', 'method_not_allowed', 'Méthode non autorisée');
  };
}
