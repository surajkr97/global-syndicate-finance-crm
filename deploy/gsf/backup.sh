#!/usr/bin/env bash
# Dump the GSF database and files, keep them locally, copy them to Azure Blob.
# Run from cron as a user in the docker group. BACKUP_UPLOAD=0 skips the upload.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE=(docker compose -p gsf -f "$HERE/docker-compose.yml" --env-file "${GSF_ENV:-/opt/gsf/gsf.env}")
BACKUP_DIR="${BACKUP_DIR:-/var/backups/gsf}"
BACKUP_ACCOUNT="${BACKUP_ACCOUNT:-gsfcrmbackups}"
BACKUP_CONTAINER="${BACKUP_CONTAINER:-backups}"
BACKUP_UPLOAD="${BACKUP_UPLOAD:-1}"
KEEP_DAYS="${KEEP_DAYS:-14}"

ts="$(date -u +%Y%m%dT%H%M%SZ)"
dest="$BACKUP_DIR/$ts"
umask 077
mkdir -p "$dest"

"${COMPOSE[@]}" exec -T postgres pg_dump -U gsf -d gsf -Fc > "$dest/gsf.dump"
"${COMPOSE[@]}" exec -T postgres pg_restore --list < "$dest/gsf.dump" > /dev/null

docker run --rm \
    -v gsf_uploads:/src/uploads:ro \
    -v gsf_chatfiles:/src/chatfiles:ro \
    alpine:3 tar -C /src -czf - uploads chatfiles > "$dest/files.tar.gz"

chmod 600 "$dest"/*

if [ "$BACKUP_UPLOAD" = "1" ]; then
    token="$(curl -sf -H Metadata:true \
        "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fstorage.azure.com%2F" \
        | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')"
    for f in gsf.dump files.tar.gz; do
        url="https://$BACKUP_ACCOUNT.blob.core.windows.net/$BACKUP_CONTAINER/$ts/$f"
        curl -sf -X PUT -H "Authorization: Bearer $token" -H "x-ms-version: 2021-08-06" \
            -H "x-ms-blob-type: BlockBlob" --data-binary "@$dest/$f" "$url"
        local_size="$(wc -c < "$dest/$f" | tr -d ' ')"
        remote_size="$(curl -sfI -H "Authorization: Bearer $token" -H "x-ms-version: 2021-08-06" "$url" \
            | tr -d '\r' | awk 'tolower($1)=="content-length:" {print $2}')"
        if [ "$local_size" != "$remote_size" ]; then
            echo "upload mismatch for $f: local $local_size, remote ${remote_size:-none}" >&2
            exit 1
        fi
    done
fi

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
echo "backup $ts ok"
