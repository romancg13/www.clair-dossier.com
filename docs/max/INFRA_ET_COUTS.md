# Infrastructure et coûts du moteur souverain

> **Mise à jour du 01/12/2026 — décision d'hébergement : voir [`DECISION_HEBERGEMENT.md`](DECISION_HEBERGEMENT.md)**
> (Hetzner GEX45, Ministral 3 14B FP8 sous vLLM, repli Scaleway L4 éteint au repos ; prix relus le 01/12,
> coût par page/dossier, marges à 10/100/1 000 clients, garde-fous et proposition financière). Le scénario
> « A — Mac » ci-dessous est **caduc** (décision du fondateur du 30/11 : le Mac ne sert jamais de serveur) ; le
> scénario « B — GPU européen loué » à 1,5 €/h est **remplacé** par les prix lus dans ce fichier. Le reste est
> conservé comme historique.

Établi le 30/11/2026. Document d'aide à la décision : **aucun prix, quota ou plafond en service n'est modifié**,
aucune dépense n'est engagée. Statuts : **MESURÉ** (mesure réelle datée, source nommée) · **LU** (page
officielle lue le 30/11) · **HYPOTHÈSE** (estimation à remplacer par une mesure) · **À CONFIRMER**.
Aucune mesure sur le Mac n'a encore été faite : **tous les chiffres du Mac sont des hypothèses** tant que le
banc d'essai (`EXECUTION.md`, chantier « benchmark ») n'a pas tourné.

## 1. Capacité réelle du Mac (Apple M4, 16 Go)

| Point | Valeur | Statut |
|---|---|---|
| Mémoire unifiée | 16 Go partagés entre macOS, applications et modèle | mandat |
| Bande passante mémoire M4 | ≈ 120 Go/s | À CONFIRMER (fiche Apple) |
| Modèles chargés | **un seul gros modèle à la fois** (A 8,4 Go) ; B + C cohabitent (≈ 7,2 Go) | HYPOTHÈSE |
| Génération 14B 4 bits | borne ≈ 120 ÷ 8,4 ≈ 14 jetons/s ; retenu **11 jetons/s** | HYPOTHÈSE |
| Lecture du contexte (pré-remplissage) 14B | retenu **150 jetons/s** | HYPOTHÈSE |
| Concurrence | **1 à 2 générations simultanées** (mandat) ; `mlx_lm.server` traite une requête à la fois avec cache KV quantifié (LU, `SERVER.md`) | mandat / LU |
| Disponibilité | **uniquement quand le Mac est allumé, éveillé et connecté** ; aucune redondance ; mise en veille, mise à jour macOS, coupure réseau = moteur absent | mandat |
| Tunnel « quick tunnel » | aucune garantie de disponibilité, 200 requêtes en vol au plus, **pas de SSE**, nom d'hôte aléatoire changé à chaque lancement, réservé aux essais (LU, documentation Cloudflare) | LU |

Conséquences : (1) la diffusion SSE du Mac vers la recette **ne traverse pas** un quick tunnel — la passerelle
doit appeler le Mac en mode non diffusé (ou diffuser par un autre moyen) et rediffuser elle-même au navigateur ;
(2) l'adresse du tunnel change à chaque redémarrage : elle doit être reposée dans le secret de la recette ;
(3) le délai d'une réponse longue est de plusieurs dizaines de secondes à quelques minutes : la file de travaux
existante (`ai-worker`) est le bon modèle, l'attente synchrone ne l'est pas.

### Unités de travail retenues (HYPOTHÈSE, modèle A)

| Unité | Jetons entrée / sortie | Durée calculée | Énergie (40 W) |
|---|---|---|---|
| Lecture d'une page | 2 500 / 600 | 2 500/150 + 600/11 ≈ 17 + 55 = **72 s** | 0,8 Wh |
| Une question à Max | 3 000 / 400 | 20 + 36 = **56 s** | 0,62 Wh |
| Synthèse d'un petit dossier | 4 000 / 1 500 | 27 + 136 = **163 s** | 1,8 Wh |
| Dossier 3 pièces + synthèse | — | 3 × 72 + 163 ≈ **379 s (6,3 min)** | 4,2 Wh |

