-- Retour arrière de 20261130160000_ia_registre_consommation.sql.
-- Hors de supabase/migrations : jamais appliqué automatiquement. Exécution manuelle, par le
-- propriétaire, APRÈS export de la base.
--
-- État retrouvé : celui de 20261130150000.
--   * les trois compteurs relisent ai_extractions / ai_analyses (une suppression de pièce ou de
--     dossier rend de nouveau pages et budget : c'est le défaut que la migration corrigeait) ;
--   * le coupe-circuit ne vise de nouveau que les dossiers activés « par compte » ;
--   * les colonnes du moteur sur dossier_documents redeviennent modifiables par le titulaire.
-- PERTE ASSUMÉE : le registre ai_usage_ledger et le journal ai_budget_alerts sont supprimés
-- (chiffres seulement, aucun contenu de dossier). Les exporter avant si l'historique compte :
-- à la réinstallation, la reprise ne retrouve que les lignes encore présentes du mois en cours.
-- Redéployer en même temps la version précédente de ai-worker (elle n'écrit pas ai_budget_alerts).

-- ── S7 ──────────────────────────────────────────────────────────────────────
drop trigger if exists dossier_documents_client_guard on public.dossier_documents;
drop function if exists public.dossier_documents_client_guard();

-- ── S2 : corps de 20261128120000 ────────────────────────────────────────────
create or replace function public.ai_account_cutoff()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer;
begin
  update public.ai_jobs j set status = 'cancelled', finished_at = now(), updated_at = now()
    from public.dossier_ai_settings s
   where s.dossier_id = j.dossier_id and s.consent_reference like 'compte:%'
     and j.status in ('queued', 'running')
     and not (public.ai_auto_gate_allows(s.user_id) and public.client_subscription_active(s.user_id));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.ai_account_cutoff() from public, anon, authenticated;

create or replace function public.ai_enqueue(p_dossier uuid, p_kind text, p_document uuid, p_delay interval default '0 seconds')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_ref text;
begin
  select d.user_id, s.consent_reference into v_user, v_ref
    from public.dossiers d
    join public.dossier_ai_settings s on s.dossier_id = d.id and s.enabled_at is not null
   where d.id = p_dossier and d.deleted_at is null;
  if v_user is null or public.dossier_is_closed(p_dossier) then return; end if;
  if coalesce(v_ref, '') like 'compte:%'
     and not (public.ai_auto_gate_allows(v_user) and public.client_subscription_active(v_user)) then return; end if;
  insert into public.ai_jobs (dossier_id, user_id, kind, document_id, run_after)
  values (p_dossier, v_user, p_kind, p_document, now() + p_delay)
  on conflict (dossier_id, kind, coalesce(document_id, '00000000-0000-0000-0000-000000000000'::uuid))
    where status in ('queued', 'running')
  do update set run_after = greatest(public.ai_jobs.run_after, excluded.run_after), updated_at = now()
    where public.ai_jobs.status = 'queued';
end;
$$;
revoke execute on function public.ai_enqueue(uuid, text, uuid, interval) from public, anon, authenticated;

drop function if exists public.ai_cutoff_applies(uuid, uuid, uuid, text);
drop function if exists public.ai_dossier_is_trial(uuid);

-- ── S1 : compteurs d'origine (20261118120000, 20261023120000, 20261104120000) ─
create or replace function public.ai_quota_state(p_user uuid)
returns table (
  pages_limit integer,
  actions_limit integer,
  pages_used integer,
  actions_used integer,
  plan_id text
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ov_pages integer;
  v_ov_actions integer;
  v_plan_pages integer;
  v_plan_actions integer;
begin
  plan_id := null;

  select o.ai_pages_month, o.ai_actions_month
    into v_ov_pages, v_ov_actions
    from public.entitlement_overrides o
   where o.user_id = p_user
     and o.active
     and o.revoked_at is null
     and o.starts_at <= now()
     and (o.expires_at is null or o.expires_at > now())
     and (o.ai_pages_month is not null or o.ai_actions_month is not null)
   order by o.created_at desc
   limit 1;

  select pe.ai_pages_month, pe.ai_actions_month, s.plan_id
    into v_plan_pages, v_plan_actions, plan_id
    from public.subscriptions s
    left join public.plan_entitlements pe on pe.plan_id = s.plan_id
   where s.user_id = p_user
     and (s.status in ('active', 'trialing', 'past_due')
          or (s.status = 'canceled' and s.current_period_end > now()))
   order by s.current_period_end desc nulls last, s.updated_at desc
   limit 1;

  pages_limit := coalesce(v_ov_pages, v_plan_pages);
  actions_limit := coalesce(v_ov_actions, v_plan_actions);

  pages_used := coalesce((
    select sum(greatest(coalesce(e.pages, 1), 1))::integer
      from public.ai_extractions e
     where e.user_id = p_user
       and e.status = 'ok'
       and e.created_at >= date_trunc('month', now())), 0);
  actions_used := coalesce((
    select count(*)::integer
      from public.ai_action_events a
     where a.user_id = p_user
       and a.created_at >= date_trunc('month', now())), 0);

  return next;
end;
$$;
revoke execute on function public.ai_quota_state(uuid) from public, anon, authenticated;
grant execute on function public.ai_quota_state(uuid) to service_role;

create or replace function public.ai_month_cost_cents(p_user uuid)
returns numeric language sql security definer set search_path = public as $$
  select coalesce((select sum(cost_cents) from public.ai_extractions where user_id = p_user and created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_cents) from public.ai_analyses   where user_id = p_user and created_at >= date_trunc('month', now())), 0)
$$;
revoke execute on function public.ai_month_cost_cents(uuid) from public, anon, authenticated;

create or replace function public.ai_global_month_cost_cents()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select sum(cost_cents) from public.ai_extractions where created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_cents) from public.ai_analyses   where created_at >= date_trunc('month', now())), 0)
$$;
revoke execute on function public.ai_global_month_cost_cents() from public, anon, authenticated;
grant execute on function public.ai_global_month_cost_cents() to service_role;

drop trigger if exists ai_usage_extraction on public.ai_extractions;
drop trigger if exists ai_usage_analysis on public.ai_analyses;
drop function if exists public.ai_usage_record();
drop table if exists public.ai_usage_ledger;

-- ── S12 ─────────────────────────────────────────────────────────────────────
drop table if exists public.ai_budget_alerts;
