# Écarts entre les textes publiés et le produit — PROJET — non validé juridiquement

> **Mise à jour du 30/12/2026.** Aucune pièce n'est plus envoyée à Anthropic ni à une autre intelligence artificielle externe. Dans l'offre
> hébergée, la base refuse toute nouvelle analyse et plus aucun accord n'est demandé. L'analyse n'existe que dans une
> installation sur les serveurs du client, avec un moteur local. La migration
> `20261230100000_coupure_ia_externe.sql` est appliquée en production depuis le 30/12/2026 à 04:49, heure de Paris.
>
> | Écart | Situation |
> |---|---|
> | E1, E2 (Anthropic) | Sans objet pour l'avenir ; valables pour les données déjà transmises |
> | E6 (base légale de l'analyse) | Non tranché pour le passé ; à décider avec l'avocat |
> | E9 (CGV, article 6) | Article inchangé, précédé d'une information datée ; projet de rédaction prêt |
> | E11 (accord de traitement) | Toujours ouvert |
> | E15 (hébergement) | Vercel d'après les textes publiés |
> | E16 (signalement de l'IA) | Toujours valable pour les résultats existants et le moteur local |
> | Nouveau : accès de l'administration | Fermée par défaut depuis le 30/12/2026 : accord du client, personne nommée, 48 heures au plus, chaque ouverture au journal. Reste possible hors de l'application : intervention technique sur la base ou le stockage hébergés |
> | Nouveau : tarifs « 1 utilisateur » | En contradiction avec les équipes de l'installation sur site ; textes gelés, décision attendue |
>
> Suite : `docs/juridique/ANALYSE_RGPD.md`, § 8.

**Document de travail du 28/11/2026. Aucun texte publié n'a été modifié : ce document propose. Les textes de
remplacement sont des projets à faire relire avant toute mise en ligne.**

Textes comparés : `src/data/legal.ts` (mentions légales du 18/09, CGV et confidentialité du 28/11) et
`src/data/trust.ts` (page Sécurité). Produit : code du dépôt au commit `770f99e`. Sources officielles :
consultées le 28/11/2026, liens dans `SOUS_TRAITANTS.md` et `AIPD.md`.

Légende : **LU** = lu sur la source officielle · **CODE** = constaté dans le dépôt · **À CONFIRMER** = non vérifié.

## 1. Écarts et textes proposés

### E1 — Entité Anthropic et fondement du transfert

- **Publié** (confidentialité, destinataires ; page Sécurité) : « Anthropic […] Traitement aux États-Unis »,
  transfert « encadré par les clauses contractuelles types ».
- **Constat (LU)** : pour un client établi dans l'Espace économique européen, les conditions commerciales
  désignent **Anthropic Ireland, Limited** comme cocontractant. L'accord de traitement prévoit les clauses types
  (modules 2 et 3) et ne mentionne pas le cadre UE–États-Unis. Les documents internes écrivent « Anthropic PBC ».
- **Proposition** : « Anthropic (cocontractant : Anthropic Ireland, Limited, Irlande ; traitement réalisé aux
  États-Unis par le groupe Anthropic), sous-traitant d'intelligence artificielle, uniquement si vous avez accepté
  l'analyse automatique. Le transfert vers les États-Unis est encadré par les clauses contractuelles types de la
  Commission européenne prévues par l'accord de traitement des données d'Anthropic. »
- **À CONFIRMER avant publication** : l'entité qui figure réellement sur le compte et les factures.

### E2 — Conservation chez Anthropic : exceptions incomplètes

- **Publié** : suppression « sous 30 jours, sauf exceptions prévues par ses conditions (obligations légales,
  lutte contre les abus) ».
- **Constat (LU)** : un contenu signalé pour non-respect des règles d'usage est conservé jusqu'à 2 ans, et les
  scores de classement jusqu'à 7 ans.
- **Proposition** : « […] et les supprime sous 30 jours. Exceptions prévues par ses conditions : un contenu
  signalé par ses contrôles de sécurité peut être conservé jusqu'à deux ans, et ce qu'une obligation légale
  impose de garder. »

### E3 — Resend envoie aussi des e-mails aux clients

- **Publié** : « Resend, pour l'envoi des e-mails (confirmation de compte, notifications internes à l'équipe) ».
- **Constat (CODE)** : le serveur envoie au titulaire un e-mail « Vos livrables ClairDossier sont disponibles »
  à la fin d'une analyse ; le message ne contient ni titre ni contenu de dossier.
- **Proposition** : « Resend (Plus Five Five, Inc., États-Unis), pour l'envoi des e-mails : confirmation de
  compte, avis qu'un document de travail est disponible (sans contenu de dossier), notifications internes à
  l'équipe. »

### E4 — Transferts Resend et GitHub « en cours de confirmation »

- **Publié** : « l'encadrement de ces transferts hors de l'Union européenne est en cours de confirmation ».
- **Constat (LU)** : l'accord de Resend prévoit les clauses types et affirme le respect du cadre UE–États-Unis ;
  GitHub déclare être certifié à ce cadre et recourir aux clauses types.
- **Proposition** : « Resend et GitHub sont établis aux États-Unis. D'après leurs conditions publiques, ces
  transferts reposent sur les clauses contractuelles types de la Commission européenne et, pour les entités
  certifiées, sur le cadre de protection des données UE–États-Unis. »
- **À CONFIRMER avant publication** : présence de chaque entité sur la liste officielle (non lisible par l'outil).

### E5 — Supabase : entité et référence manquantes

- **Publié** (page Sécurité) : « Cadre de sous-traitance Supabase : référence à publier ici. »
- **Constat (LU)** : accord de traitement public, version 1 du 1er août 2026, intégré aux conditions ; il désigne
  Supabase Pte. Ltd (Singapour) et prévoit les clauses types.
- **Proposition** : « Accord de traitement des données Supabase (public, supabase.com/legal/dpa), intégré aux
  conditions du service ; données stockées dans la région choisie, Francfort. » Retirer la marque « à faire ».
- **À CONFIRMER** : entité du contrat ; accès éventuels depuis un pays tiers.

### E6 — Base légale de l'analyse : contrat et consentement à la fois

- **Publié** : base légale « principalement l'exécution du contrat » ; mais, dans « Vos droits » : « retirer
  votre consentement, notamment en désactivant l'analyse automatique ».
- **Constat** : les deux fondements sont affichés pour le même traitement. Le RGPD exige d'indiquer la base
  juridique (art. 13) ; le retrait n'a pas les mêmes effets selon la base retenue.
- **Proposition, variante contrat** : « L'analyse automatique est un service que vous activez : elle repose sur
  l'exécution du contrat. Vous pouvez l'arrêter à tout moment dans "Mon compte". »
  **Variante consentement** : « L'analyse automatique repose sur votre consentement, que vous pouvez retirer à
  tout moment dans "Mon compte" ; le retrait vaut pour l'avenir. »
- **Décision** : professionnel du droit (D2).

### E7 — Données sensibles, infractions et tiers : rien de précis

- **Publié** : « Les pièces peuvent mentionner des tiers : il vous appartient de ne déposer que les documents
  que vous êtes en droit de nous confier. »
- **Constat (LU)** : le traitement de données de santé, d'opinions, d'appartenance syndicale, etc. est interdit
  sauf exception de l'article 9 § 2 ; l'article 10 encadre les données d'infractions ; l'article 14 impose
  d'informer les personnes dont les données ne sont pas collectées auprès d'elles, sauf exceptions (efforts
  disproportionnés, secret professionnel).
- **Proposition** (à compléter par le juriste) : « Vos pièces peuvent contenir des données sensibles (santé, par
  exemple) ou relatives à des infractions, et des informations sur d'autres personnes. ClairDossier ne les
  recherche pas et ne les utilise que pour préparer vos documents. Il vous appartient de ne déposer que les
  documents que vous êtes en droit de nous confier et, si vous êtes un professionnel, d'informer les personnes
  concernées lorsque la loi vous y oblige. [Condition de l'article 9 retenue : À CONFIRMER.] »

### E8 — Assistant, mémoire et automatisations absents des « données collectées » et des durées

- **Publié** : les finalités citent l'assistant ; rien sur l'historique des échanges, les préférences
  mémorisées, les bilans et alertes automatiques, ni sur leurs durées.
- **Constat (CODE)** : historique par dossier (`assistant_turns`), jusqu'à 12 préférences
  (`assistant_preferences`), automatisations et notifications (`client_automations`, `client_notifications`).
- **Proposition — données** : « Échanges avec l'assistant et préférences de travail que vous lui indiquez ;
  rappels, bilans et alertes d'échéance que vous programmez, et les notifications qui en résultent. »
  **Finalité** : « Exécuter les rappels, bilans et alertes que vous avez programmés ; ils sont établis par nos
  serveurs à partir des échéances de vos dossiers et peuvent être suspendus à tout moment. »
  **Durée** : « Conservés avec le dossier ou le compte et supprimés avec lui. » (durée propre : À DÉCIDER)

### E9 — CGV, article 6 : la publication automatique n'est pas dite

- **Publié** : les documents « sont générés par un système d'intelligence artificielle et signalés comme tels »
  et « doivent être vérifiés par le Client ».
- **Constat (CODE)** : depuis le 28/11, les six documents paraissent dès qu'ils sont prêts, sans relecture
  humaine par ClairDossier.
- **Proposition**, à ajouter au deuxième paragraphe : « Ils sont mis à disposition automatiquement, sans
  relecture humaine préalable par ClairDossier. »

### E10 — Particuliers : rétractation, information précontractuelle, médiation, résiliation en ligne

- **Publié** : les CGV s'adressent à « tout client » ; aucune mention du droit de rétractation, du médiateur de
  la consommation ni d'un formulaire de rétractation.
- **Constat (LU)** : pour un contrat conclu à distance, le consommateur dispose de 14 jours pour se rétracter,
  à compter de la conclusion du contrat pour un service
  ([Code de la consommation, art. L221-18](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032226842)) ;
  sans information, le délai est prolongé de 12 mois ; si le service commence avant la fin du délai, il faut une
  demande expresse et le client qui se rétracte paie la part déjà fournie (art. L221-25) ; l'information
  précontractuelle comprend notamment les conditions de rétractation, le formulaire type et la possibilité de
  recourir à un médiateur (art. L221-5, version en vigueur depuis le 19 juin 2026)
  ([Légifrance, chapitre « Contrats conclus à distance »](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032221319/) ;
  [service-public, rétractation](https://www.service-public.gouv.fr/particuliers/vosdroits/F10485), vérifié le
  1er janvier 2026 ; [service-public, CGV](https://entreprendre.service-public.gouv.fr/vosdroits/F33527), vérifié
  le 1er juillet 2026). L'extension de l'article L221-3 aux petits professionnels vise les contrats conclus
  **hors établissement** : elle ne concerne pas, à la lecture, une souscription en ligne.
  Résiliation en ligne des abonnements : l'article L215-1-1 **n'a pas été lu** — À CONFIRMER.
- **Proposition, variante A (service réservé aux professionnels)**, à l'article 1 : « Le Service est réservé
  aux professionnels et aux associations agissant pour les besoins de leur activité. »
  **Variante B (ouvert aux particuliers)**, nouvel article : « Si vous êtes un consommateur, vous disposez de
  quatorze jours à compter de la souscription pour vous rétracter, sans motif, par tout écrit adressé à
  contact.clairdossier@icloud.com ou à l'aide du formulaire joint. Si vous demandez expressément que le Service
  commence avant la fin de ce délai, vous restez redevable de la part déjà fournie en cas de rétractation. En cas
  de litige, vous pouvez recourir gratuitement au médiateur de la consommation : [nom et coordonnées —
  À CONFIRMER]. » Avec la variante B : formulaire type, case de demande d'exécution immédiate au paiement,
  adhésion à un médiateur.
- **Décision** : fondateur (D4), puis professionnel du droit pour la rédaction.

### E11 — « Accord de traitement disponible sur simple demande »

- **Publié** (CGV, art. 7 ; page Sécurité) : un accord de traitement est disponible sur demande.
- **Constat** : le seul document existant est un projet non validé (`DPA_PROJET.md`), encore rédigé pour une
  activation « dossier par dossier » et une région d'hébergement « à confirmer ».
- **Proposition** : faire valider le contrat avant de le promettre ; d'ici là : « Un accord de traitement des
  données est en cours de finalisation pour les clients professionnels ; écrivez-nous pour le recevoir dès sa
  validation. »

### E12 — Durées publiées et purges réelles

- **Publié** : comptes « 12 mois après résiliation » ; journaux de connexion « 12 mois » ; journaux techniques
  de l'analyse « 90 jours ».
- **Constat (CODE)** : une purge à 90 jours existe pour les bilans de santé du moteur ; aucune purge
  automatique n'a été trouvée pour les autres durées (recherche par mots-clés dans les migrations et les
  fonctions) — À CONFIRMER.
- **Proposition** : ne pas changer le texte ; mettre en place les purges ou une procédure manuelle datée, puis
  le noter au registre.

### E13 — Page Sécurité : date et points ouverts

- **Publié** : `TRUST_UPDATED = '2026-09-18'` alors que des lignes sont datées du 28/11 ; point ouvert
  « Encadrement des transferts (Resend, GitHub) ».
- **Proposition** : date portée au jour de la mise à jour ; point ouvert remplacé par « Vérification de la
  présence de nos fournisseurs américains sur la liste officielle du cadre UE–États-Unis : à dater ici. »

### E14 — Paiement : transfert vers les États-Unis non mentionné

- **Publié** : « Stripe Payments Europe Ltd. (gestion des paiements) — Irlande. »
- **Constat (LU)** : l'accord de Stripe indique que les données sont transférées à Stripe, LLC (États-Unis).
- **Proposition** : ajouter « ; Stripe transfère des données vers les États-Unis selon les garanties prévues par
  son accord de traitement (clauses contractuelles types, cadre UE–États-Unis). »

### E15 — Hébergement du site public

- **Publié** (mentions légales) : site hébergé sur GitHub Pages.
- **Constat (LU)** : GitHub Pages n'est pas autorisé comme hébergement gratuit d'une activité en ligne.
- **Proposition** : aucun texte ; décision d'hébergement (D5), puis mise à jour de la rubrique « Hébergement ».

### E16 — Signalement de l'intelligence artificielle dans l'interface

- **Publié** : documents « signalés comme tels ».
- **Constat (CODE)** : la mention affichée par l'assistant est « Élément généré à partir de vos pièces, à
  vérifier ; ne constitue pas un conseil juridique » — le mot « intelligence artificielle » n'y figure pas.
  L'affichage exact sur chacun des six documents n'a pas été contrôlé : À CONFIRMER.
- **Proposition** : « Généré par intelligence artificielle à partir de vos pièces — à vérifier ; ne constitue
  pas un conseil juridique », sur l'assistant et sur chaque document. Motif : règlement (UE) 2024/1689,
  article 50 (voir `AIPD.md` § 5).

### Rien à signaler

Mentions légales : identité de l'éditeur et directeur de la publication ; page Cookies ; description de
l'acceptation unique par compte et de la désactivation (CGV art. 6, conforme au code).

## 2. Documents internes à réaligner (pas des textes publiés)

- `DPA_PROJET.md` : région Supabase « à confirmer » (relevée : Francfort) ; activation « dossier par dossier »
  (réelle : par compte) ; lignes Anthropic « à confirmer » (désormais lues, `SOUS_TRAITANTS.md` § 3).
- `DOSSIER_JURIDIQUE.md` : écrit que le site affiche des CGV « sans lecture automatique » ; l'article 6 a été
  remplacé le 28/11.

## 3. Décisions

### Qui n'appartiennent qu'au fondateur

| N° | Décision |
|---|---|
| D1 | Signer ou non l'AIPD ; accepter ou non les risques résiduels ; garder la publication automatique |
| D3 | Demander la conservation nulle à Anthropic |
| D4 | Ouvrir ou non le service aux particuliers (E10) |
| D5 | Changer d'hébergeur pour le site public (E15) |
| D6 | Ouvrir ou non l'analyse automatique aux avocats et aux autres professions tenues au secret, et à quelles conditions |
| D7 | Passer l'interrupteur de « pilote » à « ouvert » |
| D8 | Désigner ou non un délégué à la protection des données ; choisir un médiateur de la consommation |

### Qui demandent un professionnel du droit

| N° | Question |
|---|---|
| D2 | Base légale de l'analyse (E6) ; condition de l'article 9 et régime de l'article 10 (E7) ; information des tiers (art. 14) |
| J1 | Qualité de ClairDossier : responsable ou sous-traitant selon le client ; validation du contrat de sous-traitance |
| J2 | Fondement et analyse du transfert vers les États-Unis pour chaque fournisseur |
| J3 | Loi du 31 décembre 1971 : frontière entre document de travail et consultation juridique (art. 54) ; secret professionnel (art. 66-5) |
| J4 | Règlement sur l'IA : qualité de fournisseur ou de déployeur ; portée de l'article 50 ; annexe III |
| J5 | Faut-il consulter la CNIL avant d'ouvrir (RGPD, art. 36) |
| J6 | Clauses consommateurs si D4 = oui ; plafond de responsabilité des CGV face à un consommateur |

*Ce document n'est pas un avis juridique.*
