-- Max — RAG souverain : index de passages PAR COMPTE, recherche hybride (plein texte français + vecteurs locaux).
-- Additive et rejouable (tables « if not exists », fonctions « or replace », déclencheurs et policies recréés).
-- Aucune donnée existante n'est modifiée. Non installée en production à sa création.
-- Retour arrière : supabase/rollback/20261204120000_max_rag.down.sql — documentation : docs/max/RAG.md
--
--   1. public.max_chunks : passages (≤ 1 200 caractères) tirés des lectures de pièces (« extraction », SEULEMENT pour
--      un dossier dont une analyse est publiée : même règle que l'interface), de l'analyse
--      publiée (« analyse ») et de la base de connaissances versionnée du dépôt (« connaissance », partagée, sans
--      compte). Plein texte français généré (GIN). Colonne « embedding » vector(384) SEULEMENT si l'extension
--      pgvector est disponible (Supabase : oui) — plan A/B ; sinon (PGlite des tests) plan C : plein texte seul.
--   2. RLS : le titulaire lit les passages de SES dossiers hors corbeille ; un membre actif du compte les lit via
--      public.account_access_dossier (20261201120000) ; la connaissance est lisible par tout compte connecté ;
--      jamais l'administration (aucune règle « is_admin »), jamais anon. Aucune écriture hors rôle serveur.
--   3. public.max_search(requête, vecteur, dossier, limite) — security INVOKER (RLS de l'appelant) : droit sur le
--      dossier vérifié AVANT toute lecture, puis fusion RRF des rangs plein texte et vecteur (public.max_rrf).
--   4. Indexation : fonctions réservées au rôle serveur (max_index_*) appelées par la fonction Edge « max-index »,
--      déclenchée par pg_net après chaque lecture/analyse publiée (secrets du coffre, comme 20261203130000) et
--      rattrapée par lots (pg_cron, 15 min). Suppression EFFECTIVE des passages (et vecteurs) quand la source
--      disparaît : pièce ou dossier à la corbeille, lecture en échec ou effacée, analyse dépubliée ; cascade sur
--      la suppression définitive du dossier, de la pièce ou du compte.
-- Dépend de : 20261023120000 (ai_extractions, ai_analyses), 20261102120000 (review_status),
--             20261201120000 (account_access_dossier), 20261203130000 (modèle d'appel par le coffre).

-- ── 0. pgvector (si disponible) ────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type where typname = 'vector')
     and exists (select 1 from pg_available_extensions where name = 'vector') then
    if to_regnamespace('extensions') is not null then
      create extension if not exists vector with schema extensions;
    else
      create extension if not exists vector;
    end if;
  end if;
exception when others then
  raise notice 'pgvector indisponible (%), recherche plein texte seule', sqlerrm;
end $$;

-- ── 1. Passages ────────────────────────────────────────────────────────────────
create table if not exists public.max_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  dossier_id uuid references public.dossiers (id) on delete cascade,
  document_id uuid references public.dossier_documents (id) on delete cascade,
  source text not null check (source in ('extraction', 'analyse', 'connaissance')),
  -- Clé de la source : la pièce (extraction), le dossier (analyse), le fichier (connaissance).
  ref text not null check (ref ~ '^[a-z0-9._-]{1,120}$'),
  page integer check (page between 1 and 100000),
  libelle text check (char_length(libelle) <= 200),
  texte text not null check (char_length(texte) between 1 and 1200),
  empreinte text not null check (empreinte ~ '^[0-9a-f]{32}$'),
  version text not null check (version ~ '^[0-9A-Za-z.:+-]{1,64}$'),
  fts tsvector generated always as (to_tsvector('french'::regconfig, coalesce(libelle, '') || ' ' || texte)) stored,
  created_at timestamptz not null default now(),
  constraint max_chunks_compte check ((source = 'connaissance') = (user_id is null)),
  constraint max_chunks_dossier check (source = 'connaissance' or dossier_id is not null),
  constraint max_chunks_partage check (source <> 'connaissance' or (dossier_id is null and document_id is null)),
  constraint max_chunks_piece check (source <> 'extraction' or document_id is not null)
);
create unique index if not exists max_chunks_unique on public.max_chunks (source, ref, empreinte);
create index if not exists max_chunks_fts_idx on public.max_chunks using gin (fts);
create index if not exists max_chunks_compte_idx on public.max_chunks (user_id, dossier_id);
create index if not exists max_chunks_document_idx on public.max_chunks (document_id);

do $$
declare
  v_type text := (select format('%I.vector', n.nspname) from pg_type t join pg_namespace n on n.oid = t.typnamespace where t.typname = 'vector' limit 1);
begin
  if v_type is not null then
    execute format('alter table public.max_chunks add column if not exists embedding %s(384)', v_type);
    execute format('create index if not exists max_chunks_embedding_idx on public.max_chunks using hnsw (embedding %s_cosine_ops)', v_type);
  end if;
end $$;

-- Le titulaire du dossier, ou un membre actif de son compte (lecture), dossier hors corbeille.
-- plpgsql (et non une référence directe dans la policy) : le retour arrière de 20261201120000 reste possible ;
-- sans public.account_access_dossier (collaborateurs non installés), seul le titulaire lit.
create or replace function public.max_peut_lire(p_dossier uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
begin
  if auth.uid() is null then return false; end if;
  select d.user_id into v_owner from public.dossiers d where d.id = p_dossier and d.deleted_at is null;
  if v_owner is null then return false; end if;
  if v_owner = auth.uid() then return true; end if;
  if to_regprocedure('public.account_access_dossier(uuid, uuid, boolean)') is null then return false; end if;
  return public.account_access_dossier(v_owner, p_dossier, false);
end $$;
revoke all on function public.max_peut_lire(uuid) from public, anon;
grant execute on function public.max_peut_lire(uuid) to authenticated;

alter table public.max_chunks enable row level security;
drop policy if exists "max_chunks_select" on public.max_chunks;
create policy "max_chunks_select" on public.max_chunks for select using (
  source = 'connaissance'
  or (user_id = auth.uid() and exists (select 1 from public.dossiers d where d.id = dossier_id and d.user_id = auth.uid() and d.deleted_at is null))
  or (user_id <> auth.uid() and public.max_peut_lire(dossier_id))
);
revoke all on public.max_chunks from anon;
revoke insert, update, delete, truncate on public.max_chunks from authenticated;

-- ── 2. Recherche hybride ───────────────────────────────────────────────────────
-- Fusion des rangs (Reciprocal Rank Fusion, k = 60) : un passage bien classé par les DEUX recherches passe devant
-- un passage premier d'une seule. Rang absent = contribution nulle.
create or replace function public.max_rrf(p_rang_texte integer, p_rang_vecteur integer, p_k integer default 60)
returns double precision language sql immutable set search_path = public, pg_temp as $$
  select coalesce(1.0 / (p_k + p_rang_texte), 0.0) + coalesce(1.0 / (p_k + p_rang_vecteur), 0.0)
$$;


-- Une seule définition, deux variantes : avec pgvector (paramètre vector, rang sémantique) ou sans (paramètre
-- texte ignoré, rang sémantique vide). Le même corps est donc éprouvé par les tests SQL (variante sans vecteur).
do $$
declare
  v_type text := (select format('%I.vector', n.nspname) from pg_type t join pg_namespace n on n.oid = t.typnamespace where t.typname = 'vector' limit 1);
  v_schema text := (select n.nspname from pg_type t join pg_namespace n on n.oid = t.typnamespace where t.typname = 'vector' limit 1);
  v_corps constant text := $corps$
create or replace function public.max_search(p_query text, p_embedding %1$s default null, p_dossier uuid default null, p_limit integer default 8)
returns table (texte text, source text, dossier_id uuid, document_id uuid, page integer, libelle text, score double precision)
language plpgsql stable security invoker set search_path = public, pg_temp as $f$
declare
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_q tsquery;
begin
  if v_uid is null then raise exception 'NON_CONNECTE' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_query, ''))) not between 1 and 2000 then
    raise exception 'ENTREE_INVALIDE : requête' using errcode = '22023';
  end if;
  -- Droit vérifié AVANT toute récupération : dossier d'un autre compte = refus, sans rien lire.
  if p_dossier is not null and not public.max_peut_lire(p_dossier) then
    raise exception 'DOSSIER_INTROUVABLE' using errcode = '42501';
  end if;
  -- Les pièces du client passent devant la connaissance générale à pertinence égale (poids 0,5 en plein texte).
  -- Mots de la demande reliés par « ou » (une question naturelle ne contient jamais tous les mots d'un passage).
  v_q := nullif(replace(plainto_tsquery('french', p_query)::text, ' & ', ' | '), '')::tsquery;
  return query
  with portee as (
    select c.* from public.max_chunks c
     where c.source = 'connaissance'
        or (p_dossier is not null and c.dossier_id = p_dossier)
        or (p_dossier is null and c.user_id = v_uid)
  ),
  plein as (
    select p.id, row_number() over (order by ts_rank_cd(p.fts, v_q) * case when p.source = 'connaissance' then 0.5 else 1 end desc, p.id)::integer as rang
      from portee p where v_q is not null and p.fts @@ v_q
     order by rang limit v_lim * 3
  ),
  semantique as (%2$s),
  ids as (select id from plein union select id from semantique)
  select c.texte, c.source, c.dossier_id, c.document_id, c.page, c.libelle,
         public.max_rrf(pl.rang, se.rang) as score
    from ids
    join portee c on c.id = ids.id
    left join plein pl on pl.id = ids.id
    left join semantique se on se.id = ids.id
   order by score desc, c.id
   limit v_lim;
end $f$;
$corps$;
begin
  if v_type is not null then
    execute 'drop function if exists public.max_search(text, text, uuid, integer)';
    execute format(v_corps, v_type, format(
      'select p.id, row_number() over (order by p.embedding operator(%1$I.<=>) p_embedding, p.id)::integer as rang
         from portee p where p_embedding is not null and p.embedding is not null
        order by p.embedding operator(%1$I.<=>) p_embedding limit v_lim * 3', v_schema));
    execute format('revoke all on function public.max_search(text, %s, uuid, integer) from public, anon', v_type);
    execute format('grant execute on function public.max_search(text, %s, uuid, integer) to authenticated', v_type);
  else
    execute format(v_corps, 'text', 'select null::uuid as id, null::integer as rang where false');
    revoke all on function public.max_search(text, text, uuid, integer) from public, anon;
    grant execute on function public.max_search(text, text, uuid, integer) to authenticated;
  end if;
end $$;

-- ── 3. Indexation (rôle serveur seulement) ─────────────────────────────────────
-- Type exact de la colonne vecteur (null sans pgvector).
create or replace function public.max_vecteur_type()
returns text language sql stable set search_path = public, pg_temp as $$
  select format_type(a.atttypid, a.atttypmod) from pg_attribute a
   where a.attrelid = 'public.max_chunks'::regclass and a.attname = 'embedding' and not a.attisdropped
$$;
revoke all on function public.max_vecteur_type() from public, anon, authenticated;

-- Source à indexer, lue sous le rôle serveur, ou null si elle n'existe plus (pièce ou dossier à la corbeille,
-- lecture en échec, aucune analyse publiée — y compris pour une LECTURE : tant qu'aucune analyse du dossier n'est
-- publiée, ses lectures ne sont ni indexées ni retrouvables, même règle que l'interface).
-- « version » change à chaque nouvelle révision de la source.
create or replace function public.max_index_source(p_source text, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  if coalesce(p_ref, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  if p_source = 'extraction' then
    select jsonb_build_object('user_id', e.user_id, 'dossier_id', e.dossier_id, 'document_id', e.document_id,
                              'version', md5(e.data::text), 'libelle', left(x.file_name, 200), 'data', e.data)
      into v
      from public.ai_extractions e
      join public.dossier_documents x on x.id = e.document_id and x.deleted_at is null
      join public.dossiers d on d.id = e.dossier_id and d.deleted_at is null
     where e.document_id = p_ref::uuid and e.status = 'ok' and e.data is not null
       and exists (select 1 from public.ai_analyses a where a.dossier_id = e.dossier_id and a.review_status = 'published');
  elsif p_source = 'analyse' then
    select jsonb_build_object('user_id', a.user_id, 'dossier_id', a.dossier_id, 'document_id', null,
                              'version', 'r' || a.revision, 'libelle', 'Analyse du dossier', 'data', a.data)
      into v
      from public.ai_analyses a
      join public.dossiers d on d.id = a.dossier_id and d.deleted_at is null
     where a.dossier_id = p_ref::uuid and a.review_status = 'published'
     order by a.revision desc limit 1;
  end if;
  return v;
end $$;
revoke all on function public.max_index_source(text, text) from public, anon, authenticated;
grant execute on function public.max_index_source(text, text) to service_role;

-- Vecteurs posés par identifiant : [{ "id": uuid, "embedding": "[...]" }]. Sans pgvector : rien (0).
create or replace function public.max_index_vecteurs(p jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_type text := public.max_vecteur_type();
  v_n integer := 0;
begin
  if v_type is null or jsonb_typeof(p) is distinct from 'array' then return 0; end if;
  execute format($q$update public.max_chunks c set embedding = (x ->> 'embedding')::%s
                      from jsonb_array_elements($1) x
                     where c.id = (x ->> 'id')::uuid and x ->> 'embedding' is not null$q$, v_type) using p;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.max_index_vecteurs(jsonb) from public, anon, authenticated;
grant execute on function public.max_index_vecteurs(jsonb) to service_role;

-- Remplace TOUS les passages d'une source par ceux fournis (découpage fait par max-index, rag.ts) :
-- p_morceaux = [{ "texte", "page"?, "document_id"?, "libelle"?, "embedding"? }], 2 000 au plus.
-- Dédoublonnage par empreinte (md5 page|pièce|texte) : un passage identique n'est ni dupliqué ni re-vectorisé.
-- Les passages absents du nouveau jeu sont SUPPRIMÉS (avec leur vecteur). Source disparue : tout est supprimé.
-- Rend le nombre de passages de la source, ou -1 si la version fournie n'est plus la version courante.
create or replace function public.max_index_remplacer(p_source text, p_ref text, p_version text, p_morceaux jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_src jsonb;
  v_user uuid;
  v_dossier uuid;
  v_doc uuid;
  v_libelle text;
  v_vecteurs jsonb;
begin
  if p_source not in ('extraction', 'analyse', 'connaissance') or coalesce(p_ref, '') !~ '^[a-z0-9._-]{1,120}$'
     or coalesce(p_version, '') !~ '^[0-9A-Za-z.:+-]{1,64}$'
     or jsonb_typeof(p_morceaux) is distinct from 'array' or jsonb_array_length(p_morceaux) > 2000 then
    raise exception 'ENTREE_INVALIDE' using errcode = '22023';
  end if;
  if p_source <> 'connaissance' then
    v_src := public.max_index_source(p_source, p_ref);
    if v_src is null then
      delete from public.max_chunks where source = p_source and ref = p_ref;
      return 0;
    end if;
    if v_src ->> 'version' <> p_version then return -1; end if;
    v_user := (v_src ->> 'user_id')::uuid;
    v_dossier := (v_src ->> 'dossier_id')::uuid;
    v_doc := nullif(v_src ->> 'document_id', '')::uuid;
    v_libelle := v_src ->> 'libelle';
  end if;

  create temporary table if not exists max_rag_lot (empreinte text, texte text, page integer, document_id uuid, libelle text, embedding text) on commit drop;
  truncate max_rag_lot;
  insert into max_rag_lot
  select distinct on (n.empreinte) n.empreinte, n.texte, n.page, n.doc, n.lib, n.emb
    from (
      select md5(coalesce(m.page::text, '') || '|' || coalesce(m.doc::text, '') || '|' || m.texte) as empreinte, m.*
        from (
          select left(btrim(regexp_replace(coalesce(x ->> 'texte', ''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', ' ', 'g')), 1200) as texte,
                 case when (x ->> 'page') ~ '^[0-9]{1,6}$' and (x ->> 'page')::integer between 1 and 100000 then (x ->> 'page')::integer end as page,
                 case
                   when p_source = 'extraction' then v_doc
                   -- Analyse : la pièce citée doit être une pièce de CE dossier, hors corbeille (sinon aucune).
                   when p_source = 'analyse' and (x ->> 'document_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                     then (select dd.id from public.dossier_documents dd
                            where dd.id = (x ->> 'document_id')::uuid and dd.dossier_id = v_dossier and dd.deleted_at is null)
                 end as doc,
                 x ->> 'libelle' as lib,
                 case when jsonb_typeof(x -> 'embedding') = 'array' then (x -> 'embedding')::text end as emb
            from jsonb_array_elements(p_morceaux) x
        ) m
       where m.texte <> ''
    ) n
   order by n.empreinte;

  delete from public.max_chunks c
   where c.source = p_source and c.ref = p_ref
     and not exists (select 1 from max_rag_lot l where l.empreinte = c.empreinte);

  insert into public.max_chunks (user_id, dossier_id, document_id, source, ref, page, libelle, texte, empreinte, version)
  select v_user, v_dossier, l.document_id, p_source, p_ref, l.page,
         left(coalesce((select dd.file_name from public.dossier_documents dd where dd.id = l.document_id), nullif(btrim(l.libelle), ''), v_libelle), 200),
         l.texte, l.empreinte, p_version
    from max_rag_lot l
  on conflict (source, ref, empreinte) do update
     set version = excluded.version, libelle = excluded.libelle;

  select jsonb_agg(jsonb_build_object('id', c.id, 'embedding', l.embedding)) into v_vecteurs
    from max_rag_lot l join public.max_chunks c on c.source = p_source and c.ref = p_ref and c.empreinte = l.empreinte
   where l.embedding is not null;
  if v_vecteurs is not null then perform public.max_index_vecteurs(v_vecteurs); end if;

  return (select count(*)::integer from public.max_chunks where source = p_source and ref = p_ref);
end $$;
revoke all on function public.max_index_remplacer(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.max_index_remplacer(text, text, text, jsonb) to service_role;

-- Rattrapage par lots : sources à (ré)indexer — lecture réussie ou analyse publiée sans passages de SA version.
create or replace function public.max_index_a_faire(p_limit integer default 20)
returns table (source text, ref text) language sql stable security definer set search_path = public, pg_temp as $$
  (select 'extraction'::text, e.document_id::text
     from public.ai_extractions e
     join public.dossier_documents x on x.id = e.document_id and x.deleted_at is null
     join public.dossiers d on d.id = e.dossier_id and d.deleted_at is null
    where e.status = 'ok' and e.data is not null
      and exists (select 1 from public.ai_analyses a where a.dossier_id = e.dossier_id and a.review_status = 'published')
      and not exists (select 1 from public.max_chunks c
                       where c.source = 'extraction' and c.ref = e.document_id::text and c.version = md5(e.data::text))
    limit least(greatest(coalesce(p_limit, 20), 1), 200))
  union all
  (select 'analyse'::text, a.dossier_id::text
     from (select distinct on (a.dossier_id) a.dossier_id, a.revision
             from public.ai_analyses a join public.dossiers d on d.id = a.dossier_id and d.deleted_at is null
            where a.review_status = 'published' order by a.dossier_id, a.revision desc) a
    where not exists (select 1 from public.max_chunks c
                       where c.source = 'analyse' and c.ref = a.dossier_id::text and c.version = 'r' || a.revision)
    limit least(greatest(coalesce(p_limit, 20), 1), 200))
$$;
revoke all on function public.max_index_a_faire(integer) from public, anon, authenticated;
grant execute on function public.max_index_a_faire(integer) to service_role;

-- Passages encore sans vecteur (indexés quand aucun calcul de vecteur n'était disponible). Sans pgvector : aucun.
create or replace function public.max_index_sans_vecteur(p_limit integer default 50)
returns table (id uuid, texte text) language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.max_vecteur_type() is null then return; end if;
  return query execute 'select c.id, c.texte from public.max_chunks c where c.embedding is null order by c.created_at limit $1'
    using least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;
revoke all on function public.max_index_sans_vecteur(integer) from public, anon, authenticated;
grant execute on function public.max_index_sans_vecteur(integer) to service_role;

-- ── 4. Déclencheurs ────────────────────────────────────────────────────────────
-- Appel de max-index. Sans le secret « clairdossier_functions_url » (coffre) ou sans pg_net : aucun appel,
-- le rattrapage s'en chargera. Jamais bloquant pour l'écriture d'origine.
create or replace function public.max_index_appeler(p_body jsonb)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_url text;
  v_token text;
begin
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then return false; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_url using 'clairdossier_functions_url';
  if v_url is null or v_url !~ '^https://[a-z0-9.-]+/functions/v1$' then return false; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_token using 'clairdossier_ai_worker_token';
  perform net.http_post(
    url := v_url || '/max-index',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-token', coalesce(v_token, '')),
    body := p_body
  );
  return true;
exception when others then
  return false;
end $$;
revoke all on function public.max_index_appeler(jsonb) from public, anon, authenticated;

create or replace function public.max_rag_extraction_trg()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    delete from public.max_chunks where source = 'extraction' and ref = old.document_id::text;
    return old;
  end if;
  if new.status = 'ok' and new.data is not null then
    perform public.max_index_appeler(jsonb_build_object('source', 'extraction', 'ref', new.document_id));
  else
    delete from public.max_chunks where source = 'extraction' and ref = new.document_id::text;
  end if;
  return new;
end $$;
revoke all on function public.max_rag_extraction_trg() from public, anon, authenticated;
drop trigger if exists max_rag_extraction on public.ai_extractions;
create trigger max_rag_extraction after insert or update or delete on public.ai_extractions
  for each row execute function public.max_rag_extraction_trg();

-- Publication, dépublication, nouvelle révision : max-index réindexe la dernière analyse publiée (ou purge).
create or replace function public.max_rag_analyse_trg()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.review_status is not distinct from old.review_status and new.data is not distinct from old.data then
    return new;
  end if;
  -- Plus aucune analyse publiée : passages de l'analyse ET des lectures du dossier purgés ; publiée : lectures rattrapées.
  if not exists (select 1 from public.ai_analyses a where a.dossier_id = new.dossier_id and a.review_status = 'published') then
    delete from public.max_chunks where dossier_id = new.dossier_id and source in ('analyse', 'extraction');
  else
    perform public.max_index_appeler(jsonb_build_object('source', 'analyse', 'ref', new.dossier_id));
    perform public.max_index_appeler('{"action":"rattrapage"}'::jsonb);
  end if;
  return new;
end $$;
revoke all on function public.max_rag_analyse_trg() from public, anon, authenticated;
drop trigger if exists max_rag_analyse on public.ai_analyses;
create trigger max_rag_analyse after insert or update on public.ai_analyses
  for each row execute function public.max_rag_analyse_trg();

-- Pièce à la corbeille : ses passages (lecture ET éléments d'analyse qui la citent) sont supprimés ; restaurée : réindexée.
create or replace function public.max_rag_piece_trg()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.max_chunks where document_id = new.id;
  elsif new.deleted_at is null and old.deleted_at is not null then
    perform public.max_index_appeler(jsonb_build_object('source', 'extraction', 'ref', new.id));
  end if;
  return new;
end $$;
revoke all on function public.max_rag_piece_trg() from public, anon, authenticated;
drop trigger if exists max_rag_piece on public.dossier_documents;
create trigger max_rag_piece after update of deleted_at on public.dossier_documents
  for each row execute function public.max_rag_piece_trg();

-- Dossier à la corbeille : tous ses passages sont supprimés ; restauré : rattrapage.
create or replace function public.max_rag_dossier_trg()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.max_chunks where dossier_id = new.id;
  elsif new.deleted_at is null and old.deleted_at is not null then
    perform public.max_index_appeler('{"action":"rattrapage"}'::jsonb);
  end if;
  return new;
end $$;
revoke all on function public.max_rag_dossier_trg() from public, anon, authenticated;
drop trigger if exists max_rag_dossier on public.dossiers;
create trigger max_rag_dossier after update of deleted_at on public.dossiers
  for each row execute function public.max_rag_dossier_trg();

-- Rejeu : lectures indexées avant cette règle pour un dossier sans analyse publiée — passages DÉRIVÉS retirés
-- (les lectures d'origine ne sont pas touchées ; elles seront indexées à la publication).
delete from public.max_chunks c
 where c.source = 'extraction'
   and not exists (select 1 from public.ai_analyses a where a.dossier_id = c.dossier_id and a.review_status = 'published');

-- ── 5. Rattrapage périodique (si pg_cron) ──────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-max-index';
    perform cron.schedule('clairdossier-max-index', '*/15 * * * *', $cron$select public.max_index_appeler('{"action":"rattrapage"}'::jsonb)$cron$);
  end if;
end $$;
