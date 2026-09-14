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

# Readiness must be probed over the published TCP port, never with an
# in-container `pg_isready`. The official image starts a *temporary* server on
# the unix socket while it initialises, so an in-container check reports "ready"
# seconds before the real server listens on TCP. A client that connects then
# succeeds against docker-proxy and is cut off by a backend that is not there:
#
#   psql: error: connection to server at "127.0.0.1", port 55440 failed:
#     server closed the connection unexpectedly
#
# which is exactly how a fast (cold) CI runner failed the suite while a warm
# local container passed. A psql round-trip through the port mapping only
# succeeds once the server that will actually serve the suite is up.
printf 'waiting for Postgres to accept TCP connections on 127.0.0.1:%s' "$PORT"
ready=0
for _ in $(seq 1 60); do
  if PGPASSWORD="$PW" psql -h 127.0.0.1 -p "$PORT" -U postgres -d postgres -tAc 'select 1' >/dev/null 2>&1; then
    ready=1
    break
  fi
  # A container that died (bad image, no disk, OOM) must not look like a slow
  # start: say so and show its logs instead of waiting out the full minute.
  if [ "$(docker inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null)" != "true" ]; then
    echo
    echo "ERROR: container '$NAME' exited before Postgres became reachable." >&2
    docker inspect -f 'ExitCode={{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}' "$NAME" >&2 || true
    docker logs --tail 40 "$NAME" >&2 || true
    exit 1
  fi
  printf '.'
  sleep 1
done
if [ "$ready" != "1" ]; then
  echo
  echo "ERROR: Postgres in '$NAME' did not accept a TCP connection within 60s." >&2
  docker logs --tail 40 "$NAME" >&2 || true
  exit 1
fi
echo " ready"
