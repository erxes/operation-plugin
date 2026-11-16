#!/bin/sh
# Smoke test against a running stack (CI runs it on deploy/docker-compose.yml):
# the plugin is up and serves its UI, core installed it in a new organisation,
# a member's plugin session reaches the plugin's API with Operation permissions,
# and the API refuses calls without a session or core's token.
#   deploy/smoke.sh http://localhost:8080 http://localhost:3399
set -eu
command -v jq >/dev/null || { echo 'needs jq' >&2; exit 1; }
CORE="${1:-http://localhost:8080}"
PLUGIN="${2:-http://localhost:3399}"
JAR="$(mktemp)"
trap 'rm -f "$JAR"' EXIT
H='sec-fetch-site: same-origin'

step() { printf '\n== %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

wait_for() {
  i=0
  until curl -fsS "$1" >/dev/null 2>&1; do
    i=$((i + 1)); [ "$i" -gt 90 ] && fail "$1 not reachable after 180s"
    sleep 2
  done
}

step "waiting for $CORE and $PLUGIN"
wait_for "$CORE/core/v1/setup"
wait_for "$PLUGIN/health"

step "the plugin serves its UI remote"
curl -fsS "$PLUGIN/ui/remoteEntry.js" | grep operation_ui >/dev/null || fail "remoteEntry.js"

step "first-run setup signs in the owner"
curl -fsS "$CORE/core/v1/setup" | grep -q '"required":true' || fail "a fresh install should need setup"
curl -fsS -c "$JAR" -H "$H" -H 'content-type: application/json' "$CORE/core/v1/setup" \
  -d '{"organizationName":"Smoke","firstName":"Smoke","email":"smoke@example.com","password":"Smoke-test-1"}' >/dev/null || fail "setup"

step "core installed the plugin in the new organisation"
plugin="$(curl -fsS -b "$JAR" "$CORE/core/v1/plugins" | jq -c '.data[] | select(.name == "operation")')"
echo "$plugin" | jq -e '.installation.status == "active" and .needsApproval == false' >/dev/null || fail "operation not installed: $plugin"
echo "$plugin" | jq -e '.manifest.ui.remote == "operation_ui"' >/dev/null || fail "manifest ui: $plugin"

step "a member's plugin session reaches the plugin's API"
session="$(curl -fsS -b "$JAR" -H "$H" -X POST "$CORE/core/v1/plugins/operation/session")" || fail "session"
token="$(echo "$session" | jq -r .token)"
me="$(curl -fsS -H "Authorization: Bearer $token" -H 'content-type: application/json' \
  "$PLUGIN/api/rpc/settings/me" -d '{"json":null}')" || fail "settings.me"
echo "$me" | jq -e '.json.permissions | index("operation.task.create")' >/dev/null || fail "owner permissions: $me"

step "the plugin's API refuses a call without a session"
code="$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' "$PLUGIN/api/rpc/settings/me" -d '{"json":null}')"
[ "$code" = 401 ] || fail "no session returned $code"

step "core's routes refuse a call without core's token"
for route in api/events api/jobs/cycles.check api/automations/actions/operation.task.create; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' "$PLUGIN/$route" -d '{}')"
  [ "$code" = 401 ] || fail "$route without core's token returned $code"
done

printf '\nsmoke test passed\n'
