#!/usr/bin/env bash
# For the old branch "spotify-ui": put this file there as install/install.sh, so
# the command people already know keeps working. It fetches the current
# installer. The old branch always gave both the design and the Equalizer, and
# that is still the choice the first time.
set -euo pipefail
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
curl -fsSL -m 30 -o "$tmp" https://raw.githubusercontent.com/MRDonnii/ma-spotify-frontend/main/install/install.sh ||
  { echo "FEJL: kan ikke hente den nye installation" >&2; exit 1; }
echo "Installationen er flyttet. Brug fremover den nye, se https://github.com/MRDonnii/ma-spotify-frontend"
[[ $# -gt 0 || -f "${MA_UI_DIR:-/opt/ma-ui}/music_assistant_frontend/VERSION.txt" ]] || set -- both
bash "$tmp" "$@"
