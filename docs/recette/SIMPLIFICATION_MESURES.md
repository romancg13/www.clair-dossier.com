# Simplification — mesures avant → après

Établi le 29/11/2026 · branche `feat/v20-suite`, **non déployée** (production gelée le 29/11, restée à `62f010e`).
« Avant » = le site en production (`62f010e`). « Après » = la branche.

Mandat : « Les clients n'ont pas le temps. Ils déposent leurs documents, ClairDossier travaille, ils retrouvent
automatiquement leurs résultats. » Simplifier sans appauvrir, sans redesign : aucune fonction n'a été retirée ;
la seconde partie de ce document dit où chacune se trouve maintenant.

## Comment lire les chiffres

Chaque chiffre vient du compte rendu du chantier qui a fait le changement. La colonne « Mesure » dit comment il a
été obtenu :

- **Écran** : mesuré dans un navigateur sur un serveur local (faux Supabase ou aucun), en 390 px et 1280 px.
  Aucune mesure n'a été prise sur le site en production ni sur un téléphone réel.
- **Code** : compté dans le code source (clics, champs, blocs), sans navigateur.
- **Build** : relevé sur les fichiers produits par le build (poids, mots du HTML prérendu).
- **Démo** : relevé dans le build de démonstration ouvert dans Chromium (base embarquée).
- **Estimation** : ordre de grandeur donné par le chantier, non mesuré.

La sélection des fichiers dans la fenêtre du système n'est comptée ni avant ni après.

## 1. Création d'un dossier

Commit `d16b614`. Fichiers : `src/pages/DossierFlow.tsx`, `src/lib/dossier-auto.ts`, `src/lib/creation-dossier.ts`.

| Mesure | Avant | Après | Mesure |
|---|---|---|---|
| Étapes | 5 | 2 (« Déposez vos documents », « Créer mon dossier ») | Code + Écran |
| Écrans traversés jusqu'au dossier | 6 (5 étapes + écran « Dossier enregistré ») | 2, puis arrivée directe sur le dossier ; 1 seul si les fichiers viennent de Mon compte ou d'un partage | Code + Écran |
| Champs ou choix obligatoires | 3 (profil, nature, nom saisi au clavier) | 0 (nom et catégorie proposés, profil repris du compte) | Code |
| Clics minimum, dossier avec 3 fichiers | 8 clics + 1 saisie obligatoire | 3 clics, 0 saisie ; 2 avec glisser-déposer ; 1 depuis le dépôt rapide de Mon compte | Code |
| Blocs visibles au premier écran | 7 (titre, frise à 5 pastilles, 5 cartes de profil) | 3 (titre, frise à 2 pastilles, 1 carte de dépôt) | Écran |
| Questions affichées par défaut | 6 champs + 2 grilles de choix (5 profils, 7 catégories) | 2 champs facultatifs ; le reste replié sous « Préciser (facultatif) » | Code + Écran |

Non mesuré : le parcours contre un vrai serveur (insertion, refus de plafond, échec partiel). L'application mobile
garde ses 5 étapes.

## 2. Mon compte

Commits `b365df2`, `1176e07`. Fichiers : `src/pages/Account.tsx`, `src/components/account/ClientNav.tsx`.
Mesures prises à l'écran sur les deux versions, mêmes données fictives, 390×844, profil complet. Le faux serveur
n'avait ni abonnement, ni collaborateurs, ni notifications poussées : la version d'avant est plutôt sous-estimée.

