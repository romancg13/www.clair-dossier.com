# Modèles de Max — fiches

Établi le 30/11/2026. Légende : **LU** = lu sur la page officielle pendant cette session (date 30/11/2026) ·
**HYPOTHÈSE** = estimation à mesurer sur le Mac · **À CONFIRMER** = non vérifié sur une source officielle.

Aucun modèle n'a été téléchargé ni exécuté pour ce document (téléchargement : orchestrateur, dans
`~/clairdossier-max/models/`).

## 0. Constats importants pour l'intégration

1. **Les deux conversions `mlx-community` de Ministral 3 ont été faites avec `mlx-vlm` 0.3.9** (outil des
   modèles vision-texte), pas avec `mlx-lm` (LU sur les deux pages). Ministral 3 est un modèle texte + image.
   Leur chargement par `mlx_lm.server` 0.32 (texte seul) est **À VÉRIFIER par un essai réel** avant de compter
   dessus. Si le chargement échoue : servir par `mlx_vlm` (serveur de `mlx-vlm`) ou convertir soi-même depuis
   les poids officiels `mistralai/…` avec `mlx_lm.convert` — la licence Apache 2.0 le permet (voir § 6).
   Tant que ce point n'est pas levé, **le plan A modèle n'est pas acquis** ; B (Qwen3-8B, publié en MLX par
   l'éditeur lui-même) devient le premier candidat réaliste.
2. **Qwen3 raisonne par défaut** (bloc `<think>…</think>` avant la réponse, LU). Pour la boucle d'outils et pour
   des réponses courtes, désactiver (`enable_thinking=False` dans le gabarit de conversation) ou retirer le bloc
   avant affichage ; ne **jamais** montrer ce bloc au client ni le stocker comme réponse.
3. **Fenêtre de contexte utile ≠ fenêtre annoncée** : 16 Go de mémoire unifiée partagés avec macOS limitent le
   cache de clés/valeurs. Plafonner le contexte côté passerelle (ordre de grandeur 16 000 à 32 000 jetons,
   HYPOTHÈSE à mesurer) et garder la synthèse par lots existante.
4. **`mlx_lm.server` ne documente pas de paramètre `tools`** (LU, `mlx_lm/SERVER.md`) : les appels d'outils
   passent par le gabarit de conversation du modèle et un analyseur côté passerelle. Format natif à vérifier par
   essai pour chaque modèle (Mistral : appel de fonction natif et sortie JSON, LU ; Qwen3 : appel d'outils
   annoncé, LU).

## 1. Plan A — Ministral 3 14B Instruct 2512 (4 bits, MLX)

| Champ | Valeur | Statut |
|---|---|---|
| Éditeur des poids | Mistral AI (organisation `mistralai`) | LU |
| Dépôt utilisé | `mlx-community/Ministral-3-14B-Instruct-2512-4bit` — **conversion communautaire** (organisation MLX Community) depuis `mistralai/Ministral-3-14B-Instruct-2512` ; modèle de base `mistralai/Ministral-3-14B-Base-2512` ; outil : `mlx-vlm` 0.3.9 | LU |
| Licence | Apache 2.0 (carte du modèle officiel : « licensed under the Apache 2.0 License » ; conversion : apache-2.0) | LU |
| Liens officiels | https://huggingface.co/mistralai/Ministral-3-14B-Instruct-2512 · https://huggingface.co/mlx-community/Ministral-3-14B-Instruct-2512-4bit | LU |
| Taille | 14 milliards de paramètres (13,5 Md langage + 0,4 Md encodeur d'images) ; fichiers 4 bits : 8,42 Go | LU |
| Mémoire | ≈ 8,4 Go de poids + cache KV + macOS : tient sur 16 Go **seul**, sans autre gros modèle chargé | HYPOTHÈSE |
| Contexte | 256 000 jetons annoncés ; utilisable sur le Mac : bien moins (voir § 0.3) | LU / HYPOTHÈSE |
| Langues | 11 dont français, anglais, espagnol, allemand, italien, portugais, néerlandais, arabe… | LU |
| Capacités | texte + image ; appel de fonction natif, sortie JSON ; éditeur : température < 0,1 recommandée en production, petit nombre d'outils | LU |
| Usages ClairDossier | Max (compétences « courant » et « avancé »), extraction de pièces, synthèse par lots, rédaction de brouillons | — |
| Limites | débit ≈ 10 à 14 jetons/s en génération sur M4 (borne : bande passante mémoire ÷ taille des poids) ; une génération à la fois en pratique ; qualité juridique française non mesurée | HYPOTHÈSE |
| Provenance à prouver | empreintes SHA-256 des fichiers téléchargés consignées (voir `SECURITE.md` § 6) ; révision Git du dépôt Hugging Face épinglée | À FAIRE |

## 2. Plan B — Qwen3 8B (MLX 4 bits)

| Champ | Valeur | Statut |
|---|---|---|
| Éditeur | Qwen (équipe Qwen), **publié en MLX par l'éditeur lui-même** (`Qwen/Qwen3-8B-MLX-4bit`) | LU |
| Licence | Apache 2.0 | LU |
| Lien officiel | https://huggingface.co/Qwen/Qwen3-8B-MLX-4bit | LU |
| Taille | 8,2 Md de paramètres (6,95 Md hors plongements) ; ≈ 4,4 Go en 4 bits (mandat) | LU / mandat |
| Exigences | `mlx_lm` ≥ 0.25.2, `transformers` ≥ 4.52.4 (sinon `KeyError: 'qwen3'`) — compatible avec `mlx-lm` 0.32 | LU |
| Contexte | 32 768 jetons natifs ; 131 072 avec YaRN (réglage `rope_scaling`, peut dégrader les textes courts : ne pas activer par défaut) | LU |
| Modes | raisonnement activé par défaut ; `enable_thinking=False` le coupe ; `/think` et `/no_think` par tour | LU |
| Échantillonnage recommandé | avec raisonnement : T 0,6, TopP 0,95, TopK 20 (pas de décodage glouton) ; sans : T 0,7, TopP 0,8, TopK 20 | LU |
| Langues | plus de 100 langues et dialectes | LU |
| Usages | repli de Max si A indisponible ou trop lent ; classement et extraction rapides ; peut cohabiter avec C en mémoire | — |
| Limites | contexte natif court pour les gros dossiers (synthèse par lots obligatoire) ; texte seul (pas d'image) ; débit ≈ 20 à 25 jetons/s sur M4 | HYPOTHÈSE |

## 3. Plan C — Ministral 3 3B Instruct 2512 (4 bits, MLX) + moteur par règles

| Champ | Valeur | Statut |
|---|---|---|
| Éditeur des poids | Mistral AI | LU (dépôt source `mistralai/Ministral-3-3B-Instruct-2512`) |
| Dépôt utilisé | `mlx-community/Ministral-3-3B-Instruct-2512-4bit` — **conversion communautaire** ; base `mistralai/Ministral-3-3B-Base-2512` ; outil `mlx-vlm` 0.3.9 | LU |
| Licence | apache-2.0 | LU |
| Lien | https://huggingface.co/mlx-community/Ministral-3-3B-Instruct-2512-4bit | LU |
| Taille | ≈ 4 Md de paramètres (affichage safetensors) ; fichiers 2,75 Go | LU |
| Contexte | non indiqué sur la page de conversion | À CONFIRMER |
| Usages | classement de la demande, reformulation, réponses simples ; **jamais** seul sur une question juridique ou contractuelle (l'orchestrateur relève déjà ces compétences au niveau « courant ») | — |
| Moteur par règles | mode `regles` existant de l'assistant (`assistant-model.ts` : « Réponse établie par les règles automatiques. ») — fonctionne sans aucun modèle | VÉRIFIÉ dans le code |

## 4. Répartition par niveau (proposition, à valider par mesure)

| Niveau de l'orchestrateur | Modèle | Repli |
|---|---|---|
| `simple` | C (3B) | règles |
| `courant` | A (14B) | B (8B) → règles |
| `avance` | A (14B), effort élevé, température basse | B → message honnête « réponse limitée, Mac indisponible » |

Un seul gros modèle chargé à la fois (16 Go). Cohabitation possible B + C (≈ 7,2 Go) ; A + C (≈ 11,2 Go) à
mesurer avant de l'autoriser.

## 5. Modèles non retenus

| Modèle | Raison | Statut |
|---|---|---|
| Mistral Small 4 (119 Md, mixture d'experts) | même en 4 bits, les poids (≈ 60 Go et plus) dépassent de loin les 16 Go du Mac : tous les experts doivent résider en mémoire même si peu sont actifs par jeton | HYPOTHÈSE de calcul ; licence non relue (À CONFIRMER) |
| Qwen3.8 27B | ≈ 15 à 16 Go en 4 bits : ne laisse aucune marge pour macOS et le cache KV sur 16 Go | HYPOTHÈSE de calcul ; licence non relue (À CONFIRMER) |
| GPT-OSS-120B | ≈ 60 Go et plus de poids : impossible sur 16 Go ; reconsidérable seulement sur un GPU loué (plan B d'infrastructure) | HYPOTHÈSE ; licence non relue (À CONFIRMER) |
| Modèles sous licence non commerciale ou « communautaire » restrictive | contraires au mandat (licence compatible exigée) | règle du mandat |

## 6. Licence Apache 2.0 — ce qu'elle impose ici

Résumé pratique (texte de référence : https://www.apache.org/licenses/LICENSE-2.0 — non relu pendant cette
session, **À CONFIRMER** avant diffusion de poids) :

- Usage commercial, modification et conversion autorisés.
- En cas de **redistribution** des poids (ou d'une conversion) : joindre la licence, conserver les avis
  (`NOTICE` s'il existe), signaler les fichiers modifiés.
- ClairDossier **ne redistribue pas** les poids : il les exécute côté serveur. Obligation minimale retenue :
  conserver dans `~/clairdossier-max/models/<modèle>/` la licence et la carte du modèle d'origine, et citer
  modèle, éditeur et licence dans la page « Transparence » / `CONFORMITE.md`.
- La licence ne donne aucune garantie : la qualité, la sécurité et l'exactitude restent la responsabilité de
  ClairDossier (voir `SECURITE.md`, LLM09).
