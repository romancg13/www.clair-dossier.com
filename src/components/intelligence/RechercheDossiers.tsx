// « Mon compte » : recherche d'un mot, d'un nom, d'une référence ou d'un montant dans TOUS les dossiers du titulaire,
// depuis le champ unique de « Mes dossiers ».
// Les textes viennent de public.my_dossiers_search_corpus() (migration 20261201150000), appelée avec la session du
// client : RLS active et filtre sur son identifiant, analyses publiées et échéances seulement. La recherche est faite
// ici par la fonction de l'outil « chercher_dans_mes_dossiers » du registre de ClairDossier IA, par règles : aucun
// appel à un modèle, aucune analyse lancée, rien n'est décompté de l'offre.
import { useCallback, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { RECHERCHE_PARTIELLE, lireCorpus } from "../../lib/recherche-dossiers";
import { searchPortfolio, type PortfolioEntry, type PortfolioHit } from "../../../supabase/functions/_shared/intelligence/core.ts";

/**
 * `preparer()` charge les textes une seule fois (au premier usage du champ) ; `chercher(texte)` rend les passages
 * trouvés. Fonction serveur absente ou erreur : aucun résultat de contenu, la recherche par titre reste entière.
 */
export function useRechercheDossiers(actif: boolean) {
  const [corpus, setCorpus] = useState<PortfolioEntry[]>([]);
  const [partiel, setPartiel] = useState(false);
  const demande = useRef(false);

  const preparer = useCallback(() => {
    if (!actif || demande.current) return;
    demande.current = true;
    void (async () => {
      // Page par page, dans l'ordre stable de la fonction (l'API ne rend que 1000 lignes par appel).
      const lu = await lireCorpus(async (debut, fin) => {
        const { data, count, error } = await supabase.rpc("my_dossiers_search_corpus", {}, { count: "exact" }).order("ordre").range(debut, fin);
        return { data: data as PortfolioEntry[] | null, count, error };
      });
      if (!lu) return;
      // Les titres sont déjà filtrés dans la liste : on ne garde que le contenu (analyses publiées, échéances).
      setCorpus(lu.lignes.filter((e) => e.texte !== `Dossier « ${e.dossier_title} »`));
      setPartiel(lu.partiel);
    })();
  }, [actif]);

  const chercher = useCallback(
    (texte: string): PortfolioHit[] => searchPortfolio(corpus, texte.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200)) ?? [],
    [corpus],
  );

  // mention : le compte dépasse la limite de lecture, la recherche de contenu ne couvre pas tout — on le dit.
  return { preparer, chercher, mention: partiel ? RECHERCHE_PARTIELLE : null };
}
