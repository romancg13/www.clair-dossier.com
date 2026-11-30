#!/usr/bin/env bash
# Depuis le poste d'administration (le Mac n'est qu'un client SSH : il ne sert jamais Max).
#
#   Serveur existant (une commande) :
#     bash deploy/max-serveur/envoyer.sh ssh root@203.0.113.10 --domaine max.exemple.fr [--email a@exemple.fr] [--appliquer]
#     (utilisateur non root : ubuntu@… → sudo est utilisé à distance)
#   Serveur à créer (fichier « user-data » à coller dans la console de l'hébergeur) :
#     bash deploy/max-serveur/envoyer.sh cloud-init --domaine max.exemple.fr --cle-ssh ~/.ssh/id_ed25519.pub [--email …] [--limite OCTETS] > user-data.yaml
#     (refusé au-delà de 32 Kio, limite d'Oracle Cloud et de Hetzner : y préférer le mode ssh)
#
# Options transmises à installer.sh (valeurs contrôlées) : --email --moteur --modele --ip-autorisees.
set -Eeuo pipefail
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RACINE="$(cd "$ICI/../.." && pwd)"
echec() { printf '✖ %s\n' "$*" >&2; exit 1; }
aide() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; }

MODE="${1:-}"; [ $# -gt 0 ] && shift
CIBLE=""
if [ "$MODE" = ssh ]; then CIBLE="${1:-}"; [ $# -gt 0 ] && shift; fi
DOMAINE=""; CLE_SSH=""; APPLIQUER=""; OPTIONS=""; LIMITE=32768
while [ $# -gt 0 ]; do
  case "$1" in
    --domaine) DOMAINE="${2:-}"; shift ;;
    --cle-ssh) CLE_SSH="${2:-}"; shift ;;
    --appliquer) APPLIQUER="--appliquer" ;;
    --limite) LIMITE="${2:-}"; shift; printf '%s' "$LIMITE" | grep -Eq '^[0-9]{4,8}$' || echec "--limite : nombre d'octets" ;;
    --email|--moteur|--modele|--ip-autorisees)
      printf '%s' "${2:-}" | grep -Eq '^[A-Za-z0-9@._,:/+-]{1,200}$' || echec "valeur refusée pour $1"
      OPTIONS="$OPTIONS $1 ${2:-}"; shift ;;
    *) aide >&2; echec "option inconnue : $1" ;;
  esac
  shift
done
printf '%s' "$DOMAINE" | grep -Eq '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' || echec "--domaine requis (minuscules, ex. max.exemple.fr)"

paquet() { # construit le paquet dans un dossier temporaire et affiche son chemin
  local t
  t=$(mktemp -d "${TMPDIR:-/tmp}/max-paquet.XXXXXX")
  mkdir "$t/max-paquet"
  cp "$ICI"/installer.sh "$ICI"/config.mjs "$ICI"/versions.env "$ICI"/verifier.sh "$ICI"/sauvegarde.sh \
     "$ICI"/rotation-jeton.sh "$ICI"/desinstaller.sh "$RACINE/scripts/max-souverain/passerelle.mjs" "$t/max-paquet/"
  COPYFILE_DISABLE=1 tar -C "$t" -cJf "$t/paquet.tar.gz" max-paquet # xz : le plus compact (user-data limité)
  printf '%s\n' "$t/paquet.tar.gz"
}

case "$MODE" in
  ssh)
    printf '%s' "$CIBLE" | grep -Eq '^[a-z_][a-z0-9_-]*@[A-Za-z0-9.:-]+$' || echec "cible SSH attendue : utilisateur@hote"
    P=$(paquet)
    SUDO=""; [ "${CIBLE%%@*}" = root ] || SUDO="sudo"
    scp -q "$P" "$CIBLE:max-paquet.tar.gz"
    # shellcheck disable=SC2029
    ssh -t "$CIBLE" "tar -xJf max-paquet.tar.gz && $SUDO bash max-paquet/installer.sh --domaine $DOMAINE$OPTIONS $APPLIQUER"
    rm -r "$(dirname "$P")"
    ;;
  cloud-init)
    [ -f "$CLE_SSH" ] || echec "--cle-ssh : fichier de clé PUBLIQUE requis (ex. ~/.ssh/id_ed25519.pub)"
    CLE=$(head -1 "$CLE_SSH")
    printf '%s' "$CLE" | grep -Eq '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-[a-z0-9-]+|sk-[a-z0-9@.-]+) [A-Za-z0-9+/=]+( [A-Za-z0-9@._-]*)?$' || echec "clé publique SSH illisible (jamais la clé privée)"
    P=$(paquet)
    B64=$(base64 <"$P" | tr -d '\n')
    rm -r "$(dirname "$P")"
    # Remplacement hors des lignes de commentaire (le modèle cite les marqueurs dans son en-tête).
    SORTIE=$(sed -e "/^[^#]/s|__CLE_SSH__|\"$CLE\"|" -e "/^[^#]/s|__DOMAINE__|$DOMAINE|" -e "/^[^#]/s|__OPTIONS__|${OPTIONS# }|" -e "/^[^#]/s|__PAQUET_B64__|$B64|" "$ICI/cloud-init.yaml")
    TAILLE=$(printf '%s' "$SORTIE" | wc -c | tr -d ' ')
    # Oracle Cloud et Hetzner limitent « user-data » à 32 Kio : au-delà, la création échouerait sans le dire clairement.
    [ "$TAILLE" -le "$LIMITE" ] || echec "user-data de $TAILLE octets > $LIMITE (limite de l'hébergeur) : créer le serveur avec la seule clé SSH puis « envoyer.sh ssh », ou --limite N si l'hébergeur accepte davantage"
    printf '%s\n' "$SORTIE"
    ;;
  *) aide; exit 2 ;;
esac
