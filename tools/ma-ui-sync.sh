#!/usr/bin/env bash
# Keeps our interface in step with the running Music Assistant server. Run
# periodically (systemd timer). The sources are two independent branches on the
# upstream frontend: "design" (Spotify-style look) and "equalizer". When the
# server's pinned music-assistant-frontend version changes, both are rebased onto
# that upstream tag, the three variants (design, equalizer, both) are built, the
# one in VARIANT goes live here, and all of them are published as a GitHub
# release for other servers (install/install.sh). The rebased branches are pushed
# (old tips kept as <branch>-pre-<version>), so every step stays small.
# If anything fails, the newest working build stays in use, a few versions behind
# the server; ON_FAIL=stock deploys the stock frontend instead. The reason is in
# sync.log and STATUS.txt, and the same failure is not retried until a branch on
# origin changes (or FORCE=1).
#
# Config (not in git): ~/.config/ma-spotify/deploy.env
#   MA_URL=http://<server>:8095        # MA server base URL
#   UI_DIR=/path/to/share/music-assistant-ui   # holds active/, builds/, stock/
#   REPO_DIR=/path/to/frontend/clone   # clone with remotes origin + upstream
#   TOOLS_DIR=/path/to/this/folder     # the tools branch: build.sh, publish.sh
#   VARIANT=both                       # what runs here: both, design or equalizer
set -euo pipefail
# shellcheck source=/dev/null
source "${MA_UI_ENV:-$HOME/.config/ma-spotify/deploy.env}"
PATH="$HOME/.local/bin:$PATH"
VARIANT=${VARIANT:-both}
BRANCHES=(design equalizer)
export REPO_DIR

log() { echo "$(date '+%F %T') $*" | tee -a "$UI_DIR/sync.log"; }
status() { echo "$(date '+%F %T') $*" > "$UI_DIR/STATUS.txt"; }

# one run at a time: a manual run and the timer must not write active/ together
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/ma-ui-sync.lock"
flock -n 9 || exit 0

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
# a failed rebase is only retried when the branch on origin has changed
failed_file="$UI_DIR/last-failed"
origin_sha=$(git -C "$REPO_DIR" ls-remote origin "${BRANCHES[@]/#/refs/heads/}" | cut -f1 | paste -sd-) || true
if [[ -n "$current" && "${FORCE:-0}" != 1 && -n "$origin_sha" &&
  "$(cat "$failed_file" 2>/dev/null)" == "$frontend_version $origin_sha" ]]; then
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
  local conflicts
  conflicts=$(cat "$work/conflicts" 2>/dev/null || true)
  status "FALLBACK stock $frontend_version (server $server_version): spotify-ui needs a manual rebase${conflicts:+ (conflicts: $conflicts)}, see sync.log"
}

