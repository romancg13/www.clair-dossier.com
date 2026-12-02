import { StrictMode } from 'react';
import { demarrerPwa } from './lib/pwa';
import { MiseAJourDisponible } from './components/pwa/InstallApp';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App, { preloadForPath } from './App';
import { AuthProvider } from './lib/auth';
import { initAnalytics } from './lib/analytics';
import { appPath, routerBasename } from './lib/base-path';

// Démarrage de l'application, chargé par src/main.tsx (voir la raison là-bas).

// Mesure d'audience sans cookie (Lot 2.1) — no-op tant que
// VITE_PLAUSIBLE_DOMAIN n'est pas configuré.
initAnalytics();

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

const app = (
  <StrictMode>
    <BrowserRouter basename={routerBasename(import.meta.env.BASE_URL)}>
      <AuthProvider>
        <App />
        <MiseAJourDisponible />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);

// Routes publiques pré-rendues (Lot 3) : #root contient déjà le HTML de la
// page → hydratation, après préchargement du chunk de la route pour que la
// frontière Suspense n'affiche jamais son fallback par-dessus le contenu
// serveur. Coquille SPA vierge (routes privées, fallback) : rendu client
// classique, comportement inchangé.
demarrerPwa();
if (container.firstElementChild) {
  void preloadForPath(appPath(window.location.pathname, import.meta.env.BASE_URL)).finally(() => hydrateRoot(container, app));
} else {
  createRoot(container).render(app);
}
