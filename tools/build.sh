#!/usr/bin/env bash
# Builds one variant of the interface from the source branches.
#   tools/build.sh <design|equalizer|both> <output folder>
# Env: REPO_DIR (clone with the branches), DESIGN_REF and EQUALIZER_REF
# (default: the local branches design and equalizer).
# Exit code 1: the sources must be changed. 75 and others: it may work later.
set -euo pipefail
variant=$1 out=$2
REPO_DIR=${REPO_DIR:?sæt REPO_DIR til klonen}
design=${DESIGN_REF:-design} equalizer=${EQUALIZER_REF:-equalizer}
PATH="$HOME/.local/bin:$PATH"
die() { echo "FEJL: $*"; exit 1; }
case "$variant" in
  design) refs=("$design") ;;
  equalizer) refs=("$equalizer") ;;
  both) refs=("$design" "$equalizer") ;;
  *) die "ukendt udgave: $variant" ;;
esac
for ref in "${refs[@]}"; do
  git -C "$REPO_DIR" cat-file -e "$ref:UPSTREAM_BASE" 2>/dev/null || die "grenen $ref findes ikke eller mangler UPSTREAM_BASE"
done

work=$(mktemp -d)
trap 'cd /; git -C "$REPO_DIR" worktree remove --force "$work/src" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
git -C "$REPO_DIR" worktree add -q --detach "$work/src" "${refs[0]}"
cd "$work/src"
if [[ "$variant" == both ]]; then
  bases=$(git show "$design:UPSTREAM_BASE") && bases+=" $(git show "$equalizer:UPSTREAM_BASE")"
  [[ "${bases% *}" == "${bases#* }" ]] || die "design og equalizer bygger ikke på samme version ($bases)"
  git -c user.name=ma-ui-sync -c user.email=ma-ui-sync@localhost \
    merge -q --no-edit -m "design + equalizer" "$equalizer" ||
    die "design og equalizer kan ikke flettes, konflikt i: $(git diff --name-only --diff-filter=U | paste -sd' ')"
fi
# The Equalizer has disappeared unnoticed once. All of it, and every place that
# shows it, must have survived the merge (and the last change of its branch).
shown() { git grep -hF '@/equalizer' "$1" -- . ':!src/equalizer' ':!*.md' | sort -u; }
if [[ "$variant" != design ]]; then
  [[ -n "$(git ls-tree "$equalizer" src/equalizer/)" && -n "$(shown "$equalizer")" ]] || die "Equalizeren mangler i grenen $equalizer"
  git diff --quiet "$equalizer" HEAD -- src/equalizer && [[ -z "$(comm -23 <(shown "$equalizer") <(shown HEAD))" ]] ||
    die "Equalizeren mangler helt eller delvist, når design og equalizer flettes"
fi
corepack pnpm install -q --frozen-lockfile || { echo "FEJL: pakkerne kunne ikke hentes"; exit 75; }
corepack pnpm build || die "$variant kunne ikke bygges"
[[ -f music_assistant_frontend/index.html && -f music_assistant_frontend/__init__.py ]] || die "bygningen er ikke komplet"
mkdir -p "$out"
cp -r music_assistant_frontend/. "$out/"
