# Hébergement autonome de Max : comparatif vérifié

Établi le 30/11/2026. Document d'aide à la décision : **aucun compte créé, aucune carte saisie, aucune dépense
engagée, aucun déploiement**. Il complète `INFRA_ET_COUTS.md` (scénario Mac) sans le modifier.

Décision du fondateur (30/11) : le Mac ne sert **jamais** de serveur, aucun tunnel vers le Mac, Max doit tourner
24 h/24 Mac éteint, indépendance d'Anthropic et d'OpenAI. Le Mac reste réservé aux essais locaux.

Statuts employés :

- **LU** : lu le 30/11/2026 sur la page ou l'API officielle du fournisseur (URL en § 10) ;
- **MESURÉ** : mesure réelle (banc du 30/11 sur le Mac, `BENCHMARK.md`, `EXECUTION.md`) ;
- **ESTIMATION** : calcul expliqué, non mesuré ; à remplacer par une mesure sur la machine louée ;
- **À CONFIRMER** : non vérifié sur une source officielle.

Prix **hors taxes** sauf mention contraire. Hetzner l'écrit (« excl. VAT ») ; pour OVHcloud (catalogue public :
taux de TVA donné à part) et Scaleway (catalogue public : `retail_price`), le caractère HT est **À CONFIRMER** sur
le devis. Les prix en dollars ne sont pas convertis (aucun taux de change n'est affirmé). Mois = 730 h quand le
fournisseur ne donne qu'un prix horaire.

## 1. Point de départ mesuré

| Point | Valeur | Statut |
|---|---|---|
| Modèle A | Ministral 3 14B Instruct 2512, 4 bits (MLX), Apache 2.0 | MESURÉ / LU (fiche du modèle) |
| Qualité A sur 62 cas | dates 99 %, montants 100 %, JSON 100 %, outil 92 %, aucune erreur | MESURÉ (`BENCHMARK.md`) |
| Débit A sur Apple M4 16 Go | 11,7 jetons/s ; médiane 13,9 s par tâche du banc | MESURÉ |
| Modèle C (3B 4 bits) | dates 98 %, JSON 90 %, outil 58 % ; 28,5 jetons/s | MESURÉ |
| Mémoire FP8 du 14B | « capable of fitting in 24GB of VRAM in FP8 » ; vLLM ≥ 0.12.0 | LU (fiche Hugging Face) |
| Paramètres | 13,5 B (langage) + 0,4 B (vision), contexte 256 k | LU |

### Hypothèses d'usage (explicites)

- **Une analyse** = 3 lectures de pièce (2 500 jetons d'entrée et 600 de sortie chacune) + une synthèse
  (6 000 jetons d'entrée, 1 500 de sortie) = **13 500 jetons d'entrée + 3 300 de sortie**. Les sorties reprennent
  les unités de `INFRA_ET_COUTS.md` § 1 (HYPOTHÈSE).
- **Démarrage** : 50 analyses par jour → **1 500 par mois**.
- **Client type** : ≈ 400 pages par mois (`INFRA_ET_COUTS.md`) ≈ **130 analyses par mois**.
  100 clients → **13 000 analyses/mois** ; 1 000 clients → **130 000 analyses/mois**.
- **Pointe** : tout le volume sur 22 jours × 10 h = 220 h ouvrées → **6,8 / 59 / 591 analyses par heure**.

### Méthode d'estimation du débit (ESTIMATION)

La génération d'un modèle est limitée par la bande passante mémoire : jetons/s ≈ rendement × bande passante ÷ taille
des poids. Le rendement est **calé sur la mesure du Mac** : 11,7 ÷ (120 Go/s ÷ 8,4 Go) ≈ **0,82** (bande passante
du M4 : À CONFIRMER). La lecture du contexte est estimée à 2 500 jetons/s sur une L4 (ordre de grandeur, ESTIMATION).
Le traitement par lots (vLLM) multiplie le débit total : facteur **× 4 retenu, prudent, à mesurer**.

Taille des poids (ESTIMATION = paramètres × bits ÷ 8, plus les échelles de quantification) :

| Modèle | 4 bits | 8 bits / FP8 | Remarque |
|---|---|---|---|
| Ministral 3 14B | ≈ 8,4 Go | ≈ 14,5 Go | FP8 tient en 24 Go (LU) ; cache KV et système en plus |
| Ministral 3 8B | ≈ 5 Go | ≈ 9 Go | |
| Ministral 3 3B | ≈ 2,3 Go | ≈ 4 Go | |

Capacité par carte, Ministral 3 14B 4 bits (ESTIMATION, avec lots × 4) :

| Matériel | Bande passante | Jetons/s (1 flux) | Minutes par analyse (1 flux) | Analyses/h (lots) |
|---|---|---|---|---|
| Mac M4 (référence) | 120 Go/s (À CONFIRMER) | **11,7 (MESURÉ)** | ≈ 6,2 | — (Mac exclu) |
| NVIDIA L4 24 Go | 300 Go/s (LU, nvidia.com) | ≈ 29 | ≈ 2,0 | ≈ 120 |
| RTX 4000 SFF Ada 20 Go | 280 Go/s (À CONFIRMER) | ≈ 27 | ≈ 2,2 | ≈ 110 |
| Quadro RTX 5000 16 Go | 448 Go/s (À CONFIRMER) | ≈ 44 | ≈ 1,4 | ≈ 170 |
| RTX PRO 4000 Blackwell SFF 24 Go | 432 Go/s (LU, nvidia.com) | ≈ 42 | ≈ 1,4 | ≈ 170 |
| NVIDIA L40S 48 Go | 864 Go/s (LU, nvidia.com) | ≈ 84 | ≈ 0,7 | ≈ 340 |
| H100 PCIe 80 Go | ≈ 2 000 Go/s (À CONFIRMER) | ≈ 195 | ≈ 0,3 | ≈ 790 |
| RTX PRO 6000 Max-Q 96 Go | ≈ 1 790 Go/s (À CONFIRMER) | ≈ 175 | ≈ 0,3 | ≈ 700 |

En FP8 (meilleure fidélité), diviser le débit de génération par ≈ 1,7. Le 8B est ≈ 1,7 fois plus rapide, le 3B
≈ 3,6 fois. **Une seule L4 suffit jusqu'à ≈ 100 clients ; 1 000 clients demandent ≈ 600 analyses/h en pointe.**

Processeur seul (sans carte graphique) : aucune mesure n'existe. Ordre de grandeur (ESTIMATION) pour 2 à 8 cœurs :
14B 4 bits ≈ 1 à 3 jetons/s en génération et quelques dizaines de jetons/s en lecture → **30 à 90 min par analyse**,
incompatible avec 50 analyses/jour ; 3B 4 bits ≈ 5 à 10 jetons/s → **10 à 25 min par analyse**. À mesurer avant
toute décision (plan C).

## 2. Offres gratuites

| Offre | Ce qui est réellement offert | Capacité pour Max | Verdict |
|---|---|---|---|
| **Oracle Cloud Always Free** (Ampere A1) | 1 500 OCPU-heures et 9 000 Go-heures par mois, « equivalent to 2 OCPUs and 12 GB of memory » ; instances dans la **région de rattachement** uniquement ; 200 Go de disque ; 10 To sortants/mois (LU). Régions UE existantes : Paris `eu-paris-1`, Marseille `eu-marseille-1`, Francfort `eu-frankfurt-1` (LU). Carte bancaire demandée pour vérifier l'identité, non débitée sans passage au payant (LU par recherche sur oracle.com : À CONFIRMER à l'inscription). Essai : 300 $ pendant 30 jours (LU). | 3B ou 8B 4 bits en mémoire (12 Go) ; 14B 4 bits possible mais serré. Processeur seul : **≈ 10 à 25 min par analyse avec le 3B** (ESTIMATION) → ≈ 60 à 140 analyses/jour au maximum | **Seule offre gratuite utilisable (plan C)**, lente |
| Oracle : récupération | Instance jugée inactive si, sur 7 jours, CPU (95e centile) **et** réseau **et** mémoire (A1) < 20 % (LU). Un modèle réellement chargé (8B ≈ 5 Go sur 12 = 42 %) dépasse le seuil mémoire sans artifice. **Aucune charge factice ne sera générée** (pas de contournement). | — | Risque à surveiller |
| Oracle : limites | Pas d'engagement de disponibilité pour l'offre gratuite (À CONFIRMER) ; disponibilité de la capacité A1 dans la région choisie : À CONFIRMER ; société américaine (exposition au droit américain malgré une région UE) | — | |
| **Hugging Face Spaces** | CPU Basic 2 vCPU / 16 Go gratuit, **mise en veille** si inutilisé ; depuis la doc actuelle, les Spaces Gradio et Docker « require a paid plan » (PRO 9 $/mois), sauf 2 Spaces ZeroGPU pour un compte gratuit ; espace privé possible ; disque non persistant ; **localisation non indiquée** (LU) | Veille incompatible avec 24 h/24 ; L4 24 Go = 0,80 $/h (576 $/mois) | **Exclu** : localisation inconnue (À CONFIRMER), veille, plan payant requis |
| Google Cloud | 300 $ de crédit sur 90 jours ; `e2-micro` gratuit **uniquement aux États-Unis** ; **aucune carte graphique** en essai ni en gratuit ; moyen de paiement obligatoire (LU) | e2-micro : trop petit | **Exclu** |
| AWS | 100 $ (+ 100 $ à gagner) pendant 6 mois au plus ; instances gratuites `t3/t4g/t8i/t9g` micro et small, `c7i-flex.large`, `m7i-flex.large` (LU) ; mémoire de ces types non lue (À CONFIRMER, ≤ 8 Go) ; aucune carte graphique mentionnée | 14B impossible ; crédit épuisé en quelques mois | **Exclu** |
| Azure | 200 $ sur 30 jours ; 750 h/mois de B1s, B2pts v2, B2ats v2 pendant 12 mois ; carte exigée pour vérification (LU) ; mémoire non lue (À CONFIRMER, petites machines) | Trop petit | **Exclu** |

### Crédits de démarrage (gratuits si la candidature est acceptée)

| Programme | Montant et durée | Conditions | Intérêt pour Max |
|---|---|---|---|
| **OVHcloud Startup Program** « Start » | 10 000 € de crédits, 12 mois (LU par recherche sur startup.ovhcloud.com : À CONFIRMER à la candidature) ; « Scale » jusqu'à 100 000 € après une série A | projet innovant avec POC ou MVP, sélection, une seule participation ; moyen de paiement valide requis ; serveurs dédiés et VPS **non éligibles** | Cartes éligibles : **seulement RTX 5000, V100, V100S** (LU, docs.ovhcloud.com). Une `rtx5000-28` (Quadro RTX 5000 16 Go, 0,36 €/h ≈ 263 €/mois) **porte le 14B 4 bits** : ≈ 12 mois de Max gratuit si accepté. Disponibilité : catalogue marqué « coming_soon » (À CONFIRMER) |
| **Scaleway Startup Program** « Founders » | 1 000 € de crédits, 12 mois ; « Early Stage » 9 000 € sur 6 mois (consommation ≥ 500 €/mois) ; « Growth » jusqu'à 36 000 € (LU par recherche sur scaleway.com : le site refuse la lecture automatique, À CONFIRMER) | entreprise de moins de 5 ans, moins de 50 salariés, pas déjà cliente de Scaleway ; compte à créer avant | 1 000 € ≈ 1 270 h de L4 (≈ 1,7 mois en continu) |
| Google for Startups Cloud | « Start » : 2 000 $ sans levée de fonds ; jusqu'à 350 000 $ pour une jeune pousse d'IA financée (pré-amorçage à série A) (LU par recherche, À CONFIRMER) | levée de fonds pour les gros paliers | Société américaine ; peu adapté à l'objectif de souveraineté |

## 3. Processeur seul, payant, Union européenne

| Offre | Ressources | Prix | Localisation | Statut |
|---|---|---|---|---|
| Hetzner CX43 / CX53 (x86 partagé) | 8 vCPU 16 Go / 16 vCPU 32 Go | 16,49 € / 29,99 € par mois | Nuremberg, Helsinki | LU — **« currently unavailable »** le 30/11 |
| Hetzner CAX31 / CAX41 (Arm) | 8 vCPU 16 Go / 16 vCPU 32 Go | 21,49 € / 41,49 € par mois | Nuremberg, Helsinki | LU — **indisponible** le 30/11 |
| Hetzner CCX23 / CCX33 (vCPU dédiés) | 4 vCPU 16 Go / 8 vCPU 32 Go | 73,49 € / 117,99 € par mois (Helsinki) ; 86,49 € / 138,99 € (Nuremberg) ; plafond mensuel | Finlande, Allemagne | LU |
| Scaleway POP2-4C-16G / POP2-8C-32G | 4 / 8 vCPU, 16 / 32 Go | 0,147 € / 0,29 € par heure → ≈ 107 € / 212 € par mois | Paris, Amsterdam, Varsovie, Milan | LU (catalogue public) |
| OVHcloud b3-16 / b3-32 | 4 / 8 vCores, 16 / 32 Go | 0,1023 € / 0,2046 € par heure → ≈ 75 € / 149 € par mois | régions : À CONFIRMER | LU (catalogue public) |

Verdict : le processeur seul **ne tient pas le 14B** à 50 analyses/jour (ESTIMATION § 1) ; il ne vaut que pour le
3B en secours ou pour héberger la passerelle seule. Pour moins du double d'un CCX33 (117,99 €), un GEX45 (214 €)
traite plus de 20 fois plus d'analyses (ESTIMATION).

## 4. Cartes graphiques dédiées ou louées, Union européenne

| Offre | Carte | Prix | Facturation | Localisation | Capacité 14B 4 bits (lots, ESTIMATION) |
|---|---|---|---|---|---|
| **Hetzner GEX45** (serveur dédié) | RTX PRO 4000 Blackwell SFF, 24 Go GDDR7 ECC ; i5-13500, 64 Go | **214,00 €/mois** (ou 0,3429 €/h) + **209,00 € d'installation** | sans durée minimale | Helsinki (HEL1, Finlande) | ≈ 170/h ; FP8 ≈ 100/h |
| Hetzner GEX63 | RTX PRO 6000 Blackwell Max-Q 96 Go ; 128 Go | 999,00 €/mois + 999,00 € | sans durée minimale | Helsinki | ≈ 700/h |
| Hetzner GEX131 | RTX PRO 6000 Max-Q 96 Go ; ≥ 256 Go | dès 1 499,00 €/mois + 1 499,00 € | sans durée minimale | Falkenstein, Helsinki | ≈ 700/h |
| Hetzner GEX44 et GEX130 | — | **ne figurent plus sur la grille au 30/11** (remplacés par GEX45 et GEX131) | — | — | — |
| Scaleway L4-1-24G | L4 24 Go | 0,013125 €/min = **0,79 €/h ≈ 575 €/mois** | à la minute | Paris (PAR1, PAR2), Varsovie | ≈ 120/h |
| Scaleway L40S-1-48G | L40S 48 Go | 0,024498 €/min = 1,47 €/h ≈ 1 073 €/mois | à la minute | Paris (PAR2), Varsovie | ≈ 340/h |
| Scaleway H100-1-80G | H100 80 Go | 0,047775 €/min = 2,87 €/h ≈ 2 093 €/mois | à la minute | Paris (PAR2), Varsovie | ≈ 790/h |
| Scaleway Managed Inference (L4 / L40S / H100) | idem, service géré | 0,0155 / 0,02866 / 0,05666 € « per node » (unité de temps : À CONFIRMER) | — | Paris | idem |
| OVHcloud l4-90 | L4 24 Go ; 22 vCores, 90 Go | **0,75 €/h** ou **540 €/mois** (forfait mensuel) | heure ou mois | À CONFIRMER | ≈ 120/h |
| OVHcloud l40s-90 | L40S 48 Go | 1,40 €/h ou 1 008 €/mois | heure ou mois | À CONFIRMER | ≈ 340/h |
| OVHcloud h100-380 | H100 80 Go | 2,80 €/h ou 1 940 €/mois | heure ou mois | À CONFIRMER | ≈ 790/h |
| OVHcloud rtx5000-28 | Quadro RTX 5000 16 Go | 0,36 €/h ≈ 263 €/mois | heure | À CONFIRMER | ≈ 170/h (moteur llama.cpp ; vLLM limité sur cette génération : À CONFIRMER) |
| **Koyeb** (sans serveur, mise en veille à zéro) | RTX 4000 SFF Ada 20 Go / L4 24 Go / L40S 48 Go | **0,50 $ / 0,70 $ / 1,20 $ par heure**, facturé **à la seconde** | à la seconde ; mise en veille à zéro **possible pour les cartes graphiques** après 5 min d'inactivité par défaut ; réveil annoncé 1 à 5 s (hors chargement du modèle, ESTIMATION : dizaines de secondes à minutes) ; offre Pro 29 $/mois | régions Francfort et Paris existent ; **cartes disponibles en UE : À CONFIRMER** | ≈ 120/h (L4) |

Toutes les lignes : LU le 30/11 (Hetzner : pages produits ; Scaleway : catalogue public officiel
`api.scaleway.com/product-catalog` ; OVHcloud : catalogue public officiel `eu.api.ovh.com` ; Koyeb : documentation
« Instances » et « Scale-to-Zero »).

Contrats de sous-traitance (article 28 du RGPD) : **Hetzner** propose un contrat « not concluded automatically »,
à conclure dans l'espace client (LU, conditions générales § 6.2) ; **OVHcloud** joint un DPA à ses contrats (LU par
recherche, version UE à relire : À CONFIRMER) ; **Scaleway**, **Koyeb** : À CONFIRMER.

## 5. API hébergées en Europe de modèles ouverts (non auto-hébergé)

Alternative **distincte de l'indépendance totale** : un sous-traitant européen exécute le modèle ; ClairDossier
ne détient pas la machine. Reste indépendant d'Anthropic et d'OpenAI.

| Service | Modèle | Prix par million de jetons | Confidentialité | Statut |
|---|---|---|---|---|
| **Mistral AI** (API) | Ministral 3 14B `ministral-3-14b-25-12` | **0,20 $ entrée / 0,20 $ sortie** | données hébergées « by default » dans l'EEE ; transferts temporaires possibles vers des sous-traitants (Trust Center) ; conditions commerciales : pas d'entraînement sur les données du client sauf adhésion, retour d'avis, modèles « Labs/Preview » ; DPA en ligne, droit français | LU (docs.mistral.ai, help.mistral.ai) ; conditions d'entraînement et DPA : LU par recherche, **à relire avant signature** |
| Mistral AI | Ministral 3 8B / 3B | 0,15 $ / 0,10 $ (entrée = sortie) | idem | LU |
| Mistral AI | point d'accès régional UE explicite (+ 10 %) | — | — | À CONFIRMER |
| **Scaleway Generative APIs** | **Ministral 3 non proposé** au 30/11 ; le plus proche : Mistral Small 3.2 24B | 0,15 € entrée / 0,35 € sortie (moitié prix en lot) | Paris (`fr-par`) ; politique d'entraînement : À CONFIRMER | LU (catalogue public) ; offre gratuite existante, montant À CONFIRMER |

Coût par analyse (13 500 + 3 300 jetons) : Ministral 3 14B **0,0034 $** ; 8B 0,0025 $ ; 3B 0,0017 $ ;
Scaleway Mistral Small 3.2 **0,0032 €**.

## 6. Coût mensuel par scénario (calcul ; capacités ESTIMATION)

Dimensionnement : une carte tient la pointe de 100 clients ; pour 1 000 clients, nombre de cartes = pointe ÷
capacité, **plus une carte de secours** (24 h/24 exige de survivre à une panne).

| Option (14B sauf mention) | Démarrage (1 500/mois) | 100 clients (13 000/mois) | 1 000 clients (130 000/mois) |
|---|---|---|---|
| Oracle Always Free, 3B processeur | **0 €** ; capacité limite (ESTIMATION) | impossible | impossible |
| OVH rtx5000-28 sous crédits Startup | **0 €** pendant 12 mois si accepté ; sinon ≈ 263 € | ≈ 263 € (1 carte) | 5 cartes ≈ 1 314 € |
| **Hetzner GEX45, 4 bits** | **214 €** (+ 209 € une fois) → **0,14 €/analyse** | 214 € → **0,016 €/analyse** | 4 + 1 = 5 serveurs = **1 070 €** (+ 1 045 € une fois) → **0,008 €/analyse** |
| Hetzner GEX45 ×2 (secours), FP8 | 428 € (+ 418 €) → 0,29 € | 428 € → 0,033 € | 6 + 1 = 7 serveurs = 1 498 € → 0,012 € |
| Hetzner GEX63, FP8 | 999 € | 999 € | 2 serveurs (≈ 420/h chacun) + 1 = 2 997 € |
| OVHcloud l4-90 (forfait mensuel) | 540 € → 0,36 € | 540 € → 0,042 € | 5 + 1 = 6 cartes = 3 240 € → 0,025 € |
| Scaleway L4-1-24G 24 h/24 | 575 € → 0,38 € | 575 € → 0,044 € | 6 cartes = 3 449 € → 0,027 € |
| Koyeb L4, veille à zéro | ≈ 35 $ à 154 $ (50 à 220 h allumées) + 29 $ | ≈ 521 $ (allumée presque en continu) | 6 × 521 $ = 3 126 $ |
| API Mistral Ministral 3 14B | **≈ 5 $** → 0,0034 $/analyse | ≈ 44 $ | ≈ 437 $ |
| API Scaleway Mistral Small 3.2 | ≈ 4,8 € | ≈ 41 € | ≈ 413 € |

Lecture : **l'API Mistral est la moins chère à tous les volumes** (calcul sur prix LU) mais n'est pas
auto-hébergée. Parmi les solutions auto-hébergées, **Hetzner GEX45 est la moins chère à chaque palier** (location
mensuelle simple, sans durée minimale). Le coût d'un serveur loué ne dépend pas du volume : il devient
avantageux quand l'occupation monte (au-delà de ≈ 63 000 analyses/mois, un GEX45 coûte moins que l'API Mistral
14B : 214 € ÷ 0,0034 $ — calcul hors change).

