-- Pièces identiques : une pièce dont le contenu a déjà été lu dans le MÊME compte n'est pas relue.
-- Additive. EXIGE 20261130160000 (registre de consommation).
--   * ai_extractions.content_sha256 : empreinte du contenu, écrite par le worker ;
--   * ai_extractions.reused_from : pièce dont la lecture a été reprise (aucun appel au modèle) ;
--   * le registre de consommation ignore ces reprises : ni page ni coût décomptés.
-- Jamais de rapprochement entre comptes : la recherche est bornée au titulaire.
-- Retour arrière : supabase/rollback/20261130170000_ia_pieces_identiques.down.sql
do $$
begin
  if to_regclass('public.ai_usage_ledger') is null then
    raise exception 'PREREQUIS : appliquer 20261130160000 avant 20261130170000';
  end if;
end $$;

alter table public.ai_extractions add column if not exists content_sha256 text;
alter table public.ai_extractions add column if not exists reused_from uuid;
create index if not exists ai_extractions_empreinte_idx on public.ai_extractions (user_id, content_sha256) where status = 'ok';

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
