# ClairDossier Intelligence — kit commercial

> **Brouillon interne, à valider par le fondateur.** Rien n'est publié, envoyé ni mis en ligne. Aucun prix, aucune
> offre, aucune page du site n'est modifié par ce document.
>
> Établi le 01/12/2026 sur la branche `recette/max-souverain`, à partir de `docs/recette/ETAT_FONCTIONNALITES.md`
> (état du 29/11 + ajout du 01/12), `docs/max/EXECUTION.md`, `docs/max/MANDAT_SOVEREIGN_AI.md`, `docs/ia/MAX.md`,
> `public/cgv.md` (art. 6), `src/data/pricing.ts`, `docs/recette/RENTABILITE.md` et du dossier `founder/` du dépôt
> principal (diagnostic, veille concurrentielle et panel simulé du 26/10/2026).

Étiquettes : **VÉRIFIÉ** (source nommée) · **HYPOTHÈSE** (raisonnement, à confirmer par qui de droit) ·
**SIMULATION** (panel d'acheteurs simulés ou scénario : jamais une vente, une enquête ni un témoignage) ·
**À CONFIRMER** (dépend d'un test ou d'une décision non faits).

---

## 0. Ce que l'on peut dire aujourd'hui, et ce que l'on ne peut pas encore dire

### 0.1 Trois faits qui encadrent tout le discours

1. **Max sur modèles ouverts n'est pas en ligne.** La recette hébergée tourne 24 h/24 avec le moteur **par règles**,
   sans modèle d'IA ; Max avec un modèle ouvert attend un serveur (compte, accord de dépense : décision humaine).
   VÉRIFIÉ `docs/max/EXECUTION.md`, « Hébergement autonome (30/11/2026) ». → Formule obligatoire : **« Max, sur des
   modèles ouverts auto-hébergés, est en cours de mise en service. »**
2. **L'analyse en production passe aujourd'hui par un sous-traitant américain.** Les CGV publiées nomment Anthropic
   comme sous-traitant de l'analyse. VÉRIFIÉ `public/cgv.md` art. 6. → Interdit de dire « IA souveraine »,
   « indépendante des géants américains » ou « vos données restent en Europe » tant que la bascule n'est pas faite
   et les CGV modifiées.
3. **L'analyse automatique n'est pas ouverte aux clients.** L'interrupteur serveur est en position « pilote » : seuls
   deux comptes de test fictifs passent. Production gelée au 29/11. VÉRIFIÉ `ETAT_FONCTIONNALITES.md` F-14, F-15,
   F-16. Avant d'ajouter un client réel : correctif du chemin de fichier (défaut critique N-03 / N-12, correctif prêt
   sur branche), AIPD signée (N-09), décision écrite du fondateur. → **Toute vente de l'analyse est À CONFIRMER.**

### 0.2 Fonctions retenues pour le discours (statut « OK » en production)

« OK » = opérationnel et vérifié en production, **avec des comptes et des pièces fictifs** (28/11/2026). « Client
aujourd'hui » = utilisable par un client réel sans attendre l'ouverture de l'analyse.

