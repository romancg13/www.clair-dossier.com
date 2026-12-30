/**
 * Mesure d'audience SANS cookie (Lot 2.1) — enveloppe Plausible.
 *
 * Le site ne dépose aucun cookie et ne doit pas en déposer : Plausible
 * fonctionne sans identifiant persistant, donc sans bandeau de consentement.
 * Ce module est INACTIF tant que VITE_PLAUSIBLE_DOMAIN n'est pas défini —
 * aucune requête, comportement du site inchangé.
 *
 * AUCUN script tiers n'est chargé (l'origine du site est aussi celle des espaces
 * clients) : les événements partent par fetch vers l'API d'événements de
 * Plausible, comme le fait src/shortlink/v.html. La politique de sécurité du
 * contenu (scripts/lib/csp.ts) n'autorise cet hôte qu'en connexion, jamais en script.
 *
 * Activation : site créé dans Plausible, puis VITE_PLAUSIBLE_DOMAIN défini dans
 * .github/workflows/deploy.yml. Netlify (inactif) : ajouter l'hôte à connect-src.
 *
 * Espaces privés EXCLUS de la mesure (isPrivatePath) : rien n'est envoyé depuis
 * eux. L'adresse transmise ne porte jamais de fragment, ni d'autre paramètre que
 * ceux de campagne (utm_*) — voir eventUrl.
 *
 * Événements nommés — ceux du cahier des charges, et eux seuls :
 *   - abonnement_actif ne peut PAS être émis côté client (l'activation réelle
 *     n'est connue que par Stripe) : réservé à un futur webhook Stripe.
 *   - demo_produit_ouverte / demo_produit_terminee : réservés à la future
 *     démo produit interactive (n'existe pas encore — voir /etat-du-produit).
 */
import { SUR_SITE } from './flags';

export type AnalyticsEvent =
  | 'demande_demo'
  | 'devis_grand_compte'
  | 'creation_compte'
  | 'abonnement_actif'
  | 'telechargement_dpa'
  | 'consultation_trust_center'
  | 'demo_produit_ouverte'
  | 'demo_produit_terminee'
  | 'debut_checkout'
  /**
   * Clic vers WhatsApp ou l'e-mail depuis /rendez-vous (formulaire inactif en production).
   * Une intention, pas une demande reçue : ne jamais l'additionner à demande_demo.
   */
  | 'clic_rendez_vous'
  /** Clic de l'encart partenaire vers le formulaire ClairNova (campagne DROIT10_2026, src/data/campagnes.ts). */
  | 'clic_clairnova_droit10';

type Env = Record<string, string | undefined>;
// import.meta.env n'existe que sous Vite : absent des tests Node (module alors inactif).
const env: Env = (import.meta as unknown as { env?: Env }).env ?? {};
const DOMAIN = SUR_SITE ? undefined : env.VITE_PLAUSIBLE_DOMAIN;
const HOST = env.VITE_PLAUSIBLE_HOST ?? 'https://plausible.io';

export const analyticsEnabled = Boolean(DOMAIN);

/** Espaces jamais mesurés : comptes, dossiers, administration, connexion, inscription. */
export function isPrivatePath(pathname: string): boolean {
  return /^\/(compte|admin|dossier|connexion|inscription)(\/|$)/.test(pathname);
}

/** Adresse transmise : origine + chemin + paramètres de campagne (utm_*) seulement. Jamais de fragment. */
export function eventUrl(loc: { origin: string; pathname: string; search: string }): string {
  const utm = new URLSearchParams();
  new URLSearchParams(loc.search).forEach((value, key) => {
    if (/^utm_[a-z]+$/.test(key)) utm.append(key, value);
  });
  const qs = utm.toString();
  return `${loc.origin}${loc.pathname}${qs ? `?${qs}` : ''}`;
}

type Props = Record<string, string | number>;

/** Corps JSON attendu par l'API d'événements de Plausible. */
export function eventBody(name: string, domain: string, url: string, referrer: string | null, props?: Props): string {
  return JSON.stringify({ name, url, domain, referrer, ...(props ? { props } : {}) });
}

/**
 * Seul événement nommé émis depuis un espace exclu : la création de compte
 * (page /inscription). Il part avec l'adresse nue de la page, sans paramètre.
 */
export function mayTrack(name: string, pathname: string): boolean {
  if (!isPrivatePath(pathname)) return true;
  return name === 'creation_compte' && /^\/inscription\/?$/.test(pathname);
}

function send(name: string, props?: Props): void {
  if (!DOMAIN || typeof window === 'undefined') return;
  const { location, navigator, document } = window;
  if (!mayTrack(name, location.pathname)) return;
  // Comme le script officiel : ni poste de développement, ni navigateur piloté.
  if (/^(localhost|127\.|\[::1\])/.test(location.hostname) || navigator.webdriver) return;
  const url = isPrivatePath(location.pathname) ? location.origin + location.pathname : eventUrl(location);
  try {
    // text/plain : requête « simple », sans préflight CORS ; keepalive : survit à un changement de page.
    void fetch(`${HOST}/api/event`, {
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      headers: { 'Content-Type': 'text/plain' },
      body: eventBody(name, DOMAIN, url, document.referrer || null, props),
    }).catch(() => undefined);
  } catch {
    /* mesure d'audience : jamais bloquante */
  }
}

let started = false;
let lastPath: string | null = null;
function pageview(): void {
  if (lastPath === window.location.pathname) return;
  lastPath = window.location.pathname;
  send('pageview');
}

/** Page vue initiale, puis à chaque navigation de l'application. Sans domaine configuré : no-op. */
export function initAnalytics(): void {
  if (!DOMAIN || typeof window === 'undefined' || started) return;
  started = true;
  // React Router navigue par history.pushState (et le navigateur par popstate) : même repère que le script officiel.
  const push = window.history.pushState;
  window.history.pushState = function (...args: Parameters<History['pushState']>) {
    push.apply(this, args);
    pageview();
  };
  window.addEventListener('popstate', pageview);
  pageview();
}

/** Émet un événement nommé. Sans domaine configuré : no-op silencieux. */
export function trackEvent(event: AnalyticsEvent, props?: Props): void {
  send(event, props);
}
