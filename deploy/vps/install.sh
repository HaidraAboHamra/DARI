#!/usr/bin/env bash
# Dari — install/update on a shared VPS. Other sites on the server are not touched.
#
# TEST (demo data, fixed code 123456) on http://<server-ip>:8086:
#   curl -fsSL https://raw.githubusercontent.com/HaidraAboHamra/DARI/ccr-78982c29-ug2t1b/deploy/vps/install.sh | sudo bash
#
# PRODUCTION (real users, real SMS codes, HTTPS, nightly backups) on your domain —
# runs beside the test install with its own database (/opt/dari-prod):
#   curl -fsSL …/install.sh | sudo DARI_MODE=production DARI_DOMAIN=dari.example DARI_EMAIL=you@example ADMIN_PHONE=09xxxxxxxx bash
# The first production run writes /opt/dari-prod/.env and stops until you fill in the SMS provider.
set -euo pipefail

MODE=${DARI_MODE:-test}
REPO=https://github.com/HaidraAboHamra/DARI.git
BRANCH=${DARI_BRANCH:-ccr-78982c29-ug2t1b}
if [ "$MODE" = production ]; then
  : "${DARI_DOMAIN:?set DARI_DOMAIN=your.domain (its DNS A record must point at this server)}"
  PROJECT=dari-prod; BASE=/opt/dari-prod; API_PORT=4200; WEB_PORT=3200; PORT=80; WA_PORT=4210
  SITE=/etc/nginx/sites-available/dari-prod
else
  PROJECT=dari; BASE=/opt/dari; API_PORT=4100; WEB_PORT=3100; PORT=${DARI_PORT:-8086}; WA_PORT=4110
  SITE=/etc/nginx/sites-available/dari-ip
fi

[ "$(id -u)" -eq 0 ] || { echo "Run as root (sudo)."; exit 1; }
command -v nginx >/dev/null || { echo "nginx is required (it fronts the other sites on this server)."; exit 1; }

# 0 · our ports must be free (or already ours); port 80 is shared through nginx server names
for p in $API_PORT $WEB_PORT $([ "$MODE" = production ] || echo "$PORT"); do
  if ss -ltnH "sport = :$p" | grep -q . && ! { [ -f "$SITE" ] || docker ps --format '{{.Names}}' 2>/dev/null | grep -q "^$PROJECT-"; }; then
    echo "Port $p is already used by something else — set DARI_PORT or free it."; exit 1
  fi
done

# 1 · Docker (only if missing)
if ! command -v docker >/dev/null; then
  echo "• installing Docker"
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null

# 2 · building the web app needs ~2 GB; add swap on small servers
mem_kb=$(awk '/MemTotal|SwapTotal/ {s+=$2} END {print s}' /proc/meminfo)
if [ "$mem_kb" -lt 3000000 ] && [ ! -f /swapfile-dari ]; then
  echo "• adding 2 GB swap (/swapfile-dari)"
  fallocate -l 2G /swapfile-dari && chmod 600 /swapfile-dari && mkswap /swapfile-dari >/dev/null && swapon /swapfile-dari
  grep -q swapfile-dari /etc/fstab || echo '/swapfile-dari none swap sw 0 0' >> /etc/fstab
fi

# 3 · code
mkdir -p "$BASE"
if [ -d "$BASE/src/.git" ]; then
  git -C "$BASE/src" fetch --depth 1 origin "$BRANCH" && git -C "$BASE/src" reset --hard FETCH_HEAD
else
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$BASE/src"
fi

# 4 · configuration (created once; kept on updates)
if [ ! -f "$BASE/.env" ]; then
  if [ "$MODE" = production ]; then
    : "${ADMIN_PHONE:?set ADMIN_PHONE=09xxxxxxxx (the owner number, becomes the first admin)}"
    WA_TOKEN=$(openssl rand -hex 24)
    cat > "$BASE/.env" <<CONF
DARI_MODE=production
NODE_ENV=production
PUBLIC_URL=https://$DARI_DOMAIN
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
METRICS_TOKEN=$(openssl rand -hex 24)
ADMIN_PHONE=$ADMIN_PHONE
API_PORT=$API_PORT
WEB_PORT=$WEB_PORT
COOKIE_SECURE=true

