import type { ReactNode } from 'react';
import { CONTACT_EMAIL, PHONE_DISPLAY, PHONE_HREF } from '../../data/contact';
import { ANALYSE_INDISPONIBLE, type AnalyseLocale } from '../../lib/analyse-locale';

type Props = {
  /** undefined = lecture en cours ; null = état non disponible. */
  analyse: AnalyseLocale | null | undefined;
  pending: boolean;
  error: string | null;
  onRegler: (active: boolean) => void;
  /** Contenu de « Droits d'accès » (gestion des équipes) ; à défaut, un texte vrai que la gestion soit installée ou non. */
  droitsAcces?: ReactNode;
  /** Contenu de « Assistance » (accès temporaires) ; à défaut, les moyens de contact. */
  assistance?: ReactNode;
};

const paragraphe = 'text-sm leading-relaxed text-slate-600';

/** « La confidentialité de vos données » dans Mon compte : information et réglages. Aucun accord n'y est demandé. */
export function ConfidentialiteDonnees({ analyse, pending, error, onRegler, droitsAcces, assistance }: Props) {
  return (
    <section aria-labelledby="confidentialite-titre" className="rounded-2xl border hairline bg-white p-5 shadow-card sm:p-7">
      <h2 id="confidentialite-titre" className="font-display text-2xl font-semibold text-navy-900">
        La confidentialité de vos données
      </h2>
      <div className="mt-3 divide-y divide-cream-200">
        <Rubrique id="confidentialite-stockage" titre="Stockage et analyse">
          <StockageAnalyse analyse={analyse} pending={pending} onRegler={onRegler} />
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </Rubrique>
        <Rubrique id="confidentialite-acces" titre="Droits d'accès">
          {droitsAcces ?? (
            <p className={paragraphe}>
              La gestion des accès n'a pas pu être lue. Vos dossiers restent rattachés à votre compte : aucun autre client n'y accède sans un
              droit donné par vous ou par un responsable que vous avez nommé. Si cette gestion n'est pas installée ici, les administrateurs de la
              plateforme peuvent consulter vos dossiers pour en assurer le suivi.
            </p>
          )}
        </Rubrique>
        <Rubrique id="confidentialite-assistance" titre="Assistance">
          {assistance ?? (
            <p className={paragraphe}>
              Pour toute question, appelez le{' '}
              <a href={PHONE_HREF} className="font-medium text-navy-900 underline underline-offset-2">
                {PHONE_DISPLAY}
              </a>{' '}
              ou écrivez à{' '}
              <a href={`mailto:${CONTACT_EMAIL}`} className="break-all font-medium text-navy-900 underline underline-offset-2">
                {CONTACT_EMAIL}
              </a>
              . Ne joignez aucune pièce de dossier à votre message.
            </p>
          )}
        </Rubrique>
      </div>
    </section>
  );
}

function Rubrique({ id, titre, children }: { id: string; titre: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3 py-5 last:pb-0">
      <h3 id={id} className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
        {titre}
      </h3>
      {children}
    </section>
  );
}

function StockageAnalyse({ analyse, pending, onRegler }: Pick<Props, 'analyse' | 'pending' | 'onRegler'>) {
  if (analyse === undefined) {
    return (
      <p role="status" className={paragraphe}>
        Lecture de l'état de votre installation…
      </p>
    );
  }
  if (analyse === null) {
    return (
      <>
        <Etat>État non disponible</Etat>
        <p className={paragraphe}>
          L'état de l'analyse n'a pas pu être lu. Vos dossiers et les résultats existants restent accessibles, et toutes les fonctions manuelles
          restent disponibles.
        </p>
      </>
    );
  }
  if (analyse.mode === 'heberge') {
    return (
      <>
        <Etat>Hébergement ClairDossier, sans analyse automatique</Etat>
        <p className={paragraphe}>
          Vos dossiers et les résultats existants restent accessibles. Aucune pièce n'est transmise à une IA externe.
        </p>
        <p className={paragraphe}>L'analyse automatique exige une installation sur les serveurs de votre entreprise.</p>
      </>
    );
  }

  const { reglage } = analyse;
  const enPause = reglage?.compteActive === false;
  const pret = analyse.etat === 'pret';
  return (
    <>
      <Etat>{!pret ? ANALYSE_INDISPONIBLE : enPause ? 'Analyse locale en pause' : 'Analyse locale prête'}</Etat>
      <p className={paragraphe}>
        ClairDossier est installé sur les serveurs de votre entreprise : vos pièces y sont conservées et analysées. Aucune pièce n'est transmise à
        une IA externe.
      </p>
      {pret ? (
        <p className={paragraphe}>
          {analyse.modele ? `Modèle : ${analyse.modele}. ` : ''}
          {analyse.lectureScans ? 'Lecture des documents scannés disponible.' : 'Lecture des documents scannés non disponible.'}
        </p>
      ) : (
        <p className={paragraphe}>
          Le dépôt, le classement, les échéances, les corrections et les exports restent utilisables.
          {analyse.vuAt ? ` Dernier signal du moteur : ${new Date(analyse.vuAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}
        </p>
      )}
      {enPause && (
        <p className={paragraphe}>
          Les nouvelles pièces ne sont pas lues pendant la pause. À la reprise, celles qui ont été déposées entre-temps se lancent depuis chaque
          dossier.
        </p>
      )}
      {reglage?.peutReglerCompte && (
        <button
          type="button"
          onClick={() => onRegler(enPause)}
          disabled={pending}
          aria-busy={pending}
          className="inline-flex min-h-11 items-center rounded-full border hairline-strong bg-white px-5 py-2 text-sm font-semibold text-navy-900 transition-colors hover:border-gold-500 disabled:opacity-60"
        >
          {enPause ? "Reprendre l'analyse" : "Mettre l'analyse en pause"}
        </button>
      )}
    </>
  );
}

function Etat({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="font-medium text-navy-900">
      {children}
    </p>
  );
}
