# Réseaux sociaux — préparation, sans développement

Mise à jour : 2026-11-29. **Rien de ce document n'est développé.** Aucune ligne de code, aucune table, aucune application LinkedIn ou Meta n'existe. Dans le catalogue (`docs/options/CATALOGUE.md`), ces prestations sont « Sur étude », uniquement sur devis, jamais présentées comme incluses ni connectées.

Lecture : **VÉRIFIÉ** = lu sur la documentation officielle le 29/11/2026 (liens en bas) ; **À CONFIRMER** = non vérifié, à contrôler avant toute décision ; **HYPOTHÈSE** = choix de conception proposé.

## 1. Fonctionnalités visées

Dans l'ordre du travail fait pour le client :

1. **Secteur et ton** : le client indique son activité et le ton voulu, une seule fois.
2. **Sujets** : ClairDossier propose des sujets ; le client en retire ou en ajoute.
3. **Rédaction** : un projet de publication par sujet, adapté à chaque réseau.
4. **Calendrier** : dates proposées, modifiables.
5. **Prévisualisation** : le texte tel qu'il paraîtra, réseau par réseau.
6. **Validation** : rien ne part sans l'accord du client, publication par publication.
7. **Programmation** : la publication validée attend sa date.
8. **Publication** : seulement si l'autorisation du client est valide au moment de l'envoi ; sinon la publication reste en attente et le client est prévenu.
9. **Historique** : ce qui a été publié, quand, sur quel compte, par qui cela a été validé.
10. **Suspension** : le client arrête tout d'un geste ; les publications programmées ne partent plus.

## 2. Ce que disent les plateformes

### LinkedIn

| Point | État | Détail |
|---|---|---|
| Publier au nom d'une personne | VÉRIFIÉ | Permission `w_member_social` : « Post, comment, and like posts on behalf of an authenticated member » [1]. |
| Publier au nom d'une page d'entreprise | VÉRIFIÉ | Permission `w_organization_social`, réservée aux membres ayant un rôle sur la page : ADMINISTRATOR, DIRECT_SPONSORED_CONTENT_POSTER ou CONTENT_ADMIN [1]. |
| Point d'accès | VÉRIFIÉ | `POST https://api.linkedin.com/rest/posts`, en-têtes `Linkedin-Version: AAAAMM` et `X-Restli-Protocol-Version: 2.0.0` [1]. Les versions sont datées et retirées : la version 202601 s'éteint le 15/01/2027 [1]. |
| Programmation par LinkedIn | VÉRIFIÉ | À la création, `PUBLISHED` est la seule valeur acceptée pour `lifecycleState` [1] : la page ne décrit aucune date de publication différée. La programmation serait donc tenue par ClairDossier (HYPOTHÈSE : planificateur serveur déjà en place). |
| Accès à l'API de gestion de communauté | VÉRIFIÉ | Réservé aux « registered legal organizations for commercial use cases only ». Demande d'accès examinée par LinkedIn : cas d'usage, e-mail professionnel vérifié, organisation et site vérifiés, application validée par un super-administrateur de la page LinkedIn de l'organisation [2]. |
| Deux paliers | VÉRIFIÉ | Palier « Development », puis palier « Standard » après intégration complète, formulaire, politique de confidentialité valide et vidéo de démonstration de chaque cas d'usage [2]. Un refus oblige à créer une nouvelle application [2]. |
| Voie simple pour un profil personnel | VÉRIFIÉ | Produit « Share on LinkedIn », ajouté depuis le portail développeur, qui accorde `w_member_social` ; point d'accès `POST /v2/ugcPosts` ; 150 requêtes par membre et par jour [3]. La page ne mentionne pas les pages d'entreprise. |
| Durée des jetons | VÉRIFIÉ | Jeton d'accès : 60 jours par défaut. Jeton de renouvellement : un an, pour les partenaires approuvés de la plateforme marketing ; au-delà, le membre doit autoriser de nouveau [4]. LinkedIn peut révoquer un jeton à tout moment [4]. |
| Données des membres | VÉRIFIÉ | Usage limité à la gestion des pages et profils ; pas d'export, pas de croisement avec d'autres données, pas d'usage commercial ou de prospection ; activité sociale conservée 48 heures au plus, profil 24 heures [5]. |
| Profils | VÉRIFIÉ | « No Headless or Fake Accounts » : pas de faux profil, pas de profil individuel servant à gérer les comptes de plusieurs clients [5]. |
| Limites des paliers (nombre de pages, quotas) | À CONFIRMER | Non lu. |
| Publication de contenus rédigés par une IA | À CONFIRMER | Aucune règle lue sur les pages consultées ; lire les conditions « Marketing API Terms » avant tout engagement. |
| Délai d'examen d'une demande d'accès | À CONFIRMER | Non indiqué sur les pages consultées. |

### Meta (Facebook et Instagram)

