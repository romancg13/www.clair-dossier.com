# Conformité du moteur souverain de Max

Établi le 30/11/2026, **mis à jour le 01/12/2026** pour l'hébergement de Max chez un **fournisseur de cartes
graphiques (GPU) tiers**, dans l'Union ou aux États-Unis. **Ce document n'est pas un avis juridique** et ne conclut
à aucune conformité acquise. L'AIPD (`docs/ia/AIPD.md`) **reste à mettre à jour et à signer** ; ce document en est
une annexe de travail.

Statuts : **VÉRIFIÉ 01/12** = texte officiel lu pendant la session du 01/12 (source en § 13) ·
**LU 30/11** = lu le 30/11 · **INTERPRÉTATION** = lecture de travail, à faire confirmer par un juriste ·
**HYPOTHÈSE** = raisonnement non vérifié · **À CONFIRMER** = non vérifié sur une source officielle.
Aucune jurisprudence n'est citée : aucune n'a été lue.

Rappel permanent : **pendant les essais, uniquement des données fictives** (comptes et pièces synthétiques sur la
recette `vqtqlctjgfjngkqzvtzx`). Aucune donnée réelle ne part vers un fournisseur GPU tant que les prérequis des § 0
et § 11 ne sont pas levés.

## 0. Prérequis commercial : décision écrite de Roman et textes publics (constat du 01/12)

- Règle de Roman (instructions ClairDossier) : **aucune fonction IA sur les documents sans décision écrite de
  Roman**. Cette décision écrite n'existe pas dans le dépôt : elle reste le **premier prérequis** à toute
  commercialisation de l'analyse documentaire par Max.
- **VÉRIFIÉ 01/12** : les CGV **publiées** sur `https://www.clair-dossier.com/cgv.md` (« Dernière mise à jour :
  28 novembre 2026 », identiques à `origin/main`) ne contiennent **plus** l'exclusion de lecture automatique :
  l'article 6 prévoit une lecture et une analyse automatiques **sur acceptation expresse** et précise que
  « l'analyse est réalisée par le sous-traitant Anthropic ». La politique de confidentialité publiée (même date)
  cite Anthropic, « Traitement aux États-Unis », encadré par clauses contractuelles types. La branche locale `main`
  est en retard (version du 20/09/2026, qui excluait toute lecture) : ne pas la prendre pour référence.
- Conséquences :
  1. l'exclusion invoquée dans les consignes de mission ne figure plus dans le texte en ligne ; la condition
     opposable aujourd'hui est donc la **règle interne** (décision écrite de Roman), pas les CGV ;
  2. le jour où Max remplace Anthropic, l'article 6 des CGV et la politique de confidentialité deviennent
     **inexacts** (sous-traitant, pays, garanties de transfert) : ils doivent être réécrits, relus par un avocat
     et publiés **dans la même mise en ligne** que la bascule (`docs/recette/DOSSIER_JURIDIQUE.md`) ;
  3. si l'IA est réellement active en production avec Anthropic, ce point sort du périmètre de ce document mais
     doit être confirmé par Roman (activation effective : **À CONFIRMER**).

## 1. Ce que l'hébergement chez un fournisseur GPU change et ne change pas

Décision du fondateur du 30/11 (`HEBERGEMENT.md`) : le Mac ne sert **jamais** de serveur, aucun tunnel vers le
Mac. Les constats du 30/11 sur le Mac et le quick tunnel Cloudflare ne valent donc plus que pour les essais
locaux sur données fictives (§ 9).

| Change | Ne change pas |
|---|---|
| Anthropic (États-Unis) n'est plus le destinataire des pièces ; le nouveau destinataire est **l'hébergeur GPU** | ClairDossier reste **responsable de traitement** envers ses clients particuliers, et probablement **sous-traitant** de ses clients professionnels (qualification à confirmer) |
| L'hébergeur n'exécute aucun modèle pour nous : il loue la machine. Mais il a un **accès physique et administrateur** possible à la machine, aux disques et à la mémoire | Les obligations de sécurité, minimisation, conservation, information et AIPD restent entières |
| Les données ne servent à entraîner aucun modèle (par construction : poids figés, aucun envoi à un éditeur) | L'exactitude des réponses reste un risque (modèles plus petits ; voir `SECURITE.md` LLM09) |
| Aux États-Unis : un **transfert hors Union** apparaît (chapitre V du RGPD) ; dans l'Union : pas de transfert si aucun maillon (support, maison mère, sauvegarde) n'est hors Union | La frontière information / consultation juridique (loi de 1971) ne dépend pas de l'hébergeur |

