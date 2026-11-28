-- Sécurité V20 : registre de consommation, coupe-circuit élargi, colonnes réservées au serveur,
-- alertes de budget. Additive et rejouable.
-- Dépend de 20261023 (moteur), 20261102 (relecture), 20261118120000 (quotas),
-- 20261126120000 (abonnement actif) et 20261128120000 (interrupteur) : refus explicite sinon.
-- Retour arrière : supabase/rollback/20261130160000_ia_registre_consommation.down.sql
--
--   S1. ai_usage_ledger : chaque lecture réussie et chaque synthèse payées y laissent une ligne,
--       sans lien de suppression avec la pièce, le dossier ni le compte. Les trois compteurs
--       (pages du mois, dépense du compte, dépense globale) lisent ce registre : supprimer une
--       pièce ou un dossier ne rend plus ni pages ni budget.
--   S2. Coupe-circuit (interrupteur général + abonnement actif) appliqué à TOUT dossier activé par
--       son titulaire, et plus seulement aux dossiers activés « par compte ». Restent exemptés :
--       les dossiers d'essai (déjà bornés par trial_slots) et les activations d'un administrateur.
--   S7. dossier_documents : un client ne peut plus écrire les colonnes du moteur (generated_by,
--       ai_revision, review_status), ni créer un livrable, ni viser un fichier hors de son espace.
--   S12. ai_budget_alerts : une ligne par mois, portée et seuil — une alerte de budget au plus.
--
-- ATTENTION : 20261128120000 et son retour arrière redéfinissent ai_enqueue et ai_account_cutoff.
-- Les appliquer APRÈS cette migration efface le coupe-circuit élargi : rejouer alors ce fichier.
--
-- Après installation (éditeur SQL, propriétaire) : « select public.ai_account_cutoff(); » annule
-- les travaux déjà en file des dossiers que le coupe-circuit couvre désormais. La migration ne le
-- fait pas d'elle-même : elle ne modifie aucun travail existant.

do $$
begin
  if to_regclass('public.ai_extractions') is null
     or to_regclass('public.ai_analyses') is null
     or to_regprocedure('public.ai_quota_state(uuid)') is null
     or to_regprocedure('public.ai_auto_gate_allows(uuid)') is null
     or to_regprocedure('public.client_subscription_active(uuid)') is null then
    raise exception 'PREREQUIS_ABSENTS : appliquer 20261023, 20261102, 20261118120000, 20261126120000 et 20261128120000 avant 20261130160000';
  end if;
end $$;

-- ── S1. Registre de consommation (jamais recrédité) ─────────────────────────
-- user_id et dossier_id SANS clé étrangère : la ligne survit à la pièce, au dossier et au compte.
-- Chiffres seulement (pages, coût, modèle) : aucun contenu de dossier.
create table if not exists public.ai_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  dossier_id uuid,
  kind text not null check (kind in ('lecture', 'synthese')),
  pages integer not null default 0 check (pages >= 0),
  cost_cents numeric(12, 4) not null default 0 check (cost_cents >= 0),
  model text,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_ledger_user_month_idx on public.ai_usage_ledger (user_id, created_at);
create index if not exists ai_usage_ledger_month_idx on public.ai_usage_ledger (created_at);
-- Aucune policy, aucun droit client : lecture par les compteurs ci-dessous, écriture par les déclencheurs.
alter table public.ai_usage_ledger enable row level security;
revoke all on public.ai_usage_ledger from public, anon, authenticated;