# ── Login codes ──
# Default: the owner's own WhatsApp, linked by scanning a QR code
#   first time: https://$DARI_DOMAIN/whatsapp-link/  (user admin, password = WA_GATEWAY_TOKEN)
#   afterwards: admin panel → الإدارة → ربط واتساب
COMPOSE_PROFILES=whatsapp
WA_PORT=$WA_PORT
WA_GATEWAY_URL=http://wa-gateway:3000
WA_GATEWAY_TOKEN=$WA_TOKEN
SMS_PROVIDER=http
SMS_HTTP_URL=http://wa-gateway:3000/send
SMS_HTTP_TOKEN=$WA_TOKEN
SMS_SENDER=DARI
# …or a generic SMS gateway: SMS_PROVIDER=http with its own SMS_HTTP_URL/SMS_HTTP_TOKEN
# …or WhatsApp Cloud API (approved authentication template with one {{1}} code):
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_TOKEN=
WHATSAPP_OTP_TEMPLATE=dari_otp

# Optional
PUSH_PROVIDER=expo
EXPO_ACCESS_TOKEN=
ANTHROPIC_API_KEY=
CONF
  else
    IP=${DARI_PUBLIC_HOST:-$(curl -fsS4 --max-time 5 https://ifconfig.me || hostname -I | awk '{print $1}')}
    cat > "$BASE/.env" <<CONF
PUBLIC_URL=http://$IP:$PORT
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
OTP_DEV_CODE=123456
API_PORT=$API_PORT
WEB_PORT=$WEB_PORT
COOKIE_SECURE=false
CONF
  fi
  chmod 600 "$BASE/.env"
fi
set -a; . "$BASE/.env"; set +a
if [ "$MODE" = production ]; then
  case "${SMS_PROVIDER:-}" in
    http|whatsapp) ;;
    *) echo; echo "Almost there: edit $BASE/.env, set SMS_PROVIDER=http (with SMS_HTTP_URL/TOKEN) or whatsapp (with WHATSAPP_*), then run this installer again."; exit 1 ;;
  esac
  [ -z "${OTP_DEV_CODE:-}" ] || { echo "OTP_DEV_CODE must not be set in production ($BASE/.env)"; exit 1; }
fi

# 5 · build and start
echo "• building and starting (first time takes several minutes)"
docker compose -p "$PROJECT" -f "$BASE/src/deploy/vps/docker-compose.yml" --env-file "$BASE/.env" up -d --build --remove-orphans
for i in $(seq 1 90); do
  curl -fsS "http://127.0.0.1:$API_PORT/health/ready" >/dev/null 2>&1 && break
  sleep 2
done
curl -fsS "http://127.0.0.1:$API_PORT/health/ready" && echo

# 6 · nginx: one public port → website, API, media, live stream
BACKUP=""
[ -f "$SITE" ] && BACKUP=$(mktemp) && cp -a "$SITE" "$BACKUP"
if [ "$MODE" = production ]; then
  LISTEN="listen 80; listen [::]:80; server_name $DARI_DOMAIN;"
  ROBOTS=""
else
  LISTEN="listen $PORT; listen [::]:$PORT; server_name _;"
  ROBOTS='add_header X-Robots-Tag "noindex, nofollow" always;'
fi
WA_LOCATION=""
if [ "$MODE" = production ] && [ "${COMPOSE_PROFILES:-}" = whatsapp ]; then   # first WhatsApp link, before anyone can sign in
  WA_LOCATION="location /whatsapp-link/ { proxy_pass http://127.0.0.1:${WA_PORT:-4210}/; proxy_set_header Host \$http_host; add_header X-Robots-Tag \"noindex, nofollow\" always; }"
fi
# certbot adds its own TLS server block; keep it across updates.
if [ "$MODE" = production ] && [ -f "$SITE" ] && grep -q "managed by Certbot" "$SITE"; then
  echo "• nginx site already has HTTPS (certbot) — leaving it as is"
  SKIP_NGINX=1
