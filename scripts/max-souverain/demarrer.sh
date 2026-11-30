#!/usr/bin/env bash
# Démarre le moteur souverain de Max sur le Mac du fondateur (Apple M4, 16 Go).
#
#   scripts/max-souverain/demarrer.sh                 modèle A seul + passerelle (127.0.0.1:8787)
#   scripts/max-souverain/demarrer.sh --plan B        démarre B (ou C) au lieu de A
#   scripts/max-souverain/demarrer.sh --tunnel        + tunnel rapide cloudflared (URL publique imprimée)
#   scripts/max-souverain/demarrer.sh --sans-releve   sans veilleur de relève (A tombe → B → C)
#   scripts/max-souverain/demarrer.sh --premier-plan  reste attaché (pour launchd)
#   scripts/max-souverain/arret.sh                    arrête tout
#
# Stratégie mémoire (docs/max/PASSERELLE.md) : UN SEUL modèle résident à la fois.
# Le veilleur ne démarre B qu'après la mort de A (mémoire libérée), puis C après celle de B.
# Le jeton n'est jamais affiché : copie-le avec « pbcopy < ~/clairdossier-max/jeton ».
set -euo pipefail

BASE="${MAX_BASE:-$HOME/clairdossier-max}"
VENV="$BASE/venv"
MODELES="$BASE/models"
ETAT="$BASE/run"
ICI="$(cd "$(dirname "$0")" && pwd)"
REGISTRE="${MAX_REGISTRE:-$ICI/registre.json}"
PORT_PASSERELLE="${PORT:-8787}"
PLAN="A"; TUNNEL=0; RELEVE=1; PREMIER_PLAN=0

while [ $# -gt 0 ]; do
  case "$1" in
    --plan) PLAN="${2:-}"; shift 2 ;;
    --tunnel) TUNNEL=1; shift ;;
    --sans-releve) RELEVE=0; shift ;;
    --premier-plan) PREMIER_PLAN=1; shift ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done
case "$PLAN" in A|B|C) ;; *) echo "--plan attend A, B ou C" >&2; exit 2 ;; esac

mkdir -p "$ETAT"; chmod 700 "$ETAT"
[ -x "$VENV/bin/mlx_lm.server" ] || { echo "mlx_lm absent : $VENV/bin/mlx_lm.server" >&2; exit 1; }
command -v node >/dev/null || { echo "node absent" >&2; exit 1; }

# Valeur d'un amont dans le registre (dossier | url | modele).
champ() { node -e 'const r=require(process.argv[1]);const a=r.amonts[process.argv[2]];if(!a)process.exit(3);process.stdout.write(String(a[process.argv[3]]??""))' "$REGISTRE" "$1" "$2"; }
port_de() { local u; u="$(champ "$1" url)"; echo "${u##*:}"; }
vivant() { [ -f "$ETAT/$1.pid" ] && kill -0 "$(cat "$ETAT/$1.pid")" 2>/dev/null; }

