-- Retour arrière de 20261201150000_automatisations_heure.sql (exécution manuelle).
-- Aucune donnée client supprimée : les automatisations gardent le jour et l'heure choisis, et s'exécutent
-- de nouveau au passage horaire. run_client_automations et client_automation_on_document retrouvent leur
-- définition de 20261126120000. À exécuter AVANT le retour arrière de 20261126120000.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-automatisations-pieces';
  end if;
end $$;

drop function if exists public.my_dossiers_search_corpus();
drop function if exists public.update_client_automation(uuid, smallint, smallint);

-- Une seule automatisation par créneau : index retiré, création de 20261126120000 rétablie (la même
-- automatisation quotidienne, mensuelle ou « pièce reçue » peut de nouveau être créée plusieurs fois).
-- Les doublons fusionnés à l'installation RESTENT annulés : le client les recrée s'il le souhaite.
drop index if exists public.client_automations_un_par_creneau;
create or replace function public.create_client_automation(p_action text, p_frequence text, p_jour smallint default null, p_heure smallint default 8)
returns public.client_automations language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_row public.client_automations;
  v_title text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.client_subscription_active(v_user) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
  if p_action not in ('bilan_dossiers', 'prevenir_echeances') then raise exception 'ACTION_INCONNUE'; end if;
  if p_frequence not in ('hebdo', 'quotidien', 'mensuel', 'piece') then raise exception 'FREQUENCE_INCONNUE'; end if;
  if p_frequence = 'hebdo' and p_jour is null then raise exception 'JOUR_REQUIS'; end if;
  if p_frequence <> 'hebdo' then p_jour := null; end if;
  if (select count(*) from public.client_automations where user_id = v_user and status = 'active') >= 10 then raise exception 'TROP_D_AUTOMATISATIONS'; end if;
  v_title := case p_action when 'bilan_dossiers' then 'Bilan de vos dossiers' else 'Alerte avant vos échéances' end;
  insert into public.client_automations (user_id, action, frequence, jour, heure, title, next_run_at)
  values (v_user, p_action, p_frequence, p_jour, coalesce(p_heure, 8), v_title, public.client_automation_next(p_frequence, p_jour, coalesce(p_heure, 8), now()))
  on conflict (user_id, action, frequence, jour, heure) do update
    set status = 'active', motif = null,
        next_run_at = coalesce(public.client_automations.next_run_at, excluded.next_run_at)
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.create_client_automation(text, text, smallint, smallint) from public, anon;
grant execute on function public.create_client_automation(text, text, smallint, smallint) to authenticated;
drop trigger if exists client_automation_on_deadline on public.dossier_deadlines;
drop function if exists public.client_automation_on_deadline();

create or replace function public.client_automation_on_document() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.client_automations set next_run_at = coalesce(next_run_at, now())
   where user_id = new.user_id and frequence = 'piece' and status = 'active';
  return new;
end $$;

create or replace function public.run_client_automations(p_now timestamptz default now(), p_max integer default 200)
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
         where d.user_id = a.user_id and dl.done = false and not public.client_dossier_closed(d.id)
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
      select count(*) into v_dossiers from public.dossiers d where d.user_id = a.user_id and not public.client_dossier_closed(d.id);
      select count(*) into v_docs from public.dossier_documents x where x.user_id = a.user_id and x.created_at > coalesce(a.last_run_at, a.created_at);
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
revoke all on function public.run_client_automations(timestamptz, integer) from public, anon, authenticated;

drop function if exists public.run_client_automations_for(timestamptz, integer, text);
