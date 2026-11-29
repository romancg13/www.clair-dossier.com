# Recette hébergée privée — un testeur sur le vrai ClairDossier

But : permettre à un testeur invité d'utiliser le **site ClairDossier normal** (Mon compte original,
page dossier, analyse IA réelle, questions à Max) sur un **projet Supabase de recette distinct**,
sans compte Vercel, sans paiement, avec des documents fictifs, pendant 7 jours au plus.

La production n'est jamais touchée : les scripts refusent `buzgokfmxpmyceppvjpp` (production) et
`fqgorejfxfjavyejbaqh`, aucune clé Stripe n'est posée, `stripe-webhook` n'est pas déployée, et
toute adresse de production présente dans les migrations est réécrite vers la recette.

État au 29/11/2026 : **préparé, non exécuté** (aucun accès réseau, aucun projet de recette fourni).

## Ce qui a été préparé

| Élément | Fichier |
|---|---|
| Provisionnement idempotent (simulation par défaut) | `scripts/recette-hebergee/installer.mjs` |
| Neutralisation SQL versionnée (sans modifier les migrations) | `scripts/recette-hebergee/neutraliser.sql` |
| Invitation, révocation, liste des testeurs | `scripts/recette-hebergee/inviter.mjs` |
| Build du site de recette + sortie Vercel | `scripts/recette-hebergee/build.mjs` → `.vercel/recette-hebergee/` |
| Fonctions pures partagées | `scripts/recette-hebergee/lib.mjs` |
| Migration testeurs + retour arrière | `supabase/migrations/20261203130000_testeurs.sql`, `supabase/rollback/20261203130000_testeurs.down.sql` |
| Fonction d'entrée et d'effacement | `supabase/functions/essai-acces/` (`--no-verify-jwt`) |
| Page `/essai` (build `VITE_ESSAI=1` seulement) | `src/pages/Essai.tsx`, `src/lib/essai.ts`, `src/lib/essai-route.ts` |
| Tests | `tests/essai.test.ts`, `tests/essai-installation.test.ts`, bloc « Testeurs » de `tests/sql/migrations.pglite.mjs` |

## Parcours du testeur

1. Il reçoit un lien privé `https://<site recette>/essai?jeton=<64 hex>` (canal privé, jamais par e-mail automatique).
2. La page retire le jeton de la barre d'adresse, appelle `essai-acces`, puis affiche au premier passage
   une information courte : traitement par IA (Anthropic, États-Unis, sous-traitant), documents
   **fictifs ou réellement anonymisés** uniquement (un pseudonyme ne suffit pas), conservation 7 jours
   puis effacement, droits. Case d'accord obligatoire.
