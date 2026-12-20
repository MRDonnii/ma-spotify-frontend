#!/usr/bin/env bash
# Builds the local branches design + equalizer (what is committed there) and puts
# VARIANT straight on this server, without GitHub. Push the branches afterwards.
# Config: ~/.config/ma-spotify/deploy.env, as for ma-ui-sync.
set -euo pipefail
# shellcheck source=/dev/null
source "${MA_UI_ENV:-$HOME/.config/ma-spotify/deploy.env}"
export REPO_DIR
VARIANT=${VARIANT:-both}
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/ma-ui-sync.lock"
flock -w 600 9

base=$(git -C "$REPO_DIR" show design:UPSTREAM_BASE)
active=$(cat "$UI_DIR/active/VERSION.txt" 2>/dev/null || true)
if [[ "$active" == "spotify-ui "* && "$active" != "spotify-ui $base "* && "${FORCE:-0}" != 1 ]]; then
  echo "stop: serveren kører '$active', men de lokale grene bygger på $base (hent dem fra origin først)"
  exit 1
fi
stamp=$(git -C "$REPO_DIR" rev-parse --short=7 design).$(git -C "$REPO_DIR" rev-parse --short=7 equalizer)
out="$UI_DIR/builds/$base-$stamp"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"$(dirname "$0")/build.sh" "$VARIANT" "$tmp/out" > "$tmp/log" 2>&1 || { tail -15 "$tmp/log"; exit 1; }
mkdir -p "$out"
rsync -rt --inplace --delete-after "$tmp/out/" "$out/"
rsync -rt --inplace --delete-after --exclude VERSION.txt "$tmp/out/" "$UI_DIR/active/"
echo "spotify-ui $base $stamp" > "$UI_DIR/active/VERSION.txt"
echo "$(date '+%F %T') deployed (local, $VARIANT): spotify-ui $base $stamp" | tee -a "$UI_DIR/sync.log"
echo "$(date '+%F %T') OK spotify-ui $base $stamp (lokal udrulning)" > "$UI_DIR/STATUS.txt"
