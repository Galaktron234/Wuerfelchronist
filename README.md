# Würfelchronist

*Spielleiten mit echten Würfeln.*

Version **1.3.0** (Release-Kandidat) · Dokumentationsstand: **10.12.2026** · Repository:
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

## Vortrainierte Würfelmodelle in 1.3.0

Kein eigenes Modelltraining erforderlich. Einmalig als Dienstbenutzer
`./wuerfelchronist modelle wuerfel` ausführen (ca. 183 MB zusätzliche Gewichte). Ohne Argument
lädt `modelle` sowohl Sprach- als auch Würfelmodelle. Die App führt die drei dieCamera-Modelle
lokal in einem WASM-Worker aus; die Serverinstallation benötigt keine GPU. Schale kalibrieren,
würfeln und Vorschläge bestätigen. Eigene Vorlagen sind optional, ebenso die globale Bibliothek.
W10-Zehnerwürfel und unbekannte Beschriftungen gegebenenfalls manuell korrigieren.
Details, Lizenz und Freigabegrenzen: [docs/WUERFELMODELLE.md](docs/WUERFELMODELLE.md).

## Globale Würfelbibliothek in 1.2.0

Die gemeinsame Bibliothek startet leer. Nach Kameraeinrichtung einen einzelnen Würfel aufnehmen,
Art und Wert prüfen und **Geprüftes Muster beitragen** wählen. Die Vorschau zeigt genau das
abstrahierte Merkmal, das nach ausdrücklicher Zustimmung übertragen wird. Administratoren geben
Beiträge unter **Einstellungen → Globale Würfelmuster verwalten** frei oder widerrufen sie.
Freigegebene Vorlagen werden im Browser zwischengespeichert und ergänzen die persönliche Erkennung.
Es werden keine Fotos, Spielerzuordnungen oder Würfe in der gemeinsamen Bibliothek gespeichert.
Siehe [Architektur und Grenzen](docs/WUERFELBIBLIOTHEK.md).

## Oberfläche in 1.1.0

Ein breites Kampagnenregister und ein schmaler Importbereich ordnen den Einstieg. **Neue Kampagne**
und **Neues Abenteuer** öffnen ihre Formulare erst bei Bedarf. Dateiimporte und Beispiele zeigen
zunächst eine Vorschau; erst **Importieren** legt die Kopie an.

**Abenteuer**, **Spieltisch** und **Logbuch** bleiben direkt erreichbar. Bibliothek, Begegnungen,
Helden und Würfelkamera stehen unter **Vorbereitung**. Auf kleinen Bildschirmen öffnet **Bereiche**
die Navigation. Am Spieltisch erhält die aktuelle Szene den meisten Platz; Kampf und Quests stehen
daneben oder darunter. Lesemodus, aufklappbare Werkzeuge und eine ruhigere Logbuchansicht halten
die gerade benötigte Aufgabe im Vordergrund.

Vier Themes verwenden gedämpfte Papier-, Tinten- und Erdtöne, lokal geladene EB Garamond und
Inter sowie feine Trennlinien. Theme-Kennungen und gespeicherte Abenteuer bleiben erhalten.

## Serverbetrieb

Der Standard für V1 ist ein **natives Linux-Release mit Host-Nginx**. Das Archiv enthält die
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
GitHub Actions erstellt die AMD64- und ARM64-Archive aus Tags `vX.Y.Z`; ein manueller Workflow-Lauf
liefert zunächst Testartefakte. Die [Docker-Installation](docs/INSTALLATION-DOCKER.md) bleibt optional.

## Update auf 1.3.0

Nach Veröffentlichung des vollständigen Releases als Dienstbenutzer im bestehenden Ordner:

```sh
cd ~/wuerfelchronist
./wuerfelchronist update
./wuerfelchronist version
./wuerfelchronist status
./wuerfelchronist modelle wuerfel
```

Das Update erhält Daten und Konfiguration, einschließlich eines abweichenden Ports wie 3200.
1.2.0 ergänzt die SQLite-Datenbank beim Start automatisch um die Tabellen für gemeinsame Muster.
Eine Neuinstallation ist nicht nötig. Anschließend gespeicherte Browseransichten schließen und
neu öffnen. Details stehen in der [Updateanleitung](docs/INSTALLATION.md#bereits-installiert-auf-130-aktualisieren).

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

**Historischer Prüfstand 1.1.0 vom 10.12.2026:** **316 Tests** (78 shared, 183 web, 55 server),
Typprüfung aller Pakete und Web-Produktionsbuild einschließlich Offline-Cache erfolgreich.
Zusätzlich bestehen **alle 14 Browser-E2E-Tests** mit Chromium 158, ohne übersprungene Tests
oder Wiederholungen. Die Hauptbereiche und die Würfelkamera bestehen die automatisierten
axe-Prüfungen auf schwere/kritische Verstöße. Acht weitere Prüfungen von Anmeldung, Übersicht,
Spieltisch und allen vier Themes melden keine axe-Verstöße. Die geprüften Ansichten haben bei
360, 390, 768 und 1440 px keinen horizontalen Überlauf.
Die Kamera-E2E verwenden kontrollierte Videobilder; echte Kamera-/Audiohardware benötigt
weiterhin eine Proberunde. Einzelheiten und die Reviewkorrekturen von 1.0.2 stehen im
[Handover](docs/HANDOVER.md#aufbau-und-prüfbefehle).

Der Release-Workflow prüft nach dem Tag-Push zusätzlich die fertigen Archive auf Oracle Linux
8/9/10. Neue Releases bleiben bis zum vollständigen und geprüften Asset-Upload Entwürfe.
1.3.0 benötigt einen erfolgreichen vollständigen CI-Lauf. Die Veröffentlichung verlangt zusätzlich
einen echten Modelltest mit den Originalgewichten. 21 isolierte neue Node-Tests bestanden lokal;
Browser, npm-Pakete und Modellgewichte waren in der Arbeitsumgebung blockiert.
Version 1.3.0 ist hier weder veröffentlicht noch auf dem Nutzer-VPS installiert.

## Aufbau und technische Kennungen

Produktname: **Würfelchronist** in allen Oberflächensprachen. Die technische Schreibweise
lautet `wuerfelchronist` (ASCII), der Paketbereich `@wuerfelchronist`, die Konfigurationsvariablen
beginnen mit `WUERFELCHRONIST_`. Das optionale Docker-Image heißt `wuerfelchronist:1.3.0`, die Datenbank
`~/wuerfelchronist/data/wuerfelchronist.db` (nativ) bzw. `daten/wuerfelchronist.db` (Docker), Austauschdateien enden auf `.wuerfelchronist.json`.
Für frühere Entwicklungsstände vor V1 ist eine Neuinstallation vorgesehen. Bestehende V1-Installationen werden regulär aktualisiert; Daten und Konfiguration bleiben erhalten.

Aufbau: `packages/shared` (Datenmodell, Regeln, Parser), `apps/server` (Fastify, SQLite),
`apps/web` (React, IndexedDB), `data/` (Regeldaten: Optolith 1.5.2, SRD 5.2.1), `e2e/`.
Herkunft und Lizenzhinweise der mitgelieferten Daten stehen bei
[Optolith 1.5.2](data/dsa5/optolith-1.5.2/QUELLE.md) und
[SRD 5.2.1](data/dnd2024/srd-5.2.1/QUELLE.md).
