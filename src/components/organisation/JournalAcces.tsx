import { useId, useState } from 'react';
import {
  acteurLisible,
  dateHeure,
  detailLisible,
  FILTRES_JOURNAL,
  journalCsv,
  libelleAction,
  lireDossiers,
  lireEquipes,
  lireJournal,
  lireNomsPieces,
  lireToutJournal,
  nomDossier,
  verifierJournal,
  type Compte,
  type FiltreJournal,
  type LigneJournal,
  type Verification,
} from '../../lib/organisation';
import { aide, bouton, champ, EtatLecture, etiquette, Retour, useAction, useLecture, Volet } from './commun';

const PAGE = 50;

/** Journal des accès : lu seulement à l'ouverture. Réservé aux responsables. */
export function JournalAcces({ compte }: { compte: Compte }) {
  return (
    <Volet titre="Journal des accès">
      <Journal key={compte.titulaireId} compte={compte} />
    </Volet>
  );
}

function telecharger(nom: string, contenu: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type: 'text/csv;charset=utf-8' }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Noms connus de la personne : chaque lecture reste sous ses droits, un nom illisible devient une référence. */
async function lireNoms(compte: Compte): Promise<Map<string, string>> {
  const [dossiers, equipes] = await Promise.all([
    lireDossiers(compte).catch(() => []),
    compte.organisationId ? lireEquipes(compte.organisationId).catch(() => null) : null,
  ]);
  return new Map([
    ...dossiers.map((d): [string, string] => [d.id, `« ${nomDossier(d)} »`]),
    ...(equipes?.membres ?? []).map((m): [string, string] => [m.id, m.email]),
    ...(equipes?.equipes ?? []).map((e): [string, string] => [e.id, e.nom]),
  ]);
}
async function lirePage(compte: Compte, filtre: FiltreJournal, avant: number | null) {
  // Une ligne de plus que la page : dit s'il en reste.
  const lues = await lireJournal(compte.titulaireId, filtre, avant, PAGE + 1);
  const lignes = lues.slice(0, PAGE);
  const pieces = lignes.flatMap((l) => (l.ressource_type === 'piece' && l.ressource_id ? [l.ressource_id] : []));
  const noms = await lireNomsPieces([...new Set(pieces)]).catch(() => []);
  return { lignes, reste: lues.length > PAGE, pieces: noms };
}

function Journal({ compte }: { compte: Compte }) {
  const [filtre, setFiltre] = useState<FiltreJournal>('tout');
  /** Rang avant lequel lire, une entrée par page déjà tournée. */
  const [pages, setPages] = useState<number[]>([]);
  const [verification, setVerification] = useState<Verification | null>(null);
  const avant = pages.at(-1) ?? null;
  const page = useLecture(`${filtre}/${avant ?? 'debut'}`, () => lirePage(compte, filtre, avant));
  const suivante = page.valeur?.reste ? (page.valeur.lignes.at(-1)?.rang ?? null) : null;
  const noms = useLecture(compte.titulaireId, () => lireNoms(compte));
  const action = useAction(() => undefined);
  const id = useId();
  return (
    <div className="space-y-4">
      <p className={aide}>Qui a fait quoi, et quand. Aucune ligne ne peut être modifiée dans l'application, ni par vous ni par l'assistance.</p>
      <div>
        <label htmlFor={id} className={etiquette}>
          Afficher
        </label>
        <select
          id={id}
          value={filtre}
          onChange={(e) => {
            setFiltre(e.target.value as FiltreJournal);
            setPages([]);
          }}
          className={champ}
        >
          {FILTRES_JOURNAL.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nom}
            </option>
          ))}
        </select>
      </div>
      <EtatLecture lecture={page} quoi="journal" />
      {page.valeur && <LignesJournal lignes={page.valeur.lignes} noms={new Map([...(noms.valeur ?? []), ...page.valeur.pieces])} />}
      {/* Boutons conservés pendant la lecture : le focus ne se perd pas d'une page à l'autre. */}
      {(pages.length > 0 || page.valeur?.reste !== false) && (
        <nav aria-label="Pages du journal" className="flex flex-wrap gap-2">
          <button type="button" className={bouton} aria-disabled={pages.length === 0 || undefined} onClick={() => setPages(pages.slice(0, -1))}>
            Plus récent
          </button>
          <button type="button" className={bouton} aria-disabled={suivante === null || undefined} onClick={() => suivante !== null && setPages([...pages, suivante])}>
            Plus ancien
          </button>
        </nav>
      )}
      <div className="flex flex-wrap gap-2 border-t hairline pt-4">
        <button
          type="button"
          className={bouton}
          aria-disabled={action.encours || undefined}
          onClick={() =>
            void action.lancer(async () => {
              const lignes = await lireToutJournal(compte.titulaireId, filtre);
              telecharger(`journal-acces-${new Date().toISOString().slice(0, 10)}.csv`, journalCsv(lignes));
            }, 'Export CSV prêt.')
          }
        >
          Exporter en CSV
        </button>
        <button
          type="button"
          className={bouton}
          aria-disabled={action.encours || undefined}
          onClick={() => {
            setVerification(null);
            void action.lancer(async () => setVerification(await verifierJournal(compte.titulaireId)), '');
          }}
        >
          Vérifier l'intégrité
        </button>
      </div>
      <Retour action={action} />
      {verification && <ResultatVerification verification={verification} />}
    </div>
  );
}

export function ResultatVerification({ verification: v }: { verification: Verification }) {
  return v.intact ? (
    <p role="status" className="text-sm font-medium text-navy-900">
      Aucune rupture détectée : {v.lignes} ligne{v.lignes > 1 ? 's' : ''} vérifiée{v.lignes > 1 ? 's' : ''}. Ce contrôle ne voit pas le retrait des toutes dernières lignes : gardez un export du journal.
    </p>
  ) : (
    <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
      Altération détectée à la ligne n° {v.rupture_au_rang}. Exportez le journal et prévenez le responsable de votre installation.
    </p>
  );
}

export function LignesJournal({ lignes, noms }: { lignes: LigneJournal[]; noms: ReadonlyMap<string, string> }) {
  if (lignes.length === 0) return <p className={aide}>Aucune ligne à afficher.</p>;
  return (
    <ol className="divide-y divide-cream-200">
      {lignes.map((l) => {
        const detail = detailLisible(l, noms);
        return (
          <li key={l.rang} className="py-3 text-sm">
            <p className="font-medium text-navy-900">
              {libelleAction(l.action)}
              {l.resultat === 'refuse' && <span className="ml-2 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">Refusé</span>}
            </p>
            {detail && <p className="break-words text-slate-600">{detail}</p>}
            <p className="break-words text-xs text-slate-500">
              <time dateTime={l.at}>{dateHeure(l.at)}</time> · {acteurLisible(l)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
