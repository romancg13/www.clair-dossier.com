-- Testeurs de la recette hébergée privée (docs/recette/RECETTE_HEBERGEE.md).
--
-- Un testeur reçoit un lien privé /essai?jeton=… : la fonction Edge « essai-acces » vérifie le
-- jeton (seule son empreinte sha256 est stockée), crée ou retrouve SON compte (créé par cette
-- invitation, jamais un compte existant), enregistre son accord, pose une dérogation d'offre
-- bornée (1 dossier, 60 pages, 30 questions, échéance = expiration) et renvoie un lien de
-- connexion à usage unique. Le testeur n'a AUCUN droit d'administration.
--
--   * Jeton réutilisable jusqu'à expiration (7 jours au plus), révocable, plafonné à 20 entrées.
--   * RPC d'administration : création et révocation (is_admin) ; les mêmes fonctions internes
--     servent aux scripts (scripts/recette-hebergee/inviter.mjs, rôle serveur seulement).
--   * Effacement automatique : tâche pg_cron quotidienne (si pg_cron est installé) qui expire les
--     invitations puis appelle essai-acces { action: 'purge' } — l'adresse des fonctions est lue
--     dans le coffre (secret « clairdossier_functions_url », posé par l'installateur de la
--     recette uniquement) : sans ce secret (production), aucun appel n'est fait.
--   * Avis des testeurs : public.tester_feedback (RLS : chacun les siens, l'administration tout).
--
-- Idempotente. Retour arrière : supabase/rollback/20261203130000_testeurs.down.sql.

do $$
begin
  if to_regclass('public.entitlement_overrides') is null
     or to_regprocedure('public.is_admin()') is null
     or not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'entitlement_overrides' and column_name = 'ai_actions_month') then
    raise exception 'PREREQUIS_ABSENTS : appliquer 20260917120000 et 20261118120000 avant 20261203130000';
  end if;
end $$;

-- ── 1. Invitations ──────────────────────────────────────────────────────────
create table if not exists public.tester_invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- effacée (null) une fois le compte supprimé : minimisation
  email text check (email is null or (email = lower(btrim(email)) and length(email) <= 254
                    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  user_id uuid references auth.users (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'revoquee', 'expiree', 'effacee')),
  expires_at timestamptz not null,
  dossier_limit integer not null default 1 check (dossier_limit between 0 and 5),
  ai_pages_month integer not null default 60 check (ai_pages_month between 0 and 500),
  ai_actions_month integer not null default 30 check (ai_actions_month between 0 and 200),
  budget_cents integer not null default 500 check (budget_cents between 0 and 2000),
  max_uses integer not null default 20 check (max_uses between 1 and 100),
  uses integer not null default 0,
  override_id uuid references public.entitlement_overrides (id) on delete set null,
  consent_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  erased_at timestamptz,
  constraint tester_invitations_email_tant_que_non_efface check (status = 'effacee' or email is not null)
);
-- Une seule invitation active par adresse.
create unique index if not exists tester_invitations_une_active
  on public.tester_invitations (email) where status = 'active';
create index if not exists tester_invitations_user_idx on public.tester_invitations (user_id);

alter table public.tester_invitations enable row level security;
revoke all on table public.tester_invitations from public, anon, authenticated;
grant select on table public.tester_invitations to authenticated;
drop policy if exists "tester_invitations_select_admin" on public.tester_invitations;
-- Lecture réservée à l'administration ; le testeur passe par my_tester_status(). Aucune écriture directe.
create policy "tester_invitations_select_admin" on public.tester_invitations
  for select to authenticated using (public.is_admin());

-- ── 2. Création, révocation (internes : rôle serveur seulement) ─────────────
create or replace function public.tester_invitation_create(p_email text, p_days integer default 7, p_by uuid default null)
returns table (invitation_id uuid, jeton text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_jeton text;
  v_id uuid;
  v_exp timestamptz;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v_email) > 254 then
    raise exception 'TESTEUR_EMAIL_INVALIDE' using errcode = '22023';
  end if;
  if p_days is null or p_days < 1 or p_days > 7 then
    raise exception 'TESTEUR_DUREE_INVALIDE : 1 à 7 jours' using errcode = '22023';
  end if;
  -- Jamais un compte d'administration derrière un lien de testeur.
  if exists (select 1 from auth.users u join public.app_admins a on a.user_id = u.id where lower(u.email) = v_email) then
    raise exception 'TESTEUR_ADRESSE_ADMIN' using errcode = '42501';
  end if;
  if exists (select 1 from public.tester_invitations t where t.email = v_email and t.status = 'active') then
    raise exception 'TESTEUR_DEJA_INVITE' using errcode = '23505';
  end if;
  -- 256 bits issus de trois gen_random_uuid() (tirage pg_strong_random), rendus en hexadécimal.
  v_jeton := encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex');
  v_exp := now() + make_interval(days => p_days);
  insert into public.tester_invitations (token_hash, email, expires_at, created_by)
  values (encode(sha256(convert_to(v_jeton, 'UTF8')), 'hex'), v_email, v_exp, p_by)
  returning id into v_id;
  -- Le jeton clair n'est rendu qu'ici, une seule fois ; seule son empreinte est conservée.
  return query select v_id, v_jeton, v_exp;
