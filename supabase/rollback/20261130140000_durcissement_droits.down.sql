-- Retour arrière de 20261130140000_durcissement_droits.sql : rétablit les droits par défaut
-- (exécution par anon) et retire le search_path figé. Aucune donnée touchée.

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
      execute format('grant execute on function public.%s to anon', f);
    end if;
  end loop;

  foreach f in array array[
    'ai_engine_enabled()', 'ai_private_console_enabled()', 'client_trash_enabled()',
    'deadlines_mark_user_edited()', 'touch_updated_at()'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('alter function public.%s reset search_path', f);
    end if;
  end loop;
end $$;