lancer_modele() {
  local plan="$1" dossier port chemin
  dossier="$(champ "$plan" dossier)"; port="$(port_de "$plan")"; chemin="$MODELES/$dossier"
  if vivant "mlx-$plan"; then echo "modèle $plan déjà en marche"; return 0; fi
  if [ ! -f "$chemin/config.json" ] || ! ls "$chemin"/*.safetensors >/dev/null 2>&1; then
    echo "modèle $plan absent ou incomplet : $chemin (téléchargement à la charge de l'orchestrateur)" >&2; return 1
  fi
  # 127.0.0.1 uniquement ; WARNING : mlx_lm ne journalise les corps qu'en DEBUG ;
  # cache de prompt borné à 1 (mémoire + aucune conservation de documents entre clients) ;
  # HF_HUB_OFFLINE / TRANSFORMERS_OFFLINE : aucun téléchargement — seul le modèle local du registre est servi.
  HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 nohup "$VENV/bin/mlx_lm.server" --model "$chemin" --host 127.0.0.1 --port "$port" \
    --log-level WARNING --allowed-origins "http://127.0.0.1:$PORT_PASSERELLE" \
    --max-tokens 512 --prompt-cache-size 1 --decode-concurrency 2 --prompt-concurrency 1 \
    >>"$ETAT/mlx-$plan.log" 2>&1 &
  echo $! >"$ETAT/mlx-$plan.pid"
  echo "modèle $plan ($(champ "$plan" modele)) : chargement sur 127.0.0.1:$port…"
  local i
  for i in $(seq 1 180); do
    if curl -sf "http://127.0.0.1:$port/health" >/dev/null 2>&1; then echo "modèle $plan prêt"; return 0; fi
    vivant "mlx-$plan" || { echo "modèle $plan arrêté au chargement (voir $ETAT/mlx-$plan.log)" >&2; return 1; }
    sleep 1
  done
  echo "modèle $plan : pas prêt après 180 s" >&2; return 1
}

# Jeton : fichier 0600 hors dépôt, créé s'il manque, jamais affiché.
if [ -z "${MAX_INFERENCE_TOKEN:-}" ]; then
  if [ ! -f "$BASE/jeton" ]; then (umask 077; openssl rand -hex 32 >"$BASE/jeton"); echo "jeton créé : $BASE/jeton (0600)"; fi
  chmod 600 "$BASE/jeton"
fi

lancer_modele "$PLAN" || true

# Tunnel AVANT la passerelle : elle n'accepte que les en-têtes Host 127.0.0.1:PORT, localhost:PORT et l'hôte du tunnel
# (protection contre le DNS rebinding) — elle doit donc le connaître à son démarrage (MAX_HOTE_TUNNEL).
HOTE_TUNNEL=""
if [ "$TUNNEL" = 1 ]; then
  command -v cloudflared >/dev/null || { echo "cloudflared absent : « brew install cloudflared » (action du fondateur)" >&2; exit 1; }
  if ! vivant tunnel; then
    : >"$ETAT/tunnel.log"
    nohup cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT_PASSERELLE" >>"$ETAT/tunnel.log" 2>&1 &
    echo $! >"$ETAT/tunnel.pid"
  fi
  url=""
  for i in $(seq 1 30); do
    url="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$ETAT/tunnel.log" | head -1 || true)"
    [ -n "$url" ] && break; sleep 1
  done
  if [ -n "$url" ]; then
    HOTE_TUNNEL="${url#https://}"
    echo "tunnel : $url"
    echo "  → secret Supabase de RECETTE : MAX_INFERENCE_URL=$url (change à chaque redémarrage du tunnel)"
    echo "  → limites : Mac allumé, pas de diffusion SSE (réponse groupée), délai Cloudflare ≈ 125 s"
  else
    echo "tunnel : URL introuvable (voir $ETAT/tunnel.log)" >&2
  fi
fi

if vivant passerelle; then
  echo "passerelle déjà en marche"
  [ -n "$HOTE_TUNNEL" ] && echo "  attention : si ce tunnel est nouveau, redémarrez (arret.sh puis demarrer.sh --tunnel) pour que la passerelle l'accepte" >&2
else
  PORT="$PORT_PASSERELLE" MAX_REGISTRE="$REGISTRE" MAX_HOTE_TUNNEL="$HOTE_TUNNEL" nohup node "$ICI/passerelle.mjs" >>"$ETAT/passerelle.log" 2>&1 &
  echo $! >"$ETAT/passerelle.pid"
  sleep 1
  vivant passerelle || { echo "la passerelle n'a pas démarré (voir $ETAT/passerelle.log)" >&2; exit 1; }
fi
echo "passerelle : http://127.0.0.1:$PORT_PASSERELLE  (santé : curl -s http://127.0.0.1:$PORT_PASSERELLE/sante)"

# Veilleur de relève : si le modèle résident meurt (mémoire, plantage), démarre le suivant. Jamais deux à la fois.
if [ "$RELEVE" = 1 ] && ! vivant veilleur; then
  (
    actuel="$PLAN"
    while vivant passerelle; do
      if ! vivant "mlx-$actuel"; then
        case "$actuel" in A) suivant=B ;; B) suivant=C ;; *) suivant="" ;; esac
        [ -z "$suivant" ] && { echo "$(date -u +%FT%TZ) relève : plus de plan disponible"; break; }
        echo "$(date -u +%FT%TZ) relève : modèle $actuel arrêté → démarrage de $suivant"
        actuel="$suivant"
        lancer_modele "$actuel" || true
      fi
      sleep 5
    done
  ) >>"$ETAT/veilleur.log" 2>&1 &
  echo $! >"$ETAT/veilleur.pid"
fi

if [ "$PREMIER_PLAN" = 1 ]; then
  trap '"$ICI/arret.sh"' TERM INT
  while vivant passerelle; do sleep 5; done
  "$ICI/arret.sh"
fi
