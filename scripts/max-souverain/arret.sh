#!/usr/bin/env bash
# Arrête proprement le moteur souverain : tunnel, veilleur, passerelle (fin des générations en cours), modèles.
set -uo pipefail
ETAT="${MAX_BASE:-$HOME/clairdossier-max}/run"
for nom in tunnel veilleur passerelle mlx-A mlx-B mlx-C; do
  f="$ETAT/$nom.pid"
  [ -f "$f" ] || continue
  pid="$(cat "$f")"
  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM "$pid"
    for _ in $(seq 1 35); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -0 "$pid" 2>/dev/null && kill -KILL "$pid"
    echo "arrêté : $nom"
  fi
  rm -f "$f"
done
