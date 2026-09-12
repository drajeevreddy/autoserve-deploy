#!/usr/bin/env bash
# Apply the repo's Supabase stub followed by every migration in
# supabase/migrations, in lexical order, against a plain Postgres.
#
# Mirrors how Supabase applies migrations one-by-one: it attempts EVERY file and
# reports per-file OK/FAIL, so a single broken migration does not stop the rest.
#
# 00004_pharmacy.sql is KNOWN to fail on a *clean* database: it does
# `ALTER TABLE public.medicines ...` before 00007_fixes.sql creates
# public.medicines. That failure is pre-existing and unrelated to tenant
# isolation; this script reports it and keeps going (see README.md).
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
PORT="${PORT:-55440}"
export PGPASSWORD="${PGPASSWORD:-postgres}"

PSQL() { psql -h 127.0.0.1 -p "$PORT" -U postgres -d endocare -v ON_ERROR_STOP=1 -q "$@"; }

if [ ! -d "$MIGRATIONS_DIR" ]; then
  echo "ERROR: migrations directory not found: $MIGRATIONS_DIR" >&2
  exit 1
fi

if ! PSQL -f "$SCRIPT_DIR/stub.sql" >/dev/null 2>&1; then
  echo "STUB FAILED" >&2
  PSQL -f "$SCRIPT_DIR/stub.sql"
  exit 1
fi
echo "stub: OK"

fails=0
for f in $(ls -1 "$MIGRATIONS_DIR"/*.sql | sort); do
  out=$(PSQL -f "$f" 2>&1)
  if [ $? -eq 0 ]; then
    echo "OK    $(basename "$f")"
  else
    fails=$((fails + 1))
    echo "FAIL  $(basename "$f")"
    echo "$out" | sed 's/^/        /' | head -8
  fi
done
echo "--- failures: $fails"
