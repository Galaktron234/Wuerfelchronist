#!/bin/sh
# Startet als root, richtet die Rechte am Datenordner ein und läuft dann als Benutzer "node".
set -e
umask 027
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$WUERFELCHRONIST_DATA_DIR"
  chown -R node:node "$WUERFELCHRONIST_DATA_DIR"
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
