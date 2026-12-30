# Preuves de l'installation sur site

Modèle à remplir pour **chaque** installation, d'abord avec des données fictives. Une ligne n'est « tenue » qu'avec un
résultat daté et un fichier de preuve. Sans exécution : `à compléter`. Ne jamais recopier le résultat d'un autre serveur.

Deux niveaux, à ne pas confondre :

- **Code** : test automatique du dépôt, sur données fictives, sans serveur ni Docker. Prouve la règle, pas l'installation.
- **Serveur** : constat sur l'installation réelle. **Aucun n'a été fait au 30/12/2026.**

| Installation | |
| --- | --- |
| Serveur, système, version de Docker | à compléter |
| Version du lot, SHA-256 de l'archive | à compléter |
| Modèle | à compléter |
| Date, personne qui exécute, personne qui contrôle | à compléter |
| Dossier des fichiers de preuve | à compléter |

## Tests du code : derniers résultats

Exécutés le 30/12/2026 dans l'arbre de travail de la branche `feat/ia-locale-sur-site`, avec des modifications **non
enregistrées** dans Git : à refaire sur le commit livré, puis à dater.

| Référence | Commande | Résultat du 30/12/2026 | Commit livré |
| --- | --- | --- | --- |
| SQL | `node tests/sql/ia-locale.pglite.mjs` (variable `PGLITE_MODULE` : chemin de PGlite) | 33 réussis, 0 échoué | à compléter |
| `aucune-ia-externe` | `tests/aucune-ia-externe.test.ts` | 2 réussis sur 2, 0 échoué | à compléter |
| `coupure-ia-textes` | `tests/coupure-ia-textes.test.ts` | 6 réussis sur 6, 0 échoué | à compléter |
| `aucune-sollicitation` | `tests/aucune-sollicitation.test.ts` | 7 réussis sur 7, 0 échoué | à compléter |
| `moteur-local` | `tests/moteur-local.test.ts` | 10 réussis sur 10, 0 échoué | à compléter |
| `moteur-local-worker` | `tests/moteur-local-worker.test.ts` | 8 réussis sur 8, 0 échoué | à compléter |
| `organisation` | `tests/organisation.test.ts` | 11 réussis sur 11, 0 échoué | à compléter |
| `organisation-rendus` | `tests/organisation-rendus.test.ts` | 10 réussis sur 10, 0 échoué | à compléter |
| `assistance-intervenant` | `tests/assistance-intervenant.test.ts` | 6 réussis sur 6, 0 échoué | à compléter |
| `fichier` | `tests/fichier.test.ts` | 15 réussis sur 15, 0 échoué | à compléter |
| `fichier-client` | `tests/fichier-client.test.ts` | 4 réussis sur 4, 0 échoué | à compléter |
| `migration-organisation` | `tests/migration-organisation.test.ts` | 12 réussis sur 12, 0 échoué | à compléter |
| `installation-sur-site` | `tests/installation-sur-site.test.ts` | 3 réussis sur 3, 0 échoué | à compléter |

Les tests se lancent avec `node --import tsx --test tests/<nom>.test.ts`.

## 1. Coupure des envois vers une IA externe

| Exigence | Preuve par le code | Preuve sur serveur | Statut serveur |
| --- | --- | --- | --- |
| Aucune adresse, bibliothèque ni clé d'IA externe dans le code | `aucune-ia-externe` ; `installation-sur-site` | sans objet | sans objet |
| Un moteur hors du réseau du client est refusé, sans valeur par défaut | `moteur-local`, « hôte externe refusé » ; `moteur-local-worker`, « adresse hors du réseau du client » | sans objet | sans objet |
| Travaux en attente et en cours écartés, historique conservé | SQL, « Coupure (offre hébergée) » | base hébergée : hors de ce document | à compléter |
| Un ancien accord n'autorise plus rien ; interrupteur non réouvrable | SQL, « ancien accord », « interrupteur » | idem | à compléter |
| Aucune demande d'accord dans l'interface | `aucune-sollicitation` | parcours d'un compte neuf et d'un ancien compte, captures | à compléter |
| Moteur arrêté : analyse en attente, aucun repli vers l'extérieur | `moteur-local-worker`, « moteur en panne » | `compose.sh stop moteur`, déposer une pièce, puis `start` | à compléter |
| Le mode sur site est actif dans la base | SQL, « Installation sur site » | `verifier.sh`, ligne « installation déclarée sur site » | à compléter |

## 2. Droits

| Exigence | Preuve par le code | Preuve sur serveur | Statut serveur |
| --- | --- | --- | --- |
| Refus par défaut : ni titre, ni pièce, ni extrait | SQL, « refus par défaut » | compte membre sans droit : liste et recherche vides | à compléter |
| Droit limité au dossier et au geste | SQL, « droit « consulter » donné à l'équipe A », « chacun son droit » | un compte par droit, sur deux dossiers | à compléter |
| Accès croisé entre équipes et entre entreprises refusé | SQL, « équipe B et autre entreprise : rien » | appel direct à l'API avec le jeton d'un autre compte | à compléter |
| Retrait effectif à la requête suivante, session ouverte | SQL, « retrait en cours de session » | retrait pendant la consultation, heure relevée | à compléter |
| Fichier jamais lu avant la décision de la base | `fichier`, « refus de la base », « accès réels » | adresse directe d'une pièce, sans droit | à compléter |
| Tables protégées par RLS | sans objet | `verifier.sh`, ligne « accès aux tables protégé (RLS) » | à compléter |

