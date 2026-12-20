#!/usr/bin/env bash
# Installs or updates the Music Assistant interface with the Equalizer on a
# machine where Music Assistant runs in Docker. Run it again to update; it only
# downloads when there is something new. It never changes the container itself.
#
#   MA_URL        address of Music Assistant   (default http://localhost:8095)
#   MA_UI_DIR     where the files are kept     (default /opt/ma-ui)
#   GITHUB_TOKEN  optional, for a private copy of the repository
set -euo pipefail

MA_URL=${MA_URL:-http://localhost:8095}
MA_UI_DIR=${MA_UI_DIR:-/opt/ma-ui}
REPO=${MA_UI_REPO:-MRDonnii/ma-spotify-frontend}
DEST="$MA_UI_DIR/music_assistant_frontend"

die() { echo "FEJL: $*" >&2; exit 1; }
for tool in curl unzip sed grep; do command -v "$tool" >/dev/null || die "mangler programmet $tool"; done
auth=()
[[ -z "${GITHUB_TOKEN:-}" ]] || auth=(-H "Authorization: Bearer $GITHUB_TOKEN")

server=$(curl -fsS -m 15 "$MA_URL/info" | grep -oE '"server_version": ?"[^"]+"' | sed -E 's/.*"([^"]+)"$/\1/') ||
  die "kan ikke nå Music Assistant på $MA_URL"
wanted=$(curl -fsSL -m 30 "https://raw.githubusercontent.com/music-assistant/server/$server/pyproject.toml" |
  grep -oE 'music-assistant-frontend(==| @ [^ ]*/download/)[0-9.]+' | grep -oE '[0-9]+(\.[0-9]+)+$' | head -1) ||
  die "kan ikke finde ud af, hvilken brugerflade server $server bruger"
current=$(cat "$DEST/VERSION.txt" 2>/dev/null || true)
echo "Music Assistant $server bruger brugerflade $wanted (installeret her: ${current:-intet})"

releases=$(curl -fsSL -m 30 "${auth[@]}" "https://api.github.com/repos/$REPO/releases?per_page=100") ||
  die "kan ikke læse udgivelserne på $REPO (et privat repo kræver GITHUB_TOKEN)"
# newest release for exactly this frontend version; tags are eq-<version>-<sha>
tag=$(grep -oE '"tag_name": ?"eq-[^"]+"' <<<"$releases" | sed -E 's/.*"(eq-[^"]+)"/\1/' |
  grep -F "eq-$wanted-" | head -1) || true
if [[ -z "$tag" ]]; then
  [[ -n "$current" ]] || die "der er ingen udgivelse til brugerflade $wanted endnu"
  echo "Ingen udgivelse til $wanted endnu; beholder den installerede."
  exit 0
fi
[[ "$current" != "$tag" ]] || { echo "Allerede nyeste udgave ($tag)."; exit 0; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
asset=$(curl -fsSL -m 30 "${auth[@]}" "https://api.github.com/repos/$REPO/releases/tags/$tag" |
  grep -oE '"url": ?"[^"]*/releases/assets/[0-9]+"' | head -1 | sed -E 's/.*"(https[^"]+)"/\1/')
[[ -n "$asset" ]] || die "udgivelsen $tag har ingen fil"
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
echo "$tag" > "$DEST/VERSION.txt"
echo "Installeret: $tag i $DEST"
[[ -n "$current" ]] || echo "Næste skridt: kobl mappen på containeren, se install/README.md"