| Mesure | Avant | Après | Mesure |
|---|---|---|---|
| Défilement avant le titre de la liste des dossiers (téléphone) | 2 512 px (≈ 3 écrans) | 365 px (premier écran) | Écran |
| Position du premier dossier | 2 677 px | 469 px | Écran |
| Blocs titrés avant la liste des dossiers | 9 mesurés (jusqu'à 14 selon le compte) | 2 (bonjour, créer / déposer) | Écran |
| Ouvrir le dernier dossier | ≈ 3 écrans de défilement + recherche visuelle + 1 clic | 1 clic sur le premier écran (« Reprendre ») | Écran |
| Créer un dossier (téléphone) | 2 clics (menu puis bouton), ou 2 512 px de défilement + 1 clic | 1 clic sur le premier écran | Écran |
| Créer un dossier (ordinateur) | 1 clic | 1 clic | Écran |
| Champs obligatoires au premier écran (profil incomplet) | 2 à 3 (formulaire de 5 champs ouvert en tête) | 0 (une ligne ; le formulaire est dans les paramètres) | Écran |
| Champs de recherche | 2 (titres + « Chercher dans tous mes dossiers » avec bouton) | 1, sans bouton | Écran |
| Blocs d'alerte | 3 (la même échéance pouvait y figurer trois fois) | 1 bloc, chaque échéance une seule fois, 3 lignes visibles | Écran |
| Hauteur totale de la page (téléphone, 6 dossiers actifs) | 5 917 px | 3 607 px | Écran |
| Requêtes au chargement | assistant : 4 ; paramètres chargés d'office | assistant : 0 tant qu'il est fermé (2 à l'ouverture) ; paramètres chargés à l'ouverture ; attention : 4 requêtes groupées, aucune par dossier | Code + Écran |
| Entrées de navigation du client | 3 liens publics + 2 boutons derrière un menu (téléphone) | 4 entrées directes (3 sans assistant) | Écran |

## 3. Page dossier

Commit `35ecb25`. Fichiers : `src/pages/DossierDetail.tsx`, `src/lib/espace-dossier.ts`.
**Aucune mesure à l'écran** : la page exige une session et la production est gelée. Tout est compté dans le code
ou estimé ; à rejouer dans la démonstration.

| Mesure | Avant | Après | Mesure |
|---|---|---|---|
| Onglets | 5 (Vue d'ensemble, Pièces, Échéances, Tableau de bord, Activité) | 3 (Vue d'ensemble, Documents, Suivi) | Code |
| Blocs de la vue d'ensemble (dossier analysé) | 7 | 4 au plus (actions, résumé, prochaine échéance, à vérifier) | Code |
| Boutons de la vue d'ensemble (titulaire, dossier analysé, 3 points à vérifier) | 14 | 13 — la baisse est faible ; c'est la nature des boutons du premier écran qui change | Code |
| Contrôles au premier écran, ordinateur | ≈ 10, dont 5 onglets, aucune action principale visible | ≈ 9 : retour, IA, Renommer, 3 onglets, 2 actions, détail du résumé | Estimation |
| Contrôles au premier écran, téléphone 390 px | ≈ 4, onglets et action sous la ligne de flottaison | ≈ 8 — **le nombre augmente** : les onglets et les deux actions remontent au premier écran | Estimation |
| Poser une question à l'assistant | 2 clics (onglet Tableau de bord, puis bouton) | 1 clic, depuis n'importe quel onglet | Code |
| Ajouter des pièces depuis la vue d'ensemble | 2 clics, puis renvoi sur l'onglet Pièces | 1 clic, on reste sur l'onglet courant avec une confirmation | Code |
| Télécharger les six documents (ZIP) | 2 clics | 2 clics | Code |
| Télécharger les six documents un par un | 7 clics | 7 clics | Code |
| Voir la prochaine échéance / la modifier | 0 / 1 clic | 0 / 1 clic | Code |
| Lancer l'analyse | bouton dans le tableau de bord | aucun bouton : le dépôt déclenche la lecture (compte ayant accepté) | Code |
| État du traitement | suivi en 4 étapes, pastille de statut | une ligne, cinq libellés imposés, décompte réel pièces lues / déposées, jamais de pourcentage | Code (règle testée) |

## 4. Accueil et pages publiques

Commit `e74edf1`. Build et prérendu refaits ; hauteurs mesurées à l'écran à 1280 px et 390 px. Aucune mesure
Lighthouse, aucun appareil réel. SEO : 49 pages comparées, 0 différence de titre, description, canonical, robots,
JSON-LD ; 1 H1 par page ; 0 lien cassé.

| Page | Mesure | Avant | Après | Mesure |
|---|---|---|---|---|
| Accueil | Hauteur (1280 px) | 11 354 px | 5 576 px | Écran |
| Accueil | Hauteur (390 px) | 11 298 px | 7 698 px | Écran |
| Accueil | Sections / titres H2 | 9 / 6 | 6 / 5 | Build |
| Accueil | Mots dans le HTML | 853 | 638 (dont 68 repliés) | Build |
| Accueil | Liens / actions en forme de bouton | 14 / 10 | 12 / 7 (le reste vient de la section tarifs, gelée) | Build |
| Accueil | « Comment ça marche » | 4 chapitres dont 2 scènes épinglées (340 vh + 240 vh de défilement) | 1 section de 3 temps tenant dans un écran d'ordinateur | Écran |
| Accueil | Hero | 1 bouton + 1 second bouton | 1 bouton + 1 lien ; 34 mots avant comme après ; 1 clic jusqu'à « Créer un dossier » (inchangé) | Écran |
| Accueil | JavaScript d'entrée | 201 378 octets | 182 816 octets | Build |
| Accueil | HTML prérendu (CSS en ligne) | 184 727 octets | 158 636 octets | Build |
| Fonctionnalités | Sections / mots visibles | 8 / 1 009 | 7 / 699 (422 repliés) | Build |
| Fonctionnalités | Hauteur (1280 / 390 px) | 7 107 / 11 279 px | 5 893 / 9 391 px | Écran |
| Fonctionnalités | Actions au premier écran (ordinateur / téléphone) | 5 / 4 | 3 / 2 | Écran |
| Sécurité | Sections / H2 / liens | 5 / 4 / 26 | 4 / 3 / 21 | Build |
| Sécurité | Actions en forme de bouton / au premier écran | 8 / 10 | 2 / 5 | Build + Écran |
| Sécurité | Mots visibles | 656 | 506 | Build |
| Sécurité | Hauteur (1280 / 390 px) | 4 214 / 7 529 px | 3 638 / 6 392 px | Écran |
| Contact | Mots / boutons | 213 / 6 | 113 / 1 (5 boutons de sujet → 1 liste) | Build |
| Contact | Champs visibles / obligatoires | 5 / 4 | 5 / 4 (inchangé) | Code |
| Contact | Hauteur (1280 / 390 px) | 2 084 / 4 295 px | 1 688 / 3 402 px | Écran |
| Pages métiers (×5) | Mots visibles | ≈ 475 | ≈ 262 (214 repliés) | Build |
| Pages métiers | Hauteur /cabinets-avocats (1280 / 390 px) | 2 969 / 5 615 px | 2 543 / 4 460 px | Écran |
| Inscription | Champs visibles | 8 | 7 (professionnel), 6 (particulier) | Écran |
| Inscription | Champs obligatoires / étapes | 7 / 2 | 7 / 2 (inchangé : la règle est partagée avec l'application mobile) | Code |
| Connexion | Champs / boutons | 2 / 1 | 2 / 1 (inchangé) | Code |

## 5. Options et devis

Commits `b0ada02`, `e24af9d`. Fichiers : `PersonalizeSpace`, `QuoteRequests`, migration `20261201170000`.
Catalogue vu à l'écran sur /demo (build local) ; le parcours connecté (envoi, liste, annulation) n'a pas été vu à
l'écran.

| Mesure | Avant | Après | Mesure |
|---|---|---|---|
| Prix affichés dans l'espace client | 3 (+19, +29, +39 € par mois, provisoires) | 0 | Écran |
| Services présentés | 3 | 35, en 4 catégories repliées | Écran |
| Demander un devis depuis Mon compte | impossible sur place : Tarifs → « Demander un devis » → consentement → envoi = 4 clics sur 3 pages + 3 champs à saisir | 4 clics sur 1 panneau (ouvrir, ouvrir une catégorie, cocher, demander), aucune saisie | Code |
| Pages traversées | 3 (Mon compte, Tarifs, Contact) | 1 panneau | Code |
| Champs obligatoires | 4 (nom, e-mail, message, consentement) | 0 (une case cochée suffit ; coordonnées reprises du compte) | Code |
| Blocs au premier écran | 1 bouton, seulement si l'aperçu était activé | 1 bouton (+ une ligne de suivi s'il existe une demande en cours) | Écran |
| Suivi d'une demande par le client | aucun | liste, statut en clair, annulation | Code (tests SQL) |

À noter : le catalogue devient visible par défaut dans Mon compte (l'ancien aperçu était masqué). Ce n'est pas une
réduction, c'est un ajout voulu par le mandat, replié sur une ligne.

## 6. Entrée dans la démonstration

Commit `e449634` (socle), `0fbed33` (moteur). « Avant » = essayer le parcours réel, c'est-à-dire s'inscrire sur la
base de production ; ou l'ancienne page /demo aux résultats écrits d'avance.

| Mesure | Avant | Après | Mesure |
|---|---|---|---|
| Étapes pour entrer dans le parcours réel | 2 (formulaire d'inscription, puis code à 6 chiffres reçu par e-mail) | 1 (choisir un profil sur /demonstration) | Démo |
| Champs obligatoires | 5 (6 si la structure est exigée) + 1 code | 0 | Démo |
| Clics jusqu'à « Mon compte » | au moins 3, plus un aller-retour par la boîte mail | 1 | Démo |
| Changer de profil | déconnexion puis reconnexion (2 champs, 3 clics) | 2 clics | Démo |
| Tester un plafond d'offre | paiement Stripe réel requis | 0 paiement (profil « Nouveau client » : 6e dossier refusé par la base) | Démo |
| Tester la console d'administration | compte du propriétaire sur la production | 1 clic, données fictives | Démo |
| Durée d'ouverture (Chromium, serveur local, hors téléchargement) | — | première visite 0,4 à 0,9 s ; suivantes 0,2 à 0,6 s | Démo |
| Poids de la première visite | — | ≈ 11 Mo sur un hébergeur qui compresse | Build |
| Pièces réellement lues par un moteur dans la démonstration | 0 (11 lectures écrites à la main) | 47 pièces fictives + toute pièce déposée | Code (tests Node) |
| Dossiers fictifs | 1, dates figées | 13 sur 3 profils, dates relatives au jour du visiteur | Code (tests Node) |
| Premier résultat après un dépôt | sans objet (aucun dépôt réel) | ≈ 2 s ; synthèse 2 à 3 s après la dernière lecture | Estimation (délais réglés, mesurés sous Node, pas dans un navigateur) |
| Étapes du visiteur pour obtenir des résultats | 0 (résultats écrits d'avance) | 1 (déposer) ; 0 clic ensuite | Code |

Les quatre dernières lignes supposent le moteur branché sur le socle : ce branchement était en cours le 29/11 et
n'est pas constaté dans ce document.

---

## Où est passée chaque fonction

Aucune fonction n'est supprimée. « Clics » = clics depuis la page indiquée, sur la branche.

### Depuis Mon compte (`/compte`)

| Fonction | Ancien emplacement | Nouvel emplacement | Clics |
|---|---|---|---|
| Créer un dossier | bouton d'en-tête (derrière le menu sur téléphone) | premier bloc de la page | 1 |
| Déposer des documents sans passer par la création | — (n'existait pas) | zone « Déposez vos documents ici » du premier bloc (glisser-déposer, fichiers, photo) | 1 |
| « À faire » | bloc en tête de page | bloc unique « Ce qui nécessite mon attention » | 0 (« Tout voir » : 1) |
| « À décider maintenant » | bloc séparé | bloc « Ce qui nécessite mon attention » | 0 |
| « Depuis votre dernière visite », « Tout marquer comme lu » | bloc séparé | bloc « Ce qui nécessite mon attention », « Marquer les nouveautés comme lues » | 0 / 1 |
| « Chercher dans tous mes dossiers » | bloc séparé avec bouton | champ unique de « Mes dossiers » (titres + contenu), résultats à la frappe | 0 |
| Filtres Tous / Actifs / Archivés | au-dessus de la liste | actifs par défaut ; « Archives et corbeille (n) » | 1 |
| Corbeille, Restaurer | dans la liste | « Archives et corbeille » | 1 puis 1 |
| Supprimer un dossier (menu « … ») | sur la ligne du dossier | inchangé | 1 |
| Brouillons, « Reprendre » | bloc séparé | juste sous la liste des dossiers | 1 |
| Dernier dossier consulté | à retrouver dans la liste | première ligne, « Reprendre » | 1 |
| Compléter / modifier mon profil | formulaire de 5 champs en tête | ligne discrète sous le bonjour, ou Compte | 1 puis saisie |
| Messagerie (réception par e-mail) | bloc de la page | Compte | 1 |
| Abonnement, factures | bloc de la page | Compte (la confirmation de paiement reste en tête au retour de paiement) | 1 puis 1 |
| Collaborateurs, invitations | bloc de la page | Compte ; une invitation reçue est signalée dans le bloc d'attention | 1 puis 1 |
| Analyse automatique (acceptation, désactivation) | bloc de la page | Compte | 1 puis 1 |
| Automatisations (pause, reprise, annulation, jour et heure) | bloc de la page | Assistant | 1 puis 1 |
| Préférences de l'assistant | bloc de la page | Assistant (lien depuis Compte) | 1 puis 1 |
| Notifications sur cet appareil | bloc de la page | Compte | 1 puis 1 |
| Installer l'application | bloc de la page | Compte, ou lien court en bas de page | 1 puis 1 |
| Se déconnecter | en-tête | Compte | 1 puis 1 |
| Supprimer mon compte | — (sur demande) | Compte | 1 puis 1 |
| Personnaliser mon espace | bouton (aperçu masqué par défaut) | une ligne repliée, catalogue sur devis | 1 |
| Bandeau administrateur, console | en tête | inchangés | 1 |
| Fonctionnalités / Tarifs / Sécurité (liens publics) | en-tête | pied de page (l'en-tête du client connecté porte Accueil, Dossiers, Assistant, Compte) | 1 |

### Dans la page dossier (`/compte/dossier/:id`)

Les anciens liens (`?onglet=`, `?tab=`, `#ancre` avec apercu, pieces, echeances, dashboard, activite) mènent au
bon onglet et à la bonne section. Clics comptés depuis la vue d'ensemble d'après la structure décrite par le
chantier (1 = changer d'onglet, 2 = changer d'onglet puis déplier) : déduits, non mesurés à l'écran.

| Fonction | Ancien emplacement | Nouvel emplacement | Clics |
|---|---|---|---|
| Titre, « Renommer » | en-tête | inchangé | 1 |
| Assistant ClairDossier IA | bouton dans l'onglet Tableau de bord | bouton dans l'en-tête, visible des trois onglets | 1 |
| « Expliquer avec ClairDossier IA » | rangée de six boutons sous les résultats | une icône par ligne de résultat, de pièce et d'échéance | 1 |
| Typologie, étape n/4, dates, pastille de statut | en-tête | Suivi › Activité (repliée) | 2 |
| Boîte d'attention | au-dessus des onglets | Vue d'ensemble › « Une information est à vérifier » | 0 |
| Carte « Pièces : n déposées » | Vue d'ensemble | titre « Vos pièces (n) » et décompte de la ligne d'état | 0 |
| Carte « Prochaine échéance » | Vue d'ensemble | ligne cliquable de la vue d'ensemble (absente s'il n'y en a pas) | 0 |
| « Ce que vous devez faire maintenant » | Vue d'ensemble | consigne sous la ligne d'état | 0 |
| Ajouter des pièces | bouton menant à l'onglet Pièces | « Ajouter des pièces » ouvre directement le sélecteur de fichiers | 1 |
| Suivi en 4 étapes, Clôturer / Rouvrir | Vue d'ensemble | Suivi › Activité (« Rouvrir le dossier » aussi en vue d'ensemble si le dossier est clôturé) | 2 |
| Liste des pièces, ajout, sélection, corbeille, réception par e-mail, ZIP des pièces | onglet Pièces | Documents › « Vos pièces » | 1 |
| Recherche, tri, filtre des pièces | onglet Pièces | Documents › « Vos pièces », repliés | 2 |
| Six résultats, « Tout télécharger (.zip) », autres formats | onglet Tableau de bord | Documents › « Vos résultats » (en premier) | 1 |
| Versions précédentes des résultats | — (non visibles) | Documents › « Versions précédentes », repliées | 2 |
| Premiers résultats, « La situation » | onglet Tableau de bord | Vue d'ensemble | 0 |
| Pièces non lues, étapes en échec | onglet Tableau de bord | haut de Documents | 1 |
| Traitement automatique (activation, désactivation, quota) | onglet Tableau de bord | Suivi, replié | 2 |
| Chronologie, correction des dates | onglet Tableau de bord | Suivi › Chronologie | 1 |
| Échéances (créer, modifier, terminer, supprimer) | onglet Échéances, formulaire toujours ouvert | Suivi › Échéances, formulaire ouvert par « Ajouter une échéance » | 1 (+1 pour créer) |
| Relances préparées | dans l'analyse | Suivi › Relances (brouillons, lecture seule) | 1 |
| Journal d'activité | onglet Activité | Suivi › « Activité du dossier », repliée | 2 |
| Valider un brouillon | — (aucune action sur la page) | bandeau « Valider ce dossier » | 1 |

### Dans la création d'un dossier (`/dossier/nouveau`)

| Fonction | Ancien emplacement | Nouvel emplacement | Clics |
|---|---|---|---|
| Choix du profil | étape 1, obligatoire | repris du compte ; modifiable sous « Préciser (facultatif) » | 0 (1 pour modifier) |
| Choix de la nature du dossier | étape 2, obligatoire | devinée d'après les fichiers ; modifiable à l'étape 2 | 0 (1 pour modifier) |
| Nom du dossier | étape 3, saisie obligatoire | proposé d'après les fichiers ; facultatif | 0 |
| Champs métier, avis juridique | étape 3 | sous « Préciser (facultatif) » | 1 |
| Dépôt des documents | étape 4 | étape 1 (fichiers, glisser-déposer, photo, archive ZIP) | 1 |
| Validation | étape 5, puis écran « Dossier enregistré » | étape 2, puis arrivée directe sur le dossier | 1 |
| Créer sans document | possible | « Créer sans document pour l'instant » | 1 |
| Reprendre un brouillon | `?brouillon=` | inchangé (les brouillons de l'ancien parcours se terminent tels quels) | 1 |

### Sur les pages publiques

| Fonction | Ancien emplacement | Nouvel emplacement | Clics |
|---|---|---|---|
| Explication des « trois gestes » | accueil, 4 chapitres animés | accueil, section « trois temps » ; détail de chaque document sous « À quoi sert chaque document ? » | 0 (1 pour le détail) |
| Avant / avec, pour qui, ce qui n'est pas encore disponible | Fonctionnalités, sections ouvertes | Fonctionnalités, second niveau replié (ouvert par ancre) | 1 |
| Indicateurs techniques de sécurité | Sécurité, section ouverte | Sécurité, repliés sous `#indicateurs` | 1 |
| Raccourcis internes (Fonctionnalités : 4 ; Sécurité : 5) | en-tête de page | retirés : le résumé de la page mène aux mêmes points | — |
| Sujet du message de contact | 5 boutons décrits | 1 liste déroulante | 1 |
| Téléphone à l'inscription | champ visible | replié, facultatif | 1 |
| Détail technique des garanties (pages métiers) | 5 cartes développées | 5 titres, détail replié | 1 |

## Limites de ces mesures

- Rien n'a été mesuré en production ni sur un appareil réel : la branche n'est pas déployée.
- La page dossier n'a été mesurée qu'en comptant dans le code ; deux de ses chiffres sont des estimations, et sur
  téléphone le nombre de contrôles du premier écran augmente.
- Les mesures de Mon compte ont été prises avec un faux serveur sans abonnement ni collaborateurs.
- Ce qui ne baisse pas est écrit tel quel (inscription : 7 champs obligatoires ; téléchargement des documents :
  2 et 7 clics ; contact : 4 champs obligatoires).
