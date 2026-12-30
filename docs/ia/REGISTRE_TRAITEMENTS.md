# Registre des activités de traitement — PROJET — non validé juridiquement

> **Mise à jour du 30/12/2026.** Aucune pièce n'est plus envoyée à Anthropic ni à une autre intelligence artificielle externe. Dans l'offre
> hébergée, la base refuse toute nouvelle analyse et plus aucun accord n'est demandé. L'analyse n'existe que dans une
> installation sur les serveurs du client, avec un moteur local. La migration
> `20261230100000_coupure_ia_externe.sql` est appliquée en production depuis le 30/12/2026 à 04:49, heure de Paris.
>
> Lignes A4, A5, B2 et B3 : **arrêtées** dans l'offre hébergée ; gardées comme traces d'un traitement passé. Les résultats
> déjà produits restent conservés avec les dossiers (A3, B1). Ligne A10 : depuis le
> 30/12/2026, l'administration ne lit plus un dossier sans accord du client ; chaque ouverture autorisée est inscrite au
> journal du client. Une intervention technique directe sur la base, elle, n'y laisse pas de trace. Ligne A12 : le site public est diffusé par **Vercel**, plus par
> GitHub (`src/data/trust.ts`). Traitements à ajouter pour une installation sur site, dans le registre **du client** :
> équipes et droits, analyse locale, journal des accès, assistance autorisée (`docs/juridique/ANALYSE_RGPD.md`, § 3.3).

**Document de travail du 28/11/2026, établi d'après le code et les textes publiés. Toutes les bases légales sont
des propositions « À CONFIRMER » par un professionnel du droit. Rien n'est signé.**

Légende : **CODE** = constaté dans le dépôt · **PUBLIÉ** = durée ou mention reprise des textes en ligne
(`src/data/legal.ts`) · **À CONFIRMER** = non vérifié ou à décider.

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
| A4 | **[ARRÊTÉ, offre hébergée, 30/12/2026]** Analyse automatique des pièces des particuliers et six documents de travail | Contrat **ou** consentement : les textes publiés disent les deux (À TRANCHER) | Idem A3 | Contenu des pièces ; résultats : résumé, tableau de bord, chronologie, dates, échéances, projets de relance | Anthropic · transfert É.-U. ; Supabase | Résultats : avec le dossier. Chez Anthropic : 30 jours par défaut, exceptions (`SOUS_TRAITANTS.md` § 3) | Acceptation unique par compte, version `ia-2026-11`, horodatée ; désactivable. AIPD : `AIPD.md` |
| A5 | **[ARRÊTÉ, offre hébergée, 30/12/2026]** Assistant : questions du titulaire sur son dossier, historique, préférences de travail | Idem A4 | Idem A3 | Questions et réponses (4 000 caractères au plus), préférences (12 au plus), analyse du dossier | Anthropic · transfert É.-U. ; Supabase | Historique supprimé avec le dossier ou le compte (suppression en cascade, CODE) ; pas de durée propre : À DÉCIDER | Dix outils fermés ; toute action demande confirmation |
| A6 | Automatisations : bilans de dossiers, alertes d'échéance, notifications dans l'espace client | Contrat | Clients | Échéances, titres et états des dossiers, texte des notifications | Supabase seulement (exécution en base, sans appel externe — CODE) | Avec le compte ; journal des exécutions : durée À DÉCIDER | Créées et suspendues par le titulaire ; abonnement vérifié à chaque exécution |
| A7 | Avis par e-mail « documents disponibles » | Contrat | Clients | Adresse e-mail ; message sans titre ni contenu de dossier (CODE) | Resend · transfert É.-U. | Chez Resend : 90 jours après la fin du compte (page officielle) ; journal d'envoi en base : À DÉCIDER | Absent des textes publiés (écart E3) |
| A8 | Contact, rendez-vous, demandes de prospects, notification interne de l'équipe | Consentement (PUBLIÉ pour le formulaire) ou mesures précontractuelles | Prospects, visiteurs | Nom, e-mail, téléphone, message | Supabase ; Resend · transfert É.-U. ; WhatsApp si la personne le choisit | Limitation de débit : 24 h (CODE) ; demandes : durée À DÉCIDER | SMS par Twilio prévu dans le code : inactif, À CONFIRMER |
| A9 | Prospection auprès de professionnels (campagne en cours) | Intérêt légitime (art. 6 § 1 f) — À CONFIRMER, avec droit d'opposition | Professionnels démarchés | Coordonnées professionnelles, score, suivi | Supabase | À DÉCIDER | Source des coordonnées et information des personnes : À CONFIRMER |
| A10 | Sécurité, journaux, administration, supervision des coûts | Intérêt légitime (PUBLIÉ) | Clients, administrateurs | Adresse IP, journaux de connexion, journal d'audit, compteurs d'usage sans contenu | Supabase | PUBLIÉ : journaux de connexion 12 mois ; journaux de l'analyse 90 jours (purge trouvée pour les bilans de santé seulement : À CONFIRMER pour le reste) | Actions d'administration journalisées ; lectures par l'assistance inscrites au journal du client depuis le 30/12/2026 ; intervention directe sur la base sans trace |
| A11 | Mesure d'audience du site public et compteur de clics de campagne | Intérêt légitime ; exemption de consentement à CONFIRMER au regard des critères de la CNIL | Visiteurs | Statistiques agrégées, sans cookie | Plausible (UE) | PUBLIÉ sur la page Sécurité : cible 25 mois, à confirmer | Espaces privés exclus |
| A12 | Diffusion du site public | Intérêt légitime | Visiteurs | Adresse IP, journaux techniques | GitHub · transfert É.-U. | Selon GitHub : non indiquée | Limite d'usage commercial : `SOUS_TRAITANTS.md` § 4 |