-- Une ligne par appel payé. ai_extractions est REMPLACÉE à chaque relecture (upsert sur la
-- pièce) : une mise à jour ne compte que si c'est une nouvelle lecture réussie (horodatage
-- renouvelé, ou pièce jusque-là non lue) — jamais deux lignes pour la même écriture.
create or replace function public.ai_usage_record()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'ai_extractions' then
    if tg_op = 'INSERT' then
      if new.status <> 'ok' and coalesce(new.cost_cents, 0) <= 0 then return new; end if;
    elsif new.status <> 'ok'
       or (old.status = 'ok' and new.created_at is not distinct from old.created_at) then
      return new;
    end if;
    insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, created_at)
    values (new.user_id, new.dossier_id, 'lecture',
            case when new.status = 'ok' then greatest(coalesce(new.pages, 1), 1) else 0 end,
            greatest(coalesce(new.cost_cents, 0), 0), new.model, coalesce(new.created_at, now()));
  else
    -- « Aucune pièce exploitable » (ni modèle ni coût) : pas un appel payé.
    if new.model is null and coalesce(new.cost_cents, 0) <= 0 then return new; end if;
    insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, created_at)
    values (new.user_id, new.dossier_id, 'synthese', 0,
            greatest(coalesce(new.cost_cents, 0), 0), new.model, coalesce(new.created_at, now()));
  end if;
  return new;
end;
$$;
revoke execute on function public.ai_usage_record() from public, anon, authenticated;

drop trigger if exists ai_usage_extraction on public.ai_extractions;
create trigger ai_usage_extraction
  after insert or update on public.ai_extractions
  for each row execute function public.ai_usage_record();
drop trigger if exists ai_usage_analysis on public.ai_analyses;
create trigger ai_usage_analysis
  after insert on public.ai_analyses
  for each row execute function public.ai_usage_record();

-- Reprise initiale : lignes encore présentes du mois en cours. Une seule fois (registre vide) :
-- rejouer la migration ne compte jamais deux fois.
do $$
begin
  if not exists (select 1 from public.ai_usage_ledger) then
    insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, created_at)
    select e.user_id, e.dossier_id, 'lecture',
           case when e.status = 'ok' then greatest(coalesce(e.pages, 1), 1) else 0 end,
           greatest(coalesce(e.cost_cents, 0), 0), e.model, e.created_at
      from public.ai_extractions e
     where e.created_at >= date_trunc('month', now()) and (e.status = 'ok' or e.cost_cents > 0);
    insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, created_at)
    select a.user_id, a.dossier_id, 'synthese', 0, greatest(coalesce(a.cost_cents, 0), 0), a.model, a.created_at
      from public.ai_analyses a
     where a.created_at >= date_trunc('month', now()) and (a.model is not null or a.cost_cents > 0);
  end if;
end $$;

-- Compteurs : mêmes signatures, droits et attributs qu'à l'origine ; seule la source change.
-- Pages du mois (20261118120000).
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
    select sum(l.pages)::integer
      from public.ai_usage_ledger l
     where l.user_id = p_user
       and l.kind = 'lecture'
       and l.created_at >= date_trunc('month', now())), 0);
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

-- Dépense du mois pour un compte (20261023120000).
create or replace function public.ai_month_cost_cents(p_user uuid)
returns numeric language sql security definer set search_path = public as $$
  select coalesce((select sum(cost_cents) from public.ai_usage_ledger
                    where user_id = p_user and created_at >= date_trunc('month', now())), 0)
$$;
revoke execute on function public.ai_month_cost_cents(uuid) from public, anon, authenticated;

-- Dépense du mois, tous comptes confondus (20261104120000).
create or replace function public.ai_global_month_cost_cents()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select sum(cost_cents) from public.ai_usage_ledger
                    where created_at >= date_trunc('month', now())), 0)
$$;
revoke execute on function public.ai_global_month_cost_cents() from public, anon, authenticated;
grant execute on function public.ai_global_month_cost_cents() to service_role;

