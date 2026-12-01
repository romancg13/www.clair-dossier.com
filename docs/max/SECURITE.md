# Sécurité du moteur souverain de Max

Établi le 30/11/2026. Ce document décrit un modèle de menace et des mesures **visées** ; il ne prétend à aucune
invulnérabilité. Statuts : **EN PLACE** (existe dans le code de `recette/max-souverain`, vérifiable) ·
**À FAIRE** (prévu, non réalisé) · **LU** (source officielle lue le 30/11) · **À CONFIRMER**.

Sources lues le 30/11/2026 :
- OWASP, *Top 10 for LLM Applications 2025* — https://genai.owasp.org/llm-top-10/ (LU).
- ANSSI, *Recommandations de sécurité pour un système d'IA générative*, 29 avril 2024 —
  https://messervices.cyber.gouv.fr/guides/recommandations-de-securite-pour-un-systeme-dia-generative (page
  de présentation LU ; l'ancienne adresse cyber.gouv.fr y redirige ; **le PDF n'a pas été lu** : le détail
  des recommandations reste À CONFIRMER). Thèmes annoncés : sécurisation de l'architecture, sécurité sur tout le
  cycle de vie (conception, entraînement, déploiement, production), prudence à l'intégration dans un SI existant ;
  hors champ : qualité des données, performance métier, éthique, protection des données personnelles.
- `mlx_lm/SERVER.md` (dépôt `ml-explore/mlx-lm`) : le serveur « n'est pas recommandé pour la production » car il
  n'implémente que des contrôles de sécurité basiques ; écoute par défaut `localhost:8080` (LU).
- Cloudflare, *Quick Tunnels* : pas de garantie de disponibilité, pas de SSE, réservé aux essais, nom d'hôte
  aléatoire (LU).

## 1. Architecture visée

```
Navigateur ── HTTPS ──▶ Supabase (recette) : fonction Edge `assistant` / `ai-worker`
                              │  contrôles existants : session, droits, quota, registre fermé d'outils
                              ▼
                        Passerelle d'inférence (sur le Mac, 127.0.0.1)
                        · jeton porteur long, comparé en temps constant
                        · liste blanche : /v1/chat/completions, /v1/models
                        · plafonds : taille de requête, max_tokens, contexte, 1–2 générations
                              ▲
             tunnel chiffré cloudflared (sortant depuis le Mac, aucun port entrant ouvert)
                              │
                        mlx_lm.server — écoute 127.0.0.1 uniquement, jamais 0.0.0.0
```

Principe Zero Trust : aucun élément n'est cru parce qu'il est « interne ». Le Mac ne fait confiance qu'aux
requêtes portant le secret de la passerelle ; Supabase ne fait confiance à la sortie du modèle qu'après
validation de schéma ; le navigateur ne parle **jamais** directement au Mac.

