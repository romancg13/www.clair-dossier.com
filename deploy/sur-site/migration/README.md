# Transfert d'une organisation vers une instance sur site

Copie **une** organisation de l'instance hébergée vers l'instance du client. Rien n'est effacé ni modifié à la
source : l'outil n'a pas de commande pour cela.

**État : jamais exécuté sur des données réelles.** Vérifié sur des données fictives, avec deux instances en mémoire
et avec PostgreSQL embarqué rejouant toutes les migrations. Non vérifié : `psql` réel, l'API de stockage réelle,
le service d'authentification réel, un gros volume. Faire une répétition complète avec une organisation de test
avant tout client.

## Ce qui part, ce qui reste

La liste exacte, avec la raison de chaque exclusion, est dans `perimetre.mjs`. `simuler` l'affiche avec les comptes.

- **Repris à l'identique** : dossiers, pièces, échéances, journal d'accès, analyses et textes extraits, équipes et
  droits, abonnement, quotas consommés, anciens accords (comme faits datés). Identifiants et dates sont conservés.
- **Collaborateurs** : compte (adresse), nom et suspension éventuelle. Leur téléphone, leur société et leurs propres
  dossiers ne suivent pas.
- **Jamais repris** : mots de passe, doubles authentifications, sessions, jetons de messagerie ou d'appareil, accès
  du support, notes et registres internes de l'éditeur.
- **Adapté** (des deux côtés dans `comparer`) : une boîte e-mail reliée devient « déconnectée » ; un travail
  suspendu pour plafond porte la mention « Repris de l'instance hébergée », pour que la reprise quotidienne ne le
  relance pas ; une référence à un compte ou un dossier extérieur (administrateur de la plateforme) est vidée.
- **Laissé sur place et compté** : travaux d'analyse en attente, lignes rattachées à un compte extérieur.

Pendant l'import, les déclencheurs de la base sont suspendus dans une seule transaction : ni e-mail, ni analyse, ni
date réécrite. Contraintes et clés étrangères restent actives. Ensuite, un geste d'utilisateur (dépôt, correction)
peut lancer l'analyse locale du dossier, comme d'habitude.

## Prérequis

- Node 22 ou plus, `npm ci` à la racine du dépôt, client `psql` 17. Lancer l'outil depuis un poste ou un serveur
  **du client**, dont le disque est chiffré.
- Les mêmes migrations sur les deux instances. Un écart de schéma est refusé.
- Cible installée, en mode `sur_site`, **avant** de créer les comptes des utilisateurs : une adresse déjà prise par
  un autre identifiant est un conflit.
- Place disque : au moins deux fois le volume des pièces. Une pièce de plus de 50 Mio est refusée par la cible.

Variables d'environnement, à saisir sans les laisser dans l'historique du terminal, et à retirer à la fin :

