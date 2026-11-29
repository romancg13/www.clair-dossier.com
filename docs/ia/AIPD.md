# Analyse d'impact (AIPD) — analyse automatique et assistant — PROJET NON SIGNÉ

**Statut au 28/11/2026 : projet mis à jour d'après le produit réellement en service. Aucune validation ni
signature n'a été donnée : la conclusion (§ 7) appartient au responsable de traitement. Tant qu'elle n'est pas
signée, l'analyse automatique reste limitée aux essais sur pièces fictives (interrupteur serveur en mode
« pilote », § 6).**

**PROJET — non validé juridiquement.** Complété le 28/11/2026 (automatisations, outils de l'assistant, risques
par secteur, articles 9, 10, 33, 34 et 36, règlement sur l'IA, fondement du transfert). Documents liés :
`REGISTRE_TRAITEMENTS.md`, `SOUS_TRAITANTS.md`, `CONFORMITE_ECARTS.md`.

**Complément du 29/11/2026 (§ 6 bis) — toujours NON SIGNÉ, aucun avis recueilli.** Sept traitements ajoutés par
la branche de travail (commit `0f7b18a`, migrations `20261201120000` à `20261201170000`) : collaborateurs,
notifications poussées, synthèses partielles, empreintes de fichiers, recherche sur tous les dossiers, demandes
de devis, fichiers partagés vers l'application. **Aucun n'est installé en production à cette date.** Le reste du
document n'a pas été réécrit.

Légende : **VÉRIFIÉ** = constaté dans le code, en base ou par essai réel · **SOURCE** = texte officiel consulté
le 28/11/2026 · **À CONFIRMER** = information ou décision qui manque · **HYPOTHÈSE** = estimation. Dans le
§ 6 bis : **CODE** = lu dans le dépôt le 29/11/2026, sans essai en production · **SOURCE (29/11)** = texte
officiel relu le 29/11/2026.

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

## 6 bis. Complément du 29/11/2026 — traitements ajoutés par la branche (non installés en production)

**Pourquoi ce complément.** SOURCE (29/11) — RGPD, article 35 § 11 : le responsable réexamine l'analyse d'impact
« si nécessaire », au moins quand le risque du traitement change
([CNIL, RGPD chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4)). La branche
ajoute de nouveaux destinataires (collaborateurs, services de push) et de nouvelles données : l'analyse doit les
couvrir **avant** leur installation.

**État.** Rien de ce qui suit n'est en production. Tout est décrit d'après le code (CODE) et les tests du dépôt
(`tests/sql/migrations.pglite.mjs`, `tests/collaborators.test.ts`, `tests/push.test.ts`, `tests/partage.test.ts`),
rejoués en local le 29/11/2026 sur `0f7b18a` (661 tests et 247 tests SQL réussis, 0 échec) : une preuve sur une
base d'essai, pas un essai en production ni sur un appareil réel. La migration `20261201170000` (demandes de
devis) a été lue dans l'arbre de travail principal ; elle n'est pas encore dans le commit `0f7b18a` et n'est pas
couverte par ces tests : à relire sur la version fusionnée.

**Bases légales.** Toutes sont des **propositions À CONFIRMER par le conseil**. Rappel — SOURCE (29/11), article 6
§ 1 : consentement (a), exécution d'un contrat ou mesures précontractuelles prises à la demande de la personne
(b), obligation légale (c), intérêts vitaux (d), mission d'intérêt public (e), intérêts légitimes (f)
([CNIL, RGPD chapitre II](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2)).

### 6 bis.1 Collaborateurs (migration `20261201120000`)

- **Finalité.** Permettre au titulaire d'un abonnement de faire travailler d'autres personnes sur **ses** dossiers.
  Deux rôles : lecteur (consulter) ; éditeur (déposer, renommer et classer une pièce, gérer une échéance,
  renommer le dossier, corriger une date de la chronologie).
- **Base légale proposée (À CONFIRMER).** Exécution du contrat avec le titulaire (art. 6 § 1 b) pour la fonction.
  Pour les données du collaborateur : son adresse est saisie par le titulaire **avant** qu'il ait un compte —
  intérêts légitimes (f) pour l'invitation en attente, puis contrat (b) une fois son compte créé. Pour un client
  professionnel, le collaborateur agit sous l'autorité du client — SOURCE (29/11), articles 29 et 32 § 4 : les
  personnes agissant sous l'autorité du responsable ou du sous-traitant ne traitent les données que sur
  instruction (CNIL, chapitre IV). Savoir qui est responsable de l'habilitation : À CONFIRMER.
