-- Retour arrière de 20261201130000_notifications_poussees.sql (exécution manuelle).
-- Retire l'envoi poussé et les abonnements des appareils. Les notifications « bilan » et « échéance »
-- de l'espace restent intactes ; celles de type « documents » (créées par ai-worker depuis cette
-- migration) sont supprimées, l'ancien contrôle de type ne les acceptant pas.
-- Avant : retirer la variable de build VITE_VAPID_PUBLIC_KEY (l'interrupteur disparaît de Mon compte).
drop trigger if exists client_notifications_push on public.client_notifications;
drop function if exists public.push_notify_kick();
drop trigger if exists push_subscriptions_limit on public.push_subscriptions;
drop function if exists public.push_subscriptions_limit();
drop function if exists public.register_push_subscription(text, text, text, text);
drop table if exists public.push_subscriptions;
delete from public.client_notifications where kind = 'documents';
alter table public.client_notifications drop constraint if exists client_notifications_kind_check;
alter table public.client_notifications add constraint client_notifications_kind_check
  check (kind in ('bilan', 'echeance'));
