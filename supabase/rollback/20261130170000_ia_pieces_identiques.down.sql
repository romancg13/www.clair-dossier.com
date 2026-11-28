-- Retour arrière de 20261130170000_ia_pieces_identiques.sql : le registre retrouve sa définition de
-- 20261130160000 et les deux colonnes sont retirées (empreintes recalculables : aucune perte de donnée client).
-- Le worker continue de fonctionner : sans la colonne, il lit chaque pièce normalement.
create or replace function public.ai_usage_record()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'ai_extractions' then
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

drop index if exists public.ai_extractions_empreinte_idx;
alter table public.ai_extractions drop column if exists reused_from;
alter table public.ai_extractions drop column if exists content_sha256;
