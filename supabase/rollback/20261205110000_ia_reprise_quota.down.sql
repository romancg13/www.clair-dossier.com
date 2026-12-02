-- Retour arrière de 20261205110000_ia_reprise_quota.sql (exécution manuelle).
-- Retire la tâche planifiée et la fonction de reprise. Les travaux déjà remis en file restent en file
-- (ils passent par les contrôles habituels du worker) ; les pauses « BUDGET: » redeviennent définitives.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-ia-reprise-quota';
  end if;
end $$;
drop function if exists public.ai_resume_quota_paused();
