# État des fonctionnalités — source unique de vérité

> **Note du 30/12/2026 — historique et remplacé.** Tout ce qui concerne ici une IA externe (clé `ANTHROPIC_API_KEY`, `npm run ia:commission`, faux serveur `faux-anthropic`, activation du moteur hébergé) n'est plus à suivre : l'analyse se fait avec un moteur local, sur les serveurs du client (`deploy/sur-site/README.md`). Envois coupés en production le 30/12/2026 à 04:49.

Mis à jour : 2026-11-28 (voir le paragraphe V18 ci-dessous) ; état antérieur du 2026-11-25 · commit de recette déployé : voir `version.json` de la recette (V12, analyse progressive) ; PWA `1f278f2` ; recette finale V8 jouée sur `5035ff5` (463 unitaires et 118 SQL verts sur ce code ; recette finale hébergée jouée en session neuve le 25/11 : premier résultat 12,9 s, six rendus 20 s, archive de 14 fichiers contrôlée, isolation A/B 404, 0 erreur JS) (branche `claude/clairdossier-optimization-85z7y5`, PR brouillon #71) · production : `f1e2e6a` (28/11/2026, mandat V20).

Mise à jour 2026-11-25 (soir) : clé API Claude et `RECETTE_AI=direct` actifs sur `clairdossier-recette-20b5a2` (Production Vercel) ; lignes E-01, E-03, E-04, F-03 réévaluées d'après un essai réel sur la recette (comptes fictifs, pièces fictives). Coût réel NON mesuré (page `/admin` : `RECETTE_ADMIN_PASSWORD` absent).

Mise à jour 2026-11-28 (V18, production `b643969`) : colonne **Production** réévaluée pour les lignes rejouées ce jour sur www.clair-dossier.com et la base de production, avec deux comptes de test fictifs (`essai-technique-a/b@example.org`), des pièces fictives et de vrais jetons de session. Les autres lignes de la colonne n'ont pas été retestées. Analyse automatique : interrupteur `ai_auto_gate` en « pilote » depuis le 28/11 au soir (aucun dossier client réel lu). Non testé en production : 250 pièces dans un dossier, dépôt d'une archive ZIP par l'écran, correction d'une date, automatisations, messagerie entrante. Tests du dépôt : 501 unitaires, 147 SQL.

Mise à jour 2026-11-28 (V20, production `f1e2e6a`) : colonne **Production** réévaluée d’après le journal d’exécution de `MANDAT_FINAL_V20.md` (mesures et contrôles réels du 28/11, deux comptes de test fictifs, pièces fictives). Les ajouts de preuve commencent par « prod. 28/11 (V20) ». Passent à OK les seules lignes prouvées par une mesure, un appel réel ou un contrôle à l’écran ou par API ; ce qui n’est prouvé que par des tests reste DNT. Interrupteur en « pilote » (deux comptes de test) ; aucun dossier client réel lu. 14 lignes ajoutées (fonctions livrées sans ligne). Restent au fondateur : AIPD à signer, clé Resend de réception, promesses d’offres (A-06). Tests du dépôt : 559 unitaires, 176 SQL.

Statuts : **OK** = OPÉRATIONNEL ET VÉRIFIÉ · **PART** = PARTIELLEMENT OPÉRATIONNEL · **DNT** = DÉVELOPPÉ MAIS NON TESTÉ · **ÉMU** = VÉRIFIÉ PAR ÉMULATION (navigateur automatisé, aucun appareil physique) · **SIM** = SIMULÉ · **BLQ** = BLOQUÉ · **ND** = NON DÉVELOPPÉ · **DV** = VOLONTAIREMENT DIFFÉRÉ OU DÉSACTIVÉ · **—** = sans objet dans cet environnement.

Règles de lecture : « Local » = tests automatisés du dépôt (467 unitaires, 118 SQL, verts le 25/11) ou parcours navigateur local. « Recette » = https://clairdossier-recette-20b5a2.vercel.app (comptes fictifs, stockage privé) et https://clairdossier-preview.vercel.app/demo. « Production » = https://www.clair-dossier.com + Supabase `buzgokfmxpmyceppvjpp` ; **aucun outil de cette session n'accède à la base de production** : tout ce qui dépend d'un compte client y est noté DNT (« en service, non retesté le 25/11 ») et non OK. Un test unitaire ne prouve pas un service externe ; un modèle simulé ne compte jamais comme opérationnel.

Le détail fin de la vitrine historique (219 lignes F-001…) reste dans `FEATURE_INVENTORY.md` ; il est regroupé ici en lignes M.

## A — Comptes, authentification, collaborateurs

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| A-01 | Inscription, connexion, déconnexion | toutes | OK | OK | PART | `tests/recette-api.test.ts`, `securite-session.test.ts` ; parcours recette ; prod. 28/11 (compte de test fictif, jetons réels) : connexion par lien à usage unique ; inscription et mot de passe non retestés | retester en production avec un compte de test |
| A-02 | Réinitialisation du mot de passe | toutes | OK | OK | DNT | `recette-api.test.ts` | idem |
| A-03 | Isolation des comptes (lecture, écriture, IDOR) | toutes | OK | OK | OK | `tests/sql/migrations.pglite.mjs` (A/B), `recette-assistant.test.ts` ; prod. 28/11 (compte de test fictif, jetons réels) : compte témoin, 0 ligne visible sur 6 tables, téléchargement 400, écriture 403, assistant 404 ; prod. 28/11 (V20) : isolation revérifiée par API, 0 ligne vue par l’autre compte sur 8 nouvelles tables, chemin étranger refusé (403) ; correctif 20261125150000 au registre | — |
| A-04 | Administrateur global, double facteur, suppression exclusive | interne | OK | — | DNT | tests SQL (admin, aal2) | — |
| A-05 | Suspension d'un compte | interne | OK | — | DNT | tests SQL | — |
| A-06 | Collaborateurs / plusieurs utilisateurs par compte | Entrepreneur → Premium | ND | ND | ND | aucune table d'équipe | promis par les offres (2, 5, 15 utilisateurs) : à développer ou à retirer des textes — décision du fondateur |
| A-07 | Comptes de démonstration isolés par visiteur | recette | OK | OK | — | `/api/demo/demarrer`, parcours du 25/11 | — |
| A-08 | Acceptation unique de l’analyse automatique par compte (fenêtre à la connexion, réglage dans Mon compte, version horodatée) | toutes | OK | — | DNT | `tests/ai-account.test.ts`, tests SQL ; prod. 28/11 (V20) : en service (PR 75) ; fenêtre et désactivation non rejouées dans le journal | rejouer à l’écran |
| A-09 | Suppression du compte par fonction serveur (`delete-account`) | toutes | OK | — | PART | `tests/securite-v20.test.ts` ; prod. 28/11 (V20) : compte jetable supprimé par la fonction (0 dossier, 0 fichier restant) ; bouton absent du site | bouton dans Mon compte |

## B — Sept abonnements, droits, quotas

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| B-01 | Sept offres et tarifs affichés | toutes | OK | OK | OK | `tests/paiements-geles.test.ts`, page /tarifs vue en production le 25/11 | — |
| B-02 | Paiement par liens Stripe LIVE (gelés) | toutes | OK | DV | DNT | gel vérifié par test ; 12 liens présents dans le build de production du 25/11 ; aucun achat réel tenté | — |
| B-03 | Activation de l'abonnement par événement signé, idempotent et ordonné | toutes | OK | SIM | PART | `recette-api.test.ts` ; paiement simulé en recette ; prod. 28/11 (V20) : 1 abonnement actif identique dans Stripe et en base (offre, échéance 17/12/2026) ; rapprochement quotidien exécuté en réel : 1 vérifié, 0 corrigé ; webhook signé créé, aucun événement Stripe réel reçu depuis | lire le premier événement réel (renouvellement du 17/12/2026) ; bac à sable (I-03) |
| B-04 | Droits vérifiés côté serveur (dossiers, dépôt, assistant, automatisations) | toutes | OK | OK | PART | refus 402 testés ; en production : limites non imposées par le serveur | configuration centrale des droits en production |
| B-05 | Plafond de dossiers par offre | toutes | OK | OK | ND | `recette-api.test.ts` | idem B-04 |
| B-06 | Quotas IA par offre | toutes | OK | PART | OK | `QUOTAS_IA.md`, tests SQL ; migration non installée ; prod. 28/11 (V20) : migration installée ; quota décompté et non remis à zéro par une suppression (458 → 458 pages après suppression d’une pièce lue) | quotas des sept offres non rejoués un par un |
| B-07 | Suivi des revenus et abonnements (administration) | interne | OK | — | DNT | `tests/revenue.test.ts` | — |
| B-08 | Résiliation à terme, impayé, récupération des données | toutes | OK | SIM | ND | `applyEvent` testé | Stripe bac à sable |
| B-09 | Rapprochement quotidien des abonnements Stripe (`stripe-reconcile`, 05:40 UTC) | interne | OK | — | OK | `tests/stripe-rapprochement.test.ts` ; prod. 28/11 (V20) : essai réel : 1 vérifié, 0 corrigé, 0 sans reflet ; fichiers de paiement gelés identiques à `main` | — |

## C — Dépôt, stockage, téléchargements

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| C-01 | Dépôt multi-fichiers dans un dossier | toutes | OK | OK | OK | parcours recette ; prod. 28/11 (compte de test fictif, jetons réels) : dépôts de 1, 4, 10, 15 et 50 pièces sous RLS | — |
| C-02 | Dépôt direct vers stockage privé, 25 Mo par fichier | toutes | OK | OK | DNT | 9 + 12 Mo en 11,6 s (25/11) ; `recette-depot-direct.test.ts` ; prod. 28/11 (V20) : dépôts de production vers le stockage privé Supabase sous RLS (voir C-01) ; fichier de 25 Mo non rejoué | rejouer un fichier de 25 Mo en production |
| C-03 | Transfert reprenable (TUS / multipart) après coupure réseau | toutes | ND | ND | ND | — | à développer |
| C-04 | Détection de doublons | toutes | OK | OK | PART | `engine-runner.test.ts`, événement « piece_doublon » ; prod. 28/11 (V20) : pièce redéposée reprise sans appel payé (0 c€, quota 461 → 461) ; deux fichiers identiques du même lot lus tous les deux (traitement parallèle) | doublons d’un même lot |
| C-05 | Contrôle des formats, pièce illisible signalée | toutes | OK | OK | OK | `ai-pipeline.test.ts` ; prod. 28/11 (compte de test fictif, jetons réels) : PDF corrompu → pièce nommée « non lue », reste du dossier analysé (vu à l’écran) | antivirus : ND |
| C-06 | Relecture automatique d'une pièce échouée (1 h, 6 h, 24 h) | toutes | OK | DNT | DV | `moteur-relecture.test.ts` | observer en recette |
| C-07 | Téléchargement des pièces et des rendus, liens privés | toutes | OK | OK | OK | parcours recette ; prod. 28/11 (compte de test fictif, jetons réels) : lien signé 200, PDF valide téléchargé | — |
| C-08 | ZIP complet des rendus | toutes | OK | OK | DNT | `deliverables-zip.test.ts` ; bouton présent en production le 28/11, archive non rouverte | — |
| C-09 | 250 fichiers par dossier | toutes | OK | ND | OK | `CAPACITE.md` : 10 → 250 fichiers mesurés en local le 25/11 ; à 250 : six rendus en 21,7 s après correctif du rendu « Résumé » (288 s avant) ; prod. 28/11 (V20) : 250 pièces fictives dans un dossier : dépôt 87 s, lues 68 s après la fin du dépôt, publiées à 99 s, 3,31 €, 0 échec, 0 limite fournisseur | pièces réelles plus longues non mesurées ; synthèse de 250 pièces denses : fenêtre du modèle à surveiller |
| C-10 | Capacité logique 20 × 250 fichiers | Business → Premium | OK | ND | ND | `CAPACITE.md` : 5 000 pièces déposées et listées sur 20 dossiers, 0 analyse lancée | 20 × 250 non mesuré en hébergé ni en production |
| C-11 | Premier résultat rapide après dépôt | toutes | OK | PART | OK | `recette-performance.test.ts` ; recette hébergée le 25/11 : premier résultat 15 s, six rendus 23 s (37–39 s avant) ; prod. 28/11 (compte de test fictif, jetons réels) : premier résultat 7,0 s (1 pièce) ; 2,0 s après la fin du dépôt (10 et 50 pièces) ; affiché à l’écran pendant le traitement (PR 78) ; prod. 28/11 (V20) : après accélération du moteur : 10 pièces publiées en 24,7 s (29,8 avant), 50 pièces en 55,1 s (87,4 avant) | viser quelques secondes : passage horaire et moins d'accès au stockage |
| C-12 | Corbeille client, suppression, audit | toutes | OK | — | OK | tests SQL corbeille ; prod. 28/11 (V20) : corbeille et restauration, contrôles rejoués par API (comptes de test) | parcours à l’écran non rejoué |
| C-13 | Dépôt d’une archive ZIP ouverte dans le navigateur, fichiers déposés un par un | toutes | OK | — | DNT | `tests/archives.test.ts` ; prod. 28/11 (V20) : en service (PR 76) ; non rejoué à l’écran | rejouer à l’écran |

## D — Six rendus, corrections, exports

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| D-01 | Résumé (PDF, DOCX) | toutes | OK | OK | OK | `deliverables.test.ts`, `revue-rendus.test.ts`, `docs/recette/rendus/` ; publié et visible du client le 28/11 (13 fichiers par dossier) ; contenu non rouvert ce jour ; prod. 28/11 (V20) : 13 fichiers sur 13 valides (PDF, DOCX, XLSX, CSV, ICS avec 2 événements), contrôles rejoués par API (comptes de test) | — |
| D-02 | Tableau de bord (PDF) | toutes | OK | OK | OK | idem ; publié et visible du client le 28/11 ; contenu non rouvert ce jour ; prod. 28/11 (V20) : 13 fichiers sur 13 valides (PDF, DOCX, XLSX, CSV, ICS avec 2 événements), contrôles rejoués par API (comptes de test) | — |
| D-03 | Chronologie (PDF, CSV, XLSX) | toutes | OK | OK | OK | idem ; prod. 28/11 (compte de test fictif, jetons réels) : CSV et PDF téléchargés par lien signé, en-têtes valides ; prod. 28/11 (V20) : 13 fichiers sur 13 valides (PDF, DOCX, XLSX, CSV, ICS avec 2 événements), contrôles rejoués par API (comptes de test) | — |
| D-04 | Dates modifiables : correction persistante, motif, historique | toutes | OK | OK | OK | `recette-api.test.ts` ; en service ; correction d’une date non rejouée en production ; prod. 28/11 (V20) : correction d’une date enregistrée, contrôles rejoués par API (comptes de test) | PDF à champs éditables : PART |
| D-05 | Échéances et calendrier (PDF, XLSX, ICS) | toutes | OK | OK | OK | idem ; publié et visible du client le 28/11 ; 2 puis 3 échéances créées ; fichiers non rouverts ; prod. 28/11 (V20) : 13 fichiers sur 13 valides (PDF, DOCX, XLSX, CSV, ICS avec 2 événements), contrôles rejoués par API (comptes de test) | — |
| D-06 | Projets de relance (PDF, DOCX), jamais envoyés | toutes | OK | OK | OK | idem ; publié et visible du client le 28/11 ; contenu non rouvert ce jour ; prod. 28/11 (V20) : 13 fichiers sur 13 valides (PDF, DOCX, XLSX, CSV, ICS avec 2 événements), contrôles rejoués par API (comptes de test) | — |
| D-07 | Citations vérifiées (passage, valeur typée, pièce) | toutes | OK | OK | OK | `moteur-citations.test.ts`, `evaluation-moteur.test.ts` (100 %) ; prod. 28/11 : 0 citation introuvable sur 15 pièces fictives (contrôle serveur `evidence_problems`) | — |
| D-08 | Écrans dossier simplifiés (suivi en une ligne, 3 priorités) | toutes | OK | OK | OK | `suivi-libelles.test.ts`, captures V3, production vue le 25/11 | — |
| D-09 | Livrables déposés à la main par l'équipe (mode actuel de production) | toutes | OK | — | DNT | tests SQL livrables | — |
| D-10 | Publication automatique des rendus, sans validation de l’équipe | toutes | OK | — | OK | tests SQL (`ai_jobs_autopilot`) ; prod. 28/11 (V20) : rendus publiés sans intervention : 10 pièces en 24,7 s, 50 en 55,1 s, 250 à 99 s après le dépôt | — |

## E — API Claude et modèles

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| E-01 | Clé API dans le coffre serveur | — | — | OK | OK | `ANTHROPIC_API_KEY` (sensible, Production) ajoutée le 25/11 à ~18 h 30 ; redéploiement ; l'assistant passe en mode `modele` ; prod. 28/11 : clé au coffre des fonctions, 92 lectures et 8 synthèses réelles sur pièces fictives | solde et limite de dépense du workspace à lire dans la Console (propriétaire) |
| E-02 | Liste des modèles réellement accessibles (`GET /v1/models`) | — | SIM | BLQ | DV | code `runtime.ts`, page /admin | dépend de E-01 |
| E-03 | Sélection automatique du modèle (simple / courant / avancé) | toutes | SIM | OK | PART | recette 25/11 (session V11, API réelle) : question simple → claude-haiku-5-5, courante → claude-sonnet-5-5, analyse avancée → claude-opus-5-5, tous observés ; prod. 28/11 : lectures et synthèses Sonnet 5.5 ; modèle rapide (Haiku 5.5) essayé sur 15 pièces puis écarté : dates et montants identiques mais 19 références perdues sur 24 ; `AI_MODEL_EXTRACT_FAST` retiré | — |
| E-04 | Lecture des pièces par modèle (extraction, consolidation) | toutes | SIM | OK | OK | recette 25/11 (session V11, API réelle) : 3 pièces lues par le modèle ET synthèse par le modèle (fournisseur « anthropic », plus de mention simulation) après 2 correctifs : grammaire refusée par l'API (400 « compiled grammar is too large ») → sortie par outil non strict validée strictement ; tableaux rendus en texte → relus. Analyse juste (3 480 € réclamés / 3 210 € au relevé, réponse avant le 15/01/2027, loyer T4 « paiement à vérifier ») ; prod. 28/11 (compte de test fictif, jetons réels) : 1 pièce 15 s, 10 pièces 30 s, 50 pièces 87 s jusqu’à publication | délai complet encore long (86 s pour 2 pièces) : dominé par les appels au modèle |
| E-05 | Lecture par règles déterministes (sans modèle) | toutes | OK | OK | DV | `evaluation-moteur.test.ts` : exactitude 100 %, 0 partie inventée | — |
| E-06 | OCR / lecture de scans et photos | toutes | SIM | BLQ | OK | pièce marquée « lecture reportée » ; prod. 28/11 (V20) : photo fictive d’un courrier (inclinée et floue) lue : type, 4 dates et montant de 12 880 € exacts, 2,23 c€ | une seule photo testée |
| E-07 | Fournisseur de secours | — | ND | ND | ND | — | à décider (licences, confidentialité) |
| E-08 | Traitement différé (Batch), cache des consignes | — | PART | BLQ | DV | cache des consignes codé ; Batch ND | après E-01 |
| E-09 | Évaluation continue (corpus de référence, anti-régression) | interne | OK | — | — | `npm run ia:evaluation`, `evaluation-moteur.test.ts` | lancer avec un modèle après E-01 |
| E-10 | Sources juridiques officielles (Légifrance/PISTE, Judilibre, EUR-Lex) | — | ND | ND | ND | — | comptes PISTE à créer |
| E-11 | Analyse progressive : « Premiers résultats — analyse en cours » puis analyse IA | toutes | OK | OK | OK | `tests/moteur-progressif.test.ts` (4) ; recette 25/11, IA réelle, 2 pièces : premiers résultats 10 s, analyse IA 86 s, une seule notification ; captures `v12-premiers-resultats.png`, `v12-analyse-complete.png` ; prod. 28/11, écran : « Premiers résultats » pièce par pièce pendant le traitement, remplacés sans rechargement par la révision 2 ; prod. 28/11 (V20) : après accélération : 10 pièces lues en 9,5 s et publiées en 24,7 s ; 50 pièces lues en 22,3 s et publiées en 55,1 s | pièces réelles plus longues non mesurées ; pièces numérisées : pas de premiers résultats |
| E-12 | Réveil immédiat du moteur au dépôt (`ai_worker_kick`) | toutes | OK | — | DNT | tests SQL ; prod. 28/11 (V20) : délais mesurés compatibles (10 pièces lues en 9,5 s) ; réveil non observé isolément | lire la trace du réveil |
| E-13 | Parallélisme borné (10 travaux, 8 par compte) et équité entre comptes | toutes | OK | — | OK | `tests/moteur-equite.test.ts`, tests SQL ; prod. 28/11 (V20) : bornes `ai_worker_limits` réglées après mesure ; pendant 50 pièces d’un compte, la pièce d’un second compte est publiée en 17 s ; 250 pièces sans limite fournisseur | — |

## F — Assistant ClairDossier IA et outils

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| F-01 | Panneau latéral à droite de « Vos résultats », mobile adapté | toutes | OK | OK | OK | captures V3/V5 ; prod. 28/11 : panneau ouvert à l’écran avec le compte de test | — |
| F-02 | Réponses par règles sur le dossier (résumé, démarches, échéances, recherche, comparaison) | toutes | OK | OK | DV | `intelligence.test.ts` ; 2,3 s en recette | — |
| F-03 | Conversation par modèle avec outils côté serveur | toutes | SIM | OK | OK | recette 25/11 (session V11, API réelle) : 3 réponses en mode modèle, outils serveur (echeances, resumer, prochaines_demarches, comparer, preparer_relance), 2-3 sources citées, 9 à 20 s ; prod. 28/11 : fonction `assistant`, 6 appels réels, 3,1 s en moyenne côté serveur (6,9 s de bout en bout), réponse sourcée, vue à l’écran | latence à réduire |
| F-04 | Registre fermé d'outils, droits vérifiés par le serveur | toutes | OK | OK | OK | `intelligence.test.ts` ; prod. 28/11 : dossier d’un autre compte → 404 `dossier_not_found` | — |
| F-05 | Refus des actions sensibles, résistance aux consignes cachées | toutes | OK | OK | DV | idem + pièce piégée du corpus | — |
| F-06 | Création réelle d'un rappel (échéance) après confirmation | toutes | OK | OK | DV | `recette-assistant.test.ts` ; fait en recette le 25/11 | — |
| F-07 | Historique privé par dossier, effaçable | toutes | OK | OK | OK | idem ; prod. 28/11 (V20) : historique invisible de l’autre compte (0 ligne sur 8 tables), contrôles rejoués par API (comptes de test) | effacement non rejoué à l’écran |
| F-08 | Préférences de travail (mémoire privée, 12 au plus, supprimables) | toutes | OK | PART | OK | `recette-pilotage.test.ts` ; enregistrée et relue en recette le 25/11 ; effet sur les réponses seulement avec modèle ; prod. 28/11 (V20) : 13e préférence refusée, contrôles rejoués par API (comptes de test) | effet des préférences sur les réponses non rejoué |
| F-09 | Génération de fichiers par l'assistant | toutes | PART | PART | DV | renvoie les six rendus existants ; pas de fichier libre | à étendre |
| F-10 | Recherche sur plusieurs dossiers | Pro, Premium | ND | ND | ND | — | à développer |
| F-11 | Pièces jointes dans la conversation, lecture Word/Excel/image par l'assistant | toutes | PART | PART | DV | dépôt depuis le panneau ; lecture par le moteur, pas par l'assistant | — |
| F-12 | Commandes rapides depuis une pièce, un rendu, une échéance | toutes | ND | ND | ND | — | à développer |
| F-13 | Réponses progressives (affichage au fil de l'eau) | toutes | ND | ND | OK | prod. 28/11 (V20) : fonction `assistant` en flux ; à l’écran : étape affichée à 4,0 s, texte de 5,4 à 7,2 s (12 paliers mesurés) ; mode classique intact | — |
| F-14 | Assistant dans l'espace client de production | toutes | — | — | PART | CGV art. 6 ; en service depuis le 28/11 ; interrupteur `ai_auto_gate` en « pilote » (administrateurs seulement) le 28/11 au soir, clause de protection du fondateur | accord écrit + mise à jour des CGV |
| F-15 | Interrupteur serveur de l’analyse automatique : fermé / pilote / ouvert | interne | OK | — | PART | tests SQL (`ai_auto_gate`) ; prod. 28/11 (V20) : position « pilote » en service et vérifiée (aucun autre compte client ne passe) ; positions « fermé » et « ouvert » non rejouées ce jour | ouverture à tous : décision du fondateur |
| F-16 | Comptes pilotes : ouverture compte par compte depuis la console | interne | OK | — | OK | tests SQL ; prod. 28/11 (V20) : migration 20261130120000 ; liste = les deux comptes de test fictifs ; vérifié : aucun autre compte client ne passe | ajouter un compte client : décision du fondateur |

## G — Automatisations et planificateur

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| G-01 | Demande en langage naturel → automatisation confirmée | toutes | OK | OK | DNT | `intelligence.test.ts`, `recette-automatisations.test.ts` (14) ; prod. 28/11 (V20) : automatisation créée le 28/11 à 20:42 UTC ; création par une phrase à l’assistant non rejouée à l’écran | rejouer à l’écran |
| G-02 | Bilan régulier des dossiers | toutes | OK | DNT | OK | horloge injectée ; prod. 28/11 (V20) : « bilan à chaque pièce » exécuté par la tâche serveur à 21:07:00 UTC, notification « Bilan de vos dossiers — 5 dossier(s) en cours, 1 pièce(s) reçue(s) » dans l’espace du client | bilan à heure fixe non observé ; ni e-mail ni notification poussée |
| G-03 | Alerte avant échéance ou renouvellement (30, 7, 1 j) | toutes | OK | OK | DV | recette hébergée le 25/11 : passage du planificateur à 16:10:36 UTC (source « planificateur », navigateur fermé depuis 14:52), 1 exécution, preuve datée dans `/api/automatisations/…/executions` ; résultat : « aucune échéance dans les 30 jours » (aucune alerte à émettre) ; prod. 28/11 (V20) : non testé | alerte réellement émise : à observer avec une échéance proche |
| G-04 | Pause, reprise, annulation, plafonds, arrêt après 3 échecs | toutes | OK | OK | OK | pause et isolement vérifiés en recette ; prod. 28/11 (V20) : suspension et reprise, contrôles rejoués par API (comptes de test) | annulation, plafonds et arrêt après 3 échecs non rejoués |
| G-05 | Exécution réelle par le planificateur hébergé, navigateur fermé | toutes | OK | OK | OK | recette hébergée le 25/11 : passage du planificateur à 16:10:36 UTC (source « planificateur », navigateur fermé depuis 14:52), 1 exécution, preuve datée dans `/api/automatisations/…/executions` ; prod. 28/11 (V20) : automatisation créée à 20:42:09 UTC, armée par un dépôt à 20:42:11, exécutée par la tâche serveur à 21:07:00 UTC, navigateur fermé | — |
| G-06 | Idempotence, équité entre comptes, rattrapage unique | toutes | OK | PART | OK | tests ; une exécution réelle unique constatée (rattrapage marqué) ; équité entre comptes non observée en hébergé ; prod. 28/11 (V20) : une seule exécution par échéance, contrôles rejoués par API (comptes de test) | équité entre comptes des automatisations non observée |
| G-07 | Déclencheur « à chaque pièce reçue » | toutes | OK | OK | OK | dépôt à 14:52 → exécution au passage de 16:10 (25/11) ; prod. 28/11 (V20) : dépôt à 20:42:11 UTC → exécution à 21:07:00 UTC | passage horaire : jusqu’à une heure d’attente |
| G-08 | Heure choisie par le client | toutes | ND | ND | ND | toujours 8 h | à développer |
| G-09 | Relance préparée automatiquement | Entrepreneur → | DV | DV | DV | refusée clairement, jamais simulée | décision produit |
| G-10 | Coupe-circuit des automatisations | interne | OK | DNT | — | `recette-assistant.test.ts` | /admin exige `RECETTE_ADMIN_PASSWORD` |

## H — Gmail, Outlook, e-mail entrant

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| H-01 | Connexion Gmail / Google Workspace (OAuth, watch, historique) | Entrepreneur → | DNT | BLQ | DV | `mail-connect.test.ts` (logique) ; aucune application OAuth | créer l'application Google Cloud + validation |
| H-02 | Connexion Outlook / Microsoft 365 (Graph, delta) | Entrepreneur → | DNT | BLQ | DV | idem | créer l'application Microsoft Entra |
| H-03 | E-mail entrant de secours (Resend Inbound) | toutes | OK | BLQ | PART | `email-inbound.test.ts` ; pas de compte Resend ; prod. 28/11 (V20) : migration 20261118130000, fonction `email-inbound`, webhook Resend signé ; e-mail réel reçu, signature vérifiée, rattaché au bon dossier ; lecture du contenu refusée (401) | clé Resend « clairdossier-reception » à créer par le fondateur (secret `RESEND_INBOUND_API_KEY`), puis `VITE_INBOUND_EMAIL_DOMAIN` |
| H-04 | Proposition « Connecter / Plus tard / Non » | Entrepreneur → | OK | DV | DV | composant inerte sans configuration | dépend de H-01/H-02 |
| H-05 | Notification de fin de traitement | toutes | OK | SIM | PART | boîte de recette interne, aucun envoi ; prod. 28/11 : 7 envois acceptés par Resend vers l’adresse du compte de test (domaine réservé, aucune boîte réelle) ; réception non constatée | Resend |
| H-06 | Notification de contact (`notify-lead`) | — | OK | — | DNT | fonction historique | — |

## I — Options et Stripe bac à sable

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| I-01 | « Personnaliser mon espace » (Automation, Vigilance, Pilotage Pro) | toutes | OK | SIM | DV | aperçu sur /demo, aucune vente | — |
| I-02 | LinkedIn retiré des options | — | OK | OK | OK | code | — |
| I-03 | Stripe bac à sable : paiement, webhooks signés, changement, résiliation | toutes | SIM | BLQ | — | seul un compte LIVE est relié (vérifié le 25/11) | créer un bac à sable Stripe |
| I-04 | Activation / désactivation d'une option et droits associés | toutes | ND | ND | ND | — | après I-03 |

## J — Coûts, budgets, rentabilité

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| J-01 | Réservation du coût maximal avant chaque appel, règlement après | — | OK | OK | OK | recette 25/11 (session V11, API réelle) : réservation puis règlement, réservations à 0 après chaque appel (`/api/moi/consommation`) ; prod. 28/11 : `assistant_usage`, estimation réservée puis coût réel réglé sur 6 appels | — |
| J-02 | Plafonds global et par compte, concurrence | — | OK | OK | PART | recette 25/11 (session V11, API réelle) : plafond global de lecture (1 €/mois) atteint et respecté ; prod. : plafonds posés (20 € global, 12 € par compte, 25 USD côté fournisseur) ; jamais atteints, donc pause non observée | — |
| J-03 | Registre par appel (compte, fonction, modèle, jetons, cache, durée, coût) | — | OK | OK | OK | recette 25/11 (session V11, API réelle) : registre par appel lisible par le titulaire (modèle, jetons, cache, durée, coût) ; prod. 28/11 : coût par lecture, par synthèse et par appel d’assistant enregistré | — |
| J-04 | Alertes 70 / 90 / 100 %, une par palier et par mois | interne | OK | DNT | DNT | `recette-pilotage.test.ts` ; prod. 28/11 (V20) : alertes de budget déployées (migration 20261130160000), prouvées par tests SQL et unitaires seulement ; aucun seuil franchi en réel | observer au premier seuil franchi |
| J-05 | Repli sur les règles au plafond, résultat annoncé partiel | toutes | OK | PART | DV | recette 25/11 (session V11, API réelle) : plafond global atteint → alerte BUDGET, synthèse par règles, six rendus publiés | affichage du motif « résultat partiel » au client : non relu |
| J-06 | Coupe-circuit des appels de modèle | interne | OK | DNT | — | `recette-assistant.test.ts` | — |
| J-07 | Calculateur de rentabilité (offres, options, gros consommateur, seuil, croissance, avec/sans crédits) | interne | OK | — | — | `RENTABILITE.md`, `rentabilite.test.ts` ; toutes les consommations sont ESTIMÉES | remplacer par des mesures réelles |
| J-08 | Coût réel mesuré par document, dossier, conversation | interne | BLQ | PART | OK | MESURÉ 25/11 (petit échantillon) : ≈ 2,5 c€/pièce, ≈ 8 c€/synthèse, ≈ 1,5 c€/question ; `RENTABILITE.md` recalculé ; prod. 28/11 (pièces fictives d’une page) : ≈ 1,2 c€ par pièce lue, synthèse 1,3 à 9,3 c€ ; dossier de 10 pièces 15 c€, de 50 pièces 73 c€ ; assistant ≈ 0,6 c USD par question ; prod. 28/11 (V20) : 250 pièces 3,31 € (≈ 1,3 c€ par pièce, synthèse comprise) ; photo 2,23 c€ ; registre du compte de test 642,14 c€ = lectures 561,43 + synthèses 80,71 ; mois : 6,57 € de lecture et synthèse + 0,09 USD d’assistant, pièces fictives uniquement | pièces réelles plus longues non mesurées |
| J-09 | Économie de l'IA (console fondateur) : marge directe par client, projection du mois, anomalies, recommandations | interne | OK | — | BLQ | `tests/economie-ia.test.ts` (4) ; onglet Supervision → « Économie de l'IA » (`src/components/admin/AdminEconomieIa.tsx`) ; coûts mesurés + montants Stripe, frais Stripe ESTIMÉS | production : migration 20261125140000 (Gérard) puis moteur IA ; aucune action automatique (décision du fondateur) |
| J-10 | Registre de consommation IA (repris à l’identique, non remis à zéro par une suppression) | interne | OK | — | OK | tests SQL ; prod. 28/11 (V20) : migration 20261130160000 ; registre repris à l’identique (642,14 c€ = lectures 561,43 + synthèses 80,71) ; quota inchangé après suppression d’une pièce lue | — |
| J-11 | Coupe-circuit élargi aux dossiers activés un par un | interne | OK | — | DNT | `tests/securite-v20.test.ts`, tests SQL ; prod. 28/11 (V20) : déployé, prouvé par tests seulement | observer en réel |

## K — Supervision et MCP

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| K-01 | Console d'administration (clients, dossiers, livrables) | interne | OK | — | DNT | tests SQL admin | — |
| K-02 | Onglet Supervision (compteurs sans donnée cliente) | interne | OK | — | OK | `supervision.test.ts` ; migration 20261125140000 non appliquée ; prod. 28/11 (V20) : migration de supervision en service : pause d’administration lue par la file, contrôles rejoués par API (comptes de test) | onglet non relu à l’écran (session administrateur) |
| K-03 | /admin de recette : coûts IA, santé du fournisseur, exceptions, coupe-circuit, dernier passage | interne | OK | BLQ | — | code + tests ; pas de `RECETTE_ADMIN_PASSWORD` dans Vercel | ajouter la variable |
| K-04 | Suivi depuis ChatGPT / Claude par MCP (lecture seule, OAuth, révocable) | toutes | OK | DNT | DV | `recette/server/mcp.ts`, tests ; non rejoué depuis un client réel le 25/11 | essai réel |
| K-05 | Surveillance du site public | interne | OK | — | DNT | `scripts/surveillance-site.mjs` | — |
| K-06 | Revenus, marges et prévisions dans la supervision | interne | ND | ND | ND | calculateur hors ligne seulement | à développer |

## L — Essai prospect et anti-abus

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| L-01 | Deux essais par compte, compteur atomique, troisième refusé | prospects | OK | ND | DV | tests SQL essai (idempotence, reprise) | dépend du moteur IA |
| L-02 | Manifeste figé, budgets, expiration, suppression programmée | prospects | OK | ND | DV | idem, `ESSAI_PROSPECT.md` | — |
| L-03 | Limitation de débit | toutes | OK | OK | PART | limites recette testées | — |
| L-04 | CAPTCHA adaptatif, contrôle des comptes multiples | prospects | ND | ND | ND | — | à développer avant ouverture |
| L-05 | Lien commercial universel | prospects | DV | DV | DV | non généré, sur instruction | attendre l'instruction |

## M — Vitrine, UX, mobile, SEO, accessibilité

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| M-01 | 36 pages publiques prérendues (accueil, fonctionnalités, métiers, tarifs, sécurité, journal, légal) | — | OK | OK | OK | `routes.test.ts`, 8 pages vues en production le 25/11, 0 erreur JS | — |
| M-02 | Performances : LCP 0,2–0,5 s, CLS 0 (production) ; /demo 0,6–0,9 s | — | OK | OK | OK | mesure synthétique du 25/11 (centre de données, pas des données d'usage réelles) ; prod. 28/11 (V20) : Lighthouse : accueil 99/93/99, tarifs 100, fonctionnalités 100, sécurité 100 (mobile, laboratoire, 28/11) ; LCP 1,6 à 2,9 s, CLS ≤ 0,007 | aucune mesure sur utilisateurs réels ; INP non mesuré |
| M-03 | SEO : titres, descriptions, canonical, sitemap, robots, données structurées | — | OK | DV | OK | prérendu + contrôle ; recette volontairement non indexée | une description à 172 caractères (/fonctionnalites/recapitulatif-transmission) |
| M-04 | Démonstration publique /demo (dossier fictif, six résultats, assistant par règles) | — | OK | OK | DV | preview vue le 25/11 | — |
| M-05 | Centre d'actions multidossiers : 3 priorités, une conséquence, une action | toutes | OK | OK | DNT | `recette-pilotage.test.ts` ; priorité affichée en recette le 25/11 (`captures/v6-recette-compte.png`) ; prod. 28/11 (V20) : déployé (`VITE_INTELLIGENCE=1`, migration 20261126120000) ; non rejoué à l’écran le 28/11 | rejouer à l’écran |
| M-06 | « Depuis votre dernière visite » : ce qui a changé, ce qui a été fait | toutes | OK | DNT | DNT | idem ; prod. 28/11 (V20) : déployé (`VITE_INTELLIGENCE=1`, migration 20261126120000) ; non rejoué à l’écran le 28/11 | rejouer à l’écran |
| M-07 | Mobile et ordinateur sans défilement horizontal | — | OK | OK | OK | parcours 390 et 1440 px | tablette non rejouée |
| M-08 | Accessibilité (clavier, contrastes, mouvement réduit) | — | PART | PART | PART | `cinematics-quality.test.ts`, `recette-couleurs.mjs` ; pas d'audit complet | audit dédié |
| M-09 | Refonte du hero et de la conversion (8 leviers, 3 offres puis 7) | — | PART | PART | PART | hero en service : une promesse (« Des documents dispersés. Un dossier clair. »), une phrase, un bouton principal et un lien secondaire (vu en production le 25/11) ; avis clients, vidéo et « 3 offres puis 7 » non faits | décision propriétaire : aucun avis authentique disponible à ce jour |
| M-10 | Application mobile (Expo) | toutes | DNT | — | ND | `mobile/`, non publiée | — |
| M-11 | Prospection B2B (scoring, validation, campagne) | interne | OK | — | DNT | `prospects-*.test.ts`, `campagne-droit10.test.ts` | — |
| M-12 | Bandeau ClairNova, téléphone, WhatsApp, formulaires de contact | — | OK | OK | OK | `cta.test.ts`, pied de page vu le 25/11 | — |

## N — Sécurité, sauvegardes, conformité

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| N-01 | Correctif d'isolation pièces / échéances (20261125150000) | toutes | OK | — | OK | 118 tests SQL ; base de production inaccessible ; migration au registre de production ; isolation vérifiée le 28/11 (voir A-03) ; prod. 28/11 (V20) : chemin étranger et livrable forgé refusés (403), 0 ligne vue par l’autre compte sur 8 tables | — |
| N-02 | Diagnostic d'isolation en lecture seule | interne | OK | — | OK | joué avant/après correctif ; prod. 28/11 (V20) : isolation rejouée par API avec deux comptes de test : 0 ligne vue par l’autre compte sur 8 tables ; aucune table sans RLS (API de gestion) | — |
| N-03 | Chemin de fichier contrôlé par le worker | toutes | OK | — | OK | `ai-worker` (non installé) ; prod. 28/11 (V20) : `ai-worker` installé ; chemin étranger refusé (403), colonnes réservées neutralisées | — |
| N-04 | Recette neutralisée : aucun lien Stripe LIVE, non indexée | — | OK | OK | — | build en échec sinon | — |
| N-05 | Secrets côté serveur uniquement ; build de production sans élément de recette | — | OK | OK | OK | `revue-securite.test.ts` ; `dist/` du 25/11 : aucun secret, aucun compte fictif, aucune route de simulation, pas de /demo | — |
| N-06 | Stockage privé de la recette, liens non publics | — | OK | OK | — | Vercel Blob privé | architecture de recette, pas de production |
| N-07 | Dépendances sans vulnérabilité connue | — | OK | OK | OK | `npm audit` : 0 (25/11) | — |
| N-08 | Sauvegardes et restauration testées | — | ND | ND | PART | non vérifiable sans accès Supabase ; prod. 28/11 (V20) : sauvegardes quotidiennes vérifiées par l’API de gestion (8 conservées, dernière le 28/11 à 05:29 UTC) ; restauration à un instant donné non activée ; restauration jamais testée | test de restauration daté (Gérard) |
| N-09 | CGV art. 6, confidentialité, DPA, AIPD à jour pour l'analyse automatique | — | PART | — | PART | projets dans `MOTEUR_ET_CONFORMITE.md` ; CGV art. 6 et confidentialité publiées (`ee5f306`) ; `docs/ia/AIPD.md` mise à jour le 28/11, NON signée ; accord de traitement du fournisseur à archiver ; avis d’avocat sur le secret professionnel à obtenir ; prod. 28/11 (V20) : AIPD complétée, non signée ; registre des traitements et liste des sous-traitants rédigés | signature de l’AIPD et avis d’avocat (fondateur) |
| N-10 | Analyse de sécurité dynamique (HawkScan ou équivalent) | — | ND | ND | ND | non exécutée ; prod. 28/11 (V20) : audit de code contre-vérifié le 28/11 : 21 constats, correctifs livrés | — |
| N-11 | Supabase de recette hébergé et isolé | — | OK | BLQ | — | recette locale 63 cas ; organisation à la limite gratuite | décision propriétaire |
| N-12 | Garde des colonnes réservées (livrable forgé, chemin étranger) | toutes | OK | — | OK | tests SQL ; prod. 28/11 (V20) : livrable forgé et chemin étranger refusés (403), colonnes réservées neutralisées | — |
| N-13 | Politique de sécurité du contenu sur toutes les pages, aucun script tiers | — | OK | — | OK | `tests/csp.test.ts` ; prod. 28/11 (V20) : aucune violation sur la page dossier connectée ; Lighthouse bonnes pratiques 100 | — |
| N-14 | Mention « généré par intelligence artificielle » | toutes | OK | — | OK | `tests/intelligence.test.ts` ; prod. 28/11 (V20) : mention vue à l’écran sous les réponses de l’assistant ; documents produits et avis par e-mail (`8827289`) non rouverts | rouvrir un document produit |

## O — Application installable (PWA)

Même site, mêmes comptes, même serveur : l'application installée est le site ouvert sans barre de navigateur. Toutes les fonctions des catégories A à N y sont donc identiques (même code, même API) ; seules les lignes ci-dessous lui sont propres. **Aucun appareil physique n'a été utilisé** : les vérifications sont faites dans Chromium automatisé (ordinateur et écran de téléphone émulé). iPhone, iPad, Android, Safari Mac et Windows restent à confirmer par le fondateur. Détail et matrice : `PWA.md`.

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| O-01 | Manifeste (nom, identifiant stable, plein écran, couleurs, raccourcis) | toutes, gratuit | OK | ÉMU | OK | `tests/pwa.test.ts` ; manifeste servi en recette ; prod. 28/11 (V20) : manifeste, service worker et `pwa.json` présents dans le commit de production `f1e2e6a` ; service en production non relu dans le journal du 28/11 ; prod. 28/11 (V20) : `manifest.webmanifest` (affichage autonome, icône adaptative, 2 raccourcis), `sw.js` et `pwa.json` (`actif: true`) servis en 200 par le domaine officiel ; bouton « Installer l’application » présent dans Mon compte | relire les trois fichiers servis |
| O-02 | Icônes 192, 512, adaptative, Apple — dérivées du logo officiel | toutes | OK | ÉMU | PART | test des tailles ; 192/512/Apple déjà en production ; prod. 28/11 (V20) : icône adaptative présente dans le commit de production `f1e2e6a` ; service non relu dans le journal | relire l’icône adaptative servie |
| O-03 | Recette et démonstration distinctes de la production (nom, identifiant, icône « RECETTE ») | — | OK | ÉMU | — | `tests/pwa.test.ts` | — |
| O-04 | « Installer l'application » dans Mon compte et dès la connexion, sans abonnement | toutes | OK | ÉMU | DNT | parcours Chromium, `captures/v9-installer-*.png` ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | — |
| O-05 | Invitation native (Chrome, Edge, Android) | toutes | DNT | DNT | ND | code `src/lib/pwa.ts` ; l'invitation du navigateur ne se déclenche pas en navigateur automatisé | essai sur un vrai Chrome/Android |
| O-06 | Consignes iPhone/iPad, Android, Safari Mac, ordinateur selon le navigateur détecté | toutes | OK | ÉMU | ND | `tests/pwa.test.ts` (détection) ; aucun iPhone réel | essai sur iPhone |
| O-07 | Aucune invitation répétée une fois l'application ouverte | toutes | OK | ÉMU | DNT | mode application émulé ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | — |
| O-08 | Service worker minimal : seule la page hors connexion est en cache | toutes | OK | ÉMU | DNT | test statique + cache inspecté après dépôt, rendus et archive : 2 fichiers publics, rien d'autre ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | — |
| O-09 | Aucune donnée privée sur l'appareil (cache, IndexedDB, stockage local vides) | toutes | OK | ÉMU | DNT | inspection après parcours complet ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | — |
| O-10 | Hors connexion : écran simple, aucun ancien résultat affiché, API sans réponse en cache | toutes | OK | ÉMU | DNT | parcours hors ligne ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | — |
| O-11 | Mise à jour proposée, jamais imposée (pas de rechargement pendant un dépôt) | toutes | PART | DNT | DNT | logique testée statiquement ; passage réel d'une version à l'autre non observé ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | observer au prochain déploiement |
| O-12 | Désactivation à distance du service worker (`/pwa.json`) et retour arrière | interne | OK | ÉMU | DNT | désinscription et caches vidés constatés ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | — |
| O-13 | Zones sécurisées (encoche, barre d'accueil), cibles tactiles de 44 px | toutes | DNT | DNT | ND | règles CSS en place ; aucun iPhone réel | essai sur iPhone |
| O-14 | Synchronisation site ↔ application (mêmes données serveur) | toutes | OK | OK | DNT | par construction : aucune donnée locale ; deux sessions du même compte lisent le même serveur ; prod. 28/11 (V20) : code présent dans le commit de production `f1e2e6a` (PR #71 fusionnée) ; non rejoué en production le 28/11 | — |
| O-15 | Photo et fichiers du téléphone au dépôt | toutes | DNT | DNT | ND | champ de dépôt acceptant les images (sélecteur natif) ; aucun téléphone réel | essai sur téléphone |
| O-16 | Notifications poussées (analyse terminée, échéance, automatisation) | toutes | ND | ND | ND | — | clés d'envoi à créer dans le coffre serveur, abonnement par appareil, envoi sans contenu confidentiel |
| O-17 | Partage d'un document vers ClairDossier depuis une autre application | toutes | ND | ND | ND | — | Android/Chrome uniquement ; à développer |
| O-18 | Retour OAuth et paiement dans l'application installée | Entrepreneur → | BLQ | BLQ | ND | dépend de H-01/H-02 et I-03 | — |

## P — Un seul ClairDossier (unification V11, décision « tout sur Supabase »)

Référence : les pages client ORIGINALES, branchées sur Supabase. « Local » = Supabase local (docker) + navigateur automatisé, le 25/11. Détail : `UNIFICATION.md`.

| ID | Fonction | Offres | Local | Recette | Production | Preuve | Reste à faire |
|---|---|---|---|---|---|---|---|
| P-01 | Accueil, tarifs, navigation et pied de page ORIGINAUX sur la recette (variantes retirées) | — | OK | OK | OK | recette hébergée le 25/11 : titre et hauteur identiques à la production | — |
| P-02 | Tarifs originaux → connexion → paiement de recette de la même formule | toutes | OK | OK | — | parcours hébergé (Entrepreneur) le 25/11 | Stripe bac à sable (I-03) |
| P-03 | ClairDossier IA à droite de « Vos résultats » dans la page dossier ORIGINALE | toutes | OK | ND | OK | `captures/v11-dossier-ia-ordi.png`, mobile 390 px ; prod. 28/11 (V20) : assistant à l’écran sur la page dossier connectée de production (étape, texte au fil de l’eau, aucune violation de la politique de sécurité) | — |
| P-04 | Rappel confirmé → vraie échéance (RLS) depuis la page originale | toutes | OK | ND | DNT | ligne créée le 25/11 ; prod. 28/11 (V20) : déployé (`VITE_INTELLIGENCE=1`, migration 20261126120000) ; non rejoué à l’écran le 28/11 | rejouer à l’écran |
| P-05 | Automatisation confirmée → exécutée par `pg_cron` navigateur fermé, preuve unique | toutes | OK | ND | OK | exécution autonome 17:07:00 le 25/11 ; 124 tests SQL ; prod. 28/11 (V20) : automatisation exécutée par la tâche serveur à 21:07:00 UTC, navigateur fermé ; une seule exécution par échéance | — |
| P-06 | Mon compte ORIGINAL : à décider, depuis la dernière visite, automatisations, préférences | toutes | OK | ND | DNT | `captures/v11-compte-*.png` ; prod. 28/11 (V20) : déployé (`VITE_INTELLIGENCE=1`, migration 20261126120000) ; non rejoué à l’écran le 28/11 | rejouer à l’écran |
| P-07 | Isolation A/B sur les nouvelles données (historique, préférences, automatisations, notifications) | toutes | OK | ND | OK | tests SQL + B « introuvable » dans le navigateur ; prod. 28/11 (V20) : isolation des nouvelles tables : 0 ligne vue par l’autre compte sur 8 tables, contrôles rejoués par API (comptes de test) | — |
| P-08 | Build de production inchangé sans le drapeau (aucun code d'intelligence ni de recette) | — | OK | — | — | `dist/` contrôlé le 25/11 | — |
| P-09 | Espace client de la recette hébergée = pages originales | — | — | BLQ | — | aucun Supabase de recette hébergé (choix « local seulement ») | projet Supabase hébergé (décision) |

<!-- SYNTHESE -->
## Synthèse (calculée par `node scripts/synthese-fonctionnalites.mjs`)

Fonctionnalités recensées : **165**.

### Local

| OK | ÉMU | PART | DNT | SIM | BLQ | ND | DV | — |
|---|---|---|---|---|---|---|---|---|
| 124 | 0 | 7 | 6 | 6 | 2 | 15 | 2 | 3 |

- Couverture de vérification : 159/165 = **96 %** (état établi par une preuve ; exclus : les 6 « développé mais non testé »).
- Taux d'opérationnalité : 124/160 = **78 %** vérifié réellement, plus 0 vérifié par émulation (périmètre actif = recensées − sans objet − désactivées volontairement ; simulé, bloqué et non développé restent au dénominateur).

### Recette

| OK | ÉMU | PART | DNT | SIM | BLQ | ND | DV | — |
|---|---|---|---|---|---|---|---|---|
| 56 | 10 | 10 | 11 | 4 | 11 | 24 | 5 | 34 |

- Couverture de vérification : 154/165 = **93 %** (état établi par une preuve ; exclus : les 11 « développé mais non testé »).
- Taux d'opérationnalité : 56/126 = **44 %** vérifié réellement, plus 10 vérifié par émulation (périmètre actif = recensées − sans objet − désactivées volontairement ; simulé, bloqué et non développé restent au dénominateur).

### Production

| OK | ÉMU | PART | DNT | SIM | BLQ | ND | DV | — |
|---|---|---|---|---|---|---|---|---|
| 60 | 0 | 17 | 30 | 0 | 1 | 22 | 21 | 14 |

- Couverture de vérification : 135/165 = **82 %** (état établi par une preuve ; exclus : les 30 « développé mais non testé »).
- Taux d'opérationnalité : 60/130 = **46 %** vérifié réellement, plus 0 vérifié par émulation (périmètre actif = recensées − sans objet − désactivées volontairement ; simulé, bloqué et non développé restent au dénominateur).

### Par catégorie (colonne Recette)

| Catégorie | Total | OK | ÉMU | PART | DNT | SIM | BLQ | ND | DV | — |
|---|---|---|---|---|---|---|---|---|---|---|
| A | 9 | 4 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 4 |
| B | 9 | 3 | 0 | 1 | 0 | 2 | 0 | 0 | 1 | 2 |
| C | 13 | 6 | 0 | 1 | 1 | 0 | 0 | 3 | 0 | 2 |
| D | 10 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 |
| E | 13 | 5 | 0 | 0 | 0 | 0 | 3 | 2 | 0 | 3 |
| F | 16 | 7 | 0 | 3 | 0 | 0 | 0 | 3 | 0 | 3 |
| G | 10 | 5 | 0 | 1 | 2 | 0 | 0 | 1 | 1 | 0 |
| H | 6 | 0 | 0 | 0 | 0 | 1 | 3 | 0 | 1 | 1 |
| I | 4 | 1 | 0 | 0 | 0 | 1 | 1 | 1 | 0 | 0 |
| J | 11 | 3 | 0 | 2 | 2 | 0 | 0 | 0 | 0 | 4 |
| K | 6 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 | 3 |
| L | 5 | 1 | 0 | 0 | 0 | 0 | 0 | 3 | 1 | 0 |
| M | 12 | 6 | 0 | 2 | 1 | 0 | 0 | 0 | 1 | 2 |
| N | 14 | 4 | 0 | 0 | 0 | 0 | 1 | 2 | 0 | 7 |
| O | 18 | 1 | 10 | 0 | 4 | 0 | 1 | 2 | 0 | 0 |
| P | 9 | 2 | 0 | 0 | 0 | 0 | 1 | 5 | 0 | 1 |
