# Écarts entre les textes publiés et le produit — PROJET — non validé juridiquement

**Document de travail du 28/11/2026. Aucun texte publié n'a été modifié : ce document propose. Les textes de
remplacement sont des projets à faire relire avant toute mise en ligne.**

Textes comparés : `src/data/legal.ts` (mentions légales du 18/09, CGV et confidentialité du 28/11) et
`src/data/trust.ts` (page Sécurité). Produit : code du dépôt au commit `770f99e`. Sources officielles :
consultées le 28/11/2026, liens dans `SOUS_TRAITANTS.md` et `AIPD.md`.

Légende : **LU** = lu sur la source officielle · **CODE** = constaté dans le dépôt · **À CONFIRMER** = non vérifié.

**Complément du 29/11/2026** : écarts E17 à E26 (§ 1 bis), documents internes (§ 2), décisions D9 à D15 et
questions J7 à J10 (§ 3). Produit comparé : branche de travail au commit `0f7b18a`, **non installée en
production**. Sources officielles relues le 29/11/2026. Les écarts E1 à E16 n'ont pas été réécrits. Les projets
de clauses sont réunis dans `PROJETS_TEXTES_JURIDIQUES.md`.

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

## 1 bis. Écarts ajoutés le 29/11/2026 (branche non installée)

Ces écarts n'existent pas encore en production : ils naîtront à l'installation des migrations `20261201120000`
à `20261201170000`. **Ils sont à traiter avant, ou le même jour.**

### E17 — Collaborateurs : information du collaborateur et du titulaire

- **Publié** : rien.
- **À l'écran (CODE)** : pour le titulaire, « Elle ne voit ni votre abonnement ni vos factures, et ne peut pas
  supprimer un dossier », « ce qu'il a déjà téléchargé reste en sa possession », « Aucun e-mail n'est envoyé :
  prévenez la personne ». Pour l'invité : « N'acceptez que si vous connaissez cette personne. »
- **Constat (LU)** : le responsable informe la personne, au moment où il obtient ses données, de son identité,
  des finalités et de la base juridique, des destinataires, des transferts, de la durée et de ses droits
  (RGPD, art. 13 § 1 et § 2). Quand les données ne viennent pas de la personne — ici l'adresse de l'invité,
  saisie par le titulaire —, l'information est due au plus tard à la première communication et dans le mois,
  sauf si la personne l'a déjà (art. 14 § 3 et § 5)
  ([CNIL, RGPD chapitre III](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3)).
  Rien ne dit au collaborateur : qui est responsable de ses données ; que les pièces qu'il dépose appartiennent
  au titulaire ; qu'elles peuvent être lues par un système d'IA, aux États-Unis, sous l'acceptation du
  titulaire ; que son nom figure au journal du dossier. Rien ne dit au titulaire : que le collaborateur voit
  aussi les analyses et les documents produits ; qu'une pièce déposée par un collaborateur consomme **ses**
  pages et **son** budget.
- **Proposition** : deux mentions d'écran et une clause de confidentialité —
  `PROJETS_TEXTES_JURIDIQUES.md`, § B2 et § C.
- **Décision** : D9, J7.

### E18 — Collaborateurs absents des CGV et de la politique de confidentialité

- **Publié** : CGV muettes sur l'accès de plusieurs personnes. Confidentialité, « Sécurité » : « Les données sont
  isolées par utilisateur : chaque client n'accède qu'aux siennes. » « Destinataires » : aucun collaborateur.
- **Constat (CODE)** : un collaborateur actif lit les dossiers du titulaire ; un éditeur y dépose des pièces. La
  phrase publiée deviendrait inexacte. Les destinataires font partie de l'information due (art. 13 § 1 e, LU).
- **Proposition** : `PROJETS_TEXTES_JURIDIQUES.md`, § A1 (CGV) et § B2 (confidentialité).
- **Décision** : D15, J7.

### E19 — Affichage commercial « 1 utilisateur »

- **Publié** (`src/data/pricing.ts`, **fichier gelé**) : « 1 utilisateur » sur six offres, « Utilisateurs sur
  devis » sur l'offre personnalisée.
