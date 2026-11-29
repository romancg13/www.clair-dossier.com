# Registre des activités de traitement — PROJET — non validé juridiquement

**Document de travail du 28/11/2026, établi d'après le code et les textes publiés. Toutes les bases légales sont
des propositions « À CONFIRMER » par un professionnel du droit. Rien n'est signé.**

Légende : **CODE** = constaté dans le dépôt · **PUBLIÉ** = durée ou mention reprise des textes en ligne
(`src/data/legal.ts`) · **À CONFIRMER** = non vérifié ou à décider.

**Complément du 29/11/2026** : sections A bis et B bis (traitements ajoutés par la branche, commit `0f7b18a`,
**non installés en production**), points ouverts 7 à 12. Les lignes existantes n'ont pas été réécrites.

## 0. Cadre

- **Texte.** RGPD, article 30 : le responsable tient un registre (finalités, catégories de personnes et de
  données, destinataires, transferts, délais d'effacement, mesures de sécurité) ; le sous-traitant tient le
  sien. La dispense des organismes de moins de 250 salariés ne joue pas si le traitement n'est pas occasionnel
  ou porte sur des données sensibles ou relatives à des infractions
  ([CNIL, RGPD chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4), consulté le
  28/11/2026). Ici les traitements sont permanents : **registre à tenir**.
- **Responsable (PUBLIÉ).** Roman Gomes, entrepreneur individuel, SIREN 105 490 734, Château-Gombert,
  13013 Marseille — contact.clairdossier@icloud.com. Délégué à la protection des données : aucun désigné ;
  obligation de désignation À CONFIRMER.
- **Qualité de ClairDossier — À TRANCHER.** La politique de confidentialité présente ClairDossier comme
  responsable de traitement ; le projet de contrat (`DPA_PROJET.md`) le présente comme sous-traitant de ses
  clients professionnels pour le contenu des dossiers. Proposition : **partie A** (responsable) pour ses propres
  données et pour les dossiers des particuliers ; **partie B** (sous-traitant, article 30 § 2) pour le contenu
  des dossiers des clients professionnels.
- **Destinataires et transferts** : détail dans `SOUS_TRAITANTS.md`. « Transfert É.-U. » ci-dessous renvoie à ce
  document ; le fondement exact de chaque transfert reste À CONFIRMER.
- **Mesures communes (CODE).** Accès limité au titulaire par des règles en base, testé avec deux comptes ;
  stockage privé et liens signés de courte durée ; chiffrement en transit ; secrets côté serveur ; journal des
  actions d'administration ; plafonds de dépense et arrêt d'urgence. Non fait : test de restauration d'une
  sauvegarde. Chiffrement au repos : affirmé par l'hébergeur, À CONFIRMER sur sa documentation.

## A. Traitements dont ClairDossier est responsable

| N° | Traitement et finalité | Base légale proposée (À CONFIRMER) | Personnes | Données | Destinataires · transferts | Durée | Remarques |
|---|---|---|---|---|---|---|---|
| A1 | Compte et connexion | Contrat (art. 6 § 1 b) | Clients, utilisateurs | Nom, prénom, e-mail, téléphone facultatif, activité, structure, mot de passe haché | Supabase (Francfort) ; Resend pour l'e-mail de confirmation · transfert É.-U. (Resend) | PUBLIÉ : durée du contrat + 12 mois | Purge automatique non trouvée dans le code : À CONFIRMER |
| A2 | Abonnement, paiement, facturation | Contrat ; obligation légale pour les pièces comptables (art. 6 § 1 c) | Clients | Identité, e-mail, offre, état de l'abonnement ; moyen de paiement chez Stripe seulement | Stripe · transfert É.-U. (Stripe, LLC) ; Supabase (reflet de l'abonnement) | PUBLIÉ : 10 ans pour la facturation | Stripe est aussi responsable pour la fraude et ses propres obligations |
| A3 | Dossiers et pièces des **particuliers** : dépôt, classement, consultation | Contrat | Clients particuliers ; **tiers cités dans les pièces** | Tout ce que contiennent les pièces : identité, coordonnées, montants, dates ; possiblement santé, infractions, vie familiale | Supabase (Francfort) | PUBLIÉ : durée du contrat, copie sous 30 jours sur demande, puis suppression ou anonymisation | Articles 9 et 10 : condition À CONFIRMER. Information des tiers (art. 14) : À CONFIRMER |
| A4 | Analyse automatique des pièces des particuliers et six documents de travail | Contrat **ou** consentement : les textes publiés disent les deux (À TRANCHER) | Idem A3 | Contenu des pièces ; résultats : résumé, tableau de bord, chronologie, dates, échéances, projets de relance | Anthropic · transfert É.-U. ; Supabase | Résultats : avec le dossier. Chez Anthropic : 30 jours par défaut, exceptions (`SOUS_TRAITANTS.md` § 3) | Acceptation unique par compte, version `ia-2026-11`, horodatée ; désactivable. AIPD : `AIPD.md` |
| A5 | Assistant : questions du titulaire sur son dossier, historique, préférences de travail | Idem A4 | Idem A3 | Questions et réponses (4 000 caractères au plus), préférences (12 au plus), analyse du dossier | Anthropic · transfert É.-U. ; Supabase | Historique supprimé avec le dossier ou le compte (suppression en cascade, CODE) ; pas de durée propre : À DÉCIDER | Dix outils fermés ; toute action demande confirmation |
| A6 | Automatisations : bilans de dossiers, alertes d'échéance, notifications dans l'espace client | Contrat | Clients | Échéances, titres et états des dossiers, texte des notifications | Supabase seulement (exécution en base, sans appel externe — CODE) | Avec le compte ; journal des exécutions : durée À DÉCIDER | Créées et suspendues par le titulaire ; abonnement vérifié à chaque exécution |
| A7 | Avis par e-mail « documents disponibles » | Contrat | Clients | Adresse e-mail ; message sans titre ni contenu de dossier (CODE) | Resend · transfert É.-U. | Chez Resend : 90 jours après la fin du compte (page officielle) ; journal d'envoi en base : À DÉCIDER | Absent des textes publiés (écart E3) |
| A8 | Contact, rendez-vous, demandes de prospects, notification interne de l'équipe | Consentement (PUBLIÉ pour le formulaire) ou mesures précontractuelles | Prospects, visiteurs | Nom, e-mail, téléphone, message | Supabase ; Resend · transfert É.-U. ; WhatsApp si la personne le choisit | Limitation de débit : 24 h (CODE) ; demandes : durée À DÉCIDER | SMS par Twilio prévu dans le code : inactif, À CONFIRMER |
| A9 | Prospection auprès de professionnels (campagne en cours) | Intérêt légitime (art. 6 § 1 f) — À CONFIRMER, avec droit d'opposition | Professionnels démarchés | Coordonnées professionnelles, score, suivi | Supabase | À DÉCIDER | Source des coordonnées et information des personnes : À CONFIRMER |
| A10 | Sécurité, journaux, administration, supervision des coûts | Intérêt légitime (PUBLIÉ) | Clients, administrateurs | Adresse IP, journaux de connexion, journal d'audit, compteurs d'usage sans contenu | Supabase | PUBLIÉ : journaux de connexion 12 mois ; journaux de l'analyse 90 jours (purge trouvée pour les bilans de santé seulement : À CONFIRMER pour le reste) | Accès administrateur limité et journalisé |
| A11 | Mesure d'audience du site public et compteur de clics de campagne | Intérêt légitime ; exemption de consentement à CONFIRMER au regard des critères de la CNIL | Visiteurs | Statistiques agrégées, sans cookie | Plausible (UE) | PUBLIÉ sur la page Sécurité : cible 25 mois, à confirmer | Espaces privés exclus |
| A12 | Diffusion du site public | Intérêt légitime | Visiteurs | Adresse IP, journaux techniques | GitHub · transfert É.-U. | Selon GitHub : non indiquée | Limite d'usage commercial : `SOUS_TRAITANTS.md` § 4 |

