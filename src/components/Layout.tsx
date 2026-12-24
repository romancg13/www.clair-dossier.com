import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Nav } from "./Nav";
import { Footer } from "./Footer";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { RecetteBandeau } from "../recette/Bandeau";
import { anchorId, scrollToAnchor } from "../lib/ancre";

export function Layout() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  // Reset scroll + déplacer le focus sur <main> à chaque changement de route
  // (accessibilité SPA : les lecteurs d'écran repartent du contenu principal).
  // Une adresse avec ancre (/page/#ancre) mène à cette ancre, pas en haut de page.
  useEffect(() => {
    const anchor = anchorId(window.location.hash);
    const direct = firstRender.current;
    firstRender.current = false;
    if (!anchor || !direct) {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    if (!direct) mainRef.current?.focus({ preventScroll: true });
    return anchor ? scrollToAnchor(anchor) : undefined;
  }, [location.pathname]);

  return (
    <div className="flex min-h-dvh flex-col bg-cream-50 text-ink">
      <a className="skip-nav" href="#main">
        Aller au contenu principal
      </a>
      {import.meta.env.VITE_RECETTE === "1" && <RecetteBandeau />}
      <Nav />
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
