-- Concurrence bornée et équité entre comptes (V19). Additive et rejouable.
-- Dépend de 20261023 (file ai_jobs) et de 20261129120000 (autopilote).
--
--   1. Bornes réglables SANS redéploiement : une ligne de configuration (ai_worker_limits).
--        max_running          travaux en cours, tous comptes confondus   (défaut 6)
--        max_running_per_user travaux en cours pour un même compte       (défaut 4)
--      Réglage (éditeur SQL, propriétaire) :
--        update public.ai_worker_limits set max_running = 8, max_running_per_user = 4, updated_at = now();
--   2. Réclamation (ai_claim_jobs) : toujours atomique (une réclamation à la fois, statut
--      revérifié à l'écriture), bornes strictes, et équité — le compte qui a le moins de
--      travaux en cours est servi d'abord ; à charge égale, le travail le plus ancien.
--      Un dossier de 250 pièces ne prive donc jamais les autres comptes.
--   3. Réveil (ai_jobs_autopilot) : mêmes bornes. Un travail qui devient disponible réveille un
--      worker seulement s'il tient dans les places libres ; un travail qui se termine n'en
--      réveille un que s'il reste une place pour un second (le worker qui vient de finir
--      enchaîne lui-même). pg_cron (chaque minute) reste le filet de sécurité.
--
-- ATTENTION : 20261125140000 (supervision) et son retour arrière redéfinissent ai_claim_jobs.
-- Les appliquer APRÈS cette migration efface les bornes : rejouer alors ce fichier.

do $$
begin
  if to_regclass('public.ai_jobs') is null or to_regprocedure('public.ai_jobs_autopilot()') is null then
    raise exception 'PREREQUIS_ABSENTS : appliquer 20261023 et 20261129120000 avant 20261130130000';
  end if;
end $$;

-- ── 1. Bornes (ligne unique) ────────────────────────────────────────────────
create table if not exists public.ai_worker_limits (
  id boolean primary key default true check (id),
  max_running integer not null default 6 check (max_running between 1 and 20),
  max_running_per_user integer not null default 4 check (max_running_per_user between 1 and 20),
  updated_at timestamptz not null default now()
);
insert into public.ai_worker_limits (id) values (true) on conflict (id) do nothing;
-- Aucune policy : lecture et écriture réservées au propriétaire de la base et aux fonctions ci-dessous.
alter table public.ai_worker_limits enable row level security;
revoke all on public.ai_worker_limits from public, anon, authenticated;

-- ── 2. Réclamation bornée et équitable ──────────────────────────────────────
-- Nom, signature, droits et appelant inchangés (20261023, puis 20261125140000 pour la pause).
create or replace function public.ai_claim_jobs(p_worker text, p_limit integer default 5)
returns setof public.ai_jobs language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_paused boolean := false;
  v_max integer;
  v_per_user integer;
  v_slots integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  -- Pause posée par l'administration (ai_admin_set_pause, si la supervision est installée) : rien n'est réclamé.
  if to_regprocedure('public.ai_admin_set_pause(boolean, text)') is not null then
    execute 'select exists (select 1 from public.ai_engine_control where paused_at is not null)' into v_paused;
    if v_paused then return; end if;
  end if;
  -- Une réclamation à la fois : le décompte des travaux en cours et la prise sont indivisibles.
  -- ponytail: verrou global (une réclamation = quelques millisecondes) ; verrou par compte si le débit l'exige un jour.
  perform pg_advisory_xact_lock(hashtext('public.ai_claim_jobs'));
  -- Bail expiré = worker interrompu (limite de durée, panne) : la tentative
  -- compte ; au-delà du maximum, échec définitif (jamais de boucle infinie).
  update public.ai_jobs
     set status = case when attempts >= max_attempts then 'failed' else 'queued' end,
         finished_at = case when attempts >= max_attempts then now() else finished_at end,
         last_error = 'traitement interrompu (délai dépassé ou panne du worker)',
         lease_until = null, locked_by = null, updated_at = now()
   where status = 'running' and lease_until < now();

  select max_running, max_running_per_user into v_max, v_per_user from public.ai_worker_limits where id;
  v_max := coalesce(v_max, 6);
  v_per_user := coalesce(v_per_user, 4);
  select v_max - count(*) into v_slots from public.ai_jobs where status = 'running';
  v_slots := least(greatest(1, least(p_limit, 20)), v_slots);
  if v_slots <= 0 then return; end if;

  return query
    with running as (
      select user_id, count(*)::integer as n from public.ai_jobs where status = 'running' group by user_id
    ),
    ranked as (
      -- rang = charge du compte si ce travail était pris (travaux en cours + position dans sa file)
      select j.id, j.run_after, j.created_at,
             coalesce(r.n, 0) + row_number() over (partition by j.user_id order by j.run_after, j.created_at, j.id) as rang
        from public.ai_jobs j
        left join running r on r.user_id = j.user_id
       where j.status = 'queued' and j.run_after <= now()
    ),
    picked as (
      select id from ranked
       where rang <= v_per_user
       order by rang, run_after, created_at, id
       limit v_slots
    )
    update public.ai_jobs j
       set status = 'running', attempts = j.attempts + 1, locked_by = p_worker,
           lease_until = now() + interval '8 minutes', updated_at = now()
      from picked
     where j.id = picked.id and j.status = 'queued'
    returning j.*;
