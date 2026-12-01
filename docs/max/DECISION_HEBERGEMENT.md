# Décision d'hébergement de Max — chiffrée

Établi le **01/12/2026**. Document de décision : **aucun compte créé, aucune carte saisie, aucune CGU acceptée,
aucune dépense engagée, aucun déploiement**. Il s'appuie sur `HEBERGEMENT.md` (comparatif du 30/11),
`INFRA_ET_COUTS.md`, `BENCHMARK.md`, `EXIGENCES_SERVEUR.md`, `MODELES.md`, `CONFORMITE.md`,
`docs/recette/RENTABILITE.md` et `docs/recette/QUOTAS_IA.md`, sans les dupliquer.

Statuts : **LU 01/12** = lu le 01/12/2026 sur la page ou l'API officielle (URL en § 9) · **LU 30/11** = repris de
`HEBERGEMENT.md` · **MESURÉ** = banc réel (`BENCHMARK.md`) · **ESTIMATION** = calcul expliqué, non mesuré ·
**HYPOTHÈSE** = volume ou usage supposé · **SIMULATION** = scénario de calcul, pas un résultat commercial ·
**À CONFIRMER** = non lu sur une source officielle.

Prix **hors taxes** sauf mention. Prix en dollars non convertis (aucun taux affirmé). Mois = 730 h.

## 0. Décision en une ligne

**Principal : 1 serveur dédié Hetzner GEX45 (Helsinki, UE), Ministral 3 14B Instruct 2512 en FP8 sous vLLM**
— 214 € HT/mois + 209 € HT une fois, sans durée minimale.
**Repli prêt : 1 instance Scaleway L4-1-24G (Paris `fr-par-2`), même kit, éteinte au repos**, allumée seulement
si le GEX45 tombe (`MAX_INFERENCE_URL_B`) ; dernier recours : `MAX_PROVIDER=regles`.

Pourquoi : c'est la seule option qui réunit, sur prix lus, (1) un fournisseur et une région de l'Union, (2) le
modèle passé au banc (`BENCHMARK.md`), servi ici en FP8 alors que le banc n'a mesuré que sa version **4 bits MLX sur
Mac** — la qualité FP8 n'est **pas mesurée** (§ 4, point 3) et rien ne permet d'affirmer qu'elle est égale ou
supérieure ; résultats du banc en 4 bits : 99 % dates, 100 % JSON, 92 % bon outil, mais **76 % échéances, 63 %
contradictions et 2 injections de consignes suivies sur 6**, (3) un prix fixe qui forme un plafond naturel sur le
principal, (4) le kit existant (`~/clairdossier-max/deploy/`, moteur `vllm` choisi automatiquement si la carte a
≥ 22 000 Mio et une capacité de calcul ≥ 8.0), complété le 01/12 et **jamais exécuté sur une machine** (§ 7).

## 1. Hypothèses de volume et de jetons (HYPOTHÈSE, signalées)

- **Analyse** = lecture d'une pièce d'une page : **2 500 jetons d'entrée + 600 de sortie** (unités de
  `INFRA_ET_COUTS.md` § 1, non mesurées sur pièces réelles).
- **Dossier** = 3 pièces + synthèse : **13 500 + 3 300 jetons** (`HEBERGEMENT.md` § 1).
- **Question** à Max : 3 000 + 400 jetons.
- Le banc (`BENCHMARK.md`) mesure des tâches courtes (médiane 13,9 s à 11,7 jetons/s, soit ≈ 160 jetons générés) :
  **il ne mesure pas** les unités ci-dessus. Elles restent à mesurer sur pièces réelles.
- **Clients** : répartition B de `RENTABILITE.md` (35/30/15/10/7/3 %), usage « normal » = 50 % du quota →
  **239 pages et 43 questions par client et par mois**, revenu moyen **55,40 €** (prix de `src/data/pricing.ts`,
  lus sans modification : 19 / 39 / 49 / 89 / 169 / 299 €).
- **Pointe** : tout le volume sur 220 h ouvrées (22 j × 10 h).

