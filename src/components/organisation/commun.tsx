import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { estRefus, filtrerDossiers, messageErreur, nomDossier, type DossierCompte } from '../../lib/organisation';

export const bouton =
  'inline-flex min-h-11 items-center justify-center rounded-full border hairline-strong bg-white px-5 py-2 text-sm font-semibold text-navy-900 transition-colors hover:border-gold-500 aria-disabled:cursor-wait aria-disabled:opacity-60';
export const boutonPrincipal =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-navy-900 px-5 py-2 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800 aria-disabled:cursor-wait aria-disabled:opacity-60';
export const champ =
  'mt-1.5 min-h-11 w-full rounded-xl border hairline-strong bg-cream-50 px-4 py-2.5 text-sm text-navy-900 placeholder:text-slate-500 focus:border-gold-500 focus:bg-white';
export const etiquette = 'block text-sm font-medium text-navy-900';
export const aide = 'text-sm leading-relaxed text-slate-600';
export const encart = 'space-y-4 rounded-xl border hairline bg-cream-50 p-4';
export const coche = 'mt-0.5 size-5 shrink-0 accent-navy-900';

/* ── Lecture et actions ─────────────────────────────────────────────────── */

/** Relit quand la personne revient sur l'onglet : un droit retiré ailleurs ne reste pas affiché. */
export function useReprise(relire: () => void) {
  useEffect(() => {
    let derniere = 0; // « focus » et « visibilitychange » arrivent ensemble : une seule lecture
    const revenir = () => {
      if (document.visibilityState !== 'visible' || Date.now() - derniere < 1000) return;
      derniere = Date.now();
      relire();
    };
    window.addEventListener('focus', revenir);
    document.addEventListener('visibilitychange', revenir);
    return () => {
      window.removeEventListener('focus', revenir);
      document.removeEventListener('visibilitychange', revenir);
    };
  }, [relire]);
}

export interface Lecture<T> {
  /** undefined tant que rien n'a été lu pour cette clé. */
  valeur: T | undefined;
  erreur: unknown;
  relire: () => Promise<void>;
}
/** Lecture rattachée à une clé (null = ne rien lire). Une panne garde la dernière valeur ; un refus du serveur l'efface. */
export function useLecture<T>(cle: string | null, lire: () => Promise<T>): Lecture<T> {
  const [etat, setEtat] = useState<{ cle: string | null; valeur?: T; erreur?: unknown }>({ cle: null });
  const lecture = useRef(lire);
  useEffect(() => {
    lecture.current = lire;
  });
  const tour = useRef(0);
  const relire = useCallback(async () => {
    if (cle === null) return;
    const n = ++tour.current;
    try {
      const valeur = await lecture.current();
      if (n === tour.current) setEtat({ cle, valeur });
    } catch (erreur) {
      if (n === tour.current) setEtat((e) => ({ cle, valeur: e.cle === cle && !estRefus(erreur) ? e.valeur : undefined, erreur }));
    }
  }, [cle]);
  useEffect(() => {
    void relire();
    return () => {
      tour.current++;
    };
  }, [relire]);
  useReprise(relire);
  const aJour = etat.cle === cle;
  return { valeur: aJour ? etat.valeur : undefined, erreur: aJour ? etat.erreur : undefined, relire };
}

export interface Action {
  encours: boolean;
  retour: { ok: boolean; texte: string } | null;
  /** Une action à la fois. Rend true si le serveur a confirmé. */
  lancer: (faire: () => Promise<unknown>, succes: string) => Promise<boolean>;
  effacer: () => void;
}
/** `apres` relit l'état réel, après un succès comme après un échec (une suite d'appels peut être à moitié faite). */
export function useAction(apres: () => Promise<unknown> | void): Action {
  const [encours, setEncours] = useState(false);
  const [retour, setRetour] = useState<Action['retour']>(null);
  const verrou = useRef(false);
  const lancer: Action['lancer'] = async (faire, succes) => {
    if (verrou.current) return false;
    verrou.current = true;
    setEncours(true);
    setRetour(null);
    let ok = true;
    try {
      await faire();
      await apres();
      setRetour({ ok, texte: succes });
    } catch (e) {
      ok = false;
      setRetour({ ok, texte: messageErreur(e) });
      await apres();
    }
    verrou.current = false;
    setEncours(false);
    return ok;
  };
  return { encours, retour, lancer, effacer: () => setRetour(null) };
}