-- ── S2. Coupe-circuit pour tout dossier activé par son titulaire ────────────
-- Dossier d'essai ? La table trial_slots (20261125120000) peut ne pas être installée.
create or replace function public.ai_dossier_is_trial(p_dossier uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_trial boolean := false;
begin
  if to_regclass('public.trial_slots') is null then return false; end if;
  execute 'select exists (select 1 from public.trial_slots where dossier_id = $1)' into v_trial using p_dossier;
  return v_trial;
end;
$$;
revoke execute on function public.ai_dossier_is_trial(uuid) from public, anon, authenticated;

-- Le coupe-circuit s'applique-t-il à ce réglage ? Oui pour un dossier activé « par compte »
-- (règle de 20261128120000, inchangée) et, désormais, pour tout dossier activé par son
-- titulaire — sauf dossier d'essai et activation faite par un administrateur.
create or replace function public.ai_cutoff_applies(p_dossier uuid, p_owner uuid, p_enabled_by uuid, p_consent_reference text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(p_consent_reference, '') like 'compte:%'
      or coalesce(
           p_enabled_by = p_owner
           and not exists (select 1 from public.app_admins a where a.user_id = p_enabled_by)
           and not public.ai_dossier_is_trial(p_dossier),
           false)
$$;
revoke execute on function public.ai_cutoff_applies(uuid, uuid, uuid, text) from public, anon, authenticated;

-- Corps de 20261128120000 ; seule la portée du coupe-circuit change.
create or replace function public.ai_account_cutoff()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer;
begin
  update public.ai_jobs j set status = 'cancelled', finished_at = now(), updated_at = now()
    from public.dossier_ai_settings s
   where s.dossier_id = j.dossier_id
     and public.ai_cutoff_applies(s.dossier_id, s.user_id, s.enabled_by, s.consent_reference)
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
  v_by uuid;
begin
  select d.user_id, s.consent_reference, s.enabled_by into v_user, v_ref, v_by
    from public.dossiers d
    join public.dossier_ai_settings s on s.dossier_id = d.id and s.enabled_at is not null
   where d.id = p_dossier and d.deleted_at is null;
  if v_user is null or public.dossier_is_closed(p_dossier) then return; end if;
  if public.ai_cutoff_applies(p_dossier, v_user, v_by, v_ref)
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

-- ── S7. dossier_documents : colonnes réservées au serveur ───────────────────
-- Le rôle serveur (auth.uid() nul) et les administrateurs ne sont pas concernés.
-- Pour un client : colonnes du moteur ignorées à l'insertion et figées ensuite, type de ligne
-- figé (une pièce ne devient pas un livrable), aucun livrable créé, chemin de fichier dans son
-- propre espace de stockage (contrôlé à l'insertion et à chaque changement de chemin).
create or replace function public.dossier_documents_client_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or coalesce(public.is_admin(), false) then return new; end if;
  if tg_op = 'INSERT' then
    if new.kind = 'deliverable' then
      raise exception 'LIVRABLE_RESERVE' using errcode = '42501';
    end if;
    new.generated_by := null;
    new.ai_revision := null;
    new.review_status := null;
  else
    new.generated_by := old.generated_by;
    new.ai_revision := old.ai_revision;
    new.review_status := old.review_status;
    new.kind := old.kind;
  end if;
  if (tg_op = 'INSERT' or new.file_path is distinct from old.file_path)
     and not coalesce(starts_with(new.file_path, auth.uid()::text || '/'), false) then
    raise exception 'CHEMIN_HORS_ESPACE' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.dossier_documents_client_guard() from public, anon, authenticated;
drop trigger if exists dossier_documents_client_guard on public.dossier_documents;
create trigger dossier_documents_client_guard
  before insert or update on public.dossier_documents
  for each row execute function public.dossier_documents_client_guard();

-- ── S12. Alertes de budget : une par mois, portée et seuil ──────────────────
-- scope = 'global' ou l'identifiant technique du compte. Le worker insère la ligne AVANT
-- l'envoi : l'unicité garantit un seul e-mail. Chiffres seulement.
create table if not exists public.ai_budget_alerts (
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  scope text not null check (length(scope) between 1 and 64),
  threshold smallint not null check (threshold in (70, 90, 100)),
  spent_cents numeric(12, 4) not null,
  budget_cents integer not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'not_configured')),
  created_at timestamptz not null default now(),
  primary key (month, scope, threshold)
);
-- Aucune policy, aucun droit client : rôle serveur (ai-worker) uniquement.
alter table public.ai_budget_alerts enable row level security;
revoke all on public.ai_budget_alerts from public, anon, authenticated;
grant select, insert, update on public.ai_budget_alerts to service_role;
