# Max sur un serveur autonome — déploiement (plans A / B / C)

Établi le 30/11/2026. Décision du fondateur : **le Mac ne sert jamais Max** (aucun tunnel vers le Mac) ; Max tourne
24 h/24 Mac éteint ; **aucune dépense ni création de compte sans son accord** ; indépendance d'Anthropic et d'OpenAI ;
production gelée. Statuts : **VÉRIFIÉ** (exécuté ici, preuve citée) · **LU** (source officielle lue le 30/11) ·
**HYPOTHÈSE** (à remplacer par une mesure) · **À CONFIRMER**.

## 0. État réel

| Point | Statut |
|---|---|
| Paquet `deploy/max-serveur/` (installer, cloud-init, vérification, sauvegarde, rotation, désinstallation) | écrit ; **simulation exécutée** sur le poste (plans A et B), tests `tests/max-serveur.test.ts` 14/14 — VÉRIFIÉ |
| Passerelle : amonts `llama-server` et `vllm` (nom servi, clé interne, `response_format`) ; amont `mlx` inchangé | tests contre faux moteurs + 887 tests du dépôt verts — VÉRIFIÉ |
| Épinglages (Node, Caddy, llama.cpp, vLLM, modèles) | relevés sur les sources officielles le 30/11 — LU |
| Installation sur un vrai serveur, certificat, mesures de performance sur serveur | **NON FAITS** : aucun serveur n'existe (aucun compte créé, aucune dépense, par mandat) |
| Démonstration « Mac éteint » | **NON FAITE** : dépend du serveur ci-dessus |

Aucun serveur GPU « déjà accessible » n'est mentionné dans le dépôt ni dans les documents de mandat : **À CONFIRMER**
auprès du fondateur (un serveur existant d'une autre activité suffirait, plan A ou B selon sa carte).

## 1. Plans

| Plan | Matériel | Moteur | Modèle (officiel Mistral AI, Apache-2.0) | Contexte · concurrence |
|---|---|---|---|---|
| **A** | GPU NVIDIA ≥ 22 Go, capacité ≥ 8.0 (L4, A10, RTX 4090, L40S…) | vLLM 0.33.0 (image épinglée par digest) | Ministral 3 **14B** FP8 (poids officiels) | 32 k · 8 |
| A (petite carte FP8) | GPU 11 à 22 Go, capacité ≥ 8.0 | vLLM | Ministral 3 **8B** FP8 | 32 k · 8 |
| A (sans FP8 : T4, V100…) | GPU ≥ 3,5 Go | llama.cpp CUDA b12329 | 14B / 8B / 3B GGUF Q4_K_M selon la mémoire | 16 k · 2 |
| **B** | CPU, ≥ 10 Go de mémoire (ex. Oracle Ampere A1 2 OCPU / 12 Go) | llama.cpp CPU b12329 | Ministral 3 **8B** GGUF Q4_K_M (5,2 Go) | 16 k · 1 |
| **C** | CPU, 4 à 10 Go | llama.cpp CPU | Ministral 3 **3B** GGUF Q4_K_M (2,1 Go) | 16 k · 1 |

Le choix est automatique (`config.mjs`, testé) ; `--moteur` et `--modele` l'imposent. Le Mac (MLX, Ministral 3 14B
4 bits, mesuré : 11,7 jetons/s, médiane 13,9 s par tâche — `BENCHMARK.md`) reste le banc d'essai local, jamais le serveur.

Dépôts GGUF officiels vérifiés le 30/11 (LU, API Hugging Face) : `mistralai/Ministral-3-{14,8,3}B-Instruct-2512-GGUF`
(Q4_K_M, Q5_K_M, Q8_0, BF16). Aucune conversion maison n'est nécessaire. Révisions et sha256 : `deploy/max-serveur/versions.env`.

## 2. Architecture sur le serveur

```
Internet ──443/TLS──▶ Caddy 2.11.9 (utilisateur caddy, seul processus exposé ; 80 = défi ACME + redirection)
                        │  routes admises : /v1/chat/completions, /sante, /metriques — tout le reste 404
                        ▼  127.0.0.1:8787
                   Passerelle Node 24 (utilisateur max) : jeton (temps constant), file, débit, bascule, journal sans contenu
                        │  127.0.0.1:8801 + clé interne (Authorization)
                        ▼
                   Moteur : llama-server (utilisateur max-moteur) ou vLLM (conteneur) — aucune sortie réseau
```

