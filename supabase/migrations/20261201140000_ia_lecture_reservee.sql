-- Lecture réservée et synthèse par lots. Additive et rejouable.
-- EXIGE 20261130160000 (registre de consommation) et 20261130170000 (pièces identiques).
-- Retour arrière : supabase/rollback/20261201140000_ia_lecture_reservee.down.sql
--
--   1. ai_reading_claims — deux fichiers identiques déposés en même temps étaient lus (et payés) tous
--      les deux, les lectures tournant en parallèle. Avant d'appeler le modèle, le worker réserve
--      l'empreinte du contenu POUR LE COMPTE (ai_reading_claim, indivisible). Une seule pièce obtient
--      la réservation ; l'autre attend puis reprend la lecture terminée (reused_from, sans appel payé).
--      La réservation est rendue dès que la lecture se termine (réussie ou non) ; oubliée (worker
--      interrompu), elle cesse de compter au bout de 10 minutes.
--      Clé = (compte, empreinte) : jamais de rapprochement entre comptes.
--   2. ai_synthesis_parts — synthèse des dossiers très volumineux : une synthèse partielle par lot de
--      pièces, mémorisée dès qu'elle est payée (un lot en échec ne fait jamais rejouer les lots
--      réussis). Chaque ligne insérée laisse une ligne « synthese » au registre de consommation :
--      budget et plafonds comptent chaque appel, comme pour une synthèse ordinaire.
--
-- Ordre des retours arrière : celui de cette migration AVANT ceux de 20261130170000 et 20261130160000.
--
-- Aucune donnée existante n'est modifiée. Tables réservées au serveur : aucune policy, aucun droit client.

do $$
begin
  if to_regclass('public.ai_usage_ledger') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'ai_extractions' and column_name = 'content_sha256') then
    raise exception 'PREREQUIS : appliquer 20261130160000 et 20261130170000 avant 20261201140000';
  end if;
end $$;

-- ── 1. Réservation d'une lecture ────────────────────────────────────────────
create table if not exists public.ai_reading_claims (
  user_id uuid not null references auth.users (id) on delete cascade,
  content_sha256 text not null,
  document_id uuid not null references public.dossier_documents (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, content_sha256)
);
alter table public.ai_reading_claims enable row level security;
revoke all on public.ai_reading_claims from public, anon, authenticated;
-- Le worker rend lui-même sa réservation (suppression de SA ligne).
grant select, delete on public.ai_reading_claims to service_role;

-- Réserve l'empreinte pour la pièce et renvoie la pièce qui DÉTIENT la réservation :
-- p_document = à lui de lire ; une autre pièce = lecture identique en cours, attendre.
-- Indivisible (clé primaire + on conflict) : deux appels simultanés désignent la même pièce.
create or replace function public.ai_reading_claim(p_user uuid, p_sha text, p_document uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_holder uuid;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  -- Défense en profondeur : une réservation ne porte que sur une pièce du compte indiqué.
  if not exists (select 1 from public.dossier_documents d where d.id = p_document and d.user_id = p_user) then
    raise exception 'PIECE_HORS_COMPTE';
  end if;
  loop
    insert into public.ai_reading_claims as c (user_id, content_sha256, document_id)
    values (p_user, p_sha, p_document)
    on conflict (user_id, content_sha256) do update
      set document_id = excluded.document_id, created_at = now()
      -- sa propre réservation (nouvel essai), ou réservation oubliée depuis plus de 10 minutes
      where c.document_id = excluded.document_id or c.created_at < now() - interval '10 minutes'
    returning c.document_id into v_holder;
    if v_holder is not null then return v_holder; end if;
    select c.document_id into v_holder from public.ai_reading_claims c
     where c.user_id = p_user and c.content_sha256 = p_sha;
    if v_holder is not null then return v_holder; end if;
    -- réservation rendue entre les deux instructions : nouvel essai
  end loop;
end;
$$;
revoke execute on function public.ai_reading_claim(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.ai_reading_claim(uuid, text, uuid) to service_role;

-- ── 2. Synthèses partielles (dossiers très volumineux) ──────────────────────
-- batch_sha256 = empreinte de la requête exacte du lot (modèle, consignes, pièces du lot) : un lot
-- inchangé n'est jamais payé deux fois, un lot modifié est refait.
create table if not exists public.ai_synthesis_parts (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  batch_sha256 text not null,
  data jsonb not null,
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_cents numeric(10, 4) not null default 0,
  created_at timestamptz not null default now(),
  unique (dossier_id, batch_sha256)
);
alter table public.ai_synthesis_parts enable row level security;
revoke all on public.ai_synthesis_parts from public, anon, authenticated;
grant select, insert, delete on public.ai_synthesis_parts to service_role;

-- Chaque synthèse partielle payée est inscrite au registre, comme une synthèse ordinaire : la
-- supprimer ensuite ne rend aucun budget. Fonction propre à cette table (ai_usage_record, que
-- d'autres migrations et retours arrière redéfinissent ou retirent, n'est pas touchée). Registre
-- absent : l'insertion échoue. Un appel payé dont la ligne n'est PAS enregistrée (refus du modèle,
-- sortie coupée ou non conforme, insertion refusée) est inscrit par ai_usage_charge (§ 3).
create or replace function public.ai_synthesis_part_record()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model, created_at)
  values (new.user_id, new.dossier_id, 'synthese', 0,
          greatest(coalesce(new.cost_cents, 0), 0), new.model, coalesce(new.created_at, now()));
  return new;
end;
$$;
revoke execute on function public.ai_synthesis_part_record() from public, anon, authenticated;

drop trigger if exists ai_usage_synthesis_part on public.ai_synthesis_parts;
create trigger ai_usage_synthesis_part
  after insert on public.ai_synthesis_parts
  for each row execute function public.ai_synthesis_part_record();

-- ── 3. Appel payé sans résultat enregistré ──────────────────────────────────
-- Lecture ou synthèse facturée par le fournisseur mais inexploitable (refus, sortie coupée à la
-- longueur maximale, sortie non conforme, enregistrement refusé) : aucune ligne ai_extractions,
-- ai_analyses ni ai_synthesis_parts n'est écrite, donc aucun déclencheur ne l'inscrivait au
-- registre — budget et plafonds ne voyaient pas la dépense, et le même appel était repayé à chaque
-- nouvel essai. Le worker l'inscrit ici dès le retour de l'appel. Aucune page décomptée (rien n'a
-- été lu pour le client) ; le coût, lui, compte. Réservée au serveur.
create or replace function public.ai_usage_charge(p_user uuid, p_dossier uuid, p_kind text, p_cost_cents numeric, p_model text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  insert into public.ai_usage_ledger (user_id, dossier_id, kind, pages, cost_cents, model)
  values (p_user, p_dossier, p_kind, 0, greatest(coalesce(p_cost_cents, 0), 0), p_model);
end;
$$;
revoke execute on function public.ai_usage_charge(uuid, uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.ai_usage_charge(uuid, uuid, text, numeric, text) to service_role;
