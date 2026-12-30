# ClairDossier sur les serveurs du client : installation et exploitation

Guide destiné au service informatique du client. L'application, la base, les fichiers et le moteur d'analyse tournent
sur un seul serveur du client. Aucun contenu n'est envoyé à une IA externe : les modèles sont copiés sur place et les
services qui traitent les données n'ont pas de route vers Internet.

**État au 30/12/2026 : installée et essayée sans Internet sur une machine virtuelle de l'éditeur (arm64, modèle 3B, données
fictives), jamais encore chez un client.** Compte rendu : `docs/sur-site/RECETTE_2026-12-30.md` (dépôt de l'éditeur). Non
essayés : serveur amd64, carte graphique, modèles 8B et 14B. Avant toute donnée réelle : répétition complète chez le client
avec des données fictives, puis remplissage de `docs/sur-site/PREUVES.md`.

Ce guide décrit des protections techniques. Il ne vaut ni audit de sécurité, ni attestation de conformité : l'analyse
d'impact, les durées de conservation et les habilitations restent des décisions du client.

## 1. En bref

```bash
sha256sum -c clairdossier-2026.12.30-amd64.tar.sha256       # empreinte reçue par un autre canal
tar -xf clairdossier-2026.12.30-amd64.tar && cd clairdossier-2026.12.30-amd64
sudo ./installer.sh --nom dossiers.cabinet.lan --courriel titulaire@cabinet.fr --cle-sauvegarde client.pub
```

Ensuite, `verifier.sh` contrôle l'installation et chaque script s'arrête au premier échec avec une ligne `ARRÊT : …`.

| Script | Rôle | Depuis |
| --- | --- | --- |
| `construire-lot.sh` | prépare le lot, sur une machine connectée | dépôt de l'éditeur |
| `installer.sh` | installe, ou reprend une installation interrompue | lot |
| `verifier.sh` | état des services, isolement réseau, base | `lots/<version>/` |
| `compte.sh` | comptes et mots de passe provisoires | `lots/<version>/` |
| `compose.sh` | `ps`, `logs base`, `restart moteur`… | `lots/<version>/` |
| `sauvegarder.sh` | sauvegarde chiffrée | `lots/<version>/` |
| `restaurer.sh` | restauration, sur ce serveur ou un autre | lot de la même version |
| `mettre-a-jour.sh` | mise à jour, et `--retour` | nouveau lot |
| `purger.sh` | effacement selon les durées décidées | `lots/<version>/` |

Tout vit dans un dossier, l'**instance** : `/var/lib/clairdossier` par défaut (`--instance`, ou la variable
`CLAIRDOSSIER_INSTANCE` pour `compose.sh` et tous les autres). `lots/<version>/` désigne le sous-dossier de l'instance.

| Dossier | Contenu |
| --- | --- |
| `secrets/` | secrets créés sur place, certificat, mots de passe provisoires |
| `donnees/base`, `donnees/fichiers`, `donnees/facade` | base, pièces, autorité de certification interne |
| `modeles/`, `application/`, `lots/<version>/` | modèle, application, scripts de chaque version |
| `sauvegardes/` | sauvegardes chiffrées |

**Garder l'archive du lot installé** : la copie dans l'instance ne contient ni les images ni le modèle. Le lot complet
est nécessaire pour relancer `installer.sh` ou restaurer sur un autre serveur.

## 2. Matériel

Mesures réelles : `deploy/sur-site/mesures.json`, sur une petite machine virtuelle partagée et avec le modèle 3B seulement.
Elles montrent que l'ensemble fonctionne, pas ce qu'un vrai serveur donnera. Ne pas acheter de matériel sur la seule foi du
tableau ci-dessous.

| Modèle | Fichier (relevé) | Plafond mémoire du moteur (réglage) | Plafond total des services (calcul) | Mémoire du serveur conseillée (**estimation**) |
| --- | --- | --- | --- | --- |
| 3B | 2,15 Go | 5 Gio | 11,4 Gio | 16 Go |
| 8B (défaut) | 5,20 Go | 9 Gio | 15,4 Gio | 24 Go |
| 14B | 8,24 Go | 13 Gio | 19,4 Gio | 32 Go |

Un plafond est une limite imposée au conteneur par `compose.yml`, pas une consommation constatée.

