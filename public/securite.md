---
title: "Sécurité & centre de confiance ClairDossier"
description: "Sous-traitants nommés, localisation et durées de conservation, secret professionnel, continuité, DPA sur demande, journal daté des changements de sécurité."
lastUpdate: 2026-12-30
url: https://www.clair-dossier.com/securite/
---

# Sécurité & centre de confiance

Ce centre de confiance expose ce que nous faisons concrètement : chiffrement, isolation par utilisateur, sous-traitants nommés, durées de conservation et journal des changements. Ce que nous ne pouvons pas encore prouver est marqué « À CONFIRMER » — jamais maquillé.

*Dernière mise à jour : 2026-12-30*

## Ce qui est en place

- Connexion chiffrée (HTTPS) entre le navigateur et l'application ; données chiffrées au repos côté hébergeur.
- Isolation des données par utilisateur appliquée en base (Row Level Security) — y compris pour le stockage des pièces (bucket privé ; droit vérifié à chaque ouverture).
- Équipes et droits par dossier, refusés par défaut ; assistance seulement avec l'accord du client, pour une durée limitée.
- Accès à l'espace par authentification (compte confirmé par e-mail).
- Depuis le 30 décembre 2026, aucune pièce n'est envoyée à une intelligence artificielle externe et l'offre hébergée ne lance plus d'analyse automatique.
- Aucun envoi d'un dossier à un tiers par le service : l'utilisateur le transmet lui-même.

## La confidentialité de vos données

### Stockage et analyse

**Offre hébergée**

- Vos dossiers et vos pièces sont conservés chez Supabase, à Francfort (Union européenne), dans un stockage privé.
- Depuis le 30 décembre 2026, aucune pièce n’est envoyée à une intelligence artificielle externe. Aucune nouvelle analyse automatique n’est lancée.
- Vos dossiers, vos pièces et les résultats déjà produits restent accessibles.

**Installation sur les serveurs du client**

- Les dossiers et les pièces sont conservés sur les serveurs du client. L’analyse y est faite par un moteur local.
- Si ce moteur n’est pas disponible, l’application affiche « Analyse locale indisponible ». Rien n’est envoyé ailleurs.
- Chaque résultat cite ses sources, signale ce qui est incertain et reste à vérifier par une personne.
- La distribution a été installée et essayée hors ligne sur un serveur d’essai, avec des données fictives. Sa mise en service chez un client se décide au cas par cas.

### Droits d’accès

**Offre hébergée**

- Par défaut, aucun autre client ne voit vos dossiers. La base de données l’impose, y compris pour les pièces.
- Dans « Mon compte », vous invitez des collaborateurs et créez des équipes. Pour chaque dossier, vous accordez les droits un par un : consulter, ajouter, modifier, télécharger, partager, supprimer, gérer.
- Sans droit accordé, l’accès est refusé. Un retrait vaut dès la requête suivante ; un fichier déjà téléchargé ne peut pas être repris.
- Si vous nommez un administrateur, il voit l’intitulé de vos dossiers et peut régler tous ces droits, y compris les siens.
- Votre journal enregistre les changements d’équipe et de droits, les pièces ouvertes ou téléchargées par vos collaborateurs et les gestes de l’assistance, sans le contenu des pièces. Vos propres lectures n’y figurent pas, ni les ajouts et modifications de vos collaborateurs. Dans l’offre hébergée, ClairDossier administre la base qui le contient.

**Installation sur les serveurs du client**

- Les équipes et les droits par dossier s’y appliquent aussi. Les pièces ouvertes ou téléchargées par les collaborateurs sont inscrites au journal ; la simple ouverture d’un dossier ne l’est pas.
- Sans droit accordé, l’accès est refusé.
- Le client décide qui administre la base de données, le stockage et les sauvegardes.

### Assistance

**Offre hébergée**

- Par défaut, l’équipe ClairDossier ne voit ni le titre, ni les réponses, ni les pièces de vos dossiers. Elle voit votre compte et un suivi sans contenu : numéro, statut, dates et nombre de pièces.
- Pour consulter un dossier, l’assistance doit avoir votre accord : une personne nommée, un motif, des dossiers choisis et une durée de 48 heures au plus. Vous pouvez retirer cet accès à tout moment.
- Cette personne voit alors le titre, les échéances, les résultats déjà publiés et les pièces, page par page. L’application ne lui remet pas le fichier d’origine et ne lui propose aucun export.
- Chaque dossier et chaque page de pièce ouverts par l’assistance sont inscrits à votre journal, comme les ouvertures refusées dans l’application.
- Limite à connaître : ClairDossier administre la base de données et le stockage chez son hébergeur. Une intervention technique exceptionnelle reste donc possible hors de l’application, sans cet accord et sans trace dans votre journal. Seule une installation sur vos serveurs l’exclut.

