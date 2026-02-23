#!/usr/bin/env sh
set -eu

# Grad Dashboard v2 - Source runner (macOS/Linux)

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$ROOT_DIR"

WORKSPACE="private"
PORT="8787"
MAX_PORT_TRIES="20"

if [ ! -x ".venv/bin/python" ]; then
  echo "[INFO] Creating venv..."
  if command -v python3 >/dev/null 2>&1; then
    python3 -m venv .venv
  elif command -v python >/dev/null 2>&1; then
    python -m venv .venv
  else
    echo "[ERROR] Python is required for source run, but python was not found."
    echo "[HINT] Use Docker mode: docker compose up --build"
    exit 1
  fi
fi

echo "[INFO] Running dashboard server..."
.venv/bin/python -m src.dashboard_server --workspace "$WORKSPACE" --port "$PORT" --max-port-tries "$MAX_PORT_TRIES"
