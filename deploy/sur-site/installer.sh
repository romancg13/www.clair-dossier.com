#!/usr/bin/env bash
# Installe ClairDossier sur ce serveur, sans connexion à Internet. Relançable : reprend sans refaire les secrets.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"

aide() { cat <<'A'
sudo ./installer.sh --nom dossiers.cabinet.lan --courriel titulaire@cabinet.fr --cle-sauvegarde client.pub
  --nom NOM                 nom du serveur sur le réseau du client (sans https://)
  --courriel ADRESSE        premier compte, titulaire de l'organisation
  --cle-sauvegarde F        fichier de la clé PUBLIQUE age du client ; la clé privée reste chez lui, hors de ce serveur
  --instance DOSSIER        défaut /var/lib/clairdossier (volume chiffré)
  --port PORT               défaut 443
  --certificat F --cle F    certificat (chaîne complète) et clé du client ; sinon autorité interne de la façade
  --gpu                     carte NVIDIA (lot construit avec --gpu) ; --sans-gpu pour revenir au processeur
  --memoire-moteur 8g  --contexte 16384  --fils 8  --capacite 2
  --volume-non-chiffre-essai  accepte un volume non chiffré : ESSAI avec données fictives seulement
A
}

NOM='' COURRIEL='' CLE_SAUVEGARDE='' PORT='' CERTIFICAT='' CLE='' GPU='' MEMOIRE='' CONTEXTE='' FILS='' CAPACITE='' ESSAI=non
while [ $# -gt 0 ]; do
  case "$1" in
    --gpu) GPU=oui; shift; continue ;;
    --sans-gpu) GPU=non; shift; continue ;;
    --volume-non-chiffre-essai) ESSAI=oui; shift; continue ;;
    --aide | -h) aide; exit 0 ;;
  esac
  valeur "$1" "${2:-}"
  case "$1" in
    --nom) NOM="$2" ;;
    --courriel) COURRIEL="$2" ;;
    --cle-sauvegarde) CLE_SAUVEGARDE="$2" ;;
    --instance) INSTANCE="$2" ;;
    --port) PORT="$2" ;;
    --certificat) CERTIFICAT="$2" ;;
    --cle) CLE="$2" ;;
    --memoire-moteur) MEMOIRE="$2" ;;
    --contexte) CONTEXTE="$2" ;;
    --fils) FILS="$2" ;;
    --capacite) CAPACITE="$2" ;;
    *) aide >&2; mourir "option inconnue : $1" ;;
  esac
  shift 2
done

