#!/usr/bin/env bash
# Runs the migration and the access-rule tests on a throwaway local Postgres.
# Usage: tests-sql/run.sh <host-or-socket-dir> <port> <user>
set -euo pipefail
HOST=${1:-/tmp}; PORT=${2:-54329}; USER=${3:-postgres}
DIR=$(cd "$(dirname "$0")" && pwd)
export PGOPTIONS='-c client_min_messages=warning'
psql -h "$HOST" -p "$PORT" -U "$USER" -d postgres -q -c 'drop database if exists awaaz_test' -c 'create database awaaz_test'
P="psql -h $HOST -p $PORT -U $USER -d awaaz_test -v ON_ERROR_STOP=1 -q"
$P -f "$DIR/stub.sql" >/dev/null
$P -f "$DIR/../supabase/migrations/20261211000000_awaaz_sync.sql" >/dev/null
PGOPTIONS='-c client_min_messages=notice' $P -f "$DIR/rls.sql" 2>&1 | grep -E 'PASS|FAIL|ERROR|ALL PASSED|result' || true