**Installation sur les serveurs du client**

- Par défaut, l’assistance ne voit aucun dossier.
- Un responsable du client peut autoriser une personne nommée, pour un motif, des dossiers choisis et une durée limitée. Il peut retirer cet accès à tout moment.
- Chaque ouverture est inscrite au journal du client.
- ClairDossier n’administre ni la base de données ni le stockage, sauf si le client lui en donne l’accès.

## Sous-traitants

### Supabase

- **Finalité** : Base de données, authentification, stockage privé des pièces, fonctions serveur (dont la notification interne de l’équipe).
- **Données** : Comptes et profils, dossiers, pièces déposées, notifications internes.
- **Localisation** : Union européenne — Francfort, Allemagne (région eu-central-1), vérifiée le 28/11/2026.
- **Conservation** : Durée du contrat, puis délais de la politique de confidentialité (comptes : 12 mois après résiliation).
- **DPA** : Accord de traitement des données Supabase, public (supabase.com/legal/dpa) et intégré aux conditions du service.

### Stripe Payments Europe Ltd

- **Finalité** : Paiement des abonnements par pages de paiement hébergées (Payment Links).
- **Données** : Coordonnées de paiement et de facturation — traitées par Stripe directement, jamais par nos serveurs.
- **Localisation** : Entité européenne (Irlande) ; transferts encadrés par Stripe.
- **Conservation** : Données de facturation : 10 ans (obligation légale, C. com. L. 123-22).
- **DPA** : Accord de traitement des données Stripe (public, stripe.com/legal/dpa).

### Resend

- **Finalité** : Envoi des e-mails : confirmation de compte, avis qu’un document de travail est disponible, notifications internes à l’équipe.
- **Données** : Adresse e-mail du destinataire et contenu du message. Aucun de ces e-mails ne contient de pièce ni de contenu de dossier.
- **Localisation** : Société américaine — encadrement des transferts (clauses contractuelles types) : à confirmer. *(À CONFIRMER)*
- **Conservation** : Journaux d’envoi côté prestataire : durée à confirmer.
- **DPA** : DPA Resend : référence à publier ici. *(À CONFIRMER)*

### Vercel (Vercel Inc.)

- **Finalité** : Hébergement et diffusion du site public (fichiers statiques) sur le domaine clair-dossier.com.
- **Données** : Aucune donnée de dossier — journaux techniques de diffusion (dont l’adresse IP) côté hébergeur.
- **Localisation** : Société américaine, réseau de diffusion mondial (contenu public uniquement) — transferts encadrés par les clauses contractuelles types (décision 2021/914).
- **Conservation** : Journaux techniques selon la politique de l’hébergeur.
- **DPA** : Accord de traitement des données de Vercel : https://vercel.com/legal/dpa

### Plausible Insights OÜ (Plausible Analytics)

- **Finalité** : Mesure d’audience sans cookie du site public (pages vues, provenance, campagnes, appareils, pays).
- **Données** : Statistiques agrégées et anonymes ; ni cookie, ni adresse IP conservée. Espaces privés (compte, dossiers, administration) exclus.
- **Localisation** : Société établie en Estonie (Union européenne) ; hébergement dans l’UE selon le fournisseur.
- **Conservation** : Statistiques agrégées : durée cible de 25 mois maximum (recommandation CNIL) — à confirmer.
- **DPA** : Accord de traitement des données Plausible (public, plausible.io/dpa).

### WhatsApp (Meta)

- **Finalité** : Canal de contact optionnel : vous choisissez d’écrire à l’équipe par WhatsApp.
- **Données** : Uniquement ce que vous décidez d’y écrire ou d’y joindre — régi par les conditions de WhatsApp. Le service n’y envoie jamais vos dossiers.
- **Localisation** : Hors de notre périmètre serveur : rien n’y transite sans votre action explicite.
- **Conservation** : Selon vos réglages WhatsApp.
- **DPA** : Sans objet (canal externe choisi par vous).

### Traitement passé

Anthropic (États-Unis) ne reçoit plus aucune donnée depuis le 30 décembre 2026. Auparavant, il analysait les pièces des seuls comptes qui l’avaient accepté (CGV, article 6), sous clauses contractuelles types de la Commission européenne. D’après ses engagements publics, consultés le 28/11/2026, il supprime ces données sous 30 jours, sauf exceptions prévues par ses conditions, et ne s’en sert pas pour entraîner ses modèles.

## Durées de conservation (politique publiée)

