// Bouchons des schémas gérés par Supabase (auth, storage, net, rôles, auth.uid()) et rejeu des
// migrations du dépôt sur une base PGlite vierge. Source unique, partagée par :
//   - tests/sql/migrations.pglite.mjs (tests SQL réels) ;
//   - scripts/demo/build-db.mjs (image de base de la démonstration isolée, docs/recette/DEMO.md).
// Aucune dépendance à PGlite ici : la base est reçue en paramètre (db.exec).
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = join(here, '..', '..', 'supabase', 'migrations');

export const STUBS = `
  create schema if not exists auth;
  create schema if not exists storage;
  create schema if not exists net;
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    email_confirmed_at timestamptz,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $$;
  grant execute on function auth.jwt(), auth.uid() to anon, authenticated, service_role;

  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;

  create table net.calls (id bigserial primary key, url text, body jsonb, at timestamptz default now());
  create function net.http_post(
    url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
    headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000
  ) returns bigint language plpgsql security definer as $$
  declare v bigint;
  begin
    insert into net.calls (url, body) values (url, body) returning id into v;
    return v;
  end $$;
`;

/**
 * Migrations du dépôt, dans l'ordre d'application (tri par nom = tri par date).
 * Les copies parasites du système de fichiers (« nom 2.sql », « nom 3.sql », jamais suivies par Git) sont écartées.
 */
export function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql') && !/ \d+\.sql$/.test(f)).sort();
}

/** Texte d'une migration, prêt pour PGlite : pg_net n'y existe pas, le bouchon net.http_post le remplace. */
export function migrationSql(file) {
  return readFileSync(join(MIGRATIONS_DIR, file), 'utf8').replace(/create extension if not exists pg_net;/gi, '');
}

/**
 * Rejoue les migrations dans l'ordre sur `db` (bouchons déjà posés par db.exec(STUBS)).
 * Lève une erreur nommant la migration fautive. Rend la liste appliquée.
 */
export async function applyMigrations(db, files = migrationFiles()) {
  for (const f of files) {
    try {
      await db.exec(migrationSql(f));
    } catch (e) {
      throw new Error(`Échec de la migration ${f} : ${e.message}`, { cause: e });
    }
  }
  return files;
}
