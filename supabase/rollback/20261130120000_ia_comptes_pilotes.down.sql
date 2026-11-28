-- Retour arrière de 20261130120000_ia_comptes_pilotes.sql.
-- À exécuter AVANT le retour arrière de 20261128120000 si les deux sont annulées.
-- ai_auto_gate_allows redevient exactement celle de 20261128120000 ('pilote' = administrateurs
-- seulement), puis le coupe-circuit annule les travaux en file des comptes qui ne passent plus.
-- La liste est ARCHIVÉE (trace de qui a été autorisé, par qui, quand), jamais supprimée.
do $do$
begin
  if to_regclass('public.ai_auto_gate') is not null then
    execute $fn$
create or replace function public.ai_auto_gate_allows(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case (select mode from public.ai_auto_gate where id = 1)
    when 'ouvert' then true
    when 'pilote' then exists (select 1 from public.app_admins a where a.user_id = p_user)
    else false end
$$;
    $fn$;
    revoke execute on function public.ai_auto_gate_allows(uuid) from public, anon, authenticated;
    if to_regprocedure('public.ai_account_cutoff()') is not null then
      perform public.ai_account_cutoff();
    end if;
  end if;
end $do$;

drop function if exists public.ai_admin_list_pilot_accounts();
drop function if exists public.ai_admin_add_pilot_account_by_email(text, text);
drop function if exists public.ai_admin_set_pilot_account(uuid, boolean, text);

do $$
begin
  if to_regclass('public.ai_pilot_accounts') is not null then
    if to_regclass('public.ai_pilot_accounts_archive') is not null then
      insert into public.ai_pilot_accounts_archive select * from public.ai_pilot_accounts on conflict do nothing;
      drop table public.ai_pilot_accounts;
    else
      alter table public.ai_pilot_accounts rename to ai_pilot_accounts_archive;
    end if;
  end if;
end $$;
