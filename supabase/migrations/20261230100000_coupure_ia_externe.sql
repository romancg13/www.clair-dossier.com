-- Coupure des envois vers une IA externe, imposée par la base. Additive et rejouable.
--
-- Principe : la lecture et la synthèse d'un dossier ne sont possibles que sur une installation
-- « sur site » (moteur exécuté dans le réseau du client). Partout ailleurs (« heberge »), la base
-- refuse de mettre en file, de réclamer et d'enregistrer ces travaux, même si une ancienne
-- autorisation, un ancien worker ou une clé de fournisseur existent encore.
--
--   1. installation : mode de l'instance, modifiable par le seul propriétaire de la base ;
--   2. mise à l'écart des travaux en file ou en cours (historique conservé, rien n'est effacé) ;
--   3. déclencheurs de garde : ai_jobs, ai_extractions, ai_analyses, réglages d'accord, essais ;
--   4. anciens points d'entrée fermés (accord du compte, activation par dossier, interrupteur) ;
--   5. choix fonctionnel « analyser » (pause / reprise), distinct de l'abonnement et des anciens
--      accords, qui restent consultables et ne sont ni repris ni simulés ;
--   6. nouveau protocole de réclamation (moteur_*) que les anciens workers ne connaissent pas.
--
-- Les anciens workers appellent ai_claim_jobs : elle ne rend plus rien. Un worker resté en vol ne
-- peut plus enregistrer de résultat (garde 3).
-- Retour arrière : supabase/rollback/20261230100000_coupure_ia_externe.down.sql. Il retire le moteur
-- local et laisse la coupure en place : aucun retour arrière ne rouvre un envoi externe.

-- ── 1. Mode de l'installation ────────────────────────────────────────────────
-- Une transaction longue en cours fait échouer la migration au lieu de bloquer le site derrière elle.
set local lock_timeout = '5s';

create table if not exists public.installation (
  id boolean primary key default true check (id),
  mode text not null default 'heberge' check (mode in ('heberge', 'sur_site')),
  version text check (version is null or length(version) <= 60),
  moteur_etat text not null default 'absent' check (moteur_etat in ('absent', 'pret', 'sature', 'indisponible')),
  moteur_modele text check (moteur_modele is null or length(moteur_modele) <= 200),
  moteur_ocr boolean not null default false,
  moteur_vu_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.installation (id) values (true) on conflict do nothing;
alter table public.installation enable row level security;
-- Aucun droit d'écriture, y compris pour le rôle serveur : une clé de service ne peut pas ouvrir le mode.
revoke all on public.installation from public, anon, authenticated, service_role;
grant select on public.installation to service_role;

create or replace function public.installation_sur_site()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select mode = 'sur_site' from public.installation), false)
$$;
revoke execute on function public.installation_sur_site() from public, anon;
grant execute on function public.installation_sur_site() to authenticated, service_role;

