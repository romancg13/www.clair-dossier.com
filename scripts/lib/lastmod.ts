/**
 * Date <lastmod> du sitemap : dernier commit qui a réellement changé le
 * contenu d'une page — pas le dernier commit qui a touché ses fichiers.
 *
 * Sans ce tri, un commit purement technique (barres finales des liens,
 * balises <title> et description, performance) redate d'un coup toutes les
 * pages dont il touche les sources : le sitemap annonce alors des mises à
 * jour qui n'ont pas eu lieu.
 *
 * Deux moyens d'écarter un commit :
 *   1. le message du commit porte la ligne « Sitemap-Lastmod: ignorer »
 *      (écarté par git lui-même : `--invert-grep --grep`, voir
 *      scripts/gen-sitemap.ts) — à poser sur tout commit sans changement de
 *      contenu. Cette ligne disparaît si la branche est fusionnée par
 *      écrasement (squash) : intégrer par commit de fusion ou par `git am` ;
 *   2. le commit est inscrit ci-dessous, fichier par fichier : il n'est écarté
 *      pour une page que si TOUS les fichiers qu'il touche parmi les sources
 *      de cette page y figurent. Un commit mixte reste donc compté pour les
 *      pages dont il a changé le contenu.
 *
 * Une erreur de classement donne une date trop ancienne, jamais une date
 * gonflée. En cas de doute sur un commit : ne pas l'inscrire.
 */
export const MARQUE_IGNORER = 'Sitemap-Lastmod: ignorer';

export const COMMITS_SANS_CHANGEMENT_DE_CONTENU: Readonly<Record<string, readonly string[]>> = {
  // 02/12/2026 — « fix(seo): titres et descriptions bornés… » : dans ces
  // fichiers, seules les balises <title> et description changent (vérifié
  // par `git show b7bcc0c -- <fichier>`). Les articles du Journal, dont les
  // liens « à lire ensuite » changent, ne sont pas inscrits.
  b7bcc0cf58052bc7d2e121e4a064463ed02847a3: [
    'src/data/features.ts',
    'src/data/legal.ts',
    'src/data/segments.ts',
    'src/pages/FeatureDetail.tsx',
    'src/pages/FeaturesIndex.tsx',
    'src/pages/ProductStatus.tsx',
    'src/pages/Security.tsx',
  ],
  // 02/12/2026 — « fix: corrections de relecture de la release… » : une
  // description de page et le retrait d'un effet d'apparition (performance).
  // Le même commit change un texte visible de l'accueil
  // (src/components/sections/SecurityBlock.tsx) : non inscrit.
  '59538242a9ce9d895c903f318ac6a8897ea43a5c': ['src/data/segments.ts', 'src/pages/SegmentPage.tsx'],
};

/**
 * `journal` : sortie de
 *   git log --format=%x00%H%x09%cI --name-only [--invert-grep --grep=…] -- <sources>
 * (un bloc par commit, du plus récent au plus ancien : « \0<empreinte>\t<date ISO> »
 * puis un fichier par ligne). Rend la date (AAAA-MM-JJ) du premier commit qui
 * n'est pas écarté, ou undefined.
 */
export function dateDernierChangementDeContenu(
  journal: string,
  sansChangement: Readonly<Record<string, readonly string[]>> = COMMITS_SANS_CHANGEMENT_DE_CONTENU,
): string | undefined {
  for (const bloc of journal.split('\0')) {
    const [entete, ...reste] = bloc.split('\n');
    const [empreinte, iso] = (entete ?? '').trim().split('\t');
    if (!empreinte || !iso) continue;
    const fichiers = reste.map((f) => f.trim()).filter(Boolean);
    const neutres = sansChangement[empreinte];
    // Un commit sans fichier listé (fusion) n'est jamais écarté : on ne sait pas ce qu'il change.
    if (neutres && fichiers.length > 0 && fichiers.every((f) => neutres.includes(f))) continue;
    return iso.slice(0, 10);
  }
  return undefined;
}
