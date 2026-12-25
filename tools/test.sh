#!/usr/bin/env bash
# Tests the install and update tools in a throw-away folder: tiny git
# repositories, a local web server instead of Music Assistant and GitHub, and
# stand-ins for pnpm and gh. No network, no real builds, nothing outside it.
#   tools/test.sh          KEEP=1 tools/test.sh keeps the folder
set -euo pipefail
TOOLS=$(dirname "$(readlink -f "$0")")
T=$(mktemp -d)
BIN="$T/home/.local/bin" WWW="$T/www"
mkdir -p "$BIN" "$T/run" "$T/tmp" "$T/ui/active" "$WWW/music-assistant/api.github.com/repos/o/r/releases/assets"
cleanup() { kill "$web" 2>/dev/null || true; if [[ -n "${KEEP:-}" ]]; then echo "mappe: $T"; else rm -rf "$T"; fi; }

# --- the stand-ins; the tools put $HOME/.local/bin first in PATH -------------
real_path=$PATH
export T WWW HOME="$T/home" PATH="$BIN:$PATH" TMPDIR="$T/tmp" XDG_RUNTIME_DIR="$T/run" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
unset XDG_CACHE_HOME GH_TOKEN GITHUB_TOKEN MA_UI_VARIANT VARIANT ON_FAIL FORCE FRONTEND_VERSION TOOLS_DIR
export LC_ALL=C.UTF-8 MA_UI_REPO=o/r MA_UI_ENV="$T/deploy.env" REAL_CURL REAL_RSYNC REAL_CP
REAL_CURL=$(PATH=$real_path command -v curl) REAL_RSYNC=$(PATH=$real_path command -v rsync) REAL_CP=$(PATH=$real_path command -v cp)
stub() { { echo '#!/usr/bin/env bash'; cat; } >"$BIN/$1"; chmod +x "$BIN/$1"; }
(cd "$WWW" && exec python3 -I -u -m http.server -b 127.0.0.1 0 >"$T/web.log" 2>&1) & web=$!
trap cleanup EXIT
for _ in {1..50}; do port=$(grep -oP 'port \K[0-9]+' "$T/web.log" 2>/dev/null) && break; sleep 0.1; done
export WEB="http://127.0.0.1:$port"
stub curl <<'S' # every https address is served from $WWW/music-assistant/<host>/...
args=(); for a in "$@"; do args+=("${a/#https:\/\//$WEB/music-assistant/}"); done
exec "$REAL_CURL" "${args[@]}"
S
stub corepack <<'S' # "builds" a page that lists what is in the source folder
[[ "$2" == install ]] && exit "$(cat "$T/install-exit" 2>/dev/null || echo 0)"
[[ ! -f "$T/during" ]] || { mv "$T/during" "$T/now"; (. "$T/now") >/dev/null 2>&1; } # somebody else is busy meanwhile
parts=$(ls | grep -E '^(design|equalizer)$' | paste -sd+)
echo "build $parts" >>"$T/builds.log"
[[ "$parts" != "$(cat "$T/broken" 2>/dev/null)" ]] || exit 2
out=music_assistant_frontend; mkdir -p $out/assets
hash=$(cat design equalizer main.ts 2>/dev/null | md5sum | cut -c1-8)
echo "js $parts" >"$out/assets/app-$hash.js"; echo "only $parts" >"$out/assets/only-$parts.js"
echo "<script src=assets/app-$hash.js> $parts $(cat UPSTREAM_BASE) $(cat design equalizer 2>/dev/null | paste -sd' ')" >$out/index.html
echo "$hash" >$out/sw.js; echo >$out/__init__.py
S
stub gh <<'S' # keeps the releases where install.sh looks for them
echo "gh $*" >>"$T/gh.log"
[[ ! -f "$T/gh-down" ]] || exit 1
dir=$WWW/music-assistant/api.github.com/repos/o/r/releases tag=$3
[[ "$2" != view ]] || { [[ -f "$T/release-$tag" ]] && echo false; exit; }
n=$(cat "$T/count" 2>/dev/null || echo 0)
shift 3; assets=""
while [[ "$1" == *.zip ]]; do
  n=$((n + 1)); cp "$1" "$dir/assets/$n"
  assets+="${assets:+,}{\"url\": \"https://api.github.com/repos/o/r/releases/assets/$n\",\"id\": $n,\"name\": \"$(basename "$1")\"}"; shift
