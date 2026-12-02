# Accueil « ClairDossier Ultra-Tech » — suivi

Branche `feat/homepage-ultratech-refresh`, partie de `origin/main` 62f010e (code en production le 02/12/2026). Rien n'a été poussé.

## Décisions

| Sujet | Décision | Statut |
|---|---|---|
| Promesse | Vendre le temps gagné. H1 du fondateur : « Vos documents sont déposés. Votre dossier prend forme automatiquement. » Signature : « Votre intelligence professionnelle. Votre temps retrouvé. » (H2 final). | Appliqué |
| Analyse automatique | Elle est en **pilote** (`ai_auto_gate = pilote`, journaux du 28/11). La page le dit à chaque endroit où elle la montre : dans l'introduction du hero (avant les CTA), sous les CTA (version complète, lien CGV), en tête de la démonstration et sous son temps 5, sous l'automatisation, sous ClairDossier IA, dans la FAQ, la meta description et `index.md`. Terme unique : « acceptation expresse ». | Appliqué. **À valider par Roman** : le H1 du fondateur dit « automatiquement » alors que l'analyse n'est ouverte qu'au pilote ; il est gardé tel quel en attendant. |
| Libellé « ClairDossier Ultra-Tech » | Demandé par le mandat du fondateur : gardé une fois, en pastille du hero. Retiré du surtitre final (« ClairDossier ») et du H1 de `index.md`/`page.md`, qui reprend le vrai H1 de la page. | **À valider par Roman** : nom de code interne affiché comme sous-marque (relecture). |
| CTA | « Créer un dossier » en principal. « Découvrir la démonstration » en secondaire, qui pointe vers l'ancre `#demonstration` (aucune nouvelle route). Le CTA final « Demander une démonstration » est retiré pour ne pas multiplier les CTA. | Appliqué |
| Bandeau ClairNova | Conservé tel quel : une ligne discrète, campagne DROIT10 active jusqu'au 09/11/2027, figé par `tests/campagne-droit10.test.ts`. Pas d'autre bannière supérieure, pour ne pas détourner l'attention. | Inchangé |
| Mouvement | Retirés de l'accueil : 3D (three.js), scènes épinglées de 340vh et 240vh, parallaxe, flottements, animation du H1 mot par mot. Il ne reste qu'une entrée CSS sur la carte du hero. | Appliqué |
| Démonstration | Onglets ARIA (flèches, Début, Fin), un dossier fictif daté de décembre 2026. Le temps 5 monte le **vrai** composant `DeliverablesGrid`, rendu `inert` : sans fichier derrière, aucun bouton n'est cliquable. Il n'y a donc pas eu besoin de captures de `/demo`. | Appliqué |
| Tarifs | `PricingCinematic` est réutilisé sans modification. `src/data/pricing.ts` et les liens Stripe ne sont pas touchés (`tests/paiements-geles.test.ts` est vert). | Inchangé |
| Données de `/fonctionnalites` | `demo-dossier.ts` (octobre 2026) est laissé intact, car il alimente une autre page. L'accueil a sa propre source : `demo-ultratech.ts`. | Appliqué |
| Image OG | `public/og-default.jpg` porte encore l'ancien H1. C'est l'image par défaut de tout le site, donc hors périmètre de l'accueil. | **À décider** |

## Sections : avant → après

