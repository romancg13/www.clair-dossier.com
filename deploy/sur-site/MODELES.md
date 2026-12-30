# Modèles et moteurs employés

Relevé du **30/12/2026**. Aucun de ces modèles ni de ces moteurs n'est une création de ClairDossier : ce sont des
composants publiés par des tiers, employés tels quels. ClairDossier fournit l'application, les consignes données au
modèle et les contrôles faits sur ses réponses.

Les versions et empreintes qui font foi sont dans `versions.env` ; `construire-lot.sh` s'arrête si une empreinte diffère.

## Modèle de langage

Un seul modèle par lot, choisi à la construction (`--modele`, 8B par défaut). Lecture des pièces, synthèse et réponses aux
questions emploient le même.

| | 3B | 8B (défaut) | 14B |
| --- | --- | --- | --- |
| Nom publié | Ministral 3 3B Instruct 2512 | Ministral 3 8B Instruct 2512 | Ministral 3 14B Instruct 2512 |
| Éditeur | Mistral AI | Mistral AI | Mistral AI |
| Dépôt officiel | `mistralai/Ministral-3-3B-Instruct-2512-GGUF` | `mistralai/Ministral-3-8B-Instruct-2512-GGUF` | `mistralai/Ministral-3-14B-Instruct-2512-GGUF` |
| Modèle d'origine | `mistralai/Ministral-3-3B-Instruct-2512` | `mistralai/Ministral-3-8B-Instruct-2512` | `mistralai/Ministral-3-14B-Instruct-2512` |
| Licence annoncée | Apache-2.0 | Apache-2.0 | Apache-2.0 |
| Paramètres annoncés | 3,4 milliards | 8,4 milliards | 13,5 milliards |
| Fichier | `Ministral-3-3B-Instruct-2512-Q4_K_M.gguf` | `Ministral-3-8B-Instruct-2512-Q4_K_M.gguf` | `Ministral-3-14B-Instruct-2512-Q4_K_M.gguf` |
| Taille (octets) | 2 147 023 008 | 5 198 911 904 | 8 239 593 024 |
| Mémoire maximale du moteur | 5 Gio | 9 Gio | 13 Gio |

Révision du dépôt et SHA-256 du fichier :

| Modèle | Révision | SHA-256 |
| --- | --- | --- |
| 3B | `eb599d408350ea2bb60452cb86be7c7b2fc28227` | `9ed150d4367e68df0ac8e1540f6ddc65b42d0ee26378329d1ecbca60f93fc5f8` |
| 8B | `0102285ad796bd99af90f58de616092e5630e970` | `33e7a72cf5e6e2cfc2f2847075acc013d68bba023e35310cef86b5cf8fdca761` |
| 14B | `74fac473c43357d7fb2671713608183cc72496d0` | `824e0f3373e69b84f2cae46fdcb9bd1ebc6ab3bfc7acc125d818b7b8178cc613` |

- **Usage commercial** : la licence Apache-2.0 l'autorise, et la fiche officielle l'indique. Elle demande de joindre le
  texte de la licence et les mentions en cas de redistribution (voir « À régler »).
- **Langues annoncées** : français, anglais, espagnol, allemand, italien, portugais, néerlandais, chinois, japonais,
  coréen, arabe.
- **Accès** : dépôts publics, sans formulaire. Aucun entraînement ni ajustement n'est fait, ni par ClairDossier, ni avec les
  pièces du client.
- **Images** : l'éditeur publie aussi un module de lecture d'images. Il n'est **ni livré ni employé** ; les scans passent par
  Tesseract.

### Configuration

