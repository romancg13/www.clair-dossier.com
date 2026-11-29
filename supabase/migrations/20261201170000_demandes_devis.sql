-- Demandes de devis de « Personnaliser mon espace » (catalogue unique des options, sur devis).
-- Additive et rejouable. Dépend de 20260621144123 (is_admin) et 20260918100000 (admin_aal2).
-- Retour arrière : supabase/rollback/20261201170000_demandes_devis.down.sql
--
--   1. quote_requests : une ligne par demande. Aucun montant, aucun engagement, aucun paiement.
--      Le client lit SES demandes ; il ne les crée, ne les annule et ne les modifie jamais
--      directement : tout passe par les fonctions ci-dessous (aucune règle d'écriture).
--   2. create_quote_request : 20 services au plus, 5 demandes par 24 heures et par compte,
--      précision facultative de 2 000 caractères au plus.
--   3. cancel_quote_request : le client annule sa demande ; rien d'autre ne change après l'envoi.
--   4. admin_set_quote_request_status : le statut appartient à l'administration.
--   5. Une ligne dans admin_notifications (type « quote_request ») prévient l'administration dans
--      sa console. AUCUN e-mail, AUCUN SMS, AUCUN appel réseau : les deux canaux sont posés à
--      « not_configured », la fonction notify-lead n'est jamais appelée.
--
-- Les services sont des identifiants du catalogue (src/lib/options-catalogue.ts). La base en
-- contrôle la forme et le nombre, pas la liste : le catalogue peut évoluer sans migration.

do $$
begin
  if to_regprocedure('public.admin_aal2()') is null then
    raise exception 'PREREQUIS_ABSENTS : appliquer 20260918100000 avant 20261201170000';
  end if;
end $$;

-- ── 1. Table ────────────────────────────────────────────────────────────────
create table if not exists public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Identifiants en minuscules, chiffres et tirets ; 1 à 20 par demande, sans valeur vide.
  services text[] not null check (
    cardinality(services) between 1 and 20
    and array_position(services, null) is null
    and array_to_string(services, ',') ~ '^[a-z0-9]+(-[a-z0-9]+)*(,[a-z0-9]+(-[a-z0-9]+)*)*$'
    and char_length(array_to_string(services, ',')) <= 1300
  ),
  message text check (message is null or char_length(message) between 1 and 2000),
  modalite text check (modalite in ('ponctuelle', 'reguliere', 'les_deux')),
  status text not null default 'envoyee' check (status in ('envoyee', 'en_etude', 'devis_transmis', 'close')),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quote_requests_user_idx on public.quote_requests (user_id, created_at desc);
comment on table public.quote_requests is
  'Demandes de devis du catalogue des options. Aucun montant ; écriture par fonctions seulement.';

alter table public.quote_requests enable row level security;

drop policy if exists "quote_requests_select_own" on public.quote_requests;
create policy "quote_requests_select_own" on public.quote_requests
  for select using (auth.uid() = user_id or public.admin_aal2());
-- Aucune règle d'insertion, de modification ni de suppression : fonctions ci-dessous.
revoke all on public.quote_requests from public, anon, authenticated;
grant select on public.quote_requests to authenticated;

-- ── 2. Création par le client ───────────────────────────────────────────────
create or replace function public.create_quote_request(p_services text[], p_message text default null, p_modalite text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_services text[];
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_id uuid;
begin
  if v_user is null then
    raise exception 'DEVIS_NON_CONNECTE' using errcode = '28000';
  end if;
  -- Sans doublon ni valeur vide, ordre d'arrivée conservé.
  select coalesce(array_agg(s order by rang), '{}')
    into v_services
    from (select s, min(n) as rang from unnest(coalesce(p_services, '{}')) with ordinality as t(s, n)
           where s is not null and s <> '' group by s) u;
  if cardinality(v_services) = 0 then
    raise exception 'DEVIS_SANS_SERVICE';
  end if;
  if cardinality(v_services) > 20 then
    raise exception 'DEVIS_TROP_DE_SERVICES';
  end if;
  if char_length(v_message) > 2000 then
    raise exception 'DEVIS_MESSAGE_TROP_LONG';
  end if;
  -- Verrou par compte : deux envois simultanés se suivent, le second compte le premier.
  perform pg_advisory_xact_lock(hashtextextended('clairdossier:devis:' || v_user::text, 0));
  if (select count(*) from public.quote_requests q
       where q.user_id = v_user and q.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'DEVIS_LIMITE_JOUR';
  end if;

  insert into public.quote_requests (user_id, services, message, modalite)
  values (v_user, v_services, v_message, nullif(p_modalite, ''))
  returning id into v_id;

  -- Console d'administration seulement. Jamais bloquant : la demande reste enregistrée.
  begin
    if to_regclass('public.admin_notifications') is not null then
      insert into public.admin_notifications (type, user_id, email_status, sms_status)
      values ('quote_request', v_user, 'not_configured', 'not_configured');
    end if;
  exception when others then
    null;
  end;
  return v_id;
end $$;
revoke execute on function public.create_quote_request(text[], text, text) from public, anon;
grant execute on function public.create_quote_request(text[], text, text) to authenticated;

-- ── 3. Annulation par le client ─────────────────────────────────────────────
create or replace function public.cancel_quote_request(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'DEVIS_NON_CONNECTE' using errcode = '28000';
  end if;
  update public.quote_requests
     set status = 'close', cancelled_at = now(), updated_at = now()
   where id = p_id and user_id = v_user and status <> 'close';
  if not found then
    -- Demande d'un autre compte, inconnue ou déjà terminée : même réponse, rien n'est révélé.
    raise exception 'DEVIS_DEJA_CLOSE';
  end if;
end $$;
revoke execute on function public.cancel_quote_request(uuid) from public, anon;
grant execute on function public.cancel_quote_request(uuid) to authenticated;

-- ── 4. Statut : administration seulement ────────────────────────────────────
create or replace function public.admin_set_quote_request_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.admin_aal2() then
    raise exception 'DEVIS_RESERVE_ADMIN' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('envoyee', 'en_etude', 'devis_transmis', 'close') then
    raise exception 'DEVIS_STATUT_INCONNU';
  end if;
  -- Une demande annulée par le client reste annulée.
  update public.quote_requests
     set status = p_status, updated_at = now()
   where id = p_id and cancelled_at is null;
  if not found then
    raise exception 'DEVIS_DEJA_CLOSE';
  end if;
end $$;
revoke execute on function public.admin_set_quote_request_status(uuid, text) from public, anon;
grant execute on function public.admin_set_quote_request_status(uuid, text) to authenticated;