## 2. RGPD (règlement (UE) 2016/679) — textes relus le 01/12

| Article | Ce que dit le texte (VÉRIFIÉ 01/12) | Application à un hébergeur GPU |
|---|---|---|
| 28 § 1 | Recours « uniquement » à des sous-traitants présentant des « garanties suffisantes » de mesures techniques et organisationnelles appropriées | Choisir l'hébergeur sur pièces (DPA, mesures de sécurité, localisation), pas sur le seul prix |
| 28 § 2 | Pas d'autre sous-traitant sans autorisation écrite préalable ; en cas d'autorisation générale, information préalable des changements et droit d'objection | Obtenir la liste des sous-traitants ultérieurs de l'hébergeur. Côté clients professionnels : leur notifier l'ajout de l'hébergeur avant usage (INTERPRÉTATION, selon le DPA ClairDossier `docs/ia/DPA_PROJET.md`) |
| 28 § 3 a)–h) | Contrat écrit fixant objet, durée, nature, finalité, types de données, catégories de personnes ; le sous-traitant agit sur instruction documentée (y compris pour les transferts), confidentialité des personnes autorisées, mesures de l'art. 32, règles de sous-traitance ultérieure, aide aux droits des personnes et aux art. 32 à 36, suppression ou restitution en fin de contrat, informations et **audits** | Liste de contrôle du DPA de l'hébergeur (§ 6) |
| 28 § 4 | Mêmes obligations imposées en cascade ; le sous-traitant initial reste pleinement responsable | Vaut pour ClairDossier envers ses clients professionnels |
| 32 § 1 | Mesures adaptées au risque, notamment pseudonymisation et chiffrement ; confidentialité, intégrité, disponibilité, résilience ; rétablissement après incident ; tests réguliers | TLS terminé **sur notre serveur** (Caddy), jeton de passerelle, disque chiffré, aucun journal de contenu, effacement des caches ; test de restauration et procédure d'incident datés (§ 5) |
| 32 § 4 | Toute personne ayant accès agit sur instruction | Vise aussi le personnel de l'hébergeur : clause de confidentialité au DPA |
| 35 § 1, § 3 b), § 7, § 11 | AIPD avant traitement si risque élevé, notamment nouvelles technologies ; requise pour les données des art. 9 et 10 **à grande échelle** ; contenu minimal (description, nécessité, risques, mesures) ; réexamen quand le risque change | Le changement d'hébergeur et de pays **modifie le risque** : l'AIPD doit être réexaminée (art. 35 § 11) puis signée |
| 44 | Tout transfert hors Union n'est licite que si le chapitre V est respecté, y compris pour les transferts ultérieurs | Vaut pour l'hébergeur américain **et** pour un hébergeur de l'Union qui ferait intervenir un support ou une sauvegarde hors Union |
| 45 § 1 | Transfert possible vers un pays bénéficiant d'une décision d'adéquation, sans autorisation spécifique | États-Unis : décision 2023/1795, limitée aux organisations inscrites (§ 3) |
| 46 § 1, § 2 c) | À défaut, garanties appropriées, dont les **clauses types** adoptées par la Commission, avec droits opposables et voies de droit effectives | Clauses contractuelles types, décision 2021/914 (§ 3) |
| 48 | Une décision d'une juridiction ou autorité d'un pays tiers exigeant une divulgation n'est reconnue que sur la base d'un accord international | Risque propre aux hébergeurs soumis à un droit extra-européen (même avec serveurs dans l'Union : HYPOTHÈSE à faire confirmer) |
| 49 § 1 | Dérogations (consentement explicite, contrat, etc.) ; le second alinéa vise un transfert qui « ne revêt pas de caractère répétitif » | INTERPRÉTATION : un service SaaS transfère en continu ; les dérogations ne sont **pas** une base adaptée pour Max |

Articles 5, 6, 9, 10, 13-14, 25, 30, 33-34, 36 : non relus le 01/12 (**À CONFIRMER**) ; leur application reste
celle décrite dans `docs/ia/AIPD.md` et `docs/recette/MOTEUR_ET_CONFORMITE.md` B.1.

## 3. Transferts vers les États-Unis : les deux outils possibles

**Décision d'adéquation UE–États-Unis (« cadre de protection des données »)** — décision d'exécution (UE)
2023/1795 du 10 juillet 2023, **VÉRIFIÉ 01/12** : article 1er, les États-Unis assurent un niveau adéquat pour les
données transférées vers des organisations « qui figurent sur la "liste du cadre de protection des données" »
tenue par le ministère du commerce. Article 3 : suivi permanent par la Commission, qui peut suspendre, modifier ou
abroger. La page « Adequacy decisions » de la Commission (VÉRIFIÉ 01/12) cite toujours les États-Unis
(« commercial organisations participating in the EU-US Data Privacy Framework ») et un premier réexamen publié
le 9 octobre 2024, sans mention de suspension. **Inscription de chaque fournisseur sur la liste, périmètre de
l'inscription et filiale réellement contractante : À CONFIRMER fournisseur par fournisseur** (recherche sur le
site officiel du cadre, faite par Roman ou en sa présence ; non faite ici).

