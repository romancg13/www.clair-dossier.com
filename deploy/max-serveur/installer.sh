#!/usr/bin/env bash
# Installation autonome de Max sur un serveur Linux neuf (Ubuntu 24.04, x86_64 ou ARM64, avec ou sans GPU NVIDIA).
#
#   sudo bash installer.sh --domaine max.exemple.fr [--email admin@exemple.fr]             (SIMULATION, défaut)
#   sudo bash installer.sh --domaine max.exemple.fr [--email admin@exemple.fr] --appliquer
#
# Options : --moteur auto|vllm|llama-cuda|llama-cpu   --modele auto|14b|8b|3b
#           --ip-autorisees "a.b.c.d,e.f.g.h/24"   (liste blanche Caddy, facultative)
#           --materiel ARCH:RAM_MIO:VRAM_MIO:CC     (impose le matériel détecté, ex. arm64:11900:0:0)
#
# Idempotent : relancer applique seulement ce qui manque ou a changé (versions épinglées, empreintes vérifiées).
# Plans : A = GPU NVIDIA (vLLM, Ministral 3 14B ou 8B FP8 ; llama.cpp CUDA si la carte ne fait pas le FP8)
#         B = CPU, llama.cpp, Ministral 3 8B Q4_K_M ; C = CPU modeste, Ministral 3 3B Q4_K_M.
# Exposition : Caddy seul (443, 80 pour le défi ACME) ; moteur et passerelle sur 127.0.0.1 uniquement.
# Aucun secret affiché : le jeton reste dans /etc/max/jeton (0600, utilisateur max).
set -Eeuo pipefail
umask 022

ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPLIQUER=0
DOMAINE=""
EMAIL=""
MOTEUR="auto"
MODELE="auto"
IPS=""
MATERIEL=""

OPT=/opt/max
CONF=/etc/max
MODELES=/var/lib/max/modeles
CACHE=/var/cache/max

usage() { sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; }
echec() { printf '✖ %s\n' "$*" >&2; exit 1; }
etape() { printf '\n── %s ──\n' "$*"; }
ok() { printf '  ✔ %s\n' "$*"; }
note() { printf '  · %s\n' "$*"; }
# Exécute la commande en mode --appliquer, l'affiche seulement en simulation.
faire() { if [ "$APPLIQUER" = 1 ]; then "$@"; else printf '  · [simulation] %s\n' "$*"; fi; }

while [ $# -gt 0 ]; do
  case "$1" in
    --appliquer) APPLIQUER=1 ;;
    --domaine) DOMAINE="${2:-}"; shift ;;
    --email) EMAIL="${2:-}"; shift ;;
    --moteur) MOTEUR="${2:-}"; shift ;;
    --modele) MODELE="${2:-}"; shift ;;
    --ip-autorisees) IPS="${2:-}"; shift ;;
    --materiel) MATERIEL="${2:-}"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; echec "option inconnue : $1" ;;
  esac
  shift
done

[ -n "$DOMAINE" ] || { usage >&2; echec "--domaine est obligatoire (nom DNS pointant vers ce serveur)"; }
printf '%s' "$DOMAINE" | grep -Eq '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' || echec "nom de domaine invalide (minuscules, ex. max.exemple.fr)"
[ -f "$ICI/versions.env" ] || echec "versions.env introuvable à côté de installer.sh"
# shellcheck source=versions.env
. "$ICI/versions.env"

# passerelle.mjs : dans le paquet (à côté) ou dans le dépôt (scripts/max-souverain).
PASSERELLE="$ICI/passerelle.mjs"
[ -f "$PASSERELLE" ] || PASSERELLE="$ICI/../../scripts/max-souverain/passerelle.mjs"
[ -f "$PASSERELLE" ] || echec "passerelle.mjs introuvable"

printf 'Max — installation serveur — %s — %s\n' "$DOMAINE" "$([ "$APPLIQUER" = 1 ] && echo 'APPLICATION' || echo 'SIMULATION (aucune modification)')"

