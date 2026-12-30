#!/usr/bin/env bash
# Sauvegarde chiffrée : base, fichiers et secrets. Rien n'est écrit en clair ; seule la clé privée du client ouvre
# les archives. La façade est suspendue pendant la copie : la base et les fichiers restent d'accord entre eux.
#   sauvegarder.sh [--instance D] [--vers DOSSIER]
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
VERS=''
while [ $# -gt 0 ]; do
  valeur "$1" "${2:-}"
  case "$1" in --instance) INSTANCE="$2" ;; --vers) VERS="$2" ;; *) mourir "option inconnue : $1" ;; esac
  shift 2
done
exiger_outils; charger_instance; verrouiller
D="${VERS:-$INSTANCE/sauvegardes}/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$D.partiel"
AGE="$INSTANCE/lots/$CD_VERSION/age"
chiffrer() { "$AGE" -r "$CD_CLE_SAUVEGARDE" -o "$D.partiel/$1"; }

reprendre() { compose unpause facade >/dev/null 2>&1 || true; }
trap reprendre EXIT
compose pause facade >/dev/null 2>&1 || mourir "façade introuvable : les services doivent être démarrés"
dire "base"
compose exec -T base pg_basebackup -U supabase_admin -h /var/run/postgresql -D - -F tar -X fetch -c fast | chiffrer base.tar.age
dire "fichiers"
# Les attributs « user.* » portent le type de chaque fichier : sans eux, le stockage ne les relit pas.
tar -C "$INSTANCE/donnees" --xattrs --xattrs-include='user.*' --numeric-owner -cf - fichiers facade | chiffrer fichiers.tar.age
reprendre; trap - EXIT
tar -C "$INSTANCE" --numeric-owner --exclude=secrets/comptes -cf - secrets | chiffrer secrets.tar.age
printf 'version=%s\ndate=%s\nadresse=%s\n' "$CD_VERSION" "$(date -u +%FT%TZ)" "$CD_ADRESSE" > "$D.partiel/INFOS"
(cd "$D.partiel" && sha256sum INFOS ./*.age > SHA256SUMS)
mv "$D.partiel" "$D"
dire "sauvegarde : $D ($(du -sh "$D" | cut -f1)). À copier hors de ce serveur."
