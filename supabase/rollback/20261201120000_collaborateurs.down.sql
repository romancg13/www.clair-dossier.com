-- Retour arrière de 20261201120000_collaborateurs.sql.
-- Hors de supabase/migrations : jamais appliqué automatiquement. Exécution manuelle, par le
-- propriétaire, APRÈS export de la base.
--
-- État retrouvé : celui de 20261130170000 (un compte = un utilisateur).
--   * tous les collaborateurs perdent immédiatement l'accès aux dossiers des titulaires ;
--   * la garde des pièces retrouve le corps de 20261130160000 ;
--   * les pièces déposées par des collaborateurs RESTENT dans les dossiers des titulaires.
-- PERTE ASSUMÉE : la table account_members (invitations, adhésions, historique des révocations),
-- la colonne dossier_documents.added_by et les sièges réglés par offre ou par dérogation.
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
        if (tg_op = 'INSERT' or new.file_path is distinct from old.file_path)
           and not coalesce(starts_with(new.file_path, auth.uid()::text || '/'), false) then
          raise exception 'CHEMIN_HORS_ESPACE' using errcode = '42501';
        end if;
        return new;
      end;
      $g$
    $f$;
    revoke execute on function public.dossier_documents_client_guard() from public, anon, authenticated;
  end if;
end $$;
alter table public.dossier_documents drop column if exists added_by;

-- ── Fonctions ───────────────────────────────────────────────────────────────
drop function if exists public.my_account_seats();
drop function if exists public.list_account_members();
drop function if exists public.my_account_memberships();
drop function if exists public.leave_account(uuid);
drop function if exists public.revoke_account_member(uuid);
drop function if exists public.accept_account_invitation(uuid);
drop function if exists public.invite_account_member(text, text);
drop function if exists public.account_access_path(text, boolean);
drop function if exists public.account_access(uuid, boolean);
drop function if exists public.account_member_seats(uuid);

-- ── Table et sièges ─────────────────────────────────────────────────────────
drop table if exists public.account_members;
alter table public.entitlement_overrides drop column if exists member_seats;
alter table public.plan_entitlements drop column if exists member_seats;
