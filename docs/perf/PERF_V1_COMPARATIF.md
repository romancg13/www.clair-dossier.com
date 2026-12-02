# Mise à jour performance V1 — comparatif avant / après

Branche `perf/analyse-v1` (partie de `recette/max-souverain`). Rien n'est déployé en production ; aucune migration
appliquée en production. Mesures du 01/12/2026 sur la **recette** `vqtqlctjgfjngkqzvtzx`, dossier **fictif** de 190
pièces PDF (factures et relances générées, 1 fichier en double), moteur `MAX_PROVIDER=regles` (aucun appel à un
fournisseur d'IA, aucune dépense). Script : un dépôt de 190 pièces, validation du dossier, relevé toutes les 5 s.

## Mesuré (VÉRIFIÉ, recette, moteur par règles)

| Indicateur | Avant (b124bd4) | Après (3638702) |
|---|---|---|
| Premier résultat utile (six documents publiés) | 186 s, après lecture des 190 pièces | **101 s**, analyse partielle sur 147/190 pièces (**−46 %**) |
| Résultat complet | 186 s | 219 s (voir limite ci-dessous) |
| Attente médiane d'une lecture | 55 s | 13 à 22 s selon l'essai (moteur auto-hébergé ou règles seulement) |
| Synthèses | 1 | 2 (partielle + finale ; la partielle est gratuite par règles) |
| Livrables | 13 | 13 |
| Échéances / doublons (même date, même objet) | 172 / 0 | 173 / 0 |
| Événements de chronologie / doublons | 189 / 0 | 189 / 0 |
| Pages décomptées pour une lecture par règles | 207 | 0 (une lecture sans modèle n'est plus comptée en pages IA) |

Limite de la recette : sa base (offre gratuite) refuse des connexions (« Too many connections ») ; ~40 lectures
attendent alors leur nouvelle tentative (2 à 4 min). Le résultat complet en dépend dans les deux mesures ; il n'est pas
représentatif de la production.

## Projeté pour la production (SIMULATION, à confirmer par une mesure réelle)

Hypothèses : moteur Anthropic, 20 s par lecture, 4 lectures en parallèle par compte (`ai_worker_limits`), 60 s par synthèse.
Avant : premier résultat ≈ 190 / 4 × 20 + 60 ≈ **17 min**. Après : synthèse partielle dès 20 pièces lues, au premier
passage de la synthèse (90 s après le dépôt, puis toutes les 60 s) ≈ **3 à 4 min**. Résultat complet inchangé (≈ 17 min) :
il dépend du débit du modèle. Coût : **+1 synthèse** pour la première analyse d'un gros dossier ; en contrepartie, plus
aucune synthèse repayée pendant une pause de plafond ni quand rien n'a changé (empreinte du corpus).

## Défauts corrigés (constatés dans le code, tests à l'appui)

- Synthèse : premier résultat partiel dès 20 pièces lues ; synthèse finale relancée seule ; une pièce déposée pendant une
  synthèse n'est plus oubliée ; aucune synthèse repayée si le corpus est identique ; réutilisation après un échec de rendu.
- Quotas : quota contrôlé avant le téléchargement ; une relecture ne recompte plus ses pages ; lecture par règles hors
  quota ; **reprise automatique** quotidienne (00:10 UTC) des pièces suspendues au plafond (migration `20261205110000`).
- Échéances : un doublon dans une analyse ne fait plus échouer en silence la mise à jour de toutes les échéances ;
  échéances IA périmées retirées (jamais celles modifiées ou cochées par le client) ; « dépassée » au lieu de « à venir »
  dans le PDF et le XLSX ; date du jour (Paris) transmise au modèle.
- Chronologie : événements strictement identiques fusionnés, sources conservées ; affichage complet par paliers de 50.
- Interface : pause juste et expliquée (« lues automatiquement » seulement si la reprise est active) ; prochaine échéance =
  première à venir ; un point urgent n'est jamais replié ; « actions » renommé ; pas d'interrogation quand l'onglet est
  caché ; requêtes regroupées (4 allers-retours → 2 pendant le suivi).

Tests : 929 réussis, 0 échec, 1 ignoré (`tests/*.test.ts`) ; 300/300 (`tests/sql/migrations.pglite.mjs`) ; contrôles de types OK.

## À décider par Roman (non fait)

- Appliquer en production les migrations `20261205110000` (reprise), `20261205120000` (règles hors quota),
  `20261205130000` (index) — sauvegarde avant, retours arrière dans `supabase/rollback/`.
- Publier ou non les volumes inclus (pages, questions) dans l'offre publique, qui dit « sans plafond » (À CONFIRMER).
- Lecture des PDF à couche texte sans image (plus rapide et moins chère) : non activée, qualité à mesurer avec le modèle.
- `AI_MODEL_EXTRACT_FAST` et `max_running_per_user` (4) en production : leviers de vitesse, à arbitrer (coût, qualité).
- Échéance IA supprimée par le client : elle peut revenir si le modèle la produit encore (état « écartée » = migration).
