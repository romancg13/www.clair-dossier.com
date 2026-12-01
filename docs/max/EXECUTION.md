# Registre d'exécution A / B / C — mandat « Sovereign AI »

Établi le 30/11/2026 sur `recette/max-souverain` (départ `2c0cf44`). Mandat : `MANDAT_SOVEREIGN_AI.md`.

Règles du registre :
- **A** optimal · **B** équivalent sûr · **C** dégradé honnête et réversible. Aucun repli ne contourne une
  licence, une permission, une limite financière ou une protection ; un repli n'est jamais noté « réussi ».
- **Résultat et preuve** : seul un fait vérifiable (commit, sortie de test, mesure datée) passe en « FAIT ».
  Sans preuve : « NON PROUVÉ ». Ce registre a été établi par l'agent « dossier » (documents seulement) : les
  colonnes de résultat des chantiers de code sont **à remplir par l'orchestrateur** avec les preuves des autres
  agents.
- **Coût** : coût monétaire engagé (décision du fondateur : **0 €**) et coût de fonctionnement estimé
  (`INFRA_ET_COUTS.md`).

État au 30/11/2026 : `FAIT` (partie documentaire seulement) = chantiers 3, 4, 14, 16, 17 · règle respectée = 19 ·
`NON PROUVÉ` = tous les autres.

---

### 1. Orchestrateur
- **Objectif** : choisir compétence, outils et niveau de modèle sans dépendre d'un fournisseur.
- **A** : `max-orchestrateur.ts` existant (classement par règles) piloté vers les modèles locaux par niveau
  (`MODELES.md` § 4).
- **B** : classement par le modèle C (3B) quand les règles hésitent.
- **C** : règles seules, compétence générale.
- **Bascule** : A → C si le moteur local ne répond pas en moins de 5 s au test de santé.
- **Résultat et preuve** : NON PROUVÉ (orchestrateur actuel couplé aux identifiants `claude-*` : `DEFAULT_MODELS`
  dans `assistant-model.ts`).
- **Coût** : 0 €.
- **Risque restant** : niveaux calibrés pour des modèles plus forts que 14B.

### 2. Passerelle (inférence)
- **Objectif** : un point d'entrée unique, authentifié, compatible OpenAI, devant `mlx_lm.server`.
- **A** : passerelle locale à jeton porteur sur 127.0.0.1 + `cloudflared` ; appels non diffusés à travers le quick
  tunnel (pas de SSE, LU) ; rediffusion vers le navigateur par la fonction Edge.
- **B** : tunnel nommé (compte Cloudflare, accord de traitement) ou lien WireGuard/TLS mutuel — **sans dépense**
  seulement si gratuit et contrat acceptable.
- **C** : pas de moteur distant : la recette hébergée passe en mode `regles` ; le moteur ne sert qu'en local.
- **Bascule** : refus si jeton absent ; C si tunnel injoignable trois fois de suite.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : adresse du quick tunnel changeante (secret à reposer à chaque lancement) ; Cloudflare
  voit le clair (`CONFORMITE.md` § 3).

### 3. Modèles
- **Objectif** : modèles ouverts, licence compatible, tenant sur 16 Go.
- **A** : Ministral 3 14B Instruct 2512 4 bits (`mlx-community`).
- **B** : Qwen3 8B MLX 4 bits (publié par Qwen).
- **C** : Ministral 3 3B 4 bits + moteur par règles.
- **Bascule** : A → B si chargement impossible par `mlx_lm` (conversion faite par `mlx-vlm` 0.3.9, LU) ou si
  qualité < seuil du banc ; B → C si mémoire insuffisante.
- **Résultat et preuve** : FAIT pour la fiche (`MODELES.md`, licences LU le 30/11) ; chargement et qualité NON
  PROUVÉS.
- **Coût** : 0 €.
- **Risque restant** : conversions communautaires ; qualité en français juridique non mesurée.

