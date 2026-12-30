#!/usr/bin/env bash
# Met à jour l'instance vers le lot où se trouve ce script ; en cas d'échec, revient seul à la version précédente.
#   mettre-a-jour.sh [--instance D]              depuis le NOUVEAU lot
#   mettre-a-jour.sh [--instance D] --retour     revient à la version précédente et à la base d'avant la mise à
#                                                jour : ce qui a été saisi depuis est mis de côté, pas repris
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
RETOUR=non
while [ $# -gt 0 ]; do
  [ "$1" != --retour ] || { RETOUR=oui; shift; continue; }
  valeur "$1" "${2:-}"
  case "$1" in --instance) INSTANCE="$2" ;; *) mourir "option inconnue : $1" ;; esac
  shift 2
done
exiger_outils; charger_instance; verrouiller
TEMOIN="$INSTANCE/donnees/base-precedente"   # copie à froid de la base ; TEMOIN.version = sa version

revenir() {
  [ -f "$TEMOIN.version" ] || mourir "aucune version précédente à reprendre"
  local v; v="$(cat "$TEMOIN.version")"
  dire "retour à la version $v"
  arreter_tout
  mv "$INSTANCE/donnees/base" "$INSTANCE/donnees/base-ecartee-$(date -u +%Y%m%dT%H%M%SZ)"
  mv "$TEMOIN" "$INSTANCE/donnees/base"; mv "$TEMOIN.version" "$INSTANCE/donnees/derniere-version-reprise"
  mv "$TEMOIN.env" "$INSTANCE/secrets/instance.env"
  charger_instance
  poser_application
  demarrer_tout
  "$INSTANCE/lots/$CD_VERSION/verifier.sh" --instance "$INSTANCE"
  dire "version $v en service"
}
if [ "$RETOUR" = oui ]; then revenir; exit 0; fi

NOUVELLE="$(cat "$LOT/VERSION")"; ANCIENNE="$CD_VERSION"
[ "$NOUVELLE" != "$ANCIENNE" ] || mourir "version $NOUVELLE déjà installée"
[ ! -e "$TEMOIN.version" ] || mourir "une base précédente existe déjà ($TEMOIN) : la déplacer hors de l'instance après contrôle"
controler_lot
[ "$(df -Pk "$INSTANCE" | awk 'NR==2{print $4}')" -gt $(($(du -sk "$INSTANCE/donnees" | cut -f1) * 2 + $(du -sk "$LOT" | cut -f1) * 2)) ] || mourir "place insuffisante pour la sauvegarde et la copie de la base"
"$INSTANCE/lots/$ANCIENNE/sauvegarder.sh" --instance "$INSTANCE"
poser_lot
arreter_tout
dire "copie de la base pour le retour arrière"
[ ! -e "$TEMOIN" ] || find "$TEMOIN" -delete
cp -a --reflink=auto "$INSTANCE/donnees/base" "$TEMOIN"
cp -p "$INSTANCE/secrets/instance.env" "$TEMOIN.env"
echo "$ANCIENNE" > "$TEMOIN.version"

# Sous-processus : tout échec ramène ici, puis à la version précédente. Pas dans un « if » : « set -e » y serait ignoré.
set +e
(
  set -e
  regler CD_VERSION "$NOUVELLE"; modele="$CD_MODELE_FICHIER"
  # shellcheck source=/dev/null
  . "$LOT/lot.env"
  regler CD_MODELE_FICHIER "$CD_MODELE_FICHIER"; regler CD_MODELE_LIBELLE "$CD_MODELE_LIBELLE"
  # Même modèle : la mémoire et le contexte en place, que le lot vient de masquer. Autre modèle : ceux du lot.
  if [ "$modele" = "$CD_MODELE_FICHIER" ]; then charger_instance
  else regler CD_MEM_MOTEUR "$CD_MEM_MOTEUR"; regler CD_CONTEXTE "$CD_CONTEXTE"; dire "nouveau modèle : mémoire du moteur $CD_MEM_MOTEUR, contexte $CD_CONTEXTE"; fi
  poser_application
  demarrer_base; demarrer_socle; appliquer_base; demarrer_tout
  "$LOT/verifier.sh" --instance "$INSTANCE"
)
issue=$?
set -e
if [ "$issue" = 0 ]; then dire "version $NOUVELLE en service ; retour possible : mettre-a-jour.sh --retour"
else
  charger_instance
  revenir
  mourir "mise à jour abandonnée, version $ANCIENNE rétablie"
fi
