# Plan de mise en production — branche V20 — préparé, NON exécuté

**Établi le 29/11/2026 sur le commit `0f7b18a` (plus la migration `20261201170000`, lue dans l'arbre de travail
principal, pas encore dans ce commit). Rien de ce document n'a été lancé : la production est gelée.**

**La mise en production n'a lieu qu'après validation de la démonstration par le fondateur, par écrit.** Avant
cette validation, une seule chose peut être préparée : la lecture de ce plan par le fondateur et par Gérard.

Statuts : **CODE** = lu dans le dépôt · **À VÉRIFIER** = à contrôler sur la production le jour venu ·
**DÉCISION** = appartient au fondateur (`docs/ia/CONFORMITE_ECARTS.md`, D9 à D15).

## 1. Qui fait quoi

| Qui | Rôle |
|---|---|
| **Fondateur** | Valide la démonstration ; signe ou non l'analyse d'impact ; prend les décisions D9 à D15 ; règle les paiements ; crée la clé Resend ; donne l'accord écrit de fusion sur `main` ; pose les variables de build |
| **Gérard** | **Garde la gestion de Supabase.** Toute opération sur la base lui est soumise et c'est lui qui l'exécute : sauvegardes, requêtes de contrôle, migrations, retours arrière, déploiement des fonctions, secrets. Il ne reçoit que ce document, les fichiers cités et `DOSSIER_GERARD.md` (commandes de sauvegarde) |
| **Claude** | Prépare, vérifie en local, rédige les comptes rendus. **N'exécute rien en production** : ni base, ni fonction, ni fusion, ni paiement |

Règles fixes : une migration à la fois ; un contrôle après chacune ; au premier contrôle en échec on s'arrête
et on applique le retour arrière de **cette** migration seulement ; aucun fichier de paiement n'est touché
(`tests/paiements-geles.test.ts`) ; `stripe-webhook` n'est pas redéployé.

## 2. Point de sécurité PRIORITAIRE — à traiter dès la validation

**Le défaut.** En production, le chemin du fichier d'une pièce n'est contrôlé que sur son début. Le moteur
d'analyse télécharge ce chemin avec la clé de service : un chemin fabriqué exprès pourrait lui faire lire un
fichier hors de l'espace du titulaire. Le défaut existe **déjà** en production ; il ne vient pas de la branche.

**Pourquoi il n'y a pas d'exposition aujourd'hui.** Le moteur ne lit que les pièces des comptes autorisés par
l'interrupteur. Il est sur « pilote » : administrateurs et deux comptes de test fictifs. Aucun client ne peut
donc déclencher une lecture. **Tant que le correctif n'est pas installé, l'interrupteur ne quitte pas
« pilote » et aucun compte client n'est ajouté à la liste pilote.**

**Le correctif (CODE).** Deux gardes : la base refuse tout chemin qui n'a pas une forme stricte
(`storage_path_valid`, migration `20261201120000`) ; le moteur refuse de suivre un tel chemin
(`storagePathSafe`, fonction `ai-worker`).

**Ordre, le jour de la validation :**

1. **Contrôle avant, en lecture seule** (Gérard, éditeur SQL) :

   ```sql
   select id, user_id, file_path from public.dossier_documents where file_path ~ '(^|/)\.\.?(/|$)|[?#%\\]'
   ```

   Attendu : **0 ligne**.
2. **Si une ligne sort : ne rien supprimer, ne rien corriger.** Garder la ligne telle quelle (c'est une preuve),
   prévenir le fondateur aussitôt, puis regarder si le moteur l'a lue :

   ```sql
   select e.document_id, e.status, e.created_at
     from public.ai_extractions e
    where e.document_id in ( /* identifiants sortis à l'étape 1 */ );
   ```

   Une tentative sans lecture est une vulnérabilité ; une lecture aboutie peut être une violation de données :
   grille de `SECURITE_ISOLATION.md`, puis RGPD art. 33 et 34 (notification à l'autorité « si possible,
   72 heures au plus tard » après en avoir pris connaissance ; information des personnes si le risque est
   élevé — [CNIL, RGPD chapitre IV](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4),
   relu le 29/11/2026).
3. **Contrôle complémentaire** (lecture seule) : pièces dont le chemin n'a pas la forme stricte. Le nouveau
   moteur les marquerait « non prises en charge » au lieu de les lire.

   ```sql
   select count(*) from public.dossier_documents
    where kind = 'piece' and file_path !~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+$';
   ```

   Attendu : 0. Le site, la réception par e-mail et l'application produisent tous cette forme (CODE :
   `sanitizeFileName`, `sanitizeInboundName`, inchangés depuis la production). Un nombre non nul se discute
   avant d'aller plus loin.
