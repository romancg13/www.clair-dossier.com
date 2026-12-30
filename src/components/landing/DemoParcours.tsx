import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { STEP_MESSAGES, STEP_NEXT_ACTIONS } from '../../../packages/core/src/dossiers';
import { CheckIcon } from '../icons';
import { DeliverablesGrid, type DeliverableFile } from '../dossier/DeliverablesGrid';
import { DocumentGlyph } from './DocumentGlyph';
import { DEMO_ANCHOR } from './HeroCinematic';
import {
  DEMO_FICTIVE,
  DEMO_LABEL,
  DEMO_UT,
  DELIVERABLES,
  DOSSIER_TABS,
  JOURNEY,
  TRACKER_UPDATING,
  readingHeadline,
} from './demo-ultratech';

/**
 * Démonstration du parcours — cinq temps, un dossier fictif. Onglets ARIA
 * (flèches, Début, Fin) ; aucun défilement captif, aucune animation pilotée
 * par le scroll. Les écrans reprennent les libellés réels de la page dossier.
 * Le temps 5 monte le VRAI composant DeliverablesGrid, rendu inerte (aucun
 * fichier derrière les boutons d'une démonstration).
 * La condition d'analyse n'est pas répétée ici (hero + FAQ) ; la mention IA
 * reste sous l'étape 5, là où des documents générés sont montrés.
 */

