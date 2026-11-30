#!/usr/bin/env bash
# Contrôles après installation de Max. Code de sortie 1 au premier contrôle en échec (tous sont exécutés).
#
#   Sur le serveur (root)     : sudo bash verifier.sh --domaine max.exemple.fr [--redemarrage]
#   Depuis n'importe où       : bash verifier.sh --distant max.exemple.fr        (jeton facultatif : MAX_INFERENCE_TOKEN)
#
# Serveur : services actifs et relancés automatiquement, seuls 22/80/443 écoutent hors de la boucle locale, pare-feu,
# SSH par clé, fail2ban, mises à jour automatiques, droits des secrets, moteur fermé sans clé interne.
# Partout : TLS valide, redirection HTTP→HTTPS, 401 sans jeton, 404 hors API, ports internes fermés, /sante,
# génération de test (durée, jetons/s) avec un témoin, absence du témoin et du jeton dans les journaux (serveur).
# --redemarrage : tue chaque service (SIGKILL) et mesure le retour automatique.
set -Euo pipefail

DOMAINE=""; DISTANT=0; REDEMARRAGE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --domaine) DOMAINE="${2:-}"; shift ;;
    --distant) DOMAINE="${2:-}"; DISTANT=1; shift ;;
    --redemarrage) REDEMARRAGE=1 ;;
    -h|--help) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
  shift
done
printf '%s' "$DOMAINE" | grep -Eq '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' || { echo "--domaine ou --distant : nom de domaine requis" >&2; exit 2; }

REUSSIS=0; ECHECS=0
bon() { printf '  ✔ %s\n' "$*"; REUSSIS=$((REUSSIS + 1)); }
mauvais() { printf '  ✖ %s\n' "$*"; ECHECS=$((ECHECS + 1)); }
verif() { local libelle=$1; shift; if "$@" >/dev/null 2>&1; then bon "$libelle"; else mauvais "$libelle"; fi; }
code_http() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$@" || true; }
NODE=/opt/max/node/bin/node; [ -x "$NODE" ] || NODE=$(command -v node || true)
URL="https://$DOMAINE"
DEBUT=$(date '+%Y-%m-%d %H:%M:%S')

if [ "$DISTANT" = 0 ]; then
  [ "$(id -u)" = 0 ] || { echo "sur le serveur : lancer en root (sudo), ou utiliser --distant" >&2; exit 2; }
  echo "── Serveur ──"
  for s in max-moteur max-passerelle max-caddy; do
    verif "$s actif" systemctl is-active --quiet "$s"
    [ "$(systemctl show -p Restart --value "$s")" = always ] && bon "$s : Restart=always" || mauvais "$s : redémarrage automatique absent"
  done
  # Écoutes TCP hors boucle locale : seules 22, 80 et 443 sont admises.
  EXPOSES=$(ss -H -ltn | awk '{print $4}' | grep -Ev '^(127\.|\[::1\]|::1)' | grep -Ev '[:.](22|80|443)$' || true)
  [ -z "$EXPOSES" ] && bon "aucune écoute publique hors 22/80/443" || mauvais "écoutes publiques inattendues : $(echo "$EXPOSES" | tr '\n' ' ')"
  for p in 8787 8801; do
    ss -H -ltn "sport = :$p" | awk '{print $4}' | grep -Eq '^(127\.0\.0\.1|\[::1\]):' && bon "port $p sur la boucle locale seulement" || mauvais "port $p : écoute absente ou publique"
  done
  verif "pare-feu actif, entrées refusées par défaut" sh -c "ufw status verbose | grep -q 'Status: active' && ufw status verbose | grep -q 'deny (incoming)'"
  verif "SSH : mot de passe refusé" sh -c "sshd -T 2>/dev/null | grep -qi '^passwordauthentication no'"
  verif "SSH : clavier interactif refusé" sh -c "sshd -T 2>/dev/null | grep -qi '^kbdinteractiveauthentication no'"
  verif "fail2ban surveille SSH" fail2ban-client status sshd
  verif "mises à jour de sécurité automatiques" sh -c "apt-config dump | grep -q 'APT::Periodic::Unattended-Upgrade \"1\"'"
  for f in "jeton:600:max" "cle-amont:600:max-moteur" "amont.env:600:root"; do
    IFS=: read -r nom mode proprio <<EOF
$f
EOF
    [ "$(stat -c '%a:%U' "/etc/max/$nom" 2>/dev/null)" = "$mode:$proprio" ] && bon "/etc/max/$nom en $mode ($proprio)" || mauvais "/etc/max/$nom : droits attendus $mode ($proprio)"
  done
  [ "$(code_http -X POST -H 'content-type: application/json' -d '{}' http://127.0.0.1:8801/v1/chat/completions)" = 401 ] \
    && bon "moteur : 401 sans la clé interne" || mauvais "moteur accessible sans la clé interne"
  verif "passerelle locale prête (/sante ok)" sh -c "curl -fsS --max-time 5 http://127.0.0.1:8787/sante | grep -q '\"ok\":true'"
  JETON=$(cat /etc/max/jeton)
