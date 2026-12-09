#!/usr/bin/env bash
# Brings the uncommitted work of an agent's worktree onto the current checkout, without committing.
#
#   scripts/integrate-worktree.sh <worktree-path>
#
# 1. Exports the worktree's changes against its HEAD (tracked and untracked, not ignored) as a binary patch in a temp
#    file, through a temporary index: the worktree itself is not touched.
# 2. Applies it here with `git apply --3way` (diff3 conflict markers).
# 3. Auto-resolves doc conflicts (scripts/lib/resolve-conflicts.mjs): spec / CONTEXT.md hunks where both sides only
#    appended text (ours, blank line, theirs); generated specs-index parts and specs/README.md take either side, then
#    `node scripts/specs-index.mjs` regenerates them (or, without the generator, README rows keep the most advanced
#    status). Code files are never auto-resolved.
# 4. Checks migration numbers: a new migration numbered at or below the highest one already here, or two files sharing
#    a number (Kysely refuses migrations out of order).
# 5. Clears the index (`git reset -q`: changes stay in the working tree, new files become untracked) and lists the
#    files still holding conflict markers.
# Uncommitted edits of the checkout (an earlier integration) are kept and count as « ours ».
# Exit: 0 clean; 1 conflict markers remain; 3 only migration-number problems; 2 usage or apply error. Never commits.
set -euo pipefail

LIB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib"
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
die() { echo "integrate: $*" >&2; exit 2; }