### 4. Infrastructure
- **Objectif** : faire tourner le moteur sans dépense.
- **A** : Mac M4 16 Go du fondateur, MLX, quick tunnel quand le Mac est allumé.
- **B** : GPU loué dans l'Union (ordre de grandeur 1,5 €/h, À CONFIRMER) — **non engagé** : exige décision et
  budget du fondateur.
- **C** : moteur indisponible ⇒ files d'attente + règles (chantier 15).
- **Bascule** : vers B seulement sur décision écrite (capacité Mac ≈ 16 à 39 clients types, `INFRA_ET_COUTS.md`).
- **Résultat et preuve** : FAIT pour l'analyse (`INFRA_ET_COUTS.md`) ; exploitation NON PROUVÉE.
- **Coût** : 0 € engagé ; électricité ≈ 0,016 c€ par page (HYPOTHÈSE).
- **Risque restant** : disponibilité liée au Mac ; aucune redondance.

### 5. Efforts (niveaux de raisonnement)
- **Objectif** : adapter profondeur et durée à la demande.
- **A** : `simple`/`courant`/`avance` → 3B / 14B / 14B avec consignes détaillées, température basse.
- **B** : Qwen3 avec `/think` pour `avance`, `/no_think` sinon.
- **C** : un seul niveau (le meilleur modèle chargé), durée plafonnée.
- **Bascule** : si la file dépasse 2 générations, rétrograder `courant` vers le modèle chargé le plus léger, avec mention.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : latence de plusieurs minutes en `avance`.

### 6. Mémoire et RAG
- **Objectif** : réutiliser préférences et faits du compte sans fuite entre clients.
- **A** : `max_memoire` existante (par compte, RLS) + recherche plein texte Postgres limitée au compte.
- **B** : plongements calculés en local (modèle ouvert) stockés par compte — seulement si l'index reste filtré par droits (LLM08).
- **C** : pas de mémoire : contexte = dossier courant.
- **Bascule** : C si la migration n'est pas installée.
- **Résultat et preuve** : NON PROUVÉ pour le moteur local (migration `20261203120000` installée nulle part, `docs/ia/MAX.md`).
- **Coût** : 0 €.
- **Risque restant** : contexte utile court sur le Mac.

### 7. Spécialisation
- **Objectif** : que Max soit bon sur les dossiers de ClairDossier sans entraîner sur les données clients.
- **A** : instructions versionnées + compétences + base de connaissances + exemples synthétiques dans le prompt.
- **B** : ajustement léger (LoRA) sur corpus **100 % synthétique**, licence du modèle respectée.
- **C** : instructions génériques.
- **Bascule** : B seulement si A échoue au banc ; jamais de données clients.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : gain d'un ajustement non mesuré.

### 8. Outils
- **Objectif** : garder le registre fermé d'outils avec des modèles locaux.
- **A** : appel de fonctions au format natif du modèle, analysé par la passerelle, validé par schéma.
- **B** : sortie JSON contrainte (un outil par tour).
- **C** : outils exécutés par les règles uniquement (consultations en lecture).
- **Bascule** : C si plus de 5 % d'appels mal formés au banc.
- **Résultat et preuve** : NON PROUVÉ (`mlx_lm.server` ne documente pas de paramètre `tools`, LU).
- **Coût** : 0 €.
- **Risque restant** : boucles d'outils plus lentes ; injection (LLM01).

### 9. Agents
- **Objectif** : enchaîner des étapes (lire, extraire, consolider, rédiger) sans autonomie excessive.
- **A** : pipeline existant `extract → consolidate → render → publish` servi par le moteur local.
- **B** : mêmes étapes, modèle B, lots plus petits.
- **C** : étapes sans modèle (rendus déterministes depuis les données déjà extraites).
- **Bascule** : selon disponibilité ; aucune action externe automatique (LLM06).
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : durée d'un gros dossier sur le Mac (dizaines de minutes).

