#!/usr/bin/env bash
set -euo pipefail
source_dir=$(dirname "$(readlink -f "$0")")
source "$source_dir/common.sh"
check_user
# Entpacktes Paket muss außerhalb des künftigen Installationsverzeichnisses liegen.
[[ $ROOT != "$source_dir" && $ROOT != "$source_dir/"* ]] || fail 'Archiv außerhalb von ~/wuerfelchronist entpacken.'
for command in systemctl journalctl curl flock sha256sum tar; do command -v "$command" >/dev/null || fail "Benötigter Systembefehl fehlt: $command"; done
check_manager
check_release "$source_dir"
version=$(version_of "$source_dir")
[[ ! -e $CURRENT && ! -L $CURRENT ]] || fail 'Bereits installiert. Für Aktualisierungen ./wuerfelchronist update verwenden.'
mkdir -p "$ROOT" "$ROOT/releases" "$ROOT/data" "$ROOT/configuration" "$ROOT/state" "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
chmod 700 "$ROOT" "$ROOT/data" "$ROOT/configuration" "$ROOT/state"
exec 9>"$ROOT/state/management.lock"
flock -n 9 || fail 'Ein anderer Verwaltungsvorgang läuft.'
[[ ! -e $CURRENT && ! -L $CURRENT ]] || fail 'Bereits installiert.'
[[ ! -e $ROOT/releases/$version ]] || fail "Release-Verzeichnis existiert bereits: $ROOT/releases/$version"
staging=$(mktemp -d "$ROOT/releases/.installation.XXXXXX")
trap 'rm -rf -- "$staging"' EXIT
cp -a "$source_dir/." "$staging/"
[[ -f $CONFIG ]] || install -m 600 "$source_dir/environment.example" "$CONFIG"
load_configuration
mv -- "$staging" "$ROOT/releases/$version"
ln -s "releases/$version" "$CURRENT"
ln -sfn current/wuerfelchronist "$ROOT/wuerfelchronist"
install -m 644 "$source_dir/wuerfelchronist.service" "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$SERVICE"
manager daemon-reload
manager enable "$SERVICE"
flock -u 9
printf 'Installiert unter %s (Version %s).\n' "$ROOT" "$version"
if [[ $(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null || true) != yes ]]; then
  printf 'Hinweis: Administrator muss loginctl enable-linger %s ausführen, damit der Dienst nach Abmeldung/Neustart läuft.\n' "$(id -un)"
fi
"$ROOT/wuerfelchronist" start
printf '\nVor Veröffentlichung über Nginx das erste Administratorkonto anlegen:\n  cd ~/wuerfelchronist\n  ./wuerfelchronist konto admin "Administrator"\n'
