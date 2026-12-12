# Würfelchronist

*Spielleiten mit echten Würfeln.*

Version **1.4.9** (Release-Kandidat) · Dokumentationsstand: **12.12.2026** · Repository:
[Galaktron234/Wuerfelchronist](https://github.com/Galaktron234/Wuerfelchronist)

Spielleiter-Werkzeug für **DSA5** und **D&D 2024**: Abenteuer vorbereiten, am Tisch leiten
(Proben, Kampf, spontane Szenen) und nachbereiten (Logbuch, Transkript). Läuft im Browser, auch
ohne Internet, und gleicht sich mit dem eigenen Server ab.

Die optionale **Würfelkamera** verwendet vortrainierte dieCamera-Modelle und ergänzende persönliche oder gemeinsame Muster. Sie schlägt Art und Wert vor und übernimmt sie
nach Bestätigung in Proben, Initiative, Angriff und Schaden. Sie unterstützt W4 bis W20 und
W100-Paare sowie Vorteil und Nachteil. Kamera, Kalibrierung und persönliche Würfelsätze bleiben lokal.
Seit 1.2.0 können freiwillig beigetragene, freigegebene Würfelmerkmale kontenübergreifend für
Wertvorschläge genutzt werden. Die Kamera läuft beim Wechsel zum Spieltisch weiter. Einrichtung und Grenzen stehen in der
[Anleitung zur Würfelkamera](docs/ANLEITUNG.md#würfelkamera).

- **Installation auf einem Oracle-Linux-VPS:** [docs/INSTALLATION.md](docs/INSTALLATION.md)
- **Anleitung für Spielleiter:** [docs/ANLEITUNG.md](docs/ANLEITUNG.md)
- **Gestaltung und Bedienkonzept:** [docs/DESIGN.md](docs/DESIGN.md)
- **Technischer Stand und Übergabe:** [docs/HANDOVER.md](docs/HANDOVER.md)

Ohne ausgewähltes Abenteuer stehen Kampagnenübersicht und allgemeine Einstellungen zur Verfügung.
Nach der Auswahl folgen Bibliothek, Helden und alle Spielbereiche dem Regelsystem des Abenteuers.

## Regelwerke aktualisieren

Im Installationsordner genügt ein Befehl für beide Systeme.

```sh
./wuerfelchronist rules update
```

Der Befehl gleicht die mitgelieferten Versionen von D&D SRD und Optolith ab und lädt
die erkennbaren Werteblöcke aus dem DSA5-Bestiarium der Regel-Wiki für die private Runde.
Mit `--offline` prüft er nur die mitgelieferten Daten. Die Anwendung startet ohne Wiki-Abruf.
[Quellen, Wiederaufnahme und Grenzen](docs/INSTALLATION.md#regelwerke-aktualisieren)

## Vortrainierte Würfelmodelle seit 1.3.0

Kein eigenes Modelltraining erforderlich. Einmalig als Dienstbenutzer
`./wuerfelchronist modelle wuerfel` ausführen (ca. 204 MB für Gewichte und Klassenlisten). Ohne Argument
lädt `modelle` sowohl Sprach- als auch Würfelmodelle. Die App führt die vier dieCamera-Modelle
lokal in einem WASM-Worker aus; die Serverinstallation benötigt keine GPU. Schale kalibrieren,
würfeln und Vorschläge bestätigen. Eigene Vorlagen sind optional, ebenso die globale Bibliothek.
W10-Zehnerwürfel und unbekannte Beschriftungen gegebenenfalls manuell korrigieren.
Details, Lizenz und Freigabegrenzen: [docs/WUERFELMODELLE.md](docs/WUERFELMODELLE.md).

## Globale Würfelbibliothek seit 1.2.0

Die gemeinsame Bibliothek startet leer. Nach Kameraeinrichtung einen einzelnen Würfel aufnehmen,
Art und Wert prüfen und **Geprüftes Muster beitragen** wählen. Die Vorschau zeigt genau das
abstrahierte Merkmal, das nach ausdrücklicher Zustimmung übertragen wird. Administratoren geben
Beiträge unter **Einstellungen → Globale Würfelmuster verwalten** frei oder widerrufen sie.
Freigegebene Vorlagen werden im Browser zwischengespeichert und ergänzen die persönliche Erkennung.
Es werden keine Fotos, Spielerzuordnungen oder Würfe in der gemeinsamen Bibliothek gespeichert.
Siehe [Architektur und Grenzen](docs/WUERFELBIBLIOTHEK.md).

## Oberfläche in 1.4.6

Am Desktop steht die Navigation links, auf dem Tablet unter **Bereiche**.
**Abenteuer** öffnet die Szenen, NSCs, Quests, Prüfung und Abenteuereinstellungen.
Unter **Vorbereitung** findest du Bibliothek, Begegnungen, Helden und Würfelkamera.
Du entscheidest, ob die Gruppe geöffnet bleibt. Der Browser merkt sich das pro Konto.

Ein normaler Einstieg öffnet das Kampagnenregister. Ein Direktlink oder Neuladen erhält dagegen
Abenteuer, Bereich, Unterreiter und ausgewählten Datensatz. Auch Zurück/Vorwärts im Browser
verwenden denselben Navigationsweg. Suchfilter und aufgeklappte Zusatzbereiche starten neu.
Neue Texteingaben bleiben nach Konto und Kontext lokal gesichert; Editoränderungen erhalten
zusätzlich eine Wiederherstellungskopie für ein Neuladen während der Speicherverzögerung.
Konkurrierende Entwürfe werden sichtbar zur Entscheidung vorgelegt.

**Pergament** und **Abendlicht** sind die beiden Darstellungen: helles Papier mit Siegelrot oder
warme dunkle Flächen mit Kupfer. Die persönliche Auswahl wird mit dem Konto auf andere Geräte
abgeglichen. Alle Abenteuer folgen diesem Standard. Über **Abenteuer → Einstellungen**
kannst du ein einzelnes Abenteuer anders gestalten. **Kontotheme** hebt die Ausnahme auf.
Alte, automatisch beim Anlegen gesetzte Farben wirken sich nicht mehr aus.

Die DSA5-Bibliothek startet mit **Alle Kategorien**. Der Optolith-Datensatz enthält 3.451
Regeleinträge. Eigene NSCs und Kreaturen ergänzt du mit **Werteblock einfügen**.

Die [Entscheidungen und Abnahmekriterien](docs/UI-UX-PLAN.md) halten den vereinbarten Umfang fest.

## Serverbetrieb

Der Standard für V1 ist ein **natives Linux-ARM64-Release mit Host-Nginx**. Das Archiv enthält die
Node-Laufzeit und die Produktionsabhängigkeiten; auf dem VPS sind weder Docker noch pnpm oder
Node.js separat nötig. Ein eigener Linux-Benutzer betreibt die Anwendung mit systemd.

Nach Entpacken des passenden geprüften Release-Archivs:

```sh
./install.sh
cd ~/wuerfelchronist
./wuerfelchronist konto admin "Administrator"
./wuerfelchronist status
```

Der Start gibt die tatsächlich gebundene Adresse aus, standardmäßig `http://127.0.0.1:3000`,
und die passende `proxy_pass`-Direktive. Der Host-Nginx übernimmt HTTPS. Daten, Konfiguration
und Releases liegen getrennt unter `~/wuerfelchronist/`. Die [Installationsanleitung](docs/INSTALLATION.md)
beschreibt Benutzer, Systemdienst, Firewall, SELinux, Updates und Sicherungen vollständig.
GitHub Actions erstellt aus Tags `vX.Y.Z` ausschließlich das Linux-ARM64-Archiv und seine
SHA-256-Datei. Ein manueller Workflow-Lauf liefert zunächst Testartefakte. Die [Docker-Installation](docs/INSTALLATION-DOCKER.md) bleibt optional.

## Update auf 1.4.9

Nach dem Programmupdate liest `./wuerfelchronist rules update` auch DSA5-Vorlagen
mit Ursprungskörper und unvollständige Werteblöcke ein. `--verbose` zeigt den Importstatus
jeder Seite. In Begegnungen kann die Spielleitung die Werte je Gegner ergänzen.
Seit 1.4.6 bündelt die App die Navigation, trennt Kontotheme und Abenteuerfarben und ermöglicht
den Import eigener DSA5-Werteblöcke als NSC oder Kreatur.
Das native Paket verwendet Node 22, SQLite-Schema 3 und die Würfelmodelle aus 1.4.2.

Nach Veröffentlichung des vollständigen Releases als Dienstbenutzer im bestehenden Ordner:

```sh
cd ~/wuerfelchronist
./wuerfelchronist update
./wuerfelchronist version
./wuerfelchronist status
```

Das Update erhält Daten und Konfiguration, einschließlich eines abweichenden Ports wie 3200.
Beim Wechsel von 1.3.0 oder älter wird SQLite auf Schema 3 für persönliche Darstellungspräferenzen
erweitert. Vor dem Update alle offenen Änderungen speichern und den Abgleich abschließen lassen;
die vorherige Serversicherung
behalten. Eine Neuinstallation ist nicht nötig. Wer die Würfelkamera von 1.4.1 oder älter aktualisiert, ergänzt das W6-Modell einmal mit
`./wuerfelchronist modelle wuerfel`. Nach dem Update alle Tabs der App schließen und neu öffnen, damit derselbe
Webstand aktiv ist. Die Würfelkamera einmal online öffnen und die ergänzten Dateien im Browser
laden, bevor sie offline verwendet wird. Browserdaten nicht löschen: Dort liegen unter anderem
lokale Aufnahmen und Entwürfe.
Details stehen in der [Updateanleitung](docs/INSTALLATION.md#bereits-installiert-auf-149-aktualisieren).

## Workflow-Prüfung

Jeder Push auf `main` startet **Linux-Release** mit Versionsprüfung, actionlint, UI- und
Modelltests sowie ARM64-Build. Nach Erfolg zeigt **ready** den Tag-Befehl für genau diesen
Commit. Der Tag-Push wiederholt die Prüfungen und veröffentlicht bei Erfolg das Paket.
Manuelle Läufe dienen ausschließlich der Prüfung. Siehe [Release-Anleitung](docs/INSTALLATION.md#prüfen-und-veröffentlichen).

Bei Workflowänderungen in Pull Requests läuft actionlint separat. Lokal mit actionlint
1.7.12 prüfen über `actionlint -shellcheck= -pyflakes=`.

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

Die bestehenden Funktionsprüfungen verwenden Playwright-**Chromium**. Die zusätzlichen
UI-Prüfungen laufen mit Chromium, Firefox und WebKit, darunter ein Tablet-Profil. Browser mit
`pnpm exec playwright install --with-deps chromium firefox webkit` installieren. Beide Testreihen
benötigen jeweils eine eigene frische Datenbank; niemals die Familieninstallation als Testziel verwenden.

Terminal 1, aus dem Repository:

```sh
pnpm --filter @wuerfelchronist/web build
HOST=127.0.0.1 PORT=3000 WUERFELCHRONIST_DATA_DIR="$(mktemp -d)" WUERFELCHRONIST_WEB_ROOT="$PWD/apps/web/dist" pnpm --filter @wuerfelchronist/server start
```

Terminal 2, sobald der Server erreichbar ist:

```sh
pnpm exec playwright test -c e2e/playwright.config.ts
```

Für die neue UI-Reihe einen zweiten Testserver mit einer weiteren frischen Datenbank und
`PORT=3001` starten. Danach `pnpm exec playwright test -c e2e/ui-ux.config.ts` ausführen.
Diese Konfiguration akzeptiert ausschließlich Loopback-Ziele und prüft auch den produktiven
Offline-Cache; ein Vite-Entwicklungsserver reicht dafür nicht aus. Nach einem neuen Web-Build
den Testserver neu starten. `.github/workflows/ui-test.yml` führt beide Reihen mit getrennten
Datenbanken aus und archiviert Browserberichte und Ansichten.

Frühere Prüfungen sind im [Handover](docs/HANDOVER.md#aufbau-und-prüfbefehle) ausdrücklich als
historisch gekennzeichnet. Sie ersetzen keine Prüfung dieses Arbeitsstands.

Der Release-Workflow prüft das fertige ARM64-Archiv bereits auf `main` unter Oracle Linux
8/9/10. Neue Releases bleiben bis zum vollständigen und geprüften Asset-Upload Entwürfe.
Auch 1.4.9 benötigt erfolgreiche Workflow-, UI- und echte Modellprüfungen für den jeweiligen
Release-Stand. Der [Handover](docs/HANDOVER.md) dokumentiert die Ergebnisse und noch offenen
Nachweise für diesen Stand; frühere Prüfergebnisse ersetzen diese Freigabe nicht.
Kamera- und Audio-Praxistests mit den tatsächlich verwendeten Geräten bleiben zusätzlich
erforderlich. Version 1.4.9 ist hier weder veröffentlicht noch auf dem Nutzer-VPS installiert.

## Aufbau und technische Kennungen

Produktname: **Würfelchronist** in allen Oberflächensprachen. Die technische Schreibweise
lautet `wuerfelchronist` (ASCII), der Paketbereich `@wuerfelchronist`, die Konfigurationsvariablen
beginnen mit `WUERFELCHRONIST_`. Das optionale Docker-Image heißt `wuerfelchronist:1.4.9`, die Datenbank
`~/wuerfelchronist/data/wuerfelchronist.db` (nativ) bzw. `daten/wuerfelchronist.db` (Docker), Austauschdateien enden auf `.wuerfelchronist.json`.
Für frühere Entwicklungsstände vor V1 ist eine Neuinstallation vorgesehen. Bestehende V1-Installationen werden regulär aktualisiert; Daten und Konfiguration bleiben erhalten.

Aufbau: `packages/shared` (Datenmodell, Regeln, Parser), `apps/server` (Fastify, SQLite),
`apps/web` (React, IndexedDB), `data/` (Regeldaten: Optolith 1.5.2, SRD 5.2.1), `e2e/`.
Herkunft und Lizenzhinweise der mitgelieferten Daten stehen bei
[Optolith 1.5.2](data/dsa5/optolith-1.5.2/QUELLE.md) und
[SRD 5.2.1](data/dnd2024/srd-5.2.1/QUELLE.md).