Puissance sous charge **40 W** (HYPOTHÈSE ; à mesurer avec `powermetrics`) ; électricité **0,20 €/kWh**
(ordre de grandeur du tarif réglementé, À CONFIRMER sur la facture du fondateur).

### Capacité mensuelle

Client type (HYPOTHÈSE, proche de l'usage « normal » de Business PME 50 dans `docs/recette/RENTABILITE.md`) :
**400 pages + 75 questions par mois** → 400 × 72 s + 75 × 56 s = 33 000 s ≈ **9,2 h de calcul par mois**.

| Disponibilité du Mac | Heures/mois | Clients types à 100 % d'occupation | à 50 % (file d'attente raisonnable) |
|---|---|---|---|
| 10 h par jour | 300 h | ≈ 32 | **≈ 16** |
| 24 h sur 24 | 720 h | ≈ 78 | **≈ 39** |

Le Mac suffit pour la **recette et une dizaine de clients**, pas pour 100.

## 2. Coût marginal sur le Mac

Le Mac est déjà possédé : coût marginal ≈ **électricité**.

- Une page : 0,8 Wh × 0,20 € = **0,016 c€** ; une question : **0,012 c€** ; un dossier 3 pièces + synthèse :
  **0,084 c€** (HYPOTHÈSE).
- Mac allumé en permanence au repos (≈ 5 W, HYPOTHÈSE) : 3,6 kWh/mois ≈ 0,72 €/mois.
- Si l'on impute l'usure du Mac (prix ≈ 700 € sur 36 mois, À CONFIRMER) : ≈ 19,4 €/mois. Ce n'est pas une
  dépense nouvelle, mais il faut la voir pour comparer honnêtement.

## 3. Trois scénarios, 10 / 100 / 1 000 clients

Scénarios :

- **A — Mac du fondateur** (décision du 30/11 ; aucune dépense).
- **B — GPU européen loué**, **sans engager de dépense** : ordre de grandeur public d'une carte de classe
  L40S/A100 chez un hébergeur de l'Union ≈ **1,5 €/h** (À CONFIRMER sur les grilles officielles) → 1 095 €/mois
  en continu ; débit avec traitement par lots (vLLM, 14B en 8 bits) ≈ **1 000 pages/h** (HYPOTHÈSE à mesurer) →
  ≈ 750 clients types par carte à 50 % d'occupation. 1 000 clients ⇒ **2 cartes** (capacité et redondance).
- **API — référence historique** : coûts **MESURÉS** en recette et production (voir § 4).

