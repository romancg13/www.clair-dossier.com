# Droits par offre — ce que le serveur impose réellement

Établi le 29/11/2026 sur le code de production `62f010e` plus la migration
`20261201160000_plafonds_offres.sql` (non installée en production à cette date).

**Statut des preuves.** VÉRIFIÉ en local : bloc « Droits par offre » de
`tests/sql/migrations.pglite.mjs` (19 tests, PostgreSQL embarqué, toutes les migrations rejouées,
rôles réels et RLS active). NON VÉRIFIÉ ici : l'état de la base de production (aucun accès dans
ce chantier). Les valeurs de la grille sont celles que posent les migrations ; le propriétaire
peut les avoir ajustées en base (`plan_entitlements`), ce qui ne se voit pas d'ici.

Source des textes affichés : `src/data/pricing.ts` (fichier gelé, non modifié).

## 1. Les règles communes

| Droit | Ce que le serveur impose | À quel moment | Sur quelle période | Source |
|---|---|---|---|---|
| Nombre de dossiers | Le dossier est décompté une fois, pour toujours. Plafond atteint : refus `DOSSIER_QUOTA_EXCEEDED`. | À la **première validation** (sortie de l'état brouillon), dans la même transaction, sous verrou par compte. Jamais à la création d'un brouillon. | La période de facturation de l'abonnement. En facturation annuelle : chaque **mois anniversaire**. Sans abonnement mais avec dérogation : 30 jours glissants. | déclencheur `dossiers_guard` (20260919120000), fonction `dossier_entitlement` (20260918100000), registre `dossier_submissions` |
| Pages lues par l'analyse | Lecture refusée si la pièce ferait dépasser le plafond (travail mis en pause, rien n'est consommé). | Avant chaque appel au modèle, avec le nombre réel de pages. | **Mois calendaire**, y compris en facturation annuelle. | `ai_quota_allows_pages`, `ai_quota_state` (20261130160000), registre `ai_usage_ledger`, appel dans `ai-worker` |
| Actions (questions à l'assistant) | Décompte et journal en un seul appel ; plafond atteint : refus, rien n'est écrit. | Juste avant l'appel au modèle. | Mois calendaire. | `ai_consume_action` (20261118120000), journal `ai_action_events`, appel dans la fonction `assistant` |
| Réception de pièces par e-mail | Incluse ou non selon l'offre. | À la création de l'adresse, puis à **chaque** e-mail reçu. | Tant que l'offre l'inclut. | `email_inbound_included`, `create_inbound_address` (20261118130000), fonction `email-inbound` |
| Analyse automatique | Abonnement actif, acceptation du titulaire (CGV art. 6), interrupteur général ouvert pour ce compte, dossier non clos, **dossier validé**. | À l'activation et à chaque mise en file. | — | `enable_ai_processing`, `documents_ai_account_enable` (20261128120000), `ai_enqueue` et `ai_cutoff_applies` (20261130160000), `client_subscription_active` (20261126120000), `ai_jobs_dossier_valide` (20261201160000) |

Ce qui ne recrédite jamais rien (prouvé) : supprimer un dossier, le mettre à la corbeille, le
restaurer, l'archiver ; supprimer une pièce déjà lue. Un client ne peut pas supprimer un dossier
validé (policy `dossiers_delete_own`), ni écrire `submitted_at`, ni se donner une dérogation, ni
changer d'offre.

Garde-fous indépendants de l'offre : adresse e-mail vérifiée (`EMAIL_NOT_VERIFIED`), 10 validations
au plus par 10 minutes (`RATE_LIMITED`), compte suspendu ou impayé (`SUBMISSION_BLOCKED`), plafonds
de dépense de l'analyse par compte et global (réglages du worker), 30 Mo par fichier côté moteur.

## 2. Offre par offre

Lecture des tableaux : « par période » = période de facturation (mois anniversaire en annuel) ;
« par mois » = mois calendaire.

### Essentiel (`essentiel`)

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | 5 validés par période ; le 6ᵉ est refusé | `dossiers_guard` |
| Pages | 50 par mois | `ai_quota_allows_pages` |
| Actions | 0 : l'assistant refuse toute question | `ai_consume_action` |
| Réception par e-mail | non incluse | `email_inbound_included` |

### Entrepreneur (`entrepreneur`)

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | 10 validés par période ; le 11ᵉ est refusé | `dossiers_guard` |
| Pages | 150 par mois | `ai_quota_allows_pages` |
| Actions | 20 par mois | `ai_consume_action` |
| Réception par e-mail | incluse | `email_inbound_included` |

### Business PME 20 (`business-pme-20`)

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | 20 validés par période ; le 21ᵉ est refusé | `dossiers_guard` |
| Pages | 300 par mois | `ai_quota_allows_pages` |
| Actions | 50 par mois | `ai_consume_action` |
| Réception par e-mail | incluse | `email_inbound_included` |

### Business PME 50 (`business-pme-50`)

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | 50 validés par période ; le 51ᵉ est refusé | `dossiers_guard` |
| Pages | 800 par mois | `ai_quota_allows_pages` |
| Actions | 150 par mois | `ai_consume_action` |
| Réception par e-mail | incluse | `email_inbound_included` |

### Business / PME Pro (`business-pme-pro`)

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | aucun plafond | `dossier_entitlement` (limite nulle = illimité) |
| Pages | 2 000 par mois | `ai_quota_allows_pages` |
| Actions | 400 par mois | `ai_consume_action` |
| Réception par e-mail | incluse | `email_inbound_included` |

### Business / PME Premium (`business-pme-premium`)

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | aucun plafond | `dossier_entitlement` |
| Pages | 5 000 par mois | `ai_quota_allows_pages` |
| Actions | 1 000 par mois | `ai_consume_action` |
| Réception par e-mail | incluse | `email_inbound_included` |

### Business / PME personnalisée (`business-pme-sur-mesure`)

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | aucun plafond | `dossier_entitlement` |
| Pages | **aucun plafond tant qu'aucune dérogation n'est posée** (seul le plafond de dépense borne) | `ai_quota_state` |
| Actions | **aucun plafond tant qu'aucune dérogation n'est posée** | `ai_quota_state` |
| Réception par e-mail | non incluse, sauf dérogation | `email_inbound_included` |

### Compte sans abonnement

| Droit | Imposé par le serveur | Source |
|---|---|---|
| Dossiers | **aucun plafond** : création, validation et dépôt de pièces libres (CGV art. 2). Seuls l'e-mail vérifié et la limite de débit s'appliquent. | `dossier_entitlement` (`applies = false`) |
| Pages, actions | aucune analyse : activation refusée (`SUBSCRIPTION_REQUIRED`), aucune mise en file, assistant indisponible | `enable_ai_processing`, `ai_enqueue`, fonction `assistant` |
| Réception par e-mail | non incluse | `email_inbound_included` |

## 3. Selon l'état de l'abonnement

| État Stripe | Dossiers | Analyse et assistant | Réception par e-mail |
|---|---|---|---|
| `active`, `trialing` | plafond de l'offre | ouverts | selon l'offre |
| `past_due` (paiement en retard) | plafond de l'offre | **suspendus** | selon l'offre |
| `canceled`, terme payé non échu | plafond de l'offre | **suspendus** | selon l'offre |
| `unpaid`, `incomplete`, `paused` | validation **bloquée** (`SUBMISSION_BLOCKED`) ; rien n'est supprimé | suspendus | non |
| terminé (terme échu) | droits du compte sans abonnement : aucun plafond | fermés | non |

Dans tous les cas, les dossiers, les pièces, les résultats déjà produits et les exports restent
accessibles à leur titulaire.

## 4. Dérogations (`entitlement_overrides`)

Une seule dérogation active par compte, posée par le super administrateur avec un motif, datée,
avec une fin possible. Elle l'emporte sur l'offre, champ par champ :

| Mode | Effet sur les dossiers |
|---|---|
| `custom_limit` | plafond remplacé (fonctionne aussi sans abonnement, sur 30 jours glissants) |
| `bonus` | plafond de l'offre + bonus |
| `unlimited` | aucun plafond |

Colonnes facultatives : `ai_pages_month`, `ai_actions_month`, `email_inbound`. Une colonne vide
laisse la valeur de l'offre. À l'expiration, l'offre s'applique de nouveau sans autre action.
Une dérogation active ouvre aussi l'analyse à un compte sans abonnement
(`client_subscription_active`). Les comptes de l'équipe (`app_admins`) ne sont jamais plafonnés
en nombre de dossiers.

## 5. Ce qui a été corrigé (migration 20261201160000)

**Contournement par les brouillons.** Un brouillon n'est jamais décompté — c'est la règle, et elle
ne change pas. Mais rien n'empêchait un abonné de faire lire par le moteur les pièces d'autant de
brouillons qu'il voulait (l'application mobile crée ses dossiers en brouillon ; un appel direct
suffit aussi). Un abonné Essentiel pouvait donc faire analyser plus de 5 dossiers par période
sans en valider un seul.