- **Processeur** — minimum estimé : 8 cœurs, amd64 ou arm64 ; recommandé : 16 cœurs ou une carte NVIDIA. Sans carte
  graphique, l'analyse d'une longue pièce peut être lente : le délai d'un appel au moteur va jusqu'à 30 minutes. Une
  seule requête est traitée à la fois.
- **Carte graphique** (facultative) — NVIDIA, avec pilote et NVIDIA Container Toolkit déjà installés, et un lot construit
  avec `--gpu`. Mémoire graphique nécessaire : non mesurée.
- **Disque** — l'installation exige deux fois la taille du lot plus 10 Go libres. Une mise à jour exige deux fois les
  données plus deux fois le lot. Prévoir en plus les sauvegardes locales. SSD conseillé.
- **Limites de l'application** — dépôt : 50 Mio par pièce ; analyse : 30 Mio par pièce, 2 000 pages, dont 300 pages
  scannées au plus.

## 3. Système

- Linux 64 bits récent avec `systemd`, accès administrateur. Distribution essayée : Ubuntu 26.04 (arm64), Docker 29.1.
- Docker Engine et l'extension `docker compose`, installés auparavant par le client.
- `openssl`, `perl` (avec `Digest::SHA`), `tar`, `sha256sum`, `findmnt`, `lsblk`, `flock`, `iptables`, `bash` 4
  ou plus.
- Horloge juste : les sessions et la fin d'une assistance en dépendent. Employer le serveur de temps du client.

## 4. Réseau

- **Un seul port publié : 443** (`--port` pour en changer), en HTTPS. Rien n'écoute sur le port 80.
- Le nom choisi (`--nom`) doit être résolu par le DNS interne vers ce serveur. Ne pas publier l'instance sur Internet ;
  l'accès distant passe par le VPN du client.
- Base, stockage, comptes, lecture des scans et moteur sont sur des réseaux Docker internes, sans route de sortie et
  sans port publié. La façade est le seul service relié à l'extérieur ; elle ne laisse passer qu'une liste fermée de
  chemins et ne résout aucun nom externe.
- La page de l'application n'est autorisée par le navigateur à joindre que l'instance (`connect-src 'self'`).
- Aucun courriel, aucune mesure d'audience, aucune recherche de mise à jour.

**Ce que Docker ne garantit pas.** Un réseau « interne » empêche de sortir, mais un conteneur peut encore joindre des
services du serveur qui écoutent sur l'adresse du pont Docker. Pour la façade, reliée à l'extérieur, `installer.sh` pose une
règle du serveur (`DOCKER-USER`) qui jette toute connexion qu'elle ouvrirait ; `verifier.sh` la contrôle. À faire côté client,
en plus :

1. bloquer toute sortie de ce serveur vers Internet au pare-feu de l'entreprise ;
2. n'autoriser l'entrée sur 443 que depuis les postes concernés. Docker publie ses ports avant les règles habituelles de
   `ufw` ou `firewalld` : filtrer en amont, ou dans la chaîne `DOCKER-USER` ;
3. ne faire écouter aucun autre service sur ce serveur.

`verifier.sh` fait tenter à chaque service une connexion et une résolution de nom vers l'extérieur ; toutes doivent
échouer.

## 5. Certificat

- **Certificat du client (conseillé)** : `--certificat chaine.pem --cle cle.pem`, chaîne complète.
- **Sinon** : la façade crée sa propre autorité. Son certificat racine est copié dans
  `<instance>/certificat-racine.crt` ; le déployer sur les postes (stratégie de groupe ou outil équivalent). Sans cela, le
  navigateur affiche une alerte : ne pas habituer les utilisateurs à la contourner. Les certificats du serveur se
  renouvellent seuls ; la racine dure environ dix ans.

Remplacer un certificat du client avant son expiration :

```bash
sudo install -o 1000 -g 1000 -m 600 chaine.pem /var/lib/clairdossier/secrets/tls/certificat.pem
sudo install -o 1000 -g 1000 -m 600 cle.pem    /var/lib/clairdossier/secrets/tls/cle.pem
sudo /var/lib/clairdossier/lots/<version>/compose.sh restart facade
```

## 6. Volume chiffré

