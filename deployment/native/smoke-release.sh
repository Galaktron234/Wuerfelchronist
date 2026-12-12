#!/usr/bin/env bash
# Testet das entpackte Release in einem frischen Linux-System ohne Node/pnpm/Compiler.
set -euo pipefail
archive=$(realpath "${1:?Release-Archiv angeben}")
(cd "$(dirname "$archive")"; sha256sum -c "$(basename "$archive").sha256")
work=$(mktemp -d)
pid=''
trap 'if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; rm -rf -- "$work"' EXIT
mkdir "$work/release" "$work/data"
tar -xzf "$archive" --strip-components=1 -C "$work/release"
[[ $(uname -m) == aarch64 && $(cat "$work/release/ARCHITECTURE") == arm64 ]]
cd "$work/release/application/apps/server"
node="$work/release/runtime/bin/node"
[[ $("$node" -p 'process.arch') == arm64 ]]
export NODE_ENV=production HOST=127.0.0.1 PORT=0 WUERFELCHRONIST_DATA_DIR="$work/data" WUERFELCHRONIST_WEB_ROOT="$work/release/application/apps/web/dist" WUERFELCHRONIST_READY_FILE="$work/ready" WUERFELCHRONIST_SICHERUNG=aus WUERFELCHRONIST_WEB_SETUP=0
"$node" --import tsx src/main.ts > "$work/server.log" 2>&1 & pid=$!
for ((i=0;i<120;i++)); do
  if [[ -s $work/ready ]]; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then cat "$work/server.log"; exit 1; fi
  sleep 1
done
[[ -s $work/ready ]] || { cat "$work/server.log"; exit 1; }
url=$(sed -n '2p' "$work/ready")
curl --noproxy '*' -fsS "$url/api/health" | grep -q '"ok":true'
curl --noproxy '*' -fsS "$url/" -o "$work/index.html"
grep -q '<html' "$work/index.html"
[[ $(curl --noproxy '*' -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$url/api/setup") == 403 ]]
export WUERFELCHRONIST_PASSWORT='Nur-ein-Testpasswort-123'
"$node" --import tsx scripts/wuerfelchronist.ts konto smoke Smoke
unset WUERFELCHRONIST_PASSWORT
curl --noproxy '*' -fsS "$url/api/setup" | grep -q '"needsSetup":false'
"$node" --import tsx scripts/wuerfelchronist.ts rules update --offline
"$node" --import tsx scripts/wuerfelchronist.ts sichern
kill "$pid"; wait "$pid"; pid=''
backup=$(find "$work/data/sicherungen" -name '*.db.gz' -print -quit)
"$node" --import tsx scripts/wuerfelchronist.ts wiederherstellen "$backup"
"$node" --import tsx scripts/wuerfelchronist.ts konten | grep -q smoke
printf 'Release-Smoke-Test erfolgreich.\n'
