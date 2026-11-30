# Conformité du moteur souverain de Max

Établi le 30/11/2026. **Ce document n'est pas un avis juridique** et ne conclut à aucune conformité acquise.
L'AIPD (`docs/ia/AIPD.md`) **reste à signer** ; ce document en est une annexe de travail pour le changement de
moteur.

Statuts : **LU 30/11** = source officielle lue pendant cette session · **SOURCE (date)** = lue lors d'une session
antérieure et consignée dans `docs/ia/AIPD.md`, **non relue** le 30/11 · **À CONFIRMER** = non vérifié sur une
source officielle pendant cette session.

Tentatives de lecture du 30/11 : EUR-Lex (règlement 2024/1689 et RGPD) — page non lisible par l'outil (contenu
généré par script) ; Légifrance — refus d'accès (HTTP 403). Le calendrier du règlement sur l'IA a été lu sur
la page officielle de la Commission européenne. Tout le reste est donc **À CONFIRMER** au sens du mandat.

## 1. Ce que l'auto-hébergement change et ne change pas

| Change | Ne change pas |
|---|---|
| Plus de sous-traitant d'IA aux États-Unis (Anthropic) pour le raisonnement : la question du transfert hors Union pour ce flux disparaît **si** aucun autre maillon n'est hors Union | ClairDossier reste **responsable de traitement** (ou sous-traitant de ses clients professionnels, à qualifier) |
| Les données ne servent à entraîner aucun modèle tiers (déjà garanti par contrat, désormais garanti par construction) | Les obligations de sécurité, de minimisation, de conservation, d'information et d'AIPD restent entières |
| Nouveau maillon : **le Mac du fondateur** (poste personnel) et **Cloudflare** (tunnel) | L'exactitude des réponses reste un risque (modèles plus petits : risque accru, voir `SECURITE.md` LLM09) |
| Mesures techniques à décrire à nouveau (art. 32) : chiffrement du disque, compte dédié, passerelle à jeton | La frontière information / consultation juridique (loi de 1971) ne dépend pas du modèle |

Dictée du champ de Max (`src/lib/studio-dictee.ts`) : proposée **uniquement** si le navigateur confirme la reconnaissance vocale sur l'appareil (`processLocally`) ; sinon le bouton est masqué — aucun audio n'est envoyé à l'éditeur du navigateur.

## 2. RGPD (règlement (UE) 2016/679) — articles visés (contenu **À CONFIRMER** sur EUR-Lex)

