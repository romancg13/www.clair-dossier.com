import type { ReactNode } from 'react';
import { TIMELINE_STEPS } from '../../../packages/core/src/dossiers';
import { CheckIcon, CrossIcon } from '../icons';
import { TUNNEL_STEPS } from './demo-dossier';
import { DEMO_FICTIVE, DEMO_LABEL, DEMO_UT, DOSSIER_TABS } from './demo-ultratech';

/**
 * Accueil « Ultra-Tech » — automatisation, ClairDossier IA, suivi des dossiers.
 * Uniquement des capacités réelles (docs/homepage/SUIVI_ULTRATECH.md, preuves
 * par affirmation) ; l'analyse et l'assistant sont présentés comme pilotes.
 * Aucun effet d'apparition : tout est lisible dans le HTML pré-rendu.
 */

const AUTOMATIQUE = [
  'Lecture des pièces déposées',
  'Extraction des faits, des dates et des parties',
  'Classement des dates : mentionnées, calculées, à confirmer',
  'Consolidation dans un seul dossier, chaque élément relié à sa source',
  'Actualisation à chaque nouvelle pièce',
  'Préparation des échéances et d’un calendrier ICS à importer',
  'Génération des six documents',
];

const SOUS_ACCORD = [
  { title: 'Envois à des tiers', body: 'Les relances sont des brouillons. Vous les relisez et les envoyez vous-même.' },
  { title: 'Validations juridiques', body: 'Les dates incertaines restent « à confirmer » tant que vous, ou un professionnel, ne les avez pas vérifiées.' },
  { title: 'Paiements', body: 'ClairDossier n’en déclenche aucun.' },
  { title: 'Engagements', body: 'Aucune signature, aucun accord donné à votre place.' },
];

const PILOTE =
  'Ouverture progressive : l’analyse n’est pas encore disponible sur tous les comptes. Elle suppose votre acceptation expresse, désactivable à tout moment dans « Mon compte », et un abonnement actif. Sans acceptation, aucune pièce n’est lue.';