**Clauses contractuelles types** — décision d'exécution (UE) 2021/914 du 4 juin 2021, **VÉRIFIÉ 01/12** :
garanties appropriées au sens de l'art. 46 § 2 c), et couvrent aussi l'art. 28 § 3 et 4 pour les relations de
responsable à sous-traitant. Modules : **2** (responsable → sous-traitant : ClairDossier pour ses clients
particuliers → hébergeur) et **3** (sous-traitant → sous-traitant : ClairDossier pour ses clients professionnels
→ hébergeur). Clause 14 : les parties garantissent qu'aucune loi ou pratique du pays de destination n'empêche
l'importateur de respecter les clauses, en tenant compte notamment des circonstances du transfert et des règles
d'accès des autorités publiques ; c'est l'**analyse d'impact des transferts (AITD)**, pour laquelle la CNIL
annonce un guide final (page « Transférer des données hors de l'UE », VÉRIFIÉ 01/12 ; contenu du guide non lu,
**À CONFIRMER**).

INTERPRÉTATION : même avec l'une de ces bases, des pièces couvertes par le secret de l'avocat (§ 7) hébergées par
une société soumise au droit américain restent exposées à des demandes d'autorités étrangères (art. 48) ; la
mesure la plus forte reste l'hébergement dans l'Union par une société non soumise à un droit extra-européen.

## 4. Tableau par région : garanties nécessaires avant toute donnée réelle