La base et les fichiers ne sont pas chiffrés par l'application : c'est le volume du serveur qui les protège. L'installation
et la restauration **refusent** un dossier d'instance qui n'est pas sur LUKS / dm-crypt.

- Le chiffrement propre à ZFS ou Btrfs, celui d'un hyperviseur ou d'une baie ne sont pas reconnus et sont refusés.
- Seul le volume de l'instance est contrôlé. À chiffrer aussi, sous la responsabilité du client : le dossier de Docker
  (`/var/lib/docker`), l'espace d'échange (ou le désactiver) et les disques de sauvegarde.
- Les clés du volume appartiennent au client : phrase de secours au coffre, jamais transmise à l'éditeur. Décider qui
  déverrouille après un redémarrage. Sans clé, les données sont perdues.
- Le chiffrement du disque protège un disque volé ou un serveur éteint, pas un serveur allumé : l'administrateur du
  serveur peut lire les données. Restreindre et tracer cet accès.
- `--volume-non-chiffre-essai` existe pour un essai avec des données fictives, jamais pour des données réelles.

## 7. Clé de sauvegarde

Les sauvegardes sont chiffrées avec `age`. Le serveur ne reçoit que la clé **publique** ; seule la clé privée les ouvre.

1. Sur un poste du client (pas ce serveur), installer `age` depuis sa publication officielle. Le lot contient `age`, pas
   `age-keygen`.
2. `age-keygen -o cle-privee.txt` : le fichier contient la clé privée ; la ligne `# public key:` donne la clé publique.
3. Mettre la clé publique (`age1…`), seule sur une ligne, dans `client.pub`, et la porter sur le serveur.
4. Garder la clé privée en deux exemplaires, hors du serveur, dans deux lieux. **Perdue, aucune sauvegarde n'est
   récupérable, ni par le client ni par l'éditeur.**

## 8. Construire le lot (éditeur)

Machine Linux connectée, avec Docker et `buildx` récents, `curl`, `tar`, `sha256sum`, `git` :

```bash
./construire-lot.sh --version 2026.12.30 --sortie /tmp/lot --modele 8b        # --gpu, --architecture arm64
```

- Images désignées par empreinte ; modèle et `age` contrôlés par SHA-256 (`versions.env`, `MODELES.md`). Un écart arrête
  la construction.
- Le lot est construit depuis le **dernier commit** : ce qui n'est pas enregistré dans Git n'y figure pas.
  `--arbre-courant` sert aux essais seulement.
- Construire pour l'autre architecture demande une émulation (QEMU), plus lente ; non éprouvé.
- Le lot ne contient ni secret ni adresse de client. Transmettre le contenu de `….tar.sha256` par un **autre canal** que
  l'archive : c'est la seule preuve d'origine, le lot n'est pas signé.

## 9. Installer sans Internet

1. Porter l'archive et son empreinte sur le serveur, contrôler l'empreinte, décompresser (voir « En bref »).
2. Lancer `installer.sh`. Options utiles :

| Option | Effet |
| --- | --- |
| `--nom`, `--courriel`, `--cle-sauvegarde` | obligatoires : nom du serveur, premier titulaire, clé publique |
| `--certificat`, `--cle` | certificat du client |
| `--instance`, `--port` | emplacement, port |
| `--gpu` | carte NVIDIA ; `--sans-gpu` pour revenir au processeur |
| `--memoire-moteur 8g`, `--contexte 16384`, `--fils 8` | plafond mémoire, taille d'une requête, fils de calcul |
| `--capacite 2` | travaux d'arrière-plan simultanés |

3. Le script crée les secrets, charge les images, copie le modèle, crée la base, ouvre le premier compte et lance
   `verifier.sh`. Il se termine par `installation terminée : https://…`.
4. Remettre au titulaire le mot de passe provisoire (section 10), puis effacer le fichier.

Interrompu, il se relance avec **les mêmes options** : les secrets sont conservés, et une option absente garde
la valeur en place (port, GPU, certificat, mémoire, contexte, fils, capacité). Avec un autre modèle, la mémoire et le contexte
sont ceux du lot.

## 10. Comptes, équipes et droits

L'inscription publique est fermée et aucun courriel n'est envoyé. Les comptes se créent sur le serveur :

