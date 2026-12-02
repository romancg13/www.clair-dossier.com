import { useRef, useState } from 'react';
import { motion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { DocumentGlyph } from './DocumentGlyph';
import { DemoBadge } from './Stage';
import { useCinematic, useSectionProgress } from './useCinematic';
import { DEMO_FICTIVE, DEMO_UT, DELIVERABLES, STORY_PHASES, TRACKER_DONE, TRACKER_UPDATING, type UtPiece } from './demo-ultratech';
// Arrière-plan 3D historique de la scène épinglée (client seulement, différé).
import { CinematicGate } from './cinematics/CinematicGate';
import { CINEMATIC_SCENES } from './cinematics/scenes';

/**
 * Séquence cinématique principale de l'accueil (V3) — la scène historique des
 * documents qui convergent (production jusqu'au 02/12/2026), reprise sur le
 * dossier fictif V2 (DEMO_UT, décembre 2026) et racontée en six temps
 * (STORY_PHASES) :
 *   dispersés → traitement → organisation → analyse → dossier actualisé → résultats.
 *
 * Ordinateur + mouvement autorisé : scène épinglée (sticky) sur 220 vh, pilotée
 * par le défilement natif (jamais de défilement captif), arrière-plan 3D
 * StoryConvergenceScene chargé à l'approche via CinematicGate (rien sans WebGL2,
 * en économie de données ou en motion réduite ; rendu suspendu hors écran).
 * Ailleurs (mobile, tablette, motion réduite) : composition statique compacte,
 * même contenu ; le regroupement suit le défilement (useSectionProgress), état
 * final immédiat en motion réduite.
 */

/** Bornes des six temps sur la progression 0 → 1 de la scène épinglée. */
const B = [0, 0.08, 0.26, 0.43, 0.6, 0.77, 1] as const;
const PIECES = DEMO_UT.pieces;
/** Pièce arrivée après la première analyse : elle déclenche l'actualisation. */
const LATE = DEMO_UT.newPieceIndex;

// Positions en px, relatives au centre de la scène.
const SCATTER = [
  { x: -440, y: -170, r: -12 },
  { x: -150, y: -235, r: 7 },
  { x: 175, y: -195, r: -6 },
  { x: 440, y: -110, r: 9 },
  { x: -390, y: 165, r: 6 },
  { x: 640, y: 40, r: -10 },
];
const CLUSTER = [
  { x: -66, y: -44, r: -3 },
  { x: 24, y: -64, r: 2 },
  { x: -22, y: -6, r: -1 },
  { x: 68, y: -24, r: 3 },
  { x: -4, y: 32, r: -2 },
  { x: 0, y: 0, r: 0 },
];
// Rangement : colonne gauche du panneau « Pièces du dossier ».
const slot = (i: number) => ({ x: -185, y: -112 + i * 46, r: 0 });
/**
 * Resserre les abscisses dispersées pour que les cartes restent lisibles à
 * l'écran (1024 px : ×0,45 ; ≥ 1840 px : ×1). Lu au montage.
 * ponytail: pas de recalcul au redimensionnement ; à ajouter si besoin.
 */
const scatterFit = () => (typeof window === 'undefined' ? 1 : Math.min(1, Math.max(0.4, (window.innerWidth / 2 - 180) / 740)));

export function StoryScene() {
  const cinematic = useCinematic();
  return (
    <section aria-label="Du dossier dispersé aux résultats" className="cd-cinema cd-grain text-cream-50">
      <div aria-hidden="true" className="h-20 bg-gradient-to-b from-cream-50 to-transparent" />
      {cinematic ? <PinnedScene /> : <StaticScene />}
      <div aria-hidden="true" className="h-20 bg-gradient-to-t from-white to-transparent" />
    </section>
  );
}

/* ─── Ordinateur : scène épinglée ──────────────────────────────────────── */

function PinnedScene() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: p } = useScroll({ target: wrapRef, offset: ['start start', 'end end'], layoutEffect: false });

  const layerFade = useTransform(p, [0.75, 0.98], [1, 0.4]);
  const hint = useTransform(p, [0, 0.06], [1, 0]);
  const reading = useTransform(p, [B[1], B[1] + 0.03, B[2] - 0.02, B[2] + 0.02], [0, 1, 1, 0]);
  const readingFill = useTransform(p, [B[1], B[2]], [0, 1]);
  const panelOpacity = useTransform(p, [B[2] - 0.03, B[2] + 0.05], [0, 1]);
  const panelScale = useTransform(p, [B[2] - 0.03, B[2] + 0.08], [0.94, 1]);
  const deadlines = useTransform(p, [B[3], B[3] + 0.05], [0, 1]);
  const deadlinesY = useTransform(p, [B[3], B[3] + 0.05], [10, 0]);
  const updating = useTransform(p, [B[4], B[4] + 0.03, B[5] - 0.01, B[5] + 0.02], [0, 1, 1, 0]);
  const done = useTransform(p, [B[5], B[5] + 0.03], [0, 1]);
  const results = useTransform(p, [B[5] - 0.02, B[5] + 0.02], [0, 1]);
  const [fit] = useState(scatterFit);

  return (
    <div ref={wrapRef} className="relative h-[220vh]">
      <div className="sticky top-0 flex h-screen flex-col items-center justify-center overflow-hidden">
        {CINEMATIC_SCENES.story.enabled && (
          <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ opacity: layerFade }}>
            <CinematicGate load={CINEMATIC_SCENES.story.load} progress={p} nearMargin="80%" farMargin="200%" />
          </motion.div>
        )}

        <PhaseRail p={p} />

        <div className="relative mt-[6vh] h-[520px] w-full max-w-[1100px] xl:scale-[1.06]">
          {/* Panneau du dossier : apparaît à l'organisation, se remplit ensuite. */}
          <motion.div
            style={{ opacity: panelOpacity, scale: panelScale }}
            className="cd-stage absolute left-1/2 top-1/2 h-[380px] w-[740px] -translate-x-1/2 -translate-y-1/2 rounded-[1.25rem]"
          >
            <div className="flex items-center justify-between px-5 pt-4">
              <span className="font-mono text-[0.66rem] uppercase tracking-[0.18em] text-silver-200/80">Pièces du dossier</span>
              <DemoBadge />
            </div>
            <div className="absolute left-[370px] right-5 top-14">
              <motion.div style={{ opacity: deadlines, y: deadlinesY }}>
                <p className="font-mono text-[0.62rem] uppercase tracking-[0.16em] text-silver-400">Échéances</p>
                <ul className="mt-1.5 space-y-1.5">
                  {DEMO_UT.deadlines.map((d) => (
                    <li key={d.iso} className="rounded-lg border border-cream-50/10 bg-cream-50/5 px-3 py-1.5">
                      <span className="font-display text-[0.95rem] font-semibold text-gold-400">{d.date}</span>
                      <span className="ml-2 text-[0.7rem] text-silver-200/80">{d.origin}, à vérifier</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
              <motion.div style={{ opacity: results }}>
                <p className="mt-4 font-mono text-[0.62rem] uppercase tracking-[0.16em] text-silver-400">Vos résultats · 6 documents</p>
                <ul className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {DELIVERABLES.map((d, j) => (
                    <Deliverable key={d.key} p={p} j={j} label={d.label} />
                  ))}
                </ul>
                <p className="mt-2 text-[0.66rem] text-silver-400">Générés par intelligence artificielle : à vérifier.</p>
              </motion.div>
            </div>
            <div className="absolute inset-x-5 bottom-3.5 flex items-center justify-between gap-4 text-[0.68rem]">
              <span className="text-silver-400">{DEMO_FICTIVE}</span>
              <span className="relative h-4 min-w-[22rem] text-right">
                <motion.span style={{ opacity: updating }} className="absolute inset-0 text-silver-200">
                  {TRACKER_UPDATING}
                </motion.span>
                <motion.span style={{ opacity: done }} className="absolute inset-0 font-semibold text-gold-400">
                  {TRACKER_DONE}
                </motion.span>
              </span>
            </div>
          </motion.div>

          {/* Traitement : une ligne de lecture sous les pièces regroupées. */}
          <motion.div
            aria-hidden="true"
            style={{ opacity: reading }}
            className="absolute left-1/2 top-1/2 mt-[92px] h-1 w-[260px] -translate-x-1/2 overflow-hidden rounded-full bg-cream-50/10"
          >
            <motion.span style={{ scaleX: readingFill }} className="block h-full origin-left rounded-full bg-gold-500" />
          </motion.div>

          <ul className="contents" aria-label="Six pièces fictives, réunies dans un dossier">
            {PIECES.map((piece, i) => (
              <StoryCard key={piece.name} p={p} i={i} piece={piece} fit={fit} />
            ))}
          </ul>
        </div>

        <motion.p
          style={{ opacity: hint }}
          className="pointer-events-none absolute bottom-8 font-mono text-[0.62rem] uppercase tracking-[0.2em] text-silver-400"
          aria-hidden="true"
        >
          Faites défiler
        </motion.p>
      </div>
    </div>
  );
}

/** Les six temps, allumés au fil de la progression (un trait doré les suit). */
function PhaseRail({ p }: { p: MotionValue<number> }) {
  const fill = useTransform(p, [0, B[5] + 0.04], [0, 1]);
  return (
    <div className="absolute inset-x-0 top-[max(9vh,5rem)] mx-auto w-full max-w-5xl px-6">
      <ol className="grid grid-cols-6 gap-3 text-center">
        {STORY_PHASES.map((label, i) => (
          <PhaseItem key={label} p={p} i={i} label={label} />
        ))}
      </ol>
      <div aria-hidden="true" className="mt-4 h-px bg-cream-50/10">
        <motion.span style={{ scaleX: fill }} className="block h-full origin-left bg-gold-500" />
      </div>
    </div>
  );
}

function PhaseItem({ p, i, label }: { p: MotionValue<number>; i: number; label: string }) {
  const opacity = useTransform(p, [B[i] - 0.03, B[i]], [i === 0 ? 1 : 0.35, 1]);
  return (
    <motion.li style={{ opacity }} className="list-none">
      <span className="block font-mono text-[0.62rem] tracking-[0.14em] text-gold-400">{String(i + 1).padStart(2, '0')}</span>
      <span className="mt-1 block font-display text-[1.05rem] font-semibold leading-tight text-cream-50">{label}</span>
    </motion.li>
  );
}

function StoryCard({ p, i, piece, fit }: { p: MotionValue<number>; i: number; piece: UtPiece; fit: number }) {
  const s = { ...SCATTER[i], x: SCATTER[i].x * fit };
  const c = CLUSTER[i];
  const g = slot(i);
  const d = i * 0.006;
  const late = i === LATE;
  // Pièces initiales : dérive → regroupement (traitement) → rangement (organisation).
  // Pièce tardive : entre à l'actualisation et prend directement sa place.
  const keys = late ? [0, B[4], B[4] + 0.12] : [0, B[1] + d, B[1] + 0.12 + d, B[2] + d, B[2] + 0.12 + d];
  const xs = late ? [s.x, s.x, g.x] : [s.x * 1.08, s.x, c.x, c.x, g.x];
  const ys = late ? [s.y, s.y, g.y] : [s.y * 1.08, s.y, c.y, c.y, g.y];
  const rs = late ? [s.r, s.r, 0] : [s.r, s.r, c.r, c.r, g.r];
  const x = useTransform(p, keys, xs);
  const y = useTransform(p, keys, ys);
  const rotate = useTransform(p, keys, rs);
  const scale = useTransform(p, late ? [0, 1] : [0, B[1], B[1] + 0.12, B[2] + 0.12], late ? [0.94, 0.94] : [1, 1, 0.86, 0.94]);
  const opacity = useTransform(p, late ? [B[4] - 0.01, B[4] + 0.03] : [0, 1], late ? [0, 1] : [1, 1]);
  return (
    <motion.li
      style={{ x, y, rotate, scale, opacity }}
      className="absolute left-1/2 top-1/2 -ml-[135px] -mt-[22px] w-[270px] list-none will-change-transform"
    >
      <Paper piece={piece} />
    </motion.li>
  );
}

function Deliverable({ p, j, label }: { p: MotionValue<number>; j: number; label: string }) {
  const opacity = useTransform(p, [B[5] + j * 0.015, B[5] + 0.04 + j * 0.015], [0, 1]);
  return (
    <motion.li style={{ opacity }} className="truncate rounded-md bg-cream-50 px-2.5 py-1.5 text-[0.72rem] font-medium text-navy-900">
      {label}
    </motion.li>
  );
}

/* ─── Mobile / tablette / motion réduite : composition statique compacte ── */

const STATIC_OFFSETS = [
  { x: -44, y: -18, r: -7 },
  { x: 38, y: 12, r: 6 },
  { x: -30, y: 20, r: 5 },
  { x: 46, y: -14, r: -6 },
  { x: -52, y: 10, r: 4 },
  { x: 34, y: -20, r: -5 },
];

function StaticScene() {
  const ref = useRef<HTMLDivElement>(null);
  const { p } = useSectionProgress(ref, ['start 90%', 'start 35%']);
  return (
    <div ref={ref} className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <ol className="flex flex-wrap gap-x-2 gap-y-1.5 font-mono text-[0.68rem] uppercase tracking-[0.14em] text-silver-200">
        {STORY_PHASES.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && (
              <span aria-hidden="true" className="text-gold-400">
                →
              </span>
            )}
            {label}
          </li>
        ))}
      </ol>
      <div className="cd-stage mt-6 overflow-hidden rounded-[1.25rem] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[0.66rem] uppercase tracking-[0.18em] text-silver-200/80">Pièces du dossier</span>
          <DemoBadge />
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Six pièces fictives, réunies dans un dossier">
          {PIECES.map((piece, i) => (
            <StaticCard key={piece.name} p={p} i={i} piece={piece} />
          ))}
        </ul>
        <p className="mt-4 flex flex-wrap justify-between gap-2 text-[0.72rem]">
          <span className="font-semibold text-gold-400">{TRACKER_DONE}</span>
          <span className="text-silver-400">{DEMO_FICTIVE}</span>
        </p>
      </div>
    </div>
  );
}

function StaticCard({ p, i, piece }: { p: MotionValue<number>; i: number; piece: UtPiece }) {
  const o = STATIC_OFFSETS[i];
  const x = useTransform(p, [0, 1], [o.x, 0]);
  const y = useTransform(p, [0, 1], [o.y, 0]);
  const rotate = useTransform(p, [0, 1], [o.r, 0]);
  return (
    <motion.li style={{ x, y, rotate }}>
      <Paper piece={piece} />
    </motion.li>
  );
}

function Paper({ piece }: { piece: UtPiece }) {
  return (
    <div className="cd-paper flex items-center gap-2.5 rounded-lg px-3 py-2">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-navy-900/6 text-navy-900">
        <DocumentGlyph type={piece.type} width={16} height={16} />
      </span>
      <span className="min-w-0 flex-1 truncate text-[0.78rem] font-medium text-navy-900">{piece.name}</span>
    </div>
  );
}
