# Intervention unique — Supabase de production, mise à jour performance V1

> **Note du 30/12/2026 — historique et remplacé.** Tout ce qui concerne ici une IA externe (clé `ANTHROPIC_API_KEY`, `npm run ia:commission`, faux serveur `faux-anthropic`, activation du moteur hébergé) n'est plus à suivre : l'analyse se fait avec un moteur local, sur les serveurs du client (`deploy/sur-site/README.md`). Envois coupés en production le 30/12/2026 à 04:49.

À l'attention de Gérard (organisation Supabase de ClairDossier). Préparé le 02/12/2026. Durée estimée : **20 minutes**.
Projet : `buzgokfmxpmyceppvjpp` (production). Aucun autre projet n'est concerné. Rien n'est à faire avant l'accord
écrit de Roman sur la mise en production.

## Ce qui est demandé, et rien d'autre

| # | Étape | Écrit en base ? | Fichier |
|---|---|---|---|
| 1 | Sauvegarde base + fichiers | non | commandes ci-dessous |
| 2 | Contrôle des prérequis (lecture seule) | non | requête ci-dessous |
| 3 | 4 migrations additives, dans l'ordre | oui | `supabase/migrations/20261205110000` → `20261205140000` |
| 4 | Redéploiement de la fonction `ai-worker` | non (code) | branche `perf/analyse-v1-prod` |
| 5 | Contrôle après intervention | non | requête ci-dessous |

Les fichiers sont ceux de la branche **`perf/analyse-v1-prod`** (base = `main` en production + la mise à jour).

## 1. Sauvegarde (avant toute écriture)

```bash
supabase db dump --db-url "$DB_URL" -f clairdossier_schema_perfv1.sql
supabase db dump --db-url "$DB_URL" --data-only -f clairdossier_donnees_perfv1.sql
```

Vérifier que les deux fichiers ne sont pas vides ; les conserver hors de l'ordinateur de travail (stockage chiffré).
Les fichiers du bucket `documents` ne sont pas modifiés par cette intervention.

## 2. Prérequis (lecture seule)

```sql
select
  to_regprocedure('public.ai_quota_allows_pages(uuid, integer)') is not null as quota_pages,
  to_regprocedure('public.ai_enqueue(uuid, text, uuid, interval)') is not null as file_ia,
  to_regclass('public.ai_usage_ledger') is not null as registre,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ai_extractions' and column_name = 'reused_from') as pieces_identiques,
  to_regclass('public.inbound_emails') is not null as receptions,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'dossier_deadlines' and column_name = 'ai_key') as echeances_ia,
  exists (select 1 from pg_extension where extname = 'pg_cron') as pg_cron;
```

Toutes les colonnes doivent valoir `true`. Sinon : **s'arrêter** et transmettre le résultat à Roman (chaque migration
refuse d'ailleurs de s'appliquer si ses prérequis manquent : message `PREREQUIS…`, rien n'est écrit).

## 3. Migrations (dans cet ordre, une par une)

| Ordre | Fichier | Effet | Retour arrière |
|---|---|---|---|
| 1 | `20261205110000_ia_reprise_quota.sql` | reprise automatique, chaque nuit à 00:10 UTC, des pièces suspendues au plafond mensuel quand le quota le permet de nouveau ; aucun plafond relevé | `supabase/rollback/20261205110000_ia_reprise_quota.down.sql` |
| 2 | `20261205120000_ia_regles_hors_quota.sql` | une lecture faite sans modèle (règles, coût nul) n'est plus comptée en pages | `…/20261205120000_ia_regles_hors_quota.down.sql` |
| 3 | `20261205130000_index_inbound_emails_dossier.sql` | index (dossier_id, created_at) sur les réceptions | `…/20261205130000_index_inbound_emails_dossier.down.sql` |
| 4 | `20261205140000_echeances_ecartees.sql` | une échéance détectée supprimée par le client n'est plus jamais recréée | `…/20261205140000_echeances_ecartees.down.sql` |

La 2 est sans effet sur le moteur actuel de production (il n'écrit jamais de lecture « par règles ») : facultative,
appliquée par cohérence. La 3 crée un index sans `concurrently` : écritures sur `inbound_emails` brièvement bloquées.
La 4 de préférence avant le redéploiement de `ai-worker`. Au premier passage du nouveau `ai-worker`, les échéances IA
qui ne figurent plus dans l'analyse en cours sont retirées (jamais celles modifiées ou cochées par le client).

Toutes sont additives (aucune donnée supprimée, aucune table existante modifiée), rejouables, avec fonctions
`security definer` à `search_path` fixé et exécution retirée à `public`, `anon`, `authenticated`. Testées sur une base
PostgreSQL rejouant toutes les migrations (302 contrôles réussis), retours arrière compris, et appliquées sur la recette.

## 4. Fonction `ai-worker`

```bash
supabase functions deploy ai-worker --project-ref buzgokfmxpmyceppvjpp --no-verify-jwt
```

depuis la branche `perf/analyse-v1-prod`. Aucun secret ni variable d'environnement à changer.
Retour arrière : redéployer `ai-worker` depuis `main`.

## 5. Contrôle après intervention (lecture seule)

```sql
select (select count(*) from cron.job where jobname = 'clairdossier-ia-reprise-quota') as reprise_planifiee,
       to_regclass('public.dossier_deadline_dismissals') is not null as echeances_ecartees,
       (select count(*) from pg_indexes where indexname = 'inbound_emails_dossier_created_idx') as index_receptions;
```

Attendu : `1`, `true`, `1`. Ensuite seulement, Roman autorise la publication du site (fusion sur `main`).

## Retour arrière complet

Appliquer les quatre fichiers de `supabase/rollback/` dans l'ordre **inverse** (140000, 130000, 120000, 110000), puis
redéployer `ai-worker` depuis `main`. Aucune donnée client n'est perdue (seule la liste des échéances écartées l'est).