```bash
sudo ./compte.sh titulaire a@cabinet.fr        # peut ouvrir ses propres dossiers
sudo ./compte.sh membre b@cabinet.fr           # sans droit propre ; le titulaire l'invite ensuite
sudo ./compte.sh mot-de-passe b@cabinet.fr     # nouveau mot de passe provisoire
sudo ./compte.sh desactiver b@cabinet.fr       # puis reactiver
```

- Le mot de passe est écrit dans `secrets/comptes/<identifiant>`, jamais affiché. Le remettre en main propre ou par un
  canal sûr, puis effacer le fichier.
- Chacun change son mot de passe provisoire dans « Mon compte », « Changer mon mot de passe » ; ses autres sessions sont
  alors fermées. Mot de passe oublié : `compte.sh mot-de-passe`.
- **Limite actuelle** : pas de double authentification sur site. L'application n'efface pas un compte : retirer la
  personne, puis `desactiver`.
- **Départ d'une personne** : la retirer d'abord des membres dans l'application (effet dès la requête suivante), puis
  `desactiver` son compte. Seul, `desactiver` empêche une nouvelle session, mais une session ouverte peut durer jusqu'à
  dix minutes.

Dans l'application, « Mon compte », rubrique « La confidentialité de vos données » puis « Droits d'accès » :

- le titulaire crée l'organisation et invite par adresse ; la personne accepte dans l'application avec son compte ;
- rôles : titulaire, administrateur, membre. Équipes facultatives ;
- sept droits **par dossier**, donnés à une équipe ou à une personne : consulter, ajouter, modifier, télécharger, partager,
  supprimer, gérer. **Sans droit donné, le dossier est invisible**, y compris dans la recherche ;
- un retrait prend effet à la requête suivante.

Ces règles sont appliquées par la base, pas seulement par l'écran.

## 11. Assistance temporaire

Par défaut, personne chez l'éditeur n'a accès. Le client peut accorder un accès, dans « Assistance » :

- à un intervenant **nommé**, pour un motif, sur des dossiers choisis (50 au plus), pour 1, 4, 24 ou 48 heures ;
- lecture seule, page par page avec filigrane, sans téléchargement des originaux. Une capture d'écran ou une photo reste
  possible : aucun logiciel ne l'empêche ;
- fin automatique à l'heure dite, ou révocation immédiate. Prolonger demande un nouvel accord ;
- chaque ouverture, et chaque ouverture refusée dans l'application, est inscrite au journal (limite : section 19).

L'intervenant se connecte **à l'instance du client** : il lui faut un compte sur l'instance et l'accès au réseau (VPN),
que le client ouvre et ferme lui-même.

À l'installation, la liste des intervenants est vide. Pour en désigner un, depuis `lots/<version>/` :

```bash
sudo ./compte.sh assistance s@editeur.fr       # ne voit rien tant qu'aucun accès n'est accordé
sudo ./compte.sh desactiver s@editeur.fr       # à la fin de l'intervention
```

L'intervenant se connecte ; dans « Mon compte », il demande un accès, suit ses demandes et ouvre les dossiers accordés.
Il n'y a pas de console d'administration sur site. Pour un incident technique, préférer un partage d'écran conduit par le
client ou des journaux relus.

## 12. Sauvegarder et restaurer

```bash
sudo ./sauvegarder.sh                          # <instance>/sauvegardes/<date>Z
sudo ./sauvegarder.sh --vers /mnt/sauvegarde   # disque monté
```

La sauvegarde contient la base, les fichiers et les secrets, tous chiffrés avant d'être écrits. Les dossiers sont
inaccessibles pendant la copie de la base et des fichiers. **La copier hors du serveur** : sur le même disque, elle ne
protège pas d'une panne. Sauvegarde de nuit, valable après chaque mise à jour :

```cron
30 2 * * * root sh -c '. /var/lib/clairdossier/secrets/instance.env; exec "/var/lib/clairdossier/lots/$CD_VERSION/sauvegarder.sh"'
```

Restaurer, depuis le lot **complet de la même version**, sur ce serveur ou un serveur neuf :

```bash
sudo ./restaurer.sh --sauvegarde /mnt/sauvegarde/20261230T023000Z --identite /media/cle/cle-privee.txt
```

