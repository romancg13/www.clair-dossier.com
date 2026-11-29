import { nomService, peutAnnuler, statutEnClair, type Demande } from '../../lib/options-catalogue';

const quiet = 'min-h-11 rounded-full border hairline px-4 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-cream-50 disabled:opacity-60 sm:min-h-0';

const jour = (iso: string): string => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Suivi des demandes de devis du client : services demandés, statut en clair, annulation.
 * Aucun montant, aucun engagement : un devis transmis n'est jamais accepté à la place du client.
 * Monté par PersonalizeSpace, qui charge les demandes ; rien ne s'affiche s'il n'y en a aucune.
 */
export function QuoteRequests({ demandes, busy, onCancel }: { demandes: readonly Demande[]; busy: boolean; onCancel: (id: string) => void }) {
  if (demandes.length === 0) return null;
  return (
    <section aria-labelledby="devis-suivi-titre" className="mb-4 border-b border-slate-200/70 pb-4">
      <h3 id="devis-suivi-titre" className="text-sm font-semibold text-navy-900">
        Vos demandes de devis
      </h3>
      <ul className="mt-2 space-y-2">
        {demandes.map((d) => {
          const statut = statutEnClair(d);
          return (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border hairline bg-cream-50 px-4 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm text-navy-900">
                  <strong className="font-semibold">{statut.mot}</strong> · {jour(d.creeLe)}
                </p>
                <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-600">{d.services.map(nomService).join(' · ')}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{statut.phrase}</p>
              </div>
              {peutAnnuler(d) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Annuler cette demande de devis ?')) onCancel(d.id);
                  }}
                  className={quiet}
                >
                  Annuler la demande
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
