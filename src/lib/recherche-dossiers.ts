// Lecture du corpus de « Chercher dans tous mes dossiers » (public.my_dossiers_search_corpus, migration 20261201150000).
// L'API ne rend que 1000 lignes par appel (max_rows) : le corpus est lu page par page, dans l'ordre stable de la
// colonne « ordre » (titres, échéances, puis éléments des analyses). La fonction s'arrête à CORPUS_MAX lignes :
// au-delà, la recherche est annoncée PARTIELLE — jamais « rien trouvé » alors que tout n'a pas été lu.
import type { PortfolioEntry } from "../../supabase/functions/_shared/intelligence/core.ts";

export const CORPUS_PAGE = 1000;
export const CORPUS_MAX = 4000;

export type PageCorpus = { data: PortfolioEntry[] | null; count: number | null; error: unknown };
export type Corpus = { lignes: PortfolioEntry[]; partiel: boolean };

/** Lit tout le corpus. `lirePage(debut, fin)` rend les lignes [debut, fin] et le nombre total. Null si une page échoue. */
export async function lireCorpus(lirePage: (debut: number, fin: number) => Promise<PageCorpus>): Promise<Corpus | null> {
  const lignes: PortfolioEntry[] = [];
  let total = Infinity;
  while (lignes.length < Math.min(total, CORPUS_MAX)) {
    const page = await lirePage(lignes.length, lignes.length + CORPUS_PAGE - 1);
    if (page.error || !page.data) return null;
    if (typeof page.count === "number") total = page.count;
    lignes.push(...page.data);
    // Page vide, ou total inconnu et page incomplète : fin du corpus.
    if (!page.data.length || (total === Infinity && page.data.length < CORPUS_PAGE)) break;
  }
  return { lignes: lignes.slice(0, CORPUS_MAX), partiel: lignes.length >= CORPUS_MAX || (total !== Infinity && lignes.length < Math.min(total, CORPUS_MAX)) };
}

/** Message quand la recherche ne trouve rien (ou trouve) dans un corpus lu en partie. */
export const RECHERCHE_PARTIELLE =
  "Recherche partielle : vos dossiers contiennent trop d’éléments pour être parcourus en entier. Titres et échéances sont tous lus ; pour le détail d’une analyse, ouvrez le dossier concerné.";