-- Appelée une fois par l'installateur, connecté en propriétaire de la base du client.
create or replace function public.installation_passer_sur_site(p_version text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.installation set mode = 'sur_site', version = left(p_version, 60), updated_at = now() where id;
  -- Tâches planifiées qui appelaient le service hébergé de l'éditeur : inutiles et interdites sur site.
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$select cron.unschedule(jobid) from cron.job
                where jobname in ('clairdossier-ai-worker', 'clairdossier-abonnements-rapprochement')$q$;
  end if;
end;
$$;
revoke execute on function public.installation_passer_sur_site(text) from public, anon, authenticated, service_role;

-- ── 2. Lieu du traitement, puis mise à l'écart des travaux existants ─────────
-- null = produit avant la coupure (moteur externe d'alors) ; 'local' = moteur sur site.
alter table public.ai_extractions add column if not exists lieu_traitement text check (lieu_traitement is null or lieu_traitement = 'local');
alter table public.ai_analyses add column if not exists lieu_traitement text check (lieu_traitement is null or lieu_traitement = 'local');
alter table public.ai_jobs add column if not exists priorite smallint not null default 2 check (priorite between 1 and 3);

-- L'état d'origine est gardé dans last_error ; aucun mécanisme ne reprend un travail « cancelled ».
update public.ai_jobs
   set last_error = left('COUPURE_IA_EXTERNE (état précédent : ' || status || ')' || coalesce(' — ' || last_error, ''), 2000),
       status = 'cancelled', finished_at = now(), lease_until = null, locked_by = null, updated_at = now()
 where kind in ('extract', 'consolidate') and status in ('queued', 'running')
   and not public.installation_sur_site();

-- ── 3. Gardes ────────────────────────────────────────────────────────────────
create or replace function public.coupure_ai_jobs()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind in ('extract', 'consolidate') and new.status in ('queued', 'running')
     and not public.installation_sur_site() then
    -- Dépôt d'une pièce : la pièce est enregistrée, aucun travail n'est créé.
    if tg_op = 'INSERT' then return null; end if;
    raise exception 'ANALYSE_LOCALE_ABSENTE' using errcode = '42501',
      hint = 'Aucune analyse externe. L''analyse exige une installation sur site.';
  end if;
  return new;
end;
$$;
revoke execute on function public.coupure_ai_jobs() from public, anon, authenticated;
drop trigger if exists a_coupure_ai_jobs on public.ai_jobs;
create trigger a_coupure_ai_jobs before insert or update on public.ai_jobs
  for each row execute function public.coupure_ai_jobs();

-- Un résultat nouveau n'entre que s'il vient du moteur local d'une installation sur site.
create or replace function public.coupure_ai_resultats()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.data is not distinct from old.data and new.model is not distinct from old.model
     and new.lieu_traitement is not distinct from old.lieu_traitement then
    return new; -- relecture, publication : le contenu ne change pas
  end if;
  if new.lieu_traitement is distinct from 'local' or not public.installation_sur_site() then
    raise exception 'RESULTAT_EXTERNE_REFUSE' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.coupure_ai_resultats() from public, anon, authenticated;
drop trigger if exists a_coupure_ai_extractions on public.ai_extractions;
create trigger a_coupure_ai_extractions before insert or update on public.ai_extractions
  for each row execute function public.coupure_ai_resultats();
drop trigger if exists a_coupure_ai_analyses on public.ai_analyses;
create trigger a_coupure_ai_analyses before insert or update on public.ai_analyses
  for each row execute function public.coupure_ai_resultats();

-- Aucun nouvel accord de transfert ne peut être enregistré, même par une ancienne version des
-- fonctions. Les lignes existantes restent la preuve des envois passés ; un retrait reste possible.
create or replace function public.coupure_accords()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.enabled_at is null then return new; end if;
  if tg_op = 'UPDATE' and new.enabled_at is not distinct from old.enabled_at
     and new.terms_version is not distinct from old.terms_version then return new; end if;
  raise exception 'ANALYSE_FERMEE' using errcode = '42501';
end;
$$;
revoke execute on function public.coupure_accords() from public, anon, authenticated;
drop trigger if exists a_coupure_accord_compte on public.ai_account_settings;
create trigger a_coupure_accord_compte before insert or update on public.ai_account_settings
  for each row execute function public.coupure_accords();
drop trigger if exists a_coupure_accord_dossier on public.dossier_ai_settings;
create trigger a_coupure_accord_dossier before insert or update on public.dossier_ai_settings
  for each row execute function public.coupure_accords();

-- Essais de l'analyse externe : fermés et non réouvrables.
create or replace function public.coupure_essais()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.enabled := false;
  return new;
end;
$$;
revoke execute on function public.coupure_essais() from public, anon, authenticated;
do $$
begin
  if to_regclass('public.trial_settings') is not null then
    drop trigger if exists a_coupure_essais on public.trial_settings;
    create trigger a_coupure_essais before insert or update on public.trial_settings
      for each row execute function public.coupure_essais();
    update public.trial_settings set enabled = false where enabled;
  end if;
end $$;

-- ── 4. Anciens points d'entrée ───────────────────────────────────────────────
-- Les anciens clients (PWA en cache) reçoivent des réponses qu'ils savent déjà traiter :
-- gate_allows = false masque la demande, ANALYSE_FERMEE affiche « analyse fermée ».
create or replace function public.ai_auto_gate_allows(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$ select false $$;
revoke execute on function public.ai_auto_gate_allows(uuid) from public, anon, authenticated;

create or replace function public.accept_ai_account(p_terms_version text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'ANALYSE_FERMEE';
end;
$$;

create or replace function public.enable_ai_processing(p_dossier uuid, p_terms_version text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'ANALYSE_FERMEE';
end;
$$;

create or replace function public.ai_admin_enable(p_dossier uuid, p_terms_version text, p_consent_reference text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'ANALYSE_FERMEE';
end;
$$;

create or replace function public.ai_admin_set_auto_gate(p_mode text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not coalesce(public.is_admin(), false) then raise exception 'FORBIDDEN'; end if;
  if p_mode is distinct from 'ferme' then raise exception 'ANALYSE_FERMEE'; end if;
  return 'ferme';
end;
$$;

-- Ancien protocole : ne rend plus jamais de travail, quel que soit le mode.
create or replace function public.ai_claim_jobs(p_worker text, p_limit integer default 5)
returns setof public.ai_jobs language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  return;
end;
$$;

-- Assistant par modèle externe : aucune réservation possible, donc aucun appel.
create or replace function public.assistant_reserve(p_user uuid, p_micro bigint, p_cap_global_micro bigint, p_cap_user_micro bigint)
returns boolean language sql security definer set search_path = public, pg_temp as $$ select false $$;

-- L'interrupteur garde la trace de son ancien état, puis se ferme.
alter table public.ai_auto_gate add column if not exists mode_avant_coupure text;
update public.ai_auto_gate set mode_avant_coupure = mode, mode = 'ferme', updated_at = now(), updated_by = null
 where id = 1 and mode <> 'ferme';
-- Même une ancienne migration rejouée ou une clé de service ne peut pas le rouvrir.
create or replace function public.coupure_auto_gate()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.mode := 'ferme';
  return new;
end;
$$;
revoke execute on function public.coupure_auto_gate() from public, anon, authenticated;
create or replace trigger a_coupure_auto_gate before insert or update on public.ai_auto_gate
  for each row execute function public.coupure_auto_gate();

-- ── 5. Choix fonctionnel : analyser ou non, sur site ─────────────────────────
-- Ce n'est ni un accord de transfert ni un droit d'abonnement : une simple commande de pause.
-- dossier_id null = réglage de l'organisation (compte du titulaire).
create table if not exists public.analyse_choix (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  dossier_id uuid references public.dossiers (id) on delete cascade,
  active boolean not null,
  modifie_par uuid,
  modifie_at timestamptz not null default now()
);
create unique index if not exists analyse_choix_portee_idx
  on public.analyse_choix (user_id, coalesce(dossier_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists analyse_choix_dossier_idx on public.analyse_choix (dossier_id);
alter table public.analyse_choix enable row level security;
revoke all on public.analyse_choix from public, anon, authenticated;
grant select on public.analyse_choix to service_role;

-- Réglage du compte. Sans choix exprimé, une désactivation antérieure reste respectée.
create or replace function public.analyse_compte_active(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select c.active from public.analyse_choix c where c.user_id = p_user and c.dossier_id is null),
    not exists (select 1 from public.ai_account_settings a
                 where a.user_id = p_user and a.enabled_at is null and a.disabled_at is not null))
$$;
revoke execute on function public.analyse_compte_active(uuid) from public, anon, authenticated;
grant execute on function public.analyse_compte_active(uuid) to service_role;

-- L'analyse d'un dossier est possible : installation sur site, dossier ouvert, aucune pause.
create or replace function public.analyse_locale_active(p_dossier uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.installation_sur_site() and exists (
    select 1 from public.dossiers d
     where d.id = p_dossier and d.deleted_at is null
       and not public.dossier_is_closed(d.id)
       and public.analyse_compte_active(d.user_id)
       and coalesce(
         (select c.active from public.analyse_choix c where c.user_id = d.user_id and c.dossier_id = d.id),
         not exists (select 1 from public.dossier_ai_settings s
                      where s.dossier_id = d.id and s.enabled_at is null and s.enabled_by is null
                        and s.terms_version is not null
                        -- désactivation du compte entier : suivie par le réglage du compte, pas dossier par dossier
                        and coalesce(s.consent_reference, '') not like 'compte-desactive:%')))
$$;
revoke execute on function public.analyse_locale_active(uuid) from public, anon, authenticated;
grant execute on function public.analyse_locale_active(uuid) to service_role;

-- Mise en file : l'accord historique n'est plus lu, seul le choix fonctionnel compte.
create or replace function public.ai_enqueue(p_dossier uuid, p_kind text, p_document uuid, p_delay interval default '0 seconds')
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  select d.user_id into v_user from public.dossiers d where d.id = p_dossier and d.deleted_at is null;
  if v_user is null or public.dossier_is_closed(p_dossier) then return; end if;
  if p_kind in ('extract', 'consolidate') then
    if not public.analyse_locale_active(p_dossier) then return; end if;
  elsif not exists (select 1 from public.ai_analyses a where a.dossier_id = p_dossier) then
    return; -- mise en forme : aucun modèle, mais il faut une analyse à mettre en forme
  end if;
  insert into public.ai_jobs (dossier_id, user_id, kind, document_id, run_after)
  values (p_dossier, v_user, p_kind, p_document, now() + p_delay)
  on conflict (dossier_id, kind, coalesce(document_id, '00000000-0000-0000-0000-000000000000'::uuid))
    where status in ('queued', 'running')
  do update set run_after = greatest(public.ai_jobs.run_after, excluded.run_after), updated_at = now()
    where public.ai_jobs.status = 'queued';
end;
$$;
revoke execute on function public.ai_enqueue(uuid, text, uuid, interval) from public, anon, authenticated;
grant execute on function public.ai_enqueue(uuid, text, uuid, interval) to service_role;

-- État réel affiché au client. Aucun nom de fournisseur, aucune promesse : « pret » exige un signal récent.
create or replace function public.moteur_etat()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'mode', i.mode,
    'version', i.version,
    'etat', case
      when i.mode <> 'sur_site' then 'absent'
      when i.moteur_vu_at is null or i.moteur_vu_at < now() - interval '3 minutes' then 'indisponible'
      else i.moteur_etat end,
    'modele', case when i.mode = 'sur_site' then i.moteur_modele end,
    'lecture_scans', i.mode = 'sur_site' and i.moteur_ocr,
    'vu_at', i.moteur_vu_at)
  from public.installation i where auth.uid() is not null
$$;
revoke execute on function public.moteur_etat() from public, anon;
grant execute on function public.moteur_etat() to authenticated, service_role;

-- ── 6. Protocole du moteur local (rôle serveur uniquement) ───────────────────
create or replace function public.moteur_reclamer(p_worker text, p_limit integer default 1)
returns setof public.ai_jobs language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_max integer;
  v_per_user integer;
  v_slots integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if length(coalesce(p_worker, '')) not between 8 and 100 then raise exception 'WORKER_INVALIDE'; end if;
  if exists (select 1 from public.ai_engine_control where paused_at is not null) then return; end if;
  perform pg_advisory_xact_lock(hashtext('public.moteur_reclamer'));

  -- Bail expiré : la tentative compte ; au-delà du maximum, échec définitif.
  update public.ai_jobs
     set status = case when attempts >= max_attempts then 'failed' else 'queued' end,
         finished_at = case when attempts >= max_attempts then now() else finished_at end,
         last_error = 'traitement interrompu (délai dépassé ou arrêt du moteur)',
         lease_until = null, locked_by = null, updated_at = now()
   where status = 'running' and lease_until < now();

  select max_running, max_running_per_user into v_max, v_per_user from public.ai_worker_limits where id;
  v_max := coalesce(v_max, 6);
  v_per_user := coalesce(v_per_user, 4);
  select v_max - count(*) into v_slots from public.ai_jobs where status = 'running';
  v_slots := least(greatest(1, least(p_limit, 20)), v_slots);
  if v_slots <= 0 then return; end if;

  return query
    with en_cours as (
      select user_id, count(*)::integer as n from public.ai_jobs where status = 'running' group by user_id
    ),
    classes as (
      -- Priorité de l'équipe, relevée d'un cran par heure d'attente : aucun dossier n'attend sans fin.
      select j.id, j.run_after, j.created_at,
             greatest(1, j.priorite - floor(extract(epoch from now() - j.run_after) / 3600))::integer as priorite,
             coalesce(r.n, 0) + row_number() over (partition by j.user_id order by j.priorite, j.run_after, j.created_at, j.id) as rang
        from public.ai_jobs j
        left join en_cours r on r.user_id = j.user_id
       where j.status = 'queued' and j.run_after <= now()
         -- Recontrôlé à chaque prise : pause, clôture, corbeille.
         and (j.kind in ('render', 'publish') or public.analyse_locale_active(j.dossier_id))
    ),
    pris as (
      select c.id from classes c where c.rang <= v_per_user
       order by c.priorite, c.rang, c.run_after, c.created_at, c.id limit v_slots
    )
    update public.ai_jobs j
       set status = 'running', attempts = j.attempts + 1, locked_by = p_worker,
           lease_until = now() + interval '8 minutes', updated_at = now()
      from pris where j.id = pris.id and j.status = 'queued'
    returning j.*;
end;
$$;
revoke execute on function public.moteur_reclamer(text, integer) from public, anon, authenticated;
grant execute on function public.moteur_reclamer(text, integer) to service_role;

-- Prolonge le bail. false = arrêter tout de suite (pause, clôture, travail repris par un autre) :
-- le travail retourne en file sans perdre de tentative et rien ne doit être enregistré.
create or replace function public.moteur_battre(p_job uuid, p_worker text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.ai_jobs;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into v from public.ai_jobs where id = p_job for update;
  if v.id is null or v.status <> 'running' or v.locked_by is distinct from p_worker then return false; end if;
  if v.kind in ('extract', 'consolidate') and not public.analyse_locale_active(v.dossier_id) then
    if public.installation_sur_site() then
      update public.ai_jobs set status = 'queued', attempts = greatest(0, attempts - 1), lease_until = null,
             locked_by = null, last_error = 'interrompu : analyse en pause', updated_at = now() where id = p_job;
    end if;
    return false;
  end if;
  update public.ai_jobs set lease_until = now() + interval '8 minutes', updated_at = now() where id = p_job;
  return true;
end;
$$;
revoke execute on function public.moteur_battre(uuid, text) from public, anon, authenticated;
grant execute on function public.moteur_battre(uuid, text) to service_role;

-- Fin d'un travail par le worker qui le détient, et lui seul.
--   p_issue : 'fait' | 'erreur' (nouvel essai) | 'definitif' (échec) | 'moteur' (moteur absent ou saturé :
--   reprise dans la minute, sans perdre de tentative).
create or replace function public.moteur_terminer(p_job uuid, p_worker text, p_issue text, p_detail text default null)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.ai_jobs;
  v_detail text := left(p_detail, 500);
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if p_issue not in ('fait', 'erreur', 'definitif', 'moteur') then raise exception 'ISSUE_INVALIDE'; end if;
  select * into v from public.ai_jobs where id = p_job for update;
  if v.id is null or v.status <> 'running' or v.locked_by is distinct from p_worker then return false; end if;
  if p_issue = 'fait' then
    update public.ai_jobs set status = 'done', finished_at = now(), lease_until = null, last_error = null, updated_at = now() where id = p_job;
  elsif p_issue = 'definitif' or (p_issue = 'erreur' and v.attempts >= v.max_attempts) then
    update public.ai_jobs set status = 'failed', finished_at = now(), lease_until = null, last_error = v_detail, updated_at = now() where id = p_job;
  else
    update public.ai_jobs
       set status = 'queued', lease_until = null, locked_by = null, last_error = v_detail, updated_at = now(),
           attempts = case when p_issue = 'moteur' then greatest(0, v.attempts - 1) else v.attempts end,
           run_after = now() + case when p_issue = 'moteur' then interval '1 minute'
                                    else make_interval(mins => power(2, v.attempts)::integer) end
     where id = p_job;
  end if;
  return true;
end;
$$;
revoke execute on function public.moteur_terminer(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.moteur_terminer(uuid, text, text, text) to service_role;

-- Signal de vie, émis par le worker après avoir réellement interrogé le moteur et la lecture de scans.
create or replace function public.moteur_signaler(p_etat text, p_modele text, p_ocr boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if not public.installation_sur_site() then return; end if;
  update public.installation
     set moteur_etat = p_etat, moteur_modele = left(p_modele, 200), moteur_ocr = coalesce(p_ocr, false),
         moteur_vu_at = now(), updated_at = now()
   where id; -- l'API refuse un UPDATE sans condition (extension safeupdate)
end;
$$;
revoke execute on function public.moteur_signaler(text, text, boolean) from public, anon, authenticated;
grant execute on function public.moteur_signaler(text, text, boolean) to service_role;
