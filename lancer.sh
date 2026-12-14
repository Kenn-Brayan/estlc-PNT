#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$PROJECT_DIR/websocket/server"
WEB_DIR="$PROJECT_DIR/websocket/web-react"
PORT="${PORT:-3636}"
WEB_PORT="${WEB_PORT:-5173}"
SERVER_URL="http://127.0.0.1:${PORT}"
WEB_URL="http://127.0.0.1:${WEB_PORT}"
SERVER_PID=""
WEB_PID=""

cleanup() {
  if [ -n "$WEB_PID" ]; then
    kill "$WEB_PID" 2>/dev/null || true
  fi
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Erreur : Node.js et npm doivent être installés."
  exit 1
fi

if [ ! -d "$SERVER_DIR/node_modules" ] || ! (cd "$SERVER_DIR" && node -e "require.resolve('bcrypt')" >/dev/null 2>&1); then
  echo "Installation des dépendances du serveur..."
  (cd "$SERVER_DIR" && npm install)
fi

if [ ! -d "$WEB_DIR/node_modules" ]; then
  echo "Installation des dépendances de l'interface React..."
  (cd "$WEB_DIR" && npm install)
fi

echo "Démarrage du serveur Socket.IO sur $SERVER_URL"
(
  cd "$SERVER_DIR"
  PORT="$PORT" exec node server.js
) &
SERVER_PID=$!

echo "Démarrage de l'interface React sur $WEB_URL"
(
  cd "$WEB_DIR"
  VITE_SOCKET_URL="$SERVER_URL" VITE_ENCRYPTION="${ENCRYPTION:-on}" npm run dev -- --port "$WEB_PORT" --strictPort
) &
WEB_PID=$!

if command -v xdg-open >/dev/null 2>&1; then
  for _ in $(seq 1 30); do
    if curl -fsS "$WEB_URL" >/dev/null 2>&1; then
      xdg-open "$WEB_URL" >/dev/null 2>&1 &
      break
    fi
    sleep 0.2
  done
fi

wait "$SERVER_PID" "$WEB_PID"
