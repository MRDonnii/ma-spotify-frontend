#!/usr/bin/env bash
# Publishes finished builds as one GitHub release with a zip per variant.
#   tools/publish.sh <tag> <frontend version> <folder with design/, equalizer/ and/or both/>
set -euo pipefail
tag=$1 version=$2 src=$3
repo=${MA_UI_REPO:-MRDonnii/ma-spotify-frontend}
PATH="$HOME/.local/bin:$PATH"
case "$(gh release view "$tag" -R "$repo" --json isDraft -q .isDraft 2>/dev/null || true)" in
  false) echo "findes allerede: $tag"; exit 0 ;;
  true) gh release delete "$tag" -R "$repo" --yes ;; # left by an interrupted upload
esac
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
files=() notes=""
for variant in both design equalizer; do
  [[ -f "$src/$variant/index.html" ]] || continue
  mkdir -p "$tmp/$variant/music_assistant_frontend"
  cp -r "$src/$variant/." "$tmp/$variant/music_assistant_frontend/"
  rm -f "$tmp/$variant/music_assistant_frontend/VERSION.txt"
  (cd "$tmp/$variant" && zip -qr "../ma-ui-$variant.zip" music_assistant_frontend)
  files+=("$tmp/ma-ui-$variant.zip")
  case "$variant" in
    both) notes+="- **ma-ui-both.zip**: Spotify-design og Equalizer"$'\n' ;;
    design) notes+="- **ma-ui-design.zip**: kun Spotify-designet"$'\n' ;;
    equalizer) notes+="- **ma-ui-equalizer.zip**: kun Equalizeren, med Music Assistants eget udseende"$'\n' ;;
  esac
done
((${#files[@]})) || { echo "ingen bygninger i $src"; exit 1; }
gh release create "$tag" "${files[@]}" -R "$repo" --title "Brugerflade $version" --notes "Til Music Assistant-servere, der bruger frontend $version.

$notes
Installation: se [install/README.md](https://github.com/$repo/blob/main/install/README.md)"
echo "udgivet: $tag"
