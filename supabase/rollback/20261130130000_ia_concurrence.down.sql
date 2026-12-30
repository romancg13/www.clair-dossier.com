-- Retour arrière de 20261130130000_ia_concurrence.sql (sans perte : aucun travail ni résultat touché).
-- La file retrouve son comportement précédent : réclamation dans l'ordre d'arrivée, sans borne
-- par compte, et réveil plafonné à 3 (20261129120000). La pause d'administration reste respectée
-- quand la supervision (20261125140000) est installée. Les travaux en cours se terminent normalement.

-- Réclamation : corps de 20261023120000, précédé du contrôle de pause de 20261125140000.
create or replace function public.ai_claim_jobs(p_worker text, p_limit integer default 5)
returns setof public.ai_jobs language plpgsql security definer set search_path = public as $$
declare v_paused boolean := false;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if to_regprocedure('public.ai_admin_set_pause(boolean, text)') is not null then
    execute 'select exists (select 1 from public.ai_engine_control where paused_at is not null)' into v_paused;
    if v_paused then return; end if;
  end if;
  update public.ai_jobs
     set status = case when attempts >= max_attempts then 'failed' else 'queued' end,
         finished_at = case when attempts >= max_attempts then now() else finished_at end,
         last_error = 'traitement interrompu (délai dépassé ou panne du worker)',
         lease_until = null, locked_by = null, updated_at = now()
   where status = 'running' and lease_until < now();
  return query
    with picked as (
      select j.id from public.ai_jobs j
       where j.status = 'queued' and j.run_after <= now()
       order by j.run_after
       limit greatest(1, least(p_limit, 20))
       for update skip locked
    )
    update public.ai_jobs j
       set status = 'running', attempts = j.attempts + 1, locked_by = p_worker,
           lease_until = now() + interval '8 minutes', updated_at = now()
      from picked where j.id = picked.id
    returning j.*;
end;
$$;
revoke execute on function public.ai_claim_jobs(text, integer) from public, anon, authenticated;

-- Réveil : corps de 20261129120000 à l'identique.
create or replace function public.ai_jobs_autopilot()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_running integer;
  v_due integer;
begin
  if tg_op = 'UPDATE' and new.kind = 'extract'
     and old.status in ('queued', 'running') and new.status in ('done', 'failed', 'cancelled')
     and not exists (select 1 from public.ai_jobs j where j.dossier_id = new.dossier_id and j.kind = 'extract'
                       and j.status in ('queued', 'running') and j.id <> new.id) then
    update public.ai_jobs set run_after = now(), updated_at = now()
     where dossier_id = new.dossier_id and kind = 'consolidate' and status = 'queued' and run_after > now();
    if found then return new; end if;
  end if;

  if not (
       (tg_op = 'INSERT' and new.status = 'queued' and new.run_after <= now())
    or (tg_op = 'UPDATE' and new.status = 'queued' and new.run_after <= now() and old.run_after > now())
    or (tg_op = 'UPDATE' and old.status = 'running' and new.status <> 'running')
  ) then return new; end if;

  select count(*) filter (where status = 'running'), count(*) filter (where status = 'queued' and run_after <= now())
    into v_running, v_due
    from public.ai_jobs where status in ('queued', 'running');
  if v_due = 0 or v_running >= 3 then return new; end if;
  if tg_op = 'INSERT' and v_due > 3 then return new; end if; -- rafale : 3 réveils au plus
  perform public.ai_worker_kick();
  return new;
end;
$$;
revoke execute on function public.ai_jobs_autopilot() from public, anon, authenticated;

-- Depuis 20261230100000, la file locale (moteur_reclamer) lit cette table : elle est alors conservée.
do $$ begin
  if to_regprocedure('public.moteur_reclamer(text, integer)') is null then drop table if exists public.ai_worker_limits; end if;
end $$;