| Clients | Pages/mois | Dossiers/mois (pages ÷ 3) | Questions/mois | Pointe (dossiers/h) |
|---|---|---|---|---|
| 1 (aujourd'hui : 1 abonnement Business PME 20) | 239 | 80 | 43 | 0,4 |
| 10 | 2 388 | 796 | 432 | 3,6 |
| 100 | 23 875 | 7 958 | 4 325 | 36 |
| 1 000 | 238 750 | 79 583 | 43 250 | 362 (+ ≈ 7 % pour les questions) |

### Débit par carte (ESTIMATION, méthode de `HEBERGEMENT.md` § 1)

Génération ≈ 0,82 × bande passante ÷ taille des poids ; poids FP8 du 14B = **15,73 Go** (`EXIGENCES_SERVEUR.md`,
taille du fichier officiel) ; lecture du contexte ≈ 2 500 jetons/s ; traitement par lots vLLM × 4 (prudent).

| Carte | Bande passante | Jetons/s (1 flux, FP8) | Un dossier (1 flux) | Dossiers/h (lots × 4) |
|---|---|---|---|---|
| RTX PRO 4000 Blackwell SFF 24 Go (GEX45) | 432 Go/s (LU 30/11, nvidia.com) | ≈ 22,5 | ≈ 2,5 min | **≈ 95** |
| NVIDIA L4 24 Go (Scaleway, OVH) | 300 Go/s (LU 30/11) | ≈ 15,6 | ≈ 3,6 min | ≈ 67 |
| Processeur seul, 8 vCPU, 8B 4 bits | non mesuré | ≈ 3 à 6 (ESTIMATION) | ≈ 15 à 25 min | ≈ 2 à 4 |

Une question ≈ 1/8 d'un dossier en temps de carte (génération 400 jetons au lieu de 3 300).

**Démarrage à froid** (options A) : démarrage de la machine + chargement de 15,7 Go de poids + initialisation de
vLLM ≈ **2 à 5 minutes** (ESTIMATION, à mesurer). Compatible avec la file d'analyse (`ai-worker`), **pas** avec
l'assistant en dialogue.

## 2. Tableau comparatif sourcé (prix lus le 01/12/2026 sauf mention)

### A — GPU à la demande (pas de facturation au repos)

| Offre | Prix lu | Facturation / repos | Région UE garantie ? | Société | Verdict |
|---|---|---|---|---|---|
| **Modal** Starter | L4 **0,000222 $/s** (≈ 0,80 $/h) ; CPU 0,0000131 $/cœur/s ; mémoire 0,00000222 $/Gio/s ; **30 $ de crédit de calcul offerts par mois** (Starter, 0 $ d'abonnement) ; région choisie **× 1,15** (`eu`, EEE) à **× 1,75** (`eu-west`) | à la seconde, mise à zéro | conteneur dans l'EEE possible, **mais** journaux, images, volumes, secrets et charges asynchrones stockés **aux États-Unis**, plan de contrôle `us-east` (LU, guide « data residency ») ; carte bancaire exigée : À CONFIRMER | Modal Labs (États-Unis) ; DPA au Trust Center ; DPF : À CONFIRMER | **Exclu pour données réelles** (transfert hors UE). Crédit de 30 $ ≈ 21 h/mois de L4 + 4 cœurs + 32 Gio en région `eu` : utile **uniquement** pour des essais sur données fictives, sans le kit (autre empaquetage) |
| **RunPod** Serverless | 24 Go (L4, A5000, 3090) **0,75 $/h** ; 48 Go (A6000, A40) 1,22 $/h ; 48 Go PRO (L40S) 1,89 $/h ; 80 Go (A100) 2,99 $/h ; 80 Go PRO (H100) 5,89 $/h ; flex = mise à zéro, actif = permanent (remise sur devis) ; démarrage à froid facturé ; disque 0,10 $/Go/mois | à la seconde | **non indiquée** (« 30+ regions ») ; aucun crédit gratuit affiché | RunPod (États-Unis) ; « GDPR programs », SOC 2 Type II ; DPA, DPF : non mentionnés | **Exclu** : localisation non garantie |
| **OVHcloud AI Deploy** | L4 **0,83 €/h** ou 0,01383 €/min ; L40S 1,55 €/h ; H100 3,10 €/h (catalogue public, TVA 20 % à part) | à la minute ; **mise à zéro : À CONFIRMER** | régions : À CONFIRMER | OVH SAS (France) | Candidat sérieux mais non vérifiable aujourd'hui ; kit non applicable (conteneur géré) |
| **Scaleway** L4-1-24G éteinte au repos | **0,013125 €/min = 0,7875 €/h** (catalogue public) ; éteinte (« power off ») : calcul non facturé, **volume et IP facturés** ; minimum 60 min par ressource ; veille (`poweroff` depuis le système) **facturée comme allumée** (LU via recherche sur la documentation Scaleway) | à la minute | **Paris `fr-par-1`, `fr-par-2`, Varsovie `pl-waw-2`** (catalogue) | Scaleway SAS (France) ; DPA : À CONFIRMER | **Retenue comme repli** (§ 4) ; carte libérée à l'extinction : redémarrage non garanti si le stock est vide (LU) |
| Koyeb | L4 0,70 $/h, veille à zéro (LU 30/11) | à la seconde | cartes en UE : À CONFIRMER | Koyeb (France) | non vérifiable |
| Hugging Face Inference Endpoints | L4 0,80 $/h ; L40S 1,80 $/h ; A100 2,50 $/h (instances AWS) | horaire | régions UE : non indiquées | Hugging Face (États-Unis/France) | **Exclu** : localisation non indiquée |

### B — GPU dédié économique (prix fixe)

| Offre | Carte | Prix lu | Conditions | Localisation | Capacité 14B FP8 |
|---|---|---|---|---|---|
| **Hetzner GEX45** | RTX PRO 4000 Blackwell SFF, 24 Go GDDR7 ECC ; i5-13500 ; 64 Go ; 2 × 512 Go NVMe | **214,00 €/mois** (ou 0,3429 €/h) + **209,00 € d'installation**, « excl. VAT » | « No minimum contract term », résiliation « immediately », trafic « unlimited and free of charge » (hors option 10G) | **HEL1** (Helsinki, Finlande) | ≈ 95 dossiers/h |
| Hetzner GEX63 | RTX PRO 6000 Max-Q 96 Go | 999 €/mois + 999 € | — | HEL1 | ≈ 400/h (ESTIMATION) |
| OVHcloud l4-90 | L4 24 Go | 0,75 €/h ou **540 €/mois** (forfait) | catalogue public | À CONFIRMER | ≈ 67/h |
| Scaleway L4-1-24G 24 h/24 | L4 24 Go | ≈ 574,88 €/mois | à la minute | Paris, Varsovie | ≈ 67/h |
| RunPod Pod | L4 | 0,69 $/h (Secure) ; 0,44 $/h (Community) | à la seconde | non indiquée | — (exclu) |
| Lambda | A10 24 Go | 1,29 $/GPU/h, hors taxes | — | UE non mentionnée | — (exclu) |
| Sesterce | — | page tarifaire officielle introuvable (404) | — | France annoncée par des tiers | À CONFIRMER |
| Google Cloud g2 (L4), AWS g6 (L4) | L4 24 Go | prix non lisibles par l'outil le 01/12 | essais gratuits **sans carte graphique** (LU 30/11) | régions UE existent | **Exclus** : sociétés américaines, prix À CONFIRMER |

### C — Processeur économique + modèle compact

| Offre | Ressources | Prix lu | Disponibilité / localisation |
|---|---|---|---|
| Oracle Always Free (A1) | 2 OCPU, 12 Go | 0 € | **capacité saturée** (boucle de relance active, non touchée) |
| Hetzner CAX41 / CX53 | 16 vCPU, 32 Go | 41,49 € / 29,99 €/mois | **« currently unavailable »** affiché le 01/12 |
| Hetzner CCX33 | 8 vCPU dédiés, 32 Go | 117,99 €/mois (HEL1) ; 138,99 € (NBG1) | « currently unavailable » affiché le 01/12 |
| OVHcloud b3-32 | 8 vCores, 32 Go | 0,2046 €/h ≈ 149 €/mois | régions : À CONFIRMER |
| Scaleway POP2-8C-32G | 8 vCPU, 32 Go | 0,29 €/h ≈ 212 €/mois | Paris, Amsterdam, Milan, Varsovie |
| Scaleway COPARM1-16C-64G (Arm) | 16 vCPU, 64 Go | 0,3454 €/h ≈ 252 €/mois | Paris, Amsterdam |
| Hugging Face Spaces CPU Basic | 2 vCPU, 16 Go | gratuit ; Spaces Docker = fonction PRO (9 $/mois) | localisation non indiquée ; veille (LU 30/11) |

Verdict C : au prix d'un GEX45 (212 € pour POP2-8C-32G), ≈ 30 fois moins de débit et un modèle plus faible
(3B mesuré : bon outil 58 %). C ne vaut que gratuit (Oracle) ou comme secours ultime — rôle déjà tenu par le
moteur par règles.

## 3. Modèle de coût (SIMULATION sur prix lus et volumes HYPOTHÈSE)

### Coût mensuel complet de la solution retenue

| Poste | Montant | Statut |
|---|---|---|
| GEX45 | 214,00 € | LU |
| Installation GEX45 (une fois) | 209,00 € | LU |
| Trafic sortant GEX45 | 0 € (illimité, sans option 10G) | LU |
| Sauvegardes | 0 € : aucune donnée client sur le serveur (aucun journal de contenu, `SECURITE.md`) ; configuration reconstruite par le kit versionné, poids retéléchargés et vérifiés par sha256 (`versions.env`) | choix de conception |
| Repli Scaleway au repos (volume ≈ 50 Go + IPv4 flexible) | ≈ 10,59 € (0,00013 €/Go et 0,008 €/IP, **unité de temps lue comme l'heure : À CONFIRMER**) | ESTIMATION |
| Repli Scaleway allumé | 0,7875 €/h ; **objectif** de 50 €/mois (≈ 63 h), **imposé par rien** à ce jour (ni alerte, ni minuterie, ni budget fournisseur : § 6) ; oublié allumé ≈ 575 €/mois | LU + objectif non outillé |
| Supabase Pro (inchangé, déjà payé) | ≈ 22,80 € | `RENTABILITE.md` |
| **TVA** | Hetzner (Allemagne) et Scaleway (France) affichent des prix HT. Autoliquidation intra-UE pour Hetzner et récupérabilité de la TVA : **À CONFIRMER par l'expert-comptable** (`RENTABILITE.md` indique des prix « TVA non applicable », régime À CONFIRMER). Pire cas retenu ci-dessous : **TVA 20 % non récupérable** | À CONFIRMER |

### Par client, par dossier, par page (B principal)

| Clients | Matériel | Coût Max/mois HT | Par page | Par dossier | Par question (≈ 1/8 dossier) | Par client |
|---|---|---|---|---|---|---|
| 1 | GEX45 + repli au repos | 224,59 € | 94 c€ | 2,81 € | 0,35 € | 224,59 € |
| 10 | idem | 224,59 € | 9,4 c€ | 0,28 € | 0,035 € | 22,46 € |
| 100 | idem (occupation ≈ 41 % en pointe) | 224,59 € | 0,94 c€ | 0,028 € | 0,004 € | 2,25 € |
| 1 000 | 5 GEX45 actifs + 1 de secours = 6 | 1 284 € (+ 1 254 € une fois) | 0,54 c€ | 0,016 € | 0,002 € | 1,28 € |

Référence API mesurée (`RENTABILITE.md`, Sonnet) : 1,5 c€ par page, 0,58 c€ par question. **Le GEX45 devient
moins cher par page que l'API mesurée vers ≈ 15 000 pages/mois (≈ 63 clients de la répartition B)** ; en dessous,
il coûte plus cher : c'est le prix de l'indépendance 24 h/24.

### Comparaison A / B / C par palier (coût Max seul, HT)

| Clients | A — Scaleway L4 à la demande (seul) | **B — GEX45 (+ repli)** | C — CPU OVH b3-32, 8B 4 bits |
|---|---|---|---|
| 1 | ≈ 45 € (≈ 44 h allumées, ESTIMATION) ; démarrages à froid de minutes sur chaque question | **225 €** | 149 € ; ≈ 15 à 25 min par dossier |
| 10 | ≈ 184 € (allumée les 220 h ouvrées) | **225 €** | 149 € ; ≈ 800 dossiers ≈ limite haute de capacité |
| 100 | ≈ 585 € (24 h/24) | **225 €** | impossible |
| 1 000 | ≈ 7 cartes + 1 ≈ 4 680 € | **1 284 €** | impossible |

A n'est moins cher qu'au tout début, au prix d'une file lente, de l'assistant renvoyé vers les règles pendant les
démarrages à froid, d'un orchestrateur d'allumage à écrire et d'une clé d'API de facturation de plus dans les
secrets. **L'écart (≈ 180 €/mois à 1 client) ne justifie pas ces risques** ; il n'est plus que d'≈ 41 € à 10 clients
(A ≈ 184 € contre B 225 €) et ne s'inverse qu'entre 10 et 100 clients (A plus chère au-delà d'≈ 270 h allumées par
mois, ESTIMATION).

### Marge directe (cible 70 %) — B retenu

Marge directe = (revenu − frais Stripe − coût Max − Supabase) ÷ revenu ; Stripe 1,5 % + 0,25 € + 0,7 %
(`RENTABILITE.md`). Coût Max = **224,59 €** à toutes les lignes (GEX45 + repli au repos, comme au tableau ci-dessus ;
corrigé le 01/12 : la ligne « 1 client » et les seuils comptaient d'abord 214 € sans le repli).

| Clients (répartition B) | Revenu | Marge directe | Statut |
|---|---|---|---|
| 1 (aujourd'hui : 49 €) | 49 € | **négative (≈ − 408 %)** | SIMULATION |
| 10 | 554 € | ≈ 53 % | SIMULATION |
| 100 | 5 540 € | ≈ 93 % | SIMULATION |
| 1 000 | 55 400 € | ≈ 95 % (Supabase au-delà de Pro : À CONFIRMER) | SIMULATION |

Seuil de 70 % (coûts fixes GEX45 + repli au repos + Supabase = 247,39 €) : **17 clients** en répartition B
(55,40 € ; 16 clients → 69,4 %, 17 → 71,1 %), **33** en entrée de gamme (28 €), **12** en répartition PME (78,50 €). Repli consommé à son plafond
(+ 60,59 €) : 20 / 40 / 14 clients. Par offre à 100 clients, toutes les offres dépassent 70 % même au quota plein
(Premium : 5 000 pages × 0,94 c€ = 47 € + 1 000 questions × 0,4 c€ = 4 € + Stripe 6,83 € → ≈ 80 %).

## 4. DÉCISION

| | Principal | Repli prêt |
|---|---|---|
| Fournisseur | Hetzner Online GmbH (Allemagne) | Scaleway SAS (France) |
| Machine | GEX45 dédié | Instance L4-1-24G, **éteinte au repos** |
| Carte | NVIDIA RTX PRO 4000 Blackwell SFF, 24 Go ECC | NVIDIA L4, 24 Go |
| Région | **HEL1 — Helsinki, Finlande (UE)** | **`fr-par-2` — Paris (UE)** |
| Moteur | **vLLM** 0.33.0 (image épinglée par empreinte, `versions.env`) | vLLM, même kit |
| Modèle | **Ministral 3 14B Instruct 2512, FP8** (`mistralai/Ministral-3-14B-Instruct-2512`, Apache-2.0, révision épinglée) | idem |
| Variables Edge (recette) | `MAX_PROVIDER=souverain`, `MAX_INFERENCE_URL`, `MAX_INFERENCE_TOKEN` | `MAX_INFERENCE_URL_B`, `MAX_INFERENCE_TOKEN_B` |
| Coût | 214 €/mois + 209 € une fois | ≈ 10,59 €/mois au repos + 0,7875 €/h allumée, plafond 50 €/mois |

Points à lever **avant tout client** (aucun n'est acquis) :

1. **FP8 sur Blackwell (capacité 12.0) avec vLLM 0.33** : À CONFIRMER par essai. Sinon le kit bascule sur
   `--moteur llama-cuda` (Q4_K_M, quantification équivalente à celle mesurée au banc).
2. **Pilote NVIDIA** : le kit exige `nvidia-smi` présent. Écrit le 01/12 dans `~/clairdossier-max/deploy-gpu/deploy.sh`
   (`ubuntu-drivers install --gpgpu` + redémarrage si `nvidia-smi` manque) ; **non essayé** : Blackwell exige les
   modules « open », choix du paquet par `ubuntu-drivers` À CONFIRMER sur la machine.
3. **Qualité FP8** : relancer les 62 cas du banc (`scripts/max-souverain/banc/banc.mjs`) sur le GEX45 ; aucune
   équivalence avec Claude ou GPT n'est affirmée — seule la comparaison au banc fait foi.
4. **Débit réel** (pages réelles, pointe), à substituer aux ESTIMATIONS du § 1.

### Modèles ouverts tenables par matériel (licences lues le 01/12 via l'API Hugging Face, étiquette `license:`)

| Modèle | Licence (étiquette du dépôt officiel) | GEX45 / L4 24 Go | CPU 32 Go | Statut qualité |
|---|---|---|---|---|
| **Ministral 3 14B Instruct 2512** | apache-2.0 | **FP8 (15,73 Go) — retenu** | Q4 possible, très lent | MESURÉ en 4 bits MLX seulement (99 % dates, 100 % JSON, 92 % outil ; 76 % échéances, 63 % contradictions, 2 injections suivies sur 6) ; FP8 non mesuré |
| Ministral 3 8B Instruct 2512 | apache-2.0 | FP8 confortable | Q4 (5,2 Go) | non mesuré |
| Ministral 3 3B Instruct 2512 | apache-2.0 | oui | oui | MESURÉ (outil 58 %, JSON 90 %) |
| Qwen3 8B / Qwen3 14B | apache-2.0 / apache-2.0 | oui (14B en FP8 serré) | 8B Q4 | non mesurés ; raisonnement par défaut à couper (`MODELES.md`) |
| Mistral Small 3.2 24B Instruct 2506 | apache-2.0 | **4 bits seulement** (FP8 ≈ 24 Go : ne laisse pas de cache) | non | non mesuré |
| gpt-oss-20b | apache-2.0 | oui (≈ 21 Md de paramètres, format 4 bits natif : À CONFIRMER) | non | non mesuré ; poids publiés par OpenAI (aucune dépendance de service, mais choix d'image à arbitrer par le fondateur) |

## 5. Garanties juridiques de la région (à relier à `CONFORMITE.md` §§ 2-3)

| Maillon | Localisation | Transfert hors UE (art. 44-49 RGPD) | Contrat art. 28 |
|---|---|---|---|
| Hetzner GEX45 | Finlande (UE), société allemande | **aucun** pour ce flux | DPA « not concluded automatically » : **à conclure dans l'espace client** (LU 30/11) |
| Scaleway (repli) | France (UE), société française | **aucun** pour ce flux | DPA : À CONFIRMER à l'ouverture du compte |
| Modal, RunPod, Lambda, Hugging Face Endpoints (écartés) | États-Unis ou non garantie | **oui** : exigerait le cadre UE–États-Unis (DPF, participation non vérifiée : la liste officielle n'a pas pu être lue) ou des clauses contractuelles types + analyse d'impact du transfert ; exposition au droit américain d'accès aux données | — |
| Supabase (inchangé) | Francfort ; contrat avec Supabase Pte. Ltd (Singapour), clauses contractuelles types | inchangé (`docs/ia/SOUS_TRAITANTS.md`) | inchangé |

Conséquences pour `CONFORMITE.md` : le tunnel Cloudflare et le Mac disparaissent du flux ; **Hetzner** (et
Scaleway en repli) deviennent sous-traitants au sens de l'art. 28 ; registre, liste des sous-traitants et AIPD
(`docs/ia/AIPD.md`) à mettre à jour et **signer** avant toute donnée réelle. Rappel (VÉRIFIÉ 01/12 dans
`public/cgv.md`, identique à `origin/main`) : l'**article 6 des CGV prévoit déjà** une lecture et une analyse
automatiques des pièces après acceptation expresse, **réalisées par le sous-traitant Anthropic** ; avant toute bascule
vers Max, cet article (et la politique de confidentialité) doit être réécrit pour nommer l'hébergeur retenu — même
constat que `CONFORMITE.md` § 0.

## 6. Garde-fous financiers

| Garde-fou | Mécanisme | Statut |
|---|---|---|
| Plafond naturel | GEX45 à prix fixe, trafic illimité (sans option 10G) : **aucune surfacturation possible** sur le principal | LU |
| **Plafond dur** | **300 € HT/mois tous postes Max** (≈ 214 + 10,59 + 50 de repli, arrondi) ; tout serveur supplémentaire = nouvelle décision écrite | proposition |
| Repli (objectif 50 €/mois) | allumage **manuel** par l'administrateur ; extinction par `stop.sh --scaleway <ID> --appliquer` (sans `--appliquer` : simulation, rien n'est éteint ; jamais `poweroff` depuis le système : facturé comme allumé) ; alerte à 30 €, arrêt à 50 €/mois (≈ 63 h) | **NON imposé** : aucune alerte, minuterie ni budget dans `deploy.sh` / `stop.sh` ; alertes de facturation Scaleway à régler par Roman : À CONFIRMER |
| Plafond fournisseur | RunPod affiche une limite par défaut de 80 $/h (non retenu) ; Hetzner et Scaleway : aucune limite de dépense lue | LU / À CONFIRMER |
| **Coupe-circuit 1** | `MAX_INFERENCE_URL_B` vide → aucun appel au repli | code existant |
| **Coupe-circuit 2** | `MAX_PROVIDER=regles` (secret Edge de la recette) → aucun appel de modèle, réponses du moteur par règles. **Le secret doit valoir `regles`, jamais être supprimé ni vidé** : absent ou vide, il vaut `anthropic` (retour à l'API américaine) | code existant : lecture dans `supabase/functions/_shared/inference/souverain.ts` (`lireConfigInference`) ; posé par `brancher-recette.mjs --regles` |
| Quotas par offre | pages et actions par offre inchangés (`QUOTAS_IA.md`) : ils bornent la charge, pas la dépense (prix fixe) | existant |
| Surveillance | `GET /sante` (sans jeton) et `/metriques` (avec jeton) de la passerelle ; contrôle d'occupation mensuel : au-delà de 60 % en pointe, préparer un second GEX45 | existant / à planifier |

## 7. PROPOSITION FINANCIÈRE UNIQUE

| | HT | TTC si TVA 20 % non récupérable (pire cas, À CONFIRMER) |
|---|---|---|
| **Montant immédiat** | **423 €** (209 € installation + 214 € premier mois) + ≤ 5 € d'essai du repli (1 à 2 h de L4, minimum 60 min) = **≤ 428 €** | ≤ 513,60 € |
| **Récurrent mensuel maximal** | **275 €** (214 € GEX45 + ≈ 10,59 € repli au repos + 50 € d'usage du repli, arrondi) — **seulement si l'extinction manuelle du repli tient l'objectif** : rien ne l'impose techniquement (§ 6) | 330 € |
| **Plafond dur** | **300 €/mois** (proposition, non outillée) ; au-delà : `MAX_PROVIDER=regles` jusqu'à décision — coupe les appels, **pas** la facturation du GEX45 ni du repli allumé | 360 € |
| Récurrent attendu sans panne | ≈ 225 € | ≈ 270 € |
| Sortie | GEX45 résiliable immédiatement (frais d'installation perdus) ; repli supprimable (volume et IP) | — |

Option de financement à étudier (non acquise) : Scaleway Founders, 1 000 € de crédits sur 12 mois, réservé aux
non-clients de Scaleway (LU via recherche, conditions À CONFIRMER) → candidater **avant** d'ouvrir le compte
Scaleway ; couvrirait le repli pendant 12 mois.

### Ce que Roman doit faire lui-même (aucune de ces actions n'a été faite)

1. **Hetzner** : créer le compte, enregistrer le moyen de paiement, accepter les CGU, commander **1 GEX45 en HEL1**
   (Ubuntu 24.04, sa clé SSH publique), **conclure le DPA** dans l'espace client ; transmettre l'adresse IP (pas de
   secret).
2. **Scaleway** : candidater d'abord au programme Founders (facultatif), puis créer le compte, moyen de paiement,
   CGU, DPA ; créer un projet « max-repli » et une clé d'API limitée à ce projet (gardée au trousseau, jamais
   transmise en clair).
3. **TVA** : faire confirmer par l'expert-comptable le régime (autoliquidation, récupérabilité).
4. **Valider par écrit** : la dépense (≤ 428 € HT immédiat, ≤ 275 € HT/mois), le plafond dur de 300 € HT/mois et
   l'arrêt éventuel de la boucle Oracle (`~/clairdossier-max/provision/` : boucle non arrêtée ; un script de révocation
   de la clé API Oracle y avait été ajouté le 01/12 à 05:39 contre la consigne, puis **déplacé** le même jour vers
   `~/clairdossier-max/securite/revoquer-oracle.py`, jamais lancé — `SECURITE.md` § 10).

Ensuite seulement (hors de ce document) : installation par le kit, banc des 62 cas, branchement de la **recette**
`vqtqlctjgfjngkqzvtzx` uniquement (`brancher-recette.mjs` refuse la production).

### Kit prêt à lancer (01/12/2026, rien n'est déployé)

`~/clairdossier-max/deploy-gpu/` (README court) : `deploy.sh --ip <IPv4>` (simulation hors ligne) puis `--appliquer`
(jeton au trousseau macOS, pilote NVIDIA, `../deploy/installer.sh --moteur vllm --modele 14b`, contrôles 401 / ports /
démarrage à froid / latence / journaux sans prompt, `test_rendus.sh`, `brancher-recette.mjs`) ; coupe-circuit
`stop.sh --ip <IPv4> --appliquer` (recette → `MAX_PROVIDER=regles` d'abord, via le nouveau `brancher-recette.mjs --regles`,
puis services arrêtés et désactivés ; `--scaleway <ID>` éteint le repli par l'API). **Passerelle devant vLLM,
obligatoire** : les quatre efforts `max-*`, `/sante`, `/metriques` et les en-têtes `x-max-*` exigés par
`brancher-recette.mjs` n'existent que dans la passerelle. Secours B (Oracle CPU ou Scaleway allumée) :
`deploy.sh --secours USER@IP` → `MAX_INFERENCE_URL_B` / `MAX_INFERENCE_TOKEN_B` (nouveau dans `brancher-recette.mjs`).
Mise à zéro et délai d'inactivité : sans objet sur un dédié à prix fixe (le GEX45 reste facturé jusqu'à résiliation).
**Ce kit n'a jamais tourné dans sa version actuelle** : `deploy-gpu/deploy.sh` et `stop.sh` (pilote NVIDIA non
essayé), `brancher-recette.mjs --regles`, le secours `MAX_INFERENCE_URL_B`, la route OCR et `ENCHAINEMENT.sh` ont
tous été modifiés le 01/12 et ne sont vérifiés que hors ligne (syntaxe, simulations, tests du dépôt).

## 8. Ce qui n'est pas vérifié

- Débits, démarrages à froid, occupation : ESTIMATIONS (aucune machine louée).
- Qualité FP8 et pages réelles : non mesurées.
- Unité de temps des prix Scaleway de volume et d'IP ; alertes de facturation Scaleway ; DPA Scaleway.
- Mise à zéro d'OVHcloud AI Deploy ; régions OVHcloud ; prix Google Cloud et AWS ; prix Sesterce ; participation
  de Modal et RunPod au DPF ; carte bancaire exigée par Modal Starter.
- Régime de TVA de ClairDossier.

## 9. Sources (consultées le 01/12/2026)

| Source | URL |
|---|---|
| Modal — tarifs (crédit Starter 30 $/mois, prix à la seconde, multiplicateur de région) | https://modal.com/pricing |
| Modal — régions | https://modal.com/docs/guide/region-selection |
| Modal — résidence des données | https://modal.com/docs/guide/data-residency |
| Modal — sécurité (DPA, SOC 2) | https://modal.com/docs/guide/security |
| RunPod — tarifs (Pods, Serverless) | https://www.runpod.io/pricing ; https://www.runpod.io/product/serverless |
| RunPod — facturation Serverless (démarrage à froid, stockage, limite 80 $/h) | https://docs.runpod.io/serverless/pricing |
| RunPod — conformité | https://www.runpod.io/legal/compliance |
| Hetzner — serveurs GPU, GEX45 | https://www.hetzner.com/dedicated-rootserver/matrix-gpu/ ; https://www.hetzner.com/dedicated-rootserver/gex45/ |
| Hetzner — cloud (CAX, CX, CCX) | https://www.hetzner.com/cloud/cost-optimized/ ; https://www.hetzner.com/cloud/general-purpose/ |
| Scaleway — catalogue public officiel (L4, L40S, H100, POP2, COPARM1, volumes, IP) | https://api.scaleway.com/product-catalog/v2alpha1/public-catalog/products |
| Scaleway — facturation d'une instance éteinte (lu via recherche, site refusé au robot) | https://www.scaleway.com/en/docs/instances/reference-content/understanding-instance-pricing/ ; https://www.scaleway.com/en/docs/billing/faq/ ; https://www.scaleway.com/en/docs/instances/how-to/power-off-instance/ |
| Scaleway — Founders (lu via recherche) | https://www.scaleway.com/en/startup-program/founders-program/ |
| OVHcloud — catalogue public (l4-90, AI Deploy `ai-app.*`, b3) | https://eu.api.ovh.com/1.0/order/catalog/public/cloud?ovhSubsidiary=FR |
| Hugging Face — tarifs | https://huggingface.co/pricing |
| Hugging Face — licences (API) | https://huggingface.co/api/models/mistralai/Ministral-3-14B-Instruct-2512 (et 8B, 3B, `Qwen/Qwen3-8B`, `Qwen/Qwen3-14B`, `mistralai/Mistral-Small-3.2-24B-Instruct-2506`, `openai/gpt-oss-20b`) |
| Lambda — tarifs | https://lambda.com/pricing |
| AWS g6 (caractéristiques, prix non affichés) | https://aws.amazon.com/ec2/instance-types/g6/ |
| Google Cloud (page non lisible par l'outil) | https://cloud.google.com/compute/gpus-pricing |
| Sesterce (404) | https://www.sesterce.com/pricing |
| Liste DPF (non lisible par l'outil) | https://www.dataprivacyframework.gov/list |
