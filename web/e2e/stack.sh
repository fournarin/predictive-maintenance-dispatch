#!/usr/bin/env bash
# A stack over a freshly seeded demo world, for the browser flows and the screen
# checks: migrate, seed, start the API and the built web server, wait for both.
# Run from the repository root, after `npm run build` in web/, on an empty database:
#
#   DATABASE_URL=postgresql://.../pdm_e2e API_PORT=8001 WEB_PORT=3001 web/e2e/stack.sh
#
# It leaves both running; their process ids and logs are in $STACK_DIR.
set -euo pipefail

: "${DATABASE_URL:?set DATABASE_URL to an empty database}"
export API_PORT="${API_PORT:-8001}" STACK_DIR="${STACK_DIR:-/tmp/pdm-stack-${API_PORT:-8001}}"
export STORAGE_DIR="${STORAGE_DIR:-$STACK_DIR/storage}" CONFIG_DIR="${CONFIG_DIR:-config}" PYTHONPATH=.
WEB_PORT="${WEB_PORT:-3001}"
mkdir -p "$STORAGE_DIR"

uv run alembic upgrade head
nohup uv run python -m pdm.api >"$STACK_DIR/api.log" 2>&1 &
echo $! >"$STACK_DIR/api.pid"
# The demo plant has everything the flows walk through: a job under way with its
# energy isolated, manuals in the index, questions waiting for the shift lead. The
# screen checks seed worlds of their own and ask for accounts only (SEED=accounts).
if [ "${SEED:-plant}" = plant ]; then
  uv run python scripts/seed_demo_plant.py
else
  uv run python scripts/seed_demo.py --demo-passwords
fi

server=web/.next/standalone
mkdir -p "$server/.next"
cp -R web/.next/static "$server/.next/"
cp -R web/public "$server/"
API_URL="http://localhost:$API_PORT" PORT="$WEB_PORT" HOSTNAME=127.0.0.1 \
  nohup node "$server/server.js" >"$STACK_DIR/web.log" 2>&1 &
echo $! >"$STACK_DIR/web.pid"

for _ in $(seq 60); do
  if curl -sf "localhost:$API_PORT/health" >/dev/null && curl -sf "localhost:$WEB_PORT/sign-in" >/dev/null; then
    exit 0
  fi
  sleep 1
done
echo "the stack did not answer in 60 seconds" >&2
tail -20 "$STACK_DIR"/*.log >&2
exit 1
