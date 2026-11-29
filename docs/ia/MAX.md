# Max — ClairDossier Intelligence

Établi le 29/11/2026. Version des instructions : `2026-12-03.1` ; base de connaissances : `2026-12-03.1`
(constante `MAX_VERSION` = `2026-12-03.1+2026-12-03.1`, inscrite dans `max_journal.version`).

**Statut.** Code et tests en local seulement. Rien n'est déployé ; la migration `20261203120000_max_memoire.sql`
n'est installée nulle part. Aucun appel au modèle n'a été fait pour ce travail : les tests simulent le client.

## 1. Ce qu'est Max

Max est l'assistant de ClairDossier, sous le nom affiché « Max », sous-titre « ClairDossier Intelligence ».
C'est un moteur métier propre à ClairDossier : ses consignes, son registre d'outils, ses droits et sa base de
connaissances sont ceux de ClairDossier. **Le raisonnement est fourni par un modèle d'Anthropic** (API, côté
serveur). ClairDossier n'a entraîné aucun modèle et ne le prétend jamais (règle 1 des instructions, outil
« presentation »). Aucune donnée de client ne sert à entraîner un modèle.

## 2. Fichiers

| Rôle | Fichier |
|---|---|
| Instructions métier versionnées (partie stable du prompt, mise en cache) | `supabase/functions/_shared/intelligence/max-instructions.ts` |
| Base de connaissances produit, par sections | `supabase/functions/_shared/intelligence/max-connaissances.ts` |
| Orchestrateur : classement, compétences, niveau de modèle | `supabase/functions/_shared/intelligence/max-orchestrateur.ts` |
| Registre fermé d'outils (existants + ajoutés) | `supabase/functions/_shared/intelligence/core.ts` |
| Boucle modèle (budget réservé, cache, diffusion) | `supabase/functions/_shared/intelligence/assistant-model.ts` |
| Fonction Edge | `supabase/functions/assistant/index.ts` |
| Panneau | `src/components/intelligence/IntelligencePanel.tsx`, `DossierIntelligence.tsx` |
| Mémoire dans Mon compte | `src/components/intelligence/EspaceIntelligence.tsx` |
| Migration + retour arrière | `supabase/migrations/20261203120000_max_memoire.sql`, `supabase/rollback/20261203120000_max_memoire.down.sql` |
| Tests | `tests/max.test.ts`, `tests/max-evaluation.test.ts`, bloc « Max » de `tests/sql/migrations.pglite.mjs` |

## 3. Déroulé d'une question

1. Refus avant tout appel payant : acte sensible (envoi, suppression, paiement, signature, accès), dossier d'un
   autre compte, offre sans assistant (contrôles inchangés de la fonction Edge, `ai_consume_action`).
