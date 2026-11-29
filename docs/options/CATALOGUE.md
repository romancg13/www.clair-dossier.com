# Catalogue unique des options — « Personnaliser mon espace »

Mise à jour : 2026-11-29. Source de vérité du catalogue : `src/lib/options-catalogue.ts` (ce document la décrit, il ne la remplace pas).

## Principe

- Un seul endroit dans l'espace client : le bouton « Personnaliser mon espace » (`src/components/account/PersonalizeSpace.tsx`).
- Tout est **sur devis**. Aucun prix, aucun abonnement additionnel, aucun paiement, aucun lien de paiement, aucune fenêtre commerciale.
- Deux statuts seulement, affichés discrètement sous chaque service :
  - **Disponible sur devis** : la prestation s'appuie sur ce que le produit fait déjà ;
  - **Sur étude** : projet qui demande un cadrage avant tout engagement.
- Jamais « inclus », jamais « déjà connecté ». Ce que l'offre du client comprend déjà est affiché « Déjà compris dans votre offre », n'est pas cochable et n'entre pas dans la demande.
- Le classement « disponible sur devis » / « sur étude » ci-dessous est une **HYPOTHÈSE de travail**, établie d'après le code du dépôt. Il reste à valider par le fondateur, service par service.

## Parcours du client

1. « Personnaliser mon espace » ouvre le catalogue : quatre catégories repliées.
2. Le client ouvre une catégorie et coche un ou plusieurs services (nom + une phrase).
3. Facultatif, replié : une précision (2 000 caractères au plus) et « mise en place ponctuelle » / « prestation régulière » / « les deux ».
4. Un seul bouton : « Demander un devis personnalisé ». Les coordonnées du compte (e-mail, téléphone du profil) sont rappelées, jamais redemandées.
5. La demande apparaît dans « Vos demandes de devis » (même panneau) avec son statut en clair ; le client peut l'annuler.