done
echo "$n" >"$T/count"
printf '{"url": "https://api.github.com/repos/o/r/releases/%s","tag_name": "%s","name": "Brugerflade","published_at": "2026-01-01T00:%02d:00Z","assets": [%s]}' "$n" "$tag" "$n" "$assets" >"$T/release-$tag"
(echo "["; cat "$T"/release-* | sed 's/}]}{/}]},{/g'; echo "]") >"$dir/index.html"
S
# rsync and cp that get killed at call number N, together with the script
for tool in rsync cp; do stub $tool <<S
if [[ -f "\$T/kill-$tool" ]]; then
  n=\$((\$(cat "\$T/kill-$tool") - 1)); echo \$n >"\$T/kill-$tool"
  if ((n == 0)); then rm "\$T/kill-$tool"; [[ $tool == cp ]] || kill -9 \$(ps -o ppid= \$PPID); kill -9 \$PPID; exit 1; fi
fi
exec "\$REAL_${tool^^}" "\$@"
S
done

# --- the repositories ---------------------------------------------------------
git init -q --bare "$T/origin.git"; git init -q --bare "$T/upstream.git"
git init -q -b main "$T/my clone"; cd "$T/my clone"
git config user.name test; git config user.email test@localhost
git remote add origin "$T/origin.git"; git remote add upstream "$T/upstream.git"
while read -r _ url _; do [[ "$url" == "$T"/* ]] || { echo "fjern-repo uden for testmappen: $url"; exit 1; }; done < <(git remote -v)
upstream_tag() { # <version> <line of main.ts to change>
  git checkout -q --detach "$(git describe --tags --abbrev=0 --match '[0-9]*' upstream-tip 2>/dev/null || echo main)"
  sed -i "$2s/.*/upstream $1/" main.ts; git commit -qam "$1"; git tag "$1"; git branch -qf upstream-tip; git push -q upstream "$1"
}
seq 1 40 >main.ts; git add .; git commit -qm start; git branch upstream-tip; upstream_tag 1.0.1 1
for b in design:10 equalizer:20; do
  git checkout -q -b "${b%:*}" 1.0.1; echo "${b%:*} v1" >"${b%:*}"; echo 1.0.1 >UPSTREAM_BASE
  sed -i "${b#*:}s/.*/hook ${b%:*}/" main.ts
  [[ $b != equalizer* ]] || { mkdir -p src/equalizer; echo eq >src/equalizer/index.ts; sed -i '20s/.*/import "@\/equalizer"/' main.ts; }
  git add .; git commit -qm "${b%:*}"; git push -q origin "${b%:*}"
done
git checkout -q --detach

# --- helpers --------------------------------------------------------------------
cat >"$T/deploy.env" <<S
MA_URL=$WEB
UI_DIR="$T/ui"
REPO_DIR="$T/my clone"
S
server() { # the server asks for this frontend version
  echo '{"server_version": "9.9.0"}' >"$WWW/info"
  mkdir -p "$WWW/music-assistant/raw.githubusercontent.com/music-assistant/server/9.9.0"
  echo "  \"music-assistant-frontend${2:-==}$1${3:-}\"," >"$WWW/music-assistant/raw.githubusercontent.com/music-assistant/server/9.9.0/pyproject.toml"
}
change() { # <branch> <text>: a new commit on origin, made in another clone
  rm -rf "$T/other"; git clone -q -b "$1" "$T/origin.git" "$T/other"
  (cd "$T/other" && echo "$2" >>"$1" && git add . && git -c user.name=o -c user.email=o@localhost commit -qm "$2" && git push -q origin "$1")
}
sync() { : >"$T/builds.log"; : >"$T/gh.log"; { bash "$TOOLS/ma-ui-sync.sh" >"$T/out" 2>&1; } 2>/dev/null; }
count=0 bad=0
ok() { # <what> <command...>
  local what=$1; shift; count=$((count + 1))
  if "$@" >/dev/null 2>&1; then [[ -z "${VERBOSE:-}" ]] || echo "ok    $what"; else bad=$((bad + 1)); echo "FEJL  $what"; fi
}
page() { grep -qF -- "$1" "$T/ui/active/index.html"; }           # what is live
state() { grep -qE -- "$1" "$T/ui/STATUS.txt"; }
live() { grep -qE -- "$1" "$T/ui/active/VERSION.txt"; }
nobuild() { [[ ! -s "$T/builds.log" ]]; }
whole() { # <folder> <parts>: the files of that variant and no others
  local app; app=$(grep -oP 'assets/app-\w+\.js' "$1/index.html")
  [[ "$(cd "$1" && find . -type f ! -name VERSION.txt | LC_ALL=C sort | paste -sd' ')" == "./__init__.py ./$app ./assets/only-$2.js ./index.html ./sw.js" ]]
}
origin_has() { [[ "$(git ls-tree --name-only "$(git ls-remote "$T/origin.git" "refs/heads/$1" | cut -f1)" 2>/dev/null | grep -c .)" -gt 0 ]]; }
base_on_origin() { [[ "$(git -C "$T/origin.git" show "$1:UPSTREAM_BASE")" == "$2" ]]; }
same_as_origin() { [[ -z "$(git -C "$T/origin.git" diff --name-only "$1" "$2")" ]]; }

# --- ma-ui-sync -------------------------------------------------------------------
server 1.0.1
mkdir -p "$T/ui/builds/1.0.1-56221e9e/assets"
for f in index.html __init__.py assets/old.js; do echo old >"$T/ui/builds/1.0.1-56221e9e/$f"; done
cp -r "$T/ui/builds/1.0.1-56221e9e/." "$T/ui/active/"; echo "spotify-ui 1.0.1 56221e9e" >"$T/ui/active/VERSION.txt"
touch "$T/ui/PAUSE"; sync; ok "PAUSE holder alt" nobuild; rm "$T/ui/PAUSE"
(exec 9>"$T/run/ma-ui-sync.lock"; flock 9; sync); ok "to kørsler på én gang: den anden gør intet" nobuild

echo equalizer >"$T/broken"; sync # migration from one branch, with one variant failing
ok "overgang fra den gamle udgave" live '^spotify-ui 1\.0\.1 both\.'
ok "ingen rester fra den gamle udgave" whole "$T/ui/active" design+equalizer
ok "den gamle udgave er gemt" test -f "$T/ui/builds/1.0.1-56221e9e/index.html"
ok "en udgave til andre fejler: noteret" state 'OK .*equalizer er ikke med'
ok "udgivet uden den" grep -qE 'create .*both\.zip .*design\.zip -R' "$T/gh.log"
rm "$T/broken"; sync; ok "intet nyt: intet sker" nobuild

change design v2; sync
ok "ny rettelse på samme version går live" page "design v1 v2"
ok "og bliver udgivet med alle tre" grep -qE 'create ui-1\.0\.1-.*both\.zip .*design\.zip .*equalizer\.zip' "$T/gh.log"

upstream_tag 1.0.2 30; server 1.0.2 " @ https://github.com/music-assistant/frontend/releases/download/" "/f-1.0.2-py3-none-any.whl"
sync
ok "ny version: flyttet, bygget og live" page "design+equalizer 1.0.2"
ok "grenene er sendt" base_on_origin design 1.0.2
ok "de gamle er gemt" base_on_origin equalizer-pre-1.0.2 1.0.1
sync; ok "derefter intet" nobuild

upstream_tag 1.0.3.post1 31; server 1.0.3.post1
printf '#!/bin/sh\nexit 1\n' >"$T/origin.git/hooks/pre-receive"; chmod +x "$T/origin.git/hooks/pre-receive"; touch "$T/gh-down"
sync
ok "kan ikke sende til GitHub: live alligevel" page "design+equalizer 1.0.3.post1"
ok "og STATUS siger det" state 'OK .*ikke sendt til GitHub.*ikke lagt på GitHub'
sync; ok "bygger ikke igen" nobuild
upstream_tag 1.0.3 33; server 1.0.3; sync; server 1.0.3.post1; sync; ok "endnu to versioner, stadig intet sendt" page "design+equalizer 1.0.3.post1"
sync; ok "bygger heller ikke igen" nobuild
rm "$T/origin.git/hooks/pre-receive" "$T/gh-down"; sync
ok "sendes ved næste kørsel" base_on_origin design 1.0.3.post1
ok "udgives ved næste kørsel" grep -q 'create ui-1.0.3.post1-' "$T/gh.log"
ok "uden at bygge" nobuild; ok "og STATUS er ren igen" state 'OK spotify-ui [^ ]+ [^ ]+ \(server 9\.9\.0\)$'
ok "ingen venter mere" test -z "$(compgen -G "$T/home/.cache/ma-ui-sync/ui-*")$(cat "$T/home/.cache/ma-ui-sync/push")"

upstream_tag 1.0.4 10; server 1.0.4; before=$(cat "$T/ui/active/VERSION.txt"); sync # hits the hook of design
ok "konflikt: den gamle bliver" test "$(cat "$T/ui/active/VERSION.txt")" == "$before"
ok "STATUS siger hvorfor" state 'BEHIND .*1\.0\.4\): design kan ikke flyttes.*main\.ts.*venter på en rettelse'
ok "intet sendt" base_on_origin equalizer 1.0.3.post1
lines=$(wc -l <"$T/ui/sync.log"); sync; ok "prøver ikke igen" test "$(wc -l <"$T/ui/sync.log")" == "$lines"
server 1.0.3.post1; sync; ok "serveren går tilbage: STATUS er OK igen" state '[0-9] OK spotify-ui 1\.0\.3\.post1'; server 1.0.4; sync
rm -rf "$T/other"; git clone -q -b design "$T/origin.git" "$T/other"
(cd "$T/other" && git fetch -q "$T/upstream.git" tag 1.0.4 && git -c user.name=o -c user.email=o@localhost rebase -q -X theirs --onto 1.0.4 1.0.3.post1 &&
  echo 1.0.4 >UPSTREAM_BASE && git -c user.name=o -c user.email=o@localhost commit -qam base && git push -qf origin design) >/dev/null 2>&1
sync; ok "prøver igen efter et push" page "design+equalizer 1.0.4"

echo design+equalizer >"$T/broken"; change equalizer e2; before=$(cat "$T/ui/active/VERSION.txt"); sync
ok "byggefejl på samme version: den gamle bliver" test "$(cat "$T/ui/active/VERSION.txt")" == "$before"
ok "STATUS siger det" state 'OK .*nyeste på origin er ikke med: both kunne ikke bygges'
rm "$T/broken"; sync; ok "ikke igen før et push" nobuild
echo 1 >"$T/install-exit"; change equalizer e3; sync; ok "netværksfejl" state 'pakkerne kunne ikke hentes.*prøver igen'
rm "$T/install-exit"; sync; ok "prøves igen af sig selv" page "e3"

for n in 1 2 3 4 5; do # 1: into builds/, 2-5: into active/
  change design "k$n"; echo $n >"$T/kill-rsync"; sync || true
  ok "afbrudt kopi $n: siden passer til filerne" test -f "$T/ui/active/$(grep -oP 'assets/app-\w+\.js' "$T/ui/active/index.html")"
  sync; ok "afbrudt kopi $n: rettet ved næste kørsel" page "k$n"
  ok "afbrudt kopi $n: ingen rester" whole "$T/ui/active" design+equalizer
done

echo "VARIANT=design" >>"$T/deploy.env"; sync; ok "anden udgave på serveren" whole "$T/ui/active" design
git clone -q -b equalizer "$T/origin.git" "$T/clash"
(cd "$T/clash" && sed -i '10s/.*/clash/' main.ts && git -c user.name=o -c user.email=o@localhost commit -qam clash && git push -q origin equalizer)
sync; ok "kan ikke flettes: kun noteret" state 'OK .*both er ikke med: design og equalizer kan ikke flettes, konflikt i: main.ts'
sed -i '$d' "$T/deploy.env"; sync; ok "kan ikke flettes, når begge skal køre" state 'OK .* design\..*nyeste på origin er ikke med: design og equalizer kan ikke flettes'
(cd "$T/clash" && git -c user.name=o -c user.email=o@localhost revert --no-edit HEAD && git push -q origin equalizer) >/dev/null 2>&1; sync
ok "begge igen" whole "$T/ui/active" design+equalizer

upstream_tag 1.0.5 10; server 1.0.5 # a conflict again, where the stock interface is preferred
stock="$WWW/music-assistant/github.com/music-assistant/frontend/releases/download/1.0.5"; mkdir -p "$stock" "$T/w/music_assistant_frontend/assets"
for f in index.html __init__.py assets/stock.js; do echo stock >"$T/w/music_assistant_frontend/$f"; done
echo "ON_FAIL=stock" >>"$T/deploy.env"; sync || true; ok "ON_FAIL=stock, men den kan ikke hentes: den gamle bliver" page "design+equalizer 1.0.4"
(cd "$T/w" && python3 -I -m zipfile -c "$stock/music_assistant_frontend-1.0.5-py3-none-any.whl" music_assistant_frontend); sync
ok "ON_FAIL=stock: den originale" live '^stock 1\.0\.5 -$'; ok "og STATUS siger det" state 'FALLBACK stock 1\.0\.5 .*design kan ikke flyttes'
sync; ok "bliver der" live '^stock'; sed -i '$d' "$T/deploy.env"; rm "$T/ui/last-failed"; sync
ok "uden ON_FAIL: vores nyeste sættes ind igen" page "design+equalizer 1.0.4"; server 1.0.4; sync

# --- deploy-local -------------------------------------------------------------------
for b in design equalizer; do git fetch -q origin; git checkout -q -B "$b" "origin/$b"; done
git checkout -q design; echo local >>design; git commit -qam local; git checkout -q --detach
bash "$TOOLS/deploy-local.sh" >/dev/null; ok "lokal udrulning" page local
sync; ok "bliver ikke rullet tilbage før push" page local
git push -q origin design; before=$(stat -c %Y%i "$T/ui/active/VERSION.txt"); sync
ok "push: udgives, men intet kopieres" test "$(stat -c %Y%i "$T/ui/active/VERSION.txt")" == "$before"
ok "push: udgivet" grep -q ' create ' "$T/gh.log"

# --- nothing of ours may disappear ---------------------------------------------------
commit() { git -c user.name=o -c user.email=o@localhost commit -qam "$1"; }
tip_of() { git -C "$T/origin.git" rev-parse "$1"; }
git checkout -q equalizer; echo mine >>equalizer; commit mine; git checkout -q --detach
bash "$TOOLS/deploy-local.sh" >/dev/null; change design theirs; sync
ok "kun den anden gren er sendt: det lokale bliver" page mine
ok "og STATUS siger det" state 'OK .*lokale udrulning beholdes.*equalizer'; sync; ok "og der bygges ikke igen" nobuild
git push -q origin equalizer; sync; ok "begge sendt: alt er med" page "theirs equalizer"; ok "og Equalizeren" page mine
git fetch -q origin; git checkout -q -B design origin/design; echo unsent >>design; commit unsent; git checkout -q --detach
bash "$TOOLS/deploy-local.sh" >/dev/null; git branch -qf upstream-tip 1.0.4; upstream_tag 1.0.6 35; server 1.0.6
git push -q origin "$(tip_of equalizer):refs/heads/design-pre-1.0.6"; old=$(tip_of design); sync # the name is taken
ok "ny version, mens noget ikke er sendt: noteret" state 'OK .*1\.0\.6 .*er skiftet ud.*design'
ok "den gamle gren er gemt, selv om navnet var optaget" test -n "$(git -C "$T/origin.git" for-each-ref --contains "$old")"

upstream_tag 1.0.7 36; server 1.0.7
rm -rf "$T/race"; git clone -q -b design "$T/origin.git" "$T/race"
echo 'cd "$T/race" && echo race >>design && git -c user.name=o -c user.email=o@localhost commit -qam race && git push -q origin design' >"$T/during"
sync; ok "nogen sender, mens der bygges: ikke overskrevet" git -C "$T/origin.git" grep -q race design -- design
sync; ok "og kommer med næste gang" page "race"

rm -rf "$T/other"; git clone -q -b design "$T/origin.git" "$T/other" # a merge commit with a change of its own
(cd "$T/other" && git config user.name o && git config user.email o@localhost && git checkout -q -b side HEAD~1 && echo s >side && git add . && git commit -qm side &&
  git checkout -q design && git merge -q --no-ff -m merge side && echo "only in the merge" >>design && git commit -q --amend -a --no-edit && git push -q origin design)
sync; ok "grenen har en fletning" page "only in the merge"
upstream_tag 1.0.8 37; server 1.0.8; old=$(tip_of design); sync
ok "flytning, der ville tabe noget: intet sendt" test "$(tip_of design)" == "$old"; ok "og det er stadig live" page "only in the merge"
ok "og STATUS siger det" state 'BEHIND .*design .*ville miste'
server 1.0.7; sync

good=$(tip_of equalizer); rm -rf "$T/other"; git clone -q -b equalizer "$T/origin.git" "$T/other"
(cd "$T/other" && git rm -qr src/equalizer && commit gone && git push -q origin equalizer); before=$(cat "$T/ui/active/VERSION.txt"); sync
ok "Equalizeren er væk fra grenen: kommer ikke live" test "$(cat "$T/ui/active/VERSION.txt")" == "$before"
ok "og STATUS siger det" state 'Equalizeren mangler'
old=$(tip_of design); git push -qf origin "$good:refs/heads/equalizer"; sync
(cd "$T/other" && git reset -q --hard "$good" && git rm -qr equalizer src/equalizer && echo x >design && git add . && sed -i '20s/.*/20/' main.ts && commit split && git push -qf origin HEAD:design)
sync; ok "fletning, der fjerner Equalizeren: kommer ikke live" page mine; ok "STATUS siger det også her" state 'Equalizeren mangler'
git push -qf origin "$old:refs/heads/design"; sync; ok "rettet igen" whole "$T/ui/active" design+equalizer

echo "VARIANT=design" >>"$T/deploy.env"; sync; sed -i '$d' "$T/deploy.env"; touch "$T/ui/builds/$(cut -d' ' -f2,3 "$T/ui/active/VERSION.txt" | tr ' ' -)"
echo design+equalizer >"$T/broken"; rm -r "$T/ui/active"/*; sync; ok "tom mappe og byggefejl: den nyeste med Equalizeren, ikke bare den nyeste" whole "$T/ui/active" design+equalizer
echo afbrudt >"$T/ui/active/VERSION.txt"; rm "$T/ui/active/index.html"; sync; ok "ødelagt mappe, efter noget fejlede: repareret" whole "$T/ui/active" design+equalizer
rm "$T/broken" "$T/ui/active/index.html"; sync; ok "siden mangler: sat ind igen" whole "$T/ui/active" design+equalizer
echo "design 1111111111111111111111111111111111111111 $(tip_of design) 1.0.7" >"$T/home/.cache/ma-ui-sync/push"; change design after-gc; sync
echo "design 1111111111111111111111111111111111111111 $(tip_of design) 1.0.7" >"$T/home/.cache/ma-ui-sync/push"; change equalizer after-gc2; sync
ok "en ventende gren, git har ryddet op: begynder forfra" page after-gc2

# --- install.sh ---------------------------------------------------------------------
I="$T/srv/music_assistant_frontend"
install() { { MA_URL=$WEB MA_UI_DIR="$T/srv" bash "$TOOLS/../install/install.sh" "$@" >"$T/out" 2>&1 </dev/null; } 2>/dev/null; }
said() { grep -qF -- "$1" "$T/out"; }
install || true; ok "uden valg og uden terminal: forklaret" said "vælg hvad der skal installeres"
ok "intet oprettet" test ! -e "$T/srv"
for v in both design equalizer both; do
  install $v; ok "udgaven $v: præcis de rigtige filer" whole "$I" "${v/both/design+equalizer}"
done
install; ok "husker valget, intet nyt" said "Allerede nyeste"
change design newer; sync; install; ok "opdateret uden valg (cron)" grep -q newer "$I/index.html"
install rollback; ok "rollback genskaber forrige udgave" bash -c "! grep -q newer '$I/index.html'"
install; ok "rollback fastholdes mod samme udgivelse" bash -c "! grep -q newer '$I/index.html'"
change design newest; sync; install; ok "nyere udgivelse efter rollback installeres" grep -q newest "$I/index.html"
for n in 1 2; do
  echo $n >"$T/kill-cp"; install design || true; ok "afbrudt $n: siden passer til filerne" test -f "$I/$(grep -oP 'assets/app-\w+\.js' "$I/index.html")"
  install both; ok "afbrudt $n: det gamle valg kommer helt tilbage" whole "$I" design+equalizer
done
rm -rf "$I"; mkdir -p "$I/assets"; echo old | tee "$I/index.html" "$I/__init__.py" "$I/assets/old.js" >/dev/null
echo "eq-1.0.4-56221e9e" >"$I/VERSION.txt"; install
ok "fra det gamle script: får begge, uden rester" whole "$I" design+equalizer
main="$WWW/music-assistant/raw.githubusercontent.com/MRDonnii/ma-spotify-frontend/main/install"; mkdir -p "$main"
cp "$TOOLS/../install/install.sh" "$main/"; old_branch() { MA_URL=$WEB MA_UI_DIR="$1" bash "$TOOLS/../install/old-branch.sh" "${@:2}" >"$T/out" 2>&1 </dev/null; }
old_branch "$T/srv"; ok "kommandoen fra den gamle gren: beholder valget" said "Allerede nyeste"
old_branch "$T/new"; ok "og giver begge første gang" whole "$T/new/music_assistant_frontend" design+equalizer
cp -r "$I" "$T/kept"; same() { diff -r "$I" "$T/kept"; }
cd "$WWW/music-assistant/api.github.com/repos/o/r/releases/assets"; last=$(ls | sort -n | tail -1)
for n in "$last" $((last - 1)); do mv "$n" "$n.ok"; head -c 300 "$n.ok" >"$n"; done
install equalizer || true; ok "ødelagt fil: forklaret" said "beskadiget"; ok "ødelagt fil: intet ændret" same
rm "$last"; install equalizer || true; ok "fil mangler: intet ændret" same; mv "$last.ok" "$last"; mv "$((last - 1)).ok" $((last - 1))
mkdir -p "$T/foreign/music_assistant_frontend"; echo mine >"$T/foreign/music_assistant_frontend/notes.txt"
if MA_URL=$WEB MA_UI_DIR="$T/foreign" bash "$TOOLS/../install/install.sh" both >"$T/out" 2>&1; then r=0; else r=1; fi
ok "mappen har andet i sig: rører den ikke" test $r == 1 -a -f "$T/foreign/music_assistant_frontend/notes.txt"
mkdir "$T/locked"; chmod 555 "$T/locked"; MA_URL=$WEB MA_UI_DIR="$T/locked/ma-ui" bash "$TOOLS/../install/install.sh" both >"$T/out" 2>&1 || true; ok "må ikke skrive der: forklaret" said sudo
(exec 9>"$T/srv/.install.lock"; flock 9; install equalizer) || true; ok "to installationer på én gang: forklaret" said "kører allerede"; ok "og intet ændret" same
server 7.7; install; ok "ingen udgivelse endnu: beholder" same; ok "og siger det" said "Beholder den installerede"
if install design; then r=0; else r=1; fi; ok "ingen udgivelse ved skift: fejl" test $r == 1; ok "og intet ændret" same
server 1.0.7; echo equalizer >"$T/broken"; change design last; sync; rm "$T/broken"; install equalizer
ok "nyeste mangler udgaven: den forrige bruges" whole "$I" equalizer
rm "$WWW/info"; install || true; ok "serveren svarer ikke" said "kan ikke nå Music Assistant"

echo "$((count - bad)) af $count tjek bestået på ${SECONDS}s"
((bad == 0))
