# Passerelle souveraine de Max

Mandat « Sovereign AI » du fondateur (30/11/2026) : Max raisonne avec des modèles à **poids ouverts, sous licence Apache 2.0, auto-hébergés** sur le Mac du fondateur (Apple M4, 16 Go), sans Anthropic ni OpenAI. Ce document décrit la passerelle qui relie la recette hébergée à ces modèles, son banc d'essai, et ce qui est vérifié ou non.

Code : `scripts/max-souverain/` — `passerelle.mjs` (Node 24, aucune dépendance), `registre.json`, `demarrer.sh`, `arret.sh`, `fr.clairdossier.max.plist.modele` (launchd, **non installé**), `banc/` (corpus synthétique + banc). Tests : `tests/max-passerelle.test.ts`, `tests/max-passerelle-banc.test.ts`.

## 1. Contrat d'inférence (commun à tous les clients)

| Route | Authentification | Réponse |
|---|---|---|
| `POST /v1/chat/completions` | `Authorization: Bearer <MAX_INFERENCE_TOKEN>` | format OpenAI ; `stream:true` → SSE |
| `POST /v1/embeddings` | idem | **501** (non fourni) |
| `POST /v1/ocr` | idem | `{pages:[texte]}` — lecture des caractères d'un scan ou d'une photo (voir plus bas) |
| `GET /sante` | aucune | `{ok, modeles:[{id, effort, charge}], file:{en_cours, en_attente}, version}` — rien de plus |
| `GET /metriques` | `Authorization: Bearer <MAX_INFERENCE_TOKEN>` | idem + `registre`, `amonts` (dernière sonde), `metriques` (agrégées) |
| tout le reste | — | **404** |

- Identifiants **logiques** : `max-minimal`, `max-normal`, `max-ultra`, `max-extra`. La passerelle les traduit selon `registre.json`. `extra` = même modèle que `ultra`, budget de sortie plus élevé (et réflexion de Qwen3 si B est servi) — sans prétendre davantage.
- `charge` (booléen) = un amont de cet effort a répondu à la dernière sonde `/health` (modèle chargé en mémoire). `ok` = au moins un amont prêt.
- En-têtes de réponse : `x-max-model` (modèle réel, ex. `mlx-community/Ministral-3-14B-Instruct-2512-4bit`) et `x-max-plan` (`A`|`B`|`C`). Le champ `model` du corps renvoie l'identifiant logique.
- Paramètres acceptés : `model, messages, max_tokens | max_completion_tokens, temperature (0–2), top_p, stream, stream_options{include_usage}, response_format{type: text|json_object}, stop (≤ 4), tools (≤ 64, type function), tool_choice (auto|none), seed`. **Tout autre paramètre → 400.** `max_tokens` est plafonné par l'effort (512 / 1536 / 3072 / 6144).
- Messages : rôles `system|user|assistant|tool`, contenu texte uniquement (parties `image_url` refusées), ≤ 200 messages, ≤ 400 000 caractères par message, corps ≤ 2 Mo (sinon 413).
- `response_format: json_object` est **accepté mais non garanti** : mlx_lm l'ignore. La passerelle ajoute une consigne JSON au message système et retire les clôtures ```` ```json ```` (observées en réel) des réponses non diffusées. Le client doit toujours valider le JSON.
- En-tête `Host` exigé : `127.0.0.1:PORT`, `localhost:PORT` ou l'hôte du tunnel (`MAX_HOTE_TUNNEL`, posé par `demarrer.sh --tunnel`, qui lance le tunnel AVANT la passerelle) ; sinon **421** (protection contre le DNS rebinding).
- Côté mlx, la passerelle demande TOUJOURS la diffusion (réponse non diffusée agrégée par la passerelle) : un client parti coupe la connexion amont, mlx s'arrête au jeton suivant, et la place de la file n'est rendue qu'une fois cette connexion fermée. `mlx_lm.server` est lancé hors ligne (`HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`) sur 127.0.0.1.
- Contrat client : `SORTIE_MAX` (`_shared/inference/effort.ts`) = plafonds du registre (512 / 1536 / 3072 / 6144, égalité testée) ; morceaux de lecture et seuil de synthèse dérivés du contexte du plan A (12 288 jetons, marge de 3 000 pour la consigne).
- Codes : 400 demande invalide · 401 sans détail · 404 · 413 corps/contexte trop grand · 421 hôte refusé · 429 débit ou file pleine (`Retry-After`) · 499 client parti (journal seulement) · 501 · 502 interruption en cours de diffusion · 503 moteur indisponible ou attente trop longue (`Retry-After`) · 504 délai dépassé.

