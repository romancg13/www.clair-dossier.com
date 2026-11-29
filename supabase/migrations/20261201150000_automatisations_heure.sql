-- Automatisations : heure et jour choisis par le client, « à chaque pièce reçue » exécutée dans la minute,
-- et source de la recherche sur tous les dossiers du titulaire (espace « Mon compte »).
-- Additif et rejouable. Dépend de 20261126120000 (automatisations) et de 20261102120000 (analyses publiées).
--   1. update_client_automation : le titulaire change le jour et l'heure (heure de Paris) ;
--   2. run_client_automations_for : même exécution que run_client_automations, limitée à une fréquence ;
--      run_client_automations en devient l'appel sans filtre (une seule définition du traitement) ;
--   3. tâche planifiée chaque minute, pour la seule fréquence « piece » ; la tâche horaire reste pour les autres ;
--   4. une pièce déposée (et non un document produit par l'analyse) rend l'automatisation due ; une échéance
--      relevée par l'analyse rend due l'alerte « à chaque pièce reçue » (l'analyse finit après le dépôt) ;
--   5. my_dossiers_search_corpus : titres, textes des analyses PUBLIÉES et échéances des dossiers de l'appelant.
-- client_automation_next n'est pas modifiée : elle raisonne déjà à l'heure de Paris (été et hiver vérifiés par test).
-- Retour arrière : supabase/rollback/20261201150000_automatisations_heure.down.sql

-- ── 1. Jour et heure modifiables par le titulaire ─────────────────────────────
-- Rend du JSON (et non la ligne) : aucune dépendance de type sur la table.
create or replace function public.update_client_automation(p_id uuid, p_jour smallint default null, p_heure smallint default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_action text;
  v_freq text;
  v_jour smallint;
  v_heure smallint;
  v_next timestamptz;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select action, frequence, jour, heure into v_action, v_freq, v_jour, v_heure
    from public.client_automations
   where id = p_id and user_id = v_user and status <> 'annulee'
     for update;
  if not found then raise exception 'AUTOMATISATION_INTROUVABLE'; end if; -- celle d'un autre compte aussi
  if v_freq = 'piece' then raise exception 'SANS_HORAIRE'; end if;
  v_heure := coalesce(p_heure, v_heure);
  if v_heure not between 0 and 23 then raise exception 'HEURE_INVALIDE'; end if;
  if v_freq = 'hebdo' then
    v_jour := coalesce(p_jour, v_jour);
    if v_jour is null or v_jour not between 1 and 7 then raise exception 'JOUR_INVALIDE'; end if;
  else
    v_jour := null;
  end if;
  if exists (
    select 1 from public.client_automations
     where user_id = v_user and id <> p_id and status <> 'annulee'
       and action = v_action and frequence = v_freq and jour is not distinct from v_jour and heure = v_heure
  ) then
    raise exception 'AUTOMATISATION_EXISTANTE';
  end if;
  begin
    update public.client_automations
       set jour = v_jour, heure = v_heure,
           next_run_at = case when status = 'active' then public.client_automation_next(frequence, v_jour, v_heure, now()) else next_run_at end
     where id = p_id
    returning next_run_at into v_next;
  exception when unique_violation then
    -- Même créneau qu'une automatisation annulée du même compte : elle se recrée par create_client_automation.
    raise exception 'AUTOMATISATION_EXISTANTE';
  end;
  return jsonb_build_object('id', p_id, 'jour', v_jour, 'heure', v_heure, 'next_run_at', v_next);
end $$;
revoke all on function public.update_client_automation(uuid, smallint, smallint) from public, anon;
grant execute on function public.update_client_automation(uuid, smallint, smallint) to authenticated;

-- ── 1 bis. Une seule automatisation par créneau ───────────────────────────────
-- La contrainte unique d'origine (user_id, action, frequence, jour, heure) ne joue pas quand « jour » est
-- nul (quotidien, mensuel, pièce reçue) : la même automatisation pouvait être créée plusieurs fois, et
-- une seule pièce reçue produisait alors autant de bilans — dans la minute depuis la tâche du § 3.
--   * doublons existants fusionnés : la plus ancienne ligne en service est gardée, les autres annulées ;
--   * index unique sur le créneau réel (jour nul = 0 ; « pièce reçue » : l'heure ne compte pas) ;
--   * create_client_automation cherche d'abord la ligne du créneau (réactivation) avant d'insérer.
update public.client_automations c
   set status = 'annulee', next_run_at = null, motif = 'Doublon fusionné'
  from (
    select id, row_number() over (
             partition by user_id, action, frequence, coalesce(jour, 0), case when frequence = 'piece' then 0 else heure end
             order by (status = 'active') desc, created_at, id) as rang
      from public.client_automations
     where status <> 'annulee'
  ) d
 where d.id = c.id and d.rang > 1;
create unique index if not exists client_automations_un_par_creneau
  on public.client_automations (user_id, action, frequence, coalesce(jour, 0), (case when frequence = 'piece' then 0 else heure end))
  where status <> 'annulee';

-- Corps de 20261126120000, avec la recherche de la ligne existante à la place de « on conflict ».
create or replace function public.create_client_automation(p_action text, p_frequence text, p_jour smallint default null, p_heure smallint default 8)
returns public.client_automations language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_row public.client_automations;
  v_title text;
  v_heure smallint := coalesce(p_heure, 8);
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.client_subscription_active(v_user) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
  if p_action not in ('bilan_dossiers', 'prevenir_echeances') then raise exception 'ACTION_INCONNUE'; end if;
  if p_frequence not in ('hebdo', 'quotidien', 'mensuel', 'piece') then raise exception 'FREQUENCE_INCONNUE'; end if;
  if p_frequence = 'hebdo' and p_jour is null then raise exception 'JOUR_REQUIS'; end if;
  if p_frequence <> 'hebdo' then p_jour := null; end if;
  -- Deux créations simultanées du même compte passent l'une après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('clairdossier:automatisations:' || v_user::text, 0));
  -- Même créneau déjà connu (en service de préférence, sinon annulé) : il est réactivé, jamais dupliqué.
  select * into v_row from public.client_automations c
   where c.user_id = v_user and c.action = p_action and c.frequence = p_frequence
     and c.jour is not distinct from p_jour
     and (p_frequence = 'piece' or c.heure = v_heure)
   order by (c.status <> 'annulee') desc, (c.status = 'active') desc, c.created_at
   limit 1;
  if v_row.id is not null then
    if v_row.status <> 'active'
       and (select count(*) from public.client_automations where user_id = v_user and status = 'active') >= 10 then
      raise exception 'TROP_D_AUTOMATISATIONS';
    end if;
    update public.client_automations c
       set status = 'active', motif = null,
           next_run_at = coalesce(c.next_run_at, public.client_automation_next(c.frequence, c.jour, c.heure, now()))
     where c.id = v_row.id
    returning * into v_row;
    return v_row;
  end if;
  if (select count(*) from public.client_automations where user_id = v_user and status = 'active') >= 10 then raise exception 'TROP_D_AUTOMATISATIONS'; end if;
  v_title := case p_action when 'bilan_dossiers' then 'Bilan de vos dossiers' else 'Alerte avant vos échéances' end;
  insert into public.client_automations (user_id, action, frequence, jour, heure, title, next_run_at)
  values (v_user, p_action, p_frequence, p_jour, v_heure, v_title, public.client_automation_next(p_frequence, p_jour, v_heure, now()))
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.create_client_automation(text, text, smallint, smallint) from public, anon;
grant execute on function public.create_client_automation(text, text, smallint, smallint) to authenticated;

-- ── 2. Exécution limitée à une fréquence ──────────────────────────────────────
-- Corps repris de run_client_automations (20261126120000, définition en vigueur), avec trois écarts :
-- le filtre p_frequence (null = toutes), le bilan qui ne compte que les pièces déposées (kind = 'piece'),
-- et la corbeille : un dossier (ou une pièce) à la corbeille n'est ni signalé ni compté.
create or replace function public.run_client_automations_for(p_now timestamptz, p_max integer, p_frequence text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a public.client_automations;
  v_today date := (p_now at time zone 'Europe/Paris')::date;
  v_inserted integer;
  v_n integer;
  v_docs integer;
  v_dossiers integer;
  v_status text;
  v_resume text;
  v_done integer := 0;
  v_skipped integer := 0;
  r record;
begin
  for a in
    select * from public.client_automations
     where status = 'active' and next_run_at is not null and next_run_at <= p_now
       and (p_frequence is null or frequence = p_frequence)
     order by next_run_at limit p_max
     for update skip locked
  loop
    -- Une seule exécution par échéance, même si deux passages se chevauchent.
    insert into public.client_automation_runs (automation_id, user_id, due, status, resume)
    values (a.id, a.user_id, a.next_run_at, 'faite', 'en cours')
    on conflict (automation_id, due) do nothing;
    get diagnostics v_inserted = row_count;
    if v_inserted = 0 then v_skipped := v_skipped + 1; continue; end if;

    if not public.client_subscription_active(a.user_id) then
      update public.client_automation_runs set status = 'refusee', resume = 'Abonnement inactif : automatisation arrêtée.' where automation_id = a.id and due = a.next_run_at;
      update public.client_automations set status = 'arretee', motif = 'Abonnement inactif', next_run_at = null where id = a.id;
      continue;
    end if;

    if a.action = 'prevenir_echeances' then
      v_n := 0;
      for r in
        select dl.id, dl.title, dl.due_date, d.id as dossier_id, (dl.due_date - v_today) as jours
          from public.dossier_deadlines dl join public.dossiers d on d.id = dl.dossier_id
         where d.user_id = a.user_id and d.deleted_at is null and dl.done = false and not public.client_dossier_closed(d.id)
           and dl.due_date between v_today and v_today + 30
      loop
        insert into public.client_notifications (user_id, kind, title, body, link, dedupe_key)
        values (a.user_id, 'echeance',
                case when r.jours = 0 then 'Échéance aujourd’hui' when r.jours = 1 then 'Échéance demain' else format('Échéance dans %s jours', r.jours) end,
                format('%s — %s.', r.title, to_char(r.due_date, 'DD/MM/YYYY')),
                '/compte/dossier/' || r.dossier_id,
                format('ech:%s:%s', r.id, case when r.jours <= 1 then 1 when r.jours <= 7 then 7 else 30 end))
        on conflict (user_id, dedupe_key) do nothing;
        get diagnostics v_inserted = row_count;
        v_n := v_n + v_inserted;
      end loop;
      v_status := case when v_n > 0 then 'faite' else 'rien_a_signaler' end;
      v_resume := case when v_n > 0 then format('%s échéance(s) signalée(s).', v_n) else 'Aucune nouvelle échéance dans les 30 jours.' end;
      update public.client_automation_runs set status = v_status, resume = v_resume, counters = jsonb_build_object('alertes', v_n) where automation_id = a.id and due = a.next_run_at;
    else
      select count(*) into v_dossiers from public.dossiers d where d.user_id = a.user_id and d.deleted_at is null and not public.client_dossier_closed(d.id);
      select count(*) into v_docs from public.dossier_documents x
       where x.user_id = a.user_id and x.kind = 'piece' and x.deleted_at is null and x.created_at > coalesce(a.last_run_at, a.created_at)
         and exists (select 1 from public.dossiers d where d.id = x.dossier_id and d.deleted_at is null);
      v_resume := format('%s dossier(s) en cours, %s pièce(s) reçue(s) depuis le dernier bilan.', v_dossiers, v_docs);
      insert into public.client_notifications (user_id, kind, title, body, link, dedupe_key)
      values (a.user_id, 'bilan', 'Bilan de vos dossiers', v_resume, '/compte', format('bilan:%s:%s', a.id, a.next_run_at))
      on conflict (user_id, dedupe_key) do nothing;
      update public.client_automation_runs set status = 'faite', resume = v_resume, counters = jsonb_build_object('dossiers', v_dossiers, 'pieces', v_docs) where automation_id = a.id and due = a.next_run_at;
    end if;

    update public.client_automations
       set runs = runs + 1, last_run_at = p_now,
           next_run_at = public.client_automation_next(frequence, jour, heure, greatest(p_now, a.next_run_at))
     where id = a.id;
    v_done := v_done + 1;
  end loop;
  return jsonb_build_object('executees', v_done, 'ignorees', v_skipped, 'at', p_now);
end $$;
revoke all on function public.run_client_automations_for(timestamptz, integer, text) from public, anon, authenticated;

-- La tâche horaire garde son appel : même signature, même résultat, toutes fréquences.
create or replace function public.run_client_automations(p_now timestamptz default now(), p_max integer default 200)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public.run_client_automations_for(p_now, p_max, null);
end $$;
revoke all on function public.run_client_automations(timestamptz, integer) from public, anon, authenticated;

-- ── 3. Ce qui rend due une automatisation « à chaque pièce reçue » ────────────
-- Définition en vigueur (20261126120000) + une condition : seule une pièce déposée compte, pas un document
-- produit par l'analyse (sinon, à la minute, chaque analyse déclencherait un second bilan).
create or replace function public.client_automation_on_document() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'piece' then
    update public.client_automations set next_run_at = coalesce(next_run_at, now())
     where user_id = new.user_id and frequence = 'piece' and status = 'active';
  end if;
  return new;
end $$;
-- Droits d'exécution inchangés (retirés à public et anon par 20261130140000 ; « create or replace » les conserve).

-- L'analyse d'une pièce se termine après son dépôt : l'échéance qu'elle relève rend due l'alerte
-- « à chaque pièce reçue », qui sinon serait passée trop tôt pour la signaler.
create or replace function public.client_automation_on_deadline() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ai_key is not null then
    update public.client_automations set next_run_at = coalesce(next_run_at, now())
     where user_id = new.user_id and frequence = 'piece' and action = 'prevenir_echeances' and status = 'active';
  end if;
  return new;
end $$;
revoke execute on function public.client_automation_on_deadline() from public, anon, authenticated;
drop trigger if exists client_automation_on_deadline on public.dossier_deadlines;
create trigger client_automation_on_deadline after insert on public.dossier_deadlines for each row execute function public.client_automation_on_deadline();

-- Chaque minute, seulement « à chaque pièce reçue » ; sans automatisation due, la fonction ne fait rien.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-automatisations-pieces';
    perform cron.schedule('clairdossier-automatisations-pieces', '* * * * *', $cron$select public.run_client_automations_for(now(), 200, 'piece')$cron$);
  end if;
end $$;

-- ── 4. Source de la recherche sur tous les dossiers du titulaire ──────────────
-- Exécutée avec les droits de l'APPELANT (RLS active) et filtrée en plus sur son identifiant : un
-- administrateur n'y lit que ses propres dossiers. Analyses publiées seulement (dernière révision publiée).
-- Lecture seule : aucune analyse n'est lancée. La recherche elle-même est faite par l'outil
-- « chercher_dans_mes_dossiers » (supabase/functions/_shared/intelligence/core.ts).
-- ponytail : 4000 lignes au plus par compte ; au-delà, faire le filtrage par mot ici, en SQL.
-- Ordre STABLE (colonne « ordre ») : titres des dossiers, puis échéances, puis résumés, puis éléments des
-- analyses. Si la limite coupe, ce sont des éléments d'analyse qui manquent — jamais un titre ni une
-- échéance. L'API ne rend que 1000 lignes par appel (max_rows) : l'écran lit page par page en triant
-- sur « ordre », et annonce une recherche partielle quand les 4000 lignes sont atteintes.
drop function if exists public.my_dossiers_search_corpus();
create or replace function public.my_dossiers_search_corpus()
returns table (dossier_id uuid, dossier_title text, texte text, piece text, page integer, ordre integer)
language sql stable security invoker set search_path = public, pg_temp as $$
  with mine as (
    select d.id, coalesce(nullif(btrim(d.title), ''), 'Dossier') as title
      from public.dossiers d
     where d.user_id = auth.uid() and d.deleted_at is null
  ),
  derniere as (
    select distinct on (a.dossier_id) a.dossier_id, a.data
      from public.ai_analyses a
     where a.user_id = auth.uid() and a.review_status = 'published'
       and a.dossier_id in (select id from mine)
     order by a.dossier_id, a.revision desc
  ),
  elements as (
    select l.dossier_id, 2 as rang, l.data ->> 'summary_short' as texte, null::jsonb as preuve from derniere l
    union all
    select l.dossier_id, 3, e.item ->> 'text', e.item -> 'evidence' -> 0
      from derniere l, jsonb_path_query(l.data, '$.facts[*]') e(item)
    union all
    select l.dossier_id, 3, concat_ws(' — ', nullif(e.item ->> 'date', ''), e.item ->> 'label'), e.item -> 'evidence' -> 0
      from derniere l, jsonb_path_query(l.data, '$.events[*]') e(item)
    union all
    select l.dossier_id, 3, concat_ws(' — ', nullif(e.item ->> 'date', ''), e.item ->> 'title'), e.item -> 'evidence' -> 0
      from derniere l, jsonb_path_query(l.data, '$.deadlines[*]') e(item)
    union all
    select l.dossier_id, 3, concat_ws(' ', e.item ->> 'name', '(' || (e.item ->> 'role') || ')'), e.item -> 'evidence' -> 0
      from derniere l, jsonb_path_query(l.data, '$.parties[*]') e(item)
  ),
  tout as (
    select m.id as dossier_id, m.title as dossier_title, left(x.texte, 400) as texte, doc.file_name as piece,
           case when (x.preuve ->> 'page') ~ '^[0-9]{1,5}$' then (x.preuve ->> 'page')::integer end as page, x.rang
      from elements x
      join mine m on m.id = x.dossier_id
      left join public.dossier_documents doc
        on doc.id::text = x.preuve ->> 'document_id' and doc.dossier_id = x.dossier_id
       and doc.user_id = auth.uid() and doc.deleted_at is null
     where nullif(btrim(x.texte), '') is not null
    union all
    select m.id, m.title, 'Dossier « ' || m.title || ' »', null, null, 0 from mine m
    union all
    select m.id, m.title, concat(to_char(dl.due_date, 'DD/MM/YYYY'), ' — ', left(dl.title, 380)), null, null, 1
      from public.dossier_deadlines dl
      join mine m on m.id = dl.dossier_id
     where dl.user_id = auth.uid()
  ),
  numerote as (
    select t.dossier_id, t.dossier_title, t.texte, t.piece, t.page,
           (row_number() over (order by t.rang, t.dossier_id, t.texte, t.piece nulls last, t.page nulls last))::integer as ordre
      from tout t
  )
  select r.dossier_id, r.dossier_title, r.texte, r.piece, r.page, r.ordre
    from numerote r
   where r.ordre <= 4000
   order by r.ordre
$$;
revoke all on function public.my_dossiers_search_corpus() from public, anon;
grant execute on function public.my_dossiers_search_corpus() to authenticated;
