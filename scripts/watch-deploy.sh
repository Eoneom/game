#!/usr/bin/env bash
# Watches the production deploy of a commit pushed to main, then waits for the live game to answer.
#
#   scripts/watch-deploy.sh [sha]        default: HEAD
#
# 1. Finds the GitHub Actions run(s) for that commit on main (waits for them to appear). A commit whose files all match
#    the deploy workflow's `paths-ignore` (specs, docs, Markdown) starts no run: the script says so and exits 0.
# 2. Watches each run to completion and prints every job's conclusion.
# 3. Polls the readiness endpoint until it answers 200 and the served /version.json names the commit (≈3 min max).
# Exits non-zero when a run fails, no run appears, or the game does not come back. Read-only: it never deploys.
#
# Environment: SITE_URL (https://eoneom.kroustille.com), WATCH_APPEAR_TIMEOUT (300 s), WATCH_READY_TIMEOUT (180 s).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SITE_URL="${SITE_URL:-https://eoneom.kroustille.com}"
APPEAR_TIMEOUT="${WATCH_APPEAR_TIMEOUT:-300}"
READY_TIMEOUT="${WATCH_READY_TIMEOUT:-180}"
WORKFLOW_FILE="$ROOT/.github/workflows/deploy.yml"

die() { echo "watch-deploy: $*" >&2; exit 1; }
command -v gh >/dev/null || die "gh is required"
SHA="$(git -C "$ROOT" rev-parse --verify "${1:-HEAD}^{commit}")" || die "unknown commit ${1:-HEAD}"
SHORT="${SHA:0:8}"

# --- Does this commit start the deploy workflow? ----------------------------------------------------------------------
# The `paths-ignore` globs of the push trigger, as regular expressions (`**` any path, `*` within one folder).
mapfile -t IGNORE < <(
  awk '/paths-ignore:/ { on = 1; next } on && /^ *- / { sub(/^ *- */, ""); gsub(/"/, ""); print; next } on { on = 0 }' "$WORKFLOW_FILE" \
    | sed -E 's/\./\\./g; s/\*\*/@@/g; s/\*/[^\/]*/g; s/@@/.*/g; s/^/^/; s/$/$/'
)
mapfile -t FILES < <(git -C "$ROOT" diff-tree --no-commit-id --name-only -r --root -m "$SHA" | sort -u)
DEPLOYABLE=()
for file in "${FILES[@]}"; do
  ignored=0
  for re in "${IGNORE[@]}"; do
    if [[ "$file" =~ $re ]]; then ignored=1; break; fi
  done
  [ "$ignored" = 1 ] || DEPLOYABLE+=("$file")
done

echo "watch-deploy: $SHORT $(git -C "$ROOT" log -1 --format=%s "$SHA")"
if [ "${#DEPLOYABLE[@]}" -eq 0 ]; then
  echo "watch-deploy: every file of this commit matches the deploy workflow's paths-ignore (${#FILES[@]} file(s): specs, docs, Markdown)."
  echo "watch-deploy: no deploy is expected; checking for 30 s that none starts."
  APPEAR_TIMEOUT=30
fi

# --- Wait for the run(s) ----------------------------------------------------------------------------------------------
list_runs() {
  gh run list --branch main --commit "$SHA" --event push --limit 20 \
    --json databaseId,workflowName,status,conclusion,url --jq '.[] | "\(.databaseId)\t\(.workflowName)\t\(.status)\t\(.conclusion)\t\(.url)"'
}
RUNS=""
deadline=$(( $(date +%s) + APPEAR_TIMEOUT ))
while :; do
  RUNS="$(list_runs || true)"
  [ -n "$RUNS" ] && break
  if [ "$(date +%s)" -ge "$deadline" ]; then
    if [ "${#DEPLOYABLE[@]}" -eq 0 ]; then
      echo "watch-deploy: no run for $SHORT, as expected (specs/docs-only commit). Nothing deployed."
      exit 0
    fi
    die "no GitHub Actions run for $SHORT on main after ${APPEAR_TIMEOUT}s (pushed? \`git log origin/main -1\`)"
  fi
  sleep 10
done

# --- Watch each run ---------------------------------------------------------------------------------------------------
FAILED=0
while IFS=$'\t' read -r id name _status _conclusion url; do
  echo "watch-deploy: watching « $name » run $id ($url)"
  if ! gh run watch "$id" --exit-status --interval 20 >/dev/null 2>&1; then FAILED=1; fi
  gh run view "$id" --json conclusion,jobs \
    --jq '"  run: \(.conclusion)", (.jobs[] | "  \(.conclusion // .status | ascii_upcase)\t\(.name)")'
done <<< "$RUNS"
[ "$FAILED" = 0 ] || die "a run failed: gh run view <id> --log-failed"

if [ "${#DEPLOYABLE[@]}" -eq 0 ]; then
  echo "watch-deploy: a run passed although the commit only touched ignored paths; checking the site anyway."
fi

# --- The live game ----------------------------------------------------------------------------------------------------
echo "watch-deploy: waiting for $SITE_URL/api/v1/health/ready = 200 and /version.json = $SHORT"
deadline=$(( $(date +%s) + READY_TIMEOUT ))
code="" version=""
while :; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$SITE_URL/api/v1/health/ready" || true)"
  version="$(curl -s --max-time 10 "$SITE_URL/version.json?t=$(date +%s)" | sed -nE 's/.*"id" *: *"([^"]*)".*/\1/p' || true)"
  if [ "$code" = 200 ] && [ "$version" = "$SHA" ]; then
    echo "watch-deploy: OK — ready (200) and serving $SHORT"
    exit 0
  fi
  # A later commit already deployed on top of this one also counts (when it is known locally).
  if [ "$code" = 200 ] && [ -n "$version" ] && git -C "$ROOT" merge-base --is-ancestor "$SHA" "$version" 2>/dev/null; then
    echo "watch-deploy: OK — ready (200) and serving ${version:0:8}, a later commit that contains $SHORT"
    exit 0
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    if [ "$code" = 200 ]; then
      die "ready (200) but /version.json says « ${version:-?} », not $SHORT: a later commit deployed, or the deploy did not restart the server"
    fi
    die "readiness answered « ${code:-no answer} » for ${READY_TIMEOUT}s"
  fi
  sleep 5
done
