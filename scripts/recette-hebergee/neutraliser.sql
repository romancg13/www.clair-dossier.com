-- Neutralisation de la RECETTE hébergée (jamais la production) — appliquée par installer.mjs APRÈS les
-- migrations, sans modifier aucune migration du dépôt. Rejouable.
--
-- Des migrations portent en dur l'adresse des fonctions de PRODUCTION et sa clé publique (anon) :
-- déclencheurs pg_net (notify-lead, ai-worker, push-send) et tâches pg_cron. Sur le projet de recette,
-- elles appelleraient la production. Ce script réécrit :
--   1. chaque fonction du schéma public dont le corps contient l'hôte ou la clé de production ;
--   2. chaque tâche pg_cron dont la commande les contient ;
-- puis vérifie qu'il n'en reste AUCUNE (échec sinon). Il désactive enfin le rapprochement Stripe
-- (aucune clé Stripe en recette).
--
-- Gabarits remplacés par installer.mjs : __HOTE_RECETTE__ (ref.supabase.co), __ANON_RECETTE__ (clé publique).
-- La clé anon de production est PUBLIQUE (servie dans le site) : elle n'est citée ici que pour être remplacée.
do $$
declare
  c_hote_prod constant text := 'buzgokfmxpmyceppvjpp.supabase.co';
  c_anon_prod constant text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emdva2ZteHBteWNlcHB2anBwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1NDk5NjksImV4cCI6MjA5NzEyNTk2OX0.MBRiuEYKl-b4_dNYpWKjWRm8qaFAXfwHjyAvf3Kzn2U';
  c_hote_rec constant text := '__HOTE_RECETTE__';
  c_anon_rec constant text := '__ANON_RECETTE__';
  r record;
  v_reste integer;
begin
  if c_hote_rec !~ '^[a-z]{20}\.supabase\.co$' or c_hote_rec = c_hote_prod or length(c_anon_rec) < 100 then
    raise exception 'NEUTRALISATION_PARAMETRES_INVALIDES';
  end if;

  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.prosrc like '%' || c_hote_prod || '%' or p.prosrc like '%' || c_anon_prod || '%')
  loop
    execute replace(replace(pg_get_functiondef(r.oid), c_hote_prod, c_hote_rec), c_anon_prod, c_anon_rec);
  end loop;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    for r in select jobid, command from cron.job where command like '%' || c_hote_prod || '%' or command like '%' || c_anon_prod || '%' loop
      perform cron.alter_job(r.jobid, command := replace(replace(r.command, c_hote_prod, c_hote_rec), c_anon_prod, c_anon_rec));
    end loop;
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-abonnements-rapprochement';
    select count(*) into v_reste from cron.job where command like '%' || c_hote_prod || '%' or command like '%' || c_anon_prod || '%';
    if v_reste > 0 then raise exception 'NEUTRALISATION_INCOMPLETE : % tâche(s) pg_cron pointent encore vers la production', v_reste; end if;
  end if;

  select count(*) into v_reste from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and (p.prosrc like '%' || c_hote_prod || '%' or p.prosrc like '%' || c_anon_prod || '%');
  if v_reste > 0 then raise exception 'NEUTRALISATION_INCOMPLETE : % fonction(s) pointent encore vers la production', v_reste; end if;
end $$;