| Point | État | Détail |
|---|---|---|
| Publier sur une page Facebook | VÉRIFIÉ | `POST /{page_id}/feed` avec un jeton d'accès de page, obtenu par Facebook Login auprès d'une personne habilitée sur la page ; permissions citées : `pages_manage_posts`, `pages_read_engagement`, `pages_manage_engagement`, `pages_read_user_engagement` [6]. |
| Programmation par Facebook | VÉRIFIÉ | `published=false` et `scheduled_publish_time` ; la date doit être comprise entre 10 minutes et 30 jours après la requête [6]. |
| Publier sur Instagram | VÉRIFIÉ | Comptes professionnels seulement. Deux étapes : `POST /{ig_id}/media` (conteneur), puis `POST /{ig_id}/media_publish` [7]. |
| Permissions Instagram | VÉRIFIÉ | Selon la connexion : `instagram_business_basic` + `instagram_business_content_publish` (Instagram Login), ou `instagram_basic` + `instagram_content_publish` (Facebook Login for Business), avec `pages_read_engagement` en Facebook Login [7]. |
| Médias Instagram | VÉRIFIÉ | Le média doit être hébergé sur un serveur accessible publiquement au moment de la publication [7]. |
| Limite Instagram | À CONFIRMER | 100 publications par 24 heures glissantes d'après la page ; une autre section indique 50 [7]. |
| Accès pour de vrais clients | VÉRIFIÉ | En « Standard Access », seules les personnes ayant un rôle sur l'application peuvent être servies. L'« Advanced Access » s'obtient permission par permission, par App Review, et exige la vérification de l'entreprise (Business Verification) [8]. |
| Profils Facebook personnels | À CONFIRMER | Les pages consultées ne décrivent que les pages Facebook. À tenir pour non disponible tant que ce n'est pas vérifié. |
| Durée des jetons Meta | À CONFIRMER | Non lu. |
| Publication de contenus rédigés par une IA, mention obligatoire | À CONFIRMER | Non lu. |

## 3. Architecture proposée (HYPOTHÈSE, à valider avant tout développement)

- **API officielles seulement.** Aucune automatisation de navigateur, aucun mot de passe de réseau social, aucun service tiers non déclaré.
- **Connexion explicite par client.** Chaque client autorise lui-même ClairDossier sur l'écran officiel du réseau. Il peut retirer l'autorisation à tout moment, côté ClairDossier comme côté réseau.
- **Comptes personnels et pages séparés.** Deux autorisations distinctes (`w_member_social` pour le profil, `w_organization_social` pour la page), deux listes à l'écran, jamais de publication sur l'un avec l'autorisation de l'autre.
- **Jetons chiffrés côté serveur.** Jamais dans le navigateur, jamais dans les journaux. Même modèle que la connexion de messagerie (`mail_connection_tokens`, migration 20261125130000) : table sans aucun accès client, valeurs refusées si elles ne sont pas chiffrées, révocation.
- **Publication par le serveur seulement**, depuis une fonction dédiée, après contrôle de l'autorisation, de la validation du client et de la suspension éventuelle. Une publication échouée n'est pas rejouée sans fin : le client est prévenu.
- **Mode brouillon et export, sans connecteur.** Première étape utile sans aucune API : textes, calendrier (ICS) et export (DOCX, PDF) que le client publie lui-même. C'est le seul mode envisageable tant qu'aucun accès n'est accordé par les plateformes.
- **Conservation.** Rien de l'activité des membres LinkedIn n'est conservé au-delà de 48 heures ; l'historique ne garde que ce que le client a lui-même publié par ClairDossier.

Étapes avant le premier développement (aucune n'est engagée) :

1. Décision écrite du fondateur.
2. Vérifier les points « À CONFIRMER » ci-dessus.
3. Page LinkedIn et pages Meta de ClairDossier tenues par l'entité légale ; vérification de l'entreprise chez Meta.
4. Demandes d'accès (LinkedIn palier « Development », Meta App Review).
5. Mise à jour des CGV, de la politique de confidentialité et du registre des sous-traitants (transferts hors UE à signaler).

## 4. Protections

- **Aucun contenu confidentiel de dossier vers les réseaux.** La rédaction part du secteur, du ton et des sujets donnés par le client. Elle ne lit ni pièce, ni résumé, ni chronologie, ni nom de partie. Cloisonnement à faire tenir par le serveur, pas par l'écran.
- **Aucune publication pendant les tests.** Recette en mode brouillon ; si un essai réel devient nécessaire, uniquement sur un compte de test appartenant à ClairDossier, avec l'accord écrit du fondateur.
- **Aucune promesse de publication automatique** tant que l'intégration n'est pas validée par les plateformes et par le fondateur. À l'écran : « Sur étude », rien d'autre.
- **Validation humaine avant chaque publication.** Aucune publication sans l'accord du client sur le texte exact.
- **Suspension immédiate** par le client, et coupe-circuit général côté administration.
- **Aucune prospection à partir des données des réseaux** (interdit par LinkedIn [5]).
- **RGPD** : base légale, durée de conservation, effacement à la suppression du compte, sous-traitants hors UE signalés.

## Sources (consultées le 29/11/2026)

1. LinkedIn, Posts API — https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api
2. LinkedIn, Community Management App Review — https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review
3. LinkedIn, Share on LinkedIn — https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin
4. LinkedIn, Refresh Tokens with OAuth 2.0 — https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens
5. LinkedIn, Restricted Uses of LinkedIn Marketing APIs and Data — https://learn.microsoft.com/en-us/linkedin/marketing/restricted-use-cases
6. Meta, Pages API, Posts — https://developers.facebook.com/docs/pages-api/posts
7. Meta, Instagram Platform, Content Publishing — https://developers.facebook.com/docs/instagram-platform/content-publishing
8. Meta, Graph API, Access Levels — https://developers.facebook.com/docs/graph-api/overview/access-levels

Les pages Meta ont été lues par un outil de synthèse et non intégralement : relire [6], [7] et [8] avant toute décision.
