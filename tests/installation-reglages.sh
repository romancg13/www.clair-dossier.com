#!/usr/bin/env bash
# Réglages du client lors d’une reprise ou d’une mise à jour : les lignes réelles des scripts, sans Docker.
# Lancé par tests/installation-sur-site.test.ts depuis la racine du dépôt.
set -euo pipefail
R=$PWD/deploy/sur-site; T=$(mktemp -d "${TMPDIR:-/tmp}/regl.XXXX"); mkdir -p "$T/i/secrets" "$T/l"; trap 'find "$T" -delete' EXIT
eval "$(sed -n '/^charger_instance() {/,/^}/p;/^regler() {/,/^}/p' "$R/commun.sh")"
mourir() { echo "ARRÊT $*"; exit 1; }; dire() { echo "  dit : $*"; }
INSTANCE=$T/i LOT=$T/l
lot() { printf "CD_MODELE_FICHIER='%s'\nCD_MODELE_LIBELLE='x'\nCD_MEM_MOTEUR='%s'\nCD_CONTEXTE='16384'\n" "$1" "$2" > "$LOT/lot.env"; }
montrer() { ( . "$INSTANCE/secrets/instance.env"; echo "$1 -> fichier : $CD_MODELE_FICHIER $CD_MEM_MOTEUR $CD_CONTEXTE port=${CD_PORT:-} gpu=${CD_GPU:-} fils=${CD_FILS:-} capacite=${CD_CAPACITE:-} tls=${CD_TLS:-}" ); }
inst() ( # simule installer.sh : reprise si instance.env existe
  PORT='' GPU='' MEMOIRE='' CONTEXTE='' FILS='' CAPACITE='' CERTIFICAT='' CLE='' NOM=n CLE_SAUVEGARDE=k; eval "${1:-:}"
  nproc() { echo 8; }
  if [ -f "$INSTANCE/secrets/instance.env" ]; then charger_instance; else : > "$INSTANCE/secrets/instance.env"; fi
  eval "$(sed -n '/^PORT="\${PORT:-/,/^regler CD_CAPACITE/p' "$R/installer.sh")" )
maj() ( charger_instance; NOUVELLE=2
  eval "$(sed -n '/^  regler CD_VERSION "\$NOUVELLE"/,/^  else regler CD_MEM/p' "$R/mettre-a-jour.sh")"
  echo "  démarrage : $CD_MODELE_FICHIER $CD_MEM_MOTEUR $CD_CONTEXTE" )
lot 3B 5g; inst; montrer "neuve"
inst 'PORT=8443; GPU=oui; MEMOIRE=7g; CONTEXTE=8192; FILS=4; CAPACITE=1'; montrer "options"
inst; montrer "reprise sans option"
inst 'GPU=non'; montrer "retour au processeur"
lot 3B 6g; maj; montrer "maj même modèle"
lot 14B 13g; maj; montrer "maj autre modèle"
lot 8B 9g; inst; montrer "reprise autre modèle"
