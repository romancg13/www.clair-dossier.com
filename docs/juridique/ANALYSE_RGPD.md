# Analyse RGPD et secret professionnel après l'arrêt des envois vers une IA externe

**Document de travail du 30/12/2026. Il ne déclare aucune conformité, ne remplace pas un avocat et ne vaut pas analyse
d'impact.** Toutes les bases légales sont des propositions **À VALIDER**.

Légende : **LU** = règle lue le 30/12/2026 sur la page citée · **CODE** = constaté dans le dépôt, pas forcément en
production · **À CONFIRMER** = fait ou texte non vérifié · **À VALIDER** = choix juridique qui vous revient.

## 1. Sources et limites

| Source | État |
|---|---|
| [RGPD, EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj/fra) | Adresse officielle. La page n'a rendu aucun texte à l'outil : **articles non relus sur EUR-Lex, À CONFIRMER** |
| RGPD reproduit par la CNIL : [chapitre II](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2) (art. 5 à 11), [III](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3) (12 à 23), [IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4) (24 à 43), [V](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre5) (44 à 50) | **LU** : base des paragraphes ci-dessous. Lecture assistée par un outil de synthèse : relire l'article avant de le citer |
| [CNIL, quand faire une AIPD](https://www.cnil.fr/fr/ce-quil-faut-savoir-sur-lanalyse-dimpact-relative-la-protection-des-donnees-aipd) | **LU** |
| [CNIL, questions-réponses sur l'IA générative](https://www.cnil.fr/fr/les-questions-reponses-de-la-cnil-sur-lutilisation-dun-systeme-dia-generative) | Extraits de recherche seulement : **À CONFIRMER** |
| [CNIL, maintenance](https://www.cnil.fr/fr/securite-encadrer-la-maintenance-et-la-fin-de-vie-des-materiels-et-logiciels), [guide de sécurité 2024](https://www.cnil.fr/sites/default/files/2024-03/cnil_guide_securite_personnelle_2024.pdf), [journalisation](https://www.cnil.fr/fr/la-cnil-publie-une-recommandation-relative-aux-mesures-de-journalisation) | Extraits de recherche seulement : **À CONFIRMER** |
| [Code pénal, art. 226-13](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006417945), [loi n° 71-1130, art. 66-5](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000023780802) | Légifrance a refusé l'accès (403). Extraits de recherche seulement : **À CONFIRMER** |
| [CNB, déontologie et IA, 2026](https://cnb.avocat.fr/medias/guide-deontologie-ia-6a4cef5ea1d577.28126431.pdf) | Extraits de recherche seulement : **À CONFIRMER** |

« Envois arrêtés » suppose la migration `20261230100000_coupure_ia_externe.sql` appliquée et les fonctions publiées en
production. Date réelle : **À CONFIRMER** au déploiement.

De même, tout ce qui concerne les équipes, les droits, l'assistance et le journal de l'offre hébergée suppose les
migrations `20261230110000` à `20261230130000` appliquées. Vérifié sur une base locale, pas en production.

## 2. Rôles (À VALIDER)

| Situation | Client | ClairDossier | Point de vigilance |
|---|---|---|---|
| Compte, facturation, site, sécurité | Personne concernée | Responsable | — |
| Dossiers d'un client **professionnel**, offre hébergée | Responsable | Sous-traitant (art. 28) | La politique publiée présente ClairDossier comme responsable de tout : à corriger |
| Dossiers d'un client **particulier**, offre hébergée | Personne concernée ; usage personnel possible | Responsable, proposition | Qualité à faire trancher par l'avocat |
| **Installation sur les serveurs du client**, sans accès de l'éditeur | Responsable | Fournisseur de logiciel, a priori sans traitement des dossiers | À vérifier : aucune télémétrie, aucun envoi, sauvegardes chez le client |
| Même installation, **assistance autorisée** | Responsable | Sous-traitant pendant l'accès | Contrat art. 28 à signer **avant** le premier accès |
| Collaborateurs du client | Employeur, responsable | Selon la ligne concernée | Informer les salariés du journal des accès ; consultation des représentants du personnel À CONFIRMER |

## 3. Traitements

### 3.1 Offre hébergée

| N° | Finalité | Catégories de données | Base légale À VALIDER | Destinataires | Durée | Transfert |
|---|---|---|---|---|---|---|
| H1 | Compte et connexion | Identité, coordonnées, activité, mot de passe haché | 6.1.b | Supabase ; Resend (confirmation) | Contrat + 12 mois ; purge À CONFIRMER | Resend, États-Unis |
| H2 | Dossiers et pièces | Tout contenu déposé, dont tiers, santé ou infractions possibles | Particulier : 6.1.b. Professionnel : base fixée par le client | Supabase, Francfort ; administration ClairDossier | Contrat, copie sous 30 jours, puis suppression | Non prévu ; accès de l'assistance Supabase À CONFIRMER |
| H3 | Conservation des résultats déjà produits | Résumés, dates, chronologies, brouillons | Comme H2 | Supabase | Avec le dossier | Non prévu |
| H4 | Preuve des acceptations passées | Compte, version, date | 6.1.f, ou 6.1.c avec 7.1 | Supabase | **À FIXER** | Non prévu |
| H5 | Abonnement et facturation | Identité, offre, factures | 6.1.b et 6.1.c | Stripe ; Supabase | 10 ans (publié) | Stripe : garantie À CONFIRMER |
| H6 | Rappels et alertes programmés | Échéances, états | 6.1.b | Supabase ; Resend pour l'avis | Avec le compte | Resend |
| H7 | Assistance | Suivi sans contenu par défaut ; avec accord : titre, échéances, résultats publiés, pages des pièces | 6.1.b ou instruction du client | Personne nommée chez ClairDossier | Accès : 48 heures au plus ; trace : voir H11 | Non |
| H8 | Contact et prospection | Coordonnées, message | 6.1.a (publié), 6.1.b ou 6.1.f | Supabase, Resend, WhatsApp au choix | **À FIXER** | Resend, Meta |
| H9 | Sécurité et journaux | IP, connexions, actions d'administration | 6.1.f | Supabase, Vercel | 12 mois (publié) ; purge À CONFIRMER | Vercel |
| H10 | Audience sans cookie | Statistiques agrégées | 6.1.f ; exemption cookies À CONFIRMER | Plausible | 25 mois visés, À CONFIRMER | Non selon le fournisseur |
| H11 | Équipes, droits et journal des accès | Nom, e-mail, équipe, droits ; auteur, action, date, référence, sans contenu | 6.1.b pour les équipes ; 6.1.f, ou instruction du client, pour le journal | Titulaire et responsables qu'il nomme ; Supabase | **À FIXER** : aucune purge programmée, lignes gardées après suppression du compte (CODE) | Non prévu |

### 3.2 Traitement terminé

| N° | Finalité | Données | Base publiée | Destinataire | État |
|---|---|---|---|---|---|
| T1 | Analyse automatique et assistant | Pièces des comptes ayant accepté, questions | Contrat dans la politique ; acceptation expresse dans les CGV : **contradiction non résolue** | Anthropic, États-Unis | Arrêté dans l'offre hébergée. Suppression sous 30 jours selon ses engagements publics (relevé du 28/11/2026), exceptions possibles |

### 3.3 Installation sur les serveurs du client (tenue par le client)

| N° | Finalité | Données | Base légale (choisie par le client) | Destinataires | Durée |
|---|---|---|---|---|---|
| S1 | Dossiers, équipes, droits | Pièces, membres, droits par dossier | 6.1.b, 6.1.c, 6.1.e ou 6.1.f | Personnes autorisées par le client | Fixée par le client |
| S2 | Analyse par moteur local | Texte des pièces, résultats | Compatible avec S1, à documenter (6.4) | Aucun hors des serveurs du client | Avec le dossier |
| S3 | Journal des accès | Auteur, action, dossier, date ; pas de contenu | 6.1.f ou 6.1.c avec art. 32 | Responsable désigné par le client | À fixer ; la purge refuse moins de 30 jours (CODE) |
| S4 | Assistance autorisée | Dossiers choisis | Instruction du client (art. 28) | Personne nommée chez ClairDossier | De 5 minutes à 48 heures (CODE) |

## 4. Article par article

| Article | Règle utile | Ce qui existe | Ce qui manque |
|---|---|---|---|
| **5** principes | Finalité, minimisation, exactitude, durée, sécurité, preuve | Envoi externe supprimé ; sources et incertitudes affichées ; durées publiées | Preuve que les purges tournent ; durées H4, H7, H8, H11 |
| **6** base légale | Une base par finalité ; 6.4 en cas de nouvelle finalité | Base publiée, trop générale | Tableau § 3 à valider ; contradiction T1 |
| **9** données sensibles | Interdites sauf exception. Pistes : 9.2.f (défense d'un droit), 9.2.a (consentement explicite) | Pas de tri automatique des pièces sensibles | Exception à retenir par le client ; 9.2.f ne couvre pas tout dossier administratif |
| **10** infractions | Contrôle de l'autorité publique ou autorisation par la loi | Rien de propre | Vérifier la loi Informatique et Libertés (art. 46) : **non ouvert, À CONFIRMER** |
| **13** information directe | Identité, finalités, bases, destinataires, transferts, durées, droits | Politique publiée, information datée ajoutée | Rôles, bases par finalité, durées manquantes ; projet rédigé |
| **14** information des tiers | Un mois au plus ; exceptions, dont effort disproportionné et secret professionnel (14.5) | Phrase demandant de ne déposer que des pièces autorisées | Notice modèle pour les clients ; cas des particuliers |
| **25** conception et défaut | Accès limité par défaut | Mode hébergé par défaut sans analyse ; droits par dossier refusés par défaut, support sans contenu par défaut (CODE) | Un administrateur d'organisation peut s'accorder tous les droits : le dire au client |
| **28** sous-traitance | Contrat écrit, instructions, confidentialité, sécurité, sous-traitants autorisés, aide, restitution, audit | Projet `docs/ia/DPA_PROJET.md` | Contrat validé et signé ; liste mise à jour sans Anthropic ; annexe assistance |
| **32** sécurité | Mesures adaptées, rétablissement, tests | Isolation par compte, stockage privé, liens temporaires, tests | Second facteur pour l'administration ; règles et trace des interventions sur la base ; ouverture d'un dossier par un collaborateur non journalisée ; test de restauration |
| **35** analyse d'impact | Avant un traitement à risque élevé ; à réviser si le risque change | Projet non signé pour l'ancien flux | Nouvelle AIPD, voir § 5 |
| **44** principe | Un transfert exige une condition du chapitre V | Pièces stockées à Francfort | Accès distants des fournisseurs À CONFIRMER |
| **45** adéquation | Décision de la Commission | — | Valeur actuelle du cadre UE-États-Unis et inscription de chaque fournisseur : À CONFIRMER |
| **46** garanties | Clauses types, avec droits opposables | Clauses citées pour Vercel | Preuve pour Resend et Stripe ; évaluation du transfert |
| **47** règles d'entreprise | Propres aux groupes, approuvées | Sans objet pour ClairDossier | Vérifier si un fournisseur s'y réfère |
| **48** demandes d'autorités étrangères | Accord international nécessaire | — | Clause à demander aux fournisseurs américains ; argument pour l'installation sur site |
| **49** dérogations | Cas particuliers, interprétation stricte | Non utilisées | Ne pas fonder un transfert régulier sur le consentement |

## 5. Analyse d'impact

La CNIL retient notamment la règle de deux critères sur neuf (LU). Dans une installation avec moteur local, au moins
trois sont plausibles : données sensibles ou très personnelles, usage innovant, personnes vulnérables selon les dossiers.

- **Offre hébergée** : l'ancien projet d'AIPD ne décrit plus le traitement. Réévaluer le besoin pour le stockage seul.
- **Installation sur site** : l'AIPD revient au **client**, avant l'usage sur des dossiers réels. ClairDossier fournit la
  description technique et les mesures. Proposition : **AIPD à faire avant toute mise en service réelle**.
- Le traitement local supprime le transfert, pas les autres risques : résultat faux, pièce mal lue, accès interne trop
  large, instructions cachées dans une pièce, vol du serveur, perte sans sauvegarde.

## 6. Secret professionnel

- **Code pénal, art. 226-13** : la révélation d'une information à caractère secret par une personne qui en est
  dépositaire est punie d'un an d'emprisonnement et de 15 000 euros d'amende (extrait, À CONFIRMER). Exceptions :
  article 226-14.
- **Loi du 31 décembre 1971, art. 66-5** : pour les avocats, le secret couvre le conseil et la défense, dont les
  consultations, les correspondances et les pièces du dossier (lu sur Légifrance le 28/11/2026 d'après
  `docs/ia/AIPD.md`, § 5 ; non rouvert le 30/12/2026).
- **CNB, 2026** : l'extrait demande de vérifier où sont les données, où tourne le modèle et de quel pays dépend
  l'hébergeur (À CONFIRMER, guide à lire en entier).

Conséquences à faire valider :

1. **Offre hébergée** : l'envoi à une IA externe a cessé et l'application ne montre plus le contenu à l'administration
   sans accord. Mais ClairDossier administre la base et le stockage : un accès technique reste possible. Un professionnel soumis au secret doit le savoir **avant** de déposer un dossier. C'est écrit sur la page Sécurité.
2. **Installation sur site** : le secret dépend aussi du client (droits, comptes, sauvegardes, poste, prestataire
   informatique). « Installé chez vous » ne suffit pas à le garantir.
3. **Assistance** : préférer une aide sans accès aux pièces ou sur dossier fictif. Pour un avocat, faire valider toute
   ouverture d'accès par l'ordre ou un conseil.
4. **Passé** : si des pièces couvertes par le secret ont été envoyées à Anthropic, l'information du client concerné est à
   étudier avec l'avocat. Le relevé du 28/11/2026 (`docs/ia/AIPD.md`, § 6) ne trouvait que deux comptes d'essai et aucune
   pièce de client réel. Ce qui s'est passé ensuite est **À CONFIRMER** : aucune base distante n'a été consultée ici.

## 7. Assistance et journal

D'après les extraits de la CNIL (À CONFIRMER) : accès de maintenance ouvert pour une durée limitée, accord ou information
du client, trace de chaque intervention, journaux gardés en principe de six mois à un an, revue des habilitations au
moins annuelle.

| Point | Offre hébergée | Installation sur site (CODE) |
|---|---|---|
| Accès par défaut de l'éditeur | Aucun contenu dans l'application (CODE) ; possible par l'infrastructure | Aucun |
| Accord du client | Exigé dans l'application, aux mêmes conditions (CODE) ; sans effet sur l'infrastructure | Par un responsable, pour une personne, un motif, des dossiers et une durée |
| Trace des lectures de l'assistance | Oui, refus compris (CODE) ; aucune par l'infrastructure | Oui, avant l'accès |
| Durée du journal | À fixer ; aucune purge programmée | Purge manuelle à programmer ; proposer 12 mois |

## 8. Actions, par ordre de priorité

1. Contrat de sous-traitance (art. 28) : valider, signer, annexer la liste réelle des fournisseurs.
2. Offre hébergée : second facteur pour l'administration, règles et trace des interventions sur la base, durée et purge
   du journal des accès.
3. Trancher les rôles et les bases légales (§ 2 et 3), puis publier le projet de politique.
4. Obtenir d'Anthropic la confirmation de suppression et en garder la preuve.
5. Prouver la garantie de transfert de Resend, Stripe et Vercel.
6. Préparer pour chaque installation : AIPD, information des salariés, registre du client, test de restauration.
7. Vérifier que les purges publiées sont exécutées.
8. Relire sur EUR-Lex et Légifrance tous les textes marqués À CONFIRMER.