fi
if [ -z "${SKIP_NGINX:-}" ]; then
cat > "$SITE" <<NGINX
# Dari ($MODE) → web 127.0.0.1:$WEB_PORT, API 127.0.0.1:$API_PORT
server {
    $LISTEN
    client_max_body_size 10m;
    $ROBOTS
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    location = /api/v1/stream {            # Server-Sent Events: no buffering, long-lived
        proxy_pass http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$http_host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
    location /api/v1/ { proxy_pass http://127.0.0.1:$API_PORT; proxy_set_header Host \$http_host; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /media/  { proxy_pass http://127.0.0.1:$API_PORT; proxy_set_header Host \$http_host; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto \$scheme; expires 7d; }
    location = /api/stream {               # website's same-origin live stream
        proxy_pass http://127.0.0.1:$WEB_PORT;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$http_host;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
    # The page itself: without this exact match nginx answers /map with 301 → /map/ (because of the
    # prefix below) and Next sends /map/ back to /map, an endless redirect.
    location = /map  { proxy_pass http://127.0.0.1:$WEB_PORT; proxy_set_header Host \$http_host; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /map/   { proxy_pass http://127.0.0.1:$WEB_PORT; proxy_set_header Host \$http_host; expires 30d; add_header Cache-Control "public, max-age=2592000"; }   # offline base map tiles/fonts
    $WA_LOCATION
    location / { proxy_pass http://127.0.0.1:$WEB_PORT; proxy_set_header Host \$http_host; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto \$scheme; }
}
NGINX
fi
ln -sfn "$SITE" "/etc/nginx/sites-enabled/$(basename "$SITE")"
if nginx -t 2>/dev/null; then
  systemctl reload nginx
else
  echo "nginx config invalid — reverting the Dari site only"
  if [ -n "$BACKUP" ]; then cp -a "$BACKUP" "$SITE"; else rm -f "$SITE" "/etc/nginx/sites-enabled/$(basename "$SITE")"; fi
  nginx -t && systemctl reload nginx
  exit 1
fi
command -v ufw >/dev/null && ufw status | grep -q "Status: active" && ufw allow "$PORT/tcp" >/dev/null || true

# 7 · production: HTTPS certificate (Let's Encrypt, auto-renewing)
if [ "$MODE" = production ] && [ -z "${SKIP_NGINX:-}" ]; then
  command -v certbot >/dev/null || { apt-get update -qq && apt-get install -y -qq certbot python3-certbot-nginx; }
  command -v ufw >/dev/null && ufw status | grep -q "Status: active" && ufw allow 443/tcp >/dev/null || true
  if [ -n "${DARI_EMAIL:-}" ]; then CONTACT=(-m "$DARI_EMAIL" --no-eff-email); else CONTACT=(--register-unsafely-without-email); fi
  certbot --nginx -d "$DARI_DOMAIN" --non-interactive --agree-tos --redirect "${CONTACT[@]}"
fi

# 8 · nightly backups (database + uploaded photos), 14 days kept in $BASE/backups
install -m 755 "$BASE/src/deploy/vps/backup.sh" "/usr/local/bin/$PROJECT-backup"
echo "17 3 * * * root /usr/local/bin/$PROJECT-backup $PROJECT $BASE >> /var/log/$PROJECT-backup.log 2>&1" > "/etc/cron.d/$PROJECT-backup"

echo
echo "Dari ($MODE) is up:"
echo "  website:        $PUBLIC_URL"
echo "  phone app:      enter  ${PUBLIC_URL#*://}  as the server address"
if [ "$MODE" = production ]; then
  echo "  admin:          sign in with $ADMIN_PHONE (code arrives by SMS/WhatsApp), then add staff from the admin panel"
  [ "${COMPOSE_PROFILES:-}" = whatsapp ] && echo "  WhatsApp link:  $PUBLIC_URL/whatsapp-link/  (user admin, password: WA_GATEWAY_TOKEN in $BASE/.env) — scan once, then use the admin panel"
  echo "  backups:        nightly in $BASE/backups — run /usr/local/bin/$PROJECT-backup $PROJECT $BASE for one now"
else
  echo "  demo logins:    0900000001 admin · 0900000002 merchant · 0900000003 courier · 0900000005 citizen — code 123456"
fi
