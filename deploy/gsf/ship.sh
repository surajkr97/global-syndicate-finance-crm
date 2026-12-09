#!/usr/bin/env bash
# Ship a git ref to the GSF server and rebuild. Usage: ship.sh <ssh-target> [git-ref]
# Backs up an existing database first, and stops before restarting anything if it needs migrations.
set -euo pipefail

target="${1:?usage: ship.sh <ssh-target> [git-ref]}"
ref="${2:-HEAD}"
root="$(git rev-parse --show-toplevel)"
cd "$root"

if [ -n "$(git status --porcelain)" ]; then
    echo "worktree is dirty; commit or stash first" >&2
    exit 1
fi
sha="$(git rev-parse --verify "$ref^{commit}")"

echo "shipping $sha to $target"
git archive "$sha" | ssh "$target" "set -e; mkdir -p /opt/gsf/releases/$sha && tar -x -C /opt/gsf/releases/$sha"

ssh "$target" bash -s -- "$sha" <<'REMOTE'
set -euo pipefail
sha="$1"
release="/opt/gsf/releases/$sha"
echo "$sha" > "$release/DEPLOYED_COMMIT"
dc() { docker compose -p gsf -f "$release/deploy/gsf/docker-compose.yml" --env-file /opt/gsf/gsf.env "$@"; }

dc build
[ -e /opt/gsf/current ] || ln -sfn "$release" /opt/gsf/current

dc up -d --wait postgres redis
current="$(dc run --rm -T api alembic current 2>/dev/null </dev/null | awk '/^[0-9a-z_]+/ {print $1}' | sort | tr '\n' ' ')"
if [ -n "$current" ]; then
    echo "backing up before the deploy"
    "$release/deploy/gsf/backup.sh" </dev/null
fi
heads="$(dc run --rm -T api alembic heads 2>/dev/null </dev/null | awk '/^[0-9a-z_]+/ {print $1}' | sort | tr '\n' ' ')"
if [ "$current" != "$heads" ]; then
    echo "database is at '${current:-none}', code expects '$heads'." >&2
    echo "nothing was restarted.${current:+ A backup was just taken.} Migrate:" >&2
    echo "  docker compose -p gsf -f $release/deploy/gsf/docker-compose.yml --env-file /opt/gsf/gsf.env run --rm api alembic upgrade head" >&2
    echo "and run ship.sh again." >&2
    exit 3
fi

dc up -d --wait
ln -sfn "$release" /opt/gsf/current
dc ps

# The build cache is shared with other projects on this host; keep the most recently used 10 GiB.
docker builder prune -af --max-used-space 10GB >/dev/null

cd /opt/gsf/releases
ls -1t | tail -n +4 | xargs -r rm -rf --
REMOTE
