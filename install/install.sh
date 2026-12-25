#!/usr/bin/env bash
# Installs or updates the Spotify-style design and/or the Equalizer for Music
# Assistant, on a machine where Music Assistant runs in Docker. Run it again to
# update; it only downloads when there is something new. It never changes the
# container itself.
#
#   bash install.sh both        design and Equalizer
#   bash install.sh design      only the design
#   bash install.sh equalizer   only the Equalizer, in the stock look
# Without a choice it keeps what is installed, or asks the first time.
#
#   MA_URL        address of Music Assistant   (default http://localhost:8095)
#   MA_UI_DIR     where the files are kept     (default /opt/ma-ui)
#   GITHUB_TOKEN  optional, for a private copy of the repository
set -euo pipefail

MA_URL=${MA_URL:-http://localhost:8095}
MA_UI_DIR=${MA_UI_DIR:-/opt/ma-ui}
REPO=${MA_UI_REPO:-MRDonnii/ma-spotify-frontend}
DEST="$MA_UI_DIR/music_assistant_frontend"
PREV="$MA_UI_DIR/previous"
SKIP_FILE="$MA_UI_DIR/.skip-release"
umask 022 # the container must be able to read the files
VARIANT=${1:-${MA_UI_VARIANT:-}}

die() { echo "FEJL: $*" >&2; exit 1; }

replace_in_place() { # <source folder> <version line>
  local src=$1 ver_line=$2 f
  mkdir -p "$DEST"
  echo "afbrudt ${ver_line#* }" >"$DEST/VERSION.txt"
  for f in $(cd "$src" && find . -type f ! -name VERSION.txt ! -name index.html ! -name sw.js); do
    mkdir -p "$DEST/$(dirname "$f")"
    cp "$src/$f" "$DEST/$f"
  done
  for f in index.html sw.js; do [[ ! -f "$src/$f" ]] || cp "$src/$f" "$DEST/$f"; done
  (cd "$DEST" && find . -type f ! -name VERSION.txt ! -path "*/__pycache__/*") | while read -r f; do
    [[ -e "$src/$f" ]] || rm -f "$DEST/$f"
  done
  echo "$ver_line" >"$DEST/VERSION.txt"
}

if [[ "$VARIANT" == rollback ]]; then
  [[ -f "$PREV/index.html" && -f "$PREV/__init__.py" && -d "$PREV/assets" && -f "$PREV/VERSION.txt" ]] ||
    die "der er ingen tidligere udgave i $PREV at rulle tilbage til"
  [[ -w "$MA_UI_DIR" && (! -e "$DEST" || -w "$DEST") ]] ||
    die "må ikke skrive i $MA_UI_DIR. Prøv med sudo."
  bad_tag=""
  [[ ! -f "$DEST/VERSION.txt" ]] || read -r bad_tag _ <"$DEST/VERSION.txt" || true
  [[ -z "$bad_tag" || "$bad_tag" == afbrudt ]] || echo "$bad_tag" >"$SKIP_FILE"
  prev_ver=$(cat "$PREV/VERSION.txt")
  replace_in_place "$PREV" "$prev_ver"
  echo "Rullet tilbage til: $prev_ver"
  exit 0
fi
for tool in curl unzip sed grep awk; do command -v "$tool" >/dev/null || die "mangler programmet $tool"; done
auth=()
[[ -z "${GITHUB_TOKEN:-}" ]] || auth=(-H "Authorization: Bearer $GITHUB_TOKEN")

server=$(curl -fsS -m 15 "$MA_URL/info" | grep -oE '"server_version": ?"[^"]+"' | sed -E 's/.*"([^"]+)"$/\1/') ||
  die "kan ikke nå Music Assistant på $MA_URL (en anden adresse sættes med MA_URL)"
wanted=$(curl -fsSL -m 30 "https://raw.githubusercontent.com/music-assistant/server/$server/pyproject.toml" |
  grep -oE 'music-assistant-frontend(==| @ [^ ]*/download/)[0-9]+(\.[0-9]+)+(\.?(post|dev|rc|a|b)[0-9]+)?' |
  sed -E 's/.*[=\/]//' | head -1) && [[ -n "$wanted" ]] ||
  die "kan ikke finde ud af, hvilken brugerflade server $server bruger"
# VERSION.txt: "<tag> <variant>", or "afbrudt <variant>" while files are being
# replaced. Installs from before the split had both and no variant.
current="" installed_variant=""
[[ ! -f "$DEST/VERSION.txt" ]] || read -r current installed_variant <"$DEST/VERSION.txt" || true
[[ -z "$current" || -n "$installed_variant" ]] || installed_variant=both
VARIANT=${VARIANT:-$installed_variant}
if [[ -z "$VARIANT" && -t 0 ]]; then
  echo "Hvad vil du installere?  1) begge  2) kun Spotify-designet  3) kun Equalizeren"
  read -r -p "Vælg 1-3: " choice
  case "$choice" in 1) VARIANT=both ;; 2) VARIANT=design ;; 3) VARIANT=equalizer ;; esac