exiger_outils
perl -MDigest::SHA -e1 2>/dev/null || mourir "perl (avec Digest::SHA) manquant"
[[ "$INSTANCE" =~ ^/[A-Za-z0-9._/-]+$ ]] || mourir "--instance : chemin absolu sans espace attendu"
[[ "$NOM" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || mourir "--nom : nom de serveur attendu (lettres minuscules, chiffres, points, tirets)"
[[ "$COURRIEL" =~ ^[^[:space:]@\']+@[^[:space:]@\']+\.[^[:space:]@\']+$ ]] || mourir "--courriel : adresse attendue"
[ ! -f "$CLE_SAUVEGARDE" ] || CLE_SAUVEGARDE="$(grep -v '^#' "$CLE_SAUVEGARDE")"
[[ "$CLE_SAUVEGARDE" =~ ^age1[a-z0-9]{58,2100}$ ]] || mourir "--cle-sauvegarde : clé PUBLIQUE age attendue (voir README.md, « Clé de sauvegarde »)"
[[ "$PORT" =~ ^[0-9]{0,5}$ ]] || mourir "--port invalide"
[[ "$CONTEXTE$FILS$CAPACITE" =~ ^[0-9]*$ ]] || mourir "--contexte, --fils, --capacite : nombres attendus"
[ -z "$MEMOIRE" ] || [[ "$MEMOIRE" =~ ^[0-9]+[mg]$ ]] || mourir "--memoire-moteur : 8g ou 8000m"
[ -z "$CERTIFICAT$CLE" ] || { [ -f "$CERTIFICAT" ] && [ -f "$CLE" ]; } || mourir "--certificat et --cle vont ensemble"

mkdir -p "$INSTANCE"; chmod 755 "$INSTANCE"
if volume_chiffre "$INSTANCE"; then dire "volume chiffré : oui"
elif [ "$ESSAI" = oui ]; then dire "ATTENTION : volume NON chiffré, accepté pour un essai avec des données fictives"
else mourir "$INSTANCE n'est pas sur un volume chiffré (LUKS). Voir README.md, « Volume chiffré »."; fi
verrouiller; exiger_projet_libre
controler_lot

VERSION="$(cat "$LOT/VERSION")"
if [ -f "$INSTANCE/secrets/instance.env" ]; then
  charger_instance
  [ "$CD_VERSION" = "$VERSION" ] || mourir "version $CD_VERSION déjà installée : utiliser mettre-a-jour.sh"
  dire "reprise de l'installation existante : secrets conservés"
else
  besoin=$(($(du -sk "$LOT" | cut -f1) * 2 + 10 * 1024 * 1024))
  [ "$(df -Pk "$INSTANCE" | awk 'NR==2{print $4}')" -gt "$besoin" ] || mourir "place insuffisante : $((besoin / 1024 / 1024)) Go libres attendus"
  dire "création des secrets"
  mkdir -p "$INSTANCE/secrets/tls"
  : > "$INSTANCE/secrets/instance.env"
  hex() { openssl rand -hex "$1"; }
  b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
  regler CD_VERSION "$VERSION"
  regler CD_INSTANCE "$INSTANCE"
  regler CD_JWT "$(hex 32)"
  # Clés de service : jetons signés par le secret de l'instance, valables dix ans.
  jeton() {
    local t; t="$(printf '{"alg":"HS256","typ":"JWT"}' | b64url).$(printf '{"role":"%s","iss":"clairdossier","iat":%s,"exp":%s}' "$1" "$(date +%s)" "$(($(date +%s) + 315360000))" | b64url)"
    # Clé HMAC lue par un fichier : jamais dans la liste des processus.
    printf '%s.%s' "$t" "$(printf '%s' "$t" | CD_JWT="$CD_JWT" perl -MDigest::SHA=hmac_sha256 -0777 -ne 'print hmac_sha256($_, $ENV{CD_JWT})' | b64url)"
  }
  regler CD_CLE_PUBLIQUE "$(jeton anon)"
  regler CD_CLE_SERVICE "$(jeton service_role)"
  regler CD_JETON_MOTEUR "$(hex 32)"
  for m in BASE AUTH API STOCKAGE; do regler "CD_MDP_$m" "$(hex 24)"; done
  hex 32 > "$INSTANCE/secrets/cle-base"
fi

PORT="${PORT:-${CD_PORT:-443}}"; GPU="${GPU:-${CD_GPU:-non}}"
regler CD_NOM "$NOM"
regler CD_PORT "$PORT"
regler CD_ADRESSE "https://$NOM$([ "$PORT" = 443 ] || printf ':%s' "$PORT")"
regler CD_CLE_SAUVEGARDE "$CLE_SAUVEGARDE"
regler CD_GPU "$GPU"
if [ -n "$CERTIFICAT" ]; then
  cp "$CERTIFICAT" "$INSTANCE/secrets/tls/certificat.pem"; cp "$CLE" "$INSTANCE/secrets/tls/cle.pem"
  regler CD_TLS "/tls/certificat.pem /tls/cle.pem"
else
  regler CD_TLS "${CD_TLS:-internal}"
fi
# Reprise avec le même modèle : les réglages en place priment sur ceux du lot, une option de la commande sur les deux.
modele="${CD_MODELE_FICHIER:-}" contexte="${CD_CONTEXTE:-}" memoire="${CD_MEM_MOTEUR:-}"
# shellcheck source=/dev/null
. "$LOT/lot.env"
if [ "$modele" = "$CD_MODELE_FICHIER" ]; then CONTEXTE="${CONTEXTE:-$contexte}"; MEMOIRE="${MEMOIRE:-$memoire}"; fi
for v in CD_MODELE_FICHIER CD_MODELE_LIBELLE; do regler "$v" "${!v}"; done
regler CD_CONTEXTE "${CONTEXTE:-${CD_CONTEXTE:-16384}}"
regler CD_MEM_MOTEUR "${MEMOIRE:-${CD_MEM_MOTEUR:?}}"
regler CD_FILS "${FILS:-${CD_FILS:-$(nproc)}}"
regler CD_CAPACITE "${CAPACITE:-${CD_CAPACITE:-2}}"

poser_lot
for d in base fichiers facade; do mkdir -p "$INSTANCE/donnees/$d"; done
chmod 711 "$INSTANCE/secrets" "$INSTANCE/donnees"
chown "$UID_BASE" "$INSTANCE/donnees/base" "$INSTANCE/secrets/cle-base"; chmod 400 "$INSTANCE/secrets/cle-base"
chown "$UID_SERVICES" "$INSTANCE/donnees/fichiers" "$INSTANCE/donnees/facade"
chown -R "$UID_SERVICES" "$INSTANCE/secrets/tls"
poser_application

dire "création de la base"
demarrer_base
printf "alter role authenticator password '%s';\nalter role supabase_auth_admin password '%s';\nalter role supabase_storage_admin password '%s';\n" "$CD_MDP_API" "$CD_MDP_AUTH" "$CD_MDP_STOCKAGE" | psql_admin
demarrer_socle
appliquer_base
demarrer_tout
# Certificat remplacé au même chemin : Docker ne voit aucun changement et la façade garderait l'ancien en mémoire.
[ -z "$CERTIFICAT" ] || compose up -d --wait --force-recreate --no-deps facade >/dev/null 2>&1 || mourir "la façade ne redémarre pas avec ce certificat"

if [ "$(psql_admin -At -c 'select count(*) from auth.users')" = 0 ]; then "$LOT/compte.sh" --instance "$INSTANCE" titulaire "$COURRIEL"; fi
publier_certificat
"$LOT/verifier.sh" --instance "$INSTANCE"
dire "installation terminée : $CD_ADRESSE"
