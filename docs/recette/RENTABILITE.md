# Rentabilité de l'IA — état au 28/11/2026

> **Note du 30/12/2026 — historique et remplacé.** Tout ce qui concerne ici une IA externe (clé `ANTHROPIC_API_KEY`, `npm run ia:commission`, faux serveur `faux-anthropic`, activation du moteur hébergé) n'est plus à suivre : l'analyse se fait avec un moteur local, sur les serveurs du client (`deploy/sur-site/README.md`). Envois coupés en production le 30/12/2026 à 04:49.

> Document d'aide à la décision. **Aucun prix, aucun quota, aucun plafond en service n'est modifié.**
> Chaque chiffre porte son statut : **VÉRIFIÉ** (mesure ou tarif public, source nommée),
> **HYPOTHÈSE** (estimation à lever), **SIMULATION** (scénario de calcul, pas un résultat commercial).
> Ce document n'est pas un conseil comptable ou fiscal : faire relire la structure de coûts et le régime de TVA par un expert-comptable.

## Trois décisions à prendre

1. **Enregistrer un moyen de paiement chez Anthropic avant le 23 décembre 2026 et relever la limite fournisseur** : les 214 USD de crédits expirent les 23 et 25 décembre, et la limite actuelle de 25 USD par mois ne couvre qu'environ 1 500 pages, soit moins que le quota d'une seule offre Pro (2 000 pages).
2. **Remplacer le plafond unique de 12 € par compte par un plafond par offre** (tableau dans `QUOTAS_IA.md`) : à 1,5 c€ la page, 12 € s'arrêtent à 800 pages, donc un client Pro (30 € au quota plein) ou Premium (75 €) serait mis en pause avant d'avoir consommé ce qu'il a payé ; même constat pour l'assistant, où 1 USD s'arrête à 157 questions sur les 400 (Pro) et 1 000 (Premium) promises.
3. **Mesurer 100 pages réelles avant de vendre Pro et Premium à plein quota** : Premium ne garde 70 % de marge directe que si la page réelle coûte moins de 1,54 c€ (Pro : 2,22 c€), alors que la mesure sur pièces fictives donne déjà 1,5 c€ ; à 2,5 c€ la page, Premium tombe à 50 % et Pro à 64 %.

## Ce qui est mesuré (VÉRIFIÉ)

Production, 28/11/2026, pièces fictives d'une page, modèle `claude-sonnet-5-5`
(2 USD par million de jetons en entrée, 10 en sortie — barème `supabase/functions/_shared/ai-pipeline.ts`).
Taux retenu partout : **1 EUR = 1,0963 USD, soit 1 USD = 0,9122 EUR** (taux de référence BCE du 24/11/2026, déjà utilisé dans le dépôt ; non actualisé le 28/11).

| Opération | Coût mesuré | Soit |
|---|---|---|
| Lecture d'une pièce d'une page | ≈ 1,2 c€ | 1,32 c USD |
| Synthèse d'un dossier d'1 pièce | 1,3 c€ | — |
| Synthèse d'un dossier de 10 pièces | 2,9 c€ | ≈ 0,18 c€ par pièce supplémentaire |
| Synthèse d'un dossier de 50 pièces | 9,3 c€ | ≈ 0,16 c€ par pièce supplémentaire |
| Dossier complet, 1 pièce (lecture + synthèse + six documents) | 2,5 c€ | 2,5 c€ par pièce |
| Dossier complet, 10 pièces | 15 c€ | 1,50 c€ par pièce |
| Dossier complet, 50 pièces | 73 c€ | 1,46 c€ par pièce |
| Dossier complet, 4 pièces mixtes (contrat, facture, e-mail) | 9,4 c€ | 2,35 c€ par pièce |
| Assistant, 6 questions | 0,0382 USD | 0,64 c USD = 0,58 c€ par question |

Autres faits vérifiés :

