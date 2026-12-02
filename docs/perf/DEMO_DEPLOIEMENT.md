# Démonstration isolée — publication dès la levée du blocage Vercel

État au 02/12/2026 : équipe Vercel `clair-dossier` en `softBlock: UNPAID_INVOICE` depuis le 01/12/2026 00:51 UTC
(offre Pro). Tant que la facture n'est pas réglée, tout nouveau déploiement est refusé ; les sites existants restent en ligne.

Cible : projet Vercel **dédié** `clairdossier-perf-v1` (jamais `clairdossier-essai`, ni le domaine, ni la production),
site branché sur la recette `vqtqlctjgfjngkqzvtzx`, `noindex`, aucun lien de paiement réel (contrôlé par le build).

```bash
# 0. Le blocage est-il levé ? (attendu : status différent de overdue, softBlock None)
npx vercel@latest api /v2/teams/team_GT8N0D2ZpamPGowkg6pJktHV --method GET | python3 -c "import json,sys;d=json.load(sys.stdin);print(d['billing']['status'], d.get('softBlock'))"

# 1. Site de recette (le script de build n'existe que sur la variante recette perf/analyse-v1)
cd .claude/worktrees/perf-analyse-v1
RECETTE_SUPABASE_URL=https://vqtqlctjgfjngkqzvtzx.supabase.co RECETTE_SUPABASE_ANON_KEY=<clé publique anon> \
  node scripts/recette-hebergee/build.mjs

# 2. Projet dédié (le nom du dossier devient le nom du projet)
rm -rf "$TMPDIR/clairdossier-perf-v1" && cp -R .vercel/recette-hebergee "$TMPDIR/clairdossier-perf-v1"
cd "$TMPDIR/clairdossier-perf-v1" && npx vercel@latest deploy --prod --yes

# 3. Origine autorisée pour l'assistant (fonctions avec CORS seulement ; l'ancienne origine reste autorisée)
cd - && node scripts/recette-hebergee/installer.mjs --ref=vqtqlctjgfjngkqzvtzx \
  --site=https://clairdossier-perf-v1.vercel.app --site-precedent=https://clairdossier-essai.vercel.app \
  --seulement=fonctions --appliquer

# 4. Vérification
curl -sI https://clairdossier-perf-v1.vercel.app/ | grep -i -E "^HTTP|x-robots-tag"
```

Compte de démonstration : `perf-bench@example.test` (données fictives) — mot de passe à poser au trousseau
avant la présentation, jamais dans un message.