# ---------- 0. Préalables ----------
etape "0. Préalables"
if [ "$APPLIQUER" = 1 ]; then
  [ "$(id -u)" = 0 ] || echec "à lancer en root (sudo)"
  [ -r /etc/os-release ] && . /etc/os-release
  [ "${ID:-}" = ubuntu ] || echec "Ubuntu requis (trouvé : ${ID:-inconnu})"
  [ "${VERSION_ID:-}" = 24.04 ] || note "attention : testé pour Ubuntu 24.04 (trouvé : ${VERSION_ID:-?})"
  command -v systemctl >/dev/null || echec "systemd requis"
  exec 9>/var/lock/max-installer.lock
  flock -n 9 || echec "une autre installation est en cours"
  # Garde anti-verrouillage : jamais couper le mot de passe SSH sans au moins une clé autorisée.
  CLES=0
  for f in /root/.ssh/authorized_keys /home/*/.ssh/authorized_keys; do
    [ -s "$f" ] && grep -Eq '^(ssh-(ed25519|rsa)|ecdsa-sha2|sk-)' "$f" && CLES=$((CLES + 1))
  done
  [ "$CLES" -gt 0 ] || echec "aucune clé SSH autorisée trouvée : ajoutez votre clé publique avant (sinon perte d'accès)"
  ok "root, Ubuntu ${VERSION_ID:-?}, $CLES fichier(s) de clés SSH"
  if ! getent ahosts "$DOMAINE" >/dev/null 2>&1; then note "attention : $DOMAINE ne se résout pas encore — Caddy obtiendra le certificat dès que le DNS pointera ici"; fi
else
  note "simulation : aucune écriture, aucun téléchargement, aucun service modifié"
fi

# ---------- 1. Matériel et plan ----------
etape "1. Matériel et plan"
if [ -n "$MATERIEL" ]; then
  IFS=: read -r ARCH RAM_MIO VRAM_MIO GPU_CC <<EOF
$MATERIEL
EOF
else
  case "$(uname -m)" in
    x86_64|amd64) ARCH=x64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *) echec "architecture non prise en charge : $(uname -m)" ;;
  esac
  if [ -r /proc/meminfo ]; then RAM_MIO=$(awk '/^MemTotal:/ {print int($2/1024)}' /proc/meminfo)
  else RAM_MIO=$(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1048576 )); fi
  VRAM_MIO=0; GPU_CC=0
  if command -v nvidia-smi >/dev/null 2>&1; then
    LIGNE=$(nvidia-smi --query-gpu=memory.total,compute_cap --format=csv,noheader,nounits 2>/dev/null | head -1 | tr -d ' ')
    VRAM_MIO=${LIGNE%%,*}; GPU_CC=${LIGNE##*,}
  fi
fi
note "architecture $ARCH, mémoire ${RAM_MIO} Mio, GPU ${VRAM_MIO} Mio (capacité ${GPU_CC})"

NODE="$OPT/node/bin/node"
[ -x "$NODE" ] || NODE="$(command -v node || true)"
GENERE="$(mktemp -d "${TMPDIR:-/tmp}/max-config.XXXXXX")"
trap 'rm -r "$GENERE" 2>/dev/null || true' EXIT

generer_config() {
  "$NODE" "$ICI/config.mjs" --sortie "$GENERE" --domaine "$DOMAINE" --arch "$ARCH" --ram-mio "$RAM_MIO" \
    --gpu-vram-mio "${VRAM_MIO:-0}" --gpu-cc "${GPU_CC:-0}" --moteur "$MOTEUR" --modele "$MODELE" \
    --ip-autorisees "$IPS" --email "$EMAIL"
}
champ() { sed -n "s/.*\"$1\": *\"\{0,1\}\([^,\"}]*\).*/\1/p" "$GENERE/plan.json" | head -1; }

if [ -n "$NODE" ]; then
  PLAN_JSON=$(generer_config) || echec "choix du plan impossible (voir le message ci-dessus)"
  MOTEUR_CHOISI=$(champ moteur); MODELE_CHOISI=$(champ modele)
  ok "plan $(champ plan) : moteur $MOTEUR_CHOISI, modèle $(champ nom), contexte $(champ contexte), concurrence $(champ concurrence)"
else
  [ "$APPLIQUER" = 0 ] || echec "Node absent (interne)"
  PLAN_JSON=""; MOTEUR_CHOISI="(calculé après installation de Node)"; MODELE_CHOISI=""
  note "Node absent : le plan sera calculé après l'installation de Node $NODE_VERSION"
fi

# ---------- 2. Paquets système et durcissement ----------
etape "2. Système : paquets, mises à jour automatiques, SSH, fail2ban, pare-feu"
export DEBIAN_FRONTEND=noninteractive
faire apt-get update -q
faire apt-get install -y -q ufw fail2ban python3-systemd unattended-upgrades ca-certificates curl xz-utils tar openssl util-linux
# Lecture des caractères des scans et photos (POST /v1/ocr de la passerelle) : Tesseract (Apache 2.0) + français, pdftoppm.
faire apt-get install -y -q --no-install-recommends tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng poppler-utils

