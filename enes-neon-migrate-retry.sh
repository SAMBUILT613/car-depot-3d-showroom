#!/usr/bin/env bash
set -Eeuo pipefail

# Neon free-tier migration retry wrapper.
# It retries only temporary database reachability failures, allowing a sleeping
# Neon compute endpoint time to wake. It does not retry schema or migration errors.
#
# Usage from the ENES project root:
#   bash enes-neon-migrate-retry.sh
#   bash enes-neon-migrate-retry.sh 10
#
# Optional first argument: maximum connectivity attempts (default: 8).

MAX_ATTEMPTS="${1:-8}"
if ! [[ "$MAX_ATTEMPTS" =~ ^[1-9][0-9]*$ ]]; then
  echo "Usage: $0 [positive-attempt-count]" >&2
  exit 2
fi

if [[ ! -f package.json || ! -f prisma.config.ts || ! -d prisma/migrations ]]; then
  echo "Run this script from the ENES project root." >&2
  exit 2
fi

# Keep Prisma output in a temporary file so connection strings are not echoed by
# the wrapper. Prisma itself normally redacts credentials, but this is safer.
LOG_FILE="$(mktemp)"
cleanup() { rm -f "$LOG_FILE"; }
trap cleanup EXIT

# Backoff is intentionally long enough for a sleeping free-tier branch:
# 5, 10, 20, 30, 45, 60, 90, 120 seconds.
backoff=(5 10 20 30 45 60 90 120)

is_temporary_connectivity_error() {
  grep -Eqi 'P1001|P1017|Can.t reach database server|Timed out|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|connection.*closed|connection.*refused' "$LOG_FILE"
}

run_prisma() {
  : > "$LOG_FILE"
  NODE_OPTIONS="${NODE_OPTIONS:-} --dns-result-order=ipv4first" \
    npx prisma "$@" > >(tee "$LOG_FILE") 2>&1
}

echo "Checking Neon connectivity and allowing a sleeping free-tier database to wake..."

connected=0
for ((attempt=1; attempt<=MAX_ATTEMPTS; attempt++)); do
  echo
  echo "Connectivity attempt $attempt/$MAX_ATTEMPTS..."
  if run_prisma migrate status; then
    connected=1
    echo "Database connection is ready."
    break
  fi

  if ! is_temporary_connectivity_error; then
    echo
    echo "Prisma returned a non-connectivity error. Stopping without retrying."
    exit 1
  fi

  if (( attempt == MAX_ATTEMPTS )); then
    break
  fi

  index=$((attempt - 1))
  delay="${backoff[$index]:-120}"
  echo "Neon may still be waking. Retrying in ${delay}s..."
  sleep "$delay"
done

if (( connected == 0 )); then
  echo
  echo "Neon did not become reachable after $MAX_ATTEMPTS attempts."
  echo "Confirm the project/branch is active and retry this script later."
  exit 1
fi

echo
echo "Applying pending migrations..."
if ! run_prisma migrate deploy; then
  echo
  echo "Migration deployment failed after the database became reachable."
  echo "This is likely a migration/schema issue rather than Neon sleep."
  exit 1
fi

echo
echo "Migrations applied successfully."
