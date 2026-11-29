# État de reprise — recette ClairDossier (V6 → V14)

Mis à jour : 2026-11-29 (section « État de reprise au 29/11/2026 — production GELÉE » ci-dessous ; le reste du fichier est l'historique) · état du 2026-11-25 : PR #70 **fusionnée** (production `85bbb4e`) · travaux V6 : branche `claude/clairdossier-optimization-85z7y5`, PR brouillon #71, NON fusionnée · commit déployé : voir `ETAT_FONCTIONNALITES.md`.
Source unique de l'état de chaque fonctionnalité : `ETAT_FONCTIONNALITES.md` (122 lignes, synthèse calculée). Sécurité de la production : `SECURITE_ISOLATION.md`.
Production : site inchangé depuis la fusion ; base : correctif `20261125150000` et supervision `20261125140000` appliqués le 26/11 (section « Production Supabase — 26/11 »). Aucun paiement. Appels d'API payants : recette uniquement (clé installée le 25/11), environ 1,41 € de lecture (plafond 1,50 €) et environ 0,2 USD d'assistant — total ≈ 1,75 USD sur 2 autorisés.
Décisions du propriétaire (25/11, V12) : budget IA +0,60 USD accordé ; Supabase de recette : rester en local ; correctif de production 20261125150000 : PRÉ-AUTORISÉ s'il manque, après sauvegarde (accès à l'organisation toujours absent) ; Stripe bac à sable : différé.

Légende : VÉRIFIÉ EN LOCAL · VÉRIFIÉ SUR RECETTE HÉBERGÉE · IMPLÉMENTÉ NON TESTÉ · SIMULÉ · BLOQUÉ · DIFFÉRÉ.

## État de reprise au 29/11/2026 — production GELÉE

À lire en premier. Journal daté et niveaux de preuve : `MANDAT_FINAL_V20.md` (lignes du 29/11 et section
« Interventions humaines obligatoires »). Matrice : `ETAT_FONCTIONNALITES.md` (176 lignes). Mesures avant → après :
`SIMPLIFICATION_MESURES.md`.

| Point | État au 29/11 |
|---|---|
| Production | **gelée par décision du fondateur le 29/11** : commit `62f010e`, migrations jusqu'à `20261130170000`, interrupteur d'analyse « pilote » (deux comptes de test fictifs). Jeton d'accès temporaire à la base révoqué. Aucune fusion, aucune migration, aucun secret modifié depuis. Aucun agent n'a d'accès réseau à Supabase, Stripe ou une API payante |
| Branche de travail | `feat/v20-suite`, **non poussée, sans PR**. Commit de tête : le lire par `git log -1` (`ee1ab6f` à l'écriture de cette section ; un chantier d'assemblage de la démonstration committe à la suite) |
| Contenu de la branche | 36 commits depuis `62f010e` : six chantiers V20 (collaborateurs, notifications poussées, pièces identiques et synthèse par lots, recherche et heure des automatisations, dépôt reprenable / partage / suppression de compte, plafonds par offre), corrections de sécurité après quatre relectures adverses, continuité fournisseur, commandes rapides, Mon compte « dossiers d'abord », création en 2 étapes, page dossier en 3 onglets, pages publiques allégées, catalogue sur devis, socle et moteur de démonstration, dossier de conformité |
| Migrations de la branche | `20261201120000` → `20261201170000` et `20261202110000`, chacune avec son retour arrière dans `supabase/rollback/` ; **installées nulle part** (corrigeables en place) |
| Tests | 712 unitaires et 255 SQL (PGlite) verts avant l'assemblage de la démonstration ; à relancer sur le commit de tête : `node --import tsx --test tests/*.test.ts`, `npm run typecheck`, `node tests/sql/migrations.pglite.mjs`, `node tests/sql/etat-dossiers.pglite.mjs` |
| Fichiers parasites | les fichiers non suivis dont le nom contient « 2. » ou « 3. » (copies du système de fichiers) : ne pas les committer |

### Reconstruire la démonstration

Détail : `DEMO.md` (socle) et `DEMO_MOTEUR.md` (moteur). Aucune variable Supabase n'est lue ; l'adresse du
serveur est `https://demo.invalid`.

```
npm run build:demo                       # build complet + image de la base embarquée + 17 contrôles (≈ 1 min)
node scripts/demo/servir.mjs --port=4317 # http://localhost:4317/demonstration
node --import tsx scripts/demo/verifier.mjs   # recontrôle l'image construite
git restore public/sitemap.xml           # le build le régénère : ne pas le committer, ni les public/*.md
```

Dans le bac à sable, le build et le serveur local échouent sur « Operation not permitted » (tube de `tsx`,
ouverture de port) : les relancer hors bac à sable. `vite preview` ne convient pas (erreur React 418 sur
`/demonstration`). Hébergement : `scripts/vercel-build.mjs` avec `CLAIRDOSSIER_DEMO_COMPLETE=1` ; **le déploiement
est fait par l'orchestrateur**, pas par un agent de chantier. Le build de production (sans drapeau) doit rester
sans trace de `src/demo` ni de PGlite : vérifié par `tests/demo-build.test.ts`.

### Ce qui reste sur la branche

1. Brancher le moteur de démonstration sur le socle (`brancherMoteurDemo`, `seedDossiers` dans
   `src/demo/extensions.ts` et `src/demo/seed/index.ts`) — en cours le 29/11 dans un autre chantier ; puis rejouer
   dans un navigateur : dépôt → lecture → six documents, et la lecture d'un PDF.
