# Fonctions communes aux scripts d'exploitation (chargé par « . commun.sh », jamais exécuté seul).
# Instance = dossier du client : secrets/ (600), donnees/, modeles/, application/, lots/<version>/, sauvegardes/.
umask 077
LOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
INSTANCE="${CLAIRDOSSIER_INSTANCE:-/var/lib/clairdossier}"
# Services et compte qui possède leurs fichiers.
UID_BASE=100:101
UID_SERVICES=1000:1000

dire() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*"; }
mourir() { printf 'ARRÊT : %s\n' "$*" >&2; exit 1; }
valeur() { [ $# -ge 2 ] && [ -n "$2" ] || mourir "$1 : valeur attendue"; }

exiger_outils() {
  [ "$(uname -s)" = Linux ] || mourir "serveur Linux attendu"
  [ "$(id -u)" = 0 ] || mourir "à lancer avec les droits d'administration (sudo)"
  local o
  for o in docker openssl tar sha256sum findmnt lsblk flock iptables systemctl; do command -v "$o" >/dev/null || mourir "outil manquant : $o"; done
  docker compose version >/dev/null 2>&1 || mourir "Docker Compose (extension « docker compose ») manquant"
  docker info >/dev/null 2>&1 || mourir "le service Docker ne répond pas"
}

# Un seul script d'exploitation à la fois sur une instance.
verrouiller() {
  [ -z "${CD_VERROU:-}" ] || return 0
  exec 9>"$INSTANCE/verrou"
  flock -n 9 || mourir "une autre opération est en cours sur cette instance"
  export CD_VERROU=1
}

charger_instance() {
  [ -f "$INSTANCE/secrets/instance.env" ] || mourir "aucune installation dans $INSTANCE"
  set -a
  # shellcheck source=/dev/null
  . "$INSTANCE/secrets/instance.env"
  set +a
}

# Remplace ou ajoute une ligne NOM='valeur' de instance.env.
regler() {
  local f="$INSTANCE/secrets/instance.env"
  case "$2" in *"'"* | *$'\n'*) mourir "valeur refusée pour $1" ;; esac
  { grep -v "^$1=" "$f" 2>/dev/null || true; printf "%s='%s'\n" "$1" "$2"; } > "$f.nouveau"
  mv "$f.nouveau" "$f"
  export "$1=$2"
}

compose() {
  local l="$INSTANCE/lots/$CD_VERSION"
  local fichiers=(-f "$l/compose.yml")
  [ "${CD_GPU:-non}" = oui ] && fichiers+=(-f "$l/compose.gpu.yml")
  docker compose --env-file "$INSTANCE/secrets/instance.env" --project-directory "$l" "${fichiers[@]}" "$@" 9>&-
}
psql_admin() { compose exec -T base psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -h /var/run/postgresql -d postgres "$@"; }

controler_lot() {
  dire "contrôle des empreintes du lot"
  (cd "$LOT" && sha256sum --quiet --strict -c SHA256SUMS) || mourir "lot incomplet ou modifié"
  local a; a="$(uname -m)"; case "$a" in x86_64) a=amd64 ;; aarch64) a=arm64 ;; esac
  [ "$a" = "$(cat "$LOT/ARCHITECTURE")" ] || mourir "ce lot est fait pour $(cat "$LOT/ARCHITECTURE"), le serveur est en $a"
}

# Images, modèle et fichiers du lot copiés dans l'instance ; le lot précédent y reste pour le retour arrière.
poser_lot() {
  local v; v="$(cat "$LOT/VERSION")"
  dire "chargement des images"
  docker load -q -i "$LOT/images.tar" >/dev/null
  local m; m="$(sed -n "s/^CD_MODELE_FICHIER='\(.*\)'$/\1/p" "$LOT/lot.env")"
  mkdir -p "$INSTANCE/lots" "$INSTANCE/modeles"
  if [ ! -f "$INSTANCE/modeles/$m" ]; then
    dire "copie du modèle"
    cp "$LOT/modeles/$m" "$INSTANCE/modeles/$m.partiel" && mv "$INSTANCE/modeles/$m.partiel" "$INSTANCE/modeles/$m"
  fi
  chmod 755 "$INSTANCE/modeles"; chmod 644 "$INSTANCE/modeles/$m"
  if [ "$LOT" != "$INSTANCE/lots/$v" ]; then
    mkdir -p "$INSTANCE/lots/$v"
    tar -C "$LOT" --exclude=./images.tar --exclude=./modeles -cf - . | tar -C "$INSTANCE/lots/$v" -xf -
  fi
  chmod 755 "$INSTANCE/lots/$v" "$INSTANCE/lots/$v/facade" "$INSTANCE/lots/$v/sql"; chmod 644 "$INSTANCE/lots/$v/facade/Caddyfile" "$INSTANCE/lots/$v/sql/pg_hba.conf"
}

# Adresse et clé publique de l'instance inscrites dans une copie neuve de l'application.
poser_application() {
  local n="$INSTANCE/application.nouveau" a="$INSTANCE/application"
  [ ! -e "$n" ] || find "$n" -delete
  cp -r "$INSTANCE/lots/$CD_VERSION/application" "$n"
  grep -rlE 'adresse-instance\.invalid|CLE_PUBLIQUE_INSTANCE' "$n" | while IFS= read -r f; do
    sed -i -e "s#https://adresse-instance\.invalid#$CD_ADRESSE#g" -e "s#wss://adresse-instance\.invalid#wss://${CD_ADRESSE#https://}#g" -e "s#CLE_PUBLIQUE_INSTANCE#$CD_CLE_PUBLIQUE#g" "$f"
  done
  ! grep -rqE 'adresse-instance\.invalid|CLE_PUBLIQUE_INSTANCE' "$n" || mourir "application : adresse ou clé non inscrite"
  chmod -R a+rX "$n"
  # Le dossier est monté dans la façade : son contenu change, pas le dossier lui-même.
  mkdir -p "$a"; chmod 755 "$a"
  find "$a" -mindepth 1 -delete
  cp -a "$n/." "$a/"; find "$n" -delete
}

