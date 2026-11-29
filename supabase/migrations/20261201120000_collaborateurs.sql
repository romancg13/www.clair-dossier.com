-- Collaborateurs : comptes à plusieurs utilisateurs (2026-12-01). MIGRATION ADDITIVE, rejouable.
-- À appliquer APRÈS 20261130170000. Retour arrière : supabase/rollback/20261201120000_collaborateurs.down.sql
--
-- Le titulaire d'un abonnement invite des collaborateurs qui travaillent sur SES dossiers.
--   * Aucune politique existante n'est modifiée : les accès du membre sont de NOUVELLES politiques
--     permissives, toutes fondées sur account_access(titulaire, écriture) et, pour le contenu d'un
--     dossier, sur account_access_dossier (dossier du titulaire, hors corbeille).
--   * Trois ajouts valent pour tous les comptes (titulaire compris, administration exceptée) :
--     une pièce et une échéance ne changent plus de compte ni de dossier ; le journal enregistre
--     l'auteur réel (dossier_events.actor_id) ; une correction de chronologie faite par un
--     collaborateur est marquée « collaborateur » (ai_overrides_stamp, contrainte élargie) ;
--     le chemin du fichier d'une pièce n'est accepté que sous une forme sûre (storage_path_valid :
--     lettres, chiffres, « . _ - », segments séparés par « / », jamais « . » ni « .. ») — le moteur
--     lit ce chemin avec la clé de service ; date de dépôt et date du journal imposées par la base.
--   * L'accès d'un membre tombe immédiatement si : il est révoqué, il part, le titulaire n'a plus
--     d'abonnement actif, le nombre de membres actifs dépasse le plafond de l'offre, ou son
--     propre compte est suspendu.
--   * Les données restent celles du TITULAIRE (user_id = titulaire, fichiers sous « <titulaire>/ ») :
--     le moteur, les quotas et les budgets ne changent pas.
--   * Jamais ouvert au membre : abonnement, facturation, acceptation de l'analyse automatique,
--     assistant et préférences, liste des autres membres, corbeille et suppression d'un dossier,
--     clôture et réouverture, corbeille et suppression définitive d'une pièce, remplacement du
--     fichier d'une pièce, livrables (aucune écriture), validation d'un dossier (quota).
--   * Aucun e-mail n'est envoyé : l'invité voit l'invitation en se connectant avec la même adresse.

-- ── 1. Sièges par offre ──────────────────────────────────────────────────────
-- member_seats = collaborateurs EN PLUS du titulaire ; null = illimité. Réglé une seule fois, à
-- la création de la colonne : une valeur ajustée ensuite par le propriétaire n'est jamais réécrite.
-- Une offre ajoutée plus tard vaut 0 tant qu'elle n'est pas réglée.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'plan_entitlements' and column_name = 'member_seats') then
    alter table public.plan_entitlements
      add column member_seats integer default 0 check (member_seats is null or member_seats >= 0);
    update public.plan_entitlements p
       set member_seats = v.seats
      from (values
        ('essentiel',               0),
        ('entrepreneur',            1),
        ('business-pme-20',         4),
        ('business-pme-50',         4),
        ('business-pme-pro',        14),
        ('business-pme-premium',    null::integer),
        ('business-pme-sur-mesure', null::integer))
        as v(plan_id, seats)
     where p.plan_id = v.plan_id;
  end if;
end $$;
comment on column public.plan_entitlements.member_seats is
  'Collaborateurs inclus en plus du titulaire (null = illimité, 0 = aucun).';

-- Dérogation par compte : null = pas de dérogation (l'offre s'applique).
alter table public.entitlement_overrides
  add column if not exists member_seats integer check (member_seats is null or member_seats >= 0);

-- ── 2. Membres ───────────────────────────────────────────────────────────────
create table if not exists public.account_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  -- nul tant que l'invitation n'est pas acceptée
  member_id uuid references auth.users (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  role text not null default 'lecteur' check (role in ('editeur', 'lecteur')),
  status text not null default 'invite' check (status in ('invite', 'actif', 'revoque')),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  constraint account_members_actif_identifie check (status <> 'actif' or (member_id is not null and accepted_at is not null)),
  constraint account_members_pas_soi check (member_id is null or member_id <> owner_id)
);
-- Une seule invitation ou adhésion en cours par (titulaire, adresse) et par (titulaire, membre).
create unique index if not exists account_members_une_en_cours
  on public.account_members (owner_id, email) where status <> 'revoque';
