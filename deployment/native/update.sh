#!/usr/bin/env bash
# Nur offizielle oder ausdrücklich vertrauenswürdige lokale Release-Archive verwenden.
update_release() (
  set -euo pipefail
  [[ $# -le 1 ]] || fail 'Aufruf: update [VERSION | ARCHIV]'
  local requested=${1:-latest} version archive checksum expected actual old new staging work name base suffix running=0
  old=$(version_of "$CURRENT")
  work=$(mktemp -d "$ROOT/state/update.XXXXXX")
  staging=''
  trap 'rm -rf -- "$work"; if [[ -n $staging ]]; then rm -rf -- "$staging"; fi' EXIT
  if [[ -f $requested ]]; then
    archive=$(realpath "$requested")
    checksum="$archive.sha256"
    [[ -f $checksum ]] || fail "Prüfsummendatei fehlt: $checksum"
  else
    if [[ $requested == latest ]]; then
      requested=$(curl --fail --silent --show-error --location --max-time 30 'https://api.github.com/repos/Galaktron234/Wuerfelchronist/releases/latest' | "$CURRENT/runtime/bin/node" -e 'let s=""; process.stdin.on("data",x=>s+=x); process.stdin.on("end",()=>{const r=JSON.parse(s); if(!r.tag_name || r.draft || r.prerelease) process.exit(1); console.log(r.tag_name)})') || fail 'Release nicht erreichbar. Bei privatem Repository Archiv und .sha256 herunterladen und update ARCHIV verwenden.'
    fi
    version=${requested#v}
    [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail 'Release-Version oder vorhandenes Archiv angeben.'
    if [[ $version == "$old" ]]; then printf 'Version %s ist bereits installiert.\n' "$old"; return 0; fi
    name="wuerfelchronist-$version-linux-$(architecture).tar.gz"
    archive="$work/$name"; checksum="$archive.sha256"
    base="https://github.com/Galaktron234/Wuerfelchronist/releases/download/v$version"
    for suffix in '' .sha256; do
      curl --fail --silent --show-error --location --retry 2 --connect-timeout 20 --max-time 600 "$base/$name$suffix" -o "$archive$suffix" || fail 'Download fehlgeschlagen. Bei privatem Repository beide Dateien manuell herunterladen.'
    done
  fi
  read -r expected _ < "$checksum" || fail 'Leere Prüfsumme.'
  [[ $expected =~ ^[0-9a-fA-F]{64}$ ]] || fail 'Ungültige SHA-256-Prüfsumme.'
  actual=$(sha256sum "$archive"); actual=${actual%% *}
  [[ ${expected,,} == "$actual" ]] || fail 'SHA-256-Prüfung fehlgeschlagen; Installation unverändert.'
  staging=$(mktemp -d "$ROOT/releases/.update.XXXXXX")
  tar -xzf "$archive" --strip-components=1 --no-same-owner --no-same-permissions -C "$staging"
  check_release "$staging"
  new=$(version_of "$staging")
  if [[ -n ${version:-} && $new != "$version" ]]; then fail 'Archivversion entspricht nicht dem angeforderten Release.'; fi
  if [[ $new == "$old" ]]; then printf 'Version %s ist bereits installiert.\n' "$old"; return 0; fi
  [[ $(printf '%s\n%s\n' "$old" "$new" | sort -V | tail -1) == "$new" ]] || fail 'Downgrade wird nicht automatisch durchgeführt.'
  [[ ! -e $ROOT/releases/$new ]] || fail "Release-Verzeichnis existiert bereits: $ROOT/releases/$new (vorherigen Updateversuch prüfen)."
  if manager is-active --quiet "$SERVICE"; then running=1; fi
  manager stop "$SERVICE"
  if [[ -f $ROOT/data/wuerfelchronist.db ]]; then
    if ! admin sichern; then
      if ((running)); then manager start "$SERVICE"; fi
      fail 'Sicherung fehlgeschlagen; Update abgebrochen.'
    fi
  fi
  mv -- "$staging" "$ROOT/releases/$new"; staging=''
  switch_version() {
    local v=$1 link="$ROOT/state/current.new"
    rm -f -- "$link" &&
    ln -s "releases/$v" "$link" &&
    mv -Tf -- "$link" "$CURRENT" &&
    install -m 644 "$CURRENT/wuerfelchronist.service" "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$SERVICE" &&
    manager daemon-reload
  }
  # Falls das neue Release die Datenbank bereits migriert hat, nicht blind die alte
  # Anwendung mit dem neuen Schema starten. Die vorherige Sicherung bleibt erhalten.
  if ! switch_version "$new" || { ((running)) && ! { manager reset-failed "$SERVICE" 2>/dev/null || true; manager start "$SERVICE" && wait_ready; }; }; then
    manager stop "$SERVICE" || true
    switch_version "$old" || true
    fail 'Update fehlgeschlagen. Vorherige Version ausgewählt, Dienst bleibt gestoppt. Vor erneutem Start Datenbanksicherung/Schema prüfen und ggf. restore verwenden.'
  fi
  printf 'Aktualisiert: %s → %s. Daten und Konfiguration bleiben erhalten.\n' "$old" "$new"
  if ((!running)); then printf 'Dienst bleibt gestoppt. Mit start starten.\n'; fi
)
