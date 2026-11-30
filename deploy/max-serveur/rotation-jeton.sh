#!/usr/bin/env bash
# Rotation du jeton d'accès de Max (et, en option, de la clé interne moteur ↔ passerelle). Rien n'est affiché.
#
#   sudo bash rotation-jeton.sh                    (simulation)
#   sudo bash rotation-jeton.sh --appliquer        (nouveau jeton, passerelle relancée)
#   sudo bash rotation-jeton.sh --cle-interne --appliquer   (jeton + clé interne, moteur relancé aussi)
#
# Ordre : 1) rotation ici ; 2) IMMÉDIATEMENT, depuis le poste d'administration :
#   MAX_INFERENCE_URL=https://<domaine> MAX_INFERENCE_TOKEN="$(ssh root@<serveur> cat /etc/max/jeton)" \
#     SUPABASE_ACCESS_TOKEN=… node scripts/max-souverain/brancher-recette.mjs --appliquer
# Entre 1 et 2, la recette reçoit 401 (repli sur les règles, aucune donnée perdue). Fréquence conseillée : 90 jours,
# et sans délai en cas de doute (départ d'un prestataire, poste perdu, jeton vu dans un journal).
set -Eeuo pipefail
umask 077
APPLIQUER=0; CLE=0
for a in "$@"; do
  case "$a" in
    --appliquer) APPLIQUER=1 ;;
    --cle-interne) CLE=1 ;;
    *) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
  esac
done
[ "$(id -u)" = 0 ] || { echo "✖ à lancer en root (sudo)" >&2; exit 1; }
[ -d /etc/max ] || { echo "✖ /etc/max absent : Max n'est pas installé" >&2; exit 1; }
nouveau_secret() { openssl rand -base64 64 | tr -d '\n/+=' | cut -c1-48; }

if [ "$APPLIQUER" != 1 ]; then
  echo "· [simulation] nouveau /etc/max/jeton (0600 max), redémarrage de max-passerelle"
  [ "$CLE" = 1 ] && echo "· [simulation] nouvelle /etc/max/cle-amont, amont.env, vllm.env ; redémarrage de max-moteur"
  exit 0
fi

nouveau_secret >/etc/max/jeton.nouveau
chown max:max /etc/max/jeton.nouveau
mv /etc/max/jeton.nouveau /etc/max/jeton
SERVICES="max-passerelle"
if [ "$CLE" = 1 ]; then
  nouveau_secret >/etc/max/cle-amont.nouveau
  chown max-moteur:max-moteur /etc/max/cle-amont.nouveau
  mv /etc/max/cle-amont.nouveau /etc/max/cle-amont
  C=$(cat /etc/max/cle-amont)
  printf 'MAX_CLE_AMONT=%s\n' "$C" >/etc/max/amont.env
  printf 'VLLM_API_KEY=%s\n' "$C" >/etc/max/vllm.env
  unset C
  SERVICES="max-moteur max-passerelle"
fi
# shellcheck disable=SC2086
systemctl restart $SERVICES
for _ in $(seq 1 180); do
  curl -fsS --max-time 3 http://127.0.0.1:8787/sante 2>/dev/null | grep -q '"ok":true' && { echo "✔ rotation faite ($SERVICES relancé) — reposer maintenant le secret de la recette (brancher-recette.mjs)"; exit 0; }
  sleep 5
done
echo "✖ la passerelle n'est pas revenue : journalctl -u max-passerelle -n 50" >&2
exit 1