Le script contrôle les empreintes, déchiffre, fait contrôler la base par PostgreSQL, puis seulement arrête les services.
Les données en place sont **déplacées** dans `avant-restauration-<date>`, jamais effacées. Il vérifie enfin que chaque
pièce enregistrée a son fichier, à la bonne taille. Brancher la clé privée le temps de l'opération, puis la retirer.

Une sauvegarde jamais restaurée n'est pas une preuve : faire un essai sur un serveur de test avant la mise en service,
puis à intervalle régulier.

## 13. Mettre à jour

Depuis le **nouveau** lot, décompressé :

```bash
sudo ./mettre-a-jour.sh
```

Dans l'ordre : contrôle du lot et de la place, sauvegarde chiffrée, arrêt, copie de la base, migrations, démarrage,
`verifier.sh`. **Au moindre échec, l'ancienne version est rétablie seule.** Prévoir une interruption ; durée non mesurée.

- Après quelques jours d'usage satisfaisant, déplacer hors de l'instance `donnees/base-precedente` et ses fichiers
  `.version` et `.env` : tant qu'ils sont là, la mise à jour suivante est refusée. Ils contiennent des données et des
  secrets : volume chiffré, puis effacement.
- Les réglages en place sont conservés. Seule exception : si le modèle change, la mémoire et le contexte du moteur deviennent
  ceux du lot, et le script l'affiche.
- Il n'y a pas de mise à jour automatique. L'éditeur doit fournir un nouveau lot quand un composant reçoit un correctif de
  sécurité ; le système et Docker sont tenus à jour par le client.

## 14. Retour arrière

```bash
sudo ./mettre-a-jour.sh --retour
```

Remet la version précédente **et la base d'avant la mise à jour**. Ce qui a été saisi depuis n'est pas repris : la base
écartée reste dans `donnees/base-ecartee-<date>`. Les fichiers déposés depuis restent sur le disque sans fiche dans
l'application. Un seul retour est possible, vers la version immédiatement précédente ; au-delà, restaurer une sauvegarde.

**Aucun retour arrière ne rouvre un envoi à l'extérieur.** Aucun script ne quitte le mode « sur site ». Les scripts SQL de
retour du dépôt retirent l'analyse locale, les équipes ou l'assistance, jamais la coupure. Une version antérieure retrouve
les mêmes réseaux fermés.

## 15. Conservation et effacement

Les durées sont une décision du client ; aucune n'est appliquée par défaut. Sans `--appliquer`, le script ne fait que
compter :

```bash
sudo ./purger.sh --corbeille-jours 30 --journal-jours 365 --sauvegardes 14
sudo ./purger.sh --corbeille-jours 30 --journal-jours 365 --sauvegardes 14 --appliquer    # irréversible
```

Les nombres sont des exemples, pas une recommandation. Un effacement n'est complet qu'après avoir traité aussi :

- les sauvegardes, locales **et** copiées ailleurs, qui gardent les pièces effacées jusqu'à leur propre effacement ;
- `donnees/base-precedente*`, `donnees/base-ecartee-*` et `avant-restauration-*`, que `purger.sh` ne touche pas ;
- les fichiers téléchargés sur les postes.

**Fin d'usage** : exporter ce qui doit l'être, arrêter (`compose.sh down`), puis détruire les clés du volume chiffré et des
sauvegardes. Faire consigner l'opération par le client.

## 16. Journal

Rubrique « Assistance », bloc « Journal des accès », réservé aux responsables : changements de droits et d'équipes, assistances, lectures et refus du support,
pièces ouvertes ou téléchargées par les membres et leurs refus. Il ne contient ni titre de dossier ni nom de fichier. Il **n'enregistre pas** chaque
consultation ordinaire d'un membre ou du titulaire.

Chaque ligne porte l'empreinte de la précédente. « Vérifier l'intégrité » détecte une ligne modifiée ou retirée au milieu.

**Limite connue** : l'administrateur de la base peut retirer les **dernières** lignes sans rupture visible, et, l'empreinte
n'employant aucun secret, recalculer toute la chaîne. La parade est extérieure au serveur :