create unique index if not exists account_members_un_actif
  on public.account_members (owner_id, member_id) where status = 'actif';
create index if not exists account_members_member_idx
  on public.account_members (member_id) where status = 'actif';
create index if not exists account_members_invite_idx
  on public.account_members (email) where status = 'invite';

alter table public.account_members enable row level security;
-- Lecture : le titulaire lit ses lignes, le membre lit la sienne. AUCUNE écriture directe :
-- tout passe par les fonctions ci-dessous.
revoke all on table public.account_members from public, anon, authenticated;
grant select on table public.account_members to authenticated;
drop policy if exists "account_members_select_owner" on public.account_members;
create policy "account_members_select_owner" on public.account_members
  for select using (auth.uid() = owner_id);
drop policy if exists "account_members_select_member" on public.account_members;
create policy "account_members_select_member" on public.account_members
  for select using (auth.uid() = member_id);

-- ── 3. Plafond et accès ──────────────────────────────────────────────────────
-- Sièges du titulaire : dérogation active, sinon offre de l'abonnement courant (même choix
-- d'abonnement que dossier_entitlement), sinon 0. null = illimité.
create or replace function public.account_member_seats(p_owner uuid)
returns integer language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_override integer;
  v_seats integer;
  v_plan text;
  v_found boolean := false;
