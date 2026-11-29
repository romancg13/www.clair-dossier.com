import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Stagger, StaggerItem } from '../primitives/Reveal';
import { DEMO } from './demo-dossier';
import { DocumentGlyph } from './DocumentGlyph';
import { DemoBadge } from './Stage';

/**
 * « Comment ça marche » — une seule section, trois temps (accueil, 2026-11-29) :
 * vous déposez, ClairDossier travaille, vous retrouvez vos résultats.
 *
 * Remplace sur l'accueil les quatre chapitres « trois gestes » (StoryScene,
 * ChapterStructure, ChapterDeadlines, ChapterOverview), dont le détail vit
 * sur /fonctionnalites et ses fiches. Les six documents portent les noms
 * exacts du catalogue (supabase/functions/_shared/analysis-model.ts,
 * vérifié par tests/pages-publiques.test.ts). L'analyse automatique n'est
 * jamais présentée sans sa condition : accord du client, service ouvert.
 */

/** Ancre visée par le lien secondaire du hero. */
export const STORY_ANCHOR = 'comment-ca-fonctionne';

export const SIX_DOCUMENTS = [
  { nom: 'Résumé IA', quoi: 'L’essentiel du dossier, avec la source de chaque fait.' },
  { nom: 'Tableau de bord', quoi: 'Où en est le dossier, en un coup d’œil.' },
  { nom: 'Chronologie', quoi: 'Les événements, dans l’ordre, avec leur date.' },
  { nom: 'Dates modifiables', quoi: 'Vous corrigez une date : c’est la vôtre qui compte.' },
  { nom: 'Échéances et calendrier', quoi: 'Les dates à ne pas manquer, à ajouter à votre agenda.' },
  { nom: 'Relances e-mails', quoi: 'Des brouillons prêts à relire. Rien n’est envoyé sans vous.' },
] as const;

/** Libellés d'état du produit, montrés tels qu'ils s'affichent dans l'espace client. */
const ETATS = ['ClairDossier analyse vos documents.', 'Vos résultats sont prêts.'] as const;

export function TroisTemps() {
  return (
    <section
      id={STORY_ANCHOR}
      tabIndex={-1}
      aria-labelledby="trois-temps-titre"
      className="scroll-mt-16 outline-none"
    >
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-12">
        <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-400">Comment ça marche</p>
        <h2
          id="trois-temps-titre"
          className="mt-4 max-w-3xl font-display text-[clamp(2.1rem,4.4vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.015em] text-cream-50"
        >
          Vous déposez. ClairDossier travaille.
        </h2>

        <Stagger inView className="mt-10 grid gap-4 lg:grid-cols-3">
          <Temps numero="01" titre="Déposez vos documents" texte="Devis, factures, courriers, photos : tout va dans votre espace privé.">
            <div className="flex justify-end">
              <DemoBadge />
            </div>
            <ul className="mt-3 space-y-2" aria-label="Exemples de documents déposés">
              {DEMO.pieces.slice(0, 3).map((piece) => (
                <li key={piece.name} className="cd-paper flex items-center gap-2.5 rounded-lg px-3 py-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-navy-900/6 text-navy-900">
                    <DocumentGlyph type={piece.type} width={16} height={16} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.8rem] font-medium text-navy-900">{piece.name}</span>
                </li>
              ))}
            </ul>
          </Temps>

          <Temps
            numero="02"
            titre="ClairDossier travaille"
            texte="Vos documents sont lus, rangés, et leurs dates relevées. Vous pouvez fermer la page."
          >
            <p className="font-mono text-[0.62rem] uppercase tracking-[0.16em] text-silver-400">
              Ce que vous voyez à l’écran
            </p>
            <ul className="mt-3 divide-y cd-hairline">
              {ETATS.map((etat, i) => (
                <li key={etat} className="flex items-center gap-3 py-2.5 text-[0.86rem] text-cream-50">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${i === 0 ? 'bg-cream-50/40' : 'bg-gold-500'}`}
                  />
                  {etat}
                </li>
              ))}
            </ul>
          </Temps>

          <Temps numero="03" titre="Retrouvez vos résultats" texte="Six documents vous attendent dans votre dossier.">
            <ul className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2" aria-label="Les six documents">
              {SIX_DOCUMENTS.map((doc) => (
                <li key={doc.nom} className="flex items-center gap-2.5 text-[0.86rem] font-medium text-cream-50">
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" />
                  {doc.nom}
                </li>
              ))}
            </ul>
          </Temps>
        </Stagger>

        {/* Second niveau : présent dans le HTML pré-rendu, replié à l'écran. */}
        <details className="group mt-4 rounded-xl border cd-hairline">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium text-cream-50 transition-colors hover:text-gold-400 [&::-webkit-details-marker]:hidden">
            À quoi sert chaque document ?
            <span
              aria-hidden="true"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full border cd-hairline-strong transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
            >
              <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6">
                <line x1="6" y1="1" x2="6" y2="11" />
                <line x1="1" y1="6" x2="11" y2="6" />
              </svg>
            </span>
          </summary>
          <dl className="grid gap-x-10 gap-y-4 px-4 pb-5 pt-1 text-sm leading-relaxed sm:grid-cols-2 lg:grid-cols-3">
            {SIX_DOCUMENTS.map((doc) => (
              <div key={doc.nom}>
                <dt className="font-medium text-cream-50">{doc.nom}</dt>
                <dd className="mt-0.5 text-silver-200/78">{doc.quoi}</dd>
              </div>
            ))}
          </dl>
        </details>

        <p className="mt-6 max-w-3xl text-sm leading-relaxed text-silver-400">
          L’analyse automatique se fait avec votre accord, là où le service est ouvert.{' '}
          <Link
            to="/etat-du-produit"
            className="border-b cd-hairline-strong text-silver-200 transition-colors hover:text-gold-400"
          >
            État du produit
          </Link>
          {' · '}
          <Link
            to="/fonctionnalites"
            className="border-b cd-hairline-strong text-silver-200 transition-colors hover:text-gold-400"
          >
            Toutes les fonctionnalités
          </Link>
        </p>
      </div>
    </section>
  );
}

function Temps({
  numero,
  titre,
  texte,
  children,
}: {
  numero: string;
  titre: string;
  texte: string;
  children: ReactNode;
}) {
  return (
    <StaggerItem className="h-full">
      <div className="cd-stage flex h-full flex-col rounded-[1.25rem] p-5 sm:p-6">
        <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-silver-400">{numero}</p>
        <h3 className="mt-3 font-display text-2xl font-semibold leading-tight text-cream-50 sm:text-[1.7rem]">
          {titre}
        </h3>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-silver-200/78">{texte}</p>
        <div className="mt-6 flex-1">{children}</div>
      </div>
    </StaggerItem>
  );
}