/** Résultat de la dernière action, annoncé au lecteur d'écran ; reçoit le focus quand l'élément traité a disparu. */
export function Retour({ action, cible }: { action: Pick<Action, 'retour'>; cible?: RefObject<HTMLDivElement | null> }) {
  const { retour } = action;
  return (
    <div ref={cible} tabIndex={-1} aria-live={retour && !retour.ok ? 'off' : 'polite'}>
      {retour?.texte && (
        <p
          role={retour.ok ? undefined : 'alert'}
          className={`rounded-xl px-4 py-3 text-sm ${retour.ok ? 'bg-cream-100 text-navy-900' : 'bg-red-50 text-red-700'}`}
        >
          {retour.texte}
        </p>
      )}
    </div>
  );
}

/** Attente ou panne d'une lecture ; rien si la valeur est là. */
export function EtatLecture({ lecture, quoi }: { lecture: Pick<Lecture<unknown>, 'valeur' | 'erreur' | 'relire'>; quoi: string }) {
  if (lecture.erreur) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
        <span>
          {lecture.valeur === undefined ? `Lecture impossible : ${quoi}.` : `Actualisation impossible : ${quoi}. L'affichage peut être ancien.`}
        </span>
        <button type="button" className={bouton} onClick={() => void lecture.relire()}>
          Réessayer
        </button>
      </div>
    );
  }
  return lecture.valeur === undefined ? (
    <p role="status" className={aide}>
      Chargement : {quoi}…
    </p>
  ) : null;
}

/* ── Éléments ───────────────────────────────────────────────────────────── */

/** Ouvre et ferme un formulaire sur place : le bouton reste là, le focus aussi. */
export function Bascule({ ouvert, texte, objet, onClick }: { ouvert: boolean; texte: string; objet?: string; onClick: () => void }) {
  const visible = ouvert ? 'Fermer' : texte;
  return (
    <button type="button" className={bouton} aria-expanded={ouvert} aria-label={objet ? `${visible} : ${objet}` : undefined} onClick={onClick}>
      {visible}
    </button>
  );
}

/** Bloc replié ; son contenu n'est ni rendu ni chargé avant l'ouverture. */
export function Volet({ titre, children }: { titre: ReactNode; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <details className="rounded-xl border hairline-strong bg-white" onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold text-navy-900 break-words">{titre}</summary>
      {ouvert && <div className="space-y-4 border-t hairline px-4 py-4">{children}</div>}
    </details>
  );
}

