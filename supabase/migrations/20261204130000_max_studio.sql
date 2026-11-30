-- Max Studio — documents de travail (artefacts) enregistrés dans le dossier, versionnés.
-- Additive et rejouable (table « if not exists », fonctions « or replace », policies recréées). Aucune donnée
-- existante n'est modifiée. Non installée en production à sa création.
-- Retour arrière : supabase/rollback/20261204130000_max_studio.down.sql
--
--   public.max_artefacts : une ligne = UNE version d'un document de travail (courrier, rapport, tableau,
--   chronologie, calendrier, formulaire). Les versions d'un même document partagent « serie » ; une version
--   n'est jamais modifiée (aucune policy update) : modifier = enregistrer la version suivante.
--   - contenu : JSON structuré validé par l'application (supabase/functions/_shared/intelligence/studio.ts) ;
--     ici : objet JSON, 200 000 octets au plus. Jamais exécuté.
--   - chemin : copie du fichier dans le bucket privé « documents », sous le dossier du titulaire
--     (<user_id>/<dossier_id>/max-studio/…) ; null si la copie n'a pas pu être déposée (le document reste
--     téléchargeable, il est regénéré depuis son contenu).
--   - RLS : le TITULAIRE seul (jamais un membre du compte, jamais un autre compte) ; le dossier doit lui
--     appartenir et ne pas être à la corbeille. Suppression en cascade avec le dossier et avec le compte.
--   - version attribuée par la base (1, 2, 3…) ; idempotence par clé (« idem ») pour la confirmation dans Max.
-- Dépend de : 20260615201942 (dossiers).

create table if not exists public.max_artefacts (
  id uuid primary key default gen_random_uuid(),
  serie uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  titre text not null check (char_length(btrim(titre)) between 1 and 160 and titre !~ '[[:cntrl:]]'),
  type text not null check (type in ('courrier', 'rapport', 'tableau', 'chronologie', 'calendrier', 'formulaire')),
  contenu jsonb not null check (jsonb_typeof(contenu) = 'object' and octet_length(contenu::text) <= 200000),
  version integer not null default 1 check (version between 1 and 1000),
  chemin text check (chemin is null or (char_length(chemin) <= 300 and chemin !~ '\.\.')),
  idem text check (idem is null or char_length(idem) <= 120),
  created_at timestamptz not null default now(),
  unique (serie, version)
);
create unique index if not exists max_artefacts_idem on public.max_artefacts (user_id, idem) where idem is not null;
create index if not exists max_artefacts_dossier on public.max_artefacts (dossier_id, serie, version desc);

alter table public.max_artefacts enable row level security;
drop policy if exists "max_artefacts_select_own" on public.max_artefacts;
create policy "max_artefacts_select_own" on public.max_artefacts for select using (auth.uid() = user_id);
drop policy if exists "max_artefacts_insert_own" on public.max_artefacts;
create policy "max_artefacts_insert_own" on public.max_artefacts for insert with check (
  auth.uid() = user_id
  and exists (select 1 from public.dossiers d where d.id = dossier_id and d.user_id = auth.uid() and d.deleted_at is null)
);
drop policy if exists "max_artefacts_delete_own" on public.max_artefacts;
create policy "max_artefacts_delete_own" on public.max_artefacts for delete using (auth.uid() = user_id);
revoke all on public.max_artefacts from anon;
revoke update on public.max_artefacts from authenticated;

-- Version suivante de la série, série cohérente (même titulaire, même dossier, même type), chemin sous le
-- dossier du titulaire, date de création posée par la base.
create or replace function public.max_artefacts_avant() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  premier public.max_artefacts%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('max_artefacts:' || new.serie::text));
  select * into premier from public.max_artefacts where serie = new.serie order by version limit 1;
  if found and (premier.user_id <> new.user_id or premier.dossier_id <> new.dossier_id or premier.type <> new.type) then
    raise exception 'SERIE_INVALIDE' using errcode = '23514';
  end if;
  new.version := coalesce((select max(version) from public.max_artefacts where serie = new.serie), 0) + 1;
  if new.chemin is not null and new.chemin not like new.user_id::text || '/' || new.dossier_id::text || '/max-studio/%' then
    raise exception 'CHEMIN_INVALIDE' using errcode = '23514';
  end if;
  new.titre := btrim(new.titre);
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.max_artefacts_avant() from public, anon, authenticated;
drop trigger if exists max_artefacts_avant on public.max_artefacts;
create trigger max_artefacts_avant before insert on public.max_artefacts for each row execute function public.max_artefacts_avant();
