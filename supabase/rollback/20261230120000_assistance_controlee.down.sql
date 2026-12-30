-- Retour arrière de 20261230120000 : ferme toute assistance. Aucune donnée ni trace effacée.
-- À exécuter AVANT le retour arrière de 20261230110000. piece_ouvrir reste disponible pour les titulaires.
do $$
declare a public.assistance_acces;
begin
  for a in select * from public.assistance_acces where statut in ('accordee', 'demandee') for update loop
    update public.assistance_acces set statut = 'revoquee', clos_at = clock_timestamp() where id = a.id;
    perform public.journal_ecrire(a.titulaire_id, 'systeme', 'assistance_revoquee', 'assistance', a.id, 'information', 'retour arrière', a.id);
  end loop;
end $$;
create or replace function public.assistance_acces_valide(p_dossier uuid)
returns uuid language sql security definer set search_path = public, pg_temp as $$ select null::uuid $$;
revoke execute on function public.assistance_demander(uuid, text, integer, uuid[]) from authenticated;
revoke execute on function public.assistance_accorder(uuid, uuid, text, integer, uuid[]) from authenticated;
revoke execute on function public.assistance_decider(uuid, boolean, uuid[], integer) from authenticated;
