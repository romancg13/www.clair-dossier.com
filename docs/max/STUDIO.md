# Max Studio — documents de travail

> Statut (30/11/2026) : code et tests en place sur la branche ; migration `20261204130000_max_studio.sql`
> **non installée** (ni production, ni recette). Sans la migration, le Studio se masque et Max ne propose plus
> que des brouillons dans la conversation.

## Ce que fait le Studio

À la demande du client (« Crée un tableau des échéances », « Prépare une chronologie », « Fais-moi un calendrier »,
« Rédige un courrier comme document de travail »), Max prépare un **document de travail** ; le client confirme ;
le document est **enregistré dans le dossier**, versionné, modifiable et téléchargeable.

| Type | Formats (le premier est la copie déposée dans le dossier) |
|---|---|
| Courrier | Word (DOCX), PDF |
| Rapport | Word (DOCX), PDF |
| Formulaire simple | Word (DOCX), PDF |
| Tableau | Excel (XLSX), CSV |
| Chronologie | Excel (XLSX), CSV, PDF |
| Calendrier | ICS, CSV |

## Garanties

- **Contenu = donnée structurée validée** (`supabase/functions/_shared/intelligence/studio.ts`, `validerContenu`) :
  titre, sections (paragraphes, points), tableaux (colonnes nommées, lignes alignées), événements (dates réelles
  AAAA-MM-JJ, heure HH:MM), champs. Champs inconnus retirés, textes bornés, caractères de contrôle neutralisés,
  200 000 octets au plus (vérifié aussi par la base). **Jamais de code exécuté.**
- **Générateurs existants uniquement** (`studio-rendu.ts`, séparé de `studio.ts` pour que la fonction `assistant`,
  sans `deno.json`, n'embarque ni pdf-lib ni fflate) : `office.ts` (DOCX, XLSX), `ai-pipeline.ts` (`toCsv` protégé contre
  l'injection de formules, `buildIcs`), `pdf-charte.ts` (PDF à la charte). Chargés à la demande : pdf-lib n'entre
  dans le navigateur qu'au premier téléchargement.
- **Niveau 2 (préparé, puis confirmé)** : l'outil `creer_document` du registre fermé (`core.ts`) ne fait que proposer ;
  l'enregistrement suit le clic « Confirmer » (clé d'idempotence = empreinte du contenu).
- **Premier jet sans invention** : le brouillon reprend l'analyse publiée, les échéances et les pièces ; les trous
  restent « [à compléter] » ; sans analyse, le rapport se limite à la liste des pièces ; sans date à venir, pas de
  calendrier.
- **Proposition structurée de Max (modèle)** : `requete` peut être un objet JSON
  `{type, titre, sections, tableaux, evenements, champs}` — validé ; invalide = rien proposé, l'erreur est dite.
- **Versions** : table `public.max_artefacts` (une ligne par version, `serie` commune). Numéro attribué par la base,
  série cohérente (même titulaire, dossier, type), aucune modification d'une version (pas de droit `update`),
  suppression par le titulaire, cascade avec le dossier et le compte.
- **RLS titulaire** : jamais un membre du compte, jamais un autre compte ; dossier à la corbeille refusé. Copie du
  fichier dans le bucket privé `documents` sous `<titulaire>/<dossier>/max-studio/<id>.<ext>` (chemin contrôlé par
  la base).

## Interface (ajouts discrets, charte d'origine)

- Lien « Documents de travail (n) » à côté du bouton Max, **seulement** quand le dossier en contient.
- Panneau latéral (même gabarit que Max) : liste, aperçu (texte, tableaux, dates), versions, téléchargements,
  « Modifier » (zones de texte simples, revalidées), « Demander à Max de modifier ».
- Après confirmation dans Max, le Studio s'ouvre sur le document enregistré.

## « Demander à Max de modifier »

Plan B honnête : modifications **simples, par règles** (aucun appel payant), appliquées sur une copie → nouvelle
version, l'ancienne reste intacte. Comprises : renommer, ajouter un paragraphe / un point / une section, ajouter ou
retirer une ligne de tableau, ajouter un événement daté (heure facultative), ajouter un champ. Demande non comprise :
Max le dit et donne des exemples. Une réécriture libre par le modèle passe par la conversation (nouveau document).

## Plans A / B / C

| Chantier | A (optimal) | B (équivalent sûr) | C (dégradé honnête) | État |
|---|---|---|---|---|
| Création | Modèle souverain (MLX) proposant le JSON validé | Premier jet déterministe depuis le dossier | Brouillon dans la conversation (outils existants) | A et B codés ; A dépend du branchement serveur |
| Modification | Réécriture par le modèle avec le contenu courant | Règles simples (en place) | Modification manuelle | B et C en place |
| Présentations, mini-outils interactifs | — | — | **Hors périmètre** : rien de généré n'est exécuté | C |

## Limites connues

- Le serveur `assistant` ne charge pas encore les documents du Studio dans le contexte de Max : le modèle ne peut
  pas modifier un document existant (insertion d'une lecture `max_artefacts` dans `supabase/functions/assistant/index.ts`
  à faire par l'agent propriétaire de ce fichier).
- Le PDF utilise les polices standard (Helvetica, Times) de `pdf-charte.ts` : caractères hors WinAnsi remplacés.
- Un calendrier importé (ICS) ne se met pas à jour tout seul.

## Mise en service

1. Sauvegarde, puis `supabase/migrations/20261204130000_max_studio.sql` (recette d'abord).
2. Retour arrière prêt : `supabase/rollback/20261204130000_max_studio.down.sql` (exporter `max_artefacts` avant).
3. Build avec `VITE_INTELLIGENCE=1` (le Studio vit dans la page dossier, à côté de Max).

Tests : `tests/max-studio.test.ts` (validation, outil, versions, rendus, dictée) ;
`tests/sql/migrations.pglite.mjs`, bloc « Studio » (versions, isolation, cascade, retour arrière).