ecrire() { # ecrire DEST MODE PROPRIETAIRE  (contenu sur l'entrée standard ; remplacé seulement s'il change)
  local dest=$1 mode=$2 proprio=$3 tmp
  tmp=$(mktemp "${TMPDIR:-/tmp}/max-ecrire.XXXXXX")
  cat >"$tmp"
  if [ "$APPLIQUER" != 1 ]; then note "[simulation] écrire $dest ($mode, $proprio)"; rm "$tmp"; return 1; fi
  if [ -f "$dest" ] && cmp -s "$tmp" "$dest"; then rm "$tmp"; return 1; fi
  install -D -m "$mode" -o "${proprio%%:*}" -g "${proprio##*:}" "$tmp" "$dest"
  rm "$tmp"
  ok "écrit $dest"
  return 0
}

ecrire /etc/apt/apt.conf.d/20auto-upgrades 0644 root:root <<'EOF' || true
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
ecrire /etc/apt/apt.conf.d/52max-unattended-upgrades 0644 root:root <<'EOF' || true
// Max : correctifs de sécurité appliqués chaque nuit ; redémarrage automatique à 04:30 seulement si le noyau l'exige
// (services Max relancés par systemd au démarrage).
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF

if ecrire /etc/ssh/sshd_config.d/10-max.conf 0644 root:root <<'EOF'
# Max : connexion SSH par clé uniquement (ce fichier est lu avant 50-cloud-init.conf : ses valeurs priment).
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
EOF
then
  sshd -t || echec "configuration SSH invalide (rien n'a été rechargé)"
  systemctl reload ssh 2>/dev/null || systemctl restart ssh
  ok "SSH : mot de passe désactivé"
fi

if ecrire /etc/fail2ban/jail.d/max.conf 0644 root:root <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
bantime.increment = true
EOF
then systemctl restart fail2ban; fi
faire systemctl enable --now fail2ban

faire ufw default deny incoming
faire ufw default allow outgoing
faire ufw limit 22/tcp
faire ufw allow 80/tcp
faire ufw allow 443/tcp
faire ufw --force enable
# Images Oracle Cloud : règles iptables préinstallées qui rejettent tout sauf SSH — ouvrir 80/443 avant le REJECT.
if [ "$APPLIQUER" = 1 ] && [ -f /etc/iptables/rules.v4 ] && grep -q REJECT /etc/iptables/rules.v4; then
  for port in 443 80; do
    iptables -C INPUT -p tcp --dport "$port" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null \
      || iptables -I INPUT 1 -p tcp --dport "$port" -m conntrack --ctstate NEW -j ACCEPT
  done
  command -v netfilter-persistent >/dev/null && netfilter-persistent save >/dev/null
  ok "règles iptables Oracle : 80 et 443 ouverts (penser à la liste de sécurité du VCN)"
fi

# ---------- 3. Utilisateurs système (sans shell) ----------
etape "3. Utilisateurs système dédiés"
for u in max max-moteur caddy; do
  if id -u "$u" >/dev/null 2>&1; then ok "$u existe"
  else faire useradd --system --no-create-home --home-dir "/var/lib/$u" --shell /usr/sbin/nologin "$u"; fi
done

# ---------- 4. Binaires épinglés, vérifiés par sha256 ----------
etape "4. Binaires (Node $NODE_VERSION, Caddy $CADDY_VERSION, moteur)"
telecharger() { # telecharger URL SHA256 DEST
  local url=$1 sha=$2 dest=$3 calc
  if [ "$APPLIQUER" != 1 ]; then note "[simulation] télécharger $url (sha256 ${sha:0:12}…)"; return 0; fi
  mkdir -p "$(dirname "$dest")"
  if [ -f "$dest" ] && [ "$(sha256sum "$dest" | cut -d' ' -f1)" = "$sha" ]; then return 0; fi
  curl -fL --proto '=https' --tlsv1.2 --retry 3 --retry-delay 5 -C - -o "$dest.part" "$url"
  calc=$(sha256sum "$dest.part" | cut -d' ' -f1)
  if [ "$calc" != "$sha" ]; then rm -f "$dest.part"; echec "empreinte invalide pour $url (attendu $sha, obtenu $calc)"; fi
  mv "$dest.part" "$dest"
}
# remplacer_dossier SOURCE CIBLE : bascule atomique, l'ancienne version est retirée ensuite.
remplacer_dossier() {
  local source=$1 cible=$2
  chown -R root:root "$source"
  chmod -R u+rwX,go+rX,go-w "$source"
  if [ -d "$cible" ]; then mv "$cible" "$cible.ancien"; fi
  mv "$source" "$cible"
  if [ -d "$cible.ancien" ]; then rm -r --one-file-system "$cible.ancien"; fi
  return 0
}
nouveau_dossier() { mktemp -d "$OPT/.nouveau.XXXXXX"; }
version_installee() { [ -f "$1/.version" ] && [ "$(cat "$1/.version")" = "$2" ]; }
faire install -d -m 0755 -o root -g root "$OPT" "$CACHE"