[ $# -eq 1 ] || die "usage: scripts/integrate-worktree.sh <worktree-path>"
WT="$(cd "$1" 2>/dev/null && git rev-parse --show-toplevel)" || die "« $1 » is not a git work tree"
[ "$WT" != "$ROOT" ] || die "the worktree is the current checkout"
MIGRATIONS="apps/server/src/adapter/database/migrations"

TMP="$(mktemp -d "${TMPDIR:-/tmp}/eoneom-integrate-XXXXXX")"
trap 'rm -f "$TMP/index"' EXIT
PATCH="$TMP/worktree.patch"

# --- 1. Export ---------------------------------------------------------------------------------------------------------
(
  cd "$WT"
  export GIT_INDEX_FILE="$TMP/index"
  git read-tree HEAD
  git add -A
  git diff --cached --binary HEAD
) > "$PATCH"
if [ ! -s "$PATCH" ]; then
  echo "integrate: $WT has no change against its HEAD; nothing to apply."
  exit 0
fi
# Paths of the patch (`diff --git a/x b/y` → y) and the ones it creates (followed by `new file mode`).
mapfile -t PATCH_FILES < <(sed -nE 's#^diff --git a/.* b/(.*)$#\1#p' "$PATCH" | sort -u)
mapfile -t NEW_FILES < <(awk '/^diff --git / { sub(/^diff --git a\/.* b\//, ""); file = $0; next }
  /^new file mode/ { print file }' "$PATCH" | sort -u)
echo "integrate: patch from $WT: ${#PATCH_FILES[@]} file(s) ($PATCH)"

# Migration numbers before applying.
HIGHEST_BEFORE="$(ls "$MIGRATIONS" 2>/dev/null | grep -oE '^[0-9]+' | sort -n | tail -1 || true)"

# --- 2. Apply ----------------------------------------------------------------------------------------------------------
# `--3way` works on the index: stage the checkout's own uncommitted edits of the files the patch touches (an earlier
# integration, for instance) so they become « ours ». Step 5 clears the index again.
mapfile -d '' -t TRACKED < <(git ls-files -z -- "${PATCH_FILES[@]}")
if [ "${#TRACKED[@]}" -gt 0 ]; then git add -u -- "${TRACKED[@]}"; fi
if git -c merge.conflictStyle=diff3 apply --3way --whitespace=nowarn "$PATCH" 2> "$TMP/apply.log"; then
  echo "integrate: applied cleanly"
else
  # Any `error:` line means git apply wrote nothing (it is all or nothing), even next to « with conflicts » lines.
  if grep -q '^error:' "$TMP/apply.log" || ! grep -qi 'with conflicts' "$TMP/apply.log"; then
    cat "$TMP/apply.log" >&2
    git reset -q
    die "git apply refused the patch, nothing applied (a new file that already exists here? see $TMP/apply.log)"
  fi
  echo "integrate: applied with conflicts"
fi
mapfile -t CONFLICTED < <(git diff --name-only --diff-filter=U | sort -u)

# --- 3. Auto-resolve doc conflicts -------------------------------------------------------------------------------------
REGENERATE=0
DOCS=()
for file in "${CONFLICTED[@]}"; do
  case "$file" in
    CONTEXT.md|specs/*.md|specs/*/*.md|specs/*/*/*.md) DOCS+=("$file") ;;
  esac
done
if [ "${#DOCS[@]}" -gt 0 ]; then
  while IFS= read -r line; do
    file="$(sed -nE 's/.*"file":"([^"]*)".*/\1/p' <<< "$line")"
    resolved="$(sed -nE 's/.*"resolved":([0-9]+).*/\1/p' <<< "$line")"
    remaining="$(sed -nE 's/.*"remaining":([0-9]+).*/\1/p' <<< "$line")"
    echo "integrate: $file: $resolved hunk(s) auto-resolved, $remaining left"
    if grep -q '"generated":true' <<< "$line" || [ "$file" = specs/README.md ]; then REGENERATE=1; fi
  done < <(node "$LIB/resolve-conflicts.mjs" "${DOCS[@]}")
fi
if [ "$REGENERATE" = 1 ]; then
  if [ -f scripts/specs-index.mjs ]; then
    if node scripts/specs-index.mjs > "$TMP/specs-index.log" 2>&1; then
      echo "integrate: specs index regenerated (node scripts/specs-index.mjs)"
    else
      echo "integrate: WARNING: node scripts/specs-index.mjs failed ($TMP/specs-index.log):"
      head -10 "$TMP/specs-index.log" | sed 's/^/    /'
    fi
  else
    echo "integrate: no scripts/specs-index.mjs here: README rows kept the most advanced status"
  fi
fi

# --- 4. Migration numbers ----------------------------------------------------------------------------------------------
MIGRATION_PROBLEMS=0
for file in "${NEW_FILES[@]}"; do
  case "$file" in "$MIGRATIONS"/[0-9]*.ts) ;; *) continue ;; esac
  num="$(basename "$file" | grep -oE '^[0-9]+')"
  if [ -n "$HIGHEST_BEFORE" ] && [ "$((10#$num))" -le "$((10#$HIGHEST_BEFORE))" ]; then
    MIGRATION_PROBLEMS=1
    next="$(printf '%05d' $((10#$HIGHEST_BEFORE + 1)))"
    echo "integrate: MIGRATION: $file is numbered $num, but this checkout already has $HIGHEST_BEFORE: rename it to ${next}_… (and any reference to its name, e.g. tests or data steps)"
  fi
done
DUPLICATES="$(ls "$MIGRATIONS" 2>/dev/null | grep -oE '^[0-9]+' | sort | uniq -d || true)"
for num in $DUPLICATES; do
  MIGRATION_PROBLEMS=1
  echo "integrate: MIGRATION: several files share number $num: $(ls "$MIGRATIONS" | grep -E "^${num}_" | xargs)"
done

# --- 5. Clear the index and list what is left --------------------------------------------------------------------------
git reset -q
LEFT=()
for file in "${PATCH_FILES[@]}" "${CONFLICTED[@]}"; do
  [ -f "$file" ] || continue
  if grep -qE '^(<<<<<<<|>>>>>>>)( |$)' "$file"; then LEFT+=("$file"); fi
done
mapfile -t LEFT < <(printf '%s\n' "${LEFT[@]+"${LEFT[@]}"}" | grep . | sort -u || true)

if [ "${#LEFT[@]}" -gt 0 ]; then
  echo "integrate: ${#LEFT[@]} file(s) still hold conflict markers (resolve by hand, nothing is staged):"
  printf '    %s\n' "${LEFT[@]}"
  exit 1
fi
if [ "$MIGRATION_PROBLEMS" = 1 ]; then
  echo "integrate: no conflict left, but fix the migration numbers above"
  exit 3
fi
echo "integrate: OK — no conflict left; review with git status / git diff (nothing is staged or committed)"
