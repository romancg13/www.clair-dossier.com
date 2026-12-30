# Contrat de sous-traitance (DPA) — PROJET à valider

> **Mise à jour du 30/12/2026.** Aucune pièce n'est plus envoyée à Anthropic ni à une autre intelligence artificielle externe. Dans l'offre
> hébergée, la base refuse toute nouvelle analyse et plus aucun accord n'est demandé. L'analyse n'existe que dans une
> installation sur les serveurs du client, avec un moteur local. La migration
> `20261230100000_coupure_ia_externe.sql` est appliquée en production depuis le 30/12/2026 à 04:49, heure de Paris.
>
> Les § 1, 2, 3 et 5 ci-dessous ont été corrigés à cette date (l'ancien texte reste dans Git). Le projet couvre l'offre
> hébergée. Une installation sur site demande un contrat distinct et une annexe pour l'assistance autorisée.

**Statut : projet rédigé le 26/11/2026 à partir de l'article 28 du RGPD et des faits vérifiés dans le dépôt.
Rien n'est publié. À relire par un avocat avant toute signature. Les mentions « À CONFIRMER » sont des faits
que ClairDossier doit établir (contrat fournisseur, région d'hébergement) : aucune n'a été supposée.**

Référence : règlement (UE) 2016/679, art. 28 § 3, points a) à h) (contenu obligatoire), art. 32 (sécurité),
art. 33-34 (violations), art. 44 et suivants (transferts). À vérifier sur EUR-Lex dans sa version en vigueur.

## Parties et rôles

- **Responsable du traitement** : le Client (professionnel abonné) pour les données contenues dans ses dossiers.
- **Sous-traitant** : ClairDossier, éditeur du Service (identité légale, SIREN et adresse : À CONFIRMER, reprendre
  les mentions légales).
- ClairDossier est **responsable de traitement** pour ses propres données de gestion (compte, facturation,
  sécurité) : hors du présent contrat, couvert par la politique de confidentialité.

## 1. Objet, durée, nature et finalité (art. 28 § 3, phrase 1)

| Élément | Contenu |
|---|---|
| Objet | Hébergement et organisation des dossiers et des pièces du Client ; conservation des documents de travail déjà produits. Aucune analyse par intelligence artificielle dans l'offre hébergée |
| Durée | Durée de l'abonnement, puis restitution ou suppression (§ 9) |
| Nature | Stockage, structuration, consultation, notifications |
| Finalité | Permettre au Client de suivre ses dossiers (résumé, chronologie, échéances, relances) — jamais une consultation juridique |
| Données | Contenu des pièces et des résultats structurés ; identité, coordonnées, montants, dates et références qui y figurent ; le cas échéant données sensibles (santé) ou relatives à des infractions **contenues dans les pièces**, non recherchées par le Service |
| Personnes concernées | Le Client et ses collaborateurs ; les tiers cités dans les pièces (clients, contreparties, bailleurs, administrations…) |

## 2. Instructions documentées (point a)

ClairDossier ne traite les données que sur instruction documentée du Client : le présent contrat, les CGV et les
paramètres choisis dans le Service (automatisations programmées).
ClairDossier informe le Client si une instruction lui paraît contraire au RGPD. Aucune donnée de dossier n'est
utilisée pour entraîner un modèle, ni partagée entre comptes.

## 3. Confidentialité (point b)

Toute personne autorisée à accéder aux données (équipe, prestataire) est soumise à une obligation de
confidentialité. Depuis le 30/12/2026, dans l'offre hébergée, l'administration de ClairDossier n'a aucun accès par défaut aux
dossiers ni aux pièces dans l'application : il faut l'accord du Client, pour une personne nommée et 48 heures au plus, et chaque
ouverture est inscrite à son journal. Reste possible hors de l'application, à dire au Client : une intervention technique sur la
base ou le stockage hébergés, que ce journal n'enregistre pas.

## 4. Sécurité (point c, art. 32)

Mesures en place, vérifiables dans le dépôt : isolation par compte en base (RLS, vérifiée en production le
26/11/2026 par diagnostic et tests sur comptes fictifs) ; stockage privé des pièces ; chiffrement en transit
(HTTPS) ; secrets côté serveur uniquement ; journal d'audit des actions d'administration ; plafonds et
coupe-circuit des traitements automatiques. Chiffrement au repos et région : selon l'hébergeur (À CONFIRMER).

## 5. Sous-traitants ultérieurs (points d et § 2, § 4)

Autorisation **générale** écrite, avec information préalable du Client de tout ajout ou remplacement et droit
d'objection (préavis proposé : 30 jours — À VALIDER). Liste à la date du projet :

| Sous-traitant | Rôle | Données | Localisation / transferts |
|---|---|---|---|
| Supabase | Base de données, authentification, stockage des pièces, fonctions serveur | Toutes les données de dossier | Région du projet : À CONFIRMER |
| Vercel | Diffusion du site public | Journaux techniques, sans donnée de dossier | Société américaine ; clauses contractuelles types selon son accord de traitement |
| Stripe | Paiement (pages hébergées) | Facturation — hors données de dossier | Entité irlandaise ; transferts encadrés par Stripe |
| Resend | Envoi des notifications par e-mail | Adresse e-mail, message (sans pièce ni contenu de dossier) | Société américaine ; clauses contractuelles types : À CONFIRMER |

ClairDossier impose à chaque sous-traitant ultérieur des obligations équivalentes (art. 28 § 4) et reste
responsable de leur exécution.

## 6. Droits des personnes (point e)

ClairDossier aide le Client à répondre aux demandes (accès, rectification, effacement, limitation, opposition,
portabilité) : export du dossier, suppression d'une pièce ou d'un dossier, y compris des documents de
travail déjà produits. Toute demande reçue directement est transmise au Client sans délai.

## 7. Assistance (point f, art. 32 à 36)

- **Violation de données** : notification au Client **sans délai injustifié** — délai contractuel proposé :
  48 heures après en avoir pris connaissance (À VALIDER), avec la nature de la violation, les catégories et le
  nombre approximatif de personnes et d'enregistrements, les conséquences probables et les mesures prises,
  pour permettre au Client de respecter les 72 heures de l'art. 33.
- **AIPD** : ClairDossier met à disposition son analyse (`docs/ia/AIPD.md`, projet) et les informations
  nécessaires à celle du Client.

## 8. Démonstration et audits (point h)

Mise à disposition des informations nécessaires (registre, liste des sous-traitants, description des mesures) ;
audit par le Client ou un auditeur mandaté, sur préavis raisonnable, au plus une fois par an hors incident
(À VALIDER), à ses frais.

## 9. Fin du contrat (point g)

Au choix du Client : restitution (export) puis suppression, ou suppression, dans un délai proposé de 30 jours
après la fin de l'abonnement (À VALIDER), sauf obligation légale de conservation. Les sauvegardes sont
effacées à l'expiration de leur cycle (durée : À CONFIRMER selon l'offre de l'hébergeur).

## Points à trancher avant signature

1. Mentions légales exactes de l'éditeur. 2. Région d'hébergement Supabase de la production. 3. Sans objet
depuis le 30/12/2026 (contrat du fournisseur d'IA). 4. Délais proposés
(préavis, notification, suppression, audit). 5. Position des avocats clients au regard du secret professionnel
(loi n° 71-1130 du 31 décembre 1971, art. 66-5) : le contrat ne la tranche pas ; voir
`docs/recette/MOTEUR_ET_CONFORMITE.md` B.3.
