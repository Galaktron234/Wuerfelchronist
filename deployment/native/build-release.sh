#!/usr/bin/env bash
# In einer Linux-Build-Umgebung ausführen, nicht auf dem Ziel-VPS.
# GitHub Actions verwendet Oracle Linux 8, um die glibc-Untergrenze zu testen.
set -euo pipefail
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
[[ $(uname -m) == aarch64 && $(node -p 'process.arch') == arm64 ]] || { echo 'ARM64-Host und ARM64-Node erforderlich.' >&2; exit 1; }
output=${1:-$repo/dist}
mkdir -p "$output"; output=$(cd "$output" && pwd)
cd "$repo"
version=$(node -p 'require("./package.json").version')
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
node_version=$(cat deployment/native/NODE_VERSION)
[[ $(node --version) == "v$node_version" ]] || { echo "Node $node_version erforderlich." >&2; exit 1; }
[[ $(pnpm --version) == 10.28.0 ]]
# Build- und Entwicklungsabhängigkeiten nur in der Arbeitskopie.
pnpm install --frozen-lockfile
# Serverimport und Browserlogik auf kleinen Runnern nicht gleichzeitig testen.
pnpm -r --workspace-concurrency=1 test
pnpm typecheck
pnpm build
bash deployment/native/test-management.sh
work=$(mktemp -d)
work=$(realpath "$work")
trap 'rm -rf -- "$work"' EXIT
name="wuerfelchronist-$version-linux-arm64"
release="$work/$name"
app="$release/application"
mkdir -p "$release/runtime/bin" "$app/apps/server" "$app/apps/web" "$app/packages/shared"
# Produktions-Workspace separat installieren; pnpm erzeugt relative Links innerhalb des Pakets.
cp package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json "$app/"
cp apps/server/package.json "$app/apps/server/"
cp apps/web/package.json "$app/apps/web/"
cp packages/shared/package.json "$app/packages/shared/"
(cd "$app"; pnpm install --frozen-lockfile --prod --filter @wuerfelchronist/server...)
cp -a apps/server/{src,scripts,tsconfig.json} "$app/apps/server/"
cp -a packages/shared/{src,tsconfig.json} "$app/packages/shared/"
cp -a apps/web/dist "$app/apps/web/"
cp -a data vendor "$app/"
cp -a README.md docs "$release/"
cp -a deployment/native/{common.sh,update.sh,launch-server,wuerfelchronist,wuerfelchronist.service,environment.example,install.sh} "$release/"
cp -L "$(command -v node)" "$release/runtime/bin/node"
# Node-Lizenz aus der offiziellen Distribution (Workflow setzt NODE_DISTRIBUTION).
cp "${NODE_DISTRIBUTION:?Pfad zur offiziellen Node-Distribution fehlt}/LICENSE" "$release/runtime/LICENSE"
printf '%s\n' "$version" > "$release/VERSION"
echo arm64 > "$release/ARCHITECTURE"
printf '%s\n' "$node_version" > "$release/runtime/VERSION"
# Keine absoluten oder nach außen weisenden pnpm-Links in einem portablen Release zulassen.
while IFS= read -r -d '' link; do
  target=$(readlink "$link")
  [[ $target != /* && $(realpath -e "$link") == "$release/"* ]] || { echo "Nicht portabler Link: $link -> $target" >&2; exit 1; }
done < <(find "$release" -type l -print0)
# Tar transportiert die relativen pnpm-Links unverändert.
tar -czf "$output/$name.tar.gz" -C "$work" "$name"
(cd "$output"; sha256sum "$name.tar.gz" > "$name.tar.gz.sha256")
printf 'Release erstellt: %s/%s.tar.gz\n' "$output" "$name"
