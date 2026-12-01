# Démonstration isolée — le vrai ClairDossier, sans aucun serveur

État : 29/11/2026. Branche de travail, rien n'est déployé ni poussé.

> **Démontée (mise à jour du 01/12/2026).** Par décision du fondateur (29/11, commit `47cbe6a`), la démonstration
> n'est plus montée dans le site : route `/demonstration`, bandeau et script `build:demo` retirés de `package.json`.
> Les commandes ci-dessous ne fonctionnent donc plus telles quelles (`npm run build:demo` → « Missing script »).
> Les fichiers `src/demo` et `scripts/demo` restent dans le dépôt (`tests/demo-build.test.ts`). Ce document est
> conservé pour mémoire.

## À quoi ça sert

Un seul lien statique pour essayer **tout le parcours réel du site** — inscription, connexion, Mon compte,
création de dossier, dépôt de pièces, suivi, collaborateurs, plafonds par offre, demande de devis,
console d'administration — avec des données 100 % fictives.

- Rien ne quitte le navigateur. Aucun appel au Supabase de production, à Stripe, ni à un modèle.
- Les pages sont celles du site, sans aucune modification. Seul le « serveur » change.

## Comment l'essayer

```bash
npm run build:demo                  # build complet + image de base + vérification (≈ 1 min)
node scripts/demo/servir.mjs        # http://localhost:4317/demonstration
```

`/demonstration` : un bouton par profil, connexion en un clic. Le bandeau du bas reste visible partout :
« Démonstration — données fictives. Rien n'est envoyé ni facturé. » · Changer de profil · Réinitialiser.

Ne pas utiliser `vite preview` pour ces routes : il renvoie la page d'accueil prérendue sur `/compte`,
`/demonstration`… (erreur d'hydratation React n° 418). `servir.mjs` sert le dossier comme l'hébergeur.

### Sur Vercel (quand le fondateur le décide)

Projet de prévisualisation existant, variable d'environnement `CLAIRDOSSIER_DEMO_COMPLETE=1` :
`scripts/vercel-build.mjs` lance alors `npm run build:demo`. Aucune autre variable n'est nécessaire, et
toute variable `VITE_SUPABASE_*` présente est écartée par le build. La réécriture existante de
`vercel.json` (`/compte/dossier/:id`) suffit.

## Profils fictifs

Domaine `@demo.clairdossier.test` (réservé aux essais), mot de passe unique `demonstration`, affiché à l'écran.

| Profil | Adresse | Offre fictive | Ce qu'il permet d'essayer |
|---|---|---|---|
| Artisan | `artisan@…` | Entrepreneur (10 dossiers) | 3 dossiers, 1 pièce, 1 échéance |
| PME | `pme@…` | Business PME 20 | 2 dossiers, 1 collaborateur actif (4 places) |
| Cabinet d'avocat | `cabinet@…` | Business / PME Pro | dossiers sans plafond |
| Collaborateur | `collaborateur@…` | — | membre « éditeur » du compte PME |
| Compte sans abonnement | `sans-abonnement@…` | — | ce que le site propose sans offre active |
| Nouveau client | `nouveau@…` | Essentiel (5 dossiers) | compte vide ; le 6ᵉ dossier est refusé par la base |
| Administrateur de démonstration | `administrateur@…` | — | console d'administration (rôle `super_admin`) |

Source unique : `src/demo/comptes.ts`. Abonnements : table `subscriptions`, identifiants manifestement
faux (`demo_sub_…`, `demo_cus_…`, `demo_price_…`).

## Ce qui est RÉEL

- **Les pages et le code du site** : mêmes composants, même client Supabase (`@supabase/supabase-js`).
- **La base** : PostgreSQL (PGlite, WebAssembly) où sont rejouées **les 43 migrations du dépôt**, dans
  l'ordre. Mêmes tables, mêmes règles d'accès (RLS), mêmes fonctions, mêmes déclencheurs, mêmes plafonds.
- **Chaque requête s'exécute comme en production** : dans une transaction, sous le rôle `authenticated`
  ou `anon`, avec `auth.uid()` tiré du jeton de la session. C'est la base qui autorise ou refuse.
  Les messages affichés sont les vrais (`DOSSIER_QUOTA_EXCEEDED`, `EMAIL_INVALIDE`, refus RLS…).
- **Le stockage** : chaque dépôt, lecture, lien signé ou suppression est vérifié en base contre les
  politiques d'accès des migrations (`storage.objects`). Envoi simple et envoi reprenable (> 6 Mo) compris.
- **Le jeu de données** est écrit par les comptes eux-mêmes (rôle de chaque profil) : plafonds et
  déclencheurs s'y appliquent aussi. Le collaborateur est invité puis accepte par les fonctions réelles.
- **Les tâches planifiées** (`pg_cron` en production) : mêmes fonctions SQL, appelées par un minuteur.

## Ce qui est SIMULÉ

| Sujet | Dans la démonstration |
|---|---|
| Authentification | Réponses au format Supabase Auth, jetons bien formés mais non signés. Un compte créé est confirmé tout de suite. |
| E-mails | Aucun envoi. Mot de passe oublié, renvoi de code : réponse normale, le bandeau le dit. |
| Paiement | Aucun. Abonnements fictifs, renouvelés seuls. Liens de paiement neutralisés (`preview-neutralise.mjs`). |
| Analyse par un modèle | Aucun appel. L'assistant répond « indisponible » (409) : le site bascule sur ses règles locales. |
| Appels sortants de la base | `net.http_post` consigne dans `net.calls` et n'émet rien (notifications, e-mails d'équipe). |
| Tâches planifiées | Toutes les 60 s et peu après chaque écriture — sans attendre l'heure pleine de la production. |
| Fichiers | Gardés dans le navigateur (IndexedDB). Un lien signé ouvre une page relais qui lit ce fichier local. |
| Autres fonctions serveur (`mail-oauth`, `mail-sync`, `admin-users`…) | Réponse propre « non disponible dans la démonstration » (501). |
| Console d'administration | Rôle donné par `app_admins`, comme en production (aucune exigence sur le jeton). |

