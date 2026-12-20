#!/usr/bin/env bash
# Publishes a finished build as a GitHub release, so install/install.sh can fetch
# it on other servers: tag eq-<frontend version>-<sha>, one zip.
#   deploy/publish-release.sh <folder with the built music_assistant_frontend files> <frontend version> <sha>
set -euo pipefail
src=$1 version=$2 sha=$3
repo=${MA_UI_REPO:-MRDonnii/ma-spotify-frontend}
tag="eq-$version-$sha"
[[ -f "$src/index.html" && -f "$src/__init__.py" ]] || { echo "ufuldstændig bygning: $src"; exit 1; }
gh release view "$tag" -R "$repo" >/dev/null 2>&1 && { echo "findes allerede: $tag"; exit 0; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/music_assistant_frontend"
cp -r "$src/." "$tmp/music_assistant_frontend/"
rm -f "$tmp/music_assistant_frontend/VERSION.txt"
(cd "$tmp" && zip -qr ma-ui.zip music_assistant_frontend)
gh release create "$tag" "$tmp/ma-ui.zip" -R "$repo" --target "$(git -C "$(dirname "$0")/.." rev-parse "$sha" 2>/dev/null || echo spotify-ui)" \
  --title "Equalizer til brugerflade $version ($sha)" \
  --notes "Passer til Music Assistant-servere, der bruger frontend $version. Installation: install/README.md"
echo "udgivet: $tag"