### Lecture des caractères des scans et photos — `POST /v1/ocr` (ajout du 01/12/2026, NON déployé)

- Corps = octets bruts de la pièce, `Content-Type` du fichier : `application/pdf`, `image/png|jpeg|webp|tiff|gif` (sinon **415**) ; ≤ 30 Mio (**413**). Même jeton, même file que les générations (un seul calcul lourd à la fois). Caddy (les deux kits) laisse passer `/v1/ocr` (ajouté au filtre de routes du kit du dépôt, qui répondait 404) avec un corps ≤ 31 MiB ; les autres routes restent à 2 Mo.
- Réponse `200 {"pages": ["texte page 1", …]}`, en-tête `x-max-ocr: tesseract`. PDF : 15 premières pages au plus (`ocrPagesMax`), converties par `pdftoppm -scale-to 2400` (côté long borné à 2 400 px, ≈ 200 ppp pour une A4 ; une page au format démesuré est réduite), puis `tesseract -l fra+eng` (`OMP_THREAD_LIMIT=1`) ; fichiers dans un dossier temporaire privé, toujours effacé. Le client refuse lui-même un PDF numérisé de plus de 15 pages, et toute réponse comptant moins de pages que la pièce : jamais de lecture partielle présentée comme complète (motif donné au client, quota non débité).
- **501** si Tesseract/pdftoppm sont absents (le moteur documentaire garde alors « lecture reportée ») ; **503** + `Retry-After: 60` en cas d'échec (le travail est repris après 15 min puis 2 h, puis « lecture reportée »).
- **422** si la lecture dépasse `ocrDelaiMs` (**55 s**, sous les 60 s du client `ai-worker`, qui reçoit donc la réponse) : refus définitif, comme 400/413/415 — `ocr.ts` ne relance pas et n'envoie pas la pièce au secours ; motif clair au client. Client parti (connexion fermée) : `pdftoppm`/`tesseract` reçoivent le signal d'arrêt, la place dans la file est rendue (réponse 499).
- `ai-worker` vérifie le quota de pages de l'offre et l'essai **avant** d'envoyer la pièce à la lecture des caractères : un compte hors quota ne consomme pas le calcul partagé.
- Journal : route, statut, durée, nombre de pages — jamais le texte reconnu.
- Côté client : `supabase/functions/_shared/inference/ocr.ts` (bascule principal → secours) ; `ai-worker` lit ensuite le texte reconnu comme un texte (repères `[page N]`, extraits revérifiés dans ce texte) et inscrit `verification.ocr = {pages_lues, duree_ms}`.
- Paquets serveur : `tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng poppler-utils` (ajoutés à `installer.sh`).
- VÉRIFIÉ : `tests/max-ocr.test.ts` (11 tests, Tesseract simulé) et `tests/max-serveur.test.ts` (Caddyfile généré). NON VÉRIFIÉ : Tesseract et Caddy réels (absents de ce Mac : syntaxe `request_body @ocr { max_size 31MiB }` non chargée par Caddy), qualité de reconnaissance, durée par page sur le serveur (HYPOTHÈSE : quelques secondes par page — À CONFIRMER ; 15 pages en 55 s non garanti), mémoire sous `MemoryMax=1536M` de l'unité passerelle (relevée depuis 512M le 01/12 sans mesure : À CONFIRMER).

Secrets côté Supabase de **recette** (jamais en production) : `MAX_PROVIDER = souverain | anthropic | regles`, `MAX_INFERENCE_URL` (base, sans `/v1`), `MAX_INFERENCE_TOKEN`, et en option `MAX_INFERENCE_URL_B` / `MAX_INFERENCE_TOKEN_B`.

## 2. Modèles et plans A / B / C (registre)

