// Boutons « un profil = une connexion en un clic », partagés par l'écran d'entrée (/demonstration)
// et le panneau de la page de connexion. Build VITE_DEMO_BACKEND=1 uniquement.
import { useState, useSyncExternalStore } from 'react';
import { DEMO_COMPTES, type DemoCompte } from '../comptes';
import { abonner, lireAttente, lireEtat, lireMessage, type Etat } from '../runtime';

export function useDemo(): { etat: Etat; attente: number; message: string | null } {
  const etat = useSyncExternalStore(abonner, lireEtat);
  const attente = useSyncExternalStore(abonner, lireAttente);
  const message = useSyncExternalStore(abonner, lireMessage);
  return { etat, attente, message };
}

/** Libellé fidèle à l'état réel du démarrage ; null quand il n'y a rien à dire. */
export function libelleEtat(etat: Etat): string | null {
  if (etat.phase === 'preparation') return 'Préparation de la démonstration…';
  if (etat.phase === 'occupe') return 'La démonstration est déjà ouverte dans un autre onglet. Fermez-le, puis rechargez cette page.';
  if (etat.phase === 'echec') return 'La démonstration n’a pas pu démarrer. Rechargez la page.';
  return null;
}

export function ProfilBoutons({ onChoisir, compact = false }: { onChoisir: (c: DemoCompte) => Promise<string | null>; compact?: boolean }) {
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function choisir(c: DemoCompte) {
    if (enCours) return;
    setErreur(null);
    setEnCours(c.cle);
    const e = await onChoisir(c).catch(() => 'La connexion à ce profil a échoué. Rechargez la page, puis réessayez.');
    setEnCours(null);
    setErreur(e);
  }

  return (
    <>
      <ul className={compact ? 'grid gap-2' : 'grid gap-3 sm:grid-cols-2'}>
        {DEMO_COMPTES.map((c) => (
          <li key={c.cle}>
            <button
              type="button"
              onClick={() => void choisir(c)}
              disabled={enCours !== null}
              aria-busy={enCours === c.cle}
              className={`flex min-h-11 w-full flex-col justify-center rounded-xl border hairline bg-white text-left transition-colors hover:border-gold-500 disabled:opacity-60 ${compact ? 'px-3 py-2' : 'px-5 py-4 shadow-card'}`}
            >
              <span className="text-sm font-semibold text-navy-900">{enCours === c.cle ? 'Connexion…' : c.titre}</span>
              {!compact && <span className="mt-1 text-sm text-slate-500">{c.detail}</span>}
            </button>
          </li>
        ))}
      </ul>
      {erreur && (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}
