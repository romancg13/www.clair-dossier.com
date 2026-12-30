#!/usr/bin/env bash
# Prépare, sur une machine CONNECTÉE (Linux, Docker), le lot à installer sans Internet chez le client.
# Le lot ne contient ni secret, ni adresse de client : le même lot sert à plusieurs installations.
set -euo pipefail
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
mourir() { printf 'ARRÊT : %s\n' "$*" >&2; exit 1; }
dire() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*"; }
aide() { cat <<'A'
./construire-lot.sh --version 2026.12.30 --sortie /tmp/lot
  --modele 3b|8b|14b        défaut 8b (voir MODELES.md)
  --modele-fichier F        fichier GGUF déjà téléchargé (son empreinte est contrôlée)
  --architecture amd64|arm64  défaut : celle de cette machine
  --gpu                     ajoute l'image du moteur pour carte NVIDIA
  --arbre-courant           construit les fichiers présents au lieu du dernier commit (essai)
A
}
VERSION='' SORTIE='' MODELE=8b FICHIER='' GPU=non COURANT=non ARCHI="$(uname -m)"
case "$ARCHI" in x86_64) ARCHI=amd64 ;; aarch64) ARCHI=arm64 ;; esac
while [ $# -gt 0 ]; do
  case "$1" in --gpu) GPU=oui; shift; continue ;; --arbre-courant) COURANT=oui; shift; continue ;; -h | --aide) aide; exit 0 ;; esac
  [ -n "${2:-}" ] || mourir "$1 : valeur attendue"
  case "$1" in
    --version) VERSION="$2" ;; --sortie) SORTIE="$2" ;; --modele) MODELE="$2" ;; --modele-fichier) FICHIER="$2" ;; --architecture) ARCHI="$2" ;;
    *) aide >&2; mourir "option inconnue : $1" ;;
  esac
  shift 2
done
[[ "$VERSION" =~ ^[0-9][0-9A-Za-z.-]{0,40}$ ]] || mourir "--version : 2026.12.30 par exemple"
[[ "$ARCHI" =~ ^(amd64|arm64)$ ]] || mourir "--architecture : amd64 ou arm64"
[ -n "$SORTIE" ] || mourir "--sortie : dossier attendu"
for o in docker curl tar sha256sum; do command -v "$o" >/dev/null || mourir "outil manquant : $o"; done
# shellcheck source=/dev/null
. "$ICI/versions.env"
# Mémoire mesurée ou estimée : voir README.md. Contexte : jetons par requête.
case "$MODELE" in
  3b) REV="$MODELE_3B_REV" SHA="$MODELE_3B_SHA256" MEM=5g ;;
  8b) REV="$MODELE_8B_REV" SHA="$MODELE_8B_SHA256" MEM=9g ;;
  14b) REV="$MODELE_14B_REV" SHA="$MODELE_14B_SHA256" MEM=13g ;;
  *) mourir "--modele : 3b, 8b ou 14b" ;;
esac
TAILLE="$(tr '[:lower:]' '[:upper:]' <<<"$MODELE")"
GGUF="Ministral-3-$TAILLE-Instruct-2512-Q4_K_M.gguf"

L="$SORTIE/clairdossier-$VERSION-$ARCHI"
[ ! -e "$L" ] || mourir "$L existe déjà"
mkdir -p "$L/modeles" "$L/application" "$L/migrations"
SRC="$(mktemp -d)"; trap 'find "$SRC" -delete' EXIT
DEPOT="$(cd "$ICI/../.." && pwd -P)"
dire "source"
if [ "$COURANT" = oui ]; then
  tar -C "$DEPOT" --exclude=node_modules --exclude='.env*' --exclude='./.*' --exclude=./dist --exclude=./mobile --exclude=./docs -cf - . | tar -C "$SRC" -xf -
else
  git -C "$DEPOT" archive HEAD | tar -C "$SRC" -xf -
fi

