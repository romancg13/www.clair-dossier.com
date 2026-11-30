# Connecteurs — état réel

> Registre unique : `src/lib/connecteurs.ts` (testé : `tests/connecteurs.test.ts`). Affichage : « Connecteurs et
> échanges », replié en bas de Mon compte, au second niveau (`src/components/account/Connecteurs.tsx`).
> Aucun nouveau flux OAuth, aucun jeton.

## Règle

L'état est **calculé à partir de ce qui existe** : code présent, configuration du build, preuves d'échange réel lues
sous RLS. « Connecté » exige une preuve (un e-mail réellement reçu) ; une valeur inconnue (table absente, lecture
refusée) n'est jamais comptée comme une preuve. Un code présent sans application ou domaine officiel reste
« À configurer ».

| État | Sens |
|---|---|
| Connecté | Échange réel constaté |
| Disponible | Utilisable maintenant, aucun échange encore |
| À configurer | Code présent ; configuration officielle manquante |
| Par fichiers | Pas de connexion directe ; import / export de fichiers en service |
| Sur étude | Sur devis, rien de développé |

## Registre (30/11/2026)

| Connecteur | État calculé | Source de l'état | A — API officielle | B — ouvert audité | C — fichiers, transfert, brouillons |
|---|---|---|---|---|---|
| Réception des pièces par e-mail | À configurer / Disponible / Connecté | `VITE_INBOUND_EMAIL_DOMAIN`, table `inbound_emails` | Resend Inbound signé (code `email-inbound`) | non retenu | dépôt manuel |
| Gmail / Google Workspace | À configurer / Disponible / Connecté | `VITE_MAIL_CONNECT`, `mail_connections.status = connected` | OAuth lecture seule (code `mail-oauth`, `mail-sync`), **non vérifié de bout en bout**, application officielle à créer | non retenu | transfert à l'adresse de dépôt |
| Outlook / Microsoft 365 | idem | idem | idem (Graph) | non retenu | idem |
| Google Drive, OneDrive, Dropbox, SharePoint | Par fichiers | aucun code | non développée | non retenu | export / import de fichiers |
| Google Agenda, Outlook, Apple Calendrier | Par fichiers | aucun code | non développée | non retenu | ICS (échéances, calendriers du Studio) |
| Google Docs / Sheets, Word / Excel | Par fichiers | aucun code | non développée | non retenu | DOCX, XLSX, CSV |
| Canva | Sur étude | catalogue des options | sur devis | non retenu | export PDF / image |
| LinkedIn, Facebook, Instagram | Sur étude | catalogue des options | sur devis | non retenu | brouillons copiés par le client ; aucune publication par ClairDossier |
| CRM, comptabilité | Sur étude | catalogue des options | sur devis | non retenu | export CSV / Excel |
| Webhooks, API | Sur étude | catalogue des options | sur devis | non retenu | export de fichiers |

## Limites honnêtes

- Le site ne voit pas les secrets serveur : « Disponible » pour Gmail / Outlook signifie que le build a ouvert la
  connexion (`VITE_MAIL_CONNECT=1`, à ne poser qu'une fois les applications OAuth officielles créées et vérifiées).
- Aucun connecteur B (ouvert audité) n'est retenu : à étudier au cas par cas (licence, audit, hébergement).
- Les formats exportés ne se synchronisent pas : un fichier réimporté remplace l'ancien.
