#!/usr/bin/env bash
# Tests a migration up, down, up on a throwaway Postgres filled with synthetic data (CLAUDE.md « Database migrations »).
#
#   yarn db:roundtrip [migration]        default: the latest file of apps/server/src/adapter/database/migrations/
#   (migration: a file name with or without .ts, or its number, e.g. 00046 or 46)
#
# Environment: ROUNDTRIP_PLAYERS (400), ROUNDTRIP_CITIES_PER_PLAYER (5), ROUNDTRIP_REPORTS_PER_PLAYER (60),
# ROUNDTRIP_IMAGE (postgres:16), ROUNDTRIP_KEEP=1 (keep the container for inspection; its removal command is printed).
#
# Steps: start a `postgres:16` container on a free local port (55432–55531, never 5432), migrate to the level just
# before the target, seed synthetic data (scripts/lib/roundtrip-seed.sql), then up, down, up, each timed. Prints the
# tables added or removed, the row counts of the tables the migration creates, changes or names, and checks that down
# restores the schema and every row count of before up, and that up again gives the counts of the first up (warnings).
# When the target is the latest migration, up and down go through the server's own CLI (`db:migrate`,
# `db:migrate:down`); otherwise through the same Kysely migrator setup with an exact level (scripts/lib/migrate-to.mts).
# Any error fails the run. The container is always removed on exit.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS="$ROOT/apps/server/src/adapter/database/migrations"
IMAGE="${ROUNDTRIP_IMAGE:-postgres:16}"
CONTAINER="eoneom-roundtrip-$$"
PORT=""

die() { echo "roundtrip: $*" >&2; exit 1; }
command -v docker >/dev/null || die "docker is required"

# --- Target and the level before it ------------------------------------------------------------------------------------
mapfile -t FILES < <(cd "$MIGRATIONS" && ls -1 [0-9]*.ts | sed 's/\.ts$//' | sort)
[ "${#FILES[@]}" -gt 0 ] || die "no migration in $MIGRATIONS"
LATEST="${FILES[-1]}"
ARG="${1:-$LATEST}"
ARG="${ARG%.ts}"
TARGET=""
PREVIOUS="none"
for i in "${!FILES[@]}"; do
  f="${FILES[$i]}"
  num="${f%%_*}"
  if [ "$f" = "$ARG" ] || [ "$num" = "$ARG" ] || { [[ "$ARG" =~ ^[0-9]+$ ]] && [ "$((10#$num))" = "$((10#$ARG))" ]; }; then
    TARGET="$f"
    if [ "$i" -gt 0 ]; then PREVIOUS="${FILES[$((i - 1))]}"; fi
    break
  fi
done
[ -n "$TARGET" ] || die "no migration matches « $ARG » (latest: $LATEST)"

