# Analyse d'impact (AIPD) — analyse automatique et assistant — PROJET NON SIGNÉ

> **Mise à jour du 30/12/2026.** Aucune pièce n'est plus envoyée à Anthropic ni à une autre intelligence artificielle externe. Dans l'offre
> hébergée, la base refuse toute nouvelle analyse et plus aucun accord n'est demandé. L'analyse n'existe que dans une
> installation sur les serveurs du client, avec un moteur local. La migration
> `20261230100000_coupure_ia_externe.sql` est appliquée en production depuis le 30/12/2026 à 04:49, heure de Paris.
>
> Ce projet décrit l'**ancien traitement**. Il est gardé pour l'historique et **ne doit plus être signé en l'état**.
>
> - Obsolètes pour tout nouveau traitement : § 2 (flux vers Anthropic), § 5 (transfert vers les États-Unis), § 6
>   (interrupteur « pilote ») et tableau de décision du § 7.
> - Toujours utiles : risques sur les pièces, les tiers, les données sensibles et le secret professionnel (§ 1, 4, 4 bis).
> - À refaire : une analyse d'impact du moteur local, portée par le client, avant tout dossier réel. Cadre :
>   `docs/juridique/ANALYSE_RGPD.md`, § 5.

**Statut au 28/11/2026 : projet mis à jour d'après le produit réellement en service. Aucune validation ni
signature n'a été donnée : la conclusion (§ 7) appartient au responsable de traitement. Tant qu'elle n'est pas
signée, l'analyse automatique reste limitée aux essais sur pièces fictives (interrupteur serveur en mode
« pilote », § 6).**

**PROJET — non validé juridiquement.** Complété le 28/11/2026 (automatisations, outils de l'assistant, risques
par secteur, articles 9, 10, 33, 34 et 36, règlement sur l'IA, fondement du transfert). Documents liés :
`REGISTRE_TRAITEMENTS.md`, `SOUS_TRAITANTS.md`, `CONFORMITE_ECARTS.md`.

Légende : **VÉRIFIÉ** = constaté dans le code, en base ou par essai réel · **SOURCE** = texte officiel consulté
le 28/11/2026 · **À CONFIRMER** = information ou décision qui manque · **HYPOTHÈSE** = estimation.

## 1. Nécessité de l'AIPD

SOURCE — RGPD, article 35 § 1 : lorsqu'un type de traitement, en particulier par le recours à de nouvelles
technologies, est susceptible d'engendrer un risque élevé pour les droits et libertés des personnes physiques,
le responsable du traitement effectue, avant le traitement, une analyse d'impact
([CNIL, RGPD chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4)).

Éléments présents ici :

- les pièces de dossiers administratifs ou juridiques peuvent contenir des données de santé, des données
  relatives à des infractions, ou des éléments couverts par un secret professionnel ;
- usage d'une technologie nouvelle : lecture des pièces par un modèle d'IA générative ;
- les pièces concernent souvent des tiers (cocontractants, salariés, parties adverses) qui ne sont pas clients
  et ne sont pas informés par ClairDossier.

Conclusion proposée : **AIPD requise avant tout traitement de dossiers réels.** À CONFIRMER par le responsable
de traitement. L'article 35 § 7 fixe le contenu minimal repris ci-dessous : description des opérations et des
finalités (§ 2), nécessité et proportionnalité (§ 3), risques (§ 4), mesures (§ 4 à § 6).

## 2. Description du traitement (VÉRIFIÉ)

**Finalité.** Préparer, pour le titulaire d'un dossier, des documents de travail à partir de ses pièces :
résumé, tableau de bord, chronologie, dates modifiables, échéances, projets de relance ; répondre à ses
questions sur son propre dossier.

**Déclenchement.**

- Acceptation expresse et unique par compte (`accept_ai_account`, version de conditions `ia-2026-11`,
  horodatée et journalisée), désactivable à tout moment dans « Mon compte » (`disable_ai_account`).
- Trois conditions cumulatives vérifiées par le serveur à chaque dépôt : interrupteur général
  (`ai_auto_gate`), acceptation du compte, abonnement actif. Essai réel du 28/11 : un compte ayant accepté
  mais sans abonnement dépose une pièce → aucun travail créé, aucune lecture.
- Seules les pièces déposées après l'acceptation sont lues ; les pièces antérieures ne le sont que sur demande
  expresse, dossier par dossier.

**Flux.** Pièce déposée (stockage privé) → file de travaux en base → fonction serveur `ai-worker` → API du
fournisseur (contenu de la pièce) → extraction structurée avec citations → synthèse du dossier → six documents
publiés automatiquement dans l'espace du titulaire. Pendant le traitement, le titulaire voit les premiers
résultats pièce par pièce.

**Assistant.** Fonction serveur `assistant` : le titulaire pose une question sur un dossier qui lui appartient ;
le modèle reçoit l'analyse déjà produite et dispose d'un registre fermé d'outils (lire le résumé, les
échéances, les démarches ; préparer un rappel). Toute action qui modifie le dossier demande une confirmation
explicite ; aucun envoi à un tiers n'est possible.

