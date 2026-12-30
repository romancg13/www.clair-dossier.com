# Dossier juridique à valider — avant toute activation commerciale de l'IA

> **Note du 30/12/2026 — historique et remplacé.** Tout ce qui concerne ici une IA externe (clé `ANTHROPIC_API_KEY`, `npm run ia:commission`, faux serveur `faux-anthropic`, activation du moteur hébergé) n'est plus à suivre : l'analyse se fait avec un moteur local, sur les serveurs du client (`deploy/sur-site/README.md`). Envois coupés en production le 30/12/2026 à 04:49.

Tous ces textes sont des **projets non publiés**. Aucun n'est en ligne ; le site affiche toujours les CGV actuelles
(art. 6 : aucune lecture automatique), ce qui reste exact tant que l'IA n'est pas activée en production.
Ils doivent être relus par un avocat, puis publiés **dans la même mise en ligne** que l'activation.

| Document | Fichier | État |
|---|---|---|
| CGV art. 6 « Traitement des dossiers » (texte de remplacement) | `docs/ia/TEXTES_A_APPROUVER.md` § 1 | projet |
| Autres articles des CGV, politique de confidentialité, page Sécurité (17 passages) | `docs/recette/MOTEUR_ET_CONFORMITE.md` B.5 | projet |
| Analyse d'impact (AIPD) | `docs/ia/AIPD.md` | projet, conclusion à signer |
| Contrat de sous-traitance (DPA, RGPD art. 28) | `docs/ia/DPA_PROJET.md` | projet du 26/11/2026 |
| Règlement IA, loi de 1971, secret professionnel | `docs/recette/MOTEUR_ET_CONFORMITE.md` B.3–B.4 | analyse, avis d'avocat requis |

## Ce qui ne demande PAS de nouveau texte

La mise en production du site enrichi **sans IA** (pages originales, application installable, supervision,
automatisations par règles, isolation corrigée) reste couverte par les textes actuels — à l'exception des
**automatisations** (étape 11 du dossier de Gérard), qui envoient des alertes et bilans internes : une phrase
d'information est recommandée dans les CGV ou l'espace client (proposition : « Vous pouvez programmer des
rappels et bilans automatiques ; ils sont établis à partir des échéances de vos dossiers, sans lecture des
pièces, et peuvent être suspendus à tout moment depuis Mon compte. ») — À VALIDER.

## Décisions qui vous appartiennent

1. Valider ou faire relire les cinq documents ci-dessus.
2. Fournir les faits marqués « À CONFIRMER » (mentions légales, région d'hébergement, contrat du fournisseur d'IA).
3. Date de publication, coordonnée avec l'activation.