# --- Throwaway Postgres ------------------------------------------------------------------------------------------------
cleanup() {
  local status=$?
  if [ "${ROUNDTRIP_KEEP:-}" = 1 ]; then
    echo "roundtrip: container kept: $CONTAINER on port $PORT (remove: docker rm -f $CONTAINER)"
  else
    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

port_in_use() { ss -Hltn "sport = :$1" 2>/dev/null | grep -q .; }
for candidate in $(seq 55432 55531); do
  if ! port_in_use "$candidate"; then PORT="$candidate"; break; fi
done
[ -n "$PORT" ] || die "no free port in 55432–55531"

echo "roundtrip: target $TARGET (previous level: $PREVIOUS), latest $LATEST"
echo "roundtrip: starting $IMAGE as $CONTAINER on 127.0.0.1:$PORT"
docker run -d --name "$CONTAINER" -e POSTGRES_USER=eoneom -e POSTGRES_PASSWORD=eoneom -e POSTGRES_DB=eoneom \
  -p "127.0.0.1:$PORT:5432" "$IMAGE" >/dev/null
# The image's init runs a temporary server on the socket only; TCP answers once the real server is up.
for _ in $(seq 1 60); do
  docker exec "$CONTAINER" pg_isready -h 127.0.0.1 -U eoneom -q 2>/dev/null && break
  sleep 1
done
docker exec "$CONTAINER" pg_isready -h 127.0.0.1 -U eoneom -q || die "Postgres did not start"

export DATABASE_URL="postgres://eoneom:eoneom@127.0.0.1:$PORT/eoneom"
psql() { docker exec "$CONTAINER" psql -X -q -U eoneom -d eoneom -v ON_ERROR_STOP=1 "$@"; }
now_ms() { date +%s%3N; }

migrate_to() { (cd "$ROOT" && node_modules/.bin/tsx scripts/lib/migrate-to.mts "$1"); }
step_up() {
  if [ "$TARGET" = "$LATEST" ]; then
    (cd "$ROOT" && yarn workspace @eoneom/server db:migrate)
  else
    migrate_to "$TARGET"
  fi
}
step_down() {
  if [ "$TARGET" = "$LATEST" ]; then
    (cd "$ROOT" && yarn workspace @eoneom/server db:migrate:down)
  else
    migrate_to "$PREVIOUS"
  fi
}
psql_in() { docker exec -i "$CONTAINER" psql -X -q -U eoneom -d eoneom -v ON_ERROR_STOP=1 "$@"; }
level() { psql -tA -c "select coalesce(max(name), '(none)') from kysely_migration" 2>/dev/null || echo "(none)"; }
tables() { psql -tA -c "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1"; }
# pg_dump's `\restrict` lines carry a random key: drop them so two dumps of the same schema compare equal.
schema_dump() {
  docker exec "$CONTAINER" pg_dump -U eoneom -d eoneom --schema-only --no-owner --schema=public \
    | grep -vE '^(--|\\(un)?restrict |$)'
}
# `table count` for every table of the public schema (the migrator's own tables excluded), sorted for `join`.
snapshot() {
  local sql=""
  for t in $(tables); do
    case "$t" in kysely_migration|kysely_migration_lock) continue ;; esac
    sql+="select '$t' as t, count(*) from \"$t\" union all "
  done
  [ -n "$sql" ] || return 0
  psql -tA -F' ' -c "${sql% union all }" | LC_ALL=C sort
}
# Rows of the given tables in two snapshots: `table  before -> after`.
compare() {
  local before="$1" after="$2" list="$3"
  for t in $list; do
    printf '    %-34s %10s -> %s\n' "$t" \
      "$(awk -v t="$t" '$1 == t { print $2 }' "$before")" "$(awk -v t="$t" '$1 == t { print $2 }' "$after")"
  done
  return 0
}
diff_counts() {
  LC_ALL=C join -a1 -a2 -e '(none)' -o 0,1.2,2.2 "$1" "$2" | awk '$2 != $3 { printf "    %-34s %10s -> %s\n", $1, $2, $3 }'
}

# Tables named in the migration file (createTable/alterTable/dropTable and the tables of its SQL statements).
mentioned_tables() {
  grep -oE "(createTable|alterTable|dropTable|table)\(['\"][a-z_]+['\"]|(INSERT INTO|UPDATE|DELETE FROM|FROM|JOIN|ALTER TABLE|TABLE)\s+[a-z_]+" \
    "$MIGRATIONS/$TARGET.ts" | sed -E "s/.*[(\"' ]([a-z_]+)['\"]?$/\1/" | sort -u || true
}

LOG="$(mktemp -d "${TMPDIR:-/tmp}/eoneom-roundtrip-XXXXXX")"
run_logged() {
  local name="$1"; shift
  local t0; t0=$(now_ms)
  if ! "$@" >"$LOG/$name.log" 2>&1; then
    echo "roundtrip: $name FAILED (log: $LOG/$name.log)" >&2
    grep -E '"level":(50|60)|[Ee]rror' "$LOG/$name.log" | head -20 >&2 || tail -20 "$LOG/$name.log" >&2
    exit 1
  fi
  local ms=$(( $(now_ms) - t0 ))
  printf 'roundtrip: %-10s %6d ms   (level now %s)\n' "$name" "$ms" "$(level)"
  printf -v "MS_${name//[^a-zA-Z0-9]/_}" '%s' "$ms"
}

