#!/usr/bin/env bash
# Builds one variant of the interface from the source branches.
#   tools/build.sh <design|equalizer|both> <output folder>
# Env: REPO_DIR (clone with the branches), DESIGN_REF and EQUALIZER_REF
# (default: the local branches design and equalizer).
set -euo pipefail
variant=$1 out=$2
REPO_DIR=${REPO_DIR:?sæt REPO_DIR til klonen}
design=${DESIGN_REF:-design} equalizer=${EQUALIZER_REF:-equalizer}
PATH="$HOME/.local/bin:$PATH"
case "$variant" in
  design) ref=$design ;;
  equalizer) ref=$equalizer ;;
  both) ref=$design ;;
  *) echo "ukendt udgave: $variant"; exit 2 ;;
esac

work=$(mktemp -d)
trap 'git -C "$REPO_DIR" worktree remove --force "$work/src" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
git -C "$REPO_DIR" worktree add -q --detach "$work/src" "$ref"
cd "$work/src"
if [[ "$variant" == both ]]; then
  [[ "$(git show "$design:UPSTREAM_BASE")" == "$(git show "$equalizer:UPSTREAM_BASE")" ]] ||
    { echo "design og equalizer bygger ikke på samme version"; exit 1; }
  git -c user.name=ma-ui-sync -c user.email=ma-ui-sync@localhost \
    merge -q --no-edit -m "design + equalizer" "$equalizer" ||
    { echo "FLETTEKONFLIKT: $(git diff --name-only --diff-filter=U | paste -sd' ')"; exit 1; }
fi
corepack pnpm install -q --frozen-lockfile
corepack pnpm build
[[ -f music_assistant_frontend/index.html && -f music_assistant_frontend/__init__.py ]]
mkdir -p "$out"
cp -r music_assistant_frontend/. "$out/"
