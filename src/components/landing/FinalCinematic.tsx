import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll } from 'motion/react';
// Phase 4b — convergence finale 3D (client-only, différée, desktop).
import { CinematicGate } from './cinematics/CinematicGate';
import { CINEMATIC_SCENES } from './cinematics/scenes';
import { useMediaQuery } from './useCinematic';
import { Magnetic } from '../primitives/Magnetic';
import { useReducedMotionSafe } from '../primitives/useMediaQuery';
import { ArrowRightIcon } from '../icons';
import { useAuth } from '../../lib/auth';
import { newDossierHref } from '../../lib/cta';

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Séquence finale — une phrase, un bouton principal (le même que le hero,
 * §32) et un lien secondaire. Le rappel décoratif du dossier de démonstration
 * a été retiré le 2026-11-29 : il répétait la carte du hero.
 */
export function FinalCinematic() {
  // Moins de mouvement : mêmes états, transition instantanée — motion garde la main
  // sur le style (sans quoi l'état initial pré-rendu, opacity:0, resterait affiché).
  const reduce = useReducedMotionSafe();
  const { session } = useAuth();
  const sectionRef = useRef<HTMLElement>(null);
  const desktop = useMediaQuery('(min-width: 1024px)');
  const { scrollYProgress: approach } = useScroll({ target: sectionRef, offset: ['start 92%', 'center 50%'], layoutEffect: false });
  const enter = (delay: number) => ({
    initial: { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.3 },
    transition: reduce ? { duration: 0 } : { duration: 0.7, delay, ease: EASE },
  });

  return (
    <section ref={sectionRef} className="cd-cinema cd-grain relative isolate overflow-hidden text-cream-50">
      {CINEMATIC_SCENES.final.enabled && desktop && (
        <CinematicGate load={CINEMATIC_SCENES.final.load} progress={approach} className="cd-gl" nearMargin="90%" farMargin="220%" />
      )}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold-500/60 to-transparent" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-gold-500/60 to-transparent" />

      <div className="mx-auto max-w-6xl px-5 py-24 text-center sm:px-8 sm:py-32 lg:px-12 lg:py-40">
        <motion.p {...enter(0)} className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-400">
          Passez à l’usage
        </motion.p>
        <motion.h2
          {...enter(0.1)}
          className="mx-auto mt-4 max-w-4xl font-display text-[clamp(2.4rem,5.6vw,5rem)] font-semibold leading-[1.0] tracking-[-0.02em] text-cream-50"
        >
          Déposez vos documents. Retrouvez vos résultats.
        </motion.h2>
        <motion.div {...enter(0.25)} className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Magnetic strength={0.12}>
            <Link
              to={newDossierHref(Boolean(session))}
              className="sheen cd-btn-primary group inline-flex items-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-gold-strong"
            >
              Créer un dossier
              <ArrowRightIcon width={14} height={14} strokeWidth={2} className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </Magnetic>
          <Link
            to="/rendez-vous"
            className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-cream-50 underline decoration-gold-500 decoration-[1.5px] underline-offset-4 transition-colors hover:text-gold-400"
          >
            Demander une démonstration
          </Link>
        </motion.div>
      </div>
    </section>
  );
}
