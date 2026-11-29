-- Retour arrière de 20261203120000_max_memoire.sql (exécution manuelle).
-- Retire le profil de travail de Max, son journal et ses fonctions. Le site reste correct : Max répond sans profil,
-- le classement et l'ajout d'échéances par Max ne sont plus proposés (les écrans les masquent sur erreur).
-- Avant : exporter public.max_profil si des clients y ont enregistré des éléments (ils sont supprimés).
-- Les catégories de pièces et les échéances déjà enregistrées par Max RESTENT (données du client).
drop function if exists public.max_dossiers_overview();
drop function if exists public.max_echeance(uuid, text, date, text, uuid, boolean);
drop function if exists public.max_classer_pieces(uuid, jsonb, text, boolean);
drop function if exists public.max_journal_reserver(uuid, text, text);
drop function if exists public.max_titulaire(uuid);
drop table if exists public.max_journal;
drop table if exists public.max_profil;
drop function if exists public.max_profil_guard();
