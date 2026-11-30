-- Retour arrière de 20261204120000_max_rag.sql : index RAG de Max retiré.
-- Les données d'origine (pièces, lectures, analyses, mémoire) ne sont pas touchées : seul l'index dérivé disparaît
-- (il se reconstruit par rattrapage après réinstallation). L'extension pgvector est laissée en place (partagée,
-- sans donnée ici une fois la table retirée).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clairdossier-max-index';
  end if;
end $$;

drop trigger if exists max_rag_extraction on public.ai_extractions;
drop trigger if exists max_rag_analyse on public.ai_analyses;
drop trigger if exists max_rag_piece on public.dossier_documents;
drop trigger if exists max_rag_dossier on public.dossiers;
-- La table (et sa policy, qui appelle max_peut_lire) d'abord.
drop table if exists public.max_chunks;
drop function if exists public.max_rag_extraction_trg();
drop function if exists public.max_rag_analyse_trg();
drop function if exists public.max_rag_piece_trg();
drop function if exists public.max_rag_dossier_trg();
drop function if exists public.max_index_appeler(jsonb);
drop function if exists public.max_index_sans_vecteur(integer);
drop function if exists public.max_index_a_faire(integer);
drop function if exists public.max_index_remplacer(text, text, text, jsonb);
drop function if exists public.max_index_vecteurs(jsonb);
drop function if exists public.max_index_source(text, text);
drop function if exists public.max_vecteur_type();

-- Les deux variantes possibles de max_search (avec ou sans pgvector).
do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'max_search' loop
    execute format('drop function if exists %s', f);
  end loop;
end $$;
drop function if exists public.max_peut_lire(uuid);
drop function if exists public.max_rrf(integer, integer, integer);