begin
  select o.member_seats into v_override
    from public.entitlement_overrides o
   where o.user_id = p_owner and o.active and o.revoked_at is null
     and o.starts_at <= now() and (o.expires_at is null or o.expires_at > now())
     and o.member_seats is not null
   order by o.created_at desc limit 1;
  if v_override is not null then return v_override; end if;

  select pe.plan_id, pe.member_seats, true into v_plan, v_seats, v_found
    from public.subscriptions s
    left join public.plan_entitlements pe on pe.plan_id = s.plan_id
   where s.user_id = p_owner
     and (s.status in ('active', 'trialing', 'past_due')
          or (s.status = 'canceled' and s.current_period_end > now()))
   order by s.current_period_end desc nulls last, s.updated_at desc limit 1;
  -- Sans abonnement, ou offre inconnue : aucun siège (on n'invente pas de droit).
  if not coalesce(v_found, false) or v_plan is null then return 0; end if;
  return v_seats;
end;
$$;
revoke execute on function public.account_member_seats(uuid) from public, anon, authenticated;

-- L'appelant a-t-il accès aux données de ce titulaire ? Seule source de vérité des politiques.
-- ponytail: appelée ligne par ligne par les politiques ; si un compte dépasse quelques milliers
-- de lignes partagées, passer à « user_id in (select titulaires accessibles) » (une évaluation par requête).
create or replace function public.account_access(p_owner uuid, p_write boolean default false)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_seats integer;
begin
  if v_actor is null or p_owner is null or p_owner = v_actor then return false; end if;
  select m.role into v_role from public.account_members m
   where m.owner_id = p_owner and m.member_id = v_actor and m.status = 'actif';
  if v_role is null then return false; end if;
  -- Écriture demandée (ou valeur absente : on suppose l'écriture) : rôle éditeur exigé.
  if coalesce(p_write, true) and v_role <> 'editeur' then return false; end if;
  if exists (select 1 from public.profiles p where p.id = v_actor and p.suspended_at is not null) then return false; end if;
  if not public.client_subscription_active(p_owner) then return false; end if;
  v_seats := public.account_member_seats(p_owner);
  if v_seats is not null
     and (select count(*) from public.account_members m where m.owner_id = p_owner and m.status = 'actif') > v_seats then
    return false;
  end if;
  return true;
end;
$$;
revoke execute on function public.account_access(uuid, boolean) from public, anon;
grant execute on function public.account_access(uuid, boolean) to authenticated;

-- Accès à UN dossier du titulaire : le dossier existe, lui appartient et n'est pas à la corbeille.
-- Toutes les politiques du membre (pièces, échéances, journal, analyses, fichiers) passent par ici :
-- un dossier mis à la corbeille par le titulaire disparaît pour le membre avec tout son contenu.
-- « security definer » : la réponse ne dépend pas des règles de lecture de l'appelant.
create or replace function public.account_access_dossier(p_owner uuid, p_dossier uuid, p_write boolean default false)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.dossiers d
                  where d.id = p_dossier and d.user_id = p_owner and d.deleted_at is null)
         and public.account_access(p_owner, p_write)
$$;
revoke execute on function public.account_access_dossier(uuid, uuid, boolean) from public, anon;
grant execute on function public.account_access_dossier(uuid, uuid, boolean) to authenticated;

-- Chemin de fichier sûr : seulement des segments « lettres, chiffres, . _ - » séparés par « / »
-- (ce que produit sanitizeFileName), au moins deux, jamais « . » ni « .. ». Tout le reste est refusé :
-- « ? », « # », « % », « \ », espace, caractère de contrôle, segment vide. Le moteur télécharge ce
-- chemin avec la clé de service : un chemin libre sortait du stockage (« ../../rest/v1/… »).
create or replace function public.storage_path_valid(p_path text)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(p_path ~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+$' and p_path !~ '(^|/)[.][.]?(/|$)', false)
$$;
revoke execute on function public.storage_path_valid(text) from public, anon;
grant execute on function public.storage_path_valid(text) to authenticated;

-- Même question pour un fichier du stockage : « <titulaire>/<dossier>/<fichier> ». Le dossier du
-- chemin est contrôlé comme ci-dessus ; le fichier d'une pièce à la corbeille ou d'un livrable non
-- publié n'est jamais ouvert au membre. Un segment qui n'est pas un identifiant ne lève jamais
-- d'erreur (refus). Identifiants en minuscules seulement : c'est la forme que comparent les règles
-- du titulaire (auth.uid()::text) — en majuscules, le fichier serait rangé hors de tout espace visible.
-- ÉCRITURE (dépôt d'un fichier, ou pièce qui pointe vers ce chemin) : refusée dès qu'UNE ligne,
-- quel que soit son état, référence déjà ce chemin. Sans cela un éditeur faisait relire par le
-- moteur le fichier d'une pièce existante ou mise à la corbeille (ligne « copie »), ou déposait
-- son fichier à la place de celui d'une pièce ou d'un livrable dont l'objet manque.
create index if not exists dossier_documents_file_path_idx on public.dossier_documents (file_path);
create or replace function public.account_access_path(p_name text, p_write boolean default false)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_name text := coalesce(p_name, '');
begin
  -- Trois segments exactement : pas de sous-dossier (la suppression d'un compte parcourt cette arborescence).
  if not public.storage_path_valid(v_name)
     or split_part(v_name, '/', 1) !~ c_uuid or split_part(v_name, '/', 2) !~ c_uuid
     or split_part(v_name, '/', 3) = '' or split_part(v_name, '/', 4) <> '' then
    return false;
  end if;
  if not public.account_access_dossier(split_part(v_name, '/', 1)::uuid, split_part(v_name, '/', 2)::uuid, p_write) then
    return false;
  end if;
  return not exists (
    select 1 from public.dossier_documents x
     where x.file_path = v_name
       and (coalesce(p_write, true)
            or x.deleted_at is not null or (x.review_status is not null and x.review_status <> 'approved')));
end;
$$;
revoke execute on function public.account_access_path(text, boolean) from public, anon;
grant execute on function public.account_access_path(text, boolean) to authenticated;

-- ── 4. Fonctions appelées par le site ────────────────────────────────────────
create or replace function public.invite_account_member(p_email text, p_role text default 'lecteur')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_seats integer;
  v_open integer;
  v_id uuid;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'EMAIL_INVALIDE'; end if;
  if coalesce(p_role, '') not in ('editeur', 'lecteur') then raise exception 'ROLE_INVALIDE'; end if;
  if not public.client_subscription_active(v_actor) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
  -- Sa propre adresse, quelle que soit la casse ou l'alias « +suffixe » : refus.
  if exists (select 1 from auth.users u
              where u.id = v_actor
                and regexp_replace(lower(btrim(u.email)), '\+[^@]*@', '@') = regexp_replace(v_email, '\+[^@]*@', '@')) then
    raise exception 'AUTO_INVITATION';
  end if;

  -- Deux invitations simultanées ne dépassent jamais le plafond.
  perform pg_advisory_xact_lock(hashtextextended('clairdossier:membres:' || v_actor::text, 0));
  if exists (select 1 from public.account_members m where m.owner_id = v_actor and m.email = v_email and m.status <> 'revoque') then
    raise exception 'DEJA_INVITE';
  end if;
  if (select count(*) from public.account_members m where m.owner_id = v_actor and m.invited_at > now() - interval '1 day') >= 50 then
    raise exception 'RATE_LIMITED';
  end if;
  v_seats := public.account_member_seats(v_actor);
  if v_seats = 0 then raise exception 'OFFRE_SANS_COLLABORATEUR'; end if;
  -- Une invitation en attente réserve un siège.
  select count(*) into v_open from public.account_members m where m.owner_id = v_actor and m.status <> 'revoque';
  if v_seats is not null and v_open >= v_seats then raise exception 'SIEGES_EPUISES'; end if;

  insert into public.account_members (owner_id, email, role) values (v_actor, v_email, p_role) returning id into v_id;
  insert into public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, target_user_id, metadata)
  values (v_actor, 'client', 'membre_invite', 'account_member', v_id::text, null, jsonb_build_object('role', p_role));
  return v_id;
end;
$$;
revoke execute on function public.invite_account_member(text, text) from public, anon;
grant execute on function public.invite_account_member(text, text) to authenticated;

-- Acceptation : UNE invitation à la fois, désignée par son identifiant, et seulement par le compte
-- connecté dont l'adresse CONFIRMÉE est celle invitée (adresse changée depuis : refus). Sans
-- identifiant, rien n'est accepté : on ne rejoint jamais un compte sans l'avoir choisi.
-- Renvoie 1 (valeur absente du paramètre conservée pour un refus lisible plutôt qu'une erreur d'appel).
create or replace function public.accept_account_invitation(p_id uuid default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_owner uuid;
  v_seats integer;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_actor and u.email_confirmed_at is not null;
  if v_email is null then raise exception 'EMAIL_NOT_VERIFIED'; end if;
  if exists (select 1 from public.profiles p where p.id = v_actor and p.suspended_at is not null) then raise exception 'COMPTE_SUSPENDU'; end if;
  select m.owner_id into v_owner from public.account_members m
   where m.id = p_id and m.status = 'invite' and m.email = v_email;
  if v_owner is null then raise exception 'INVITATION_INTROUVABLE'; end if;
  -- Le titulaire qui a pris depuis l'adresse invitée ne devient pas membre de son propre compte.
  if v_owner = v_actor then raise exception 'AUTO_INVITATION'; end if;

  perform pg_advisory_xact_lock(hashtextextended('clairdossier:membres:' || v_owner::text, 0));
  v_seats := public.account_member_seats(v_owner);
  if v_seats is not null
     and (select count(*) from public.account_members m where m.owner_id = v_owner and m.status = 'actif') >= v_seats then
    raise exception 'SIEGES_EPUISES';
  end if;
  update public.account_members
     set status = 'actif', member_id = v_actor, accepted_at = now()
   where id = p_id and status = 'invite';
  if not found then raise exception 'INVITATION_INTROUVABLE'; end if;
  insert into public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, target_user_id, metadata)
  values (v_actor, 'client', 'membre_accepte', 'account_member', p_id::text, v_owner, '{}'::jsonb);
  return 1;
end;
$$;
revoke execute on function public.accept_account_invitation(uuid) from public, anon;
grant execute on function public.accept_account_invitation(uuid) to authenticated;

-- Révocation par le titulaire (invitation en attente ou membre actif) : effet immédiat.
create or replace function public.revoke_account_member(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_member uuid;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.account_members
     set status = 'revoque', revoked_at = now(), revoked_by = v_actor
   where id = p_id and owner_id = v_actor and status <> 'revoque'
   returning member_id into v_member;
  if not found then raise exception 'MEMBRE_INTROUVABLE'; end if;
  insert into public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, target_user_id, metadata)
  values (v_actor, 'client', 'membre_revoque', 'account_member', p_id::text, v_member, '{}'::jsonb);
end;
$$;
revoke execute on function public.revoke_account_member(uuid) from public, anon;
grant execute on function public.revoke_account_member(uuid) to authenticated;

-- Départ du membre, ou refus d'une invitation. p_owner nul = tous les comptes rejoints.
create or replace function public.leave_account(p_owner uuid default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_done integer := 0;
  r record;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_actor and u.email_confirmed_at is not null;
  for r in
    update public.account_members m
       set status = 'revoque', revoked_at = now(), revoked_by = v_actor
     where (p_owner is null or m.owner_id = p_owner)
       and ((m.status = 'actif' and m.member_id = v_actor)
            or (m.status = 'invite' and v_email is not null and m.email = v_email))
    returning m.id, m.owner_id
  loop
    v_done := v_done + 1;
    insert into public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, target_user_id, metadata)
    values (v_actor, 'client', 'membre_parti', 'account_member', r.id::text, r.owner_id, '{}'::jsonb);
  end loop;
  if v_done = 0 then raise exception 'MEMBRE_INTROUVABLE'; end if;
  return v_done;
end;
$$;
revoke execute on function public.leave_account(uuid) from public, anon;
grant execute on function public.leave_account(uuid) to authenticated;

-- Comptes auxquels j'ai accès (actifs) et invitations qui m'attendent (adresse confirmée).
-- acces = l'accès est effectif maintenant (abonnement du titulaire actif, plafond respecté).
create or replace function public.my_account_memberships()
returns table (id uuid, owner_id uuid, owner_name text, owner_email text, role text, status text,
               invited_at timestamptz, accepted_at timestamptz, acces boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.owner_id,
         coalesce(nullif(btrim(p.company_name), ''), nullif(btrim(p.full_name), '')),
         u.email::text, m.role, m.status, m.invited_at, m.accepted_at,
         m.status = 'actif' and public.account_access(m.owner_id, false)
    from public.account_members m
    join auth.users u on u.id = m.owner_id
    left join public.profiles p on p.id = m.owner_id
   where auth.uid() is not null
     and ((m.status = 'actif' and m.member_id = auth.uid())
          or (m.status = 'invite' and m.email = (select lower(me.email) from auth.users me
                                                  where me.id = auth.uid() and me.email_confirmed_at is not null)))
   order by m.invited_at
$$;
revoke execute on function public.my_account_memberships() from public, anon;
grant execute on function public.my_account_memberships() to authenticated;

-- Mes collaborateurs (titulaire) : invitations en attente et membres actifs.
create or replace function public.list_account_members()
returns table (id uuid, email text, role text, status text, invited_at timestamptz, accepted_at timestamptz, member_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.email, m.role, m.status, m.invited_at, m.accepted_at, nullif(btrim(p.full_name), '')
    from public.account_members m
    left join public.profiles p on p.id = m.member_id
   where m.owner_id = auth.uid() and m.status <> 'revoque'
   order by m.invited_at
$$;
revoke execute on function public.list_account_members() from public, anon;
grant execute on function public.list_account_members() to authenticated;

-- Sièges de mon offre : seats nul = illimité ; used = invitations en attente + membres actifs.
create or replace function public.my_account_seats()
returns table (seats integer, used integer, active integer, subscription_active boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select public.account_member_seats(auth.uid()),
         (select count(*)::integer from public.account_members m where m.owner_id = auth.uid() and m.status <> 'revoque'),
         (select count(*)::integer from public.account_members m where m.owner_id = auth.uid() and m.status = 'actif'),
         public.client_subscription_active(auth.uid())
   where auth.uid() is not null
$$;
revoke execute on function public.my_account_seats() from public, anon;
grant execute on function public.my_account_seats() to authenticated;

-- ── 5. Dossiers ──────────────────────────────────────────────────────────────
-- Lecture : membre actif, hors corbeille (la corbeille reste l'affaire du titulaire).
drop policy if exists "dossiers_select_member" on public.dossiers;
create policy "dossiers_select_member" on public.dossiers
  for select using (deleted_at is null and public.account_access(user_id, false));
drop policy if exists "dossiers_update_member" on public.dossiers;
create policy "dossiers_update_member" on public.dossiers
  for update using (deleted_at is null and public.account_access(user_id, true))
  with check (public.account_access(user_id, true));

-- Un membre éditeur ne modifie que le titre et les réponses du dossier : statut, validation
-- (quota), corbeille, étape et propriétaire restent ceux du titulaire. Le nom du déclencheur le
-- fait passer AVANT dossiers_guard (ordre alphabétique) : la garde existante voit une ligne déjà
-- ramenée à ces deux champs. Titulaire, administration et rôle serveur : rien ne change.
create or replace function public.dossiers_member_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  v_title text := new.title;
  v_answers jsonb := new.answers;
begin
  if auth.uid() is null or auth.uid() = old.user_id or coalesce(public.is_admin(), false) then return new; end if;
  new := old;
  new.title := v_title;
  new.answers := v_answers;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.dossiers_member_guard() from public, anon, authenticated;
drop trigger if exists dossiers_a_member_guard on public.dossiers;
create trigger dossiers_a_member_guard
  before update on public.dossiers
  for each row execute function public.dossiers_member_guard();

-- ── 6. Pièces ────────────────────────────────────────────────────────────────
-- Qui a déposé la pièce (titulaire ou membre) : imposé par la base, jamais modifiable.
alter table public.dossier_documents
  add column if not exists added_by uuid references auth.users (id) on delete set null;
comment on column public.dossier_documents.added_by is
  'Compte qui a déposé la pièce (titulaire ou collaborateur). Nul : pièce antérieure, équipe ou serveur.';

-- Le membre ne voit ni les pièces d'un dossier à la corbeille, ni une pièce à la corbeille
-- (la corbeille reste l'affaire du titulaire).
drop policy if exists "docs_select_member" on public.dossier_documents;
create policy "docs_select_member" on public.dossier_documents
  for select using (deleted_at is null and public.account_access_dossier(user_id, dossier_id, false));
-- La pièce reste celle du titulaire : user_id = titulaire du dossier visé.
drop policy if exists "docs_insert_member" on public.dossier_documents;
create policy "docs_insert_member" on public.dossier_documents
  for insert with check (deleted_at is null and public.account_access_dossier(user_id, dossier_id, true));
-- Mise à jour : seulement une PIÈCE déposée (jamais un livrable ni une ligne du moteur), hors corbeille.
drop policy if exists "docs_update_member" on public.dossier_documents;
create policy "docs_update_member" on public.dossier_documents
  for update using (
    kind = 'piece' and generated_by is null and ai_revision is null and review_status is null
    and deleted_at is null and public.account_access_dossier(user_id, dossier_id, true)
  )
  with check (
    kind = 'piece' and generated_by is null and ai_revision is null and review_status is null
    and deleted_at is null and public.account_access_dossier(user_id, dossier_id, true)
  );
-- Aucune politique de suppression : la suppression définitive reste au titulaire.

-- Garde des colonnes réservées : corps de 20261130160000, avec ces ajouts.
--   * added_by imposé à l'insertion, figé ensuite ;
--   * mise à jour, pour TOUT appelant hors administration : la ligne ne change jamais de compte
--     (user_id figé) ni de dossier (changement refusé). Sans cela, la règle du titulaire (USING)
--     et celle du membre (WITH CHECK) se combinaient : un éditeur faisait passer SA ligne dans le
--     compte du titulaire, kind et review_status conservés ;
--   * collaborateur : il dépose sous « <titulaire>/<dossier visé>/ », vers un chemin qu'aucune
--     ligne ne référence encore (CHEMIN_DEJA_UTILISE), puis ne peut que renommer et classer une
--     pièce. Chemin du fichier, corbeille et toute autre colonne lui sont fermés ; livrables et
--     lignes du moteur : aucune mise à jour ;
--   * tout appelant hors administration : chemin de forme sûre exigé à l'insertion et à tout
--     changement de chemin (CHEMIN_INVALIDE) ; à l'insertion, date de dépôt = maintenant, auteur
--     de mise à la corbeille vide, taille négative ignorée.
-- Le refus de changement de dossier garde le libellé d'un refus de règle d'accès (code 42501) :
-- c'est ainsi que cette tentative était déjà refusée entre deux comptes.
create or replace function public.dossier_documents_client_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  v_name text;
  v_category text;
begin
  if auth.uid() is null or coalesce(public.is_admin(), false) then return new; end if;
  if tg_op = 'INSERT' then
    if new.kind = 'deliverable' then
      raise exception 'LIVRABLE_RESERVE' using errcode = '42501';
    end if;
    new.generated_by := null;
    new.ai_revision := null;
    new.review_status := null;
    new.added_by := auth.uid();
    new.created_at := now();
    new.deleted_by := null;
    if new.size_bytes < 0 then new.size_bytes := null; end if;
    if not public.storage_path_valid(new.file_path) then
      raise exception 'CHEMIN_INVALIDE' using errcode = '42501';
    end if;
    if new.user_id is distinct from auth.uid() and public.account_access(new.user_id, true) then
      -- « <titulaire>/<dossier visé>/<fichier> », sans sous-dossier.
      if not coalesce(new.file_path ~ ('^' || new.user_id::text || '/' || new.dossier_id::text || '/[^/]+$'), false) then
        raise exception 'CHEMIN_HORS_ESPACE' using errcode = '42501';
      end if;
      -- « security definer » : une ligne à la corbeille, invisible du membre, compte aussi.
      -- Dossier inaccessible (corbeille, autre compte) : la règle d'accès refuse ensuite, comme avant.
      if public.account_access_dossier(new.user_id, new.dossier_id, true)
         and not public.account_access_path(new.file_path, true) then
        raise exception 'CHEMIN_DEJA_UTILISE' using errcode = '42501';
      end if;
    elsif not coalesce(starts_with(new.file_path, auth.uid()::text || '/'), false) then
      raise exception 'CHEMIN_HORS_ESPACE' using errcode = '42501';
    end if;
    return new;
  end if;

  new.generated_by := old.generated_by;
  new.ai_revision := old.ai_revision;
  new.review_status := old.review_status;
  new.kind := old.kind;
  new.added_by := old.added_by;
  new.user_id := old.user_id;
  if new.dossier_id is distinct from old.dossier_id then
    raise exception 'DOSSIER_FIGE : new row violates row-level security policy (une pièce ne change pas de dossier)' using errcode = '42501';
  end if;
  if old.user_id is distinct from auth.uid() then
    if old.kind <> 'piece' or old.generated_by is not null or old.ai_revision is not null or old.review_status is not null then
      raise exception 'LIVRABLE_RESERVE' using errcode = '42501';
    end if;
    if new.file_path is distinct from old.file_path then
      raise exception 'CHEMIN_FIGE' using errcode = '42501';
    end if;
    if new.deleted_at is distinct from old.deleted_at then
      raise exception 'CORBEILLE_RESERVEE' using errcode = '42501';
    end if;
    v_name := new.file_name;
    v_category := new.category;
    new := old;
    new.file_name := v_name;
    new.category := v_category;
    return new;
  end if;
  if new.file_path is distinct from old.file_path then
    if not public.storage_path_valid(new.file_path) then
      raise exception 'CHEMIN_INVALIDE' using errcode = '42501';
    end if;
    if not coalesce(starts_with(new.file_path, auth.uid()::text || '/'), false) then
      raise exception 'CHEMIN_HORS_ESPACE' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.dossier_documents_client_guard() from public, anon, authenticated;
drop trigger if exists dossier_documents_client_guard on public.dossier_documents;
create trigger dossier_documents_client_guard
  before insert or update on public.dossier_documents
  for each row execute function public.dossier_documents_client_guard();

-- ── 7. Échéances et journal ──────────────────────────────────────────────────
drop policy if exists "deadlines_select_member" on public.dossier_deadlines;
create policy "deadlines_select_member" on public.dossier_deadlines
  for select using (public.account_access_dossier(user_id, dossier_id, false));
drop policy if exists "deadlines_insert_member" on public.dossier_deadlines;
create policy "deadlines_insert_member" on public.dossier_deadlines
  for insert with check (public.account_access_dossier(user_id, dossier_id, true));
drop policy if exists "deadlines_update_member" on public.dossier_deadlines;
create policy "deadlines_update_member" on public.dossier_deadlines
  for update using (public.account_access_dossier(user_id, dossier_id, true))
  with check (public.account_access_dossier(user_id, dossier_id, true));
drop policy if exists "deadlines_delete_member" on public.dossier_deadlines;
create policy "deadlines_delete_member" on public.dossier_deadlines
  for delete using (public.account_access_dossier(user_id, dossier_id, true));

-- Une échéance ne change jamais de compte ni de dossier (tout appelant hors administration) :
-- même raison que pour les pièces (règle du titulaire et règle du membre combinées).
create or replace function public.dossier_deadlines_owner_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or coalesce(public.is_admin(), false) then return new; end if;
  new.user_id := old.user_id;
  if new.dossier_id is distinct from old.dossier_id then
    raise exception 'DOSSIER_FIGE : new row violates row-level security policy (une échéance ne change pas de dossier)' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.dossier_deadlines_owner_guard() from public, anon, authenticated;
drop trigger if exists dossier_deadlines_owner_guard on public.dossier_deadlines;
create trigger dossier_deadlines_owner_guard
  before update on public.dossier_deadlines
  for each row execute function public.dossier_deadlines_owner_guard();

-- Journal : qui a réellement écrit la ligne (titulaire, collaborateur, équipe ; nul = serveur).
-- Imposé par la base : la valeur envoyée est ignorée. La date aussi, pour tout compte connecté hors
-- administration : ni le titulaire ni un collaborateur n'antidate une ligne du journal.
alter table public.dossier_events
  add column if not exists actor_id uuid references auth.users (id) on delete set null;
comment on column public.dossier_events.actor_id is
  'Compte qui a écrit la ligne (imposé par la base). Nul : ligne antérieure ou écrite par le serveur.';
create or replace function public.dossier_events_stamp_actor()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.actor_id := auth.uid();
  if auth.uid() is not null and not coalesce(public.is_admin(), false) then
    new.created_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.dossier_events_stamp_actor() from public, anon, authenticated;
drop trigger if exists dossier_events_stamp_actor on public.dossier_events;
create trigger dossier_events_stamp_actor
  before insert on public.dossier_events
  for each row execute function public.dossier_events_stamp_actor();

drop policy if exists "events_select_member" on public.dossier_events;
create policy "events_select_member" on public.dossier_events
  for select using (public.account_access_dossier(user_id, dossier_id, false));
-- Le membre éditeur ne journalise que ce qu'il peut réellement faire sur le site : renommer le
-- dossier, déposer, renommer ou classer une pièce, gérer une échéance, télécharger les pièces.
-- Activation de l'analyse, livrables, corbeille, clôture, réouverture : jamais en son nom.
drop policy if exists "events_insert_member" on public.dossier_events;
create policy "events_insert_member" on public.dossier_events
  for insert with check (
    public.account_access_dossier(user_id, dossier_id, true)
    and type in ('dossier_renomme', 'document_ajoute', 'document_renomme', 'document_reclasse',
                 'echeance_creee', 'echeance_modifiee', 'echeance_terminee', 'echeance_supprimee',
                 'telechargement_groupe')
    and length(label) <= 500
  );

-- ── 8. Analyses (lecture seule) et corrections de chronologie ────────────────
-- Tables du moteur : présentes seulement si ses migrations sont installées. Les règles
-- restrictives existantes (analyses publiées, livrables approuvés) s'appliquent aussi au membre.
do $$
declare
  t text;
  c record;
begin
  foreach t in array array['ai_analyses', 'ai_extractions', 'ai_jobs', 'ai_event_overrides'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists %I on public.%I', t || '_select_member', t);
      execute format(
        'create policy %I on public.%I for select using (public.account_access_dossier(user_id, dossier_id, false)%s)',
        t || '_select_member', t,
        -- La lecture d'une pièce suit la pièce : invisible si la pièce l'est (corbeille).
        case when t = 'ai_extractions'
          then ' and exists (select 1 from public.dossier_documents x where x.id = document_id and x.deleted_at is null)'
          else '' end);
    end if;
  end loop;
  if to_regclass('public.ai_event_overrides') is not null then
    drop policy if exists "ai_event_overrides_insert_member" on public.ai_event_overrides;
    create policy "ai_event_overrides_insert_member" on public.ai_event_overrides
      for insert with check (public.account_access_dossier(user_id, dossier_id, true));

    -- Une correction faite par un collaborateur est marquée comme telle (elle l'était « titulaire »).
    for c in select conname from pg_constraint
              where conrelid = 'public.ai_event_overrides'::regclass and contype = 'c'
                and pg_get_constraintdef(oid) like '%author_role%' loop
      execute format('alter table public.ai_event_overrides drop constraint %I', c.conname);
    end loop;
    alter table public.ai_event_overrides
      add constraint ai_event_overrides_author_role_check check (author_role in ('titulaire', 'equipe', 'collaborateur'));
    -- Corps de 20261023120000, avec le troisième cas. Droits d'exécution conservés (20261130140000).
    execute $f$
      create or replace function public.ai_overrides_stamp()
      returns trigger language plpgsql security definer set search_path = public as $g$
      begin
        new.created_by := auth.uid();
        new.author_role := case
          when coalesce(public.is_admin(), false) and auth.uid() is distinct from new.user_id then 'equipe'
          when auth.uid() is not null and auth.uid() is distinct from new.user_id then 'collaborateur'
          else 'titulaire' end;
        new.created_at := now();
        return new;
      end;
      $g$
    $f$;
  end if;
end $$;

-- ── 9. Stockage (bucket « documents ») ───────────────────────────────────────
-- Lecture des fichiers d'un dossier du titulaire (hors corbeille) ; dépôt sous
-- « <titulaire>/<dossier>/ » si éditeur. Aucune suppression, aucun remplacement.
drop policy if exists "docs_storage_select_member" on storage.objects;
create policy "docs_storage_select_member" on storage.objects
  for select using (bucket_id = 'documents' and public.account_access_path(name, false));
drop policy if exists "docs_storage_insert_member" on storage.objects;
create policy "docs_storage_insert_member" on storage.objects
  for insert with check (bucket_id = 'documents' and public.account_access_path(name, true));
