#!/usr/bin/env bash
# Désinstallation de Max (simulation par défaut).
#
#   sudo bash desinstaller.sh                         (liste ce qui serait retiré)
#   sudo bash desinstaller.sh --appliquer             (services, binaires, règles 80/443, utilisateurs)
#   sudo bash desinstaller.sh --appliquer --modeles   (et les modèles téléchargés)
#
# Conservés volontairement : durcissement SSH, fail2ban, mises à jour automatiques, pare-feu (bonne hygiène du serveur).
# /etc/max (jeton, clé interne) est DÉPLACÉ dans /root/max-desinstalle-<date>/ (0700) et non effacé : à supprimer
# vous-même après avoir révoqué le secret de la recette (MAX_PROVIDER=regles), ou à restaurer.
set -Eeuo pipefail
APPLIQUER=0; MODELES=0
for a in "$@"; do
  case "$a" in
    --appliquer) APPLIQUER=1 ;;
    --modeles) MODELES=1 ;;
    *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
  esac
done
[ "$(id -u)" = 0 ] || { echo "✖ à lancer en root (sudo)" >&2; exit 1; }
faire() { if [ "$APPLIQUER" = 1 ]; then "$@" || true; else printf '  · [simulation] %s\n' "$*"; fi; }
# Effacement limité à une liste fermée de chemins (jamais de variable vide ni de chemin calculé hors liste).
effacer() {
  case "$1" in
    /opt/max|/var/cache/max|/var/lib/caddy|/var/lib/max/modeles) ;;
    *) echo "✖ chemin refusé : $1" >&2; exit 1 ;;
  esac
  if [ -e "$1" ]; then faire rm -r --one-file-system "$1"; fi
}

for s in max-caddy max-passerelle max-moteur; do faire systemctl disable --now "$s.service"; done
command -v docker >/dev/null && faire docker rm -f max-moteur
for s in max-caddy max-passerelle max-moteur; do
  [ -f "/etc/systemd/system/$s.service" ] && faire rm "/etc/systemd/system/$s.service"
done
faire systemctl daemon-reload
if [ -d /etc/max ]; then
  ARCHIVE="/root/max-desinstalle-$(date +%Y%m%d-%H%M%S)"
  faire install -d -m 0700 "$ARCHIVE"
  faire mv /etc/max "$ARCHIVE/etc-max"
fi
effacer /opt/max
effacer /var/cache/max
effacer /var/lib/caddy
[ "$MODELES" = 1 ] && effacer /var/lib/max/modeles
if command -v docker >/dev/null && [ -f "$(dirname "$0")/versions.env" ]; then
  . "$(dirname "$0")/versions.env"
  faire docker rmi "$VLLM_IMAGE"
fi
faire ufw delete allow 80/tcp
faire ufw delete allow 443/tcp
for u in caddy max-moteur max; do id -u "$u" >/dev/null 2>&1 && faire userdel "$u"; done
echo "Fin. Penser à : MAX_PROVIDER=regles sur la recette, retirer l'enregistrement DNS, supprimer ${ARCHIVE:-/root/max-desinstalle-*} quand il n'est plus utile."