fi
case "$VARIANT" in both | design | equalizer) ;; *) die "vælg hvad der skal installeres: both, design eller equalizer" ;; esac
echo "Music Assistant $server bruger brugerflade $wanted (installeret her: ${current:-intet}${installed_variant:+ $installed_variant})"

releases=$(curl -fsSL -m 30 "${auth[@]}" "https://api.github.com/repos/$REPO/releases?per_page=100") ||
  die "kan ikke læse udgivelserne på $REPO (et privat repo kræver GITHUB_TOKEN)"
# Newest release for exactly this frontend version that has the variant. Tags are
# ui-<version>-<sources>; GitHub does not list them by publishing time.
skip_tag=$(cat "$SKIP_FILE" 2>/dev/null || true)
found=$(grep -oE '"(tag_name|published_at)": ?"[^"]+"|"url": ?"[^"]*/releases/assets/[0-9]+"|"name": ?"ma-ui-[a-z]+\.zip"' <<<"$releases" |
  sed -E 's/"([a-z_]+)": ?"(.*)"/\1 \2/' |
  awk -v prefix="ui-$wanted-" -v file="ma-ui-$VARIANT.zip" -v skip="$skip_tag" '
    $1 == "tag_name" { tag = $2 }
    $1 == "published_at" { time = $2 }
    $1 == "url" { url = $2 }
    $1 == "name" && $2 == file && tag != skip && index(tag, prefix) == 1 && time > newest { newest = time; best = tag " " url }
    END { print best }') || true
tag=${found% *} asset=${found#* }
if [[ -z "$tag" ]]; then
  none="der er ingen udgivelse til brugerflade $wanted med udgaven $VARIANT endnu"
  [[ -n "$current" && "$VARIANT" == "$installed_variant" && "$current" != afbrudt ]] || die "$none"
  echo "Beholder den installerede: $none."
  exit 0
fi
[[ "$current $installed_variant" != "$tag $VARIANT" ]] || { echo "Allerede nyeste udgave ($tag)."; exit 0; }

# old files are removed below, so it must be our folder
[[ -n "$current" || -f "$DEST/index.html" || -z "$(ls -A "$DEST" 2>/dev/null)" ]] ||
  die "$DEST har andre filer i sig; vælg en anden mappe med MA_UI_DIR"
mkdir -p "$MA_UI_DIR" 2>/dev/null && [[ -w "$MA_UI_DIR" && (! -e "$DEST" || -w "$DEST") ]] ||
  die "må ikke skrive i $MA_UI_DIR. Prøv: sudo MA_URL=$MA_URL MA_UI_DIR=$MA_UI_DIR bash install.sh $VARIANT"
if command -v flock >/dev/null; then # not together with a run from cron
  exec 9>"$MA_UI_DIR/.install.lock"
  flock -n 9 || die "installationen kører allerede"
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL -m 300 "${auth[@]}" -H "Accept: application/octet-stream" -o "$tmp/ui.zip" "$asset" ||
  die "kunne ikke hente $tag; intet er ændret"
unzip -q "$tmp/ui.zip" -d "$tmp/x" 2>/dev/null || die "den hentede fil er beskadiget; intet er ændret, prøv igen"
new="$tmp/x/music_assistant_frontend"
[[ -f "$new/index.html" && -f "$new/__init__.py" && -d "$new/assets" ]] || die "den hentede fil er ikke komplet; intet er ændret"

# Keep a copy of the working previous version so `install.sh rollback` can restore it
if [[ -n "$current" && "$current" != afbrudt && -f "$DEST/index.html" && -f "$DEST/__init__.py" && -d "$DEST/assets" ]]; then
  rm -rf "$PREV.part"
  mkdir -p "$PREV.part"
  cp -R "$DEST/." "$PREV.part/"
  echo "$current $installed_variant" >"$PREV.part/VERSION.txt"
  rm -rf "$PREV"
  mv "$PREV.part" "$PREV"
fi

# Written in place: the container has this folder mounted. index.html and sw.js
# come after the files they point to, so a page opened meanwhile works. If it is
# interrupted, VERSION.txt says so, and the next run starts over.
mkdir -p "$DEST"
echo "afbrudt $VARIANT" >"$DEST/VERSION.txt"
rm -f "$new/VERSION.txt"
mkdir "$tmp/last"
for f in index.html sw.js; do [[ ! -f "$new/$f" ]] || mv "$new/$f" "$tmp/last/"; done
cp -r "$new/." "$DEST/"
for f in index.html sw.js; do [[ ! -f "$tmp/last/$f" ]] || cp "$tmp/last/$f" "$DEST/"; done
# drop files of the previous version or variant that the new one does not have
(cd "$DEST" && find . -type f ! -name VERSION.txt ! -path "*/__pycache__/*") | while read -r f; do
  [[ -e "$new/$f" || -e "$tmp/last/$f" ]] || rm -f "$DEST/$f"
done
echo "$tag $VARIANT" >"$DEST/VERSION.txt"
rm -f "$SKIP_FILE"
echo "Installeret: $VARIANT ($tag) i $DEST"
[[ -n "$current" && "$current" != afbrudt ]] || echo "Næste skridt: kobl mappen på containeren, se install/README.md"
