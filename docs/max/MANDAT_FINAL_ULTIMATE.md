# Mandat final « Ultimate » — Max souverain (01/12/2026)

Mandat de Roman du **01/12/2026**, **résumé structuré** (pas une copie intégrale). Il prolonge
`MANDAT_SOVEREIGN_AI.md` (30/11) et ne le remplace pas sur les règles produit. Branche `recette/max-souverain`,
**rien commité, rien poussé, rien fusionné**. L'état fin de chaque chantier reste tenu dans `EXECUTION.md` ; les
chiffres d'hébergement dans `DECISION_HEBERGEMENT.md` ; la conformité dans `CONFORMITE.md` ; la sécurité dans
`SECURITE.md`. Ce document ne recopie pas leurs chiffres au-delà du nécessaire.

Source du résumé : consigne d'orchestration du 01/12 et rapports des agents du même jour, recoupés avec le dépôt.
Le texte original du mandat n'est pas archivé dans le dépôt : en cas d'écart, **le texte de Roman prévaut**.

Statuts : **VÉRIFIÉ** = constaté (lecture du code, commande exécutée, page officielle lue) · **HYPOTHÈSE** = volume ou
usage supposé · **ESTIMATION** = calcul non mesuré · **SIMULATION** = scénario de calcul, pas un résultat commercial ·
**À CONFIRMER** = non vérifié.

## 1. Objectif

Max (assistant unique de ClairDossier) tourne sur **modèles ouverts auto-hébergés**, indépendant d'Anthropic et
d'OpenAI, appelé par les fonctions Edge via `MAX_PROVIDER` / `MAX_INFERENCE_URL` / `MAX_INFERENCE_TOKEN`
(+ `_B` en secours). Le mandat du 01/12 fait passer le chantier de « Mac du fondateur, aucune dépense » (30/11) à
« serveur GPU dans l'UE, sur proposition financière unique à valider ».

## 2. Autorisations — ce qui est RÉELLEMENT donné

| Donné | Limite |
|---|---|
| Opérations techniques **réversibles** dans le périmètre ClairDossier (dépôt, `~/clairdossier-max`) | Sans commit ni push ; les doublons Finder « * 2.* » / « * 3.* » ne sont pas touchés |
| Décisions techniques **déléguées** (moteur, modèle, kit, architecture de repli) | Tracées ici et dans `DECISION_HEBERGEMENT.md` |
| Oracle : **clé API** et **boucle de relance 24 h** (`~/clairdossier-max/provision/`) | Boucle **à ne pas toucher** ; aucune ressource créée tant que la capacité A1 manque |
| Accès à la **recette** Supabase `vqtqlctjgfjngkqzvtzx` | Uniquement ce projet |

## 3. Autorisations — ce qui N'EST PAS donné

- **Dépense nouvelle** : aucune. Une seule **proposition financière** est soumise à Roman (§ 6), rien n'est engagé.
- **Création de comptes**, saisie de carte, acceptation de CGU (Hetzner, Scaleway ou autre).
- **Fusion sur `main` / déploiement en production** (un push sur `main` = mise en production).
- **Migrations en production** et toute écriture sur `buzgokfmxpmyceppvjpp` ou `fqgorejfxfjavyejbaqh`.
- **Stripe** (paiements gelés, `tests/paiements-geles.test.ts`).
- **DNS**.
- Publication de contenu (le kit commercial reste un brouillon NON PUBLIÉ).

## 4. Décisions prises (01/12)

1. **Hébergement** (`DECISION_HEBERGEMENT.md`) : principal Hetzner GEX45, Helsinki HEL1 (UE), RTX PRO 4000
   Blackwell 24 Go ; **Ministral 3 14B Instruct 2512 en FP8 sous vLLM** (licence apache-2.0 lue le 01/12, révision
   épinglée dans `versions.env`). Repli Scaleway L4-1-24G Paris `fr-par-2`, éteint au repos. Écartés pour des données
   réelles : Modal, RunPod, Lambda, Hugging Face Endpoints, machines CPU seules.
2. **Passerelle obligatoire devant vLLM** : les efforts `max-minimal/normal/ultra/extra`, `/sante`, `/metriques`
   et les en-têtes `x-max-*` n'existent que dans la passerelle ; vLLM seul ne suffit pas aux fonctions Edge.
3. **Pas de mise à zéro ni de délai d'inactivité** sur le principal : le GEX45 est facturé au mois quoi qu'il arrive ;
   seul le repli Scaleway cesse de coûter (calcul) quand il est éteint par l'API.
