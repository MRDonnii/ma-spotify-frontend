#!/usr/bin/env bash
# Keeps our interface in step with the running Music Assistant server. Run
# periodically (systemd timer). The sources are two independent branches on the
# upstream frontend: "design" (Spotify-style look) and "equalizer". When the
# server asks for another frontend version, or a branch on origin has changed,
# both are rebased onto that upstream tag, VARIANT is built and goes live here,
# and all three variants (design, equalizer, both) are published as a GitHub
# release for other servers (install/install.sh). The rebased branches are pushed
# (old tips kept as <branch>-pre-<version>), so every step stays small.
# If anything fails, the build that runs stays in use, a few versions behind the
# server; ON_FAIL=stock deploys the stock frontend instead. The reason is in
# STATUS.txt and sync.log. A conflict or build error is retried when a branch
# on origin changes, after a day, or with FORCE=1; a network error on the next run.
#
# Config (not in git): ~/.config/ma-spotify/deploy.env
#   MA_URL=http://<server>:8095        # MA server base URL
#   UI_DIR=/path/to/share/music-assistant-ui   # holds active/, builds/, stock/
#   REPO_DIR=/path/to/frontend/clone   # clone with remotes origin + upstream
#   VARIANT=both                       # what runs here: both, design or equalizer
#   TOOLS_DIR=/path/to/this/folder     # only if this script is copied elsewhere;
#                                      # a symlink to it needs nothing
set -euo pipefail
# shellcheck source=/dev/null
source "${MA_UI_ENV:-$HOME/.config/ma-spotify/deploy.env}"
PATH="$HOME/.local/bin:$PATH"
VARIANT=${VARIANT:-both}
TOOLS_DIR=${TOOLS_DIR:-$(dirname "$(readlink -f "$0")")}
BRANCHES=(design equalizer)
# what could not be sent to GitHub yet: releases (ui-*) and branches (push)
WAITING="${XDG_CACHE_HOME:-$HOME/.cache}/ma-ui-sync"
LOG="$UI_DIR/sync.log"
export REPO_DIR UI_DIR
[[ -x "$TOOLS_DIR/live.sh" ]] || { echo "FEJL: $TOOLS_DIR er ikke mappen med værktøjerne (TOOLS_DIR)"; exit 1; }
[[ -d "$UI_DIR" ]] || { echo "FEJL: mappen $UI_DIR findes ikke (er drevet koblet på?)"; exit 1; }

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }
status() {
  local prev next_word msg="$*"
  prev=$(awk '{print $3}' "$UI_DIR/STATUS.txt" 2>/dev/null || true)
  next_word=${msg%% *}
  echo "$(date '+%F %T') $msg" >"$UI_DIR/STATUS.txt"
  if [[ -n "${NOTIFY_WEBHOOK:-}" && -n "$prev" && "$prev" != "$next_word" ]]; then
    if [[ "$next_word" == BEHIND || "$next_word" == FALLBACK || "$prev" == BEHIND || "$prev" == FALLBACK ]]; then
      jq -nc --arg state "$next_word" --arg message "$msg" '{state:$state,message:$message}' |
        curl -fsS -m 10 -H "Content-Type: application/json" -d @- "$NOTIFY_WEBHOOK" >/dev/null 2>&1 || true
    fi
  fi
}

# one run at a time: a manual run and the timer must not write active/ together
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/ma-ui-sync.lock"
flock -n 9 || exit 0

# a PAUSE file in UI_DIR holds the current active/ (e.g. the stock UI while debugging)
[[ -f "$UI_DIR/PAUSE" ]] && exit 0

"$TOOLS_DIR/live.sh" resume

server_version=$(curl -fsS -m 15 "$MA_URL/info" | jq -r .server_version)
# dev builds of the server name the frontend as a wheel URL on GitHub, not ==version
version=${FRONTEND_VERSION:-}
[[ -n "$version" ]] || version=$(curl -fsS -m 30 \
  "https://raw.githubusercontent.com/music-assistant/server/$server_version/pyproject.toml" |
  grep -oP 'music-assistant-frontend(==| @ \S*/download/)\K[0-9]+(\.[0-9]+)+(\.?(post|dev|rc|a|b)[0-9]+)?' | head -1) || true
[[ -n "$version" ]] || { log "kunne ikke finde frontend-version for server $server_version"; exit 1; }
current=$(cat "$UI_DIR/active/VERSION.txt" 2>/dev/null || true) # "<kind> <frontend version> <id>"
# nothing that works there: do not wait for a push, put something back
[[ "$current" != afbrudt && -f "$UI_DIR/active/index.html" ]] || current=""

