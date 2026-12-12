#!/usr/bin/env bash
# Einstieg des CI-Buildcontainers (Oracle Linux 8).
set -euo pipefail
[[ $(uname -m) == aarch64 ]] || { echo 'ARM64-Runner erforderlich.' >&2; exit 1; }
dnf -y install ca-certificates curl tar gzip xz findutils coreutils git python3.11 make gcc-toolset-13-gcc-c++ util-linux
set +u
source /opt/rh/gcc-toolset-13/enable
set -u
version=$(cat deployment/native/NODE_VERSION)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
archive="node-v$version-linux-arm64.tar.xz"
base="https://nodejs.org/dist/v$version"
curl -fsSL --retry 3 "$base/$archive" -o "$work/$archive"
curl -fsSL --retry 3 "$base/SHASUMS256.txt" -o "$work/SHASUMS256.txt"
(cd "$work"; grep -F "  $archive" SHASUMS256.txt | sha256sum -c -)
tar -xJf "$work/$archive" -C "$work"
export NODE_DISTRIBUTION="$work/node-v$version-linux-arm64"
export PATH="$NODE_DISTRIBUTION/bin:$PATH"
export npm_config_build_from_source=true npm_config_nodedir="$NODE_DISTRIBUTION" npm_config_python=/usr/bin/python3.11
npm install --global pnpm@10.28.0
bash deployment/native/build-release.sh "$@"
