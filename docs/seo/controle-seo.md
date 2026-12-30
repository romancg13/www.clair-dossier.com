# Contrôle SEO local

Une commande, à lancer avant toute mise en ligne et après toute modification d'une page publique, d'un lien, d'une redirection ou du sitemap :

```bash
npm run controle:seo
```

Elle reconstruit le site, lit le résultat dans `dist/` et rend un bilan. **Elle ne fait aucune requête réseau, n'envoie rien et ne déploie rien** : elle peut être lancée à tout moment, sur n'importe quelle branche.

Prérequis : Node 22 (comme le reste du dépôt) et Python 3.9 ou plus (`python3`), sans aucun paquet à installer.

## Ce qu'elle fait

| Étape | Outil | Ce qui est vérifié |
|---|---|---|
| 1 | `npm run build` | le build de production passe (génération des `.md`, du sitemap, typage, pré-rendu) |
| 2 | `scripts/seo/seo_check.py` | `robots.txt` présent, ouvert, qui déclare le sitemap ; chaque adresse du sitemap existe, reste indexable et porte une canonique absolue égale à elle-même ; titre, description, H1 unique, langue, viewport ; Open Graph ; JSON-LD valide ; liens internes cassés ; pages orphelines ou absentes du sitemap ; titres et descriptions en double |
| 2 bis | `scripts/seo/regles-bloquantes.mjs` | canonique absente ou vers une autre page, titre en double, H1 absent ou multiple, description absente : bloquants sur ce site ; `noindex` exigé sur `/connexion/`, `/inscription/`, `/compte/`, `/dossier/nouveau/`, `/admin/`, `spa-shell.html` et `404.html` |
| 3 | `scripts/seo/liens-dist.mjs` | barre finale sur chaque lien public ; ancres présentes dans le HTML pré-rendu ; aucun lien vers une ancienne adresse ou vers `/demo` ; redirections de `deploy/vercel-production/vercel.json` permanentes, directes, vers une page qui existe, en accord avec les pages de repli du build ; sitemap sans adresse redirigée |
| 4 | bilan | `rapports-seo/bilan.md` (à lire) et `rapports-seo/bilan.json` (pour un outil) |

Les étapes 2 et 3 s'exécutent toutes les deux, même si la première échoue : le bilan est toujours complet.

## Lire le résultat

- **Code de sortie 0** et « Bilan : réussi » : aucune erreur. Les alertes sont listées, elles ne bloquent pas.
- **Code de sortie 1** et « Bilan : échec » : au moins une erreur. Chaque ligne donne le code du problème, la page et le détail.
- **Code de sortie 2** : `python3` est introuvable.

Fichiers écrits dans `rapports-seo/` (dossier ignoré par Git, régénéré à chaque exécution) :

| Fichier | Contenu |
|---|---|
| `bilan.md`, `bilan.json` | synthèse des deux contrôles, commit contrôlé, verdict |
| `controle.md`, `controle.json` | détail du contrôle des pages (faits relevés par page, informations comprises) |
| `liens.json` | détail du contrôle des liens et des redirections |

Le build régénère le fichier suivi `public/sitemap.xml` (dates du jour). La commande le remet dans l'état où elle l'a trouvé : elle ne laisse aucune modification dans l'arbre de travail. Le sitemap servi est `dist/sitemap.xml`.

## Corriger une erreur

