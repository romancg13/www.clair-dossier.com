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

/**
 * L'abonnement de ce navigateur appartient-il au compte connecté (RLS : on ne voit que les siens) ?
 * Appareil partagé : un abonnement laissé par un autre compte (ligne invisible pour celui-ci) est
 * retiré du navigateur, l'appareil ne reçoit plus rien de l'autre compte. Lecture en échec : on ne touche à rien.
 */
export async function abonnementDuCompte(db: SupabaseClient, sub: Pick<PushSubscription, 'endpoint' | 'unsubscribe'>): Promise<boolean> {
  const { data, error } = await db.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle();
  if (!data && !error) await sub.unsubscribe().catch(() => undefined);
  return Boolean(data);
}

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
      // L'appareil n'est « activé » que si l'abonnement appartient au compte connecté.
      else if (sub) abonne = await abonnementDuCompte(db, sub);
    }
  } catch {
    support = false;
  }
  return etatPush({ cle, support, plateforme: plateforme(), installee: estInstallee(), permission: support ? Notification.permission : 'default', abonne });
}

async function enregistrer(db: SupabaseClient, sub: PushSubscription): Promise<boolean> {
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return false;
  // Propriétaire posé par la base (auth.uid()), jamais par la page. Un appareil n'appartient qu'à un
  // compte : s'il était rattaché à un autre, la base retire cet ancien rattachement (aucun conflit).
  const { error } = await db.rpc('register_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_user_agent: navigator.userAgent.slice(0, 200) });
  return !error;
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
  if (!(await enregistrer(db, sub))) {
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

/** Nombre d'appareils abonnés du compte connecté (RLS : il ne voit que les siens). */
export async function compterAppareilsPush(db: SupabaseClient): Promise<number> {
  return (await db.from('push_subscriptions').select('id', { count: 'exact', head: true })).count ?? 0;
}

/**
 * « Désactiver sur tous mes appareils » (session volée, appareil perdu) : toutes les lignes du compte
 * sont supprimées — la RLS limite la suppression à ses propres lignes — puis l'abonnement de ce navigateur.
 */
export async function desactiverPushPartout(db: SupabaseClient): Promise<void> {
  // Filtre toujours vrai : l'API refuse une suppression sans filtre.
  const { error } = await db.from('push_subscriptions').delete().not('id', 'is', null);
  if (error) throw new Error('PUSH_SUPPRESSION');
  try {
    if (supporte()) await (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    /* la ligne n'existe plus : plus aucun envoi vers cet appareil */
  }
}

/**
 * Déconnexion (appareil partagé) : l'abonnement de CET appareil part avec la session — ligne supprimée
 * en base tant que la session existe, abonnement retiré du navigateur. Ne lève jamais et ne retient
 * pas la déconnexion plus de `delaiMs`.
 */
export async function retirerPushALaDeconnexion(db: SupabaseClient, delaiMs = 2000): Promise<void> {
  const retrait = (async () => {
    if (!supporte()) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    // Deux gestes indépendants : l'échec de l'un n'empêche pas l'autre.
    await Promise.allSettled([(async () => db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint))(), sub.unsubscribe()]);
  })().catch(() => undefined);
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([retrait, new Promise<void>((fin) => (minuterie = setTimeout(fin, delaiMs)))]);
  clearTimeout(minuterie);
}
