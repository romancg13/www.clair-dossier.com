# Les 11 « agents métier » — statut réel (01/12/2026)

Source de la liste : `docs/recette/MANDAT_FINAL_V20.md`, § 09 `agents_metier`. Établi par lecture du code et des tests
de la branche `recette/max-souverain` ; tests rejoués le 01/12/2026 (`node --import tsx --test`, 0 échec).

**Ce qu'il faut savoir d'abord** : il n'existe pas onze agents distincts. Le code a **un seul assistant, Max**, qui classe
chaque demande **par règles** (aucun appel payant) et choisit **une compétence** : consignes courtes, sous-ensemble du
registre fermé d'outils, sections de la base de connaissances, niveau de modèle minimal
(`supabase/functions/_shared/intelligence/max-orchestrateur.ts`, branché dans `assistant-model.ts`). Neuf des onze
« agents » sont ces neuf compétences ; c'est conforme à la consigne du mandat « ne pas multiplier les agents coûteux ».
Les deux autres (supervision, commercial interne) ne sont pas des compétences de Max : seules des fonctions voisines
existent, sans modèle d'IA.

Statuts : **développé et testé** = code branché + test qui échoue si la logique casse · **partiel** = une partie existe
et est testée, le reste non · **documenté seulement** = aucun code.

| Agent (mandat) | Code | Tests | Statut |
|---|---|---|---|
| Documentaire | `supabase/functions/_shared/intelligence/max-orchestrateur.ts` (`COMPETENCES.documentaire`, compétence par défaut) | `tests/max.test.ts`, `tests/max-evaluation.test.ts` | développé et testé (compétence de Max) |
| Administratif | idem (`COMPETENCES.administratif`) ; traduction des automatisations : `intelligence/planification.ts` | idem | développé et testé (compétence de Max) |
| Juridique | idem (`COMPETENCES.juridique`, jamais le modèle le plus simple) | idem | développé et testé (compétence de Max) |
| Contrats | idem (`COMPETENCES.contrats`, jamais le modèle le plus simple) | idem | développé et testé (compétence de Max) |
| Financier | idem (`COMPETENCES.financier`) | idem | développé et testé (compétence de Max) |
| Synthèse | idem (`COMPETENCES.synthese`) | idem | développé et testé (compétence de Max) |
| Vigilance | idem (`COMPETENCES.vigilance`) ; boîte d'attention : `supabase/functions/_shared/attention.ts` | idem ; `tests/attention.test.ts` | développé et testé (compétence de Max) |
| Relance | idem (`COMPETENCES.relance`) ; brouillons seulement, refus d'envoi testé | idem | développé et testé (compétence de Max) |
| Qualité | idem (`COMPETENCES.qualite` : classement, doublons, mémoire) ; vérifications déterministes : `supabase/functions/_shared/engine/verify.ts` | idem ; `tests/revue-verif.test.ts` | développé et testé (compétence de Max) |
| Supervision | pas de compétence de Max ; centre de supervision fondateur (lecture agrégée, alertes, quotas) : `src/lib/supervision.ts` + RPC `admin_supervision_overview` (migration `20261125140000`) ; coûts IA : `recette/server/api.ts` | `tests/supervision.test.ts` | partiel : tableau de bord sans IA, aucun agent qui agit |
| Commercial interne (périmètre autorisé) | pas de compétence de Max ; qualification des prospects v0 par règles : `supabase/functions/submit-prospect/scoring.ts` ; version conversationnelle : `prompts/a1-qualification.system.md` (DRAFT, non déployée, validation DPO requise) | `tests/prospects-scoring.test.ts`, `tests/prospects-validate.test.ts` | partiel : barème déterministe testé ; agent conversationnel documenté seulement |

Bilan : **9 développés et testés** (en tant que compétences d'un même assistant), **2 partiels**, **0 documenté seulement**.

Limites de ce relevé :
- « Développé et testé » porte sur le classement, les outils et le niveau de modèle de chaque compétence (tests sans
  appel au modèle). La qualité des réponses d'un modèle réel par compétence n'est pas mesurée ici.
- Le rapprochement « commercial interne » ↔ qualification des prospects (A1) et « supervision » ↔ centre de supervision
  est une interprétation : le mandat ne définit pas ces deux agents plus précisément.
