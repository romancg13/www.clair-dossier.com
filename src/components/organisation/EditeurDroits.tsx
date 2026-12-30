import { useId, useState } from 'react';
import { basculerDroit, DROITS, type Droit } from '../../lib/organisation';
import { aide, bouton, boutonPrincipal, coche, encart, etiquette } from './commun';

/** Les sept droits d'une équipe ou d'un membre sur un dossier. « Consulter » est imposé. */
export function EditeurDroits({
  nom,
  actuels,
  accordables,
  encours,
  onEnregistrer,
}: {
  nom: string;
  /** null : la cible n'a encore aucun droit. */
  actuels: Droit[] | null;
  /** Droits que la personne peut donner ou retirer (droitsAccordables). */
  accordables: Droit[];
  encours: boolean;
  /** Liste vide = retrait de l'accès. */
  onEnregistrer: (droits: Droit[]) => void;
}) {
  const [droits, setDroits] = useState<Droit[]>(actuels ?? ['consulter']);
  const id = useId();
  return (
    <form
      aria-busy={encours}
      onSubmit={(e) => {
        e.preventDefault();
        onEnregistrer(droits);
      }}
      className={encart}
    >
      <fieldset>
        <legend className={`${etiquette} break-words`}>Droits de {nom}</legend>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {DROITS.map((d) => {
            const fige = d.id === 'consulter' || !accordables.includes(d.id);
            return (
              <label key={d.id} className={`flex min-h-11 items-start gap-3 rounded-lg px-1 py-2 text-sm text-navy-900 ${fige ? '' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  className={coche}
                  checked={droits.includes(d.id)}
                  disabled={fige}
                  aria-labelledby={`${id}-${d.id}-nom`}
                  aria-describedby={`${id}-${d.id}`}
                  onChange={() => setDroits(basculerDroit(droits, d.id))}
                />
                <span>
                  <span id={`${id}-${d.id}-nom`}>{d.nom}</span>
                  <span id={`${id}-${d.id}`} className="block text-xs leading-relaxed text-slate-600">
                    {d.aide}
                    {d.id === 'consulter' ? ' (nécessaire aux autres droits)' : ''}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {accordables.length < DROITS.length && <p className={aide}>Vous ne pouvez donner que des droits que vous avez vous-même.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={boutonPrincipal} aria-disabled={encours || undefined}>
          {actuels ? 'Enregistrer' : "Donner l'accès"}
        </button>
        {actuels && (
          <button type="button" className={bouton} aria-disabled={encours || undefined} onClick={() => onEnregistrer([])}>
            Retirer l'accès
          </button>
        )}
      </div>
    </form>
  );
}