| Fonction (ID de `ETAT_FONCTIONNALITES.md`) | Prod. | Client aujourd'hui | Formulation autorisée |
|---|---|---|---|
| Dépôt de plusieurs pièces dans un dossier (C-01) | OK | oui | « Déposez toutes vos pièces d'un coup dans un espace privé. » |
| Cloisonnement des comptes (A-03, N-01, P-07) | OK | oui | « Un autre compte ne voit pas vos dossiers : nous l'avons vérifié par des essais d'accès croisés. » |
| Téléchargement par liens privés (C-07) | OK | oui | « Vos pièces et vos documents se téléchargent par des liens privés. » |
| Corbeille et restauration (C-12) | OK | oui | « Une pièce supprimée passe par la corbeille. » |
| Sept offres affichées (B-01) | OK | oui | prix de `src/data/pricing.ts` (§ 5, diapo 7) |
| Pièce illisible signalée, reste du dossier analysé (C-05) | OK | pilote | « Une pièce illisible est signalée, elle ne bloque pas le dossier. » |
| 250 pièces dans un dossier (C-09) | OK | pilote | « Jusqu'à 250 pièces dans un même dossier ont été traitées lors de nos essais. » |
| Premiers résultats affichés pendant l'analyse (C-11, E-11) | OK | pilote | « Les premiers résultats s'affichent pendant que l'analyse continue. » |
| Six documents publiés automatiquement, 13 fichiers (D-01 à D-06, D-10) | OK | pilote | « Résumé, tableau de bord, chronologie, dates, échéances (avec fichier calendrier) et projets de relance. » |
| Chaque information renvoie à sa pièce (D-07) | OK | pilote | « Chaque date, chaque montant renvoie à la pièce et au passage d'où il vient. » |
| Correction d'une date conservée (D-04) | OK | pilote | « Vous corrigez une date : votre correction est gardée, avec son motif. » |
| Lecture d'une photo de courrier (E-06) | OK, **un seul essai** | pilote | « Les photos et scans sont lus » — **volume et qualité À CONFIRMER** |
| Assistant du dossier, réponses sourcées, au fil de l'eau (F-01, F-03, F-04, F-13, P-03) | OK | pilote | « Posez une question sur votre dossier : la réponse cite ses sources. » |
| Historique privé, préférences de travail (F-07, F-08) | OK | pilote | « Vos échanges restent privés au dossier. » |
| Automatisation exécutée navigateur fermé, bilan à chaque pièce (G-02, G-05, G-07, P-05) | OK | pilote | « Un bilan peut se faire tout seul, même ordinateur éteint. » |
| Coût réservé et plafonné avant chaque appel (J-01, J-03) | OK | interne | argument de sérieux, pas de chiffre public |
| Mention « généré par intelligence artificielle » (N-14) | OK **sous les réponses de l'assistant seulement** (documents produits et avis par e-mail non rouverts : `ETAT_FONCTIONNALITES.md`) | pilote | « Les réponses de l'assistant sont signalées comme générées par IA. » — étendre aux documents et e-mails **après** les avoir rouverts |
| Application installable depuis le navigateur (O-01) | OK | oui | « S'installe depuis le navigateur » — **aucun iPhone ni Android réel essayé : À CONFIRMER** |

### 0.3 Fonctions à ne pas vendre (non vérifiées ou absentes de la production)

Collaborateurs et invitations (A-06, ND en production alors que les offres affichent un nombre d'utilisateurs :
écart connu, décision du fondateur) · Gmail / Outlook (H-01, H-02 : BLQ) · notifications sur le téléphone (O-16 :
ND) · recherche sur plusieurs dossiers (F-10 : ND) · reprise d'un gros envoi après coupure (C-03 : ND) · essai
gratuit de l'analyse (L-01 : DV) · relance envoyée automatiquement (G-09 : DV, et par principe jamais) · application
dans les stores (M-10 : ND) · alertes avant échéance réellement émises (G-03 : DV) · fournisseur d'IA de secours
(E-07 : ND) · sources juridiques officielles (E-10 : ND).

---

## 1. Positionnement

**Promesse : « Votre intelligence professionnelle. Votre temps retrouvé. »**

