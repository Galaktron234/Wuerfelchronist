#!/bin/sh
# Verwaltungsbefehle im Container: docker compose exec app wuerfelchronist <befehl>
cd /app/apps/server
umask 027
if [ "$(id -u)" = "0" ]; then
  exec setpriv --reuid=node --regid=node --init-groups node --import tsx scripts/wuerfelchronist.ts "$@"
fi
exec node --import tsx scripts/wuerfelchronist.ts "$@"
