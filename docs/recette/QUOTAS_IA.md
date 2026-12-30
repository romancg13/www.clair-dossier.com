# Quotas IA par offre — proposition de recette (2026-11-18)

> **Note du 30/12/2026 — historique et remplacé.** Tout ce qui concerne ici une IA externe (clé `ANTHROPIC_API_KEY`, `npm run ia:commission`, faux serveur `faux-anthropic`, activation du moteur hébergé) n'est plus à suivre : l'analyse se fait avec un moteur local, sur les serveurs du client (`deploy/sur-site/README.md`). Envois coupés en production le 30/12/2026 à 04:49.

> Statut : **PROPOSITION À VALIDER par le propriétaire.** Rien n'est publié sur le site
> (src/data/pricing.ts inchangé, paiements gelés intacts) ; les plafonds n'ont d'effet
> qu'une fois la migration appliquée ET le moteur IA activé — donc uniquement en recette.
> Implémentation : `supabase/migrations/20261118120000_quotas_ia_offres.sql`
> (retour arrière : `supabase/rollback/20261118120000_quotas_ia_offres.down.sql`),
> contrôle dans `supabase/functions/ai-worker/index.ts`, tests réels
> `tests/sql/migrations.pglite.mjs` (« quotas par offre »).

## Grille proposée (configuration serveur unique : `plan_entitlements`)

| Offre | Prix €/mois | Dossiers | Utilisateurs | Pages IA/mois | Actions IA/mois |
|---|---|---|---|---|---|
| Essentiel | 19 | 5 | 1 | **50** | **0** |
| Entrepreneur | 39 | 10 | 2 | **150** | **20** |
| Business PME 20 | 49 | 20 | 5 | **300** | **50** |
| Business PME 50 | 89 | 50 | 5 | **800** | **150** |
| Business / PME Pro | 169 | illimités | 15 | **2 000** | **400** |
| Business / PME Premium | 299 | illimités | illimités | **5 000** | **1 000** |
| Business / PME personnalisée | devis | illimités | illimités | contractuel* | contractuel* |

\* Par `entitlement_overrides` (colonnes `ai_pages_month` / `ai_actions_month`), compte par compte,
avec motif obligatoire — jamais dans la grille commune. Prix, dossiers et utilisateurs : inchangés
(vérifiés identiques à `src/data/pricing.ts` et à `plan_entitlements`).

## Définitions (reprises en commentaire de la migration)

- **Page IA** : page lue d'une pièce lors d'une **extraction réussie** — PDF = pages réelles
  (comptées avant l'appel au modèle), image = 1, texte/DOCX/XLSX/CSV = 1 par pièce.
  Le **résumé initial** (consolidation du dossier) **est compris** : il ne consomme aucune page.
  Un échec ou un format non pris en charge ne consomme rien.
- **Action IA** : question posée sur un dossier **ou** brouillon complémentaire demandé hors
  analyse initiale (générations complémentaires de recette comprises). Décomptée par
  `ai_consume_action` (journal `ai_action_events`, jamais de décompte sans journal ni l'inverse).
- **Réanalyses** : la réextraction d'une pièce **remplace** son extraction (unicité par pièce :
  jamais de double décompte le même mois) ; relue un autre mois, elle compte dans ce mois-là.
- **Renouvellement** : mensuel **calendaire**, y compris en facturation annuelle (−10 % inchangé).
- **Tailles / stockage** : limites existantes conservées (25 Mo par fichier côté client,
  30 Mo côté moteur) ; aucun quota de stockage ajouté — à décider séparément si besoin.
- **« Dossiers illimités » ≠ consommation illimitée** : Pro et Premium restent plafonnées.
- **Plafond atteint** : suspension des **nouveaux** traitements seulement (état « pause »
  existant, même mécanique que le plafond de dépense) ; données, résultats, exports et dépôt
  **conservés** ; **aucune facturation supplémentaire** ; reprise automatique le mois suivant
  ou sur relèvement du plafond (dérogation).

## Ordre de contrôle (inchangé, conforme V.5)

`AUTH → abonnement actif (ou dérogation administrative) → activation du dossier (CGV) →
budget de dépense (compte + global) → quota de pages de l'offre → traitement`.
Le quota est vérifié **côté serveur** par le worker, jamais par l'interface ; l'interface
lit seulement `get_my_ai_quota()` (titulaire, lecture seule).

## Coûts mesurés et plafonds de sécurité soutenables par offre (mise à jour du 28/11/2026)

> Remplace l'estimation du 18/11 (aucune clé disponible à l'époque, barème Opus). Détail des
> calculs, sources et statuts : `docs/recette/RENTABILITE.md`. **Proposition : aucun plafond en
> service n'est modifié par ce document, et aucune prestation contractuelle n'est réduite.**

**VÉRIFIÉ** (production, 28/11/2026, pièces fictives d'une page, `claude-sonnet-5-5` à 2 / 10 USD
par million de jetons) : lecture d'une pièce ≈ 1,2 c€ ; dossier complet 1,46 à 1,50 c€ par pièce
(2,35 c€ par pièce sur 4 pièces mixtes) ; assistant 0,0382 USD pour 6 questions, soit 0,64 c USD
(0,58 c€) par question. Le modèle rapide `claude-haiku-5-5` perd des références : non retenu.

**HYPOTHÈSE** : coût d'une page réelle, tout compris, entre 1,0 c€ (basse), **1,5 c€ (centrale,
égale à la mesure)** et 2,5 c€ (haute) ; question sur un gros dossier jusqu'à 1,74 c€ (trois fois la mesure).

**Taux de change** : 1 EUR = 1,0963 USD, soit 1 USD = 0,9122 EUR (référence BCE du 24/11/2026).