Les Edge Functions de la recette appellent `https://<domaine>/v1/chat/completions` avec `MAX_INFERENCE_TOKEN`
(contrat inchangé : `supabase/functions/_shared/inference/souverain.ts`, garde en liste blanche des hôtes).

## 3. Ce que le fondateur doit fournir

1. **Un serveur Ubuntu 24.04** avec adresse IP publique (voir § 6 pour le choix et les coûts) — création du compte et
   du serveur : **action du fondateur**.
2. **Un nom de domaine** : un sous-domaine dédié, ex. `max.clair-dossier.com`, avec un enregistrement A (et AAAA si
   IPv6) vers l'IP du serveur. Modifier la zone DNS du domaine de production = **décision du fondateur** (garde-fou).
3. **Une clé SSH** (`ssh-keygen -t ed25519`) : la clé PUBLIQUE est donnée à l'hébergeur à la création du serveur.
4. Facultatif : une adresse électronique pour Let's Encrypt (avis d'expiration).
5. Pour brancher la recette : `SUPABASE_ACCESS_TOKEN` du compte de recette ; pour la preuve de bout en bout, le jeton
   de session d'un **compte de test** de la recette (`RECETTE_JWT`) et un dossier de ce compte (`RECETTE_DOSSIER_ID`).

Pare-feu de l'hébergeur : ouvrir 80 et 443 en entrée (Oracle : liste de sécurité du VCN ; l'installateur ouvre aussi
les règles iptables propres aux images Oracle). Rien d'autre.

## 4. Étapes exactes

Depuis le poste d'administration, à la racine du dépôt (le Mac n'est qu'un client SSH) :

```bash
# 1. Simulation (aucune modification sur le serveur : plan choisi, téléchargements et fichiers prévus)
bash deploy/max-serveur/envoyer.sh ssh ubuntu@<IP> --domaine max.clair-dossier.com --email <adresse>

# 2. Installation (idempotente : la relancer ne refait que ce qui manque)
bash deploy/max-serveur/envoyer.sh ssh ubuntu@<IP> --domaine max.clair-dossier.com --email <adresse> --appliquer

# 3. Contrôles sur le serveur (ports, pare-feu, SSH, fail2ban, droits, TLS, 401, génération, journaux sans contenu,
#    redémarrage automatique après SIGKILL de chaque service)
ssh -t ubuntu@<IP> sudo bash max-paquet/verifier.sh --domaine max.clair-dossier.com --redemarrage

# 4. Contrôles depuis l'extérieur (ports internes fermés, TLS, 401, 404) — avec génération si le jeton est fourni
MAX_INFERENCE_TOKEN="$(ssh ubuntu@<IP> sudo cat /etc/max/jeton)" bash deploy/max-serveur/verifier.sh --distant max.clair-dossier.com

# 5. Brancher la RECETTE (simulation, puis --appliquer ; refuse les projets de production)
export SUPABASE_ACCESS_TOKEN=…            # compte du projet de recette
export MAX_INFERENCE_URL=https://max.clair-dossier.com
export MAX_INFERENCE_TOKEN="$(ssh ubuntu@<IP> sudo cat /etc/max/jeton)"
export RECETTE_JWT=… RECETTE_DOSSIER_ID=…  # compte et dossier de TEST
node scripts/max-souverain/brancher-recette.mjs
node scripts/max-souverain/brancher-recette.mjs --appliquer
```

Alternative « serveur à créer » : `envoyer.sh cloud-init … > user-data.yaml`. Le paquet compressé fait **≈ 41 Kio**
(mesuré le 30/11) : au-delà des 32 Kio acceptés par Oracle Cloud et Hetzner, le script refuse ; chez eux, créer le
serveur avec la seule clé SSH puis lancer l'étape 2 (même résultat).

Démonstration privée « Mac éteint » : après l'étape 5, éteindre le Mac, puis depuis un téléphone (réseau mobile)
poser une question à Max dans la recette ; `verifier.sh --distant` depuis n'importe quelle machine donne la preuve
technique (`/sante`, génération, modèle réel dans `x-max-model`).

## 5. Mesures à faire après installation (aucune n'existe encore)

1. **Débit et latence** : `verifier.sh` affiche une génération de test (durée, jetons lus/produits) ; banc métier
   complet sur le serveur, même corpus que le Mac :
   `MAX_INFERENCE_TOKEN=… node scripts/max-souverain/banc/banc.mjs --url https://<domaine> --efforts max-normal`
   (le banc réécrit `docs/max/BENCHMARK.md` : le lancer sur une branche et garder la ligne du Mac).
