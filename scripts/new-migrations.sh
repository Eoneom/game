#!/usr/bin/env bash
# Prints the migration files that the working tree adds compared to a base (default origin/main): committed since the
# base, staged, unstaged or untracked. Empty output = no new migration. Shipping uses it to decide the mandatory
# production backup (CLAUDE.md « Before deploying a migration »).
#
#   scripts/new-migrations.sh [base]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR="apps/server/src/adapter/database/migrations"
BASE="${1:-origin/main}"
cd "$ROOT"
git rev-parse --verify -q "$BASE^{commit}" >/dev/null || { echo "new-migrations: unknown base « $BASE »" >&2; exit 2; }

{
  git diff --name-only --diff-filter=A "$BASE" -- "$DIR"
  git ls-files --others --exclude-standard -- "$DIR"
} | grep -E '/[0-9]+_[^/]+\.ts$' | sort -u || true