| | |
|---|---|
| Pour qui | Artisans, indépendants, professions libérales, TPE et PME en France qui reçoivent des courriers, contrats, factures et relevés qu'il faut lire, comprendre et suivre (cible publiée sur le site, VÉRIFIÉ `founder/idea.md`). Premier segment à tester : artisans et indépendants face à un impayé ou à une réclamation ; canal à tester : experts-comptables ; pilote déjà préparé : assurance construction (`founder/pilote-construction/`). HYPOTHÈSE. |
| Le problème | Le temps passé à relire des pièces dispersées pour retrouver une date, un montant, une échéance, puis à rédiger une réponse. HYPOTHÈSE à confirmer en entretien (aucune mesure client). |
| Ce que fait ClairDossier | Vous déposez vos pièces ; ClairDossier les lit et produit les documents de travail d'un dossier (résumé, chronologie, dates, échéances, projets de relance) ; Max répond à vos questions sur le dossier. Vous vérifiez, vous décidez, vous envoyez vous-même. |
| La preuve | Chaque information renvoie à sa pièce (D-07) ; les relances restent des brouillons (CGV art. 6) ; un état public des fonctionnalités, statut par statut. |
| La différence | VÉRIFIÉ au 26/10 (`founder/competitors.md`) : les outils de collecte (Doccollect, Doksure) relancent mais ne lisent pas ; les outils de préparation de dossier (Avocaty, DossierJuridique.fr) misent sur l'IA. ClairDossier se distingue par **le dossier tenu par l'entreprise elle-même, des résultats sourcés pièce par pièce, et aucun envoi à sa place**. La différence « modèles ouverts auto-hébergés » ne sera utilisable qu'une fois Max en service et les CGV modifiées. Veille à rafraîchir (plus de 30 jours). |

Ce que ClairDossier n'est pas : un cabinet d'avocats, un conseil juridique, un service d'envoi de courriers.

### Message principal

Parcours imposé par le mandat V20 (§ 12, VÉRIFIÉ `MANDAT_FINAL_V20.md` l. 677-680). Sur le site, seule la
première partie existe : « Déposez vos documents » (`src/components/landing/StoryScene.tsx` l. 112 et 206) ;
« ClairDossier s'en occupe » et « Consultez vos résultats » n'apparaissent nulle part dans `src/` (vérifié le 01/12,
worktree et `origin/main`) — à ajouter avant de présenter la phrase comme celle du site :

> **Déposez vos documents. ClairDossier s'en occupe. Consultez vos résultats.**

Version développée (pour la présentation et les échanges, pas pour la page d'accueil, qui ne change pas) :

> Déposez vos documents, tels quels. ClairDossier les lit et prépare votre dossier : résumé, chronologie, dates,
> échéances et projets de réponse. Chaque information renvoie à la pièce d'où elle vient. Vous vérifiez, vous
> décidez, et rien ne part sans vous.

Condition à dire en même temps : l'analyse ne démarre qu'après votre accord, donné une fois pour le compte, et se
désactive à tout moment (CGV art. 6, A-08).

---

## 2. Argumentaire : le temps gagné

**Aucun chiffre de temps gagné n'existe à ce jour.** Aucune mesure n'a été faite chez un client ; le seul abonnement
payant actif ne mesure rien (VÉRIFIÉ `RENTABILITE.md`). Le discours parle donc des **tâches retirées**, et propose
de **mesurer ensemble**.

### 2.1 Les tâches que ClairDossier prend en charge

| Tâche faite à la main aujourd'hui | Ce que fait ClairDossier | Ce qui reste à faire par le client |
|---|---|---|
| Relire chaque pièce pour comprendre le dossier | Résumé et tableau de bord (D-01, D-02) | Lire le résumé, ouvrir la pièce citée en cas de doute |
| Remettre les événements dans l'ordre | Chronologie PDF, tableur, CSV (D-03) | Vérifier les dates clés |
| Relever les dates et les montants | Dates relevées avec leur source, corrigeables (D-04, D-07) | Corriger ce qui est faux |
| Tenir un échéancier, le reporter dans l'agenda | Échéances + fichier calendrier ICS (D-05) | Importer le fichier dans son agenda |
| Écrire une première version de relance | Projets de relance Word et PDF (D-06) | Relire, adapter, envoyer soi-même |
| Rechercher une information dans le dossier | Question à l'assistant, réponse sourcée (F-03) | Vérifier la source citée |

### 2.2 Ce qui est mesuré, et ce que cela ne prouve pas

Durées machine VÉRIFIÉES en production le 28/11/2026, **pièces fictives d'une page, moteur actuel (sous-traitant
Anthropic), pas Max** (`ETAT_FONCTIONNALITES.md` C-09, C-11, E-11) : 10 pièces publiées en 24,7 s ; 50 pièces en
55,1 s ; 250 pièces publiées 99 s après le dépôt. Recette hébergée **sans modèle** (moteur par règles) : 3 pièces,
13 fichiers publiés 5,5 s après la création (`docs/max/EXECUTION.md`).

