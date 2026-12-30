-- Organisations, équipes, droits par dossier et journal d'accès. Additive et rejouable.
-- EXIGE 20261230100000 (coupure). Retour arrière : supabase/rollback/20261230110000_equipes_droits_journal.down.sql
--
-- Modèle :
--   * une organisation = le compte titulaire (propriétaire des dossiers) + ses membres ;
--   * rôles : titulaire (tout), admin (membres, équipes, droits ; aucun contenu sans droit), membre ;
--   * sept droits par dossier, donnés à une équipe ou à un membre : consulter, ajouter, modifier,
--     telecharger, partager, supprimer, gerer. Sans ligne, tout est refusé.
--   * une seule fonction décide : dossier_droit(dossier, droit). Elle est évaluée à chaque requête,
--     donc un retrait est effectif immédiatement ;
--   * les données gardent leur propriétaire (user_id = titulaire) et leur chemin de stockage.
--
-- Les politiques RESTRICTIVES « contenu_cloisonne » s'ajoutent (ET) aux politiques existantes : les
-- politiques d'administration de la plateforme ne donnent plus accès à aucun contenu de dossier, même
-- si une ancienne migration les recrée.

-- ── 1. Tables ────────────────────────────────────────────────────────────────
-- Une transaction longue en cours fait échouer la migration au lieu de bloquer le site derrière elle.
set local lock_timeout = '5s';

create table if not exists public.organisations (
  id uuid primary key default gen_random_uuid(),
  titulaire_id uuid not null unique references auth.users (id) on delete cascade,
  nom text not null check (length(btrim(nom)) between 1 and 160),
  created_at timestamptz not null default now()
);

create table if not exists public.organisation_membres (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and length(email) between 3 and 254 and position('@' in email) > 1),
  user_id uuid references auth.users (id) on delete cascade,
  role text not null default 'membre' check (role in ('admin', 'membre')),
  peut_creer boolean not null default false,
  statut text not null default 'invite' check (statut in ('invite', 'actif', 'retire')),
  invite_par uuid,
  invite_at timestamptz not null default now(),
  accepte_at timestamptz,
  retire_at timestamptz,
  check (statut <> 'actif' or user_id is not null)
);
create unique index if not exists organisation_membres_email_idx on public.organisation_membres (organisation_id, email) where statut <> 'retire';
create unique index if not exists organisation_membres_user_idx on public.organisation_membres (organisation_id, user_id) where statut = 'actif';
create index if not exists organisation_membres_actif_idx on public.organisation_membres (user_id) where statut = 'actif';

create table if not exists public.equipes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  nom text not null check (length(btrim(nom)) between 1 and 80),
  priorite smallint not null default 2 check (priorite between 1 and 3), -- 1 haute, 2 normale, 3 basse
  created_at timestamptz not null default now()
);
create unique index if not exists equipes_nom_idx on public.equipes (organisation_id, lower(btrim(nom)));

create table if not exists public.equipe_membres (
  equipe_id uuid not null references public.equipes (id) on delete cascade,
  membre_id uuid not null references public.organisation_membres (id) on delete cascade,
  primary key (equipe_id, membre_id)
);
create index if not exists equipe_membres_membre_idx on public.equipe_membres (membre_id);

create table if not exists public.dossier_droits (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  equipe_id uuid references public.equipes (id) on delete cascade,
  membre_id uuid references public.organisation_membres (id) on delete cascade,
  droits text[] not null,
  accorde_par uuid,
  accorde_at timestamptz not null default now(),
  check (num_nonnulls(equipe_id, membre_id) = 1),
  check (droits <@ array['consulter', 'ajouter', 'modifier', 'telecharger', 'partager', 'supprimer', 'gerer'] and 'consulter' = any (droits))
);
create unique index if not exists dossier_droits_equipe_idx on public.dossier_droits (dossier_id, equipe_id) where equipe_id is not null;
create unique index if not exists dossier_droits_membre_idx on public.dossier_droits (dossier_id, membre_id) where membre_id is not null;
create index if not exists dossier_droits_par_equipe_idx on public.dossier_droits (equipe_id);
create index if not exists dossier_droits_par_membre_idx on public.dossier_droits (membre_id);

alter table public.dossiers add column if not exists priorite_traitement smallint check (priorite_traitement is null or priorite_traitement between 1 and 3);

-- Un collaborateur qui part ne doit ni bloquer la suppression de son compte ni effacer le dossier.
alter table public.dossier_documents drop constraint if exists dossier_documents_deleted_by_fkey;
alter table public.dossier_documents add constraint dossier_documents_deleted_by_fkey foreign key (deleted_by) references auth.users (id) on delete set null;
alter table public.dossiers drop constraint if exists dossiers_deleted_by_fkey;
alter table public.dossiers add constraint dossiers_deleted_by_fkey foreign key (deleted_by) references auth.users (id) on delete set null;
-- Moindre privilège : un compte d'exploitation ajouté sans précision n'est pas super administrateur.
alter table public.app_admins alter column role set default 'support';

-- ── 2. Journal d'accès : ajout seul, chaîné par organisation ─────────────────
-- Aucun contenu de pièce, aucun titre, aucun nom de fichier : des identifiants techniques.
create table if not exists public.journal_acces (
  titulaire_id uuid not null,
  rang bigint not null check (rang > 0),
  at timestamptz not null,
  acteur_id uuid,
  acteur_nom text,
  acteur_type text not null check (acteur_type in ('titulaire', 'membre', 'support', 'systeme')),
  action text not null check (length(action) between 3 and 60),
  ressource_type text not null check (length(ressource_type) between 3 and 40),
  ressource_id uuid,
  resultat text not null check (resultat in ('accorde', 'refuse', 'information')),
  motif text check (motif is null or length(motif) <= 300),
  acces_id uuid,
  empreinte_precedente text not null,
  empreinte text not null,
  primary key (titulaire_id, rang)
);
create index if not exists journal_acces_date_idx on public.journal_acces (titulaire_id, at desc);
-- Point de reprise laissé par la purge de conservation.
create table if not exists public.journal_ancres (
  titulaire_id uuid primary key,
  rang bigint not null,
  empreinte text not null,
  purge_at timestamptz not null default now()
);

create or replace function public.journal_intangible()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' and current_setting('clairdossier.purge_journal', true) = 'conservation' then return old; end if;
  raise exception 'JOURNAL_INTANGIBLE' using errcode = '42501';
end;
$$;
revoke execute on function public.journal_intangible() from public, anon, authenticated;
drop trigger if exists journal_intangible on public.journal_acces;
create trigger journal_intangible before update or delete on public.journal_acces
  for each row execute function public.journal_intangible();
drop trigger if exists journal_intangible_vidage on public.journal_acces;
create trigger journal_intangible_vidage before truncate on public.journal_acces
  for each statement execute function public.journal_intangible();

create or replace function public.journal_empreinte(j public.journal_acces)
returns text language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(jsonb_build_array(
    j.titulaire_id, j.rang, extract(epoch from j.at)::numeric, j.acteur_id, j.acteur_nom, j.acteur_type, j.action,
    j.ressource_type, j.ressource_id, j.resultat, j.motif, j.acces_id, j.empreinte_precedente)::text, 'UTF8')), 'hex')
$$;
revoke execute on function public.journal_empreinte(public.journal_acces) from public, anon, authenticated;

create or replace function public.nom_acteur(p_user uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select nullif(btrim(p.full_name), '') from public.profiles p where p.id = p_user),
                  (select u.email from auth.users u where u.id = p_user), 'compte supprimé')
$$;
revoke execute on function public.nom_acteur(uuid) from public, anon, authenticated;

