-- Retour arrière de 20261205140000_echeances_ecartees.sql : les échéances supprimées par le client
-- pourront de nouveau être recréées par l'analyse suivante (comportement antérieur). Rejouable.
drop trigger if exists dossier_deadlines_memorise_ecart on public.dossier_deadlines;
drop function if exists public.dossier_deadlines_memorise_ecart();
drop table if exists public.dossier_deadline_dismissals;
