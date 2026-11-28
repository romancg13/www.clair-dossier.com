-- Comptes pilotes : ouverture progressive, compte par compte, de l'analyse automatique.
-- Additive et rejouable. EXIGE 20261128120000 (interrupteur ai_auto_gate) : refus explicite sinon.
--
--   * ai_pilot_accounts : liste tenue par l'administration (comptes de test, puis comptes
--     clients validés). Aucune écriture ni lecture client : seules les RPC ci-dessous écrivent.
--   * ai_auto_gate_allows : en mode 'pilote', passent les administrateurs ET les comptes de la
--     liste. 'ferme' (personne) et 'ouvert' (tous) ne changent pas : la liste ne donne aucun
--     droit hors du mode 'pilote'.
--   * Retirer un compte applique le même coupe-circuit que l'interrupteur (ai_account_cutoff) :
--     ses travaux « par compte » en file sont annulés et ai_enqueue refuse les suivants.

do $$
begin
  if to_regclass('public.ai_auto_gate') is null
     or to_regprocedure('public.ai_account_cutoff()') is null
     or to_regprocedure('public.ai_admin_audit(text,uuid,uuid,jsonb)') is null then
    raise exception 'INTERRUPTEUR_IA_ABSENT : appliquer 20261128120000 avant 20261130120000';
  end if;
end $$;

-- ── 1. Liste des comptes pilotes ────────────────────────────────────────────
create table if not exists public.ai_pilot_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null check (char_length(btrim(note)) between 1 and 200),
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.ai_pilot_accounts enable row level security;
revoke all on public.ai_pilot_accounts from public, anon, authenticated;
grant select on public.ai_pilot_accounts to authenticated;
drop policy if exists "ai_pilot_accounts_select" on public.ai_pilot_accounts;
-- Lecture réservée à l'administration. Aucune policy d'écriture : seules les RPC écrivent.
create policy "ai_pilot_accounts_select" on public.ai_pilot_accounts for select to authenticated using (public.is_admin());

-- ── 2. Interrupteur : 'pilote' = administrateurs OU comptes de la liste ─────
create or replace function public.ai_auto_gate_allows(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case (select mode from public.ai_auto_gate where id = 1)
    when 'ouvert' then true
    when 'pilote' then exists (select 1 from public.app_admins a where a.user_id = p_user)
                    or exists (select 1 from public.ai_pilot_accounts p where p.user_id = p_user)
    else false end
$$;
revoke execute on function public.ai_auto_gate_allows(uuid) from public, anon, authenticated;

-- ── 3. RPC administration ───────────────────────────────────────────────────
-- Ajoute (ou met à jour la note) / retire un compte. Journalisée. Le retrait coupe ses travaux.
create or replace function public.ai_admin_set_pilot_account(p_user uuid, p_enabled boolean, p_note text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
  v_annules integer := 0;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not coalesce(public.is_admin(), false) then raise exception 'FORBIDDEN'; end if;
  if p_enabled is null then raise exception 'ETAT_INVALIDE'; end if;
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'COMPTE_INTROUVABLE';
  end if;
  if p_enabled then
    if v_note = '' then raise exception 'NOTE_REQUISE'; end if;
    if char_length(v_note) > 200 then raise exception 'NOTE_TROP_LONGUE'; end if;
    insert into public.ai_pilot_accounts (user_id, note, added_by)
    values (p_user, v_note, auth.uid())
    on conflict (user_id) do update set note = excluded.note;
    perform public.ai_admin_audit('ia_compte_pilote_ajoute', null, p_user, jsonb_build_object('note', v_note));
  else
    delete from public.ai_pilot_accounts where user_id = p_user;
    v_annules := public.ai_account_cutoff();
    perform public.ai_admin_audit('ia_compte_pilote_retire', null, p_user, jsonb_build_object('travaux_annules', v_annules));
  end if;
  return p_enabled;
end;
$$;
revoke execute on function public.ai_admin_set_pilot_account(uuid, boolean, text) from public, anon;
grant execute on function public.ai_admin_set_pilot_account(uuid, boolean, text) to authenticated;

-- Ajout par e-mail : la résolution e-mail → compte se fait ici, jamais depuis le navigateur.
-- Le contrôle d'accès précède la recherche (un non-administrateur ne peut pas sonder les e-mails).
create or replace function public.ai_admin_add_pilot_account_by_email(p_email text, p_note text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user uuid;
  v_n integer;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not coalesce(public.is_admin(), false) then raise exception 'FORBIDDEN'; end if;
  if v_email = '' then raise exception 'COMPTE_INTROUVABLE'; end if;
  select count(*), (array_agg(u.id))[1] into v_n, v_user from auth.users u where lower(u.email) = v_email;
  if v_n = 0 then raise exception 'COMPTE_INTROUVABLE'; end if;
  if v_n > 1 then raise exception 'COMPTE_AMBIGU'; end if;
  perform public.ai_admin_set_pilot_account(v_user, true, p_note);
  return v_user;
end;
$$;
revoke execute on function public.ai_admin_add_pilot_account_by_email(text, text) from public, anon;
grant execute on function public.ai_admin_add_pilot_account_by_email(text, text) to authenticated;

create or replace function public.ai_admin_list_pilot_accounts()
returns table (user_id uuid, email text, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not coalesce(public.is_admin(), false) then raise exception 'FORBIDDEN'; end if;
  return query
    select p.user_id, u.email::text, p.note, p.created_at
      from public.ai_pilot_accounts p
      join auth.users u on u.id = p.user_id
     order by p.created_at desc, p.user_id;
end;
$$;
revoke execute on function public.ai_admin_list_pilot_accounts() from public, anon;
grant execute on function public.ai_admin_list_pilot_accounts() to authenticated;