Mesures (code d'origine → ce chantier) :

| Mesure | Avant | Après |
|---|---|---|
| Endroits où des options commerciales apparaissent dans l'espace client | 1 (aperçu avec trois prix « +19 / +29 / +39 € par mois », masqué sans `VITE_OPTIONS_PREVIEW=1`) + le même aperçu sur `/demo` | 1 (catalogue sans prix), le même sur `/demo` |
| Prix affichés dans l'espace client | 3 | 0 |
| Clics pour demander un devis depuis Mon compte | impossible sur place : Tarifs → « Demander un devis » → formulaire Contact → case de consentement → envoi (4 clics, 3 pages) | 4 clics, 1 page (ouvrir, ouvrir une catégorie, cocher, demander) |
| Champs obligatoires | 4 (nom, e-mail, message, consentement) | 0 (au moins une case cochée) |
| Blocs visibles au premier écran | 1 bouton (si aperçu activé) | 1 bouton (+ une ligne de suivi s'il existe une demande en cours) |
| Suivi de la demande par le client | aucun | liste, statut en clair, annulation |

## Ce que le serveur enregistre

Migration `supabase/migrations/20261201170000_demandes_devis.sql` (retour arrière : `supabase/rollback/20261201170000_demandes_devis.down.sql`). **Non installée en production** : elle attend la validation du fondateur.

- Table `public.quote_requests` : compte, services (identifiants du catalogue), précision, modalité, statut (`envoyee`, `en_etude`, `devis_transmis`, `close`), dates. Aucun montant.
- Le client lit ses demandes. Il ne peut ni en créer, ni en modifier, ni en supprimer directement : `create_quote_request` (20 services au plus, 5 demandes par 24 heures) et `cancel_quote_request` seulement.
- L'administration lit tout et change le statut par `admin_set_quote_request_status`. Console : onglet « Demandes & Journal », bloc « Demandes de devis » (`src/components/admin/AdminQuoteRequests.tsx`).
- Chaque demande ajoute une ligne « quote_request » aux notifications de la console. **Aucun e-mail, aucun SMS, aucun appel réseau.**
- Le devis lui-même est préparé et transmis hors de l'application. Rien n'est accepté, engagé ni prélevé à la place du client.
- Tant que la migration est absente (ou en démonstration, ou hors connexion) : le catalogue reste consultable et le bouton renvoie vers la page Contact, sans message d'erreur.
- Masquer le catalogue sans toucher au code : variable de build `VITE_OPTIONS_CATALOGUE=0`. L'ancienne variable `VITE_OPTIONS_PREVIEW` n'a plus d'effet.

## Droits déjà compris (jamais proposés sur devis)

Lus depuis la réponse du serveur `get_my_dossier_entitlement` (offre et état de l'abonnement). Offre inconnue ou inactive : rien n'est annoncé comme compris.

| Prestation du catalogue | Droit correspondant | Condition | État |
|---|---|---|---|
| Bilans multidossiers | « Bilan régulier des dossiers » (G-02, toutes les offres) | abonnement actif et espace d'intelligence en service (`VITE_INTELLIGENCE=1`) | À CONFIRMER par le fondateur |
| Accompagnement à la prise en main | « Accompagnement dédié » de l'offre personnalisée | abonnement actif à l'offre `business-pme-sur-mesure` | À CONFIRMER par le fondateur |

Correspondances écartées faute de certitude (la prestation reste demandable) : « Surveillance des renouvellements » et « Alertes personnalisées » face à l'alerte avant échéance (G-03, différée en production) ; « Gestion intelligente de la messagerie » et « Classement automatique des e-mails » face à la connexion de messagerie (H-01, H-02 : développée, non testée, aucune application OAuth). Ajouter une correspondance = une ligne dans `DROITS_INCLUS`.

## Options historiques retrouvées

| Source | Option | Sort |
|---|---|---|
| Ancien `PersonalizeSpace.tsx` | Automation Pro, Vigilance Pro, Pilotage Pro (avec prix provisoires) | conservées, sans prix |
| Ancien détail de « Vigilance Pro » | comparaison de versions | ajoutée : « Comparaison de versions de contrats » |
| Ancien détail de « Pilotage Pro » | rapports multidossiers, tableaux personnalisés, bilans automatiques, exports consolidés | déjà couvertes (doublons éliminés) |
| Ancien détail d'« Automation Pro » | automatisations récurrentes et conditionnelles, enchaînements | déjà couvertes par « Automatisations personnalisées » et « Workflows adaptés à l'entreprise » |
| Tarifs, bloc « Devis sur-mesure » (F-036) | marque blanche ; API et webhooks ; SSO et audit renforcé | déjà couvertes |
| Tarifs, bloc « Devis sur-mesure » (F-036) | onboarding sur site, formation de l'équipe | couvert par « Accompagnement à la prise en main » |
| Tarifs, bloc « Devis sur-mesure » (F-036) | reprise des dossiers existants | ajoutée : « Reprise de vos dossiers existants » |
| I-02 | LinkedIn (retiré des options le 25/11) | revient en « Sur étude », jamais présenté comme inclus ni connecté |

## Table des services

« Existe déjà » renvoie aux lignes de `docs/recette/ETAT_FONCTIONNALITES.md`.

### Communication et visibilité

| Service | Statut | Existe déjà et réutilisable | Demande un cadrage |
|---|---|---|---|
| Rédaction de publications LinkedIn | sur étude | rédaction de projets par le moteur (D-06), jamais envoyés | ton, sujets, validation ; voir `RESEAUX_SOCIAUX.md` |
| Programmation automatisée des publications LinkedIn | sur étude | planificateur serveur (G-05) | accès aux API LinkedIn, connexion par client |
| Publication sur les réseaux autorisés | sur étude | rien | accès aux API, autorisations, revue des plateformes |
| Calendrier éditorial personnalisé | sur étude | export de calendrier ICS (D-05) | rythme, sujets, format |
| Rédaction de publications Facebook et Instagram | sur étude | rédaction de projets (D-06) | formats par réseau, visuels |
| Création de contenus et visuels professionnels | sur étude | rien pour les visuels | charte du client, outil de création, droits d'image |
| Préparation de réponses et communications commerciales | disponible sur devis | projets de relance (D-06), assistant (F-03) | modèles et ton du client |

### Automatisation avancée

| Service | Statut | Existe déjà et réutilisable | Demande un cadrage |
|---|---|---|---|
| Automation Pro | disponible sur devis | automatisations du client (G-01 à G-07) | enchaînements et conditions voulus |
| Automatisations personnalisées | disponible sur devis | automatisations du client, heure choisie (20261201150000) | règles propres au client |
| Connexion de logiciels professionnels | sur étude | rien | logiciels visés, accès, sécurité |
| Gestion intelligente de la messagerie | sur étude | connexion de messagerie développée, non testée (H-01, H-02) ; e-mail entrant (H-03) | applications OAuth, périmètre de lecture, CGV art. 6 |
| Classement automatique des e-mails | sur étude | e-mail entrant rattaché au dossier (H-03) | règles de classement, boîtes concernées |
| Relances récurrentes personnalisées | disponible sur devis | projets de relance (D-06) ; relance préparée automatiquement en attente de décision (G-09) | rythme, destinataires ; jamais d'envoi sans le client |
| Agents IA spécialisés | sur étude | assistant et outils serveur (F-03) | tâche, données, limites, coût |
| Workflows adaptés à l'entreprise | sur étude | suivi par étapes du dossier | étapes du client, rôles |

### Pilotage et vigilance

| Service | Statut | Existe déjà et réutilisable | Demande un cadrage |
|---|---|---|---|
| Vigilance Pro | disponible sur devis | échéances détectées (D-05), alerte avant échéance (G-03, différée en production) | contrats suivis, rythme des rapports |
| Pilotage Pro | disponible sur devis | bilan régulier (G-02), tableau de bord par dossier (D-02) | indicateurs voulus |
| Surveillance des contrats | disponible sur devis | lecture des pièces et échéances (D-05) | clauses à suivre |
| Surveillance des renouvellements | disponible sur devis | alerte avant renouvellement (G-03, différée en production) | liste des contrats, délais |
| Comparaison de versions de contrats | sur étude | rien | méthode de comparaison, présentation |
| Alertes personnalisées | disponible sur devis | alertes 30, 7 et 1 jour (G-03), notifications (H-05) | critères du client |
| Rapports automatiques | disponible sur devis | bilan régulier (G-02), rendus PDF et DOCX | contenu, rythme, destinataires |
| Bilans multidossiers | disponible sur devis | bilan régulier des dossiers (G-02) — déjà compris pour un abonné | présentation consolidée |
| Tableaux de bord sur mesure | sur étude | tableau de bord par dossier (D-02) | indicateurs, sources |
| Exports consolidés | disponible sur devis | exports par dossier (PDF, DOCX, XLSX, CSV, ICS), archive ZIP | format commun à tous les dossiers |

### Solutions personnalisées

| Service | Statut | Existe déjà et réutilisable | Demande un cadrage |
|---|---|---|---|
| Configuration selon l'activité | disponible sur devis | catégories de pièces, préférences de travail (F-08) | métier du client |
| Modèles documentaires personnalisés | disponible sur devis | gabarits des six rendus | modèles fournis par le client |
| Intégration CRM et logiciels de gestion | sur étude | rien | logiciel, sens des échanges, données |
| API et webhooks dédiés | sur étude | rien d'exposé au public | périmètre, sécurité, documentation |
| Personnalisation graphique | sur étude | gabarits des rendus | logo, couleurs, formats |
| Marque blanche | sur étude | rien | domaine, marque, contrat |
| SSO et sécurité renforcée | sur étude | journal d'audit, collaborateurs (20261201120000, en cours) | fournisseur d'identité, accord de traitement, DPO |
| Accompagnement à la prise en main | disponible sur devis | aucune fonction : prestation humaine — déjà comprise dans l'offre personnalisée | durée, lieu, participants |
| Reprise de vos dossiers existants | disponible sur devis | dépôt reprenable, archive ZIP | volume, état des dossiers |
| Développements spécifiques | sur étude | selon le besoin | cahier des charges |

## Tests

- Logique : `tests/options-catalogue.test.ts` (catalogue sans doublon, sélection, exclusion de ce qui est compris, lecture des demandes, absence de prix et de lien de paiement).
- Base : bloc « Demandes de devis » de `tests/sql/migrations.pglite.mjs` (cloisonnement entre comptes, limites, statut réservé à l'administration, annulation, aucune sortie réseau, retour arrière).
