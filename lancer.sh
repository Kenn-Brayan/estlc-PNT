#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$PROJECT_DIR/websocket/server"
PORT="${PORT:-3636}"
URL="http://localhost:${PORT}"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Erreur : Node.js et npm doivent être installés."
  exit 1
fi

if [ ! -d "$SERVER_DIR/node_modules" ]; then
  echo "Installation des dépendances du serveur..."
  (cd "$SERVER_DIR" && npm install)
fi

echo "Démarrage du tchat sur $URL"

if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 &
fi

cd "$SERVER_DIR"
PORT="$PORT" exec node server.js
