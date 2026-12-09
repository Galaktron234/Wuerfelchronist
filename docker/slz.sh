#!/bin/sh
# Verwaltungsbefehle im Container: docker compose exec app slz <befehl>
cd /app/apps/server
umask 027
if [ "$(id -u)" = "0" ]; then
  exec setpriv --reuid=node --regid=node --init-groups node --import tsx scripts/slz.ts "$@"
fi
exec node --import tsx scripts/slz.ts "$@"