- **Données (CODE).** Adresse e-mail de l'invité, rôle, état (invité, actif, révoqué), dates d'invitation,
  d'acceptation et de révocation, auteur de la révocation ; auteur réel de chaque dépôt
  (`dossier_documents.added_by`) et de chaque ligne du journal (`dossier_events.actor_id`), imposés par la base ;
  marque « collaborateur » sur une correction de chronologie ; quatre lignes au journal d'audit (invité, accepté,
  révoqué, parti). Le titulaire voit l'adresse et le nom du collaborateur ; le collaborateur voit le nom
  (ou la structure) et l'adresse du titulaire.
- **Destinataires.** **Nouveaux destinataires du contenu des dossiers : les collaborateurs**, choisis par le
  titulaire. Ils voient les dossiers hors corbeille du titulaire, leurs pièces, échéances, journal, analyses
  publiées et documents approuvés. Aucun e-mail n'est envoyé (aucun nouveau prestataire). **Fournisseur d'IA :
  une pièce déposée par un collaborateur est une pièce du titulaire.** Elle est lue sous l'acceptation du
  titulaire (version `ia-2026-11`), son abonnement, ses plafonds de pages et son budget (CODE :
  `documents_ai_account_enable` lit l'acceptation du propriétaire du dossier ; en-tête de la migration).
  Le collaborateur n'accepte rien, ne peut rien désactiver, et l'écran ne lui dit pas que sa pièce sera lue par
  un modèle.
- **Durée.** La ligne d'adhésion reste après révocation (historique) tant que le compte du titulaire ou du
  collaborateur existe ; une invitation jamais acceptée n'expire pas : **durées À DÉCIDER**. L'auteur d'un dépôt
  ou d'une ligne de journal est effacé (mis à vide) si le compte du collaborateur est supprimé.
- **Mesures (CODE, tests du dépôt).** Accès recalculé à chaque requête : membre actif, rôle, abonnement du
  titulaire actif, nombre de membres dans le plafond de l'offre, compte non suspendu ; il tombe immédiatement si
  l'une de ces conditions cesse. Jamais ouverts au collaborateur : abonnement, facturation, acceptation de
  l'analyse, assistant et préférences, liste des autres membres, corbeille, suppression, clôture, validation,
  écriture d'un document produit. Acceptation d'une invitation : adresse confirmée et invitation désignée ;
  s'inviter soi-même est refusé ; 50 invitations par jour au plus. Une pièce ne change ni de compte ni de
  dossier. Avertissement à l'écran : « N'acceptez que si vous connaissez cette personne. »
- **Risque résiduel.** (a) Ce qu'un collaborateur a téléchargé reste chez lui après son retrait (dit à l'écran).
  (b) Sa pièce part chez le fournisseur d'IA sans qu'il en soit informé : information À ÉCRIRE
  (`CONFORMITE_ECARTS.md`, E17). (c) Adresse mal saisie : un inconnu qui possède cette adresse verrait
  l'invitation, puis les dossiers s'il accepte ; aucun e-mail de contrôle. (d) Secret professionnel : ouvrir un
  dossier à un collaborateur est une décision du client, que ClairDossier ne contrôle pas. (e) Aucune
  journalisation des consultations n'a été trouvée (seuls les dépôts, modifications et téléchargements groupés
  le sont). (f) Aucun retrait automatique d'un collaborateur inactif.

### 6 bis.2 Notifications poussées (migration `20261201130000`, fonction `push-send`)

- **Finalité.** Prévenir l'utilisateur, sur son appareil, qu'un bilan, une échéance ou des documents l'attendent
  dans son espace.
- **Base légale proposée (À CONFIRMER).** Consentement (art. 6 § 1 a) : activation par un clic dans « Mon compte »
  puis autorisation du navigateur, retirable au même endroit — ou contrat (b). L'abonnement est aussi une
  information inscrite sur l'appareil : SOURCE (29/11), la CNIL rappelle que le dépôt ou la lecture
  d'informations sur le terminal demande un consentement, sauf deux exemptions, dont ce qui est strictement
  nécessaire à un service expressément demandé par l'utilisateur
  ([CNIL, « Que dit la loi ? »](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/que-dit-la-loi),
  page du 29/09/2020). Application de l'exemption ici : À CONFIRMER.
