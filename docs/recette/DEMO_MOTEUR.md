# Moteur d'analyse de démonstration

Date : 29/11/2026 · Périmètre : `src/demo/engine/`, `src/demo/seed/dossiers/`, `tests/demo-engine*.test.ts`.

La démonstration tourne entièrement dans le navigateur du visiteur : aucune base distante, aucune
clé, aucun appel payant. Ce document dit ce que son moteur fait, ce qu'il ne fait pas, et en quoi il
diffère du moteur réel (`supabase/functions/ai-worker`).

## En une phrase

Le visiteur dépose ses pièces ; le moteur de démonstration les lit **par règles**, écrit en base les
mêmes lignes que le moteur réel, et publie les six documents avec le code de rendu de la production.
Ce qui change : qui lit. En service réel, c'est le modèle. Ici, ce sont des règles fixes.

Mention affichée dans chaque résumé produit :

> Démonstration : lecture par règles, sans modèle d'IA. En service réel, l'analyse est faite par le modèle et plus complète.

## Ce qui est identique au moteur réel

| Sujet | Démonstration | Preuve |
| --- | --- | --- |
| File de travaux | `ai_claim_jobs`, `ai_finish_job` : réservation, bail, essais comptés, reprise d'un travail interrompu | `tests/demo-engine-worker.test.ts` |
| Mise en file | Faite par la base (déclencheurs sur le dépôt d'une pièce), jamais par le moteur | idem |
| Pièces identiques | `ai_reading_claim` puis reprise de la lecture (`reused_from`), aucune page décomptée | idem |
| Quota de pages | `ai_quota_allows_pages` avant d'écrire ; refus = `BUDGET:` et rien n'est écrit | idem |
| Registre de consommation | Tenu par les déclencheurs de la base : une ligne par lecture et par synthèse. Coût : 0 | idem |
| Lectures | `ai_extractions` : mêmes colonnes, mêmes clés dans `data` (schéma 2) | `tests/demo-engine.test.ts` |
| Synthèse | `ai_analyses.data` et `coverage` : mêmes clés ; chronologie par `buildChronology` | idem |
| Six documents | `buildDeliverables` de la production : mêmes noms (`Resume-IA-r1.pdf`…), mêmes formats, logo et charte, 13 fichiers | idem |
| Publication | Lignes `dossier_documents` (`deliverable`, `generated_by = 'ai'`), anciennes versions à la corbeille, mode de relecture respecté | worker |
| Échéances | `dossier_deadlines` par clé stable ; une correction humaine n'est jamais écrasée | worker |
| Notification | `client_notifications` (une par révision) et `dossier_events` | worker |

## Ce qui est différent

| Sujet | Moteur réel | Démonstration |
| --- | --- | --- |
| Lecture d'une pièce | Modèle (PDF, images, scans) | Règles sur le texte : PDF textuel, `.txt`, `.csv`, `.eml`, `.docx`, `.xlsx` |
| Images, PDF numérisés | Lus par le modèle | **Non lus.** La pièce est marquée « Lecture de l'image non réalisée dans la démonstration ». Aucun contenu n'est supposé |
| Synthèse | Rédigée par le modèle | Assemblée par règles : faits chiffrés, écarts de montants et de dates, pièces citées mais absentes, échéances écrites |
| Relances proposées | Rédigées selon le dossier | Trois gabarits : demande de justificatifs (écart), demande de copie (pièce manquante), relance d'une échéance dépassée qui dépend d'un tiers |
| Échéances calculées | Possibles, avec la règle nommée | Aucune : seules les dates **écrites** dans une pièce sont reprises |
| Modèle enregistré | Nom du modèle | `demo-regles` |
| Coût | Réel, plafonné | 0 |
| Délais | Lecture au passage suivant du worker, synthèse 90 s après le dernier dépôt | Première lecture en 2 s environ, synthèse 2 à 3 s après la dernière lecture |
| E-mail au client | Envoyé si configuré | Jamais (`ai_notifications` : `not_configured`) |
| Très gros dossiers | Synthèse par lots | Non concerné (aucune limite de taille d'entrée) |

## Garantie : rien n'est inventé

Chaque date, montant, nom ou référence d'une lecture est une sous-chaîne du texte de la pièce, citée
avec sa page ou son repère. Les tests le vérifient valeur par valeur, sur le corpus de recette et sur
les 47 pièces fictives : la valeur doit se retrouver dans l'extrait cité, et l'extrait dans le texte.

Limites connues des règles (elles viennent du moteur par règles du service, non modifié) :

- Le type d'une pièce est reconnu sur ses premières lignes : devis, facture, contrat, bail, avis d'échéance, courrier, courriel. Le reste est « document ».
- Une société est reconnue à sa forme (SARL, SAS, SCI…), une personne à sa civilité (M., Mme).
- Le résumé dit « réponse attendue avant le… » pour la prochaine date limite écrite, même si la pièce demande un paiement.
- Les lignes longues du calendrier `.ics` ne sont pas repliées (rendu de la production, inchangé).

## Fonctions livrées

Tout est dans `src/demo/engine/` (import : `src/demo/engine/index.ts`).

| Fonction | Rôle |
| --- | --- |
| `lirePiece(nom, mime, octets)` | Lecture d'une pièce → `{ status, pages, data, error }` |
| `synthese(pieces, contexte)` | Synthèse → `{ data, coverage, model }` |
| `rendus(analyse, dossier)` | Les six documents → `[{ cle, nom, type, octets }]` |
| `creerWorkerDemo({ sql, fichiers, utilisateur })` | Exécuteur de la file : `passe()`, `vider()`, `demarrer()`, `analyserDossier(id)` |
| `brancherMoteurDemo(socle)` | Branchement sur le socle (`asService`, `demoFiles`, `registerDemoWorker`) |
| `seedDossiers(ctx)` | Jeu de dossiers fictifs (`src/demo/seed/dossiers/index.ts`) |

Bibliothèques : celles du dépôt (`pdf-lib`, `unpdf`, `fflate`). Aucune dépendance ajoutée. Les
bibliothèques lourdes sont chargées à la demande : `pdf.js` (1,6 Mo) à la première lecture d'un PDF,
`pdf-lib` (0,4 Mo) à la première lecture ou au premier rendu. L'entrée du moteur pèse 41 Ko.
**À importer par `import()` depuis le socle de démonstration**, pour ne rien ajouter au site.

### Branchement (à vérifier à la fusion)

```ts
import { demoFiles, asService, registerDemoWorker } from './runtime';

const { brancherMoteurDemo } = await import('./engine');
const moteur = brancherMoteurDemo({ asService, demoFiles, registerDemoWorker }, { utilisateur: () => idDuCompteConnecte });
// Si le socle n'appelle pas lui-même la fonction enregistrée :
const arreter = moteur.demarrer();

// Dans seedDemo :
const { seedDossiers } = await import('./seed/dossiers');
await seedDossiers({ asService, demoFiles, comptes: { artisan, pme, cabinet } });
```

Ce que le moteur attend du socle :

- `asService(sql, params)` exécute la requête avec le rôle `service_role` (`auth.jwt() ->> 'role'`) et renvoie les lignes, en tableau ou en objet `{ rows }`.
- `demoFiles` lit, écrit et supprime un fichier par son chemin (`<compte>/<dossier>/<fichier>`). Noms acceptés : `lire`/`get`/`read`/`download`, `ecrire`/`put`/`write`/`upload`/`set`, `supprimer`/`remove`/`delete`/`del`. La lecture peut renvoyer des octets, un `Blob` ou `{ data }`.
- Le compte de démonstration a un abonnement actif et l'interrupteur général (`ai_auto_gate`) est ouvert : sinon la base ne met rien en file.
- Les dossiers dont l'analyse est activée sont en mode `auto`. En mode `manual`, les documents restent en attente de relecture, comme en service réel.

## Dossiers fictifs

13 dossiers, 47 pièces, 3 profils. Seul le **texte des pièces** est écrit à la main
(`catalogue.ts`). Les fichiers sont composés au moment du semis (`pieces.ts`, aucun binaire dans le
dépôt). Résumés, chronologies, échéances, écarts, pièces manquantes, relances et documents sont
**produits par le moteur**.

| Profil | Dossier | État | Pièces | Ce qu'il montre |
| --- | --- | --- | --- | --- |
| Artisan | Chantier Maison Témoin — facture impayée | Résultats prêts | 7 | Échéance en retard, réponse attendue sous 3 jours, renouvellement à 30 jours, écart de 1 000 €, 2 relances, 1 photo non lue |
| Artisan | Fournisseur — livraison de bois incomplète | Résultats prêts | 4 | Pièce citée mais absente, demande de copie |
| Artisan | Véhicule utilitaire — assurance | En cours d'analyse | 3 | Travaux en file, traités devant le visiteur |
| Artisan | Devis cuisine — en préparation | Brouillon | 3 | |
| Artisan | Salle de bains — chantier terminé | Archivé | 3 | Dossier clos avec ses résultats |
| PME | Contrat client et avenant — Magasins Témoin | Résultats prêts | 3 | Écart de date entre deux pièces, rendez-vous proposé |
| PME | Renouvellement du bail commercial | Résultats prêts | 3 | Loyer en retard, réponse attendue à 30 jours |
| PME | Litige de livraison — Transports Essai | En cours d'analyse | 3 | |
| PME | Ressources humaines — fin de période d'essai | Résultats prêts | 3 | Aucune donnée sensible |
| PME | Appel d'offres — mairie de Ville-Fictive | Brouillon | 3 | |
| Cabinet | Société Témoin Bâtiment — recouvrement de facture | Résultats prêts | 5 | Deux échéances en retard, réponse sous 4 jours, dépôt à 30 jours, écart de 500 € |
| Cabinet | Mme Lucie Témoin — restitution du dépôt de garantie | Résultats prêts | 4 | Déclaration d'une partie, réponse attendue |
| Cabinet | Société Modèle Services — dossier clos | Archivé | 3 | |

Fiction manifeste : sociétés « Témoin », « Fictive », « Exemple », « Modèle » ; code postal 00000 ;
domaines `.test` ; téléphones 01 23 45 67 xx ; mention « Document fictif — démonstration
ClairDossier » sur chaque pièce. Les dates suivent le jour du visiteur.

À savoir :

- Les lectures du semis sont décomptées du quota de pages du compte de démonstration (comportement réel).
- Si le compte analyse automatiquement chaque nouvelle pièce, la base met aussi en file les pièces d'un brouillon : c'est le comportement du produit.
- `seedDossiers` est rejouable : un dossier déjà présent (même compte, même titre) n'est pas recréé.

## Mesures avant / après

Périmètre : moteur et données, aucune interface. Le moteur n'ajoute ni écran, ni bouton, ni champ.

| Mesure | Avant (démonstration d'origine, `src/demo/fixture.ts`) | Après |
| --- | --- | --- |
| Étapes du visiteur pour obtenir des résultats | 0 : résultats écrits d'avance, aucun dépôt réel | 1 : déposer. Lecture, synthèse et documents suivent seuls |
| Clics après le dépôt | sans objet | 0 |
| Champs obligatoires | 0 | 0 |
| Blocs ajoutés à l'écran | — | 0 |
| Pièces réellement lues par un moteur | 0 (11 lectures écrites à la main) | 47 pièces fictives + toute pièce déposée |
| Dossiers fictifs | 1, dates figées en 2026 | 13, dates relatives au jour du visiteur |
| Premier résultat après un dépôt | sans objet (service réel : passage du worker chaque minute) | 2 s environ |
| Synthèse après la dernière lecture | service réel : 90 s d'attente puis le modèle | 2 à 3 s |

Durées mesurées sous Node (machine de développement) : 7 pièces lues, synthèse et 13 fichiers en
0,25 s ; les 13 dossiers fictifs lus et synthétisés en 0,2 s ; base embarquée, 43 migrations et
8 dossiers semés en 1 s.

## Tests

```
node --import tsx --test tests/demo-engine.test.ts tests/demo-engine-worker.test.ts
```

- `demo-engine.test.ts` (6 tests) : rien d'inventé, vérité de terrain du corpus, images et formats inconnus, six documents ouvrables (en-tête PDF, archives DOCX/XLSX, ICS), déterminisme, durée, dossiers fictifs.
- `demo-engine-worker.test.ts` (2 tests) : base PostgreSQL embarquée avec toutes les migrations ; semis, file de travaux, pièce identique, quota, reprise d'un travail interrompu, branchement sur le socle. Ignorés si PGlite est absent.

Non vérifié ici : l'exécution dans un vrai navigateur. Le moteur est empaqueté pour le navigateur sans
erreur ni module Node, mais la lecture de PDF (`unpdf`) n'a pas pu être essayée dans une page.
