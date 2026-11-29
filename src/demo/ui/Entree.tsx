// Écran d'entrée de la démonstration isolée — route « /demonstration » (build VITE_DEMO_BACKEND=1 uniquement).
// Quatre parcours guidés (le bon profil et la bonne page en un clic), puis un bouton par profil fictif.
// La connexion passe par le vrai parcours d'authentification du site.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { NEW_DOSSIER_PATH } from '../../lib/cta';
import { deposerPourCreation } from '../../lib/depot-rapide';
import { Seo } from '../../lib/seo';
import { DEMO_COMPTES, DEMO_PASSWORD, type DemoCompte } from '../comptes';
import { demarrer, lireConstruction } from '../runtime';
import { REEL, SIMULE } from './notes';
import { libelleEtat, ProfilBoutons, useDemo } from './profils';

interface Parcours {
  cle: string;
  titre: string;
  detail: string;
  profil: DemoCompte['cle'];
  vers: string;
  /** Trois documents fictifs sont fournis et attendent sur la page de création (aucun fichier à chercher). */
  exemples?: boolean;
}

const PARCOURS: Parcours[] = [
  { cle: 'premier', titre: 'Créer mon premier dossier', detail: 'Nouveau client. Trois documents fictifs sont déjà prêts : il reste un clic.', profil: 'nouveau', vers: NEW_DOSSIER_PATH, exemples: true },
  { cle: 'urgence', titre: 'Retrouver une urgence', detail: 'Artisan. Une échéance est en retard : elle est signalée dès l’arrivée.', profil: 'artisan', vers: '/compte' },
  { cle: 'equipe', titre: 'Travailler à plusieurs', detail: 'PME. Un collaborateur actif, une invitation en attente.', profil: 'pme', vers: '/compte#collaborateurs' },
  { cle: 'option', titre: 'Demander une option', detail: 'PME. Le catalogue, puis une demande de devis.', profil: 'pme', vers: '/compte#personnaliser' },
];

const ECHEC = 'La connexion à ce profil a échoué. Réinitialisez la démonstration, puis réessayez.';
const repli = 'flex min-h-11 cursor-pointer items-center font-medium text-navy-900';

export function Entree() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { etat } = useDemo();
  const statut = libelleEtat(etat);
  // Les dates des dossiers fictifs partent du jour où le jeu de données a été préparé : dit tel quel (il vieillit).
  const prepare = etat.phase === 'pret' ? lireConstruction() : null;
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  // La base se prépare dès l'arrivée : le clic sur un profil n'attend plus.
  useEffect(() => void demarrer().catch(() => undefined), []);

  async function entrer(c: DemoCompte, vers: string = c.arrivee): Promise<string | null> {
    const { error } = await signIn(c.email, DEMO_PASSWORD);
    if (error) return ECHEC;
    navigate(vers);
    return null;
  }

  async function suivre(p: Parcours) {
    if (enCours) return;
    setErreur(null);
    setEnCours(p.cle);
    try {
      // Composés ici, dans le navigateur, puis confiés à la création de dossier comme un dépôt depuis Mon compte.
      if (p.exemples) deposerPourCreation(await (await import('./exemples')).documentsExemple());
      setErreur(await entrer(DEMO_COMPTES.find((c) => c.cle === p.profil)!, p.vers));
    } catch {
      setErreur(ECHEC);
    }
    setEnCours(null);
  }

  return (
    <>
      <Seo title="Démonstration" description="Essayez ClairDossier avec des données fictives, sans compte ni paiement." path="/demonstration" noindex />
      <section className="bg-cream-50">
        <div className="mx-auto max-w-2xl px-5 py-10 sm:px-8 lg:py-16">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">Démonstration</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] text-navy-900">Essayez ClairDossier</h1>
          <p className="mt-4 text-base text-slate-500">Déposez vos documents. ClairDossier les analyse, les organise et les suit. Ici, tout est fictif et reste dans ce navigateur.</p>

          <h2 className="mt-8 font-display text-2xl font-semibold text-navy-900">Quatre parcours courts</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {PARCOURS.map((p) => (
              <li key={p.cle}>
                <button
                  type="button"
                  onClick={() => void suivre(p)}
                  disabled={enCours !== null}
                  aria-busy={enCours === p.cle}
                  className="flex min-h-11 w-full flex-col justify-center rounded-xl border hairline-gold bg-white px-5 py-4 text-left shadow-card transition-colors hover:border-gold-500 disabled:opacity-60"
                >
                  <span className="text-sm font-semibold text-navy-900">{enCours === p.cle ? 'Ouverture…' : p.titre}</span>
                  <span className="mt-1 text-sm text-slate-500">{p.detail}</span>
                </button>
              </li>
            ))}
          </ul>
          {erreur && (
            <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
              {erreur}
            </p>
          )}

          <h2 className="mt-10 font-display text-2xl font-semibold text-navy-900">Ou choisissez un profil</h2>
          <div className="mt-3">
            <ProfilBoutons onChoisir={entrer} />
          </div>
          <p className="mt-4 min-h-5 text-sm text-slate-500" role="status" aria-live="polite">
            {statut}
          </p>

          <details className="mt-6 rounded-xl border hairline bg-white px-5 py-3 text-sm text-slate-500">
            <summary className={repli}>Ce qui est réel, ce qui est simulé</summary>
            <div className="space-y-3 pb-3">
              <p className="font-semibold text-navy-900">Réel</p>
              <ul className="list-disc space-y-1 pl-5">
                {REEL.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <p className="font-semibold text-navy-900">Simulé ou indisponible</p>
              <ul className="list-disc space-y-1 pl-5">
                {SIMULE.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              {prepare && (
                <p>
                  Jeu de données préparé le {new Date(prepare).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} : les dates des dossiers fictifs partent de ce jour. Passé
                  quelques jours, des échéances « à venir » deviennent « en retard » — c’est exact, mais moins varié.
                </p>
              )}
            </div>
          </details>

          <details className="mt-3 rounded-xl border hairline bg-white px-5 py-3 text-sm text-slate-500">
            <summary className={repli}>Se connecter autrement</summary>
            <div className="space-y-3 pb-3">
              <p>
                Page « Se connecter » : adresse du profil, mot de passe <strong className="font-semibold text-navy-900">{DEMO_PASSWORD}</strong>.
              </p>
              <ul className="space-y-1 break-all font-mono text-xs">
                {DEMO_COMPTES.map((c) => (
                  <li key={c.cle}>{c.email}</li>
                ))}
              </ul>
              <p>Page « Créer un compte » : le compte est créé tout de suite, sans e-mail de confirmation.</p>
            </div>
          </details>
        </div>
      </section>
    </>
  );
}