end;
$$;
revoke execute on function public.ai_claim_jobs(text, integer) from public, anon, authenticated;

-- ── 3. Réveil aligné sur les bornes ─────────────────────────────────────────
-- Corps de 20261129120000 ; seule la décision de réveil change (bornes lues en base).
create or replace function public.ai_jobs_autopilot()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_freed boolean;
  v_max integer;
  v_per_user integer;
  v_free integer;      -- places libres, tous comptes confondus
  v_claimable integer; -- travaux dus que les bornes par compte laissent prendre
  v_fits boolean;      -- tous les travaux dus de CE compte tiennent dans sa borne
begin
  -- Dernière lecture du dossier terminée : la synthèse en attente part maintenant
  -- (cette mise à jour redéclenche ce déclencheur, qui réveille le worker).
  if tg_op = 'UPDATE' and new.kind = 'extract'
     and old.status in ('queued', 'running') and new.status in ('done', 'failed', 'cancelled')
     and not exists (select 1 from public.ai_jobs j where j.dossier_id = new.dossier_id and j.kind = 'extract'
                       and j.status in ('queued', 'running') and j.id <> new.id) then
    update public.ai_jobs set run_after = now(), updated_at = now()
     where dossier_id = new.dossier_id and kind = 'consolidate' and status = 'queued' and run_after > now();
    if found then return new; end if;
  end if;

  -- Réveil seulement si ce changement rend un travail disponible ou libère un worker.
  v_freed := tg_op = 'UPDATE' and old.status = 'running' and new.status <> 'running';
  if not (
       v_freed
    or (tg_op = 'INSERT' and new.status = 'queued' and new.run_after <= now())
    or (tg_op = 'UPDATE' and new.status = 'queued' and new.run_after <= now() and old.run_after > now())
  ) then return new; end if;

  select max_running, max_running_per_user into v_max, v_per_user from public.ai_worker_limits where id;
  v_max := coalesce(v_max, 6);
  v_per_user := coalesce(v_per_user, 4);
  select v_max - coalesce(sum(u.r), 0),
         coalesce(sum(least(u.d, greatest(v_per_user - u.r, 0))), 0),
         coalesce(bool_or(u.user_id = new.user_id and u.d <= v_per_user - u.r), false)
    into v_free, v_claimable, v_fits
    from (select j.user_id,
                 count(*) filter (where j.status = 'running') as r,
                 count(*) filter (where j.status = 'queued' and j.run_after <= now()) as d
            from public.ai_jobs j where j.status in ('queued', 'running') group by j.user_id) u;

  if v_freed then
    -- Le worker qui vient de finir reprend lui-même un travail : un réveil seulement s'il en reste un second à prendre.
    if least(v_claimable, v_free) < 2 then return new; end if;
  elsif not v_fits or v_claimable > v_free then
    return new; -- rafale ou bornes atteintes : les workers déjà réveillés enchaînent seuls
  end if;
  perform public.ai_worker_kick();
  return new;
end;
$$;
revoke execute on function public.ai_jobs_autopilot() from public, anon, authenticated;

-- Relais : un worker qui s'arrête à sa limite de temps réveille UN successeur (service role uniquement).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ai_worker_kick() to service_role;
  end if;
end $$;
