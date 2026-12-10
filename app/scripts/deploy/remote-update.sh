#!/bin/bash
# Runs on the server after the new source is unpacked into /opt/webphysio/app (as root):
# dependencies (only when the lock file changed), migrations, build, units, nginx, restart.
# The running app keeps serving until the new build is ready; a failed step stops here.
set -euo pipefail
APP=/opt/webphysio/app
ENV=/etc/webphysio/webphysio.env
NODE=/opt/node-v24.20.0/bin
as_app() { sudo -u webphysio bash -c "set -a; . $ENV; set +a; export HOME=/opt/webphysio PATH=$NODE:/usr/bin:/bin NEXT_TELEMETRY_DISABLED=1; cd $APP; $1"; }

chown -R webphysio:webphysio $APP
grep -q '^SMS_CRON_SECRET=' $ENV || echo "SMS_CRON_SECRET=$(openssl rand -hex 32)" >> $ENV

LOCK_SUM=$(sha256sum $APP/package-lock.json | cut -d' ' -f1)
if [ "$(cat /opt/webphysio/.lock-sum 2>/dev/null)" != "$LOCK_SUM" ]; then
  echo "== npm ci"; as_app "npm ci --include=dev --no-audit --no-fund >/dev/null"
  echo "$LOCK_SUM" > /opt/webphysio/.lock-sum
fi

echo "== migrate"; as_app "npx drizzle-kit migrate 2>&1 | tail -1"
echo "== build"; as_app "NEXT_BUILD_CPUS=1 NODE_OPTIONS=--max-old-space-size=1536 npx next build > /opt/webphysio/build.log 2>&1" || { tail -30 /opt/webphysio/build.log; exit 1; }

echo "== units"
cp $APP/scripts/deploy/webphysio.service $APP/scripts/deploy/webphysio-sms.service $APP/scripts/deploy/webphysio-sms.timer /etc/systemd/system/
systemctl daemon-reload
systemctl restart webphysio
systemctl enable --now webphysio-sms.timer >/dev/null 2>&1

echo "== nginx"
F=/etc/nginx/sites-available/webphysio
cp $F /root/webphysio-nginx.bak
cp $APP/scripts/deploy/nginx-webphysio.conf $F
if nginx -t 2>&1 | grep -q successful; then systemctl reload nginx; else cp /root/webphysio-nginx.bak $F; echo "nginx config rejected; kept the previous one"; fi

for i in $(seq 1 30); do curl -s -o /dev/null http://127.0.0.1:3100/login && break; sleep 1; done
echo "app: $(systemctl is-active webphysio) login=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/login)"