construire() { docker buildx build --quiet --provenance=false --platform "linux/$ARCHI" "$@"; }
dire "application"
construire --build-arg SOCLE_NODE="$SOCLE_NODE" -f "$SRC/deploy/sur-site/application/Dockerfile" --output "type=local,dest=$L/application" "$SRC"
dire "fonctions"
construire --build-arg SOCLE_DENO="$SOCLE_DENO" -f "$SRC/deploy/sur-site/fonctions/Dockerfile" --load -t "clairdossier/fonctions:$VERSION" "$SRC" >/dev/null
dire "lecture des scans"
construire --build-arg SOCLE_DEBIAN="$SOCLE_DEBIAN" -f "$SRC/deploy/sur-site/ocr/Dockerfile" --load -t "clairdossier/ocr:$VERSION" "$SRC" >/dev/null

IMAGES=("clairdossier/fonctions:$VERSION" "clairdossier/ocr:$VERSION")
retenir() { # nom local, image@empreinte : Docker refuse un contenu dont l'empreinte diffère
  dire "image $1"
  docker pull --quiet --platform "linux/$ARCHI" "${2%%:*}@${2##*@}" >/dev/null
  docker tag "${2%%:*}@${2##*@}" "clairdossier/$1:$VERSION"
  IMAGES+=("clairdossier/$1:$VERSION")
}
retenir base "$IMAGE_BASE"; retenir auth "$IMAGE_AUTH"; retenir api "$IMAGE_API"; retenir stockage "$IMAGE_STOCKAGE"
retenir facade "$IMAGE_FACADE"; retenir moteur "$IMAGE_MOTEUR"
[ "$GPU" = non ] || retenir moteur-gpu "$IMAGE_MOTEUR_GPU"
dire "archive des images"
docker save --platform "linux/$ARCHI" -o "$L/images.tar" "${IMAGES[@]}"

dire "modèle $GGUF"
if [ -n "$FICHIER" ]; then cp "$FICHIER" "$L/modeles/$GGUF"
else curl -fL --retry 5 -C - -o "$L/modeles/$GGUF" "https://huggingface.co/mistralai/Ministral-3-$TAILLE-Instruct-2512-GGUF/resolve/$REV/$GGUF"; fi
echo "$SHA  $L/modeles/$GGUF" | sha256sum --quiet --strict -c - || mourir "modèle : empreinte différente"

dire "outil de chiffrement age"
curl -fsSL --retry 5 -o "$SRC/age.tar.gz" "https://github.com/FiloSottile/age/releases/download/$AGE_VERSION/age-$AGE_VERSION-linux-$ARCHI.tar.gz"
case "$ARCHI" in amd64) S="$AGE_SHA256_AMD64" ;; arm64) S="$AGE_SHA256_ARM64" ;; esac
echo "$S  $SRC/age.tar.gz" | sha256sum --quiet --strict -c - || mourir "age : empreinte différente"
tar -xzf "$SRC/age.tar.gz" -O age/age > "$L/age"

O="$SRC/deploy/sur-site"
cp "$O"/*.sh "$O"/*.yml "$O"/*.md "$O/versions.env" "$O/verifier.py" "$L/"
cp -r "$O/facade" "$O/sql" "$L/"
# Les migrations hébergées nomment des comptes réels : aucune adresse ne part chez un autre client.
for f in "$SRC"/supabase/migrations/*.sql; do
  sed -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/aucun-compte@exemple.invalid/g' "$f" > "$L/migrations/$(basename "$f")"
done
echo "$VERSION" > "$L/VERSION"; echo "$ARCHI" > "$L/ARCHITECTURE"
printf "CD_MODELE_FICHIER='%s'\nCD_MODELE_LIBELLE='Ministral 3 %s Instruct (Mistral AI)'\nCD_MEM_MOTEUR='%s'\nCD_CONTEXTE='16384'\n" "$GGUF" "$TAILLE" "$MEM" > "$L/lot.env"
chmod 755 "$L"/*.sh "$L/age"
dire "empreintes"
(cd "$L" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
tar -C "$SORTIE" -cf "$L.tar" "$(basename "$L")"
(cd "$SORTIE" && sha256sum "$(basename "$L").tar" > "$(basename "$L").tar.sha256")
dire "lot prêt : $L.tar ($(du -h "$L.tar" | cut -f1)) ; transmettre son empreinte par un autre canal"