NA=$([ "$ARCH" = x64 ] && echo x64 || echo arm64)
if version_installee "$OPT/node" "$NODE_VERSION"; then ok "Node $NODE_VERSION déjà installé"
else
  SHA=$([ "$ARCH" = x64 ] && echo "$NODE_SHA256_X64" || echo "$NODE_SHA256_ARM64")
  telecharger "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$NA.tar.xz" "$SHA" "$CACHE/node-$NODE_VERSION-$NA.tar.xz"
  if [ "$APPLIQUER" = 1 ]; then
    T=$(nouveau_dossier); tar -xJf "$CACHE/node-$NODE_VERSION-$NA.tar.xz" -C "$T" --strip-components=1
    echo "$NODE_VERSION" >"$T/.version"; remplacer_dossier "$T" "$OPT/node"; ok "Node $NODE_VERSION installé"
  fi
fi
NODE="$OPT/node/bin/node"
if [ -z "$PLAN_JSON" ] && [ "$APPLIQUER" = 1 ]; then
  PLAN_JSON=$(generer_config) || echec "choix du plan impossible"
  MOTEUR_CHOISI=$(champ moteur); MODELE_CHOISI=$(champ modele)
  ok "plan $(champ plan) : moteur $MOTEUR_CHOISI, modèle $(champ nom)"
fi

CA=$([ "$ARCH" = x64 ] && echo amd64 || echo arm64)
if version_installee "$OPT/caddy" "$CADDY_VERSION"; then ok "Caddy $CADDY_VERSION déjà installé"
else
  SHA=$([ "$ARCH" = x64 ] && echo "$CADDY_SHA256_X64" || echo "$CADDY_SHA256_ARM64")
  telecharger "https://github.com/caddyserver/caddy/releases/download/v$CADDY_VERSION/caddy_${CADDY_VERSION}_linux_$CA.tar.gz" "$SHA" "$CACHE/caddy-$CADDY_VERSION-$CA.tar.gz"
  if [ "$APPLIQUER" = 1 ]; then
    T=$(nouveau_dossier); tar -xzf "$CACHE/caddy-$CADDY_VERSION-$CA.tar.gz" -C "$T" caddy
    echo "$CADDY_VERSION" >"$T/.version"; remplacer_dossier "$T" "$OPT/caddy"; ok "Caddy $CADDY_VERSION installé"
  fi
fi

