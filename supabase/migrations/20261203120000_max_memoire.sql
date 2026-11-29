-- Max — ClairDossier Intelligence : mémoire privée, journal sans contenu, actions internes du titulaire.
-- Additive et rejouable (tables « if not exists », fonctions « or replace », policies recréées). Aucune donnée
-- existante n'est modifiée. Non installée en production à sa création.
-- Retour arrière : supabase/rollback/20261203120000_max_memoire.down.sql
--
--   1. public.max_profil : profil de travail du titulaire (entreprise, métier, habitudes qu'il a explicitement
--      demandé de retenir, corrections). RLS : le titulaire seul lit, ajoute, modifie, efface ; jamais un membre
--      du compte, jamais un autre compte. 30 lignes au plus. Aucun entraînement : simple texte relu par Max.
--   2. public.max_journal : ce que Max a fait (outil, compétence, statut, nombre, version des instructions) —
--      AUCUN contenu : ni question, ni réponse, ni titre ; la clé d'idempotence est une empreinte (md5).
--      Lecture par le titulaire ; écriture par les fonctions ci-dessous et par la fonction Edge (rôle serveur).
--   3. Fonctions réservées au TITULAIRE du dossier (security definer, search_path fixé, droits revérifiés,
--      entrées validées, idempotentes par clé) :
--        max_classer_pieces  : catégorie des pièces (plus de 5 : confirmation exigée) ;
--        max_echeance        : tâche / échéance ajoutée, ou échéance existante déplacée ;
--        max_dossiers_overview : vue d'ensemble des dossiers de l'appelant (lecture, sous RLS).
-- Dépend de : 20260915120000 (category, dossier_deadlines), 20261126120000 (assistant_preferences).

-- ── 1. Profil de travail ───────────────────────────────────────────────────────
create table if not exists public.max_profil (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('entreprise', 'metier', 'habitude', 'correction')),
  body text not null check (char_length(btrim(body)) between 1 and 200 and body !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists max_profil_unique on public.max_profil (user_id, kind, lower(body));
-- Une seule entreprise et un seul métier par compte (modifiables).
create unique index if not exists max_profil_unique_identite on public.max_profil (user_id, kind) where kind in ('entreprise', 'metier');
alter table public.max_profil enable row level security;
drop policy if exists "max_profil_select_own" on public.max_profil;
create policy "max_profil_select_own" on public.max_profil for select using (auth.uid() = user_id);
drop policy if exists "max_profil_insert_own" on public.max_profil;
create policy "max_profil_insert_own" on public.max_profil for insert with check (auth.uid() = user_id);
drop policy if exists "max_profil_update_own" on public.max_profil;
create policy "max_profil_update_own" on public.max_profil for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "max_profil_delete_own" on public.max_profil;
create policy "max_profil_delete_own" on public.max_profil for delete using (auth.uid() = user_id);
revoke all on public.max_profil from anon;

create or replace function public.max_profil_guard() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.max_profil where user_id = new.user_id) >= 30 then
      raise exception 'PROFIL_PLEIN' using errcode = '23514';
    end if;
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.body := btrim(new.body);
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.max_profil_guard() from public, anon, authenticated;
drop trigger if exists max_profil_guard on public.max_profil;
create trigger max_profil_guard before insert or update on public.max_profil for each row execute function public.max_profil_guard();

-- ── 2. Journal sans contenu ────────────────────────────────────────────────────
create table if not exists public.max_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  dossier_id uuid references public.dossiers (id) on delete cascade,
  outil text not null check (outil ~ '^[a-z_]{1,40}$'),
  competence text check (competence ~ '^[a-z_]{1,40}$'),
  statut text not null check (statut in ('execute', 'propose', 'refuse', 'erreur')),
  nb integer not null default 0 check (nb between 0 and 1000),
  idem_key text check (idem_key ~ '^[0-9a-f]{32}$'),
  resultat uuid,
  version text check (version ~ '^[0-9A-Za-z.+-]{1,40}$'),
  created_at timestamptz not null default now(),
  unique (user_id, idem_key)
);
create index if not exists max_journal_user_idx on public.max_journal (user_id, created_at desc);
alter table public.max_journal enable row level security;
drop policy if exists "max_journal_select_own" on public.max_journal;
create policy "max_journal_select_own" on public.max_journal for select using (auth.uid() = user_id);
-- Aucune policy d'écriture : seules les fonctions ci-dessous (security definer) et le rôle serveur écrivent.
revoke insert, update, delete on public.max_journal from anon, authenticated;

