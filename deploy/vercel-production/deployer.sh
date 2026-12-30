#!/usr/bin/env bash
# Déploiement STATIQUE pré-construit du site de production sur Vercel (projet projet-clair-dossier).
#
#   deploy/vercel-production/deployer.sh --sec          build + garde-fous en local, AUCUN envoi
#   deploy/vercel-production/deployer.sh --production   CI locale (npm ci, typecheck, tests) + build
#                                                      + garde-fous + `vercel deploy --prod`
#
# Le build reprend EXACTEMENT les variables de .github/workflows/deploy.yml (étape Build) :
# valeurs littérales lues dans le fichier, variables de dépôt (vars.*) lues avec `gh variable list`.
# Rien n'est recopié ici : une modification de deploy.yml s'applique aux deux hébergeurs.
# Voir docs/hebergement/BASCULE_VERCEL.md. Aucune action DNS n'est faite par ce script.
set -euo pipefail

MODE="${1:-}"
case "$MODE" in
  --sec | --production) ;;
  *) echo "usage : $0 --sec | --production" >&2; exit 2 ;;
esac

VERCEL_CLI="vercel@65.17.0" # version épinglée (publiée le 17/11/2026)
DEPOT="romancg13/www.clair-dossier.com"
EQUIPE="clair-dossier"
PROJET="projet-clair-dossier" # projet existant qui porte déjà www.clair-dossier.com et clair-dossier.com (vérifiés)
WORKFLOW=".github/workflows/deploy.yml"

RACINE="$(git rev-parse --show-toplevel)"
cd "$RACINE"
ICI="deploy/vercel-production"

echec() { echo "ÉCHEC : $*" >&2; exit 1; }
etape() { echo; echo "── $*"; }

# 1. Arbre propre (bloquant en production ; signalé en --sec, le build reflète alors l'arbre de travail).
etape "Arbre de travail"
SALES="$(git status --porcelain)"
if [ -n "$SALES" ]; then
  [ "$MODE" = --production ] && echec "arbre non propre — commitez ou mettez de côté :"$'\n'"$SALES"
  echo "AVERTISSEMENT (--sec) : arbre non propre, le build inclut ces modifications :"
  echo "$SALES"
fi
COMMIT="$(git rev-parse HEAD)"
if [ "$MODE" = --production ]; then
  git fetch -q origin main
  grep -q 'Vercel' src/data/legal.ts || echec "src/data/legal.ts ne cite pas Vercel : mentions légales et sous-traitants à mettre à jour avant la bascule (BASCULE_VERCEL.md §4.1)."
  git merge-base --is-ancestor "$COMMIT" origin/main || echec "HEAD ${COMMIT:0:7} n'est pas sur origin/main : la production Vercel doit servir ce que sert GitHub Pages (secours)."
fi
echo "commit ${COMMIT:0:7}"

# 2. Variables publiques de l'étape Build de deploy.yml.
etape "Variables de build (source : $WORKFLOW)"
VARS_DEPOT="$(gh variable list -R "$DEPOT" --json name,value)" || echec "lecture des variables de dépôt impossible (gh auth status ?) — build non identique, arrêt."
var_depot() {
  printf '%s' "$VARS_DEPOT" | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const v=JSON.parse(s).find((x)=>x.name===process.argv[1]);process.stdout.write(v?v.value:"")})' "$1"
}
NOMS=()
while IFS= read -r ligne; do
  nom="${ligne%%:*}"; nom="${nom//[[:space:]]/}"
  val="${ligne#*: }"
  if [[ "$val" =~ ^\$\{\{\ *vars\.([A-Z_]+)\ *\}\}$ ]]; then
    val="$(var_depot "${BASH_REMATCH[1]}")"
  fi
  export "$nom=$val"
  NOMS+=("$nom")
  if [ -n "$val" ]; then echo "  $nom (${#val} car.)"; else echo "  $nom (vide, comme en CI)"; fi
done < <(grep -E '^ +VITE_[A-Z_]+: ' "$WORKFLOW")
[ "${#NOMS[@]}" -ge 4 ] || echec "variables VITE_ introuvables dans $WORKFLOW"
[ "${VITE_BASE_PATH:-}" = "/" ] || echec "VITE_BASE_PATH doit valoir / (domaine racine)"
case "${VITE_SUPABASE_URL:-}" in https://buzgokfmxpmyceppvjpp.supabase.co) ;; *) echec "VITE_SUPABASE_URL n'est pas la production" ;; esac

# 3. Contrôles CI (production) puis build.
if [ "$MODE" = --production ]; then
  etape "Base de production (coupure des envois externes)"
  node scripts/verifier-coupure.mjs
  etape "Contrôles CI (npm ci, typecheck, tests)"
  npm ci --no-audit --no-fund
  npm run typecheck
  node --import tsx --test tests/*.test.ts
fi
etape "Build"
PUBLIC_AVANT="$(git diff --name-only -- public)"
rm -rf dist
npm run build
# Le build régénère des fichiers suivis de public/ (sitemap daté par git) : les remettre en l'état.
for f in $(git diff --name-only -- public); do
  printf '%s\n' "$PUBLIC_AVANT" | grep -qxF "$f" || git checkout -- "$f"
done

# 4. Repère de version (même format que deploy.yml, + hébergeur pour suivre la bascule DNS).
printf '{"commit":"%s","builtAt":"%s","hebergeur":"vercel"}\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > dist/version.json
cp "$ICI/vercel.json" dist/vercel.json

# 5. Garde-fous (noindex, Stripe, Supabase, CNAME, canoniques, CSP, PWA).
etape "Garde-fous"
node "$ICI/garde-fous.mjs" dist "$COMMIT"

COMMANDE=(npx -y "$VERCEL_CLI" deploy dist --prod --yes --scope "$EQUIPE" --project "$PROJET" --create-if-missing)
if [ "$MODE" = --sec ]; then
  etape "Mode --sec : rien n'est envoyé. Commande de production :"
  echo "  VERCEL_TELEMETRY_DISABLED=1 ${COMMANDE[*]}"
  exit 0
fi

# 6. Envoi (production uniquement). Les domaines se rattachent dans le tableau de bord (BASCULE_VERCEL.md).
etape "Déploiement Vercel ($EQUIPE / $PROJET)"
VERCEL_TELEMETRY_DISABLED=1 "${COMMANDE[@]}"
echo "Vérifier ensuite : https://www.clair-dossier.com/version.json → commit ${COMMIT:0:7}, hebergeur vercel (après bascule DNS)."
