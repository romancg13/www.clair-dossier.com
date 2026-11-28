// Notifications poussées (Web Push) de l'application installable.
// L'appareil s'abonne auprès du service de push de SON navigateur ; l'abonnement est enregistré dans
// push_subscriptions (migration 20261201130000). L'envoi part du serveur (fonction Edge push-send) :
// la page n'appelle aucune origine supplémentaire. Le message reçu est générique, jamais le détail d'un dossier.
import type { SupabaseClient } from '@supabase/supabase-js';
import { estInstallee, plateforme, type Plateforme } from './pwa';

export type EtatPush = 'masque' | 'non_pris_en_charge' | 'ios_a_installer' | 'refuse' | 'active' | 'inactive';

/** Clé publique VAPID du build ; absente : rien n'est affiché ni demandé. */
export const cleVapid = (): string => ((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '').trim();

/** Clé VAPID (base64url) → octets attendus par le navigateur : 65 octets, point non compressé (premier octet 4). */
export function cleVapidEnOctets(cle: string): Uint8Array {
  const t = cle.trim().replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const octets = Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
  if (octets.length !== 65 || octets[0] !== 4) throw new Error('VITE_VAPID_PUBLIC_KEY invalide');
  return octets;
}

/** État affiché par l'interrupteur, d'après ce que le navigateur et la base disent réellement. */
export function etatPush(c: { cle: string; support: boolean; plateforme: Plateforme; installee: boolean; permission: NotificationPermission; abonne: boolean }): EtatPush {
  if (!c.cle) return 'masque';
  // iPhone / iPad : les notifications n'existent que pour l'application ajoutée à l'écran d'accueil.
  if (c.plateforme === 'ios' && !c.installee) return 'ios_a_installer';
  if (!c.support) return 'non_pris_en_charge';
  if (c.permission === 'denied') return 'refuse';
  return c.abonne && c.permission === 'granted' ? 'active' : 'inactive';
}

const supporte = (): boolean => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** État réel de cet appareil pour le compte connecté. Ne demande aucune permission. */
export async function lireEtatPush(db: SupabaseClient): Promise<EtatPush> {
  const cle = cleVapid();
  let support = supporte();
  let abonne = false;
  try {
    if (cle && support) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (!reg) support = false;
      // L'appareil n'est « activé » que si l'abonnement appartient au compte connecté (RLS : on ne voit que les siens).
      else if (sub) abonne = Boolean((await db.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle()).data);
    }
  } catch {
    support = false;
  }
  return etatPush({ cle, support, plateforme: plateforme(), installee: estInstallee(), permission: support ? Notification.permission : 'default', abonne });
}

async function enregistrer(db: SupabaseClient, sub: PushSubscription): Promise<null | 'pris' | 'erreur'> {
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return 'erreur';
  if ((await db.from('push_subscriptions').select('id').eq('endpoint', j.endpoint).maybeSingle()).data) return null;
  // user_id : posé par la base (auth.uid()), jamais par la page.
  const { error } = await db.from('push_subscriptions').insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 120) });
  return !error ? null : error.code === '23505' ? 'pris' : 'erreur';
}

/**
 * Active les notifications sur cet appareil. À appeler UNIQUEMENT depuis un clic : c'est le seul
 * endroit où la permission du navigateur est demandée.
 */
export async function activerPush(db: SupabaseClient): Promise<EtatPush> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'refuse' : 'inactive';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return 'non_pris_en_charge';
  const cle = cleVapidEnOctets(cleVapid());
  const options = { userVisibleOnly: true, applicationServerKey: cle.buffer as ArrayBuffer };
  let sub = await reg.pushManager.getSubscription();
  // Abonnement créé avec une ancienne clé du site : il ne recevrait plus rien, on le remplace.
  const ancienne = sub?.options.applicationServerKey;
  if (sub && ancienne && String(new Uint8Array(ancienne)) !== String(cle)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe(options);
  let echec = await enregistrer(db, sub);
  if (echec === 'pris') {
    // Appareil déjà abonné pour un autre compte : nouvel abonnement pour celui-ci. L'ancien cesse
    // d'exister côté navigateur et le serveur le retire au premier envoi (réponse 410).
    await sub.unsubscribe();
    sub = await reg.pushManager.subscribe(options);
    echec = await enregistrer(db, sub);
  }
  if (echec) {
    await sub.unsubscribe().catch(() => undefined);
    throw new Error('PUSH_ENREGISTREMENT');
  }
  return 'active';
}

/** Désactive les notifications sur cet appareil : abonnement supprimé en base puis dans le navigateur. */
export async function desactiverPush(db: SupabaseClient): Promise<EtatPush> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    const { error } = await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    if (error) throw new Error('PUSH_SUPPRESSION');
    await sub.unsubscribe();
  }
  return 'inactive';
}
