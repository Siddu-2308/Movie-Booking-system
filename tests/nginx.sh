#!/usr/bin/env bash
# Run the shipping reverse-proxy rules on an unprivileged test port.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
{
    echo "pid $tmp/nginx.pid; error_log stderr; events {} http {"
    echo "access_log off; client_body_temp_path $tmp/body; proxy_temp_path $tmp/proxy;"
    echo "fastcgi_temp_path $tmp/fastcgi; scgi_temp_path $tmp/scgi; uwsgi_temp_path $tmp/uwsgi;"
    echo "types { application/javascript js; text/css css; text/html html; image/webp webp; font/woff2 woff2; }"
    # Only the paths and endpoints differ outside Compose. Exercise the real proxy rules.
    sed -e "s|/usr/share/nginx/html|$PWD/dist|" -e 's/listen 80;/listen 127.0.0.1:15173;/' \
        -e 's|http://api:8080|http://127.0.0.1:18080|g' nginx.conf
    echo "}"
} > "$tmp/nginx.conf"
"$NGINX_BIN" -p "$tmp" -c "$tmp/nginx.conf" -g 'daemon off;'