# --- Prepare: the level before the target, then synthetic data --------------------------------------------------------
seed() {
  psql_in -v players="${ROUNDTRIP_PLAYERS:-400}" -v cities_per_player="${ROUNDTRIP_CITIES_PER_PLAYER:-5}" \
    -v reports_per_player="${ROUNDTRIP_REPORTS_PER_PLAYER:-60}" < "$ROOT/scripts/lib/roundtrip-seed.sql"
}
if [ "$PREVIOUS" != none ]; then
  run_logged position migrate_to "$PREVIOUS"
  run_logged seed seed
fi

BEFORE_TABLES="$(tables)"
schema_dump > "$LOG/schema-before.sql"
snapshot > "$LOG/rows-before.txt"
echo "roundtrip: seeded $(awk '{ s += $2 } END { print s + 0 }' "$LOG/rows-before.txt") rows in $(wc -l < "$LOG/rows-before.txt") tables:"
awk '$2 > 0 { printf "    %-34s %10s\n", $1, $2 }' "$LOG/rows-before.txt"

# --- Up, down, up ------------------------------------------------------------------------------------------------------
run_logged up step_up
AFTER_TABLES="$(tables)"
schema_dump > "$LOG/schema-after.sql"
snapshot > "$LOG/rows-after.txt"
diff "$LOG/schema-before.sql" "$LOG/schema-after.sql" > "$LOG/schema.diff" || true
ADDED="$(comm -13 <(echo "$BEFORE_TABLES") <(echo "$AFTER_TABLES") | xargs || true)"
REMOVED="$(comm -23 <(echo "$BEFORE_TABLES") <(echo "$AFTER_TABLES") | xargs || true)"
CHANGED_ROWS="$(diff_counts "$LOG/rows-before.txt" "$LOG/rows-after.txt" | awk '{ print $1 }' | xargs || true)"
MENTIONED="$(mentioned_tables | grep -xF -f <(echo "$AFTER_TABLES") | xargs || true)"
INVOLVED="$(echo "$ADDED $CHANGED_ROWS $MENTIONED" | tr ' ' '\n' | grep . | sort -u | xargs || true)"
echo "roundtrip: tables added: ${ADDED:-none}; removed: ${REMOVED:-none}; schema diff: $(grep -c '^[<>]' "$LOG/schema.diff" || true) line(s) ($LOG/schema.diff)"
echo "roundtrip: rows before -> after up (tables the migration creates, changes or names):"
compare "$LOG/rows-before.txt" "$LOG/rows-after.txt" "$INVOLVED"

run_logged down step_down
schema_dump > "$LOG/schema-down.sql"
snapshot > "$LOG/rows-down.txt"
WARNINGS=0
if diff "$LOG/schema-before.sql" "$LOG/schema-down.sql" > "$LOG/down-schema.diff"; then
  echo "roundtrip: schema after down = schema before up"
else
  WARNINGS=$((WARNINGS + 1))
  echo "roundtrip: WARNING: schema after down differs from before up: $(grep -c '^[<>]' "$LOG/down-schema.diff" || true) line(s) ($LOG/down-schema.diff)"
fi
if diff -q "$LOG/rows-before.txt" "$LOG/rows-down.txt" > /dev/null; then
  echo "roundtrip: row counts after down = row counts before up (every table)"
else
  WARNINGS=$((WARNINGS + 1))
  echo "roundtrip: WARNING: row counts after down differ from before up (before -> after down):"
  diff_counts "$LOG/rows-before.txt" "$LOG/rows-down.txt"
fi

run_logged up-again step_up
snapshot > "$LOG/rows-again.txt"
if diff -q "$LOG/rows-after.txt" "$LOG/rows-again.txt" > /dev/null; then
  echo "roundtrip: row counts after up again = after the first up"
else
  WARNINGS=$((WARNINGS + 1))
  echo "roundtrip: WARNING: row counts after up again differ from the first up (first -> again):"
  diff_counts "$LOG/rows-after.txt" "$LOG/rows-again.txt"
fi

echo "roundtrip: OK — $TARGET: up ${MS_up} ms, down ${MS_down} ms, up again ${MS_up_again} ms; ${WARNINGS} warning(s) (logs: $LOG)"
