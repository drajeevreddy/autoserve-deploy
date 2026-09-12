#!/usr/bin/env bash
# Stop and remove the throwaway Postgres container used by the RLS suite.
set -uo pipefail

NAME="${RLS_CONTAINER:-doccare-rls-test}"

command -v docker >/dev/null 2>&1 || {
  echo "ERROR: 'docker' was not found on PATH." >&2
  exit 1
}

if docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
  docker rm -f "$NAME" >/dev/null && echo "removed container '$NAME'"
else
  echo "no container named '$NAME' (nothing to remove)"
fi
