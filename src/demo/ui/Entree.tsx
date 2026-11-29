// Écran d'entrée de la démonstration isolée — route « /demonstration » (build VITE_DEMO_BACKEND=1 uniquement).
// Un bouton par profil fictif = connexion en un clic, par le vrai parcours d'authentification du site.
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { Seo } from '../../lib/seo';
import { DEMO_COMPTES, DEMO_PASSWORD, type DemoCompte } from '../comptes';
import { demarrer } from '../runtime';
import { libelleEtat, ProfilBoutons, useDemo } from './profils';

export function Entree() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { etat } = useDemo();
  const statut = libelleEtat(etat);

  // La base se prépare dès l'arrivée : le clic sur un profil n'attend plus.
  useEffect(() => void demarrer().catch(() => undefined), []);

  async function entrer(c: DemoCompte): Promise<string | null> {
    const { error } = await signIn(c.email, DEMO_PASSWORD);
    if (error) return 'La connexion à ce profil a échoué. Réinitialisez la démonstration, puis réessayez.';
    navigate(c.arrivee);
    return null;
  }

  return (
    <>
      <Seo title="Démonstration" description="Essayez ClairDossier avec des données fictives, sans compte ni paiement." path="/demonstration" noindex />
      <section className="bg-cream-50">
        <div className="mx-auto max-w-2xl px-5 py-12 sm:px-8 lg:py-20">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">Démonstration</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] text-navy-900">Essayez ClairDossier</h1>
          <p className="mt-4 text-base text-slate-500">Choisissez un profil. Les données sont fictives et restent dans ce navigateur.</p>

          <div className="mt-8">
            <ProfilBoutons onChoisir={entrer} />
          </div>
          <p className="mt-4 min-h-5 text-sm text-slate-500" role="status" aria-live="polite">
            {statut}
          </p>

          <details className="mt-6 rounded-xl border hairline bg-white px-5 py-3 text-sm text-slate-500">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-navy-900">Se connecter autrement, ou en savoir plus</summary>
            <div className="space-y-3 pb-3">
              <p>
                Page « Se connecter » : adresse du profil, mot de passe <strong className="font-semibold text-navy-900">{DEMO_PASSWORD}</strong>.
              </p>
              <ul className="space-y-1 font-mono text-xs">
                {DEMO_COMPTES.map((c) => (
                  <li key={c.cle}>{c.email}</li>
                ))}
              </ul>
              <p>Page « Créer un compte » : le compte est créé tout de suite, sans e-mail de confirmation.</p>
              <p>Ce qui est réel : le parcours du site et les règles de la base (accès, plafonds). Ce qui est simulé : les e-mails, le paiement, l’analyse par un modèle.</p>
            </div>
          </details>
        </div>
      </section>
    </>
  );
}
