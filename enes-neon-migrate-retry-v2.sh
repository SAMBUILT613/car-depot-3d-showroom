#!/usr/bin/env bash
set -Eeuo pipefail

# Neon free-tier migration wrapper v2.
# Retries the complete status + deploy sequence because Neon can suspend again
# between a successful status check and the following migration command.
#
# Run from the ENES project root:
#   bash enes-neon-migrate-retry-v2.sh
#   bash enes-neon-migrate-retry-v2.sh 12

MAX_ATTEMPTS="${1:-10}"
if ! [[ "$MAX_ATTEMPTS" =~ ^[1-9][0-9]*$ ]]; then
  echo "Usage: $0 [positive-attempt-count]" >&2
  exit 2
fi

if [[ ! -f package.json || ! -f prisma.config.ts || ! -d prisma/migrations ]]; then
  echo "Run this script from the ENES project root." >&2
  exit 2
fi

LOG_FILE="$(mktemp)"
cleanup() { rm -f "$LOG_FILE"; }
trap cleanup EXIT

# Long enough for a free-tier Neon branch to wake: 5, 10, 20, 30, 45, 60, 90, 120...
backoff=(5 10 20 30 45 60 90 120 120 120)

run_prisma() {
  : > "$LOG_FILE"
  set +e
  NODE_OPTIONS="${NODE_OPTIONS:-} --dns-result-order=ipv4first" \
    npx prisma "$@" > >(tee "$LOG_FILE") 2>&1
  local status=$?
  set -e
  return "$status"
}

is_temporary_connectivity_error() {
  grep -Eqi 'P1001|P1017|Can.t reach database server|Timed out|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|connection.*closed|connection.*refused' "$LOG_FILE"
}

status_saw_reachable_database() {
  grep -Eqi 'Datasource "db".*PostgreSQL database|[0-9]+ migrations found|Following migrations have not yet been applied|Database schema is up to date' "$LOG_FILE"
}

for ((attempt=1; attempt<=MAX_ATTEMPTS; attempt++)); do
  echo
  echo "Neon migration attempt $attempt/$MAX_ATTEMPTS"
  echo "Checking database and applying migrations in one retry cycle..."

  # Prisma status can exit nonzero when migrations are pending. Its output still
  # proves the database connection is healthy, so do not treat that as fatal.
  if run_prisma migrate status; then
    status_ready=1
  elif status_saw_reachable_database && ! is_temporary_connectivity_error; then
    status_ready=1
    echo "Database is reachable; pending migrations were reported above."
  else
    status_ready=0
  fi

  if (( status_ready == 1 )); then
    echo "Attempting migration deployment immediately..."
    if run_prisma migrate deploy; then
      echo
      echo "Migrations applied successfully."
      exit 0
    fi

    if ! is_temporary_connectivity_error; then
      echo
      echo "Migration deployment returned a non-connectivity error. Stopping."
      exit 1
    fi

    echo "Neon suspended or was not ready during deployment."
  else
    if ! is_temporary_connectivity_error; then
      echo
      echo "Prisma returned a non-connectivity error while checking status. Stopping."
      exit 1
    fi
    echo "Neon is still waking or temporarily unreachable."
  fi

  if (( attempt == MAX_ATTEMPTS )); then
    break
  fi

  index=$((attempt - 1))
  delay="${backoff[$index]:-120}"
  echo "Retrying the complete status-plus-deploy cycle in ${delay}s..."
  sleep "$delay"
done

echo
echo "Neon did not stay reachable long enough to apply migrations after $MAX_ATTEMPTS attempts."
echo "Confirm the Neon project/branch is active and run this wrapper again."
exit 1
