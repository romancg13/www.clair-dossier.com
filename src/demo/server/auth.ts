// Authentification de démonstration : mêmes adresses et mêmes formes de réponse que Supabase Auth,
// pour que le client du site (auth-js) se comporte comme en production — session persistée, renouvellement,
// déconnexion. SIMULÉ : aucun e-mail n'est envoyé, un compte créé est confirmé d'office.
// La création d'un compte insère dans auth.users : le déclencheur réel de la base crée le profil.
import { asRole, claimsOf, HttpError, json, makeJwt, TOKEN_TTL_S, userClaims, type Db, type Tx } from './core';

export interface AuthUser {
  id: string;
  email: string | null;
  email_confirmed_at: string | null;
  raw_user_meta_data: Record<string, unknown>;
  created_at: string;
}

const fail = (status: number, error_code: string, msg: string): HttpError => new HttpError(status, { code: status, error_code, msg });
const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null);

/** Empreinte du mot de passe (jamais le mot de passe lui-même, même dans ce navigateur). */
export async function passwordHash(userId: string, password: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}:${password}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const randomToken = (): string => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');

function userJson(u: AuthUser): Record<string, unknown> {
  const created = iso(u.created_at);
  const confirmed = iso(u.email_confirmed_at);
  return {
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email,
    email_confirmed_at: confirmed,
    confirmed_at: confirmed,
    phone: '',
    last_sign_in_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: u.raw_user_meta_data ?? {},
    identities: [],
    created_at: created,
    updated_at: created,
    is_anonymous: false,
  };
}

const USER_COLS = 'id, email, email_confirmed_at, raw_user_meta_data, created_at';

async function openSession(tx: Tx, user: AuthUser, now: number): Promise<Record<string, unknown>> {
  const refresh = randomToken();
  await tx.query('insert into demo.sessions (refresh_token, user_id) values ($1, $2)', [refresh, user.id]);
  const claims = userClaims(user, now);
  return { access_token: makeJwt(claims), token_type: 'bearer', expires_in: TOKEN_TTL_S, expires_at: claims.exp, refresh_token: refresh, user: userJson(user) };
}

/** Crée un compte (confirmé d'office) avec son mot de passe. Sert aussi au jeu de données de départ. */
export async function createUser(tx: Tx, email: string, password: string, meta: Record<string, unknown> = {}): Promise<AuthUser> {
  const user = (
    await tx.query<AuthUser>(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2::jsonb) returning ${USER_COLS}`, [email, JSON.stringify(meta)])
  ).rows[0];
  await tx.query('insert into demo.credentials (user_id, password_hash) values ($1, $2)', [user.id, await passwordHash(user.id, password)]);
  return user;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b: unknown = await req.json();
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const cleanEmail = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');

export interface AuthEnv {
  db: Db;
  now: () => number;
  /** Message destiné à l'écran (bandeau de démonstration) : ce qui vient d'être simulé. */
  notify: (message: string) => void;
}

/** `path` : ce qui suit « /auth/v1 ». */
export async function handleAuth(env: AuthEnv, req: Request, path: string, query: URLSearchParams): Promise<Response> {
  const { db, now, notify } = env;
  const route = `${req.method} ${path.replace(/\/+$/, '')}`;

  if (route === 'POST /token') {
    const b = await body(req);
    if (query.get('grant_type') === 'refresh_token') {
      return asRole(db, null, async (tx) => {
        const token = typeof b.refresh_token === 'string' ? b.refresh_token : '';
        const user = (
          await tx.query<AuthUser>(`delete from demo.sessions s using auth.users u where s.refresh_token = $1 and u.id = s.user_id returning u.id, u.email, u.email_confirmed_at, u.raw_user_meta_data, u.created_at`, [token])
        ).rows[0];
        if (!user) throw fail(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
        return json(await openSession(tx, user, now()));
      });
    }
    if (query.get('grant_type') !== 'password') throw fail(400, 'unsupported_grant_type', 'unsupported_grant_type');
    return asRole(db, null, async (tx) => {
      const user = (await tx.query<AuthUser & { password_hash: string | null }>(
        `select u.id, u.email, u.email_confirmed_at, u.raw_user_meta_data, u.created_at, c.password_hash
           from auth.users u left join demo.credentials c on c.user_id = u.id where lower(u.email) = $1 limit 1`,
        [cleanEmail(b.email)],
      )).rows[0];
      const password = typeof b.password === 'string' ? b.password : '';
      if (!user || !user.password_hash || user.password_hash !== (await passwordHash(user.id, password))) {
        throw fail(400, 'invalid_credentials', 'Invalid login credentials');
      }
      return json(await openSession(tx, user, now()));
    });
  }

  if (route === 'POST /signup') {
    const b = await body(req);
    const email = cleanEmail(b.email);
    const password = typeof b.password === 'string' ? b.password : '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail(400, 'validation_failed', 'Unable to validate email address: invalid format');
    if (password.length < 6) throw fail(422, 'weak_password', 'Password should be at least 6 characters.');
    const meta = b.data && typeof b.data === 'object' && !Array.isArray(b.data) ? (b.data as Record<string, unknown>) : {};
    const session = await asRole(db, null, async (tx) => {
      if ((await tx.query('select 1 from auth.users where lower(email) = $1', [email])).rows.length) {
        throw fail(422, 'user_already_exists', 'User already registered');
      }
      return openSession(tx, await createUser(tx, email, password, meta), now());
    });
    notify('Compte créé tout de suite : dans la démonstration, aucun e-mail de confirmation n’est envoyé.');
    return json(session);
  }

  if (route === 'GET /user' || route === 'PUT /user') {
    const claims = claimsOf(req, now());
    if (claims.role !== 'authenticated' || !claims.sub) throw fail(401, 'no_authorization', 'This endpoint requires a Bearer token');
    const b = req.method === 'PUT' ? await body(req) : {};
    return asRole(db, null, async (tx) => {
      if (typeof b.password === 'string') {
        if (b.password.length < 6) throw fail(422, 'weak_password', 'Password should be at least 6 characters.');
        await tx.query('update demo.credentials set password_hash = $2 where user_id = $1', [claims.sub, await passwordHash(claims.sub!, b.password)]);
      }
      if (b.data && typeof b.data === 'object') {
        await tx.query('update auth.users set raw_user_meta_data = raw_user_meta_data || $2::jsonb where id = $1', [claims.sub, JSON.stringify(b.data)]);
      }
      const user = (await tx.query<AuthUser>(`select ${USER_COLS} from auth.users where id = $1`, [claims.sub])).rows[0];
      if (!user) throw fail(403, 'user_not_found', 'User from sub claim in JWT does not exist');
      return json(userJson(user));
    });
  }

  if (route === 'POST /logout') {
    const claims = claimsOf(req, now());
    if (claims.sub) await asRole(db, null, (tx) => tx.query('delete from demo.sessions where user_id = $1', [claims.sub]));
    return new Response(null, { status: 204 });
  }

  // E-mails : rien ne part. Le site reçoit la réponse habituelle, l'écran dit ce qui a été simulé.
  if (['POST /recover', 'POST /resend', 'POST /otp', 'POST /magiclink'].includes(route)) {
    notify('Aucun e-mail n’est envoyé dans la démonstration.');
    return json({});
  }
  if (route === 'POST /verify') throw fail(403, 'otp_expired', 'Token has expired or is invalid');

  throw fail(404, 'not_found', 'Adresse d’authentification non disponible dans la démonstration.');
}