4. **Sauvegarde complète** (§ 4, étape 0).
5. **Déployer `ai-worker`** (§ 5). Le moteur cesse aussitôt de suivre un chemin non conforme. Il fonctionne
   sans les nouvelles migrations (CODE : objets absents tolérés) — à rejouer en local avant (§ 3, point 8).
6. **Installer `20261201120000`** (§ 4, étape 1). La base refuse alors tout nouveau chemin non conforme.
7. **Rejouer la requête de l'étape 1** : toujours 0 ligne.

Cette migration apporte aussi les collaborateurs. Pour installer le correctif **sans ouvrir une fonction qui
attend encore l'analyse d'impact et la décision D9**, l'étape 1 du § 4 prévoit de laisser les sièges à 0.
Le retour arrière de `20261201120000` **garde** la garde des chemins : il ne rouvre pas le défaut (CODE).

## 3. Prérequis

| # | Prérequis | Qui | État au 29/11/2026 |
|---|---|---|---|
| 1 | Démonstration validée par écrit | Fondateur | à venir |
| 2 | **Analyse d'impact signée** (`docs/ia/AIPD.md`, § 6 bis et § 7) — exigée avant d'ouvrir aux clients les collaborateurs, les notifications et l'analyse automatique. Elle ne retarde pas le correctif du § 2 | Fondateur, après son conseil | NON SIGNÉE |
| 3 | **Moyen de paiement chez le fournisseur d'IA avant le 23/12/2026** : les crédits (214 $) expirent les 23 et 25/12 et aucun moyen de paiement n'est enregistré (relevé du 28/11). Sans cela le moteur et l'assistant risquent de s'arrêter à cette date | Fondateur | à faire |
| 4 | **Clé de réception Resend** « clairdossier-reception » (Resend envoie un code au fondateur), posée en secret `RESEND_INBOUND_API_KEY` | Fondateur crée, Gérard pose | à faire |
| 5 | **Impayé de l'hébergeur de prévisualisation** (Vercel, 44,01 $, menace de fermeture — relevé du 28/11) : à régler, sinon la démonstration et la recette peuvent être coupées | Fondateur | à faire |
| 6 | Décisions D9 (collaborateurs, affichage « 1 utilisateur »), D10 (notifications), D12 (devis), D13 (suppression du compte), D14 (durées) ; textes à publier le même jour (D15, `docs/ia/PROJETS_TEXTES_JURIDIQUES.md`) | Fondateur | à prendre |
| 7 | Commit gelé : dernier commit de la branche après fusion des chantiers en cours. Relire la liste des migrations et des fonctions modifiées sur **ce** commit (`git diff --stat <production> <commit>`) : ce plan est écrit sur `0f7b18a` | Claude | à refaire |
| 8 | Validation locale du commit gelé : `npm run typecheck` ; `node --import tsx --test tests/*.test.ts` ; `node tests/sql/migrations.pglite.mjs` ; `npm run build`. Tout vert. Rejoué le 29/11 sur `0f7b18a` : typecheck sans erreur, 661 tests verts, 247 tests SQL réussis et 0 échoué (sans `20261201170000`, absente de ce commit) ; build non rejoué | Claude | à refaire sur le commit gelé |
| 9 | Les deux comptes de test fictifs existent, sont sur la liste pilote, et l'un a une offre (ou une dérogation) qui donne au moins un siège de collaborateur | Fondateur, Gérard | À VÉRIFIER |
| 10 | Bouton « Valider ce dossier » vérifié sur un appareil avec l'application mobile, si elle est distribuée (`DROITS_PAR_OFFRE.md`, § 5) | Fondateur | À VÉRIFIER |

**État de la base avant de commencer** (Gérard, lecture seule) — tout doit valoir `true` :

```sql
select to_regprocedure('public.admin_aal2()') is not null                 as m20260918100000,
       to_regclass('public.client_notifications') is not null             as m20261126120000,
       to_regclass('public.ai_usage_ledger') is not null                  as m20261130160000,
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'ai_extractions'
                  and column_name = 'content_sha256')                     as m20261130170000,
       exists (select 1 from pg_extension where extname = 'pg_cron')      as pg_cron,
       exists (select 1 from pg_extension where extname = 'pg_net')       as pg_net,
       (select mode from public.ai_auto_gate where id = 1) = 'pilote'     as interrupteur_pilote;
```

