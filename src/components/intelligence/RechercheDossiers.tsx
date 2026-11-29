// « Mon compte » : recherche d'un mot, d'un nom, d'une référence ou d'un montant dans TOUS les dossiers du titulaire.
// Les textes viennent de public.my_dossiers_search_corpus() (migration 20261201150000), appelée avec la session du
// client : RLS active et filtre sur son identifiant, analyses publiées et échéances seulement. La recherche est faite
// ici par l'outil « chercher_dans_mes_dossiers » du registre de ClairDossier IA, par règles : aucun appel à un modèle,
// aucune analyse lancée, rien n'est décompté de l'offre.
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { executeTool, type Context, type PortfolioEntry, type PortfolioHit } from "../../../supabase/functions/_shared/intelligence/core.ts";
import { RECHERCHE_PARTIELLE, lireCorpus } from "../../lib/recherche-dossiers";

const carte = "rounded-2xl border hairline bg-white p-6 shadow-card";
const bouton = "inline-flex min-h-11 items-center justify-center rounded-full border border-navy-900/15 bg-white px-4 py-2 text-sm font-medium text-navy-900 transition-colors hover:border-gold-500";

export function RechercheDossiers() {
  const [texte, setTexte] = useState("");
  const [busy, setBusy] = useState(false);
  const [resultat, setResultat] = useState<{ message: string; hits: PortfolioHit[]; partiel?: boolean } | null>(null);

  const chercher = async (e: FormEvent) => {
    e.preventDefault();
    const demande = texte.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
    if (!demande || busy) return;
    setBusy(true);
    // Page par page, dans l'ordre stable de la fonction (l'API ne rend que 1000 lignes par appel).
    const corpus = await lireCorpus(async (debut, fin) => {
      const { data, count, error } = await supabase.rpc("my_dossiers_search_corpus", {}, { count: "exact" }).order("ordre").range(debut, fin);
      return { data: data as PortfolioEntry[] | null, count, error };
    });
    if (!corpus) {
      setResultat({ message: "La recherche est indisponible pour le moment. Réessayez dans un instant.", hits: [] });
    } else {
      // Le titulaire ne reçoit que ses propres dossiers : les droits sont ceux de l'assistant de ses dossiers.
      const ctx: Context = {
        title: "Mon compte",
        today: new Date().toISOString().slice(0, 10),
        analysis: null,
        pieces: [],
        attention: null,
        available: [],
        portfolio: corpus.lignes,
        rights: { owner: true, assistant: true, automations: false },
      };
      const r = executeTool(ctx, "chercher_dans_mes_dossiers", demande)?.result;
      // Corpus lu en partie et rien trouvé : on le dit, plutôt que « Je ne trouve rien ».
      const vide = corpus.partiel ? RECHERCHE_PARTIELLE : r?.ask || r?.text || "La recherche n’est pas disponible avec vos droits actuels.";
      setResultat({ message: r?.hits?.length ? "" : vide, hits: r?.hits ?? [], partiel: corpus.partiel });
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="recherche-dossiers" className={carte}>
      <h2 id="recherche-dossiers" className="font-display text-2xl font-semibold text-navy-900">Chercher dans tous mes dossiers</h2>
      <p className="mt-1 text-sm text-slate-500">Un mot, un nom, une référence ou un montant. La recherche porte sur vos dossiers déjà analysés et sur vos échéances.</p>
      <form onSubmit={chercher} className="mt-3 flex flex-wrap gap-2">
        <input aria-label="Ce que vous cherchez" maxLength={200} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ex. : Dupont, 12 880 €, facture F-2026-118" className="min-h-11 min-w-0 flex-1 rounded-full border hairline-strong bg-white px-4 text-sm" />
        <button type="submit" disabled={busy} className={bouton}>{busy ? "Recherche…" : "Chercher"}</button>
      </form>
      <div aria-live="polite">
        {resultat?.message && <p className="mt-3 text-sm text-slate-700">{resultat.message}</p>}
        {resultat && resultat.hits.length > 0 && (
          <ul className="mt-3 divide-y divide-cream-200">
            {resultat.hits.map((h, i) => (
              <li key={`${h.dossier_id}-${i}`} className="py-3 text-sm">
                <Link to={h.to} className="font-semibold text-navy-900">{h.title}</Link>
                <span className="block text-slate-700">{h.extrait}</span>
                {h.source && <span className="block text-xs text-slate-500">Source : {h.source}</span>}
              </li>
            ))}
          </ul>
        )}
        {resultat?.partiel && resultat.hits.length > 0 && <p className="mt-3 text-xs text-slate-500">{RECHERCHE_PARTIELLE}</p>}
      </div>
    </section>
  );
}
