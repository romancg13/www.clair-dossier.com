// Mise en place de la démonstration isolée dans le navigateur (build VITE_DEMO_BACKEND=1 uniquement ;
// chargé par src/main.tsx derrière le drapeau, donc absent du build de production).
import { createRoot } from 'react-dom/client';
import { supabase } from '../lib/supabase';
import { demoFetch, garde, installerFetch } from './fetch';
import { demarrer, lireEtat } from './runtime';
import { readJwt, RELAY_PATH, relayTarget } from './server';
import { Couche } from './ui/Couche';

type Signature = (path: string, ...rest: unknown[]) => Promise<{ data: { signedUrl: string } | null; error: unknown }>;

const relais = (): string => new URL(`${import.meta.env.BASE_URL}${RELAY_PATH}`, location.origin).href;

/**
 * Liens signés : le client du site fabrique une adresse https://demo.invalid/… qu'un nouvel onglet ne
 * pourrait pas ouvrir. Le droit de lecture reste vérifié en base par l'appel d'origine ; seule l'adresse
 * rendue change : la page relais (même origine), avec le jeton du lien. Elle affiche ou télécharge le
 * fichier gardé dans ce navigateur.
 */
function brancherLiensSignes(): void {
  const proto = Object.getPrototypeOf(supabase.storage.from('documents')) as { createSignedUrl: Signature };
  const origine = proto.createSignedUrl;
  proto.createSignedUrl = async function (this: unknown, path, ...rest) {
    const r = await origine.call(this, path, ...rest);
    const jeton = r.data ? new URL(r.data.signedUrl).searchParams.get('token') : null;
    return jeton ? { data: { signedUrl: `${relais()}?t=${jeton}` }, error: null } : r;
  };
}

/** Enregistre le fichier d'un lien « télécharger » sans quitter la page (comme l'en-tête Content-Disposition du vrai stockage). */
async function telecharger(lien: URL): Promise<void> {
  const res = await demoFetch(lien.href);
  if (!res.ok) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = lien.searchParams.get('download') || 'document';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
const estTelechargement = (u: URL): boolean => u.searchParams.has('download') && relayTarget(u) !== null;

function brancherTelechargements(): void {
  // Lien <a download> déjà signé : sans cela le navigateur enregistrerait la page relais elle-même.
  document.addEventListener(
    'click',
    (e) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[download][href]') : null;
      if (!a || e.defaultPrevented) return;
      const u = new URL(a.href, location.href);
      if (!estTelechargement(u)) return;
      // Lien ancien (45 min) : le site le renouvelle lui-même au clic, on le laisse faire.
      const emis = Number(readJwt(u.searchParams.get('t'))?.iat);
      if (!(Date.now() / 1000 - emis < 2700)) return;
      e.preventDefault();
      void telecharger(u);
    },
    true,
  );
  // Téléchargement lancé par une navigation (location.assign) : intercepté là où le navigateur le permet ;
  // ailleurs, la page relais télécharge puis revient en arrière.
  const navigation = (window as { navigation?: EventTarget }).navigation;
  navigation?.addEventListener('navigate', (e) => {
    const ev = e as Event & { destination?: { url: string }; cancelable: boolean };
    const u = ev.destination ? new URL(ev.destination.url) : null;
    if (!u || !ev.cancelable || !estTelechargement(u)) return;
    ev.preventDefault();
    void telecharger(u);
  });
}

export function mountDemo(): void {
  installerFetch();
  brancherLiensSignes();
  brancherTelechargements();
  const hote = document.createElement('div');
  hote.id = 'demonstration';
  document.body.appendChild(hote);
  createRoot(hote).render(<Couche />);
  // La base se prépare en arrière-plan, une fois la page affichée : le premier clic n'attend pas.
  const lancer = () => void demarrer().catch(() => undefined);
  if ('requestIdleCallback' in window) requestIdleCallback(lancer, { timeout: 3000 });
  else setTimeout(lancer, 1500);
  // Pour la vérification : état du démarrage et compteur de requêtes refusées (doit rester à 0).
  Object.defineProperty(window, '__clairdossierDemo', { value: { etat: lireEtat, refusees: () => garde.refused } });
}