-- Titulaire du dossier (jamais un membre du compte) ; dossier hors corbeille.
create or replace function public.max_titulaire(p_dossier uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (
    select 1 from public.dossiers d where d.id = p_dossier and d.user_id = auth.uid() and d.deleted_at is null
  )
$$;
revoke all on function public.max_titulaire(uuid) from public, anon, authenticated;

-- Réserve une clé d'idempotence ; null si l'action a déjà été faite (le résultat est alors dans le journal).
create or replace function public.max_journal_reserver(p_dossier uuid, p_outil text, p_idem text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if p_idem is null or char_length(p_idem) not between 1 and 300 then
    raise exception 'ENTREE_INVALIDE : clé d''idempotence' using errcode = '22023';
  end if;
  insert into public.max_journal (user_id, dossier_id, outil, statut, idem_key)
  values (auth.uid(), p_dossier, p_outil, 'execute', md5(auth.uid()::text || '|' || p_idem))
  on conflict (user_id, idem_key) do nothing
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.max_journal_reserver(uuid, text, text) from public, anon, authenticated;

-- ── 3a. Classement des pièces ──────────────────────────────────────────────────
-- p_changes : [{ "document_id": uuid, "category": id de catégorie }], 1 à 50. Plus de 5 : p_confirme exigé.
-- Rend le nombre de pièces réellement reclassées (rejouer la même clé rend le même nombre, sans rien refaire).
create or replace function public.max_classer_pieces(p_dossier uuid, p_changes jsonb, p_idem text, p_confirme boolean default false)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_journal uuid;
  v_n integer := 0;
  c record;
begin
  if not public.max_titulaire(p_dossier) then
    raise exception 'DOSSIER_INTROUVABLE' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 50 then
    raise exception 'ENTREE_INVALIDE : 1 à 50 changements' using errcode = '22023';
  end if;
  if jsonb_array_length(p_changes) > 5 and not coalesce(p_confirme, false) then
    raise exception 'CONFIRMATION_REQUISE' using errcode = '22023';
  end if;
  v_journal := public.max_journal_reserver(p_dossier, 'classer_pieces', p_idem);
  if v_journal is null then
    return (select j.nb from public.max_journal j where j.user_id = v_uid and j.idem_key = md5(v_uid::text || '|' || p_idem));
  end if;
  for c in select e ->> 'document_id' as doc, e ->> 'category' as cat from jsonb_array_elements(p_changes) e loop
    if c.cat is null or c.cat not in ('contrats', 'devis', 'factures', 'courriers', 'emails', 'procedure', 'paiements', 'administratif', 'autres') then
      raise exception 'CATEGORIE_INVALIDE' using errcode = '22023';
    end if;
    if c.doc is null or c.doc !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'ENTREE_INVALIDE : pièce' using errcode = '22023';
    end if;
    if not exists (select 1 from public.dossier_documents x where x.id = c.doc::uuid and x.dossier_id = p_dossier
                     and x.user_id = v_uid and x.kind = 'piece' and x.deleted_at is null) then
      raise exception 'PIECE_INTROUVABLE' using errcode = '42501';
    end if;
    update public.dossier_documents set category = c.cat
     where id = c.doc::uuid and category is distinct from c.cat;
    if found then v_n := v_n + 1; end if;
  end loop;
  update public.max_journal set nb = v_n where id = v_journal;
  return v_n;
end $$;
revoke all on function public.max_classer_pieces(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.max_classer_pieces(uuid, jsonb, text, boolean) to authenticated;

-- ── 3b. Tâche / échéance ──────────────────────────────────────────────────────
-- p_deadline renseigné : déplace cette échéance du dossier ; sinon ajoute une échéance (« à faire » si p_tache).
-- Date : aujourd'hui (heure de Paris) à dans 10 ans. Rend l'identifiant de l'échéance (le même si la clé est rejouée).
create or replace function public.max_echeance(p_dossier uuid, p_titre text, p_date date, p_idem text, p_deadline uuid default null, p_tache boolean default false)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Europe/Paris')::date;
  v_titre text := btrim(coalesce(p_titre, ''));
  v_journal uuid;
  v_id uuid;
begin
  if not public.max_titulaire(p_dossier) then
    raise exception 'DOSSIER_INTROUVABLE' using errcode = '42501';
  end if;
  if p_date is null or p_date < v_today or p_date > v_today + interval '10 years' then
    raise exception 'DATE_INVALIDE' using errcode = '22023';
  end if;
  if p_deadline is null and (char_length(v_titre) not between 1 and 120 or v_titre ~ '[[:cntrl:]]') then
    raise exception 'ENTREE_INVALIDE : titre' using errcode = '22023';
  end if;
  v_journal := public.max_journal_reserver(p_dossier, case when p_tache then 'creer_tache' else 'proposer_echeance' end, p_idem);
  if v_journal is null then
    return (select j.resultat from public.max_journal j where j.user_id = v_uid and j.idem_key = md5(v_uid::text || '|' || p_idem));
  end if;
  if p_deadline is not null then
    update public.dossier_deadlines set due_date = p_date, updated_at = now()
     where id = p_deadline and dossier_id = p_dossier and user_id = v_uid
    returning id into v_id;
    if v_id is null then
      raise exception 'ECHEANCE_INTROUVABLE' using errcode = '42501';
    end if;
  else
    insert into public.dossier_deadlines (dossier_id, user_id, title, due_date, description)
    values (p_dossier, v_uid, v_titre, p_date,
            case when p_tache then 'Tâche ajoutée par Max, après votre confirmation.' else 'Échéance ajoutée par Max, après votre confirmation.' end)
    returning id into v_id;
  end if;
  update public.max_journal set nb = 1, resultat = v_id where id = v_journal;
  return v_id;
end $$;
revoke all on function public.max_echeance(uuid, text, date, text, uuid, boolean) from public, anon;
grant execute on function public.max_echeance(uuid, text, date, text, uuid, boolean) to authenticated;

-- ── 3c. Vue d'ensemble des dossiers de l'appelant (lecture) ────────────────────
-- Droits de l'appelant (RLS active) ET filtre sur son identifiant : un administrateur n'y lit que ses dossiers.
create or replace function public.max_dossiers_overview()
returns table (dossier_id uuid, title text, status text, pieces integer, en_retard integer, a_venir_7j integer,
               prochaine_date date, prochaine_titre text, resume text)
language sql stable security invoker set search_path = public, pg_temp as $$
  with mine as (
    select d.id, coalesce(nullif(btrim(d.title), ''), 'Dossier') as title, d.status
      from public.dossiers d
     where d.user_id = auth.uid() and d.deleted_at is null
  ),
  jour as (select (now() at time zone 'Europe/Paris')::date as j)
  select m.id, m.title, m.status,
         (select count(*)::integer from public.dossier_documents x
           where x.dossier_id = m.id and x.user_id = auth.uid() and x.kind = 'piece' and x.deleted_at is null),
         (select count(*)::integer from public.dossier_deadlines dl, jour
           where dl.dossier_id = m.id and dl.user_id = auth.uid() and not dl.done and dl.due_date < jour.j),
         (select count(*)::integer from public.dossier_deadlines dl, jour
           where dl.dossier_id = m.id and dl.user_id = auth.uid() and not dl.done and dl.due_date between jour.j and jour.j + 7),
         n.due_date, left(n.title, 120),
         (select left(a.data ->> 'summary_short', 400) from public.ai_analyses a
           where a.dossier_id = m.id and a.user_id = auth.uid() and a.review_status = 'published'
           order by a.revision desc limit 1)
    from mine m
    left join lateral (
      select dl.due_date, dl.title from public.dossier_deadlines dl, jour
       where dl.dossier_id = m.id and dl.user_id = auth.uid() and not dl.done and dl.due_date >= jour.j
       order by dl.due_date limit 1
    ) n on true
   order by m.title
   limit 200
$$;
revoke all on function public.max_dossiers_overview() from public, anon;
grant execute on function public.max_dossiers_overview() to authenticated;
