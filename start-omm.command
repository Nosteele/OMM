#!/bin/bash
# OMM dev launcher for macOS (also works on Linux). Double-click in Finder, or run ./start-omm.command
# Starts Postgres in Podman (or Docker), loads the player seed on first run, then runs the API
# and opens http://localhost:5080. Close this window or press Ctrl+C to stop the API.
# Add --reset to wipe the database and reload the 12,000-player seed.
cd "$(dirname "$0")/server" || exit 1

pause_exit() { echo; read -n 1 -s -r -p "Press any key to close..."; echo; exit "$1"; }

if command -v podman >/dev/null 2>&1; then
  ENGINE=podman
  podman machine start >/dev/null 2>&1   # no-op if already running or on Linux
  if podman compose version >/dev/null 2>&1; then COMPOSE="podman compose"
  elif command -v podman-compose >/dev/null 2>&1; then COMPOSE="podman-compose"
  else echo "Podman is installed but has no compose tool. In Podman Desktop, open Settings > Resources > Compose and click Setup."; pause_exit 1; fi
elif command -v docker >/dev/null 2>&1; then
  ENGINE=docker; COMPOSE="docker compose"
else
  echo "Neither Podman nor Docker was found. Install Podman Desktop: https://podman-desktop.io"; pause_exit 1
fi

if ! command -v dotnet >/dev/null 2>&1; then
  echo ".NET 8 SDK not found. Install it from https://dotnet.microsoft.com/download/dotnet/8.0"; pause_exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js not found (the server uses it to sim league matches). Install it from https://nodejs.org"; pause_exit 1
fi

if [ "$1" = "--reset" ]; then
  echo "Resetting the database..."
  $COMPOSE down -v
fi

echo "Starting Postgres with $ENGINE..."
$COMPOSE up -d || { echo "Could not start the database."; pause_exit 1; }

echo "Waiting for the database (the first start loads 12,000 players, about 30-60 seconds)..."
for i in $(seq 1 120); do
  if $COMPOSE exec -T db pg_isready -h localhost -U postgres -d omm >/dev/null 2>&1; then READY=1; break; fi
  sleep 2
done
if [ -z "$READY" ]; then echo "The database did not come up. See: $COMPOSE logs db"; pause_exit 1; fi
echo "Database ready."

# Bring an older database up to date (safe to run every time).
for DB in omm omm_test; do
  $COMPOSE exec -T db psql -q -U postgres -d $DB -c "set client_min_messages = warning" \
    -f /docker-entrypoint-initdb.d/04-matches.sql -f /docker-entrypoint-initdb.d/05-league.sql -f /docker-entrypoint-initdb.d/06-draft-plan.sql >/dev/null 2>&1
done

( sleep 8; open "http://localhost:5080" 2>/dev/null || xdg-open "http://localhost:5080" >/dev/null 2>&1 ) &
echo "Starting the OMM API on http://localhost:5080 (Ctrl+C to stop)..."
dotnet run --project src/Omm.Api
pause_exit 0
