-- Lecture par règles (model = 'regles', aucun coût) : aucune page IA décomptée. Additive.
-- EXIGE 20261130170000 (registre, pièces identiques) : ai_usage_record en est une copie, avec une
-- seule ligne de plus en tête de la branche ai_extractions.
-- Retour arrière : supabase/rollback/20261205120000_ia_regles_hors_quota.down.sql
--
-- Le moteur souverain retombe sur les règles (pas de moteur, pièce sans texte, trop longue, échec du
-- modèle) et enregistre une lecture 'ok' avec model 'regles' et cost_cents 0 : ce n'est pas une lecture
-- par le modèle, elle ne vide plus le quota de pages. Une ligne 'regles' qui porterait un coût reste
-- comptée normalement (jamais de sous-décompte d'un appel payé).
-- ATTENTION : rejouer 20261130160000, 20261130170000 ou leurs retours arrière APRÈS cette migration
-- efface cette règle : rejouer alors ce fichier.

do $$
begin
  if to_regclass('public.ai_usage_ledger') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'ai_extractions' and column_name = 'reused_from') then
    raise exception 'PREREQUIS : appliquer 20261130160000 et 20261130170000 avant 20261205120000';
  end if;
end $$;

create or replace function public.ai_usage_record()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'ai_extractions' then
    -- Lecture par règles, sans coût : aucun appel au modèle, rien n'est décompté.
    if new.model = 'regles' and coalesce(new.cost_cents, 0) <= 0 then return new; end if;
    -- Lecture reprise d'une pièce identique du même compte : aucun appel payé, rien n'est décompté.
    if new.reused_from is not null then return new; end if;
    if tg_op = 'INSERT' then
      if new.status <> 'ok' and coalesce(new.cost_cents, 0) <= 0 then return new; end if;
    elsif new.status <> 'ok'
       or (old.status = 'ok' and new.created_at is not distinct from old.created_at) then
      return new;
    end if;
    insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, created_at)
    values (new.user_id, new.dossier_id, 'lecture',
            case when new.status = 'ok' then greatest(coalesce(new.pages, 1), 1) else 0 end,
            greatest(coalesce(new.cost_cents, 0), 0), new.model, coalesce(new.created_at, now()));
  else
    -- « Aucune pièce exploitable » (ni modèle ni coût) : pas un appel payé.
    if new.model is null and coalesce(new.cost_cents, 0) <= 0 then return new; end if;
    insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, created_at)
    values (new.user_id, new.dossier_id, 'synthese', 0,
            greatest(coalesce(new.cost_cents, 0), 0), new.model, coalesce(new.created_at, now()));
  end if;
  return new;
end;
$$;
revoke execute on function public.ai_usage_record() from public, anon, authenticated;