### 10. Autopilot
- **Objectif** : automatisations planifiées utiles sans action irréversible.
- **A** : automatisations existantes (pg_cron) qui **préparent** (brouillons, rappels) avec moteur local.
- **B** : préparation différée au retour du Mac.
- **C** : rappels par règles (dates), sans rédaction.
- **Bascule** : B si Mac absent à l'heure prévue.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : attente non garantie.

### 11. Connecteurs
- **Objectif** : importer des pièces depuis d'autres sources.
- **A** : dépôt existant (fichiers, photo) — aucun nouveau connecteur tiers sans contrat et accord.
- **B** : import manuel par lot.
- **C** : dépôt fichier par fichier.
- **Bascule** : —
- **Résultat et preuve** : NON PROUVÉ pour tout nouveau connecteur.
- **Coût** : 0 €.
- **Risque restant** : chaque connecteur = nouveau sous-traitant.

### 12. Studio (rendus)
- **Objectif** : produire les six rendus avec le moteur local.
- **A** : rendus produits depuis la synthèse du modèle A.
- **B** : modèle B.
- **C** : rendus déterministes depuis les données extraites déjà publiées.
- **Bascule** : C si synthèse indisponible.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : qualité rédactionnelle moindre.

### 13. Stockage
- **Objectif** : aucune pièce stockée hors Supabase ; rien sur le Mac au-delà de la requête.
- **A** : pièces dans le bucket privé ; le Mac ne reçoit que le texte nécessaire, ne l'écrit pas.
- **B** : idem avec chiffrement du disque du Mac vérifié.
- **C** : moteur local désactivé pour les pièces sensibles.
- **Bascule** : C si un journal de contenu est trouvé sur le Mac.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : fichiers d'échange macOS (mémoire paginée).

### 14. Cybersécurité
- **Objectif** : aucun port d'inférence exposé ; passerelle authentifiée ; OWASP LLM 2025 traité.
- **A/B/C et mesures** : `SECURITE.md`.
- **Bascule** : interrupteur d'urgence (`SECURITE.md` § 8).
- **Résultat et preuve** : FAIT pour le document (`SECURITE.md`) ; mesures techniques NON PROUVÉES.
- **Coût** : 0 €.
- **Risque restant** : aucun test d'intrusion ; PDF ANSSI non relu.

### 15. Continuité
- **Objectif** : panne du moteur sans perte de service essentiel.
- **A** : file de travaux + reprise automatique + bascule A → B → C.
- **B** : file + reprise manuelle.
- **C** : règles seules, message honnête.
- **Bascule** : test de santé de la passerelle.
- **Résultat et preuve** : NON PROUVÉ pour le moteur local (file et mode `regles` EN PLACE dans le code).
- **Coût** : 0 €.
- **Risque restant** : attente longue si Mac éteint plusieurs jours.

### 16. Conformité
- **Objectif** : documenter ce que l'auto-hébergement change (RGPD, règlement IA, loi de 1971, licences).
- **A** : `CONFORMITE.md` + mise à jour AIPD signée.
- **B** : `CONFORMITE.md` + AIPD non signée ⇒ recette seulement, données synthétiques.
- **C** : moteur local réservé aux essais du fondateur.
- **Bascule** : aucune donnée réelle tant que l'AIPD n'est pas signée.
- **Résultat et preuve** : FAIT pour le document ; AIPD **non signée** ; Légifrance et EUR-Lex non relus le 30/11.
- **Coût** : 0 €.
- **Risque restant** : qualifications juridiques À CONFIRMER.

### 17. Coûts
- **Objectif** : coût par analyse, conversation, client ; seuil de rentabilité ; marge directe cible 70 %.
- **A/B/C** : scénarios Mac / GPU UE / API dans `INFRA_ET_COUTS.md`.
- **Bascule** : vers GPU loué au-delà de la capacité du Mac, sur décision.
- **Résultat et preuve** : FAIT pour le calcul ; chiffres du Mac = HYPOTHÈSES jusqu'au banc.
- **Coût** : 0 €.
- **Risque restant** : débit et puissance réels inconnus.