## B. Traitements effectués pour le compte des clients professionnels (article 30 § 2)

Catégories de clients : artisans, commerçants, TPE et PME, professions libérales, avocats, experts-comptables,
associations. Le client professionnel décide de ce qu'il dépose : il est proposé de le tenir pour responsable de
traitement du contenu de ses dossiers (À CONFIRMER, voir § 0).

| N° | Traitement | Personnes | Données | Sous-traitants ultérieurs · transferts | Durée | Remarques |
|---|---|---|---|---|---|---|
| B1 | Hébergement et organisation des dossiers et des pièces | Le client, ses salariés ; ses propres clients, salariés, fournisseurs, parties adverses, patients, adhérents | Contenu des pièces ; selon le secteur : données de santé, sanctions, infractions, appartenance syndicale, convictions (articles 9 et 10) ; pièces couvertes par un secret professionnel | Supabase (Francfort) | Durée de l'abonnement, puis restitution ou suppression (projet de contrat : 30 jours, à valider) | La base légale et l'information des personnes relèvent du client |
| B2 | **[ARRÊTÉ, offre hébergée, 30/12/2026]** Analyse automatique et six documents de travail, sur acceptation du compte | Idem B1 | Idem B1 + résultats de l'analyse | Anthropic · transfert É.-U. | Idem A4 | Contrat de sous-traitance avec le client : projet non validé (`DPA_PROJET.md`) |
| B3 | **[ARRÊTÉ, offre hébergée, 30/12/2026]** Assistant | Idem B1 | Questions, réponses, analyse | Anthropic · transfert É.-U. | Idem A5 | — |
| B4 | Automatisations et notifications | Le client et ses utilisateurs | Échéances, états, notifications | Supabase ; Resend pour l'avis par e-mail · transfert É.-U. | Idem A6 et A7 | — |

Mesures : celles du § 0. Assistance au client en cas de violation de données et pour ses propres analyses
d'impact : prévue au projet de contrat, délai de 48 heures à valider.

## C. Non en service — à inscrire avant toute activation

Connexion Gmail et Outlook ; adresse de dépôt par e-mail ; essai pour prospects ; notifications de
l'application mobile ; SMS d'alerte. Source : relevés internes (`docs/recette/ETAT_FONCTIONNALITES.md`).

## D. Points ouverts

1. Qualité de ClairDossier selon le type de client (§ 0).
2. Base légale de l'analyse automatique : contrat ou consentement (A4, A5).
3. Condition des articles 9 et 10 pour les pièces qui contiennent de telles données.
4. Durées manquantes : historique de l'assistant, journaux des automatisations et des envois, demandes de
   contact, prospection.
5. Purges automatiques : vérifier que chaque durée publiée est réellement appliquée.
6. Fondement de chaque transfert vers les États-Unis.

*Ce document n'est pas un avis juridique.*