## A bis. Traitements ajoutés le 29/11/2026 — non installés en production

Source : migrations `20261201120000` à `20261201170000`, fonction `push-send`, `public/sw.js`, fonction
`delete-account`. Détail, mesures et risques : `AIPD.md`, § 6 bis. Rappel du contenu du registre — RGPD,
article 30 § 1 : finalités, catégories de personnes et de données, destinataires, transferts, délais
d'effacement, mesures de sécurité ([CNIL, RGPD chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4),
relu le 29/11/2026).

| N° | Traitement et finalité | Base légale proposée (À CONFIRMER) | Personnes | Données | Destinataires · transferts | Durée | Mesures · remarques |
|---|---|---|---|---|---|---|---|
| A13 | **Collaborateurs** : le titulaire invite des personnes à travailler sur ses dossiers (lecteur ou éditeur) ; journal de l'auteur réel | Contrat avec le titulaire (art. 6 § 1 b) ; pour l'adresse de l'invité avant son inscription : intérêts légitimes (f) | Titulaires ; collaborateurs invités ; tiers cités dans les pièces | Adresse e-mail de l'invité, rôle, état, dates, auteur d'une révocation ; auteur de chaque dépôt et de chaque ligne du journal ; contenu des dossiers rendu visible au collaborateur | **Les collaborateurs** (nouveaux destinataires du contenu des dossiers) ; Supabase. Aucun e-mail. Anthropic inchangé : la pièce d'un collaborateur est lue sous l'acceptation et le budget du **titulaire** · transfert É.-U. (Anthropic) | Adhésion révoquée et invitation en attente : pas de purge, **À DÉCIDER** ; auteur effacé si son compte est supprimé | Accès revérifié à chaque requête ; perte d'accès immédiate ; abonnement, facturation, assistant, corbeille, suppression fermés. Information du collaborateur : écart E17 |
| A14 | **Notifications poussées** : prévenir sur l'appareil qu'un bilan, une échéance ou des documents attendent | Consentement (a) ou contrat (b) ; inscription sur le terminal : exemption à confirmer | Clients, collaborateurs qui l'activent | Adresse d'abonnement de l'appareil, deux clés publiques, type de navigateur, dates, compteur d'échecs. Message : titre fixe, phrase générique, lien interne — **aucun contenu de dossier** | Service de push du navigateur : Google, Mozilla, Apple ou Microsoft · **transfert hors UE possible** (`SOUS_TRAITANTS.md` § 1 bis) ; Supabase | Jusqu'à désactivation, **déconnexion**, expiration signalée, autre compte sur l'appareil ou suppression du compte ; pas de durée maximale : **À DÉCIDER**. Message non remis : 24 h au plus chez le service de push (durée demandée) | Message chiffré pour l'appareil ; liste fermée de services ; 10 appareils par compte ; absent des textes publiés (écart E21) |
| A15 | **Synthèses partielles** des dossiers très volumineux (`ai_synthesis_parts`) | Celle de l'analyse (A4) | Idem A3 | Synthèse par lot de pièces, empreinte du lot, modèle, jetons, coût | Supabase ; Anthropic (déjà destinataire de la synthèse) · transfert É.-U. | Avec le dossier ; lots inutiles effacés à la synthèse suivante | Table réservée au serveur ; chaque lot inscrit au registre de consommation |
| A16 | **Empreintes de fichiers** : ne pas lire deux fois le même fichier dans un compte ; réservation pendant une lecture | Contrat (b) ou intérêts légitimes (f) | Clients | Empreinte SHA-256 du contenu d'une pièce ; réservation (compte, empreinte, pièce) | Supabase seulement ; rien n'est envoyé à un prestataire | Empreinte : avec la pièce. Réservation : fin de la lecture, 10 minutes au plus si oubliée | **Jamais de rapprochement entre comptes** ; tables réservées au serveur |
| A17 | **Recherche sur tous les dossiers** du titulaire | Contrat (b) | Clients ; tiers cités dans les analyses | Titres, échéances, résumés et éléments des analyses publiées (4 000 lignes au plus) | Aucun : recherche faite dans le navigateur, **sans appel à un modèle** | Aucune conservation nouvelle ; le mot cherché n'est pas enregistré | Droits de l'appelant ; corbeille et analyses non publiées exclues |
| A18 | **Demandes de devis** pour des prestations complémentaires | Mesures précontractuelles à la demande de la personne (b) | Clients connectés | Compte demandeur (coordonnées **déjà connues**), services choisis, modalité, **message libre** (2 000 caractères), statut, dates | Administration de ClairDossier (console) ; Supabase. Aucun e-mail ni SMS | Avec le compte ; durée propre **À DÉCIDER** | 5 demandes par 24 h ; écriture par fonctions ; migration lue hors commit, à relire |
| A19 | **Fichiers partagés vers l'application** (Android, application installée) | Contrat (b) ; stockage sur le terminal : exemption à confirmer | Utilisateurs de l'application installée | Les fichiers partagés (20 fichiers, 200 Mo au plus) | Aucun : gardés **dans le navigateur de l'utilisateur** jusqu'au choix du dossier | Effacés à la lecture, après un dépôt réussi et à la déconnexion ; non valables après 30 minutes, effacés au réveil suivant de l'application | Jamais dans le cache hors connexion ; un seul partage à la fois |
| A20 | **Suppression du compte par son titulaire** (« Mon compte ») : exercice du droit à l'effacement | Obligation légale (c) : réponse à une demande d'effacement — À CONFIRMER | Clients, collaborateurs | Identifiant du compte ; tout ce que le compte contient est effacé | Supabase | Immédiat : fichiers d'abord, compte ensuite ; les tables liées suivent par cascade. Restent : pièces comptables chez Stripe (A2), sauvegardes de l'hébergeur (durée À CONFIRMER) | Mot de confirmation ; identité tirée du jeton seulement ; **l'abonnement Stripe n'est pas résilié** par la suppression (dit à l'écran) : écart E20 |

## B. Traitements effectués pour le compte des clients professionnels (article 30 § 2)

Catégories de clients : artisans, commerçants, TPE et PME, professions libérales, avocats, experts-comptables,
associations. Le client professionnel décide de ce qu'il dépose : il est proposé de le tenir pour responsable de
traitement du contenu de ses dossiers (À CONFIRMER, voir § 0).

| N° | Traitement | Personnes | Données | Sous-traitants ultérieurs · transferts | Durée | Remarques |
|---|---|---|---|---|---|---|
| B1 | Hébergement et organisation des dossiers et des pièces | Le client, ses salariés ; ses propres clients, salariés, fournisseurs, parties adverses, patients, adhérents | Contenu des pièces ; selon le secteur : données de santé, sanctions, infractions, appartenance syndicale, convictions (articles 9 et 10) ; pièces couvertes par un secret professionnel | Supabase (Francfort) | Durée de l'abonnement, puis restitution ou suppression (projet de contrat : 30 jours, à valider) | La base légale et l'information des personnes relèvent du client |
| B2 | Analyse automatique et six documents de travail, sur acceptation du compte | Idem B1 | Idem B1 + résultats de l'analyse | Anthropic · transfert É.-U. | Idem A4 | Contrat de sous-traitance avec le client : projet non validé (`DPA_PROJET.md`) |
| B3 | Assistant | Idem B1 | Questions, réponses, analyse | Anthropic · transfert É.-U. | Idem A5 | — |
| B4 | Automatisations et notifications | Le client et ses utilisateurs | Échéances, états, notifications | Supabase ; Resend pour l'avis par e-mail · transfert É.-U. | Idem A6 et A7 | — |

Mesures : celles du § 0. Assistance au client en cas de violation de données et pour ses propres analyses
d'impact : prévue au projet de contrat, délai de 48 heures à valider.

### B bis. Ajouts du 29/11/2026 — non installés en production

| N° | Traitement | Personnes | Données | Sous-traitants ultérieurs · transferts | Durée | Remarques |
|---|---|---|---|---|---|---|
| B5 | Accès des collaborateurs du client à ses dossiers | Le client, ses collaborateurs ; personnes citées dans les pièces | Idem B1 ; adresse et rôle des collaborateurs ; auteur des dépôts | Supabase (Francfort) ; Anthropic pour les pièces déposées, sous l'acceptation du client · transfert É.-U. | Idem A13 | Le client choisit et habilite ses collaborateurs : à écrire au contrat de sous-traitance (`DPA_PROJET.md`) |
| B6 | Notifications poussées aux utilisateurs du client | Le client et ses collaborateurs | Idem A14, sans contenu de dossier | Service de push du navigateur · transfert hors UE possible | Idem A14 | — |
| B7 | Synthèses partielles, empreintes, recherche | Idem B1 | Idem A15 à A17 | Idem B2 | Idem A15 à A17 | — |

## C. Non en service — à inscrire avant toute activation

Connexion Gmail et Outlook ; adresse de dépôt par e-mail ; essai pour prospects ; notifications de
l'application mobile ; SMS d'alerte. Source : relevés internes (`docs/recette/ETAT_FONCTIONNALITES.md`).

Précision du 29/11/2026 : les notifications poussées de l'application installable (navigateur) sont décrites en
A14 ; celles de l'application mobile native (`device_push_tokens`) restent ici. Les traitements A13 à A20 ne
sont pas en service non plus : ils attendent la validation de la démonstration et les décisions D9 à D15
(`CONFORMITE_ECARTS.md`).

## D. Points ouverts

1. Qualité de ClairDossier selon le type de client (§ 0).
2. Base légale de l'analyse automatique : contrat ou consentement (A4, A5).
3. Condition des articles 9 et 10 pour les pièces qui contiennent de telles données.
4. Durées manquantes : historique de l'assistant, journaux des automatisations et des envois, demandes de
   contact, prospection.
5. Purges automatiques : vérifier que chaque durée publiée est réellement appliquée.
6. Fondement de chaque transfert vers les États-Unis.
7. Collaborateurs : qualité (personnes agissant sous l'autorité du client, ou destinataires) ; information du
   collaborateur ; durée des adhésions révoquées et des invitations en attente (A13, B5).
8. Services de push des navigateurs : sous-traitants, destinataires ou tiers ; fondement du transfert (A14).
9. Durée de conservation des abonnements d'appareil et des demandes de devis (A14, A18).
10. Suppression du compte : sort de l'abonnement en cours ; durée des sauvegardes de l'hébergeur (A20).
11. Stockage sur le terminal (abonnement push, fichiers partagés) : exemption de consentement à confirmer.
12. `20261130170000` (empreintes) : état en production à confirmer (A16).

*Ce document n'est pas un avis juridique.*
