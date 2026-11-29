# Projets de textes juridiques — PROJET — À VALIDER, non publié

**Document de travail du 29/11/2026. Aucun texte ci-dessous n'est en ligne. `src/data/legal.ts` n'a pas été
modifié : les textes publiés ne changent que sur décision écrite du fondateur, après relecture par son conseil.
Ce document n'est pas un avis juridique.**

À quoi il sert : donner au fondateur et à son conseil des clauses prêtes à relire, pour les fonctions ajoutées
par la branche de travail (commit `0f7b18a`, non installée en production). Chaque projet répond à un écart
numéroté de `CONFORMITE_ECARTS.md` et à une décision (D9 à D15, J7 à J10).

Comment le lire :

- chaque projet porte la mention **« PROJET — À VALIDER, non publié »** ;
- **[À CONFIRMER]** dans une clause = un point à trancher avant publication ; la clause ne doit pas être publiée
  avec cette marque ;
- « S'appuie sur » = textes officiels **lus le 29/11/2026** sur la page citée. Ce qui n'a pas pu être lu est dit
  « non lu » et reste À CONFIRMER. Aucune règle de droit n'est affirmée au-delà de ce qui a été lu.

## 0. Textes officiels lus le 29/11/2026

| Texte | Ce qui a été lu | Où |
|---|---|---|
| RGPD, art. 4 (points 7 à 11) | Responsable, sous-traitant, destinataire, tiers, consentement | [CNIL, chapitre I](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre1) |
| RGPD, art. 5 § 1 (b, c, e, f) et § 2 | Finalités, minimisation, durée limitée, sécurité ; le responsable doit pouvoir démontrer | [CNIL, chapitre II](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2) |
| RGPD, **art. 6 § 1** | Les six bases : consentement, contrat ou mesures précontractuelles, obligation légale, intérêts vitaux, mission d'intérêt public, intérêts légitimes | même page |
| RGPD, art. 7 § 3 | Le consentement se retire à tout moment ; le retrait est aussi simple que l'accord ; il ne vaut que pour l'avenir | même page |
| RGPD, art. 12 § 1 | Information concise, transparente, compréhensible, aisément accessible | [CNIL, chapitre III](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3) |
| RGPD, **art. 13** § 1 à § 3 | Information à la collecte : identité, finalités et base juridique, destinataires, transferts et garanties, durée ou critères, droits, retrait du consentement, réclamation ; information préalable avant une nouvelle finalité | même page |
| RGPD, art. 14 § 1, § 2 f, § 3, § 5 | Données non collectées auprès de la personne : source ; un mois au plus, ou première communication ; dispense si la personne a déjà l'information | même page |
| RGPD, art. 17 § 1 et § 3 (b, e) | Effacement dans les meilleurs délais ; exceptions : obligation légale, défense de droits en justice | même page |
| RGPD, art. 20 § 1 | Portabilité : recevoir ses données dans un format structuré | même page |
| RGPD, **art. 28** § 1 à § 4 | Sous-traitant : garanties suffisantes ; pas d'autre sous-traitant sans autorisation écrite ; contrat (instruction documentée, confidentialité, sécurité, aide, suppression ou restitution, audits) ; le premier sous-traitant reste responsable du suivant | [CNIL, chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4) |
| RGPD, art. 29 et **art. 32** § 1, § 2, § 4 | Les personnes agissant sous l'autorité du responsable ou du sous-traitant ne traitent que sur instruction ; mesures de sécurité adaptées au risque | même page |
| RGPD, art. 30 § 1 ; art. 33 § 1 et § 2 ; art. 34 § 1 | Registre ; notification d'une violation sous 72 heures si possible ; information des personnes si le risque est élevé | même page |
| RGPD, **art. 35** § 1, § 3, § 7, § 11 | Analyse d'impact avant le traitement ; contenu ; réexamen quand le risque change | même page |
| Code de la consommation, art. L111-1 | Avant un contrat à titre onéreux avec un consommateur : caractéristiques, prix, délai, identité, garanties, médiateur (en vigueur depuis le 1er octobre 2021) | [Légifrance](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044142438) |
| Code de la consommation, art. L112-1 et L112-3 | Information sur les prix ; mode de calcul quand le prix ne peut pas être fixé à l'avance | [Légifrance, titre Ier](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032220899/) |
| Code de la consommation, art. L221-5, L221-11, L221-13, L221-14, L221-18, L221-25, L221-28 | Contrats à distance avec un consommateur : information précontractuelle (version du 19 juin 2026), confirmation sur support durable, bouton de commande, rétractation de 14 jours, exécution avant la fin du délai, exceptions | [Légifrance, contrats conclus à distance](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032221319/) |
| Conditions générales de vente | CGV entre professionnels et envers les consommateurs | [entreprendre.service-public.gouv.fr](https://entreprendre.service-public.gouv.fr/vosdroits/F33527) |
| Loi Informatique et Libertés, art. 82 | Lu **sur la page de la CNIL** (29/09/2020), pas sur Légifrance : consentement avant d'écrire ou de lire sur le terminal, sauf deux exemptions | [CNIL, « Que dit la loi ? »](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/que-dit-la-loi) |
| RFC 8291 (novembre 2017) | Chiffrement des messages poussés : contenu protégé contre l'inspection par le service de push ; l'heure, la taille et l'abonnement restent visibles | [rfc-editor.org](https://www.rfc-editor.org/rfc/rfc8291.html) |

Le RGPD a été lu sur le site de la CNIL, qui en reproduit le texte. Version du Journal officiel de l'Union
européenne : [EUR-Lex, règlement (UE) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj) — non relue ici.

**Non lus, donc À CONFIRMER** : Code de commerce, art. L441-1 (CGV entre professionnels) ; Code de la
consommation, art. L215-1-1 (résiliation en ligne) ; définition légale du consommateur et du non-professionnel ;
Code de commerce, art. L123-22 (durée des pièces comptables, déjà cité dans les textes publiés).

---

## A. Conditions générales de vente

### A1. Collaborateurs — nouvel article proposé (« Article 2 bis »)

**PROJET — À VALIDER, non publié.** Répond à E18 et E26. Décisions : D9, D15, J7.

> **Article 2 bis — Collaborateurs**
>
> Selon son offre, le Client titulaire de l'abonnement peut inviter des collaborateurs à travailler sur ses
> dossiers. Le nombre de collaborateurs inclus dans chaque offre est indiqué sur la page /tarifs.
> **[À CONFIRMER : la page ne l'indique pas encore — E19]**
>
> Chaque collaborateur utilise son propre compte, avec sa propre adresse électronique. Le Client lui donne un
> rôle : « lecteur », pour consulter les dossiers, les pièces, les échéances et les documents produits ; ou
> « éditeur », pour, en plus, déposer, renommer et classer des pièces, gérer les échéances et renommer un
> dossier.
>
> Un collaborateur n'accède ni à l'abonnement, ni aux factures, ni à l'assistant. Il ne peut ni valider, ni
> clôturer, ni supprimer un dossier.
>
> Les dossiers, les pièces et les documents produits restent ceux du Client. Les pièces déposées par un
> collaborateur sont décomptées de l'offre du Client. Si le Client a accepté l'analyse automatique (article 6),
> elles sont analysées dans les mêmes conditions que les siennes.
>
> Le Client choisit ses collaborateurs sous sa responsabilité. Il s'assure qu'il a le droit de leur ouvrir ses
> dossiers, en particulier quand les pièces sont couvertes par un secret professionnel ou une obligation de
> confidentialité, et il leur fait connaître les présentes conditions et la politique de confidentialité.
> **[À CONFIRMER par le conseil : portée de cette clause — J7]**
>
> Le Client peut retirer un collaborateur à tout moment : l'accès cesse immédiatement. Les copies qu'un
> collaborateur a déjà téléchargées restent en sa possession ; ClairDossier ne peut pas les reprendre. L'accès
> des collaborateurs cesse aussi quand l'abonnement du Client prend fin, ou quand leur nombre dépasse celui de
> l'offre. Un collaborateur peut quitter le compte du Client à tout moment.
>
> ClairDossier n'envoie pas d'invitation par e-mail : la personne invitée voit l'invitation en se connectant
> avec l'adresse électronique indiquée par le Client.

Et, à l'article 6, après la phrase sur l'acceptation donnée une seule fois pour l'ensemble du compte :

> Cette acceptation vaut aussi pour les pièces que les collaborateurs du Client déposent dans ses dossiers.

- **S'appuie sur.** RGPD, art. 28 § 3 a (le sous-traitant agit sur instruction documentée du responsable) et
  art. 29 et 32 § 4 (les personnes agissant sous l'autorité du responsable ne traitent que sur instruction) :
  quand le Client est un professionnel, c'est lui qui habilite ses collaborateurs. RGPD, art. 13 § 1 e : les
  destinataires font partie de l'information due.
- **Vérifié dans le code.** Rôles, fonctions fermées, perte d'accès immédiate, absence d'e-mail, analyse sous
  l'acceptation du titulaire : migration `20261201120000` et `20261128120000`.
- **À CONFIRMER avant publication.** Qualité des collaborateurs (J7) ; faut-il une nouvelle version des conditions
  de l'analyse et une nouvelle acceptation (E26) ; nombre de collaborateurs par offre réellement affiché (E19).

### A2. Suppression du compte — ajout proposé à l'article 4

**PROJET — À VALIDER, non publié.** Répond à E20. Décisions : D13, J9. **À ne publier qu'après l'essai réel de
la fonction en production** (`docs/recette/PLAN_MISE_EN_PRODUCTION.md`, § 7).

> **Suppression du compte.** Le Client peut supprimer lui-même son compte à tout moment, depuis « Mon compte »,
> après avoir saisi un mot de confirmation. La suppression est immédiate et définitive : les dossiers, les
> pièces et les documents produits sont effacés avec le compte et ne peuvent pas être récupérés. Le Client
> télécharge auparavant ce qu'il souhaite garder.
>
> **Variante 1 — état actuel du produit.** Supprimer le compte ne résilie pas l'abonnement. Le Client résilie
> d'abord son abonnement, depuis son espace de facturation ou par e-mail à contact.clairdossier@icloud.com.
>
> **Variante 2 — à retenir seulement si ClairDossier s'organise pour le faire.** La suppression du compte vaut
> demande de résiliation de l'abonnement : ClairDossier y met fin dans les meilleurs délais et rembourse, au
> prorata, les sommes versées pour la période postérieure. **[À TRANCHER : D13, J9]**
>
> Après la suppression restent seulement conservées, pour la durée indiquée dans la politique de
> confidentialité, les pièces comptables liées aux paiements, et, le temps de leur renouvellement, les
> sauvegardes techniques de l'hébergeur. **[Durée des sauvegardes : À CONFIRMER]**
>
> Si le Client était collaborateur d'un autre compte, la suppression de son propre compte lui retire cet accès ;
> les pièces qu'il y a déposées restent dans les dossiers du titulaire.

- **S'appuie sur.** RGPD, art. 17 § 1 (effacement dans les meilleurs délais) et § 3 b (exception : obligation
  légale de conservation) ; art. 20 § 1 (récupérer ses données avant de partir) ; art. 12 § 1 (information
  claire).
- **Vérifié dans le code.** Fichiers effacés d'abord, compte ensuite, tables liées par cascade ; le compte n'est
  pas supprimé si un fichier ne peut pas l'être ; l'abonnement n'est pas touché ; les pièces d'un collaborateur
  restent chez le titulaire (`supabase/functions/delete-account`, `_shared/account-erase.ts`, retour arrière de
  `20261201120000`).
- **À CONFIRMER avant publication.** Fonction déployée et essayée en production ; durée des sauvegardes de
  l'hébergeur ; règles de résiliation applicables à un consommateur (Code de la consommation, art. L215-1-1 :
  **non lu**).

### A3. Prestations complémentaires sur devis — nouvel article proposé (« Article 3 bis »)

**PROJET — À VALIDER, non publié.** Répond à E23. Décisions : D12, J10.

> **Article 3 bis — Prestations complémentaires sur devis**
>
> En plus des abonnements, ClairDossier peut proposer des prestations complémentaires, présentées dans l'espace
> client. Elles ne font pas partie de l'abonnement.
>
> Une demande de devis est gratuite. Elle n'engage ni le Client ni ClairDossier et n'entraîne aucun paiement.
> Une prestation indiquée « à l'étude » n'est pas encore proposée : ClairDossier peut ne pas y donner suite.
>
> Chaque prestation fait l'objet d'un devis écrit. Le devis précise le contenu de la prestation, son prix ou
> son mode de calcul, son délai ou sa durée, et ses conditions particulières. La prestation n'est réalisée
> qu'après acceptation écrite du devis par le Client. Pour cette prestation, le devis accepté l'emporte sur les
> présentes conditions en cas de contradiction.
>
> Si la prestation suppose de traiter de nouvelles données personnelles, ou de faire appel à un nouveau
> prestataire, le devis l'indique.
>
> **Prestations de communication et réseaux sociaux.** Rien n'est publié sans validation préalable du Client.
> ClairDossier ne demande jamais les identifiants des comptes du Client. Une publication est faite par le
> Client lui-même, ou par un accès que le Client a autorisé auprès du réseau concerné, dans le respect des
> conditions de ce réseau. Aucune pièce et aucune information tirée des dossiers du Client n'est utilisée pour
> ces prestations.

- **S'appuie sur.** Si le Client est un consommateur : Code de la consommation, art. L111-1 (caractéristiques,
  prix, délai d'exécution, identité, garanties, médiateur) et art. L112-3 (mode de calcul du prix) ; pour un
  contrat conclu à distance : art. L221-5 (information précontractuelle), L221-13 (confirmation sur support
  durable), L221-18 (rétractation de 14 jours) et L221-25 (exécution demandée avant la fin du délai) — leur
  application à ces prestations dépend de la décision D4 (service ouvert ou non aux particuliers) :
  **À CONFIRMER**. RGPD, art. 13 § 3 (informer avant de traiter des données pour une autre finalité) et
  art. 28 § 2 (pas de nouveau sous-traitant sans autorisation).
- **Règles des plateformes, lues le 29/11/2026.** [Conditions d'utilisation de LinkedIn](https://www.linkedin.com/legal/user-agreement)
  (3 novembre 2025) : pas de partage de compte (2.2) ; pas de robots ni de méthodes automatisées non autorisées
  pour créer ou partager des publications (8.2). [Conditions de la plateforme Meta](https://developers.facebook.com/terms/)
  (3 février 2026) : le prestataire technique agit pour le compte et sur instruction de son client.
  Conditions des interfaces de programmation de LinkedIn : **non lues**.
- **Vérifié dans le code (migration lue hors commit).** La demande n'a ni montant ni paiement ; le client peut
  l'annuler ; aucun e-mail ni SMS n'est envoyé.
- **À CONFIRMER avant publication.** Mentions à porter sur le devis lui-même ; règles entre professionnels (Code
  de commerce, art. L441-1 : **non lu**) ; pour chaque prestation vendue, mise à jour préalable du registre et
  de l'analyse d'impact.

### A4. Nombre de dossiers — phrase proposée à l'article 3 (seulement si D11 = « assumer »)

**PROJET — À VALIDER, non publié.** Répond à E22.

> Le nombre de dossiers indiqué pour chaque offre s'entend des dossiers validés pendant chaque période de
> facturation.

- **S'appuie sur.** Aucun texte de loi : c'est une précision commerciale, alignée sur la règle du serveur
  (`docs/recette/DROITS_PAR_OFFRE.md`, § 1 et § 6). Pour un consommateur, les caractéristiques essentielles du
  service font partie de l'information précontractuelle (Code de la consommation, art. L111-1).

---

## B. Politique de confidentialité

### B1. Notifications sur vos appareils

**PROJET — À VALIDER, non publié.** Répond à E21. Décisions : D10, J8. **À ne publier qu'avec les réponses aux
points À CONFIRMER : pays et garantie de transfert de chaque service.**

À ajouter dans « Données collectées » :

> Si vous activez les notifications sur un appareil : l'adresse d'abonnement que votre navigateur nous fournit,
> les clés qui servent à chiffrer le message pour cet appareil, le type de navigateur et la date.

Dans « Finalités du traitement » :

> Vous prévenir, sur votre appareil, qu'un bilan, une échéance ou des documents vous attendent dans votre
> espace. Le message ne contient jamais le titre d'un dossier, un nom, un montant ni un extrait de pièce.

Dans « Base légale » — **une seule variante à garder [J8]** :

> *Variante consentement.* Les notifications reposent sur votre consentement : vous les activez vous-même et
> pouvez les désactiver à tout moment dans « Mon compte ».
>
> *Variante contrat.* Les notifications sont une fonction du Service que vous activez vous-même ; vous pouvez
> les arrêter à tout moment dans « Mon compte ».

Dans « Destinataires des données » :

> Le service de notifications de votre navigateur — Google, Mozilla, Apple ou Microsoft selon le navigateur que
> vous utilisez — achemine le message jusqu'à votre appareil. Le message est chiffré pour votre appareil : ce
> service ne peut pas en lire le contenu. Il connaît l'adresse d'abonnement, l'heure d'envoi et la taille du
> message. Ces services peuvent traiter ces informations hors de l'Union européenne, notamment aux États-Unis.
> **[À CONFIRMER pour chaque service : pays, garantie de transfert, et moyen d'en obtenir une copie — art. 13
> § 1 f]**

Dans « Durée de conservation » :

> Abonnement aux notifications : jusqu'à ce que vous les désactiviez ou que vous vous déconnectiez de
> l'appareil. Il est aussi retiré quand le service de votre navigateur nous signale qu'il n'existe plus, et à la
> suppression de votre compte. **[Durée maximale : À DÉCIDER — D10]**

- **S'appuie sur.** RGPD, art. 6 § 1 a ou b ; art. 7 § 3 (retirer aussi simplement que l'on a accepté) ;
  art. 13 § 1 c, e et f et § 2 a et c. Loi Informatique et Libertés, art. 82, tel que présenté par la CNIL
  (l'abonnement est une information inscrite sur l'appareil ; exemption du service expressément demandé :
  À CONFIRMER). RFC 8291 pour le chiffrement.
- **Vérifié dans le code.** Message générique d'après le type seul ; retrait à la déconnexion ; liste fermée de
  quatre services ; désactivation par appareil ou partout (`push-send`, `_shared/web-push.ts`, `src/lib/push.ts`).
- **Lu sur les pages officielles.** `SOUS_TRAITANTS.md`, § 1 bis.

### B2. Collaborateurs

**PROJET — À VALIDER, non publié.** Répond à E17 et E18. Décisions : D9, J7.

Dans « Données collectées » :

> Si vous invitez un collaborateur : son adresse électronique, le rôle que vous lui donnez, les dates
> d'invitation, d'acceptation et de retrait.
>
> Si vous êtes collaborateur d'un compte : les mêmes informations, et votre identité comme auteur des pièces
> que vous déposez et des actions inscrites dans l'historique des dossiers. Votre adresse électronique nous a
> été indiquée par le titulaire qui vous a invité.

Dans « Destinataires des données » :

> Les collaborateurs que le titulaire d'un compte a invités accèdent aux dossiers de ce compte, à leurs pièces,
> à leurs échéances et aux documents produits. Le titulaire voit le nom et l'adresse électronique de ses
> collaborateurs ; un collaborateur voit le nom et l'adresse électronique du titulaire.

Nouveau paragraphe « Si vous êtes collaborateur » :

> Les pièces que vous déposez dans les dossiers d'un titulaire lui appartiennent. S'il a accepté l'analyse
> automatique, elles sont lues par notre sous-traitant d'intelligence artificielle, dans les conditions décrites
> ci-dessus. Vous pouvez quitter un compte à tout moment depuis « Mon compte ». Pour une demande qui porte sur
> le contenu d'un dossier, adressez-vous au titulaire du compte ; pour vos propres données de compte,
> écrivez-nous. **[Répartition à CONFIRMER — J1, J7]**

Dans « Sécurité », à la place de « Les données sont isolées par utilisateur : chaque client n'accède qu'aux
siennes » :

> Les données sont isolées par compte : chaque client n'accède qu'aux siennes. Les collaborateurs qu'un
> titulaire a invités n'accèdent qu'aux dossiers de ce titulaire, et seulement tant qu'il le permet.

- **S'appuie sur.** RGPD, art. 13 § 1 (identité, finalités, base, destinataires) et § 2 (durée, droits) ;
  art. 14 § 2 f et § 3 (source des données, information au plus tard à la première communication) pour
  l'adresse de l'invité ; art. 12 § 1.
- **Vérifié dans le code.** Ce que voit un collaborateur, ce qui lui est fermé, auteur réel imposé par la base :
  migration `20261201120000`.

### B3. Durées de conservation et droits en libre-service

**PROJET — À VALIDER, non publié.** Répond à E20 et E25. Décisions : D13, D14.

Dans « Durée de conservation », à la place de la ligne « Données de compte » :

> Données de compte : pendant toute la durée du contrat, puis 12 mois au plus après résiliation. Vous pouvez
> aussi supprimer vous-même votre compte à tout moment depuis « Mon compte » : vos dossiers, vos pièces et les
> documents produits sont alors effacés immédiatement et définitivement.

Lignes à ajouter — **durées entre crochets : propositions, À DÉCIDER** :

> Invitations et accès de collaborateurs : une invitation sans réponse est retirée après [30 jours] ; la trace
> d'un accès retiré est conservée [12 mois].
>
> Abonnements aux notifications : voir « Notifications » ; un abonnement resté sans envoi réussi est retiré
> après [12 mois].
>
> Demandes de devis : [3 ans] après votre dernière demande.
>
> Analyses et documents de travail produits automatiquement, y compris les calculs intermédiaires et
> l'empreinte technique des fichiers : conservés avec le dossier et supprimés avec lui.
>
> Fichiers partagés vers l'application depuis votre téléphone : gardés dans votre navigateur, sur votre
> appareil, jusqu'à ce que vous choisissiez un dossier ; au-delà de 30 minutes ils ne sont plus utilisés et sont
> effacés à l'ouverture suivante de l'application.

Dans « Vos droits », à la place de « exerçables sur demande » :

> Vous exercez vous-même plusieurs de ces droits depuis « Mon compte » : supprimer votre compte, arrêter
> l'analyse automatique, désactiver les notifications, quitter un compte dont vous êtes collaborateur. Les
> autres droits s'exercent sur demande :

- **S'appuie sur.** RGPD, art. 5 § 1 e (durée limitée à ce qui est nécessaire) ; art. 13 § 2 a (durée ou
  critères) ; art. 17 § 1 ; art. 7 § 3.
- **Vérifié dans le code.** Aucune purge n'existe aujourd'hui pour les invitations, les accès retirés, les
  abonnements en échec et les demandes de devis : **publier ces durées suppose de créer les purges d'abord**
  (même constat que l'écart E12). Validité de 30 minutes des fichiers partagés : `public/sw.js`.

### B4. Page « Cookies » — stockages sur votre appareil

**PROJET — À VALIDER, non publié.** Répond à E24. Question J8.

À ajouter à la liste « Cookies utilisés par ClairDossier » :

> Application installée : une page « hors connexion » et une icône sont gardées sur votre appareil, pour
> afficher un message quand le réseau manque. Aucune donnée de dossier n'y figure.
>
> Notifications, si vous les activez : votre navigateur garde l'abonnement de cet appareil jusqu'à ce que vous
> les désactiviez ou que vous vous déconnectiez.
>
> Partage d'un fichier vers l'application : les fichiers que vous partagez sont gardés dans votre navigateur le
> temps de choisir un dossier, 30 minutes au plus, puis effacés.

- **S'appuie sur.** Loi Informatique et Libertés, art. 82, tel que présenté par la CNIL : consentement avant
  d'écrire ou de lire sur le terminal, sauf ce qui est strictement nécessaire à un service expressément demandé
  par l'utilisateur. La page de la CNIL ne nomme pas ces techniques : **exemption À CONFIRMER**.

---

## C. Mentions courtes à l'écran (pas des textes juridiques publiés)

**PROJET — À VALIDER, non publié.** Ces phrases complètent l'information au moment utile (RGPD, art. 12 § 1 et
art. 13). Elles sont proposées aux personnes qui écrivent les écrans ; ce document ne modifie aucun code.

| Où | Mention proposée |
|---|---|
| Titulaire, sous le formulaire d'invitation | « Votre collaborateur verra vos dossiers, vos pièces et les documents produits. Les pièces qu'il dépose comptent dans votre offre et sont analysées comme les vôtres si vous avez accepté l'analyse automatique. » |
| Personne invitée, avant d'accepter | « En acceptant, vous accédez aux dossiers de cette personne. Les pièces que vous y déposez lui appartiennent et peuvent être analysées automatiquement si elle l'a accepté. Votre nom apparaît dans l'historique des dossiers. » |
| Notifications, sous l'interrupteur | « Le message ne contient jamais le détail d'un dossier. Il passe par le service de notifications de votre navigateur. » |
| Demande de devis, sous le champ libre | « N'écrivez ici aucune information confidentielle ni aucun élément d'un dossier. » |

---

## D. Avant toute publication

1. Décision écrite du fondateur, texte par texte (D15), après relecture par son conseil.
2. Lever chaque **[À CONFIRMER]** et chaque **[À DÉCIDER]** ; ne garder qu'une variante.
3. Ne publier une clause que si la fonction qu'elle décrit est **installée et essayée** en production (suppression
   du compte, collaborateurs, notifications, devis), et si les purges annoncées existent.
4. Publier le même jour que l'installation, jamais avant : un texte qui décrit une fonction absente est lui aussi
   un écart.
5. Mettre à jour la date des pages et la version des conditions de l'analyse si l'article 6 change (E26).
6. Reporter chaque texte publié dans `CONFORMITE_ECARTS.md` (écart clos, date).

*Ce document n'est pas un avis juridique.*
