#!/usr/bin/env bash
# Gemeinsame Einstellungen für die native Einzelinstallation des Linux-Benutzers.
set -euo pipefail
umask 077
ROOT="$HOME/wuerfelchronist"
SERVICE=wuerfelchronist.service
CONFIG="$ROOT/configuration/environment"
CURRENT="$ROOT/current"
READY="$ROOT/state/ready"
fail() { printf 'Würfelchronist: %s\n' "$*" >&2; exit 1; }
architecture() {
  case "$(uname -m)" in x86_64) echo amd64;; aarch64) echo arm64;; *) fail 'Nicht unterstützte Architektur (amd64/arm64 erforderlich).';; esac
}
check_user() {
  [[ $(uname -s) == Linux ]] || fail 'Diese Installation benötigt Linux.'
  [[ $(id -u) != 0 ]] || fail 'Als eigener unprivilegierter Benutzer ausführen, nicht als root.'
}
load_configuration() {
  [[ -f $CONFIG ]] || fail "Konfiguration fehlt: $CONFIG"
  # Die Datei gehört dem ausführenden Dienstbenutzer; sie ist Bash-Syntax.
  WUERFELCHRONIST_PORT=3000
  WUERFELCHRONIST_ZEITZONE=Europe/Berlin
  WUERFELCHRONIST_SICHERUNG_STUNDE=3
  source "$CONFIG"
  [[ $WUERFELCHRONIST_PORT =~ ^[1-9][0-9]{3,4}$ ]] && (( WUERFELCHRONIST_PORT >= 1024 && WUERFELCHRONIST_PORT <= 65535 )) || fail 'Port muss zwischen 1024 und 65535 liegen.'
  [[ $WUERFELCHRONIST_SICHERUNG_STUNDE =~ ^([0-9]|1[0-9]|2[0-3])$ ]] || fail 'Sicherungsstunde muss zwischen 0 und 23 liegen.'
  export NODE_ENV=production HOST=127.0.0.1 PORT="$WUERFELCHRONIST_PORT" TZ="$WUERFELCHRONIST_ZEITZONE"
  export WUERFELCHRONIST_DATA_DIR="$ROOT/data" WUERFELCHRONIST_WEB_ROOT="$CURRENT/application/apps/web/dist"
  export WUERFELCHRONIST_TRUST_PROXY=1 WUERFELCHRONIST_SECURE_COOKIES=1 WUERFELCHRONIST_WEB_SETUP=0 WUERFELCHRONIST_SICHERUNG_STUNDE
  export WUERFELCHRONIST_READY_FILE="$READY"
}
manager() { systemctl --user "$@"; }
check_manager() { manager show-environment >/dev/null 2>&1 || fail 'Kein systemd-Benutzermanager erreichbar. Per SSH als Dienstbenutzer anmelden (loginctl enable-linger vorher als Administrator).'; }
version_of() { cat "$1/VERSION"; }
check_release() {
  local directory=$1 version
  [[ -f $directory/VERSION && -f $directory/ARCHITECTURE ]] || fail 'Unvollständiges Release.'
  version=$(version_of "$directory")
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail 'Ungültige Release-Version.'
  [[ $(cat "$directory/ARCHITECTURE") == "$(architecture)" ]] || fail 'Falsche Release-Architektur.'
  [[ -x $directory/runtime/bin/node && -x $directory/wuerfelchronist && -x $directory/launch-server && -f $directory/application/apps/web/dist/index.html ]] || fail 'Release-Dateien fehlen.'
  "$directory/runtime/bin/node" --version >/dev/null || fail 'Die mitgelieferte Node-Laufzeit kann auf diesem System nicht gestartet werden.'
  (cd "$directory/application/apps/server"; "$directory/runtime/bin/node" --import tsx -e 'const db = require("better-sqlite3") (":memory:"); db.prepare("SELECT 1").get(); db.close(); require("@node-rs/argon2");') || fail 'Native Abhängigkeiten lassen sich nicht laden.'
}
admin() {
  (cd "$CURRENT/application/apps/server"; "$CURRENT/runtime/bin/node" --import tsx scripts/wuerfelchronist.ts "$@")
}
# Die Bereitschaftsdatei wird erst nach erfolgreichem bind() vom tatsächlichen Prozess geschrieben.
endpoint() {
  local pid url actual
  [[ -r $READY ]] || return 1
  { read -r pid; read -r url; } < "$READY" || return 1
  actual=$(manager show "$SERVICE" --property=MainPID --value) || return 1
  [[ $pid =~ ^[1-9][0-9]*$ && $pid == "$actual" && $url =~ ^http://127\.0\.0\.1:[0-9]+$ ]] || return 1
  manager is-active --quiet "$SERVICE" || return 1
  curl --noproxy '*' --fail --silent --max-time 2 "$url/api/health" >/dev/null || return 1
  printf '%s\n' "$url"
}
show_endpoint() {
  local url
  url=$(endpoint) || return 1
  printf 'Würfelchronist läuft auf %s\nNginx: proxy_pass %s;\n' "$url" "$url"
}
wait_ready() {
  local attempt
  for ((attempt=0; attempt<180; attempt++)); do
    if show_endpoint; then return 0; fi
    if manager is-failed --quiet "$SERVICE"; then break; fi
    sleep 1
  done
  journalctl --user -u "$SERVICE" -n 25 --no-pager >&2 || true
  printf 'Würfelchronist: Dienst nicht bereit; Port, Konfiguration und Logs prüfen.\n' >&2
  return 1
}
