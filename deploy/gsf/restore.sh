#!/usr/bin/env bash
# Restore a backup folder made by backup.sh into the running postgres and the file volumes.
# Usage: restore.sh <backup folder> --yes
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE=(docker compose -p gsf -f "$HERE/docker-compose.yml" --env-file "${GSF_ENV:-/opt/gsf/gsf.env}")

if [ "$#" -ne 2 ] || [ "$2" != "--yes" ]; then
    echo "usage: $0 <backup folder> --yes   (replaces the gsf database and files)" >&2
    exit 2
fi
src="$(cd "$1" && pwd)"
[ -f "$src/gsf.dump" ] && [ -f "$src/files.tar.gz" ] || { echo "$src needs gsf.dump and files.tar.gz" >&2; exit 2; }

"${COMPOSE[@]}" stop jobs api web
"${COMPOSE[@]}" up -d --wait postgres

"${COMPOSE[@]}" exec -T postgres psql -U gsf -d postgres -v ON_ERROR_STOP=1 \
    -c "DROP DATABASE IF EXISTS gsf WITH (FORCE)" -c "CREATE DATABASE gsf OWNER gsf"
"${COMPOSE[@]}" exec -T postgres pg_restore -U gsf -d gsf --no-owner --exit-on-error < "$src/gsf.dump"

docker run --rm -i \
    -v gsf_uploads:/dst/uploads \
    -v gsf_chatfiles:/dst/chatfiles \
    alpine:3 sh -c 'rm -rf /dst/uploads/* /dst/chatfiles/* && tar -C /dst -xzf - && chown -R 10001:10001 /dst/uploads /dst/chatfiles' \
    < "$src/files.tar.gz"

"${COMPOSE[@]}" up -d --wait api web jobs
echo "restored from $src"
