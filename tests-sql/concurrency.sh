#!/usr/bin/env bash
# Two phones push at the same moment: change numbers must follow commit order.
# Run after rls.sql (needs its data). Usage: tests-sql/concurrency.sh <host> <port> <user>
set -euo pipefail
HOST=${1:-/tmp}; PORT=${2:-54329}; USER=${3:-postgres}
P="psql -h $HOST -p $PORT -U $USER -d awaaz_test -q -t -A"
ALICE=00000000-0000-0000-0000-00000000000a
SETUP="set role authenticated; select set_config('request.jwt.claim.sub','$ALICE',false);"

( $P -c "$SETUP" -c "begin; select public.push_records('[{\"kind\":\"item\",\"id\":\"c1\",\"data\":{},\"updated_at\":1,\"deleted\":false}]'); select pg_sleep(2); commit;" >/dev/null ) &
sleep 0.5
START=$(date +%s.%N)
$P -c "$SETUP" -c "select public.push_records('[{\"kind\":\"item\",\"id\":\"c2\",\"data\":{},\"updated_at\":1,\"deleted\":false}]');" >/dev/null
END=$(date +%s.%N)
wait
WAITED=$(echo "$END - $START" | bc)
ORDER=$($P -c "select string_agg(id, ',' order by seq) from public.records where kind = 'item' and id in ('c1','c2')" | tail -1)
echo "second push waited ${WAITED}s; change order: $ORDER"
[ "$ORDER" = "c1,c2" ] && (( $(echo "$WAITED > 1.0" | bc) )) && echo "CONCURRENCY OK" || { echo "CONCURRENCY FAIL"; exit 1; }