4. **Concurrence** : 8 requêtes simultanées, 16 en file (réglage de la passerelle). Poids sur disque local,
   contrôlés par sha256 une fois.
5. **Coupe-circuit** : `stop.sh` bascule d'abord la recette en `MAX_PROVIDER=regles`, puis arrête les services ;
   `brancher-recette.mjs --regles` refuse toujours les projets de production.
6. **Jeton d'inférence** : jamais exporté dans `ENCHAINEMENT.sh`, passé seulement aux trois commandes qui le lisent ;
   stocké en 600 ; migration vers le trousseau notée « À FAIRE » (`SECURITE.md`).
7. **Script de révocation Oracle** : déplacé hors de `provision/` vers `~/clairdossier-max/securite/revoquer-oracle.py`
   (lecture seule par défaut, refuse de tourner pendant la boucle) ; **jamais exécuté**.
8. **Discours commercial** (`docs/commercial/CLAIRDOSSIER_INTELLIGENCE.md`) : Max souverain présenté « en cours de mise
   en service » ; aucun chiffre de temps gagné ; formules « IA souveraine », « données en Europe » interdites tant que
   les CGV publiées nomment Anthropic.

## 5. Plans A / B / C

| Chantier | A (optimal) | B (équivalent sûr) | C (dégradé honnête) |
|---|---|---|---|
| Inférence | GEX45 HEL1, vLLM, 14B FP8 | Scaleway L4 allumée à la main (`MAX_INFERENCE_URL_B`), ou Oracle A1 CPU si la boucle obtient la capacité | `MAX_PROVIDER=regles` (aucun modèle appelé) |
| Format du modèle | FP8 sous vLLM | `--moteur llama-cuda` en Q4_K_M si le FP8 échoue sur Blackwell | Mac MLX 4 bits + tunnel, recette et données fictives seulement |
| Lecture des scans (OCR) | Tesseract dans la passerelle (`POST /v1/ocr`) | Moteur B | Pièce conservée, motif « non lisible » affiché |
| Juridique | DPA Hetzner signé, AIPD signée, CGV réécrites | — | Données **fictives** uniquement |

## 6. Proposition financière unique (à valider par Roman, rien n'est engagé)

Détail et sources : `DECISION_HEBERGEMENT.md` § 7. Prix lus le 01/12 (VÉRIFIÉ) ; usages = HYPOTHÈSE.