2. Rejouer à l'écran, dans la démonstration, ce qui n'a été prouvé que par tests : page dossier en 3 onglets,
   commandes rapides, collaborateurs, demande de devis (envoi, annulation, console), heure des automatisations.
3. Défaut lu dans le code (`ee1ab6f`) : la proposition « Renommer en … ? » ne se déclenche pas — la création écrit
   `titre_provisoire = "oui"` (`src/lib/dossier-auto.ts`), la page dossier attend `true` ou `"true"`
   (`src/lib/espace-dossier.ts`).
4. Aligner les textes qui décrivent encore un parcours en 5 étapes ou les anciens onglets (`src/data/faq.ts`,
   `statuses.ts`, `features.ts`, `product-status.ts`, `workspaces.ts`, `public/*.md` par `npm run gen:md`,
   `packages/core` `STEP_MESSAGES`, application mobile).
5. Relancer les suites complètes sur le commit de tête, puis `npm run build` (production) et le contrôle de `dist/`.

### Ce qui attend la validation du fondateur

- Levée du gel, puis exécution de `PLAN_MISE_EN_PRODUCTION.md` avec Gérard : **d'abord le correctif du chemin de
  fichier** (défaut critique déjà présent en production, non exploitable en « pilote »), sauvegarde avant chaque
  migration, quinze contrôles avec les deux comptes de test, interrupteur laissé sur « pilote ».
- Les dix interventions humaines de `MANDAT_FINAL_V20.md` (moyen de paiement du fournisseur d'IA avant le 23/12,
  impayé de l'hébergeur de prévisualisation, écart de plafond, AIPD et avis du conseil, textes juridiques,
  « 1 utilisateur », clé Resend, second facteur, opérations Supabase, appareils réels).
- Le regroupement de la page dossier en 3 onglets (contraire à `docs/MASTER_PROMPT.md` II.7.3 sans son accord).
- Retour arrière : la branche n'est ni poussée ni fusionnée ; la production n'a pas bougé. Abandonner la branche
  suffit.

## V17 — 28/11/2026 (après transfert, exécuté par Claude Code via Chrome)

