# Politique de confidentialité : PROJET de nouvelle rédaction

**Statut au 30/12/2026 : projet, non publié, non validé.** Le texte en ligne garde ses bases légales et ses
engagements. Il est seulement précédé d'informations datées. Ce document n'est pas un avis juridique et ne déclare
aucune conformité. Raisonnement et sources : `ANALYSE_RGPD.md`.

Les passages entre crochets sont des décisions ou des faits qui manquent.

Les passages sur les équipes, les droits et l'assistance décrivent l'offre hébergée **après** l'application des quatre
migrations `20261230100000` à `20261230130000`. Avant, ils seraient faux.

## 1. Ce qui changerait

- L'analyse par Anthropic sort des traitements actuels et passe dans une rubrique « Traitements terminés ».
- Offre hébergée et installation sur les serveurs du client sont séparées partout.
- Le rôle de ClairDossier est dit pour chaque cas : responsable ou sous-traitant.
- Les bases légales sont données finalité par finalité.
- L'accès de l'assistance est décrit tel qu'il est.
- Les personnes citées dans les pièces sont mentionnées.

## 2. Rédaction proposée

> ### Qui est responsable de vos données
>
> Roman Gomes, entrepreneur individuel (SIREN 105 490 734), Château-Gombert, 13013 Marseille.
> Contact : contact.clairdossier@icloud.com. [Délégué à la protection des données : À CONFIRMER, désigné ou non requis.]
>
> - Pour votre compte, votre abonnement, vos demandes et la sécurité du site, ClairDossier est **responsable du
>   traitement**.
> - Pour le contenu des dossiers d'un client professionnel, ce client est responsable du traitement. ClairDossier
>   agit comme **sous-traitant**, selon un contrat. [À VALIDER]
> - Pour une installation sur les serveurs du client, le client est responsable du traitement et ClairDossier ne
>   détient pas les dossiers. ClairDossier devient sous-traitant s'il reçoit un accès pour l'assistance. [À VALIDER]
>
> ### Offre hébergée : ce que nous traitons
>
> | Finalité | Données | Base légale [À VALIDER] | Durée |
> |---|---|---|---|
> | Créer et gérer votre compte | Identité, e-mail, téléphone facultatif, activité, structure, mot de passe haché | Contrat | Durée du contrat, puis 12 mois |
> | Conserver et organiser vos dossiers | Informations saisies, pièces, documents de travail déjà produits | Contrat | Durée du contrat ; copie sous 30 jours sur demande, puis suppression ou anonymisation |
> | Rappels, bilans et alertes que vous programmez | Échéances, états, notifications | Contrat | Avec le dossier ou le compte |
> | Facturer | Identité, offre, factures ; le moyen de paiement reste chez Stripe | Contrat, puis obligation légale | 10 ans |
> | Vous envoyer les e-mails du Service | Adresse e-mail, message sans contenu de dossier | Contrat | [À FIXER] |
> | Répondre à vos demandes | Coordonnées, message | [Consentement, comme aujourd'hui, ou mesures précontractuelles] | [À FIXER] |
> | Vous assister | Données nécessaires à votre demande ; contenu d'un dossier seulement avec votre accord | Contrat | Accès : 48 heures au plus. Échanges : [À FIXER] |
> | Gérer les équipes et les droits par dossier | Nom, e-mail, équipe, droits accordés | Contrat | [À FIXER] |
> | Tenir le journal des accès | Nom, action, date, référence du dossier ou de la pièce ; jamais le contenu | Intérêt légitime | [À FIXER : aucune purge n'est programmée à ce jour] |
> | Protéger le Service | Adresse IP, journaux de connexion et d'administration | Intérêt légitime | Journaux de connexion : 12 mois |
> | Mesurer l'audience du site public, sans cookie | Statistiques agrégées | Intérêt légitime | [25 mois au plus, à confirmer] |
>
> ### Intelligence artificielle
>
> **Offre hébergée.** Depuis le 30 décembre 2026, aucune pièce ni aucun contenu de dossier n'est envoyé à une
> intelligence artificielle externe. Aucune nouvelle analyse automatique n'est lancée. Les documents de travail déjà
> produits restent dans vos dossiers. Vous pouvez en demander l'effacement.
>
> **Installation sur les serveurs du client.** L'analyse est faite par un moteur local, sur ces serveurs. ClairDossier
> ne reçoit ni les pièces ni les résultats. Chaque résultat cite ses sources, signale ce qui est incertain et doit être
> vérifié par une personne. Aucune décision n'est prise automatiquement.
>
> ### Qui reçoit vos données (offre hébergée)
>
> - Supabase : base de données, connexion, stockage des pièces, à Francfort.
> - Stripe : paiement.
> - Resend : envoi des e-mails, sans pièce ni contenu de dossier.
> - Vercel : diffusion du site public, journaux techniques.
> - Plausible : mesure d'audience sans cookie.
> - WhatsApp : seulement si vous choisissez ce canal.
> - Les personnes que vous invitez, selon les droits réglés pour chaque dossier.
> - Les personnes habilitées par ClairDossier. Par défaut, l'application leur montre votre compte et un suivi sans
>   contenu : numéro, statut, dates et nombre de pièces. Pour consulter un dossier, il leur faut votre accord, donné à
>   une personne nommée, pour un motif, des dossiers et une durée de 48 heures au plus. Vous pouvez le retirer à tout
>   moment. Ces consultations sont inscrites à votre journal.
> - Limite : ClairDossier administre la base de données et le stockage chez son hébergeur. Une intervention technique
>   exceptionnelle reste possible hors de l'application, sans cet accord et sans trace dans votre journal.
>   [Règles écrites et trace séparée de ces interventions : À ÉTABLIR.]
>
> Dans une installation sur les serveurs du client, ces prestataires ne reçoivent pas les dossiers. [À VALIDER pour
> chaque installation : envoi d'e-mails, sauvegardes et mises à jour choisis par le client.]
>
> ### Transferts hors de l'Union européenne
>
> - Vercel, Resend et Stripe peuvent traiter des données aux États-Unis. [Garantie de chaque transfert À CONFIRMER
>   sur le contrat du compte : décision d'adéquation ou clauses contractuelles types.]
> - Les pièces des dossiers sont stockées à Francfort. [Accès éventuel depuis un pays tiers par l'assistance de
>   Supabase : À CONFIRMER dans son accord de traitement.]
>
> ### Personnes citées dans les pièces
>
> Les pièces peuvent parler d'autres personnes : client, salarié, partie adverse. Le client professionnel est chargé de
> les informer, sauf exception prévue par le RGPD, par exemple le secret professionnel. ClairDossier l'aide à répondre à
> leurs demandes. [Cas des clients particuliers : À VALIDER.]
>
> ### Vos droits
>
> Accès, rectification, effacement, limitation, portabilité, opposition. Si un traitement repose sur votre
> consentement, vous pouvez le retirer à tout moment. Écrivez à contact.clairdossier@icloud.com : réponse sous un mois.
> Vous pouvez aussi saisir la CNIL (www.cnil.fr).
>
> ### Traitements terminés
>
> Du 28 novembre 2026 au 30 décembre 2026 [dates exactes de mise en ligne À CONFIRMER], les comptes qui l'avaient accepté
> ont pu faire analyser des pièces par Anthropic, aux États-Unis, sous clauses contractuelles types. D'après ses
> engagements publics, consultés le 28/11/2026, Anthropic supprime ces données sous 30 jours, sauf exceptions prévues par
> ses conditions, et n'en entraîne pas ses modèles. Nous gardons la trace des acceptations comme preuve
> [durée À FIXER].

## 3. Décisions et faits qui manquent

1. Rôle de ClairDossier par type de client (voir `ANALYSE_RGPD.md`, § 2).
2. Base légale de chaque finalité, surtout le formulaire de contact et l'analyse passée.
3. Durées : preuves d'acceptation, assistance, demandes de contact, journaux d'envoi, journal des accès. Ce journal
   garde le nom des personnes et ses lignes restent après la suppression du compte : durée et purge à décider.
4. Garantie de transfert effectivement signée pour Resend, Stripe et Vercel.
5. Délai pendant lequel des données peuvent encore exister chez Anthropic : prendre la **dernière** transmission réelle,
   lue dans le registre d'usage, puis ajouter 30 jours. Demander une confirmation écrite au fournisseur.
6. Date réelle de l'arrêt en production. Si elle diffère du 30/12/2026, corriger tous les textes
   (`COUPURE_IA` dans `src/data/trust.ts`, puis recherche de « 30 décembre 2026 »).
