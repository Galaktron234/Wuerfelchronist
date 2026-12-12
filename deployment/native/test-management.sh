#!/usr/bin/env bash
# Hermetischer CLI-Regressionstest; systemd und Node werden als Testdoubles ausgeführt.
# Die echte Server-/SQLite-Laufzeit wird separat mit smoke-release.sh geprüft.
set -euo pipefail
source_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export HOME="$work/home" XDG_CONFIG_HOME="$work/config" PATH="$work/bin:$PATH"
mkdir -p "$HOME" "$work/bin"
root="$HOME/wuerfelchronist"
cat > "$work/bin/uname" <<'MOCK'
#!/bin/bash
case "$1" in -s) echo Linux;; -m) echo "${TEST_MACHINE:-aarch64}";; *) exit 1;; esac
MOCK
cat > "$work/bin/id" <<'MOCK'
#!/bin/bash
case "$1" in -u) echo 1001;; -un) echo wuerfelchronist;; *) exit 1;; esac
MOCK
cat > "$work/bin/loginctl" <<'MOCK'
#!/bin/bash
echo yes
MOCK
cat > "$work/bin/journalctl" <<'MOCK'
#!/bin/bash
echo 'test journal'
MOCK
cat > "$work/bin/systemctl" <<'MOCK'
#!/bin/bash
set -eu
root="$HOME/wuerfelchronist"; shift
state="$root/state/mock-state"
case "$1" in
 show-environment|daemon-reload|enable|reset-failed) :;;
 start|restart)
   source "$root/configuration/environment"
   if [[ -f $root/current/FAIL_START ]]; then echo failed > "$state"; rm -f "$root/state/ready"; exit 0; fi
   echo active > "$state"; printf '12345\nhttp://127.0.0.1:%s\n' "$WUERFELCHRONIST_PORT" > "$root/state/ready"
   touch "$root/data/wuerfelchronist.db";;
 stop) echo inactive > "$state"; rm -f "$root/state/ready";;
 is-active|status) [[ $(cat "$state" 2>/dev/null || true) == active ]];;
 is-failed) [[ $(cat "$state" 2>/dev/null || true) == failed ]];;
 show) echo 12345;;
 *) exit 1;;
esac
MOCK
cat > "$work/bin/curl" <<'MOCK'
#!/bin/bash
set -eu
case "$*" in
  *'/releases/latest') echo '{"tag_name":"v1.0.1","draft":false,"prerelease":false}'; exit;;
  *'/releases/download/v1.0.1/wuerfelchronist-1.0.1-linux-arm64.tar.gz.sha256 -o '*) cp "$HOME/../1.0.1.tar.gz.sha256" "${!#}"; exit;;
  *'/releases/download/v1.0.1/wuerfelchronist-1.0.1-linux-arm64.tar.gz -o '*) cp "$HOME/../1.0.1.tar.gz" "${!#}"; exit;;
esac
[[ $(cat "$HOME/wuerfelchronist/state/mock-state") == active ]]
[[ " $* " == *'/api/health'* ]]
MOCK
chmod +x "$work/bin/"*
make_release() {
  local version=$1 directory="$work/release-$1"
  mkdir -p "$directory/runtime/bin" "$directory/application/apps/server" "$directory/application/apps/web/dist"
  cp "$source_dir/"{common.sh,update.sh,launch-server,wuerfelchronist,wuerfelchronist.service,environment.example,install.sh} "$directory/"
  printf '%s\n' "$version" > "$directory/VERSION"
  echo arm64 > "$directory/ARCHITECTURE"
  touch "$directory/application/apps/web/dist/index.html"
  cat > "$directory/runtime/bin/node" <<'MOCK'
#!/bin/bash
set -eu
case "${1:-}" in
  --version) echo v22.24.0;;
  -e) grep -q '"tag_name":"v1.0.1"'; echo v1.0.1;;
esac
case "${4:-}" in
  rules) test "$5" = update; echo "$*" >> "$HOME/wuerfelchronist/state/admin.log";;
  sichern) echo backup >> "$HOME/wuerfelchronist/state/admin.log";;
  wiederherstellen) test -f "$5"; echo restore >> "$HOME/wuerfelchronist/state/admin.log";;
  *) :;;
esac
MOCK
  chmod +x "$directory/runtime/bin/node"
}
archive_release() {
  tar -czf "$work/$1.tar.gz" -C "$work" "release-$1"
  sha256sum "$work/$1.tar.gz" > "$work/$1.tar.gz.sha256"
}
expect_failure() { if "$@"; then echo "Unerwarteter Erfolg: $*" >&2; exit 1; fi; }
make_release 1.0.0
expect_failure env TEST_MACHINE=unsupported "$work/release-1.0.0/install.sh"
[[ ! -e $root/current ]]
"$work/release-1.0.0/install.sh" | grep 'proxy_pass http://127.0.0.1:3000;'
cli="$root/wuerfelchronist"
"$cli" version | grep 1.0.0
"$cli" rules update --offline
grep -q "rules update --offline" "$root/state/admin.log"
"$cli" status | grep 'proxy_pass http://127.0.0.1:3000;'
printf '12344\nhttp://127.0.0.1:3000\n' > "$root/state/ready"
expect_failure "$cli" status
sed -i 's/PORT=3000/PORT=3108/' "$root/configuration/environment"
"$cli" restart | grep 'proxy_pass http://127.0.0.1:3108;'
"$cli" backup
printf 'sicherung' > "$work/example.db.gz"
"$cli" restore "$work/example.db.gz" | grep 'proxy_pass http://127.0.0.1:3108;'
grep restore "$root/state/admin.log"
make_release 1.0.1
echo unsupported > "$work/release-1.0.1/ARCHITECTURE"
archive_release 1.0.1
expect_failure "$cli" update "$work/1.0.1.tar.gz"
"$cli" status | grep 'proxy_pass http://127.0.0.1:3108;'
echo arm64 > "$work/release-1.0.1/ARCHITECTURE"
archive_release 1.0.1
cp "$work/1.0.1.tar.gz.sha256" "$work/correct.sha256"
printf '%064d\n' 0 > "$work/1.0.1.tar.gz.sha256"
expect_failure "$cli" update "$work/1.0.1.tar.gz"
"$cli" version | grep 1.0.0
mv "$work/correct.sha256" "$work/1.0.1.tar.gz.sha256"
"$cli" update | grep 'Aktualisiert: 1.0.0'
"$cli" version | grep 1.0.1
[[ -f $root/data/wuerfelchronist.db ]]
make_release 1.0.2; touch "$work/release-1.0.2/FAIL_START"; archive_release 1.0.2
expect_failure "$cli" update "$work/1.0.2.tar.gz"
"$cli" version | grep 1.0.1
[[ $(cat "$root/state/mock-state") == inactive ]]
"$cli" start | grep 'proxy_pass http://127.0.0.1:3108;'
"$cli" logs | grep 'test journal'
"$cli" stop
expect_failure "$cli" status
sed -i 's/PORT=3108/PORT=80/' "$root/configuration/environment"
expect_failure "$cli" start
printf 'CLI-Regressionstest erfolgreich.\n'
