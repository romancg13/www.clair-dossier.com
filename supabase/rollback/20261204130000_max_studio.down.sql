-- Retour arrière de 20261204130000_max_studio.sql (exécution manuelle).
-- Retire les documents de travail du Studio de Max. Le site reste correct : le Studio se masque quand la table
-- est absente, Max ne propose plus que des brouillons dans la conversation.
-- Avant : exporter public.max_artefacts si des clients y ont enregistré des documents (ils sont supprimés).
-- Les copies déposées dans le bucket « documents » (<user_id>/<dossier_id>/max-studio/…) RESTENT (fichiers du
-- client) ; les retirer, si voulu, par le stockage.
drop table if exists public.max_artefacts;
drop function if exists public.max_artefacts_avant();
