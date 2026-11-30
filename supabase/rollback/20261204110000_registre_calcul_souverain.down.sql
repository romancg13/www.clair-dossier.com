-- Retour arrière de 20261204110000_registre_calcul_souverain.sql.
-- Retire la fonction et les colonnes ajoutées. Les lignes « calcul » restent (pages = 0, coût = 0) : aucun compteur
-- de pages ni de dépense ne change. Rejouable.
drop function if exists public.ai_usage_calcul(uuid, uuid, text, text, text, integer, integer, integer);
drop index if exists public.ai_usage_ledger_calcul_idx;
alter table public.ai_usage_ledger drop constraint if exists ai_usage_ledger_provider_connu;
alter table public.ai_usage_ledger drop constraint if exists ai_usage_ledger_calcul_positif;
alter table public.ai_usage_ledger drop column if exists duration_ms;
alter table public.ai_usage_ledger drop column if exists output_tokens;
alter table public.ai_usage_ledger drop column if exists input_tokens;
alter table public.ai_usage_ledger drop column if exists provider;
