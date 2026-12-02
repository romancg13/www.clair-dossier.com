import { Fragment, lazy, Suspense, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';

// Chargé à la demande (perf mobile) : importé statiquement, ce composant tirait le SDK
// Supabase (via lib/ai-account) dans le paquet initial de TOUTES les pages publiques.
const AiAccountConsent = lazy(() => import('./account/AiAccountConsent').then((m) => ({ default: m.AiAccountConsent })));

/** Protège une route : redirige vers /connexion si non authentifié. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading, configured } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        className="mx-auto flex max-w-7xl items-center justify-center px-5 py-32"
        role="status"
        aria-live="polite"
      >
        <span className="font-mono text-xs uppercase tracking-[0.18em] text-slate-500">
          Chargement…
        </span>
      </div>
    );
  }

  // Si l'auth n'est pas configurée (build sans env), on ne bloque pas la démo.
  if (configured && !session) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/connexion?next=${next}`} replace />;
  }

  // Remonte la page à chaque changement de compte (autre onglet, sans
  // déconnexion) : aucun état du compte précédent (brouillon en saisie,
  // liste de brouillons) ne survit chez le nouveau compte.
  return (
    <Fragment key={session?.user.id ?? 'anonyme'}>
      {children}
      {session && (
        <Suspense fallback={null}>
          <AiAccountConsent userId={session.user.id} />
        </Suspense>
      )}
    </Fragment>
  );
}