### Plafond de sécurité soutenable par offre

Principe : le plafond proposé couvre le **quota contractuel plein au coût haut**, pour qu'aucun
client ne soit mis en pause avant d'avoir consommé ses pages et ses actions. Il est comparé au
budget IA maximal compatible avec 70 % de marge directe (30 % du prix moins les frais Stripe :
1,5 % + 0,25 € + 0,7 %).

| Offre | Prix | Quota (pages / actions) | Budget IA maximal pour 70 % | Coût du quota plein (central) | **Plafond lecture proposé** | **Plafond assistant proposé** | Total des deux plafonds | Marge si les plafonds sont consommés | Coût par page maximal pour tenir 70 % | 70 % tenable au quota plein ? |
|---|---|---|---|---|---|---|---|---|---|---|
| Essentiel | 19 € | 50 / 0 | 5,03 € (5,52 USD) | 0,75 € (0,82 USD) | **2 €** (2,19 USD) | — (aucune action) | 2,00 € (2,19 USD) | 86 % | 10,06 c€ | oui |
| Entrepreneur | 39 € | 150 / 20 | 10,59 € (11,61 USD) | 2,37 € (2,60 USD) | **4 €** (4,39 USD) | **1 USD** (0,91 €) | 4,91 € (5,39 USD) | 85 % | 6,98 c€ | oui |
| Business PME 20 | 49 € | 300 / 50 | 13,37 € (14,66 USD) | 4,79 € (5,25 USD) | **8 €** (8,77 USD) | **1 USD** (0,91 €) | 8,91 € (9,77 USD) | 79 % | 4,36 c€ | oui |
| Business PME 50 | 89 € | 800 / 150 | 24,49 € (26,85 USD) | 12,87 € (14,11 USD) | **20 €** (21,93 USD) | **3 USD** (2,74 €) | 22,74 € (24,93 USD) | 72 % | 2,95 c€ | oui |
| Business / PME Pro | 169 € | 2 000 / 400 | 46,73 € (51,23 USD) | 32,32 € (35,43 USD) | **50 €** (54,82 USD) | **8 USD** (7,30 €) | 57,30 € (62,82 USD) | ⚠ 64 % | 2,22 c€ | **oui au coût central (79 %), non au coût haut** |
| Business / PME Premium | 299 € | 5 000 / 1 000 | 82,87 € (90,85 USD) | 80,81 € (88,59 USD) | **125 €** (137,04 USD) | **20 USD** (18,24 €) | 143,24 € (157,04 USD) | ⚠ 50 % | 1,54 c€ | **limite au coût central (71 %), non au coût haut** |
| Business / PME personnalisée | devis | contractuel | 30 % du prix moins Stripe | 1,5 à 2,5 c€ par page prévue | à fixer par dérogation | à fixer par dérogation | — | — | — | à vérifier devis par devis |

Offres où 70 % n'est pas garanti au quota plein :

- **Pro** : tenu tant que la page réelle coûte moins de 2,22 c€ ; à 2,5 c€, la marge directe descend à 64 %.
- **Premium** : tenu seulement si la page réelle coûte moins de 1,54 c€, alors que la mesure est déjà à 1,5 c€ ; à 2,5 c€, la marge descend à 50 %. Le quota reste dû au client : la décision porte sur la marge acceptée ou sur la mesure préalable de pages réelles, pas sur la prestation.

Écart avec les plafonds en service (lecture 12 € par compte et 20 € global ; assistant 1 USD par compte et 5 USD global ; limite fournisseur 25 USD) :

- **12 € par compte** = 800 pages au coût central (480 au coût haut) : suffisant jusqu'à Business PME 20, juste pour PME 50, **bloquant pour Pro (30 € au quota plein) et Premium (75 €)** — le plafond de dépense s'applique avant le quota de pages.
- **1 USD d'assistant par compte** = 157 questions : suffisant jusqu'à PME 50 (150 actions, sans marge), **bloquant pour Pro (400) et Premium (1 000)**.
- **20 € global** = 1 333 pages : un seul client Pro au quota plein le dépasse. Plafond global à prévoir = somme des plafonds des clients actifs (ordre de grandeur : 135 € pour 10 clients, 1 350 € pour 100, 13 500 € pour 1 000 — `RENTABILITE.md`).
- **25 USD côté fournisseur** ≈ 1 520 pages : à relever avant tout client Pro ou Premium, et dès une dizaine de clients.
- Aujourd'hui (1 client Business PME 20, au plus 8,37 € par mois) : les plafonds en service suffisent.

Point technique à trancher avant application : le moteur lit **un seul** plafond par compte (`AI_BUDGET_CENTS_PER_USER_MONTH`), identique pour toutes les offres. Un plafond par offre demande soit une valeur unique alignée sur la plus grande offre vendue (moins protecteur pour les petites offres), soit une évolution du moteur (non réalisée ici).

## Reste à faire (décisions propriétaire)

- [ ] Valider ou ajuster la grille ci-dessus (UPDATE simple de `plan_entitlements`).
- [x] Coûts mesurés en production le 28/11/2026 sur pièces fictives (voir ci-dessus).
- [ ] Mesurer 100 pages réelles (coût par page, par nombre de pages par pièce) avant de vendre Pro et Premium à plein quota.
- [ ] Choisir les plafonds de sécurité par offre (tableau ci-dessus) et la façon de les appliquer (valeur unique ou plafond par offre).
- [ ] Relever la limite fournisseur et enregistrer un moyen de paiement avant l'expiration des crédits (23 et 25 décembre 2026).
- [ ] Publication commerciale (pages tarifs/CGV) : séparée, jamais automatique.