Écart assumé : sans abonnement, la base n'applique aucun plafond d'offre (`dossier_entitlement` rend
`applies = false`). C'est la règle réelle ; le plafond se teste avec « Nouveau client » (5 dossiers).

## Architecture

```
navigateur
├─ site inchangé ── client Supabase ── option global.fetch ─┐
│                   appels directs (window.fetch) ──────────┤  src/demo/fetch.ts
│                                                           ▼
│   https://demo.invalid/…   → serveur de démonstration (src/demo/server/)
│   *.supabase.co            → REFUSÉ et compté (doit rester à 0)
│   le reste                 → réseau habituel (fichiers du site)
│
├─ src/demo/server/  logique pure, testée sous Node
│   postgrest.ts   grammaire PostgREST → SQL paramétré
│   auth.ts        /auth/v1 (connexion, inscription, session, déconnexion…)
│   storage.ts     /storage/v1 (objets, liens signés, liste, envoi reprenable TUS)
│   functions.ts   /functions/v1 (suppression du compte, demande de devis, assistant)
│   core.ts        jetons, exécution sous un rôle (asRole), format des erreurs
│
├─ src/demo/runtime.ts   PGlite + image de base, IndexedDB, tâches de fond, réinitialisation
└─ src/demo/ui/          écran d'entrée (/demonstration), bandeau, panneau de la page de connexion
```

**Image de base, construite à la compilation** (`scripts/demo/build-db.mjs`, jamais dans `public/` ni
dans le dépôt) : bouchons Supabase (`tests/sql/stubs.mjs`, partagés avec les tests SQL) → migrations →
compléments de démonstration (`DEMO_EXTRAS` : schéma `demo` pour les mots de passe et les sessions,
colonnes et droits du vrai `storage.objects`) → jeu de données (`src/demo/seed/`). Sortie dans `dist/demo/` :

