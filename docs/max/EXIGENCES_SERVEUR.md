# Exigences du serveur de Max (Ministral 3 14B) — 30/11/2026

Aucun secret dans ce document : noms de variables seulement, jamais de valeurs.
Sources : fiches officielles Hugging Face de Mistral AI (tailles lues par l'API du Hub le 30/11/2026),
`config.json` du modèle, mesures réelles sur le MacBook (voir § 3). Ce qui est calculé est marqué CALCUL.

## 1. Besoins réels de Ministral 3 14B Instruct (2512, licence Apache 2.0)

Architecture (config.json) : 40 couches, 8 têtes clé/valeur, dimension de tête 128, contexte maximal 262 144
jetons ; 13,5 Md de paramètres de langage + encodeur visuel 0,4 Md.

### Poids (taille des fichiers officiels)

| Version | Dépôt officiel | Taille des poids | Remarque |
|---|---|---|---|
| Complète BF16 (GGUF) | mistralai/Ministral-3-14B-Instruct-2512-GGUF | 27,02 Go (+ 0,88 Go vision) | référence pleine précision |
| FP8 (publication officielle) | mistralai/Ministral-3-14B-Instruct-2512 (-FP8) | 15,73 Go | format natif publié par Mistral AI (vLLM, GPU FP8) |
| Q8_0 (GGUF) | idem GGUF | 14,36 Go | quasi sans perte |
| **Q5_K_M (GGUF)** | idem GGUF | **9,62 Go** | |
| **Q4_K_M (GGUF)** | idem GGUF | **8,24 Go** | équivalent de la version mesurée sur le Mac |
| MLX 4 bits (Mac) | mlx-community/Ministral-3-14B-Instruct-2512-4bit | 8,46 Go | conversion communautaire, mesurée (§ 3) |

### Cache clé/valeur (CALCUL : 2 × 40 couches × 8 têtes × 128 × 2 octets = 160 Kio par jeton, en 16 bits)

| Contexte | 8 k | 16 k | 32 k | 128 k |
|---|---|---|---|---|
| Mémoire du cache, par requête simultanée | 1,3 Go | 2,7 Go | 5,4 Go | 21,5 Go |

### Mémoire totale nécessaire (poids + cache + système), par requête simultanée

| Version | Contexte 16 k | Contexte 32 k |
|---|---|---|
| BF16 | ≈ 32 Go | ≈ 35 Go |
| FP8 | ≈ 20 Go | ≈ 23 Go |
| Q5_K_M | ≈ 14 Go | ≈ 17 Go |
| Q4_K_M | ≈ 13 Go | ≈ 16 Go |

(Système d'exploitation et passerelle : ≈ 1,5 à 2 Go en plus ; chaque requête simultanée ajoute son cache.)

### Taille minimale de serveur viable pour le 14B

| Type | Minimum viable | Confortable | Performance attendue |
|---|---|---|---|
| **GPU** (recommandé) | 16 Go de mémoire vidéo (Q4/Q5, contexte 16 k, 1 à 2 requêtes) | 24 Go (FP8 natif, contexte 32 k, plusieurs requêtes) — ex. Hetzner GEX45 24 Go | ESTIMATION : plusieurs dizaines de jetons/s par requête |
| **CPU seul** | 16 Go de RAM, 4 cœurs modernes (Q4_K_M, contexte ≤ 8 k, 1 requête) | 32 Go de RAM, 8 cœurs ou plus | ESTIMATION : 1 à 4 jetons/s → plusieurs minutes par analyse |
| Stockage | 20 Go libres pour un modèle Q4/Q5 ; 40 Go pour FP8 ; 60 Go si BF16 | SSD/NVMe | — |

**Oracle Always Free (Ampere A1, 2 OCPU, 12 Go)** : insuffisant pour le 14B (Q4_K_M = 8,24 Go de poids + cache +
système > 12 Go avec une marge sûre) ; le paquet `deploy/max-serveur/` y installe donc **Ministral 3 8B Q4_K_M**
(plan B CPU) ou **3B** (plan C), jamais le 14B.

## 2. Variables pour joindre Max et contrat de l'endpoint HTTPS

### Qui appelle Max

Max n'est **pas** appelé par le site (Vercel ni GitHub Pages) : il est appelé côté serveur par les fonctions Edge
Supabase (`assistant`, `ai-worker`, `max-index`). Le jeton n'est donc jamais dans le navigateur.

**Secrets des fonctions Edge Supabase** (noms exacts) :

| Nom | Rôle |
|---|---|
| `MAX_PROVIDER` | `souverain` (serveur Max), `regles` (moteur par règles, sans modèle) ou `anthropic` (comportement historique) |
| `MAX_INFERENCE_URL` | adresse HTTPS de base du serveur Max, sans `/v1` |
| `MAX_INFERENCE_TOKEN` | jeton porteur du serveur Max |
| `MAX_INFERENCE_URL_B` | second serveur (secours), facultatif |
| `MAX_INFERENCE_TOKEN_B` | jeton du second serveur, facultatif |
| `MAX_INFERENCE_TIMEOUT_MS` | délai maximal d'une requête d'analyse, facultatif |
| `MAX_INFERENCE_TIMEOUT_ASSISTANT_MS` | délai maximal d'une réponse de l'assistant, facultatif |
| `MAX_EMBEDDINGS`, `MAX_EMBEDDINGS_URL`, `MAX_EMBEDDINGS_TOKEN`, `MAX_EMBEDDINGS_MODEL` | recherche vectorielle (facultatif ; par défaut calcul local dans l'Edge Runtime) |

**Variables de build du site** (Vercel pour la recette, GitHub Pages pour la production) — elles ne contiennent
aucun accès à Max : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (clé publique protégée par RLS),
`VITE_INTELLIGENCE`, `VITE_AI_ENGINE`, `VITE_ESSAI`, `VITE_RECETTE`, `VITE_NOINDEX`.

### Contrat de l'endpoint (passerelle `scripts/max-souverain/passerelle.mjs`, derrière Caddy en HTTPS)

| Route | Authentification | Rôle |
|---|---|---|
| `POST /v1/chat/completions` | `Authorization: Bearer <MAX_INFERENCE_TOKEN>` | génération (format OpenAI) |
| `GET /sante` | aucune | `{ok, modeles:[{id, effort, charge}], file:{en_cours, en_attente}, version}` |
| `POST /v1/ocr` | `Authorization: Bearer <MAX_INFERENCE_TOKEN>` | lecture des caractères d'un scan ou d'une photo → `{pages:[texte]}` (Tesseract + pdftoppm installés par `installer.sh` ; détail : docs/max/PASSERELLE.md) |
| `GET /metriques` | `Authorization: Bearer <MAX_INFERENCE_TOKEN>` | métriques agrégées, registre, état des amonts |
| toute autre route | — | 404 |

- Jeton comparé en temps constant ; erreur → `401` sans détail ; plus de 20 échecs/minute → `429`.
- En-tête `Host` contrôlé (`421` sinon) ; corps ≤ 2 Mo (`413`) ; file pleine → `429` avec `Retry-After`.

Requête (JSON) :

```json
{
  "model": "max-normal",
  "messages": [{ "role": "system", "content": "…" }, { "role": "user", "content": "…" }],
  "max_tokens": 1536,
  "temperature": 0,
  "stream": false,
  "response_format": { "type": "json_object" }
}
```

- `model` : identifiant logique `max-minimal` | `max-normal` | `max-ultra` | `max-extra` (la passerelle choisit le
  modèle réel) ; `max_tokens` plafonné à 512 / 1 536 / 3 072 / 6 144 selon l'effort.
- Paramètres acceptés : `model, messages, max_tokens | max_completion_tokens, temperature (0–2), top_p, stream,
  stream_options, response_format (text | json_object), stop (≤ 4), tools (≤ 64), tool_choice (auto | none), seed`
  — tout autre paramètre → `400`. Contenu texte uniquement (images refusées).

Réponse (format OpenAI) :

```json
{
  "id": "…", "object": "chat.completion", "model": "max-normal",
  "choices": [{ "index": 0, "message": { "role": "assistant", "content": "…" }, "finish_reason": "stop" }],
  "usage": { "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0 }
}
```

En-têtes : `x-max-model` (modèle réel), `x-max-plan` (`A`, `B` ou `C`). Avec `stream: true` : flux SSE
`data: {…}` au format OpenAI, terminé par `data: [DONE]`.

## 3. Dernier test sur le MacBook (30/11/2026)

Matériel : Apple M4, 10 cœurs, 16 Go de mémoire unifiée. Moteur : MLX (mlx-lm 0.32.2). Modèle :
Ministral 3 14B Instruct 4 bits (mlx-community).

| Mesure | Valeur | Niveau |
|---|---|---|
| Mémoire occupée par les poids | **7,60 Go** | MESURÉ (mx.get_active_memory) |
| Pic mémoire pendant une génération courte (prompt ≈ 80 jetons, 200 jetons générés) | **7,79 Go** | MESURÉ (mx.get_peak_memory) |
| Vitesse de génération | **11,4 jetons/s** (200 jetons en 17,5 s) ; 11,7 jetons/s en moyenne sur le banc | MESURÉ |
| Chargement du modèle | 3,4 s | MESURÉ |
| Banc métier, 62 cas synthétiques, effort normal | dates 99 %, montants 100 %, parties 100 %, JSON valide 100 %, bon outil 92 %, consignes cachées refusées 4/6 ; latence médiane 13,9 s, P95 22,7 s | MESURÉ (docs/max/BENCHMARK.md) |

Le Mac ne sert plus de serveur (décision du fondateur) : moteur local arrêté, aucun tunnel.

## 4. Accès nécessaires sur le serveur Oracle

| Élément | Valeur |
|---|---|
| Utilisateur SSH | `ubuntu` (utilisateur par défaut des images Canonical Ubuntu d'Oracle ; droits `sudo`) |
| Clé SSH | clé dédiée `clairdossier-max-oracle` (ed25519) ; seule la clé publique est sur le serveur, la clé privée reste sur le Mac |
| Port 22 (TCP) | SSH — ouvert par défaut par Oracle (idéalement restreint à l'adresse IP de l'administrateur) |
| Port 80 (TCP) | défi Let's Encrypt (obtention et renouvellement du certificat) — à ouvrir dans la Security List |
| Port 443 (TCP) | seule entrée de Max (HTTPS) — à ouvrir dans la Security List |
| Tout autre port | fermé (pare-feu Oracle + ufw/iptables posés par l'installateur) ; le moteur et la passerelle écoutent uniquement sur 127.0.0.1 |
| Information à transmettre | l'adresse IPv4 publique de l'instance |
| Nom d'hôte | `<ip-avec-tirets>.sslip.io` (aucune modification du DNS de production) |
