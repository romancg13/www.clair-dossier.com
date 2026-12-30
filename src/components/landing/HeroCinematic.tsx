import { useRef, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'motion/react';
import { ArrowRightIcon, CheckIcon } from '../icons';
import { useAuth } from '../../lib/auth';
import { newDossierHref } from '../../lib/cta';
import { DEMO_FICTIVE, DEMO_LABEL, DEMO_UT, DELIVERABLES, TRACKER_DONE } from './demo-ultratech';
// V3 — couche 3D historique (HeroScene), amélioration progressive hors chemin critique.
import { CinematicGate } from './cinematics/CinematicGate';
import { CINEMATIC_SCENES } from './cinematics/scenes';

export const DEMO_ANCHOR = 'demonstration';

/**
 * Hero « Ultra-Tech ». Le H1 est du texte pré-rendu, affiché sans animation
 * (élément LCP) ; seule la carte produit entre en CSS (.rise-in, neutralisé
 * en mouvement réduit).
 *
 * V3 : la couche 3D d'origine (HeroScene : feuilles en profondeur autour de la
 * carte) revient DERRIÈRE le contenu, via CinematicGate : importée après le
 * chargement + un temps d'inactivité (après la première interaction sur
 * tactile), jamais en motion réduite, en économie de données ou sans WebGL2
 * (tier « fallback » : rien n'est chargé), pointer-events: none, fondu au
 * défilement. Le contenu HTML reste identique avec ou sans elle.
 *
 * Exactitude : depuis le 30/12/2026, l'offre hébergée n'analyse plus rien et aucune
 * pièce ne part vers une IA externe. Le hero le dit une fois, collé aux CTA, avec le
 * renvoi aux CGV ; la version complète est dans la FAQ « analyse-automatique ».
 */
export function HeroCinematic() {
  const { session } = useAuth();

  // Progression de sortie du hero (0 en haut de page → 1 quand il a quitté l'écran) :
  // parallaxe de la scène 3D, fondu du calque côté DOM (compositeur).
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end start'], layoutEffect: false });
  const layerOpacity = useTransform(heroProgress, [0, 0.75], [1, 0]);

  return (
    <section ref={sectionRef} className="relative isolate overflow-hidden bg-cream-50">
      <div aria-hidden="true" className="cd-grid-light pointer-events-none absolute inset-0 -z-10" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          backgroundImage:
            'radial-gradient(55% 45% at 80% 10%, rgba(179,210,239,0.22), transparent 60%), radial-gradient(45% 40% at 6% 92%, rgba(196,164,86,0.10), transparent 65%)',
        }}
      />
      {CINEMATIC_SCENES.hero.enabled && (
        <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" style={{ opacity: layerOpacity }}>
          <CinematicGate load={CINEMATIC_SCENES.hero.load} progress={heroProgress} priority="hero" />
        </motion.div>
      )}

      <div className="relative z-10 mx-auto max-w-7xl px-5 pb-16 pt-12 sm:px-8 sm:pt-16 lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-14 lg:px-12 lg:pb-24 lg:pt-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border hairline-gold bg-white/70 px-3 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.18em] text-gold-700">
            <span className="h-1 w-1 rounded-full bg-gold-500" aria-hidden="true" />
            ClairDossier Ultra-Tech
          </p>

          <h1 className="mt-6 font-display text-[clamp(2.4rem,4.6vw,4.25rem)] font-semibold leading-[0.98] tracking-[-0.02em] text-navy-900">
            Vos documents. Nos analyses.{' '}
            <span className="text-gold-700">Votre temps retrouvé.</span>
          </h1>

          <p className="mt-6 max-w-xl text-[1.05rem] leading-[1.65] text-slate-600 sm:text-lg">
            Déposez vos documents. ClairDossier les organise, les analyse et vous aide à suivre vos échéances.
            L’analyse se fait uniquement dans une installation sur vos serveurs.
          </p>
          <p className="mt-3 max-w-xl text-[0.98rem] font-medium leading-relaxed text-navy-900/80">
            Vous n’avez pas besoin de mieux gérer vos dossiers. Vous avez besoin de moins avoir à les gérer.
          </p>
          {/* Sous lg, la carte passe sous les CTA : les six documents restent identifiables dès le premier écran. */}
          <ul aria-label="Les six documents produits" className="mt-4 flex flex-wrap gap-1.5 lg:hidden">
            {DELIVERABLES.map((d) => (
              <li key={d.key} className="rounded-full border hairline bg-white px-2.5 py-1 text-[0.75rem] font-medium text-navy-900">
                {d.label}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to={newDossierHref(Boolean(session))}
              className="sheen cd-btn-primary group inline-flex items-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-gold-strong"
            >
              Créer un dossier
              <ArrowRightIcon width={14} height={14} strokeWidth={2} className="transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a
              href={`#${DEMO_ANCHOR}`}
              className="group inline-flex items-center gap-2 rounded-full border hairline-strong bg-white/70 px-6 py-3.5 text-sm font-medium text-navy-900 transition-colors hover:border-navy-900 hover:bg-white"
            >
              Voir la démonstration
              <span aria-hidden="true" className="text-slate-400 transition-transform group-hover:translate-y-0.5">
                ↓
              </span>
            </a>
          </div>

          <p className="mt-5 text-[0.8rem] text-slate-500">
            Compte gratuit · Sans engagement · Analyse réservée à une installation sur vos serveurs
          </p>
          <p className="mt-4 max-w-xl border-l-2 border-gold-500/60 pl-3 text-[0.8rem] leading-relaxed text-slate-600">
            L’offre hébergée organise vos dossiers et garde vos résultats déjà produits, sans nouvelle analyse. L’analyse
            utilise un moteur local, au cas par cas (
            <Link to="/cgv/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">
              CGV, information du 30 décembre 2026
            </Link>
            ).
          </p>
        </div>

        <figure className="rise-in mt-14 lg:mt-2" style={{ '--rise-delay': '0.15s' } as CSSProperties}>
          <ResultCard />
          <figcaption className="mt-3 text-center text-[0.75rem] text-slate-500">
            Aperçu d’un dossier analysé. {DEMO_FICTIVE}.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

/** Le résultat d'un dossier analysé : état, compteurs, six documents identifiables d'un coup d'œil. */
function ResultCard() {
  return (
    <div className="relative mx-auto max-w-[540px] rounded-2xl border hairline bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border hairline-gold bg-gold-500/12 px-2.5 py-0.5 font-mono text-[0.7rem] uppercase tracking-[0.16em] text-gold-700">
          <span className="h-1 w-1 rounded-full bg-gold-500" aria-hidden="true" />
          {DEMO_LABEL}
        </span>
        <span className="font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">
          Mis à jour le {DEMO_UT.updated}
        </span>
      </div>

      <p className="mt-4 font-display text-[1.45rem] font-semibold leading-tight text-navy-900 sm:text-[1.6rem]">
        {DEMO_UT.title}
      </p>
      <p className="mt-1 text-[0.8rem] text-slate-500">
        {DEMO_UT.category} · {DEMO_UT.pieces.length} pièces · {DEMO_UT.deadlines.length} échéances
      </p>

      <div className="mt-5 rounded-xl border hairline bg-cream-50/70 px-4 py-3">
        <p className="flex items-center gap-2 text-[0.85rem] font-semibold text-navy-900">
          <span aria-hidden="true" className="grid h-4.5 w-4.5 place-items-center rounded-full bg-navy-900 text-cream-50">
            <CheckIcon width={10} height={10} strokeWidth={3} />
          </span>
          {TRACKER_DONE}
        </p>
        <div aria-hidden="true" className="mt-2 h-1 rounded-full bg-navy-900" />
        <p className="mt-2 text-[0.75rem] text-slate-600">
          Prochaine échéance : <span className="font-semibold text-gold-700">{DEMO_UT.deadlines[0].date}</span>
        </p>
      </div>

      <p className="mt-5 font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500">Vos résultats · 6 documents</p>
      <ul className="mt-2 divide-y divide-navy-900/8 border-y border-navy-900/8">
        {DELIVERABLES.map((d) => (
          <li key={d.key} className="py-2">
            <span className="block text-[0.85rem] font-medium text-navy-900">{d.label}</span>
            <span className="block text-[0.72rem] leading-snug text-slate-500">{d.use}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[0.72rem] leading-relaxed text-slate-500">
        Générés par intelligence artificielle, sans relecture humaine : à vérifier. Ni conseil ni acte juridique.
      </p>
    </div>
  );
}