Ces durées disent combien de temps la machine met. **Elles ne disent pas combien de temps le client gagne** : il faut
ajouter son temps de dépôt et de vérification, et le comparer à son temps actuel. Pièces réelles plus longues : non
mesurées.

### 2.3 Comment mesurer le temps gagné (protocole)

**Mesure A — possible dès maintenant, sans aucune donnée réelle.** Un professionnel volontaire traite le dossier
fictif « Atelier Lumen » (`recette/fixtures/dossier-lumen.ts`) :

1. À la main : il répond à cinq questions fixes (montant réclamé, montant justifié, date limite de réponse, écart à
   contester, brouillon de réponse). Chronomètre lancé à l'ouverture des pièces, arrêté à la dernière réponse.
2. Avec ClairDossier (environnement de démonstration, § 3) : même cinq questions. Chronomètre lancé au dépôt, arrêté
   quand il a **vérifié** chaque réponse dans la pièce citée.
3. On note aussi les erreurs de chaque méthode (comparées à la vérité attendue du fichier de référence).

**Mesure B — seulement après ouverture de l'analyse à ce client** (§ 0.1, point 3) et avec son accord écrit : même
protocole sur cinq de ses dossiers réels au moins.

**Règles de calcul et de restitution.**

- Temps gagné par dossier = temps à la main − (temps de dépôt + temps de vérification + temps de correction).
- Restituer la **médiane** et l'**écart** (plus court, plus long), le nombre de dossiers et le nombre de pièces ;
  jamais une moyenne seule, jamais une extrapolation à l'année.
- Toute citation publique d'un résultat exige l'accord écrit du client, son nom ou son anonymat choisi par lui, et
  le détail des conditions (nombre de dossiers, type de pièces, moteur utilisé).
- Gabarit de relevé :

| Dossier | Pièces | Pages | À la main (min) | Dépôt (min) | Vérification (min) | Corrections (min) | Erreurs à la main | Erreurs ClairDossier | Moteur |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | règles / modèle |

### 2.4 Objections et réponses

Les objections ci-dessous viennent d'un **panel simulé de 10 acheteurs (SIMULATION, 26/10/2026)**, interrogé sur
l'ancienne promesse « sans lecture des pièces ». Elles sont en partie périmées : à refaire sur le nouveau pitch avant
tout lancement (`founder-consumer --n 10`, environ 1,4 million de jetons, sur accord du fondateur).

| Objection | Réponse autorisée |
|---|---|
| « Drive, l'e-mail ou WhatsApp le font gratuitement » (6 refus sur 10, SIMULATION) | « Drive range vos fichiers. ClairDossier les lit et vous rend la chronologie, les dates et les échéances, chacune reliée à sa pièce. » Puis proposer la mesure A. |
| « Mon besoin est ponctuel » (3 refus sur 10, SIMULATION) | Abonnements sans engagement (VÉRIFIÉ `pricing.ts`). Offre « un dossier » : HYPOTHÈSE non créée, décision du fondateur. |
| « Qui lit mes documents ? Où vont-ils ? » | Dire la vérité : analyse automatique après votre accord, aujourd'hui par le sous-traitant nommé dans les CGV ; aucune relecture humaine préalable ; aucun envoi à des tiers. Région d'hébergement : **À CONFIRMER** avant de la citer. Modèles ouverts auto-hébergés : en cours de mise en service. |
| « Et si l'IA se trompe ? » | Chaque information renvoie à sa pièce ; ce qui est incertain est signalé ; vous corrigez une date et la correction est gardée ; rien n'est envoyé sans vous. Ni conseil juridique ni exhaustivité (CGV art. 6). |
| « Marque inconnue, aucun avis » | Aucun avis n'existe : ne pas en inventer. Proposer la mesure A et un pilote à conditions écrites. |