| Garantie | Hébergeur GPU dans l'Union | Hébergeur GPU aux États-Unis | Base |
|---|---|---|---|
| Contrat de sous-traitance (DPA) conforme à l'art. 28 § 3 a)–h) | Obligatoire | Obligatoire (peut être porté par les clauses types modules 2/3) | RGPD 28 (VÉRIFIÉ) ; 2021/914 art. 1 § 2 (VÉRIFIÉ) |
| Liste des sous-traitants ultérieurs et droit d'objection | Obligatoire | Obligatoire, avec pays de chacun | RGPD 28 § 2 et § 4 (VÉRIFIÉ) |
| Engagement écrit de localisation : région, centre de données, **support et sauvegardes** | Obligatoire pour affirmer « pas de transfert » | Obligatoire pour délimiter le transfert | RGPD 44 (VÉRIFIÉ) ; INTERPRÉTATION |
| Outil de transfert | Aucun si tout reste dans l'Union ; sinon comme colonne de droite pour le maillon concerné | **Inscription au cadre UE–États-Unis** (preuve datée) **ou** clauses types modules 2/3 signées + AITD (clause 14) + mesures complémentaires | RGPD 45-46 ; 2023/1795 ; 2021/914 (VÉRIFIÉ) |
| Dérogations de l'art. 49 | Sans objet | **Non utilisables** pour un service continu | RGPD 49 § 1 (VÉRIFIÉ) ; INTERPRÉTATION |
| Exposition à un droit étranger (maison mère, accès des autorités) | À vérifier : actionnariat et droit applicable à l'hébergeur (**À CONFIRMER** par fournisseur) | Certaine ; à documenter dans l'AITD | RGPD 48 (VÉRIFIÉ) ; HYPOTHÈSE |
| Sécurité (art. 32) : TLS terminé sur notre serveur, disque chiffré, jeton, aucun journal de contenu, effacement à la résiliation | Obligatoire | Obligatoire, plus chiffrement de bout en bout sans terminaison chez un tiers | RGPD 32 (VÉRIFIÉ) ; `SECURITE.md` |
| Notification des violations par l'hébergeur, avec délai contractuel | Obligatoire | Obligatoire | RGPD 28 § 3 f) (VÉRIFIÉ) ; délai de l'art. 33 non relu (**À CONFIRMER**) |
| Droit d'audit ou rapports d'audit tiers | Obligatoire | Obligatoire | RGPD 28 § 3 h) (VÉRIFIÉ) |
| Suppression ou restitution en fin de contrat, preuve d'effacement des disques | Obligatoire | Obligatoire | RGPD 28 § 3 g) (VÉRIFIÉ) |
| AIPD réexaminée et signée | Obligatoire | Obligatoire, avec l'AITD en annexe | RGPD 35 § 1, § 11 (VÉRIFIÉ) |
| Information des personnes (destinataire, pays, garanties) | Mise à jour de la politique de confidentialité | Idem + mention du transfert et de l'outil | RGPD 13-14 (non relus, **À CONFIRMER**) |
| Ouverture aux cabinets d'avocats (secret) | Possible après avis d'un avocat | **Déconseillée** (INTERPRÉTATION) ; avis d'un avocat obligatoire | Loi 1971 art. 66-5 (VÉRIFIÉ) |
| Recommandation CNIL | Hébergement externe acceptable si contrat de sous-traitance et sécurité ; « sur site » privilégié pour les données sensibles | Idem + encadrer le traitement par le destinataire hors Union | CNIL, Q/R IA générative (VÉRIFIÉ 01/12) |

**Conclusion de travail (INTERPRÉTATION)** : l'option **Union européenne** (hébergeur établi dans l'Union, sans
support ni sauvegarde hors Union) est la seule compatible à court terme avec le positionnement « souverain » et
avec une ouverture future aux avocats. L'option **États-Unis** n'est défendable que pour des essais sur données
fictives, ou après inscription au cadre UE–États-Unis vérifiée **et** avis d'un avocat sur le secret.

## 5. Mesures techniques propres à un hébergeur tiers (RGPD art. 32)

- TLS terminé sur **notre** serveur (Caddy) ; aucune terminaison chez un frontal tiers ; jeton de passerelle
  (`MAX_INFERENCE_TOKEN`, jamais écrit dans le dépôt) ; pare-feu limitant l'accès aux fonctions Edge.
- Aucune journalisation du contenu des requêtes ni des réponses (passerelle et moteur) ; cache de contexte en
  mémoire uniquement ; pas d'échange (swap) sur disque non chiffré.
- Disque chiffré ; à la résiliation, effacement documenté et demande de preuve d'effacement à l'hébergeur.
- Limite reconnue (HYPOTHÈSE) : l'hébergeur garde un accès physique et administrateur possible à la machine et à
  la mémoire du GPU ; seuls le contrat (DPA, confidentialité) et le choix de l'hébergeur couvrent ce risque.
  L'informatique confidentielle sur GPU n'a pas été évaluée (**À CONFIRMER**).
- Interrupteur de coupure (`MAX_PROVIDER`) et secours `_B` : le secours doit offrir **les mêmes garanties** ; un
  secours hors Union réintroduit un transfert.

## 6. Documents contractuels à obtenir de l'hébergeur (avant toute donnée réelle)

Aucun de ces documents n'est accepté ni signé par l'agent : les récupérer, les archiver datés dans
`docs/ia/` (hors ce dossier), puis Roman décide.

1. **Conditions générales et politique d'usage acceptable** (vérifier que l'inférence pour des tiers est permise).
2. **DPA / contrat de sous-traitance** couvrant point par point l'art. 28 § 3 a)–h) ; préciser si sa conclusion
   est automatique ou à faire dans l'espace client (Hetzner : « not concluded automatically », LU 30/11 dans
   `HEBERGEMENT.md` ; OVHcloud, Scaleway, Koyeb : **À CONFIRMER**).
