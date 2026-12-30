# Sous-traitants de ClairDossier — PROJET — non validé juridiquement

> **Mise à jour du 30/12/2026.** Aucune pièce n'est plus envoyée à Anthropic ni à une autre intelligence artificielle externe. Dans l'offre
> hébergée, la base refuse toute nouvelle analyse et plus aucun accord n'est demandé. L'analyse n'existe que dans une
> installation sur les serveurs du client, avec un moteur local. La migration
> `20261230100000_coupure_ia_externe.sql` est appliquée en production depuis le 30/12/2026 à 04:49, heure de Paris.
>
> - **Anthropic n'est plus un sous-traitant en service.** Il reste un destinataire **passé** : garder le § 3 et obtenir une
>   confirmation écrite de la suppression des données déjà transmises.
> - **Site public** : hébergé par Vercel, selon `src/data/trust.ts`. Le § 4 sur GitHub Pages est historique.
> - Restent réels : Supabase, Stripe, Resend, Vercel, Plausible, et WhatsApp si la personne le choisit.
> - Installation sur site : pas de sous-traitant pour les dossiers par défaut ; à vérifier pour chaque client (e-mails,
>   sauvegardes, mises à jour).

**Document de travail du 28/11/2026. Rien n'est signé ni publié. Chaque ligne indique ce qui a été lu sur la
page officielle du fournisseur le 28/11/2026 et ce qui reste à établir sur le contrat réel du compte.**

Légende : **LU** = lu sur la page officielle citée, le 28/11/2026 · **CODE** = constaté dans le dépôt ·
**À CONFIRMER** = non vérifié, à établir par le fondateur (contrat, facture, console du fournisseur).

Une page officielle décrit l'offre du fournisseur ; elle ne prouve pas ce que le compte de ClairDossier a
réellement accepté. Pour chaque fournisseur, conserver une copie datée des conditions et de l'accord de
traitement applicables au compte.

## 1. Sous-traitants en service