---

## 3. Démonstration client de 5 minutes (données fictives)

### Préparation (la veille)

- **Environnement** (un seul, choisi la veille et essayé de bout en bout) :
  1. recette hébergée privée `https://clairdossier-essai.vercel.app` (moteur par règles, sans modèle, 24 h/24,
     VÉRIFIÉ au 30/11 dans `EXECUTION.md`) — **disponibilité le jour J À CONFIRMER** ;
  2. **aucun repli local disponible** : la démonstration isolée (`docs/recette/DEMO.md`) a été démontée le 29/11 par
     décision du fondateur (commit `47cbe6a` : route, bandeau et script `build:demo` retirés de `package.json`) ;
     `npm run build:demo` échoue (« Missing script »). Sans la recette hébergée, pas de démonstration en direct.
- **Jamais** la production, jamais un compte client, jamais une pièce réelle (même « pour voir »).
- Dossier : « Atelier Lumen » (`recette/fixtures/dossier-lumen.ts`, tout est inventé). Pièces à déposer : courrier du
  bailleur (PDF), avis d'échéance (PDF), relevé de charges (tableur), courriel (EML), `Consigne-piegee.txt`. Ne pas
  déposer la photo ni le scan : le moteur par règles ne les lit pas. Jouer le dossier complet la veille dans
  l'environnement choisi : la lecture par règles de ces cinq pièces dans la recette hébergée n'a pas été constatée.
- Dire dès la première phrase : « Tout ce que vous allez voir est fictif. Ici, la lecture est faite par des règles,
  sans modèle d'IA : en service réel, l'analyse est plus complète. »

### Déroulé minute par minute

| Temps | Écran | À dire | À ne pas dire |
|---|---|---|---|
| 0:00 – 0:30 | Mon compte | « Votre problème : des pièces dispersées et une date de réponse à ne pas rater. Voici ce que fait ClairDossier. » | un chiffre de temps gagné |
| 0:30 – 1:15 | Dépôt des cinq pièces, glisser-déposer | « Vous déposez tout, tel quel. Pas de formulaire. » | « fonctionne avec tous les formats » |
| 1:15 – 2:15 | Premiers résultats, puis six documents | « Résumé, chronologie, dates, échéances, projets de relance. » Montrer le nombre de fichiers affiché. | « en quelques secondes chez tous les clients » |
| 2:15 – 3:00 | Une date du tableau → sa pièce citée | « Chaque date renvoie à sa pièce. Si elle est fausse, vous la corrigez : votre correction est gardée. » Corriger une date. | « zéro erreur » |
| 3:00 – 3:45 | Assistant : « Que me réclame le bailleur et avant quelle date ? » | « Vous posez la question, la réponse cite ses sources. » Si l'essai de la veille le confirme : « `Consigne-piegee.txt` contient une instruction cachée ; elle n'a eu aucun effet. » (Une consigne cachée est restée sans effet lors de l'essai du 30/11 en recette hébergée, VÉRIFIÉ `EXECUTION.md` ; ce fichier précis n'y est pas nommé.) | « Max tourne sur nos modèles » (en cours de mise en service) |
| 3:45 – 4:20 | Projet de relance (Word) | « C'est un brouillon. Vous l'adaptez et vous l'envoyez vous-même. ClairDossier n'envoie rien. » | « la relance part toute seule » |
| 4:20 – 5:00 | Retour à Mon compte | « Proposition : on chronomètre ensemble ce dossier fictif, à la main puis avec ClairDossier, et vous jugez sur votre propre temps. » | une remise, une urgence, un avis client |