- **Immédiat** : 423 € HT (209 € installation + 214 € premier mois) + ≤ 5 € d'essai du repli = **≤ 428 € HT**
  (≤ 513,60 € TTC dans le pire cas, TVA À CONFIRMER par l'expert-comptable).
- **Mensuel maximal** : **275 € HT** (≤ 330 € TTC) ; attendu sans panne ≈ 225 € HT (ESTIMATION).
- **Plafond dur proposé** : 300 € HT/mois → au-delà `MAX_PROVIDER=regles` (coupe les appels, pas la facture du GEX45).
- Coût du repli au repos ≈ 10,59 €/mois : À CONFIRMER (unité de temps des prix de volume et d'IP non lue).
- Capacité et marge : **SIMULATION** (≈ 95 dossiers/h ESTIMÉ, non mesuré) ; marge directe négative à 1 client,
  seuil de 70 % à 16 clients au revenu moyen de 55,40 €. Aucun de ces chiffres n'est un résultat commercial.

## 7. Preuves

**VÉRIFIÉ**
- Prix Hetzner GEX45, catalogues Scaleway / OVHcloud, conditions Modal, RunPod, Lambda, Hugging Face ; licences
  apache-2.0 des 7 modèles comparés (lus le 01/12, `DECISION_HEBERGEMENT.md` § 9).
- Textes officiels RGPD, décision 2023/1795, CCT 2021/914, règlements 2024/1689 et 2026/1744, loi de 1971 via la base
  DILA (`CONFORMITE.md` § 13). CGV publiées (art. 6, 28/11) : lecture automatique après acceptation expresse,
  Anthropic nommé sous-traitant — la branche locale `main` est en retard et ne fait pas référence.
- Kit GPU `~/clairdossier-max/deploy-gpu/` (`deploy.sh`, `stop.sh`, README) : `bash -n` et simulations hors ligne ;
  jeton au trousseau via l'entrée standard (trousseau jetable) ; `tests/max-serveur.test.ts` 15/15 hors bac à sable ;
  `npm run typecheck` passe (rapport de l'agent kit).
- `ENCHAINEMENT.sh` : `bash -n` (bash 3.2 et défaut) ; essai à fausses valeurs du non-export du jeton. Jeton absent
  des journaux et du dépôt ; aucune variable `VITE_*` ne porte de secret ; `MAX_INFERENCE_TOKEN` lu côté application
  seulement par `supabase/functions/_shared/inference/souverain.ts`.
- OCR souverain présent dans le code : `supabase/functions/_shared/inference/ocr.ts` (non suivi), branché dans
  `ai-worker/index.ts:61,412`, route `/v1/ocr` dans `scripts/max-souverain/passerelle.mjs` ;
  `tests/max-ocr.test.ts` : 8/11 passent dans le bac à sable, 3 échouent sur `listen EPERM` (ports locaux interdits),
  non rejoués hors bac à sable (01/12, cet agent).
- Écarts fonctionnels relevés par lecture du code (liste complète et références : rapport « écarts » du 01/12, repris
  en § 8).

**NON VÉRIFIÉ**
- Aucun serveur loué : débits, démarrage à froid, qualité FP8, pilote NVIDIA, Tesseract sur serveur, `deploy.sh
  --appliquer`, `stop.sh`, secours `_B`, `brancher-recette.mjs --regles` et `ENCHAINEMENT.sh` n'ont jamais tourné
  pour de vrai.
- Jetons par page sur pièces réelles (HYPOTHÈSE 2 500 entrée / 600 sortie).
- DPA Scaleway, alertes de facturation Scaleway, connexion root SSH et image GPU Scaleway.
- Analyse IA réellement active en production avec Anthropic : à confirmer par Roman.
- Qualifications juridiques (rôles, transferts) : lectures de travail à faire valider par un juriste.

## 8. Tâches restantes

Critiques pour vendre :
1. Exécuter le kit sur le GEX45 puis **relancer les 62 cas du banc** en FP8 (bascule llama-cuda Q4_K_M si échec) ;
   mesurer jetons réels, débit, démarrage à froid.
2. **Max souverain de bout en bout** sur la recette (`MAX_PROVIDER` absent = `anthropic` par défaut aujourd'hui,
   `ai-worker/index.ts:103-107`) ; vérifier l'OCR sur des scans fictifs.
3. **Reprise après erreur** (E-14, attente 48 h) et **anti-doublon** (`20261201140000_ia_lecture_reservee.sql`) :
   codés en local, non déployés.
4. **Automatisations** à la minute / heure choisie (`20261201150000_automatisations_heure.sql`) non déployées ; alerte
   avant échéance (G-03) non testée en production.
5. **Droits par offre** : l'analyse reste fermée par `ai_auto_gate` en mode « pilote » avec comptes ouverts à la main ;
   écart n° 15 à trancher par Roman.
6. Correctif du chemin de fichier (N-03 / N-12) avant toute ouverture aux clients.

Non critiques : affichage des efforts côté client (rien dans `src/`) ; connecteurs Gmail / Outlook / Resend entrant
(code non vérifié de bout en bout, applications OAuth absentes ; Drive, OneDrive, agendas : aucun code) ; agents métier
(qualité par compétence non mesurée) ; jeton au trousseau ; refaire le panel commercial sur le nouveau discours
(≈ 1,4 M de jetons, sur accord).

Conformité : registre des traitements, liste des sous-traitants, AIPD mis à jour ; CGV art. 6 et politique de
confidentialité à réécrire (relecture avocat) et à publier **en même temps** que la bascule hors Anthropic.

## 9. Seules interventions humaines (regroupées)

Roman, et lui seul :
1. **Valider par écrit** la proposition financière (§ 6) et le plafond dur de 300 € HT/mois.
2. **Hetzner** : créer le compte, moyen de paiement, CGU, commander 1 GEX45 en HEL1 (Ubuntu 24.04, sa clé SSH
   publique), **signer le DPA** dans l'espace client, transmettre l'adresse IP.
3. **Scaleway** (repli) : candidature Founders facultative **avant** le compte, puis compte, paiement, CGU, DPA,
   projet « max-repli » et clé d'API limitée gardée au trousseau.
4. Mettre le jeton du projet de **recette** Supabase au trousseau (jamais en clair).
5. **TVA** : faire confirmer le régime par l'expert-comptable.
6. Décider du sort de la **boucle Oracle** (arrêt, puis révocation de la clé via `securite/revoquer-oracle.py`
   `--appliquer`, et nettoyage de `~/.oci/config`).
7. **Signer l'AIPD**, décider par écrit de l'ouverture de l'analyse (sortie du mode « pilote »), faire réécrire les
   CGV / la politique de confidentialité.
8. Toute **fusion sur `main`**, migration ou déploiement en production, et la confirmation de l'usage actuel
   d'Anthropic en production.
