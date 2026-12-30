#!/usr/bin/env bash
# État de l'instance et preuve d'isolement : chaque service tente réellement de sortir, et doit échouer.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
[ "${1:-}" != --instance ] || { valeur "$1" "${2:-}"; INSTANCE="$2"; }
charger_instance
ECHECS=0
controle() { if [ "$2" = ok ]; then printf '  oui  %s\n' "$1"; else printf '  NON  %s (%s)\n' "$1" "$2"; ECHECS=$((ECHECS + 1)); fi; }

echo "Services"
for s in $(compose config --services); do
  id="$(compose ps -q "$s")"
  controle "$s" "$([ -n "$id" ] && docker inspect -f '{{if and (eq .State.Status "running") (or (not .State.Health) (eq .State.Health.Status "healthy"))}}ok{{else}}{{.State.Status}}{{end}}' "$id" || echo absent)"
done

echo "Réseau"
for r in $(docker network ls -q --filter "label=com.docker.compose.project=${CD_PROJET:-clairdossier}"); do
  read -r nom interne < <(docker network inspect -f '{{index .Labels "com.docker.compose.network"}} {{.Internal}}' "$r")
  [ "$nom" = entree ] || controle "réseau $nom fermé" "$([ "$interne" = true ] && echo ok || echo ouvert)"
done
controle "façade : connexions sortantes jetées par le serveur" "$(iptables -w -C DOCKER-USER -i "${CD_PROJET:-clairdossier}" -m conntrack --ctstate NEW -j DROP 2>/dev/null && systemctl is-enabled --quiet "${CD_PROJET:-clairdossier}-parefeu" && echo ok || echo absent)"
publies="$(for c in $(compose ps -q); do docker port "$c"; done | sort -u | tr '\n' ' ')"
controle "seul port publié : $CD_PORT" "$([[ "$publies" =~ ^(8443/tcp\ -\>\ [^ ]+:$CD_PORT\ )+$ ]] && echo ok || echo "$publies")"
sonde() { docker run --rm --pull never --read-only --cap-drop ALL --security-opt no-new-privileges --network "container:$1" -v "$LOT/verifier.py:/v.py:ro" --entrypoint python3 "clairdossier/ocr:$CD_VERSION" -I /v.py "${@:2}"; }
for s in $(compose config --services); do
  controle "$s : aucune sortie vers Internet" "$(sonde "$(compose ps -q "$s")" sortie 2>&1 | tail -1)"
done

echo "Façade"
while IFS='=' read -r quoi r; do controle "$quoi" "$r"; done < <(sonde "$(compose ps -q facade)" facade "$CD_NOM" || echo "sonde de la façade=échec")

echo "Base"
controle "installation déclarée sur site" "$(psql_admin -At -c "select case when public.installation_sur_site() then 'ok' else 'non' end")"
controle "aucun appel réseau depuis la base" "$(psql_admin -At -c "select case when exists (select 1 from pg_extension where extname in ('pg_net','http','dblink','postgres_fdw','wrappers')) or exists (select 1 from cron.job where command ~ 'net\.|https?://') then 'non' else 'ok' end")"
controle "accès aux tables protégé (RLS)" "$(psql_admin -At -c "select coalesce('sans RLS : ' || string_agg(relname, ', '), 'ok') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")"
# Signal de vie écrit par le worker toutes les vingt secondes : sans lui, aucune pièce n'est lue.
for _ in $(seq 20); do
  signal="$(psql_admin -At -c "select case when moteur_vu_at > now() - interval '1 minute' and moteur_etat in ('pret', 'sature') and moteur_ocr then 'ok' else moteur_etat || ', vu : ' || coalesce(moteur_vu_at::text, 'jamais') end from public.installation")"
  [ "$signal" != ok ] || break
  sleep 3
done
controle "moteur et lecture des scans signalés prêts" "$signal"
[ "$ECHECS" = 0 ] || mourir "$ECHECS contrôle(s) en échec"
echo "Tout est conforme."