export function DemoParcours() {
  const [active, setActive] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const last = JOURNEY.length - 1;
    const next =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <section id={DEMO_ANCHOR} aria-labelledby="demo-titre" className="scroll-mt-24 border-y hairline bg-white">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <div className="max-w-2xl">
          <h2 id="demo-titre" className="font-display text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.015em] text-navy-900">
            Vous déposez. ClairDossier organise et analyse. Vous retrouvez vos résultats.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Si votre organisation actuelle vous fait gagner du temps, gardez-la. Si elle vous en fait perdre,
            découvrez ClairDossier. L’analyse montrée ici se fait dans une installation sur vos serveurs. Choisissez une étape.
          </p>
          <p className="mt-3 text-[0.9rem] leading-relaxed text-slate-500">
            Pour les entreprises et indépendants,{' '}
            <Link to="/artisans-btp/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">artisans</Link> et
            commerçants, professions libérales,{' '}
            <Link to="/cabinets-avocats/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">cabinets d’avocats</Link> et{' '}
            <Link to="/experts-comptables/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">experts-comptables</Link>.
          </p>
          <p className="mt-2 text-[0.9rem] leading-relaxed text-slate-500">
            Dans chaque dossier :{' '}
            <Link to="/fonctionnalites/depot-de-pieces/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">dépôt de pièces</Link>,{' '}
            <Link to="/fonctionnalites/calendrier-relances/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">suivi des échéances</Link>,{' '}
            <Link to="/fonctionnalites/recapitulatif-transmission/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">récapitulatif</Link> et{' '}
            <Link to="/fonctionnalites/transmission-validee/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">transmission</Link>.
          </p>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[0.75fr_1.25fr] lg:gap-12">
          <div role="tablist" aria-label="Étapes du parcours" aria-orientation="vertical" className="flex min-w-0 flex-col gap-2">
            {JOURNEY.map((step, i) => {
              const selected = i === active;
              return (
                <button
                  key={step.id}
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  id={`parcours-${step.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="parcours-ecran"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(i)}
                  onKeyDown={(e) => onKey(e, i)}
                  className={`flex gap-4 rounded-xl border px-4 py-3.5 text-left transition-colors ${
                    selected ? 'border-navy-900 bg-navy-900 text-cream-50' : 'hairline bg-cream-50/60 text-navy-900 hover:border-navy-900/30'
                  }`}
                >
                  <span
                    className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full font-mono text-[0.75rem] font-semibold ${
                      selected ? 'bg-gold-500 text-navy-900' : 'bg-white text-navy-900 ring-1 ring-navy-900/10'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span>
                    <span className="block text-[0.95rem] font-semibold">{step.title}</span>
                    <span className={`mt-1 text-[0.83rem] leading-relaxed ${selected ? 'block text-silver-200' : 'hidden text-slate-500 lg:block'}`}>
                      {step.body}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div id="parcours-ecran" role="tabpanel" aria-labelledby={`parcours-${JOURNEY[active].id}`} tabIndex={0} className="min-w-0">
            <DossierWindow step={active} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** Écran du dossier fictif : en-tête, onglets réels, contenu de l'étape. */
function DossierWindow({ step }: { step: number }) {
  const pieces = step >= 3 ? DEMO_UT.pieces : DEMO_UT.pieces.slice(0, DEMO_UT.newPieceIndex);
  const tabLabels = DOSSIER_TABS.map((t) =>
    t === 'Pièces' ? `Pièces (${pieces.length})` : t === 'Échéances' && step >= 2 ? `Échéances (${DEMO_UT.deadlines.length})` : t,
  );
  const current = [1, 0, 2, 0, 3][step];

  return (
    <div className="overflow-hidden rounded-2xl border hairline bg-cream-50/70 shadow-card">
      <div className="border-b hairline bg-white px-5 pt-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border hairline-gold bg-gold-500/12 px-2.5 py-0.5 font-mono text-[0.7rem] uppercase tracking-[0.16em] text-gold-700">
            <span className="h-1 w-1 rounded-full bg-gold-500" aria-hidden="true" />
            {DEMO_LABEL}
          </span>
          <span className="font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">{DEMO_FICTIVE}</span>
        </div>
        <p className="mt-3 font-display text-xl font-semibold text-navy-900 sm:text-2xl">{DEMO_UT.title}</p>
        <div aria-hidden="true" className="-mx-1 mt-3 flex flex-wrap gap-x-1 gap-y-1">
          {tabLabels.map((label, i) => (
            <span
              key={label}
              className={`shrink-0 border-b-2 px-2.5 pb-2.5 pt-1 text-[0.78rem] font-medium ${
                i === current ? 'border-gold-500 text-navy-900' : 'border-transparent text-slate-500'
              }`}
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      <div className="min-h-[22rem] p-5 sm:p-6">
        {step === 0 && <PiecesStep pieces={pieces} />}
        {step === 1 && <TrackerStep headline={readingHeadline(3, pieces.length)} ratio={3 / pieces.length} message={STEP_MESSAGES[2]} next={STEP_NEXT_ACTIONS[2]} />}
        {step === 2 && <AnalysisStep />}
        {step === 3 && (
          <TrackerStep
            headline={readingHeadline(DEMO_UT.pieces.length - 1, DEMO_UT.pieces.length)}
            ratio={(DEMO_UT.pieces.length - 1) / DEMO_UT.pieces.length}
            note={TRACKER_UPDATING}
            message={STEP_MESSAGES[3]}
            extra={`Nouvelle pièce déposée : ${DEMO_UT.pieces[DEMO_UT.newPieceIndex].name}`}
          />
        )}
        {step === 4 && <ResultsStep />}
      </div>
    </div>
  );
}

function PiecesStep({ pieces }: { pieces: ReadonlyArray<(typeof DEMO_UT.pieces)[number]> }) {
  return (
    <>
      <ul className="divide-y divide-navy-900/8 rounded-xl border hairline bg-white">
        {pieces.map((p) => (
          <li key={p.name} className="flex items-center gap-3 px-4 py-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-navy-900/6 text-navy-900">
              <DocumentGlyph type={p.type} width={16} height={16} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[0.85rem] font-medium text-navy-900">{p.name}</span>
              <span className="block text-[0.72rem] text-slate-500">{p.meta}</span>
            </span>
          </li>
        ))}
      </ul>
      <Message>{STEP_MESSAGES[1]}</Message>
    </>
  );
}

function TrackerStep({
  headline,
  ratio,
  message,
  next,
  note,
  extra,
}: {
  headline: string;
  ratio: number;
  message: string;
  next?: string;
  note?: string;
  extra?: string;
}) {
  return (
    <>
      {/* Reprend la présentation de DossierTracker : une ligne d'état, une barre fine, la progression réelle. */}
      <div className="rounded-2xl border hairline bg-white px-5 py-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="flex items-center gap-2.5 text-[0.95rem] font-semibold text-navy-900">
            <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gold-500">
              <span className="h-1.5 w-1.5 rounded-full bg-navy-900" />
            </span>
            {headline}
          </p>
          {note && <p className="text-xs text-slate-600">{note}</p>}
        </div>
        <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-cream-100">
          <span className="block h-full rounded-full bg-navy-900" style={{ width: `${Math.round(ratio * 100)}%` }} />
        </div>
      </div>
      {extra && <p className="mt-4 text-[0.83rem] font-medium text-navy-900">{extra}</p>}
      <Message>{message}</Message>
      {next && (
        <div className="mt-4 rounded-lg bg-cream-100 px-4 py-3">
          <p className="font-mono text-[0.7rem] uppercase tracking-[0.16em] text-gold-700">Ce que vous devez faire maintenant</p>
          <p className="mt-1 text-[0.83rem] leading-relaxed text-navy-900">{next}</p>
        </div>
      )}
    </>
  );
}

function AnalysisStep() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500">Échéances</p>
        <ul className="mt-2 space-y-2">
          {DEMO_UT.deadlines.map((d) => (
            <li key={d.iso} className="rounded-xl border hairline bg-white px-4 py-3">
              <p className="font-display text-lg font-semibold text-gold-700">{d.date}</p>
              <p className="text-[0.83rem] font-medium text-navy-900">{d.title}</p>
              <p className="mt-1.5 inline-block rounded bg-cream-100 px-1.5 py-0.5 text-[0.68rem] font-semibold text-slate-600">{d.origin}</p>
              <p className="mt-1 text-[0.7rem] text-slate-500">Source : {d.source}</p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500">Chronologie</p>
        <ol className="mt-2 space-y-2">
          {DEMO_UT.events.map((e) => (
            <li key={e.date} className="rounded-xl border hairline bg-white px-4 py-3">
              <p className="text-[0.72rem] font-semibold text-slate-500">{e.date}</p>
              <p className="text-[0.83rem] font-medium text-navy-900">{e.label}</p>
              <p className="mt-1 text-[0.7rem] text-slate-500">Source : {e.source}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

const noop = () => undefined;
const DEMO_FILES: DeliverableFile[] = DELIVERABLES.flatMap((d) =>
  d.formats.map((f) => ({ key: d.key, name: `${d.slug}-r${DEMO_UT.revision}.${f}`, open: noop, download: noop })),
);

function ResultsStep() {
  return (
    <>
      {/* Composant réel de l'espace client, inerte : une démonstration n'a aucun fichier à ouvrir. */}
      <div inert>
        <DeliverablesGrid
          files={DEMO_FILES}
          caption={`Révision ${DEMO_UT.revision} · ${DEMO_FICTIVE.toLowerCase()}`}
          emptyLabel=""
          onDownloadAll={noop}
          actions={
            <span className="inline-flex items-center rounded-full border border-gold-500/60 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900">
              ClairDossier IA
            </span>
          }
        />
      </div>
      <Message>
        PDF, Word, Excel, CSV ou calendrier ICS selon l’usage. Aperçu non cliquable. Documents générés par
        intelligence artificielle, sans relecture humaine : à vérifier. Ni conseil ni acte juridique.
      </Message>
    </>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p className="mt-4 flex gap-2 text-[0.83rem] leading-relaxed text-slate-600">
      <CheckIcon width={14} height={14} strokeWidth={2.5} className="mt-1 shrink-0 text-gold-700" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
