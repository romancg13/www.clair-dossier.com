-- Recherche dans le texte des pièces, dans la base et sous les mêmes droits que les pièces.
-- EXIGE 20261230110000. Additive et rejouable.
-- Retour arrière : supabase/rollback/20261230130000_recherche_locale.down.sql
--
-- Recherche plein texte de PostgreSQL (dictionnaire français, sans accents), page par page : l'index
-- reste dans la base du client. Pas de vecteurs : rien d'autre à chiffrer, purger ou recalculer.

-- Une transaction longue en cours fait échouer la migration au lieu de bloquer le site derrière elle.
set local lock_timeout = '5s';

create table if not exists public.piece_textes (
  document_id uuid not null references public.dossier_documents (id) on delete cascade,
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  page integer not null check (page between 1 and 20000),
  texte text not null check (length(texte) <= 200000),
  recherche tsvector not null,
  enregistre_at timestamptz not null default now(),
  primary key (document_id, page)
);
create index if not exists piece_textes_recherche_idx on public.piece_textes using gin (recherche);
create index if not exists piece_textes_dossier_idx on public.piece_textes (dossier_id);
alter table public.piece_textes enable row level security;
revoke all on public.piece_textes from public, anon, authenticated;
grant select on public.piece_textes to authenticated;
grant select, insert, update, delete on public.piece_textes to service_role;
drop policy if exists "piece_textes_lecture" on public.piece_textes;
-- La pièce à la corbeille disparaît de la recherche tout de suite, avant toute purge.
-- ponytail: droit vérifié ligne à ligne, rapide sur UN dossier (seul usage actuel) ; environ 8 s sur 10 000 pièces sans
-- dossier précisé : à reprendre avant d'ouvrir une recherche générale.
create policy "piece_textes_lecture" on public.piece_textes for select
  using (public.dossier_droit(dossier_id, 'consulter')
         and exists (select 1 from public.dossiers d where d.id = piece_textes.dossier_id and d.deleted_at is null)
         and exists (select 1 from public.dossier_documents x where x.id = piece_textes.document_id and x.deleted_at is null));

create or replace function public.sans_accent(p text)
returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
  select regexp_replace(replace(replace(replace(normalize(lower(coalesce(p, '')), NFKD), 'œ', 'oe'), 'æ', 'ae'), '’', ' '), '[\u0300-\u036f]', '', 'g')
$$;
-- Deux formes : avec accents (la racine française de « licencié » en dépend) et sans (saisie rapide, OCR).
create or replace function public.texte_indexe(p text)
returns tsvector language sql immutable parallel safe set search_path = public, pg_temp as $$
  select to_tsvector('french', replace(normalize(lower(coalesce(p, '')), NFKC), '’', ' ')) || to_tsvector('french', public.sans_accent(p))
$$;

-- Écrit par le worker local seulement : remplace les pages de la pièce.
create or replace function public.piece_textes_enregistrer(p_document uuid, p_pages jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_dossier uuid;
  v_n integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if not public.installation_sur_site() then raise exception 'ANALYSE_LOCALE_ABSENTE' using errcode = '42501'; end if;
  if jsonb_typeof(p_pages) is distinct from 'array' then raise exception 'PAGES_INVALIDES'; end if;
  select dossier_id into v_dossier from public.dossier_documents where id = p_document and deleted_at is null;
  if v_dossier is null then return 0; end if;
  delete from public.piece_textes where document_id = p_document;
  insert into public.piece_textes (document_id, dossier_id, page, texte, recherche)
  select p_document, v_dossier, (x ->> 'page')::integer, left(x ->> 'texte', 200000),
         public.texte_indexe(left(x ->> 'texte', 200000))
    from jsonb_array_elements(p_pages) x where length(btrim(coalesce(x ->> 'texte', ''))) > 0
  on conflict (document_id, page) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.piece_textes_enregistrer(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.piece_textes_enregistrer(uuid, jsonb) to service_role;

-- SECURITY INVOKER : les droits de la personne filtrent les lignes AVANT tout extrait et tout score.
create or replace function public.rechercher_pieces(p_question text, p_dossier uuid default null, p_limite integer default 8)
returns table (document_id uuid, dossier_id uuid, page integer, extrait text, score real)
language sql stable security invoker set search_path = public, pg_temp as $$
  with mots as (
    -- Une question en français : un mot utile suffit, le classement favorise les pages qui en ont le plus.
    select to_tsquery('french', string_agg(m, ' | ')) as q
      from (select distinct m from regexp_split_to_table(
              replace(normalize(lower(left(coalesce(p_question, ''), 500)), NFKC), '’', ' ') || ' ' || public.sans_accent(left(p_question, 500)),
              '[^a-z0-9à-öø-ÿœæ]+') m where length(m) >= 2 limit 80) s
  ), pages as (
    select t.document_id, t.dossier_id, t.page, t.texte, mots.q, ts_rank_cd(t.recherche, mots.q, 1) as score
      from public.piece_textes t, mots
     where t.recherche @@ mots.q and (p_dossier is null or t.dossier_id = p_dossier)
     order by score desc, t.document_id, t.page
     limit greatest(1, least(coalesce(p_limite, 8), 8)) -- l'extrait relit chaque page trouvée : borné
  )
  -- Extrait : la fenêtre de la page qui répond le mieux, dans le texte d'origine (accents compris).
  select p.document_id, p.dossier_id, p.page, f.extrait, p.score
    from pages p cross join lateral (
      select btrim(substr(p.texte, g, 1200)) as extrait
        from generate_series(1, greatest(1, length(p.texte) - 400), 800) g
       order by ts_rank_cd(public.texte_indexe(substr(p.texte, g, 1200)), p.q) desc, g limit 1) f
   order by p.score desc, p.document_id, p.page
$$;
revoke execute on function public.rechercher_pieces(text, uuid, integer) from public, anon;
grant execute on function public.rechercher_pieces(text, uuid, integer) to authenticated;

-- Pièce déplacée : son texte la suit. Fichier remplacé : nouvelle lecture (l'ancien texte reste jusque-là, jamais effacé
-- d'avance : une réimportation à l'identique n'est pas relue).
create or replace function public.piece_textes_suivre()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.dossier_id is distinct from old.dossier_id then
    update public.piece_textes set dossier_id = new.dossier_id where document_id = new.id;
  end if;
  if new.file_path is distinct from old.file_path and new.kind = 'piece' and new.deleted_at is null then
    perform public.ai_enqueue(new.dossier_id, 'extract', new.id);
  end if;
  return null;
end;
$$;
revoke execute on function public.piece_textes_suivre() from public, anon, authenticated;
create or replace trigger piece_textes_suivre after update of file_path, dossier_id on public.dossier_documents
  for each row execute function public.piece_textes_suivre();
