-- Moteur souverain (modèles ouverts auto-hébergés) : durée de calcul et jetons au registre de consommation.
-- Additive. EXIGE 20261130160000 (registre ai_usage_ledger).
-- Avec MAX_PROVIDER=souverain (ou regles), aucun coût fournisseur : cost_cents reste 0. Pour établir ensuite le coût
-- informatique RÉEL (machine, électricité), chaque appel au moteur inscrit une ligne « calcul » :
--   * pages = 0 et cost_cents = 0 : ni quota de pages ni budget de dépense ne bougent (les compteurs font des sommes) ;
--   * provider, input_tokens, output_tokens, duration_ms : colonnes ajoutées, nulles ou à 0 pour les lignes existantes.
-- Chiffres seulement : aucun contenu de dossier. Écriture réservée au serveur (clé de service).
-- Retour arrière : supabase/rollback/20261204110000_registre_calcul_souverain.down.sql
do $$
begin
  if to_regclass('public.ai_usage_ledger') is null then
    raise exception 'PREREQUIS : appliquer 20261130160000 avant 20261204110000';
  end if;
end $$;

alter table public.ai_usage_ledger add column if not exists provider text;
alter table public.ai_usage_ledger add column if not exists input_tokens integer not null default 0;
alter table public.ai_usage_ledger add column if not exists output_tokens integer not null default 0;
alter table public.ai_usage_ledger add column if not exists duration_ms integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ai_usage_ledger_calcul_positif' and conrelid = 'public.ai_usage_ledger'::regclass) then
    alter table public.ai_usage_ledger add constraint ai_usage_ledger_calcul_positif
      check (input_tokens >= 0 and output_tokens >= 0 and duration_ms >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ai_usage_ledger_provider_connu' and conrelid = 'public.ai_usage_ledger'::regclass) then
    alter table public.ai_usage_ledger add constraint ai_usage_ledger_provider_connu
      check (provider is null or provider in ('souverain', 'regles'));
  end if;
end $$;

create index if not exists ai_usage_ledger_calcul_idx on public.ai_usage_ledger (provider, created_at) where provider is not null;

-- Une ligne « calcul » par appel au moteur souverain (lecture ou synthèse), réussi ou non. Bornée : 24 h de calcul
-- et 10 millions de jetons par ligne au plus (une valeur aberrante n'écrase jamais le registre).
create or replace function public.ai_usage_calcul(
  p_user uuid, p_dossier uuid, p_kind text, p_model text, p_provider text,
  p_input_tokens integer, p_output_tokens integer, p_duration_ms integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if p_provider is null or p_provider not in ('souverain', 'regles') then raise exception 'FOURNISSEUR_INCONNU'; end if;
  insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, provider, input_tokens, output_tokens, duration_ms)
  values (p_user, p_dossier, p_kind, 0, 0, left(p_model, 120), p_provider,
          least(greatest(coalesce(p_input_tokens, 0), 0), 10000000),
          least(greatest(coalesce(p_output_tokens, 0), 0), 10000000),
          least(greatest(coalesce(p_duration_ms, 0), 0), 86400000));
end;
$$;
revoke execute on function public.ai_usage_calcul(uuid, uuid, text, text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_usage_calcul(uuid, uuid, text, text, text, integer, integer, integer) to service_role;
