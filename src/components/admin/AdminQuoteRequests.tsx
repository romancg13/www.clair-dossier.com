import { useEffect, useState } from "react";
import { changerStatutDemande, chargerDemandes } from "../../lib/devis";
import { MODALITES, STATUTS_DEMANDE, nomService, type Demande, type DemandeStatut } from "../../lib/options-catalogue";

/**
 * Console : demandes de devis du catalogue « Personnaliser mon espace » (migration 20261201170000).
 * Lecture et changement de statut réservés à l'administration par la base (RLS + fonction).
 * Aucun montant ici : le devis est préparé et transmis hors de l'application.
 */
const STATUT_LABELS: Record<DemandeStatut, string> = {
  envoyee: "Envoyée",
  en_etude: "En étude",
  devis_transmis: "Devis transmis",
  close: "Close",
};

const select =
  "rounded-lg border hairline bg-white px-3 py-2 text-sm text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20";

export function AdminQuoteRequests({ emails, onError }: { emails: Record<string, string>; onError: (m: string | null) => void }) {
  // undefined : chargement ; null : migration absente.
  const [rows, setRows] = useState<Demande[] | null | undefined>(undefined);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void chargerDemandes().then((d) => active && setRows(d));
    return () => {
      active = false;
    };
  }, []);

  async function changeStatut(id: string, next: DemandeStatut) {
    setSaving(id);
    onError(null);
    const refus = await changerStatutDemande(id, next);
    setSaving(null);
    if (refus) {
      onError("Statut non enregistré : droits insuffisants ou demande déjà close.");
      return;
    }
    setRows((rs) => (rs ?? []).map((r) => (r.id === id ? { ...r, statut: next } : r)));
  }

  const nouvelles = (rows ?? []).filter((r) => r.statut === "envoyee").length;

  return (
    <div className="mt-8 rounded-2xl border hairline bg-white p-6 shadow-card">
      <h2 className="font-display text-xl font-semibold text-navy-900">
        Demandes de devis{nouvelles > 0 ? ` · ${nouvelles} à traiter` : ""}
      </h2>
      {rows === undefined ? (
        <p className="mt-2 text-sm text-slate-500">Chargement…</p>
      ) : rows === null ? (
        <p className="mt-2 text-sm text-slate-500">
          Demandes de devis non activées : appliquer la migration 20261201170000. En attendant, le catalogue renvoie les clients vers la page Contact.
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">Aucune demande de devis.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {rows.map((r) => {
            const email = emails[r.userId];
            const modalite = MODALITES.find((m) => m.id === r.modalite)?.label;
            return (
              <li key={r.id} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-navy-900">
                      {email ? (
                        <a href={`mailto:${email}`} className="hover:underline">{email}</a>
                      ) : (
                        "Client"
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-[0.68rem] uppercase tracking-[0.12em] text-slate-500">
                      {new Date(r.creeLe).toLocaleDateString("fr-FR")}
                      {modalite ? ` · ${modalite}` : ""}
                    </p>
                    <p className="mt-1 text-sm text-navy-900">{r.services.map(nomService).join(" · ")}</p>
                    {r.message && <p className="mt-2 whitespace-pre-line break-words text-sm text-slate-600">{r.message}</p>}
                  </div>
                  {r.annulee ? (
                    <span className="text-xs text-slate-500">Annulée par le client</span>
                  ) : (
                    <label className="text-xs text-slate-500">
                      <span className="sr-only">Statut de la demande de {email ?? "ce client"}</span>
                      <select className={select} value={r.statut} disabled={saving === r.id} onChange={(e) => void changeStatut(r.id, e.target.value as DemandeStatut)}>
                        {STATUTS_DEMANDE.map((s) => (
                          <option key={s} value={s}>{STATUT_LABELS[s]}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
