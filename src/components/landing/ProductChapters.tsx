import type { ReactNode } from 'react';
import { CheckIcon, CrossIcon } from '../icons';
import { TUNNEL_STEPS } from './demo-dossier';
import { DEMO_FICTIVE, DEMO_LABEL, DEMO_UT, DOSSIER_TABS } from './demo-ultratech';

/**
 * Accueil « Ultra-Tech » — automatisation, ClairDossier IA, suivi des dossiers.
 * Uniquement des capacités réelles (docs/homepage/SUIVI_ULTRATECH.md, preuves
 * par affirmation). La condition (installation avec moteur local) est dite en haut
 * (hero) et en entier dans la FAQ ; ici, elle figure dans le titre de la liste et
 * dans la mention propre à ClairDossier IA.
 * Aucun effet d'apparition : tout est lisible dans le HTML pré-rendu.
 */

const AUTOMATIQUE = [
  'Lecture des pièces et extraction des faits, dates et parties',
  'Organisation : chaque élément classé et relié à sa source',
  'Actualisation à chaque nouvelle pièce',
  'Préparation des échéances (calendrier ICS) et des six documents',
];

const SOUS_ACCORD = [
  { title: 'Relances', body: 'Ce sont des brouillons. Vous les relisez et les envoyez vous-même.' },
  { title: 'Envois à des tiers', body: 'Rien ne part sans votre validation.' },
  { title: 'Paiements', body: 'Aucun paiement n’est déclenché.' },
  { title: 'Décisions juridiques', body: 'Elles restent sous votre contrôle ou celui de votre professionnel. Rien n’est signé ni accepté à votre place.' },
];

export function AutomationChapter() {
  return (
    <section id="automatisation" aria-labelledby="automatisation-titre" className="bg-cream-50">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <Heading
          id="automatisation-titre"
          eyebrow="Automatisation"
          title="Le travail répétitif est automatisé."
          lead="Vous gardez la maîtrise de vos décisions."
        />

        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border hairline bg-white p-6 shadow-card sm:p-8">
            <h3 className="font-display text-2xl font-semibold text-navy-900">Automatisé, avec le moteur local</h3>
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
            <h3 className="font-display text-2xl font-semibold">Ce qui reste entre vos mains</h3>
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
      </div>
    </section>
  );
}

const CAPACITES = [
  'Comprendre votre dossier',
  'Retrouver une information',
  'Identifier les prochaines échéances',
  'Préparer une action, comme une relance en brouillon',
];

export function AssistantChapter() {
  return (
    <section id="assistant" aria-labelledby="assistant-titre" className="bg-navy-900 text-cream-50">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:px-12 lg:py-28">
        <div>
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-400">ClairDossier IA</p>
          <h2 id="assistant-titre" className="mt-3 font-display text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.015em]">
            Posez une question. La réponse cite ses sources.
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-silver-200">
            ClairDossier IA s’appuie sur l’analyse de vos pièces. Il prépare, vous décidez.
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
            Réservé à une installation sur les serveurs du client, avec moteur local. Réponses générées par intelligence
            artificielle, à vérifier, sans valeur de conseil juridique.
          </p>
        </div>

        <figure className="self-start">
          <div className="rounded-2xl border border-cream-50/10 bg-navy-950/50 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-50/10 pb-3">
              <span className="text-sm font-semibold">ClairDossier IA</span>
              <span className="font-mono text-[0.68rem] uppercase tracking-[0.16em] text-silver-400">{DEMO_LABEL}</span>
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
      body: `${TUNNEL_STEPS[0]}, ${TUNNEL_STEPS.slice(1).join(', ').toLowerCase()}. Vous relisez avant de valider.`,
    },
    {
      title: 'Un état, une barre',
      body: 'Une ligne d’état et la prochaine action à mener. Le détail s’ouvre à la demande.',
    },
    {
      title: 'Tout sur une page',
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
          lead="Avec ou sans analyse, chaque dossier a sa page : son état, ses pièces, ses échéances."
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
