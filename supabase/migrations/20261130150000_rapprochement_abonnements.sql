-- Rapprochement quotidien des abonnements avec Stripe (filet de sécurité des webhooks manqués).
-- La fonction stripe-reconcile (séparée de stripe-webhook, fichier de paiement gelé), appelée avec le jeton serveur lu dans Vault (le même que celui du
-- worker), relit chez Stripe chaque abonnement déjà rattaché et corrige le reflet s'il diffère
-- (résiliation, expiration, renouvellement, changement d'offre). Lecture seule côté Stripe ;
-- aucun rattachement automatique d'un paiement à un compte.
-- Retour arrière : supabase/rollback/20261130150000_rapprochement_abonnements.down.sql
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-abonnements-rapprochement';
    perform cron.schedule(
      'clairdossier-abonnements-rapprochement', '40 5 * * *',
      $cron$
        select net.http_post(
          url := 'https://buzgokfmxpmyceppvjpp.supabase.co/functions/v1/stripe-reconcile',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-worker-token', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'clairdossier_ai_worker_token' limit 1), '')
          ),
          body := '{"source":"pg_cron","action":"rapprochement"}'::jsonb
        )
      $cron$
    );
  end if;
end $$;