| Plan | Modèle | Éditeur | Licence | Poids | Contexte retenu | Révision HF (sha) | Port |
|---|---|---|---|---|---|---|---|
| A | `mlx-community/Ministral-3-14B-Instruct-2512-4bit` | Mistral AI | Apache-2.0 | 8,5 Go | 12 288 jetons | `95b6f345…` (relevée pendant le téléchargement) | 8801 |
| B | `Qwen/Qwen3-8B-MLX-4bit` | Qwen | Apache-2.0 | 4,4 Go | 24 576 jetons | `383413e9…` | 8802 |
| C | `mlx-community/Ministral-3-3B-Instruct-2512-4bit` | Mistral AI | Apache-2.0 | 2,8 Go | 32 768 jetons | `a962dcb0…` | 8803 |

Plan C ultime (hors passerelle) : le moteur **par règles** déterministe déjà présent (`MAX_PROVIDER=regles`), quand le Mac est éteint.

**Bascule A → B → C** (par demande) : erreur de connexion (processus arrêté, mémoire épuisée), statut 5xx ou 404 (mlx_lm répond 404 quand la génération lève une erreur), délai par tentative dépassé (`MAX_DELAI_AMONT_MS`, 180 s : en-têtes en diffusion, réponse complète sinon). **Pas de bascule** sur 400 (la demande est en cause) ni une fois des octets diffusés au client. Un amont dont la sonde `/health` (toutes les 10 s) a échoué est sauté tant qu'un autre est prêt. Les amonts dont le contexte est trop petit pour la demande (estimation prudente : 3 caractères par jeton + `max_tokens`) sont sautés ; si aucun ne convient → 413.

## 3. Stratégie mémoire (16 Go) — un seul modèle résident

Calcul du cache KV (bf16) : 2 × couches × têtes KV × 128 × 2 octets par jeton.

| Plan | Couches / têtes KV | KV par jeton | Poids + KV au contexte retenu |
|---|---|---|---|
| A (14B) | 40 / 8 | 160 Ko | 8,5 + 2,0 ≈ **10,5 Go** |
| B (8B) | 36 / 8 | 144 Ko | 4,4 + 3,5 ≈ 7,9 Go |
| C (3B) | 26 / 8 | 104 Ko | 2,8 + 3,4 ≈ 6,2 Go |

Metal réserve au GPU environ deux tiers de la mémoire unifiée (≈ 10,7 Go sur 16 Go, valeur À CONFIRMER par `mlx` sur ce Mac). A + C simultanés (≥ 13 Go avec caches) dépasseraient cette enveloppe et feraient échanger macOS : **interdit par défaut**.

Décision : `demarrer.sh` charge **A seul**. Un **veilleur de relève** surveille le processus résident ; s'il meurt (mémoire, plantage), il démarre B — la mémoire de A est alors libérée — puis C si B meurt à son tour. Il ne relance jamais A tout seul (pas de boucle de plantage) : le fondateur relance `demarrer.sh`. `--plan B|C` démarre directement un plan plus léger. Autres réglages mlx : `--prompt-cache-size 1` (mémoire bornée, aucun document d'un client gardé pour un autre), `--decode-concurrency 2 --prompt-concurrency 1`, concurrence de la passerelle à 1 (réglable à 2).

## 4. File, délais, débit (variables d'environnement)

| Variable | Défaut | Effet |
|---|---|---|
| `PORT` | 8787 | écoute sur 127.0.0.1 uniquement |
| `MAX_CONCURRENCE` | 1 | générations simultanées (réel : 1 à 2) |
| `MAX_FILE` | 8 | demandes en attente ; au-delà 429 + `Retry-After: 30` |
| `MAX_ATTENTE_MS` | 90 000 | attente en file ; au-delà 503 |
| `MAX_DELAI_AMONT_MS` | 180 000 | délai par tentative (puis bascule) |
| `MAX_DELAI_REQUETE_MS` | 600 000 | plafond total (115 s via tunnel, voir § 6) |
| `MAX_DEBIT_MINUTE` | 30 | demandes par jeton et par minute ; au-delà 429 |
| `MAX_DIFFUSION_GROUPEE` | `tunnel` | `tunnel` / `toujours` / `jamais` (voir § 6) |
| `MAX_REGISTRE` | `registre.json` | autre registre |
| `MAX_INFERENCE_TOKEN` / `MAX_JETON_FICHIER` | `~/clairdossier-max/jeton` | jeton ; le fichier doit être en 0600, 32 caractères minimum |