-- Seule porte d'écriture. Une erreur ici annule l'action en cours : pas de trace, pas d'accès.
create or replace function public.journal_ecrire(
  p_titulaire uuid, p_acteur_type text, p_action text, p_ressource_type text, p_ressource uuid,
  p_resultat text, p_motif text default null, p_acces uuid default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  j public.journal_acces;
  v_acteur uuid := case when p_acteur_type = 'systeme' then null else auth.uid() end;
begin
  if p_titulaire is null then raise exception 'JOURNAL_SANS_ORGANISATION'; end if;
  perform pg_advisory_xact_lock(hashtextextended('clairdossier:journal:' || p_titulaire::text, 0));
  select a.rang, a.empreinte into j.rang, j.empreinte_precedente from public.journal_acces a
   where a.titulaire_id = p_titulaire order by a.rang desc limit 1;
  if j.rang is null then
    select a.rang, a.empreinte into j.rang, j.empreinte_precedente from public.journal_ancres a where a.titulaire_id = p_titulaire;
  end if;
  j.titulaire_id := p_titulaire;
  j.rang := coalesce(j.rang, 0) + 1;
  j.empreinte_precedente := coalesce(j.empreinte_precedente, '');
  j.at := clock_timestamp();
  j.acteur_id := v_acteur;
  j.acteur_nom := case when v_acteur is not null then left(public.nom_acteur(v_acteur), 200) end;
  j.acteur_type := p_acteur_type;
  j.action := p_action;
  j.ressource_type := p_ressource_type;
  j.ressource_id := p_ressource;
  j.resultat := p_resultat;
  j.motif := left(p_motif, 300);
  j.acces_id := p_acces;
  j.empreinte := public.journal_empreinte(j);
  insert into public.journal_acces select (j).*;
end;
$$;
revoke execute on function public.journal_ecrire(uuid, text, text, text, uuid, text, text, uuid) from public, anon, authenticated, service_role;

-- ── 3. Décision ──────────────────────────────────────────────────────────────
create or replace function public.compte_utilisable()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.suspended_at is not null)
$$;
revoke execute on function public.compte_utilisable() from public, anon, authenticated;