# the newest build of our own that is complete enough to serve
last_spotify_build() {
  local dir
  while read -r dir; do
    [[ -f "$dir/index.html" && -f "$dir/__init__.py" && -d "$dir/assets" ]] && { echo "$dir"; return 0; }
  done < <(ls -td "$UI_DIR"/builds/*/ 2>/dev/null)
  return 1
}

keep_spotify() {
  local dir name conflicts
  dir=$(last_spotify_build) || return 1
  name=$(basename "$dir")
  # already in use: leave the files alone
  [[ "$current" == "spotify-ui ${name%-*} ${name##*-}" ]] ||
    deploy "${dir%/}" "spotify-ui ${name%-*} ${name##*-}" || return 1
  conflicts=$(cat "$work/conflicts" 2>/dev/null || true)
  log "kept spotify-ui $name for server $server_version"
  status "BEHIND spotify-ui $name kept (server $server_version wants $frontend_version): needs a manual rebase${conflicts:+ (conflicts: $conflicts)}, see sync.log"
}

work=$(mktemp -d)
trap 'git -C "$REPO_DIR" worktree remove --force "$work/src" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

as_sync=(-c user.name=ma-ui-sync -c user.email=ma-ui-sync@localhost)

# rebases one branch onto $frontend_version; its new tip goes to $work/<branch>
rebase_branch() {
  local branch=$1 base old_tip
  git -C "$REPO_DIR" fetch -q origin "$branch" || return 1
  old_tip=$(git -C "$REPO_DIR" rev-parse "origin/$branch")
  echo "$old_tip" > "$work/$branch.old"
  base=$(git -C "$REPO_DIR" show "$old_tip:UPSTREAM_BASE")
  if [[ "$base" == "$frontend_version" ]]; then
    echo "$old_tip" > "$work/$branch"
    return 0
  fi
  git -C "$REPO_DIR" worktree add -q --detach "$work/src" "$old_tip" || return 1
  cd "$work/src" || return 1
  log "rebasing $branch ($(git rev-list --count "$base..HEAD") commits) from $base onto $frontend_version"
  if ! git "${as_sync[@]}" rebase -q --onto "$frontend_version" "$base" >>"$UI_DIR/sync.log" 2>&1; then
    local conflicts
    conflicts=$(git diff --name-only --diff-filter=U | paste -sd' ')
    log "REBASE CONFLICT in $branch, $base -> $frontend_version: ${conflicts:-no files listed}"
    echo "$branch: ${conflicts:-?}" > "$work/conflicts"
    git rebase --abort
    return 1
  fi
  echo "$frontend_version" > UPSTREAM_BASE
  git add UPSTREAM_BASE
  # kept inside the branch's last commit, so the branch does not grow with every version
  git "${as_sync[@]}" commit -q --amend --no-edit || return 1
  git rev-parse HEAD > "$work/$branch"
  cd / && git -C "$REPO_DIR" worktree remove --force "$work/src"
}

push_branch() {
  local branch=$1 new old
  new=$(cat "$work/$branch") old=$(cat "$work/$branch.old")
  [[ "$new" != "$old" ]] || return 0
  git -C "$REPO_DIR" push -q origin "$old:refs/heads/$branch-pre-$frontend_version" 2>>"$UI_DIR/sync.log" ||
    log "note: backup ref $branch-pre-$frontend_version not pushed (exists already?)"
  git -C "$REPO_DIR" push -q --force-with-lease="$branch:$old" origin "$new:refs/heads/$branch" >>"$UI_DIR/sync.log" 2>&1 ||
    log "WARNING: could not push rebased $branch; deploying the build anyway"
}

build_ours() {
  git -C "$REPO_DIR" fetch -q upstream "refs/tags/$frontend_version:refs/tags/$frontend_version" || return 1
  local branch variant stamp out
  for branch in "${BRANCHES[@]}"; do rebase_branch "$branch" || return 1; done
  export DESIGN_REF EQUALIZER_REF
  DESIGN_REF=$(cat "$work/design") EQUALIZER_REF=$(cat "$work/equalizer")
  stamp=$(git -C "$REPO_DIR" rev-parse --short=7 "$DESIGN_REF").$(git -C "$REPO_DIR" rev-parse --short=7 "$EQUALIZER_REF")
  # what runs here first: it must work before anything is pushed
  "$TOOLS_DIR/build.sh" "$VARIANT" "$work/out/$VARIANT" >>"$UI_DIR/sync.log" 2>&1 || { log "build of $VARIANT failed"; return 1; }
  for branch in "${BRANCHES[@]}"; do push_branch "$branch"; done
  out="$UI_DIR/builds/$frontend_version-$stamp"
  mkdir -p "$out"
  cp -r "$work/out/$VARIANT/." "$out/" || return 1
  deploy "$out" "spotify-ui $frontend_version $stamp" || return 1
  # the other variants and the release are for others: a failure there is only noted
  for variant in design equalizer both; do
    [[ "$variant" == "$VARIANT" ]] ||
      "$TOOLS_DIR/build.sh" "$variant" "$work/out/$variant" >>"$UI_DIR/sync.log" 2>&1 ||
      { log "note: build of $variant failed, not in the release"; rm -rf "$work/out/$variant"; }
  done
  "$TOOLS_DIR/publish.sh" "ui-$frontend_version-$stamp" "$frontend_version" "$work/out" >>"$UI_DIR/sync.log" 2>&1 ||
    log "note: release ui-$frontend_version-$stamp not published"
}

if (build_ours); then
  rm -f "$failed_file"
else
  log "rebase/build onto $frontend_version failed"
  if [[ "${ON_FAIL:-keep}" == stock ]] || ! keep_spotify; then
    log "falling back to stock"
    deploy_stock
  fi
  # remember what failed, so the timer does not redo it every 10 minutes
  [[ -z "$origin_sha" ]] || echo "$frontend_version $origin_sha" > "$failed_file"
fi
