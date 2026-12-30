-- Réglages propres à l'installation du client. Appliqué après les migrations, à l'installation et à CHAQUE mise à jour
-- (rejouable). Exécuté par supabase_admin. Variables psql : version, capacite.

-- 1. Aucun appel réseau depuis la base. pg_net est retiré ; les fonctions existantes appellent encore
--    net.http_post (e-mails et worker de la version hébergée) : cette version locale n'envoie rien.
drop extension if exists pg_net;
create schema if not exists net;
create or replace function net.http_post(
  url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000
) returns bigint language sql volatile as $$ select 0::bigint $$;
comment on function net.http_post(text, jsonb, jsonb, jsonb, integer) is 'Installation sur site : aucun envoi.';
revoke all on schema net from public;
grant usage on schema net to postgres;

-- 2. Installation déclarée « sur site » : sans cela, la base refuse toute analyse.
select public.installation_passer_sur_site(:'version');

-- 3. Travaux simultanés : capacité du serveur (une analyse par le moteur, le reste en lecture de pièces).
update public.ai_worker_limits set max_running = :capacite, max_running_per_user = :capacite, updated_at = now();

-- 4. Tâches planifiées purement internes. pg_cron n'est créé qu'ici : les migrations n'ont donc programmé aucun
--    appel vers le service hébergé.
create extension if not exists pg_cron;
grant usage on schema cron to postgres;
grant all on all tables in schema cron to postgres;
set role postgres;
select cron.schedule(t.nom, t.quand, t.commande)
  from (values
    ('clairdossier-ai-sante', '15 6 * * *', 'select public.ai_health_snapshot()'),
    ('clairdossier-automatisations', '7 * * * *', 'select public.run_client_automations()'),
    ('clairdossier-ia-reprise-quota', '10 0 * * *', 'select public.ai_resume_quota_paused()'),
    ('clairdossier-assistance-expiration', '* * * * *', 'select public.assistance_expirer()')
  ) t(nom, quand, commande);
reset role;
select cron.unschedule(jobid) from cron.job where command ~ 'net\.' or command ~ 'https?://';

-- 5. Contrôle : la transaction est annulée si un seul de ces points n'est pas tenu.
do $$
begin
  if exists (select 1 from pg_extension where extname in ('pg_net', 'http', 'dblink', 'postgres_fdw', 'wrappers'))
     or not public.installation_sur_site()
     or exists (select 1 from cron.job where command ~ 'net\.' or command ~ 'https?://') then
    raise exception 'INSTALLATION_LOCALE_INCOMPLETE';
  end if;
end $$;