| Étape | Statut | Preuve |
|---|---|---|
| Transfert | **FAIT** : projet `clair-dossier` (`buzgokfmxpmyceppvjpp`, eu-central-1) dans « ClairDossier Production » (Pro), fondateur Owner, Gérard membre | tableau de bord |
| Sauvegarde avant écriture | sauvegardes physiques quotidiennes Pro, dernière 28/11 05:29 UTC (base ; Storage non inclus, non touché) | Database → Backups |
| État base | 27 comptes, 15 dossiers, 353 pièces ; correctif 3/3 ; `clairdossier-automatisations` `7 * * * *`, 24 passages réussis / 0 échec sur 24 h ; `20261126120000` dans l'historique | SQL (lecture) |
| `dossier_is_closed` | **INSTALLÉE** (`20261126100000`, transaction, ligne d'historique) ; anon/authenticated sans droit d'exécution | SQL |
| Reflet Stripe | **FAIT** : 1 ligne `subscriptions` (sub_1UGi6X…, `business-pme-20`, active, échéance 17/12/2026), rattachement par e-mail unique (simulation puis écriture, garde-fou d'ambiguïté) ; 3 `incomplete_expired` ignorés ; le compte abonné avait déjà une dérogation illimitée → `client_subscription_active` : 1/27, inchangé | SQL, MCP Stripe lecture |
| Clé Stripe | **CRÉÉE** « ClairDossier synchro lecture seule » (Customers, Subscriptions, Products, Prices : Lecture ; reste Aucune) → secret Supabase `STRIPE_SECRET_KEY` posé par copier-coller navigateur (valeur jamais affichée) | Stripe, Supabase Secrets |
| Webhook Stripe | **CRÉÉ** `we_1UgoUmEpkxd8UInh4Z7QHTaT` « clairdossier-abonnements », instantané, API 2026-04-22.dahlia, 6 événements, URL `…/functions/v1/stripe-webhook` | Stripe Workbench |
| `STRIPE_WEBHOOK_SECRET` | **POSÉ** par le fondateur (28/11) ; fonction : sans signature → 400 `missing_signature`, signature fausse → 400 `invalid_signature` ; première livraison réelle de Stripe : à lire au prochain événement (aucune transaction de test) | sonde HTTP |
| PR #73 + `VITE_INTELLIGENCE=1` | **DÉPLOYÉ** sur accord du fondateur (28/11) : variable de dépôt posée, PR fusionnée (`4f45991`), workflow Pages réussi ; `version.json` = `4f45991` ; `surveillance-site.mjs` : aucune action requise (12 routes, routes app 200 + noindex, liens de paiement conformes) ; parcours connecté en production : NON TESTÉ (pas de connexion par mot de passe côté Claude) | GitHub Actions, domaine |
| Moteur IA, messagerie | non activés ; **dossier unique de validation : `docs/ia/DOSSIER_ACTIVATION_IA.md`** (juridique A1–A7, Anthropic, budget proposé 20 €/mois global · 12 €/compte · 25 USD chez le fournisseur, hébergement GitHub Pages à revoir) ; assistant à modèle en production : non développé ; `RESEND_API_KEY` déjà présent en secret (17/06) | — |
| PR #74 | **DÉPLOYÉE** sur autorisation explicite (28/11, `56087ea`) : l'assistant sans analyse compte les pièces et dit que l'analyse automatique n'est pas activée (plus de « je m'occupe du reste ») ; surveillance : aucune action requise | GitHub Actions, domaine |
| PR #75 — pilote IA | **DÉPLOYÉE** sur autorisation explicite (28/11, `11a7137`) : variable `VITE_AI_ENGINE=1` ; migrations `20261118120000`, `20261128120000`, `20261128130000` appliquées (transactions + historique) ; fonction `assistant` déployée (401 anonyme), plafonds 5 USD global / 1 USD par compte ; dérogation pilote du compte admin (30 j, 200 pages, 50 actions, journalisée) ; interrupteur **pilote** (1 seul compte autorisé) ; surveillance : aucune action requise. Test réel sur pièces fictives : en attente du fondateur. Jeton Supabase limité au projet (24 h) conservé pour la vérification, à révoquer ensuite | Supabase, GitHub Actions |
| PR #76 — autopilote (V18) | **DÉPLOYÉE** (28/11, `d33f5ba`, mandat V18 : accords juridique, financier et de mise en production du fondateur consignés, plafonds existants conservés). Incident du pilote : archive ZIP renommée en .pdf → analyse vide (`data = {}`) → l'assistant plantait au rendu (page « erreur inattendue »). Corrigé : `usableAnalysis`, `SectionBoundary`, dépôt d'archive ZIP ouvert dans le navigateur, suivi monté sur tous les onglets (5 s), rafraîchissement dès la première publication. Migration `20261129120000` appliquée : réveil du worker par pg_net (60 ms constatés), synthèse dès la dernière lecture, publication automatique par défaut. **Test réel en production (3 pièces fictives, dossier pilote, sans clic)** : lectures 11,3 s, analyse + 13 fichiers des six rendus publiés à 35,2 s, 1 échéance créée, coût 8,21 c€ (Sonnet 5.5) ; titulaire : 13 livrables visibles ; autre compte : 0 document, 0 analyse, 0 fichier (rôles simulés, transaction annulée). Avant : 24 s de file + 90 s de différé + cron (≈ 2 min 30 sans résultat). NON TESTÉ : écran authentifié (dépôt par le site, ZIP, assistant avec modèle) — à faire par le fondateur. Jetons Supabase révoqués | Supabase, GitHub Actions |
| PR #77 — ouverture à tous | **FAIT** (28/11, instruction du fondateur « Oui, ouvre à tous »). Textes publiés (`ee5f306`) : CGV art. 6 (acceptation unique par compte, désactivable), confidentialité (Anthropic, États-Unis, clauses contractuelles types de son accord de traitement, pas d'entraînement, suppression sous 30 j — pages officielles consultées le 28/11), registre des sous-traitants, 22 passages alignés (site, articles, llms.txt, mobile), Supabase à Francfort. Interrupteur `ai_auto_gate` = **ouvert** (journal d'audit). État : 27 comptes, 2 éligibles (fondateur + 1 abonné), 1 acceptation (fondateur), 0 analyse lancée sans acceptation. Rien n'est lu tant qu'un client n'a pas accepté dans la fenêtre proposée à sa connexion. À FAIRE (fondateur) : moyen de paiement et crédits Anthropic avant le 23/12 ; AIPD à signer ; relecture d'avocat recommandée (secret professionnel) ; informer le client abonné. Retour arrière : interrupteur → fermé (console « IA privée »), coupe-circuit immédiat | Supabase, GitHub Actions |
| PR #78 + essais réels (V18, finalisation) | **DÉPLOYÉE** (28/11, `b643969`) : premiers résultats pièce par pièce à l'écran, pièces non lues nommées, bloc « Autres documents » vide masqué au client, suivi toutes les 3 s ; `ai-worker` redéployé (routage rapide `AI_MODEL_EXTRACT_FAST` présent mais **désactivé** : essai Haiku 5.5 sur 15 pièces fictives = dates et montants identiques, 19 références perdues sur 24, pas plus rapide → secret retiré). **Parcours réel authentifié** (comptes de test fictifs A/B, lien de connexion à usage unique, RLS) : 4 pièces dont 1 corrompue → premier résultat 7,5 s, 13 documents publiés à 41 s, 9,4 c€ ; 1 pièce 15 s (2,5 c€) ; 10 pièces 30 s (15 c€) ; 50 pièces 87 s (73 c€) ; assistant avec modèle : 200 en 6,9 s, vu à l'écran ; isolation : 0 ligne, 400, 403, 404 ; compte sans abonnement : aucun travail créé. Coût total des essais du jour ≈ 1,3 €. **Interrupteur remis en « pilote »** (clause de protection du mandat de finalisation) : réouverture en un clic dans la console « IA privée ». Défaut vu à l'écran et corrigé dans la PR suivante : astérisques du gras affichés dans les réponses de l'assistant. Restent : AIPD à signer (`docs/ia/AIPD.md`), avis d'avocat (secret professionnel), moyen de paiement Anthropic avant le 23/12, plafond par compte (12 €) inférieur au coût d'un quota plein dès l'offre PME 50, réponses progressives de l'assistant (non développées), 250 pièces et ZIP à l'écran non testés, messagerie entrante non installée. Comptes de test conservés (exception de 3 jours), jeton Supabase révoqué | Supabase, GitHub Actions, navigateur intégré |
| Mandat V20 — PR #80 et #81 | **DÉPLOYÉES** (28/11, `f1e2e6a`). Référence de reprise : `docs/recette/MANDAT_FINAL_V20.md` (journal daté, preuves, autorisations). En production : migrations `20261118130000` et `20261130120000` → `20261130170000` ; fonctions `ai-worker`, `assistant`, `stripe-webhook` (inchangée), `stripe-reconcile`, `email-inbound`, `notify-lead`, `delete-account` ; quatre tâches planifiées. Interrupteur **« pilote »** avec liste de comptes (les deux comptes de test fictifs) ; bornes du moteur 10 travaux / 8 par compte. Mesuré : 10 pièces 24,7 s, 50 pièces 55,1 s, 250 pièces 99 s après dépôt (3,31 €) ; assistant en flux à l'écran ; automatisation exécutée navigateur fermé ; audit de sécurité (21 constats) corrigé et vérifié. **Restent au fondateur** : signer l'AIPD et obtenir l'avis d'avocat avant d'ouvrir à des clients ; moyen de paiement Anthropic avant le 23/12 ; facture Vercel impayée (44,01 $) ; créer la clé Resend « clairdossier-reception » (code envoyé par e-mail) pour finir la réception par e-mail ; enrôler son second facteur ; (promesses publiques non tenues : corrigées le 29/11, PR #83, `3b44ff1`, prix et liens inchangés) ; plafond de 12 € par compte. **Restent à Gérard** : taille de calcul Micro, Postgres 17.12, test de restauration (`DOSSIER_GERARD.md`). Jeton Supabase révoqué | Supabase, GitHub Actions, Resend, navigateur intégré |

## V14 — reprise du 28/11/2026 (état réel relu, lecture seule)

| Point | Constat du 28/11 | Source |
|---|---|---|
| Site | `main` = `3518a69` (PR #71 fusionnée) ; bundle servi sans `VITE_INTELLIGENCE` | git, bundle www.clair-dossier.com |
| PR #73 | ouverte, brouillon, `mergeable_state: clean`, contrôle « verifier » réussi ; 2 fichiers | GitHub |
| `20261126120000` | **installée en production** : `assistant_preferences`, `assistant_turns`, `client_automations`, `client_automation_runs`, `client_notifications` répondent 200 (clé publique, aucune ligne lue) | sonde REST anonyme |
| `dossier_is_closed` | À CONFIRMER : PGRST202 en anonyme, compatible avec l'absence OU avec le retrait des droits publics (`20261126100000`) | sonde REST |
| `stripe-webhook` | déployée, 500 `WORKER_ERROR` (secrets absents, inerte) | sonde |
| Stripe LIVE | 0 webhook ; 1 abonnement actif (PME 20, 49 €/mois), 3 `incomplete_expired` — inchangé | MCP Stripe, lecture seule |
| Supabase du fondateur | org « ClairDossier » (`rdbjcxaeacuphpzujann`, Free) : 2 projets actifs (gojuris-cabinet, roman-gomes-console), 2 en pause ; production absente | MCP Supabase |
| Transfert | décision du fondateur : nouvelle org **« ClairDossier Production », offre Pro** (25 USD/mois) ; procédure et message pour Gérard : `DOSSIER_GERARD.md`, volet 3 | — |
| Chrome | connecté ; **non authentifié** sur supabase.com | Claude in Chrome |

| Organisation d'arrivée | **créée le 28/11** : « ClairDossier Production » (`sfdbmfppcoysqftycoav`), offre **Pro**, plafond de dépense activé, 1 membre (fondateur, Owner), 0 projet ; MFA du compte non activée (recommandée) ; invisible du MCP Supabase de la session (réautorisation à prévoir) | tableau de bord Supabase, Chrome |
| Accès du fondateur à la production | **aucun** : son compte Chrome reçoit « You do not have access to this project » ; les travaux du 26/11 ont été faits depuis le poste de Gérard (auteur `fouzi`). Sans transfert, aucune voie ne conserve les données | Chrome, `git log` |
| Bloquant unique | invitation de Gérard (son e-mail Supabase, confirmé par le fondateur) + son clic « Transfer project ». Tout le reste suit sans lui. Pas de déploiement de la PR #73 avant le reflet Stripe : l'unique abonné payant perdrait l'accès à l'espace enrichi (régression) | — |
| Gérard | invitation Supabase **envoyée le 28/11** sur instruction du fondateur (rôle Developer, statut INVITED) ; reste : acceptation + « Transfer project » (message : `DOSSIER_GERARD.md` volet 3, à envoyer par le fondateur) ; décision du fondateur (28/11) : Gérard **reste membre** (Developer) après le transfert ; ne pas le retirer | tableau de bord Supabase |

Tout le reste du mandat V14 (reflet Stripe, secrets du webhook, `dossier_is_closed`, moteur IA, Resend) dépend
d'un accès au projet de production : il suit le transfert. Prochaine action : connexion du fondateur à
Supabase dans Chrome → création de l'organisation (carte saisie par le fondateur) → invitation de Gérard.

## Travaux V6 (2026-11-25)

| Lot | Statut | Preuve |
|---|---|---|
| Diagnostic d'isolation en lecture seule pour la production | VÉRIFIÉ EN LOCAL · production BLOQUÉ (aucun accès) | `supabase/verification/`, 118 tests SQL |
| Centre d'actions multidossiers, préférences de l'assistant | VÉRIFIÉ SUR RECETTE | `tests/recette-pilotage.test.ts`, `captures/v6-recette-compte.png` |
| « Depuis votre dernière visite », coupe-circuit, alertes de budget 70/90/100 % | VÉRIFIÉ EN LOCAL | idem, `tests/recette-assistant.test.ts` (16) |
| Premier résultat plus tôt (exécuteur, accès au stockage, sondage adaptatif) | VÉRIFIÉ SUR RECETTE : 15 s (premier résultat), 23 s (six rendus) contre 37–39 s | `tests/recette-performance.test.ts`, `scripts/recette/latence.ts` |
| Preuve de passage du planificateur | VÉRIFIÉ EN LOCAL ; recette : automatisation quotidienne créée, passage du 26/11 07:05 UTC à lire | `/api/planificateur` |
| Évaluation continue du moteur ; correctif « partie inventée » | VÉRIFIÉ EN LOCAL (exactitude 100 %, citations 100 %) | `npm run ia:evaluation`, `tests/evaluation-moteur.test.ts` |
| Rentabilité : gros consommateur, seuil, croissance, avec/sans crédits | VÉRIFIÉ EN LOCAL (consommations ESTIMÉES) | `RENTABILITE.md` |
| Capacité 10 → 250 fichiers et 20 × 250 | VÉRIFIÉ EN LOCAL ; recette hébergée : NON TESTÉ | `CAPACITE.md`, `mesures/` ; correctif du rendu « Résumé » (288 s → 14 s à 250 fichiers) |
| Build de production contrôlé, procédure de mise en production | VÉRIFIÉ EN LOCAL, non exécutée | `DEPLOIEMENT_PRODUCTION.md` |
| Exécution par le planificateur hébergé, navigateur fermé | VÉRIFIÉ SUR RECETTE : passage du 25/11 à 16:10:36 UTC, 1 automatisation exécutée | `/api/planificateur`, preuve d'exécution datée |
| Application installable (PWA) | VÉRIFIÉ EN LOCAL et par émulation sur la recette ; aucun appareil physique | `PWA.md`, `tests/pwa.test.ts` |
| Clé API Claude, Supabase de production, Stripe bac à sable, OAuth Gmail/Outlook | BLOQUÉ | actions propriétaire ci-dessous |

Tests : 467 unitaires, 118 SQL, typecheck site + recette, build recette OK.

## Environnements (une seule branche, un seul build : `scripts/vercel-build.mjs`)

| URL | Rôle | Contenu |
|---|---|---|
| https://clairdossier-preview.vercel.app/demo | **URL de validation** | Démonstration fictive publique : dossier simplifié, six résultats, ClairDossier IA |
| https://clairdossier-recette-20b5a2.vercel.app/connexion | Parcours réel (lié depuis /demo) | Comptes fictifs isolés, dépôt → traitement serveur → résultats, stockage Vercel Blob privé (Paris) |

Les deux sont non indexées et sans lien Stripe LIVE (`scripts/preview-neutralise.mjs`, build en échec s'il en reste un).

## Travaux V5 (2026-11-25, déployés : `a5a152b`)

| Jalon | Statut | Preuve |
|---|---|---|
| J1 — clé API, modèle réel | **BLOQUÉ** (une manipulation propriétaire) | `ACTIVATION_API.md` ; aucun outil de session ne peut ouvrir la Claude Console ; aucun appel payant lancé, coût constaté : 0 |
| J2 — assistant exécutant des outils côté serveur | VÉRIFIÉ EN LOCAL (modèle SIMULÉ) · VÉRIFIÉ SUR RECETTE en mode règles | `tests/recette-assistant.test.ts` (15) ; `captures/v5-assistant-recette-*.png` ; réponse en 2,3 s |
| J3 — analyse d'un nouveau document, six rendus | VÉRIFIÉ SUR RECETTE (lecture par règles) | lot de 4 pièces → premier résultat 37–39 s ; lecture par IA : BLOQUÉ (J1) |
| J4 — automatisation réellement exécutée | VÉRIFIÉ EN LOCAL (horloge injectée, 14 tests) ; créée, mise en pause et isolée SUR RECETTE | `tests/recette-automatisations.test.ts` ; `captures/v5-automatisations.png` ; première exécution réelle par le planificateur hébergé : NON TESTÉ (cron quotidien 07:05 UTC, échéance vendredi) |
| J5 — coûts, quotas, rentabilité | VÉRIFIÉ EN LOCAL | réservation avant appel, plafonds global/compte, concurrence ; `RENTABILITE.md` (hypothèses d'usage, rien de mesuré en réel) |
| J6 — messagerie, Stripe bac à sable, options | BLOQUÉ / DIFFÉRÉ | inchangé : OAuth Google/Microsoft, Resend, compte Stripe de test |
| J7 — simplification, recette finale | VÉRIFIÉ SUR RECETTE | preview et recette : 0 lien Stripe LIVE, noindex, 0 erreur JS, ordinateur + mobile |

Nouveautés : `recette/server/assistant.ts` (modèle + outils, FinOps, historique), `recette/server/automations.ts`,
`scripts/rentabilite.mjs`, page `/admin` (coûts IA, santé du fournisseur), planificateur sans secret à saisir
(clé dérivée côté serveur, inscrite au build), rappel confirmé = vraie échéance du dossier.
Tests : 433 unitaires verts, typecheck site + recette, build recette OK.

Limites connues : heure d'exécution des automatisations = passage quotidien du planificateur (8 h 05 en hiver, 9 h 05 en été) ;
déclencheur « à chaque pièce reçue » exécuté au passage suivant ; assistant non monté dans l'espace client de production
(Supabase, moteur désactivé — CGV art. 6) ; recherche de l'assistant sur l'analyse, pas sur le texte intégral.

## Travaux V3

| Lot | Statut | Preuve |
|---|---|---|
| Consolidation #68 + #70 (2 conflits résolus, correctifs, migrations et tests des deux conservés) | VÉRIFIÉ EN LOCAL | typecheck site + recette, tests unitaires, 117 tests SQL, build 36 routes |
| Écran dossier simplifié : suivi en une ligne, 3 priorités, situation d'abord, résultats en liste, 5 jalons, date de référence unique, outils de démo repliés | VÉRIFIÉ SUR RECETTE HÉBERGÉE (preview) | `captures/v3-avant-*.png` / `v3-apres-*.png` ; 1440 px : 5 326 → 3 153 px, 1 253 → 567 mots, 46 → 30 boutons ; 390 px : 11 474 → 5 294 px |
| Écarts entre pièces : contestation / différence documentaire / contradiction réelle | VÉRIFIÉ EN LOCAL | `tests/attention.test.ts` |
| ClairDossier Intelligence (registre fermé, 3 niveaux d'autonomie, refus des actions sensibles, anti-injection) | VÉRIFIÉ EN LOCAL + parcours navigateur sur la preview | `tests/intelligence.test.ts` (11) ; `captures/v3-intelligence-*.png` ; limites dans `INTELLIGENCE.md` |
| Dépôt direct > 4 Mo vers le stockage privé (25 Mo par fichier, envoi par 4) | VÉRIFIÉ SUR RECETTE HÉBERGÉE | 9 Mo + 12 Mo envoyés en 11,6 s puis lus, six résultats produits ; `tests/recette-depot-direct.test.ts` (4) |
| LinkedIn retiré des options ; « Personnaliser mon espace » (aperçu, tarifs provisoires, aucune vente) | VÉRIFIÉ EN LOCAL | visible sur /demo ; inerte dans l'espace client sans `VITE_OPTIONS_PREVIEW=1` |
| Dépendances : zod sous `@vercel/cli-config` | VÉRIFIÉ EN LOCAL | `npm audit` : 0 vulnérabilité (4 hautes avant) |
| CLS de /demo | VÉRIFIÉ EN LOCAL | 0,59 → 0 (mobile simulé) ; LCP mesuré sur la preview : / 0,70 s · /tarifs 0,54 s · /demo 1,85 s |
| Défauts moteur de REMISE §11 (équité, citations, repli budget, relecture, latence) | voir section « Moteur » ci-dessous | |

Acquis de la session précédente, inchangés et non rejoués : recette Supabase locale (63 cas, 0 échec), correctif RLS `20261125150000`,
essai prospect inactif, messagerie directe (IMPLÉMENTÉ NON TESTÉ), supervision (SQL), six PDF à la charte.

## Moteur (REMISE §11)

Lot fusionné (`2b88a05`), chaque point avec un test qui échoue sans le correctif — VÉRIFIÉ EN LOCAL (magasin en mémoire) :

| Défaut ouvert | Correctif | Test |
|---|---|---|
| Équité entre clients | Prise des travaux à tour de rôle entre comptes, 2 travaux en cours au plus par compte | `tests/moteur-equite.test.ts` |
| Citation validée par un mot isolé | Passage d'au moins 2 mots significatifs, ou valeur typée concordante (date, montant, référence), ou partie vérifiée sur la même pièce | `tests/moteur-citations.test.ts` |
| Budget IA épuisé sans repli | Repli sur les règles, résultat annoncé PARTIEL avec motif, reprise au cycle suivant sans double décompte | `tests/moteur-budget.test.ts` |
| Pièce en échec = nouveau dépôt | Relecture automatique après 1 h, 6 h, 24 h (3 au plus) ; reste « illisible » d'ici là | `tests/moteur-relecture.test.ts` |
| Latence (lectures du stockage) | Dépôt de 4 pièces → premier résultat : 207 → 174 accès, 140 → 107 lectures | `tests/moteur-acces-stockage.test.ts` |
| Facture échue sans preuve d'impayé | « Paiement à vérifier » confirmé | `tests/moteur-citations.test.ts` |

Le gain de latence réel sur la recette hébergée est à lire dans la remise (mesure navigateur), pas dans ces compteurs.

## Travaux V11 (2026-11-25) — IA réelle sur la recette

| Lot | Statut | Preuve |
|---|---|---|
| Clé `ANTHROPIC_API_KEY` (sensible, recette seulement), redéploiement | VÉRIFIÉ SUR RECETTE | commit déployé `74767fa`, aucune valeur affichée |
| Assistant avec modèle : routage Haiku / Sonnet / Opus, outils, sources | VÉRIFIÉ SUR RECETTE | 9–25 s par réponse ; 0,085 puis 0,067 USD pour 3 questions |
| Lecture des pièces par le modèle | VÉRIFIÉ SUR RECETTE | 2,5 à 32 c€ par pièce |
| Synthèse par le modèle | VÉRIFIÉ SUR RECETTE après 2 correctifs | API : « compiled grammar is too large » → outil non strict + validation zod ; `tests/schema-filaire.test.ts` |
| Plafond global de lecture (1 €/mois) | ATTEINT le 25/11, repli par règles VÉRIFIÉ | alerte BUDGET ; plus de lecture IA avant décembre sans accord |
| Rentabilité avec coûts mesurés | VÉRIFIÉ (petit échantillon) | `RENTABILITE.md` : usage normal 84–89 %, intensif 14–62 %, seuil 6 clients |
| Unification sur Supabase (pages originales + IA + automatisations pg_cron) | VÉRIFIÉ SUR SUPABASE LOCAL | `UNIFICATION.md`, captures `v11-*` |

V12 (25/11) — analyse progressive : avec l'IA, les règles publient des « Premiers résultats — analyse en cours » sans aucun appel payant, puis la lecture et la synthèse IA les remplacent (une notification, avec l'analyse complète ; jamais par-dessus une synthèse IA déjà publiée). `tests/moteur-progressif.test.ts` (3), drapeau `progressive` de la configuration du moteur, actif sur la recette seulement. Mesure réelle sur la recette hébergée (accord du propriétaire : 0,60 USD ; plafond de lecture porté à 150 c€ par `RECETTE_BUDGET_GLOBAL_CENTIMES`) : 3 pièces, avant correctif d'ordre : premiers résultats 38 s, analyse IA 168 s, 26,6 c€ ; 2 pièces, après correctif (première synthèse avant toute lecture IA, 3 lectures de front) : premiers résultats **10 s**, analyse IA **86 s**, six rendus 93 s, 14,6 c€. Dépensé sur cet accord : 41,2 c€ (≈ 0,45 USD) ; reste ≈ 9 c€ sous le plafond : plus d'essai IA sans nouvel accord. Captures `v12-premiers-resultats.png`, `v12-analyse-complete.png`.

Point faible : premier résultat avec IA 142–207 s (30 s par règles). Piste : publier d'abord l'aperçu par règles puis remplacer par la synthèse du modèle, effort réduit pour la consolidation.

## Travaux V13 (2026-11-25)

| Lot | Statut | Preuve |
|---|---|---|
| Dossier unique pour Gérard (sauvegarde, diagnostic, correctif, contrôle, capacité) | PRÊT, en attente de Gérard | `DOSSIER_GERARD.md` |
| Économie de l'IA : marge par client, projection, anomalies, recommandations (lecture seule) | VÉRIFIÉ EN LOCAL | `tests/economie-ia.test.ts`, `AdminEconomieIa.tsx` |
| Budget IA : pas de budget mensuel définitif (décision du fondateur) ; plafonds actuels conservés | CONSIGNÉ | recette : 150 c€/mois lecture, 0,80 USD assistant |
| Gmail / Outlook / Resend | BLOQUÉ : aucun outil de navigateur dans la session ; comptes à créer par le fondateur | `MESSAGERIE_DIRECTE.md`, `EMAIL_ENTRANT.md` |

## Production Supabase — 26/11/2026 (accord écrit du fondateur)

Fait par Claude Code (session locale), psql 17 en transaction, ligne d'historique au numéro du dépôt (jamais `db push`).

| Étape | Statut | Preuve |
|---|---|---|
| Sauvegarde avant écriture (`pg_dump` complet, restauration relue) | VÉRIFIÉ | 27 comptes, 15 dossiers, 353 pièces ; SHA-256 `772700fd…3812bce` ; copie chiffrée vers un stockage du fondateur : en attente de sa clé publique GPG et de la destination |
| Diagnostic d'isolation | VÉRIFIÉ | blocs [2]–[4] = 0 : aucune pièce ni échéance rattachée au dossier d'un autre compte ; RLS active sur 17/17 tables |
| Correctif `20261125150000` | VÉRIFIÉ EN PRODUCTION | contrôle 3 × `true` ; 2 comptes fictifs en transaction annulée : avant, T2–T4 autorisés (faille reproduite) ; après, refusés (42501), dépôt dans son propre dossier toujours autorisé ; 0 résidu |
| Supervision `20261125140000` | VÉRIFIÉ EN PRODUCTION | admin : lecture, pause et reprise ; client : FORBIDDEN, 0 ligne ; visiteur : 42501 ; conseillers Supabase : 0 erreur |
| Dépôt réel depuis le site avec un compte client de test | À FAIRE (fondateur) | aucune connexion par mot de passe en production côté Claude |

Constats en lecture seule, à traiter avant les étapes suivantes :

- **`public.dossier_is_closed` absente en production** (définie seulement dans `20261023120000`, moteur IA). `20261118130000` et `email-inbound` l'appellent : la créer seule d'abord (elle ne lit que `dossier_events` et `dossiers`).
- **`pg_cron` non installé en production** : `20261126120000` s'appliquerait sans erreur mais ne planifierait rien ; activer l'extension avant, sinon aucune automatisation ne s'exécute.
- **`subscriptions` vide (0 ligne), 1 dérogation** : la règle « abonnement actif » de `20261126120000` n'autorise que **1 compte sur 27** ; il en va de même pour l'e-mail entrant (offre Entrepreneur et plus). Stripe n'est pas reflété en base : à résoudre sans toucher aux liens de paiement existants.
- Interface de l'e-mail entrant : variable de build `VITE_INBOUND_EMAIL_DOMAIN=mail.clair-dossier.com`.

## Suite V13 (26/11)

- Stripe LIVE, **lecture seule** : 0 webhook enregistré ; 4 abonnements dont **1 actif** (PME 20, 49 €/mois), 3 `incomplete_expired`. `subscriptions` vide en base = 1 seul abonnement réel à refléter.
- Prêt pour Gérard (`DOSSIER_GERARD.md`, volet 2) : reflet Stripe (script existant), déploiement du webhook signé et idempotent, `dossier_is_closed` seule (`20261126100000`, 124 tests SQL verts), `pg_cron`, puis `20261126120000` sur accord.
- Juridique : `DOSSIER_JURIDIQUE.md` (index) + projet de DPA `docs/ia/DPA_PROJET.md` ; rien publié.
- `main` (PR #72, mobile) intégrée sans conflit ; commit candidat validé : typecheck ×2, 482 tests, 124 SQL, build 36 routes, aucun secret ni route de démonstration dans `dist/`, PWA présente.
- Accord écrit du fondateur (26/11, soir), exécuté par Claude Code en session locale après une nouvelle sauvegarde (`pg_dump` vérifié, SHA-256 `d124e609…5e914c9239`) :
  - correctif `20261125150000` reconfirmé (3 × `true`) ;
  - `pg_cron` 1.6.4 activé, exécution réelle constatée à 17:26 UTC, tâche d'essai retirée ;
  - `20261126120000` essayée sur la base de production en transaction annulée : 10/10 (abonné autorisé, non-abonné refusé, isolement, passage du planificateur, une seule exécution par échéance, arrêt si l'abonnement prend fin), aucune trace ;
  - `stripe-webhook` déployée (code de `main`), inerte sans ses secrets ;
  - commit candidat `fa20714` revalidé de façon indépendante (mêmes résultats, 12 liens Stripe, `pwa.json` actif, pas de `/demo`) ;
  - conseillers Supabase : 0 erreur.
  Reste pour la synchronisation Stripe : une clé restreinte en lecture seule (Customers, Subscriptions, Products, Prices), le point de terminaison du webhook dans Stripe, les 2 secrets, puis le reflet (simulation, puis `--apply`).
- Décision du fondateur sur le moteur IA (26/11) : activation **après validation juridique**, avec un suivi automatique des coûts par client, des plafonds de sécurité ajustables et une consommation qui suit l'usage réel (quotas par offre). Mécanismes déjà en place : registre des coûts par appel, économie IA par client (V13), plafonds global et par compte, alerte de budget réglable (`ai_admin_set_budget_alert`, installée en production), `plan_entitlements`.

## Blocages — action minimale du propriétaire

1. **Supabase isolé hébergé** — BLOQUÉ : organisation à la limite gratuite (2 projets actifs, tous deux étrangers à ClairDossier ; les 2 projets ClairDossier sont en pause). Une action : autoriser la reprise de « ClairDossier's Projet » à la place d'un projet actif, ou un projet payant.
2. **Analyse IA réelle** — ACTIVE sur la recette (25/11). Plafond de lecture de 1 €/mois atteint : poursuivre les essais demande l'accord du propriétaire pour relever ce plafond (dans la limite totale de 2 USD).
3. **Messagerie** — BLOQUÉ : applications OAuth Google Cloud et Microsoft Entra, compte Resend.
4. **Stripe bac à sable** — DIFFÉRÉ : paiement simulé sur la recette ; aucune option n'est vendue.
5. **Juridique** — CGV art. 6, confidentialité, AIPD : projets dans `MOTEUR_ET_CONFORMITE.md` et `REMISE.md` §6, rien publié.

DIFFÉRÉ (backlog) : refonte vitrine/hero/navigation (§15), assistant côté serveur avec modèle et historique persistant,
exécution planifiée des automatisations, TUS pour Supabase Storage en production, mesures 20 × 250 fichiers,
MCP depuis l'interface ChatGPT/Claude, démonstration universelle (protections prêtes, lien NON généré).

## Reprise et retour arrière

- Tests : `npm run typecheck && npm run typecheck:recette && npm test` ; SQL : `npm install --no-save @electric-sql/pglite && node tests/sql/migrations.pglite.mjs`.
- Recette Supabase locale : voir `RECETTE_LOCALE.md`.
- Retour arrière : la PR #71 n'est pas fusionnée. Recette et preview : redéployer `a5a152b` (V5) sur les deux projets. Production : revert de `85bbb4e`. Chaque migration a son fichier dans `supabase/rollback/`.

## Prochaine action

1. Fait le 26/11 (diagnostic, correctif, supervision). Reste : dépôt réel depuis le site par le fondateur ; `dossier_is_closed`, `pg_cron` et reflet des abonnements Stripe en base avant l'e-mail entrant et `20261126120000`.
2. Propriétaire : clé API (`ACTIVATION_API.md`), puis `npm run ia:evaluation` avec modèle.
3. Lire le passage du planificateur du 26/11 ; relancer la mesure de capacité.
Aucune fusion dans `main`, migration réelle ou activation du lien universel sans accord explicite.