Les dix outils du registre (`supabase/functions/_shared/intelligence/core.ts`) : résumer ; prochaines démarches ;
échéances ; rechercher dans l'analyse ; comparer deux pièces ; préparer une relance (brouillon, jamais envoyé) ;
mettre à disposition l'un des six documents ; créer un rappel (à confirmer) ; préparer une automatisation (à
confirmer) ; état du traitement. Le droit du titulaire est revérifié à chaque appel. L'historique des échanges
et jusqu'à douze préférences de travail sont conservés par dossier, visibles du seul titulaire.

**Automatisations.** Le titulaire peut confirmer des tâches récurrentes de deux types : bilan de ses dossiers,
alerte avant une échéance. Elles sont exécutées par la base elle-même (tâche planifiée chaque heure), navigateur
fermé, **sans appel au fournisseur d'IA ni à aucun service externe** ; l'abonnement est revérifié à chaque
exécution ; chaque exécution laisse une trace unique et produit une notification dans l'espace client. Deux
autres tâches planifiées font tourner le moteur d'analyse (chaque minute) et un bilan de santé quotidien, sans
contenu de pièce.

**E-mail de fin d'analyse.** Le serveur envoie au titulaire, par Resend, un message « documents disponibles »
qui ne contient ni titre ni contenu de dossier.

**Données transmises au fournisseur.** Contenu des pièces du dossier ; analyse et question pour l'assistant.
Aucune donnée de compte (nom, e-mail, moyen de paiement) n'est jointe par le produit — les pièces peuvent
elles-mêmes en contenir.

