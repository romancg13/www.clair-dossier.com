-- Retour arrière de 20261230110000 : chaque dossier redevient accessible à son seul titulaire.
-- Aucune donnée effacée : équipes, droits et journal restent en base ; rejouer la migration les rétablit.
-- Les politiques restrictives restent : le retour arrière ne rend aucun accès permanent à l'administration.
create or replace function public.dossier_droit(p_dossier uuid, p_droit text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (select 1 from public.dossiers d where d.id = p_dossier and d.user_id = auth.uid())
$$;
create or replace function public.organisation_peut_creer(p_titulaire uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$ select false $$;
create or replace function public.organisation_role(p_titulaire uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() = p_titulaire then 'titulaire' end
$$;
-- Un collaborateur qui crée un dossier le crée de nouveau pour lui-même.
drop trigger if exists a_dossiers_equipe on public.dossiers;