- Les six documents n'ajoutent pas de coût mesurable à la synthèse : un dossier de 10 pièces = 10 lectures + 1 synthèse = 14,9 c€, mesuré 15 c€ (recoupement des mesures).
- Le modèle rapide `claude-haiku-5-5` (0,10 / 0,50 USD par million) lit 15 fois moins cher mais perd des références : **non retenu**.
- 27 comptes, **1 abonnement payant actif** (Business PME 20). Aucun usage client réel n'est encore mesuré.
- Plafonds en service : lecture 12 € par compte et 20 € global par mois ; assistant 1 USD par compte et 5 USD global par mois ; limite côté fournisseur 25 USD par mois ; crédits promotionnels 214 USD (≈ 195 €), aucun moyen de paiement enregistré.

## Coût par page réelle (HYPOTHÈSE)

Le quota contractuel se compte en **pages**, et une page réelle est plus longue qu'une page fictive. Fourchette retenue, tout compris (lecture + part de synthèse) :

| Hypothèse | Coût par page | Justification |
|---|---|---|
| Basse | 1,0 c€ | Pièces de 3 pages et plus : les consignes et le schéma de réponse (envoyés une fois par pièce) se répartissent sur plusieurs pages. |
| **Centrale** | **1,5 c€** | Égale à la mesure « dossier complet » sur pièces d'une page (1,46 à 1,50 c€). |
| Haute | 2,5 c€ | Pièces d'une page denses, numérisations, relectures ; proche de la mesure sur 4 pièces mixtes (2,35 c€ par pièce). |

Raisonnement en jetons : un PDF est transmis page par page (texte + image de la page), soit de l'ordre de 1 500 à 3 000 jetons d'entrée par page (ordre de grandeur de la documentation Anthropic, **non revérifié le 28/11**) → 0,27 à 0,55 c€ d'entrée par page ; la sortie (extraction avec citations, 300 à 800 jetons par page) ajoute 0,27 à 0,73 c€ ; la part de synthèse 0,05 à 0,18 c€. À lever par une mesure sur 100 pages réelles (registre des coûts `ai_usage`).

Coût d'une question à l'assistant : 0,58 c€ **mesuré** sur de petits dossiers ; hypothèse haute **1,74 c€** (trois fois la mesure, pour un dossier volumineux dont le contexte est plus long) — HYPOTHÈSE.

## Coûts unitaires retenus

| Unité | Coût | Statut |
|---|---|---|
| Une page lue (tout compris) | 1,0 / **1,5** / 2,5 c€ | HYPOTHÈSE (centrale ancrée sur la mesure) |
| Un document produit (chacun des six) | pas de coût mesurable en plus de la synthèse | VÉRIFIÉ par recoupement |
| Un dossier de 10 pièces d'une page | 15 c€ | VÉRIFIÉ |
| Un dossier de 50 pièces d'une page | 73 c€ | VÉRIFIÉ |
| Un dossier de 10 pièces de 3 pages réelles | 30 à 75 c€ (central 45 c€) | HYPOTHÈSE |
| Une question à l'assistant | 0,58 c€ (haut : 1,74 c€) | VÉRIFIÉ sur 6 questions / HYPOTHÈSE |
| Encaissement d'un abonnement | 1,5 % + 0,25 € + 0,7 % | VÉRIFIÉ (tarif public), applicabilité au compte À CONFIRMER |

## Frais et coûts fixes (pages tarifaires consultées le 28/11/2026)