| Variable | Contenu |
| --- | --- |
| `CLAIRDOSSIER_SOURCE_BASE_URL` | connexion PostgreSQL du projet hébergé ; ajouter `?sslmode=verify-full&sslrootcert=<certificat>` |
| `CLAIRDOSSIER_SOURCE_STOCKAGE_URL` | `https://<référence>.supabase.co` |
| `CLAIRDOSSIER_SOURCE_CLE_SERVICE` | clé de service de la source |
| `CLAIRDOSSIER_CIBLE_PSQL` | commande qui ouvre `psql` en propriétaire, sans guillemets. Exemple : `docker compose exec -T base psql -h localhost -U supabase_admin -d postgres` (reprendre les options de l'installation) |
| `CLAIRDOSSIER_CIBLE_BASE_URL` | à défaut de la précédente, connexion PostgreSQL directe |
| `CLAIRDOSSIER_CIBLE_STOCKAGE_URL` | `https://<nom de l'instance>` |
| `CLAIRDOSSIER_CIBLE_CLE_SERVICE` | clé de service de la cible |
| `CLAIRDOSSIER_EXPORT_PHRASE` | phrase de chiffrement, 16 caractères au moins, gardée par le client |

Certificat interne à la cible : `NODE_EXTRA_CA_CERTS=<autorité.pem>`. Ne jamais désactiver la vérification TLS.

`--source-ref` et `--cible-ref` doivent correspondre à la base et au stockage indiqués. Une cible hébergée, ou égale à
la source, est refusée.

## Procédure

Prévoir une fenêtre sans travail sur l'instance hébergée, de l'export à la bascule : l'outil ne peut pas la geler.

```sh
M="node deploy/sur-site/migration/migrer.mjs"
ORG="--titulaire <uuid du compte titulaire> --source-ref <référence>"
CIBLE="--cible-ref <nom de l'instance>"

$M simuler $ORG $CIBLE                                            # 1. lecture seule
$M exporter $ORG --dossier <dossier> --confirmer "exporter <référence>"
$M verifier --dossier <dossier>                                   # 2. intégrité, sans réseau
# 3. sauvegarder la cible avec l'outil de l'installation
$M importer $CIBLE --dossier <dossier> --confirmer "importer <nom de l'instance>"
$M comparer $ORG $CIBLE                                           # 4. doit être identique
$M inventaire $ORG                                                # 5. copies résiduelles
```

(Avec zsh, écrire `${=M}`, `${=ORG}` et `${=CIBLE}`, ou développer les commandes.)

1. `simuler` : traiter les pièces manquantes, les chemins hors de l'organisation et les conflits. Une pièce déjà
   absente de la source s'accepte avec `--accepter-pieces-manquantes` ; elle est consignée au manifeste.
2. `exporter` chiffre chaque fichier (AES-256-GCM). `--en-clair` existe pour un support déjà chiffré ; à éviter. Le
   manifeste n'est pas chiffré : il contient des identifiants, des comptes et des empreintes, sans titre ni nom de
   fichier. Sans manifeste, l'export est incomplet : recommencer dans un dossier vide.
3. `importer` contrôle tout avant d'écrire, dépose les pièces, puis insère les lignes en une transaction. Après une
   coupure, relancer la même commande : le travail fait est reconnu par empreinte. Une ligne ou une pièce
   différente déjà présente arrête tout, rien n'est écrasé.
4. Faire définir les mots de passe par l'outil de comptes de l'installation, prévenir
   que les boîtes e-mail reliées et l'adresse de dépôt n'existent pas sur site, puis vérifier un dossier avec le titulaire et avec un collaborateur.
5. Annoncer la nouvelle adresse seulement ensuite.

## Retour arrière

- **Avant l'ouverture aux utilisateurs** :
  `$M annuler $CIBLE --dossier <dossier> --confirmer "annuler <nom de l'instance>"`. Seules les lignes et les pièces
  écrites par ce lot sont retirées de la cible, d'après le manifeste et le suivi `import-*.json` du dossier
  d'export. Ne pas supprimer ce suivi. Relancer la commande en cas de coupure.
- **Après le début du travail sur site** : `annuler` refuse dès qu'une donnée a été ajoutée ou modifiée, pour ne pas
  effacer ce travail. Les utilisateurs peuvent reprendre l'instance hébergée, restée intacte, mais **ce qui a été
  fait sur site n'y retourne pas** : il faut le reporter à la main. Garder les deux instances jusqu'à la décision.

Le retour à l'instance hébergée ne rouvre aucun envoi vers une IA externe.

## Après la bascule

`inventaire` liste les copies qui subsistent (base, stockage, sauvegardes, journaux, e-mails, caches, export) et la
personne qui doit agir. L'effacement à la source est une décision écrite du client, exécutée à part par l'éditeur.
Les durées marquées « À CONFIRMER » se vérifient dans les comptes concernés.

## Limites

- Une organisation tient en mémoire pendant l'export et l'import (lignes, puis pièces une par une). Pour des millions
  de lignes, passer à un flux par table.
- `comparer` et la reprise retéléchargent les pièces pour les contrôler.
- La date de dépôt technique de l'objet de stockage est celle de l'import ; la date du document est conservée.
- Une nouvelle table du schéma bloque l'export tant qu'elle n'est pas classée dans `perimetre.mjs`.

## Tests

```sh
node --import tsx --test tests/migration-organisation.test.ts
# mêmes scénarios contre le vrai SQL et les vraies migrations :
PGLITE_MODULE=<chemin>/@electric-sql/pglite/dist/index.js node --import tsx --test tests/migration-organisation.test.ts
```
