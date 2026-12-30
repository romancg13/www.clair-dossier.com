-- Retour arrière de 20261230100000 : retire le moteur LOCAL, jamais la coupure.
-- Aucune donnée effacée. Les gardes, l'interrupteur fermé et les anciens points d'entrée fermés restent :
-- aucun retour arrière ne rouvre un envoi vers une IA externe. Pour annuler ce retrait : rejouer la migration
-- puis public.installation_passer_sur_site(version) avec le rôle propriétaire.
update public.installation set mode = 'heberge', moteur_etat = 'absent', moteur_vu_at = null, updated_at = now() where id;
update public.ai_jobs
   set last_error = left('RETOUR_ARRIERE_MOTEUR_LOCAL (état précédent : ' || status || ')', 2000),
       status = 'cancelled', finished_at = now(), lease_until = null, locked_by = null, updated_at = now()
 where kind in ('extract', 'consolidate') and status in ('queued', 'running');