export function AutomationChapter() {
  return (
    <section id="automatisation" aria-labelledby="automatisation-titre" className="bg-cream-50">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <Heading
          id="automatisation-titre"
          eyebrow="Automatisation"
          title="Le travail répétitif est fait. Les décisions restent les vôtres."
          lead="Sur un compte où l’analyse est activée, ClairDossier enchaîne sans clic les tâches qui prennent du temps. Tout ce qui vous engage attend votre accord."
        />

        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border hairline bg-white p-6 shadow-card sm:p-8">
            <h3 className="font-display text-2xl font-semibold text-navy-900">Fait automatiquement</h3>
            <ul className="mt-5 space-y-3">
              {AUTOMATIQUE.map((item) => (
                <li key={item} className="flex gap-3 text-[0.95rem] leading-snug text-navy-900">
                  <CheckIcon width={16} height={16} strokeWidth={2.5} className="mt-0.5 shrink-0 text-gold-700" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-navy-900/15 bg-navy-900 p-6 text-cream-50 sm:p-8">
            <h3 className="font-display text-2xl font-semibold">Soumis à votre accord</h3>
            <dl className="mt-5 space-y-4">
              {SOUS_ACCORD.map((item) => (
                <div key={item.title}>
                  <dt className="text-[0.95rem] font-semibold text-gold-400">{item.title}</dt>
                  <dd className="mt-0.5 text-[0.9rem] leading-relaxed text-silver-200">{item.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <p className="mt-6 max-w-3xl text-[0.83rem] leading-relaxed text-slate-600">{PILOTE}</p>
      </div>
    </section>
  );
}

const CAPACITES = [
  'Résumer le dossier',
  'Lister les prochaines démarches',
  'Retrouver une échéance, une partie, une pièce',
  'Comparer des éléments du dossier',
  'Préparer une relance, en brouillon',
  'Retrouver vos six documents',
  'Proposer un rappel, créé après votre confirmation',
];

export function AssistantChapter() {
  return (
    <section id="assistant" aria-labelledby="assistant-titre" className="bg-navy-900 text-cream-50">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:px-12 lg:py-28">
        <div>
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-400">ClairDossier IA</p>
          <h2 id="assistant-titre" className="mt-3 font-display text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.015em]">
            Une question sur votre dossier ? La réponse cite ses sources.
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-silver-200">
            L’assistant interroge l’analyse de vos pièces : faits, dates, échéances, parties. Il prépare, vous décidez.
          </p>

          <div className="mt-10 grid gap-8 sm:grid-cols-2">
            <div>
              <h3 className="font-display text-xl font-semibold">Ce qu’il fait</h3>
              <ul className="mt-4 space-y-2.5">
                {CAPACITES.map((item) => (
                  <li key={item} className="flex gap-2.5 text-[0.9rem] leading-snug text-cream-50">
                    <CheckIcon width={15} height={15} strokeWidth={2.5} className="mt-0.5 shrink-0 text-gold-400" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-display text-xl font-semibold">Ce qu’il ne fait jamais</h3>
              <p className="mt-4 flex gap-2.5 text-[0.9rem] leading-relaxed text-silver-200">
                <CrossIcon width={15} height={15} strokeWidth={2.5} className="mt-1 shrink-0 text-gold-400" aria-hidden="true" />
                Envoyer, payer, supprimer, signer ou donner un accès à votre place.
              </p>
            </div>
          </div>

          <p className="mt-10 text-[0.8rem] leading-relaxed text-silver-400">
            En pilote : réservé aux comptes ouverts au pilote, ayant accepté l’analyse et disposant d’un abonnement
            actif. Réponses générées par
            intelligence artificielle, à vérifier ; elles ne constituent pas un conseil juridique.
          </p>
        </div>

        <figure className="self-start">
          <div className="rounded-2xl border border-cream-50/10 bg-navy-950/50 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-50/10 pb-3">
              <span className="text-sm font-semibold">ClairDossier IA</span>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.16em] text-silver-400">{DEMO_LABEL}</span>
            </div>
            <ul className="mt-4 space-y-3">
              {DEMO_UT.assistant.map((turn) => (
                <li key={turn.text} className={turn.from === 'vous' ? 'flex justify-end' : ''}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-[0.85rem] leading-relaxed ${
                      turn.from === 'vous' ? 'bg-gold-500 text-navy-900' : 'bg-cream-50/8 text-cream-50'
                    }`}
                  >
                    <span className="sr-only">{turn.from === 'vous' ? 'Vous : ' : 'ClairDossier IA : '}</span>
                    {turn.text}
                    {'source' in turn && <span className="mt-1.5 block text-[0.7rem] text-silver-400">Source : {turn.source}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <figcaption className="mt-3 text-center text-[0.75rem] text-silver-400">Échange illustratif. {DEMO_FICTIVE}.</figcaption>
        </figure>
      </div>
    </section>
  );
}

export function SuiviChapter() {
  const cards: Array<{ title: string; body: ReactNode }> = [
    {
      title: 'Création guidée',
      body: `${TUNNEL_STEPS.join(', ')} : cinq étapes, relues par vous avant validation.`,
    },
    {
      title: 'Un état, une barre',
      body: `Le suivi tient en une ligne, avec la prochaine action à mener. Le détail s’ouvre à la demande : ${TIMELINE_STEPS.join(' → ')}.`,
    },
    {
      title: 'Les onglets du dossier',
      body: `${DOSSIER_TABS.join(' · ')}. Chaque pièce reste téléchargeable.`,
    },
  ];
  return (
    <section id="suivi" aria-labelledby="suivi-titre" className="bg-white">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <Heading
          id="suivi-titre"
          eyebrow="Suivi des dossiers"
          title="Tous vos dossiers, suivis au même endroit."
          lead="Avec ou sans analyse automatique, chaque dossier a sa page : son état, ses pièces, ses échéances."
        />
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {cards.map((card) => (
            <div key={card.title} className="rounded-2xl border hairline bg-cream-50/60 p-6">
              <h3 className="font-display text-xl font-semibold text-navy-900">{card.title}</h3>
              <p className="mt-2 text-[0.9rem] leading-relaxed text-slate-600">{card.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Heading({ id, eyebrow, title, lead }: { id: string; eyebrow: string; title: string; lead: string }) {
  return (
    <div className="max-w-3xl">
      <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">{eyebrow}</p>
      <h2 id={id} className="mt-3 font-display text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.015em] text-navy-900">
        {title}
      </h2>
      <p className="mt-4 text-base leading-relaxed text-slate-600">{lead}</p>
    </div>
  );
}
