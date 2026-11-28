-- Plafonds des offres : le nombre de dossiers ne se contourne plus par les brouillons.
-- Additive et rejouable. EXIGE 20261023 (moteur) et 20261130160000 (coupe-circuit élargi).
-- Retour arrière : supabase/rollback/20261201160000_plafonds_offres.down.sql
--
-- Règle en vigueur, INCHANGÉE (20260917120000, 20260918100000, 20260919120000) :
--   un dossier est décompté de l'offre à sa première validation (sortie de l'état brouillon),
--   une fois pour toutes ; un brouillon abandonné ne consomme rien ; supprimer, archiver ou
--   mettre à la corbeille ne recrédite rien ; un compte sans abonnement crée des dossiers et
--   dépose des pièces sans plafond (CGV art. 2).
--
-- Écart corrigé ici : un brouillon n'étant jamais décompté, un abonné pouvait faire lire par
-- le moteur les pièces d'autant de brouillons qu'il voulait (application mobile, appel direct),
-- donc dépasser 5 / 10 / 20 / 50 dossiers sans jamais en valider un seul.
--   1. Aucun travail de lecture ni de synthèse n'est mis en file pour un dossier jamais validé,
--      activé par son titulaire. Même portée que le coupe-circuit (ai_cutoff_applies) :
--      dossiers d'essai et activations faites par un administrateur non concernés.
--   2. À la validation (le dossier est alors décompté, ou refusé si le plafond est atteint),
--      les pièces déjà déposées sont mises en file : rien n'est perdu, rien n'est à redéposer.
--   3. Droit acquis conservé : les brouillons dont l'analyse était déjà activée à l'installation
--      de cette migration continuent d'être lus comme avant (table dossier_quota_acquis).
-- Non modifiés : dépôt de pièces, export, corbeille, quotas de pages et d'actions, dérogations.

do $$
begin
  if to_regclass('public.ai_jobs') is null
     or to_regclass('public.dossier_ai_settings') is null
     or to_regprocedure('public.ai_enqueue_dossier(uuid)') is null
     or to_regprocedure('public.ai_cutoff_applies(uuid, uuid, uuid, text)') is null then
    raise exception 'PREREQUIS_ABSENTS : appliquer 20261023 et 20261130160000 avant 20261201160000';
  end if;
end $$;

-- ── 3. Droits acquis (rempli une seule fois, à la première installation) ─────
create table if not exists public.dossier_quota_acquis (
  dossier_id uuid primary key references public.dossiers (id) on delete cascade,
  noted_at timestamptz not null default now()
);
comment on table public.dossier_quota_acquis is
  'Brouillons dont l''analyse automatique était déjà activée avant 20261201160000 : lus comme avant.';
-- Aucune policy : table réservée aux fonctions ci-dessous et au propriétaire de la base.
alter table public.dossier_quota_acquis enable row level security;
revoke all on public.dossier_quota_acquis from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'ai_jobs_dossier_valide' and not tgisinternal) then
    insert into public.dossier_quota_acquis (dossier_id)
    select d.id
      from public.dossiers d
      join public.dossier_ai_settings s on s.dossier_id = d.id and s.enabled_at is not null
     where d.submitted_at is null
    on conflict (dossier_id) do nothing;
  end if;
end $$;

-- ── 1. Mise en file : jamais pour un brouillon activé par son titulaire ──────
-- Ligne ignorée (comme ai_jobs_trial_gate) : le dépôt de la pièce, lui, réussit toujours.
create or replace function public.ai_jobs_dossier_valide()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_submitted timestamptz;
  v_by uuid;
  v_ref text;
begin
  -- Rendu et publication : aucun appel au modèle, et jamais sans lecture préalable.
  if new.kind not in ('extract', 'consolidate') then return new; end if;
  select d.submitted_at, s.enabled_by, s.consent_reference into v_submitted, v_by, v_ref
    from public.dossiers d
    left join public.dossier_ai_settings s on s.dossier_id = d.id
   where d.id = new.dossier_id;
  if not found or v_submitted is not null then return new; end if;
  if not public.ai_cutoff_applies(new.dossier_id, new.user_id, v_by, v_ref) then return new; end if;
  if exists (select 1 from public.dossier_quota_acquis a where a.dossier_id = new.dossier_id) then return new; end if;
  -- Une seule ligne d'explication par dossier dans son historique.
  insert into public.dossier_events (dossier_id, user_id, type, label)
  select new.dossier_id, new.user_id, 'ia_attente_validation',
         'Analyse automatique en attente : validez ce dossier pour lancer la lecture de vos pièces'
   where not exists (select 1 from public.dossier_events e
                      where e.dossier_id = new.dossier_id and e.type = 'ia_attente_validation');
  return null;
end;
$$;
revoke execute on function public.ai_jobs_dossier_valide() from public, anon, authenticated;
drop trigger if exists ai_jobs_dossier_valide on public.ai_jobs;
create trigger ai_jobs_dossier_valide
  before insert on public.ai_jobs
  for each row execute function public.ai_jobs_dossier_valide();

-- ── 2. Validation : les pièces déjà déposées partent en lecture ──────────────
-- ai_enqueue_dossier ne fait rien si l'analyse n'est pas activée, si l'abonnement n'est plus
-- actif ou si le dossier est clos (contrôles de ai_enqueue, inchangés).
create or replace function public.dossiers_valide_reprise_ia()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.submitted_at is null and new.submitted_at is not null
     and exists (select 1 from public.dossier_ai_settings s
                  where s.dossier_id = new.id and s.enabled_at is not null) then
    perform public.ai_enqueue_dossier(new.id);
  end if;
  return new;
end;
$$;
revoke execute on function public.dossiers_valide_reprise_ia() from public, anon, authenticated;
drop trigger if exists dossiers_valide_reprise_ia on public.dossiers;
create trigger dossiers_valide_reprise_ia
  after update on public.dossiers
  for each row execute function public.dossiers_valide_reprise_ia();