| Code | Sens | Correction |
|---|---|---|
| `LIEN_SANS_BARRE` | lien interne sans barre finale : redirection à chaque clic | écrire le lien avec `internalHref()` (`src/lib/seo.tsx`) |
| `LIEN_CASSE`, `LIEN_INTERNE_CASSE` | le lien ne mène à aucune page du build | corriger l'adresse, ou déclarer la route dans `src/data/routes.ts` |
| `LIEN_VERS_REDIRECTION` | lien vers une ancienne adresse | lier l'adresse finale |
| `ANCRE_ABSENTE` | `#ancre` sans élément `id` correspondant dans le HTML pré-rendu | corriger l'ancre ou poser l'identifiant |
| `LIEN_VERS_DEMO` | lien vers la démonstration de recette | la page n'existe pas en production : retirer le lien |
| `NOINDEX_INATTENDU` | page du sitemap en `noindex` | retirer le `noindex`, ou sortir la page du sitemap |
| `CANONICAL_*` | canonique absente, relative, ou vers une autre adresse | corriger `canonical` dans l'appel à `<Seo>` de la page |
| `SITEMAP_CANONICAL_DIFFERENTE` | la page déclare une autre adresse que la sienne | même correction |
| `TITRE_DOUBLON`, `H1_NOMBRE`, `DESCRIPTION_ABSENTE` | deux pages au même titre, H1 absent ou multiple, description absente | corriger la page concernée |
| `NOINDEX_MANQUANT`, `COQUILLE_ABSENTE` | écran privé ou coquille indexable, ou absent du build | corriger `scripts/prerender.ts` ou `PRIVATE_PATH_PREFIXES` (`src/lib/seo.tsx`) |
| `JSONLD_INVALIDE` | bloc JSON-LD illisible | corriger la donnée structurée de la page |
| `REDIRECTION_*`, `REPLI_SANS_REGLE` | règle de `vercel.json` et page de repli du build en désaccord, cible absente, chaîne | aligner `deploy/vercel-production/vercel.json` et `LEGACY_FEATURE_SLUGS` (`src/data/features.ts`) |
| `SITEMAP_*` | adresse du sitemap sans fichier, sans barre ou redirigée | corriger la route ou `scripts/gen-sitemap.ts` |

Ne jamais faire taire un contrôle pour faire passer la commande : une erreur se corrige, ou se discute.

## Liens tolérés

Seize liens sans barre finale viennent de fichiers réservés au propriétaire. Quatre dans les fichiers de tarifs gelés (`tests/paiements-geles.test.ts`) : `/tarifs` sur l'accueil ; `/contact`, `/contact?topic=commercial` et `/contact?plan=sur-mesure` sur `/tarifs/`. Douze dans `src/pages/LegalPage.tsx` : « Documents associés », trois liens sur chacun des quatre documents légaux. Ils sont admis à la page et au lien près (`TOLERES_FICHIERS_GELES` dans `scripts/seo/liens-dist.mjs`, même liste que `tests/liens-internes.test.ts`). Le jour où ces fichiers sont dégelés et corrigés, la commande affiche l'alerte `TOLERANCE_INUTILE` : retirer alors la ligne correspondante.

## Options

```bash
node scripts/seo/controle.mjs --sans-build                     # contrôler dist/ tel quel
node scripts/seo/controle.mjs --sans-build --dist <dossier> --rapports <dossier>
node scripts/seo/liens-dist.mjs dist                           # liens et redirections seuls
```

## Ce que ce contrôle ne voit pas

Il lit le build local, pas le site en ligne. Restent à constater après déploiement, par des lectures seules : les codes de réponse et les en-têtes réellement servis (`node scripts/check-routes.mjs <adresse> --all`), la redirection de l'apex vers `www`, les autres hôtes qui servent encore une copie du site, l'indexation dans les outils des moteurs.

`deploy/vercel-production/garde-fous.mjs` reste le contrôle du dossier prêt à déployer (sitemap, `noindex`, clés, politique de sécurité du contenu) ; `tests/liens-internes.test.ts` contrôle les liens dans les sources. La commande les complète, elle ne les remplace pas.

## Entretien

- `scripts/seo/seo_check.py` est une copie conforme d'un outil commun à plusieurs sites (version 1.0.0, bibliothèque standard seulement). Ne pas le modifier ici : remplacer le fichier entier lors d'une mise à jour. Son mode `--url` interroge un site en ligne ; la commande `controle:seo` ne l'utilise pas.
- `tests/controle-seo-liens.test.ts` prouve sur un mini-build fictif que chaque défaut contrôlé est bien détecté. Toute règle ajoutée à `liens-dist.mjs` y gagne un cas.
- Proposition de contrôle en intégration continue, non activée : `docs/seo/ci-controle-seo.yml.propose`.