| Poste | Tarif public | Statut |
|---|---|---|
| Stripe, carte standard de l'EEE | 1,5 % + 0,25 € par paiement (carte premium EEE 2,8 % ; britannique 2,5 % ; internationale 3,15 % ; + 2 % si conversion) | VÉRIFIÉ — stripe.com/fr/pricing |
| Stripe Billing (abonnements) | 0,7 % du volume récurrent | VÉRIFIÉ pour le tarif ; À CONFIRMER qu'il s'applique aux liens de paiement du compte (compté ici par prudence) |
| Supabase, offre Pro | 25 USD par mois (≈ 22,80 €), dont 10 USD de calcul ; inclus : 8 Go de base, 100 Go de fichiers, 250 Go de trafic sortant, 100 000 utilisateurs actifs, 2 millions d'appels de fonctions ; au-delà : 0,125 USD/Go de base, 0,0213 USD/Go de fichiers, 0,09 USD/Go de trafic, 2 USD par million d'appels | VÉRIFIÉ — supabase.com/pricing ; facture réelle À CONFIRMER |
| GitHub Pages (site) | 0 € | VÉRIFIÉ dans le dépôt (hébergement actuel) ; conditions d'usage commercial À CONFIRMER |
| Resend (e-mails) | Gratuit jusqu'à 3 000 e-mails par mois et 100 par jour ; Pro 20 USD pour 50 000 | VÉRIFIÉ — resend.com/pricing ; offre réellement souscrite À CONFIRMER |
| Vercel (recette uniquement) | Hobby 0 USD ; Pro 20 USD par siège et par mois, 20 USD d'usage inclus | VÉRIFIÉ — vercel.com/pricing ; offre souscrite et droit d'usage commercial en Hobby À CONFIRMER |
| Nom de domaine, comptabilité, assurance, outils | inconnus | HYPOTHÈSE — aucune source dans le dépôt |

Seul coût fixe prouvé : **Supabase, ≈ 22,80 € par mois**. Le seuil de rentabilité est donc donné pour deux niveaux de fixes : 22,80 € (prouvé) et 250 € (HYPOTHÈSE du document précédent, sans rémunération du fondateur).

Prix des offres : nets, « TVA non applicable » d'après le document précédent — régime À CONFIRMER.

## Coût IA et marge directe par offre (SIMULATION)

Marge directe = (prix − coût IA − frais Stripe) / prix. Usage en part du quota mensuel de pages **et** d'actions. Cible : 70 %.

| Offre | Prix | Usage | Pages | Actions | Coût IA bas | Coût IA central | Coût IA haut | Frais Stripe | Marge (central) | Marge (haut) |
|---|---|---|---|---|---|---|---|---|---|---|
| Essentiel | 19 € | faible 20 % | 10 | 0 | 0,10 € | 0,15 € | 0,25 € | 0,67 € | 96 % | 95 % |
| Essentiel | 19 € | normal 50 % | 25 | 0 | 0,25 € | 0,38 € | 0,62 € | 0,67 € | 95 % | 93 % |
| Essentiel | 19 € | intensif 100 % | 50 | 0 | 0,50 € | 0,75 € | 1,25 € | 0,67 € | 93 % | 90 % |
| Entrepreneur | 39 € | faible 20 % | 30 | 4 | 0,32 € | 0,47 € | 0,82 € | 1,11 € | 96 % | 95 % |
| Entrepreneur | 39 € | normal 50 % | 75 | 10 | 0,81 € | 1,18 € | 2,05 € | 1,11 € | 94 % | 92 % |
| Entrepreneur | 39 € | intensif 100 % | 150 | 20 | 1,62 € | 2,37 € | 4,10 € | 1,11 € | 91 % | 87 % |
| Business PME 20 | 49 € | faible 20 % | 60 | 10 | 0,66 € | 0,96 € | 1,67 € | 1,33 € | 95 % | 94 % |
| Business PME 20 | 49 € | normal 50 % | 150 | 25 | 1,65 € | 2,40 € | 4,19 € | 1,33 € | 92 % | 89 % |
| Business PME 20 | 49 € | intensif 100 % | 300 | 50 | 3,29 € | 4,79 € | 8,37 € | 1,33 € | 88 % | 80 % |
| Business PME 50 | 89 € | faible 20 % | 160 | 30 | 1,77 € | 2,57 € | 4,52 € | 2,21 € | 95 % | 92 % |
| Business PME 50 | 89 € | normal 50 % | 400 | 75 | 4,44 € | 6,44 € | 11,31 € | 2,21 € | 90 % | 85 % |
| Business PME 50 | 89 € | intensif 100 % | 800 | 150 | 8,87 € | 12,87 € | 22,61 € | 2,21 € | 83 % | 72 % |
| Pro | 169 € | faible 20 % | 400 | 80 | 4,46 € | 6,46 € | 11,39 € | 3,97 € | 94 % | 91 % |
| Pro | 169 € | normal 50 % | 1 000 | 200 | 11,16 € | 16,16 € | 28,48 € | 3,97 € | 88 % | 81 % |
| Pro | 169 € | intensif 100 % | 2 000 | 400 | 22,32 € | 32,32 € | 56,97 € | 3,97 € | 79 % | ⚠ 64 % |
| Premium | 299 € | faible 20 % | 1 000 | 200 | 11,16 € | 16,16 € | 28,48 € | 6,83 € | 92 % | 88 % |
| Premium | 299 € | normal 50 % | 2 500 | 500 | 27,90 € | 40,40 € | 71,21 € | 6,83 € | 84 % | 74 % |
| Premium | 299 € | intensif 100 % | 5 000 | 1 000 | 55,81 € | 80,81 € | 142,42 € | 6,83 € | 71 % | ⚠ 50 % |

