-- Durcissement des droits d'exécution (conseils de sécurité Supabase relevés le 28/11/2026).
-- Additif, sans changement de comportement pour les clients :
--   1. les fonctions de DÉCLENCHEUR « security definer » n'ont pas à être appelables par l'API
--      anonyme (un déclencheur s'exécute sans que l'appelant ait le droit EXECUTE) ;
--   2. disable_ai_processing : réservée aux comptes connectés (elle refusait déjà l'anonyme par
--      AUTH_REQUIRED ; le droit est désormais retiré en amont) ;
--   3. search_path figé sur les cinq fonctions qui ne le fixaient pas.
-- Retour arrière : supabase/rollback/20261130140000_durcissement_droits.down.sql

do $$
declare
  f text;
begin
  foreach f in array array[
    'ai_overrides_render()', 'ai_overrides_stamp()', 'assistant_preferences_limit()',
    'client_automation_on_document()', 'documents_ai_enqueue()', 'dossier_events_lifecycle()',
    'dossiers_after_submit()', 'dossiers_guard()', 'handle_new_user()', 'notify_lead()',
    'profiles_protect_admin_fields()', 'disable_ai_processing(uuid)'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke execute on function public.%s from public, anon', f);
    end if;
  end loop;
  if to_regprocedure('public.disable_ai_processing(uuid)') is not null then
    grant execute on function public.disable_ai_processing(uuid) to authenticated;
  end if;

  foreach f in array array[
    'ai_engine_enabled()', 'ai_private_console_enabled()', 'client_trash_enabled()',
    'deadlines_mark_user_edited()', 'touch_updated_at()'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('alter function public.%s set search_path = public, pg_temp', f);
    end if;
  end loop;
end $$;