| Fournisseur | Rôle dans le produit (CODE) | Données | Entité et pays | Garantie de transfert | Conditions officielles | État |
|---|---|---|---|---|---|---|
| **Supabase** | Base de données, authentification, stockage privé des pièces, fonctions serveur, tâches planifiées | Toutes les données du produit | LU : l'accord de traitement désigne **Supabase Pte. Ltd (Singapour)** ; région du projet : Francfort (relevé interne du 28/11) | LU : clauses contractuelles types (décision 2021/914), modules 2 et 3, droit irlandais ; données « stockées et principalement traitées » dans la région choisie, sauf exceptions ; pas de mention du cadre UE–États-Unis | [Accord de traitement](https://supabase.com/legal/dpa) (version 1, 1er août 2026) · [liste des sous-traitants ultérieurs](https://supabase.com/legal/customer-resources/subprocessor-list) | À CONFIRMER : entité du contrat du compte ; sous-traitants ultérieurs (non lus) ; accès de support depuis un pays tiers |
| **Anthropic** (PASSÉ, plus en service depuis le 30/12/2026) | Lecture des pièces, synthèse, assistant — seulement après acceptation du compte | Contenu des pièces ; analyse et questions pour l'assistant | LU : pour un client établi dans l'EEE, l'entité contractante est **Anthropic Ireland, Limited** ; sinon Anthropic, PBC. Traitement aux États-Unis (réglage de l'espace de travail, relevé interne) | LU : clauses contractuelles types, modules 2 et 3, droit irlandais ; **aucune mention du cadre UE–États-Unis** dans l'accord | [Conditions commerciales](https://www.anthropic.com/legal/commercial-terms) (17 juin 2025) · [accord de traitement](https://www.anthropic.com/legal/data-processing-addendum) (24 février 2025) · [conservation](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) (1er juillet 2026) · [conservation nulle](https://privacy.claude.com/en/articles/8956058-i-have-a-zero-data-retention-agreement-with-anthropic-what-products-does-it-apply-to) (15 octobre 2026) · [sous-traitants ultérieurs](https://trust.anthropic.com/subprocessors) | Détail au § 3. À CONFIRMER : entité figurant sur le compte ; présence sur la liste du cadre UE–États-Unis |
| **Stripe** | Paiement des abonnements (pages hébergées), reflet de l'abonnement en base | Identité, e-mail, moyen de paiement (chez Stripe), état de l'abonnement | LU : « l'entité Stripe désignée dans le contrat » ; les textes publiés nomment Stripe Payments Europe Ltd (Irlande) — À CONFIRMER sur le contrat | LU : les données sont transférées à Stripe, LLC (États-Unis) ; mécanismes prévus par un avenant distinct : clauses types (modules 1 à 3) et cadre UE–États-Unis | [Accord de traitement](https://stripe.com/legal/dpa) (28 septembre 2026) · [avenant transferts](https://stripe.com/legal/dta) (non lu) | À CONFIRMER : entité ; avenant transferts ; Stripe est aussi responsable de traitement pour la fraude et ses obligations légales (LU) |
| **Resend** | E-mails : confirmation de compte, avis « documents disponibles » au titulaire, notifications internes | Adresse e-mail, objet et texte du message (sans pièce ni titre de dossier — CODE) | LU : Plus Five Five, Inc., San Francisco (États-Unis) ; traitement principal aux États-Unis | LU : clauses types (2021/914) ; l'accord affirme le respect du cadre UE–États-Unis | [Accord de traitement](https://resend.com/legal/dpa) (31 décembre 2025) · [sous-traitants ultérieurs](https://resend.com/legal/subprocessors) (non lu) | LU : suppression sous 90 jours après la fin du compte ; notification d'incident « sans retard indu ». À CONFIRMER : inscription sur la liste officielle du cadre |
| **GitHub (GitHub Pages)** (remplacé par Vercel, rôle actuel À CONFIRMER) | Diffusion du site public (fichiers statiques) | Adresse IP et journaux techniques des visiteurs | LU : GitHub, Inc. (États-Unis) et GitHub B.V. (Pays-Bas) cités comme responsables possibles | LU : GitHub déclare être certifié au titre du cadre UE–États-Unis et recourir aux clauses types | [Déclaration de confidentialité](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) (27 avril 2026) · [limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | **Écart contractuel** (§ 4). À CONFIRMER : durée de conservation des journaux (non indiquée) ; accord de traitement pour un compte gratuit (non indiqué) |
| **Plausible Insights OÜ** | Mesure d'audience sans cookie du site public | Statistiques agrégées | Estonie (textes publiés) | Sans objet si tout reste dans l'UE | [plausible.io/dpa](https://plausible.io/dpa) | **Non relu le 28/11/2026** : À CONFIRMER |

WhatsApp (Meta) n'est pas un sous-traitant : c'est un canal que la personne choisit elle-même (lien `wa.me`).

## 2. Présents dans le code, non en service d'après les relevés internes

À ajouter à ce tableau, aux textes publiés et au registre **avant** toute mise en service.

| Fournisseur | Usage prévu (CODE) | État |
|---|---|---|
| Twilio | SMS d'alerte à l'administrateur (`notify-lead`) | Inactif si les secrets ne sont pas posés — À CONFIRMER dans Supabase |
| Google (Gmail), Microsoft (Outlook) | Connexion de la messagerie du client | Bloqué : aucune application d'accès créée (relevé interne) |
| Resend (réception) | Adresse de dépôt par e-mail | Bloqué : compte et domaine non configurés (relevé interne) |
| Service de notifications mobiles | Jetons d'appareil (`device_push_tokens`) | Application non publiée — fournisseur À CONFIRMER |

## 3. Anthropic — ce que disent les pages officielles (LU le 28/11/2026)

| Point | Constat | Reste à faire |
|---|---|---|
| Rôles | Le client est responsable de traitement, Anthropic sous-traitant | — |
| Entraînement | Conditions commerciales, section B : Anthropic ne peut pas entraîner de modèles sur le contenu du client. L'accord de traitement, lui, n'en parle pas | Conserver une copie datée des conditions |
| Conservation par défaut | Entrées et sorties de l'API supprimées sous 30 jours | — |
| Exceptions | Contenu signalé pour non-respect des règles d'usage : conservé jusqu'à 2 ans, scores de classement jusqu'à 7 ans ; obligations légales ; services à conservation plus longue choisis par le client | Le dire dans les textes publiés (voir `CONFORMITE_ECARTS.md`) |
| Conservation nulle | Possible pour l'API, **sur approbation d'Anthropic**, demandée au service commercial, organisation par organisation ; les résultats des contrôles de sécurité restent conservés | Décision du fondateur ; non demandée à ce jour |
| Incident | Notification sans retard indu et sous 48 heures | — |
| Fin de contrat | Restitution sur demande et suppression sous 30 jours, sauf obligations légales et lutte contre les abus | — |
| Audits | Rapports d'audit externes sur demande ; audit du client à ses frais, au plus une fois par an | — |
| Sous-traitants ultérieurs | Autorisation générale ; objection sous 15 jours ; 22 fournisseurs listés, dont Google Cloud, Amazon Web Services et Microsoft Azure (« monde entier ») | Relire la liste à chaque changement |
| Transfert | Clauses types, modules 2 et 3, droit et juridictions d'Irlande ; pas de mention du cadre UE–États-Unis | Analyse du transfert à rédiger (AIPD § 5) |

**Liste officielle du cadre UE–États-Unis** ([dataprivacyframework.gov/list](https://www.dataprivacyframework.gov/list)) :
la page n'a pas pu être lue par l'outil le 28/11/2026. La présence ou l'absence d'Anthropic, de Supabase, de
Resend, de Stripe et de GitHub sur cette liste est donc **À CONFIRMER** par une recherche manuelle, à dater et à
conserver. D'après la CNIL, il faut aussi vérifier que l'entité et la catégorie de données sont couvertes
([questions-réponses](https://www.cnil.fr/fr/adequation-des-etats-unis-les-premieres-questions-reponses)).

## 4. GitHub Pages — limite d'usage commercial (LU le 28/11/2026)

La documentation de GitHub indique que GitHub Pages n'est ni prévu ni autorisé comme hébergement gratuit pour
faire fonctionner une activité en ligne, un site de commerce ou un logiciel commercial en ligne, et déconseille
d'y traiter des opérations sensibles comme l'envoi de mots de passe. Le site public de ClairDossier (inscription,
connexion, abonnement) y est servi. C'est un risque contractuel, pas une question de protection des données.
Décision du fondateur : `CONFORMITE_ECARTS.md`, § 3.

## 5. À faire pour clore ce document

1. Pour chaque fournisseur : relever l'entité contractante sur la facture ou la console, télécharger l'accord
   de traitement applicable, noter la date.
2. Chercher chaque fournisseur américain sur la liste officielle du cadre UE–États-Unis ; capture datée.
3. Lire les listes de sous-traitants ultérieurs de Supabase et de Resend.
4. Relire Plausible.
5. Reporter le résultat dans `src/data/trust.ts` (proposition de texte : `CONFORMITE_ECARTS.md`).

*Ce document n'est pas un avis juridique.*