## 3. Assistance temporaire

| Exigence | Preuve par le code | Preuve sur serveur | Statut serveur |
| --- | --- | --- | --- |
| Sans accord, le support ne voit rien et sa tentative est tracée | SQL, « avant tout accord » | compte d'intervenant sans accord, ligne du journal | à compléter |
| Intervenant, dossiers, motif et durée fixés par le client | SQL, « demande puis accord du client » ; `organisation-rendus`, « accord » | accord d'une heure sur un dossier fictif | à compléter |
| Autre dossier et originaux refusés | SQL, « pendant » ; `fichier`, « support » | essais depuis le compte d'intervenant | à compléter |
| Révocation à la requête suivante | SQL, « révocation en session ouverte » ; `assistance-intervenant` | révoquer pendant la lecture, heure relevée | à compléter |
| Fin automatique | SQL, « expiration automatique » | laisser finir un accord, heure relevée | à compléter |
| Pas de consultation sans trace | SQL, « trace impossible » ; `fichier`, « trace impossible ou panne » | sans objet | sans objet |

Préalable : un intervenant doit être inscrit dans la base ; aucune commande ne le fait à ce jour (README, section 11).

## 4. Hors ligne et isolement

| Exigence | Preuve par le code | Preuve sur serveur | Statut serveur |
| --- | --- | --- | --- |
| Installation sans Internet | `installation-sur-site` : aucun téléchargement chez le client | câble ou route coupés avant `installer.sh`, sortie complète conservée | à compléter |
| Réseaux internes, un seul port publié | `installation-sur-site` | `verifier.sh`, « Réseau » | à compléter |
| Chaque service échoue à sortir | contrôle présent dans `verifier.sh`, non exécuté | `verifier.sh`, lignes « aucune sortie vers Internet » | à compléter |
| Aucun paquet vers l'extérieur pendant une analyse | sans objet | capture au pare-feu du client pendant dépôt, analyse et question | à compléter |
| Dépôt, lecture, scan, synthèse, question sans Internet | `moteur-local-worker`, avec un moteur simulé | parcours complet avec le vrai modèle, réseau coupé | à compléter |
| Chemins d'administration fermés par la façade | `installation-sur-site` : liste ouverte exacte | `verifier.sh`, « Façade » | à compléter |
| Volume chiffré exigé | `installation-sur-site` | `lsblk -s` du volume ; refus constaté sur un volume non chiffré | à compléter |
| Durées, mémoire, débit | sans objet | `deploy/sur-site/mesures.json` (absent au 30/12/2026) | à compléter |

## 5. Sauvegarde, restauration, mise à jour, retour

| Exigence | Preuve par le code | Preuve sur serveur | Statut serveur |
| --- | --- | --- | --- |
| Archives chiffrées par la clé publique du client | `installation-sur-site` | `sauvegarder.sh` ; ouverture refusée sans la clé privée | à compléter |
| Restauration complète sur un serveur neuf | sans objet | `restaurer.sh`, nombre de pièces contrôlées, durée | à compléter |
| Sauvegarde altérée refusée, données en place intactes | `installation-sur-site` : contrôle avant toute action | modifier un octet d'une copie, relancer | à compléter |
| Mise à jour : dossiers, pièces, droits et journal conservés | sans objet | comptages avant et après `mettre-a-jour.sh` | à compléter |
| Échec de mise à jour : retour automatique | `installation-sur-site` : enchaînement présent | lot d'essai dont le contrôle échoue | à compléter |
| Retour demandé | même test | `mettre-a-jour.sh --retour`, puis `verifier.sh` | à compléter |
| Aucun retour arrière ne rouvre un envoi | SQL, « Retours arrière » et « anciens retours arrière rejoués » ; `installation-sur-site` | `verifier.sh` après le retour | à compléter |

## 6. Journal et effacement

| Exigence | Preuve par le code | Preuve sur serveur | Statut serveur |
| --- | --- | --- | --- |
| Intangible, lisible par le client seul, sans contenu | SQL, « Journal » | lecture d'un export | à compléter |
| Altération par le propriétaire de la base détectée | SQL, « altération par le propriétaire de la base » | sans objet | sans objet |
| Fin du journal retirée ou chaîne recalculée | **non détecté par le produit** (limite connue) | comparaison avec le dernier export gardé ailleurs | à compléter |
| Purge : ce qui est compté est ce qui est effacé | aucun test | `purger.sh` simulé puis appliqué, données fictives | à compléter |

## 7. Transfert d'une organisation

| Exigence | Preuve par le code | Preuve sur serveur | Statut serveur |
| --- | --- | --- | --- |
| Identifiants, dates, historiques et quotas conservés ; reprise ; annulation | `migration-organisation`, instances simulées | répétition complète avec une organisation de test | à compléter |

## Conclusion

| | |
| --- | --- |
| Lignes tenues, en échec, non faites | à compléter |
| Écarts acceptés, par qui, jusqu'à quand | à compléter |
| Décision de mise en service avec données réelles | à compléter (client) |
| Signature et date | à compléter |
