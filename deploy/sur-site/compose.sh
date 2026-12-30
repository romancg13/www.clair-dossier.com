#!/usr/bin/env bash
# « docker compose » de l'instance : compose.sh ps | logs base | restart moteur …
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
charger_instance
compose "$@"
