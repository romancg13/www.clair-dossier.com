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