- **Données de compte** : Durée du contrat, puis 12 mois après résiliation.
- **Données de dossier** : Durée du contrat ; à la résiliation, copie transmise sur demande sous 30 jours, puis suppression ou anonymisation.
- **Données de facturation** : 10 ans (Code de commerce, art. L. 123-22).
- **Journaux de connexion** : 12 mois (LCEN).

## Secret professionnel

Dans l'offre hébergée, les pièces sont conservées chez un prestataire et ClairDossier administre cette infrastructure : un accès technique exceptionnel ne peut pas être exclu. Il appartient au professionnel soumis au secret d'apprécier s'il peut les y déposer. Cloisonnement entre comptes appliqué en base, pas seulement dans l'interface. Rien ne sort de l'espace d'un utilisateur sans son action explicite ; le professionnel destinataire, choisi par l'utilisateur, reste responsable de son propre cadre déontologique.

## Sauvegarde, restauration & incident

- Sauvegardes automatiques de la base par l'hébergeur ; fréquence et profondeur exactes selon le plan souscrit *(À CONFIRMER)*.
- Test de restauration documenté et daté : à publier au journal *(À CONFIRMER)*.
- Incident : notification CNIL sous 72 h et information des personnes en cas de risque élevé (RGPD art. 33-34). Procédure écrite détaillée *(À CONFIRMER)*.

## DPA

Le DPA s'obtient sans formulaire : demande par e-mail à contact.clairdossier@icloud.com. Téléchargement direct depuis la page /securite en préparation *(À CONFIRMER)*.

## Journal des changements de sécurité

- **2026-12-30** — Envoi de pièces vers une intelligence artificielle externe supprimé : dans l’offre hébergée, la base refuse toute nouvelle analyse. Les acceptations passées et les résultats déjà produits sont conservés. Accès de l’équipe ClairDossier au contenu des dossiers fermé par défaut : elle garde un suivi sans contenu, et l’assistance exige un accord du client, limité et inscrit à son journal. Équipes et droits par dossier ouverts dans l’offre hébergée.
- **2026-09-18** — Tests SQL de cloisonnement entre comptes rejoués hors production sur l’ensemble des migrations du dépôt ; le relevé daté alimente les indicateurs de cette page.
- **2026-08-30** — Pré-rendu des pages publiques. En-têtes HTTP renforcés (HSTS, CSP stricte, nosniff, anti-framing) préparés pour une cible d’hébergement alternative, non active sur le domaine à ce jour. Capture des demandes de contact conçue (table verrouillée sans accès public direct, écriture par fonction serveur validée, limitation de débit par hachés salés) : écrite, non activée en production.
- **2026-08-23** — Baseline de sécurité et matrice de non-régression établies (inventaire complet du code, des accès et des flux Stripe/Supabase).
- **2026-06-21** — Accès support restreint à un administrateur unique : liste d’admins hors d’atteinte des utilisateurs (aucune policy applicative), vérification par fonction dédiée, politiques de lecture additives — l’isolation entre clients reste inchangée.
- **2026-06-15** — Isolation par utilisateur appliquée en base dès l’initialisation (Row Level Security sur dossiers, documents, profils et stockage) ; bucket de pièces privé, accès par liens signés temporaires.

## En attente de vérification (affiché tel quel)

- À CONFIRMER : DPA ClairDossier téléchargeable directement depuis cette page (aujourd’hui : envoyé par e-mail sur simple demande).
- À CONFIRMER : Analyse d’impact (AIPD) : projet à reprendre pour le moteur local et l’installation chez le client, conclusion à signer.
- À CONFIRMER : Connexion d’administration : second facteur non exigé par l’application à ce jour.
- À CONFIRMER : Intervention technique exceptionnelle sur la base ou le stockage hébergés : règles écrites et trace séparée à établir.
- À CONFIRMER : Journal des accès : durée de conservation à fixer.
- À CONFIRMER : CGV, article 6, et politique de confidentialité : révision en préparation après la fin des envois vers une IA externe.
- À CONFIRMER : Procédure d’incident rédigée et publiée (l’engagement réglementaire s’applique déjà — voir Continuité).
- À CONFIRMER : Test de restauration des sauvegardes : à réaliser puis dater ici.
- À CONFIRMER : Encadrement des transferts hors Union européenne (Resend) : mécanisme à confirmer puis afficher.

## Divulgation responsable

Vulnérabilités à signaler à contact.clairdossier@icloud.com — réponse les jours ouvrés. Aucune action en justice contre les chercheurs de bonne foi qui respectent une démarche responsable.


---

*Source : https://www.clair-dossier.com/securite/ — éditeur : Roman Gomes (SIREN 105 490 734, Château-Gombert, 13013 Marseille). Site réalisé par Nouh BENZIDANE.*

*Citation suggérée : « ClairDossier, [titre de la page], https://www.clair-dossier.com/securite/ ».*