- **Constat (CODE)** : la migration pose 0, 1, 4, 4, 14 collaborateurs, puis illimité pour les deux dernières
  offres, en plus du titulaire. À partir de l'offre Entrepreneur, « 1 utilisateur » serait faux — dans le sens
  favorable au client, mais faux. `docs/recette/QUOTAS_IA.md` annonce encore 2, 5 et 15 utilisateurs.
- **Proposition** : remplacer la ligne par « Vous seul », « Vous + 1 collaborateur », « Vous + 4
  collaborateurs », « Vous + 14 collaborateurs », « Collaborateurs illimités ». Modifier un fichier gelé demande
  une instruction écrite du fondateur.
- **En attendant** : option décrite au plan de mise en production (`docs/recette/PLAN_MISE_EN_PRODUCTION.md`,
  § 4, étape 1) — installer la migration pour son correctif de sécurité et **laisser les sièges à 0** tant que
  l'affichage n'est pas corrigé.
- **Décision** : D9.

### E20 — Suppression du compte : « sur demande » dans les textes, en libre-service dans le produit

- **Publié** : droits « exerçables sur demande », par e-mail, réponse sous 30 jours ; CGV art. 4 : copie des
  données sur demande, puis suppression ; durée : « contrat, puis 12 mois après résiliation ».
- **Constat (CODE)** : « Mon compte » offre « Supprimer mon compte » : après saisie d'un mot de confirmation, les
  fichiers puis le compte sont effacés aussitôt, sans retour possible. **La suppression ne résilie pas
  l'abonnement** (dit à l'écran) : un client peut supprimer son compte et rester prélevé. Les pièces comptables
  restent chez le prestataire de paiement. Sauvegardes de l'hébergeur : durée À CONFIRMER. Déploiement de la
  fonction `delete-account` en production : À CONFIRMER.
- **Constat (LU)** : la personne a droit à l'effacement « dans les meilleurs délais » (RGPD, art. 17 § 1) ;
  l'effacement peut être refusé pour respecter une obligation légale (art. 17 § 3 b) (CNIL, chapitre III).
- **Risque** : promettre « en libre-service » avant que la fonction soit déployée et essayée serait un
  engagement non tenu ; laisser courir un abonnement sur un compte supprimé expose à une réclamation.
- **Proposition** : `PROJETS_TEXTES_JURIDIQUES.md`, § A2 et § B3 ; ne publier qu'après l'essai prévu au plan de
  mise en production (§ 7).
- **Décision** : D13, J9.

### E21 — Notifications poussées absentes de la politique de confidentialité

- **Publié** : rien (ni donnée, ni finalité, ni destinataire, ni durée).
- **Constat (CODE, LU)** : abonnement de l'appareil conservé en base ; message générique remis au service de
  push du navigateur (Google, Mozilla, Apple, Microsoft), possiblement hors de l'Union (`SOUS_TRAITANTS.md`,
  § 1 bis). Destinataires, transferts et durée font partie de l'information due (art. 13 § 1 e et f, § 2 a, LU).
- **Proposition** : `PROJETS_TEXTES_JURIDIQUES.md`, § B1.
- **À CONFIRMER avant publication** : qualité des services de push et fondement du transfert (J8) ; durée de
  conservation des abonnements (D10).

### E22 — Plafond de dossiers : dossiers validés avant l'abonnement

- **Publié** : « 5 dossiers », « 10 dossiers », « 20 dossiers », « 50 dossiers », sans durée ; CGV art. 3 renvoie
  à la page des tarifs.
- **Constat** (`docs/recette/DROITS_PAR_OFFRE.md`, § 6, point 15) : un dossier validé **avant** l'abonnement
  n'est pas décompté de la période, mais devient analysable dès l'abonnement. Rejoué par test : 8 dossiers
  validés gratuitement puis 5 dans la période = 13 dossiers analysés pour une offre à 5. Les pages du mois et le
  budget bornent la dépense. L'écart est favorable au client ; il n'expose aucune donnée.
