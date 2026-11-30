// Connecteurs — état réel (src/lib/connecteurs.ts), replié au second niveau des paramètres du compte. Aucun flux
// OAuth, aucun jeton : lecture de la configuration du site et, sous RLS, des preuves d'échanges réels du titulaire.
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { LIBELLE_ETAT, connecteurs, type EtatConnecteur, type SourcesConnecteurs } from "../../lib/connecteurs";

const DOMAINE = ((import.meta.env.VITE_INBOUND_EMAIL_DOMAIN as string | undefined) ?? "").trim();
const MESSAGERIE = (import.meta.env.VITE_MAIL_CONNECT as string | undefined)?.trim() === "1";
const TON: Record<EtatConnecteur, string> = {
  connecte: "bg-navy-900 text-cream-50",
  disponible: "border border-navy-900/40 text-navy-900",
  a_configurer: "border hairline-strong text-slate-600",
  fichiers: "bg-cream-100 text-navy-900",
  sur_etude: "border border-gold-500/60 text-navy-900",
};

export function Connecteurs() {
  const [sources, setSources] = useState<SourcesConnecteurs>({ domaineReception: DOMAINE, messagerieOuverte: MESSAGERIE, receptionReelle: null, boites: null });
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    if (!ouvert) return;
    let vivant = true;
    void (async () => {
      const [recus, boites] = await Promise.all([
        DOMAINE ? supabase.from("inbound_emails").select("id").limit(1) : Promise.resolve(null),
        MESSAGERIE ? supabase.from("mail_connections").select("provider,status").limit(20) : Promise.resolve(null),
      ]);
      if (!vivant) return;
      setSources((s) => ({
        ...s,
        receptionReelle: recus && !recus.error ? (recus.data ?? []).length > 0 : null,
        boites: boites && !boites.error ? ((boites.data ?? []) as { provider: string; status: string }[]) : null,
      }));
    })();
    return () => {
      vivant = false;
    };
  }, [ouvert]);

  return (
    <details className="mt-12 text-sm" onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary className="inline-flex cursor-pointer items-center text-slate-500 underline underline-offset-4 hover:text-navy-900">Connecteurs et échanges</summary>
      <p className="mt-3 max-w-2xl text-xs leading-relaxed text-slate-600">État réel de chaque connexion. « Connecté » n’apparaît qu’après un échange réel ; « Par fichiers » : import et export disponibles, sans connexion directe.</p>
      <ul className="mt-3 max-w-2xl space-y-2">
        {connecteurs(sources).map((c) => (
          <li key={c.id} className="rounded-xl border hairline bg-white px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-navy-900">{c.nom}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-[0.7rem] font-semibold ${TON[c.etat]}`}>{LIBELLE_ETAT[c.etat]}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{c.permet}</p>
            {c.usage && (
              <details className="mt-1.5 text-xs text-slate-600">
                <summary className="cursor-pointer font-medium text-navy-900">Comment l’utiliser</summary>
                <p className="mt-1 leading-relaxed">{c.usage}</p>
                <p className="mt-1 leading-relaxed text-slate-500">{c.preuve}</p>
              </details>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