Désormais :

1. aucun travail de lecture ou de synthèse n'est mis en file pour un dossier jamais validé,
   activé par son titulaire (`ai_jobs_dossier_valide`, déclencheur sur `ai_jobs`) ; le dépôt de la
   pièce réussit toujours et une ligne l'explique dans l'historique du dossier ;
2. à la validation, le dossier est décompté (ou refusé si le plafond est atteint) et les pièces
   déjà déposées partent en lecture (`dossiers_valide_reprise_ia`) : rien à redéposer ;
3. droit acquis conservé : les brouillons dont l'analyse était déjà activée au moment de
   l'installation continuent d'être lus (`dossier_quota_acquis`, remplie une seule fois).

Non concernés, comme pour le coupe-circuit existant : les dossiers d'essai et les activations
faites par un administrateur. Le site web n'est pas touché : il valide le dossier dès sa création.

Retour arrière : `supabase/rollback/20261201160000_plafonds_offres.down.sql` (aucune donnée
client touchée ; les pièces déposées dans un brouillon pendant que la garde était active sont
mises en file à ce moment-là ; prouvé par le test « retour arrière puis réinstallation »).

Contournements vérifiés et déjà fermés avant ce chantier : suppression puis recréation, corbeille
puis restauration, archivage, double validation, falsification de la date de validation.

