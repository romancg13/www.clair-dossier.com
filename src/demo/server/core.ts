// Socle du serveur de démonstration (docs/recette/DEMO.md) : types, jetons, exécution sous un rôle.
// Logique pure : aucune dépendance au navigateur ni à PGlite (la base est reçue en paramètre),
// testée sous Node dans tests/demo-*.test.ts.

/** Adresse du « Supabase » de démonstration : domaine réservé (RFC 2606), jamais résolu sur le réseau. */
export const DEMO_URL = 'https://demo.invalid';
export const DEMO_HOST = 'demo.invalid';
/** Domaine des comptes fictifs : réservé aux essais, aucune boîte réelle. */
export const DEMO_EMAIL_DOMAIN = 'demo.clairdossier.test';
export const TOKEN_TTL_S = 3600;

export interface QueryResult<T> {
  rows: T[];
  affectedRows?: number;
}
/** Sous-ensemble de PGlite utilisé ici (connexion ou transaction). */
export interface Tx {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<unknown>;
}
export interface Db extends Tx {
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

/** Fichiers déposés : gardés dans le navigateur (IndexedDB) ; en mémoire sous Node. Clé = « bucket/chemin ». */
export interface DemoFiles {
  put(key: string, data: Blob): Promise<void>;
  get(key: string): Promise<Blob | null>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export function memoryFiles(): DemoFiles {
  const m = new Map<string, Blob>();
  return {
    put: async (k, d) => void m.set(k, d),
    get: async (k) => m.get(k) ?? null,
    delete: async (k) => void m.delete(k),
    keys: async () => [...m.keys()],
  };
}

export type Role = 'anon' | 'authenticated' | 'service_role';
export interface Claims {
  role: Role;
  sub?: string;
  email?: string;
  aal?: string;
  exp?: number;
  [k: string]: unknown;
}
export const ANON: Claims = { role: 'anon' };
export const SERVICE: Claims = { role: 'service_role' };

/** Erreur rendue telle quelle au site : même forme que PostgREST / GoTrue / Storage. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public body: Record<string, unknown>,
    public headers: Record<string, string> = {},
  ) {
    super(String(body.message ?? body.msg ?? body.error ?? status));
  }
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(data === undefined ? null : JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });

// ── Jetons : format JWT bien formé, NON signés (rien à protéger : tout reste dans ce navigateur) ──
const SIGNATURE = 'ZGVtb25zdHJhdGlvbg'; // « demonstration » : marqueur, pas une signature

function b64url(texte: string): string {
  const octets = new TextEncoder().encode(texte);
  let binaire = '';
  for (const o of octets) binaire += String.fromCharCode(o);
  return btoa(binaire).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(b: string): string {
  const binaire = atob(b.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binaire, (c) => c.charCodeAt(0)));
}

export function makeJwt(payload: Record<string, unknown>): string {
  return `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}.${SIGNATURE}`;
}
export function readJwt(token: string | null | undefined): Record<string, unknown> | null {
  const parts = (token ?? '').split('.');
  if (parts.length !== 3) return null;
  try {
    const p: unknown = JSON.parse(fromB64url(parts[1]));
    return p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Clé publique de la démonstration (rôle « anon ») : valeur de VITE_SUPABASE_ANON_KEY dans le build de démo. */
export const DEMO_ANON_KEY = makeJwt({ iss: 'clairdossier-demonstration', ref: 'demo', role: 'anon' });

const bearer = (req: Request): string | null => {
  const h = req.headers.get('authorization') ?? '';
  return /^bearer\s+/i.test(h) ? h.replace(/^bearer\s+/i, '').trim() : null;
};

/**
 * Identité de l'appelant, tirée du jeton de la session de démonstration.
 * Jamais « service_role » : ce rôle n'existe que pour les tâches de fond internes (asService).
 */
export function claimsOf(req: Request, now = Date.now()): Claims {
  const payload = readJwt(bearer(req) ?? req.headers.get('apikey'));
  if (!payload || payload.role === 'anon') return ANON;
  if (payload.role !== 'authenticated' || typeof payload.sub !== 'string') {
    throw new HttpError(401, { code: 'PGRST301', message: 'JWT invalide', details: null, hint: null });
  }
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= now) {
    throw new HttpError(401, { code: 'PGRST303', message: 'JWT expired', details: null, hint: null });
  }
  return payload as Claims;
}

/**
 * Exécute `fn` comme en production : dans une transaction, sous le rôle de l'appelant, avec
 * auth.uid() tiré du jeton (request.jwt.claims). Les règles d'accès (RLS) de la base s'appliquent.
 * `claims` = null : sans changement de rôle (propriétaire de la base — équivalent de pg_cron ou du service d'authentification).
 */
export function asRole<T>(db: Db, claims: Claims | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    if (claims) {
      const role: Role = claims.role === 'authenticated' || claims.role === 'service_role' ? claims.role : 'anon';
      await tx.query(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`, [role, JSON.stringify(claims)]);
    }
    return fn(tx);
  });
}

/** Jeton d'accès d'un utilisateur de démonstration (mêmes champs utiles que ceux de Supabase Auth). */
export function userClaims(user: { id: string; email: string | null; raw_user_meta_data?: unknown }, now = Date.now()): Claims {
  const iat = Math.floor(now / 1000);
  return {
    iss: `${DEMO_URL}/auth/v1`,
    aud: 'authenticated',
    role: 'authenticated',
    sub: user.id,
    email: user.email ?? undefined,
    aal: 'aal1',
    iat,
    exp: iat + TOKEN_TTL_S,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: user.raw_user_meta_data ?? {},
    is_anonymous: false,
  };
}

/** Statut HTTP d'une erreur PostgreSQL, comme PostgREST. */
export function pgStatus(code: string, anon: boolean): number {
  if (code === '42501') return anon ? 401 : 403;
  if (code === '23505' || code === '23503') return 409;
  if (code === '42883' || code === '42P01') return 404;
  if (code === 'P0001') return 400;
  if (/^(08|53)/.test(code) && code !== '53400') return 503;
  if (/^(0L|0P|28)/.test(code)) return 403;
  if (/^(09|25|2D|38|39|3B|40|54|55|57|58|F0|HV|P0|XX)/.test(code) || code === '53400' || code === '42P17') return 500;
  return 400;
}

type PgError = { code?: unknown; message?: unknown; detail?: unknown; hint?: unknown };
/** Erreur de la base → réponse au format PostgREST ({ code, message, details, hint }) : le site affiche ses vrais messages. */
export function pgErrorResponse(e: unknown, anon: boolean): Response | null {
  const err = e as PgError | null;
  if (!err || typeof err.code !== 'string' || !/^[0-9A-Z]{5}$/.test(err.code)) return null;
  return json(
    { code: err.code, message: String(err.message ?? ''), details: typeof err.detail === 'string' ? err.detail : null, hint: typeof err.hint === 'string' ? err.hint : null },
    pgStatus(err.code, anon),
  );
}
