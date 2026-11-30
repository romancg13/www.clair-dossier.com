# Mandat « Sovereign AI » — Max indépendant des fournisseurs d'IA propriétaires

Mandat du fondateur du 30/11/2026, résumé fidèlement par sections. Branche de travail `recette/max-souverain`
(départ `2c0cf44`). Ce document décrit une **intention et des règles** ; l'état réel de chaque chantier est tenu
dans `EXECUTION.md` (registre A/B/C), jamais ici.

Documents liés : `EXECUTION.md` · `MODELES.md` · `INFRA_ET_COUTS.md` · `SECURITE.md` · `CONFORMITE.md` ·
`docs/ia/MAX.md` (Max tel qu'il existe au 29/11, raisonnement par l'API Anthropic) · `docs/ia/AIPD.md`.

## 1. Point de départ (constaté dans le dépôt au 30/11)

- Production : commit `62f010e`, **gelée** (aucun accès réseau, aucun push, aucune PR, aucun déploiement).
- Branche `recette/max-souverain` (tête `2c0cf44`) : site original restauré + acquis V20 + « Max — ClairDossier
  Intelligence » (fonction `supabase/functions/assistant`, registre fermé d'outils `core.ts`, boucle d'outils
  `assistant-model.ts` avec diffusion SSE, instructions versionnées, compétences, mémoire `max_memoire`) et
  moteur documentaire serveur (`ai-worker` + `_shared/ai-pipeline.ts` : extract → consolidate → render →
  publish, six rendus, registre `ai_usage_ledger`, réservation des doublons, synthèse par lots).
- Recette hébergée privée : projet Supabase de recette `vqtqlctjgfjngkqzvtzx`, site
  https://clairdossier-essai.vercel.app, scripts `scripts/recette-hebergee/**`, accès testeur `/essai`.
- Le raisonnement passe aujourd'hui par l'API Anthropic (SDK `npm:@anthropic-ai/sdk`).

## 2. Objectif

Max doit fonctionner **indépendamment de Claude, d'Anthropic et d'OpenAI**, avec des modèles **à poids ouverts,
auto-hébergés**, sous licence compatible avec un usage commercial. La propriété de ClairDossier est ce qui entoure
le modèle : **orchestration, spécialisation, connaissances, outils, expérience**. Le modèle est un composant
remplaçable.

Formule du fondateur : « ClairDossier doit vendre du temps gagné. » Clientèle universelle (artisans, PME,
avocats…).

## 3. Méthode : plan A / B / C pour chaque chantier

- **A** = solution optimale ; **B** = solution équivalente et sûre ; **C** = mode dégradé, **honnête et
  réversible**.
- Un repli ne contourne **jamais** une licence, une permission, une limite financière ou une protection.
- Un repli n'est **jamais** présenté comme une réussite complète : il est nommé comme repli, avec ce qu'il perd.
- Chaque chantier porte un critère de bascule, une preuve, un coût et un risque restant (`EXECUTION.md`).

## 4. Décisions d'infrastructure du fondateur (30/11)

1. **Aucune dépense.** Aucun abonnement, aucune location de GPU, aucune API payante nouvelle.
2. **Le moteur tourne sur le Mac du fondateur** : Apple M4, 16 Go de mémoire unifiée, avec **MLX**
   (`mlx-lm` 0.32, serveur compatible OpenAI `mlx_lm.server`).
3. **Modèles sous licence Apache 2.0** :
   - A = `mlx-community/Ministral-3-14B-Instruct-2512-4bit` (Mistral AI, ≈ 8,5 Go) ;
   - B = `Qwen/Qwen3-8B-MLX-4bit` (Qwen, ≈ 4,4 Go) ;
   - C = `mlx-community/Ministral-3-3B-Instruct-2512-4bit` (≈ 2,8 Go) **+ le moteur par règles déterministe
     existant** (mode `regles` de l'assistant).
4. **Accès depuis la recette hébergée** par un **tunnel chiffré authentifié** (`cloudflared`, « quick tunnel »),
   **uniquement quand le Mac est allumé**. Cette limite est annoncée honnêtement aux testeurs.
5. **Concurrence réelle : 1 à 2 générations à la fois.**
6. Le téléchargement des modèles est fait par l'orchestrateur, dans `~/clairdossier-max/models/`.

## 5. Contraintes produit

- Le **site original ne change pas d'apparence** : ajouts discrets seulement, charte bleu nuit / or / crème,
  **aucune nouvelle interface**. `tests/site-original.json` fige 83 fichiers de l'interface publique.
- Fichiers gelés (paiements, tarifs, droits, quotas, webhook Stripe, `supabase/config.toml`) : intouchables.
- Migrations antérieures au 01/12/2026 intouchables ; nouvelles migrations additives datées `20261204xxxxxx`
  avec retour arrière dans `supabase/rollback/`.
- Aucune nouvelle dépendance npm du site sans justification forte ; **aucune API d'IA propriétaire nouvelle**.
- Données de test 100 % synthétiques.

## 6. Ce que le mandat ne permet pas d'affirmer

- Ni invulnérabilité, ni conformité acquise : l'AIPD (`docs/ia/AIPD.md`) **reste à signer**.
- L'auto-hébergement sur un Mac personnel est une **solution de recette**, pas une infrastructure de production :
  disponibilité liée au Mac allumé, pas de redondance, tunnel de test (voir `INFRA_ET_COUTS.md`, `SECURITE.md`).
- Tant que la bascule n'est pas prouvée chantier par chantier, la production reste sur son état gelé.

## 7. Chantiers couverts

Orchestrateur, passerelle, modèles, infrastructure, efforts, mémoire/RAG, spécialisation, outils, agents,
autopilot, connecteurs, studio, stockage, cybersécurité, continuité, conformité, coûts, UX, options, innovations,
benchmark, indépendance, PWA, recette — un bloc chacun dans `EXECUTION.md`.