**Sous-traitant.** Anthropic, API Claude — entité contractante À CONFIRMER : les conditions commerciales
d'Anthropic désignent Anthropic Ireland, Limited pour un client établi dans l'Espace économique européen, et
Anthropic, PBC sinon ([conditions du 17 juin 2025](https://www.anthropic.com/legal/commercial-terms)) — espace de travail « ClairDossier Production »,
géographie de traitement : États-Unis. Hébergement des données du produit : Supabase, région de Francfort.

**Mesures mesurées le 28/11/2026 (pièces fictives, compte de test).** 1 pièce : premier résultat 7 s,
documents publiés 15 s. 10 pièces : 30 s. 50 pièces : 87 s. Non mesuré : 250 pièces.

## 3. Nécessité et proportionnalité

- Base légale proposée : exécution du contrat pour l'analyse demandée par le client (acceptation expresse),
  **À CONFIRMER** ; pour les catégories particulières de données éventuellement présentes dans les pièces,
  la condition applicable de l'article 9 du RGPD reste **À CONFIRMER** par un juriste.
- **Article 6 — SOURCE** ([CNIL, RGPD chapitre II](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2)) :
  un traitement n'est licite que s'il repose sur l'une des six bases (consentement, contrat, obligation légale,
  intérêts vitaux, mission d'intérêt public, intérêts légitimes). Les textes publiés invoquent à la fois le
  contrat et un consentement retirable pour l'analyse : à trancher (`CONFORMITE_ECARTS.md`, E6).
- **Article 9 — SOURCE** (même page) : le traitement des données révélant l'origine, les opinions, les
  convictions, l'appartenance syndicale, des données génétiques, biométriques, de santé, de vie ou d'orientation
  sexuelles est interdit, sauf exception du § 2 (consentement explicite, droit du travail et protection sociale,
  constatation, exercice ou défense d'un droit en justice, etc.). Le produit ne recherche pas ces données mais
  les pièces peuvent en contenir ; quand le client est un professionnel, la condition dépend aussi de sa propre
  situation. **À CONFIRMER** pour chaque type de client (§ 4 bis).
- **Article 10 — SOURCE** (même page) : les données relatives aux condamnations pénales et aux infractions ne
  peuvent être traitées que sous le contrôle de l'autorité publique, ou si le droit de l'Union ou d'un État
  membre l'autorise avec des garanties. Des pièces de contentieux peuvent en contenir : régime applicable
  **À CONFIRMER**.
- **Articles 13 et 14 — SOURCE** ([CNIL, RGPD chapitre III](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3)) :
  information des personnes lors de la collecte (art. 13) ; pour les données non collectées auprès de la
  personne — les tiers cités dans les pièces —, information dans un délai d'un mois au plus, sauf notamment
  efforts disproportionnés ou secret professionnel (art. 14 § 5). Qui informe les tiers, et comment :
  **À CONFIRMER**.
- Minimisation : seules les pièces du dossier sont transmises ; pas de pseudonymisation avant envoi
  (**non mise en œuvre** : elle dégraderait la lecture des parties, dates et montants — choix à confirmer).
- Le produit n'entraîne aucun modèle avec les pièces.
- Aucune décision n'est prise automatiquement à l'égard d'une personne : les documents sont des aides à la
  préparation, marqués « à vérifier », et ne constituent pas un conseil juridique.

## 4. Risques et mesures

| Risque | Mesures en place (VÉRIFIÉ) | Reste à décider ou confirmer |
|---|---|---|
| Accès aux pièces d'un autre compte | Règles d'accès par compte en base ; essai réel du 28/11 avec deux comptes et de vrais jetons : 0 ligne visible sur six tables, téléchargement refusé (400), écriture refusée (403), assistant refusé (404) | Revue périodique des comptes administrateurs |
| Transfert hors Union européenne (§ 5) | Clauses contractuelles types intégrées aux conditions du fournisseur | Analyse du transfert (non rédigée) ; entité contractante ; signature |
| Conservation chez le fournisseur | Suppression sous 30 jours par défaut, pas d'entraînement par défaut (pages publiques du fournisseur, lues le 28/11) | Demande de conservation nulle : **À CONFIRMER** (non demandée) |
| Secret professionnel (§ 5) | Texte d'acceptation nommant le sous-traitant et le pays ; interrupteur en « pilote » | Avis d'un avocat ; information du client avocat |
| Résultat erroné tenu pour fiable | Citations vérifiées contre la pièce (0 citation introuvable sur 15 pièces d'essai), mention « à vérifier », dates corrigeables par le titulaire, pièces non lues nommées | — |
| Publication sans relecture humaine | Choix du fondateur (publication automatique) ; relecture manuelle disponible par dossier | Confirmer ce choix dans la décision (§ 7) |
| Consigne cachée dans une pièce | Contenu traité comme donnée, schéma de sortie strict, registre fermé d'outils, aucune action externe | — |
| Fuite par les journaux | Journaux sans contenu de pièce ; détails réservés à l'administration | — |
| Dépense non maîtrisée | Plafonds mensuels par compte et global, réservation avant appel, pause automatique, plafond côté fournisseur | Niveau des plafonds par offre |
| Tiers non informés | Mention dans les CGV (art. 6) et la politique de confidentialité | Mention d'information des tiers : **À CONFIRMER** |
| Action de l'assistant non voulue | Registre fermé de dix outils ; rappel et automatisation seulement préparés, à confirmer par le titulaire ; brouillons jamais envoyés | — |
| Automatisation qui tourne à tort (abonnement terminé, alerte répétée) | Exécution en base sans appel externe ; abonnement revérifié à chaque passage ; une seule trace par échéance ; suspension par le titulaire | Durée de conservation des traces : à décider |
| Alerte d'échéance fausse ou manquante, tenue pour un délai légal | Échéances tirées des pièces, marquées « à vérifier », corrigeables par le titulaire | Dire clairement que l'alerte ne remplace pas le calcul d'un délai par un professionnel |
| Violation de données non traitée à temps | Journal d'audit ; le fournisseur d'IA et l'hébergeur s'engagent à prévenir sous 48 heures (pages officielles, `SOUS_TRAITANTS.md`) | Procédure d'incident à écrire (art. 33 et 34, § 5) |
| Contenu signalé conservé plus longtemps chez le fournisseur | — | Jusqu'à 2 ans pour un contenu signalé (page officielle) : à dire dans les textes publiés |

### 4 bis. Risques par type de client (HYPOTHÈSE de travail, à faire relire)

| Client | Ce que les pièces contiennent le plus souvent | Risque propre | Point à faire confirmer |
|---|---|---|---|
| Artisans, commerçants | Devis, factures, litiges avec des clients particuliers | Données de consommateurs non informés | Information des tiers (art. 14) |
| TPE et PME | Contrats, dossiers de salariés, arrêts de travail, sanctions | Données de santé, appartenance syndicale (art. 9) ; salariés en position de faiblesse | Condition de l'article 9 ; information des salariés par l'employeur |
| Professions libérales | Dossiers de patients ou de clients | Secret professionnel propre à chaque profession | Texte applicable à chaque profession : **À CONFIRMER** |
| Avocats | Pièces de dossiers, correspondances | Secret professionnel (loi de 1971, art. 66-5, § 5) ; données d'infractions (art. 10) | Avis d'un avocat avant toute ouverture |
| Experts-comptables | Paie, comptes, déclarations de leurs clients | Secret professionnel ; grand nombre de personnes concernées | Texte applicable : **À CONFIRMER** ; sous-traitance en chaîne |
| Associations | Listes d'adhérents, de bénéficiaires | L'adhésion peut révéler des convictions ou une appartenance (art. 9) | Condition de l'article 9 |
| Particuliers | Santé, famille, logement, litiges personnels | ClairDossier est alors seul responsable du traitement ; droit de la consommation | Qualité de responsable ; `CONFORMITE_ECARTS.md`, E10 |

## 5. Sous-traitance, sécurité, transfert, secret professionnel

**Article 28 (sous-traitant) — SOURCE.** Le traitement par un sous-traitant est régi par un contrat qui prévoit
notamment : traitement sur instruction documentée, confidentialité, mesures de l'article 32, aide au
responsable, suppression ou restitution des données en fin de prestation, mise à disposition des informations
nécessaires aux audits. *Constat* : le fournisseur publie un accord de traitement des données intégré à ses
conditions commerciales (lu le 28/11). **À CONFIRMER** : que le compte « ClairDossier Production » est bien
soumis à ces conditions commerciales, et conserver une copie datée de l'accord.

**Article 32 (sécurité) — SOURCE.** Mesures techniques et organisationnelles adaptées au risque. *En place* :
chiffrement en transit, stockage privé avec liens signés de courte durée, isolation par compte testée, double
facteur pour l'administration, secrets côté serveur uniquement, plafonds et arrêt d'urgence.
**Non fait** : test de restauration d'une sauvegarde ; analyse de sécurité dynamique.

**Articles 44 à 49 (transferts) — SOURCE** ([CNIL, RGPD chapitre V](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre5)).
Un transfert vers un pays tiers n'est permis que dans les conditions du chapitre V (art. 44) : décision
d'adéquation (art. 45) ou garanties appropriées telles que des clauses types adoptées par la Commission
(art. 46) ; à défaut, dérogations limitées (art. 49). *Constat* : traitement aux États-Unis ; clauses types
intégrées aux conditions du fournisseur.

*Fondement tel que vérifié le 28/11/2026* :

- **Clauses types — lu sur la page officielle.** L'[accord de traitement d'Anthropic](https://www.anthropic.com/legal/data-processing-addendum)
  (en vigueur le 24 février 2025), intégré aux conditions commerciales, prévoit les clauses contractuelles
  types, modules 2 et 3, droit et juridictions d'Irlande. **Il ne mentionne pas le cadre UE–États-Unis.**
- **Décision d'adéquation — non établie pour Anthropic.** La décision d'exécution (UE) 2023/1795 du 10 juillet
  2023 ne vaut que pour les organismes inscrits sur la liste du ministère américain du Commerce ; il faut aussi
  vérifier que l'entité et la catégorie de données sont couvertes
  ([CNIL](https://www.cnil.fr/fr/adequation-des-etats-unis-les-premieres-questions-reponses) ;
  [Commission](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/eu-us-data-transfers_en)).
  La [liste officielle](https://www.dataprivacyframework.gov/list) n'a pas pu être lue par l'outil : présence
  d'Anthropic **À CONFIRMER** par une recherche manuelle datée.
- **CJUE, 16 juillet 2020, C-311/18.** La page de la Cour n'a pas pu être lue par l'outil
  ([curia.europa.eu](https://curia.europa.eu/juris/liste.jsf?num=C-311/18)) : dispositif **À CONFIRMER** sur
  le texte. Conséquence rappelée par la CNIL (page ci-dessus) : avec des clauses types, l'exportateur doit
  évaluer au cas par cas le niveau de protection du pays tiers, par exemple par une analyse d'impact du
  transfert. **Cette analyse n'est pas rédigée.**
- **Recours contre la décision d'adéquation — À CONFIRMER.** Aucune source officielle n'a pu être lue sur ce
  point. D'après des sources non officielles, le Tribunal aurait rejeté le recours T-553/23 le 3 septembre 2025
  et un pourvoi (C-703/25 P) serait pendant : à vérifier sur curia.europa.eu avant toute décision.
- **Conséquence proposée** : retenir les clauses types comme fondement, rédiger l'analyse du transfert, et
  n'invoquer l'adéquation que si l'inscription sur la liste est constatée. **À CONFIRMER** par un juriste.
- Si le contrat est conclu avec Anthropic Ireland, Limited, le premier destinataire est établi dans l'Union et
  le transfert vers les États-Unis est opéré par le fournisseur : qualification **À CONFIRMER**.

**Articles 33 et 34 (violation de données) — SOURCE** ([CNIL, RGPD chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4)).
Le responsable notifie la violation à l'autorité de contrôle dans les meilleurs délais et, si possible,
72 heures au plus tard après en avoir pris connaissance, sauf si un risque est improbable ; le sous-traitant
prévient le responsable dans les meilleurs délais ; toute violation est documentée (art. 33). Si le risque est
élevé, les personnes concernées sont informées dans les meilleurs délais, sauf notamment données chiffrées ou
efforts disproportionnés (art. 34). *Constat* : aucune procédure d'incident écrite (point ouvert de la page
Sécurité). Quand ClairDossier agit comme sous-traitant d'un client professionnel, il doit le prévenir : délai
proposé de 48 heures dans le projet de contrat, à valider.

**Article 36 (consultation préalable) — SOURCE** (même page). Si l'analyse d'impact indique que le traitement
présenterait un risque élevé malgré les mesures prévues, le responsable consulte l'autorité de contrôle
**avant** le traitement ; l'autorité répond par écrit dans un délai de huit semaines, prolongeable de six.
*À décider au § 7* : tant que l'analyse du transfert, la condition de l'article 9 et la question du secret
professionnel restent ouvertes, le risque résiduel ne peut pas être dit faible.

**Règlement (UE) 2024/1689 sur l'intelligence artificielle — SOURCE** (texte consolidé au 27 juillet 2026 sur le
site de la Commission : [article 113](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-113),
[article 50](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50) ;
[calendrier](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai)).

- *Calendrier.* Application générale le 2 août 2026. Chapitres I et II (dont la maîtrise de l'IA et les
  pratiques interdites) depuis le 2 février 2025. Modèles d'IA à usage général et gouvernance depuis le 2 août
  2025. Systèmes à haut risque de l'annexe III reportés au 2 décembre 2027, ceux de l'annexe I au 2 août 2028,
  par un règlement modificatif entré en vigueur le 27 juillet 2026 (référence au Journal officiel :
  L 2026/1744 ; numéro du règlement **À CONFIRMER**).
- *Article 50, applicable depuis le 2 août 2026* (régime transitoire éventuel de l'article 111 : non relu,
  **À CONFIRMER**). § 1 (**fournisseur**) : un système destiné à interagir directement avec des personnes est
  conçu pour qu'elles sachent qu'elles interagissent avec une IA, sauf si c'est évident. § 2 (**fournisseur**) :
  les contenus de synthèse sont marqués dans un format lisible par machine. § 3 (**déployeur**) :
  reconnaissance des émotions et catégorisation biométrique — sans objet ici. § 4 (**déployeur**) :
  hypertrucages, et textes **publiés pour informer le public** sur des questions d'intérêt public. § 5 :
  information claire, au plus tard à la première interaction.
- *Ce que cela donne ici, sans conclure au-delà du texte.* Les documents de travail sont remis au seul
  titulaire ; ils ne sont pas publiés pour informer le public : à la lecture, le § 4 ne les vise pas. L'assistant
  interagit directement avec des personnes : l'obligation du § 1 pèse sur le fournisseur du système. Savoir si
  ClairDossier, qui met en service sous son nom un système construit sur un modèle tiers, est « fournisseur »
  ou seulement « déployeur » (article 3, non relu) : **À CONFIRMER** par un juriste. Mesure prudente dans les
  deux cas : écrire « généré par intelligence artificielle » sur l'assistant et sur chaque document
  (`CONFORMITE_ECARTS.md`, E16).
- *Haut risque.* L'annexe III (dont son point sur l'administration de la justice) n'a pas été relue :
  classement **À CONFIRMER**. Le produit prépare des documents pour ses clients ; il n'est pas destiné à une
  autorité judiciaire.

**Consultation juridique — SOURCE.** Loi n° 71-1130 du 31 décembre 1971, article 54, version en vigueur depuis
le 1er janvier 2020 ([Légifrance](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000039280601)) : nul
ne peut, directement ou par personne interposée, à titre habituel et rémunéré, donner des consultations
juridiques ou rédiger des actes sous seing privé pour autrui, s'il ne remplit pas les conditions de diplôme,
d'honorabilité et d'autorisation prévues par la loi. L'article 66-2, en vigueur depuis le 1er janvier 1992
([Légifrance](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006903493)), punit des peines de
l'article 72 quiconque le fait en méconnaissance de ces règles. *Conséquences pour ClairDossier* : le service
est payant et habituel ; il doit donc rester en deçà de la consultation et de la rédaction d'actes. En place :
résumés, chronologies et échéances tirés des pièces, avec citations ; mention « ne constitue pas un conseil
juridique » ; projets de relance laissés à l'état de brouillon, jamais envoyés. Points sensibles : les
« prochaines démarches » proposées par l'assistant et les projets de relance, qui peuvent se rapprocher d'un
avis personnalisé ou d'un acte. L'article ne définit pas lui-même la frontière : **À CONFIRMER** par un avocat.

**Secret professionnel de l'avocat — SOURCE.** Loi n° 71-1130 du 31 décembre 1971, article 66-5, version en
vigueur ([Légifrance](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000023780802)) : en toutes
matières, conseil ou défense, les consultations, les correspondances entre le client et son avocat, les notes
d'entretien et plus généralement toutes les pièces du dossier sont couvertes par le secret professionnel.
*Conséquences pour ClairDossier* :

- l'acceptation des CGV par un client avocat ne vaut ni levée du secret ni consentement de ses propres clients ;
- le respect du secret est une obligation personnelle de l'avocat : c'est à lui de décider s'il peut confier
  des pièces couvertes à un sous-traitant situé hors de l'Union, selon ses règles professionnelles ;
- l'accord du fondateur de ClairDossier ne remplace aucune de ces obligations.

**À CONFIRMER** : avis d'un avocat sur ce point avant d'ouvrir l'analyse automatique à un cabinet ; information
écrite du client avocat actuellement abonné.

## 6. État de l'interrupteur et droits des personnes

- Interrupteur `ai_auto_gate` : **« pilote » depuis le 28/11/2026 au soir** — seuls les comptes
  administrateurs et les comptes inscrits par l'administration sur une liste « pilote » déclenchent l'analyse
  (au 28/11 : deux comptes de test fictifs, aucun client). L'ouverture peut donc se faire compte par compte. Il a été « ouvert » quelques heures le 28/11 : deux acceptations
  enregistrées (compte du fondateur et compte de test, pièces fictives) ; aucun dossier client réel n'a été
  lu (vérifié en base : les seules lectures du mois appartiennent à ces deux comptes).
- Désactivation par le titulaire : arrêt immédiat des lectures à venir ; les documents déjà produits restent.
- Suppression d'un dossier : suppression en cascade des analyses et des documents produits.
- Effacement chez le fournisseur : selon sa politique de conservation (30 jours par défaut).

## 7. Décision — à compléter et signer par le responsable de traitement

| Point | Décision |
|---|---|
| Les risques résiduels du § 4 sont-ils acceptables ? | ☐ oui ☐ non |
| Fondement du transfert (§ 5) retenu | ……………… |
| Conservation nulle demandée au fournisseur | ☐ oui ☐ non |
| Avis d'avocat sur le secret professionnel obtenu le | ……………… |
| Consultation préalable de la CNIL (art. 36) si un risque élevé subsiste | ☐ nécessaire ☐ non nécessaire |
| Base légale de l'analyse (contrat ou consentement) et condition de l'article 9 retenues | ……………… |
| Analyse du transfert vers les États-Unis rédigée le | ……………… |
| Procédure d'incident (art. 33 et 34) écrite le | ……………… |
| Avis sur la loi de 1971 (art. 54) et sur le règlement IA (art. 50) obtenu le | ……………… |
| Ouverture aux clients tenus au secret professionnel | ☐ autorisée ☐ refusée ☐ sous conditions : ……………… |
| Ouverture de l'analyse automatique aux clients | ☐ autorisée à compter du ……………… ☐ refusée |

Nom, qualité, date, signature : ………………

*Ce document n'est pas un avis juridique. Il prépare la décision du responsable de traitement et doit être relu
par un professionnel du droit avant signature.*
