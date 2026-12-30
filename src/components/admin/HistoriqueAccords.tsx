import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Interrupteur = { mode_avant_coupure: string | null; updated_at: string | null };
type ComptePilote = { user_id: string; email: string | null; note: string; created_at: string };

const MODES: Record<string, string> = { ferme: "fermé", pilote: "pilote", ouvert: "ouvert" };
const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

/**
 * Historique de l'ancienne analyse externe, en lecture seule : dernier état de l'interrupteur
 * avant la coupure (migration 20261230100000) et anciens comptes pilotes. Rien n'est réactivable ici.
 */
export function HistoriqueAccords() {
  const [interrupteur, setInterrupteur] = useState<Interrupteur | null>(null);
  const [pilotes, setPilotes] = useState<ComptePilote[]>([]);

  useEffect(() => {
    let actif = true;
    void Promise.all([
      supabase.from("ai_auto_gate").select("mode_avant_coupure,updated_at").eq("id", 1).maybeSingle(),
      supabase.rpc("ai_admin_list_pilot_accounts"),
    ]).then(([g, p]) => {
      if (!actif) return;
      setInterrupteur(g.error ? null : (g.data as Interrupteur | null));
      setPilotes(p.error ? [] : ((p.data ?? []) as ComptePilote[]));
    });
    return () => {
      actif = false;
    };
  }, []);

  const avant = interrupteur?.mode_avant_coupure;
  if (!avant && pilotes.length === 0) return null;
  return (
    <details className="rounded-2xl border hairline bg-white px-5 py-4 text-sm text-slate-600">
      <summary className="cursor-pointer font-medium text-navy-900">Historique de l'ancienne analyse externe (lecture seule)</summary>
      {avant && (
        <p className="mt-3 leading-relaxed">
          Interrupteur fermé définitivement{interrupteur?.updated_at ? ` le ${jour(interrupteur.updated_at)}` : ""}. Position précédente : {MODES[avant] ?? avant}.
        </p>
      )}
      {pilotes.length > 0 && (
        <>
          <p className="mt-3 font-medium text-navy-900">Anciens comptes pilotes (sans effet)</p>
          <ul className="mt-1 divide-y divide-slate-200">
            {pilotes.map((p) => (
              <li key={p.user_id} className="py-2">
                <span className="break-all font-medium text-navy-900">{p.email ?? "Compte sans e-mail"}</span> — {p.note} · ajouté le {jour(p.created_at)}
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
