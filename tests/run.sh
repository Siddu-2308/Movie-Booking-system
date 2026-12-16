#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
socket=$tmp/mysql.sock
server=(mysqld --no-defaults --datadir="$tmp/data" --socket="$socket" --pid-file="$tmp/pid" --secure-file-priv=NULL --skip-networking --mysqlx=OFF --skip-name-resolve --skip-log-bin --innodb-flush-log-at-trx-commit=2 --log-error="$tmp/log.err")
cleanup() {
    if [[ -n ${api_pid:-} ]]; then kill "$api_pid" 2>/dev/null || true; wait "$api_pid" || true; fi
    if [[ -f "$tmp/pid" ]]; then mysqladmin --no-defaults -uroot -S "$socket" shutdown || return 1; fi
    rm -rf "$tmp"
}
trap cleanup EXIT
timeout --kill-after=5s 60s "${server[@]}" --initialize-insecure || { cat "$tmp/log.err"; exit 1; }
"${server[@]}" &
for attempt in {1..150}; do if mysqladmin --no-defaults -uroot -S "$socket" ping 2>/dev/null; then break; fi; sleep .1; done
mysqlcmd=(mysql --no-defaults -uroot -S "$socket" -NB)
mysql_tzinfo_to_sql /usr/share/zoneinfo/Asia/Kolkata Asia/Kolkata | "${mysqlcmd[@]}" mysql
for file in schema seed reports queries; do "${mysqlcmd[@]}" < database/$file.sql >/dev/null; done
export TICKET_DB_URL="unix://$socket" TICKET_DB_USER=root TICKET_DB_PASSWORD=''
python3 tests/check.py "$1" "$socket"
"${mysqlcmd[@]}" movie_ticket_booking < tests/plans.sql
if [[ -n ${2:-} ]]; then
    for file in web demo; do "${mysqlcmd[@]}" < database/$file.sql; done
    export PORT=18080 APP_ENV=development BIND_ADDRESS=127.0.0.1
    "${mysqlcmd[@]}" -e "CREATE USER 'tickets'@'%' IDENTIFIED BY 'test-only-local'"
    "${mysqlcmd[@]}" < database/grants.sql
    TICKET_DB_USER=tickets TICKET_DB_PASSWORD=test-only-local "$2" &
    api_pid=$!
    sleep .5
    kill -0 "$api_pid"
    python3 tests/http_test.py "$socket"
    if [[ ${BROWSER_TESTS:-0} == 1 ]]; then
        cd frontend
        npm test
    fi
fi
