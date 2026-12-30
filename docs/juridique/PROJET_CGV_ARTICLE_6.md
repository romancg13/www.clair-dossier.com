# CGV, article 6 : PROJET de nouvelle rédaction

**Statut au 30/12/2026 : projet, non publié, non validé.** L'article 6 en ligne n'a pas changé. Sa modification est un
changement de contrat : elle attend votre décision et la relecture d'un avocat. Ce document n'est pas un avis juridique.

## 1. Pourquoi réviser

| Ce que dit l'article 6 publié (texte `470cf20`, 28/11/2026) | Situation depuis l'arrêt des envois |
|---|---|
| ClairDossier lit et analyse les pièces après une acceptation expresse | Aucune nouvelle analyse dans l'offre hébergée ; plus aucune acceptation demandée |
| Le Client peut désactiver l'analyse dans « Mon compte » | Plus rien à désactiver dans l'offre hébergée |
| L'analyse est réalisée par le sous-traitant Anthropic | Aucune transmission à Anthropic ni à une autre intelligence artificielle externe |
| Volume d'analyse inclus dans l'offre souscrite | Volume sans objet dans l'offre hébergée |
| Rien sur l'installation chez le client | Distribution installable, mise en service au cas par cas |

En attendant, une information datée du 30/12/2026 précède l'article 6 en ligne. Elle décrit les faits et dit qu'elle ne
modifie pas le contrat.

## 2. Rédaction proposée

> **Article 6 — Traitement des dossiers**
>
> **6.1 Organisation des dossiers.** Le Service organise les dossiers à partir des informations et des pièces
> renseignées par le Client.
>
> **6.2 Offre hébergée.** Dans l'offre hébergée par ClairDossier, aucune pièce ni aucun contenu de dossier n'est
> transmis à un service d'intelligence artificielle externe. Le Service ne procède à aucune lecture ni analyse
> automatique des pièces par intelligence artificielle. Les documents de travail produits avant le [DATE D'EFFET]
> restent accessibles au Client jusqu'à la suppression du dossier.
>
> **6.3 Installation sur les serveurs du Client.** ClairDossier peut proposer, par contrat séparé, une installation sur
> des serveurs choisis et administrés par le Client. L'analyse automatique des pièces y est exécutée par un moteur
> local, sur ces serveurs, sans envoi de contenu à ClairDossier ni à un tiers. Le contrat séparé fixe le périmètre, le
> matériel requis, la mise en service, les mises à jour et l'assistance. Si le moteur local n'est pas disponible, le
> Service l'indique et ne recourt à aucun service de remplacement.
>
> **6.4 Documents de travail.** Les documents produits par un système d'intelligence artificielle sont signalés comme
> tels. Ils ne font l'objet d'aucune relecture humaine préalable par ClairDossier. Ils mentionnent les pièces sur
> lesquelles ils reposent et signalent les informations incertaines ou manquantes. Le Client doit les vérifier avant
> tout usage. Ils ne constituent ni un conseil juridique, ni un acte juridique, ni une garantie d'exhaustivité. Les
> projets de relances restent des brouillons.
>
> **6.5 Assistance.** [VARIANTE A, à retenir une fois les migrations `20261230100000` à `20261230130000` appliquées]
> Dans l'application, ClairDossier ne consulte le contenu d'un dossier qu'avec l'autorisation préalable du Client,
> donnée à une personne nommée, pour un motif, des dossiers et une durée déterminés. Le Client peut la retirer à tout
> moment. Ces consultations sont enregistrées dans son journal. Dans l'offre hébergée, ClairDossier administre
> l'infrastructure : une intervention technique exceptionnelle peut donner accès à des données hors de l'application.
> [ENGAGEMENT NOUVEAU, À VALIDER] Elle est limitée à [CAS À DÉFINIR], tenue à la confidentialité et portée à la
> connaissance du Client sous [DÉLAI À FIXER].
> [VARIANTE B, situation avant ces migrations ou après un retour arrière] Les personnes habilitées par ClairDossier peuvent accéder aux
> dossiers lorsque l'assistance ou la sécurité du Service l'exige. Elles sont tenues à la confidentialité.
>
> **6.6 Transmission.** La validation d'un dossier l'enregistre dans le compte du Client : le Service n'envoie pas le
> dossier à des tiers, ni par e-mail ni par WhatsApp. Toute transmission à un tiers est effectuée par le Client
> lui-même, à son initiative. ClairDossier ne saurait être tenue responsable de l'usage fait des dossiers une fois
> transmis par le Client à un tiers.

Le 6.6 reprend le troisième paragraphe actuel sans changement.

L'engagement nouveau de la variante A n'est appliqué par aucune procédure aujourd'hui. Ne pas le publier avant d'avoir
écrit ces règles et mis en place la trace correspondante.

## 3. Vos arbitrages

| N° | Question | Pourquoi elle compte |
|---|---|---|
| 1 | Des clients payants avaient-ils l'analyse activée ? Que leur propose-t-on : information seule, geste commercial, résiliation sans frais ? | Une fonction citée au contrat disparaît de l'offre hébergée. Au 28/11/2026, seuls des comptes d'essai étaient ouverts ; la suite est à vérifier |
| 2 | Prix inchangés dans l'offre hébergée ? | Décision commerciale ; fichiers de tarifs gelés |
| 3 | « Un abonnement correspond à un compte utilisateur » : les équipes sont-elles une option, une formule ou réservées à l'installation sur site ? | Les textes de tarifs annoncent 1 utilisateur ; après les migrations, les équipes fonctionnent aussi dans l'offre hébergée |
| 4 | Date d'effet et délai de prévenance | À fixer avec l'avocat |
| 5 | Variante A ou B du 6.5 | La A est fausse tant que les migrations ne sont pas appliquées ; ensuite, la B ne décrit plus l'application. Dans les deux cas, l'accès par l'infrastructure doit être dit |
| 6 | Contrat séparé pour l'installation : prix, garantie, assistance, responsabilité, licence | Aucun modèle n'existe à ce jour |

## 4. Mise en œuvre proposée, après validation

1. Faire relire la rédaction et les arbitrages par un avocat.
2. Archiver le texte remplacé dans `docs/juridique/versions/`.
3. Prévenir les clients, texte ancien et nouveau à l'appui. Aucun e-mail n'a été envoyé ni préparé à ce stade.
4. Enregistrer à l'inscription la **version** des CGV acceptées. Aujourd'hui, seule la case cochée est vérifiée.
5. Remplacer l'article 6 dans `src/data/legal.ts`, retirer l'information datée, mettre à jour l'empreinte dans
   `tests/coupure-ia-textes.test.ts`, puis lancer `npm run gen:md`.

## 5. Sources

| Texte | Ce qui en est retenu | État de la vérification le 30/12/2026 |
|---|---|---|
| [Code civil, art. 1193](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041314) | Un contrat se modifie par accord des parties ou pour les causes que la loi autorise | Extrait vu dans un moteur de recherche ; page Légifrance non ouverte (accès refusé) : **À CONFIRMER** |
| Code de la consommation, règles sur la modification d'un service numérique (articles L. 224-25-25 et suivants) | Pourraient s'appliquer aux clients consommateurs et, selon le texte, à certains professionnels | Non ouvert : **À CONFIRMER** par l'avocat, y compris les numéros d'articles |
| RGPD, art. 28 | Contrat de sous-traitance obligatoire avec le client professionnel | Lu sur [cnil.fr, chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4) ; voir `ANALYSE_RGPD.md` |