Sortie des fonctions Edge en mode souverain (`assistant`, `ai-worker`, `max-index`) : fetch global à **liste
blanche** (`hotesAutorises`, `_shared/inference/souverain.ts`) — `SUPABASE_URL`, `MAX_INFERENCE_URL(_B)`,
`MAX_EMBEDDINGS_URL`, `api.resend.com` si `RESEND_API_KEY` ; jamais un hôte d'API d'IA propriétaire. **Limite** :
seul `fetch` est gardé (pas `Deno.connect`, `node:http` d'un paquet npm, WebSocket ni le runtime `Supabase.ai`).

## 2. Modèle de menace

| Actif | Menace | Mesure |
|---|---|---|
| Pièces et dossiers des clients | fuite par le modèle, le tunnel, les journaux | données synthétiques seulement en recette (règle) ; aucun contenu de pièce dans les journaux de la passerelle (À FAIRE) ; TLS de bout en bout jusqu'à Cloudflare puis tunnel (voir § 5 et `CONFORMITE.md` : Cloudflare voit le clair) |
| Point d'inférence du Mac | utilisation par un tiers qui découvre l'adresse du tunnel (hôte public) | **jeton porteur obligatoire** à la passerelle (À FAIRE) ; refus sans jeton ; limite de débit ; journal des refus |
| Mac du fondateur | rebond depuis le serveur d'inférence vers le reste du poste | `mlx_lm.server` sur 127.0.0.1 ; passerelle sans accès disque hors du dossier des modèles ; compte utilisateur macOS dédié non administrateur (À FAIRE) ; FileVault activé (À CONFIRMER) |
| Budget et disponibilité | saturation (requêtes géantes, boucles d'outils) | plafonds en base existants (`ai_worker_limits`, budgets réservés, `ai_usage_ledger`) EN PLACE ; plafonds de jetons et de contexte côté passerelle À FAIRE |
| Intégrité des poids | poids altérés (dépôt communautaire, cache local) | empreintes SHA-256 consignées et vérifiées au démarrage (À FAIRE, § 6) |
| Décisions du client | réponse fausse présentée comme sûre | citations obligatoires, mention « généré par IA », brouillons jamais envoyés EN PLACE (`docs/ia/MAX.md`) |

## 3. OWASP Top 10 pour les applications LLM 2025 — réponse de ClairDossier

| Code | Risque | Réponse | État |
|---|---|---|---|
| LLM01:2025 | Injection d'instructions (directe ou par une pièce déposée) | registre **fermé** d'outils (`core.ts`) ; outils proposés = sous-ensemble de la compétence ; actes sensibles (envoi, suppression, paiement, signature, accès) refusés **avant** tout appel au modèle ; contenu des pièces traité comme donnée, jamais comme consigne ; un modèle local reste injectable : la protection est dans les droits, pas dans le modèle | EN PLACE (registre, refus) ; essais d'injection sur modèles locaux À FAIRE |
| LLM02:2025 | Divulgation d'informations sensibles | droits vérifiés côté serveur par compte et par dossier ; RLS ; mémoire `max_memoire` par compte ; pas d'entraînement sur les données ; aucun contenu de pièce dans les journaux | EN PLACE (droits, RLS) ; journaux de la passerelle À FAIRE |
| LLM03:2025 | Chaîne d'approvisionnement | versions épinglées (`mlx-lm` 0.32, `cloudflared`, révision Git de chaque dépôt de poids) ; empreintes ; licences vérifiées (`MODELES.md`) ; SBOM à produire ; les conversions `mlx-community` sont communautaires : préférer, à terme, une conversion maison depuis les poids officiels | À FAIRE |
| LLM04:2025 | Empoisonnement des données ou du modèle | aucun entraînement ni ajustement sur données clients ; base de connaissances versionnée dans le dépôt (`max-connaissances.ts`) et relue ; poids vérifiés par empreinte | EN PLACE (pas d'entraînement, base versionnée) ; empreintes À FAIRE |
| LLM05:2025 | Traitement inapproprié des sorties | sorties validées par schéma avant écriture ; rendu échappé (React) ; aucun HTML ni SQL produit par le modèle exécuté ; bloc `<think>` de Qwen3 retiré | EN PLACE (schémas, échappement) ; filtre `<think>` À FAIRE |
| LLM06:2025 | Autonomie excessive | aucun envoi, paiement, suppression ou signature par Max ; relances en brouillon ; validation humaine avant tout acte | EN PLACE |
| LLM07:2025 | Fuite des instructions système | les instructions ne contiennent aucun secret (clés, adresses du tunnel, identifiants) ; une fuite est sans conséquence de sécurité | EN PLACE (principe) ; revue À FAIRE |
| LLM08:2025 | Faiblesses des vecteurs et plongements | pas de base vectorielle aujourd'hui ; si un RAG est ajouté : index **par compte**, filtrage par droits avant recherche, pas d'index partagé entre clients | sans objet aujourd'hui |
| LLM09:2025 | Désinformation (réponses fausses) | citations des pièces, statut « à vérifier », mention « ne constitue pas un conseil juridique », refus des questions hors pièces ; les modèles locaux plus petits **augmentent** ce risque : jeu d'évaluation comparatif obligatoire avant bascule | EN PLACE (citations, mentions) ; évaluation À FAIRE |
| LLM10:2025 | Consommation non bornée | quotas par offre, budgets réservés, coupe-circuit, plafonds en base ; côté Mac : 1–2 générations, file d'attente, `max_tokens` borné, délai maximal, refus au-delà | EN PLACE (base) ; passerelle À FAIRE |

## 4. OWASP ASVS — exigences pertinentes (version 4.0.3 ou 5.0 : numéros À CONFIRMER)

- **Authentification de service à service** : la passerelle exige un secret long, aléatoire, stocké en
  variable d'environnement côté Supabase (secret des fonctions Edge) et, sur le Mac, dans le fichier
  `~/clairdossier-max/jeton` en 0600 (dossier en 0700) — **pas** dans le trousseau à ce jour (voir § 10) ;
  jamais dans le code ni dans une URL.
- **Contrôle d'accès côté serveur** : droits vérifiés par la fonction Edge, jamais par le navigateur ni le modèle.
- **Validation des entrées** : taille, type et schéma de chaque requête vers la passerelle et de chaque sortie
  du modèle.
- **Gestion des secrets et rotation** : rotation du jeton à chaque changement de tunnel ou incident.
- **Journalisation sans données sensibles** : horodatage, compte (identifiant interne), modèle, durée, jetons,
  code de résultat ; jamais le contenu.
- **Communications** : TLS jusqu'au bord Cloudflare, puis tunnel chiffré ; aucun port en clair exposé.

## 5. Ce qui n'est jamais exposé

- Aucun port d'inférence ouvert sur Internet ni sur le réseau local : `mlx_lm.server` et la passerelle
  écoutent sur 127.0.0.1 ; seul `cloudflared` sort vers Cloudflare.
- Aucune adresse de tunnel dans le code, le dépôt, une page ou un journal partagé.
- Le quick tunnel n'authentifie **personne** par lui-même : sans la passerelle à jeton, l'adresse publique
  donnerait accès au modèle à quiconque la découvre. **Interdit d'ouvrir le tunnel sans la passerelle.**

## 6. Chaîne logicielle

| Élément | Mesure | État |
|---|---|---|
| `mlx-lm` | version 0.32 épinglée dans un environnement Python dédié (`~/clairdossier-max/`), `pip` avec empreintes (`--require-hashes`) | À FAIRE |
| `cloudflared` | version notée, binaire officiel, signature vérifiée | À FAIRE |
| Poids | révision Git Hugging Face notée ; SHA-256 de chaque fichier dans `~/clairdossier-max/models/EMPREINTES.txt` ; vérification au démarrage, refus en cas d'écart | À FAIRE |
| SBOM | inventaire CycloneDX ou SPDX de l'environnement Python et du site (`npm`) à produire et dater | À FAIRE |
| Site | aucune dépendance npm nouvelle pour la souveraineté (règle du mandat) | règle |

## 7. Continuité — mode dégradé

Panne du moteur (Mac éteint, tunnel coupé, modèle planté) :

- **restent disponibles** : connexion, dépôt de pièces, téléchargements, rendus déjà publiés, tableaux,
  échéances calculées, relances déjà préparées — rien de cela ne dépend du modèle ;
- **les travaux d'analyse restent en file** (`ai-worker`) et reprennent au retour du moteur ; aucune
  facturation d'un travail non exécuté (registre `ai_usage_ledger` jamais recrédité, jamais débité à vide) ;
- **Max répond par les règles** (mode `regles` existant) avec un message honnête : « analyse approfondie
  momentanément indisponible » — jamais une réponse inventée ;
- repli de modèle A → B → C selon la disponibilité mémoire (`MODELES.md` § 4).

## 8. Interrupteur d'urgence

- **Côté base (EN PLACE)** : interrupteur général de l'analyse automatique (`ai_auto_gate`, migration
  `20261128120000`), coupe-circuit par compte (`ai_account_cutoff`), mode « pilote » à liste de comptes.
- **Côté Mac (À FAIRE)** : arrêt de `cloudflared` = coupure immédiate de tout accès extérieur ; arrêt de la
  passerelle = refus de toute requête ; procédure en une commande, écrite dans le dossier d'exploitation.
- **Côté secret (À FAIRE)** : retrait du secret d'adresse du moteur dans Supabase ⇒ les fonctions passent en
  mode `regles`.

## 9. Restes et limites assumés

- Le Mac est un poste personnel : sa sécurité physique et logicielle n'est pas celle d'un centre de données.
- Le quick tunnel est un outil d'essai, sans contrat de service : **à remplacer avant toute donnée réelle**.
- Aucun test d'intrusion n'a été réalisé. Les recommandations détaillées de l'ANSSI (PDF) restent à relire.

## 10. Contrôles du 2026-12-01 (secrets du kit, VITE_*, journaux)

VÉRIFIÉ (lecture du code et des fichiers, sans afficher de valeur) :

- `ENCHAINEMENT.sh` : `MAX_INFERENCE_TOKEN` n'est plus exporté ; il est passé en préfixe aux seuls
  `brancher-recette.mjs`, `test_rendus.sh` et `banc.mjs`, puis effacé après l'étape 8 (l'étape 9 relit le jeton
  sur le serveur). `compte-test-recette.mjs`, `installer.mjs`/`npx`, `ssh` et `curl` ne le reçoivent plus.
- `~/clairdossier-max/jeton` en 0600, dossier passé en 0700 ; 0 occurrence du jeton dans `run/*.log`,
  `provision/relance.*`, le reste du kit et le dépôt.
- Aucune variable `VITE_*` ne porte de secret Max/IA : seules des bascules (`VITE_AI_ENGINE`, `VITE_INTELLIGENCE`…),
  l'URL et la clé `anon` Supabase et la clé publique VAPID. `MAX_INFERENCE_TOKEN` n'est lu que par
  `supabase/functions/_shared/inference/souverain.ts` côté application (aucune lecture dans `src/`) et par les
  scripts d'exploitation.
- Fonctions Edge qui appellent Max (`assistant`, `ai-worker`, `max-index`) : journaux limités à des messages fixes et
  à « identifiant de travail : type : statut » ; les erreurs du moteur ne portent que le code HTTP, jamais le corps.

À FAIRE (non réalisé) :

- Trousseau : `passerelle.mjs` (Mac) et `banc.mjs` lisent `~/clairdossier-max/jeton` par défaut ; le passage au
  trousseau exige de leur fournir `MAX_INFERENCE_TOKEN="$(security find-generic-password -s clairdossier-max-jeton -w)"`
  au lancement avant de supprimer le fichier. Gain faible (fichier 0600 dans un dossier 0700 d'un compte unique).
- Clé API Oracle temporaire : `~/clairdossier-max/securite/revoquer-oracle.py`, lancé avec l'environnement Python
  de la boucle (`~/clairdossier-max/provision/.venv/bin/python …`) ; simulation par défaut ; `--appliquer` révoque la
  clé côté Oracle après inventaire, refusé tant que `relance.py` tourne (verrou `provision/relance.lock`, seulement
  lu). Non exécuté. Écart signalé : ce script avait d'abord été créé DANS `provision/` (01/12, 05:39) malgré la
  consigne de ne pas toucher ce répertoire ; il en a été retiré le même jour — `relance.py` ne le référence pas.
