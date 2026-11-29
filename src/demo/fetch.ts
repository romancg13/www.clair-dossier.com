// Fetch de remplacement de la démonstration isolée (build VITE_DEMO_BACKEND=1 uniquement).
//   https://demo.invalid/…  → servi sur place par le serveur de démonstration (jamais de réseau) ;
//   *.supabase.co           → REFUSÉ et compté (aucun appel au Supabase de production, quoi qu'il arrive) ;
//   lien signé d'une pièce  → octets du fichier gardé dans ce navigateur (export .zip, téléchargement) ;
//   tout le reste           → réseau habituel (fichiers du site, images, blob:).
// Branché deux fois : option global.fetch du client Supabase (src/lib/supabase.ts) et window.fetch
// (appels directs du site : dépôt reprenable, assistant, suppression du compte, demande de contact).
import { compterAttente, demarrer, enregistrer, fetchReseau, kickWorkers } from './runtime';
import { createNetworkGuard, relayTarget, routeOf } from './server';

/** Compteur des requêtes refusées : doit rester à 0 (visible par window.__clairdossierDemo.refusees()). */
export const garde = createNetworkGuard();

export const demoFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const relais = relayTarget(new URL(url, location.href));
  const route = relais ? 'demo' : routeOf(url, location.href);
  if (route === 'pass') return fetchReseau(input, init);
  if (route === 'refuse') return garde.refuse(url);
  const req = relais ? new Request(relais) : new Request(input, init);
  compterAttente(1);
  try {
    const rt = await demarrer();
    const res = await rt.server.handle(req);
    // Trace des refus (console du navigateur, niveau « debug ») : utile pour comprendre un message affiché par le site.
    if (res.status >= 400) console.debug(`[démonstration] ${req.method} ${new URL(req.url).pathname} → ${res.status}`, await res.clone().text().catch(() => ''));
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      await enregistrer();
      kickWorkers();
    }
    return res;
  } finally {
    compterAttente(-1);
  }
};

export function installerFetch(): void {
  globalThis.fetch = demoFetch;
}