2. **Mémoire** : `systemctl status max-moteur` (mémoire du service) ; GPU : `nvidia-smi`.
3. **Temps de reprise** : `verifier.sh --redemarrage` (SIGKILL de Caddy, passerelle, moteur → service rendu).
4. **Disponibilité** : `/sante` sondé toutes les minutes par un outil externe gratuit — à choisir par le fondateur.
5. **Coût réel** : facture de l'hébergeur rapportée au nombre de générations (`/metriques` : `reussies`, jetons).

## 6. Infrastructure et coût (aucun engagement pris)

| Option | Plan | Coût mensuel | Localisation / juridiction | Statut |
|---|---|---|---|---|
| Oracle Cloud « Always Free », Ampere A1 | B (8B) ou C (3B) | **0 €** | région choisie à la création (UE possible) ; **Oracle Corporation, société américaine** | LU : 1 500 OCPU-heures et 9 000 Go-heures/mois ≈ **2 OCPU, 12 Go** ; instance « inactive » récupérable si sur 7 jours CPU p95, réseau ET mémoire < 20 % |
| Serveur CPU ARM dans l'UE (Hetzner CAX, Scaleway, OVHcloud) | B | ordre de grandeur 10 à 40 € | UE (sociétés allemande / françaises) | À CONFIRMER sur les grilles (pages non lisibles sans navigateur le 30/11) |
| GPU dédié mensuel dans l'UE (ex. Hetzner GEX44, RTX 4000 Ada 20 Go) | A (8B FP8 vLLM ou 14B Q4 CUDA) | ordre de grandeur 200 € + frais d'installation | UE | À CONFIRMER |
| GPU à l'heure dans l'UE (Scaleway L4 24 Go, OVHcloud L4/L40S) | A (14B FP8) | ≈ 1,5 €/h retenu dans `INFRA_ET_COUTS.md` ⇒ ≈ 1 095 € en continu, ≈ 330 € aux heures ouvrées | UE | À CONFIRMER |

**Recommandation (sans dépense)** : démonstration privée sur **Oracle Always Free, plan B**, avec des **données
fictives uniquement** — coût 0 €, Mac éteint, moteur indépendant. Le modèle reste chargé en mémoire (`--mlock`,
≈ 46 % des 12 Go) : le critère mémoire de récupération des instances inactives n'est pas rempli (HYPOTHÈSE à surveiller).
Avant toute donnée réelle de client : Oracle est un **sous-traitant hors UE** (droit américain) — mise à jour de
l'AIPD (`docs/ia/AIPD.md`) et décision écrite, ou passage chez un hébergeur de l'UE (même paquet, même commande).
Pour 100 clients et plus : plan A sur GPU dans l'UE ; seuils de rentabilité dans `INFRA_ET_COUTS.md` § 5.

**Limite à connaître (HYPOTHÈSE à mesurer)** : sur 2 cœurs ARM, un 8B génère de l'ordre de 3 à 6 jetons/s et lit le
contexte à quelques dizaines de jetons/s. Une question avec 3 000 jetons de contexte peut dépasser le délai de 60 s de
la fonction assistant : le plan B convient aux tâches courtes et à la file asynchrone (`ai-worker`), le plan C (3B)
aux réponses interactives courtes, le plan A à l'usage interactif réel. ClairDossier vend du temps gagné : une
réponse lente mais juste, livrée en file pendant la nuit, en fait gagner ; une réponse interactive qui expire, non.

Capacité (HYPOTHÈSE, client type `INFRA_ET_COUTS.md` : 400 pages + 75 questions/mois ≈ 9,2 h de calcul sur le Mac) :
plan B sur 2 OCPU ≈ 2 à 3 fois plus lent que le Mac ⇒ **≈ 6 à 15 clients types** à 24 h/24 ; plan A (vLLM, lots)
≈ 750 clients types par carte à 50 % d'occupation. À remplacer par les mesures du § 5.

## 7. Sécurité

