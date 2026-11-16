#!/bin/sh
# Sets erxes_plugin_operation's password to deploy/.env's OPERATION_DATA_PASSWORD.
# The role and its grants are core's (dist/plugin-role.js); this only sets the password.
set -eu
psql -v ON_ERROR_STOP=1 -v pw="$OPERATION_DATA_PASSWORD" <<'SQL'
SELECT format('ALTER ROLE erxes_plugin_operation LOGIN PASSWORD %L', :'pw') \gexec
SQL