- **Proposition** : (a) décompter ces dossiers à l'activation de l'analyse — demande un développement ; ou
  (b) assumer et écrire la règle : « Le nombre de dossiers de votre offre s'entend des dossiers validés pendant
  chaque période de facturation. » (lié au point 1 du même tableau : préciser « par mois »).
- **Décision** : D11.

### E23 — Prestations sur devis : absentes des CGV ; réseaux sociaux

- **Publié** : CGV art. 3 : « Les tarifs en vigueur sont ceux publiés sur la page /tarifs ». Rien sur un devis.
- **Constat (CODE, lu hors commit)** : catalogue « Personnaliser mon espace » de 35 prestations (communication
  et réseaux sociaux, automatisation, pilotage, solutions sur mesure), marquées « sur devis » ou « à l'étude » ;
  la demande n'emporte ni prix ni engagement.
- **Constat (LU)** — pour un client consommateur : avant le contrat, le professionnel communique les
  caractéristiques essentielles, le prix, le délai d'exécution, son identité, les garanties et la possibilité
  de recourir à un médiateur ([Code de la consommation, art. L111-1](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044142438),
  en vigueur depuis le 1er octobre 2021) ; quand le prix ne peut pas être calculé à l'avance, il indique le mode
  de calcul (art. L112-3, [même titre](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032220899/)).
  Entre professionnels, les CGV portent sur les conditions de vente, le prix, le règlement et les pénalités de
  retard ([entreprendre.service-public.gouv.fr](https://entreprendre.service-public.gouv.fr/vosdroits/F33527),
  qui renvoie au Code de commerce, art. L441-1 — article non relu : À CONFIRMER).
- **Constat (LU) — règles des plateformes.** [Conditions d'utilisation de LinkedIn](https://www.linkedin.com/legal/user-agreement)
  (en vigueur le 3 novembre 2025) : le membre ne partage pas son compte (2.2) ; sont interdits les robots et
  méthodes automatisées non autorisées pour accéder aux services, y compris créer ou partager des publications
  (8.2). [Conditions de la plateforme Meta](https://developers.facebook.com/terms/) (mises à jour le 3 février
  2026, lues en version allemande) : un prestataire technique n'agit que pour le compte et sur instruction de
  son client ; il garde la preuve de l'accord de l'utilisateur avant tout partage de données. Conditions des
  interfaces de programmation de LinkedIn : **non lues, À CONFIRMER**
  ([linkedin.com/legal/l/api-terms-of-use](https://www.linkedin.com/legal/l/api-terms-of-use)).
- **Conséquences** : (1) jamais d'identifiants du client entre les mains de ClairDossier ; publier seulement par
  une voie autorisée par la plateforme, ou par le client lui-même ; (2) **aucune donnée de dossier** dans une
  publication ni chez un outil de communication ; (3) chaque prestation qui ouvre un nouveau flux de données
  (messagerie, logiciel de gestion, agent spécialisé, marque blanche) est un nouveau traitement : registre et
  analyse d'impact **avant** la vente.
- **Proposition** : `PROJETS_TEXTES_JURIDIQUES.md`, § A3.
- **Décision** : D12, J10.

### E24 — Page Cookies : nouveaux stockages sur l'appareil

- **Publié** : deux éléments en stockage local (session, brouillon de formulaire).
- **Constat (CODE)** : s'ajoutent l'abonnement aux notifications tenu par le navigateur, les fichiers partagés
  gardés 30 minutes au plus (IndexedDB), et la page « hors connexion » mise en cache par l'application installée.
- **Constat (LU)** : le dépôt ou la lecture d'informations sur le terminal demande un consentement, sauf ce qui
  est strictement nécessaire à un service expressément demandé par l'utilisateur
  ([CNIL, « Que dit la loi ? »](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/que-dit-la-loi)).
  La page de la CNIL ne cite pas ces techniques une à une : exemption À CONFIRMER (J8).
- **Proposition** : `PROJETS_TEXTES_JURIDIQUES.md`, § B4.

### E25 — Durées de conservation non fixées

- **Publié** : aucune durée pour ces données (elles n'existent pas encore en production).
- **Constat (CODE)** : pas de purge pour une adhésion révoquée, une invitation jamais acceptée, un abonnement
  d'appareil en échec répété, une demande de devis close. La durée de conservation, ou ses critères, fait partie
  de l'information due (art. 13 § 2 a, LU) ; les données ne sont pas gardées plus longtemps que nécessaire
  (art. 5 § 1 e, LU — [CNIL, RGPD chapitre II](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2)).
- **Proposition** (À CONFIRMER) : invitation sans réponse, 30 jours ; adhésion révoquée, 12 mois ; abonnement
  d'appareil sans envoi réussi, 12 mois ; demande de devis, 3 ans après la dernière. Synthèses partielles et
  empreintes : « avec le dossier ».
- **Décision** : D14.

### E26 — Acceptation de l'analyse automatique et pièces des collaborateurs

- **Publié** (CGV art. 6) : acceptation « donnée une seule fois pour l'ensemble du compte » ; lecture des pièces
  « déposées après cette acceptation ».
- **Constat (CODE)** : la version acceptée (`ia-2026-11`) date d'avant les collaborateurs. Une pièce déposée par
  un collaborateur est lue sous cette même acceptation. Le texte ne le dit pas.
- **Proposition** : ajouter à l'article 6 : « Cette acceptation vaut aussi pour les pièces que vos
  collaborateurs déposent dans vos dossiers. » Faut-il une nouvelle version des conditions et une nouvelle
  acceptation par les titulaires déjà inscrits : À CONFIRMER (J7).

## 2. Documents internes à réaligner (pas des textes publiés)

- `DPA_PROJET.md` : région Supabase « à confirmer » (relevée : Francfort) ; activation « dossier par dossier »
  (réelle : par compte) ; lignes Anthropic « à confirmer » (désormais lues, `SOUS_TRAITANTS.md` § 3).
- `DOSSIER_JURIDIQUE.md` : écrit que le site affiche des CGV « sans lecture automatique » ; l'article 6 a été
  remplacé le 28/11.
- Ajouts du 29/11/2026 : `docs/recette/QUOTAS_IA.md` annonce 2, 5 et 15 utilisateurs (migration : 0, 1, 4, 4,
  14, illimité) ; `docs/recette/PWA.md` classe encore « notifications poussées » et « partage d'un fichier » en
  « NON DÉVELOPPÉ » ; `DPA_PROJET.md` ne connaît ni les collaborateurs du client ni les services de push.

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
| D9 | Collaborateurs : les ouvrir ou non ; nombre par offre (0, 1, 4, 4, 14, illimité) ; instruction écrite pour corriger « 1 utilisateur » dans le fichier gelé des tarifs (E17, E19) |
| D10 | Notifications poussées : les activer ou non (clé publique dans le build) ; durée de conservation des abonnements d'appareil (E21) |
| D11 | Dossiers validés avant l'abonnement : les décompter (développement) ou assumer l'écart et l'écrire (E22) |
| D12 | Prestations sur devis : ouvrir ou non le catalogue ; lesquelles vendre ; règle « aucune donnée de dossier » pour les réseaux sociaux (E23) |
| D13 | Suppression du compte : publier l'engagement « en libre-service » ; que faire de l'abonnement en cours à la suppression (E20) |
| D14 | Durées de conservation manquantes (E25) |
| D15 | Publier ou non chaque projet de `PROJETS_TEXTES_JURIDIQUES.md` — décision écrite, texte par texte |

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
| J7 | Collaborateurs : personnes agissant sous l'autorité du client ou destinataires ; information due (art. 13 et 14) ; nouvelle acceptation de l'analyse nécessaire ou non (E17, E18, E26) |
| J8 | Services de push des navigateurs : sous-traitants, destinataires ou tiers ; fondement du transfert ; base légale des notifications ; exemption de consentement pour les stockages sur l'appareil (E21, E24) |
| J9 | Suppression du compte avec un abonnement en cours : résiliation, remboursement au prorata prévu par les CGV art. 4, cas du consommateur (E20) |
| J10 | Prestations sur devis : clause des CGV, mentions précontractuelles, mandat de publication au nom du client, conformité aux règles des plateformes (E23) |

*Ce document n'est pas un avis juridique.*