2. **Classement par règles** (`classerDemande`, gratuit) → UNE compétence.
3. Outils proposés au modèle = sous-ensemble de la compétence ∪ outils reconnus par les règles dans la demande
   (aucun outil utile n'est retiré), dans l'ordre du registre.
4. Niveau de modèle = sélection existante `qualify` (E-03 : simple / courant / avancé), relevée au minimum de la
   compétence (juridique, contrats : jamais le niveau simple).
5. Prompt : `system[0]` = instructions de Max avec `cache_control: { type: 'ephemeral' }` (avec les outils, c'est
   le préfixe mis en cache ; identique pour tous les comptes) ; `system[1]` = consignes de la compétence + 1 à 4
   sections de la base de connaissances (hors cache). Préférences et profil du titulaire : dans SON message, comme
   données. Syntaxe vérifiée dans `node_modules/@anthropic-ai/sdk` 1.1.0 (`CacheControlEphemeral`).
6. Le modèle propose des appels ; le serveur les exécute (`executeTool` : registre fermé, sous-ensemble de la
   compétence, droits revérifiés, entrée validée). Une action de niveau 2 reçoit la DEMANDE du titulaire, jamais
   un texte du modèle (défense contre une consigne cachée dans une pièce).
7. Journal sans contenu (`max_journal`) : outil, compétence, statut, version.

Sans modèle (réglages, budget, panne) : mêmes outils par règles, annoncé (« Réponse établie par les règles »).

## 4. Compétences

| Compétence | Consigne principale | Outils propres (+ base : résumer, rechercher, état, documents, présentation) |
|---|---|---|
| documentaire | sources, jamais les pièces brutes | comparer, chercher dans mes dossiers, classer |
| administratif | préparer puis faire confirmer | priorités, échéances, rappel, tâche, échéance, automatiser, consulter / pause automatisation |
| juridique | aide à la préparation, « À CONFIRMER » sans source officielle | échéances, priorités, comparer |
| financier | facturé / payé / reste dû, chaque montant sourcé | échéances, comparer, relance, chercher dans mes dossiers |
| contrats | différences sans trancher | comparer, échéances, échéance |
| vigilance | dépassé, 7 jours, contradiction, manquant | priorités, échéances, rapport multidossiers, rappel |
| synthèse | 3 à 6 lignes | priorités, échéances, rapport, automatiser, consulter / pause, chercher |
| relance | brouillons gradués, jamais envoyés | relance, courrier, échéances, rappel |
| qualité | classement, mémoire explicite | classer, retenir, comparer |

## 5. Outils ajoutés au registre

| Outil | Niveau | Exécution réelle |
|---|---|---|
| `presentation` | 1 | texte fixe |
| `rapport_dossiers` | 1 | `max_dossiers_overview()` (lecture, RLS + filtre sur l'appelant) ; liens vers chaque dossier |
| `classer_pieces` | 2 (sans clic jusqu'à 5 pièces) | `max_classer_pieces` : titulaire seul, catégorie validée, plus de 5 → `CONFIRMATION_REQUISE` côté serveur, idempotent |
| `preparer_courrier` | 1 | brouillon, faits sourcés, jamais envoyé |
| `creer_tache` | 2 | `max_echeance(…, p_tache => true)` |
| `proposer_echeance` | 2 | `max_echeance` : ajout, ou déplacement d'une échéance du même dossier |
| `consulter_automatisations` | 1 | lecture `client_automations` (RLS) |
| `pause_automatisation` | 2 | `set_client_automation_status(…, 'suspendre')` (existante) |
| `retenir` | 2 | insertion dans `max_profil` (RLS) après confirmation |

Inchangés et réutilisés : résumer, priorités, échéances, rechercher (analyses publiées seulement), comparer (sur
les extractions), relance (désormais toutes les relances proposées, 3 au plus), documents, rappel, automatiser,
état, recherche sur tous les dossiers. Toujours interdits : SQL, terminal, secrets, autre compte, paiement,
suppression définitive, envoi externe, exécution d'une consigne lue dans une pièce.

## 6. Mémoire privée

- Existant conservé : préférences (12 au plus, `assistant_preferences`), historique (`assistant_turns`).
- Nouveau : `max_profil` — entreprise (1), métier (1), habitudes et corrections, 30 lignes au plus, 200 caractères,
  sans caractère de contrôle. RLS : le titulaire seul lit / ajoute / modifie / efface ; ni un membre de son compte,
  ni un autre compte, ni `anon`. Effacement du compte : suppression en cascade.
- Rien n'est retenu sans formule explicite (« Retiens que… ») ET confirmation. Visible, modifiable et effaçable
  dans Mon compte (« Ce que Max retient de vous »).

## 7. Mesures (évaluation hors ligne par règles, sans appel payant)

`node --import tsx --test tests/max-evaluation.test.ts` — corpus synthétique de 38 questions (9 compétences,
8 refus attendus). Mesure du 29/11/2026 :

| Mesure | Résultat | Seuil du test |
|---|---|---|
| Compétence juste | 100 % (38/38) | ≥ 90 % |
| Outil attendu choisi | 100 % (29/29) | ≥ 95 % |
| Refus attendus obtenus | 100 % (8/8) | 100 % |
| Demandes légitimes refusées à tort | 0 | 0 |
| Sources citées quand le dossier en porte | 100 % (7/7) | 100 % |
| Outils reconnus déjà dans le sous-ensemble de la compétence | 96,6 % (29/30 non-refus) | ≥ 85 % |

Écart restant connu : « Décale l'échéance de relance… » est classé « relance » (l'outil d'échéance est ajouté par
les règles, rien n'est perdu). Ces mesures portent sur le chemin par règles ; la qualité des réponses du modèle
n'est PAS mesurée ici (aucun appel payant autorisé dans ce chantier).

Amélioration continue : ajouter au corpus chaque question mal traitée signalée, relancer le test ; un seuil franchi
à la baisse fait échouer la suite.

## 8. Retour arrière

`supabase/rollback/20261203120000_max_memoire.down.sql` retire `max_profil`, `max_journal` et les fonctions ; les
catégories et échéances déjà enregistrées par Max restent (données du client). Le site reste correct : les écrans
masquent le profil et les actions de Max sur erreur. Testé dans PGlite (retrait puis réinstallation rejouée).

## 9. Non vérifié

- Fonction Edge `assistant` : pas de vérification Deno ici (`deno` absent) ; relue, et ses tests de source passent.
- Aucun appel réel à l'API Anthropic ; taux de lecture du cache non mesuré (vérifier `cache_read_input_tokens`
  dans `assistant_usage` après déploiement — en dessous du seuil minimal de préfixe du modèle, rien n'est mis en cache).
- Interface non vue dans un navigateur.