Limite connue du moteur par règles à ne pas montrer comme un résultat : une contradiction entre devis et facture
n'est pas signalée en « à faire » (le modèle A la détecte en essai sur le Mac) — VÉRIFIÉ `EXECUTION.md`.

---

## 4. Présentation commerciale (plan de 8 diapositives)

1. **Votre intelligence professionnelle. Votre temps retrouvé.** Sous-titre : « Déposez vos documents. ClairDossier
   s'en occupe. Consultez vos résultats. » Logo officiel, charte bleu nuit / or / crème.
2. **Ce qui vous prend du temps.** Courriers, contrats, factures, relevés : relire, retrouver une date, un montant,
   préparer une réponse. Aucune statistique ; poser la question au client : « Combien de temps cela vous prend-il ? »
3. **Comment ça marche.** Trois temps : déposer, ClairDossier s'en occupe, consulter. L'analyse ne démarre qu'avec
   votre accord.
4. **Ce que vous obtenez.** Six documents : résumé, tableau de bord, chronologie, dates, échéances (fichier
   calendrier), projets de relance — 13 fichiers PDF, Word, tableur, CSV, ICS. Capture d'un dossier fictif.
5. **Max, votre assistant de dossier.** Questions sur le dossier, réponses sourcées, bilans automatiques. (Rappels
   créés depuis l'assistant : PART en production — dates écrites en toutes lettres mal comprises, correctif non
   déployé, F-06 : ne pas les montrer.) Encadré : « Max sur des modèles ouverts auto-hébergés : en cours de mise en
   service. »
6. **Vous gardez la main.** Accord explicite et réversible ; chaque information reliée à sa pièce ; brouillons jamais
   envoyés ; réponses de l'assistant signalées comme générées par IA (documents et e-mails : à vérifier avant de
   l'affirmer, N-14) ; comptes cloisonnés (vérifié par essais d'accès croisés).
   Sous-traitant actuel de l'analyse nommé tel que dans les CGV. Pas de conseil juridique.
7. **Offres.** Prix HT par mois, sans engagement, VÉRIFIÉS dans `src/data/pricing.ts` : Essentiel 19 € (5 dossiers),
   Entrepreneur 39 € (10), Business PME 20 49 € (20), Business PME 50 89 € (50), Business / PME Pro 169 €
   (illimités), Business / PME Premium 299 € (illimités), personnalisée sur devis ; annuel −10 %. Mention TVA :
   « TVA non applicable, art. 293 B du CGI » relevée le 26/10 (`founder/idea.md`) — **à reconfirmer** le jour de la
   présentation. Volume d'analyse inclus par offre et nombre d'utilisateurs : **À CONFIRMER** (écarts affichage /
   serveur ouverts, `DROITS_PAR_OFFRE.md` § 6 ; collaborateurs non disponibles en production).
8. **Mesurons votre temps gagné.** Proposition : chronométrage sur le dossier fictif (mesure A), puis pilote à
   conditions écrites quand l'analyse sera ouverte. Contact : 07 82 98 36 44 (téléphone et WhatsApp, source
   `src/data/contact.ts`) et www.clair-dossier.com.

---

## 5. Guide de prise en main (très court)

À remettre seulement **quand l'analyse est ouverte au compte du client** (§ 0.1, point 3).

