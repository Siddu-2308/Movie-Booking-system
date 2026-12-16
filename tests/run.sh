#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
socket=$tmp/mysql.sock
server=(mysqld --no-defaults --datadir="$tmp/data" --socket="$socket" --pid-file="$tmp/pid" --secure-file-priv=NULL --skip-networking --mysqlx=OFF --skip-name-resolve --skip-log-bin --innodb-flush-log-at-trx-commit=2 --log-error="$tmp/log.err")
trap 'if [[ -f "$tmp/pid" ]]; then mysqladmin --no-defaults -uroot -S "$socket" shutdown || exit 1; fi; rm -rf "$tmp"' EXIT
timeout --kill-after=5s 60s "${server[@]}" --initialize-insecure || { cat "$tmp/log.err"; exit 1; }
"${server[@]}" &
for attempt in {1..150}; do if mysqladmin --no-defaults -uroot -S "$socket" ping 2>/dev/null; then break; fi; sleep .1; done
mysqlcmd=(mysql --no-defaults -uroot -S "$socket" -NB)
mysql_tzinfo_to_sql /usr/share/zoneinfo/Asia/Kolkata Asia/Kolkata | "${mysqlcmd[@]}" mysql
for file in schema seed reports queries; do "${mysqlcmd[@]}" < database/$file.sql >/dev/null; done
export TICKET_DB_URL="unix://$socket" TICKET_DB_USER=root TICKET_DB_PASSWORD=''
python3 tests/check.py "$1" "$socket"
"${mysqlcmd[@]}" movie_ticket_booking < tests/plans.sql