| Exigence | Mise en œuvre | Preuve |
|---|---|---|
| Aucun tunnel vers le Mac | aucun composant ne tourne sur le Mac ; `brancher-recette.mjs` refuse trycloudflare, ngrok, localtunnel, adresses locales/privées | test « adresses non souveraines refusées » |
| Aucun port d'inférence public | moteur et passerelle sur 127.0.0.1 ; ufw : entrées refusées sauf 22 (limité), 80, 443 | `verifier.sh` (écoutes, ports 8787/8801/8000/2019/11434 fermés) |
| Chiffrement | TLS Let's Encrypt automatique (Caddy), HSTS, redirection HTTP→HTTPS | `verifier.sh` (chaîne vérifiée, 308) |
| Authentification | jeton ≥ 48 caractères (passerelle, temps constant, 401 sans détail, 429 après 20 échecs/min) ; clé interne entre passerelle et moteur | `verifier.sh` (401 public, 401 moteur sans clé) |
| Limitation de débit | passerelle : 30 demandes/min par jeton, file de 16, corps ≤ 2 Mo (Caddy + passerelle) ; ufw `limit` sur SSH ; fail2ban | tests de la passerelle |
| SSH | clé seulement (mot de passe et clavier interactif coupés, `sshd -t` avant rechargement, refus d'installer sans clé autorisée) | `verifier.sh` |
| Mises à jour | unattended-upgrades quotidien, redémarrage à 04:30 si le noyau l'exige (services relancés par systemd) | `verifier.sh` |
| Moindre privilège | utilisateurs système sans shell (max, max-moteur, caddy) ; systemd : NoNewPrivileges, ProtectSystem=strict, ProtectHome, PrivateTmp, CapabilityBoundingSet vide (Caddy : CAP_NET_BIND_SERVICE seule), MemoryMax, filtre d'appels système, aucune sortie réseau pour moteur et passerelle | unités générées, tests |
| Chaîne d'approvisionnement | chaque binaire vérifié par sha256 avant extraction ; image vLLM par digest ; modèles par révision + sha256 ; aucune étiquette mobile | test « épinglages » |
| Secrets | `/etc/max/jeton` 0600 (max), clé interne 0600, jamais affichés ni passés en argument ; rotation `rotation-jeton.sh` ; sauvegardes chiffrées | `verifier.sh` (droits ; témoin et jeton absents des journaux) |
| Journaux sans contenu | passerelle : route, statut, durée, jetons, modèle — jamais le texte ; Caddy sans journal d'accès | `verifier.sh` (témoin absent après génération) |
| Isolation des clients | moteur sans état durable (rien n'est écrit sur disque) ; l'isolation des données reste celle de Supabase (RLS) ; un seul jeton de service par recette | — |

Limites assumées : (1) pas de limitation de débit dans Caddy (le module n'est pas dans la distribution officielle ;
une version recompilée ajouterait un binaire non publié par l'éditeur) ; (2) **liste blanche d'IP de Supabase non
praticable** : les fonctions Edge n'ont pas d'adresses de sortie fixes publiées (À CONFIRMER auprès de Supabase) —
l'option `--ip-autorisees` est prête si de telles adresses existent ; (3) pas de protection contre un déni de service
volumétrique au-delà de celle de l'hébergeur ; (4) llama.cpp publie des étiquettes non signées : la garantie est
l'empreinte des binaires officiels ; (5) le conteneur vLLM s'exécute en root dans le conteneur (capacités retirées,
`no-new-privileges`, système de fichiers en lecture seule) et la clé du dépôt NVIDIA est récupérée en HTTPS sans
empreinte épinglée — à vérifier à la première installation GPU ; (6) le cache de préfixe de llama-server garde en
mémoire vive la dernière requête (aucune API ne la rend lisible) ; (7) options vLLM et llama-server non exécutées ici
(aucun serveur) : `verifier.sh` les valide à la première installation.

## 8. Exploitation

- **Rotation du jeton** (90 jours, ou immédiatement en cas de doute) : `sudo bash max-paquet/rotation-jeton.sh --appliquer`
  puis, aussitôt, `brancher-recette.mjs --appliquer` (entre les deux, la recette se replie sur les règles).
- **Sauvegarde** (configuration et secrets, pas les modèles) :
  `sudo MAX_SAUVEGARDE_PHRASE='…' bash max-paquet/sauvegarde.sh sauvegarder`, copier l'archive chiffrée hors du serveur.
  Restauration sur un serveur neuf : `installer.sh --appliquer`, puis `sauvegarde.sh restaurer <archive> --appliquer`.
- **Mise à jour d'un composant** : nouvelles empreintes dans `versions.env` (mêmes sources officielles), puis étape 2.
- **Retour arrière** : `MAX_PROVIDER=regles` sur la recette (aucune API propriétaire réactivée) ;
  `sudo bash max-paquet/desinstaller.sh --appliquer` sur le serveur (secrets déplacés, non effacés).
