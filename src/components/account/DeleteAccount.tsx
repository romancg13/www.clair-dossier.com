// Suppression du compte depuis « Mon compte » (droit à l'effacement, RGPD art. 17).
// La fonction serveur « delete-account » efface les fichiers puis le compte de l'appelant,
// identifié par son jeton uniquement. Ici : explication, saisie du mot, appel, déconnexion.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { CONTACT_EMAIL } from '../../data/contact';
import { MOT_SUPPRESSION, confirmationValide, messageErreurSuppression, requeteSuppression } from '../../lib/suppression-compte';

// Même variable que le panneau d'abonnement : lien vers l'espace de facturation Stripe, s'il est configuré.
const PORTAL_URL = import.meta.env.VITE_STRIPE_PORTAL_URL as string | undefined;

export function DeleteAccount() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ouvert) champ.current?.focus();
  }, [ouvert]);

  if (!user) return null;
  const valide = confirmationValide(saisie);

  async function supprimer(e: FormEvent) {
    e.preventDefault();
    if (!valide || enCours) return;
    setEnCours(true);
    setErreur(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setErreur(messageErreurSuppression(401, CONTACT_EMAIL));
        return;
      }
      const { url, init } = requeteSuppression(
        String(import.meta.env.VITE_SUPABASE_URL),
        String(import.meta.env.VITE_SUPABASE_ANON_KEY),
        data.session.access_token,
      );
      const reponse = await fetch(url, init);
      if (!reponse.ok) {
        setErreur(messageErreurSuppression(reponse.status, CONTACT_EMAIL));
        return;
      }
      // Le compte n'existe plus : on efface la session de cet appareil, puis retour à l'accueil.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      await signOut().catch(() => undefined);
      navigate('/', { replace: true });
    } catch {
      setErreur(messageErreurSuppression(undefined, CONTACT_EMAIL));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <section aria-labelledby="supprimer-compte-titre" className="mt-12 rounded-2xl border border-red-200 bg-white p-7 sm:p-9">
      <h2 id="supprimer-compte-titre" className="font-display text-2xl font-semibold text-navy-900">
        Supprimer mon compte
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        Vos dossiers, vos pièces et les documents produits sont effacés définitivement, avec votre compte. Cette action ne
        peut pas être annulée : téléchargez d’abord ce que vous souhaitez garder.
      </p>
      <p className="mt-2 text-sm text-slate-500">
        Supprimer le compte ne résilie pas votre abonnement : il se résilie à part
        {PORTAL_URL ? (
          <>
            , depuis{' '}
            <a href={PORTAL_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-navy-900 underline">
              votre espace de facturation
            </a>
            . Faites-le avant de supprimer le compte.
          </>
        ) : (
          <>
            . Écrivez-nous à{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-navy-900 underline">
              {CONTACT_EMAIL}
            </a>{' '}
            pour le résilier avant de supprimer le compte.
          </>
        )}
      </p>

      {!ouvert ? (
        <button
          type="button"
          onClick={() => setOuvert(true)}
          className="mt-5 inline-flex min-h-[44px] items-center rounded-full border border-red-200 bg-white px-4 text-sm font-medium text-red-700 transition-colors hover:bg-red-50"
        >
          Supprimer mon compte…
        </button>
      ) : (
        <form onSubmit={(e) => void supprimer(e)} className="mt-5">
          <label htmlFor="supprimer-compte-mot" className="block text-sm font-medium text-navy-900">
            Pour confirmer, saisissez le mot {MOT_SUPPRESSION}
          </label>
          <input
            ref={champ}
            id="supprimer-compte-mot"
            type="text"
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={enCours}
            aria-describedby={erreur ? 'supprimer-compte-erreur' : undefined}
            className="mt-2 w-full max-w-xs rounded-xl border hairline-strong bg-white px-4 py-3 text-sm text-navy-900"
          />
          {erreur && (
            <p id="supprimer-compte-erreur" role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {erreur}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!valide || enCours}
              className="inline-flex min-h-[44px] items-center rounded-full bg-red-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {enCours ? 'Suppression…' : 'Supprimer définitivement mon compte'}
            </button>
            <button
              type="button"
              disabled={enCours}
              onClick={() => {
                setOuvert(false);
                setSaisie('');
                setErreur(null);
              }}
              className="inline-flex min-h-[44px] items-center rounded-full border hairline-strong bg-white px-4 text-sm font-medium text-navy-900 transition-colors hover:bg-cream-100 disabled:opacity-60"
            >
              Annuler
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
