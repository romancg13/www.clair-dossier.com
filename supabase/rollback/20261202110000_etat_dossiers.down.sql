-- Retour arrière de 20261202110000_etat_dossiers.sql : retire la fonction de lecture, rien d'autre.
-- Aucune donnée n'est touchée ; le site réaffiche alors le statut du dossier (comportement d'origine).
drop function if exists public.my_dossiers_state();
