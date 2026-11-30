#!/usr/bin/env bash
# Sauvegarde et restauration de la CONFIGURATION de Max (jamais les modèles : épinglés, ils se retéléchargent).
#
#   sudo MAX_SAUVEGARDE_PHRASE='…' bash sauvegarde.sh sauvegarder [/root/max-config-AAAAMMJJ.tar.gz.enc]
#   sudo MAX_SAUVEGARDE_PHRASE='…' bash sauvegarde.sh restaurer ARCHIVE            (simulation : liste le contenu)
#   sudo MAX_SAUVEGARDE_PHRASE='…' bash sauvegarde.sh restaurer ARCHIVE --appliquer
#
# L'archive contient le jeton et la clé interne : elle est TOUJOURS chiffrée (openssl AES-256-CBC, PBKDF2
# 600 000 itérations) et accompagnée de son empreinte sha256. Phrase de passe ≥ 16 caractères, à garder hors du serveur.
# Restauration sur un serveur neuf : installer.sh --appliquer d'abord (binaires, utilisateurs, modèle), puis restaurer
# (le jeton d'origine revient : le secret de la recette reste valable).
set -Eeuo pipefail
umask 077

ELEMENTS="etc/max etc/systemd/system/max-moteur.service etc/systemd/system/max-passerelle.service etc/systemd/system/max-caddy.service etc/ssh/sshd_config.d/10-max.conf etc/fail2ban/jail.d/max.conf etc/apt/apt.conf.d/20auto-upgrades etc/apt/apt.conf.d/52max-unattended-upgrades etc/ufw/user.rules etc/ufw/user6.rules"
echec() { printf '✖ %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || echec "à lancer en root (sudo)"
[ "${#MAX_SAUVEGARDE_PHRASE}" -ge 16 ] || echec "MAX_SAUVEGARDE_PHRASE absente ou trop courte (16 caractères minimum)"
CHIFFRE="-aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:MAX_SAUVEGARDE_PHRASE"

case "${1:-}" in
  sauvegarder)
    DEST="${2:-/root/max-config-$(date +%Y%m%d-%H%M%S).tar.gz.enc}"
    PRESENTS=""
    for e in $ELEMENTS; do [ -e "/$e" ] && PRESENTS="$PRESENTS $e"; done
    [ -n "$PRESENTS" ] || echec "rien à sauvegarder (Max installé ?)"
    # shellcheck disable=SC2086
    tar -C / -czf - $PRESENTS | openssl enc $CHIFFRE -out "$DEST"
    sha256sum "$DEST" >"$DEST.sha256"
    chmod 0600 "$DEST" "$DEST.sha256"
    echo "✔ sauvegarde chiffrée : $DEST (+ .sha256) — à copier hors du serveur (scp), puis à effacer ici si besoin"
    ;;
  restaurer)
    ARCHIVE="${2:-}"; [ -f "$ARCHIVE" ] || echec "archive introuvable : $ARCHIVE"
    if [ -f "$ARCHIVE.sha256" ]; then sha256sum -c --quiet "$ARCHIVE.sha256" || echec "empreinte sha256 différente : archive altérée"; fi
    T=$(mktemp -d)
    trap 'rm -r --one-file-system "$T"' EXIT
    # shellcheck disable=SC2086
    openssl enc -d $CHIFFRE -in "$ARCHIVE" -out "$T/a.tar.gz" || echec "déchiffrement impossible (phrase de passe ?)"
    echo "Contenu :"; tar -tzf "$T/a.tar.gz" | sed 's/^/  /'
    if [ "${3:-}" != --appliquer ]; then echo "· simulation : ajouter --appliquer pour restaurer"; exit 0; fi
    for u in max max-moteur caddy; do id -u "$u" >/dev/null 2>&1 || echec "utilisateur $u absent : lancer installer.sh --appliquer avant"; done
    systemctl stop max-caddy max-passerelle max-moteur 2>/dev/null || true
    # Seuls les chemins connus sont extraits (aucune traversée possible), propriétaires recalculés sur ce serveur.
    PRESENTS=""
    for e in $ELEMENTS; do tar -tzf "$T/a.tar.gz" "$e" >/dev/null 2>&1 && PRESENTS="$PRESENTS $e"; done
    # shellcheck disable=SC2086
    tar -xzf "$T/a.tar.gz" -C / --no-same-owner $PRESENTS
    chown root:root /etc/max /etc/max/*; chmod 0755 /etc/max
    chown max:max /etc/max/jeton; chown max-moteur:max-moteur /etc/max/cle-amont
    chmod 0600 /etc/max/jeton /etc/max/cle-amont /etc/max/amont.env /etc/max/vllm.env 2>/dev/null || true
    sshd -t || echec "configuration SSH restaurée invalide : corriger /etc/ssh/sshd_config.d/10-max.conf AVANT de fermer la session"
    systemctl reload ssh 2>/dev/null || systemctl restart ssh
    ufw reload >/dev/null || true
    systemctl daemon-reload
    systemctl restart fail2ban max-moteur max-passerelle max-caddy
    echo "✔ configuration restaurée ; contrôler : sudo bash verifier.sh --domaine <domaine>"
    ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
