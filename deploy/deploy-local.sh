#!/usr/bin/env bash
# Build this working copy and put it straight on the Music Assistant server,
# without going through GitHub. Push afterwards: when the server's frontend
# version changes, ma-ui-sync rebuilds from origin/spotify-ui.
# Config: same ~/.config/ma-spotify/deploy.env as ma-ui-sync.
set -euo pipefail
# shellcheck source=/dev/null
source "${MA_UI_ENV:-$HOME/.config/ma-spotify/deploy.env}"
cd "$(dirname "$0")/.."
# never write active/ together with ma-ui-sync
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/ma-ui-sync.lock"
flock -w 300 9

base=$(cat UPSTREAM_BASE)
active=$(cat "$UI_DIR/active/VERSION.txt" 2>/dev/null || true)
if [[ "$active" == "spotify-ui "* && "$active" != "spotify-ui $base "* && "${FORCE:-0}" != 1 ]]; then
  echo "stop: serveren kører '$active', men denne kopi bygger på $base (hent origin/spotify-ui først)"
  exit 1
fi
sha=$(git rev-parse --short HEAD)
[[ -z "$(git status --porcelain)" ]] || sha+="x$(date +%H%M)"

corepack pnpm install -q --frozen-lockfile
corepack pnpm build > /tmp/ma-ui-build.log 2>&1 || { tail -15 /tmp/ma-ui-build.log; exit 1; }
[[ -f music_assistant_frontend/index.html && -f music_assistant_frontend/__init__.py ]]

out="$UI_DIR/builds/$base-$sha"
mkdir -p "$out"
rsync -rt --inplace --delete-after music_assistant_frontend/ "$out/"
rsync -rt --inplace --delete-after --exclude VERSION.txt music_assistant_frontend/ "$UI_DIR/active/"
echo "spotify-ui $base $sha" > "$UI_DIR/active/VERSION.txt"
echo "$(date '+%F %T') deployed (local): spotify-ui $base $sha" | tee -a "$UI_DIR/sync.log"
echo "$(date '+%F %T') OK spotify-ui $base $sha (lokal udrulning)" > "$UI_DIR/STATUS.txt"
