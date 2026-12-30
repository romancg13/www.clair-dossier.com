-- Assistance sous contrôle du client et ouverture des fichiers à droit revérifié. Additive et rejouable.
-- EXIGE 20261230110000. Retour arrière : supabase/rollback/20261230120000_assistance_controlee.down.sql
--
--   * Par défaut, aucun intervenant du support ne voit un dossier.
--   * Un responsable du client (titulaire ou administrateur de l'organisation) accorde un accès à UN
--     intervenant identifié, pour un motif, une liste de dossiers et une durée bornée.
--   * L'heure est vérifiée par la base à chaque lecture ; la révocation vaut dès la requête suivante ;
--     toute prolongation est un nouvel accord (une nouvelle ligne).
--   * Le support n'a aucune politique de lecture sur les tables : il lit par des fonctions qui écrivent
--     d'abord au journal. Si la trace ne peut pas être écrite, la transaction échoue et rien n'est rendu.
--   * Un refus est RENDU (et non levé) : une exception annulerait la ligne de journal du refus.

-- Une transaction longue en cours fait échouer la migration au lieu de bloquer le site derrière elle.
set local lock_timeout = '5s';

create table if not exists public.assistance_acces (
  id uuid primary key default gen_random_uuid(),
  titulaire_id uuid not null references auth.users (id) on delete cascade,
  intervenant_id uuid not null references auth.users (id) on delete cascade,
  motif text not null check (length(btrim(motif)) between 10 and 300),
  dossiers uuid[] not null default '{}',
  duree_minutes integer not null check (duree_minutes between 5 and 2880),
  statut text not null check (statut in ('demandee', 'accordee', 'refusee', 'revoquee', 'expiree')),
  demande_par uuid,
  demande_at timestamptz not null default now(),
  decide_par uuid,
  decide_at timestamptz,
  expire_at timestamptz,
  clos_at timestamptz,
  check (statut <> 'accordee' or (cardinality(dossiers) between 1 and 50 and decide_par is not null and expire_at is not null)),
  check (intervenant_id <> titulaire_id)
);
create index if not exists assistance_acces_intervenant_idx on public.assistance_acces (intervenant_id, statut);
create index if not exists assistance_acces_titulaire_idx on public.assistance_acces (titulaire_id, demande_at desc);
create index if not exists assistance_acces_expiration_idx on public.assistance_acces (expire_at) where statut = 'accordee';
alter table public.assistance_acces enable row level security;
-- Aucune écriture directe, y compris avec une clé de service.
revoke all on public.assistance_acces from public, anon, authenticated, service_role;
grant select on public.assistance_acces to authenticated;
drop policy if exists "assistance_lecture" on public.assistance_acces;
create policy "assistance_lecture" on public.assistance_acces for select
  using (public.organisation_gere(titulaire_id) or (intervenant_id = auth.uid() and coalesce(public.is_admin(), false)));

-- ── Expiration ───────────────────────────────────────────────────────────────
-- L'accès cesse à l'heure dite (contrôle à chaque lecture) ; ceci ne fait qu'écrire l'état et la trace.
create or replace function public.assistance_expirer(p_titulaire uuid default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.assistance_acces;
  v_n integer := 0;
begin
  for a in select * from public.assistance_acces x
            where (p_titulaire is null or x.titulaire_id = p_titulaire)
              and ((x.statut = 'accordee' and x.expire_at <= clock_timestamp())
                   or (x.statut = 'demandee' and x.demande_at < now() - interval '7 days'))
            order by x.titulaire_id, x.demande_at for update skip locked
  loop
    update public.assistance_acces set statut = 'expiree', clos_at = clock_timestamp() where id = a.id;
    perform public.journal_ecrire(a.titulaire_id, 'systeme', case when a.statut = 'accordee' then 'assistance_expiree' else 'assistance_demande_expiree' end,
      'assistance', a.id, 'information', 'intervenant ' || public.nom_acteur(a.intervenant_id), a.id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.assistance_expirer(uuid) from public, anon, authenticated, service_role;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('clairdossier-assistance-expiration', '* * * * *', 'select public.assistance_expirer()');
  end if;
end $$;

-- ── Demande et décision ──────────────────────────────────────────────────────
-- Intervenants que le client peut désigner. Réservé aux personnes qui gèrent une organisation.
create or replace function public.assistance_intervenants(p_titulaire uuid)
returns table (intervenant_id uuid, nom text)
language sql stable security definer set search_path = public, pg_temp as $$
  -- Jamais l'adresse e-mail : le client choisit une personne, il n'a pas besoin de son contact.
  select a.user_id, coalesce(nullif(btrim(p.full_name), ''), 'Assistance ClairDossier')
    from public.app_admins a left join public.profiles p on p.id = a.user_id
   where public.organisation_gere(p_titulaire) and a.user_id <> p_titulaire
     and exists (select 1 from public.dossiers d where d.user_id = p_titulaire)
   order by 2
$$;

-- Organisations auxquelles le support peut adresser une demande : le nom, rien d'autre.
create or replace function public.assistance_organisations()
returns table (titulaire_id uuid, nom text)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.titulaire_id, o.nom from public.organisations o
   where coalesce(public.is_admin(), false) and o.titulaire_id <> auth.uid() order by 2
$$;

create or replace function public.assistance_dossiers_valides(p_titulaire uuid, p_dossiers uuid[])
returns uuid[] language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v uuid[];
begin
  select coalesce(array_agg(distinct x), '{}') into v from unnest(coalesce(p_dossiers, '{}')) x where x is not null;
  if cardinality(v) > 50 or exists (
       select 1 from unnest(v) x where not exists (
         select 1 from public.dossiers d where d.id = x and d.user_id = p_titulaire and d.deleted_at is null)) then
    raise exception 'PERIMETRE_INVALIDE';
  end if;
  return v;
end;
$$;
revoke execute on function public.assistance_dossiers_valides(uuid, uuid[]) from public, anon, authenticated;

-- Demande du support. Le périmètre définitif est toujours fixé par le client.
create or replace function public.assistance_demander(p_titulaire uuid, p_motif text, p_minutes integer, p_dossiers uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not coalesce(public.is_admin(), false) or not public.compte_utilisable() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_titulaire is null or p_titulaire = auth.uid() or not exists (select 1 from auth.users u where u.id = p_titulaire) then raise exception 'ORGANISATION_INVALIDE'; end if;
  if length(btrim(coalesce(p_motif, ''))) not between 10 and 300 then raise exception 'MOTIF_INVALIDE'; end if;
  if coalesce(p_minutes, 0) not between 5 and 2880 then raise exception 'DUREE_INVALIDE'; end if;
  perform public.assistance_expirer(p_titulaire);
  if (select count(*) from public.assistance_acces a where a.titulaire_id = p_titulaire and a.intervenant_id = auth.uid() and a.statut = 'demandee') >= 3 then
    raise exception 'DEMANDES_EN_ATTENTE';
  end if;
  insert into public.assistance_acces (titulaire_id, intervenant_id, motif, dossiers, duree_minutes, statut, demande_par)
  values (p_titulaire, auth.uid(), btrim(p_motif), public.assistance_dossiers_valides(p_titulaire, p_dossiers), p_minutes, 'demandee', auth.uid())
  returning id into v_id;
  perform public.journal_ecrire(p_titulaire, 'support', 'assistance_demandee', 'assistance', v_id, 'information', btrim(p_motif), v_id);
  return v_id;
end;
$$;

-- Accord direct du client, sans demande préalable.
create or replace function public.assistance_accorder(p_titulaire uuid, p_intervenant uuid, p_motif text, p_minutes integer, p_dossiers uuid[])
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_dossiers uuid[];
begin
  if p_titulaire is null or not public.organisation_gere(p_titulaire) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  -- Nul ne s'accorde un accès à soi-même.
  if p_intervenant is null or p_intervenant in (auth.uid(), p_titulaire)
     or not exists (select 1 from public.app_admins a where a.user_id = p_intervenant) then raise exception 'INTERVENANT_INVALIDE'; end if;
  if length(btrim(coalesce(p_motif, ''))) not between 10 and 300 then raise exception 'MOTIF_INVALIDE'; end if;
  if coalesce(p_minutes, 0) not between 5 and 2880 then raise exception 'DUREE_INVALIDE'; end if;
  v_dossiers := public.assistance_dossiers_valides(p_titulaire, p_dossiers);
  if cardinality(v_dossiers) = 0 then raise exception 'PERIMETRE_REQUIS'; end if;
  insert into public.assistance_acces (titulaire_id, intervenant_id, motif, dossiers, duree_minutes, statut, demande_par, decide_par, decide_at, expire_at)
  values (p_titulaire, p_intervenant, btrim(p_motif), v_dossiers, p_minutes, 'accordee', auth.uid(), auth.uid(), now(), now() + make_interval(mins => p_minutes))
  returning id into v_id;
  perform public.journal_ecrire(p_titulaire, public.acteur_type(p_titulaire), 'assistance_accordee', 'assistance', v_id, 'accorde',
    left('intervenant ' || public.nom_acteur(p_intervenant) || ', ' || cardinality(v_dossiers) || ' dossier(s), ' || p_minutes || ' min : ' || btrim(p_motif), 300), v_id);
  return v_id;
end;
$$;

-- Décision sur une demande. En acceptant, le client fixe les dossiers et la durée ; jamais plus que demandé en durée.
create or replace function public.assistance_decider(p_acces uuid, p_accepter boolean, p_dossiers uuid[] default null, p_minutes integer default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.assistance_acces;
  v_dossiers uuid[];
  v_minutes integer;
begin
  select * into a from public.assistance_acces where id = p_acces for update;
  if a.id is null or not public.organisation_gere(a.titulaire_id) or a.intervenant_id = auth.uid() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_accepter is null then raise exception 'REPONSE_REQUISE'; end if;
  if a.statut <> 'demandee' or a.demande_at < now() - interval '7 days' then raise exception 'DEMANDE_CLOSE'; end if;
  if not p_accepter then
    update public.assistance_acces set statut = 'refusee', decide_par = auth.uid(), decide_at = now(), clos_at = now() where id = a.id;
    perform public.journal_ecrire(a.titulaire_id, public.acteur_type(a.titulaire_id), 'assistance_refusee', 'assistance', a.id, 'refuse',
      'intervenant ' || public.nom_acteur(a.intervenant_id), a.id);
    return;
  end if;
  if not exists (select 1 from public.app_admins x where x.user_id = a.intervenant_id) then raise exception 'INTERVENANT_INVALIDE'; end if;
  v_dossiers := public.assistance_dossiers_valides(a.titulaire_id, coalesce(p_dossiers, a.dossiers));
  if cardinality(v_dossiers) = 0 then raise exception 'PERIMETRE_REQUIS'; end if;
  v_minutes := coalesce(p_minutes, a.duree_minutes);
  if v_minutes not between 5 and a.duree_minutes then raise exception 'DUREE_INVALIDE'; end if;
  update public.assistance_acces set statut = 'accordee', dossiers = v_dossiers, duree_minutes = v_minutes,
         decide_par = auth.uid(), decide_at = now(), expire_at = now() + make_interval(mins => v_minutes) where id = a.id;
  perform public.journal_ecrire(a.titulaire_id, public.acteur_type(a.titulaire_id), 'assistance_accordee', 'assistance', a.id, 'accorde',
    'intervenant ' || public.nom_acteur(a.intervenant_id) || ', ' || cardinality(v_dossiers) || ' dossier(s), ' || v_minutes || ' min', a.id);
end;
$$;

-- Révocation par le client, ou renoncement de l'intervenant. Effective à la requête suivante.
create or replace function public.assistance_revoquer(p_acces uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.assistance_acces;
begin
  select * into a from public.assistance_acces where id = p_acces for update;
  if a.id is null or auth.uid() is null or not (public.organisation_gere(a.titulaire_id) or a.intervenant_id = auth.uid()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if a.statut not in ('accordee', 'demandee') then return; end if;
  update public.assistance_acces set statut = 'revoquee', clos_at = clock_timestamp() where id = a.id;
  perform public.journal_ecrire(a.titulaire_id, case when a.intervenant_id = auth.uid() then 'support' else public.acteur_type(a.titulaire_id) end,
    'assistance_revoquee', 'assistance', a.id, 'information', 'intervenant ' || public.nom_acteur(a.intervenant_id), a.id);
end;
$$;

-- Vue du client (ou de l'intervenant sur ses propres accès), avec l'état réel à l'instant de la lecture.
create or replace function public.assistance_liste(p_titulaire uuid default null)
returns table (id uuid, titulaire_id uuid, organisation text, intervenant_id uuid, intervenant text, motif text, dossiers uuid[], duree_minutes integer,
  statut text, demande_at timestamptz, decide_at timestamptz, expire_at timestamptz, clos_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.titulaire_id, (select o.nom from public.organisations o where o.titulaire_id = a.titulaire_id),
         a.intervenant_id, public.nom_acteur(a.intervenant_id), a.motif, a.dossiers, a.duree_minutes,
         case when a.statut = 'accordee' and a.expire_at <= clock_timestamp() then 'expiree' else a.statut end,
         a.demande_at, a.decide_at, a.expire_at, a.clos_at
    from public.assistance_acces a
   where case when p_titulaire is not null then a.titulaire_id = p_titulaire and public.organisation_gere(p_titulaire)
              else a.intervenant_id = auth.uid() and coalesce(public.is_admin(), false) end
   order by a.demande_at desc limit 200
$$;

-- ── Lecture par le support ───────────────────────────────────────────────────
-- Accès valide de l'appelant sur ce dossier, verrouillé en partage : une révocation concurrente attend
-- la fin de cette lecture ou la précède, jamais entre le contrôle et la réponse.
create or replace function public.assistance_acces_valide(p_dossier uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v uuid;
begin
  if not coalesce(public.is_admin(), false) or not public.compte_utilisable() then return null; end if;
  select a.id into v from public.assistance_acces a join public.dossiers d on d.id = p_dossier and d.user_id = a.titulaire_id
   where a.intervenant_id = auth.uid() and a.statut = 'accordee' and a.expire_at > clock_timestamp()
     and p_dossier = any (a.dossiers) and d.deleted_at is null
   order by a.expire_at desc limit 1 for share of a;
  return v;
end;
$$;
revoke execute on function public.assistance_acces_valide(uuid) from public, anon, authenticated;

create or replace function public.assistance_consulter_dossier(p_dossier uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_titulaire uuid;
  v_acces uuid;
begin
  if auth.uid() is null or not coalesce(public.is_admin(), false) then return jsonb_build_object('autorise', false, 'motif', 'ACCES_REFUSE'); end if;
  select user_id into v_titulaire from public.dossiers where id = p_dossier;
  if v_titulaire is null then return jsonb_build_object('autorise', false, 'motif', 'ACCES_REFUSE'); end if;
  perform public.assistance_expirer(v_titulaire);
  v_acces := public.assistance_acces_valide(p_dossier);
  if v_acces is null then
    perform public.journal_ecrire(v_titulaire, 'support', 'dossier_consulte', 'dossier', p_dossier, 'refuse', 'aucun accord en cours');
    return jsonb_build_object('autorise', false, 'motif', 'ACCES_REFUSE');
  end if;
  perform public.journal_ecrire(v_titulaire, 'support', 'dossier_consulte', 'dossier', p_dossier, 'accorde', null, v_acces);
  return (
    select jsonb_build_object(
      'autorise', true, 'acces_id', v_acces,
      'expire_at', (select a.expire_at from public.assistance_acces a where a.id = v_acces),
      'dossier', jsonb_build_object('id', d.id, 'intitule', d.title, 'typologie', d.typology, 'statut', d.status, 'cree_le', d.created_at),
      'pieces', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nom', x.file_name, 'genre', x.kind, 'categorie', x.category, 'octets', x.size_bytes) order by x.created_at)
                            from public.dossier_documents x where x.dossier_id = d.id and x.deleted_at is null and coalesce(x.review_status, 'approved') = 'approved'), '[]'),
      'echeances', coalesce((select jsonb_agg(jsonb_build_object('intitule', e.title, 'date', e.due_date, 'faite', e.done) order by e.due_date)
                               from public.dossier_deadlines e where e.dossier_id = d.id), '[]'),
      'analyse', (select jsonb_build_object('revision', n.revision, 'contenu', n.data, 'relue_le', n.reviewed_at)
                    from public.ai_analyses n where n.dossier_id = d.id and n.review_status = 'published' order by n.revision desc limit 1))
    from public.dossiers d where d.id = p_dossier);
end;
$$;

-- Battement de la visionneuse : aucune donnée, aucune ligne de journal ; false = fermer l'affichage.
create or replace function public.assistance_verifier(p_dossier uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v uuid := public.assistance_acces_valide(p_dossier);
begin
  return jsonb_build_object('autorise', v is not null, 'expire_at', (select a.expire_at from public.assistance_acces a where a.id = v));
end;
$$;

-- ── Ouverture d'une pièce ────────────────────────────────────────────────────
-- Décision seule, sans chemin de fichier. Appelée par la fonction « fichier » avec le jeton de la
-- personne, à CHAQUE lecture : aucun lien durable n'est remis au navigateur.
--   'original' : équipe → droit « telecharger » ; support → toujours refusé ;
--   'page'     : équipe → droit « consulter » ; support → accord en cours.
create or replace function public.piece_ouvrir(p_document uuid, p_usage text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  x public.dossier_documents;
  v_droit text;
  v_acces uuid;
begin
  if p_usage is null or p_usage not in ('original', 'page') then raise exception 'USAGE_INVALIDE'; end if;
  if auth.uid() is null then return jsonb_build_object('autorise', false, 'motif', 'ACCES_REFUSE'); end if;
  select * into x from public.dossier_documents where id = p_document;
  -- Un livrable non relu ou rejeté n'existe pour personne ici, comme dans la politique de lecture.
  if x.id is null or coalesce(x.review_status, 'approved') <> 'approved' then return jsonb_build_object('autorise', false, 'motif', 'ACCES_REFUSE'); end if;
  -- Le journal est celui du titulaire du dossier, quel que soit l'auteur de la ligne.
  select d.user_id into x.user_id from public.dossiers d where d.id = x.dossier_id;
  v_droit := case when p_usage = 'original' then 'telecharger' else 'consulter' end;
  if public.dossier_droit(x.dossier_id, v_droit) and (x.deleted_at is null or public.dossier_droit(x.dossier_id, 'supprimer')) then
    if auth.uid() <> x.user_id then
      perform public.journal_ecrire(x.user_id, 'membre', case when p_usage = 'page' then 'piece_consultee' else 'piece_telechargement' end, 'piece', x.id, 'accorde');
    end if;
    return jsonb_build_object('autorise', true, 'role', case when auth.uid() = x.user_id then 'titulaire' else 'membre' end);
  end if;
  if coalesce(public.is_admin(), false) then
    perform public.assistance_expirer(x.user_id);
    -- Le fichier doit être rangé dans CE dossier : un accord sur un dossier n'ouvre jamais la pièce d'un autre.
    v_acces := case when x.deleted_at is null and p_usage = 'page'
                     and starts_with(x.file_path, x.user_id || '/' || x.dossier_id || '/') then public.assistance_acces_valide(x.dossier_id) end;
    perform public.journal_ecrire(x.user_id, 'support', case when p_usage = 'page' then 'piece_consultee' else 'piece_telechargement' end, 'piece', x.id,
      case when v_acces is null then 'refuse' else 'accorde' end,
      case when p_usage = 'original' then 'téléchargement interdit au support' when v_acces is null then 'aucun accord en cours' end, v_acces);
    if v_acces is not null then
      return jsonb_build_object('autorise', true, 'role', 'support', 'acces_id', v_acces, 'intervenant', public.nom_acteur(auth.uid()));
    end if;
  elsif public.organisation_role(x.user_id) is not null then
    perform public.journal_ecrire(x.user_id, 'membre', case when p_usage = 'page' then 'piece_consultee' else 'piece_telechargement' end, 'piece', x.id, 'refuse', 'droit insuffisant');
  end if;
  return jsonb_build_object('autorise', false, 'motif', 'ACCES_REFUSE');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['assistance_intervenants(uuid)', 'assistance_organisations()', 'assistance_demander(uuid, text, integer, uuid[])',
    'assistance_accorder(uuid, uuid, text, integer, uuid[])', 'assistance_decider(uuid, boolean, uuid[], integer)', 'assistance_revoquer(uuid)',
    'assistance_liste(uuid)', 'assistance_consulter_dossier(uuid)', 'assistance_verifier(uuid)', 'piece_ouvrir(uuid, text)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
