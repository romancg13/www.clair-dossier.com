#!/usr/bin/env bash
# Restaure une sauvegarde, sur le même serveur ou sur un serveur neuf (depuis le lot de la même version).
# Les données en place sont mises de côté, jamais effacées.
#   restaurer.sh --sauvegarde DOSSIER --identite FICHIER_CLE_PRIVEE [--instance D] [--volume-non-chiffre-essai]
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
S='' IDENTITE='' ESSAI=non
while [ $# -gt 0 ]; do
  [ "$1" != --volume-non-chiffre-essai ] || { ESSAI=oui; shift; continue; }
  valeur "$1" "${2:-}"
  case "$1" in --instance) INSTANCE="$2" ;; --sauvegarde) S="$2" ;; --identite) IDENTITE="$2" ;; *) mourir "option inconnue : $1" ;; esac
  shift 2
done
exiger_outils
[ -f "$S/SHA256SUMS" ] || mourir "--sauvegarde : dossier de sauvegarde attendu"
[ -f "$IDENTITE" ] || mourir "--identite : clé privée age attendue"
(cd "$S" && sha256sum --quiet --strict -c SHA256SUMS) || mourir "sauvegarde incomplète ou modifiée"
VERSION="$(sed -n 's/^version=//p' "$S/INFOS")"
[ "$VERSION" = "$(cat "$LOT/VERSION")" ] || mourir "sauvegarde de la version $VERSION : lancer restaurer.sh depuis ce lot"
mkdir -p "$INSTANCE"; chmod 755 "$INSTANCE"
volume_chiffre "$INSTANCE" || [ "$ESSAI" = oui ] || mourir "$INSTANCE n'est pas sur un volume chiffré (LUKS)"
verrouiller; exiger_projet_libre

N="$INSTANCE/restauration"; [ ! -e "$N" ] || mourir "$N existe déjà : restauration interrompue à examiner"
mkdir -p "$N/base"
dire "déchiffrement et contrôle"
ouvrir() { "$LOT/age" -d -i "$IDENTITE" "$S/$1"; }
ouvrir secrets.tar.age | tar -C "$N" --numeric-owner -xpf -
ouvrir fichiers.tar.age | tar -C "$N" --xattrs --xattrs-include='user.*' --numeric-owner -xpf -
ouvrir base.tar.age | tar -C "$N/base" --numeric-owner -xpf -
# Le manifeste sort de pg_basebackup avec un propriétaire arbitraire (2048) : tout est rendu à la base.
chown -R "$UID_BASE" "$N/base"; chmod 700 "$N/base"
if [ -f "$LOT/images.tar" ]; then controler_lot; poser_lot; fi
docker run --rm --network none --read-only --user "$UID_BASE" --cap-drop ALL -v "$N/base:/b:ro" "clairdossier/base:$VERSION" pg_verifybackup -q /b || mourir "base restaurée non conforme à son manifeste"

if [ -f "$INSTANCE/secrets/instance.env" ]; then
  charger_instance; arreter_tout
  DE_COTE="$INSTANCE/avant-restauration-$(date -u +%Y%m%dT%H%M%SZ)"; mkdir "$DE_COTE"
  mv "$INSTANCE/donnees" "$INSTANCE/secrets" "$DE_COTE/"
  dire "données précédentes gardées dans $DE_COTE"
fi
mkdir -p "$INSTANCE/donnees"; chmod 711 "$INSTANCE/donnees"
mv "$N/base" "$N/fichiers" "$N/facade" "$INSTANCE/donnees/"; mv "$N/secrets" "$INSTANCE/secrets"; rmdir "$N"
charger_instance
regler CD_INSTANCE "$INSTANCE"
poser_application
demarrer_base; demarrer_socle; demarrer_tout; publier_certificat

dire "contrôle : chaque pièce enregistrée a son fichier"
manque=0 total=0
while IFS='|' read -r chemin taille; do
  total=$((total + 1))
  [ "$(stat -c %s "$INSTANCE/donnees/fichiers/$chemin" 2>/dev/null || echo absent)" = "$taille" ] || manque=$((manque + 1))
done < <(psql_admin -At -F'|' -c "select 'fichiers/local/' || bucket_id || '/' || name || '/' || version, metadata->>'size' from storage.objects")
dire "$total pièce(s) contrôlée(s), $manque manquante(s) ou de taille différente"
"$LOT/verifier.sh" --instance "$INSTANCE"
[ "$manque" = 0 ] || mourir "des fichiers manquent dans la sauvegarde"
dire "restauration terminée"
