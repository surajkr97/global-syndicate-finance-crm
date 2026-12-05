#!/usr/bin/env bash
# Rebuild the demo database, start the app, record the walkthrough, and build a compressed MP4.
# usage: scripts/demo/run-demo.sh <out.mp4> [scenes]
#   scenes: comma list of admin,sales,ivr1,md,ivr2,rest for a partial dry run
# Needs: the gsf-pg-test Postgres container (see testing notes), ffmpeg, macOS `say`,
# and Playwright's chromium_headless_shell (DEMO_CHROME overrides its path).
set -euo pipefail
OUT_MP4=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); SCENES=${2:-}
KIT=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$KIT/../.." && pwd)
WORK=${DEMO_WORK:-$(mktemp -d -t gsf-demo)}
PG_DB=gsf_demo
PG_URL=${DEMO_PG_URL:-postgresql://gsf:gsf@127.0.0.1:5442/$PG_DB}
API_PORT=8000; WEB_PORT=3000
export DEMO_CHROME=${DEMO_CHROME:-$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell}

for p in $API_PORT $WEB_PORT; do
  if lsof -iTCP:$p -sTCP:LISTEN -P >/dev/null 2>&1; then echo "port $p is busy" >&2; exit 1; fi
done
[ -f "$WORK/audio/ivr_prompt.aiff" ] || "$KIT/make-audio.sh" "$WORK/audio"

docker exec gsf-pg-test psql -U gsf -d crm_full_test -qc "drop database if exists $PG_DB" -c "create database $PG_DB"
cd "$REPO/backend"
export DATABASE_URL=$PG_URL ENVIRONMENT=development SECRET_KEY=demo-secret-key-not-for-production-use-0123456789
export PUBLIC_API_URL=https://crm.globalsyndicatefinance.example
./venv/bin/alembic upgrade head >/dev/null
./venv/bin/python create_missing_tables.py >/dev/null
./venv/bin/python scripts/bootstrap_company.py --name "Global Syndicate Finance" --code GSF --admin-password 'Demo@2026' >/dev/null
./venv/bin/python scripts/seed_demo_gsf.py > "$WORK/seed.log"
TOKEN=$(cat .demo_ivr_token)

./venv/bin/uvicorn app.main:app --host 127.0.0.1 --port $API_PORT > "$WORK/api.log" 2>&1 &
API_PID=$!
cd "$REPO/frontend"
BACKEND_URL=http://127.0.0.1:$API_PORT npm run -s build > "$WORK/build.log" 2>&1
BACKEND_URL=http://127.0.0.1:$API_PORT npx next start -H 127.0.0.1 -p $WEB_PORT > "$WORK/web.log" 2>&1 &
WEB_PID=$!
trap 'kill $API_PID $WEB_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -sf http://127.0.0.1:$API_PORT/health >/dev/null && curl -sf http://127.0.0.1:$WEB_PORT/login >/dev/null && break
  sleep 1
done

cd "$KIT"
PW_MODULE="$REPO/frontend/node_modules/@playwright/test" DEMO_TOKEN=$TOKEN DEMO_OUT="$WORK/record" DEMO_ONLY=$SCENES \
  DEMO_BASE=http://127.0.0.1:$WEB_PORT DEMO_API=http://127.0.0.1:$API_PORT node record-demo.js
node build-video.js "$WORK/record" "$WORK/audio" "$OUT_MP4" --crf "${CRF:-28}"
