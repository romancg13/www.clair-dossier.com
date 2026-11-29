-- Notifications poussées (Web Push) de l'application installable.
-- Additive et rejouable. Dépend de 20261126120000 (client_notifications).
--
--   1. push_subscriptions : un abonnement par appareil ; chaque utilisateur ne gère que les siens (RLS).
--      Un appareil (endpoint) n'appartient qu'à UN compte : l'inscription passe par
--      register_push_subscription, qui retire l'ancien rattachement quand un autre compte s'abonne
--      sur le même appareil (appareil partagé). Aucune insertion directe par le client.
--   2. client_notifications accepte le type « documents » (documents prêts, inséré par ai-worker).
--   3. Après chaque notification créée, la base appelle la fonction Edge push-send (pg_net, asynchrone,
--      après validation de la transaction). JAMAIS bloquant : toute erreur est ignorée, la notification
--      reste dans l'espace. Aucun appel si le destinataire n'a aucun appareil abonné.
--
-- Le message poussé est générique (construit par push-send d'après le TYPE seulement) : ni titre de
-- dossier, ni nom, ni montant, ni extrait de pièce ne quittent la base.
-- Retour arrière : supabase/rollback/20261201130000_notifications_poussees.down.sql

do $$
begin
  if to_regclass('public.client_notifications') is null then
    raise exception 'PREREQUIS_ABSENTS : appliquer 20261126120000 avant 20261201130000';
  end if;
end $$;

-- ── 1. Abonnements des appareils ────────────────────────────────────────────
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Tailles bornées (aucune valeur fournie par le client n'est illimitée) ; https uniquement.
  endpoint text not null unique check (endpoint ~ '^https://[^[:space:]]+$' and char_length(endpoint) <= 2048),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$' and char_length(p256dh) <= 100),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}=*$' and char_length(auth) <= 32),
  user_agent text check (char_length(user_agent) <= 200),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures integer not null default 0
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own" on public.push_subscriptions for select using (auth.uid() = user_id);
-- Aucune politique d'insertion : l'inscription passe par register_push_subscription (ci-dessous).
drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own" on public.push_subscriptions for delete using (auth.uid() = user_id);
-- Aucune politique de mise à jour : le suivi (last_success_at, failures) appartient au serveur (rôle service).
-- Moindre privilège : le client lit et supprime ses lignes, rien d'autre.
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- Dix appareils au plus par compte (les abonnements expirés sont retirés par push-send).
create or replace function public.push_subscriptions_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Verrou par compte, tenu jusqu'à la fin de la transaction : deux inscriptions simultanées se
  -- suivent et la seconde compte la première (sans lui, les deux liraient « 9 » et passeraient à onze).
  perform pg_advisory_xact_lock(hashtextextended('clairdossier:push:' || new.user_id::text, 0));
  -- L'appareil lui-même n'est pas compté : le réinscrire (clés renouvelées) reste possible à dix.
  if (select count(*) from public.push_subscriptions s where s.user_id = new.user_id and s.endpoint <> new.endpoint) >= 10 then
    raise exception 'PUSH_LIMITE_APPAREILS';
  end if;
  return new;
end $$;
revoke execute on function public.push_subscriptions_limit() from public, anon, authenticated;
drop trigger if exists push_subscriptions_limit on public.push_subscriptions;
create trigger push_subscriptions_limit before insert on public.push_subscriptions
  for each row execute function public.push_subscriptions_limit();

-- Inscription de l'appareil pour le compte connecté. Un endpoint ne peut appartenir qu'à un compte :
-- s'il est rattaché à un AUTRE compte (appareil partagé, déconnexion hors ligne), cet ancien
-- rattachement est supprimé, puis la ligne est créée pour auth.uid(). Rien n'est lu ni renvoyé de
-- l'autre compte ; l'appelant ne choisit jamais le propriétaire.
create or replace function public.register_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'PUSH_NON_CONNECTE' using errcode = '28000';
  end if;
  -- Verrou par appareil : retrait de l'ancien rattachement et inscription forment un seul geste.
  perform pg_advisory_xact_lock(hashtextextended('clairdossier:push:appareil:' || coalesce(p_endpoint, ''), 0));
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> v_user;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (v_user, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 200))
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, failures = 0
    where push_subscriptions.user_id = excluded.user_id;
end $$;
revoke execute on function public.register_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;

-- ── 2. Type « documents » ───────────────────────────────────────────────────
alter table public.client_notifications drop constraint if exists client_notifications_kind_check;
alter table public.client_notifications add constraint client_notifications_kind_check
  check (kind in ('bilan', 'echeance', 'documents'));

-- ── 3. Envoi poussé après création d'une notification ───────────────────────
-- Même modèle que ai_worker_kick (20261129120000) : jeton lu dans Vault, en-tête x-worker-token.
create or replace function public.push_notify_kick()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_token text := '';
begin
  if to_regnamespace('net') is null then return new; end if;
  if not exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id) then return new; end if;
  if to_regclass('vault.decrypted_secrets') is not null then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
      into v_token using 'clairdossier_ai_worker_token';
  end if;
  perform net.http_post(
    url := 'https://buzgokfmxpmyceppvjpp.supabase.co/functions/v1/push-send',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emdva2ZteHBteWNlcHB2anBwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1NDk5NjksImV4cCI6MjA5NzEyNTk2OX0.MBRiuEYKl-b4_dNYpWKjWRm8qaFAXfwHjyAvf3Kzn2U',
      'x-worker-token', coalesce(v_token, '')
    ),
    body := jsonb_build_object('push_notification_id', new.id)
  );
  return new;
exception when others then
  return new; -- confort seulement : la notification reste visible dans l'espace
end;
$$;
revoke execute on function public.push_notify_kick() from public, anon, authenticated;
drop trigger if exists client_notifications_push on public.client_notifications;
create trigger client_notifications_push after insert on public.client_notifications
  for each row execute function public.push_notify_kick();