Coût direct mensuel **par client type** (IA + part de Supabase Pro 22,80 €/mois, LU dans `RENTABILITE.md` ;
au-delà de 100 clients l'offre Supabase peut changer : À CONFIRMER) :

| Clients | A — Mac | B — GPU UE | API Sonnet (mesure) |
|---|---|---|---|
| 10 | électricité 0,07 € + usure 1,94 € + Supabase 2,28 € = **4,29 €** | 109,50 € + 2,28 € = **111,78 €** | 6,44 € + 2,28 € = **8,72 €** |
| 100 | **impossible** (capacité ≈ 16 à 39 clients) | 10,95 € + 0,23 € = **11,18 €** | 6,44 € + 0,23 € = **6,67 €** |
| 1 000 | **impossible** | 2 190 € ÷ 1 000 = 2,19 € + 0,02 € = **2,21 €** | **6,46 €** |

Calcul API : 400 pages × 1,5 c€ (MESURÉ, « dossier complet » 1,46 à 1,50 c€ par page) + 75 questions × 0,58 c€
(MESURÉ) = 6,00 + 0,44 = 6,44 €.

### Par analyse et par conversation

| Unité | A — Mac (marginal) | B — 100 clients | B — 1 000 clients | API |
|---|---|---|---|---|
| Une page | 0,016 c€ | 1 095 € ÷ 40 000 pages = 2,7 c€ | 2 190 € ÷ 400 000 = 0,55 c€ | 1,5 c€ (Sonnet, MESURÉ) |
| Dossier 3 pièces + synthèse (≈ 4 pages-équivalent) | 0,084 c€ | ≈ 11 c€ | ≈ 2,2 c€ | **30,8 c€ Opus, MESURÉ 29/11** ; Sonnet ≈ 3 fois moins (≈ 10 c€ ; 4 pièces mixtes : 9,4 c€ MESURÉ 28/11) |
| Une question à Max | 0,012 c€ | ≈ 2,2 c€ | ≈ 0,44 c€ | 0,58 c€ (MESURÉ) |

Le coût B par unité **dépend de l'occupation** : une carte louée et peu utilisée coûte cher par page.

## 4. Mesures de référence (API, historiques)

- 29/11/2026, recette hébergée, 3 pièces fictives + synthèse + six rendus : **30,8 c€ avec Opus** (modèle par
  défaut du code à ce moment) ; modèles ensuite alignés sur Sonnet (journal `docs/recette/MANDAT_FINAL_V20.md`).
- 28/11/2026, production, Sonnet : page ≈ 1,2 c€ en lecture, dossier complet 1,46 à 1,50 c€ par page, question
  0,58 c€ (`docs/recette/RENTABILITE.md`).
- Registre de consommation repris à l'identique : 642,14 c€ cumulés au 28/11.

## 5. Seuil de rentabilité et marge directe cible 70 %

Règle : coût direct ≤ 30 % du revenu mensuel du client. Revenu de référence (prix publics de `src/data/pricing.ts`,
lus sans modification) : Business PME 50 = 89 € → plafond de coût direct **26,70 €** ; Business PME 20 = 49 € →
**14,70 €** ; Essentiel = 19 € → **5,70 €**.

| Scénario | Condition pour 70 % de marge directe | Statut |
|---|---|---|
| A — Mac | atteint dès 1 client (4,29 € ≤ 5,70 € même pour Essentiel) **dans la limite de capacité** (≈ 16 à 39 clients types) | HYPOTHÈSE |
| B — 1 carte | N ≥ 1 095 ÷ 26,70 ≈ **41 clients** à 89 € ; N ≥ 1 095 ÷ 14,70 ≈ **75 clients** à 49 € | HYPOTHÈSE |
| B — 2 cartes (redondance) | N ≥ **82 clients** à 89 € ; **149** à 49 € | HYPOTHÈSE |
| B moins cher que l'API Sonnet | à partir de 1 095 ÷ 6,44 ≈ **170 clients types** par carte | HYPOTHÈSE |
| API Sonnet | atteint pour toutes les offres au quota normal (voir `RENTABILITE.md` : Pro et Premium tombent sous 70 % à l'hypothèse haute au quota plein) | MESURÉ + HYPOTHÈSE |

Variante B sans dépense permanente (à ne pas engager sans décision) : carte louée aux seules heures ouvrées
(≈ 220 h/mois ≈ 330 €/mois) ; seuil ≈ 13 clients à 89 €.

## 6. Ce qui reste à mesurer avant toute décision

1. Débit réel de A, B, C sur le Mac (jetons/s en pré-remplissage et en génération, mémoire de pointe).
2. Puissance réelle sous charge et au repos.
3. Qualité : même jeu d'évaluation que `tests/max-evaluation.test.ts`, en comparaison avec la référence API.
4. Pages réelles (et non fictives) : longueur et coût.
5. Grilles officielles des hébergeurs GPU de l'Union (prix, localisation, contrat de sous-traitance).
