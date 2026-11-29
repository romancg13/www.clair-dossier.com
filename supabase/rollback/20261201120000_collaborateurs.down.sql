-- Retour arrière de 20261201120000_collaborateurs.sql.
-- Hors de supabase/migrations : jamais appliqué automatiquement. Exécution manuelle, par le
-- propriétaire, APRÈS export de la base.
--
-- État retrouvé : celui de 20261130170000 (un compte = un utilisateur).
--   * tous les collaborateurs perdent immédiatement l'accès aux dossiers des titulaires ;
--   * la garde des pièces retrouve le corps de 20261130160000, À UNE EXCEPTION PRÈS, gardée exprès :
--     le chemin du fichier reste refusé s'il n'a pas une forme sûre (CHEMIN_INVALIDE) — le moteur
--     le télécharge avec la clé de service ; une pièce ou une échéance peut de nouveau être
--     déplacée par son titulaire vers un autre de SES dossiers (20261125150000) ;
--   * les corrections de chronologie retrouvent deux auteurs possibles (titulaire, équipe) : celles
--     des collaborateurs sont reclassées « titulaire » (created_by garde le compte réel) ;
--   * les pièces déposées par des collaborateurs RESTENT dans les dossiers des titulaires.
-- PERTE ASSUMÉE : la table account_members (invitations, adhésions, historique des révocations),
-- les colonnes dossier_documents.added_by et dossier_events.actor_id (auteur réel du journal),
-- la marque « collaborateur » des corrections, et les sièges réglés par offre ou par dérogation.
-- Exporter account_members avant si l'historique compte. Le journal audit_logs est conservé.
-- Publier en même temps une version du site sans le bloc « Collaborateurs » (sans cela, il
-- s'efface de lui-même : les fonctions appelées n'existent plus).

-- ── Politiques du membre ────────────────────────────────────────────────────
drop policy if exists "docs_storage_select_member" on storage.objects;
drop policy if exists "docs_storage_insert_member" on storage.objects;
drop policy if exists "dossiers_select_member" on public.dossiers;
drop policy if exists "dossiers_update_member" on public.dossiers;
drop policy if exists "docs_select_member" on public.dossier_documents;
drop policy if exists "docs_insert_member" on public.dossier_documents;
drop policy if exists "docs_update_member" on public.dossier_documents;
drop policy if exists "deadlines_select_member" on public.dossier_deadlines;
drop policy if exists "deadlines_insert_member" on public.dossier_deadlines;
drop policy if exists "deadlines_update_member" on public.dossier_deadlines;
drop policy if exists "deadlines_delete_member" on public.dossier_deadlines;
drop policy if exists "events_select_member" on public.dossier_events;
drop policy if exists "events_insert_member" on public.dossier_events;
do $$
declare t text;
begin
  foreach t in array array['ai_analyses', 'ai_extractions', 'ai_jobs', 'ai_event_overrides'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists %I on public.%I', t || '_select_member', t);
    end if;
  end loop;
  if to_regclass('public.ai_event_overrides') is not null then
    drop policy if exists "ai_event_overrides_insert_member" on public.ai_event_overrides;
  end if;
end $$;

-- ── Échéances et journal : garde et auteur réel ─────────────────────────────
drop trigger if exists dossier_deadlines_owner_guard on public.dossier_deadlines;
drop function if exists public.dossier_deadlines_owner_guard();
drop trigger if exists dossier_events_stamp_actor on public.dossier_events;
drop function if exists public.dossier_events_stamp_actor();
alter table public.dossier_events drop column if exists actor_id;

-- ── Corrections de chronologie : auteur de 20261023120000 ───────────────────
do $$
declare c record;
begin
  if to_regclass('public.ai_event_overrides') is not null then
    execute $f$
      create or replace function public.ai_overrides_stamp()
      returns trigger language plpgsql security definer set search_path = public as $g$
      begin
        new.created_by := auth.uid();
        new.author_role := case when coalesce(public.is_admin(), false) and auth.uid() is distinct from new.user_id then 'equipe' else 'titulaire' end;
        new.created_at := now();
        return new;
      end;
      $g$
    $f$;
    for c in select conname from pg_constraint
              where conrelid = 'public.ai_event_overrides'::regclass and contype = 'c'
                and pg_get_constraintdef(oid) like '%author_role%' loop
      execute format('alter table public.ai_event_overrides drop constraint %I', c.conname);
    end loop;
    update public.ai_event_overrides set author_role = 'titulaire' where author_role = 'collaborateur';
    alter table public.ai_event_overrides
      add constraint ai_event_overrides_author_role_check check (author_role in ('titulaire', 'equipe'));
  end if;
end $$;

-- ── Dossiers : garde du membre ──────────────────────────────────────────────
drop trigger if exists dossiers_a_member_guard on public.dossiers;
drop function if exists public.dossiers_member_guard();

-- ── Pièces : garde de 20261130160000 (seulement si elle est installée) ───────
do $$
begin
  if to_regprocedure('public.dossier_documents_client_guard()') is not null then
    execute $f$
      create or replace function public.dossier_documents_client_guard()
      returns trigger language plpgsql set search_path = public, pg_temp as $g$
      begin
        if auth.uid() is null or coalesce(public.is_admin(), false) then return new; end if;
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
        end if;
        if tg_op = 'INSERT' or new.file_path is distinct from old.file_path then
          if not coalesce(new.file_path ~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+$' and new.file_path !~ '(^|/)[.][.]?(/|$)', false) then
            raise exception 'CHEMIN_INVALIDE' using errcode = '42501';
          end if;
          if not coalesce(starts_with(new.file_path, auth.uid()::text || '/'), false) then
            raise exception 'CHEMIN_HORS_ESPACE' using errcode = '42501';
          end if;
        end if;
        return new;
      end;
      $g$
    $f$;
    revoke execute on function public.dossier_documents_client_guard() from public, anon, authenticated;
  end if;
end $$;
alter table public.dossier_documents drop column if exists added_by;
drop index if exists public.dossier_documents_file_path_idx;

-- ── Fonctions ───────────────────────────────────────────────────────────────
drop function if exists public.my_account_seats();
drop function if exists public.list_account_members();
drop function if exists public.my_account_memberships();
drop function if exists public.leave_account(uuid);
drop function if exists public.revoke_account_member(uuid);
drop function if exists public.accept_account_invitation(uuid);
drop function if exists public.invite_account_member(text, text);
drop function if exists public.account_access_path(text, boolean);
drop function if exists public.storage_path_valid(text);
drop function if exists public.account_access_dossier(uuid, uuid, boolean);
drop function if exists public.account_access(uuid, boolean);
drop function if exists public.account_member_seats(uuid);

-- ── Table et sièges ─────────────────────────────────────────────────────────
drop table if exists public.account_members;
alter table public.entitlement_overrides drop column if exists member_seats;
alter table public.plan_entitlements drop column if exists member_seats;
