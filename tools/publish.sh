#!/usr/bin/env bash
# Publishes finished builds as one GitHub release with a zip per variant.
#   tools/publish.sh <tag> <frontend version> <folder with design/, equalizer/ and/or both/>
set -euo pipefail
tag=$1 version=$2 src=$3
repo=${MA_UI_REPO:-MRDonnii/ma-spotify-frontend}
gh release view "$tag" -R "$repo" >/dev/null 2>&1 && { echo "findes allerede: $tag"; exit 0; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
files=()
for variant in design equalizer both; do
  [[ -f "$src/$variant/index.html" ]] || continue
  mkdir -p "$tmp/$variant/music_assistant_frontend"
  cp -r "$src/$variant/." "$tmp/$variant/music_assistant_frontend/"
  rm -f "$tmp/$variant/music_assistant_frontend/VERSION.txt"
  (cd "$tmp/$variant" && zip -qr "../ma-ui-$variant.zip" music_assistant_frontend)
  files+=("$tmp/ma-ui-$variant.zip")
done
((${#files[@]})) || { echo "ingen bygninger i $src"; exit 1; }
gh release create "$tag" "${files[@]}" -R "$repo" --title "Brugerflade $version" --notes "Til Music Assistant-servere, der bruger frontend $version.

- **ma-ui-both.zip**: Spotify-design og Equalizer
- **ma-ui-design.zip**: kun Spotify-designet
- **ma-ui-equalizer.zip**: kun Equalizeren, med Music Assistants eget udseende

Installation: se install/README.md"
echo "udgivet: $tag"
