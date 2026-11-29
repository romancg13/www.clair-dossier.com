import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Nav } from "./Nav";
import { ClientNav } from "./account/ClientNav";
import { useAuth } from "../lib/auth";
import { estInstallee } from "../lib/pwa";
import { Footer } from "./Footer";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { RecetteBandeau } from "../recette/Bandeau";

export function Layout() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  const { session } = useAuth();
  // Client connecté dans son espace (ou dans l'application installée) : navigation à quatre entrées,
  // barre basse sur petit écran. Visiteurs et pages publiques : navigation publique inchangée.
  const espaceClient = Boolean(session) && (/^\/(compte|dossier)(\/|$)/.test(location.pathname) || estInstallee());

  // Reset scroll + déplacer le focus sur <main> à chaque changement de route
  // (accessibilité SPA : les lecteurs d'écran repartent du contenu principal).
  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <div className={`flex min-h-dvh flex-col bg-cream-50 text-ink ${espaceClient ? "pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0" : ""}`}>
      <a className="skip-nav" href="#main">
        Aller au contenu principal
      </a>
      {import.meta.env.VITE_RECETTE === "1" && <RecetteBandeau />}
      {espaceClient ? <ClientNav /> : <Nav />}
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className="flex-1 outline-none"
      >
        {/* key={pathname} : la frontière se réarme à chaque navigation. */}
        <AppErrorBoundary key={location.pathname}>
          <Outlet />
        </AppErrorBoundary>
      </main>
      <Footer />
    </div>
  );
}
