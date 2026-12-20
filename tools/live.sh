#!/usr/bin/env bash
# Puts a finished build on this server: kept in builds/ (the original interface
# in stock/), then copied to active/, which Music Assistant shows. Used by
# ma-ui-sync.sh and deploy-local.sh.
#   tools/live.sh <folder with the build> <version> <id>   ("-": the original)
#   tools/live.sh resume        finishes a copy that was interrupted, if any
# Env: UI_DIR (holds active/, builds/ and stock/).
set -euo pipefail
[[ -d "$UI_DIR" ]] || { echo "FEJL: mappen $UI_DIR findes ikke (er drevet koblet på?)"; exit 1; }
active="$UI_DIR/active" marker="$UI_DIR/copying"

complete() { [[ -f "$1/index.html" && -f "$1/__init__.py" && -d "$1/assets" ]]; }

if [[ "$1" == resume ]]; then
  [[ -f "$marker" ]] || exit 0
  { read -r saved && read -r line; } <"$marker" || true
  if ! complete "$UI_DIR/${saved:-none}"; then
    # nothing to finish it from: forget the version, so a build is put back
    echo "afbrudt" >"$active/VERSION.txt"
    rm -f "$marker"
    exit 0
  fi
else
  source=$1 version=$2 id=$3
  line="spotify-ui $version $id" saved="builds/$version-$id"
  [[ "$id" != - ]] || { line="stock $version -" saved="stock/$version"; }
  complete "$source" || { echo "FEJL: ufuldstændig bygning: $source"; exit 1; }
  if [[ ! "$source" -ef "$UI_DIR/$saved" ]]; then
    # under another name until it is whole: a folder in builds/ can be trusted
    mkdir -p "$UI_DIR/$saved.part"
    # in place: a network drive sometimes refuses rsync's temporary files. Once more if it fails
    for try in 1 2; do
      rsync -rt --inplace --delete "$source/" "$UI_DIR/$saved.part/" && break
      [[ $try == 1 ]] || exit 1
      sleep 3
    done
    rm -rf "${UI_DIR:?}/$saved"
    mv "$UI_DIR/$saved.part" "$UI_DIR/$saved"
  fi
fi

# Written in place: the container has active/ mounted. The pages come after the
# files they point to, and old files go last, so it works at any moment.
mkdir -p "$active"
printf '%s\n' "$saved" "$line" >"$marker"
from="$UI_DIR/$saved"
rsync -rt --inplace --exclude /VERSION.txt --exclude /index.html --exclude /sw.js "$from/" "$active/"
# always written: two builds often differ only in names of the same length
for page in index.html sw.js; do
  [[ ! -f "$from/$page" ]] || rsync -tI --inplace "$from/$page" "$active/$page"
done
rsync -rt --inplace --delete-after --exclude /VERSION.txt "$from/" "$active/"
echo "$line" >"$active/VERSION.txt"
rm -f "$marker"
echo "$line"