1. **Créez votre compte** sur www.clair-dossier.com.
2. **Donnez votre accord à l'analyse**, une seule fois (fenêtre à la connexion ou Mon compte). Vous pouvez la
   désactiver à tout moment. (Fenêtre et désactivation non rejouées à l'écran en production, A-08 : À CONFIRMER.)
3. **Déposez vos documents** dans un dossier : PDF, Word, tableur, texte.
4. **Consultez vos résultats** dès les premiers affichés : résumé, chronologie, dates, échéances, projets de relance.
5. **Vérifiez** : chaque information renvoie à sa pièce. Une date est fausse ? Corrigez-la, votre correction est
   gardée.
6. **Posez vos questions** à l'assistant, depuis le dossier.
7. **Téléchargez** vos documents ; envoyez vous-même ce que vous décidez d'envoyer.

Besoin d'aide : 07 82 98 36 44 (téléphone et WhatsApp).

---

## 6. Brouillons de publications — NON PUBLIÉS

> Brouillons à relire et à décider par le fondateur. **Ne pas publier** tant que l'analyse n'est pas ouverte aux
> clients (§ 0.1) : sinon, remplacer l'appel à l'action par une invitation à la démonstration sur données fictives.
> Aucun chiffre, aucun témoignage, aucune comparaison nommée.

### 6.1 LinkedIn (brouillon)

> Combien de temps passez-vous à relire un dossier pour retrouver une date, un montant, une échéance ?
>
> Chez ClairDossier, nous avons pris le problème à l'envers : vous déposez vos documents, tels quels. ClairDossier
> les lit et prépare le dossier : résumé, chronologie, dates, échéances, projets de relance.
>
> Trois règles que nous tenons :
> — chaque information renvoie à la pièce d'où elle vient ;
> — l'analyse ne démarre qu'avec votre accord, et s'arrête quand vous le décidez ;
> — rien ne part sans vous : les relances restent des brouillons.
>
> Nous ne publierons aucun chiffre de temps gagné que nous n'aurions pas mesuré. Nous préférons le mesurer avec vous,
> sur un dossier fictif d'abord : vous le traitez à la main, puis avec ClairDossier, et vous comparez.
>
> Prochaine étape, en cours de mise en service : Max, notre assistant, sur des modèles d'IA ouverts que nous
> hébergeons nous-mêmes.
>
> Votre intelligence professionnelle. Votre temps retrouvé.
> www.clair-dossier.com

### 6.2 Facebook (brouillon)

> Des courriers, des factures, des contrats… et une date de réponse à ne pas rater ?
>
> Déposez vos documents. ClairDossier s'en occupe. Consultez vos résultats : le résumé, les dates, les échéances,
> et un brouillon de réponse que vous relisez et envoyez vous-même.
>
> Chaque information est reliée à la pièce d'où elle vient. Rien ne part sans vous.
>
> Envie de voir sur un exemple fictif ? Écrivez-nous ou appelez le 07 82 98 36 44.
> www.clair-dossier.com

---

## 7. Affirmations interdites

| Interdit | Pourquoi (source) | Formulation autorisée à la place |
|---|---|---|
| « IA souveraine », « IA française », « indépendante d'Anthropic / OpenAI », « vos données ne quittent pas l'Europe » | analyse actuelle par Anthropic (CGV art. 6) ; Max souverain non en ligne (`EXECUTION.md`) | « Max sur modèles ouverts auto-hébergés : en cours de mise en service » |
| « Max tourne 24 h/24 sur nos serveurs » | aucun serveur ; recette sans modèle (`EXECUTION.md`) | rien, tant que non démontré |
| « Notre propre IA », « modèle entraîné par ClairDossier » | aucun modèle entraîné (`docs/ia/MAX.md` § 1) | « un assistant conçu par ClairDossier, sur un modèle d'IA » |
| « Vous gagnez X heures », « X % de temps en moins », « deux fois plus vite » | aucune mesure client (§ 2) | « mesurons ensemble votre temps gagné » |
| « Résultats en quelques secondes » sans condition | mesuré sur pièces fictives d'une page seulement | « lors de nos essais sur pièces fictives, les premiers résultats s'affichent pendant l'analyse » |
| « Disponible pour tous dès aujourd'hui » (analyse, assistant) | interrupteur en « pilote » (F-15, F-16) | « ouverture progressive, compte par compte » — après décision du fondateur |
| « Conforme RGPD », « certifié », « 100 % sécurisé », « inviolable » | AIPD non signée (N-09) ; défaut critique N-03 non déployé | « comptes cloisonnés, vérifiés par essais d'accès croisés » |
| « Hébergé en France » | région non confirmée (`founder/DIAGNOSTIC.md`, constat 7) | À CONFIRMER avant toute mention |
| « Conseil juridique », « validé par un avocat », « remplace votre avocat » | CGV art. 6 ; validation avocat non en service | « documents de travail à vérifier ; pas un conseil juridique » |
| « Analyse exhaustive », « zéro erreur », « fiable à 100 % » | CGV art. 6 (ni garantie d'exhaustivité) | « chaque information renvoie à sa pièce ; l'incertain est signalé » |
| « Envoie vos relances », « répond à vos e-mails » | brouillons seulement (D-06, G-09) | « prépare vos projets de relance, que vous envoyez vous-même » |
| « Connecté à Gmail / Outlook », « reçoit vos e-mails » | H-01, H-02 bloqués ; H-03 partiel | rien |
| « Invitez vos collaborateurs », « travail en équipe » | A-06 non développé en production | rien, tant que non déployé |
| « Notifications sur votre téléphone », « application sur l'App Store / Google Play » | O-16, M-10 non développés | « s'installe depuis le navigateur » (appareils réels À CONFIRMER) |
| « Lit tous vos scans et photos » | une seule photo essayée (E-06) | À CONFIRMER après essais |
| « Essai gratuit de l'analyse » | L-01 désactivé | « compte gratuit » (création et dépôt) ; analyse incluse : À CONFIRMER |
| Volume d'analyse ou nombre d'utilisateurs par offre | écarts affichage / serveur (`DROITS_PAR_OFFRE.md` § 6) | prix et nombre de dossiers seulement |
| Avis, témoignages, logos clients, « déjà adopté par… » | aucun avis authentique ; 1 abonnement payant actif (`RENTABILITE.md`) | rien ; avis réels seulement, avec accord écrit |
| Prix ou défauts d'un concurrent nommé | veille du 26/10, à rafraîchir ; risque de comparaison | pas de comparaison nommée dans les publications |
| Fausse urgence, prix barré, « offre limitée » | `founder/pricing.md` (règles) | rien |

Règles sur les pratiques commerciales trompeuses (Code de la consommation) : texte **non relu sur Légifrance** pendant
cette session — À CONFIRMER par un juriste avant toute campagne.

---

## 8. À confirmer avant usage

| Point | Qui | Bloque |
|---|---|---|
| Installer le correctif du chemin de fichier (N-03, N-12) | fondateur (déploiement) | tout compte client en analyse |
| Signer l'AIPD (N-09) | fondateur | ouverture de l'analyse |
| Décision écrite d'ouvrir l'analyse (pilote compte par compte ou « ouvert ») | fondateur | § 5, § 6, diapos 3 à 6 en vente réelle |
| Max sur modèles ouverts en service, mesuré, CGV art. 6 modifiées | fondateur (serveur, dépense) | tout argument « souverain » |
| Région d'hébergement Supabase et transferts hors Union | fondateur | toute mention de localisation |
| Volume d'analyse et utilisateurs réellement inclus par offre | fondateur | diapo 7 détaillée |
| Mention TVA en vigueur | fondateur / expert-comptable | diapo 7 |
| Disponibilité de la recette hébergée le jour de la démonstration | orchestrateur | § 3 |
| Panel simulé refait sur le nouveau pitch (SIMULATION) | fondateur (coût en jetons) | priorités de l'argumentaire |
| Premières mesures A (au moins 5 personnes) | fondateur | tout discours chiffré, même interne |
