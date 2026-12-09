# Würfelchronist

*Spielleiten mit echten Würfeln.*

Version **1.0.0** · Dokumentationsstand: **09.12.2026** · Repository:
[Galaktron234/Wuerfelchronist](https://github.com/Galaktron234/Wuerfelchronist)

Spielleiter-Werkzeug für **DSA5** und **D&D 2024**: Abenteuer vorbereiten, am Tisch leiten
(Proben, Kampf, spontane Szenen) und nachbereiten (Logbuch, Transkript). Läuft im Browser, auch
ohne Internet, und gleicht sich mit dem eigenen Server ab.

Die optionale **Würfelkamera** lernt die Würfel der Spieler, schlägt Werte vor und übernimmt sie
nach Bestätigung in Proben, Initiative, Angriff und Schaden. Sie unterstützt W4 bis W20 und
W100-Paare sowie Vorteil und Nachteil. Kamera und Anlernen bleiben lokal; die Kamera läuft beim
Wechsel zum Spieltisch weiter. Einrichtung und Grenzen stehen in der
[Anleitung zur Würfelkamera](docs/ANLEITUNG.md#würfelkamera).

- **Installation auf einem Oracle-Linux-VPS:** [docs/INSTALLATION.md](docs/INSTALLATION.md)
- **Anleitung für Spielleiter:** [docs/ANLEITUNG.md](docs/ANLEITUNG.md)
- **Technischer Stand und Übergabe:** [docs/HANDOVER.md](docs/HANDOVER.md)

## Serverbetrieb

Die mitgelieferte Docker-Compose-Konfiguration betreibt die Anwendung mit **Caddy** als
HTTPS-Reverse-Proxy. Caddy übernimmt Zertifikate und deren Erneuerung; dadurch bleibt der
Einrichtungsaufwand für diesen einzelnen Dienst klein. **nginx ist ebenfalls möglich**; die
Anwendung benötigt keinen bestimmten Reverse-Proxy. Voraussetzungen, Ports, SELinux,
Ersteinrichtung, Sicherungen und Updates beschreibt die [Installationsanleitung](docs/INSTALLATION.md).

Version **1.0.0** ist die erste Veröffentlichung und für eine frische Installation in
`~/Wuerfelchronist` vorgesehen. Compose verwendet fest `wuerfelchronist` als Projektnamen.
Die Anwendungsdaten liegen unter `daten/`.

## Entwicklung

Voraussetzungen: **Node.js ab Version 22** und **pnpm 10.28.0** (in `package.json` festgelegt).
Die Befehle werden im Repository ausgeführt. Corepack kann die dort festgelegte pnpm-Version
bereitstellen, falls es in der lokalen Node-Installation vorhanden ist.

```sh
git clone https://github.com/Galaktron234/Wuerfelchronist.git
cd Wuerfelchronist
pnpm install --frozen-lockfile
```

Server und Oberfläche in **zwei Terminals** starten:

```sh
pnpm --filter @wuerfelchronist/server dev      # Terminal 1: http://127.0.0.1:3000
pnpm --filter @wuerfelchronist/web dev         # Terminal 2: Vite, URL steht in der Ausgabe
```

Prüfungen und Produktionsbuild:

```sh
pnpm test
pnpm typecheck
pnpm build
```

## Ende-zu-Ende-Tests

Die Playwright-Konfiguration verwendet den Browserkanal **Chrome**. Falls er fehlt, kann er
mit `pnpm exec playwright install chrome` installiert werden. Die gesamte Testreihe benötigt
bei jedem Lauf eine frische Datenbank, weil der erste Test die Administrator-Ersteinrichtung prüft.

Terminal 1, aus dem Repository:

```sh
pnpm --filter @wuerfelchronist/web build
WUERFELCHRONIST_DATA_DIR="$(mktemp -d)" WUERFELCHRONIST_WEB_ROOT="$PWD/apps/web/dist" pnpm --filter @wuerfelchronist/server start
```

Terminal 2, sobald der Server erreichbar ist:

```sh
pnpm exec playwright test -c e2e/playwright.config.ts
```

Für eine separate Testinstallation lässt sich das Ziel mit `WUERFELCHRONIST_URL=https://deine-testdomain`
ändern. Nach einem neuen Web-Build den Testserver neu starten.

Am Stand `01cdc07` sind **231 automatisierte Tests**, Typprüfung und Produktionsbuild erfolgreich.
Playwright entdeckt **14 E2E-Tests**; ein vollständiger Browserlauf und die Prüfung mit echter
Kamera-/Audiohardware stehen noch aus. Nach der V1-Umbenennung müssen Tests, Typprüfung und
Build erneut ausgeführt werden: In der aktuellen Prüfumgebung konnte pnpm wegen eines DNS-Fehlers
nicht bezogen werden.

## Aufbau und technische Kennungen

Produktname: **Würfelchronist** in allen Oberflächensprachen. Die technische Schreibweise
lautet `wuerfelchronist` (ASCII), der Paketbereich `@wuerfelchronist`, die Konfigurationsvariablen
beginnen mit `WUERFELCHRONIST_`. Das Image heißt `wuerfelchronist:1.0.0`, die Datenbank
`daten/wuerfelchronist.db`, Austauschdateien enden auf `.wuerfelchronist.json`.
Version 1 setzt eine Neuinstallation voraus; frühere Entwicklungsstände werden nicht migriert.

Aufbau: `packages/shared` (Datenmodell, Regeln, Parser), `apps/server` (Fastify, SQLite),
`apps/web` (React, IndexedDB), `data/` (Regeldaten: Optolith 1.5.2, SRD 5.2.1), `e2e/`.
Herkunft und Lizenzhinweise der mitgelieferten Daten stehen bei
[Optolith 1.5.2](data/dsa5/optolith-1.5.2/QUELLE.md) und
[SRD 5.2.1](data/dnd2024/srd-5.2.1/QUELLE.md).
