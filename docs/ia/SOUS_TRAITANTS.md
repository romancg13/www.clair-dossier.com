# Sous-traitants de ClairDossier — PROJET — non validé juridiquement

**Document de travail du 28/11/2026. Rien n'est signé ni publié. Chaque ligne indique ce qui a été lu sur la
page officielle du fournisseur le 28/11/2026 et ce qui reste à établir sur le contrat réel du compte.**

Légende : **LU** = lu sur la page officielle citée, le 28/11/2026 · **CODE** = constaté dans le dépôt ·
**À CONFIRMER** = non vérifié, à établir par le fondateur (contrat, facture, console du fournisseur).

**Complément du 29/11/2026** : § 1 bis (services de push des navigateurs) et § 5, points 6 à 9. Pages relues le
29/11/2026. Les lignes existantes n'ont pas été réécrites.

Une page officielle décrit l'offre du fournisseur ; elle ne prouve pas ce que le compte de ClairDossier a
réellement accepté. Pour chaque fournisseur, conserver une copie datée des conditions et de l'accord de
traitement applicables au compte.

## 1. Sous-traitants en service

| Fournisseur | Rôle dans le produit (CODE) | Données | Entité et pays | Garantie de transfert | Conditions officielles | État |
|---|---|---|---|---|---|---|
| **Supabase** | Base de données, authentification, stockage privé des pièces, fonctions serveur, tâches planifiées | Toutes les données du produit | LU : l'accord de traitement désigne **Supabase Pte. Ltd (Singapour)** ; région du projet : Francfort (relevé interne du 28/11) | LU : clauses contractuelles types (décision 2021/914), modules 2 et 3, droit irlandais ; données « stockées et principalement traitées » dans la région choisie, sauf exceptions ; pas de mention du cadre UE–États-Unis | [Accord de traitement](https://supabase.com/legal/dpa) (version 1, 1er août 2026) · [liste des sous-traitants ultérieurs](https://supabase.com/legal/customer-resources/subprocessor-list) | À CONFIRMER : entité du contrat du compte ; sous-traitants ultérieurs (non lus) ; accès de support depuis un pays tiers |
| **Anthropic** | Lecture des pièces, synthèse, assistant — seulement après acceptation du compte | Contenu des pièces ; analyse et questions pour l'assistant | LU : pour un client établi dans l'EEE, l'entité contractante est **Anthropic Ireland, Limited** ; sinon Anthropic, PBC. Traitement aux États-Unis (réglage de l'espace de travail, relevé interne) | LU : clauses contractuelles types, modules 2 et 3, droit irlandais ; **aucune mention du cadre UE–États-Unis** dans l'accord | [Conditions commerciales](https://www.anthropic.com/legal/commercial-terms) (17 juin 2025) · [accord de traitement](https://www.anthropic.com/legal/data-processing-addendum) (24 février 2025) · [conservation](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) (1er juillet 2026) · [conservation nulle](https://privacy.claude.com/en/articles/8956058-i-have-a-zero-data-retention-agreement-with-anthropic-what-products-does-it-apply-to) (15 octobre 2026) · [sous-traitants ultérieurs](https://trust.anthropic.com/subprocessors) | Détail au § 3. À CONFIRMER : entité figurant sur le compte ; présence sur la liste du cadre UE–États-Unis |
| **Stripe** | Paiement des abonnements (pages hébergées), reflet de l'abonnement en base | Identité, e-mail, moyen de paiement (chez Stripe), état de l'abonnement | LU : « l'entité Stripe désignée dans le contrat » ; les textes publiés nomment Stripe Payments Europe Ltd (Irlande) — À CONFIRMER sur le contrat | LU : les données sont transférées à Stripe, LLC (États-Unis) ; mécanismes prévus par un avenant distinct : clauses types (modules 1 à 3) et cadre UE–États-Unis | [Accord de traitement](https://stripe.com/legal/dpa) (28 septembre 2026) · [avenant transferts](https://stripe.com/legal/dta) (non lu) | À CONFIRMER : entité ; avenant transferts ; Stripe est aussi responsable de traitement pour la fraude et ses obligations légales (LU) |
| **Resend** | E-mails : confirmation de compte, avis « documents disponibles » au titulaire, notifications internes | Adresse e-mail, objet et texte du message (sans pièce ni titre de dossier — CODE) | LU : Plus Five Five, Inc., San Francisco (États-Unis) ; traitement principal aux États-Unis | LU : clauses types (2021/914) ; l'accord affirme le respect du cadre UE–États-Unis | [Accord de traitement](https://resend.com/legal/dpa) (31 décembre 2025) · [sous-traitants ultérieurs](https://resend.com/legal/subprocessors) (non lu) | LU : suppression sous 90 jours après la fin du compte ; notification d'incident « sans retard indu ». À CONFIRMER : inscription sur la liste officielle du cadre |
| **GitHub (GitHub Pages)** | Diffusion du site public (fichiers statiques) | Adresse IP et journaux techniques des visiteurs | LU : GitHub, Inc. (États-Unis) et GitHub B.V. (Pays-Bas) cités comme responsables possibles | LU : GitHub déclare être certifié au titre du cadre UE–États-Unis et recourir aux clauses types | [Déclaration de confidentialité](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) (27 avril 2026) · [limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | **Écart contractuel** (§ 4). À CONFIRMER : durée de conservation des journaux (non indiquée) ; accord de traitement pour un compte gratuit (non indiqué) |
| **Plausible Insights OÜ** | Mesure d'audience sans cookie du site public | Statistiques agrégées | Estonie (textes publiés) | Sans objet si tout reste dans l'UE | [plausible.io/dpa](https://plausible.io/dpa) | **Non relu le 28/11/2026** : À CONFIRMER |

WhatsApp (Meta) n'est pas un sous-traitant : c'est un canal que la personne choisit elle-même (lien `wa.me`).

## 1 bis. Services de push des navigateurs — ajout du 29/11/2026, non en service

**Ce que c'est (CODE).** Quand un utilisateur active les notifications dans « Mon compte », son navigateur crée
un abonnement auprès du service de push **de l'éditeur du navigateur**. La fonction `push-send` envoie ensuite
à ce service un court message chiffré pour l'appareil. ClairDossier ne choisit pas le service : il dépend du
navigateur de l'utilisateur. Le code n'accepte que quatre hôtes (`supabase/functions/_shared/web-push.ts`).

**Ce qui part (CODE).** Titre « ClairDossier », une phrase fixe parmi trois, un lien interne, un identifiant
technique. **Aucun titre de dossier, aucun nom, aucun montant, aucun extrait de pièce.** Le message est chiffré
selon la RFC 8291 — LU : le contenu est protégé contre l'inspection et la modification par le service de push ;
celui-ci voit en revanche quel serveur écrit à quel abonnement, l'heure et la taille du message
([rfc-editor.org](https://www.rfc-editor.org/rfc/rfc8291.html), novembre 2017). Il voit aussi l'adresse de
contact du serveur (secret `VAPID_SUBJECT`).

**Contrat.** ClairDossier n'a signé aucun contrat avec ces services (le protocole n'en demande pas : une paire de
clés suffit). Leur qualité — sous-traitant, destinataire ou tiers — est donc **À CONFIRMER par le conseil**.
Rappel — LU ([CNIL, RGPD chapitre I](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre1),
article 4) : le sous-traitant traite des données « pour le compte du responsable du traitement » ; le
destinataire est celui qui « reçoit communication » de données, « qu'il s'agisse ou non d'un tiers ».

**Transfert hors de l'Union européenne : possible, à signaler dans les textes publiés** (projet de clause :
`PROJETS_TEXTES_JURIDIQUES.md`, § B1).

| Service | Navigateurs (CODE : hôte accepté) | LU le 29/11/2026 sur la page officielle | À CONFIRMER — page à consulter |
|---|---|---|---|
| **Google — Firebase Cloud Messaging** | Chrome, Edge, Opera d'après le commentaire du code (`fcm.googleapis.com`) | [Confidentialité Firebase](https://firebase.google.com/support/privacy) (modifiée le 16 novembre 2026) : FCM figure parmi les services « mondiaux », qui peuvent traiter les données dans n'importe quel site de Google Cloud — donc **pas seulement dans l'Union** ; pour ses clients Firebase, Google agit en général comme sous-traitant ; la page cite le cadre UE–États-Unis. [Conditions de traitement Firebase](https://firebase.google.com/terms/data-processing-terms) (modifiées le 21 août 2024) : elles s'appliquent à un contrat de services Firebase ; cadre UE–États-Unis pour les entités certifiées, clauses types à défaut | ClairDossier **n'a pas de compte Firebase** : ces conditions ne s'appliquent pas d'elles-mêmes. Texte applicable au service de push de Chrome, durée de conservation et entité : [policies.google.com/privacy](https://policies.google.com/privacy) ; présence sur la [liste du cadre UE–États-Unis](https://www.dataprivacyframework.gov/list) |
| **Mozilla — service de push de Firefox** | Firefox (`push.services.mozilla.com`) | [Politique de confidentialité de Firefox](https://www.mozilla.org/en-US/privacy/firefox/) (en vigueur le 4 mai 2026) : Mozilla et ses serveurs sont établis aux **États-Unis** ; clauses contractuelles types utilisées lorsque c'est applicable. La politique ne parle pas du service de push | Données et durée propres au service de push : la page d'aide n'a pas pu être lue par l'outil — [support.mozilla.org, « Push notifications in Firefox »](https://support.mozilla.org/en-US/kb/push-notifications-firefox) |
| **Apple — service de notifications (APNs)** | Safari sur Mac, application ajoutée à l'écran d'accueil sur iPhone et iPad — LU sur la page d'Apple (`push.apple.com`) | [Documentation développeur](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers) : adresses en `*.push.apple.com` ; aucune adhésion au programme développeur n'est exigée ; le serveur chiffre le message ; un message non remis peut être gardé 30 jours au plus, selon la durée demandée (ClairDossier demande 24 heures — CODE) | **Localisation et engagements de protection des données : rien sur cette page** — [apple.com/legal/privacy](https://www.apple.com/legal/privacy/) |
| **Microsoft — Windows Push Notification Services** | Windows d'après le commentaire du code (`notify.windows.com`) ; navigateurs exacts À CONFIRMER | [Présentation de WNS](https://learn.microsoft.com/en-us/windows/apps/develop/notifications/push-notifications/wns-overview) (30 août 2026) : n'envoyer qu'à des adresses du domaine `notify.windows.com` ; les notifications ne doivent jamais contenir de données confidentielles, sensibles ou personnelles ; une adresse de canal expire après 30 jours. La page décrit les applications Windows, pas le push d'un site dans Edge | **Localisation, conservation, garanties de transfert : rien sur cette page** — [privacy.microsoft.com](https://privacy.microsoft.com/privacystatement) |

**Aucun autre nouveau sous-traitant dans la branche (CODE).** Collaborateurs : aucune invitation par e-mail.
Demandes de devis : console d'administration seulement, ni e-mail ni SMS. Recherche sur tous les dossiers et
fichiers partagés : dans le navigateur de l'utilisateur. Synthèses partielles et empreintes : Supabase, et
Anthropic pour les seuls lots de synthèse (déjà sous-traitant).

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
6. Services de push (§ 1 bis) : lire les quatre pages « à consulter », noter l'entité, le pays et la durée de
   conservation ; chercher Google, Apple, Microsoft et Mozilla sur la liste du cadre UE–États-Unis ; dater.
7. Faire trancher par le conseil la qualité des services de push (sous-traitant, destinataire ou tiers) et le
   fondement du transfert, **avant** de poser la clé `VITE_VAPID_PUBLIC_KEY` dans le build.
8. Choisir l'adresse de contact du secret `VAPID_SUBJECT` : une adresse de l'entreprise, jamais personnelle.
9. Ajouter les services de push à la politique de confidentialité (`PROJETS_TEXTES_JURIDIQUES.md`, § B1).

*Ce document n'est pas un avis juridique.*