3. **Liste des sous-traitants ultérieurs** (nom, pays, rôle) et procédure de notification des changements.
4. **Engagement de localisation** : région et centre de données de la machine louée, lieux du support, des
   sauvegardes et des journaux techniques.
5. **Annexe de mesures de sécurité** (art. 32) et attestations de certification revendiquées (rapport d'audit
   ou certificat en cours de validité ; normes : **À CONFIRMER** selon le fournisseur).
6. **Procédure de notification des violations** avec délai contractuel et point de contact.
7. **Clause d'effacement** des disques et de la mémoire en fin de contrat, avec forme de la preuve.
8. **Clause d'audit** ou mise à disposition de rapports d'audit tiers.
9. Pour un hébergeur **aux États-Unis**, en plus : preuve d'inscription au cadre UE–États-Unis (entité exacte,
   date, périmètre) **ou** clauses contractuelles types 2021/914 modules 2 et 3 complétées et signées ; éléments
   pour l'AITD (droit applicable, politique de réponse aux demandes des autorités, rapport de transparence s'il
   existe) ; entité contractante et loi du contrat.
10. Pour un hébergeur **dans l'Union**, en plus : actionnariat et droit applicable (absence de maison mère soumise à
    un droit extra-européen, ou analyse du risque si c'est le cas).
11. Conditions de niveau de service (disponibilité, interruptions), utiles à la page Sécurité.

## 7. Loi n° 71-1130 du 31 décembre 1971

**VÉRIFIÉ 01/12** dans la base LEGI officielle de la DILA (données de Légifrance) : export complet du 08/11/2026,
plus contrôle des **26 fichiers de mise à jour quotidienne** du 08/11 au 30/11/2026. Le site legifrance.gouv.fr
refuse toujours l'accès automatisé (HTTP 403 le 01/12).