case "$MOTEUR_CHOISI" in
  llama-cpu|llama-cuda)
    if [ "$MOTEUR_CHOISI" = llama-cpu ]; then
      VARIANTE="ubuntu-$NA"; SHA=$([ "$ARCH" = x64 ] && echo "$LLAMA_SHA256_CPU_X64" || echo "$LLAMA_SHA256_CPU_ARM64"); SHA_RT=""
    else
      V=$([ "$ARCH" = x64 ] && echo "$LLAMA_CUDA_X64" || echo "$LLAMA_CUDA_ARM64"); VARIANTE="ubuntu-$V"
      SHA=$([ "$ARCH" = x64 ] && echo "$LLAMA_SHA256_CUDA_X64" || echo "$LLAMA_SHA256_CUDA_ARM64")
      SHA_RT=$([ "$ARCH" = x64 ] && echo "$LLAMA_SHA256_CUDART_X64" || echo "$LLAMA_SHA256_CUDART_ARM64")
    fi
    if version_installee "$OPT/llama" "$LLAMA_TAG-$VARIANTE"; then ok "llama.cpp $LLAMA_TAG ($VARIANTE) déjà installé"
    else
      BASE="https://github.com/ggml-org/llama.cpp/releases/download/$LLAMA_TAG"
      telecharger "$BASE/llama-$LLAMA_TAG-bin-$VARIANTE.tar.gz" "$SHA" "$CACHE/llama-$LLAMA_TAG-$VARIANTE.tar.gz"
      [ -z "$SHA_RT" ] || telecharger "$BASE/cudart-llama-$LLAMA_TAG-bin-$VARIANTE.tar.gz" "$SHA_RT" "$CACHE/cudart-$LLAMA_TAG-$VARIANTE.tar.gz"
      if [ "$APPLIQUER" = 1 ]; then
        X=$(mktemp -d "$CACHE/extrait.XXXXXX"); T=$(nouveau_dossier)
        tar -xzf "$CACHE/llama-$LLAMA_TAG-$VARIANTE.tar.gz" -C "$X"
        BIN=$(find "$X" -type f -name llama-server | head -1); [ -n "$BIN" ] || echec "llama-server absent de l'archive"
        cp -a "$(dirname "$BIN")/." "$T/"
        if [ -n "$SHA_RT" ]; then
          tar -xzf "$CACHE/cudart-$LLAMA_TAG-$VARIANTE.tar.gz" -C "$X"
          find "$X" -type f -name '*.so*' -exec cp -an {} "$T/" \;
        fi
        rm -r --one-file-system "$X"
        echo "$LLAMA_TAG-$VARIANTE" >"$T/.version"; remplacer_dossier "$T" "$OPT/llama"; ok "llama.cpp $LLAMA_TAG ($VARIANTE) installé"
      fi
    fi
    ;;
  vllm)
    faire apt-get install -y -q docker.io
    if [ "$APPLIQUER" = 1 ] && ! dpkg -s nvidia-container-toolkit >/dev/null 2>&1; then
      # Procédure officielle NVIDIA (dépôt signé) : https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html
      curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | gpg --dearmor --yes -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
      curl -fsSL https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list \
        | sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' >/etc/apt/sources.list.d/nvidia-container-toolkit.list
      apt-get update -q && apt-get install -y -q nvidia-container-toolkit
      nvidia-ctk runtime configure --runtime=docker && systemctl restart docker
    fi
    faire docker pull "$VLLM_IMAGE"
    ;;
  *) note "moteur : choisi après installation de Node" ;;
esac

# ---------- 5. Passerelle, configuration générée, secrets ----------
etape "5. Passerelle, configuration et secrets"
faire install -d -m 0755 -o root -g root "$CONF" "$OPT/passerelle" "$MODELES" "$CACHE"
ecrire "$OPT/passerelle/passerelle.mjs" 0644 root:root <"$PASSERELLE" && CHANGE_PASSERELLE=1 || CHANGE_PASSERELLE=0
CHANGE_MOTEUR=0; CHANGE_CADDY=0
if [ -n "$PLAN_JSON" ]; then
  ecrire "$CONF/plan.json" 0644 root:root <"$GENERE/plan.json" || true
  ecrire "$CONF/registre.json" 0644 root:root <"$GENERE/registre.json" && CHANGE_PASSERELLE=1
  ecrire "$CONF/Caddyfile" 0644 root:root <"$GENERE/Caddyfile" && CHANGE_CADDY=1
  ecrire /etc/systemd/system/max-moteur.service 0644 root:root <"$GENERE/max-moteur.service" && CHANGE_MOTEUR=1
  ecrire /etc/systemd/system/max-passerelle.service 0644 root:root <"$GENERE/max-passerelle.service" && CHANGE_PASSERELLE=1
  ecrire /etc/systemd/system/max-caddy.service 0644 root:root <"$GENERE/max-caddy.service" && CHANGE_CADDY=1
fi

# Secrets : créés une seule fois, jamais affichés (rotation : rotation-jeton.sh).
nouveau_secret() { openssl rand -base64 64 | tr -d '\n/+=' | cut -c1-48; }
if [ "$APPLIQUER" = 1 ]; then
  if [ ! -s "$CONF/jeton" ]; then (umask 077; nouveau_secret >"$CONF/jeton"); CHANGE_PASSERELLE=1; ok "jeton d'accès créé ($CONF/jeton)"; fi
  chown max:max "$CONF/jeton"; chmod 0600 "$CONF/jeton"
  if [ ! -s "$CONF/cle-amont" ]; then (umask 077; nouveau_secret >"$CONF/cle-amont"); CHANGE_MOTEUR=1; CHANGE_PASSERELLE=1; ok "clé interne moteur ↔ passerelle créée"; fi
  chown max-moteur:max-moteur "$CONF/cle-amont"; chmod 0600 "$CONF/cle-amont"
  CLE=$(cat "$CONF/cle-amont")
  printf 'MAX_CLE_AMONT=%s\n' "$CLE" | ecrire "$CONF/amont.env" 0600 root:root && CHANGE_PASSERELLE=1
  printf 'VLLM_API_KEY=%s\n' "$CLE" | ecrire "$CONF/vllm.env" 0600 root:root && CHANGE_MOTEUR=1
  unset CLE