| Réglage | Valeur | Où |
| --- | --- | --- |
| Quantification | Q4_K_M (poids réduits à environ 4 bits, fichier publié par l'éditeur) | `construire-lot.sh` |
| Taille d'une requête | 16 384 jetons (l'éditeur annonce 256 000 au maximum) | `--contexte` |
| Requêtes simultanées | 1 | `compose.yml` |
| Température | 0 (l'éditeur conseille moins de 0,1 en production) | mêmes fichiers que le format |
| Format de réponse | schéma JSON imposé (lecture, synthèse, réponses) ; mode « réflexion » coupé | `inference/moteur.ts` et `intelligence/assistant-model.ts`, dans `supabase/functions/_shared/` |
| Outils, navigation, serveurs MCP | aucun | `compose.yml` |

## Moteurs et services

Images désignées par leur empreinte complète dans `versions.env`.

| Composant | Rôle | Version | Éditeur | Licence du projet |
| --- | --- | --- | --- | --- |
| llama.cpp (serveur) | exécute le modèle | v1.2.0, 16/12/2026 ; image processeur ou CUDA | ggml-org | MIT |
| Tesseract | lit les scans | 5.5.0 (Debian trixie) | projet tesseract-ocr | Apache-2.0 |
| Données `fra`, `eng`, `osd` | langues et orientation pour Tesseract | paquet 4.1.0-2, issu de `tessdata_fast` | projet tesseract-ocr | Apache-2.0 |
| Poppler (`pdftotext`, `pdftoppm`, `pdfinfo`) | texte et pages des PDF | 25.03.0 (Debian trixie) | projet Poppler | **GPL-2 ou GPL-3** |
| PDFium, par `@hyzyla/pdfium` | affiche une page | 3.0.1 | hyzyla ; PDFium : Google | MIT pour l'enveloppe ; PDFium : **non vérifiée** |
| PostgreSQL (`supabase/postgres`) | base | 17.6.1.136 | Supabase | PostgreSQL pour le dépôt ; extensions **non relevées** |
| Auth (`supabase/gotrue`) | comptes | v2.200.0 | Supabase | MIT |
| Storage (`supabase/storage-api`) | fichiers | v1.112.8 | Supabase | Apache-2.0 |
| PostgREST | accès aux données | v14.18 | projet PostgREST | MIT |
| Caddy | façade HTTPS | 2.11.9 | projet Caddy | Apache-2.0 |
| Deno | exécute les fonctions | 2.9.10 | Deno Land | MIT |
| `age` | chiffre les sauvegardes | v1.4.0 | Filippo Valsorda | BSD-3-Clause |

`@supabase/supabase-js` 2.121.0 (MIT), `fflate` 0.8.3, `pdf-lib` 1.17.1 et `zod` 4.6.7 (licences des trois derniers : à relever)
complètent les fonctions ; versions figées par `fonctions/deno.lock`. Node
22.24.0 et Debian trixie (18/12/2026) servent à construire ; Node n'est pas livré.

Configuration de la lecture des scans : paquets pris dans l'archive Debian du 18/12/2026, langues française et anglaise,
300 pages scannées et 2 000 pages au plus par pièce, pages traitées en mémoire.

## Ce qui a été vérifié, et comment

Le 30/12/2026, sur les sources officielles :

- modèles : éditeur, licence, langues, taille, révision et SHA-256 comparés à ceux qu'annonce Hugging Face ;
- images : les 10 empreintes de `versions.env` comparées à Docker Hub et à ghcr.io ;
- `age` : les deux SHA-256 comparés à ceux de la publication GitHub ;
- llama.cpp : options de démarrage retrouvées dans la documentation de la version ;
- licences : fiches des dépôts officiels et des paquets Debian.

## Ce qui n'a pas été vérifié

- **Qualité en français, sur des pièces juridiques** : un seul contrat et un seul courrier fictifs essayés, avec le 3B. **Son
  résumé contenait des erreurs de sens** (`docs/sur-site/RECETTE_2026-12-30.md`) : le 3B sert à essayer l'installation, pas à
  travailler. Les 8B et 14B restent à évaluer sur ce point avant toute livraison. Les langues sont celles qu'annonce l'éditeur. Ni les
  jeux d'évaluation de l'éditeur ni ceux de ClairDossier n'ont été passés sur cette configuration.
- **Vitesse et mémoire** : 3B seulement, sur une machine virtuelle partagée (`mesures.json`). Carte graphique : aucune mesure.
- **Fichiers des modèles 8B et 14B** : non téléchargés. Celui du 3B l'a été, empreinte contrôlée par `construire-lot.sh`.
- **Versions Debian réellement installées** : relevées sur trixie, pas dans une image construite.
- **Licences des composants contenus dans les images** (extensions de PostgreSQL, bibliothèques CUDA, paquets système) :
  non relevées. L'image CUDA contient des éléments de NVIDIA, dont les conditions de redistribution sont à lire.
- **Données d'entraînement des modèles** : non examinées.

## À régler avant de livrer un lot

1. Le lot ne contient aujourd'hui **aucun texte de licence**. Les licences Apache-2.0, MIT et BSD demandent de joindre leur
   texte et leurs mentions.
2. Poppler est sous GPL. Il est appelé comme programme séparé ; livrer son image oblige à fournir ou à proposer le code source
   correspondant. Portée exacte à faire confirmer par un juriste.
3. Lire les conditions des images GPU avant de livrer un lot construit avec `--gpu`.

## Changer de modèle ou de version

Modifier la version **et** l'empreinte dans `versions.env`, d'après la source officielle ; mettre ce relevé à jour ; refaire les
essais de qualité et les mesures ; livrer un nouveau lot. Un résultat déjà enregistré garde le nom du modèle qui l'a produit.
