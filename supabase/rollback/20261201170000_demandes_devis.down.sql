-- Retour arrière de 20261201170000_demandes_devis.sql (exécution manuelle).
-- Retire les demandes de devis et leurs fonctions. Le site reste correct : le catalogue
-- « Personnaliser mon espace » reste consultable et renvoie vers la page Contact.
-- Avant : exporter public.quote_requests si des demandes sont en cours (elles sont supprimées).
-- Les lignes « quote_request » de la console d'administration sont retirées avec elles.
drop function if exists public.admin_set_quote_request_status(uuid, text);
drop function if exists public.cancel_quote_request(uuid);
drop function if exists public.create_quote_request(text[], text, text);
drop table if exists public.quote_requests;
delete from public.admin_notifications where type = 'quote_request';
