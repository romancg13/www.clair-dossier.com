# Mandat final V20 — référence jusqu'à la livraison

Reçu le 28/11/2026. Ce fichier est la référence de reprise : en cas de compactage ou d'interruption, relire
d'abord le **journal d'exécution** ci-dessous, puis le mandat. Aucun secret ici.

## Journal d'exécution (tenu à jour)

| Date | Fait, preuve | Reste |
|---|---|---|
| 28/11 | Mandat enregistré ; point de départ : production `770f99e`, interrupteur IA « pilote », 501 tests unitaires, 147 SQL | voir `ETAT_REPRISE.md` |
| 28/11 | **État réel relu en production** (API de gestion) : Postgres 17.11, projet sain ; 12 migrations au registre ; 4 tâches planifiées sans échec sur 24 h ; aucune table sans RLS ; sauvegardes quotidiennes (8 conservées, dernière le 28/11 à 05:29 UTC), restauration à un instant donné non activée ; stockage privé 537 objets, 278 Mo ; 29 comptes, 22 dossiers | test de restauration jamais fait |
| 28/11 | **Stripe** : 1 abonnement actif (PME 20) identique dans Stripe et en base (offre, échéance 17/12/2026) ; rapprochement quotidien ajouté (`stripe-webhook` + tâche `clairdossier-abonnements-rapprochement`, 05:40 UTC), essai réel : 1 vérifié, 0 corrigé, 0 sans reflet | aucun webhook réel reçu depuis sa création (prochain : renouvellement du 17/12) |
| 28/11 | **Messagerie entrante** : migration `20261118130000` installée, fonction `email-inbound` déployée, webhook Resend `email.received` créé et signé, domaine `mail.clair-dossier.com` déjà vérifié en envoi et réception. Essai réel (e-mail envoyé depuis Gmail vers l'adresse privée d'un dossier fictif) : reçu, signature vérifiée, rattaché au bon dossier ; lecture du contenu refusée (HTTP 401) | **créer la clé Resend « clairdossier-reception » (accès complet)** : Resend exige un code envoyé par e-mail au fondateur ; la poser en secret `RESEND_INBOUND_API_KEY` ; puis variable de dépôt `VITE_INBOUND_EMAIL_DOMAIN=mail.clair-dossier.com` |
| 28/11 | **Authentification** : protection contre les mots de passe compromis activée ; double authentification TOTP activée au niveau du projet (elle était désactivée) | le fondateur doit enrôler son second facteur |
| 28/11 | **Constats** : équipe Vercel en offre Pro avec 44,01 $ impayés (menace de fermeture) ; crédits Anthropic 214 $ expirant les 23 et 25/12, aucun moyen de paiement ; compte Resend partagé avec d'autres projets (webhooks et clés communs) | paiements et décisions du fondateur |
| 28/11 | **Ouverture compte par compte** : migration `20261130120000` installée ; en mode « pilote » passent les administrateurs et les comptes d'une liste tenue dans la console (RPC `ai_admin_set_pilot_account`, `ai_admin_add_pilot_account_by_email`). Liste actuelle : les deux comptes de test fictifs. Vérifié : aucun autre compte client ne passe | ajouter un compte client = décision du fondateur |
| 28/11 | **Moteur accéléré** : migration `20261130130000` (bornes en base `ai_worker_limits`, équité entre comptes, réclamation atomique) + `ai-worker` redéployé (relais, reprise 429/5xx, pas de reprise sur 400, envois parallèles). Bornes réglées à 10 travaux au total, 8 par compte après mesure. **Mesures production, mêmes pièces fictives qu'avant** : 10 pièces : lues en 9,5 s (avant 14,7), publiées en 24,7 s (avant 29,8) ; 50 pièces : lues en 22,3 s (avant 47,9), publiées en 55,1 s (avant 87,4) ; **250 pièces (première mesure)** : dépôt 87 s, lues 68 s après la fin du dépôt, publiées à 99 s, 3,31 €, 0 échec, 0 limite fournisseur ; équité : pendant 50 pièces d'un compte, la pièce d'un second compte est publiée en 17 s | pièces réelles plus longues non mesurées ; synthèse de 250 pièces denses peut dépasser la fenêtre du modèle (estimation de l'agent : 0,7 à 6 Mo de contexte) |
| 28/11 | **Assistant en flux** : fonction `assistant` redéployée ; essai réel avec jeton client : étapes d'outil à 3,0 s, texte et fin à 6,1 s, réponse finale identique au texte diffusé ; mode classique intact (7,2 s) ; 4 appels réglés | affichage progressif à l'écran à contrôler après publication du site |
| 28/11 | **Automatisation navigateur fermé — preuve** : compte de test, « bilan à chaque pièce » créé à 20:42:09 UTC, armé par un dépôt à 20:42:11, exécuté par la tâche serveur à 21:07:00 UTC ; résultat dans l'espace du client : exécution « faite », notification « Bilan de vos dossiers — 5 dossier(s) en cours, 1 pièce(s) reçue(s) » | passage horaire : jusqu'à une heure d'attente ; ni e-mail ni notification poussée |
| 28/11 | **Durcissement** : migration `20261130140000` (0 fonction privilégiée exécutable par l'anonyme, contre 12 ; chemin de recherche figé sur 5 fonctions) ; rapprochement Stripe déplacé dans une fonction séparée `stripe-reconcile` (les fichiers de paiement gelés sont identiques à `main`, `stripe-webhook` redéployé à l'identique) | — |
| 28/11 | **Lighthouse mobile (laboratoire, production)** : accueil 99 / 93 / 99 sur trois essais machine au repos (LCP 1,6 à 2,9 s, CLS ≤ 0,007) ; tarifs 100 ; fonctionnalités 100 ; sécurité 100 ; accessibilité 98 à 100, SEO 100, bonnes pratiques 100. Un essai à 56 a été écarté (machine saturée par les chantiers) | aucune mesure sur utilisateurs réels |
| 28/11 | **Audit de sécurité contre-vérifié** (21 constats réels) : 1 critique (quotas et plafonds IA remis à zéro par suppression d'une pièce), 1 élevé (coupe-circuit non appliqué aux dossiers activés un par un), 5 moyens, 14 faibles ; correctifs en cours | voir lignes suivantes |
| 28/11 | **PR 80 fusionnée et servie** (`bcacce0`) puis **PR 81** (`f1e2e6a`) : assistant en flux, comptes pilotes, moteur accéléré, écran 250 pièces, sécurité du site (aucun script tiers, politique de sécurité du contenu sur toutes les pages), correctifs de sécurité serveur, conformité. 559 tests unitaires, 176 tests SQL | — |
| 28/11 | **Correctifs de sécurité installés et vérifiés en production** (migrations `20261130160000`, `20261130170000`) : quota inchangé après suppression d'une pièce lue (458 → 458 pages) ; livrable forgé et chemin étranger refusés (403), colonnes réservées neutralisées ; une action d'assistant décomptée (0 → 1) ; registre de consommation repris à l'identique (642,14 c€ = lectures 561,43 + synthèses 80,71) ; compte jetable supprimé par `delete-account` (0 dossier, 0 fichier restant) | coupe-circuit élargi et alertes de budget : prouvés par tests SQL et unitaires seulement (aucun seuil franchi en réel) |
| 28/11 | **Assistant à l'écran, production** : étape affichée à 4,0 s, texte qui commence à 5,4 s et s'écrit jusqu'à 7,2 s (12 paliers mesurés), gras rendu, mention « générées par intelligence artificielle », aucune violation de la politique de sécurité sur la page dossier connectée | — |
| 28/11 | **Pièces identiques** : une facture redéposée est reprise sans appel payé (0 c€, quota inchangé 461 → 461) | deux fichiers identiques déposés dans le même lot sont lus tous les deux (traitement parallèle) |
| 28/11 | **Lecture d'une photo** (courrier fictif photographié, incliné et flou) : type, 4 dates et montant de 12 880 € lus, 2,23 c€ | — |
| 28/11 | **Contrôles de la matrice rejoués par API** (comptes de test) : isolation des nouvelles tables (0 ligne vue par l'autre compte sur 8 tables), suspension et reprise d'une automatisation, une seule exécution par échéance, 13e préférence refusée, corbeille et restauration, correction d'une date enregistrée, 13 fichiers sur 13 valides (PDF, DOCX, XLSX, CSV, ICS avec 2 événements), pause d'administration lue par la file | parcours à l'écran non rejoués pour ces lignes |
| 28/11 | **Dépense IA du mois** : 6,57 € de lecture et synthèse + 0,09 USD d'assistant, uniquement sur pièces fictives (compte de test A : 6,45 € sur son plafond de 12 €) | — |
| 28/11 | **Promesses publiques non tenues relevées** (fichiers de tarification gelés, non modifiés) : nombre d'utilisateurs par offre (aucun compte à plusieurs utilisateurs n'existe), « marque blanche, API, SSO » de l'offre Premium achetable en un clic, remboursement au prorata automatique, « validation pro sous 24 h » | décision écrite du fondateur : développer ou corriger les textes (lève le gel) |
| 28/11 | **Application installable, production** : `manifest.webmanifest` (affichage autonome, icônes 192, 512 et adaptative, 2 raccourcis), `sw.js` et `pwa.json` (`actif: true`) servis en 200 ; bouton « Installer l'application » présent dans Mon compte ; `robots.txt` exclut les espaces privés, 36 adresses au plan du site dont aucune privée | installation sur iPhone, iPad, Android, Windows non vérifiée (aucun appareil physique) ; notifications poussées non développées |
| 28/11 | **Matrice** `ETAT_FONCTIONNALITES.md` : 165 fonctions recensées ; en production 59 vérifiées réellement (28 avant), 17 partielles, 31 déployées non testées, 22 non développées, 21 différées, 1 bloquée | 100 % non atteint : voir « Reste » de chaque ligne |
| 29/11 | **PR 83 fusionnée et servie** (`3b44ff1`) sur instruction écrite du fondateur (« Oui, corrige les textes ») : promesses non tenues retirées des textes des offres — un utilisateur par compte sur toutes les formules en ligne, descriptions Pro et Premium sans collaborateurs, marque blanche, API ni SSO (proposés sur devis), résiliation et prorata décrits comme dans les CGV sans automatisme, panneau d'accueil sans « validation pro sous 24 h ». Vérifié en production : anciens textes absents de `/tarifs` et de l'accueil, six prix inchangés, liens de paiement conformes à la référence gelée (`tests/paiements-geles.json` : deux empreintes mises à jour, 12 liens identiques) | engagements de support (délais de réponse) non vérifiables dans le produit : à confirmer par le fondateur ; `public/llms.txt` dit encore que ClairDossier ne réalise pas d'analyse par IA (vrai tant que l'interrupteur est en « pilote », à réécrire à l'ouverture) |
| 29/11 | **[PRODUCTION RÉELLE]** **Plafond de dossiers imposé par le serveur** (comptes de test fictifs, avant le gel) : compte de test B limité à 3 — 4e validation refusée (`DOSSIER_QUOTA_EXCEEDED`), y compris en passant par un brouillon puis « transmis », et après mise à la corbeille ; dérogation de B rétablie ensuite | plafond de chacune des sept offres non rejoué en production (prouvé en local) ; écart des dossiers validés avant l'abonnement : décision du fondateur |
| 29/11 | **[PRODUCTION RÉELLE]** **« Mon compte » rejoué à l'écran** (compte de test, avant le gel) : À décider, Depuis votre dernière visite, automatisations, préférences | sur la branche ces blocs sont regroupés (non déployé) |
| 29/11 | **[PRODUCTION RÉELLE]** **Rappel confirmé depuis l'assistant → échéance réelle en base** (15/12/2026, dossier d'essai). Défaut trouvé : l'assistant ne comprenait pas « 15 décembre 2026 » | correctif sur la branche (`6f5c34c`, puis relecture adverse), prouvé en local, **non déployé** |
| 29/11 | **[PRODUCTION RÉELLE]** **Constats de comptes lus le 29/11** : hébergeur de prévisualisation Vercel en impayé (« Payment failed… before your account is shut down », facture à venir 23,93 $) ; fournisseur d'IA : 208,29 USD de crédits promotionnels, expirant les 23 et 25/12/2026, aucun moyen de paiement | paiements du fondateur (voir « Interventions humaines obligatoires ») |
| 29/11 | **[PRODUCTION RÉELLE]** **GEL DE LA PRODUCTION décidé par le fondateur le 29/11** : production restée au commit `62f010e`, migrations jusqu'à `20261130170000`, interrupteur d'analyse « pilote » ; jeton d'accès temporaire à la base révoqué ; aucune fusion, aucune migration, aucun secret modifié depuis | levée du gel = décision du fondateur ; plan prêt : `PLAN_MISE_EN_PRODUCTION.md` |
| 29/11 | **[PRODUCTION RÉELLE]** (constat) / **[LOCAL (tests)]** (correctif) **Défaut de sécurité CRITIQUE découvert par relecture adverse et DÉJÀ PRÉSENT en production** : chemin de fichier d'une pièce contrôlé seulement par préfixe (garde de `20261130160000` + moteur) → le moteur, avec sa clé de service, pouvait être amené à lire une adresse hors de l'espace du compte ; non exploitable tant que l'interrupteur reste sur « pilote » (seuls les comptes de test passent) ; correctif prêt sur la branche (garde stricte `storage_path_valid` + contrôle `storagePathSafe` dans le moteur, tests SQL verts) | **à installer en priorité à la validation** (`PLAN_MISE_EN_PRODUCTION.md` § 2) ; d'ici là, ne pas quitter « pilote » ni ajouter de compte client à la liste |
| 29/11 | **[LOCAL (tests)]** **Six chantiers V20 fusionnés sur `feat/v20-suite`** (départ `62f010e`) : collaborateurs (`b06097a`, migration `20261201120000`, sièges 0 / 1 / 4 / 4 / 14 / illimité) ; notifications poussées (`1446f78`, `20261201130000`, chiffrement conforme au vecteur de la RFC 8291) ; pièces identiques d'un même lot et synthèse par lots (`76d19cf`, `20261201140000`) ; recherche sur tous les dossiers, heure choisie, pièce reçue à la minute (`a10fd0b`, `20261201150000`) ; dépôt reprenable, partage vers l'application, suppression de compte depuis le site (`e8454a8`) ; plafonds non contournables par les brouillons et droits prouvés offre par offre (`d2f1d32`, `20261201160000`, `DROITS_PAR_OFFRE.md`). Chaque migration a son retour arrière, rejoué en test | rien n'est installé ; aucun envoi réel de notification, aucun appel réel au modèle pour la synthèse par lots, aucun essai sur téléphone ; `push-send` et `ai-worker` jamais exécutés sous Deno |
| 29/11 | **[LOCAL (tests)]** **Continuité fournisseur, commandes rapides, sécurité des notifications** (`f3fd68b`) : un refus de compte du fournisseur d'IA (crédits, clé, accès, modèle) met les travaux en attente 30 min sans échec ni essai consommé, alerte quotidienne au fondateur, arrêt propre après 48 h (`tests/ai-provider-hold.test.ts`, codes relus sur la documentation officielle le 29/11) ; commandes rapides depuis une pièce, un résultat, une échéance (`tests/commandes-rapides.test.ts`) ; abonnement de l'appareil retiré à la déconnexion, tailles bornées, plafond de dix appareils sous verrou | simulation de la panne en production décrite, non faite ; après 48 h la reprise passe par la console ; boutons des commandes rapides jamais vus à l'écran |
| 29/11 | **[LOCAL (tests)]** **Quatre relectures adverses, toutes « À CORRIGER », puis reprise** (`0f7b18a`) : 1 constat critique (chemin de fichier, ci-dessus), une quinzaine de constats moyens (transfert de ligne entre comptes, livrable substitué, corbeille visible d'un membre, suppression de compte incomplète si le stockage échoue, partage reçu d'un site tiers, bilans en double, recherche tronquée, dépense payée non inscrite, action rendue alors que le modèle a été payé…) et une vingtaine de faibles — corrigés avec un test chacun. Non corrigés, consignés : dossiers validés avant l'abonnement (décision du fondateur), pièce en double décomptée d'un essai, clés `deleted_by` sans cascade | aucun essai contre un vrai Supabase (tout sur PGlite avec bouchons) ; concurrence réelle non rejouée (une seule connexion) |
| 29/11 | **[LOCAL (tests)]** **Mon compte « dossiers d'abord »** (`b365df2`, `1176e07`, migration `20261202110000`) : créer et déposer en tête, Mes dossiers, bloc unique d'attention, navigation à 4 entrées ; vu à l'écran sur serveur local avec un faux Supabase (390 et 1280 px) : liste des dossiers à 365 px du haut au lieu de 2 512 | vrai Supabase, iPhone et lecteur d'écran non essayés ; mesures : `SIMPLIFICATION_MESURES.md` |
| 29/11 | **[LOCAL (tests)]** **Création d'un dossier en 2 étapes** (`d16b614`) : 5 étapes → 2, 3 choix obligatoires → 0, 8 clics + 1 saisie → 3 clics ; vu à l'écran sur serveur local sans Supabase | insertion réelle, refus de plafond et échec partiel non exécutés contre un serveur ; application mobile encore en 5 étapes ; une dizaine de textes publics décrivent encore 5 étapes |
| 29/11 | **[LOCAL (tests)]** **Page dossier en 3 onglets** (`35ecb25`) : Vue d'ensemble / Documents / Suivi, ligne d'état aux cinq libellés imposés, assistant dans l'en-tête, anciens liens conservés ; 12 tests, aucun test existant modifié | **[NON VÉRIFIÉ]** à l'écran par son chantier (mesures comptées dans le code) : à rejouer dans la démo ; conflit avec `docs/MASTER_PROMPT.md` II.7.3 à valider par le fondateur ; défaut lu dans le code au commit `ee1ab6f` : la proposition de renommage ne se déclenche pas (la création écrit « oui », la page attend « true ») |
| 29/11 | **[LOCAL (tests)]** **Pages publiques allégées** (`e74edf1`) : accueil 11 354 → 5 576 px (1280 px), « comment ça marche » en une section de trois temps ; balises SEO identiques sur 49 pages comparées, build et prérendu refaits | le message d'accueil annonce l'analyse alors que le service est en « pilote » (condition écrite à l'écran) : mise en ligne à lier à la décision d'ouverture ; délais de réponse annoncés à confirmer ; aucune mesure Lighthouse |
| 29/11 | **[LOCAL (tests)]** **Catalogue « Personnaliser mon espace » sur devis** (`b0ada02`, `e24af9d`, `274cb23`, migration `20261201170000`) : 35 services, 4 catégories, aucun prix ni paiement, demande de devis avec suivi et annulation, bloc dans la console ; catalogue vu à l'écran sur /demo (build local) | parcours connecté (envoi, liste, annulation, console) jamais vu à l'écran ; classement « Disponible sur devis » / « Sur étude » = HYPOTHÈSE à valider service par service |
| 29/11 | **[DÉMO (navigateur, base embarquée)]** **Socle de démonstration isolée** (`e449634`, `276c364`) : `npm run build:demo`, le vrai site sur une base PostgreSQL embarquée (PGlite) où sont rejouées les vraies migrations, 7 profils fictifs ; essayé dans Chromium en local : entrée par profil en 1 clic, Mon compte, dossier, dépôt, plafond (« Nouveau client » : 6e dossier refusé), cloisonnement, collaborateur, console ; 0 requête vers un Supabase réel ; build de production sans trace de `src/demo` ni de PGlite (feuille de style identique à l'octet) | aucun hébergement à ce stade (déploiement par l'orchestrateur) ; Safari, Firefox, téléphone non essayés ; première visite ≈ 11 Mo |
| 29/11 | **[LOCAL (tests)]** **Moteur de démonstration** (`0fbed33`) : lecture par règles, synthèse, six documents (13 fichiers), 13 dossiers fictifs et 47 pièces sur 3 profils, coût 0 ; 8 tests dont 2 sur PGlite avec toutes les migrations | **[NON VÉRIFIÉ]** : branchement sur le socle (en cours le 29/11 dans un autre chantier) et lecture de PDF dans un vrai navigateur |
| 29/11 | **[LOCAL (tests)]** **Conformité** (`52aea7f`, documents seulement) : AIPD § 6 bis (sept traitements nouveaux, toujours NON SIGNÉE), registre A13 à A20 et B5 à B7, services de push décrits, écarts E17 à E26, `docs/ia/PROJETS_TEXTES_JURIDIQUES.md` (projets non publiés), `PLAN_MISE_EN_PRODUCTION.md` (préparé, non exécuté) | signature, avis du conseil et validation des textes : fondateur ; textes de loi non lus listés dans le document |
| 29/11 | **[LOCAL (tests)]** **Tests de la branche au 29/11** : 712 tests unitaires, 255 tests SQL (PGlite) verts avant l'assemblage de la démonstration | **[NON VÉRIFIÉ]** : suites complètes après la dernière fusion (`ee1ab6f`) et après le branchement du moteur de démonstration — à relancer |
| 29/11 | **Matrice** `ETAT_FONCTIONNALITES.md` mise à jour : 176 fonctions (165 + 11) ; 26 lignes réévaluées ; en production N-03 et N-12 dégradées à « partiel » (défaut de chemin) ; rien de la branche n'est compté « OK » en production. Mesures avant → après : `SIMPLIFICATION_MESURES.md`. Reprise : `ETAT_REPRISE.md` (section du 29/11) | — |

Niveaux de preuve des lignes du 29/11 : **PRODUCTION RÉELLE** (constaté sur www.clair-dossier.com, la base de
production ou un compte de service, avec des comptes de test fictifs) · **LOCAL (tests)** (tests du dépôt ou écran
sur serveur local, sans aucun accès distant) · **DÉMO (navigateur, base embarquée)** (build de démonstration ouvert
dans un navigateur) · **NON VÉRIFIÉ** (écrit, jamais exécuté dans les conditions décrites).

## Interventions humaines obligatoires (au 29/11/2026)

Rien de ce qui suit ne peut être fait par un agent. Ordre : ce qui a une date d'abord.

| # | Intervention | Qui | Pourquoi, échéance | Référence |
|---|---|---|---|---|
| 1 | Poser un moyen de paiement chez le fournisseur d'IA | fondateur | 208,29 USD de crédits promotionnels expirent les 23 et 25/12/2026 ; sans paiement l'analyse s'arrête (sur la branche : travaux mis en attente et alerte, non déployé) | ligne « Constats de comptes » |
| 2 | Régler l'impayé de l'hébergeur de prévisualisation (Vercel) | fondateur | menace de fermeture du compte ; facture à venir 23,93 $ ; le lien de démonstration y sera hébergé | ligne « Constats de comptes » |
| 3 | Décider de l'écart de plafond : dossiers validés avant l'abonnement | fondateur | non décomptés mais analysables dès l'abonnement (rejoué en local : 8 + 5 = 13 dossiers analysés sur une offre à 5) ; touche le décompte gelé | `DROITS_PAR_OFFRE.md` § 6, point 15 |
| 4 | Signer l'AIPD et obtenir l'avis du conseil (secret professionnel, services de push, collaborateurs) | fondateur + conseil | préalable à toute ouverture au-delà de « pilote » et à l'installation des collaborateurs et des notifications | `docs/ia/AIPD.md` § 6 bis et § 7, `docs/ia/CONFORMITE_ECARTS.md` (J7 à J10) |
| 5 | Valider les projets de textes juridiques (CGV, confidentialité, mentions d'écran) | fondateur + conseil | projets « À VALIDER, non publiés » ; à publier avant d'ouvrir collaborateurs, suppression en libre-service, devis, notifications | `docs/ia/PROJETS_TEXTES_JURIDIQUES.md` |
| 6 | Corriger l'affichage « 1 utilisateur » des offres | fondateur (instruction écrite : fichier de tarification gelé) | devient inexact dès l'installation des collaborateurs (sièges 0 / 1 / 4 / 4 / 14 / illimité) | écart E19 ; `DROITS_PAR_OFFRE.md` § 6, point 3 |
| 7 | Créer la clé de réception Resend « clairdossier-reception » | fondateur | Resend exige un code reçu par e-mail ; puis secret `RESEND_INBOUND_API_KEY` et variable `VITE_INBOUND_EMAIL_DOMAIN` | ligne du 28/11 « Messagerie entrante » |
| 8 | Enrôler le second facteur de l'administrateur | fondateur | double authentification activée au niveau du projet le 28/11, facteur non enrôlé | ligne du 28/11 « Authentification » |
| 9 | Opérations Supabase à coordonner avec Gérard | fondateur + Gérard | installer en premier le correctif de chemin de fichier, puis les migrations `20261201120000` → `20261202110000` avec sauvegarde et contrôle ; fonctions, secrets VAPID ; test de restauration, taille de calcul, version de Postgres | `PLAN_MISE_EN_PRODUCTION.md`, `DOSSIER_GERARD.md` |
| 10 | Essais sur appareils réels (iPhone, Android) | fondateur | installation, notifications poussées, partage Android, photo au dépôt, barre basse et zones sûres : jamais essayés sur un appareil physique | `PWA.md`, lignes O-05 à O-17 de la matrice |

Décisions de produit en attente, sans date : conflit entre les 3 onglets de la page dossier et
`docs/MASTER_PROMPT.md` II.7.3 ; classement « Disponible sur devis » / « Sur étude » des 35 services ; délais de
réponse annoncés sur Contact et Sécurité ; moment de la mise en ligne de l'accueil (il annonce l'analyse alors que
le service est en « pilote »).

## Autorisations consignées (mot pour mot du mandat, section 01)

Accord général de finalisation, de mise en production « dans le périmètre des opérations prévues », accord
juridique et financier « de principe ». Limites posées par le même mandat : plafonds financiers existants,
aucune dépense illimitée, aucune signature juridique inventée, consentements propres aux clients, mode pilote
conservé tant que les prérequis juridiques ne sont pas effectivement satisfaits, paiements Stripe LIVE
inchangés, lien universel des essais gratuits non activé.

## Texte du mandat

```yaml
# ============================================================
# CLAIRDOSSIER ULTRA-TECH V20 — FINAL MASTER
# MANDAT UNIQUE, GLOBAL ET DÉFINITIF
# INTELLIGENCE | AUTOPILOT | PERFORMANCE | MULTICLIENTS
# QUALITÉ MAXIMALE | TOKENS MINIMAUX | AUTONOMIE MAXIMALE
# ============================================================

projet:
  nom: "ClairDossier Ultra-Tech"
  production: "https://www.clair-dossier.com"
  github: "romancg13/[www.clair-dossier.com](https://www.clair-dossier.com)"
  supabase: "buzgokfmxpmyceppvjpp"
  organisation: "ClairDossier Production"
  offre_supabase: "Pro"
  responsable_supabase: "Gérard (Fouzi prof)"
  version_reference: "770f99e"
  mandats_consolides: "V6 à V19 inclus"

MISSION_ABSOLUE: >
  Finaliser intégralement ClairDossier depuis sa création.

  Reprendre toutes les fonctionnalités, innovations,
  améliorations et exigences formulées jusqu'au V19.

  Ne rien oublier, ne rien dégrader, ne rien recommencer
  inutilement et ne supprimer aucune fonctionnalité utile.

  ClairDossier doit devenir une plateforme universelle,
  administrative, documentaire et juridique intelligente,
  destinée à tous ses clients actuels et futurs.

  Le client dépose ses documents.
  ClairDossier travaille automatiquement pour lui.
  Les résultats apparaissent sans intervention humaine
  systématique.

  Livrer un produit réellement opérationnel, rapide,
  simple, sécurisé, rentable et évolutif.

  Un seul site.
  Une seule application.
  Un seul compte.
  Un seul abonnement.
  Un seul environnement client.

  Ceci est mon dernier mandat technique.
  Aucun nouveau prompt ne doit être nécessaire.

# ============================================================
# 01 — AUTORISATIONS ET MODE D'EXÉCUTION
# ============================================================

autorisations:
  - Mon accord général de finalisation est déjà donné.
  - Mon accord de mise en production est déjà donné
    dans le périmètre des opérations prévues.
  - Mon accord juridique et financier de principe
    a également été donné.
  - Ne pas redemander les autorisations déjà acquises.
  - Consigner précisément ces autorisations.
  - Respecter les plafonds financiers autorisés.
  - Ne pas engager de dépenses illimitées.
  - Ne pas inventer de signature juridique.
  - Respecter les consentements propres aux clients.
  - Respecter les permissions des services externes.

execution:
  environnement: "Claude Code local sur mon Mac"
  navigateur: "Google Chrome connecté"
  modele: "Fable 5.2 Medium si disponible"
  alternative: "Sonnet ou Opus disponible, effort Medium"
  approfondissement: "High uniquement si nécessaire"
  ultracode: false
  organisation: "Un agent principal, tâches indépendantes parallélisées"

  directives:
    - Vérifier la connexion effective à Chrome.
    - Utiliser les sessions déjà authentifiées.
    - Utiliser CLI, MCP, API et navigateur selon disponibilité.
    - Effectuer toutes les configurations accessibles.
    - Ne me déléguer aucune programmation.
    - Ne me demander aucun nouveau prompt.
    - Ne contourner aucune authentification.
    - Ne modifier aucun autre projet.
    - Ne jamais exposer les identifiants ou secrets.

# ============================================================
# 02 — REPRISE INTELLIGENTE DEPUIS LE DÉBUT
# ============================================================

sources_internes:
  - docs/recette/ETAT_REPRISE.md
  - docs/recette/ETAT_FONCTIONNALITES.md
  - docs/recette/DOSSIER_GERARD.md
  - docs/recette/DEPLOIEMENT_PRODUCTION.md
  - docs/recette/QUOTAS_IA.md
  - docs/recette/RENTABILITE.md
  - docs/recette/PWA.md
  - docs/ia/AIPD.md
  - docs/ia/DOSSIER_ACTIVATION_IA.md
  - docs/ia/DPA_PROJET.md
  - FEATURE_INVENTORY.md
  - TODO_ADMIN.md
  - Historique GitHub, PR, migrations et tests.
  - Exigences et décisions des mandats V6 à V19.

acquis_a_confirmer:
  - Transfert Supabase effectué le 28 novembre 2026.
  - Organisation ClairDossier Production active.
  - Correctif de sécurité installé.
  - Supervision administrateur installée.
  - pg_cron opérationnel.
  - Synchronisation Stripe installée selon le dernier rapport.
  - Moteur Anthropic installé en production.
  - Assistant IA déployé.
  - PR 75 à 79 fusionnées.
  - Publication automatique développée.
  - Import ZIP corrigé.
  - Premiers résultats progressifs développés.
  - Nouvelles CGV et confidentialité publiées.
  - AIPD actualisée mais signature à vérifier.
  - Deux comptes techniques fictifs conservés.
  - Interrupteur IA actuellement en mode pilote selon le rapport.
  - 501 tests unitaires et 147 SQL annoncés.
  - 151 fonctionnalités recensées.

actions:
  - Vérifier uniquement les écarts depuis ces acquis.
  - Identifier le dernier commit réellement en production.
  - Vérifier les migrations effectivement installées.
  - Identifier les fonctionnalités restantes.
  - Réconcilier les documents historiques contradictoires.
  - Reprendre les fonctionnalités anciennes non retestées.
  - Ne pas confondre développé, déployé et opérationnel.

# ============================================================
# 03 — CLIENTÈLE UNIVERSELLE
# ============================================================

clientele:
  - Artisans
  - Commerçants
  - Entrepreneurs
  - Indépendants
  - TPE
  - PME
  - Grandes entreprises
  - Professions libérales
  - Avocats
  - Experts-comptables
  - Associations
  - Particuliers selon les offres proposées

regles:
  - Aucun moteur exclusivement réservé aux avocats.
  - Aucun traitement exclusivement réservé au fondateur.
  - Aucun compte privilégié nécessaire au fonctionnement.
  - Aucun nouveau client à activer manuellement.
  - Fonctionnalités attribuées selon les droits de son offre.
  - Adapter les analyses au secteur et aux documents.
  - Respecter les obligations propres à chaque activité.
  - Permettre l'accueil de nouveaux clients sans intervention
    systématique du fondateur ou de Gérard.

# ============================================================
# 04 — INSCRIPTION ET ACTIVATION AUTOMATIQUES
# ============================================================

parcours_client:
  - Création du compte.
  - Vérification de l'email et identité si nécessaire.
  - Souscription à une offre.
  - Synchronisation automatique Stripe.
  - Attribution automatique des droits.
  - Information claire concernant l'IA.
  - Acceptation unique par compte.
  - Activation des fonctionnalités éligibles.
  - Création du premier dossier.
  - Dépôt des pièces.
  - Analyse automatique.
  - Publication automatique des résultats.
  - Suivi et notifications.

verifications:
  - Nouveaux comptes et comptes existants.
  - Renouvellements et changements d'abonnement.
  - Résiliations et expirations.
  - Collaborateurs autorisés.
  - Droits par entreprise et par utilisateur.
  - Réinitialisation du mot de passe.
  - Déconnexion et changement de compte.
  - Synchronisation site et PWA.

protection:
  - Aucun contournement des abonnements.
  - Aucun faux abonnement attribué.
  - Aucune acceptation effectuée à la place d'un client.
  - Aucun traitement rétroactif non autorisé.
  - Ne pas activer le lien universel des deux essais gratuits.

# ============================================================
# 05 — INTELLIGENCE ADAPTATIVE MULTISECTORIELLE
# ============================================================

types_dossiers:
  - Recouvrement
  - Impayés
  - Devis et factures
  - Litiges commerciaux
  - Contrats
  - Baux
  - Prud'hommes
  - Ressources humaines
  - Relations clients et fournisseurs
  - Assurances
  - Administratif
  - Juridique
  - Comptabilité documentaire
  - Autres dossiers

moteur:
  - Identifier la nature réelle des documents.
  - Comprendre automatiquement leur contexte.
  - Adapter le vocabulaire au secteur du client.
  - Identifier parties, dates, montants et références.
  - Identifier engagements et obligations.
  - Identifier échéances et urgences.
  - Détecter les incohérences.
  - Détecter les pièces manquantes.
  - Distinguer faits, déclarations et hypothèses.
  - Proposer des prochaines actions pertinentes.
  - Vérifier les sources de chaque information importante.
  - Consulter les sources juridiques officielles si pertinent.

qualite:
  - Aucune date inventée.
  - Aucun montant inventé.
  - Aucune jurisprudence inventée.
  - Aucune référence juridique non vérifiée.
  - Distinguer facture échue et impayé démontré.
  - Identifier explicitement les informations incertaines.
  - Respecter les activités professionnelles réglementées.
  - Ne pas transformer chaque dossier en analyse juridique.

# ============================================================
# 06 — AUTOPILOT INTÉGRAL
# ============================================================

declencheurs:
  - Création d'un dossier avec pièces.
  - Dépôt d'un document.
  - Import de plusieurs documents.
  - Ajout d'une pièce complémentaire.
  - Réception d'un email autorisé.
  - Import depuis smartphone ou PWA.
  - Modification pertinente d'un dossier.

workflow_serveur:
  - Vérifier l'intégrité du fichier.
  - Identifier son propriétaire et son dossier.
  - Vérifier les droits et quotas.
  - Mettre le travail en file persistante.
  - Déclencher immédiatement le worker.
  - Extraire le contenu.
  - Effectuer l'OCR si nécessaire.
  - Classer automatiquement la pièce.
  - Analyser les informations.
  - Consolider les données du dossier.
  - Générer les six rendus.
  - Enregistrer les documents dans Storage privé.
  - Publier automatiquement les résultats validés.
  - Actualiser le tableau de bord.
  - Actualiser la chronologie.
  - Actualiser les échéances et dates.
  - Préparer les prochaines actions et relances.
  - Notifier le client.

exigences_absolues:
  - Aucun clic supplémentaire pour lancer une analyse autorisée.
  - Aucun dépôt manuel des rendus générés.
  - Aucune validation administrative systématique.
  - Aucun rafraîchissement manuel.
  - Aucun navigateur ouvert nécessaire.
  - Aucun travail perdu en cas de fermeture de l'application.
  - Actualisation automatique à chaque nouvelle pièce.
  - Conservation des corrections et versions précédentes.

publication:
  - Vérifier que review_mode est correctement configuré.
  - Publier automatiquement les résultats fiables.
  - Ne pas imposer une relecture manuelle par défaut.
  - Conserver une relecture humaine facultative.
  - Isoler les résultats présentant des anomalies.
  - Préserver les résultats déjà publiés.
  - Ne pas refaire une analyse simplement pour republier.

# ============================================================
# 07 — SIX RENDUS PROFESSIONNELS
# ============================================================

rendus:
  - Résumé IA
  - Tableau de bord
  - Chronologie
  - Dates modifiables
  - Échéances et calendrier
  - Relances e-mails

design:
  - Véritable logo ClairDossier en haut à gauche.
  - Charte originale bleu nuit, blanc et or.
  - Six compositions professionnelles distinctes.
  - Hiérarchie visuelle claire.
  - Informations importantes mises en évidence.
  - Présentation premium sans apparence générique IA.
  - Contenu adapté au dossier et au métier.
  - Sources documentaires consultables.
  - Corrections éditables et persistantes.

exports:
  - PDF
  - DOCX
  - XLSX
  - CSV
  - ICS
  - ZIP

# Constat du 01/12/2026 (code et tests) : six documents = 13 fichiers en production
# (ai-worker → buildDeliverables : « Dates modifiables » en XLSX + CSV seulement) ;
# 14 fichiers sur le serveur de recette (rendus/categoryFiles : PDF « Dates » en plus).
# Détail : docs/recette/ETAT_FONCTIONNALITES.md, § D.

exigences:
  - Génération automatique des six rendus.
  - Enregistrement automatique dans le bon dossier.
  - Publication cohérente par révision.
  - Téléchargements individuels et groupés.
  - Préserver les documents historiques.
  - Aucun appel IA pour un simple téléchargement.
  - Ne jamais afficher un document inexistant.
  - Vérifier les fichiers effectivement générés.

# ============================================================
# 08 — CLAIRDOSSIER INTELLIGENCE / ASSISTANT IA
# ============================================================

interface:
  nom: "Max — ClairDossier Intelligence"
  position: "Discrète, à droite de Vos résultats"
  fonctionnement: "Identique sur le site et la PWA"

capacites:
  - Véritable conversation avec un modèle IA.
  - Historique privé et mémoire professionnelle.
  - Réponses progressives en streaming.
  - Recherche dans les dossiers autorisés.
  - Comparaison documentaire.
  - Consultation des six rendus.
  - Analyse et organisation des informations.
  - Création de tâches et échéances.
  - Préparation des courriers.
  - Préparation des relances.
  - Identification des pièces manquantes.
  - Détection proactive des urgences.
  - Détection des contradictions.
  - Résumé des changements depuis la dernière visite.
  - Création d'automatisations en langage naturel.
  - Exécution des outils internes autorisés.
  - Rapports périodiques.

architecture:
  - Registre fermé d'outils autorisés.
  - Contrôles des droits côté serveur à chaque action.
  - Contexte documentaire limité au compte autorisé.
  - Aucun accès direct aux secrets.
  - Aucun SQL arbitraire.
  - Aucun terminal exposé au modèle.
  - Aucune navigation externe incontrôlée.
  - Vérifier réellement les résultats des outils.

autonomie:
  classement: "Automatique"
  analyses: "Automatiques après activation"
  generation_documentaire: "Automatique"
  notifications_internes: "Automatiques"
  actions_internes: "Selon autorisations et workflows"
  relances_externes: "Selon workflow explicitement autorisé"
  engagements_juridiques: "Validation humaine appropriée"
  suppressions_definitives: "Confirmation obligatoire"
  paiements: "Aucune autonomie financière"

# ============================================================
# 09 — AGENTS IA ET AUTOMATISATIONS
# ============================================================

# Statut réel de chaque agent (code, tests) : docs/max/AGENTS_STATUT.md (01/12/2026).
agents_metier:
  - Agent documentaire
  - Agent administratif
  - Agent juridique
  - Agent contrats
  - Agent financier
  - Agent synthèse
  - Agent vigilance
  - Agent relance
  - Agent qualité
  - Agent supervision
  - Agent commercial interne dans le périmètre autorisé

fonctionnalites:
  - Analyse et classement automatiques.
  - Surveillance des contrats et échéances.
  - Détection des anomalies.
  - Demandes de pièces complémentaires.
  - Rapports et bilans périodiques.
  - Préparation et suivi des relances.
  - Détection des tâches prioritaires.
  - Centre d'actions multidossiers.
  - Workflows personnalisables.
  - Automatisations en langage naturel.
  - Historique des exécutions.
  - Modification, suspension et annulation.
  - Reprise automatique des incidents récupérables.

architecture:
  - Réutiliser le moteur commun.
  - Ne pas multiplier les agents coûteux artificiellement.
  - Utiliser pg_cron et les événements serveur.
  - Utiliser une file de travaux persistante.
  - Vérifier les exécutions réelles.
  - Empêcher les doubles exécutions.
  - Vérifier les droits avant chaque automatisation.
  - Arrêter les travaux non autorisés.

preuve_obligatoire: >
  Une automatisation créée doit réellement s'exécuter,
  même lorsque le site, la PWA et Claude Code sont fermés.

  Fournir une preuve datée de son exécution et
  de son résultat dans l'espace du client.

# ============================================================
# 10 — PERFORMANCE IA MAXIMALE
# ============================================================

fournisseur_principal: "Anthropic API"

performances_historiques_a_reconfirmer:
  premier_resultat_1_piece: "7 secondes"
  publication_1_piece: "15 secondes"
  essai_10_pieces: "30 secondes"
  essai_50_pieces: "87 secondes"
  essai_250_pieces: "À mesurer"

routage_intelligent:
  - Vérifier les modèles Anthropic réellement disponibles.
  - Utiliser un modèle rapide pour les extractions simples.
  - Utiliser un modèle intermédiaire pour les analyses courantes.
  - Utiliser un modèle avancé pour les raisonnements complexes.
  - Activer le routage rapide existant après benchmark.
  - Ne pas utiliser systématiquement le modèle le plus cher.
  - Adapter dynamiquement la longueur des réponses.
  - Réserver le raisonnement approfondi aux tâches pertinentes.
  - Ne jamais envoyer de pièces sensibles à un autre fournisseur
    sans validation juridique et contractuelle.

optimisations:
  - Déclenchement événementiel après dépôt confirmé.
  - Conserver pg_cron comme filet de sécurité.
  - Vérifier la migration 20261129120000.
  - Extraire le texte natif avant OCR lorsque pertinent.
  - Réserver la vision aux documents qui le nécessitent.
  - Paralléliser les extractions indépendantes.
  - Borner la concurrence par client et globalement.
  - Garantir l'équité entre comptes.
  - Réutiliser les extractions validées.
  - Dédupliquer les documents au sein du compte autorisé.
  - Consolider une seule fois par lot cohérent.
  - Réanalyser uniquement les éléments modifiés.
  - Optimiser les schémas de réponse.
  - Valider les sorties structurées côté serveur.
  - Réutiliser les correctifs JSON des versions précédentes.
  - Limiter les nouvelles tentatives coûteuses.
  - Ne pas retenter aveuglément les erreurs HTTP 400.
  - Utiliser le prompt caching autorisé si rentable.
  - Optimiser la taille du contexte.
  - Activer le streaming de l'assistant.
  - Paralléliser la génération des rendus si bénéfique.
  - Ne jamais perdre en exactitude pour gagner du temps.

fiabilite:
  - Verrouillage atomique des travaux.
  - Idempotence par document, dossier et révision.
  - Réservation du budget avant chaque appel.
  - Réconciliation du coût après appel.
  - Gestion des erreurs 429 et 5xx.
  - Temporisation progressive des nouvelles tentatives.
  - Respect des limites des Edge Functions.
  - File de traitement des échecs persistants.
  - Reprise après interruption.
  - Aucune duplication des rendus.

objectifs_performance:
  interface_apres_depot: "Retour immédiat après confirmation"
  premiers_resultats_simples: "5 à 10 secondes ou mieux"
  analyse_complete_simple: "30 à 45 secondes maximum visé"
  dossier_10_pieces: "Améliorer les 30 secondes mesurées"
  dossier_50_pieces: "Améliorer les 87 secondes mesurées"
  dossier_250_pieces: "Mesurer et optimiser réellement"

mesures:
  - Attente en file.
  - Extraction native.
  - OCR.
  - Latence API.
  - Temps avant premier token.
  - Consolidation.
  - Génération des rendus.
  - Publication.
  - Actualisation frontend.
  - Temps total.
  - Coût réel.
  - Médiane et P95 selon le nombre d'essais disponibles.

regle: >
  Les objectifs sont des cibles d'optimisation,
  pas des garanties commerciales.

  Comparer les performances avant/après sur des
  corpus identiques et des conditions comparables.

  Ne jamais inventer une mesure.

# ============================================================
# 11 — ANALYSE PROGRESSIVE ET TABLEAU DE BORD
# ============================================================

fonctionnement:
  - Confirmer immédiatement le dépôt.
  - Afficher les premiers résultats vérifiés.
  - Distinguer résultats provisoires et définitifs.
  - Actualiser chaque résultat automatiquement.
  - Afficher une progression fondée sur l'état réel.
  - Conserver la dernière version fiable.
  - Afficher les pièces non lues avec un motif compréhensible.
  - Permettre au client de quitter la page.
  - Notifier lorsque le traitement est terminé.

tableau_de_bord:
  - Situation actuelle.
  - Résumé court.
  - Trois priorités essentielles.
  - Informations urgentes.
  - Parties concernées.
  - Montants importants.
  - Dates importantes.
  - Chronologie.
  - Échéances.
  - Pièces manquantes.
  - Anomalies.
  - Prochaines actions.
  - Relances préparées.
  - Six rendus disponibles.
  - Dernière actualisation.

synchronisation:
  - Utiliser Realtime sécurisé si pertinent.
  - Prévoir une interrogation adaptative de secours.
  - Suivre l'analyse quel que soit l'onglet.
  - Corriger définitivement la première publication.
  - Actualiser les pièces, résultats et échéances ensemble.
  - Garantir la cohérence après reconnexion.
  - Préserver les modifications humaines.
  - Ne jamais afficher un faux pourcentage de progression.

# ============================================================
# 12 — SIMPLICITÉ ABSOLUE DU SITE
# ============================================================

philosophie: >
  Le client doit comprendre ClairDossier en quelques secondes,
  même sans compétence technique.

  Il ne doit pas apprendre à utiliser un logiciel complexe.

parcours:
  - "Déposez vos documents."
  - "ClairDossier s'en occupe."
  - "Consultez vos résultats."

simplifier:
  - Accueil.
  - Inscription.
  - Connexion.
  - Tarifs.
  - Mon compte.
  - Création de dossier.
  - Import de documents.
  - Tableau de bord.
  - Assistant IA.
  - Automatisations.
  - Téléchargements.
  - Notifications.

regles_ux:
  - Une action principale visible par contexte.
  - Trois priorités maximum au premier niveau hors urgences.
  - Informations complémentaires au second niveau.
  - Aucun bloc vide inutile.
  - Aucun jargon technique.
  - Aucun bouton redondant.
  - Aucune instruction manuelle obsolète.
  - Aucun message contradictoire.
  - Aucun formulaire inutilement long.
  - Accessibilité clavier et lecteur d'écran.
  - Navigation optimisée sur mobile.
  - Psychologie inversée discrète et honnête.
  - Aucun mécanisme commercial trompeur.

identite_visuelle:
  - Conserver le véritable logo.
  - Conserver le site original comme référence.
  - Conserver les couleurs et typographies.
  - Conserver le Hero premium.
  - Conserver les animations utiles.
  - Conserver les contenus et pages historiques.
  - Aucun redesign générique.
  - Aucune interface donnant une impression de site IA.
  - Toute simplification doit préserver les fonctions utiles.

# ============================================================
# 13 — PERFORMANCE WEB, SEO ET STABILITÉ
# ============================================================

optimisations:
  - Réduire le JavaScript initial.
  - Charger les composants lourds à la demande.
  - Optimiser les images et polices.
  - Optimiser les animations.
  - Supprimer les requêtes réseau redondantes.
  - Optimiser les requêtes Supabase et leurs index.
  - Éviter les signatures inutiles de centaines de fichiers.
  - Paginer ou virtualiser les grandes listes.
  - Éviter les rechargements complets de pages.
  - Isoler les composants défaillants.
  - Corriger les erreurs JavaScript.
  - Gérer les données vides ou invalides.
  - Gérer les erreurs réseau avec reprise.
  - Préserver les données en cours de dépôt.

objectifs:
  lighthouse_performance_mobile: "95+ pages publiques"
  lighthouse_seo: "100 lorsque réalisable"
  accessibilite: "95+ et vérifications manuelles pertinentes"
  LCP: "2,5 secondes ou moins"
  INP: "200 millisecondes ou moins"
  CLS: "0,1 ou moins"

seo:
  - Préserver toutes les URL existantes.
  - Vérifier titres et métadonnées.
  - Vérifier sitemap et robots.txt.
  - Vérifier les liens internes.
  - Vérifier les données structurées pertinentes.
  - Vérifier l'indexation et les erreurs 404.
  - Préserver le référencement national.
  - Ne jamais indexer les espaces privés.
  - Ne jamais indexer les pièces et dossiers clients.

mesures:
  - Tests desktop et mobile.
  - Lighthouse sur les pages principales.
  - Core Web Vitals réels lorsque disponibles.
  - Distinguer mesures laboratoire et utilisateurs réels.
  - Aucune note Lighthouse artificiellement annoncée.

# ============================================================
# 14 — STOCKAGE EXTENSIBLE ET GROS DOSSIERS
# ============================================================

objectif: >
  Supprimer les limites arbitraires de stockage
  et permettre une croissance réelle de ClairDossier.

actions:
  - Vérifier les capacités Supabase Storage.
  - Vérifier les limites de taille réellement applicables.
  - Optimiser les imports volumineux.
  - Utiliser les transferts reprenables TUS si pertinent.
  - Permettre les dépôts multiples.
  - Afficher leur progression réelle.
  - Vérifier l'intégrité des fichiers.
  - Détecter les formats réels par signature de fichier.
  - Sécuriser les imports ZIP.
  - Prévenir les archives malveillantes et démesurées.
  - Dédupliquer sans exposer les données intercomptes.
  - Préserver les originaux.
  - Préserver toutes les versions nécessaires.
  - Vérifier les téléchargements individuels et groupés.
  - Optimiser les coûts de stockage et de transfert.

tests_capacite:
  - 1 fichier.
  - 10 fichiers.
  - 50 fichiers.
  - 250 fichiers dans un dossier.
  - 20 dossiers contenant chacun 250 fichiers.
  - Plusieurs tailles et formats.
  - Import interrompu puis repris.
  - Plusieurs utilisateurs simultanés.

regles:
  - Tester la capacité sans déclencher inutilement 5 000 appels IA.
  - Distinguer stockage, quotas IA et nombre de dossiers.
  - Ne pas inventer une capacité physiquement illimitée.
  - Documenter les limites contractuelles et techniques.
  - Préserver les droits inclus dans chaque offre.

# ============================================================
# 15 — MESSAGERIE AUTOMATIQUE
# ============================================================

solution_prioritaire: "Resend Inbound"

actions:
  - Vérifier le compte Resend existant.
  - Vérifier ses clés et domaines.
  - Configurer la réception dédiée à ClairDossier.
  - Utiliser une adresse privée par client ou dossier.
  - Permettre le transfert depuis Gmail et Outlook.
  - Récupérer automatiquement les pièces jointes.
  - Vérifier les signatures des webhooks.
  - Contrôler les expéditeurs et destinataires.
  - Identifier automatiquement le dossier concerné.
  - Placer les rattachements incertains en attente sécurisée.
  - Empêcher les doublons.
  - Contrôler les fichiers malveillants.
  - Déclencher les traitements IA autorisés.
  - Actualiser automatiquement les résultats.
  - Tester l'envoi et la réception réels.
  - Tester les notifications et relances autorisées.

connecteurs_oauth:
  - Vérifier l'état des connecteurs Gmail et Microsoft.
  - Finaliser les applications OAuth si nécessaires
    aux fonctionnalités effectivement promises.
  - Utiliser les permissions minimales.
  - Chiffrer les jetons côté serveur.
  - Prévoir renouvellement et révocation.
  - Respecter les validations imposées par les fournisseurs.

protections:
  - Préserver la messagerie principale.
  - Ne modifier aucun autre domaine.
  - Ne remplacer aucun MX existant sans nécessité validée.
  - Aucun email envoyé aux vrais clients pendant les tests.
  - Ne pas confondre transfert d'emails et synchronisation intégrale.
  - Aucune souscription supplémentaire non autorisée.

# ============================================================
# 16 — STRIPE ET ABONNEMENTS
# ============================================================

priorite: "Préserver intégralement les paiements existants"

offres_historiques_a_verifier:
  - Essentiel 19 EUR
  - Entrepreneur 39 EUR
  - PME20 49 EUR
  - PME50 89 EUR
  - Pro 169 EUR
  - Premium 299 EUR
  - Personnalisée sur devis

actions:
  - Vérifier les tarifs réellement commercialisés.
  - Vérifier les produits et liens Stripe.
  - Vérifier les abonnements réellement actifs.
  - Vérifier la synchronisation avec Supabase.
  - Vérifier les clés restreintes et secrets serveur.
  - Vérifier les signatures des webhooks.
  - Vérifier les événements dupliqués.
  - Vérifier les événements reçus dans le désordre.
  - Vérifier les renouvellements.
  - Vérifier les résiliations.
  - Vérifier les paiements échoués.
  - Vérifier l'attribution automatique des droits.
  - Vérifier les collaborateurs et quotas.
  - Prévoir une réconciliation périodique des abonnements.
  - Préserver les droits acquis et remises historiques.

options_provisoires:
  Automation_Pro: "19 EUR/mois à vérifier"
  Vigilance_Pro: "29 EUR/mois à vérifier"
  Pilotage_Pro: "39 EUR/mois à vérifier"

options:
  - Réconcilier les options développées et promises.
  - Vérifier les coûts et prestations correspondants.
  - Éviter toute double facturation.
  - Préparer les options restantes sans les vendre
    avant validation complète de leurs parcours.

sandbox:
  - Respecter la décision de reporter les tests Stripe.
  - Réutiliser les tests techniques existants.
  - Tester les webhooks sans prélèvement réel.
  - Ne pas déclarer un paiement non testé comme validé.
  - Ne pas ouvrir de nouvelles ventes non vérifiées.

interdictions:
  - Aucun changement de tarif LIVE.
  - Aucun changement de produit LIVE.
  - Aucun changement des liens de paiement.
  - Aucun prélèvement réel de test.
  - Aucun remboursement automatique.
  - Aucun abonnement supplémentaire pour utiliser la PWA.
  - Aucun faux abonnement accordé.

# ============================================================
# 17 — RENTABILITÉ ET BUDGET IA AUTOMATIQUE
# ============================================================

decision:
  budget_mensuel_definitif: "Non fixé"
  consommation: "Évolutive selon l'usage réel"
  marge_directe_cible: "70 % minimum à vérifier"
  recharge_automatique: false

actions:
  - Vérifier les plafonds existants réellement autorisés.
  - Réconcilier plafonds worker et assistant.
  - Vérifier la limite de 12 EUR par compte.
  - Ne pas appliquer aveuglément le même plafond à toutes les offres.
  - Calculer un plafond soutenable par abonnement.
  - Distinguer euros et dollars dans les calculs.
  - Mesurer le coût par modèle.
  - Mesurer le coût par document.
  - Mesurer le coût par dossier.
  - Mesurer le coût par client.
  - Mesurer le coût par automatisation.
  - Mesurer le coût des traitements échoués.
  - Intégrer OCR, hébergement et stockage.
  - Intégrer transferts, Stripe et support.
  - Calculer les marges réelles.
  - Calculer le seuil de rentabilité.
  - Simuler les usages faibles, normaux et intensifs.
  - Prévoir la croissance à 10, 100 et 1 000 clients.

supervision_financiere:
  - Tableau de bord privé du fondateur.
  - Dépenses journalières et mensuelles.
  - Coûts par client et offre.
  - Marges constatées.
  - Prévisions de consommation.
  - Alertes à 70, 90 et 100 pour cent.
  - Détection des consommations anormales.
  - Coupe-circuit global et individuel.
  - Réservation atomique avant chaque appel.
  - Protection contre un client consommant tout le budget.
  - Reprise contrôlée après renouvellement du quota.

continuite_anthropic:
  - Vérifier les crédits disponibles.
  - Vérifier les dates d'expiration de décembre.
  - Vérifier les crédits renouvelables éventuels.
  - Vérifier le moyen de paiement existant.
  - Préparer une continuité financière avant épuisement.
  - Configurer des alertes suffisamment anticipées.
  - Ne jamais dépendre des crédits personnels pour la rentabilité.

protections:
  - Ne pas augmenter automatiquement les plafonds autorisés.
  - Aucun engagement financier illimité.
  - Aucun changement automatique des prix.
  - Aucun supplément facturé sans base contractuelle.
  - Préserver les données si un plafond est atteint.
  - Identifier clairement le traitement partiel ou sans IA.
  - Ne pas supprimer une prestation contractuelle
    simplement pour améliorer artificiellement la marge.

# ============================================================
# 18 — APPLICATION PWA DÉFINITIVE
# ============================================================

domaine: "https://www.clair-dossier.com"
reference_installation: "https://a-portee-demo.vercel.app/"

actions:
  - Finaliser la véritable application ClairDossier.
  - Vérifier Installer l'application dans Mon compte.
  - Rendre l'installation accessible dès la première utilisation.
  - Utiliser le véritable logo comme icône.
  - Vérifier le manifest et les icônes adaptées.
  - Vérifier le lancement en mode autonome.
  - Vérifier le service worker sécurisé.
  - Vérifier la mise à jour entre deux versions.
  - Prévenir les rechargements pendant un dépôt.
  - Vérifier les imports de documents et photos.
  - Vérifier le partage entrant si compatible.
  - Finaliser les notifications Web Push compatibles.
  - Vérifier les raccourcis vers les dossiers.
  - Vérifier les retours OAuth et paiement.
  - Vérifier la synchronisation entre appareils.
  - Vérifier la déconnexion et le changement de compte.

compatibilite:
  - iPhone
  - iPad
  - Android
  - Mac
  - Windows

installation:
  android: "Invitation native si disponible"
  ordinateur: "Installation via navigateur compatible"
  iphone_ipad: "Instructions Ajouter à l'écran d'accueil"

securite:
  - Aucun document confidentiel en cache public.
  - Aucune réponse API privée en cache partagé.
  - Aucun historique IA exposé hors connexion.
  - Aucun résultat ancien affiché au mauvais utilisateur.
  - Aucun faux fonctionnement IA hors ligne.

regle: >
  La PWA est exactement le même ClairDossier,
  avec les mêmes comptes, droits, données et technologies.

  Ne pas créer une deuxième application commerciale.
  Ne pas promettre une publication App Store ou Play Store.

# ============================================================
# 19 — SUPABASE ET COORDINATION GÉRARD
# ============================================================

organisation:
  - Gérard conserve la gestion technique Supabase.
  - Conserver ClairDossier Production.
  - Aucun nouveau transfert.
  - Aucune recréation de la base.
  - Ne pas modifier ses permissions sans nécessité autorisée.

operations:
  - Vérifier les sauvegardes base et Storage.
  - Vérifier le correctif 20261125150000.
  - Vérifier la supervision 20261125140000.
  - Vérifier l'espace client 20261126120000.
  - Vérifier les migrations IA du 23 octobre et novembre.
  - Vérifier les migrations 20261128120000 et 20261128130000.
  - Vérifier la migration de performance 20261129120000.
  - Vérifier les migrations plus récentes.
  - Vérifier pg_cron, pg_net et les extensions nécessaires.
  - Vérifier les Edge Functions déployées.
  - Vérifier la configuration des workers.
  - Vérifier les permissions et fonctions privilégiées.
  - Vérifier les index et performances SQL.
  - Vérifier les limites de concurrence.

maintenance:
  - Vérifier si Nano vers Micro a été réalisé.
  - Vérifier la mise à jour PostgreSQL proposée.
  - Confirmer les coûts réels et la compatibilité.
  - Préparer une sauvegarde avant maintenance.
  - Regrouper les opérations compatibles en heure creuse.
  - Ne pas interrompre le service sans créneau autorisé.

coordination:
  - Préparer un seul dossier technique actualisé pour Gérard.
  - Fournir uniquement les migrations manquantes.
  - Fournir les commandes exactes et résultats attendus.
  - Fournir les contrôles et procédures de restauration.
  - Ne pas demander ses identifiants personnels.
  - Ne pas recommencer les interventions déjà vérifiées.
  - Continuer toutes les tâches indépendantes.

# ============================================================
# 20 — SÉCURITÉ MULTICLIENTS ABSOLUE
# ============================================================

verifications:
  - Isolation stricte des comptes.
  - Isolation des organisations.
  - Isolation des collaborateurs.
  - RLS sur toutes les tables exposées.
  - Contrôle des droits côté serveur.
  - Contrôle des permissions Storage.
  - URLs signées et accès privés.
  - Contrôle des fonctions SECURITY DEFINER.
  - Protection des comptes administrateurs.
  - Authentification robuste et MFA administrative adaptée.
  - Protection contre les accès directs non autorisés.
  - Protection contre les injections dans les documents.
  - Protection contre l'exfiltration par l'assistant.
  - Protection contre les abus de consommation.
  - Protection des uploads et archives.
  - Limitation des requêtes.
  - Analyse des dépendances et alertes critiques.
  - Vérification des secrets.
  - Journal d'audit sécurisé.

sauvegardes:
  - Sauvegarde de la base.
  - Sauvegarde séparée des fichiers Storage.
  - Stockage chiffré sous contrôle ClairDossier.
  - Empreintes et inventaire de restauration.
  - Test de restauration dans un environnement isolé.
  - Définition du délai de restauration acceptable.
  - Définition de la perte de données maximale acceptable.

interdictions:
  - Aucun secret dans le frontend.
  - Aucun secret dans les variables VITE.
  - Aucun secret dans GitHub ou les conversations.
  - Aucun journal contenant des pièces confidentielles.
  - Aucune donnée client transmise à un outil non autorisé.
  - Aucun cache partagé de documents privés.
  - Aucune suppression de preuve d'incident.
  - Aucun retour arrière réintroduisant une faille.

# ============================================================
# 21 — CONFORMITÉ JURIDIQUE GLOBALE
# ============================================================

objectif: >
  Finaliser la conformité de ClairDossier pour tous ses usages,
  et non uniquement pour les cabinets d'avocats.

documents:
  - CGV, notamment article 6.
  - Politique de confidentialité.
  - Mentions légales.
  - Contrat de sous-traitance DPA.
  - Analyse d'impact AIPD.
  - Registre des traitements.
  - Liste des sous-traitants.
  - Informations relatives aux agents IA.
  - Conditions de conservation et suppression.
  - Politique de sécurité et gestion des incidents.

verifications:
  - RGPD et bases légales des traitements.
  - Articles 9 et 10 pour les données concernées.
  - Article 28 pour la sous-traitance.
  - Article 32 pour la sécurité.
  - Articles 33 et 34 pour les violations.
  - Articles 35 et 36 pour l'AIPD.
  - Articles 44 à 49 pour les transferts internationaux.
  - Règlement européen IA et calendrier applicable.
  - Articles 54 et 66-5 de la loi du 31 décembre 1971.
  - Protection des consommateurs si clientèle concernée.
  - Engagements contractuels existants.
  - Droits des personnes concernées.
  - Obligations d'information et de transparence.

fournisseurs:
  - Vérifier le contrat Anthropic effectivement applicable.
  - Vérifier son DPA.
  - Vérifier la région réelle de traitement.
  - Vérifier la conservation des données.
  - Vérifier l'absence d'entraînement non autorisé.
  - Étudier la conservation nulle si accessible.
  - Étudier les mesures de minimisation et pseudonymisation.
  - Vérifier les sous-traitants Supabase, Resend et hébergeur.
  - Vérifier le fondement des transferts hors UE.
  - Évaluer les garanties complémentaires nécessaires.

jurisprudence:
  - Consulter exclusivement les décisions officielles.
  - Vérifier notamment CJUE C-311/18 du 16 juillet 2020.
  - Vérifier le cadre UE-USA actuellement applicable.
  - Ne jamais assimiler une décision ancienne
    à l'ensemble du droit applicable aujourd'hui.
  - Vérifier les dates, références et portée des décisions.

AIPD:
  - Reprendre la version actualisée de la PR 79.
  - Couvrir les nouveaux usages et automatisations.
  - Décrire la publication automatique.
  - Décrire l'assistant et ses outils.
  - Évaluer les risques pour les différents secteurs.
  - Déterminer les risques résiduels.
  - Préparer la conclusion définitive.
  - Vérifier si une consultation préalable est nécessaire.
  - Enregistrer uniquement une validation réellement donnée.
  - Ne jamais signer à ma place.

activation:
  - Préserver le mode pilote tant que les prérequis
    obligatoires ne sont pas effectivement satisfaits.
  - Utiliser exclusivement des données fictives pour les tests.
  - Après validation, ouvrir progressivement tous
    les comptes éligibles ayant accepté le traitement.
  - Ne pas limiter durablement le produit au fondateur.
  - Ne pas confondre mon accord général avec
    l'autorisation propre aux clients et aux données traitées.

# ============================================================
# 22 — HÉBERGEMENT COMMERCIAL ET INFRASTRUCTURE
# ============================================================

constat: >
  Vérifier l'hébergement réel du site.

  GitHub Pages peut être incompatible avec l'exploitation
  commerciale d'un SaaS selon ses conditions officielles.

actions:
  - Identifier l'hébergement actuellement utilisé.
  - Vérifier son adéquation contractuelle.
  - Préparer une production sur un hébergement commercial autorisé.
  - Privilégier Vercel Pro si déjà disponible et adapté.
  - Vérifier le forfait, les crédits et les coûts réels.
  - Vérifier les possibilités alternatives existantes.
  - Conserver le même dépôt GitHub.
  - Conserver le même domaine officiel.
  - Conserver le même projet Supabase.
  - Conserver le design et le référencement.
  - Conserver toutes les données et comptes.
  - Configurer les en-têtes de sécurité adaptés.
  - Vérifier HTTPS et les redirections.
  - Préparer une bascule DNS contrôlée et réversible.
  - Préserver les enregistrements MX, SPF, DKIM et DMARC.
  - Valider la nouvelle version avant toute bascule.
  - Ne pas perturber le site actuellement disponible.

protection:
  - Ne pas engager de nouvelle offre payante sans autorisation.
  - Ne pas migrer inutilement les données Supabase.
  - Ne pas recréer une architecture déjà fonctionnelle.
  - Ne pas conserver une infrastructure incompatible
    avec les conditions commerciales du fournisseur.

# ============================================================
# 23 — SUPERVISION ET AUTORÉPARATION
# ============================================================

console_fondateur:
  - Nombre de clients.
  - Abonnements actifs.
  - Consommation IA.
  - Coûts et marges.
  - Dossiers en cours de traitement.
  - Analyses terminées.
  - Automatisations réussies ou échouées.
  - État des services externes.
  - Incidents et alertes.
  - Capacité de stockage.
  - Performances.
  - État des sauvegardes.
  - Interrupteurs de sécurité.

supervision:
  - Détecter les travaux bloqués.
  - Détecter les files saturées.
  - Détecter les erreurs de publication.
  - Détecter les erreurs de synchronisation.
  - Détecter les webhooks en échec.
  - Détecter les connexions expirées.
  - Détecter les quotas proches de leur limite.
  - Détecter les indisponibilités API.
  - Détecter les régressions du site.
  - Vérifier périodiquement les parcours essentiels.

autoréparation:
  - Rejouer uniquement les tâches récupérables.
  - Limiter le nombre de tentatives.
  - Éviter les boucles infinies.
  - Conserver les données et résultats.
  - Alerter le responsable en cas d'échec persistant.
  - Préparer un diagnostic exploitable.
  - Ne pas modifier autonomement la sécurité de production.
  - Ne pas déployer du code généré sans tests.

# ============================================================
# 24 — RECETTE EXHAUSTIVE MULTICLIENTS
# ============================================================

environnement:
  - Utiliser une recette isolée.
  - Utiliser exclusivement des données fictives.
  - Réutiliser les deux comptes techniques existants.
  - Conserver leurs six dossiers fictifs.
  - Créer des profils de test supplémentaires si nécessaire.
  - Ne pas utiliser de vrais dossiers clients.

profils:
  - Artisan avec devis, factures et impayés.
  - Commerçant avec litige fournisseur.
  - PME avec contrats et échéances.
  - Indépendant avec dossier administratif.
  - Avocat avec dossier contentieux fictif.
  - Expert-comptable avec pièces fictives.
  - Compte sans abonnement.
  - Compte avec abonnement actif.
  - Entreprise avec plusieurs collaborateurs.

parcours_principal:
  - Inscription.
  - Connexion.
  - Attribution des droits autorisés.
  - Acceptation du traitement IA.
  - Création du dossier.
  - Dépôt de plusieurs pièces.
  - Fermeture du navigateur.
  - Exécution serveur.
  - Analyse réelle.
  - Génération des six rendus.
  - Publication automatique.
  - Notification.
  - Réouverture du dossier.
  - Vérification du tableau de bord.
  - Téléchargement des documents.
  - Question adressée à l'assistant.
  - Exécution d'une action interne autorisée.
  - Automatisation exécutée navigateur fermé.
  - Installation PWA.
  - Synchronisation des résultats.

scenarios_erreurs:
  - PDF illisible.
  - Archive ZIP renommée.
  - Fichier corrompu.
  - Document malveillant.
  - Fichier volumineux.
  - Données manquantes.
  - Réponse IA invalide.
  - Budget épuisé.
  - API indisponible.
  - Interruption réseau.
  - Worker interrompu.
  - Première publication.
  - Nouvelle pièce après publication.
  - Modification humaine après analyse.
  - Expiration d'un abonnement.
  - Révocation d'une autorisation.
  - Tentative d'accès intercompte.
  - Erreur d'un composant React.
  - Mise à jour de la PWA pendant un dépôt.

tests_charge:
  - Dossiers de 1, 10, 50 et 250 fichiers.
  - Capacité logique de 20 dossiers de 250 fichiers.
  - Utilisateurs simultanés par paliers.
  - Équité du traitement entre comptes.
  - Latence et consommation sous charge.
  - Limites API et serveur.
  - Saturation et récupération.
  - Chiffrage de capacité pour 10, 100 et 1 000 clients.

regle: >
  Les tests de charge sont effectués en environnement isolé,
  jamais au détriment du service des clients réels.

  Limiter les appels IA payants aux mesures indispensables.

  Ne pas présenter des tests simulés, locaux ou émulés
  comme une preuve complète de production.

# ============================================================
# 25 — MATRICE DE VALIDATION À 100 %
# ============================================================

source_unique: "docs/recette/ETAT_FONCTIONNALITES.md"

actions:
  - Reprendre les 151 fonctionnalités recensées.
  - Reprendre l'inventaire historique complet.
  - Ajouter les fonctionnalités développées depuis.
  - Vérifier chacune individuellement.
  - Actualiser les anciennes lignes.
  - Corriger les fonctions partiellement opérationnelles.
  - Finaliser les fonctions manquantes prévues.
  - Vérifier les fonctionnalités historiques.
  - Vérifier les services externes.
  - Vérifier le site et la PWA.

matrice:
  - Identifiant de fonctionnalité.
  - Description.
  - Offre concernée.
  - État local.
  - État recette.
  - État production.
  - État site Internet.
  - État PWA.
  - Appareil ou navigateur.
  - Test exécuté.
  - Preuve.
  - Commit.
  - Résultat.
  - Blocage éventuel.

statuts:
  - OPERATIONNEL_VERIFIE
  - VERIFIE_PAR_EMULATION
  - PARTIELLEMENT_OPERATIONNEL
  - DEVELOPPE_NON_TESTE
  - SIMULE
  - BLOQUE
  - NON_DEVELOPPE
  - VOLONTAIREMENT_DIFFERE
  - NON_APPLICABLE_JUSTIFIE

objectif: "100 % du périmètre actif applicable, réellement vérifié"

regles:
  - Aucun pourcentage artificiel.
  - Aucune fonctionnalité retirée pour améliorer le score.
  - Aucun nouveau report décidé pour atteindre 100 %.
  - Aucun test unitaire assimilé à un service opérationnel.
  - Aucun test local assimilé à la production.
  - Aucun appareil émulé assimilé à un appareil physique.
  - Distinguer couverture des tests et opérationnalité.
  - Expliquer séparément les fonctions volontairement différées.
  - Conserver Stripe sandbox et essai universel différés
    selon les décisions précédentes.
  - Ne pas déclarer la totalité du projet terminée
    si une fonctionnalité essentielle reste bloquée.

# ============================================================
# 26 — DÉPLOIEMENT DÉFINITIF
# ============================================================

prerequis:
  - Sauvegardes vérifiées.
  - Restauration testée.
  - Isolation des comptes validée.
  - Migrations cohérentes.
  - Tests essentiels réussis.
  - Abonnements synchronisés.
  - Véritable moteur IA vérifié.
  - Publication automatique vérifiée.
  - Automatisations vérifiées.
  - Messagerie vérifiée.
  - Conformité juridique effective.
  - Budgets de sécurité configurés.
  - Hébergement commercial compatible.
  - PWA installable.
  - Procédure de retour arrière disponible.

execution:
  - Vérifier les autorisations déjà données.
  - Coordonner les dernières migrations avec Gérard.
  - Configurer les secrets de production.
  - Préparer le commit final.
  - Exécuter typecheck et tests unitaires.
  - Exécuter les tests SQL.
  - Exécuter le build.
  - Vérifier les dépendances et secrets.
  - Vérifier les liens Stripe gelés.
  - Fusionner les PR validées.
  - Vérifier VITE_INTELLIGENCE=1.
  - Vérifier VITE_AI_ENGINE=1.
  - Vérifier les autres variables réellement nécessaires.
  - Déployer via le pipeline de production retenu.
  - Vérifier le SHA réellement servi.
  - Activer progressivement les comptes éligibles.
  - Vérifier les véritables parcours clients.
  - Vérifier le site et l'application officielle.
  - Contrôler les journaux et dépenses.
  - Corriger immédiatement les régressions récupérables.

rollback:
  - Conserver une version précédente fonctionnelle.
  - Préparer un retour arrière applicatif.
  - Préserver les nouvelles données clients.
  - Préférer les migrations additives compatibles.
  - Ne jamais supprimer une base pour résoudre un incident.
  - Ne jamais réintroduire une faille de sécurité.
  - Pouvoir suspendre le moteur IA indépendamment du site.

# ============================================================
# 27 — AUTONOMIE, VITESSE ET ÉCONOMIE DE TOKENS
# ============================================================

execution_express:
  - Réutiliser tous les travaux antérieurs.
  - Lire uniquement les fichiers pertinents.
  - Utiliser rg, Git diff et scripts ciblés.
  - Éviter les lectures répétitives du dépôt.
  - Éviter les audits redondants.
  - Éviter les refactorings non nécessaires.
  - Éviter les développements hors périmètre.
  - Éviter les sous-agents superflus.
  - Regrouper les commandes compatibles.
  - Paralléliser les tâches indépendantes.
  - Diagnostiquer rapidement les commandes bloquées.
  - Réutiliser les résultats de tests valides.
  - Corriger puis rejouer les tests concernés.
  - Effectuer une recette globale finale.
  - Ne pas produire de rapports intermédiaires volumineux.
  - Ne pas s'arrêter après chaque PR.
  - Ne pas me demander de poursuivre après chaque étape.

interventions_humaines_uniquement:
  - Authentification personnelle obligatoire.
  - MFA ou CAPTCHA.
  - Saisie sécurisée d'un secret inaccessible.
  - Signature juridique réellement nécessaire.
  - Validation d'une dépense dépassant les accords existants.
  - Autorisation imposée par un fournisseur.
  - Intervention Supabase réservée à Gérard.
  - Test sur appareil physique inaccessible.

regle: >
  Préparer entièrement chaque intervention indispensable.
  Regrouper les demandes restantes.

  Ne jamais me demander une manipulation technique
  que tu peux effectuer toi-même.

  Si une tâche est bloquée, continuer toutes les autres.

# ============================================================
# 28 — REPRISE AUTOMATIQUE DU MANDAT
# ============================================================

fichier_reference: "docs/recette/MANDAT_FINAL_V20.md"

actions:
  - Enregistrer ce mandat dans le dépôt du projet.
  - Ajouter une référence concise dans CLAUDE.md si pertinent.
  - Ne pas dupliquer inutilement les instructions existantes.
  - Enregistrer les décisions réellement prises.
  - Enregistrer les autorisations obtenues.
  - Enregistrer les tâches terminées et leurs preuves.
  - Enregistrer les prochaines tâches exactes.
  - Enregistrer les blocages réels.
  - Enregistrer le dernier commit et déploiement.
  - Ne stocker aucun secret dans ces documents.

reprise: >
  Si le contexte est compacté ou la session interrompue,
  reprendre automatiquement ce fichier à la réouverture.

  Ne jamais demander au fondateur de recopier
  les anciens prompts.

  Ce mandat reste la référence jusqu'à la livraison.

# ============================================================
# 29 — DOCUMENTATIONS OFFICIELLES
# ============================================================

references:
  anthropic_performance: "https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-latency"
  anthropic_cache: "https://platform.claude.com/docs/en/build-with-claude/prompt-caching"
  supabase_production: "https://supabase.com/docs/guides/deployment/going-into-prod"
  supabase_securite: "https://supabase.com/docs/guides/security/production-checklist"
  supabase_queues: "https://supabase.com/docs/guides/queues"
  supabase_webhooks: "https://supabase.com/docs/guides/database/webhooks"
  stripe: "https://docs.stripe.com/"
  resend: "https://resend.com/docs"
  vercel: "https://vercel.com/docs/plans"
  github_pages: "https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits"
  performance_web: "https://web.dev/articles/defining-core-web-vitals-thresholds"
  pwa: "https://web.dev/articles/install-criteria"
  rgpd: "https://eur-lex.europa.eu/eli/reg/2016/679/oj/fra"
  cnil: "https://www.cnil.fr/fr/realiser-une-analyse-dimpact-si-necessaire"
  legislation_francaise: "https://www.legifrance.gouv.fr/"

regle: >
  Vérifier les documentations applicables au moment
  de chaque opération sensible.

  Ne pas utiliser une méthode obsolète si une solution
  officielle plus fiable et performante existe.

  Ne pas changer une architecture stable simplement
  parce qu'une technologie plus récente est disponible.

# ============================================================
# 30 — LIVRAISON FINALE UNIQUE
# ============================================================

livraison_attendue:
  lien_officiel: "https://www.clair-dossier.com"
  site: "Déployé, fonctionnel et vérifié"
  application: "Installable depuis le domaine officiel"
  clientele: "Tous les clients éligibles actuels et futurs"
  intelligence: "Réelle, adaptative et universelle"
  assistant: "Proactif et capable d'exécuter les actions autorisées"
  analyses: "Automatiques"
  six_rendus: "Générés et publiés automatiquement"
  tableau_de_bord: "Actualisé automatiquement"
  agents: "Opérationnels"
  automatisations: "Exécutées côté serveur"
  messagerie: "Opérationnelle et sécurisée"
  abonnements: "Synchronisés automatiquement"
  stockage: "Extensible et testé"
  supervision: "Automatique"
  rentabilite: "Mesurée et surveillée"
  securite: "Vérifiée"
  conformite: "Documentée et effectivement validée"
  supabase: "Géré par Gérard"
  fonctionnalites: "100 % du périmètre actif vérifié"

rapport_final_unique:
  - Lien du site officiel.
  - Instructions simples d'installation PWA.
  - Commit réellement déployé.
  - État final des fonctionnalités.
  - Résultats des tests authentifiés.
  - Résultats des tests multiclients.
  - Performances avant et après.
  - Coûts IA réellement mesurés.
  - Rentabilité et capacité estimée.
  - Confirmation des sauvegardes.
  - Confirmation des paiements historiques inchangés.
  - Confirmation de la publication automatique.
  - Confirmation des automatisations réelles.
  - Éventuelles limites ou obligations résiduelles.

definition_termine: >
  ClairDossier ne peut être déclaré terminé
  que lorsque toutes les fonctionnalités essentielles
  sont réellement opérationnelles et vérifiées.

  Un nouveau client éligible doit pouvoir s'inscrire,
  s'abonner, déposer ses documents, fermer l'application
  et retrouver automatiquement ses résultats.

  Il doit pouvoir utiliser son assistant,
  télécharger ses rendus, suivre ses échéances,
  recevoir ses notifications et bénéficier des
  automatisations prévues par son offre.

  Le site officiel et l'application doivent fonctionner
  avec les mêmes données, performances et technologies.

  Aucun traitement manuel systématique ne doit subsister.

  Aucun blocage critique ne doit être dissimulé.

# ============================================================
# DIRECTIVE FINALE NON NÉGOCIABLE
# ============================================================

directive_finale: >
  Ceci est mon dernier prompt de finalisation.

  Reprends absolument tout ce qui a été mis en place
  depuis le début de ClairDossier.

  Ne me demande plus de rédiger un V21, V22 ou V23.

  Ne te limite pas à mon compte.
  Ne te limite pas aux avocats.
  Ne te limite pas à une démonstration.
  Ne te limite pas à une recette.
  Ne te limite pas à une activation visuelle.
  Ne considère pas les tests unitaires comme une preuve
  suffisante du fonctionnement complet du produit.

  ClairDossier doit être utilisable par tous les clients
  actuels et futurs, selon leurs droits et autorisations.

  Le client dépose ses documents.
  ClairDossier travaille pour lui.
  L'ensemble des résultats apparaît automatiquement.

  Effectue toutes les opérations accessibles.
  Coordonne les interventions de Gérard.
  Exploite Google Chrome lorsque nécessaire.
  Respecte mes autorisations déjà données.
  Ne redemande pas les mêmes accords.
  Ne contourne aucune obligation de sécurité.

  Termine toutes les fonctionnalités prévues.
  Corrige tous les défauts constatés.
  Optimise au maximum la vitesse, la simplicité,
  la précision et la rentabilité.

  Préserve intégralement l'identité de ClairDossier,
  les données clients et les paiements historiques.

  En cas de blocage externe, poursuis toutes les
  opérations indépendantes et identifie précisément
  la seule intervention nécessaire à sa résolution.

  Maximum de résultats.
  Maximum de simplicité.
  Maximum de performance.
  Maximum d'automatisation.
  Minimum de tokens.
  Sécurité et qualité non négociables.

  REPRENDS
  → FINALISE
  → GÉNÉRALISE
  → AUTOMATISE
  → ACCÉLÈRE
  → SIMPLIFIE
  → SÉCURISE
  → TESTE
  → CORRIGE
  → DÉPLOIE
  → VÉRIFIE
  → LIVRE.

  EXÉCUTE MAINTENANT.
```

| 29/11/2026 | Démo isolée déployée : https://clairdossier-demo-aeme9nzdk-clair-dossier.vercel.app/demonstration (projet Vercel `clairdossier-demo`, prévisualisation, sans domaine, noindex) — build `npm run build:demo` du commit `dd6b6fc` ; base embarquée dans le navigateur (43 migrations réelles), aucune requête vers Supabase de production (compteur de refus = 0), 0 lien de paiement LIVE. Vérifié dans le navigateur déployé : entrée par profil (Mon compte en 0,5 s), urgence affichée en tête, création de dossier avec 3 pièces → premiers résultats 3,5 s, six documents publiés 9,6 s ; catalogue sur devis, collaborateur, console d'administration, assistant (règles) vérifiés sur le serveur local du même build. | DÉMO |
| 29/11/2026 | Production NON modifiée : `main` = `62f010e`, aucune migration, aucun secret, aucune fusion. État : DEMO_PRETE_A_VALIDER. | PRODUCTION RÉELLE (inchangée) |

| 29/11/2026 | Recette « Original Intelligence » : branche `recette/original-intelligence` — site restauré sur la production `62f010e` (51 routes prérendues identiques, 0 pixel de différence à 390/1280 px sur /, /fonctionnalites, /securite, /tarifs, /connexion, /inscription), page dossier aux 5 onglets historiques, Mon compte original + ajouts discrets, création rapide ou « Renseigner moi-même », Max (ClairDossier Intelligence). Tests : 794 unitaires, 272 SQL. | LOCAL |
| 29/11/2026 | Projet Supabase de recette `clairdossier-recette` (vqtqlctjgfjngkqzvtzx, organisation Pro, autorisé par le fondateur), clé Anthropic de recette dans l'espace « ClairDossier Recette » plafonné à 15 $/mois ; 47 migrations, fonctions et secrets installés ; aucune clé Stripe ; site https://clairdossier-essai.vercel.app (noindex, sans compte Vercel). | RECETTE HÉBERGÉE |
| 29/11/2026 | Essai réel avec la vraie IA (compte fictif, 3 pièces texte fictives) : dossier créé en 0,8 s ; 3 lectures en 19–26 s ; synthèse et 13 fichiers (six rendus) publiés 93 s après la création ; coût 30,8 c€ (modèle Opus par défaut du code) → modèles alignés sur la production (Sonnet) ensuite ; contradiction devis/facture/courriel détectée ; Max : étape affichée à 2 s, relances préparées en brouillon < 20 s. | RECETTE HÉBERGÉE |
