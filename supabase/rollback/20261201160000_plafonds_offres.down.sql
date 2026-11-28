-- Retour arrière de 20261201160000_plafonds_offres.sql : les brouillons sont de nouveau lus par le
-- moteur sans être décomptés (comportement antérieur). Aucune donnée client n'est touchée : ni
-- dossier, ni pièce, ni travail en file, ni registre de consommation. Les lignes d'historique
-- « ia_attente_validation » déjà écrites sont conservées.
drop trigger if exists dossiers_valide_reprise_ia on public.dossiers;
drop function if exists public.dossiers_valide_reprise_ia();
do $$
begin
  if to_regclass('public.ai_jobs') is not null then
    execute 'drop trigger if exists ai_jobs_dossier_valide on public.ai_jobs';
  end if;
end $$;
drop function if exists public.ai_jobs_dossier_valide();
drop table if exists public.dossier_quota_acquis;
