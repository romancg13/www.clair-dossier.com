// Serveur de démonstration : répond lui-même aux requêtes que le site adresse à Supabase
// (données, fonctions SQL, authentification, stockage, fonctions serveur) à partir d'une base PostgreSQL
// embarquée où sont rejouées les vraies migrations du dépôt. Rien ne sort du navigateur.
// Architecture, périmètre réel / simulé et limites : docs/recette/DEMO.md.
import { handleAuth } from './auth';
import { ANON, asRole, claimsOf, DEMO_HOST, DEMO_URL, HttpError, json, pgErrorResponse, readJwt, SERVICE, userClaims, type Claims, type Db, type DemoFiles, type Tx } from './core';
import { createFunctions, type DemoFunction } from './functions';
import { handleRest } from './postgrest';
import { createStorage } from './storage';

export * from './core';
export { createUser, passwordHash } from './auth';
export { forgetCatalog } from './postgrest';
export type { DemoFunction, FunctionCtx } from './functions';

/**
 * Compléments propres à la démonstration, posés APRÈS les bouchons (tests/sql/stubs.mjs) et les migrations :
 *   - schéma « demo » : mots de passe (empreintes) et sessions des comptes fictifs, hors d'atteinte des rôles du site ;
 *   - storage.objects : colonnes et droits qu'offre le vrai Supabase Storage (les politiques d'accès restent celles des migrations).
 * Aucune table du produit n'est modifiée.
 */
export const DEMO_EXTRAS = `
  create schema if not exists demo;
  create table if not exists demo.credentials (
    user_id uuid primary key references auth.users (id) on delete cascade,
    password_hash text not null
  );
  create table if not exists demo.sessions (
    refresh_token text primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now()
  );
  create table if not exists demo.meta (key text primary key, value jsonb not null);

  alter table storage.objects
    add column if not exists metadata jsonb,
    add column if not exists created_at timestamptz not null default now(),
    add column if not exists updated_at timestamptz not null default now();
  create unique index if not exists objects_bucket_name_key on storage.objects (bucket_id, name);
  grant select on storage.buckets to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
`;

/** Où va une requête : serveur de démonstration, refus (jamais de Supabase réel), ou réseau habituel (fichiers du site). */
export function routeOf(url: string, base = 'http://localhost'): 'demo' | 'refuse' | 'pass' {
  let host: string;
  try {
    const u = new URL(url, base);
    if (!/^https?:$/.test(u.protocol)) return 'pass';
    host = u.hostname.toLowerCase();
  } catch {
    return 'pass';
  }
  if (host === DEMO_HOST) return 'demo';
  return /(^|\.)supabase\.(co|in|net|com)$/.test(host) ? 'refuse' : 'pass';
}

/** Chemin (sous la base du site) de la page relais qui ouvre une pièce gardée dans le navigateur. */
export const RELAY_PATH = 'demo/fichier.html';

/**
 * Lien signé de la démonstration → adresse de lecture du stockage. Le client du site fabrique une adresse
 * https://demo.invalid/… qu'un nouvel onglet ne pourrait pas ouvrir : il reçoit à la place la page relais
 * (même origine) avec le jeton du lien. Un `fetch` de cette adresse (export .zip) est servi ici, octets compris.
 */
export function relayTarget(url: URL): string | null {
  const t = url.searchParams.get('t');
  if (!t || !url.pathname.endsWith(`/${RELAY_PATH}`)) return null;
  const key = readJwt(t)?.url;
  if (typeof key !== 'string') return null;
  const download = url.searchParams.get('download');
  return `${DEMO_URL}/storage/v1/object/sign/${key.split('/').map(encodeURIComponent).join('/')}?token=${t}${download === null ? '' : `&download=${encodeURIComponent(download)}`}`;
}

/**
 * Garde réseau du fetch de remplacement : toute requête vers un Supabase réel est refusée ET comptée.
 * Le compteur doit rester à 0 : le site de démonstration ne connaît que https://demo.invalid.
 */
export function createNetworkGuard(): { readonly refused: number; refuse(url: string): Response } {
  let refused = 0;
  return {
    get refused() {
      return refused;
    },
    refuse(url) {
      refused++;
      let host = '';
      try {
        host = new URL(url).hostname;
      } catch {
        /* adresse illisible */
      }
      return json({ code: 'DEMO_NETWORK_REFUSED', message: `Démonstration : aucune requête vers ${host || 'un serveur réel'}.`, details: null, hint: null }, 403);
    },
  };
}

export interface DemoServerOptions {
  db: Db;
  files: DemoFiles;
  now?: () => number;
  notify?: (message: string) => void;
}

export interface DemoServer {
  /** Répond à une requête adressée à https://demo.invalid/… comme le ferait Supabase. */
  handle(req: Request): Promise<Response>;
  /** Tâche de fond avec le rôle de service (hors règles d'accès). */
  asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Sans changement de rôle : ce que pg_cron exécute en production. */
  asOwner<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Comme l'utilisateur `userId` connecté (règles d'accès appliquées) : jeux de données, vérifications. */
  asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
  registerFunction(name: string, fn: DemoFunction): void;
}

export function createDemoServer(o: DemoServerOptions): DemoServer {
  const { db, files } = o;
  const now = o.now ?? Date.now;
  const notify = o.notify ?? (() => undefined);
  const functions = createFunctions();
  const storage = createStorage({ db, files, now });
  const asService: DemoServer['asService'] = (fn) => asRole(db, SERVICE, fn);
  const asOwner: DemoServer['asOwner'] = (fn) => asRole(db, null, fn);
  const asUser: DemoServer['asUser'] = async (userId, fn) => {
    const user = (await db.query<{ id: string; email: string | null; raw_user_meta_data: unknown }>('select id, email, raw_user_meta_data from auth.users where id = $1', [userId])).rows[0];
    if (!user) throw new Error(`compte de démonstration introuvable : ${userId}`);
    return asRole(db, userClaims(user, now()), fn);
  };

  async function dispatch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
    const m = /^\/(rest|auth|storage|functions)\/v1(\/.*)?$/.exec(url.pathname);
    if (!m) throw new HttpError(404, { code: 'PGRST125', message: 'Adresse non disponible dans la démonstration.', details: null, hint: null });
    const path = m[2] ?? '/';
    switch (m[1]) {
      case 'auth':
        return handleAuth({ db, now, notify }, req, path, url.searchParams);
      case 'storage':
        return storage(req, path, url.searchParams);
      case 'functions': {
        let claims: Claims = ANON;
        try {
          claims = claimsOf(req, now());
        } catch {
          /* jeton expiré ou illisible : la fonction décide (401) */
        }
        return functions.handle(decodeURIComponent(path.split('/').filter(Boolean)[0] ?? ''), req, { db, files, claims, now, notify, asService, asOwner });
      }
      default:
        return handleRest(db, claimsOf(req, now()), req, path, url.searchParams);
    }
  }

  return {
    async handle(req) {
      try {
        return await dispatch(req);
      } catch (e) {
        if (e instanceof HttpError) return json(e.body, e.status, e.headers);
        let anon = true;
        try {
          anon = claimsOf(req, now()).role === 'anon';
        } catch {
          /* sans objet */
        }
        const pg = pgErrorResponse(e, anon);
        if (pg) return pg;
        return json({ code: 'DEMO500', message: e instanceof Error ? e.message : 'erreur interne de la démonstration', details: null, hint: null }, 500);
      }
    },
    asService,
    asOwner,
    asUser,
    registerFunction: functions.register,
  };
}
