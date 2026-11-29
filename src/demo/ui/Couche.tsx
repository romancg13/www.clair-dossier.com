// Couche permanente de la démonstration isolée (build VITE_DEMO_BACKEND=1 uniquement), montée dans sa
// propre racine React, hors de l'arbre du site : bandeau discret, écran d'attente, panneau de la page de
// connexion. Aucune page du site n'est modifiée.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { supabase } from '../../lib/supabase';
import { DEMO_PASSWORD, type DemoCompte } from '../comptes';
import { reinitialiser } from '../runtime';
import { MENTIONS, NOTE_GENERALE, noteDePage } from './notes';
import { libelleEtat, ProfilBoutons, useDemo } from './profils';

// ── Adresse courante, sans le routeur du site (autre racine React) ───────────
const CHANGEMENT = 'clairdossier-demo:adresse';
let historiqueSuivi = false;
function suivreHistorique(): void {
  if (historiqueSuivi) return;
  historiqueSuivi = true;
  for (const m of ['pushState', 'replaceState'] as const) {
    const natif = history[m].bind(history);
    history[m] = (...args: Parameters<History['pushState']>) => {
      natif(...args);
      window.dispatchEvent(new Event(CHANGEMENT));
    };
  }
}
function abonnerAdresse(f: () => void): () => void {
  suivreHistorique();
  window.addEventListener('popstate', f);
  window.addEventListener(CHANGEMENT, f);
  return () => {
    window.removeEventListener('popstate', f);
    window.removeEventListener(CHANGEMENT, f);
  };
}
const chemin = (): string => location.pathname.replace(/\/+$/, '') || '/';

/** Navigation interne : le routeur du site suit l'historique du navigateur. */
function aller(vers: string): void {
  history.pushState(null, '', vers);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

async function connecter(c: DemoCompte): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: c.email, password: DEMO_PASSWORD });
  if (error) return 'La connexion à ce profil a échoué. Réinitialisez la démonstration, puis réessayez.';
  await new Promise((r) => setTimeout(r, 0)); // la session est d'abord prise en compte par le site
  aller(c.arrivee);
  return null;
}

// ── Mentions « démonstration » posées dans la page, à côté du bloc concerné ──
// La page appartient au site (autre racine React) : la mention est un simple paragraphe ajouté en fin de bloc,
// reposé s'il disparaît (le site réaffiche ses blocs). Aucun composant du site n'est modifié.
const MARQUE_MENTION = 'data-demonstration';
function poserMentions(): void {
  for (const m of MENTIONS) {
    for (const bloc of document.querySelectorAll<HTMLElement>(m.dans)) {
      if (bloc.querySelector(`:scope > [${MARQUE_MENTION}="${m.cle}"]`)) continue;
      if (m.si && !m.si.test(bloc.textContent ?? '')) continue;
      const p = document.createElement('p');
      p.setAttribute(MARQUE_MENTION, m.cle);
      p.className = 'mx-5 my-4 rounded-xl border hairline-gold bg-gold-500/10 px-4 py-3 text-sm leading-relaxed text-navy-900';
      p.textContent = m.texte;
      bloc.appendChild(p);
    }
  }
}
function suivreMentions(): () => void {
  let prevu = 0;
  const passer = () => {
    cancelAnimationFrame(prevu);
    prevu = requestAnimationFrame(poserMentions);
  };
  const obs = new MutationObserver(passer);
  obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  passer();
  return () => {
    obs.disconnect();
    cancelAnimationFrame(prevu);
  };
}

const lien = 'inline-flex min-h-11 shrink-0 items-center px-2 text-xs font-semibold text-gold-300 underline underline-offset-4 hover:text-white';
const texte = 'min-w-0 flex-1 py-2 text-[0.6875rem] leading-snug sm:flex-none sm:text-xs';

export function Couche() {
  const { etat, attente, message } = useDemo();
  const ici = useSyncExternalStore(abonnerAdresse, chemin);
  const [confirmation, setConfirmation] = useState(false);
  const [hauteur, setHauteur] = useState(48);
  const barre = useRef<HTMLDivElement>(null);

  // Le bandeau est fixe : la page garde la place qu'il occupe (rien n'est masqué en bas d'écran).
  useEffect(() => {
    const el = barre.current;
    if (!el) return;
    const ajuster = () => {
      setHauteur(el.offsetHeight);
      document.body.style.paddingBottom = `${el.offsetHeight}px`;
      // Les éléments fixés en bas du site (barre du client, menu mobile, avis de mise à jour) se posent au-dessus du bandeau.
      document.documentElement.style.setProperty('--bas-occupe', `${el.offsetHeight}px`);
    };
    ajuster();
    const obs = new ResizeObserver(ajuster);
    obs.observe(el);
    return () => {
      obs.disconnect();
      document.body.style.paddingBottom = '';
      document.documentElement.style.removeProperty('--bas-occupe');
    };
  }, []);

  useEffect(suivreMentions, []);

  const statut = libelleEtat(etat);
  const bloque = etat.phase === 'occupe' || etat.phase === 'echec';
  const attend = etat.phase === 'preparation' && attente > 0;

  return (
    <>
      {(attend || bloque) && (
        <div className="fixed inset-0 z-[2147483000] flex items-center justify-center bg-cream-50/90 px-5" role={bloque ? 'alert' : 'status'} aria-live="polite">
          <div className="max-w-sm rounded-2xl border hairline bg-white p-7 text-center shadow-card">
            <p className="font-display text-2xl font-semibold text-navy-900">{statut}</p>
            {bloque && (
              <button type="button" onClick={() => location.reload()} className="mt-5 inline-flex min-h-11 items-center rounded-full bg-navy-900 px-6 text-sm font-semibold text-cream-50">
                Recharger la page
              </button>
            )}
          </div>
        </div>
      )}

      {ici === '/connexion' && !bloque && (
        <details className="fixed right-3 z-[2147483001] w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border hairline bg-white text-sm shadow-card" style={{ bottom: hauteur + 8 }}>
          <summary className="flex min-h-11 cursor-pointer items-center px-4 font-medium text-navy-900">Profils de démonstration</summary>
          <div className="max-h-[55vh] overflow-y-auto px-3 pb-3">
            <ProfilBoutons onChoisir={connecter} compact />
          </div>
        </details>
      )}

      <div ref={barre} className="fixed inset-x-0 bottom-0 z-[2147483002] flex items-center justify-center gap-x-2 bg-navy-900 px-3 text-cream-50" role="region" aria-label="Démonstration">
        {confirmation ? (
          <>
            <p className={texte}>Effacer vos essais et repartir des données de départ ?</p>
            <button type="button" className={lien} onClick={() => void reinitialiser()}>
              Oui, réinitialiser
            </button>
            <button type="button" className={lien} onClick={() => setConfirmation(false)}>
              Annuler
            </button>
          </>
        ) : (
          <>
            <p className={texte} role="status" aria-live="polite">
              {message ?? noteDePage(ici) ?? NOTE_GENERALE}
            </p>
            {ici !== '/demonstration' && (
              <a
                href="/demonstration"
                className={lien}
                onClick={(e) => {
                  e.preventDefault();
                  aller('/demonstration');
                }}
              >
                Changer de profil
              </a>
            )}
            <button type="button" className={lien} onClick={() => setConfirmation(true)}>
              Réinitialiser
            </button>
          </>
        )}
      </div>
    </>
  );
}
