// Navigation du client connecté : quatre entrées au plus, UNE seule liste.
// Petit écran et application installée : barre basse fixe (zones sûres de l'iPhone respectées).
// Ordinateur : la même liste, dans l'en-tête. La navigation publique (Nav) reste celle des visiteurs.
// « --bas-occupe » : hauteur d'un bandeau fixe posé tout en bas de l'écran (0 par défaut) ; la barre se pose au-dessus.
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Logo } from '../Logo';
import { NEW_DOSSIER_PATH } from '../../lib/cta';
import { entreeActive, type Entree } from '../../lib/compte-accueil';

// L'assistant n'existe que dans un build VITE_INTELLIGENCE=1 : sans lui, l'entrée n'est pas proposée.
const INTELLIGENCE = import.meta.env.VITE_INTELLIGENCE === '1';

const trait = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const ENTREES: { cle: Entree; to: string; label: string; icone: ReactNode }[] = [
  { cle: 'accueil', to: '/compte', label: 'Accueil', icone: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" /> },
  { cle: 'dossiers', to: '/compte#dossiers', label: 'Dossiers', icone: <path d="M3.5 7a1 1 0 0 1 1-1h4.2l2 2h8.8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" /> },
  { cle: 'assistant', to: '/compte#assistant', label: 'Assistant', icone: <path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4.5 3.5v-3.5H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" /> },
  { cle: 'compte', to: '/compte#parametres', label: 'Compte', icone: <path d="M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm-7 8a7 7 0 0 1 14 0" /> },
];

export function ClientNav() {
  const { pathname, hash } = useLocation();
  const active = entreeActive(pathname, hash);
  return (
    <header className="sticky top-0 z-40 border-b hairline bg-cream-50">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-5 py-3.5 sm:px-8 lg:px-12">
        <Logo />
        <nav
          aria-label="Votre espace"
          className="fixed inset-x-0 bottom-[var(--bas-occupe,0px)] z-40 flex border-t hairline bg-cream-50 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:static lg:ml-auto lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0"
        >
          {ENTREES.filter((e) => INTELLIGENCE || e.cle !== 'assistant').map((e) => (
            <Link
              key={e.cle}
              to={e.to}
              aria-current={active === e.cle ? 'page' : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors lg:min-h-11 lg:flex-none lg:flex-row lg:gap-2 lg:rounded-full lg:px-3.5 lg:text-sm ${
                active === e.cle ? 'text-navy-900 lg:bg-cream-100' : 'text-slate-500 hover:text-navy-900 lg:hover:bg-cream-100/70'
              }`}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...trait} className={active === e.cle ? 'text-gold-700' : undefined}>
                {e.icone}
              </svg>
              {e.label}
            </Link>
          ))}
        </nav>
        {pathname !== '/compte' && (
          <Link
            to={NEW_DOSSIER_PATH}
            className="sheen hidden rounded-full bg-gold-500 px-4 py-2.5 text-sm font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5 lg:inline-flex"
          >
            Créer un dossier
          </Link>
        )}
      </div>
    </header>
  );
}