| Article | Objet | Application au moteur souverain |
|---|---|---|
| 5 | Principes (licéité, limitation des finalités, minimisation, exactitude, limitation de conservation, intégrité et confidentialité, responsabilité) | contexte envoyé au modèle limité aux pièces du dossier concerné ; aucune conservation sur le Mac au-delà de la requête (cache KV en mémoire seulement, aucun journal de contenu) — À FAIRE et à prouver |
| 6 | Bases légales | exécution du contrat pour l'analyse demandée par le client ; à confirmer dans le registre (`docs/ia/REGISTRE_TRAITEMENTS.md`) |
| 9 | Catégories particulières (santé, opinions, etc.) | des pièces peuvent en contenir (arrêts maladie, litiges) : condition de l'art. 9 § 2 à déterminer — **ouvert** dans l'AIPD |
| 10 | Données relatives aux condamnations et infractions | dossiers d'avocats : risque réel ; position à arrêter avant ouverture aux cabinets |
| 25 | Protection des données dès la conception et par défaut | moteur désactivé par défaut, mode pilote par compte, minimisation du contexte, aucune donnée réelle en recette |
| 28 | Sous-traitants | **Cloudflare** devient sous-traitant technique pour le transit (§ 3) ; un hébergeur GPU (plan B d'infrastructure) le deviendrait aussi ; le fondateur exploitant le Mac agit pour le compte de ClairDossier : à documenter |
| 32 | Sécurité du traitement | `SECURITE.md` (passerelle à jeton, 127.0.0.1, chiffrement du disque, empreintes, interrupteur) |
| 33-34 | Notification de violation (autorité ; personnes concernées) | perte ou vol du Mac, fuite de l'adresse du tunnel avec accès réussi : procédure à écrire |
| 35-36 | AIPD ; consultation préalable | l'AIPD doit être **mise à jour** pour le changement de moteur, puis signée ; consultation préalable si le risque résiduel reste élevé |
| 44-49 | Transferts hors Union | flux de raisonnement : plus de transfert vers Anthropic ; **Cloudflare** : réseau mondial, entité et lieu de terminaison TLS à vérifier (§ 3) ; Supabase et Vercel : inchangés (`docs/ia/SOUS_TRAITANTS.md`) |

## 3. Le tunnel Cloudflare : sous-traitant technique à signaler, puis à remplacer

- Le tunnel `cloudflared` chiffre le trajet Mac ↔ Cloudflare, et le navigateur ou la fonction Edge parle en
  HTTPS à Cloudflare. **La terminaison TLS a lieu chez Cloudflare** : le contenu des requêtes (instructions,
  extraits de pièces, réponses) y est **en clair** pendant le transit.
- Cloudflare est donc un **sous-traitant technique** au sens de l'art. 28 pour ce flux, même sans stockage.
- Un quick tunnel s'ouvre **sans compte** : l'existence d'un accord de traitement applicable dans ce cas,
  l'entité contractante et les lieux de traitement sont **À CONFIRMER**. Les quick tunnels sont réservés aux
  essais (documentation Cloudflare, LU 30/11).
- **Règle** : quick tunnel acceptable **uniquement avec des données 100 % synthétiques** (recette). Avant toute
  donnée réelle : tunnel nommé sous un compte avec accord de traitement signé et région maîtrisée, ou lien
  chiffré de bout en bout sans terminaison chez un tiers (par exemple WireGuard ou TLS mutuel jusqu'au Mac ou
  au serveur GPU), ou hébergement dans l'Union. À inscrire dans `docs/ia/SOUS_TRAITANTS.md` le jour où le
  tunnel sert hors recette (non modifié ici : fichier hors mission).

## 4. Règlement (UE) 2024/1689 sur l'intelligence artificielle

**Calendrier — LU 30/11** sur https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai :
entrée en vigueur le 1er août 2024 ; interdictions et maîtrise de l'IA le 2 février 2025 ; gouvernance et
modèles d'IA à usage général le 2 août 2025 ; application générale le 2 août 2026 (avec exceptions) ;
obligations de transparence en août 2026 ; règlement « omnibus » entré en vigueur le 27 juillet 2026 : haut
risque de l'annexe III reporté au **2 décembre 2027**, annexe I au **2 août 2028**. Numéro exact du règlement
modificatif, version consolidée et article 113 : **À CONFIRMER** sur EUR-Lex.

**Qualification probable (À CONFIRMER par un juriste)** :

- ClairDossier **ne fournit pas de modèle d'IA à usage général** : il intègre des modèles publiés par Mistral AI
  et Qwen sous Apache 2.0. Les obligations de fournisseur de modèle d'IA à usage général pèsent sur leurs
  éditeurs ; l'exemption éventuelle des modèles publiés sous licence libre et ses limites sont À CONFIRMER.
- ClairDossier met en service **sous son nom** un système (Max) construit sur ces modèles et le met à la
  disposition de ses clients : qualification probable de **fournisseur du système d'IA** (et de **déployeur**
  pour son propre usage). Les définitions de l'article 3 (points 3 et 4) n'ont pas été relues le 30/11.
- Les clients qui utilisent Max dans leur activité professionnelle sont probablement **déployeurs**.