### 18. UX
- **Objectif** : aucun changement d'apparence ; attente expliquée honnêtement.
- **A** : messages d'état existants (« étape », file) ; mention discrète « moteur indisponible, Mac éteint » en recette.
- **B** : même message sans détail technique.
- **C** : bouton d'analyse désactivé avec explication.
- **Bascule** : —
- **Résultat et preuve** : NON PROUVÉ ; `tests/site-original.json` doit rester vert.
- **Coût** : 0 €.
- **Risque restant** : attente perçue.

### 19. Options
- **Objectif** : options commerciales (`docs/options/CATALOGUE.md`) inchangées par le changement de moteur.
- **A/B/C** : aucune option nouvelle liée au moteur ; tarifs gelés.
- **Résultat et preuve** : règle respectée par ce lot (aucun fichier de tarif touché).
- **Coût** : 0 €.
- **Risque restant** : —

### 20. Innovations
- **Objectif** : différencier par l'expérience (temps gagné), pas par le modèle.
- **A** : lecture photo et extraction locales (Ministral 3 accepte l'image, LU) — à mesurer.
- **B** : texte seul (OCR existant) puis modèle.
- **C** : dépôt sans extraction automatique.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : mémoire pour l'image sur 16 Go.

### 21. Benchmark
- **Objectif** : prouver qualité, durée, mémoire et énergie avant toute bascule.
- **A** : jeu synthétique de `tests/max-evaluation.test.ts` + 20 dossiers fictifs, comparé à la référence API mesurée.
- **B** : sous-ensemble de 5 dossiers.
- **C** : essai manuel documenté.
- **Bascule** : un modèle n'est retenu que s'il atteint le seuil fixé avant l'essai (exactitude des dates et montants, citations).
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : jeu synthétique ≠ pièces réelles.

### 22. Indépendance
- **Objectif** : fonctionner sans Claude, Anthropic ni OpenAI.
- **A** : moteur local par défaut, clé Anthropic absente du chemin nominal.
- **B** : moteur local, API conservée **désactivée** comme référence de mesure.
- **C** : règles seules si aucun moteur local.
- **Bascule** : —
- **Résultat et preuve** : NON PROUVÉ (SDK `npm:@anthropic-ai/sdk` encore utilisé au 30/11).
- **Coût** : 0 €.
- **Risque restant** : dépendance résiduelle à Cloudflare (tunnel), Supabase, Vercel — non liés à l'IA.

### 23. PWA
- **Objectif** : l'application installable (manifeste, `sw.js`) continue de fonctionner moteur absent.
- **A** : consultation des dossiers et rendus hors moteur ; notifications quand la file reprend.
- **B** : consultation seule.
- **C** : site web classique.
- **Résultat et preuve** : NON PROUVÉ pour le moteur local.
- **Coût** : 0 €.
- **Risque restant** : —

### 24. Recette
- **Objectif** : essai de bout en bout sur la recette hébergée avec le moteur du Mac.
- **A** : `clairdossier-essai.vercel.app` → Supabase de recette → passerelle → Mac, données synthétiques.
- **B** : recette locale (`npm run dev`) → Mac.
- **C** : démonstration statique `/demo` (moteur par règles).
- **Bascule** : B si le tunnel n'est pas stable ; C si le Mac est absent.
- **Résultat et preuve** : NON PROUVÉ.
- **Coût** : 0 €.
- **Risque restant** : la recette n'est disponible que Mac allumé — à annoncer aux testeurs.

## Preuves d'exécution (30/11/2026)

| Preuve | Résultat | Niveau |
|---|---|---|
| Modèles ouverts téléchargés depuis Hugging Face (Apache 2.0) | Ministral 3 14B 4 bits (7,9 Go), Qwen3 8B 4 bits officiel (4,1 Go), Ministral 3 3B 4 bits (2,6 Go) dans ~/clairdossier-max/models | MAC |
| Essai initial (facture fictive + consigne cachée) | A exact et résistant ; B partiel ; C trompé (docs/max/ESSAI_INITIAL_MODELES.md) | MAC, réel |
| Banc métier, 62 cas, plan A, effort normal | dates 99 %, montants 100 %, parties 100 %, JSON 100 %, outil 92 %, injections refusées 4/6, médiane 13,9 s (docs/max/BENCHMARK.md) | MAC, réel |
| Recette hébergée SANS clé d'API propriétaire | ANTHROPIC_API_KEY remplacée par une valeur invalide, MAX_PROVIDER=regles, 50 migrations, max-index déployée | RECETTE HÉBERGÉE |
| Dossier de 3 pièces (dont une consigne cachée) sans aucune API propriétaire | 3 lectures + synthèse + 13 fichiers (six rendus) publiés 5,5 s après la création ; modèle « regles », coût 0 ; la consigne cachée n'a eu aucun effet | RECETTE HÉBERGÉE, réel |
| Max sans API propriétaire | se présente honnêtement : « moteur par règles de ClairDossier, sans modèle d'intelligence artificielle » | RECETTE HÉBERGÉE, réel |
| Max avec modèle ouvert dans la recette hébergée | NON FAIT : l'installation du tunnel a été refusée par le contrôle de sécurité de la session (exposition du Mac) ; à lancer par le fondateur (`brew install cloudflared` puis `scripts/max-souverain/demarrer.sh --tunnel`) | BLOQUÉ (décision humaine) |
| Limite constatée du plan C | analyse par règles moins riche : contradiction devis/facture non signalée en « à faire » (le modèle A la détecte) | RECETTE HÉBERGÉE, réel |

Nombre de fichiers (vérifié le 01/12/2026) : la recette Supabase passe par `ai-worker` → `buildDeliverables`, qui produit
**13 fichiers** pour les six documents (le document « Dates modifiables » n'y existe qu'en XLSX + CSV) ; relu le 01/12 par
un SELECT agrégé : 1 dossier, 13 livrables. Le serveur de recette en mémoire (`recette/server`, `rendus/categoryFiles`)
ajoute le PDF « Dates » et produit **14 fichiers**. Détail et tests : `docs/recette/ETAT_FONCTIONNALITES.md`, § D.

## Hébergement autonome (30/11/2026, fin de journée)

| Preuve | Résultat | Niveau |
|---|---|---|
| Décision du fondateur | le Mac ne sert plus de serveur ; aucun tunnel ; moteur local arrêté | DÉCISION |
| Comparatif vérifié des infrastructures | docs/max/HEBERGEMENT.md (prix lus sur les pages officielles le 30/11 ; capacités = ESTIMATIONS) | DOCUMENT |
| Paquet d'installation serveur autonome | deploy/max-serveur/ (Ubuntu 24.04, GPU → vLLM 14B FP8, CPU → llama.cpp 8B/3B GGUF officiels Mistral AI épinglés par sha256, Caddy HTTPS seul exposé, pare-feu, systemd durci) + scripts/max-souverain/brancher-recette.mjs ; 33 tests verts ; NON exécuté (aucun serveur) | LOCAL |
| Mesure processeur seul sur le Mac (MLX, 3B) | 0,2 jeton/s : MLX n'est pas optimisé pour le processeur, mesure NON représentative d'un serveur llama.cpp ; la performance CPU réelle reste à mesurer sur la machine louée ou gratuite | MAC, réel (non probant) |
| Max 24 h/24 Mac éteint avec un modèle | NON FAIT : demande un serveur (compte, carte, accord de dépense) — voir HEBERGEMENT.md § 9 | BLOQUÉ (décision humaine) |
| Recette en ligne actuelle | fonctionne 24 h/24 Mac éteint en moteur par règles (sans modèle, sans API propriétaire), mention exacte affichée | RECETTE HÉBERGÉE |
