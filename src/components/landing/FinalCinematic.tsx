import { Link } from 'react-router-dom';
import { ArrowRightIcon } from '../icons';
import { useAuth } from '../../lib/auth';
import { newDossierHref } from '../../lib/cta';

/**
 * Appel final — la signature de marque (V3 : elle remplace le titre V2, qui
 * disait la même chose), une seule action. Statique (pas de 3D, pas
 * d'apparition au scroll) : lisible dans le HTML pré-rendu. La séquence
 * cinématique de l'accueil reste unique (StoryScene) : pas de scène finale.
 */
export function FinalCinematic() {
  const { session } = useAuth();
  return (
    <section aria-labelledby="final-titre" className="relative isolate overflow-hidden bg-navy-900 text-cream-50">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold-500/60 to-transparent" />
      <div className="mx-auto max-w-5xl px-5 py-24 text-center sm:px-8 sm:py-28 lg:px-12 lg:py-32">
        <h2 id="final-titre" className="mx-auto max-w-4xl font-display text-[clamp(2.3rem,5.2vw,4.6rem)] font-semibold leading-[1.02] tracking-[-0.02em]">
          ClairDossier — <span className="text-gold-400">Votre intelligence professionnelle. Votre temps retrouvé.</span>
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-silver-200">
          Vos documents, vos informations et vos échéances réunis au même endroit. ClairDossier s’occupe du travail
          répétitif pour vous laisser avancer.
        </p>
        <div className="mt-10 flex justify-center">
          <Link
            to={newDossierHref(Boolean(session))}
            className="sheen cd-btn-primary group inline-flex items-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-gold-strong"
          >
            Créer mon premier dossier
            <ArrowRightIcon width={14} height={14} strokeWidth={2} className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
        <p className="mt-6 text-sm text-silver-400">
          Déjà un compte ?{' '}
          <Link to="/connexion" className="border-b border-cream-50/30 text-silver-200 transition-colors hover:text-gold-400">
            Se connecter
          </Link>
        </p>
      </div>
    </section>
  );
}
