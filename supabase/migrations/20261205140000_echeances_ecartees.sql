-- Échéance détectée par l'IA supprimée par une personne : la suppression est définitive. Additive.
-- EXIGE 20261023120000 (dossier_deadlines.ai_key).
-- Retour arrière : supabase/rollback/20261205140000_echeances_ecartees.down.sql
--
-- Avant : la ligne supprimée par le client revenait à l'analyse suivante (le worker la recréait), dans
-- l'écran comme dans les six documents. Désormais, à la suppression faite par une personne connectée
-- (auth.uid() non nul), la clé de l'échéance est mémorisée ; le worker ne recrée jamais une clé mémorisée.
-- Le worker (service, auth.uid() nul) qui retire une échéance périmée ne mémorise rien. Aucun écran ne change.
-- Effacement : la clé suit son dossier (suppression en cascade), comme l'échéance elle-même.

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'dossier_deadlines' and column_name = 'ai_key') then
    raise exception 'PREREQUIS : appliquer 20261023120000 avant 20261205140000';
  end if;
end $$;

create table if not exists public.dossier_deadline_dismissals (
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  ai_key text not null,
  dismissed_by uuid,
  dismissed_at timestamptz not null default now(),
  primary key (dossier_id, ai_key)
);
-- Aucune policy : lue par le worker (service) seulement, écrite par le déclencheur ci-dessous.
alter table public.dossier_deadline_dismissals enable row level security;
revoke all on public.dossier_deadline_dismissals from public, anon, authenticated;

create or replace function public.dossier_deadlines_memorise_ecart()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Suppression du dossier lui-même (cascade) : le dossier n'est plus visible, rien n'est mémorisé.
  if old.ai_key is not null and auth.uid() is not null
     and exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
    insert into public.dossier_deadline_dismissals (dossier_id, ai_key, dismissed_by)
    values (old.dossier_id, old.ai_key, auth.uid())
    on conflict (dossier_id, ai_key) do update set dismissed_at = now(), dismissed_by = excluded.dismissed_by;
  end if;
  return old;
end;
$$;
revoke execute on function public.dossier_deadlines_memorise_ecart() from public, anon, authenticated;

drop trigger if exists dossier_deadlines_memorise_ecart on public.dossier_deadlines;
create trigger dossier_deadlines_memorise_ecart
  before delete on public.dossier_deadlines
  for each row execute function public.dossier_deadlines_memorise_ecart();
