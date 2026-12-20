#!/usr/bin/env bash
# Builds the local branches design + equalizer (what is committed there) and puts
# VARIANT straight on this server, without GitHub. Push the branches afterwards:
# ma-ui-sync then publishes them for others, without touching what runs here.
# Until then it leaves this deployment alone, unless the server changes version.
# Config: ~/.config/ma-spotify/deploy.env, as for ma-ui-sync.
set -euo pipefail
# shellcheck source=/dev/null
source "${MA_UI_ENV:-$HOME/.config/ma-spotify/deploy.env}"
export REPO_DIR UI_DIR
VARIANT=${VARIANT:-both}
tools=$(dirname "$(readlink -f "$0")")
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/ma-ui-sync.lock"
flock -w 600 9 || { echo "FEJL: ma-ui-sync er i gang, prøv igen om lidt"; exit 1; }

base=$(git -C "$REPO_DIR" show design:UPSTREAM_BASE)
active=$(cat "$UI_DIR/active/VERSION.txt" 2>/dev/null || true)
if [[ "$active" == "spotify-ui "* && "$active" != "spotify-ui $base "* && "${FORCE:-0}" != 1 ]]; then
  echo "stop: serveren kører '$active', men de lokale grene bygger på $base (hent dem fra origin først)"
  exit 1
fi
# fixed before the build, so a commit made meanwhile is not given the name
DESIGN_REF=$(git -C "$REPO_DIR" rev-parse design) EQUALIZER_REF=$(git -C "$REPO_DIR" rev-parse equalizer)
export DESIGN_REF EQUALIZER_REF
id=$VARIANT.${DESIGN_REF:0:7}.${EQUALIZER_REF:0:7}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"$tools/build.sh" "$VARIANT" "$tmp/out" >"$tmp/log" 2>&1 || { tail -15 "$tmp/log"; exit 1; }
line=$("$tools/live.sh" "$tmp/out" "$base" "$id") || { echo "FEJL: kunne ikke kopiere til $UI_DIR: $line"; exit 1; }
echo "$line" >"$UI_DIR/local-deploy"
echo "$(date '+%F %T') deployed (local): $line" | tee -a "$UI_DIR/sync.log"
echo "$(date '+%F %T') OK $line (lokal udrulning)" >"$UI_DIR/STATUS.txt"
