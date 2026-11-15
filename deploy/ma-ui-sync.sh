#!/usr/bin/env bash
# Keeps the Spotify-style frontend in step with the running Music Assistant
# server. Run periodically (systemd timer). When the server's pinned
# music-assistant-frontend version changes, the spotify-ui branch is rebased
# onto that upstream tag and rebuilt. If the rebase or build fails, the stock
# frontend of that version is deployed instead, so the UI never runs out of
# step with the server.
#
# Config (not in git): ~/.config/ma-spotify/deploy.env
#   MA_URL=http://<server>:8095        # MA server base URL
#   UI_DIR=/path/to/share/music-assistant-ui   # holds active/, builds/, stock/
#   REPO_DIR=/path/to/frontend/clone   # clone with remotes origin + upstream
set -euo pipefail
# shellcheck source=/dev/null
source "${MA_UI_ENV:-$HOME/.config/ma-spotify/deploy.env}"
PATH="$HOME/.local/bin:$PATH"

log() { echo "$(date '+%F %T') $*" | tee -a "$UI_DIR/sync.log"; }
status() { echo "$(date '+%F %T') $*" > "$UI_DIR/STATUS.txt"; }

# a PAUSE file in UI_DIR holds the current active/ (e.g. the stock UI while debugging)
[[ -f "$UI_DIR/PAUSE" ]] && exit 0

server_version=$(curl -fsS -m 15 "$MA_URL/info" | jq -r .server_version)
frontend_version=${FRONTEND_VERSION:-}
[[ -n "$frontend_version" ]] || frontend_version=$(curl -fsS -m 30 \
  "https://raw.githubusercontent.com/music-assistant/server/$server_version/pyproject.toml" |
  grep -oP 'music-assistant-frontend(==| @ \S*/download/)\K[0-9.]+' | head -1) || true
# dev-udgaver af serveren angiver frontenden som wheel-URL fra GitHub i stedet for ==version
[[ -n "$frontend_version" ]] || { log "kunne ikke finde frontend-version for server $server_version"; exit 1; }
current=$(cat "$UI_DIR/active/VERSION.txt" 2>/dev/null || true)

# VERSION.txt: "<kind> <frontend-version> <sha>"
if [[ "$current" == "spotify-ui $frontend_version "* && "${FORCE:-0}" != 1 ]]; then
  exit 0
fi
log "server $server_version wants frontend $frontend_version (active: ${current:-none})"

deploy() { # <source dir> <version line>
  local src=$1 line=$2
  [[ -f "$src/index.html" && -f "$src/__init__.py" ]] || { log "refusing incomplete build $src"; return 1; }
  # update in place: the container bind-mounts this directory
  rsync -rt --inplace --delete-after --exclude VERSION.txt "$src/" "$UI_DIR/active/"
  echo "$line" > "$UI_DIR/active/VERSION.txt"
  log "deployed: $line"
  status "OK $line (server $server_version)"
}

deploy_stock() {
  local dir="$UI_DIR/stock/$frontend_version"
  if [[ ! -f "$dir/index.html" ]]; then
    local tmp url
    tmp=$(mktemp -d)
    url=$(curl -fsS "https://pypi.org/pypi/music-assistant-frontend/$frontend_version/json" |
      jq -r '[.urls[] | select(.filename | endswith(".whl"))][0].url' 2>/dev/null) || true
    [[ -n "$url" && "$url" != null ]] ||
      url="https://github.com/music-assistant/frontend/releases/download/$frontend_version/music_assistant_frontend-$frontend_version-py3-none-any.whl"
    curl -fsSL -o "$tmp/f.whl" "$url"
    python3 -m zipfile -e "$tmp/f.whl" "$tmp/x"
    mkdir -p "$dir"
    cp -r "$tmp/x/music_assistant_frontend/." "$dir/"
    rm -rf "$tmp"
  fi
  deploy "$dir" "stock $frontend_version -"
  status "FALLBACK stock $frontend_version (server $server_version): spotify-ui needs a manual rebase, see sync.log"
}

work=$(mktemp -d)
trap 'git -C "$REPO_DIR" worktree remove --force "$work/src" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

build_spotify() {
  git -C "$REPO_DIR" fetch -q upstream "refs/tags/$frontend_version:refs/tags/$frontend_version"
  git -C "$REPO_DIR" fetch -q origin spotify-ui
  git -C "$REPO_DIR" worktree add -q --detach "$work/src" origin/spotify-ui || return 1
  cd "$work/src" || return 1
  local base
  base=$(cat UPSTREAM_BASE)
  if [[ "$base" != "$frontend_version" ]]; then
    git -c user.name=ma-ui-sync -c user.email=ma-ui-sync@localhost \
      rebase -q --onto "$frontend_version" "$base" || { git rebase --abort; return 1; }
    echo "$frontend_version" > UPSTREAM_BASE
  fi
  corepack pnpm install -q --frozen-lockfile >>"$UI_DIR/sync.log" 2>&1 || return 1
  corepack pnpm build >>"$UI_DIR/sync.log" 2>&1 || return 1
  local sha out
  sha=$(git rev-parse --short HEAD)
  out="$UI_DIR/builds/$frontend_version-$sha"
  mkdir -p "$out"
  cp -r music_assistant_frontend/. "$out/" || return 1
  deploy "$out" "spotify-ui $frontend_version $sha"
}

if ! (build_spotify); then
  log "spotify-ui rebase/build onto $frontend_version failed, falling back to stock"
  deploy_stock
fi
