import { useId, useRef, useState } from 'react';
import { appeler, nomPriorite, PRIORITES, type Compte, type Equipe, type Membre } from '../../lib/organisation';
import { aide, Bascule, bouton, boutonPrincipal, champ, coche, DialogueRetrait, encart, etiquette, Retour, useAction } from './commun';

type Saisie = { nom: string; priorite: number; membres: string[] };

/** Équipes : nom, priorité de traitement, membres. */
export function Equipes({ compte, equipes, membres, relire }: { compte: Compte; equipes: Equipe[]; membres: Membre[]; relire: () => Promise<void> }) {
  const action = useAction(relire);
  /** Identifiant de l'équipe ouverte, « nouvelle », ou rien. */
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [aSupprimer, setASupprimer] = useState<Equipe | null>(null);
  const retour = useRef<HTMLDivElement>(null);

  const enregistrer = async (equipe: Equipe | null, saisie: Saisie) => {
    const avant = equipe?.membres ?? [];
    const faire = async () => {
      const id = await appeler<string>('equipe_enregistrer', {
        p_organisation: compte.organisationId,
        p_equipe: equipe?.id ?? null,
        p_nom: saisie.nom,
        p_priorite: saisie.priorite,
      });
      const changements = membres.filter((m) => avant.includes(m.id) !== saisie.membres.includes(m.id));
      for (const m of changements) await appeler('equipe_membre_regler', { p_equipe: id, p_membre: m.id, p_present: saisie.membres.includes(m.id) });
    };
    if (await action.lancer(faire, `Équipe enregistrée : ${saisie.nom.trim()}.`)) {
      setOuverte(null);
      retour.current?.focus();
    }
  };
  const formulaire = (equipe: Equipe | null) => (
    <FormulaireEquipe
      equipe={equipe}
      membres={membres}
      encours={action.encours}
      onValider={(s) => void enregistrer(equipe, s)}
    />
  );

  return (
    <div className="space-y-4">
      <Retour action={action} cible={retour} />
      {equipes.length === 0 ? (
        <p className={aide}>Une équipe permet de donner les mêmes droits à plusieurs membres.</p>
      ) : (
        <ul className="divide-y divide-cream-200">
          {equipes.map((e) => (
            <li key={e.id} className="space-y-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium break-words text-navy-900">{e.nom}</p>
                  <p className="text-slate-600">
                    Priorité {nomPriorite(e.priorite).toLowerCase()}, {e.membres.length} membre{e.membres.length > 1 ? 's' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Bascule ouvert={ouverte === e.id} texte="Modifier" objet={e.nom} onClick={() => setOuverte(ouverte === e.id ? null : e.id)} />
                  <button
                    type="button"
                    className={bouton}
                    aria-label={`Supprimer l'équipe ${e.nom}`}
                    onClick={() => {
                      action.effacer();
                      setASupprimer(e);
                    }}
                  >
                    Supprimer
                  </button>
                </div>
              </div>
              {ouverte === e.id && formulaire(e)}
            </li>
          ))}
        </ul>
      )}
      <Bascule ouvert={ouverte === 'nouvelle'} texte="Créer une équipe" onClick={() => setOuverte(ouverte === 'nouvelle' ? null : 'nouvelle')} />
      {ouverte === 'nouvelle' && formulaire(null)}
      <DialogueRetrait
        ouvert={aSupprimer !== null}
        titre="Supprimer cette équipe ?"
        confirmer="Supprimer"
        encours={action.encours}
        erreur={action.retour?.ok === false ? action.retour.texte : null}
        onAnnuler={() => setASupprimer(null)}
        onConfirmer={async () => {
          if (!aSupprimer) return;
          const { id, nom } = aSupprimer;
          if (await action.lancer(() => appeler('equipe_supprimer', { p_equipe: id }), `Équipe supprimée : ${nom}.`)) setASupprimer(null);
        }}
        repli={retour}
      >
        Les droits donnés à l'équipe <strong className="break-words text-navy-900">{aSupprimer?.nom}</strong> cessent immédiatement. Ses membres
        restent dans l'organisation.
      </DialogueRetrait>
    </div>
  );
}

function FormulaireEquipe({ equipe, membres, encours, onValider }: {
  equipe: Equipe | null;
  membres: Membre[];
  encours: boolean;
  onValider: (s: Saisie) => void;
}) {
  const [saisie, setSaisie] = useState<Saisie>({ nom: equipe?.nom ?? '', priorite: equipe?.priorite ?? 2, membres: equipe?.membres ?? [] });
  const id = useId();
  return (
    <form
      className={encart}
      aria-busy={encours}
      onSubmit={(e) => {
        e.preventDefault();
        onValider(saisie);
      }}
    >
      <div>
        <label htmlFor={`${id}-nom`} className={etiquette}>
          Nom de l'équipe
        </label>
        <input
          id={`${id}-nom`}
          required
          maxLength={80}
          value={saisie.nom}
          onChange={(e) => setSaisie({ ...saisie, nom: e.target.value })}
          className={champ}
        />
      </div>
      <div>
        <label htmlFor={`${id}-priorite`} className={etiquette}>
          Priorité de traitement
        </label>
        <select
          id={`${id}-priorite`}
          value={saisie.priorite}
          onChange={(e) => setSaisie({ ...saisie, priorite: Number(e.target.value) })}
          aria-describedby={`${id}-aide`}
          className={champ}
        >
          {PRIORITES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nom}
            </option>
          ))}
        </select>
        <p id={`${id}-aide`} className={`mt-1.5 ${aide}`}>
          Ordre dans lequel l'analyse locale prend les dossiers de cette équipe.
        </p>
      </div>
      {membres.length > 0 && (
        <fieldset>
          <legend className={etiquette}>Membres</legend>
          <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
            {membres.map((m) => (
              <label key={m.id} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm text-navy-900">
                <input
                  type="checkbox"
                  className={coche}
                  checked={saisie.membres.includes(m.id)}
                  onChange={() =>
                    setSaisie({
                      ...saisie,
                      membres: saisie.membres.includes(m.id) ? saisie.membres.filter((x) => x !== m.id) : [...saisie.membres, m.id],
                    })
                  }
                />
                <span className="min-w-0 break-all">{m.email}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <button type="submit" className={boutonPrincipal} aria-disabled={encours || undefined}>
        Enregistrer
      </button>
    </form>
  );
}
