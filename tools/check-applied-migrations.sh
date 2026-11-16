#!/usr/bin/env bash
# Fails when a migration that exists at <base> changed: a database that applied
# it would never see the change. New migrations are fine.
#   tools/check-applied-migrations.sh <base commit>
set -euo pipefail

cd "$(dirname "$0")/.."

base=${1:-}

if [[ -z "$base" || "$base" =~ ^0+$ ]]; then
  echo 'No base commit: nothing to compare.'
  exit 0
fi

changed=$(git diff --name-only --diff-filter=MDR "$base" -- 'api/drizzle/*.sql' 'api/drizzle/meta/*_snapshot.json')
journal=$(git show "$base:api/drizzle/meta/_journal.json" 2>/dev/null || echo '{"entries":[]}')

if ! jq -e --argjson old "$journal" '.entries[:($old.entries | length)] == $old.entries' \
  api/drizzle/meta/_journal.json > /dev/null; then
  changed+=$'\napi/drizzle/meta/_journal.json (an existing entry)'
fi

if [[ -n "${changed//[$'\n']/}" ]]; then
  echo "$changed"
  echo 'Applied migrations changed. Add a new migration instead (pnpm db:generate).'
  exit 1
fi

echo "Migrations at ${base:0:12} are unchanged."