- **Art. 54** (version en vigueur depuis le 1er janvier 2020, issue de l'ordonnance n° 2019-964, art. 35) :
  « Nul ne peut, directement ou par personne interposée, à titre habituel et rémunéré, donner des consultations
  juridiques ou rédiger des actes sous seing privé, pour autrui » sans remplir les conditions de diplôme ou de
  compétence, d'honorabilité et d'autorisation des articles suivants. Non modifié par les mises à jour du 08 au
  30/11.
- **Art. 66-5** (version en vigueur depuis le 30 mars 2011, loi n° 2011-331, art. 4) : « en toutes matières », en
  conseil comme en défense, les consultations, correspondances avocat-client et entre confrères (hors mention
  « officielle »), les notes d'entretien et « toutes les pièces du dossier » sont couvertes par le secret
  professionnel. Non modifié du 08 au 30/11.
- **Art. 66-2** : une nouvelle rédaction (loi n° 2026-122 du 23 février 2026, art. 1) ajoute l'apposition illicite
  de la mention « confidentiel - consultation juridique - juriste d'entreprise » ; les données DILA donnent une
  entrée en vigueur au **1er janvier 2027** pour la nouvelle version et une fin au **1er février 2027** pour
  l'ancienne : date exacte **À CONFIRMER**. Sans effet sur le périmètre de Max, la sanction pénale de la
  consultation illicite demeurant (peines de l'art. 72).

**Ce que l'hébergement change (INTERPRÉTATION)** : rien pour l'art. 54 (la frontière dépend des sorties de Max,
pas du lieu de calcul). Pour l'art. 66-5, chaque nouvel accès possible aux pièces (hébergeur, son support, une
autorité étrangère) pèse sur l'avocat utilisateur, dont le secret est une obligation personnelle. D'où : aucune
ouverture aux cabinets sans avis écrit d'un avocat ; hébergeur dans l'Union de préférence.

**Frontière information / consultation pour Max** (analyse de travail, à faire confirmer par un avocat) :

| Autorisé (information, documentation) | Hors champ (consultation, rédaction d'acte) |
|---|---|
| résumer les pièces déposées, avec citations | dire au client ce qu'il doit faire dans **sa** situation juridique (avis personnalisé) |
| chronologie, échéances lues dans les pièces, calculs arithmétiques sourcés | apprécier ses chances, qualifier juridiquement les faits, choisir une stratégie |
| explication générale d'une règle publique avec renvoi à la source officielle | rédiger un acte sous seing privé (contrat, transaction, mise en demeure valant acte) pour autrui |
| brouillon de courrier **non envoyé**, à valider et à adapter par l'utilisateur | envoyer, signer, valider à la place de l'utilisateur |

Un modèle plus petit peut franchir la frontière plus souvent (formulations prescriptives) : instructions
versionnées, mention « ne constitue pas un conseil juridique », orientation vers un professionnel, cas
d'évaluation dédiés dans le banc d'essai.

## 8. Règlement (UE) 2024/1689 sur l'IA, modifié par le règlement (UE) 2026/1744

**VÉRIFIÉ 01/12** (textes français du Journal officiel servis par l'Office des publications).

**Calendrier (art. 113, dans sa rédaction issue de 2026/1744, art. 1 point 40)** :

| Date | Application |
|---|---|
| 2 février 2025 | Chapitres I et II (définitions, maîtrise de l'IA, pratiques interdites) |
| 2 août 2025 | Chapitre III section 4, chapitre V (modèles d'IA à usage général), chapitres VII et XII, art. 78 (sauf art. 101) |
| 27 juillet 2026 | Articles 102 à 110 (point d ajouté) ; 2026/1744 entre en vigueur le 3e jour suivant sa publication (JO du 24/07/2026) |
| **2 août 2026** | Application générale, **dont l'article 50** |
| 2 décembre 2026 | Nouvelles interdictions de l'art. 5 (points b bis, b ter, § 1 bis et 1 ter) ; fin du délai de l'art. 50 § 2 pour les systèmes mis sur le marché **avant** le 2 août 2026 (art. 111 § 4) — Max n'en bénéficie pas |
| 2 décembre 2027 | Haut risque de l'annexe III |
| 2 août 2028 | Haut risque de l'annexe I |

**Rôles (art. 3, VÉRIFIÉ ; qualification = INTERPRÉTATION)** :

- **Fournisseur** (art. 3 point 3) : celui qui développe ou fait développer un système d'IA et le met en service
  « sous son propre nom ou sa propre marque ». ClairDossier met Max en service sous sa marque : rôle probable de
  **fournisseur du système**, plus précisément de **fournisseur en aval** (point 68 : fournisseur d'un système qui
  intègre un modèle, fourni par lui-même ou non). Max, fondé sur un modèle à usage général et capable de finalités
  diverses, pourrait être un **système d'IA à usage général** (point 66) ; à trancher, sans effet sur l'art. 50.
- **Déployeur** (point 4) : utilisateur d'un système « sous sa propre autorité », hors activité personnelle non
  professionnelle. ClairDossier pour son propre usage ; ses clients professionnels probablement ; les particuliers
  non (exclusion du point 4).
- **Fournisseur de modèle d'IA à usage général** (point 63, art. 53) : Mistral AI et Qwen, pas ClairDossier, qui
  n'entraîne ni ne publie de modèle. Art. 53 § 2 : les obligations du § 1 a) et b) ne s'appliquent pas aux
  modèles publiés sous licence libre et ouverte avec poids publics, sauf risque systémique. Les obligations c) et
  d) (droit d'auteur, résumé des données d'entraînement) restent à la charge de l'éditeur du modèle.
- **L'hébergeur GPU** loue de la puissance de calcul : il n'est ni fournisseur ni déployeur de Max
  (INTERPRÉTATION). Le lieu d'hébergement ne change pas les obligations de ClairDossier au titre du règlement.

**Obligations applicables à ClairDossier (INTERPRÉTATION sur texte VÉRIFIÉ)** :

- **Art. 4** (rédaction 2026/1744) : fournisseurs et déployeurs « prennent des mesures pour favoriser » la maîtrise
  de l'IA de leur personnel, sans niveau individuel imposé. Mesure : une note de formation datée pour toute
  personne qui exploite ou relit Max.
- **Art. 50 § 1** : informer les personnes qu'elles interagissent avec une IA, sauf évidence. **§ 2** : marquer les
  sorties de texte générées « dans un format lisible par machine », sauf fonction d'assistance à la mise en forme
  standard ou absence de modification substantielle. **§ 5** : information claire au plus tard à la première
  interaction, accessible. **§ 4 al. 2** : obligation des **déployeurs** qui publient un texte généré pour informer
  le public sur des questions d'intérêt public (sauf relecture humaine et responsabilité éditoriale) : à rappeler
  aux clients professionnels. Mesures retenues : nom « Max » avec mention d'IA ; « généré par intelligence
  artificielle » sur chaque livrable ; métadonnée machine sur les PDF/DOCX (**À FAIRE et à vérifier**) ; mention
  « modèles ouverts auto-hébergés » sans laisser croire que ClairDossier a entraîné un modèle. Codes de bonne
  pratique de l'art. 50 § 7 (rédaction 2026/1744) : contenu non lu, **À CONFIRMER**.
- **Haut risque** : annexe III point 8 a) (VÉRIFIÉ, non modifiée par 2026/1744) vise les systèmes utilisés par les
  autorités judiciaires ou en leur nom, ou « de manière similaire lors du règlement extrajudiciaire d'un litige ».
  Max, outil de préparation documentaire pour ses clients, n'y entre pas a priori ; toute fonction d'aide à la
  décision d'un médiateur ou d'un arbitre changerait l'analyse. Autres points de l'annexe III (emploi, crédit,
  prestations publiques) : à exclure par conception ; liste complète non relue le 01/12.

## 9. Essais locaux et quick tunnel (constats du 30/11, maintenus pour mémoire)

- Le Mac et le quick tunnel Cloudflare ne servent plus qu'aux **essais sur données 100 % fictives**. Le quick
  tunnel termine le TLS chez Cloudflare (contenu en clair pendant le transit) ; accord de traitement applicable
  sans compte : **À CONFIRMER**. Jamais de donnée réelle par ce chemin.
- Dictée du champ de Max (`src/lib/studio-dictee.ts`) : proposée uniquement si le navigateur confirme la
  reconnaissance vocale sur l'appareil (`processLocally`) ; aucun audio n'est envoyé à l'éditeur du navigateur.

## 10. Licences des modèles (Apache 2.0)

Licences des trois modèles retenus (Ministral 3 14B, Qwen3 8B, Ministral 3 3B) : Apache 2.0, **LU 30/11** sur
Hugging Face (`MODELES.md`). Texte de la licence **VÉRIFIÉ 01/12** sur apache.org :

- § 2 : licence mondiale, gratuite, irrévocable, de reproduction, modification, sous-licence et distribution ; pas
  de restriction d'usage commercial dans le texte ;
- § 3 : la licence de brevet prend fin pour qui engage un contentieux en contrefaçon de brevet sur l'œuvre ;
- § 4 : en cas de **redistribution** (poids ou conversion) : fournir la licence, signaler les fichiers modifiés,
  conserver les avis, reprendre le fichier NOTICE ; ClairDossier ne redistribue pas les poids (installation sur
  une machine louée qu'il administre = usage, pas redistribution : INTERPRÉTATION) ;
- § 6 : aucun droit sur les marques (« Mistral », « Qwen ») hors description de l'origine : ne pas présenter Max
  comme un produit de ces éditeurs ;
- § 7-8 : œuvre fournie « AS IS », sans garantie ; responsabilité des éditeurs exclue : l'exactitude des sorties
  reste à la charge de ClairDossier.

Mesures : conserver licence et carte de modèle avec les poids sur le serveur (`~/clairdossier-max/models/<modèle>/`),
consigner l'empreinte des poids, citer éditeur et licence dans la page de transparence. Toute conversion
redistribuée (par exemple publiée sur un dépôt public) déclencherait le § 4.

## 11. Ce que Roman doit valider ou signer lui-même

L'agent ne crée aucun compte, n'accepte aucune condition, ne signe rien et ne publie rien.

1. **Décision écrite** autorisant la commercialisation de l'analyse documentaire par Max (prérequis § 0).
2. **Choix de la région** (Union recommandée) et **de l'hébergeur**, au vu des documents du § 6.
3. Création du compte chez l'hébergeur, **acceptation des conditions générales** et **conclusion du DPA** (et, aux
   États-Unis, signature des clauses types ou vérification de l'inscription au cadre UE–États-Unis).
4. **AITD** signée si un maillon est hors Union.
5. **AIPD réexaminée et signée** (`docs/ia/AIPD.md`), registre (`docs/ia/REGISTRE_TRAITEMENTS.md`) et liste des
   sous-traitants (`docs/ia/SOUS_TRAITANTS.md`) mis à jour — fichiers hors de ce dossier, non modifiés ici.
6. Notification aux **clients professionnels** de l'ajout de l'hébergeur comme sous-traitant ultérieur, avant usage
   (RGPD 28 § 2).
7. Réécriture, **relecture par un avocat** et publication, dans la même mise en ligne que la bascule, de l'art. 6
   des CGV, de la politique de confidentialité et de la page Sécurité (remplacement d'Anthropic par l'hébergeur,
   pays, garanties) — tout push sur `main` est une mise en production.
8. **Avis écrit d'un avocat** sur la frontière des art. 54 et suivants et sur le secret de l'art. 66-5 avant toute
   ouverture aux cabinets.
9. Note de maîtrise de l'IA (art. 4) pour les personnes qui exploitent ou relisent Max.

## 12. Restes à vérifier

- RGPD art. 5, 6, 9, 10, 13-14, 25, 30, 33-34, 36 (non relus le 01/12).
- Inscription de chaque hébergeur américain envisagé sur la liste du cadre UE–États-Unis ; contenu du guide AITD
  de la CNIL ; liste CNIL des traitements soumis à AIPD (URL testée le 01/12 : 404).
- Lignes directrices et codes de bonne pratique de l'art. 50 ; autorité française compétente pour le règlement IA.
- Actionnariat et droit applicable des hébergeurs de l'Union retenus ; DPA de OVHcloud, Scaleway, Koyeb.
- Date exacte de la nouvelle rédaction de l'art. 66-2 (1er janvier ou 1er février 2027).
- Confirmation, par Roman, de l'état réel d'activation de l'analyse IA en production (§ 0).

## 13. Sources consultées le 01/12/2026

1. RGPD, texte français (JO L 119 du 4.5.2016) — http://publications.europa.eu/resource/celex/32016R0679 (art. 28, 32, 35, 44 à 49 lus)
2. Décision d'exécution (UE) 2023/1795 (adéquation États-Unis) — http://publications.europa.eu/resource/celex/32023D1795 (art. 1er à 3)
3. Décision d'exécution (UE) 2021/914 (clauses contractuelles types) — http://publications.europa.eu/resource/celex/32021D0914 (art. 1er, modules, clause 14)
4. Règlement (UE) 2024/1689 — http://publications.europa.eu/resource/celex/32024R1689 (art. 3, 50, 53, 113, annexe III)
5. Règlement (UE) 2026/1744 (JO L du 24.7.2026) — http://publications.europa.eu/resource/celex/32026R1744 (art. 4 remplacé, art. 50 § 7, art. 111 § 4, art. 113)
6. Commission européenne, « Adequacy decisions » — https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en
7. CNIL, questions-réponses sur l'utilisation d'un système d'IA générative (18/07/2024) — https://www.cnil.fr/fr/les-questions-reponses-de-la-cnil-sur-lutilisation-dun-systeme-dia-generative
8. CNIL, « Transférer des données hors de l'UE » — https://www.cnil.fr/fr/transferer-des-donnees-hors-de-lue
9. DILA, base LEGI (données de Légifrance) : `Freemium_legi_global_20261108-140000.tar.gz` et mises à jour `LEGI_20261108` à `LEGI_20261130` — https://echanges.dila.gouv.fr/OPENDATA/LEGI/ ; loi n° 71-1130, JORFTEXT000000508793, art. 54 = LEGIARTI000039280601, art. 66-5 = LEGIARTI000023780802, art. 66-2 nouveau = LEGIARTI000053570772. Page Légifrance correspondante (HTTP 403 pour l'outil) : https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000508793
10. Apache License 2.0 — https://www.apache.org/licenses/LICENSE-2.0
11. Textes publics ClairDossier en ligne — https://www.clair-dossier.com/cgv.md et https://www.clair-dossier.com/politique-confidentialite.md (version du 28/11/2026)
12. Lu le 30/11 : calendrier de la Commission — https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai ; offres et DPA des hébergeurs — `HEBERGEMENT.md` § 10 ; cartes des modèles — `MODELES.md`
