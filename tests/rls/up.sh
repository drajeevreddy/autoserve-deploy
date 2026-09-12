#!/usr/bin/env bash
# Start (or reuse) the throwaway Postgres 17 container the RLS suite runs against.
#
# The container is deliberately thrown away: a non-default host port (55440 by
# default) and a unique name keep it clear of any other local Postgres. Nothing
# here ever touches the production Supabase database.
set -euo pipefail

PORT="${PORT:-55440}"
NAME="${RLS_CONTAINER:-doccare-rls-test}"
IMAGE="${RLS_IMAGE:-postgres:17-alpine}"
PW="${PGPASSWORD:-postgres}"

command -v docker >/dev/null 2>&1 || {
  echo "ERROR: 'docker' was not found on PATH." >&2
  echo "       The RLS suite needs Docker to spin up an isolated postgres:$IMAGE." >&2
  exit 1
}
command -v psql >/dev/null 2>&1 || {
  echo "ERROR: 'psql' was not found on PATH." >&2
  echo "       Install the PostgreSQL client (e.g. apt-get install postgresql-client)." >&2
  exit 1
}

if docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
  if [ "$(docker inspect -f '{{.State.Running}}' "$NAME")" = "true" ]; then
    echo "container '$NAME' already running on 127.0.0.1:$PORT"
  else
    echo "starting existing container '$NAME'..."
    docker start "$NAME" >/dev/null
  fi
else
  echo "creating container '$NAME' ($IMAGE) on 127.0.0.1:$PORT ..."
  docker run -d --name "$NAME" \
    -e POSTGRES_PASSWORD="$PW" \
    -p "127.0.0.1:${PORT}:5432" \
    "$IMAGE" >/dev/null
fi

printf 'waiting for Postgres to accept connections'
for _ in $(seq 1 60); do
  if docker exec "$NAME" pg_isready -U postgres -q >/dev/null 2>&1; then
    echo " ready"
    exit 0
  fi
  printf '.'
  sleep 1
done
echo
echo "ERROR: Postgres in '$NAME' did not become ready within 60s." >&2
exit 1