# Migrations de l'application, dans l'ordre, chacune dans une transaction avec son inscription au registre.
# Seul écart avec la version hébergée : pg_net (appels réseau depuis la base) n'est jamais créé ; 90_local.sql pose
# à sa place une fonction qui n'envoie rien.
appliquer_base() {
  local f v fait n=0
  psql_admin -c "create schema if not exists supabase_migrations authorization postgres" \
    -c "create table if not exists supabase_migrations.schema_migrations (version text primary key, name text)" \
    -c "alter table supabase_migrations.schema_migrations owner to postgres"
  fait="$(psql_admin -At -c 'select version from supabase_migrations.schema_migrations')"
  for f in "$INSTANCE/lots/$CD_VERSION"/migrations/*.sql; do
    v="$(basename "$f" .sql)"
    grep -qx "${v%%_*}" <<<"$fait" && continue
    { sed '/^create extension if not exists pg_net/d' "$f"; printf "\n;insert into supabase_migrations.schema_migrations (version, name) values ('%s', '%s');\n" "${v%%_*}" "${v#*_}"; } |
      compose exec -T base psql -X -q -1 -v ON_ERROR_STOP=1 -U postgres -h /var/run/postgresql -d postgres >/dev/null || mourir "migration $v refusée"
    n=$((n + 1))
  done
  dire "$n migration(s) appliquée(s)"
  psql_admin -1 -v version="$CD_VERSION" -v capacite="${CD_CAPACITE:-2}" < "$INSTANCE/lots/$CD_VERSION/sql/90_local.sql" >/dev/null || mourir "réglages locaux refusés"
}

# Un même projet Docker ne sert qu'une instance : démarrer la seconde remplacerait les conteneurs de la première.
exiger_projet_libre() {
  local autre; autre="$(docker ps -a --filter "label=com.docker.compose.project=${CD_PROJET:-clairdossier}" --format '{{.Label "com.docker.compose.project.working_dir"}}' | grep -v "^$INSTANCE/lots/" | head -1 || true)"
  [ -z "$autre" ] || mourir "une autre instance tourne sur ce serveur ($autre) : l'arrêter d'abord avec son compose.sh down"
}

# La façade répond aux postes mais n'ouvre aucune connexion : sans cette règle, elle pourrait émettre des paquets sans
# retour. L'unité est posée avant Docker au démarrage du serveur : aucun intervalle sans protection.
fermer_facade() {
  local p="${CD_PROJET:-clairdossier}" unite="/etc/systemd/system/${CD_PROJET:-clairdossier}-parefeu.service"
  printf '%s\n' "[Unit]" "Description=ClairDossier : la facade n'ouvre aucune connexion" "Before=docker.service" "" \
    "[Service]" "Type=oneshot" "RemainAfterExit=yes" \
    "ExecStart=/bin/sh -c 'iptables -w -N DOCKER-USER 2>/dev/null; iptables -w -C DOCKER-USER -i $p -m conntrack --ctstate NEW -j DROP 2>/dev/null || iptables -w -I DOCKER-USER -i $p -m conntrack --ctstate NEW -j DROP'" \
    "" "[Install]" "WantedBy=multi-user.target" > "$unite"
  chmod 644 "$unite"
  systemctl daemon-reload && systemctl enable --quiet "$p-parefeu" && systemctl restart "$p-parefeu" || mourir "règle de pare-feu de la façade refusée"
}

demarrer_base() { exiger_projet_libre; fermer_facade; compose up -d --wait base >/dev/null 2>&1 || mourir "la base ne démarre pas (compose.sh logs base)"; }
# auth et stockage appliquent leurs propres migrations à leur démarrage ; celles de l'application en dépendent.
demarrer_socle() { compose up -d --wait auth stockage >/dev/null 2>&1 || mourir "auth ou stockage ne démarre pas"; }
demarrer_tout() {
  dire "démarrage des services (chargement du modèle : jusqu'à quelques minutes)"
  compose up -d --wait --remove-orphans >/dev/null 2>&1 || { compose ps -a >&2; mourir "un service ne démarre pas"; }
}
publier_certificat() {
  [ "$CD_TLS" = internal ] || return 0
  cp "$INSTANCE/donnees/facade/caddy/pki/authorities/local/root.crt" "$INSTANCE/certificat-racine.crt"; chmod 644 "$INSTANCE/certificat-racine.crt"
  dire "certificat racine à déployer sur les postes : $INSTANCE/certificat-racine.crt"
}
arreter_tout() { compose down --timeout 60 >/dev/null 2>&1 || mourir "arrêt des services impossible"; }

# Le volume doit être chiffré par le serveur : la base et les fichiers ne le sont pas par l'application.
volume_chiffre() {
  local source; source="$(findmnt -no SOURCE -T "$1")"; source="${source%%\[*}"
  [ -b "$source" ] && lsblk -sno TYPE "$source" 2>/dev/null | grep -qx crypt
}