- **Données (CODE).** Par appareil : adresse d'abonnement fournie par le navigateur (elle désigne le service de
  push et l'appareil), deux clés publiques, type de navigateur (200 caractères au plus), dates, compteur d'échecs.
  Dix appareils au plus par compte ; un appareil n'appartient qu'à un compte.
- **Destinataires.** Le **service de push du navigateur de l'utilisateur** — liste fermée dans le code : Google
  (Chrome, Edge, Opera), Mozilla (Firefox), Apple (Safari, application installée sur iPhone), Microsoft
  (Windows). Il reçoit un message **sans contenu de dossier** : le titre « ClairDossier »,
  l'une de trois phrases fixes (« Un bilan de vos dossiers est disponible. », « Une échéance approche. »,
  « Vos documents sont prêts. »), un lien interne et un identifiant technique. Le titre et le texte de la
  notification, qui peuvent nommer un dossier ou une échéance, **ne quittent pas la base** (CODE : `push-send`
  ne lit que l'identifiant, le type et le lien). Le message est chiffré pour l'appareil — SOURCE (29/11),
  RFC 8291 (novembre 2017) : le contenu est protégé contre l'inspection et la modification par le service de
  push, mais celui-ci voit quel serveur écrit à quel abonnement, à quelle heure et quelle taille fait le message
  ([rfc-editor.org](https://www.rfc-editor.org/rfc/rfc8291.html)). Transfert hors Union possible :
  `SOUS_TRAITANTS.md`, § 1 bis.
- **Durée.** En base : jusqu'à la désactivation par l'utilisateur, la **déconnexion** (l'abonnement de l'appareil
  est retiré avec la session), le signalement d'expiration par le service de push, l'abonnement d'un autre
  compte sur le même appareil, ou la suppression du compte. **Pas de durée maximale ni de purge des abonnements
  en échec répété : À DÉCIDER.** Chez le service de push : un message non remis est gardé 24 heures au plus,
  durée demandée par ClairDossier (CODE : en-tête `TTL: 86400`) ; pratiques propres de chaque service :
  `SOUS_TRAITANTS.md`.
- **Mesures (CODE).** Message générique construit d'après le type seul ; adresses d'envoi limitées aux quatre
  services connus (toute autre est refusée et l'abonnement retiré) ; fonction appelable par la base seulement
  (jeton comparé en temps constant) ; journal réduit à trois compteurs ; bouton « Désactiver sur tous mes
  appareils » ; rien n'est demandé au navigateur sans clic ; interrupteur invisible tant que la clé publique
  n'est pas posée dans le build.
- **Risque résiduel.** (a) La notification s'affiche sur l'écran verrouillé d'un appareil partagé : elle révèle
  l'usage de ClairDossier, rien du dossier. (b) Le service de push connaît le rythme des notifications d'un
  appareil. (c) Déconnexion hors ligne : la ligne peut rester en base jusqu'à la prochaine inscription ou
  expiration. (d) Aucun contrat ne lie ClairDossier aux services de push : qualification (sous-traitant ou
  destinataire) et fondement du transfert À CONFIRMER.

### 6 bis.3 Synthèses partielles conservées (migration `20261201140000`, table `ai_synthesis_parts`)

- **Finalité.** Synthétiser un dossier très volumineux par lots de pièces et ne jamais payer deux fois un lot déjà
  synthétisé.
- **Base légale proposée (À CONFIRMER).** Celle de l'analyse automatique (§ 3 : contrat ou consentement, à trancher).
- **Données (CODE).** Par lot : synthèse partielle (même nature que l'analyse : faits, dates, parties, montants
  tirés des pièces), empreinte de la requête du lot, modèle, nombre de jetons, coût.
- **Destinataires.** Aucun nouveau. Table réservée au serveur : ni le client, ni un collaborateur, ni
  l'administration par l'interface n'y accèdent. Le fournisseur d'IA reçoit les lots comme il reçoit déjà la
  synthèse.
- **Durée.** Supprimées avec le dossier ou le compte ; les lots devenus inutiles sont effacés à la synthèse
  suivante (CODE : `ai-worker`). Pas de durée propre.
- **Mesures.** Aucun droit client sur la table ; chaque lot payé est inscrit au registre de consommation
  (plafonds et budget inchangés).
- **Risque résiduel.** Faible : une copie intermédiaire de plus d'un contenu déjà conservé (l'analyse). À dire
  dans la durée de conservation publiée (« analyses et calculs intermédiaires »).

### 6 bis.4 Empreintes de fichiers (migrations `20261130170000` et `20261201140000`)

- **Finalité.** Reconnaître deux fichiers identiques **dans le même compte** pour ne lire (et ne payer) le
  contenu qu'une fois ; empêcher deux lectures simultanées du même fichier.
- **Base légale proposée (À CONFIRMER).** Contrat (b), ou intérêts légitimes (f) pour la maîtrise des coûts.
- **Données (CODE).** Empreinte SHA-256 du contenu de chaque pièce lue (`ai_extractions.content_sha256`) ; pendant
  une lecture, une réservation (compte, empreinte, pièce) dans `ai_reading_claims`.
- **Destinataires.** Aucun. L'empreinte n'est envoyée à aucun prestataire.
- **Durée.** L'empreinte suit la lecture de la pièce (supprimée avec la pièce, le dossier ou le compte). La
  réservation est rendue à la fin de la lecture ; oubliée, elle cesse de compter après 10 minutes.
- **Mesures (CODE).** Clé = (compte, empreinte) : **jamais de rapprochement entre comptes** ; tables et fonctions
  réservées au serveur ; une réservation ne porte que sur une pièce du compte indiqué.
- **Risque résiduel.** Faible. Une empreinte permet, à qui a accès à la base, de vérifier qu'un fichier connu
  figure dans un compte : accès limité à l'administration. État de `20261130170000` en production : À CONFIRMER.

### 6 bis.5 Recherche sur tous les dossiers du titulaire (migration `20261201150000`)

- **Finalité.** Retrouver un mot, un nom, une référence ou un montant dans l'ensemble de ses propres dossiers.
- **Base légale proposée (À CONFIRMER).** Contrat (b).
- **Données (CODE).** Titres des dossiers, échéances, résumés et éléments des analyses **publiées** (faits, dates,
  parties, montants, avec la pièce et la page d'origine), 4 000 lignes au plus par compte.
- **Destinataires.** Aucun. La recherche est faite dans le navigateur du titulaire, par règles, **sans appel à un
  modèle** ; rien n'est envoyé au fournisseur d'IA ni décompté de l'offre. Le mot recherché n'est pas enregistré.
- **Durée.** Aucune conservation nouvelle : lecture de données déjà présentes.
- **Mesures (CODE).** Exécutée avec les droits de l'appelant et filtrée sur son identifiant : un collaborateur
  ou un administrateur n'y lit que ses propres dossiers ; corbeille exclue ; analyses non publiées exclues.
- **Risque résiduel.** Les analyses de tous les dossiers sont réunies dans une page ouverte : un appareil laissé
  sans surveillance expose plus qu'un seul dossier. Au-delà de 4 000 lignes la recherche est annoncée partielle.

### 6 bis.6 Demandes de devis (migration `20261201170000`, lue hors commit — à relire)

- **Finalité.** Recevoir la demande d'un client connecté pour des prestations complémentaires sur devis, et lui
  répondre.
- **Base légale proposée (À CONFIRMER).** Mesures précontractuelles prises à la demande de la personne (art. 6
  § 1 b).
- **Données (CODE).** Compte demandeur — **coordonnées déjà connues**, aucune n'est redemandée —, services choisis
  (identifiants du catalogue, 20 au plus), modalité, **message libre** facultatif (2 000 caractères au plus),
  statut, dates. Aucun montant, aucun paiement.
- **Destinataires.** L'administration de ClairDossier, dans sa console. Aucun e-mail, aucun SMS, aucun appel
  externe.
- **Durée.** Avec le compte (suppression en cascade) ; **durée propre À DÉCIDER** (proposition : 3 ans après la
  dernière demande, À CONFIRMER).
- **Mesures (CODE).** Écriture par fonctions seulement ; 5 demandes par 24 heures ; le client lit ses seules
  demandes ; statut modifiable par un administrateur à double facteur.
- **Risque résiduel.** Le message libre peut contenir n'importe quoi, y compris des éléments d'un dossier ou des
  données sensibles : mention de prudence à afficher sous le champ. Les prestations liées aux réseaux sociaux
  ne doivent recevoir **aucune donnée de dossier** : règle à écrire au devis (`CONFORMITE_ECARTS.md`, E23).

### 6 bis.7 Fichiers partagés vers l'application (`public/sw.js`, page « Ajouter à un dossier »)

- **Finalité.** Sur Android, application installée : « Partager → ClairDossier » pour déposer un fichier dans un
  dossier sans passer par l'explorateur.
- **Base légale proposée (À CONFIRMER).** Contrat (b). Stockage sur l'appareil : même question que § 6 bis.2
  (exemption du service expressément demandé, À CONFIRMER).
- **Données (CODE).** Les fichiers partagés eux-mêmes (20 fichiers, 25 Mo chacun, 200 Mo en tout au plus), gardés
  **dans le navigateur de l'utilisateur** (IndexedDB), nulle part ailleurs tant qu'il n'a pas choisi un dossier.
- **Destinataires.** Aucun avant le choix du dossier ; ensuite le dépôt suit le traitement habituel des pièces.
- **Durée.** Lus une fois puis effacés à l'ouverture de la page. Un partage jamais ouvert n'est plus valable
  après **30 minutes** ; il est effacé au premier réveil de l'application qui suit (démarrage ou navigation).
  Précision honnête : si l'application n'est plus jamais ouverte, les fichiers restent physiquement dans le
  navigateur jusqu'à ce réveil ou jusqu'à l'effacement des données du site.
- **Mesures (CODE).** Jamais dans le cache hors connexion ; un seul partage à la fois ; nombre et taille bornés ;
  envoi plus gros refusé sans être lu ; accepté seulement dans l'application installée ; effacé après un dépôt
  réussi **et à la déconnexion**.
- **Risque résiduel.** Appareil partagé ou perdu pendant la fenêtre : les fichiers sont lisibles par qui ouvre
  l'application avec la session. Fichier partagé alors que personne n'est connecté : la personne qui se
  connecte sur cet appareil dans les 30 minutes le verrait — À VÉRIFIER par un essai sur appareil réel avant
  ouverture.

### 6 bis.8 Effet sur les risques du § 4

| Risque | Mesures (CODE) | Reste à décider ou confirmer |
|---|---|---|
| Accès d'un collaborateur au-delà de ce que le titulaire voulait | Deux rôles ; accès coupé dès la révocation, la fin de l'abonnement ou le dépassement du plafond ; fonctions sensibles fermées | Essai réel à deux comptes en production (plan de mise en production) ; durée des invitations |
| Pièce d'un collaborateur lue par le fournisseur d'IA sans information | Acceptation et budget du titulaire | Information du collaborateur et mention dans les textes (E17, E18) |
| Notification lue par un tiers (service de push, écran verrouillé) | Message sans contenu de dossier, chiffré pour l'appareil | Qualification des services de push ; fondement du transfert (E21) |
| Fichier partagé resté sur un appareil | Validité de 30 minutes, effacement à la lecture | Essai sur appareil réel, cas de deux comptes |
| Lecture par le moteur d'un fichier hors de l'espace du titulaire (chemin de fichier libre) | Chemin de forme stricte exigé par la base et par le moteur (`storage_path_valid`, `storagePathSafe`) | **Défaut présent en production tant que la migration et le moteur ne sont pas installés** ; sans exposition tant que l'interrupteur reste sur « pilote » : `docs/recette/PLAN_MISE_EN_PRODUCTION.md`, § 2 |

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
| Complément du 29/11 (§ 6 bis) : collaborateurs — risques acceptés, information du collaborateur écrite le | ☐ oui ☐ non · ……………… |
| Complément du 29/11 : notifications poussées — qualification des services de push et fondement du transfert retenus | ……………… |
| Complément du 29/11 : durées retenues (adhésions révoquées, invitations en attente, abonnements d'appareil, demandes de devis) | ……………… |
| Complément du 29/11 : installation des migrations `20261201120000` à `20261201170000` | ☐ autorisée à compter du ……………… ☐ refusée |

Nom, qualité, date, signature : ………………

*Ce document n'est pas un avis juridique. Il prépare la décision du responsable de traitement et doit être relu
par un professionnel du droit avant signature.*
