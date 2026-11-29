-- Retour arrière de 20261203130000_testeurs.sql (exécution manuelle).
-- Retire invitations, avis, fonctions et tâche d'effacement. Les dérogations posées pour les
-- testeurs sont d'abord coupées (elles restent dans entitlement_overrides, inactives, pour la trace).
-- Les comptes testeurs eux-mêmes ne sont PAS supprimés ici : lancer d'abord l'effacement
-- (essai-acces { action: 'purge' }) si la recette est arrêtée. Avant : exporter public.tester_feedback.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-testeurs-effacement';
  end if;
  if to_regclass('public.tester_invitations') is not null then
    update public.entitlement_overrides o
       set active = false, revoked_at = coalesce(o.revoked_at, now())
      from public.tester_invitations t
     where t.override_id = o.id and o.active;
  end if;
end $$;
drop function if exists public.tester_purge_call();
drop function if exists public.tester_mark_erased(uuid);
drop function if exists public.tester_purge_candidates();
drop function if exists public.tester_expire();
drop function if exists public.my_tester_status();
drop table if exists public.tester_feedback;
drop function if exists public.is_active_tester();
drop function if exists public.tester_activate(uuid, boolean);
drop function if exists public.tester_redeem(text);
drop function if exists public.admin_revoke_tester_invitation(uuid);
drop function if exists public.admin_create_tester_invitation(text, integer);
drop function if exists public.tester_invitation_revoke(uuid);
drop function if exists public.tester_invitation_create(text, integer, uuid);
drop table if exists public.tester_invitations;