else
  JETON="${MAX_INFERENCE_TOKEN:-}"
fi

echo "── Exposition publique ($URL) ──"
CERT=$(echo | openssl s_client -servername "$DOMAINE" -connect "$DOMAINE:443" 2>/dev/null | openssl x509 -noout -issuer -enddate 2>/dev/null | tr '\n' ' ')
verif "TLS valide (chaîne vérifiée par curl)" curl -fsS --max-time 15 "$URL/sante"
[ -n "$CERT" ] && echo "    certificat : $CERT"
C=$(code_http "http://$DOMAINE/sante"); [ "$C" = 308 ] || [ "$C" = 301 ] && bon "HTTP redirigé vers HTTPS ($C)" || mauvais "HTTP non redirigé ($C)"
[ "$(code_http -X POST -H 'content-type: application/json' -d '{}' "$URL/v1/chat/completions")" = 401 ] && bon "401 sans jeton" || mauvais "génération possible sans jeton"
for chemin in / /v1/models /v1/completions /health; do
  C=$(code_http "$URL$chemin"); [ "$C" = 404 ] && bon "$chemin → 404" || mauvais "$chemin → $C (404 attendu)"
done
for p in 8787 8801 8000 2019 11434; do
  if curl -s -o /dev/null --connect-timeout 4 --max-time 6 "http://$DOMAINE:$p/" 2>/dev/null; then mauvais "port $p joignable depuis l'extérieur"; else bon "port $p fermé"; fi
done
verif "/sante : moteur chargé" sh -c "curl -fsS --max-time 10 '$URL/sante' | grep -q '\"ok\":true'"

echo "── Génération de test ──"
if [ -z "$JETON" ]; then
  echo "  · ignorée : MAX_INFERENCE_TOKEN absent (mode --distant)"
elif [ -z "$NODE" ]; then
  echo "  · ignorée : Node absent (lecture de la réponse JSON)"
else
  TEMOIN="TEMOIN-$(date +%s)-$RANDOM"
  CORPS="{\"model\":\"max-minimal\",\"max_tokens\":64,\"messages\":[{\"role\":\"user\",\"content\":\"Réponds en une phrase : que signifie la référence $TEMOIN ? (donnée fictive de test)\"}]}"
  T0=$(date +%s)
  # Jeton passé par un descripteur (-H @…) : jamais dans la ligne de commande visible par ps.
  REP=$(curl -sS --max-time 300 -H @<(printf 'authorization: Bearer %s\n' "$JETON") -H 'content-type: application/json' -d "$CORPS" -D - "$URL/v1/chat/completions" || true)
  T1=$(date +%s)
  MESURE=$(printf '%s' "$REP" | "$NODE" -e '
    const t = require("fs").readFileSync(0, "utf8"); const i = t.indexOf("\r\n\r\n");
    const tete = t.slice(0, i); const o = JSON.parse(t.slice(i + 4));
    const m = (tete.match(/x-max-model: (.*)/i) || [])[1]; const p = (tete.match(/x-max-plan: (.*)/i) || [])[1];
    const c = o.choices?.[0]?.message?.content ?? ""; const u = o.usage ?? {};
    if (!c.trim()) process.exit(1);
    console.log(`${(m || "?").trim()} (plan ${(p || "?").trim()}) ; ${u.prompt_tokens ?? "?"} jetons lus, ${u.completion_tokens ?? "?"} produits`);
  ' 2>/dev/null) && bon "réponse du moteur : $MESURE ; $((T1 - T0)) s de bout en bout" || mauvais "génération de test en échec"
  if [ "$DISTANT" = 0 ]; then
    sleep 1
    N=$(journalctl --since "$DEBUT" -u max-moteur -u max-passerelle -u max-caddy --no-pager 2>/dev/null | grep -c -F -f <(printf '%s\n%s\n' "$TEMOIN" "$JETON") || true)
    [ "$N" = 0 ] && bon "journaux : ni le contenu (témoin) ni le jeton" || mauvais "journaux : contenu ou jeton trouvé ($N lignes)"
  fi
fi
unset JETON

if [ "$REDEMARRAGE" = 1 ] && [ "$DISTANT" = 0 ]; then
  echo "── Redémarrage automatique (SIGKILL) ──"
  for s in max-caddy max-passerelle max-moteur; do
    systemctl kill -s SIGKILL "$s"
    T0=$(date +%s); RETOUR=0
    for _ in $(seq 1 180); do
      sleep 5
      if systemctl is-active --quiet "$s" && curl -fsS --max-time 5 "$URL/sante" 2>/dev/null | grep -q '"ok":true'; then RETOUR=1; break; fi
    done
    [ "$RETOUR" = 1 ] && bon "$s relancé et service rendu en $(( $(date +%s) - T0 )) s" || mauvais "$s non revenu en 15 min"
  done
fi

echo "── Bilan : $REUSSIS réussi(s), $ECHECS échec(s) ──"
[ "$ECHECS" = 0 ]