| Fichier | Rôle | Poids |
|---|---|---|
| `base-<version>.bin` | archive du répertoire de données (gzip) | 5,4 Mo |
| `pglite-0.6.1/pglite.wasm` | moteur PostgreSQL | 9,5 Mo brut (≈ 3,4 Mo compressé par l'hébergeur) |
| `pglite-0.6.1/pglite.data.bin` | fichiers du moteur (gzip) | 2,1 Mo |
| `pglite-0.6.1/*.js` | chargeur du moteur | 0,5 Mo brut (≈ 0,15 Mo compressé) |
| `fichiers-<version>.zip` | pièces fictives du jeu de données | < 1 Ko aujourd'hui |
| `fichier.html`, `fichier.js` | page relais des liens signés | < 3 Ko |
| `manifeste.json` | version, adresses, poids | < 1 Ko |

Première visite : ≈ 11 Mo à télécharger sur un hébergeur qui compresse. Visites suivantes : rien (cache).

**Persistance** : base `idb://clairdossier-demo-<version>`, fichiers `clairdossier-demo-fichiers-<version>`.
Les essais survivent au rechargement. « Réinitialiser » efface base, fichiers et session, puis repart de
l'image. La version est l'empreinte de l'image : un nouveau build repart de données fraîches (et ferme
la session gardée, qui désignait un compte de l'ancienne base).

**Durées mesurées** (Chromium, serveur local, hors temps de téléchargement) :

| Moment | Durée |
|---|---|
| Construction de l'image (Node) | 1,5 s |
| Première visite : image chargée, base prête | 0,4 à 0,9 s |
| Visites suivantes : base retrouvée | 0,2 à 0,6 s |
| Création + dépôt + lecture d'une pièce + 7 créations (≈ 14 requêtes) | 38 ms |

Pendant le chargement, l'écran dit « Préparation de la démonstration… » seulement si une action attend
la base. Aucune progression fictive.

## Séparation d'avec la production

- Drapeau de compilation `VITE_DEMO_BACKEND=1`. Trois insertions dans le site, toutes derrière lui et par
  import dynamique : `src/lib/supabase.ts` (fetch du client), `src/main.tsx` (bandeau),
  `src/App.tsx` (route `/demonstration`). Plus une ligne dans `src/index.css` (`@source not "./demo"`).
- **PGlite n'est jamais importé par l'empaqueteur** : le moteur est copié dans `dist/demo/` et chargé par
  son adresse. Vérifié : le build de production ne contient ni fichier du moteur, ni code de `src/demo`,
  et sa feuille de style est identique octet pour octet (`index-BtFkiFOL.css`, 99 398 octets, avant et après).
- Le build de démonstration **échoue** si l'identifiant du projet Supabase de production apparaît dans la
  sortie, si un lien de paiement LIVE subsiste, ou si l'image ne passe pas la vérification.
- Politique de sécurité du contenu : celle du site, plus `'wasm-unsafe-eval'` (démonstration seulement).
- Pages en `noindex`, `robots.txt` fermé, application installable renommée « ClairDossier Démo ».

## Pour brancher un moteur de démonstration (analyse des pièces, six documents)

```ts
// src/demo/moteur.ts — puis « import './moteur'; » dans src/demo/extensions.ts
import { registerDemoWorker, registerDemoFunction } from './runtime';

registerDemoWorker(async ({ asService, files }) => {
  // appelé toutes les 60 s et ~0,4 s après chaque écriture du site
  const jobs = await asService(async (tx) => (await tx.query('select …')).rows);
  const piece = await files.get('documents/<user>/<dossier>/<fichier>');
});
registerDemoFunction('assistant', async (req, ctx) => new Response(/* JSON ou text/event-stream */));
```

- `asService(sql, params)`, `demoDb()`, `demoFiles()` : accès direct, une fois la base prête.
- Jeu de données : ajouter une étape à `SEED_STEPS` (`src/demo/seed/index.ts`). `ctx.creerDossier` et
  `ctx.deposer` passent par le rôle du compte ; `ctx.server.asOwner` écrit comme le serveur.
- L'interrupteur d'analyse (`ai_auto_gate`) garde sa valeur par défaut des migrations : au moteur de
  démonstration de le régler dans son étape de jeu de données.

## Limites

- **Données propres à chaque navigateur** : rien n'est partagé entre deux appareils ni deux personnes.
- **Un seul utilisateur et un seul onglet à la fois** : un second onglet affiche « La démonstration est
  déjà ouverte dans un autre onglet ». Changer de profil se fait dans le même onglet.
- **Jetons non signés** : aucune protection contre soi-même, et aucune à attendre — tout est local et fictif.
- Les toutes dernières écritures peuvent manquer si l'onglet est fermé dans la seconde (écriture différée).
- Envoi reprenable : les morceaux en cours sont en mémoire ; un rechargement en plein envoi le fait échouer.
- Télécharger une pièce : sans quitter la page sur Chrome et Edge ; sur les navigateurs sans API de
  navigation, la page relais télécharge puis revient en arrière (la page du dossier se recharge).
- Grammaire PostgREST : ce que le site utilise (colonnes, alias, chemins JSON, filtres `eq neq gt gte lt lte
  like ilike is in not or cs`, tri, pagination, comptage, `single`, écritures, RPC nommées). Non couvert :
  ressources imbriquées, recherche plein texte, `Prefer: missing=default`.
- Mode développement (`npm run dev`) : non prévu, l'image de base n'existe que dans un build.
- Navigateur : WebAssembly, IndexedDB et `DecompressionStream` requis (Chrome/Edge récents, Safari 16.4+,
  Firefox 113+ d'après leur documentation — seul Chromium a été essayé).

## Vérifications

| Commande | Ce qu'elle prouve |
|---|---|
| `node --import tsx --test tests/demo-serveur.test.ts` | 15 tests : le vrai client Supabase contre la base — grammaire, cloisonnement, plafonds, stockage, TUS, administration, fonctions, jetons, garde réseau |
| `node --import tsx --test tests/demo-build.test.ts` | 10 tests : drapeau, absence de trace en production, environnement du build, sortie de l'image |
| `node --import tsx scripts/demo/verifier.mjs` | l'image **construite** : 17 contrôles (lancé par `build:demo`) |
| `node tests/sql/migrations.pglite.mjs` | 240 tests SQL, inchangés après l'extraction des bouchons |

Vérifié aussi dans un vrai navigateur (29/11/2026) : entrée par profil, Mon compte, détail d'un dossier et
ses cinq onglets, pièce listée et téléchargée, création et dépôt, « 10 / 10 dossiers » après rechargement,
cloisonnement entre profils, collaborateur, console d'administration (tous les onglets, aucune requête
refusée), panneau de la page de connexion, réinitialisation. Compteur de requêtes vers un Supabase réel : 0.

Non vérifié : Safari et Firefox, un téléphone réel, l'hébergement Vercel (aucun déploiement effectué).