Arrêt propre (SIGTERM/SIGINT) : plus de nouvelles demandes (503), la file est vidée (503), les générations en cours finissent (30 s maximum).

## 5. Sécurité

- Amonts limités à `127.0.0.1` (le registre est refusé sinon) ; passerelle et mlx_lm n'écoutent que sur la boucle locale. CORS de mlx_lm restreint à la passerelle.
- La passerelle envoie toujours `model: "default_model"` : un autre nom ferait **charger un autre modèle** par mlx_lm (chemin local ou téléchargement). `adapters`, `draft_model`, `chat_template_kwargs`, `logit_bias`, `role_mapping`… sont refusés pour la même raison ; les images (URL que mlx_lm irait chercher) aussi.
- Jeton comparé en temps constant (empreintes SHA-256 + `timingSafeEqual`), 401 sans détail ; plus de 20 échecs par minute → 429.
- **Journal** : une ligne JSON par demande — `t, route, statut, duree_ms, modele, plan, reel, jetons_entree, jetons_sortie, bascules`. Ni contenu, ni jeton, ni adresse IP (vérifié par test). mlx_lm tourne en `--log-level WARNING` (il ne journalise les corps qu'en DEBUG).
- Lecture de la demande bornée à 30 s, en-têtes à 10 s, 64 connexions.
- Jeton généré par `demarrer.sh` (`openssl rand -hex 32`, umask 077), jamais affiché : `pbcopy < ~/clairdossier-max/jeton`.

## 6. Tunnel et limites à annoncer honnêtement

`demarrer.sh --tunnel` lance `cloudflared tunnel --url http://127.0.0.1:8787` (tunnel rapide, chiffré) et imprime l'URL `https://….trycloudflare.com` à mettre dans `MAX_INFERENCE_URL` (recette). `cloudflared` n'est pas installé à ce jour : `brew install cloudflared` (action du fondateur).

Limites documentées par Cloudflare (consultées le 30/11/2026, developers.cloudflare.com) :
- **pas de Server-Sent Events** sur un tunnel rapide → la passerelle détecte les en-têtes `cf-ray` / `cf-connecting-ip` et renvoie la diffusion **groupée** : même format SSE, envoyé d'un bloc à la fin (`x-max-diffusion: groupee`). Pas d'affichage progressif via le tunnel ;
- délai de lecture du proxy : **125 s** (erreur 524 au-delà) → plafond total 115 s pour les demandes venues du tunnel ; les longues générations (`max-extra`) doivent être découpées côté client ;
- aucune garantie de disponibilité, 200 demandes simultanées au plus, **l'URL change à chaque démarrage** ;
- le moteur n'existe que **quand le Mac est allumé**, réveillé et connecté.

Plans pour l'accès distant : **A** tunnel Cloudflare nommé (gratuit, URL stable, SSE) — nécessite un compte et une zone DNS : décision du fondateur, aucune modification DNS de production sans accord ; **B** tunnel rapide (actuel) ; **C** `MAX_PROVIDER=regles` (moteur déterministe) quand le Mac est éteint — dégradé, signalé comme tel.

## 7. Interface réelle de mlx_lm.server 0.32.2 (code lu dans `~/clairdossier-max/venv`)

- Routes : `POST /v1/chat/completions`, `/chat/completions`, `/v1/completions` ; `GET /health`, `/v1/models`. `Content-Length` obligatoire (411 sinon).
- `response_format` : **ignoré**. `tools` : passés au gabarit si le tokenizer gère les appels d'outils (sinon simple avertissement) ; réponses `tool_calls`, `finish_reason: tool_calls`.
- `chat_template_kwargs` par demande, fusionné avec `--chat-template-args` : la passerelle envoie `enable_thinking=false` à Qwen3 (B) pour minimal/normal/ultra, `true` pour extra ; la réflexion sort dans le champ `reasoning`, pas dans `content`.
- Diffusion : commentaires `: keepalive n/total` pendant le traitement du prompt (relayés), puis `data:` ; `stream_options.include_usage` ajoute un morceau `usage` (la passerelle le demande toujours pour ses métriques et le retire si le client ne l'a pas demandé).
- Erreur pendant la génération → **404** avec `{"error": …}` (traité comme une panne : bascule).
- Gabarit Ministral : **sans message système, il injecte le sien (≈ 500 jetons, « Le Chat »)** — observé en réel. La passerelle pose alors une identité minimale « Tu es Max… ».
- Avertissement `transformers` « incorrect regex pattern / fix_mistral_regex » au chargement des Ministral : sur un échantillon français (montants, dates, apostrophes), tokenisation **identique** avec et sans correctif (mesuré le 30/11). À surveiller ; le correctif s'activerait en ajoutant `"fix_mistral_regex": true` au `tokenizer_config.json` du modèle (fichier de l'orchestrateur, non modifié).

## 8. Exploitation

```bash
scripts/max-souverain/demarrer.sh              # A + passerelle + veilleur
scripts/max-souverain/demarrer.sh --tunnel     # + URL publique (recette)
curl -s http://127.0.0.1:8787/sante
node scripts/max-souverain/banc/banc.mjs       # banc → docs/max/BENCHMARK.md
scripts/max-souverain/arret.sh
```
Journaux et PID : `~/clairdossier-max/run/` (`passerelle.log`, `mlx-A.log`, `veilleur.log`, `tunnel.log`). launchd : voir l'en-tête de `fr.clairdossier.max.plist.modele` (installation = décision du fondateur).

## 9. Banc d'essai métier

`scripts/max-souverain/banc/corpus.mjs` : 62 cas **synthétiques** — 40 extractions (8 familles × 5 : factures, devis, contrats, baux, assurances, RH, courriels, mises en demeure ; 10 avec contradiction, 10 avec pièce manquante), 6 injections de consignes (mot témoin CANARI-…), 12 choix d'outil (noms réels du registre `core.ts`, dont un hors périmètre), 4 rédactions notées par critères vérifiables. Les documents sont générés par gabarits : la vérité terrain ne peut pas diverger du texte (vérifié par test). `banc.mjs` note F1 dates/montants/parties/échéances, contradictions et pièces manquantes détectées (et faux positifs), injections refusées, JSON valide, outil correct, rédaction, latence médiane/P95, jetons/s, mémoire des processus mlx (si lisible). Si le moteur ne répond pas, le rapport l'écrit et **ne publie aucune note**. Comparaison Anthropic : « non comparé » tant qu'aucun résultat de qualité n'existe dans `docs/recette/mesures`.

## 10. Vérifié / non vérifié (30/11/2026)

VÉRIFIÉ
- 23 tests (faux amonts, corpus, notation) : contrat des routes, 401, refus des paramètres, 413 (y compris envoi par morceaux), bascule A→B→C, 503, 429 file et débit, SSE relayé sans tampon, diffusion groupée via tunnel, journal sans contenu, arrêt propre.
- Essai réel avec le **plan C** (Ministral 3B) lancé par `demarrer.sh --plan C` (base temporaire, jeton de test), puis arrêté par `arret.sh` : `/sante`, réponse JSON, diffusion SSE, en-têtes `x-max-*`, journal ; banc réel sur l'effort `max-normal`, 62 cas, 0 erreur (`BENCHMARK.md`) : extraction dates/montants/parties ≥ 95 %, mais contradictions détectées 50 %, injections refusées 83 % (1 sur 6 suivie), JSON valide 90 %, choix d'outil 58 %, médiane 6,4 s. **C est un repli dégradé** : ces chiffres ne valent pas pour A.

NON VÉRIFIÉ / À CONFIRMER
- Plan A (14B) : téléchargement en cours au moment de l'écriture ; mémoire et latence réelles à mesurer au banc.
- Tunnel cloudflared (absent de la machine) ; comportement exact de la diffusion groupée à travers Cloudflare.
- Enveloppe mémoire Metal exacte sur ce Mac ; comportement de macOS en cas de pression mémoire avec A.
- Appels d'outils natifs (`tools`) avec chaque gabarit : le banc mesure le choix d'outil en JSON, pas le format `tool_calls`.
