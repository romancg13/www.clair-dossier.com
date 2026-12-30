import type { OrganisationOuCreer } from '../../lib/organisation';

/** À qui appartiendra le dossier créé. Rien à l'écran si aucune organisation n'autorise la personne à créer. */
export function ChoixProprietaire({
  organisations,
  userId,
  proprietaire,
  disabled,
  onChange,
}: {
  organisations: OrganisationOuCreer[];
  userId: string;
  proprietaire: string;
  disabled: boolean;
  onChange: (titulaireId: string) => void;
}) {
  if (organisations.length === 0) return null;
  const choix = [
    ...organisations.map((o) => ({ id: o.titulaire_id, nom: `Pour ${o.nom}`, aide: "Le dossier appartient à l'organisation : son titulaire le voit." })),
    { id: userId, nom: 'Pour mon compte', aide: "Le dossier vous appartient : l'organisation ne le voit pas." },
  ];
  return (
    <fieldset disabled={disabled} className="mt-6 rounded-xl bg-cream-100 p-5">
      <legend className="sr-only">Pour qui créez-vous ce dossier ?</legend>
      <p aria-hidden="true" className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">
        Pour qui créez-vous ce dossier ?
      </p>
      <div className="mt-2 space-y-1">
        {choix.map((c) => (
          <label key={c.id} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm text-navy-900">
            <input
              type="radio"
              name="proprietaire"
              value={c.id}
              checked={proprietaire === c.id}
              onChange={() => onChange(c.id)}
              className="mt-0.5 size-5 shrink-0 accent-navy-900"
            />
            <span>
              <span className="font-semibold">{c.nom}</span>
              <span className="mt-0.5 block text-slate-600">{c.aide}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