declare -A origin=() tip=() # tip: what to build from, origin's or a newer one not sent yet
while read -r sha ref; do origin[${ref#refs/heads/}]=$sha; done < <(
  git -C "$REPO_DIR" ls-remote origin "${BRANCHES[@]/#/refs/heads/}" 2>/dev/null)
for branch in "${BRANCHES[@]}"; do
  tip[$branch]=${origin[$branch]:-}
  [[ -n "${tip[$branch]}" ]] || { log "kan ikke læse grenen $branch på origin"; exit 1; }
done

# Sends the rebased branches in $WAITING/push, unless somebody has pushed since.
# tip[] holds them, sent or not, so a failed push does not start all over.
push_waiting() {
  local branch new old base name saved
  [[ -s "$WAITING/push" ]] || return 0
  : >"$WAITING/push.left"
  while read -r branch new old base; do
    [[ "${origin[$branch]}" == "$old" ]] || continue
    git -C "$REPO_DIR" cat-file -e "$new^{commit}" 2>/dev/null || continue # waited so long that git removed it
    tip[$branch]=$new saved=0
    # the old tip first: without a copy of it on GitHub nothing is replaced
    for name in "$branch-pre-$base" "$branch-pre-$base-${old:0:7}"; do
      ! git -C "$REPO_DIR" push -q origin "$old:refs/heads/$name" || { saved=1; break; }
    done
    ((saved)) && git -C "$REPO_DIR" push -q --force-with-lease="$branch:$old" origin "$new:refs/heads/$branch" ||
      echo "$branch $new $old $base" >>"$WAITING/push.left"
  done <"$WAITING/push"
  mv "$WAITING/push.left" "$WAITING/push"
  [[ ! -s "$WAITING/push" ]]
}

publish_waiting() {
  local dir tag version ok=0
  for dir in "$WAITING"/ui-*; do
    [[ -d "$dir" && "$dir" != *.part ]] || continue
    tag=$(basename "$dir") version=${tag#ui-}
    if "$TOOLS_DIR/publish.sh" "$tag" "${version%-*}" "$dir"; then rm -rf "$dir"; else ok=1; fi
  done
  return $ok
}

if [[ -s "$WAITING/push" ]] && push_waiting >/dev/null 2>&1; then
  log "pushed the waiting branches"
  sed -i 's/; grenene er ikke sendt[^;]*//' "$UI_DIR/STATUS.txt"
fi
if compgen -G "$WAITING/ui-*" >/dev/null && publish_waiting >/dev/null 2>&1; then
  log "published the waiting release"
  sed -i 's/; udgivelsen [^ ]* er ikke lagt[^;]*//' "$UI_DIR/STATUS.txt"
fi

# after a day a failure is tried once more, in case it was not the sources
find "$UI_DIR/last-failed" -mmin +1440 -delete 2>/dev/null || true
wanted() { echo "$version $VARIANT ${tip[design]} ${tip[equalizer]}"; }
if [[ "${FORCE:-0}" != 1 ]]; then
  if [[ "$current" == "spotify-ui $version "* && "$(cat "$UI_DIR/last-synced" 2>/dev/null)" == "$(wanted)" ]]; then
    # the server went back to the version we have
    ! grep -q BEHIND "$UI_DIR/STATUS.txt" || status "OK $current (server $server_version)"
    exit 0
  fi
  [[ -z "$current" || "$(cat "$UI_DIR/last-failed" 2>/dev/null)" != "$(wanted)" ]] || exit 0
fi
log "server $server_version wants frontend $version (active: ${current:-none})"
attempt=$(wanted)

work=$(mktemp -d)
trap 'git -C "$REPO_DIR" worktree remove --force "$work/src" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
why="" retry=0 unsent="" notes="" problem="" sources=""
fail() { why=$*; log "$why"; return 1; }       # needs a change on origin
fail_for_now() { retry=1; fail "$@"; }         # tried again on the next run
note() { notes+="; $*"; log "note: $*"; }

# moves one branch onto the tag $version; sets tip[branch]
rebase_branch() {
  local branch=$1 old=${tip[$1]} base conflicts here whole lost
  local src=(git -C "$work/src" -c user.name=ma-ui-sync -c user.email=ma-ui-sync@localhost)
  git -C "$REPO_DIR" fetch -q origin "$branch" 2>>"$LOG" || { fail_for_now "kunne ikke hente $branch"; return 1; }
  # does deploy-local's build run here, with commits that are not on GitHub?
  here=$(git -C "$REPO_DIR" rev-parse -q --verify "refs/heads/$branch") || here=none
  if [[ "$current" == "$(cat "$UI_DIR/local-deploy" 2>/dev/null)" && "$current" == *".${here:0:7}"* ]] &&
    ! git -C "$REPO_DIR" merge-base --is-ancestor "$here" "$old"; then unsent+=" $branch"; fi
  base=$(git -C "$REPO_DIR" show "$old:UPSTREAM_BASE" 2>>"$LOG") || { fail "$branch mangler UPSTREAM_BASE"; return 1; }
  [[ "$base" != "$version" ]] || return 0
  git -C "$REPO_DIR" rev-parse -q --verify "refs/tags/$base" >/dev/null ||
    git -C "$REPO_DIR" fetch -q upstream "refs/tags/$base:refs/tags/$base" 2>>"$LOG" ||
    { fail_for_now "kunne ikke hente $base fra Music Assistant"; return 1; }
  git -C "$REPO_DIR" worktree add -q --detach "$work/src" "$old" 2>>"$LOG" || { fail_for_now "kunne ikke åbne $branch"; return 1; }
  log "rebasing $branch from $base onto $version"
  if ! "${src[@]}" rebase -q --onto "refs/tags/$version" "refs/tags/$base" >>"$LOG" 2>&1; then
    conflicts=$("${src[@]}" diff --name-only --diff-filter=U | paste -sd' ')
    "${src[@]}" rebase --abort >/dev/null 2>&1 || true
    git -C "$REPO_DIR" worktree remove --force "$work/src" >/dev/null 2>&1 || true
    fail "$branch kan ikke flyttes fra $base til $version, konflikt i: ${conflicts:-se sync.log}"
    return 1
  fi
  # kept inside the branch's last commit, so the branch does not grow with every version
  echo "$version" >"$work/src/UPSTREAM_BASE"
  "${src[@]}" commit -q --amend --no-edit UPSTREAM_BASE 2>>"$LOG" || { fail "kunne ikke gemme $branch"; return 1; }
  # a rebase leaves out merge commits with what was corrected in them: compare with moving it all in one step
  if whole=$("${src[@]}" merge-tree --write-tree --merge-base="refs/tags/$base" "refs/tags/$version" "$old" 2>/dev/null); then
    lost=$("${src[@]}" diff --name-only "$whole" HEAD -- . ':!UPSTREAM_BASE' | paste -sd' ')
    [[ -z "$lost" ]] || { fail "$branch ville miste noget, når den flyttes fra $base til $version: $lost"; return 1; }
  fi
  tip[$branch]=$("${src[@]}" rev-parse HEAD)
  git -C "$REPO_DIR" worktree remove --force "$work/src"
}

build() { # <variant>; on failure $problem says why
  local code=0
  "$TOOLS_DIR/build.sh" "$1" "$work/out/$1" >"$work/build.log" 2>&1 || code=$?
  cat "$work/build.log" >>"$LOG"
  ((code)) || return 0
  rm -rf "$work/out/$1"
  problem=$(grep '^FEJL: ' "$work/build.log" | tail -1 | cut -c7-)
  problem=${problem:-$1 kunne ikke bygges}
  return "$code"
}

build_ours() {
  local branch code=0 id rebase_why=""
  git -C "$REPO_DIR" fetch -q upstream "refs/tags/$version:refs/tags/$version" 2>>"$LOG" ||
    { fail_for_now "kunne ikke hente $version fra Music Assistant"; return 1; }
  for branch in "${BRANCHES[@]}"; do
    if ! rebase_branch "$branch"; then
      git -C "$REPO_DIR" worktree remove --force "$work/src" >/dev/null 2>&1 || true
      ((retry)) && return 1
      rebase_why+="${rebase_why:+; }$why"
    fi
  done
  if [[ -n "$rebase_why" ]]; then why=$rebase_why; return 1; fi
  export DESIGN_REF=${tip[design]} EQUALIZER_REF=${tip[equalizer]}
  sources=${DESIGN_REF:0:7}.${EQUALIZER_REF:0:7} id=$VARIANT.$sources

  # what runs here first: it must work before anything is pushed
  build "$VARIANT" || code=$?
  if ((code > 1)); then fail_for_now "$problem"; return 1; fi
  if ((code)); then fail "$problem"; return 1; fi
  mkdir -p "$WAITING"
  for branch in "${BRANCHES[@]}"; do
    [[ "${tip[$branch]}" == "${origin[$branch]}" ]] || echo "$branch ${tip[$branch]} ${origin[$branch]} $version"
  done >"$WAITING/push"
  push_waiting >>"$LOG" 2>&1 || note "grenene er ikke sendt til GitHub endnu"
  if [[ -n "$unsent" && "$current" == "spotify-ui $version $VARIANT."* && "${FORCE:-0}" != 1 ]]; then
    note "den lokale udrulning beholdes her, for disse grene er ikke sendt til GitHub:$unsent"
  elif [[ "$current" != "spotify-ui $version $id" ]]; then
    [[ -z "$unsent" ]] || note "den lokale udrulning er skiftet ud (gemt i builds/), for disse grene er ikke sendt til GitHub:$unsent"
    "$TOOLS_DIR/live.sh" "$work/out/$VARIANT" "$version" "$id" >>"$LOG" 2>&1 ||
      { fail_for_now "kunne ikke kopiere til active/"; return 1; }
    current="spotify-ui $version $id"
    log "deployed: $current"
  fi
}

deploy_stock() {
  local dir="$UI_DIR/stock/$version" url
  if [[ ! -f "$dir/index.html" ]]; then
    url=$(curl -fsS -m 30 "https://pypi.org/pypi/music-assistant-frontend/$version/json" 2>/dev/null |
      jq -r '[.urls[] | select(.filename | endswith(".whl"))][0].url' 2>/dev/null) || true
    [[ -n "$url" && "$url" != null ]] ||
      url="https://github.com/music-assistant/frontend/releases/download/$version/music_assistant_frontend-$version-py3-none-any.whl"
    curl -fsSL -m 300 -o "$work/f.whl" "$url" && python3 -m zipfile -e "$work/f.whl" "$work/x" || return 1
    dir="$work/x/music_assistant_frontend"
  fi
  "$TOOLS_DIR/live.sh" "$dir" "$version" -
}

# the newest complete build of VARIANT, or else the newest of any kind
last_own_build() {
  local dir names
  for names in "*-$VARIANT.*" "*"; do
    while read -r dir; do
      [[ "$dir" != *.part/ && -f "$dir/index.html" && -f "$dir/__init__.py" && -d "$dir/assets" ]] &&
        { echo "${dir%/}"; return 0; }
    done < <(ls -td "$UI_DIR"/builds/$names/ 2>/dev/null)
  done
  return 1
}

if build_ours; then
  status "OK $current (server $server_version)"
  # the other variants and the release are for others: a failure there is only noted
  for variant in "${BRANCHES[@]}" both; do
    [[ "$variant" != "$VARIANT" ]] || continue
    build "$variant" || { (($? == 1)) || retry=1; note "udgaven $variant er ikke med: $problem"; }
  done
  if ((!retry)); then
    tag="ui-$version-$sources"
    rm -rf "$WAITING"/ui-*
    mv "$work/out" "$WAITING/$tag.part"
    mv "$WAITING/$tag.part" "$WAITING/$tag"
    rm -f "$UI_DIR/last-failed"
    wanted >"$UI_DIR/last-synced"
    publish_waiting >>"$LOG" 2>&1 || note "udgivelsen $tag er ikke lagt på GitHub endnu"
  fi
  status "OK $current (server $server_version)$notes"
  exit 0
fi

# remember what failed, so the timer does not redo it every 10 minutes
next="prøver igen om lidt"
((retry)) || { echo "$attempt" >"$UI_DIR/last-failed"; next="venter på en rettelse i grenene"; }
if [[ "$current" == "spotify-ui $version "* ]]; then
  status "OK $current, men det nyeste på origin er ikke med: $why ($next)"
elif [[ -n "$current" ]] && { ((retry)) || [[ "$current" == spotify-ui* && "${ON_FAIL:-keep}" != stock ]]; }; then
  status "BEHIND $current beholdt (server $server_version vil have $version): $why ($next)"
elif [[ "${ON_FAIL:-keep}" != stock ]] && dir=$(last_own_build); then
  name=$(basename "$dir")
  log "deployed: $("$TOOLS_DIR/live.sh" "$dir" "${name%-*}" "${name##*-}")"
  status "BEHIND spotify-ui $name sat ind (server $server_version vil have $version): $why ($next)"
else
  log "falling back to stock"
  deploy_stock >>"$LOG" 2>&1 || { rm -f "$UI_DIR/last-failed"; log "stock $version kunne ikke hentes"; exit 1; }
  status "FALLBACK stock $version (server $server_version): $why ($next)"
fi