Lecture :

- En usage faible et normal, **toutes les offres dépassent 70 %**, même à l'hypothèse haute.
- Au quota plein, Essentiel à Business PME 50 restent au-dessus de 70 % dans tous les cas (PME 50 : 72 % à l'hypothèse haute).
- **Pro et Premium ne tiennent 70 % au quota plein que si la page réelle reste proche de la mesure** : Premium n'a que 0,04 c€ de marge de sécurité par page (1,54 c€ au plus), Pro 0,7 c€ (2,22 c€ au plus).
- L'offre personnalisée (sur devis) n'est pas chiffrée : fixer son quota de pages à partir de 1,5 à 2,5 c€ la page.
- Facturation annuelle (−10 %) : jusqu'à 3 points de marge en moins au quota plein (Premium : 68 % au lieu de 71 % au coût central).

Le client payant actuel (Business PME 20) coûte au plus 4,79 € par mois au quota plein (8,37 € à l'hypothèse haute) : les plafonds en service suffisent pour lui.

## Seuil de rentabilité (SIMULATION)

Contribution = prix − frais Stripe − coût IA. Les trois répartitions de clients sont des HYPOTHÈSES (aucune donnée de vente : un seul client payant).

| Répartition des clients | Revenu moyen | Contribution (usage normal, coût central) | Contribution (quota plein, coût haut) | Seuil avec 22,80 € de fixes | Seuil avec 250 € de fixes | Seuil 250 € au pire cas |
|---|---|---|---|---|---|---|
| A — entrée de gamme (60 % Essentiel, 30 % Entrepreneur, 10 % PME 20) | 28,00 € | 26,31 € | 24,32 € | 1 client | 10 clients | 11 clients |
| B — répartie (35 / 30 / 15 / 10 / 7 / 3 %, document précédent) | 55,40 € | 50,10 € | 40,49 € | 1 client | 5 clients | 7 clients |
| C — PME (10 / 20 / 30 / 25 / 10 / 5 %) | 78,50 € | 70,29 € | 54,60 € | 1 client | 4 clients | 5 clients |

Aujourd'hui : 1 client à 49 € couvre l'offre Supabase (22,80 €), ses frais Stripe (1,33 €) et son IA. Le seuil dépend surtout du montant réel des coûts fixes, pas de l'IA.

## Projection à 10, 100 et 1 000 clients (SIMULATION, répartition B)

| Clients payants | Revenu mensuel | IA, usage faible | IA, usage normal | IA, quota plein (central) | IA, quota plein (haut, pire cas) | Résultat (usage normal, 250 € de fixes) |
|---|---|---|---|---|---|---|
| 10 | 554 € | 15 € (17 USD) | 38 € (42 USD) | 77 € (84 USD) | 134 € (147 USD) | 251 € |
| 100 | 5 540 € | 153 € (168 USD) | 383 € (420 USD) | 766 € (840 USD) | 1 344 € (1 474 USD) | 4 760 € |
| 1 000 | 55 400 € | 1 533 € (1 681 USD) | 3 832 € (4 201 USD) | 7 665 € (8 403 USD) | 13 445 € (14 739 USD) | 49 849 € |

Ce n'est ni une prévision de ventes ni une promesse de chiffre d'affaires : uniquement l'effet de la taille sur les coûts.

Plafonds à prévoir (aucun n'est modifié par ce document) :

| Clients payants | Plafond global à prévoir (lecture + assistant) | Limite fournisseur à demander | Observation |
|---|---|---|---|
| 1 (aujourd'hui) | en service : 20 € + 5 USD — suffisant | 25 USD — suffisant | pire cas du client actuel : 8,37 € |
| 10 | ≈ 135 € (147 USD) | 150 USD | la limite de 25 USD est dépassée dès l'usage normal (42 USD) |
| 100 | ≈ 1 350 € (1 474 USD) | 1 500 USD | palier d'usage Anthropic et débit par minute À CONFIRMER dans la Console |
| 1 000 | ≈ 13 500 € (14 739 USD) | 15 000 USD | négocier un engagement de volume ; étudier le traitement différé (−50 %, non mesuré) |

Règle simple : plafond global = somme des plafonds par offre des clients actifs (voir `QUOTAS_IA.md`) ; limite fournisseur légèrement au-dessus.

Stockage (HYPOTHÈSE : 0,5 Mo par page, usage normal, pièces conservées 12 mois) :

| Clients payants | Pages lues par mois | Fichiers ajoutés par mois | Cumul à 12 mois | Surcoût Supabase |
|---|---|---|---|---|
| 10 | 2 388 | 1,2 Go | 14 Go | 0 € (100 Go inclus) |
| 100 | 23 875 | 11,7 Go | 140 Go | ≈ 0,80 € par mois |
| 1 000 | 238 750 | 117 Go | 1 400 Go | ≈ 25 € par mois |

Le stockage reste marginal face à l'IA. À 1 000 clients, les 8 Go de base de données inclus seront dépassés (résultats de lecture conservés) : 0,125 USD par Go, ordre de grandeur de quelques euros par mois (HYPOTHÈSE). La cadence du moteur (une exécution par minute) n'a pas été mesurée à cette échelle.

## Crédits promotionnels

214 USD ≈ 195 € ≈ 13 000 pages au coût central : largement suffisant pour le client actuel jusqu'à leur expiration (23 et 25 décembre 2026). **Après cette date, sans moyen de paiement, la lecture et l'assistant s'arrêtent.** Les crédits ne changent ni les marges ni le seuil : ils ne sont comptés nulle part ci-dessus. Leurs conditions d'emploi pour un service commercial restent À CONFIRMER dans la Console.

## Limites de cette analyse

- Mesures faites sur des pièces fictives d'une page ; aucune pièce réelle, aucun mois d'usage client.
- Les 26 comptes sans abonnement ne sont pas chiffrés : leur consommation éventuelle (essai) est bornée par les plafonds en service — À CONFIRMER dans le registre des coûts.
- Temps du fondateur, support et acquisition non comptés.
- `scripts/rentabilite.mjs` repose encore sur les estimations du 25/11 (2,5 c€ par pièce, 8 c€ par synthèse, panachage de modèles) : **ne pas régénérer ce document avec `--md`** tant que le script n'est pas réaligné sur ces mesures (hors périmètre de ce travail). Les trois options provisoires (+19 / +29 / +39 €, non commercialisées) n'ont pas été recalculées.
- Méthode : tableaux calculés par script à partir des seules entrées listées ici ; contrôle croisé avec l'outil de calcul du fondateur (contribution 50,10 €, seuil 5 clients pour la répartition B).

## À mesurer avant toute décision tarifaire

1. Jetons et coût par page sur 100 pages réelles (contrats, courriers, numérisations), par nombre de pages par pièce.
2. Coût d'une question sur un dossier de 50 pièces.
3. Usage réel par offre après un mois (part du quota consommée).
4. Frais Stripe constatés sur le compte (carte standard ou premium, frais Billing) et taux de change du jour.
5. Montant réel des coûts fixes mensuels.
