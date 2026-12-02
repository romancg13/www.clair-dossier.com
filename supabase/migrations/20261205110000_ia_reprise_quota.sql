-- Reprise automatique des pièces suspendues pour plafond (préfixe « BUDGET: »). Additive.
-- EXIGE 20261118120000 (quotas) et 20261130160000 (registre, dernière version de ai_enqueue).
-- Retour arrière : supabase/rollback/20261205110000_ia_reprise_quota.down.sql
--
-- ai_finish_job passe toute pause « BUDGET: » en 'failed' définitif : sans cette reprise, une pièce
-- refusée au plafond reste non lue, même après le renouvellement mensuel ou une dérogation.
-- ai_resume_quota_paused() remet en file la lecture d'une pièce :
--   * encore présente (ni supprimée ni à la corbeille) et jamais lue (aucune lecture ok/unsupported) ;
--   * dont le DERNIER travail de lecture est une pause « BUDGET: » — hors essai gratuit (budget
--     d'essai jamais renouvelé : la reprise ne ferait que retélécharger la pièce) ;
--   * dont le compte a de nouveau du quota (ai_quota_allows_pages(compte, 1)).
-- La remise en file passe par ai_enqueue, qui garde ses contrôles (activation, abonnement,
-- coupe-circuit, dossier clos, déduplication). Aucun plafond n'est relevé ni recalculé : le worker
-- revérifie le quota avec le nombre réel de pages avant tout appel au modèle.
-- Travaux existants : aucun n'est modifié (l'historique des pauses reste lisible par la supervision).
--
-- Planification : une tâche QUOTIDIENNE à 00:10 UTC. Elle reprend le mois suivant dès la première
-- nuit et, après une dérogation, au plus tard le lendemain (relance immédiate possible par
-- l'administration : ai_retry_job). Pas toutes les heures : une pièce plus longue que les pages
-- restantes, ou un compte au plafond de DÉPENSE (vérifié par le worker seul), repasserait en pause
-- à chaque passage — au plus un aller-retour par pièce et par jour, sans appel au modèle.

do $$
begin
  if to_regprocedure('public.ai_quota_allows_pages(uuid, integer)') is null
     or to_regprocedure('public.ai_enqueue(uuid, text, uuid, interval)') is null
     or to_regclass('public.ai_usage_ledger') is null then
    raise exception 'PREREQUIS_ABSENTS : appliquer 20261118120000 et 20261130160000 avant 20261205110000';
  end if;
end $$;

create or replace function public.ai_resume_quota_paused()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p record;
  v_dossier uuid;
  n integer := 0;
begin
  for p in
    with dernier as (
      select distinct on (j.document_id) j.document_id, j.dossier_id, j.user_id, j.status, j.last_error
        from public.ai_jobs j
       where j.kind = 'extract'
         and j.document_id in (select k.document_id from public.ai_jobs k
                                where k.kind = 'extract' and k.status = 'failed' and k.last_error like 'BUDGET:%')
       order by j.document_id, j.created_at desc, j.id desc
    )
    select d.document_id, d.dossier_id
      from dernier d
      join public.dossier_documents x on x.id = d.document_id and x.deleted_at is null
     where d.status = 'failed'
       and d.last_error like 'BUDGET:%'
       and d.last_error not like 'BUDGET: essai%'
       and not exists (select 1 from public.ai_extractions e
                        where e.document_id = d.document_id and e.status in ('ok', 'unsupported'))
       and public.ai_quota_allows_pages(d.user_id, 1)
     order by d.dossier_id
  loop
    perform public.ai_enqueue(p.dossier_id, 'extract', p.document_id);
    -- Refusée par ai_enqueue (dossier clos, coupe-circuit…) : rien n'est compté ni redemandé.
    continue when not exists (select 1 from public.ai_jobs j where j.document_id = p.document_id
                                 and j.kind = 'extract' and j.status in ('queued', 'running'));
    -- Synthèse redemandée une fois par dossier, comme au dépôt d'une pièce (dédupliquée par ai_enqueue).
    if v_dossier is distinct from p.dossier_id then
      perform public.ai_enqueue(p.dossier_id, 'consolidate', null, interval '90 seconds');
      v_dossier := p.dossier_id;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.ai_resume_quota_paused() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-ia-reprise-quota';
    perform cron.schedule('clairdossier-ia-reprise-quota', '10 0 * * *', $cron$select public.ai_resume_quota_paused()$cron$);
  end if;
end $$;