else
  note "[simulation] créer $CONF/jeton (0600 max), $CONF/cle-amont (0600 max-moteur), $CONF/amont.env et $CONF/vllm.env (0600 root)"
fi

# ---------- 6. Modèle (révision épinglée, sha256 vérifié) ----------
etape "6. Modèle"
if [ -n "$PLAN_JSON" ]; then
  while IFS="$(printf '\t')" read -r URL CHEMIN SHA; do
    [ -n "$URL" ] || continue
    if [ "$SHA" = "-" ]; then
      if [ "$APPLIQUER" = 1 ]; then
        [ -s "$CHEMIN" ] || { mkdir -p "$(dirname "$CHEMIN")"; curl -fL --proto '=https' --tlsv1.2 --retry 3 -o "$CHEMIN.part" "$URL"; mv "$CHEMIN.part" "$CHEMIN"; }
      else note "[simulation] télécharger $URL (révision épinglée)"; fi
    elif [ "$APPLIQUER" = 1 ] && [ -f "$CHEMIN.sha256-ok" ] && [ "$(cat "$CHEMIN.sha256-ok")" = "$SHA" ] && [ -f "$CHEMIN" ]; then
      ok "$(basename "$CHEMIN") déjà vérifié"
    else
      telecharger "$URL" "$SHA" "$CHEMIN"
      [ "$APPLIQUER" != 1 ] || { echo "$SHA" >"$CHEMIN.sha256-ok"; ok "$(basename "$CHEMIN") vérifié (sha256)"; CHANGE_MOTEUR=1; }
    fi
  done <"$GENERE/telechargements.tsv"
  faire chmod -R a+rX "$MODELES"
fi

# ---------- 7. Services ----------
etape "7. Services systemd (redémarrage automatique)"
if [ "$APPLIQUER" = 1 ]; then
  systemctl daemon-reload
  systemctl enable max-moteur.service max-passerelle.service max-caddy.service >/dev/null
  for s in moteur passerelle caddy; do
    VAR="CHANGE_$(echo "$s" | tr '[:lower:]' '[:upper:]')"
    if [ "${!VAR}" = 1 ] || ! systemctl is-active --quiet "max-$s.service"; then systemctl restart "max-$s.service"; ok "max-$s (re)démarré"
    else ok "max-$s inchangé"; fi
  done
  printf '  … attente du moteur (chargement du modèle, jusqu’à 15 min)'
  for _ in $(seq 1 180); do
    if curl -fsS --max-time 3 http://127.0.0.1:8787/sante 2>/dev/null | grep -q '"ok":true'; then printf ' prêt\n'; PRET=1; break; fi
    printf '.'; sleep 5
  done
  [ "${PRET:-0}" = 1 ] || echec "moteur non prêt après 15 min : journalctl -u max-moteur -n 50"
else
  note "[simulation] systemctl enable --now max-moteur max-passerelle max-caddy ; attente de /sante"
fi

# ---------- Résumé ----------
etape "Résumé"
[ -z "$PLAN_JSON" ] || note "plan : $PLAN_JSON"
note "point d'accès : https://$DOMAINE (seules routes : /v1/chat/completions, /sante, /metriques)"
note "contrôles : sudo bash $ICI/verifier.sh --domaine $DOMAINE [--redemarrage]"
note "brancher la recette (depuis le poste d'administration, jeton jamais affiché) :"
note "  MAX_INFERENCE_URL=https://$DOMAINE MAX_INFERENCE_TOKEN=\"\$(ssh root@<serveur> cat $CONF/jeton)\" node scripts/max-souverain/brancher-recette.mjs"
if [ "$APPLIQUER" != 1 ] && [ -n "$PLAN_JSON" ]; then
  note "fichiers qui seraient installés :"
  for f in "$GENERE"/*; do note "  $(basename "$f")"; done
fi
