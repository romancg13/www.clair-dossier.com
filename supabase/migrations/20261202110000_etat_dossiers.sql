-- « Mon compte : les dossiers d'abord » — état réel de chaque dossier, en UNE requête groupée.
-- Additive et rejouable (une fonction de lecture, aucune table, aucune donnée modifiée).
-- Dépend de 20261023120000 (ai_jobs, ai_analyses) et 20261102120000 (review_status, published_at).
-- Retour arrière : supabase/rollback/20261202110000_etat_dossiers.down.sql
--
-- public.my_dossiers_state() rend, pour les dossiers de l'APPELANT qui ont au moins un travail ouvert,
-- un échec récent ou une analyse publiée :
--   en_cours  : travaux du moteur en file ou en cours ;
--   reprises  : parmi eux, ceux qui repartent après une erreur (nouvelle tentative programmée ou lancée) ;
--   echecs    : étapes abandonnées après plusieurs tentatives, plus récentes que la dernière publication
--               (une pause de budget n'est pas un échec) ;
--   publie_le : date de la dernière analyse PUBLIÉE (jamais une analyse en relecture).
-- Exécutée avec les droits de l'appelant (RLS active) et filtrée en plus sur son identifiant : un
-- administrateur n'y lit que ses propres dossiers. Sans cette fonction, le site affiche le statut du
-- dossier comme avant (aucune erreur).
create or replace function public.my_dossiers_state()
returns table (dossier_id uuid, en_cours integer, reprises integer, echecs integer, publie_le timestamptz)
language sql stable security invoker set search_path = public, pg_temp as $$
  with mine as (
    select d.id from public.dossiers d where d.user_id = auth.uid() and d.deleted_at is null
  ),
  pub as (
    select a.dossier_id, max(coalesce(a.published_at, a.created_at)) as le
      from public.ai_analyses a
     where a.user_id = auth.uid() and a.review_status = 'published'
       and a.dossier_id in (select id from mine)
     group by a.dossier_id
  ),
  travaux as (
    select j.dossier_id,
           count(*) filter (where j.status in ('queued', 'running'))::integer as en_cours,
           count(*) filter (where (j.status = 'queued' and j.attempts > 0)
                               or (j.status = 'running' and j.attempts > 1))::integer as reprises,
           count(*) filter (where j.status = 'failed'
                              and left(coalesce(j.last_error, ''), 7) <> 'BUDGET:'
                              and coalesce(j.finished_at, j.updated_at) > coalesce(p.le, '-infinity'::timestamptz))::integer as echecs
      from public.ai_jobs j
      left join pub p on p.dossier_id = j.dossier_id
     where j.user_id = auth.uid() and j.dossier_id in (select id from mine)
       and j.status in ('queued', 'running', 'failed')
     group by j.dossier_id
  )
  select m.id, coalesce(t.en_cours, 0), coalesce(t.reprises, 0), coalesce(t.echecs, 0), p.le
    from mine m
    left join travaux t on t.dossier_id = m.id
    left join pub p on p.dossier_id = m.id
   where coalesce(t.en_cours, 0) > 0 or coalesce(t.echecs, 0) > 0 or p.le is not null
$$;
revoke all on function public.my_dossiers_state() from public, anon;
grant execute on function public.my_dossiers_state() to authenticated;