3. Accord donné : la fonction crée son compte (e-mail confirmé, mot de passe aléatoire jamais montré,
   `app_metadata.testeur_invitation`), pose la dérogation (1 dossier, 60 pages, 30 questions à Max,
   échéance = expiration de l'invitation) et renvoie un lien de connexion à usage unique ; la page le
   vérifie par `supabase.auth.verifyOtp` puis ouvre **Mon compte** (le site normal).
4. Plus tard, `https://<site recette>/essai` (connecté) : échéance, **Donner mon avis**, et en second
   niveau **Exporter mes données** (zip des pièces et des rendus) et **Supprimer mes données de test**
   (fonction `delete-account` existante).

Sécurité : seule l'empreinte sha256 du jeton est stockée ; comparaison en temps constant ; jeton
réutilisable jusqu'à expiration (autre appareil), 20 entrées au plus, révocable ; un compte existant
qui n'a pas été créé par l'invitation n'est **jamais** rattaché ; une adresse d'administrateur est
refusée ; après suppression des données, le lien ne recrée pas de compte. Le testeur n'a aucun droit
d'administration (vérifié par test SQL).

## Étapes exactes (orchestrateur, une fois le projet et la clé fournis)

Prérequis fournis par le fondateur : un projet Supabase **de recette** vide (identifiant `<ref>`,
20 lettres), un jeton d'accès Supabase du compte qui le possède, une clé Anthropic **de recette**,
l'adresse du futur site (projet Vercel privé dédié, ex. `https://clairdossier-essai.vercel.app`).

```sh
export SUPABASE_ACCESS_TOKEN=sbp_…     # jamais dans un fichier du dépôt
export ANTHROPIC_API_KEY=sk-ant-…      # clé de RECETTE, jamais affichée
REF=<ref> SITE=https://<site recette>

# 1. Simulation (lectures seulement) puis application — rejouable à volonté
node scripts/recette-hebergee/installer.mjs --ref=$REF --site=$SITE
node scripts/recette-hebergee/installer.mjs --ref=$REF --site=$SITE --appliquer
#    → imprime RECETTE_SUPABASE_URL et RECETTE_SUPABASE_ANON_KEY (valeurs publiques)

# 2. Build du site (le script vérifie que la clé publique appartient bien au projet de recette)
RECETTE_SUPABASE_URL=https://$REF.supabase.co RECETTE_SUPABASE_ANON_KEY=<clé publique> \
  node scripts/recette-hebergee/build.mjs

# 3. Déploiement (projet Vercel PRIVÉ dédié, jamais le domaine de production)
npx vercel@<version épinglée> deploy .vercel/recette-hebergee --prod

# 4. Invitation d'un testeur : le lien privé est imprimé une seule fois
node scripts/recette-hebergee/inviter.mjs testeur@exemple.fr --ref=$REF --site=$SITE
```

Ce que fait `installer.mjs --appliquer`, dans l'ordre :

1. extensions `pg_cron` et `pg_net` ;
2. toutes les migrations du dépôt, dans l'ordre, seulement celles absentes de
   `supabase_migrations.schema_migrations` (inscription après chaque application ; arrêt au premier échec) ;
3. `neutraliser.sql` : les fonctions SQL et tâches pg_cron qui contiennent l'hôte ou la clé publique de
   production (`notify-lead`, `ai-worker`, `push-send`…) sont réécrites vers la recette ; le script
   échoue s'il en reste une ; le rapprochement Stripe quotidien est désactivé ;
4. interrupteur d'analyse `ai_auto_gate` sur **« ouvert » dans la recette** ;
5. coffre : `clairdossier_ai_worker_token` (généré dans Postgres) et `clairdossier_functions_url` ;
6. fonctions Edge (toutes sauf `stripe-webhook`), depuis une **copie** où le site de recette est ajouté
   aux origines autorisées (CORS de `assistant`, `delete-account`, etc.) — le dépôt n'est pas modifié ;
   `--no-verify-jwt` pour `email-inbound`, `stripe-reconcile`, `push-send`, `essai-acces` ;
7. secrets : `ANTHROPIC_API_KEY` (environnement), `AI_WORKER_TOKEN` (coffre), `ESSAI_SITE_URL`,
   `AI_BUDGET_CENTS_GLOBAL_MONTH=1500`, `AI_BUDGET_CENTS_PER_USER_MONTH=500`, `AI_MODEL_*` s'ils sont
   exportés — aucune clé Stripe, refus si une s'y glissait ;
8. authentification : inscription libre fermée, `site_url` et redirections de la recette (relu).

## Coûts attendus

| Poste | Attendu | Statut |
|---|---|---|
| Anthropic | plafonné par le moteur : 15 (1500 centimes) par mois tous testeurs, 5 (500 centimes) par testeur | plafonds VÉRIFIÉS en test ; coût réel par dossier À CONFIRMER à la première recette |
| Supabase (projet de recette) | offre gratuite possible (pause après inactivité), sinon offre payante | tarifs À CONFIRMER sur supabase.com/pricing |
| Vercel (site statique) | l'offre gratuite est réservée à l'usage non commercial | conditions et tarif À CONFIRMER sur vercel.com/pricing |
| E-mails, SMS, notifications poussées | aucun (Resend, Twilio, VAPID non posés) | — |

## Révocation

```sh
node scripts/recette-hebergee/inviter.mjs testeur@exemple.fr --ref=$REF --site=$SITE --revoquer
node scripts/recette-hebergee/inviter.mjs --liste --ref=$REF --site=$SITE
```
Effet immédiat : le lien est refusé (« désactivé »), la dérogation est coupée (plus de dossier ni
d'analyse). Depuis la console, la même chose : `admin_revoke_tester_invitation(id)` (administrateur).

## Effacement

- **Automatique** : tâche pg_cron `clairdossier-testeurs-effacement` (03:20 chaque jour) → expire les
  invitations échues, puis appelle `essai-acces { action: 'purge' }` (jeton serveur du coffre) qui
  supprime, pour chaque testeur expiré ou révoqué, **ses fichiers puis son compte** (même logique que
  `delete-account`, `_shared/account-erase.ts`), puis vide l'invitation (adresse et compte effacés).
  Un échec de stockage laisse le compte en place : le passage suivant reprend.
- **Par le testeur** : « Supprimer mes données de test » sur `/essai` (fonction `delete-account`).
- Les avis (`tester_feedback`) sont conservés **sans lien** avec le compte supprimé ; ils ne doivent
  contenir aucune donnée personnelle (documents fictifs uniquement).
- En production, la tâche existe mais n'appelle rien : le secret `clairdossier_functions_url` n'y est pas posé.

## Arrêt complet de la recette

1. Révoquer toutes les invitations, lancer un passage d'effacement (ou attendre 03:20) ;
2. exporter `public.tester_feedback` si besoin ;
3. supprimer le projet Vercel et le projet Supabase de recette (tableau de bord, action humaine) ;
4. révoquer le jeton d'accès Supabase et la clé Anthropic de recette.
Retour arrière de la seule migration : `supabase/rollback/20261203130000_testeurs.down.sql`.

## Limites connues (non vérifiées faute d'accès réseau)

- L'installateur suppose une clé publique **anon** classique (`GET /v1/projects/{ref}/api-keys`) ; un
  projet sans clé « anon » est refusé avec un message clair.
- Le déploiement des fonctions emploie `npx supabase@2 … --use-api --workdir <copie>` : à observer au
  premier passage.
- La réécriture Vercel (`/(.*)` → `spa-shell.html`) suppose que les fichiers existants sont servis avant
  la réécriture (comportement documenté de Vercel) : contrôler `/tarifs` et `/compte` après déploiement.
- Le chemin `/essai` n'est pas relié depuis Mon compte (fichier hors périmètre) : le lien est donné au
  testeur avec son invitation.