**Transparence (article 50, contenu non relu le 30/11 — résumé de l'AIPD, SOURCE 28/11)** : le fournisseur conçoit
un système qui interagit avec des personnes pour qu'elles sachent qu'elles parlent à une IA ; marquage des
contenus de synthèse dans un format lisible par machine ; obligations propres aux déployeurs pour certains
contenus publiés. Mesures retenues : nom « Max » accompagné de « ClairDossier Intelligence » et d'une mention
d'IA ; « généré par intelligence artificielle » sur chaque document ; métadonnée machine sur les rendus
(À FAIRE et à vérifier). Une nouvelle mention doit dire que le raisonnement est fait par des modèles ouverts
auto-hébergés **sans laisser croire que ClairDossier a entraîné un modèle**.

**Usages potentiellement à haut risque à exclure** (liste de l'annexe III **À CONFIRMER**) : aide à la décision
d'une autorité judiciaire ou d'un mode alternatif de règlement des litiges ; évaluation de solvabilité de
personnes physiques ; décisions de recrutement, d'évaluation ou de licenciement de salariés ; accès à des
prestations publiques ; toute notation de personnes. Max reste un outil de préparation documentaire pour son
client, sans décision automatisée sur une personne.

## 5. Loi n° 71-1130 du 31 décembre 1971 — titre II, articles 54 à 66-6

Lecture Légifrance le 30/11 : **refusée (HTTP 403)**. Ce qui suit reprend l'AIPD (SOURCE 28/11) et reste
**À CONFIRMER** pour la présente version :

- **Art. 54** : nul ne peut, à titre habituel et rémunéré, donner des consultations juridiques ou rédiger des
  actes sous seing privé pour autrui sans remplir les conditions prévues par la loi.
- **Art. 66-2** : sanctions pénales en cas de méconnaissance de ces règles.
- **Art. 66-5** : secret professionnel de l'avocat sur toutes les pièces du dossier, en conseil comme en
  défense.
- Articles 55 à 66-1, 66-3, 66-4, 66-6 (professions autorisées, conditions, publicité) : non relus,
  **À CONFIRMER**.

**Frontière information / consultation pour Max** (analyse de travail, À CONFIRMER par un avocat) :

| Autorisé (information, documentation) | Hors champ (consultation, rédaction d'acte) |
|---|---|
| résumer les pièces déposées, avec citations | dire au client ce qu'il doit faire dans **sa** situation juridique (avis personnalisé) |
| chronologie, échéances lues dans les pièces, calculs arithmétiques sourcés | apprécier ses chances, qualifier juridiquement les faits, choisir une stratégie |
| explication générale d'une règle publique avec renvoi à la source officielle | rédiger un acte sous seing privé (contrat, transaction, mise en demeure valant acte) pour autrui |
| brouillon de courrier **non envoyé**, à valider et à adapter par l'utilisateur | envoyer, signer, valider à la place de l'utilisateur |

Le changement de modèle ne déplace pas la frontière, mais un modèle plus petit peut la franchir plus souvent
(formulations prescriptives). Mesures : instructions versionnées, mention « ne constitue pas un conseil
juridique », orientation vers un professionnel, cas d'évaluation dédiés dans le banc d'essai.

## 6. Secret professionnel des clients avocats

L'auto-hébergement **réduit** le nombre de tiers ayant accès aux pièces (plus d'Anthropic), mais Cloudflare
(quick tunnel) et le poste personnel du fondateur deviennent des maillons. Le respect du secret reste une
obligation personnelle de l'avocat ; l'acceptation des CGV par un cabinet ne lève pas le secret. Aucune ouverture
aux cabinets avant avis d'un avocat et remplacement du quick tunnel (§ 3).

## 7. Licences des modèles (Apache 2.0)

Licences **LU 30/11** sur Hugging Face pour les trois modèles retenus (`MODELES.md`). Obligations : joindre la
licence et les avis en cas de redistribution ; ClairDossier ne redistribue pas les poids. Conserver licence et
carte de modèle avec les poids ; citer éditeur et licence dans la documentation de transparence. Texte de la
licence Apache 2.0 non relu le 30/11 : **À CONFIRMER**.

## 8. Restes à lever avant toute donnée réelle

1. Relire sur EUR-Lex : RGPD art. 5, 6, 9, 10, 25, 28, 32-36, 44-49 ; règlement 2024/1689 art. 3, 50, 113,
   annexe III et règlement modificatif.
2. Relire sur Légifrance : loi n° 71-1130, art. 54 à 66-6.
3. Statut contractuel de Cloudflare pour un quick tunnel ; choix du remplaçant.
4. Mise à jour de l'AIPD, du registre et de la liste des sous-traitants ; **signature de l'AIPD**.
5. Avis d'un avocat sur la frontière information / consultation et sur le secret professionnel.