/** Confirmation d'un retrait : même comportement que ConfirmDeleteDialog (focus sur Annuler, Échap, fond inerte). */
export function DialogueRetrait({
  ouvert,
  titre,
  children,
  confirmer,
  encours,
  erreur,
  onConfirmer,
  onAnnuler,
  repli,
}: {
  ouvert: boolean;
  titre: string;
  children: ReactNode;
  confirmer: string;
  encours: boolean;
  erreur: string | null;
  onConfirmer: () => void;
  onAnnuler: () => void;
  /** Reçoit le focus à la fermeture si le bouton d'origine a disparu de la liste. */
  repli: RefObject<HTMLElement | null>;
}) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const annuler = useRef<HTMLButtonElement>(null);
  const titreId = useId();
  const texteId = useId();
  useEffect(() => {
    const d = dialogue.current;
    if (!d) return;
    if (ouvert && !d.open) {
      d.showModal();
      annuler.current?.focus();
    } else if (!ouvert && d.open) {
      d.close();
      // Bouton d'origine disparu : le navigateur laisse le focus dans la fenêtre fermée, puis le perd.
      const actif = document.activeElement;
      if (!actif || actif === document.body || d.contains(actif)) repli.current?.focus();
    }
  }, [ouvert, repli]);
  return (
    <dialog
      ref={dialogue}
      aria-labelledby={titreId}
      aria-describedby={texteId}
      onCancel={(e) => {
        e.preventDefault();
        if (!encours) onAnnuler();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border hairline bg-white p-6 text-navy-900 shadow-card-hover backdrop:bg-navy-900/60 sm:p-7"
    >
      <h2 id={titreId} className="font-display text-2xl font-semibold leading-tight break-words">
        {titre}
      </h2>
      <div id={texteId} className={`mt-4 ${aide}`}>
        {children}
      </div>
      {erreur && (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {erreur}
        </p>
      )}
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button ref={annuler} type="button" className={bouton} aria-disabled={encours || undefined} onClick={() => !encours && onAnnuler()}>
          Annuler
        </button>
        <button
          type="button"
          aria-disabled={encours || undefined}
          onClick={() => !encours && onConfirmer()}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-red-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-800 aria-disabled:cursor-wait aria-disabled:opacity-60"
        >
          {confirmer}
        </button>
      </div>
    </dialog>
  );
}

const VISIBLES = 8;
/** Recherche et liste courte de dossiers : les premiers résultats seulement, jamais une liste de mille lignes. */
export function ListeDossiers({
  dossiers,
  toujours = [],
  children,
}: {
  dossiers: DossierCompte[];
  /** Dossiers gardés en tête quelle que soit la recherche (déjà cochés). */
  toujours?: string[];
  children: (d: DossierCompte) => ReactNode;
}) {
  const [recherche, setRecherche] = useState('');
  const id = useId();
  const gardes = dossiers.filter((d) => toujours.includes(d.id));
  const trouves = filtrerDossiers(dossiers, recherche).filter((d) => !toujours.includes(d.id));
  const reste = trouves.length - VISIBLES;
  return (
    <div className="space-y-3">
      {dossiers.length > 5 && (
        <div>
          <label htmlFor={id} className={etiquette}>
            Rechercher un dossier
          </label>
          <input id={id} type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} className={champ} />
        </div>
      )}
      <ul className="space-y-2">
        {[...gardes, ...trouves.slice(0, VISIBLES)].map((d) => (
          <li key={d.id}>{children(d)}</li>
        ))}
      </ul>
      {recherche.trim() !== '' && trouves.length === 0 && (
        <p role="status" className={aide}>
          Aucun autre dossier ne correspond.
        </p>
      )}
      {reste > 0 && (
        <p role="status" className={aide}>
          {reste} autre{reste > 1 ? 's' : ''} dossier{reste > 1 ? 's' : ''} : précisez la recherche.
        </p>
      )}
    </div>
  );
}

export function CasesDossiers({ dossiers, choisis, onChange }: { dossiers: DossierCompte[]; choisis: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset>
      <legend className={etiquette}>Dossiers concernés</legend>
      <div className="mt-2">
        {dossiers.length === 0 ? (
          <p className={aide}>Aucun dossier.</p>
        ) : (
          <ListeDossiers dossiers={dossiers} toujours={choisis}>
            {(d) => (
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border hairline bg-white px-3 py-2.5 text-sm text-navy-900">
                <input
                  type="checkbox"
                  className={coche}
                  checked={choisis.includes(d.id)}
                  onChange={() => onChange(choisis.includes(d.id) ? choisis.filter((x) => x !== d.id) : [...choisis, d.id])}
                />
                <span className="min-w-0 break-words">
                  {nomDossier(d)}
                  <span className="block text-xs text-slate-500">Créé le {new Date(d.cree).toLocaleDateString('fr-FR')}</span>
                </span>
              </label>
            )}
          </ListeDossiers>
        )}
      </div>
    </fieldset>
  );
}