1. exporter régulièrement le journal (« Exporter en CSV ») vers un lieu que l'administrateur du serveur ne contrôle pas ;
2. au contrôle, exporter de nouveau et comparer : chaque numéro de l'ancien export doit exister avec la **même empreinte**.
   Une ligne absente ou différente doit être expliquée ; seule une purge décidée retire des lignes anciennes.

Les journaux techniques (`compose.sh logs`) sont limités à 3 fichiers de 10 Mo par service, sans contenu de pièce.

## 17. Transférer une organisation déjà cliente

Outil séparé, avec ses prérequis, sa répétition et ses limites : `deploy/sur-site/migration/README.md` dans le dépôt de
l'éditeur. **Il n'est pas dans le lot** et n'a jamais été exécuté sur des données réelles. L'instance doit être installée
avant, et les comptes à transférer ne doivent pas y être créés d'avance : donner alors à `--courriel` une adresse d'administration
qui n'appartient à aucune des personnes transférées, sinon l'import signale un conflit.

## 18. Dépannage

Commencer par `sudo ./verifier.sh`, puis `sudo ./compose.sh ps` et `sudo ./compose.sh logs --tail 50 <service>`. Services :
`facade`, `base`, `auth`, `api`, `stockage`, `fonctions`, `ordonnanceur`, `ocr`, `moteur`.

| Constat | À faire |
| --- | --- |
| `n'est pas sur un volume chiffré` | section 6 ; `lsblk -s` doit montrer une couche `crypt` |
| `lot incomplet ou modifié` | recopier l'archive et contrôler son empreinte ; ne pas forcer |
| `ce lot est fait pour …` | demander le lot de la bonne architecture |
| `une autre opération est en cours` | attendre la fin de l'autre script ; le verrou se libère avec lui |
| `un service ne démarre pas` | `compose.sh ps -a`, puis le journal du service |
| moteur qui redémarre | mémoire : journal du système (`oom`), modèle plus petit ou plafond plus haut |
| « indisponible » dans l'application | `compose.sh restart moteur` ; les analyses en attente reprennent seules |
| pièce non analysée | trop lourde, protégée ou illisible : la raison est donnée dans le dossier |
| alerte de certificat | racine non déployée sur le poste, nom différent de `--nom`, certificat expiré |
| `403 Refusé` | chemin volontairement fermé par la façade |
| `restauration interrompue à examiner` | regarder `<instance>/restauration`, la déplacer, relancer |
| `une base précédente existe déjà` | section 13 |
| `aucune sortie vers Internet` en échec | **arrêter** (`compose.sh stop`), vérifier Docker et le pare-feu |

Ne jamais envoyer à l'éditeur `secrets/`, une pièce, ou une sauvegarde accompagnée de sa clé. Relire un journal technique
avant de le transmettre.

## 19. Limites connues

- La page « Sécurité » de l'installation est une notice générale. Les mentions propres au client (contact, durées, délégué à
  la protection des données) sont à diffuser par le client.
- Un seul serveur : pas de bascule automatique ; la reprise se fait par restauration.
- Pas de changement prévu des secrets internes (clés de service valables dix ans).
- Nom du projet Docker : `clairdossier`. Si `CD_PROJET` est défini, le définir de la même façon pour **tous** les scripts.
- Entre le navigateur et la façade, les échanges sont chiffrés (HTTPS). Entre les services, ils ne le sont pas : ils restent
  sur les réseaux Docker internes de ce seul serveur.
- Pas de réception d'e-mails : ni adresse de dépôt, ni boîte reliée. Un e-mail se dépose comme fichier (`.eml`). Les e-mails
  déjà importés sont conservés lors d'un transfert.
- Pas d'export de toute l'organisation dans l'application : « Tout télécharger » se fait dossier par dossier. La sauvegarde
  chiffrée, elle, contient tout.
- Les champs de recherche filtrent les titres et les noms de fichiers. La recherche dans le contenu des pièces passe par
  l'assistant : elle s'arrête avec le moteur.
- Pas de second facteur à la connexion : limiter l'accès au réseau de l'entreprise ou au VPN.
- Une ouverture refusée est inscrite au journal quand elle passe par l'application ; une lecture directe refusée par la base
  ne laisse pas de ligne.
- L'analyse peut se tromper ou oublier un élément. Chaque résultat reste à vérifier par une personne, pièce en main.
