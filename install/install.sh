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
VARIANT=${1:-${MA_UI_VARIANT:-}}

die() { echo "FEJL: $*" >&2; exit 1; }
for tool in curl unzip sed grep; do command -v "$tool" >/dev/null || die "mangler programmet $tool"; done
auth=()
[[ -z "${GITHUB_TOKEN:-}" ]] || auth=(-H "Authorization: Bearer $GITHUB_TOKEN")

server=$(curl -fsS -m 15 "$MA_URL/info" | grep -oE '"server_version": ?"[^"]+"' | sed -E 's/.*"([^"]+)"$/\1/') ||
  die "kan ikke nå Music Assistant på $MA_URL"
wanted=$(curl -fsSL -m 30 "https://raw.githubusercontent.com/music-assistant/server/$server/pyproject.toml" |
  grep -oE 'music-assistant-frontend(==| @ [^ ]*/download/)[0-9.]+' | grep -oE '[0-9]+(\.[0-9]+)+$' | head -1) ||
  die "kan ikke finde ud af, hvilken brugerflade server $server bruger"
# VERSION.txt: "<tag> <variant>"; installs from before the split had both
read -r current installed_variant <"$DEST/VERSION.txt" 2>/dev/null || true
current=${current:-} installed_variant=${installed_variant:-}
[[ -z "$current" || -n "$installed_variant" ]] || installed_variant=both
VARIANT=${VARIANT:-$installed_variant}
if [[ -z "$VARIANT" && -t 0 ]]; then
  echo "Hvad vil du installere?  1) begge  2) kun Spotify-designet  3) kun Equalizeren"
  read -r -p "Vælg 1-3: " choice
  case "$choice" in 1) VARIANT=both ;; 2) VARIANT=design ;; 3) VARIANT=equalizer ;; esac
fi
case "$VARIANT" in both | design | equalizer) ;; *) die "vælg hvad der skal installeres: both, design eller equalizer" ;; esac
echo "Music Assistant $server bruger brugerflade $wanted (installeret her: ${current:-intet} $installed_variant)"

releases=$(curl -fsSL -m 30 "${auth[@]}" "https://api.github.com/repos/$REPO/releases?per_page=100") ||
  die "kan ikke læse udgivelserne på $REPO (et privat repo kræver GITHUB_TOKEN)"
# newest release for exactly this frontend version; tags are ui-<version>-<sources>
tag=$(grep -oE '"tag_name": ?"ui-[^"]+"' <<<"$releases" | sed -E 's/.*"(ui-[^"]+)"/\1/' |
  grep -F "ui-$wanted-" | head -1) || true
if [[ -z "$tag" ]]; then
  [[ -n "$current" ]] || die "der er ingen udgivelse til brugerflade $wanted endnu"
  echo "Ingen udgivelse til $wanted endnu; beholder den installerede."
  exit 0
fi
[[ "$current $installed_variant" != "$tag $VARIANT" ]] || { echo "Allerede nyeste udgave ($tag)."; exit 0; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
asset=$(curl -fsSL -m 30 "${auth[@]}" "https://api.github.com/repos/$REPO/releases/tags/$tag" |
  grep -oE '"(url|name)": ?"([^"]*/releases/assets/[0-9]+|ma-ui-[a-z]+\.zip)"' |
  grep -B1 "\"ma-ui-$VARIANT.zip\"" | head -1 | sed -E 's/.*"(https[^"]+)"/\1/') || true
[[ "$asset" == https* ]] || die "udgivelsen $tag har ikke udgaven $VARIANT"
curl -fsSL -m 300 "${auth[@]}" -H "Accept: application/octet-stream" -o "$tmp/ui.zip" "$asset"
unzip -q "$tmp/ui.zip" -d "$tmp/x"
new="$tmp/x/music_assistant_frontend"
[[ -f "$new/index.html" && -f "$new/__init__.py" && -d "$new/assets" ]] || die "filen er ikke komplet"

# written in place: the container has this folder mounted. New files first and
# index.html last, so a page opened meanwhile never points at missing files.
mkdir -p "$DEST"
rm -f "$new/VERSION.txt"
mv "$new/index.html" "$tmp/index.html"
cp -r "$new/." "$DEST/"
cp "$tmp/index.html" "$DEST/index.html"
# drop files of the previous version or variant that the new one does not have
(cd "$DEST" && find . -type f ! -name VERSION.txt ! -path "*/__pycache__/*") | while read -r f; do
  [[ -e "$new/$f" || "$f" == ./index.html ]] || rm -f "$DEST/$f"
done
echo "$tag $VARIANT" > "$DEST/VERSION.txt"
echo "Installeret: $VARIANT ($tag) i $DEST"
[[ -n "$current" ]] || echo "Næste skridt: kobl mappen på containeren, se install/README.md"
