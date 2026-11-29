-- Retour arrière de 20261201160000_plafonds_offres.sql : les brouillons sont de nouveau lus par le
-- moteur sans être décomptés (comportement antérieur). Aucune donnée client n'est touchée : ni
-- dossier, ni pièce, ni registre de consommation. Les lignes d'historique « ia_attente_validation »
-- déjà écrites sont conservées.
-- Les pièces déposées dans un brouillon PENDANT que la garde était active n'ont jamais été mises en
-- file : elles le sont ici (ai_enqueue_dossier, mêmes contrôles qu'un dépôt : analyse activée,
-- abonnement actif, dossier ouvert). Sans cela elles ne seraient jamais lues, sans que rien le signale.
-- Rejouable : une pièce déjà lue ou déjà en file n'est pas remise en file.
drop trigger if exists dossiers_valide_reprise_ia on public.dossiers;
drop function if exists public.dossiers_valide_reprise_ia();
do $$
declare r record;
begin
  if to_regclass('public.ai_jobs') is not null then
    execute 'drop trigger if exists ai_jobs_dossier_valide on public.ai_jobs';
    if to_regprocedure('public.ai_enqueue_dossier(uuid)') is not null then
      for r in
        select distinct e.dossier_id
          from public.dossier_events e
          join public.dossiers d on d.id = e.dossier_id
         where e.type = 'ia_attente_validation' and d.submitted_at is null and d.deleted_at is null
      loop
        perform public.ai_enqueue_dossier(r.dossier_id);
      end loop;
    end if;
  end if;
end $$;
drop function if exists public.ai_jobs_dossier_valide();
drop table if exists public.dossier_quota_acquis;