## 7. Risques par famille

| Famille | Risques |
|---|---|
| Gratuit Oracle | lenteur (CPU) ; récupération des instances inactives ; capacité A1 parfois absente (À CONFIRMER) ; aucune garantie de service ; carte bancaire et identité exigées ; société américaine |
| Crédits de démarrage | candidature refusée ; crédits limités à 12 mois puis facturation ; cartes éligibles anciennes (OVH) |
| Serveur dédié Hetzner | une machine = un point de panne (d'où la carte de secours ou le repli C) ; exploitation à la charge de ClairDossier (mises à jour, pare-feu, chiffrement du disque, supervision) ; frais d'installation ; Helsinki (UE, Finlande) |
| Cloud à l'heure (Scaleway, OVH) | coût élevé en continu ; disponibilité des cartes non garantie au démarrage (À CONFIRMER) |
| Sans serveur (Koyeb) | régions des cartes en UE non confirmées ; démarrage à froid avec chargement de 8 à 15 Go de poids ; DPA à vérifier |
| API (Mistral, Scaleway) | dépendance à un sous-traitant ; transferts temporaires possibles hors UE selon les fonctions (Mistral, LU) ; changement de prix ou retrait du modèle ; CGV ClairDossier art. 6 et AIPD à respecter |

Sécurité commune à toute option auto-hébergée (rappel, détail dans `SECURITE.md` et `PASSERELLE.md`) : moteur
d'inférence lié à `127.0.0.1` uniquement ; seul le port 443 ouvert, TLS, jeton `MAX_INFERENCE_TOKEN` exigé par la
passerelle ; pare-feu du fournisseur ; accès SSH par clé uniquement ; aucun journal du contenu des pièces ; disque
chiffré ; liste blanche de l'hôte dans `supabase/functions/_shared/inference/**`. Aucun port d'inférence public.

## 8. Recommandation chiffrée en trois paliers

| Palier | Choix | Coût mensuel | Ce qu'on obtient | Limites honnêtes |
|---|---|---|---|---|
| **A — meilleure qualité permanente** | 2 × **Hetzner GEX45** (Helsinki), **Ministral 3 14B en FP8** sous vLLM, passerelle sur la première machine, la seconde en secours actif | **428 € HT/mois + 418 € HT une fois** | le modèle testé, en meilleure précision qu'au banc ; 24 h/24 Mac éteint ; ≈ 100 analyses/h par carte (ESTIMATION) ; tient 100 clients avec secours | qualité FP8 à re-mesurer sur les 62 cas ; exploitation à assurer ; 1 000 clients ≈ 1 500 €/mois |
| **B — meilleur rapport prix/qualité** | 1 × **Hetzner GEX45**, **Ministral 3 14B 4 bits** (quantification identique à celle mesurée), repli automatique sur le plan C du registre en cas de panne | **214 € HT/mois + 209 € HT une fois** (≈ 0,14 € par analyse au démarrage, ≈ 0,016 € à 100 clients) | qualité MESURÉE (99 % dates, 100 % JSON) ; ≈ 170 analyses/h (ESTIMATION) | un seul serveur : en cas de panne, qualité réduite (3B) jusqu'à réparation ; variante non auto-hébergée : API Mistral ≈ 5 $/mois au démarrage, à décider séparément |
| **C — gratuit ou quasi gratuit** | **Oracle Always Free** (région Paris ou Marseille), **Ministral 3 3B ou 8B 4 bits** sur processeur (llama.cpp) ; en parallèle, candidature **OVHcloud Startup Program** pour une `rtx5000-28` (14B 4 bits) | **0 €** (carte de vérification) ; OVH : 0 € pendant 12 mois si accepté | un vrai modèle, jamais une simulation ; fonctionne Mac éteint | **lent** : 10 à 25 min par analyse (ESTIMATION) ; 3B moins fiable sur le choix d'outil (58 % MESURÉ) ; pas de garantie de service ; risque de récupération ; capacité A1 incertaine |

Ordre conseillé : **C dès maintenant** (gratuit, sans engagement) pour prouver le fonctionnement Mac éteint, puis
**B** dès le premier client payant (214 €/mois ≈ 2,4 abonnements Business PME 50 à 89 €, prix publics de
`src/data/pricing.ts` lus sans modification), puis **A** avant 100 clients. Mesurer sur la machine réelle, avant
toute annonce, le débit, la latence et les 62 cas du banc.

## 9. Ce que le fondateur doit faire lui-même

Aucune de ces actions n'a été faite ; chacune demande son accord explicite.

1. **Plan C** : créer le compte Oracle Cloud (adresse électronique, téléphone, **carte bancaire de vérification**),
   choisir la **région de rattachement** (Paris ou Marseille : choix définitif pour l'offre gratuite).
2. **Crédits** : déposer la candidature OVHcloud Startup Program (et, s'il n'est pas déjà client, Scaleway
   Founders) ; fournir les informations de société.
3. **Plan B/A** : créer le compte Hetzner, enregistrer le moyen de paiement, **accepter la dépense** (214 € HT/mois
   + 209 € HT par serveur), **conclure le contrat de sous-traitance** dans l'espace client.
4. Remettre l'adresse du serveur et le jeton dans les secrets de la **recette** uniquement (jamais la production).
5. Pour toute variante API (Mistral) : décision écrite, relecture des conditions commerciales et du DPA, mise à
   jour de l'AIPD (`docs/ia/AIPD.md`) et respect de l'article 6 des CGV.

## 10. Sources (consultées le 30/11/2026)

| Source | URL |
|---|---|
| Oracle — ressources Always Free | https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm |
| Oracle — régions | https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm |
| Oracle — carte de vérification (page FAQ refusée au robot, lue via recherche) | https://www.oracle.com/cloud/free/faq/ |
| Hugging Face — tarifs | https://huggingface.co/pricing |
| Hugging Face — Spaces | https://huggingface.co/docs/hub/spaces-overview |
| Google Cloud — offre gratuite | https://docs.cloud.google.com/free/docs/free-cloud-features |
| AWS — offre gratuite | https://aws.amazon.com/free/ ; https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html |
| Azure — compte gratuit | https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account |
| OVHcloud — produits éligibles Startup Program | https://docs.ovhcloud.com/en/guides/account-and-service-management/startup-program/available-products |
| OVHcloud — Startup Program (lu via recherche) | https://startup.ovhcloud.com/en/startups/ |
| OVHcloud — catalogue public (prix GPU et CPU) | https://eu.api.ovh.com/1.0/order/catalog/public/cloud?ovhSubsidiary=FR |
| OVHcloud — DPA (lu via recherche) | https://us.ovhcloud.com/legal/data-processing-agreement/ |
| Scaleway — catalogue public officiel (le site web renvoie 403 au robot) | https://api.scaleway.com/product-catalog/v2alpha1/public-catalog/products |
| Scaleway — Startup Program (lu via recherche) | https://www.scaleway.com/en/startup-program/founders-program/ |
| Google for Startups (lu via recherche) | https://startup.google.com/cloud/ |
| Hetzner — serveurs GPU | https://www.hetzner.com/dedicated-rootserver/matrix-gpu/ ; https://www.hetzner.com/dedicated-rootserver/gex44/ (affiche le GEX45) |
| Hetzner — cloud | https://www.hetzner.com/cloud/cost-optimized/ ; https://www.hetzner.com/cloud/general-purpose/ |
| Hetzner — DPA | https://www.hetzner.com/legal/terms-and-conditions/ ; https://docs.hetzner.com/general/company-and-policy/data-protection-at-hetzner/ |
| Koyeb | https://www.koyeb.com/pricing ; https://www.koyeb.com/docs/reference/instances ; https://www.koyeb.com/docs/reference/regions ; https://www.koyeb.com/docs/run-and-scale/scale-to-zero |
| Mistral AI — prix des modèles | https://docs.mistral.ai/models/ministral-3-14b-25-12 ; https://docs.mistral.ai/models/ministral-3-8b-25-12 ; https://docs.mistral.ai/models/ministral-3-3b-25-12 |
| Mistral AI — localisation des données | https://help.mistral.ai/en/articles/347629-where-do-you-store-my-data-or-my-organization-s-data |
| Mistral AI — conditions et DPA (lu via recherche) | https://legal.mistral.ai/terms/commercial-terms-of-service/ ; https://legal.mistral.ai/terms/data-processing-addendum/ |
| Ministral 3 14B — fiche du modèle | https://huggingface.co/mistralai/Ministral-3-14B-Instruct-2512 |
| NVIDIA — L4, L40S, RTX PRO 4000 SFF | https://www.nvidia.com/en-us/data-center/l4/ ; https://www.nvidia.com/en-us/data-center/l40s/ ; https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-4000-sff/ |