Contournement **non fermé**, laissé à la décision du propriétaire : valider des dossiers avant de
s'abonner (ou entre deux abonnements), puis les faire analyser une fois abonné — voir § 6, point 15.

**Valider un brouillon.** La consigne écrite dans l'historique (« validez ce dossier pour lancer la
lecture de vos pièces ») correspond à une action réelle : bouton « Valider ce dossier » sur la page
du dossier (site, titulaire seulement) et dans l'application mobile (onglet Résumé). Un refus pour
plafond atteint est affiché en clair (`parseSubmissionError`). L'application mobile n'ayant pas pu
être compilée ici, ce bouton est à vérifier sur un appareil avant d'installer la migration.

## 6. Écarts restants entre ce que l'offre affiche et ce que le serveur impose

Aucun de ces points n'est corrigé ici : chacun demande une décision du propriétaire, ou touche un
fichier gelé.

| # | Ce qui est affiché | Ce que le serveur impose | Sens de l'écart | Décision à prendre |
|---|---|---|---|---|
| 1 | « 5 dossiers », « 10 dossiers », « 20 dossiers », « 50 dossiers », sans durée | 5 / 10 / 20 / 50 dossiers **validés par période de facturation** (par mois) | le serveur est plus généreux qu'une lecture « 5 en tout » | préciser « par mois » sur la page des tarifs et dans les CGV, ou changer la règle |
| 2 | Tableau comparatif : échéances, récapitulatif, suivi par étapes, dépôt de pièces, espace multi-dossiers, pièces téléchargeables, plusieurs dossiers en parallèle — « oui », « limité » ou « non » selon l'offre | **aucune de ces lignes n'est différenciée par offre** : tout compte, même sans abonnement, dépose, télécharge et suit ses dossiers de la même façon | le serveur donne plus que l'affichage aux petites offres | aligner l'affichage sur le produit, ou développer les limites |
| 3 | « 1 utilisateur » | un abonnement est rattaché à un seul compte (le titulaire). Depuis `20261201120000`, le titulaire peut inviter des collaborateurs (éditeur ou lecteur) sur SES dossiers : 0 / 1 / 4 / 4 / 14 / illimité selon l'offre (`plan_entitlements.member_seats`). Données, plafonds de dossiers, pages, actions et budget restent ceux du titulaire ; un collaborateur ne valide aucun dossier | l'affichage « 1 utilisateur » n'est plus exact pour les offres à partir d'Entrepreneur. `QUOTAS_IA.md` mentionne encore 2 / 5 / 15 utilisateurs : document à mettre à jour | afficher le nombre de collaborateurs par offre, ou ne pas installer `20261201120000` |
| 4 | Niveaux de support (e-mail, prioritaire, dédié) | rien (hors logiciel) | sans objet côté serveur | — |
| 5 | Pages et actions par mois | imposés, mais **non affichés** sur la page des tarifs | le client ne voit le plafond qu'une fois abonné (panneau d'analyse du dossier) | publier la grille (`QUOTAS_IA.md`, proposition toujours « à valider ») |
| 6 | Essentiel : assistant | 0 action : toute question est refusée | à dire clairement dans l'offre | idem 5 |
| 7 | Offre personnalisée : « sur devis » | aucun plafond de pages ni d'actions sans dérogation ; réception par e-mail non incluse sans dérogation | ouvert par défaut pour les pages, fermé pour l'e-mail | poser la dérogation à la signature de chaque contrat |
| 8 | Compte gratuit (CGV art. 2 : créer des dossiers et déposer des pièces) | aucun plafond de dossiers ni de stockage ; un ancien abonné retrouve ces droits à l'échéance | un compte gratuit valide plus de dossiers qu'un abonné Essentiel (sans analyse) | projet de réécriture de l'art. 2 dans `REMISE.md` : à trancher |
| 9 | — | brouillons : nombre et pièces non plafonnés (même droit que le compte gratuit) ; seule l'analyse exige la validation | cohérent avec le point 8 | suit la décision du point 8 |
| 10 | — | abonnement dont l'offre n'est pas reconnue (prix Stripe non rattaché) : aucun plafond de dossiers, de pages ni d'actions (« on n'invente pas de limite ») ; seuls les plafonds de dépense bornent | ouvert par défaut | faire remonter une alerte quand `plan_id` est vide (rapprochement quotidien) |
| 11 | — | paiement en retard ou résiliation immédiate : l'analyse s'arrête tout de suite, alors que le plafond de dossiers et la réception par e-mail restent ouverts jusqu'au terme | incohérence mineure entre fonctions | choisir une seule règle de grâce |
| 12 | — | un dossier validé peut être renommé et vidé pour servir à une autre affaire sans nouveau décompte | limite du décompte par dossier | acceptable tant que les pages restent plafonnées |
| 13 | — | assistant sur un brouillon : il répond sans analyse (titre, liste des pièces, échéances) et la question est décomptée comme une action | sans effet sur les plafonds | — |
| 14 | — | stockage : aucun quota (25 Mo par fichier côté site, 30 Mo côté moteur) | à décider séparément | — |
| 15 | « 5 dossiers » (etc.) | un dossier validé **avant** l'abonnement (compte gratuit, ou entre deux abonnements) n'est jamais décompté de la période en cours, mais devient analysable dès l'abonnement : rejoué, 8 dossiers validés gratuitement + 5 validés dans la période = 13 dossiers analysés sur la première période d'une offre à 5 ; seul le 14ᵉ est refusé. Les pages du mois (50 pour Essentiel) et le budget bornent la dépense | le serveur donne plus que « 5 dossiers » ; le point 8 (« sans analyse ») cesse d'être vrai dès l'abonnement | **à trancher par le propriétaire** : (a) décompter ces dossiers à l'activation de l'analyse — demande de garder l'historique des périodes payées, absent aujourd'hui (la table `subscriptions` ne connaît que la période en cours) ; ou (b) assumer l'écart. Tant que rien n'est décidé : règle inchangée, décrite par le test « écart connu : dossiers validés AVANT l'abonnement » |

## 7. Rejouer les preuves

```
node tests/sql/migrations.pglite.mjs
```

Bloc « Droits par offre » : grille des sept offres ; une preuve par offre (dossiers, pages,
actions, e-mail) ; compte sans abonnement ; fin d'abonnement ; paiement en retard et impayé ;
facturation annuelle ; dérogations ; contournements ; brouillons ; droit acquis ; retour arrière.