Si `m20261130170000` vaut `false` : installer d'abord `20261130170000_ia_pieces_identiques.sql` (même méthode).

## 4. Migrations — ordre, sauvegarde, contrôle, retour arrière

Méthode pour chacune : sauvegarde → éditeur SQL du projet `buzgokfmxpmyceppvjpp` → coller le fichier de
`supabase/migrations/` → exécuter → contrôle → noter l'heure et le résultat. Ne pas utiliser
`npm run ia:commission` ni `scripts/mise-en-service-supabase.mjs`. Toutes sont additives et rejouables (CODE).

**Étape 0 — sauvegarde complète** (une fois, avant l'étape 1) : schéma, données et fichiers du bucket
`documents`, selon `DOSSIER_GERARD.md`, § 1. Vérifier que les trois sorties ne sont pas vides ; les garder hors
de l'ordinateur de travail, chiffrées. Noter aussi : `select count(*) from public.dossier_documents;`.

| Étape | Migration | Sauvegarde préalable propre | Contrôle après installation | Retour arrière (`supabase/rollback/`) |
|---|---|---|---|---|
| 1 | `20261201120000_collaborateurs.sql` — garde des chemins, collaborateurs, auteur réel du journal | Étape 0. Export de `plan_entitlements` et `entitlement_overrides` | Bloc A ci-dessous | `20261201120000_collaborateurs.down.sql` : tous les collaborateurs perdent l'accès ; la table des adhésions, l'auteur des dépôts et du journal sont perdus (**exporter `account_members` avant**) ; les pièces déposées restent chez les titulaires ; **la garde des chemins reste**. Publier en même temps un site sans le bloc « Collaborateurs » |
| 2 | `20261201130000_notifications_poussees.sql` — abonnements d'appareil, type « documents », appel de `push-send` | Export de `client_notifications` | Bloc B | `20261201130000_notifications_poussees.down.sql` : retirer d'abord la variable `VITE_VAPID_PUBLIC_KEY` ; les abonnements et les notifications de type « documents » sont supprimés ; bilans et échéances restent |
| 3 | `20261201140000_ia_lecture_reservee.sql` — réservation de lecture, synthèses partielles, dépense toujours inscrite | Étape 0 suffit (aucune donnée existante modifiée) | Bloc C | `20261201140000_ia_lecture_reservee.down.sql` : aucune perte de donnée client ; à passer **avant** les retours arrière de `20261130170000` et `20261130160000` |
| 4 | `20261201150000_automatisations_heure.sql` — heure choisie, « à chaque pièce » dans la minute, recherche sur tous les dossiers. **Modifie des données** : les automatisations en double sont annulées (« Doublon fusionné ») | **Export de `client_automations`** | Bloc D | `20261201150000_automatisations_heure.down.sql` : aucune donnée supprimée ; les doublons fusionnés restent annulés ; à passer avant celui de `20261126120000` |
| 5 | `20261201160000_plafonds_offres.sql` — pas d'analyse pour un brouillon jamais validé | Étape 0 suffit | Bloc E | `20261201160000_plafonds_offres.down.sql` : aucune donnée client touchée ; les pièces déposées dans un brouillon entre-temps sont mises en file |
| 6 | `20261201170000_demandes_devis.sql` — **si elle figure dans le commit gelé** et si D12 = oui | Étape 0 suffit (table nouvelle) | Bloc F | `20261201170000_demandes_devis.down.sql` : **exporter `quote_requests` avant** ; les demandes et leurs lignes dans la console sont supprimées ; le catalogue reste consultable |

**Étape 1, option « sièges à 0 » (DÉCISION D9).** Tant que les collaborateurs ne sont pas ouverts (analyse
d'impact non signée, « 1 utilisateur » encore affiché), exécuter juste après la migration :

```sql
update public.plan_entitlements set member_seats = 0;
```

Toute invitation est alors refusée (`OFFRE_SANS_COLLABORATEUR`) ; la garde des chemins, elle, est active.
D'après la lecture du code ; **non rejoué par test : à rejouer en local avant.** Pour ouvrir plus tard, remettre
les valeurs de la migration : `essentiel` 0, `entrepreneur` 1, `business-pme-20` 4, `business-pme-50` 4,
`business-pme-pro` 14, `business-pme-premium` et `business-pme-sur-mesure` vides (illimité).

**Bloc A — après `20261201120000`**

```sql
select public.storage_path_valid('a/b/c.pdf') as accepte,          -- true
       public.storage_path_valid('a/../c.pdf') as refuse_1,        -- false
       public.storage_path_valid('a/b/c%2e.pdf') as refuse_2;      -- false
select tgname from pg_trigger
 where not tgisinternal and tgname in ('dossier_documents_client_guard', 'dossiers_a_member_guard',
       'dossier_deadlines_owner_guard', 'dossier_events_stamp_actor');   -- 4 lignes
select plan_id, member_seats from public.plan_entitlements order by plan_id;
select count(*) from public.account_members;                             -- 0
```

Puis, compte de test A sur le site : déposer une pièce dans son dossier — **le dépôt doit réussir**. Et la
requête du § 2, étape 1 : 0 ligne.

**Bloc B — après `20261201130000`**

```sql
select to_regclass('public.push_subscriptions') is not null as table_ok,                     -- true
       (select count(*) from pg_trigger where tgname = 'client_notifications_push'
                                          and not tgisinternal) as declencheur,              -- 1
       (select pg_get_constraintdef(oid) from pg_constraint
         where conname = 'client_notifications_kind_check') as types;                        -- contient « documents »
```

La migration contient l'adresse du projet et sa clé publique « anon » (déjà présentes dans le site) : aucun
secret. Sans abonnement d'appareil, la base n'appelle jamais `push-send`.

**Bloc C — après `20261201140000`**

```sql
select to_regclass('public.ai_reading_claims') is not null,
       to_regclass('public.ai_synthesis_parts') is not null,
       to_regprocedure('public.ai_reading_claim(uuid,text,uuid)') is not null,
       to_regprocedure('public.ai_usage_charge(uuid,uuid,text,numeric,text)') is not null;   -- 4 × true
```

**Bloc D — après `20261201150000`**

```sql
select jobname, schedule from cron.job where jobname like 'clairdossier-automatisations%';
-- 2 lignes : la tâche horaire, et « clairdossier-automatisations-pieces » chaque minute
select count(*) from public.client_automations where motif = 'Doublon fusionné';             -- noter le nombre
select to_regprocedure('public.my_dossiers_search_corpus()') is not null,
       to_regprocedure('public.update_client_automation(uuid,smallint,smallint)') is not null; -- 2 × true
```

**Bloc E — après `20261201160000`**

```sql
select count(*) from pg_trigger
 where not tgisinternal and tgname in ('ai_jobs_dossier_valide', 'dossiers_valide_reprise_ia');  -- 2
select count(*) from public.dossier_quota_acquis;   -- noter : brouillons au droit acquis
```

**Bloc F — après `20261201170000`**

```sql
select to_regclass('public.quote_requests') is not null,
       to_regprocedure('public.create_quote_request(text[],text,text)') is not null;         -- 2 × true
select count(*) from public.quote_requests;                                                  -- 0
```

**Retour arrière complet** : site d'abord (§ 6), puis les fichiers dans l'ordre inverse, de 6 à 1, chacun après
l'export indiqué. Le retour arrière de l'étape 1 ne se justifie que si un parcours client est bloqué.

## 5. Fonctions, secrets, variables de build

**Avant de redéployer une fonction** : relever son réglage actuel « vérification du jeton » dans le tableau de
bord Supabase et le garder. Référence de projet : `buzgokfmxpmyceppvjpp`. Exécution : Gérard.

| Ordre | Fonction | Quand | Commande et option | Contrôle |
|---|---|---|---|---|
| 1 | `ai-worker` | **En premier** (§ 2), avant l'étape 1 | `supabase functions deploy ai-worker --project-ref buzgokfmxpmyceppvjpp` — même réglage de jeton qu'aujourd'hui | Journal de la fonction sans erreur au passage suivant (chaque minute) ; compte de test : une pièce déposée est lue et les six documents paraissent |
| 2 | `assistant` | À tout moment après la validation (aucune dépendance à ces migrations — CODE) | `supabase functions deploy assistant --project-ref buzgokfmxpmyceppvjpp` — même réglage qu'aujourd'hui | Compte de test : une question, une réponse ; le compteur d'actions augmente de 1 |
| 3 | `push-send` (**nouvelle**) | Après l'étape 2 **et** les secrets VAPID | `supabase functions deploy push-send --no-verify-jwt --project-ref buzgokfmxpmyceppvjpp` — **sans vérification du jeton** : la seule clé d'entrée est l'en-tête `x-worker-token` | Appel sans jeton : réponse 401, sans détail |
| 4 | `delete-account` | À tout moment après la validation ; état actuel en production À VÉRIFIER (déployée ou non) | `supabase functions deploy delete-account --project-ref buzgokfmxpmyceppvjpp` — réglage de jeton actuel conservé ; l'identité vient toujours du jeton de l'appelant (CODE) | § 7, contrôle 11 (sur un troisième compte jetable) |
| — | `email-inbound` | **Seulement si elle est modifiée dans le commit gelé.** Sur `0f7b18a` elle ne l'est pas : ne pas la redéployer | `--no-verify-jwt` si redéploiement | E-mail d'essai vers l'adresse d'un dossier fictif |
| — | `stripe-webhook`, `stripe-reconcile` | **Jamais dans cette mise en production** (gelées) | — | — |

**Secrets des fonctions** (Gérard ; jamais dans le code, un chat ou une capture) :

| Secret | Valeur | Remarque |
|---|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Une **paire** créée une seule fois, sur le poste de celui qui pose les secrets | Commande sans dépendance ci-dessous. La clé privée va dans le gestionnaire de mots de passe : la perdre oblige tous les appareils à se réabonner |
| `VAPID_SUBJECT` | `mailto:` suivi d'une adresse de l'entreprise, ou l'adresse du site | Visible des services de push : pas d'adresse personnelle |
| `AI_WORKER_TOKEN` | Déjà posé pour `ai-worker` | `push-send` le relit ; absent : 401 pour tous. Le même jeton est dans le coffre de la base (`clairdossier_ai_worker_token`) |
| `RESEND_INBOUND_API_KEY` | Clé de réception créée par le fondateur (prérequis 4) | Sans elle, la pièce jointe d'un e-mail entrant ne peut pas être lue |

```bash
node -e "crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']).then(async k=>{console.log('VAPID_PUBLIC_KEY='+Buffer.from(await crypto.subtle.exportKey('raw',k.publicKey)).toString('base64url'));console.log('VAPID_PRIVATE_KEY='+(await crypto.subtle.exportKey('jwk',k.privateKey)).d)})"
```

Format vérifié le 29/11 sans afficher de clé : clé publique de 65 octets commençant par 4, clé privée de
43 caractères — ce qu'attendent `push-send` et le site (CODE).

**Variables de build** (fondateur ; GitHub → dépôt → variables ; ce sont des valeurs publiques) :

| Variable | Valeur | À poser seulement après |
|---|---|---|
| `VITE_VAPID_PUBLIC_KEY` | La **même** clé publique que le secret `VAPID_PUBLIC_KEY` | Étape 2, `push-send` déployée, décision D10, clause de confidentialité publiée. Absente : l'interrupteur des notifications n'apparaît pas |
| `VITE_INBOUND_EMAIL_DOMAIN` | `mail.clair-dossier.com` | Secret `RESEND_INBOUND_API_KEY` posé et e-mail d'essai réussi. Absente : rien n'apparaît |
| `VITE_INTELLIGENCE`, `VITE_AI_ENGINE` | Inchangées | — |

Une variable de build ne prend effet qu'au déploiement suivant du site.

## 6. Fusion sur `main` — en dernier

1. Toutes les étapes des § 4 et § 5 sont faites et contrôlées ; les textes décidés (D15) sont dans le commit.
2. Validation du commit gelé (§ 3, point 8) rejouée ; `grep -rE "sk_live_|sk-ant-" dist/` vide.
3. Demande de fusion vers `main` ; contrôles automatiques de la demande verts.
4. **Accord écrit du fondateur**, puis fusion. Un envoi sur `main` = mise en production (GitHub Pages).
5. Retour arrière du site : annulation de la fusion par une nouvelle demande de fusion
   (`git revert -m 1 <commit de fusion>`). Le site précédent reste compatible avec les migrations installées
   sur les deux points relus (CODE : il produit déjà des chemins de forme stricte ; il ne déplace aucune pièce
   d'un dossier à un autre). Preuve d'ensemble : les tests SQL du dépôt, pas un essai du site précédent.

## 7. Contrôles en production — avec les deux comptes de test fictifs (A et B)

Aucune pièce réelle, aucun client. Chaque contrôle est noté (heure, résultat, capture sans donnée).

| # | Contrôle | Attendu |
|---|---|---|
| 1 | A dépose une pièce fictive | Dépôt réussi ; état « ClairDossier analyse vos documents. » puis « Vos résultats sont prêts. » ; six documents |
| 2 | B ouvre son espace | Rien de A : 0 dossier, 0 pièce ; téléchargement d'un fichier de A refusé |
| 3 | A tente, par l'API, d'enregistrer une pièce dont le chemin contient « .. » | Refus `CHEMIN_INVALIDE` |
| 4 | Collaborateurs (si D9 = oui) : A invite l'adresse de B en lecteur ; B accepte | B voit les dossiers de A hors corbeille, pas l'abonnement ni l'assistant ; B ne peut pas déposer |
| 5 | A retire B, le réinvite en éditeur ; B dépose une pièce | La pièce est dans le dossier de A, « déposée par B » ; elle est analysée sur le compte de A (pages et budget de A) |
| 6 | A met un dossier à la corbeille, puis retire B | B ne voit plus le dossier ; puis plus rien, immédiatement |
| 7 | Notifications (si D10 = oui) : A les active sur un téléphone Android, un iPhone (application installée) et un ordinateur ; A dépose une pièce | Notification « Vos documents sont prêts. » — **aucun titre de dossier** ; un appui ouvre le dossier ; après déconnexion, `select count(*) from public.push_subscriptions` ne compte plus cet appareil |
| 8 | Automatisations : A crée « bilan à chaque pièce », dépose une pièce ; A change l'heure d'un bilan hebdomadaire | Bilan dans la minute ; nouvelle heure enregistrée ; aucune exécution en double |
| 9 | Recherche sur tous les dossiers : A cherche un mot d'une analyse publiée ; B cherche le même mot | A le trouve, avec la pièce et la page ; B ne trouve rien |
| 10 | Partage (Android, application installée) : partager un PDF fictif vers ClairDossier | Page « Ajouter à un dossier » ; dépôt réussi ; un partage abandonné n'est plus proposé après 30 minutes |
| 11 | Suppression du compte : sur un **troisième compte fictif jetable** (A et B sont conservés) | Compte et fichiers supprimés ; connexion impossible ; aucun fichier restant sous son identifiant dans le bucket |
| 12 | Demande de devis (si étape 6) : A envoie une demande, puis l'annule | Ligne dans la console d'administration ; statut « close » après annulation ; aucun e-mail parti |
| 13 | Paiements | Liens de paiement inchangés ; aucun objet Stripe créé ou modifié |
| 14 | Interrupteur | `select mode from public.ai_auto_gate where id = 1;` → `pilote` ; `select count(*) from public.ai_pilot_accounts;` → 2 |
| 15 | Site public : 8 pages, ordinateur et téléphone (390 px) | 0 erreur dans la console ; clavier et focus visibles |

Un contrôle en échec arrête la mise en production : retour arrière de l'élément en cause, compte rendu au
fondateur, pas de contournement.

## 8. Ce qui ne change pas ce jour-là

- **L'interrupteur d'analyse reste sur « pilote ».** Le passer à « ouvert », ou ajouter un compte client à la
  liste pilote, est une décision écrite distincte du fondateur, après signature de l'analyse d'impact (D1, D7).
- Aucun lien commercial universel n'est généré. Aucun prix, aucun lien de paiement, aucun webhook n'est touché.
- Les textes juridiques publiés ne changent que par décision écrite (D15).

## 9. Après

1. Compte rendu daté dans `MANDAT_FINAL_V20.md` (journal des preuves) et `ETAT_REPRISE.md` : commit, heure de
   chaque étape, résultat de chaque contrôle, ce qui n'a pas été vérifié.
2. Mise à jour de `docs/ia/REGISTRE_TRAITEMENTS.md` (les lignes A13 à A20 passent « en service » une à une) et de
   `docs/ia/CONFORMITE_ECARTS.md` (écarts clos).
3. Surveillance pendant 48 heures : journaux de `ai-worker` et `push-send`, tâches planifiées
   (`select jobname, schedule from cron.job`), dépense d'analyse du mois.
4. Rappel au calendrier : moyen de paiement du fournisseur d'IA avant le **23/12/2026**.
