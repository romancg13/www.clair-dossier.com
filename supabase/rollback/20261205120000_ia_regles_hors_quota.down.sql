-- Retour arrière de 20261205120000_ia_regles_hors_quota.sql (exécution manuelle).
-- Le registre retrouve sa définition de 20261130170000 : une lecture par règles redevient comptée en
-- pages IA. Aucune ligne du registre n'est modifiée (les lectures par règles passées restent hors quota).
create or replace function public.ai_usage_record()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'ai_extractions' then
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