-- 'titulaire' | 'admin' | 'membre' | null, pour l'appelant.
create or replace function public.organisation_role(p_titulaire uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when auth.uid() is null then null
    when auth.uid() = p_titulaire then 'titulaire'
    else (select m.role from public.organisations o join public.organisation_membres m on m.organisation_id = o.id
           where o.titulaire_id = p_titulaire and m.user_id = auth.uid() and m.statut = 'actif' and public.compte_utilisable())
  end
$$;
revoke execute on function public.organisation_role(uuid) from public, anon;
grant execute on function public.organisation_role(uuid) to authenticated, service_role;

create or replace function public.organisation_gere(p_titulaire uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.organisation_role(p_titulaire) in ('titulaire', 'admin'), false)
$$;
revoke execute on function public.organisation_gere(uuid) from public, anon;
grant execute on function public.organisation_gere(uuid) to authenticated, service_role;

create or replace function public.organisation_peut_creer(p_titulaire uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.organisations o join public.organisation_membres m on m.organisation_id = o.id
                  where o.titulaire_id = p_titulaire and m.user_id = auth.uid() and m.statut = 'actif' and m.peut_creer)
     and public.compte_utilisable()
$$;
revoke execute on function public.organisation_peut_creer(uuid) from public, anon;
grant execute on function public.organisation_peut_creer(uuid) to authenticated, service_role;

-- LA décision. Le support et l'administration de la plateforme n'y figurent pas, volontairement.
create or replace function public.dossier_droit(p_dossier uuid, p_droit text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (
    select 1 from public.dossiers d where d.id = p_dossier and (
      d.user_id = auth.uid()
      or (public.compte_utilisable() and exists (
        select 1
          from public.organisations o
          join public.organisation_membres m on m.organisation_id = o.id and m.user_id = auth.uid() and m.statut = 'actif'
          join public.dossier_droits r on r.dossier_id = d.id
         where o.titulaire_id = d.user_id
           and p_droit = any (r.droits)
           and (d.deleted_at is null or 'supprimer' = any (r.droits))
           and (r.membre_id = m.id
                or exists (select 1 from public.equipe_membres em join public.equipes e on e.id = em.equipe_id
                            where em.equipe_id = r.equipe_id and em.membre_id = m.id and e.organisation_id = o.id))))))
$$;
revoke execute on function public.dossier_droit(uuid, text) from public, anon;
grant execute on function public.dossier_droit(uuid, text) to authenticated, service_role;

create or replace function public.dossier_titulaire(p_dossier uuid)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select user_id from public.dossiers where id = p_dossier and public.dossier_droit(id, 'consulter')
$$;
revoke execute on function public.dossier_titulaire(uuid) from public, anon;
grant execute on function public.dossier_titulaire(uuid) to authenticated, service_role;

-- L'appelant gère les accès de l'organisation à laquelle appartient ce dossier.
create or replace function public.dossier_gere(p_dossier uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.dossiers d where d.id = p_dossier and public.organisation_gere(d.user_id))
$$;
revoke execute on function public.dossier_gere(uuid) from public, anon;
grant execute on function public.dossier_gere(uuid) to authenticated, service_role;

-- Chemin « <titulaire>/<dossier>/<fichier> » : le droit porte sur le dossier du 2e segment.
create or replace function public.fichier_droit(p_nom text, p_droit text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text[] := string_to_array(coalesce(p_nom, ''), '/');
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if array_length(v, 1) < 3 or v[1] !~ uuid_re or v[2] !~ uuid_re or '..' = any (v) or '' = any (v) then return false; end if;
  return public.dossier_titulaire(v[2]::uuid) = v[1]::uuid and public.dossier_droit(v[2]::uuid, p_droit);
end;
$$;
revoke execute on function public.fichier_droit(text, text) from public, anon;
grant execute on function public.fichier_droit(text, text) to authenticated, service_role;

-- ── 4. Politiques ────────────────────────────────────────────────────────────
-- 4.1 Dossiers
drop policy if exists "contenu_cloisonne_lecture" on public.dossiers;
create policy "contenu_cloisonne_lecture" on public.dossiers as restrictive for select
  using (auth.uid() = user_id or public.dossier_droit(id, 'consulter')
         or (created_by = auth.uid() and created_at = now() and public.organisation_peut_creer(user_id)));
drop policy if exists "contenu_cloisonne_ajout" on public.dossiers;
create policy "contenu_cloisonne_ajout" on public.dossiers as restrictive for insert
  with check (auth.uid() = user_id or public.organisation_peut_creer(user_id));
drop policy if exists "contenu_cloisonne_maj" on public.dossiers;
create policy "contenu_cloisonne_maj" on public.dossiers as restrictive for update
  using (auth.uid() = user_id or public.dossier_droit(id, 'modifier') or public.dossier_droit(id, 'supprimer'))
  with check (auth.uid() = user_id or public.dossier_droit(id, 'modifier') or public.dossier_droit(id, 'supprimer'));
drop policy if exists "contenu_cloisonne_effacement" on public.dossiers;
create policy "contenu_cloisonne_effacement" on public.dossiers as restrictive for delete using (auth.uid() = user_id);

drop policy if exists "dossiers_select_equipe" on public.dossiers;
-- Second terme : la ligne que le collaborateur est en train de créer (même transaction seulement).
create policy "dossiers_select_equipe" on public.dossiers for select
  using (public.dossier_droit(id, 'consulter')
         or (created_by = auth.uid() and created_at = now() and public.organisation_peut_creer(user_id)));
drop policy if exists "dossiers_insert_equipe" on public.dossiers;
create policy "dossiers_insert_equipe" on public.dossiers for insert with check (public.organisation_peut_creer(user_id));
drop policy if exists "dossiers_update_equipe" on public.dossiers;
create policy "dossiers_update_equipe" on public.dossiers for update
  using (public.dossier_droit(id, 'modifier') or public.dossier_droit(id, 'supprimer'))
  with check (public.dossier_droit(id, 'modifier') or public.dossier_droit(id, 'supprimer'));

-- 4.2 Tables rattachées à un dossier : lecture = consulter ; écriture selon le droit.
do $$
declare t record;
begin
  for t in select * from (values
      -- table,               ajout,       modification, effacement (null = aucun ajout de droit)
      ('dossier_documents',  'ajouter',   'modifier',   null),
      ('dossier_deadlines',  'modifier',  'modifier',   'modifier'),
      ('dossier_events',     'ajouter',   null,         null),
      ('dossier_submissions', null,       null,         null),
      ('ai_extractions',     null,        null,         null),
      ('ai_analyses',        null,        null,         null),
      ('ai_event_overrides', 'modifier',  null,         null),
      ('ai_jobs',            null,        null,         null),
      ('inbound_emails',     null,        null,         null),
      ('inbound_addresses',  null,        null,         null)
    ) as v(nom, ajout, maj, effacement)
  loop
    continue when to_regclass('public.' || t.nom) is null;
    execute format('drop policy if exists "contenu_cloisonne" on public.%I', t.nom);
    execute format('create policy "contenu_cloisonne" on public.%I as restrictive for all
      using ((dossier_id is null and auth.uid() = user_id) or public.dossier_droit(dossier_id, ''consulter''))
      with check (public.dossier_droit(dossier_id, ''consulter''))', t.nom);
    execute format('drop policy if exists "equipe_lecture" on public.%I', t.nom);
    execute format('create policy "equipe_lecture" on public.%I for select using (public.dossier_droit(dossier_id, ''consulter''))', t.nom);
    execute format('drop policy if exists "equipe_ajout" on public.%I', t.nom);
    if t.ajout is not null then
      execute format('create policy "equipe_ajout" on public.%I for insert
        with check (user_id = public.dossier_titulaire(dossier_id) and public.dossier_droit(dossier_id, %L))', t.nom, t.ajout);
    end if;
    execute format('drop policy if exists "equipe_maj" on public.%I', t.nom);
    if t.maj is not null then
      execute format('create policy "equipe_maj" on public.%1$I for update
        using (public.dossier_droit(dossier_id, %2$L) or public.dossier_droit(dossier_id, ''supprimer''))
        with check (user_id = public.dossier_titulaire(dossier_id)
                    and (public.dossier_droit(dossier_id, %2$L) or public.dossier_droit(dossier_id, ''supprimer'')))', t.nom, t.maj);
    end if;
    execute format('drop policy if exists "equipe_effacement" on public.%I', t.nom);
    if t.effacement is not null then
      execute format('create policy "equipe_effacement" on public.%I for delete using (public.dossier_droit(dossier_id, %L))', t.nom, t.effacement);
    end if;
  end loop;
end $$;
-- Une échéance n'a pas de corbeille : « supprimer » seul ne permet pas de la déplacer ni de la solder.
alter policy "equipe_maj" on public.dossier_deadlines
  using (public.dossier_droit(dossier_id, 'modifier'))
  with check (user_id = public.dossier_titulaire(dossier_id) and public.dossier_droit(dossier_id, 'modifier'));
-- L'adresse de dépôt vaut droit d'ajout : le titulaire seul la lit.
alter policy "equipe_lecture" on public.inbound_addresses using (auth.uid() = user_id);

-- 4.3 Conversations de l'assistant : l'auteur seul, et seulement tant qu'il a accès au dossier.
drop policy if exists "contenu_cloisonne" on public.assistant_turns;
create policy "contenu_cloisonne" on public.assistant_turns as restrictive for all
  using (auth.uid() = user_id and public.dossier_droit(dossier_id, 'consulter'))
  with check (auth.uid() = user_id and public.dossier_droit(dossier_id, 'consulter'));
drop policy if exists "equipe_ajout" on public.assistant_turns;
create policy "equipe_ajout" on public.assistant_turns for insert
  with check (auth.uid() = user_id and public.dossier_droit(dossier_id, 'consulter'));

-- 4.4 Manifeste d'essai (empreintes de pièces) : le titulaire seul.
do $$
begin
  if to_regclass('public.trial_slots') is null then return; end if; -- essais non installés sur cette base
  drop policy if exists "contenu_cloisonne" on public.trial_slots;
  create policy "contenu_cloisonne" on public.trial_slots as restrictive for all
    using (exists (select 1 from public.trial_accounts a where a.id = trial_id and a.user_id = auth.uid()));
end $$;

-- 4.5 Fichiers. Lecture directe : titulaire seul ; équipe et support passent par la fonction « fichier »,
-- qui recontrôle le droit à chaque lecture (un lien signé, lui, survivrait au retrait du droit).
drop policy if exists "contenu_cloisonne_lecture" on storage.objects;
create policy "contenu_cloisonne_lecture" on storage.objects as restrictive for select
  using (bucket_id <> 'documents' or auth.uid()::text = (storage.foldername(name))[1]);
drop policy if exists "contenu_cloisonne_ajout" on storage.objects;
create policy "contenu_cloisonne_ajout" on storage.objects as restrictive for insert
  with check (bucket_id <> 'documents' or auth.uid()::text = (storage.foldername(name))[1] or public.fichier_droit(name, 'ajouter'));
drop policy if exists "contenu_cloisonne_maj" on storage.objects;
create policy "contenu_cloisonne_maj" on storage.objects as restrictive for update using (bucket_id <> 'documents');
drop policy if exists "contenu_cloisonne_effacement" on storage.objects;
create policy "contenu_cloisonne_effacement" on storage.objects as restrictive for delete
  using (bucket_id <> 'documents' or auth.uid()::text = (storage.foldername(name))[1]);
drop policy if exists "docs_storage_insert_equipe" on storage.objects;
create policy "docs_storage_insert_equipe" on storage.objects for insert
  with check (bucket_id = 'documents' and public.fichier_droit(name, 'ajouter'));

-- 4.6 Tables d'organisation : lecture par les gestionnaires ; un membre voit sa propre ligne et ses équipes.
alter table public.organisations enable row level security;
alter table public.organisation_membres enable row level security;
alter table public.equipes enable row level security;
alter table public.equipe_membres enable row level security;
alter table public.dossier_droits enable row level security;
alter table public.journal_acces enable row level security;
alter table public.journal_ancres enable row level security;
revoke all on public.organisations, public.organisation_membres, public.equipes, public.equipe_membres,
  public.dossier_droits, public.journal_acces, public.journal_ancres from public, anon, authenticated, service_role;
grant select on public.organisations, public.organisation_membres, public.equipes, public.equipe_membres,
  public.dossier_droits, public.journal_acces to authenticated;

create or replace function public.organisation_titulaire(p_organisation uuid)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select o.titulaire_id from public.organisations o
   where o.id = p_organisation and public.organisation_role(o.titulaire_id) is not null
$$;
revoke execute on function public.organisation_titulaire(uuid) from public, anon;
grant execute on function public.organisation_titulaire(uuid) to authenticated;

create or replace function public.equipe_de_membre(p_equipe uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.equipe_membres em join public.organisation_membres m on m.id = em.membre_id
                  where em.equipe_id = p_equipe and m.user_id = auth.uid() and m.statut = 'actif')
$$;
revoke execute on function public.equipe_de_membre(uuid) from public, anon;
grant execute on function public.equipe_de_membre(uuid) to authenticated;

create or replace function public.equipe_gere(p_equipe uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.equipes e join public.organisations o on o.id = e.organisation_id
                  where e.id = p_equipe and public.organisation_gere(o.titulaire_id))
$$;
revoke execute on function public.equipe_gere(uuid) from public, anon;
grant execute on function public.equipe_gere(uuid) to authenticated;

drop policy if exists "organisations_lecture" on public.organisations;
create policy "organisations_lecture" on public.organisations for select using (public.organisation_role(titulaire_id) is not null);
drop policy if exists "membres_lecture" on public.organisation_membres;
create policy "membres_lecture" on public.organisation_membres for select
  using (user_id = auth.uid() or public.organisation_gere(public.organisation_titulaire(organisation_id)));
drop policy if exists "equipes_lecture" on public.equipes;
create policy "equipes_lecture" on public.equipes for select
  using (public.organisation_gere(public.organisation_titulaire(organisation_id)) or public.equipe_de_membre(id));
drop policy if exists "equipe_membres_lecture" on public.equipe_membres;
create policy "equipe_membres_lecture" on public.equipe_membres for select using (public.equipe_gere(equipe_id));
drop policy if exists "dossier_droits_lecture" on public.dossier_droits;
create policy "dossier_droits_lecture" on public.dossier_droits for select
  using (public.dossier_gere(dossier_id) or public.dossier_droit(dossier_id, 'gerer') or public.dossier_droit(dossier_id, 'partager'));
drop policy if exists "journal_lecture" on public.journal_acces;
create policy "journal_lecture" on public.journal_acces for select using (public.organisation_gere(titulaire_id));

-- ── 5. Déclencheurs ──────────────────────────────────────────────────────────
-- 5.1 Création par un collaborateur : le dossier appartient à l'organisation, pas à la personne.
create or replace function public.dossiers_a_equipe()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_titulaire uuid;
  v_libres text[];
begin
  if v_actor is null then return new; end if;
  if tg_op = 'INSERT' then
    -- Qui a déjà ses propres dossiers garde les suivants : rejoindre une société ne les lui cède jamais.
    if new.user_id = v_actor and not exists (select 1 from public.organisations o where o.titulaire_id = v_actor)
       and not exists (select 1 from public.dossiers d where d.user_id = v_actor) then
      select min(o.titulaire_id::text)::uuid into v_titulaire
        from public.organisations o join public.organisation_membres m on m.organisation_id = o.id
       where m.user_id = v_actor and m.statut = 'actif' and m.peut_creer
      having count(*) = 1;
      new.user_id := coalesce(v_titulaire, new.user_id);
    end if;
    if new.user_id <> v_actor then new.created_at := now(); end if;
    if not public.organisation_gere(new.user_id) then new.priorite_traitement := null; end if;
    return new;
  end if;
  if not public.organisation_gere(old.user_id) then new.priorite_traitement := old.priorite_traitement; end if;
  if v_actor <> old.user_id and (not coalesce(public.is_admin(), false) or public.organisation_role(old.user_id) is not null)
     and not public.organisation_gere(old.user_id) and not public.dossier_droit(old.id, 'modifier') then
    -- Droit « supprimer » seul : la corbeille, rien d'autre (et le suivi, pour l'exploitation de la plateforme).
    v_libres := array['deleted_at', 'deleted_by', 'delete_reason', 'updated_at']
      || case when public.is_admin() then array['status', 'submitted_at', 'current_step', 'taken_by', 'taken_at', 'admin_seen_at'] else '{}'::text[] end;
    if (to_jsonb(new) - v_libres) is distinct from (to_jsonb(old) - v_libres) then
      raise exception 'DROIT_INSUFFISANT' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.dossiers_a_equipe() from public, anon, authenticated;
drop trigger if exists a_dossiers_equipe on public.dossiers;
create trigger a_dossiers_equipe before insert or update on public.dossiers
  for each row execute function public.dossiers_a_equipe();

create or replace function public.dossiers_droits_createur()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.created_by is null or new.created_by = new.user_id then return null; end if;
  insert into public.dossier_droits (dossier_id, membre_id, droits, accorde_par)
  select new.id, m.id, array['consulter', 'ajouter', 'modifier', 'telecharger', 'partager', 'supprimer'], new.created_by
    from public.organisations o join public.organisation_membres m on m.organisation_id = o.id
   where o.titulaire_id = new.user_id and m.user_id = new.created_by and m.statut = 'actif'
  on conflict do nothing;
  return null;
end;
$$;
revoke execute on function public.dossiers_droits_createur() from public, anon, authenticated;
drop trigger if exists dossiers_droits_createur on public.dossiers;
create trigger dossiers_droits_createur after insert on public.dossiers
  for each row execute function public.dossiers_droits_createur();

-- 5.2 dossiers_guard : dernière définition (20260919120000), étendue aux droits d'équipe.
-- Trois différences, marquées ÉQUIPE.
create or replace function public.dossiers_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_admin boolean := coalesce(public.is_admin(), false);
  v_admin_console boolean := coalesce(public.admin_aal2(), false);
  v_super_delete boolean := coalesce(public.super_admin_aal2(), false);
  v_ent record;
  v_recent integer;
begin
  if tg_op = 'INSERT' then
    new.submitted_at := null;
    new.admin_seen_at := null;
    new.taken_by := null;
    new.taken_at := null;
    new.created_by := coalesce(v_actor, new.user_id);
    if not v_admin_console then
      new.current_step := null;
    end if;
    if not v_super_delete then
      new.deleted_at := null;
      new.deleted_by := null;
      new.delete_reason := null;
    end if;
  else
    new.submitted_at := old.submitted_at;
    -- Inchangé, sauf si ce compte n'existe plus : la clé étrangère doit pouvoir le vider.
    new.created_by := (select u.id from auth.users u where u.id = old.created_by);
    new.client_request_id := old.client_request_id;
    new.user_id := old.user_id;
    if not v_admin_console then
      new.admin_seen_at := old.admin_seen_at;
      new.taken_by := (select u.id from auth.users u where u.id = old.taken_by);
      new.taken_at := old.taken_at;
      new.current_step := old.current_step;
    end if;
    if not v_super_delete then
      -- ÉQUIPE : un collaborateur ayant le droit « supprimer » agit comme le titulaire sur la corbeille.
      if v_actor is not null and public.dossier_droit(old.id, 'supprimer')
         and old.deleted_at is null and new.deleted_at is not null then
        new.deleted_at := now();
        new.deleted_by := v_actor;
        new.delete_reason := left(nullif(btrim(coalesce(new.delete_reason, '')), ''), 300);
      -- ÉQUIPE : le titulaire restaure tout ce qui est dans SA corbeille, même après le départ de la personne.
      elsif v_actor is not null and public.dossier_droit(old.id, 'supprimer')
         and old.deleted_at is not null and new.deleted_at is null
         and (old.deleted_by = v_actor or v_actor = old.user_id) then
        new.deleted_by := null;
        new.delete_reason := null;
      else
        new.deleted_at := old.deleted_at;
        new.deleted_by := (select u.id from auth.users u where u.id = old.deleted_by);
        new.delete_reason := old.delete_reason;
      end if;
    end if;
  end if;

  -- Première validation (sortie de l'état brouillon) : contrôle et consommation.
  if new.status in ('complete', 'transmis', 'en-cours', 'valide') and new.submitted_at is null then
    perform pg_advisory_xact_lock(hashtextextended('clairdossier:quota:' || new.user_id::text, 0));

    if not v_admin and v_actor is not null then
      -- ÉQUIPE : validation par un collaborateur habilité ; le quota reste celui de l'organisation.
      if v_actor <> new.user_id
         and not (case when tg_op = 'INSERT' then public.organisation_peut_creer(new.user_id)
                       else public.dossier_droit(new.id, 'modifier') end) then
        raise exception using errcode = '42501', message = 'FORBIDDEN';
      end if;

      if not exists (select 1 from auth.users u where u.id = v_actor and u.email_confirmed_at is not null) then
        raise exception using errcode = 'P0001', message = 'EMAIL_NOT_VERIFIED';
      end if;

      select count(*) into v_recent
      from public.dossier_submissions ds
      where ds.user_id = new.user_id and ds.submitted_at > now() - interval '10 minutes';
      if v_recent >= 10 then
        raise exception using errcode = 'P0001', message = 'RATE_LIMITED';
      end if;

      select * into v_ent from public.dossier_entitlement(new.user_id);
      if v_ent.blocked_reason is not null then
        raise exception using errcode = 'P0001', message = 'SUBMISSION_BLOCKED',
          detail = v_ent.blocked_reason;
      end if;
      if v_ent.applies and not v_ent.unlimited and v_ent.dossier_limit is not null
         and v_ent.used >= v_ent.dossier_limit then
        raise exception using errcode = 'P0001', message = 'DOSSIER_QUOTA_EXCEEDED',
          detail = json_build_object(
            'limit', v_ent.dossier_limit,
            'used', v_ent.used,
            'period_end', v_ent.period_end
          )::text;
      end if;
    end if;

    new.submitted_at := now();
  end if;

  return new;
end;
$$;

-- 5.3 Lignes d'un dossier écrites par un collaborateur : le propriétaire reste le titulaire.
create or replace function public.a_ligne_equipe()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then return new; end if;
  if tg_op = 'INSERT' then
    if new.user_id = v_actor and public.dossier_droit(new.dossier_id, 'consulter') then
      new.user_id := public.dossier_titulaire(new.dossier_id);
    end if;
    -- Une seconde ligne vers le même fichier rouvrirait une pièce mise à la corbeille.
    if tg_table_name = 'dossier_documents' and new.user_id <> v_actor
       and exists (select 1 from public.dossier_documents x where x.file_path = to_jsonb(new) ->> 'file_path') then
      raise exception 'CHEMIN_DEJA_UTILISE' using errcode = '42501';
    end if;
  elsif v_actor <> old.user_id then
    -- Un collaborateur ne déplace pas une ligne d'un dossier à l'autre.
    new.user_id := old.user_id;
    new.dossier_id := old.dossier_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.a_ligne_equipe() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['dossier_documents', 'dossier_deadlines', 'dossier_events', 'ai_event_overrides'] loop
    execute format('drop trigger if exists a_ligne_equipe on public.%I', t);
    execute format('create trigger a_ligne_equipe before insert or update on public.%I for each row execute function public.a_ligne_equipe()', t);
  end loop;
end $$;

-- 5.4 Pièces : garde du 20261130160000, chemin rapporté au titulaire et droits par geste.
create or replace function public.dossier_documents_client_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_prefixe text;
begin
  -- L'exploitation de la plateforme garde ses gestes de relecture, sauf là où elle est simple collaboratrice.
  if auth.uid() is null or (coalesce(public.is_admin(), false)
     and coalesce(public.organisation_role(public.dossier_titulaire(new.dossier_id)), 'titulaire') = 'titulaire') then return new; end if;
  if tg_op = 'INSERT' then
    if new.kind = 'deliverable' then
      raise exception 'LIVRABLE_RESERVE' using errcode = '42501';
    end if;
    new.generated_by := null;
    new.ai_revision := null;
    new.review_status := null;
  else
    new.generated_by := old.generated_by;
    new.ai_revision := old.ai_revision;
    new.review_status := old.review_status;
    new.kind := old.kind;
    if auth.uid() <> old.user_id then
      new.file_path := old.file_path;
      if new.deleted_at is distinct from old.deleted_at then
        if not public.dossier_droit(old.dossier_id, 'supprimer') then raise exception 'DROIT_INSUFFISANT' using errcode = '42501'; end if;
        new.deleted_by := case when new.deleted_at is null then null else auth.uid() end;
      else
        new.deleted_by := old.deleted_by;
      end if;
      if (to_jsonb(new) - array['deleted_at', 'deleted_by']) is distinct from (to_jsonb(old) - array['deleted_at', 'deleted_by'])
         and not public.dossier_droit(old.dossier_id, 'modifier') then
        raise exception 'DROIT_INSUFFISANT' using errcode = '42501';
      end if;
    end if;
  end if;
  v_prefixe := case when new.user_id = auth.uid() then auth.uid()::text || '/'
                    else new.user_id::text || '/' || new.dossier_id::text || '/' end;
  if (tg_op = 'INSERT' or new.file_path is distinct from old.file_path)
     and (not coalesce(starts_with(new.file_path, v_prefixe), false) or new.file_path like '%/../%') then
    raise exception 'CHEMIN_HORS_ESPACE' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 5.5 Clôture et réouverture pilotent le moteur : réservées au droit « modifier ».
create or replace function public.dossier_events_equipe()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and auth.uid() <> new.user_id and new.type in ('dossier_cloture', 'dossier_rouvert')
     and not public.dossier_droit(new.dossier_id, 'modifier') then
    raise exception 'DROIT_INSUFFISANT' using errcode = '42501';
  end if;
  -- Un collaborateur n'antidate pas l'historique du dossier.
  if auth.uid() is not null and auth.uid() <> new.user_id then new.created_at := now(); end if;
  return new;
end;
$$;
revoke execute on function public.dossier_events_equipe() from public, anon, authenticated;
drop trigger if exists b_dossier_events_equipe on public.dossier_events;
create trigger b_dossier_events_equipe before insert on public.dossier_events
  for each row execute function public.dossier_events_equipe();

-- 5.6 Priorité de traitement : celle du dossier, sinon la plus haute des équipes qui y ont accès, sinon normale.
create or replace function public.dossier_priorite(p_dossier uuid)
returns smallint language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select d.priorite_traitement from public.dossiers d where d.id = p_dossier),
    (select min(e.priorite) from public.dossier_droits r join public.equipes e on e.id = r.equipe_id where r.dossier_id = p_dossier),
    2)::smallint
$$;
revoke execute on function public.dossier_priorite(uuid) from public, anon, authenticated;
create or replace function public.ai_jobs_priorite()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.priorite := public.dossier_priorite(new.dossier_id);
  return new;
end;
$$;
revoke execute on function public.ai_jobs_priorite() from public, anon, authenticated;
drop trigger if exists b_ai_jobs_priorite on public.ai_jobs;
create trigger b_ai_jobs_priorite before insert on public.ai_jobs for each row execute function public.ai_jobs_priorite();

create or replace function public.file_reclasser(p_titulaire uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.ai_jobs j set priorite = public.dossier_priorite(j.dossier_id)
   where j.user_id = p_titulaire and j.status = 'queued' and j.priorite <> public.dossier_priorite(j.dossier_id)
$$;
revoke execute on function public.file_reclasser(uuid) from public, anon, authenticated;

-- ── 6. Commandes (seule voie d'écriture) ─────────────────────────────────────
-- Contrôle commun : l'appelant gère l'organisation. Rend son titulaire, ou refuse sans dire pourquoi.
create or replace function public.exiger_gestion(p_organisation uuid)
returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_titulaire uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select o.titulaire_id into v_titulaire from public.organisations o where o.id = p_organisation;
  if v_titulaire is null or not public.organisation_gere(v_titulaire) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return v_titulaire;
end;
$$;
revoke execute on function public.exiger_gestion(uuid) from public, anon, authenticated;

create or replace function public.acteur_type(p_titulaire uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() = p_titulaire then 'titulaire' else 'membre' end
$$;
revoke execute on function public.acteur_type(uuid) from public, anon, authenticated;

-- Organisations de l'appelant : la sienne, celles qu'il a rejointes, les invitations à son adresse vérifiée.
create or replace function public.mes_organisations()
returns table (organisation_id uuid, membre_id uuid, nom text, titulaire_id uuid, role text, statut text, peut_creer boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, null::uuid, o.nom, o.titulaire_id, 'titulaire', 'actif', true
    from public.organisations o where o.titulaire_id = auth.uid()
  union all
  select o.id, m.id, o.nom, case when m.statut = 'actif' then o.titulaire_id end, m.role, m.statut, m.peut_creer
    from public.organisation_membres m join public.organisations o on o.id = m.organisation_id
   where (m.statut = 'actif' and m.user_id = auth.uid() and public.compte_utilisable())
      or (m.statut = 'invite' and m.email = (select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null))
$$;

create or replace function public.organisation_enregistrer(p_nom text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not public.compte_utilisable() then raise exception 'AUTH_REQUIRED'; end if;
  if length(btrim(coalesce(p_nom, ''))) not between 1 and 160 then raise exception 'NOM_INVALIDE'; end if;
  insert into public.organisations (titulaire_id, nom) values (auth.uid(), btrim(p_nom))
  on conflict (titulaire_id) do update set nom = excluded.nom returning id into v_id;
  perform public.journal_ecrire(auth.uid(), 'titulaire', 'organisation_enregistree', 'organisation', v_id, 'information');
  return v_id;
end;
$$;

create or replace function public.organisation_inviter(p_organisation uuid, p_email text, p_role text default 'membre', p_peut_creer boolean default false)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_titulaire uuid := public.exiger_gestion(p_organisation);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'EMAIL_INVALIDE'; end if;
  if p_role is null or p_role not in ('admin', 'membre') then raise exception 'ROLE_INVALIDE'; end if;
  -- Seul le titulaire nomme des administrateurs.
  if p_role = 'admin' and auth.uid() <> v_titulaire then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_email = (select lower(u.email) from auth.users u where u.id = v_titulaire) then raise exception 'EMAIL_TITULAIRE'; end if;
  if (select count(*) from public.organisation_membres m where m.organisation_id = p_organisation and m.statut <> 'retire') >= 500 then
    raise exception 'LIMITE_MEMBRES';
  end if;
  insert into public.organisation_membres (organisation_id, email, role, peut_creer, invite_par)
  values (p_organisation, v_email, p_role, coalesce(p_peut_creer, false), auth.uid())
  on conflict (organisation_id, email) where statut <> 'retire' do nothing returning id into v_id;
  if v_id is null then raise exception 'DEJA_MEMBRE'; end if;
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), 'membre_invite', 'membre', v_id, 'information', 'rôle ' || p_role);
  return v_id;
end;
$$;

create or replace function public.organisation_repondre(p_membre uuid, p_accepter boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.organisation_membres;
  v_titulaire uuid;
begin
  if not public.compte_utilisable() then raise exception 'AUTH_REQUIRED'; end if;
  if p_accepter is null then raise exception 'REPONSE_REQUISE'; end if;
  select m.* into v from public.organisation_membres m
   where m.id = p_membre and m.statut = 'invite'
     and m.email = (select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null)
   for update;
  if v.id is null then raise exception 'INVITATION_INTROUVABLE'; end if;
  if p_accepter and exists (select 1 from public.organisation_membres m
                             where m.organisation_id = v.organisation_id and m.user_id = auth.uid() and m.statut = 'actif') then
    raise exception 'DEJA_MEMBRE';
  end if;
  select o.titulaire_id into v_titulaire from public.organisations o where o.id = v.organisation_id;
  update public.organisation_membres
     set statut = case when p_accepter then 'actif' else 'retire' end, user_id = auth.uid(),
         accepte_at = case when p_accepter then now() end, retire_at = case when p_accepter then null else now() end
   where id = p_membre;
  perform public.journal_ecrire(v_titulaire, 'membre', case when p_accepter then 'membre_accepte' else 'membre_decline' end, 'membre', p_membre, 'information');
end;
$$;

create or replace function public.organisation_membre_regler(p_membre uuid, p_role text, p_peut_creer boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.organisation_membres;
  v_titulaire uuid;
begin
  select * into v from public.organisation_membres where id = p_membre and statut <> 'retire';
  v_titulaire := public.exiger_gestion(v.organisation_id);
  if p_role is null or p_role not in ('admin', 'membre') then raise exception 'ROLE_INVALIDE'; end if;
  if (p_role = 'admin' or v.role = 'admin') and auth.uid() <> v_titulaire then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.organisation_membres set role = p_role, peut_creer = coalesce(p_peut_creer, false) where id = p_membre;
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), 'membre_regle', 'membre', p_membre, 'information',
    'rôle ' || p_role || case when p_peut_creer then ', crée des dossiers' else '' end);
end;
$$;

-- Retrait : effectif à la requête suivante. Équipes et droits nominatifs du membre sont supprimés.
create or replace function public.organisation_retirer(p_membre uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.organisation_membres;
  v_titulaire uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v from public.organisation_membres where id = p_membre and statut <> 'retire' for update;
  if v.id is not null and v.user_id = auth.uid() then -- départ volontaire
    select o.titulaire_id into v_titulaire from public.organisations o where o.id = v.organisation_id;
  else
    v_titulaire := public.exiger_gestion(v.organisation_id);
    if v.role = 'admin' and auth.uid() <> v_titulaire then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  end if;
  delete from public.equipe_membres where membre_id = p_membre;
  delete from public.dossier_droits where membre_id = p_membre;
  update public.organisation_membres set statut = 'retire', retire_at = now() where id = p_membre;
  perform public.file_reclasser(v_titulaire);
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), 'membre_retire', 'membre', p_membre, 'information');
end;
$$;

create or replace function public.equipe_enregistrer(p_organisation uuid, p_equipe uuid, p_nom text, p_priorite integer default 2)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_titulaire uuid := public.exiger_gestion(p_organisation);
  v_id uuid;
begin
  if length(btrim(coalesce(p_nom, ''))) not between 1 and 80 then raise exception 'NOM_INVALIDE'; end if;
  if coalesce(p_priorite, 0) not between 1 and 3 then raise exception 'PRIORITE_INVALIDE'; end if;
  begin
    if p_equipe is null then
      insert into public.equipes (organisation_id, nom, priorite) values (p_organisation, btrim(p_nom), p_priorite) returning id into v_id;
    else
      update public.equipes set nom = btrim(p_nom), priorite = p_priorite
       where id = p_equipe and organisation_id = p_organisation returning id into v_id;
    end if;
  exception when unique_violation then raise exception 'NOM_DEJA_PRIS';
  end;
  if v_id is null then raise exception 'EQUIPE_INTROUVABLE'; end if;
  perform public.file_reclasser(v_titulaire);
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), 'equipe_enregistree', 'equipe', v_id, 'information', 'priorité ' || p_priorite);
  return v_id;
end;
$$;

create or replace function public.equipe_supprimer(p_equipe uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_titulaire uuid;
begin
  select organisation_id into v_org from public.equipes where id = p_equipe;
  v_titulaire := public.exiger_gestion(v_org);
  delete from public.equipes where id = p_equipe;
  perform public.file_reclasser(v_titulaire);
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), 'equipe_supprimee', 'equipe', p_equipe, 'information');
end;
$$;

create or replace function public.equipe_membre_regler(p_equipe uuid, p_membre uuid, p_present boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_titulaire uuid;
begin
  select organisation_id into v_org from public.equipes where id = p_equipe;
  v_titulaire := public.exiger_gestion(v_org);
  if p_present is null or not exists (select 1 from public.organisation_membres m
                 where m.id = p_membre and m.organisation_id = v_org and m.statut <> 'retire') then
    raise exception 'MEMBRE_INTROUVABLE';
  end if;
  if p_present then
    insert into public.equipe_membres (equipe_id, membre_id) values (p_equipe, p_membre) on conflict do nothing;
  else
    delete from public.equipe_membres where equipe_id = p_equipe and membre_id = p_membre;
  end if;
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire),
    case when p_present then 'equipe_membre_ajoute' else 'equipe_membre_retire' end, 'equipe', p_equipe, 'information', 'membre ' || p_membre);
end;
$$;

-- Droits d'une équipe OU d'un membre sur un dossier. p_droits vide ou null = retrait.
--   gestionnaire de l'organisation : tout droit ;
--   droit « gerer » : seulement des droits que l'appelant possède lui-même ;
--   droit « partager » : ouvrir la seule consultation à qui n'a encore aucun droit.
create or replace function public.dossier_droits_regler(p_dossier uuid, p_equipe uuid, p_membre uuid, p_droits text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_titulaire uuid;
  v_org uuid;
  v_gestion boolean;
  v_avant text[];
  v_apres text[];
  d text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select user_id into v_titulaire from public.dossiers where id = p_dossier;
  v_gestion := v_titulaire is not null and public.organisation_gere(v_titulaire);
  if v_titulaire is null
     or not (v_gestion or public.dossier_droit(p_dossier, 'gerer') or public.dossier_droit(p_dossier, 'partager')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if num_nonnulls(p_equipe, p_membre) <> 1 then raise exception 'CIBLE_INVALIDE'; end if;
  select id into v_org from public.organisations where titulaire_id = v_titulaire;
  if not exists (select 1 from public.equipes e where e.id = p_equipe and e.organisation_id = v_org)
     and not exists (select 1 from public.organisation_membres m where m.id = p_membre and m.organisation_id = v_org and m.statut <> 'retire') then
    raise exception 'CIBLE_INVALIDE';
  end if;
  select r.droits into v_avant from public.dossier_droits r
   where r.dossier_id = p_dossier and r.equipe_id is not distinct from p_equipe and r.membre_id is not distinct from p_membre for update;
  select coalesce(array_agg(distinct x order by x), '{}') into v_apres from unnest(coalesce(p_droits, '{}')) x;
  if not v_apres <@ array['consulter', 'ajouter', 'modifier', 'telecharger', 'partager', 'supprimer', 'gerer'] then raise exception 'DROIT_INVALIDE'; end if;
  if cardinality(v_apres) > 0 and not 'consulter' = any (v_apres) then raise exception 'CONSULTER_REQUIS'; end if;

  if not v_gestion then
    -- Pas d'accès personnel que l'on s'accorde à soi-même : il survivrait à la sortie de l'équipe.
    if cardinality(v_apres) > 0 and exists (select 1 from public.organisation_membres m where m.id = p_membre and m.user_id = auth.uid()) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    if public.dossier_droit(p_dossier, 'gerer') then
      -- Ni donner ni retirer plus que ce que l'on possède.
      foreach d in array coalesce(v_avant, '{}') || v_apres loop
        if not public.dossier_droit(p_dossier, d) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
      end loop;
    elsif v_avant is not null or v_apres <> array['consulter'] then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;

  if cardinality(v_apres) = 0 then
    delete from public.dossier_droits r where r.dossier_id = p_dossier
       and r.equipe_id is not distinct from p_equipe and r.membre_id is not distinct from p_membre;
  elsif v_avant is null then
    insert into public.dossier_droits (dossier_id, equipe_id, membre_id, droits, accorde_par) values (p_dossier, p_equipe, p_membre, v_apres, auth.uid());
  else
    update public.dossier_droits r set droits = v_apres, accorde_par = auth.uid(), accorde_at = now()
     where r.dossier_id = p_dossier and r.equipe_id is not distinct from p_equipe and r.membre_id is not distinct from p_membre;
  end if;
  perform public.file_reclasser(v_titulaire);
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), 'droits_dossier', 'dossier', p_dossier, 'information',
    case when p_equipe is not null then 'équipe ' || p_equipe else 'membre ' || p_membre end
    || ' : ' || case when cardinality(v_apres) = 0 then 'aucun' else array_to_string(v_apres, ', ') end);
end;
$$;

-- Équipes et membres vers qui l'appelant peut ouvrir un accès (droit « partager » ou « gerer »).
create or replace function public.dossier_destinataires(p_dossier uuid)
returns table (equipe_id uuid, membre_id uuid, nom text)
language sql stable security definer set search_path = public, pg_temp as $$
  with o as (
    select o.id from public.dossiers d join public.organisations o on o.titulaire_id = d.user_id
     where d.id = p_dossier and (public.organisation_gere(d.user_id) or public.dossier_droit(d.id, 'gerer') or public.dossier_droit(d.id, 'partager')))
  select e.id, null::uuid, e.nom from public.equipes e join o on o.id = e.organisation_id
  union all
  select null::uuid, m.id, case when m.user_id is null then m.email else public.nom_acteur(m.user_id) end
    from public.organisation_membres m join o on o.id = m.organisation_id where m.statut <> 'retire'
$$;

-- Liste des dossiers pour l'administrateur qui répartit les accès : intitulé et état, aucun contenu.
create or replace function public.organisation_dossiers(p_organisation uuid)
returns table (dossier_id uuid, intitule text, statut text, created_at timestamptz, priorite smallint, priorite_propre smallint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_titulaire uuid := public.exiger_gestion(p_organisation);
begin
  return query select d.id, d.title, d.status, d.created_at, public.dossier_priorite(d.id), d.priorite_traitement
    from public.dossiers d where d.user_id = v_titulaire and d.deleted_at is null order by d.created_at desc;
end;
$$;

create or replace function public.dossier_priorite_regler(p_dossier uuid, p_priorite integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_titulaire uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select user_id into v_titulaire from public.dossiers where id = p_dossier;
  if v_titulaire is null or not public.organisation_gere(v_titulaire) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_priorite is not null and p_priorite not between 1 and 3 then raise exception 'PRIORITE_INVALIDE'; end if;
  update public.dossiers set priorite_traitement = p_priorite where id = p_dossier;
  perform public.file_reclasser(v_titulaire);
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), 'priorite_dossier', 'dossier', p_dossier, 'information',
    'priorité ' || coalesce(p_priorite::text, 'de l''équipe'));
end;
$$;

-- Droits effectifs de l'appelant sur un dossier (affichage ; la base décide à chaque requête).
create or replace function public.mes_droits(p_dossier uuid)
returns text[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(x order by o), '{}')
    from unnest(array['consulter', 'ajouter', 'modifier', 'telecharger', 'partager', 'supprimer', 'gerer']) with ordinality u (x, o)
   where public.dossier_droit(p_dossier, x)
$$;

-- ── 7. Analyse : pause, reprise, lancement ───────────────────────────────────
-- Sans dossier : le compte de l'appelant s'il possède des dossiers, sinon l'organisation qu'il a rejointe.
create or replace function public.mon_analyse(p_dossier uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_titulaire uuid;
begin
  if auth.uid() is null then return null; end if;
  if p_dossier is not null then
    v_titulaire := public.dossier_titulaire(p_dossier);
    if v_titulaire is null then return null; end if;
  elsif exists (select 1 from public.dossiers d where d.user_id = auth.uid())
     or exists (select 1 from public.organisations o where o.titulaire_id = auth.uid()) then
    v_titulaire := auth.uid();
  else
    v_titulaire := coalesce((select o.titulaire_id from public.mes_organisations() o
                              where o.statut = 'actif' order by o.organisation_id limit 1), auth.uid());
  end if;
  return public.moteur_etat() || jsonb_build_object(
    'titulaire_id', v_titulaire,
    'compte_active', public.analyse_compte_active(v_titulaire),
    'peut_regler_compte', public.organisation_gere(v_titulaire),
    'dossier_active', case when p_dossier is not null then public.analyse_locale_active(p_dossier) end,
    'peut_regler_dossier', case when p_dossier is not null then public.dossier_droit(p_dossier, 'modifier') end);
end;
$$;

create or replace function public.analyse_compte_regler(p_titulaire uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_active is null or p_titulaire is null or not public.organisation_gere(p_titulaire) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_active and not public.installation_sur_site() then raise exception 'ANALYSE_LOCALE_ABSENTE'; end if;
  insert into public.analyse_choix (user_id, dossier_id, active, modifie_par) values (p_titulaire, null, p_active, auth.uid())
  on conflict (user_id, coalesce(dossier_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set active = excluded.active, modifie_par = excluded.modifie_par, modifie_at = now();
  perform public.journal_ecrire(p_titulaire, public.acteur_type(p_titulaire), case when p_active then 'analyse_reprise' else 'analyse_pause' end, 'organisation', null, 'information');
end;
$$;

create or replace function public.analyse_dossier_regler(p_dossier uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_titulaire uuid;
begin
  if p_active is null or not public.dossier_droit(p_dossier, 'modifier') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_active and not public.installation_sur_site() then raise exception 'ANALYSE_LOCALE_ABSENTE'; end if;
  select user_id into v_titulaire from public.dossiers where id = p_dossier;
  insert into public.analyse_choix (user_id, dossier_id, active, modifie_par) values (v_titulaire, p_dossier, p_active, auth.uid())
  on conflict (user_id, coalesce(dossier_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set active = excluded.active, modifie_par = excluded.modifie_par, modifie_at = now();
  perform public.journal_ecrire(v_titulaire, public.acteur_type(v_titulaire), case when p_active then 'analyse_reprise' else 'analyse_pause' end, 'dossier', p_dossier, 'information');
end;
$$;

-- Demande expresse pour CE dossier : lit les pièces qui ne l'ont pas été. Jamais déclenchée en masse.
create or replace function public.analyse_lancer(p_dossier uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_doc uuid;
  v_n integer := 0;
begin
  if not public.dossier_droit(p_dossier, 'modifier') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public.installation_sur_site() then raise exception 'ANALYSE_LOCALE_ABSENTE'; end if;
  if not public.analyse_locale_active(p_dossier) then raise exception 'ANALYSE_EN_PAUSE'; end if;
  for v_doc in
    select dd.id from public.dossier_documents dd
     where dd.dossier_id = p_dossier and dd.kind = 'piece' and dd.deleted_at is null
       and not exists (select 1 from public.ai_extractions x where x.document_id = dd.id and x.status in ('ok', 'unsupported'))
  loop
    perform public.ai_enqueue(p_dossier, 'extract', v_doc);
    v_n := v_n + 1;
  end loop;
  perform public.ai_enqueue(p_dossier, 'consolidate', null, case when v_n > 0 then interval '90 seconds' else interval '0' end);
  return v_n;
end;
$$;

-- Vérification humaine d'une analyse : trace l'auteur et la date, ne change pas le contenu.
create or replace function public.analyse_verifier(p_dossier uuid, p_revision integer, p_note text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.dossier_droit(p_dossier, 'modifier') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.ai_analyses set reviewed_at = now(), reviewed_by = auth.uid(), review_note = left(nullif(btrim(p_note), ''), 1000)
   where dossier_id = p_dossier and revision = p_revision and review_status = 'published';
  if not found then raise exception 'REVISION_INTROUVABLE'; end if;
end;
$$;

-- ── 8. Journal : contrôle par le client, conservation ────────────────────────
create or replace function public.journal_verifier(p_titulaire uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  j public.journal_acces;
  v_rang bigint;
  v_empreinte text;
  v_n bigint := 0;
begin
  if not public.organisation_gere(p_titulaire) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select a.rang, a.empreinte into v_rang, v_empreinte from public.journal_ancres a where a.titulaire_id = p_titulaire;
  v_rang := coalesce(v_rang, 0);
  v_empreinte := coalesce(v_empreinte, '');
  for j in select * from public.journal_acces a where a.titulaire_id = p_titulaire order by a.rang loop
    if j.rang <> v_rang + 1 or j.empreinte_precedente <> v_empreinte or j.empreinte <> public.journal_empreinte(j) then
      return jsonb_build_object('intact', false, 'lignes', v_n, 'rupture_au_rang', j.rang);
    end if;
    v_rang := j.rang; v_empreinte := j.empreinte; v_n := v_n + 1;
  end loop;
  return jsonb_build_object('intact', true, 'lignes', v_n, 'dernier_rang', v_rang, 'derniere_empreinte', v_empreinte);
end;
$$;

-- Règle de conservation : exécutée par le propriétaire de la base (tâche d'exploitation du client).
create or replace function public.journal_purger(p_avant timestamptz)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t record;
  v_n bigint;
  v_total bigint := 0;
begin
  if p_avant is null or p_avant > now() - interval '30 days' then raise exception 'CONSERVATION_MINIMALE_30_JOURS'; end if;
  perform set_config('clairdossier.purge_journal', 'conservation', true);
  for t in select a.titulaire_id, max(a.rang) as rang from public.journal_acces a where a.at < p_avant group by a.titulaire_id loop
    insert into public.journal_ancres (titulaire_id, rang, empreinte)
    select a.titulaire_id, a.rang, a.empreinte from public.journal_acces a where a.titulaire_id = t.titulaire_id and a.rang = t.rang
    on conflict (titulaire_id) do update set rang = excluded.rang, empreinte = excluded.empreinte, purge_at = now();
    delete from public.journal_acces a where a.titulaire_id = t.titulaire_id and a.rang <= t.rang;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
    perform public.journal_ecrire(t.titulaire_id, 'systeme', 'journal_purge', 'journal', null, 'information',
      v_n || ' ligne(s) avant ' || to_char(p_avant, 'YYYY-MM-DD'));
  end loop;
  perform set_config('clairdossier.purge_journal', '', true);
  return v_total;
end;
$$;
revoke execute on function public.journal_purger(timestamptz) from public, anon, authenticated, service_role;

-- ── 9. Exploitation de la plateforme : suivi sans contenu ────────────────────
-- Offre hébergée seulement. Ni titre, ni réponses, ni nom de pièce. Vide sur une installation client.
create or replace function public.admin_dossiers_suivi()
returns table (id uuid, user_id uuid, reference text, status text, created_at timestamptz, submitted_at timestamptz,
  deleted_at timestamptz, current_step text, admin_seen_at timestamptz, taken_by uuid, taken_at timestamptz, pieces integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.id, d.user_id, 'Dossier ' || upper(left(d.id::text, 8)), d.status, d.created_at, d.submitted_at, d.deleted_at,
         d.current_step::text, d.admin_seen_at, d.taken_by, d.taken_at,
         (select count(*)::int from public.dossier_documents x where x.dossier_id = d.id and x.kind = 'piece' and x.deleted_at is null)
    from public.dossiers d
   where coalesce(public.is_admin(), false) and not public.installation_sur_site()
   order by d.created_at desc
$$;

create or replace function public.admin_dossier_suivre(p_dossier uuid, p_status text default null, p_etape text default null, p_prendre boolean default null, p_vu boolean default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_admin(), false) or public.installation_sur_site() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.dossiers d set
      status = coalesce(p_status, d.status),
      -- '' = retour au suivi automatique ; null = inchangé.
      current_step = case when p_etape is null then d.current_step else nullif(p_etape, '')::smallint end,
      taken_by = case when p_prendre then auth.uid() when p_prendre = false then null else d.taken_by end,
      taken_at = case when p_prendre then now() when p_prendre = false then null else d.taken_at end,
      admin_seen_at = case when p_vu then coalesce(d.admin_seen_at, now()) else d.admin_seen_at end
   where d.id = p_dossier and d.submitted_at is not null;
  if not found then raise exception 'DOSSIER_INTROUVABLE'; end if;
end;
$$;

-- Vue IA de l'administration : même forme, sans titre, typologie ni liste de pièces.
do $$
declare v text;
begin
  if to_regprocedure('public.ai_admin_overview()') is null then return; end if;
  v := pg_get_functiondef('public.ai_admin_overview()'::regprocedure);
  v := replace(v, 'd.title, d.typology, d.status', '''Dossier '' || upper(left(d.id::text, 8)), ''''::text, d.status');
  v := replace(v, 'la.coverage, la.cost_cents,', 'null::jsonb, la.cost_cents,');
  execute v;
  if pg_get_functiondef('public.ai_admin_overview()'::regprocedure) ~ 'd\.title|la\.coverage,' then
    raise exception 'ai_admin_overview : contenu encore exposé';
  end if;
end $$;

-- ── 10. Droits d'exécution ───────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'mes_organisations()', 'organisation_enregistrer(text)', 'organisation_inviter(uuid, text, text, boolean)',
    'organisation_repondre(uuid, boolean)', 'organisation_membre_regler(uuid, text, boolean)', 'organisation_retirer(uuid)',
    'equipe_enregistrer(uuid, uuid, text, integer)', 'equipe_supprimer(uuid)', 'equipe_membre_regler(uuid, uuid, boolean)',
    'dossier_droits_regler(uuid, uuid, uuid, text[])', 'dossier_destinataires(uuid)', 'organisation_dossiers(uuid)',
    'dossier_priorite_regler(uuid, integer)', 'mes_droits(uuid)', 'mon_analyse(uuid)',
    'analyse_compte_regler(uuid, boolean)', 'analyse_dossier_regler(uuid, boolean)', 'analyse_lancer(uuid)',
    'analyse_verifier(uuid, integer, text)', 'journal_verifier(uuid)', 'admin_dossiers_suivi()',
    'admin_dossier_suivre(uuid, text, text, boolean, boolean)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