end;
$$;
revoke execute on function public.tester_invitation_create(text, integer, uuid) from public, anon, authenticated;

create or replace function public.tester_invitation_revoke(p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_override uuid;
begin
  update public.tester_invitations
     set status = 'revoquee', revoked_at = now()
   where id = p_id and status = 'active'
   returning override_id into v_override;
  if not found then return false; end if;
  update public.entitlement_overrides
     set active = false, revoked_at = coalesce(revoked_at, now())
   where id = v_override and active;
  return true;
end;
$$;
revoke execute on function public.tester_invitation_revoke(uuid) from public, anon, authenticated;

-- RPC de la console : administrateur seulement.
create or replace function public.admin_create_tester_invitation(p_email text, p_days integer default 7)
returns table (invitation_id uuid, jeton text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'TESTEUR_RESERVE_ADMIN' using errcode = '42501';
  end if;
  return query select * from public.tester_invitation_create(p_email, p_days, auth.uid());
end;
$$;
revoke execute on function public.admin_create_tester_invitation(text, integer) from public, anon;
grant execute on function public.admin_create_tester_invitation(text, integer) to authenticated;

create or replace function public.admin_revoke_tester_invitation(p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'TESTEUR_RESERVE_ADMIN' using errcode = '42501';
  end if;
  return public.tester_invitation_revoke(p_id);
end;
$$;
revoke execute on function public.admin_revoke_tester_invitation(uuid) from public, anon;
grant execute on function public.admin_revoke_tester_invitation(uuid) to authenticated;

-- ── 3. Entrée du testeur (fonction Edge essai-acces, rôle serveur) ──────────
-- Lecture d'une invitation par l'empreinte du jeton. Refus explicites, jamais d'effet de bord.
create or replace function public.tester_redeem(p_token_hash text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.tester_invitations%rowtype;
begin
  select * into r from public.tester_invitations where token_hash = p_token_hash;
  if not found then raise exception 'TESTEUR_JETON_INVALIDE'; end if;
  if r.status = 'revoquee' then raise exception 'TESTEUR_REVOQUE'; end if;
  if r.status = 'effacee' or (r.used_at is not null and r.user_id is null) then raise exception 'TESTEUR_DONNEES_SUPPRIMEES'; end if;
  if r.status = 'expiree' or r.expires_at <= now() then raise exception 'TESTEUR_EXPIRE'; end if;
  if r.uses >= r.max_uses then raise exception 'TESTEUR_ENTREES_EPUISEES'; end if;
  return jsonb_build_object('id', r.id, 'token_hash', r.token_hash, 'email', r.email, 'user_id', r.user_id,
                            'expires_at', r.expires_at, 'consent_at', r.consent_at);
end;
$$;
revoke execute on function public.tester_redeem(text) from public, anon, authenticated;
grant execute on function public.tester_redeem(text) to service_role;

-- Rattache le compte (celui créé PAR cette invitation : app_metadata.testeur_invitation = id),
-- enregistre l'accord et pose la dérogation bornée. Rend l'identifiant du compte.
create or replace function public.tester_activate(p_invitation uuid, p_consent boolean)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.tester_invitations%rowtype;
  v_user uuid;
  v_override uuid;
begin
  select * into r from public.tester_invitations where id = p_invitation for update;
  if not found or r.status <> 'active' or r.expires_at <= now() then raise exception 'TESTEUR_INVITATION_INACTIVE'; end if;
  if r.uses >= r.max_uses then raise exception 'TESTEUR_ENTREES_EPUISEES'; end if;
  if r.used_at is not null and r.user_id is null then raise exception 'TESTEUR_DONNEES_SUPPRIMEES'; end if;
  v_user := r.user_id;
  if v_user is null then
    select u.id into v_user from auth.users u
     where lower(u.email) = r.email and u.raw_app_meta_data ->> 'testeur_invitation' = r.id::text;
    if v_user is null then raise exception 'TESTEUR_COMPTE_EXISTANT'; end if;
  end if;
  if exists (select 1 from public.app_admins a where a.user_id = v_user) then
    raise exception 'TESTEUR_ADRESSE_ADMIN' using errcode = '42501';
  end if;
  if r.consent_at is null and coalesce(p_consent, false) is false then raise exception 'TESTEUR_ACCORD_REQUIS'; end if;

  v_override := r.override_id;
  if v_override is null or not exists (select 1 from public.entitlement_overrides o where o.id = v_override and o.active) then
    update public.entitlement_overrides set active = false, revoked_at = now() where user_id = v_user and active;
    insert into public.entitlement_overrides (user_id, mode, dossier_limit, ai_pages_month, ai_actions_month, reason, expires_at, created_by)
    values (v_user, 'custom_limit', r.dossier_limit, r.ai_pages_month, r.ai_actions_month,
            'Testeur — recette hébergée privée', r.expires_at, r.created_by)
    returning id into v_override;
  end if;

  update public.tester_invitations
     set user_id = v_user, override_id = v_override, uses = uses + 1,
         used_at = coalesce(used_at, now()), consent_at = coalesce(consent_at, now())
   where id = r.id;
  return v_user;
end;
$$;
revoke execute on function public.tester_activate(uuid, boolean) from public, anon, authenticated;
grant execute on function public.tester_activate(uuid, boolean) to service_role;

-- ── 4. Côté testeur ─────────────────────────────────────────────────────────
create or replace function public.is_active_tester()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.tester_invitations t
                  where t.user_id = auth.uid() and t.status = 'active' and t.expires_at > now() and t.consent_at is not null);
$$;
revoke execute on function public.is_active_tester() from public, anon;
grant execute on function public.is_active_tester() to authenticated;

-- Sa propre invitation, sans l'empreinte du jeton. Aucune ligne pour un compte ordinaire.
create or replace function public.my_tester_status()
returns table (status text, expires_at timestamptz, consent_at timestamptz, dossier_limit integer,
               ai_pages_month integer, ai_actions_month integer, budget_cents integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.status, t.expires_at, t.consent_at, t.dossier_limit, t.ai_pages_month, t.ai_actions_month, t.budget_cents
    from public.tester_invitations t
   where t.user_id = auth.uid()
   order by t.created_at desc limit 1;
$$;
revoke execute on function public.my_tester_status() from public, anon;
grant execute on function public.my_tester_status() to authenticated;

-- ── 5. Avis ─────────────────────────────────────────────────────────────────
create table if not exists public.tester_feedback (
  id uuid primary key default gen_random_uuid(),
  -- conservé sans lien avec le compte après son effacement
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  note smallint check (note is null or note between 1 and 5),
  message text not null check (length(btrim(message)) between 1 and 2000),
  page text check (page is null or length(page) <= 200),
  created_at timestamptz not null default now()
);
alter table public.tester_feedback enable row level security;
revoke all on table public.tester_feedback from public, anon, authenticated;
grant select, insert on table public.tester_feedback to authenticated;
drop policy if exists "tester_feedback_insert_own" on public.tester_feedback;
create policy "tester_feedback_insert_own" on public.tester_feedback
  for insert to authenticated with check (user_id = auth.uid() and public.is_active_tester());
drop policy if exists "tester_feedback_select" on public.tester_feedback;
create policy "tester_feedback_select" on public.tester_feedback
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- ── 6. Effacement (rôle serveur) ────────────────────────────────────────────
-- Expire les invitations échues et coupe leurs dérogations. Rend le nombre d'invitations à effacer.
create or replace function public.tester_expire()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer;
begin
  update public.tester_invitations set status = 'expiree' where status = 'active' and expires_at <= now();
  update public.entitlement_overrides o
     set active = false, revoked_at = coalesce(o.revoked_at, now())
    from public.tester_invitations t
   where t.override_id = o.id and t.status in ('expiree', 'revoquee') and o.active;
  select count(*)::integer into v_n from public.tester_invitations where status in ('expiree', 'revoquee');
  return v_n;
end;
$$;
revoke execute on function public.tester_expire() from public, anon, authenticated;
grant execute on function public.tester_expire() to service_role;

create or replace function public.tester_purge_candidates()
returns table (invitation_id uuid, user_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.tester_expire();
  return query select t.id, t.user_id from public.tester_invitations t where t.status in ('expiree', 'revoquee') order by t.expires_at;
end;
$$;
revoke execute on function public.tester_purge_candidates() from public, anon, authenticated;
grant execute on function public.tester_purge_candidates() to service_role;

-- Après suppression du compte et de ses fichiers (essai-acces) : l'invitation ne garde ni adresse ni compte.
create or replace function public.tester_mark_erased(p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.tester_invitations t
     set status = 'effacee', email = null, user_id = null, erased_at = now()
   where t.id = p_id and t.status in ('expiree', 'revoquee')
     and (t.user_id is null or not exists (select 1 from auth.users u where u.id = t.user_id));
  return found;
end;
$$;
revoke execute on function public.tester_mark_erased(uuid) from public, anon, authenticated;
grant execute on function public.tester_mark_erased(uuid) to service_role;

-- Appel quotidien. Sans le secret « clairdossier_functions_url » dans le coffre (production), aucun appel.
create or replace function public.tester_purge_call()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n integer := public.tester_expire();
  v_url text;
  v_token text;
begin
  if v_n = 0 or to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then return v_n; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_url using 'clairdossier_functions_url';
  if v_url is null or v_url !~ '^https://[a-z0-9.-]+/functions/v1$' then return v_n; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_token using 'clairdossier_ai_worker_token';
  perform net.http_post(
    url := v_url || '/essai-acces',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-token', coalesce(v_token, '')),
    body := '{"action":"purge"}'::jsonb
  );
  return v_n;
end;
$$;
revoke execute on function public.tester_purge_call() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-testeurs-effacement';
    perform cron.schedule('clairdossier-testeurs-effacement', '20 3 * * *', $cron$select public.tester_purge_call()$cron$);
  end if;
end $$;