| # | Avant (62f010e) | Après |
|---|---|---|
| 0 | Bandeau ClairNova | Identique |
| 1 | Hero : « Des documents dispersés. Un dossier clair. », 3D, parallaxe, carte « octobre 2026 » | H1 du fondateur, texte du fondateur, 2 CTA, mention pilote avec renvoi aux CGV art. 6. Carte « Analyse terminée » montrant les **six documents** et leurs formats. |
| 2 | « Trois gestes, un dossier clair » : scènes épinglées 340vh + 3D | **Démonstration du parcours** : 1 Dépôt, 2 Traitement, 3 Analyse et organisation, 4 Actualisation, 5 Consultation des résultats |
| 3 | « Cinq étapes guidées » (ChapterStructure) | **Automatisation** : « Fait automatiquement » face à « Soumis à votre accord » (envois à des tiers, validations juridiques, paiements, engagements) |
| 4 | Échéances : « Rappels automatiques : à l'étude » | **ClairDossier IA** : capacités réelles, ce qu'il ne fait jamais, échange illustratif sourcé, mention pilote |
| 5 | « Tout le dossier, sur un seul écran » (240vh, 4 états) | **Suivi des dossiers** : création guidée, une ligne d'état, onglets réels |
| 6 | Sécurité : « Rien ne part sans vous » (incomplet une fois l'IA acceptée) | **Sécurité** : cloisonnement, stockage privé, hébergement UE (Francfort), IA seulement avec votre accord (Anthropic, États-Unis), RGPD sous 30 jours |
| 7 | Tarifs gelés | Identique |
| 8 | FAQ : 4 questions, dont « 4 états cliquables » (faux) | 5 questions : ajout de l'analyse automatique (pilote), suivi corrigé |
| 9 | « Transformez vos dossiers en décisions claires », 3D | Signature + « Créer un dossier » + « Se connecter » |
| — | Pied de page, navigation, logo, couleurs, typographies | Inchangés |

Fichiers retirés, qui ne servaient qu'à l'accueil : `StoryScene.tsx`, `ChapterStructure.tsx`, `ChapterDeadlines.tsx` et `ChapterOverview.tsx`. Le module `cinematics/` reste en place, mais plus rien ne le monte. Il est toujours couvert par `tests/cinematics-quality.test.ts` et pourra être supprimé à part.

## Affirmations et preuves

| Affirmation sur l'accueil | Preuve |
|---|---|
| Création guidée en 5 étapes | `DossierFlow.tsx`, `TUNNEL_STEPS` |
| Une ligne d'état, une barre fine, le détail des 4 étapes à la demande ; « Analyse en cours — n/N pièces », « Analyse terminée », « Mise à jour en cours — vos documents restent disponibles. » | `src/components/dossier/DossierTracker.tsx` ; `packages/core/src/dossiers.ts` (`TIMELINE_STEPS`, `STEP_MESSAGES`, `STEP_NEXT_ACTIONS`) |
| Onglets : Vue d'ensemble, Pièces, Échéances, Tableau de bord, Activité | `src/pages/DossierDetail.tsx` (TABS) |
| Six documents, 13 fichiers : PDF, DOCX, XLSX, CSV, ICS ; Voir, Télécharger, Tout télécharger (.zip) | `supabase/functions/_shared/analysis-model.ts` (catalogue), `deliverables.ts`, `DeliverablesGrid.tsx` |
| Dates classées : mentionnées, calculées, à confirmer | `KIND_LABEL` (`analysis-model.ts`) |
| Chaque nouvelle pièce relance l'analyse | `STEP_MESSAGES[3]`, ETAT_FONCTIONNALITES E-11 |
| Relances = brouillons, aucun envoi | `deliverables.ts` (« BROUILLONS : aucun envoi automatique »), CGV art. 6 |
| Assistant : résumer, démarches, échéances, rechercher, comparer, relance en brouillon (le premier brouillon déjà produit par l'analyse, document « Relances e-mails » joint), six documents ; jamais d'envoi, de paiement, de suppression, de signature ou d'accès | `supabase/functions/_shared/intelligence/core.ts` (registre fermé, niveau 3 refusé) |
| L'assistant interroge l'analyse, pas le texte intégral | `docs/recette/INTELLIGENCE.md` |
| Pilote, acceptation expresse désactivable, abonnement actif ; sans acceptation, aucune lecture | migrations `20261128120000`, `20261130120000` ; `assistant/index.ts` ; CGV art. 6 (`src/data/legal.ts`) |
| Généré par IA, sans relecture humaine, sources citées, à vérifier, pas un conseil juridique | CGV art. 6 |
| Isolation par compte, stockage privé, liens signés, HTTPS | `SecurityBlock.tsx`, `Security.tsx`, `trust.ts` |
| Hébergement à Francfort | `src/data/trust.ts` (Supabase, vérifié le 28/11/2026) |
| Anthropic (États-Unis), clauses contractuelles types, uniquement si l'analyse est acceptée | `src/data/trust.ts`, `src/data/legal.ts` |
| Droits RGPD sous 30 jours | `SecurityBlock.tsx`, `faq.ts` |
| Compte gratuit, sans engagement ; JSON-LD à partir de 19 € | `pricing.ts` (gelé, non modifié) |

Volontairement absents de l'accueil :
- les chiffres de délai ou de volume, mesurés seulement sur des pièces fictives ;
- les quotas par offre (grille de recette) ;
- les rappels (création F-06 et alertes G-03 : « DV » en production, ETAT_FONCTIONNALITES.md) et les alertes par e-mail, la synchronisation d'agenda, Gmail et Outlook ;
- Max, le moteur souverain et l'OCR souverain (recette, non fusionnés) ;
- les collaborateurs, les certifications et la validation par un avocat.

`tests/home-landing.test.ts` interdit ces mentions.

## SEO

- **title** : « ClairDossier — Dossiers juridiques organisés, temps retrouvé » (60 caractères ; 74 avant). Le mot-clé « juridiques » revient dans le title.
- **description** : « ClairDossier organise vos dossiers administratifs et juridiques : pièces, échéances et résultats dans un espace privé. Analyse automatique en pilote. » (149 caractères ; 243 avant). Plus aucune analyse présentée comme acquise.
- **Titres** : un seul H1. H2 et H3 hiérarchisés, avec un H2 par section.
- **JSON-LD** :
  - `SoftwareApplication` : `applicationCategory` passe de `LegalService` (un type schema.org, pas une catégorie) à `BusinessApplication`. Le prix est inchangé (19 EUR).
  - `FAQPage` : les 5 questions affichées.
- **Inchangés** : canonical, OG (image comprise) et `Organization`/`WebSite` (`src/lib/seo.tsx`, non modifié).
- **Images** : seul le logo est une image ; ses textes alternatifs n'ont pas changé.
- **`public/index.md` et `page.md`** : régénérés par `scripts/gen-markdown.ts`. « Rappels automatiques : à l'étude » est retiré.

## Mesures (Lighthouse 12.8.2, médiane de 3 passes, serveur local gzip)

« Après » = commit fd1c3a2 ; « Final » = après corrections de la relecture (même script `mesure.mjs`, label `final`).

| | Avant (62f010e) | Après (fd1c3a2) | Final |
|---|---|---|---|
| Mobile : Performance / LCP / TBT / CLS | 85 / 3 721 ms / 9 ms / 0,0001 | 87 / 3 459 ms / 0 ms / 0,0001 | 87 / 3 471 ms / 0 ms / 0,0001 |
| Mobile : requêtes / transfert | 18 / 457,4 Ko | 17 / 453,3 Ko | 17 / 453,6 Ko |
| Ordinateur : Performance / LCP / CLS / TBT | 99 / 775 ms / 0,0002 / 0 ms | 99 / 775 ms / 0,0032 / 0 ms | 99 / 813 ms / 0,0024 / 0 ms |
| Ordinateur : requêtes / transfert (JS) | 23 / 699 Ko (475,8 Ko) | 17 / 447,4 Ko (225,3 Ko) | 17 / 447,8 Ko (225,4 Ko) |
| Accessibilité / Bonnes pratiques / SEO | 100 / 100 / 100 | 100 / 100 / 100 | 100 / 100 / 100 |

Passes finales : mobile 87 / 87 / 86 (LCP 3 471, 3 457, 3 629 ms) ; ordinateur 99 / 99 / 99 (LCP 777, 813, 778 ms). Élément LCP : le H1 dans les deux formats. Une première version de l'introduction, plus longue, devenait l'élément LCP mobile (3 631 ms, score 86) et repoussait le CTA sous le premier écran : elle a été raccourcie.

Playwright, Chrome réel (`verif-final.mjs`) : aucune erreur console ; pas de débordement horizontal à 390 px ni à 1 440 px ; un seul H1. À 390 × 844 : les six documents finissent à 749 px et le CTA principal à 829 px, tous deux dans le premier écran. Barre d'onglets de la démonstration : `scrollWidth` = `clientWidth` (316 px) aux cinq étapes, onglet actif toujours visible ; Tab depuis le panneau mène à « Centre de confiance » (plus d'arrêt sur un élément `aria-hidden`). Textes de moins de 10,8 px : 3, tous dans `PricingCinematic` (gelé) ; avant : 26.

L'écart avant/après vient surtout du retrait de three.js et des scènes, qui ne sont plus chargés sur l'accueil.

Le LCP mobile simulé reste supérieur à 2,5 s. Il est borné par le FCP (environ 2,7 s : polices et JS d'entrée communs à tout le site, donc hors périmètre de l'accueil). L'INP n'a pas été mesuré ; le TBT sert de substitut.

## Relecture du 02/12 : défauts traités

| Défaut | Suite |
|---|---|
| « Proposer un rappel » parmi les capacités (F-06 et G-03 « DV » en production) | Ligne supprimée. « Rappels automatiques : à l'étude » n'est pas repris : le test `home-landing` interdit « rappels automatiques » sur l'accueil. |
| Démonstration sans mention pilote ni mention IA | Mention en tête de section et sous le temps 5 ; « dans votre espace » → « sur un compte où l'analyse est activée » ; temps 5 : « (comptes pilotes) ». |
| Meta description, OG, `index.md` sans réserve | Nouvelle description (149 caractères), `index.md`/`page.md` régénérés. |
| Introduction du hero sans condition | « Sur les comptes ouverts au pilote, il les analyse… », avant les CTA. H1 gardé (à valider). |
| Mentions légales IA incomplètes | Carte du hero : « sans relecture humaine », « ni conseil juridique, ni acte juridique ». Sécurité : volume de l'offre, secret professionnel, « ni un cabinet d'avocats ni un service de conseil juridique ». |
| Libellé « Ultra-Tech » | Gardé une fois (mandat du fondateur), retiré ailleurs ; voir Décisions. |
| Échange de l'assistant (« Brouillon prêt ») | Reformulé selon `preparer_relance` (`core.ts`). |
| FAQ : pièce « prise en compte dès son dépôt » | « vous l'ajoutez directement depuis la page du dossier ». |
| Barre d'onglets défilante, focusable et `aria-hidden` | `flex-wrap` : plus de défilement, plus d'arrêt de focus. |
| Temps gagné absent du premier écran | Phrase ajoutée sous l'introduction, sans chiffre. |
| Six documents hors du premier écran mobile | Rangée compacte des six libellés sous `lg`. |
| « F-2026-118 » coupé au trait d'union | Gluon U+2060 après chaque trait d'union. |
| Coupures avant « ; » et dans « » | Espaces insécables dans les chaînes citées. |
| Condition du pilote répétée | Version complète : hero et FAQ ; ailleurs, une ligne. « abonnement actif » : 3 occurrences dans le texte rendu (hero, automatisation, FAQ) au lieu de 4 ; « accord exprès » : 0. |
| Icônes de la sécurité | `LockIcon`, `VaultIcon`, `EncryptionIcon`. |
| Textes de 9,6 à 9,9 px | Pastilles de format 0,68 rem, libellés mono 0,7 rem. |
| Mot-clé « juridique » absent du title et de la description | Réintroduit dans les deux. |

## Hors périmètre, signalé

- `src/data/product-status.ts` (daté du 18/09) et `public/llms.txt:71` ignorent ou contredisent l'analyse en pilote. Le lien de l'accueil vers `/etat-du-produit` est retiré.
- Le pied du panneau `IntelligencePanel.tsx:238` affiche « Réponses générées par intelligence artificielle » même en mode règles.
- `.github/workflows/surveillance.yml:42` cherche le marqueur `offre-clairnova-titre`, qui n'existe plus.
- `FaqBlock` et `PricingCinematic` utilisent `Reveal` : ils sont pré-rendus avec `opacity:0`, donc invisibles sans JavaScript. Ce sont des composants partagés ou gelés.

## Démonstration (02/12/2026)

- Build de démonstration du commit `01e8154` : base de **recette** `vqtqlctjgfjngkqzvtzx`, `noindex`, liens de paiement
  neutralisés (0 lien Stripe actif dans le HTML et le JS), fichier `CNAME` retiré, `version.json` = commit testé.
- Vérifié dans un navigateur (1440 px et 375 px) : 1 seul H1, 8 H2 rendus, 0 débordement horizontal, 0 erreur console,
  CTA « Créer un dossier » → `/inscription?next=%2Fdossier%2Fnouveau`, « Découvrir la démonstration » → `#demonstration`.
- Publication publique : Vercel refusé (`softBlock: UNPAID_INVOICE`) ; création d'un dépôt GitHub Pages public refusée
  par le garde-fou (publication soumise à l'accord explicite de Roman). Version locale complète servie en attendant.
- Publier dès accord : soit après règlement de la facture Vercel (projet dédié, voir `docs/perf/DEMO_DEPLOIEMENT.md`
  sur `perf/analyse-v1-prod`), soit sur GitHub Pages (dépôt `romancg13.github.io`, racine — le routeur n'a pas de
  `basename`, un sous-dossier casserait les liens internes).

## Déploiement ultérieur (sur accord explicite de Roman uniquement)

1. Relire la démonstration ; arbitrer le H1 « …prend forme automatiquement » (analyse encore en pilote, CGV art. 6) et la
   pastille « ClairDossier Ultra-Tech ».
2. Ouvrir une PR `feat/homepage-ultratech-refresh` → `main` ; laisser passer `pr-checks` (typecheck, tests, build).
3. Fusionner : `deploy.yml` reconstruit et publie GitHub Pages (www.clair-dossier.com). Aucune migration, aucune
   variable, aucun secret, aucun changement Stripe.
4. Vérifier `https://www.clair-dossier.com/version.json` (commit fusionné), puis l'accueil en 1440 et 390 px.
5. Retour arrière : revert du commit de fusion sur `main` (redéploiement automatique).

## V2 — simplification des textes (02/12/2026)

Branche `feat/homepage-copy-v2`, partie de `feat/homepage-ultratech-refresh`. Mandat du fondateur : simplifier les textes **sans transformer la page**. Règle appliquée partout : un titre clair, une explication courte, un bénéfice concret ; une idée par paragraphe ; 4 points au plus par liste ; des mots simples.

Inchangés : design, couleurs, visuels, animations, ordre des sections, composants (aucune section ajoutée ni retirée). `PricingCinematic.tsx` n'est **pas** modifié : il est figé par empreinte dans `tests/paiements-geles.json` (« mettre à jour uniquement sur instruction écrite du propriétaire »), introduction comprise. Le bandeau ClairNova (figé par `tests/campagne-droit10.test.ts`) n'est pas modifié non plus.

### Mots visibles, avant → après

Mesure : texte du `<main>` de `dist/index.html` prérendu (balises, scripts et SVG retirés), même script pour les deux versions. Les réponses de la FAQ (accordéon fermé) ne sont pas dans le HTML prérendu ; elles sont comptées à part, depuis `src/data/faq.ts`.

| Section | Avant (v1) | Après (v2) | Écart |
|---|---:|---:|---:|
| Bandeau ClairNova (gelé) | 24 | 24 | 0 |
| Hero (avec la carte des six documents) | 183 | 178 | −5 (dont +27 pour l'utilité des six documents, nouvelle) |
| Démonstration | 223 | 188 | −35 |
| Automatisation | 157 | 104 | −53 |
| ClairDossier IA | 171 | 153 | −18 (les 4 échanges d'exemple sont conservés) |
| Suivi des dossiers | 87 | 72 | −15 |
| Sécurité | 132 | 120 | −12 (liens CGV et confidentialité ajoutés) |
| Tarifs (gelés) | 129 | 129 | 0 |
| FAQ, questions affichées | 121 | 113 | −8 |
| Conclusion | 22 | 41 | +19 (texte imposé par le mandat) |
| **Total `<main>`** | **1 249** | **1 122** | **−127 (−10 %)** |
| Hors blocs gelés (bandeau, tarifs) | 1 096 | 969 | −127 (−12 %) |
| Réponses des 5 questions affichées | 304 | 219 | −85 (−28 %) |
| FAQ complète `homeFaq` (questions + réponses) | 576 | 390 | −186 (−32 %) |
| **Page lue en entier (`<main>` + 5 réponses)** | **1 553** | **1 341** | **−212 (−14 %)** |

Les étapes 2 à 5 de la démonstration ne sont pas dans le HTML prérendu (onglet 1 actif) ; le message de l'étape 5 passe de 47 à 22 mots.

### Avant → après, par section

| Section | Avant | Après |
|---|---|---|
| Hero — H1 | « Vos documents sont déposés. Votre dossier prend forme automatiquement. » | « ClairDossier organise et analyse vos documents pour vous faire gagner du temps. » (règle aussi le point « à valider » sur « automatiquement ») |
| Hero — texte | Deux phrases sur la centralisation et l'analyse « sur les comptes ouverts au pilote » + « Plus de tri, de recopie ni de recherche de dates » | « Vous n'avez pas besoin d'un outil de plus. Vous avez besoin de retrouver vos dossiers plus rapidement. » (la phrase « Pièces, échéances et résultats… », redite de la carte, est retirée à la relecture) |
| Hero — pilote | Phrase longue sous les CTA | **Sur la ligne collée aux CTA** : « Compte gratuit · Sans engagement · Analyse sur abonnement, en ouverture progressive », puis « Activée compte par compte, après votre acceptation expresse (CGV, art. 6). » |
| Hero — carte | Six documents et formats ; avertissement IA de 3 phrases | Chaque document a son utilité en quelques mots (`DELIVERABLE_USE`) ; avertissement IA d'une ligne (IA, sans relecture humaine, à vérifier, ni conseil ni acte juridique) |
| Démonstration | « Du dépôt au résultat, en cinq temps. » + mention pilote répétée | « Du dépôt au résultat, en cinq étapes. » + « Si votre organisation actuelle vous fait gagner du temps, gardez-la. Si elle vous en fait perdre, découvrez ClairDossier. » ; les étapes : « Vous déposez vos documents. / ClairDossier les traite. / Les informations sont organisées. / Votre dossier est actualisé. / Vous consultez vos résultats. » |
| Automatisation | 7 tâches + 4 « soumis à votre accord » + rappel pilote | « Le travail répétitif est automatisé. » / « Vous gardez la maîtrise de vos décisions. » ; 4 points (lecture et extraction ; organisation ; actualisation ; échéances et documents) sous « Automatisé, une fois l'analyse activée » ; 4 limites : relances = brouillons, rien n'est envoyé à un tiers sans validation, aucun paiement déclenché, décisions juridiques sous le contrôle du client ou du professionnel |
| ClairDossier IA | 6 capacités | 4 usages (comprendre, retrouver, échéances, préparer une action en brouillon) ; « En pilote : réservé à certains comptes », IA, à vérifier, pas un conseil juridique ; échanges d'exemple inchangés |
| Suivi | Liste des 4 états du suivi dans la carte | « Une ligne d'état et la prochaine action à mener » (les 4 états restent dans la page dossier et dans `index.md`) |
| Sécurité | Faits longs, lien unique vers le centre de confiance | Faits raccourcis ; « transfert hors UE » nommé ; liens CGV, politique de confidentialité et centre de confiance ; « pas un cabinet d'avocats, pas de conseil juridique » dans son propre paragraphe |
| Tarifs | — | Inchangés (fichier gelé, voir plus haut) |
| FAQ | Réponses de 40 à 80 mots | Réponses de 16 à 45 mots ; la FAQ « analyse automatique » porte **la seule version complète** de la condition (pilote, abonnement actif, acceptation expresse désactivable, aucune lecture sans acceptation, Anthropic hors UE, IA sans relecture, à vérifier, pas un conseil juridique, CGV art. 6). « Jamais pénalisé à l'usage » (allégation non démontrée) est retiré. |
| Conclusion | « Votre intelligence professionnelle. Votre temps retrouvé. » + « Créer un dossier » | « Moins de temps à chercher. Plus de temps pour votre activité. », texte du mandat, « Créer mon premier dossier », « Se connecter » conservé |
| SEO | description « … Analyse automatique en pilote. » | « ClairDossier organise et analyse vos documents administratifs et juridiques pour vous faire gagner du temps. Analyse automatique en ouverture progressive. » (154 caractères) ; title inchangé ; `index.md`/`page.md` régénérés |

### Répétition de la condition du pilote

Texte rendu par les sections (hors métadonnées SEO et FAQ) : « sur abonnement » 1 fois (hero, même ligne que « Compte gratuit »), « ouverture progressive » 1 fois (hero), « acceptation expresse » 1 fois (hero) ; « abonnement actif » seulement dans la FAQ. Avant : la condition revenait dans le hero (deux fois), la démonstration (deux fois), l'automatisation et l'assistant. Restent, parce que la capacité est montrée à cet endroit (pas d'omission, art. L.121-2) : « une fois l'analyse activée » (automatisation, et étape 2 de la démonstration : « Une fois l'analyse activée, chaque pièce est lue »), « En pilote : réservé à certains comptes » (ClairDossier IA), la mention IA courte sous les documents générés (carte du hero, étape 5).

### Techniques de persuasion et loyauté

| Technique | Où | Pourquoi elle reste loyale (C. consom. L.121-1 à L.121-3) |
|---|---|---|
| Psychologie inversée douce : « Si votre organisation actuelle vous fait gagner du temps, gardez-la… » | Démonstration, une fois | Laisse explicitement le choix de ne pas changer ; aucune pression, aucune comparaison chiffrée. |
| Recadrage du besoin : « Vous n'avez pas besoin d'un outil de plus… » | Hero, une fois | Décrit un besoin, ne promet ni délai ni gain chiffré. |
| Bénéfice avant la technique | H1, conclusion | « gagner du temps », « moins de temps à chercher » : qualitatif, aucun chiffre ; le mécanisme réel (tri, extraction, échéances) est détaillé plus bas. |
| Réduction du risque perçu | « Ce qui reste entre vos mains », « Il prépare, vous décidez » | Ce sont des limites réelles du produit (registre fermé de l'assistant, relances en brouillon, aucun paiement), pas des garanties inventées. |
| Démonstration concrète | Dossier fictif, étiqueté « Démonstration » et « Données fictives » | Libellés repris du vrai produit ; rien n'est présenté comme un cas client. |
| Appel à l'action unique et clair | « Créer un dossier » / « Créer mon premier dossier » | Le compte est gratuit ; la restriction substantielle (analyse sur abonnement, en ouverture progressive) est sur la même ligne que « Compte gratuit », collée aux CTA et visible dès le premier écran à 390 × 844 — pas de fausse gratuité. |

Absents à dessein : urgence, rareté, compte à rebours, témoignages, chiffres de performance, « disponible pour tous ». `tests/home-landing.test.ts` interdit une liste de formules de pression et vérifie que chaque phrase de psychologie inversée n'apparaît qu'une fois.

### Vérifications

- `npm run typecheck` : OK. `node --import tsx --test tests/*.test.ts` : 571 tests, 571 réussis, 0 échec (après la relecture ci-dessous).
- `npm run build` : OK (36 routes prérendues) ; `public/` restauré sauf `index.md` et `page.md`, régénérés volontairement.
- Navigateur (build servi en local) : 1 H1, 8 H2, aucun débordement horizontal à 390 px ni à 1 440 px ; à 1 440 × 900, la carte du hero tient dans le premier écran (bas à 895 px).
- ~~À arbitrer~~ **Réglé à la relecture** : à 390 × 844, la ligne « Compte gratuit · Sans engagement · Analyse sur abonnement, en ouverture progressive » occupe 791–831 px (premier écran, sous les CTA) ; la phrase détaillée (acceptation expresse, CGV art. 6) suit à 847–889 px. Ordre des éléments inchangé. À 1 440 × 900 : ligne à 694–714 px, légende « Données fictives » à 884–903 px.
- Non mesuré dans cette passe : Lighthouse (le H1 passe de 10 à 12 mots, élément LCP à remesurer ; aucune ressource ajoutée).

### Relecture V2 — défauts traités (02/12/2026)

| # | Défaut relevé | Décision | Correctif |
|---|---|---|---|
| 1 | Hero : « Compte gratuit » collé aux CTA, restriction de l'analyse sous le pli à 390 px (L.121-3) | **Réel, corrigé** | Même ligne : « Compte gratuit · Sans engagement · Analyse sur abonnement, en ouverture progressive » (791–831 px à 390 × 844) ; phrase dessous raccourcie : « Activée compte par compte, après votre acceptation expresse (CGV, art. 6). » Test : la restriction est sur la ligne « Compte gratuit ». |
| 2 | Démonstration : lecture des pièces montrée sans condition (L.121-2/3) | **Réel, corrigé** | Étape 2 : « Une fois l'analyse activée, chaque pièce est lue. L'avancement affiché est réel. » (un seul qualificatif, au point où la lecture commence ; l'avertissement complet reste dans la FAQ). Test ajouté. |
| 3 | Relances : « Brouillons, jamais envoyés » trop absolu | **Réel, corrigé** | « Brouillons, jamais envoyés à votre place » |
| 4 | Automatisation : « aucune signature, aucun accord à votre place » perdu | **Réel, corrigé** sans 5e point | Carte « Décisions juridiques » : « … Rien n'est signé ni accepté à votre place. » (remplace « Une date incertaine reste « à confirmer » », information déjà portée par les échéances « à vérifier » et le document « Échéances et calendrier ») |
| 5 | ClairDossier IA : « Préparer une action » générique | **Écarté** | Libellé imposé par le mandat ; borné par l'exemple « comme une relance en brouillon » et par « Ce qu'il ne fait jamais » ; aucun rappel ni automatisation annoncé. |
| 6 | Hero et conclusion : deux phrases sans réserve | **Corrigé par 1 et 7** | Phrase du hero retirée ; la conclusion est le texte imposé par le mandat et la restriction est désormais visible dès le premier écran. |
| 7 | Baisse du texte modeste | **Partiellement** | Phrase « Pièces, échéances et résultats… » retirée (−11 mots). Les qualificatifs exigés par 1 à 4 et la consigne de 10 en reprennent une partie : `<main>` 1 249 → 1 122 (−10 %). Coupes supplémentaires (utilités à 2–3 mots, réponses FAQ hors accueil) laissées au fondateur : elles retirent de l'information. |
| 8 | « Cinq étapes » employé pour deux séquences | **Réel, corrigé** | Carte « Création guidée » : « Profil, nature, informations, pièces, récapitulatif. Vous relisez avant de valider. » Test : plus de « Cinq étapes » dans `ProductChapters.tsx`. |
| 9 | Étape 2 maladroite (« le sont ») | **Réel, corrigé** | Voir 2. |
| 10 | Consigne « Choisissez une étape » disparue | **Réel, corrigé** | Remise en fin d'introduction de la démonstration, sans changer le composant. |
| 11 | PWA : démo et v1 partagent l'origine ; le coupe-circuit de la démo aurait supprimé le service worker et le cache de la v1 | **Réel (latent), corrigé** | `pwaCleanup(base)` (`src/lib/base-path.ts`) : à la racine, comportement inchangé (toutes les portées, caches `clairdossier-*`) ; en sous-chemin, seulement la portée et les caches du préfixe. `build-v2.sh` renomme le cache de la démo `sous-chemin/clairdossier-homepage-v2-demo/hors-connexion-v1` et limite son nettoyage (activation, message `DESACTIVER`) à ce préfixe — un simple renommage aurait fait supprimer le cache de la v1 par l'activation du sw.js de la démo. Test : `tests/base-path.test.ts`. |
| 12 | Pages prérendues hors accueil : liens `href="/…"` hors préfixe | **Réel, corrigé** (build de démo seulement) | `build-v2.sh` étape 4 : tout `href`/`src="/…"` des `.html` de `dist` passe sous le préfixe (sauf `//` et chemins déjà préfixés) ; garde-fou ajusté au préfixe sans barre finale. Essai sur une copie du dist de démo précédent : 0 lien hors préfixe, `index.html` identique. |
| 13 | Légende « Données fictives » sous le pli à 1 440 × 900 | **Écarté** | Changer la mise en page de la carte serait une modification de design ; la légende commence à 884 px (visible) et le badge « Dossier de démonstration » est dans la carte. |

`build-v2.sh` est dans le dossier de travail de la session (hors dépôt), comme les builds de démo précédents ; il n'a pas été relancé (il lit un jeton dans le trousseau) : seule l'étape 4 a été exécutée sur une copie.

## V3 — cinématiques historiques réintégrées (02/12/2026)

Mandat : remettre dans la V2 validée les **vraies** cinématiques 3D du site en production (`origin/main` 62f010e), sans refonte, avec une seule séquence principale, la phrase principale et la signature de marque. Branche `feat/homepage-ultratech-v3`, partie de `b72f293` (V2).

### Composants historiques réutilisés

| Composant (origin/main) | Rôle en V3 | Adaptation |
|---|---|---|
| `cinematics/CinematicGate.tsx` | Porte unique de toute scène 3D | Inchangée, sauf l'armement : **toute** scène attend `load` + `requestIdleCallback` (première interaction sur tactile) ; une scène non-hero attend **en plus** l'approche de sa section. Avant, une scène placée juste sous le hero partait dès l'hydratation. |
| `cinematics/CinematicCanvas.tsx`, `quality/DeviceTier.ts`, `quality/QualityManager.ts`, `quality/FpsGovernor.tsx`, `hooks/*`, `camera/CameraRig.tsx`, `primitives/*` | Moteur, tiers de qualité, arrêt hors écran (`frameloop 'never'`), gouverneur de framerate, repli | Inchangés |
| `cinematics/scenes/HeroScene.tsx` | Couche 3D du hero : feuilles en profondeur autour de la carte, dolly-in, parallaxe pointeur et défilement | Inchangée ; remontée dans `HeroCinematic.tsx` comme en production (calque `pointer-events-none`, fondu au défilement, contenu en `z-10`) |
| `cinematics/scenes/StoryConvergenceScene.tsx` | Arrière-plan 3D de la séquence : champ de feuilles dispersé qui converge en pile ordonnée, puis se retire | Inchangée |
| `StoryScene.tsx` (scène épinglée des documents qui convergent) | **Séquence principale**, entre le hero et la démonstration | Reprise sur le dossier fictif V2 (`DEMO_UT`, décembre 2026) au lieu des douze pièces d'octobre ; six temps (`STORY_PHASES`) ; 220 vh au lieu de 340 ; ni le titre « Trois gestes… » ni les légendes d'origine |
| `useCinematic.ts` (`useCinematic`, `useSectionProgress`), `Stage.tsx` (`DemoBadge`), `DocumentGlyph.tsx` | Choix épinglé / statique, progression liée au défilement figée en motion réduite, badge de démonstration, pictogrammes | Inchangés |
| `cinematics/scenes.ts` | Registre | `hero` et `story` actives ; `final` désactivée (une seule séquence) ; test : toute scène active est montée par son hôte, aucune autre ne l'est |

Non repris, à dessein : `ChapterStructure`, `ChapterDeadlines`, `ChapterOverview` (textes obsolètes — « Cinq étapes guidées », démo d'octobre — et trois défilements de plus) et `FinalConvergenceScene` (deuxième séquence). Leur rôle (organisation, échéances, vue d'ensemble) est porté par les temps 3 à 6 de la séquence.

### La séquence (StoryScene)

Ordinateur (≥ 1 024 px), mouvement autorisé : scène épinglée de 220 vh, défilement natif, jamais captif.

| Temps | Progression | Ce qui bouge |
|---|---|---|
| Documents dispersés | 0 → 0,08 | Cinq pièces du dossier fictif flottent, inclinées, en dérive ; champ 3D dispersé en profondeur |
| Traitement | 0,08 → 0,26 | Les pièces se regroupent au centre ; une ligne de lecture dorée se remplit ; le champ 3D converge |
| Organisation | 0,26 → 0,43 | Le panneau « Pièces du dossier » apparaît (échelle 0,94 → 1) ; chaque pièce prend sa place |
| Analyse | 0,43 → 0,60 | Les deux échéances apparaissent avec leur nature réelle, suivie de « à vérifier » (« Date calculée, à vérifier », « Date mentionnée dans une pièce, à vérifier ») |
| Dossier actualisé | 0,60 → 0,77 | La sixième pièce (relevé bancaire, `DEMO_UT.newPieceIndex`) arrive ; « Mise à jour en cours — vos documents restent disponibles. » (libellé réel du suivi) |
| Résultats disponibles | 0,77 → 1 | Les six documents apparaissent en cascade ; « Analyse terminée » ; « Générés par intelligence artificielle : à vérifier. » |

Un rail des six temps s'allume au fil de la progression. Mobile, tablette et motion réduite : composition statique compacte (rail, six pièces dans le panneau, « Analyse terminée », « Données fictives ») ; les pièces se rangent au fil du défilement (`useSectionProgress`), état final immédiat en motion réduite ; pas de 3D pour la séquence.

### Textes

- Hero : « Vous n'avez pas besoin de mieux gérer vos dossiers. Vous avez besoin de moins avoir à les gérer. » **remplace** « Vous n'avez pas besoin d'un outil de plus… » (pas de doublon de psychologie inversée). La psychologie inversée de la démonstration (« Si votre organisation actuelle… ») est conservée, une fois.
- Conclusion : le titre devient la signature « ClairDossier — Votre intelligence professionnelle. Votre temps retrouvé. » ; l'ancien titre V2 « Moins de temps à chercher. Plus de temps pour votre activité. » est retiré (il disait la même chose), ainsi que le sur-titre « ClairDossier » (doublon). Paragraphe, « Créer mon premier dossier » et « Se connecter » conservés.
- Apostrophes typographiques (’) comme partout sur la page ; les tests comparent après normalisation.
- `public/index.md` et `public/page.md` (miroir pour les robots, `scripts/gen-markdown.ts`) : phrase principale et signature mises à jour.
- Aucun ancien texte (test) : « Des documents dispersés », « Un dossier clair », « Trois gestes », « Cinq étapes guidées », « à l'étude », « jamais automatique », « Transmission par vous », « Vos documents sont partout », « Chaque pièce trouve sa place », « octobre 2026 », « oct. 2026 », « Voir comment ça fonctionne », et pas de `SCATTERED_DOCS` / `DEMO` (démo d'octobre) dans les fichiers de l'accueil. HTML prérendu vérifié : phrase 1 fois, signature 1 fois, anciens textes 0.

### Performance et garde-fous

- LCP = H1 texte prérendu, sans animation ; CTA dans le HTML. La 3D n'est jamais importée avant `load` + inactivité (tactile : première interaction) ; `three` reste un chunk séparé (905 ko non compressés), absent de `index.html`.
- Tier `fallback` (motion réduite, économie de données, pas de WebGL2, rendu logiciel, < 2 Go) : rien n'est chargé. Vérifié à 1 440 × 900 en motion réduite : aucune requête `three-*`, pas de scène épinglée, portes `idle`. Mobile émulé (tactile) : porte du hero `idle` tant qu'il n'y a pas d'interaction.
- Rendu suspendu hors écran (`frameloop 'never'`), au plus deux contextes WebGL, gouverneur de framerate.
- Rien ne capte les clics : calques `pointer-events-none` ; vérifié par `elementFromPoint` sur « Créer un dossier » avec la 3D chargée.
- Aucun écran de chargement (porte vide, fondu de 900 ms à la première image), aucun défilement bloqué, pas de débordement horizontal à 390 px.

### Mesures V2 → V3 (Lighthouse 12.8.2, médiane de 3 passes, build de prod à la racine, serveur local gzip, `mesure.mjs`)

| | V2 (b72f293) | V3 |
|---|---|---|
| Mobile — performance (3 passes) | 87 (87, 87, 87) | 86 (86, 85, 86) |
| Mobile — LCP / FCP | 3 457 ms / 2 717 ms | 3 534 ms / 2 719 ms |
| Mobile — TBT / CLS | 0 ms / 0,0001 | 0 ms / 0,0001 |
| Mobile — JS transféré | 225 ko | 230 ko (pas de 3D : aucune interaction pendant l'audit) |
| Ordinateur — performance (3 passes) | 99 (99, 99, 99) | 99 (99, 99, 99) |
| Ordinateur — LCP / FCP | 776 ms / 547 ms | 779 ms / 549 ms |
| Ordinateur — TBT / CLS | 0 ms / 0,0002 | 0 ms / 0,0002 |
| Ordinateur — JS transféré | 225 ko | 476,5 ko (la 3D se charge après `load` + inactivité, pendant l'audit) |
| Accessibilité / bonnes pratiques / SEO | 100 / 100 / 100 | 100 / 100 / 100 |
| Élément LCP | H1 | H1 |
| Navigateur 1 440 px : LCP, CLS après défilement complet | 104 ms, 0,0002 | 112 ms, 0,0002 |
| Navigateur 390 px : LCP, CLS après défilement complet | 112 ms, 0,0001 | 76 ms, 0,0001 |
| Hauteur de page 1 440 / 390 px | 8 017 / 12 684 px | 10 558 / 13 451 px |
| Erreurs console / page | 0 | 0 |

Images par seconde (Chrome fenêtré, GPU réel Apple M4, écran 120 Hz) : 120 i/s pendant 3 s de défilement continu dans la séquence, 95e centile d'image 9–10 ms ; les deux portes passent `ready`.

Non atteint : **mobile 95+ et LCP ≤ 2,5 s**. L'écart existe déjà en V2 (87, FCP 2,7 s en simulation 4G lente, « render delay » de 3 s sur le H1 sans ressource bloquante signalée) ; la 3D ne se charge pas pendant l'audit mobile. La V3 coûte 5 ko de JS au premier chargement (+77 ms de LCP simulé, −1 point). Piste pour une passe dédiée, hors de ce mandat (elle touche `index.html`, donc toutes les pages) : le chemin du premier rendu en simulation (fonte Cormorant préchargée, CSS en ligne, scripts module).

Audit « valid-source-maps » signalé sur ordinateur en V3 (le chunk `three` n'a pas de carte de source) : informatif, score bonnes pratiques 100.

### Vérifications

- `npm run typecheck` : OK. `node --import tsx --test tests/*.test.ts` : 578 tests, 578 réussis, 0 échec.
- Tests ajoutés (`tests/home-landing.test.ts`) : phrase principale et signature exactes et uniques (hero sous le H1 et avant les CTA ; conclusion) ; anciens textes absents ; une seule scène épinglée (220 vh), six temps, données V2 ; deux portes 3D seulement (hero, séquence), conclusion statique ; aucun import statique de `three`, `@react-three/*` ni d'une scène ; armement après `load` + inactivité, IntersectionObserver, `React.lazy`, repli `fallback` ; rendu suspendu hors écran ; calques inertes ; H1 sans animation ; motion réduite → composition statique et état final. `tests/cinematics-quality.test.ts` : registre cohérent avec les hôtes ; téléphone puissant exclu en motion réduite, en économie de données, sans WebGL2 ou en rendu logiciel.
- `npm run build` : OK ; `public/` restauré sauf `index.md` et `page.md`, régénérés volontairement.

### Relecture V3 — défauts traités (02/12/2026)

| Défaut relevé | Suite |
|---|---|
| Échéances de la scène épinglée sans « à vérifier » | **Corrigé** : « Date calculée, à vérifier » / « Date mentionnée dans une pièce, à vérifier » (formule V2 de l'assistant, aucun texte nouveau). |
| Séquence sans rappel de l'acceptation expresse | Écarté : le rappel est dans le hero juste au-dessus, dans la démonstration et en entier dans la FAQ (règle V2 « une fois en haut, en entier dans la FAQ »). |
| Six résultats montrés trois fois sur ordinateur | Écarté pour cette livraison : la liste est l'aboutissement de la séquence (« Résultats disponibles ») ; choix éditorial laissé au fondateur, sans enjeu de conformité. |
| Mobile 86 / LCP 3,5 s | Écarté (existait en V2 : 87 / 3,46 s ; la 3D n'est pas chargée pendant l'audit mobile). Les pistes (sortir Supabase du bundle initial, polices) touchent l'authentification et toutes les pages : passe dédiée, hors mandat. NB : seule la police du H1 est déjà préchargée (`scripts/prerender.ts`) ; les autres sont découvertes par la CSS en ligne. |
| Épinglage long sur ordinateur | **Corrigé** : 260 → 220 vh ; « Documents dispersés » ramené de 14 % à 8 % de la course. Page à 1 440 px : 10 558 → 10 198 px. |
| Cartes coupées à 1 024 px ; rail au ras de l'en-tête | **Corrigé** : abscisses dispersées mises à l'échelle de la largeur (×0,45 à 1 024 px, ×1 dès 1 840 px, lu au montage) ; rail à `top: max(9vh, 5rem)`. Vérifié (Chrome) à 1 024×768, 1 280×720, 1 440×900, 1 920×1 080 : 0 carte hors écran en début et fin de séquence ; haut du rail à 80–97 px sous un en-tête de 65 px. |
| Avertissement `THREE.Clock` | Écarté : vient de `@react-three/fiber`, existait en production ; aucune dépendance changée. |
| `lastmod` du sitemap | Écarté : attendu ; `public/sitemap.xml` restauré après build. |
| FAQPage : 5 questions au lieu de 4 | Écarté : question visible sur la page, pas une régression. |

Mesures finales (même protocole, médiane de 3 passes) :

| | V2 (b72f293) | V3 relue |
|---|---|---|
| Mobile — performance (3 passes) | 87 (87, 87, 87) | 86 (86, 86, 86) |
| Mobile — LCP / FCP / TBT / CLS | 3 457 / 2 717 / 0 ms / 0,0001 | 3 537 / 2 722 / 0 ms / 0,0001 |
| Ordinateur — performance (3 passes) | 99 (99, 99, 99) | 99 (99, 99, 99) |
| Ordinateur — LCP / FCP / TBT / CLS | 776 / 547 / 0 ms / 0,0002 | 780 / 549 / 0 ms / 0,0002 |
| Accessibilité / bonnes pratiques / SEO | 100 / 100 / 100 | 100 / 100 / 100 |
| Élément LCP | H1 | H1 |
| Hauteur de page 1 440 / 390 px | 8 017 / 12 684 px | 10 198 / 13 451 px |
| Erreurs console / page | 0 | 0 |

Vérifications : `npm run typecheck` OK ; 578 tests, 578 réussis, 0 échec ; `npm run build` OK, `public/sitemap.xml` restauré.

## Performance finale (02/12/2026)

Protocole : Lighthouse 12.8.2 (`mesure.mjs`), mobile simulé (4G lente, CPU ×4) et ordinateur, médiane de 3 passes ; build de
production à la racine (`/`), servi en local avec gzip ; « avant » = `d6bdba7`, « après » = `d6bdba7` + cette passe, construits
chacun depuis `git archive` dans un dossier isolé (sans `.env` : Supabase non configuré, identique des deux côtés).

### Décomposition du LCP mobile (élément : le H1, texte prérendu)

| Sous-partie (simulée) | Avant | Après |
|---|---|---|
| TTFB | 452 ms | 451 ms |
| Délai de chargement de ressource | 0 ms (texte, aucune ressource) | 0 ms |
| Durée de chargement de ressource | 0 ms | 0 ms |
| Délai de rendu | 3 081 ms | 2 028 ms |
| **LCP** | **3 533 ms** | **2 479 ms** |

Le délai de rendu n'est pas une ressource bloquante classique (aucune CSS ni script bloquant : CSS en ligne, script module en fin
de `<body>`). Lighthouse simule le chargement en comptant toutes les requêtes terminées avant le premier affichage observé ; or le
script module, découvert dès l'analyse du HTML, tirait tout le JavaScript avant ce premier affichage.

Chaîne critique (requêtes terminées avant le FCP observé) :

| | Avant | Après |
|---|---|---|
| Document (HTML + CSS en ligne de 95 ko) | 31,1 ko | 31,1 ko |
| Polices (Cormorant 600 préchargée, Inter 400/500/600, JetBrains Mono 400/500) | 137 ko | 137 ko |
| JavaScript | 230 ko : `index`, `react`, `router`, `motion`, **`supabase` (55 ko)** | 2 ko : entrée + assistant de préchargement |
| Préchargements | police du H1 seulement ; aucun `modulepreload` | inchangé |

Supabase était dans le paquet initial de **toutes** les pages : `App` → `RequireAuth` → `AiAccountConsent` → `lib/ai-account` →
`lib/supabase` (import statique), malgré le chargement à la demande déjà en place dans `lib/auth.tsx`.

### Changements

- `src/components/RequireAuth.tsx` : `AiAccountConsent` chargé à la demande (`lazy` + `Suspense` local, fallback vide). Le SDK
  Supabase (55 ko compressés) ne part plus qu'avec l'espace client.
- `src/main.tsx` → entrée minimale (1,5 ko) : la feuille (toujours mise en ligne par `scripts/prerender.ts`) et un import à la
  demande de `src/boot.tsx` (l'ancien contenu de `main.tsx`, inchangé), lancé **après le premier affichage de contenu**
  (`PerformanceObserver` « paint ») ; démarrage immédiat pour une coquille vide (`/connexion`, `/compte`, 404), un onglet en
  arrière-plan ou un navigateur sans mesure du FCP ; filet à 3 s. C'est l'intention déjà écrite dans `prerender.ts` (« les chunks
  se chargent après le paint ») que la seule position du script en fin de `<body>` ne réalisait pas.
- `vite.config.ts` : l'assistant de préchargement de Vite dans son propre chunk (`preload`, 1 ko). Dans le chunk React, l'entrée
  tirerait React avant le premier affichage ; dans l'entrée, chaque import dynamique héritait de la feuille d'entrée et la
  re-téléchargeait en `<link>` (16 ko, constaté sur ordinateur à l'import de la 3D). Effet de bord utile : les chunks `admin` et
  `dossier-workspace`, qui re-téléchargeaient déjà cette feuille avant cette passe, ne le font plus.
- `tests/chargement-initial.test.ts` (3 tests, échouent sur `d6bdba7`) : entrée minimale, consentement IA à la demande, chunk
  `preload`.

Non retenu : préchargement des autres polices (consigne : seule la police du H1) ; `font-display: optional` (changerait le
rendu au premier passage) ; CSS critique par page (95 ko en ligne, gain estimé faible, risque de styles manquants pour le contenu
rendu après hydratation) ; sous-ensembles de polices supplémentaires (les sous-ensembles latins sont déjà les seuls chargés).

### Mesures avant → après

| | Avant (`d6bdba7`) | Après |
|---|---|---|
| Mobile — performance (3 passes) | 86 (86, 86, 86) | **97 (97, 97, 97)** |
| Mobile — LCP (3 passes) | 3 540 / 3 533 / 3 532 ms | **2 407 / 2 479 / 2 479 ms** |
| Mobile — FCP / Speed Index | 2 720 / 2 720 ms | 1 653 / 1 653 ms |
| Mobile — TBT / CLS | 0 ms / 0,0001 | 0 ms / 0,0001 |
| Mobile — transféré (total / JS) | 458,7 / 230,1 ko | 404,3 / 176,0 ko |
| Ordinateur — performance (3 passes) | 99 (99, 99, 99) | 100 (100, 100, 100) |
| Ordinateur — LCP / FCP / TBT / CLS | 782 / 550 / 0 ms / 0,0002 | 564 / 363 / 0 ms / 0,0002 |
| Ordinateur — JS transféré (3D comprise) | 476,6 ko | 422,5 ko |
| Accessibilité / bonnes pratiques / SEO | 100 / 100 / 100 | 100 / 100 / 100 |
| Navigateur réel non bridé 390 / 1 440 px : LCP, CLS | 60 / 84 ms, 0,0001 / 0,0002 | 48 / 88 ms, 0,0001 / 0,0002 |
| Erreurs console / page (accueil) | 0 | 0 |

Navigateur réel bridé (Chrome, 390 px, RTT 150 ms, 1,6 Mb/s, CPU ×4, 3 passes) — contrôle que l'hydratation n'est pas retardée :

| | Avant | Après |
|---|---|---|
| FCP = LCP | 512 / 484 / 480 ms | 496 / 480 / 488 ms |
| Hydratation (React attaché à `#root`) | 2 571 / 2 573 / 2 560 ms | **2 202 / 2 204 / 2 214 ms** |
| Événement `load` | 2 517 / 2 513 / 2 508 ms | 1 252 / 1 267 / 1 277 ms |

Le gain Lighthouse vient surtout de la manière dont la simulation compte le JavaScript découvert tôt ; en navigateur réel, le
premier affichage était déjà rapide et reste identique, l'application s'hydrate ~360 ms plus tôt (Supabase en moins) et la page
finit de charger deux fois plus vite. Reste du délai de rendu simulé : les 5 polices non préchargées (137 ko avec Cormorant) ;
l'expérience « sans autre police que Cormorant » donne FCP 0,8 s, mais changerait le rendu. Piste hors de ce chantier :
`public/apple-touch-icon.png` (42 ko, demandé par Chrome avant le LCP observé).

### Vérifications

- `npm run typecheck` : OK. `node --import tsx --test tests/*.test.ts` : 614 tests, 614 réussis (dont 4 ajoutés en parallèle par
  un autre chantier). `node tests/sql/migrations.pglite.mjs` : 185 réussis, 0 échec.
- Parcours (Playwright, Chrome) sur le build « après » : `/` (390 et 1 440 px ; menu mobile ouvert au clic), `/tarifs/`,
  `/fonctionnalites/`, `/contact/`, `/securite/`, `/blog/` hydratés ; `/connexion` et `/inscription` (formulaires rendus),
  `/compte` (espace rendu), URL inconnue (page 404) ; messages console identiques à « avant » (avertissement `THREE.Clock`
  connu ; une ressource 404 sur `/securite/` ; appels Supabase refusés par la CSP sur `/compte` dans ce build sans `.env`).
- Aucune requête `three-*` ni `supabase-*` avant le premier affichage ; `index.html` sans `modulepreload`, une seule police
  préchargée ; le chunk `three` reste importé à la demande.
- Non vérifié : session réelle (connexion Supabase distante interdite dans ce chantier) — le consentement IA chargé à la demande
  n'a été vérifié que par le typage et le test statique.
