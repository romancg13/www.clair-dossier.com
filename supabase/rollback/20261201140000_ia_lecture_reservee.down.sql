-- Retour arrière de 20261201140000_ia_lecture_reservee.sql. Rejouable.
-- Aucune perte de donnée client : les réservations sont passagères et les synthèses partielles sont
-- recalculables (les lignes déjà inscrites au registre de consommation y restent).
-- Le worker continue de fonctionner sans ces objets : chaque pièce est lue normalement (comme avant) ;
-- seule la synthèse d'un dossier très volumineux échoue alors avec un message explicite, sans appel payé.
-- Sans ai_usage_charge, un appel payé resté sans résultat (refus, sortie coupée) n'est plus inscrit au
-- registre (le worker le signale dans ses journaux et continue) : état antérieur à cette migration.
drop function if exists public.ai_usage_charge(uuid, uuid, text, numeric, text);
drop table if exists public.ai_synthesis_parts;
drop function if exists public.ai_synthesis_part_record();
drop function if exists public.ai_reading_claim(uuid, text, uuid);
drop table if exists public.ai_reading_claims;
