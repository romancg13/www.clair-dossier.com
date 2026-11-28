-- Retour arrière de 20261130150000_rapprochement_abonnements.sql : retire la tâche planifiée.
-- Les webhooks Stripe continuent de synchroniser les abonnements ; aucune donnée touchée.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-abonnements-rapprochement';
  end if;
end $$;
