# Übergabe: Würfelchronist (Stand 12.12.2026)

Diese Übergabe beschreibt den Arbeitsstand **1.4.9 (Release-Kandidat)**.

## Arbeitsstand 1.4.9 – Release und Synchronisation

Der Tag `v1.4.8` zeigt auf `1daa923` mit Version `1.4.7`. Die neue Version übernimmt
den zuvor lokal vorbereiteten Bestiarium-Import. Der Tag bleibt unverändert.
`Linux-Release` prüft bei jedem Push auf `main` zuerst alle vier Paketversionen und
startet dann die vier Prüfjobs. Nur der Tag-Push kann veröffentlichen. Der Job `ready`
gibt nach Erfolg auf `main` den Befehl mit der geprüften Commit-ID aus.
Siehe [Release-Anleitung](INSTALLATION.md#prüfen-und-veröffentlichen).

Die Fußzeile meldet einen erfolgreichen Abgleich erst, wenn auch die Bibliothek
synchronisiert ist. Der Importtest konnte vorher während des ersten Downloads starten.
Die bestehende Wartezeit und die Inhaltsprüfungen bleiben unverändert.

### Lokale Prüfung der Pipeline am 12.12.2026

- actionlint 1.7.12, Shell-Syntax, zehn Versionsfälle und ein Test des erzeugten
  Tag-Befehls mit einem lokalen Git-Remote bestanden. Die Prüfung umfasste auch
  ein zwischenzeitlich geändertes `main`. 17 Veröffentlichungsszenarien liefen mit
  der GitHub CLI gegen einen lokalen API-Testserver.
- Im getrennten Lauf bestanden 14 Browserprüfungen in Chromium sowie 15 UI-Prüfungen
  in Chromium, Firefox und WebKit mit Tablet-Profil. Beim parallelen Betrieb mehrerer
  Tests waren zuvor Browserseiten abgestürzt. Die Testgrenzen blieben unverändert.
- Der Chromium-Test mit den vier echten ONNX-Modellen einschließlich paralleler
  Profile und Offline-Wiederholung bestand. Bei 24 markierten Würfeln aus dem
  Trainingskorpus stimmten 24 Formen und 15 Werte. Das ist eine kleine
  Kompatibilitätsprüfung und keine unabhängige Messung der Erkennungsgenauigkeit.
- Für diesen Commit stehen der Lauf auf GitHub, die nativen Oracle-Linux-Prüfungen
  auf ARM64 und die tatsächliche Veröffentlichung aus.

## DSA5-Bestiarium

Basis ist `main` bei `1daa923` einschließlich der Veröffentlichung über die Release-ID.
Das Schema der SQLite-Datenbank bleibt unverändert. Nach dem Programmupdate ist einmal
`./wuerfelchronist rules update` mit Internetzugang nötig. `--verbose` ergänzt Einzelmeldungen.

Die Wiki-Quellen bleiben im Bibliothekseintrag erhalten. Die Erkennung toleriert
Fußnoten und Doppelpunkte. UK-Verweise und ganzzahlige Zu- oder Abschläge werden
als Vorlage gespeichert. Die Berechnung verwendet ausschließlich den gewählten Werteblock.
Angriffe bei AT/FK (UK) und Sonderfertigkeiten bei „wie UK“ werden übernommen.
Sonderregeln im Fließtext werden nicht automatisch ausgewertet. Mehrdeutige Blöcke mit
wiederholten Kernwerten ohne eindeutige Stufentrennung werden ausgelassen.

Geänderte Werte stehen in `Begegnung.gegner[].werte`. Der gemeinsame Bibliothekseintrag
bleibt schreibgeschützt. Für den Kampf müssen LeP und INI vorliegen. Die gedruckten
Karten und der Vergleich unterscheiden mehrere Varianten derselben Vorlage.
Die Offline-Option aktualisiert weiterhin nur die Paketdaten. Vor dem Taggen die
Workflows für UI, Modelle und ARM64-Build einschließlich Oracle-Linux-Prüfungen ausführen.

Lokal unter Linux x86_64 mit Node.js 22 bestanden der Build, die Typprüfung,
467 Projekttests und der CLI-Regressionstest. Ein zusätzlicher lokaler Playwright-Test zum Import
prüfte Varianten, fehlende Werte, Neuladen, Druck und Kampf in Chromium, Firefox
und WebKit mit Tablet-Profil. Der Importtest nutzte gespeicherte Wiki-Seiten
und einen synthetischen Teilblock. Ein kompletter Live-Abruf steht noch aus.

## Arbeitsstand 1.4.7 – Linux ARM64 und Optolith-Import

Der native Build läuft auf `ubuntu-24.04-arm`. Er prüft das Paket auf Oracle Linux 8, 9
und 10. Das Release enthält ausschließlich `wuerfelchronist-1.4.7-linux-arm64.tar.gz`
und die passende `.sha256`-Datei. Die Dateinamen für bestehende ARM64-Installationen
bleiben gleich. Der Verwaltungsbefehl `./wuerfelchronist update` bleibt unverändert.
Der ARM64-Build für 1.4.7 hat GitHub Actions bestanden.

Der Server liest den mitgelieferten Optolith-Snapshot pro Prozess nur einmal ein.
Beim Erstellen der Bibliothek wird die übersetzte Kampftechnik in einer Kopie ergänzt.
Eigene Regelverzeichnisse werden bei einem erneuten expliziten Import weiter eingelesen.
Heldendaten und Konten sind kein Teil dieses Zwischenspeichers.

Der Test für den Heldenimport kann einzeln ausgeführt werden. Das Limit bleibt bei fünf
Sekunden. Der native Paketbau führt die Tests der drei Pakete nacheinander aus.
Die Ergebnisse der Vorversion ersetzen keinen Release-Lauf für 1.4.7.

## Arbeitsstand 1.4.6 – Navigation, Kontotheme und DSA5

Basis ist `v1.4.4` (`fc0c5a5`). Die Desktopnavigation steht links. Der Zustand von
**Vorbereitung** ist lokal pro Konto gespeichert. Die Heldenansicht enthält ausschließlich
Heldenfunktionen. Die Einstellungen zeigen die geladene Version.

Nur `themeOverride` im Abenteuer weicht vom Kontotheme ab. Die alten Felder `themeId` im
Abenteuer und `allowAdventureTheme` im Kontodatensatz bleiben lesbar, beeinflussen diese
Auswahl aber nicht mehr. Frühere automatische und bewusste Zuweisungen waren nicht
unterscheidbar. Alte Ausnahmen müssen daher einmal neu gewählt werden. SQLite bleibt auf Schema 3.

DSA5 startet mit allen Kategorien. Der gebündelte Optolith-Import liefert 3.451 Einträge
ohne NSCs und Kreaturen. Der Server vergleicht den gespeicherten Importzähler mit den vorhandenen
Regeldaten. Die Eingabe eigener Werteblöcke unterscheidet NSC und Kreatur.

Der CLI-Befehl `rules update` lädt zusätzlich das DSA5-Bestiarium. Die Unterseiten werden über
die Contao-Menüklasse `ulSubMenu` entdeckt und aus `#main` gelesen. Online wird der Wiki-Stand
neu abgefragt. Die beiden lokalen Pakete bleiben auf den im Release ausgelieferten Versionen.
Bis 1.4.7 wurden nur Werteblöcke mit MU, positiven LeP und Initiative übernommen. Eindeutige parallele
Erfahrungsstufen werden getrennt, beschreibende Änderungen mit „statt“ bleiben als Quellenangabe.
Fehlende Angaben sind anhand der Quelle zu prüfen. Ein geänderter URL-Pfad kann zu einem neuen
Eintrag führen. Quellen ohne aktuellen Treffer bleiben für bestehende Verweise erhalten.
Die Regel-Wiki bietet hier HTML, keine zugesicherte API. Bei Layoutänderungen die Tests in
`apps/server/test/regelwiki.test.ts` mit eigenen Beispielen erweitern. Keine Originalseiten einchecken.

Lokal bestanden 456 Pakettests, die TypeScript-Prüfungen einschließlich E2E, der Web-Build
und die CLI-Regressionstests. Alle 14 bestehenden Chromium-Fälle und 15 UI-Fälle in Chromium,
Firefox und WebKit bestanden. Lokal kam ein separater Chromium-153-Build zum Einsatz.
Die Stichprobe aus 29 echten Wiki-Seiten umfasste den Index, alle 17 Hauptkategorien,
vier Unterkategorien und sieben Detailseiten. Daraus entstanden neun Werteblöcke.
Die drei Browser zeigten Gardist und Waldwolf in der Bibliothek und in einer Begegnung.
Der Offline-Test trennte bei WebKit die Verbindung zum lokalen Testserver über den TCP-Proxy,
da Playwrights Offline-Schalter bei WebKit einen internen Fehler auslöste.
Ein synthetischer Test mit 1.200 Einträgen prüfte wiederholte Übernahme und Einzeländerung.
Offen bleiben ein vollständiger Live-Abruf, der reale Modelltest und die nativen Oracle-Linux-Builds.

## Historischer Arbeitsstand 1.4.4 – Logbuch und Kontoabgleich

Im [Release-Lauf für v1.4.3](https://github.com/Galaktron234/Wuerfelchronist/actions/runs/48771780053)
auf `5fb84fb` bestanden die Workflowprüfung, beide nativen Builds, die Modellprüfung,
alle 14 Legacy-Tests und 8 von 12 UI-Tests. Die Veröffentlichung wurde übersprungen.

- Alle drei Browser zeigten den vollständigen Text der gespeicherten Zusammenfassung.
  Der Test verwendet beim Schreiben und erneuten Lesen dieselben Textfelder über Rolle und
  zugänglichen Namen. Der exakte Vergleich der gespeicherten Werte bleibt Teil der Prüfung.
- In Firefox blieb der Kontoabgleich nach dem Offline-Neuladen aus. Ein Online-Ereignis löst
  den Abgleich jetzt auch im Hintergrund aus. Bei ausstehendem Abgleich im Offlinebetrieb
  prüft die App alle fünf Sekunden lokal den Verbindungsstatus, falls das Ereignis ausbleibt.
  Der Test bringt das erste Gerät vor dem Verbindungsabbruch wieder in den Vordergrund.
- Die Bibliothekssuche und die Formulare für neue Kampagnen und Abenteuer verweisen nur
  auf eingeblendete Elemente. Benannte Gruppen in der Navigation und im Statusbereich
  verwenden die passende ARIA-Rolle.

Lokal bestanden 445 Pakettests, die TypeScript-Prüfungen einschließlich E2E und der Web-Build.
Die zwei neuen Tests für den Kontoabgleich reproduzierten den Fehler vor der Änderung.
Die Browserprüfung auf dem neuen Commit ist offen. Vor einem Release alle 26 Browserfälle auf einer isolierten Kopie prüfen.

## Historischer Arbeitsstand 1.4.3 – Offline-Neuladen und Browserprüfungen

Basis ist `v1.4.2` (`167e579`). Im [Release-Lauf](https://github.com/Galaktron234/Wuerfelchronist/actions/runs/48757484028)
bestanden Workflowprüfung, beide nativen Linux-Builds und die echte Würfelerkennung in Chromium.
Der UI-Job meldete 13 von 14 bestandene Legacy-Fälle und 7 von 12 bestandene UI-Fälle.

- Firefox verwendete offline die frühere 401-Antwort der Sitzungsabfrage. Client und Server
  setzen für die Sitzungsabfrage `no-store`, auch beim ersten, unangemeldeten Aufruf.
- Bei WebKit brach der simulierte Offline-Modus die Dokumentnavigation ab. Der Tablet-Test
  trennt jetzt die TCP-Verbindung des ersten Geräts zum Testserver. Er prüft die unterbrochene
  API-Verbindung, ein neues Dokument mit derselben Adresse und die lokal gespeicherte Darstellung.
- Der Layouttest wählt die Combobox über ihren zugänglichen Namen aus. Der Importtest wartet
  auf die Hauptüberschrift des geöffneten Abenteuers. Nach Verlassen der Übersicht wechselt
  ein später fertiggestellter Import die Seite nicht mehr.
- Für die Veröffentlichung zuerst den UI-Workflow auf dem aktualisierten Commit ausführen.
  Der nächste Release-Tag ist `v1.4.3`. Der Modellbestand und SQLite-Schema 3 entsprechen 1.4.2.

Lokal geprüft: 443 Pakettests, TypeScript für die Pakete und die E2E-Dateien, Web-Produktionsbuild
und alle 73 Dateien der generierten Offline-Liste am Testserver. Bei drei Verbindungsabbrüchen
war nur der erste Zugangsweg getrennt. Sitzungsantworten vor und nach Anmeldung trugen
`Cache-Control: no-store`. Nach dem Abmelden wurde das vorherige Cookie zurückgewiesen.
Die 14 Legacy- und 12 UI-Fälle wurden von Playwright erkannt. Der komplette Browserlauf
für diesen Commit steht aus.

## Historischer Arbeitsstand 1.4.2: Modellvertrag und Browserregressionen

Ausgangspunkt ist Remote-main und Tag `v1.4.1` auf
`e8c1684d7723ede115cceebeaf483c688157e402`. Die Änderungen entstehen in einer isolierten
Arbeitskopie. Der Nutzer übernimmt den Patch, Push und neuen Tag selbst; weder Mac-Checkout
noch VPS wurden verändert.

### Befunde aus dem tatsächlichen GitHub-Lauf

[Release-Lauf 48750204154](https://github.com/Galaktron234/Wuerfelchronist/actions/runs/48750204154):
Workflow-Validierung und beide nativen Builds einschließlich Oracle-Linux-Prüfung bestanden.
Der Modelljob scheiterte in `dekodiereYolo` mit „Unbekannter YOLOv8-Ausgabevertrag“.
Die Node-20-Meldung war eine Warnung verwendeter Actions, kein Server-Startfehler.
Der UI-Lauf meldete zusätzlich fünf fehlgeschlagene und neun bestandene Browserfälle;
die anschließend vorgesehene neue UI/UX-Suite wurde wegen des ersten Fehlercodes nicht gestartet.

### Korrekturen

- **Originalmodelle:** Die gepinnten Artefakte sind tatsächlich YOLOX-Detektoren, trotz der
  anderslautenden Modellkarte. `dekodiereYoloX` verarbeitet `[1,8400,11]` beziehungsweise
  `[1,8400,10]` mit Objectness × Klassenwahrscheinlichkeit. Die bereits im Graph enthaltene
  Grid-/Stride-Dekodierung und RGB/BGR-Umrechnung werden nicht wiederholt.
- **W6-Werte:** Das Glyphmodell enthält nur fünf Würfelarten und keine W6-Klasse. Für W6
  wird deshalb das veröffentlichte `dice-value-cls.onnx` derselben Revision ergänzt.
  Das Netz liefert 60 bereits normalisierte Typ-/Wertwahrscheinlichkeiten. RGB-Vorverarbeitung
  des Ganzwürfelnetzes und ImageNet-Vorverarbeitung des Glyphklassifikators sind getrennt;
  beide Ausschnitte erhalten den vorgegebenen Rand von 10 %. Die übrigen Arten behalten
  den Glyph-Weg. Es gibt keine Änderung an den Freigabeschwellen oder der Bildauswahl.
- **Installation und Cache:** Acht statt sechs Dateien. Vorhandene Gewichte und Klassenlisten
  werden gegen Upstream-Hashes geprüft und wiederverwendet; das neue Manifest wird erst
  nach vollständiger Prüfung atomar veröffentlicht. Abgebrochene und parallele Upgrades
  sowie die Erweiterung des bestehenden Browsercaches sind abgesichert.
- **Actions:** Checkout, Node-Setup und pnpm-Setup verwenden v5, Artifact-Upload v6 und
  Artifact-Download v7. Ihre offiziellen Manifeste deklarieren Node 24. Anwendungs-Node 22
  bleibt unverändert. Publishing lädt ausschließlich die Linux-Release-Dateien.
  Fehlgeschlagene Modell- und UI-Prüfungen archivieren Traces, Screenshots und Serverlogs.
  Beide UI-Suiten laufen auch dann, wenn die erste scheitert; jeder Fehler hält den Job rot.
- **UI-Rennen:** Beim Anlegen eines weiteren Eintrags war der bisherige Editor während des
  asynchronen Speicherns und Routewechsels noch bearbeitbar. Die CI-Snapshots zeigen dadurch
  überschriebenen Szenen-/NSC-Namen und zurückgesetzte NSC-Suche. Der gemeinsame Auswahlablauf
  schützt diese Übergänge für Szenen, NSCs, Quests und Begegnungen. Szenenneuanlage und
  automatischer Ausgang sind atomar; zuvor wird der Entwurf der bisherigen letzten Szene
  gespeichert. Eine gerade als Endszene markierte Szene erhält so keinen falschen Ausgang.
- **Browserfälle:** M1 wählt Kategorien über die tatsächlich vorhandene Combobox mit ihrem
  zugänglichen Namen. M3 erhält eine vollständige eigene Importvorlage mit allen acht
  Dokumenttypen und drei eigenen Bibliothekseinträgen; der Exporttest hängt damit nicht
  mehr vom erfolgreichen Abschluss von M2 ab. Exportumfang und Verknüpfungen bleiben geprüft.

### Verifikation und verbleibende Freigabe

Die tatsächlichen Originaldateien der Revision
`35480b868964b3044668d0d8fbb86b5e063ca409` wurden anhand veröffentlichter Hashes geprüft.
Ein lokaler Lauf mit der Produktionsversion von `onnxruntime-web`/WASM und deaktiviertem Netz
verarbeitete exakt die fünf unveränderten CI-Fotos verschiedener Aufnahmegeräte:

| Art | Annotierte Würfel | Richtiger Typ | Richtiger Wert |
| --- | ---: | ---: | ---: |
| W4 | 3 | 3 | 1 |
| W6 | 6 | 6 | 2 |
| W8 | 3 | 3 | 3 |
| W10 | 4 | 4 | 3 |
| W12 | 3 | 3 | 2 |
| W20 | 5 | 5 | 4 |

Alle bestehenden Schwellen wurden erfüllt. Unabhängige parallele Modellsessions,
deterministische Wiederholung sowie Freigeben und erneute Initialisierung aller vier Netze
aus lokalen Bytes bestanden ebenfalls. Diese Bilder stammen aus dem öffentlichen
Trainingskorpus; die Zahlen sind keine unabhängige Genauigkeitsmessung.
Der reale Installer ergänzte bei sechs vorhandenen Originaldateien genau zwei Dateien
(20.639.229 Bytes). Alle acht Artefakte umfassen 203.860.936 Bytes. Ein zweiter Aufruf mit
ausdrücklich gesperrtem Netzwerk bestätigte alle Dateien ohne einen Netzaufruf.

**Abschließender lokaler Prüfstand vom 11.12.2026:** Node 24.24.0, Corepack/pnpm 10.28.0,
Installation mit unverändertem Lockfile. **443/443 Pakettests in 60 Dateien bestanden:**
82 Shared, 71 Server, 290 Web. TypeScript aller drei Pakete sowie die separate strikte
Prüfung sämtlicher E2E-Dateien und des Modell-Harness bestanden. Sieben neue UI-Regressionen
prüfen verzögertes Anlegen/Navigieren, Wiederholung nach Fehlern, Transaktionsrollback,
ungespeicherte Endszene, Kontowechsel und verspäteten Abschluss nach Unmount. Die Reproduktionen
der falschen Szenen-/NSC-Zuordnung und der Endszene waren vor den jeweiligen Korrekturen rot.
Die unabhängige Austauschvorlage ist schemageprüft: 17 Dokumente, acht Dokumenttypen,
drei eigene Bibliothekseinträge; Exportumfang und umgeschriebene Szenenverknüpfungen stimmen.
Playwright erkennt alle 14 bisherigen Browserfälle, zwölf UI/UX-Fälle und den echten Modellfall;
das ist eine erfolgreiche Konfigurationsprüfung, kein ausgeführter Browserlauf.

Der Web-Produktionsbuild einschließlich Service Worker bestand: 73 Dateien im Offline-Cache,
Buildkennung `391b643f449253ab91d5`. Die bestehende Warnung über große JavaScript-Chunks bleibt
sichtbar; Hauptchunk etwa 805 kB beziehungsweise 254 kB gzip. actionlint **1.7.12** prüfte alle
Workflowdateien erfolgreich. Die tatsächliche neue UI-Exitlogik wurde mit beiden Erfolgsfällen
und verschiedenen Fehlercodes geprüft: beide Suiten werden ausgeführt, jeder Fehler macht den
Job rot. `git diff --check` ist sauber.

Der Modelllauf verwendete WASM unter Node, keinen echten Browser. Ein lokaler
Playwright-Browser ist hier nicht verfügbar; daher werden weder der vollständige neue
Browserlauf noch physische Desktop-/Tablet-/Handytests behauptet. Das Browsergate bleibt
Voraussetzung der Veröffentlichung. Offline-Session-Neustart in einer geladenen Seite
belegt keinen vollständigen Browserneustart ohne Netz.

### Veröffentlichung und bestehender VPS

Patch auf 1.4.1 anwenden, main pushen und den neuen Tag **`v1.4.2`** erstellen. Die alten Tags
nicht überschreiben. Erst nach bestandenen Pflichtgates und vollständig veröffentlichten Linux-Assets
als Dienstbenutzer `./wuerfelchronist update` und anschließend einmal
`./wuerfelchronist modelle wuerfel` ausführen. Der zweite Befehl ergänzt die fehlenden
rund 20,6 MB. Danach alle App-Tabs neu öffnen und die Modelle pro Gerät einmal online laden.
Schema 3, Benutzerdaten, Host-Nginx und der vorhandene Port `127.0.0.1:3200` bleiben erhalten.

## Historischer Arbeitsstand 1.4.1: Release-Workflow korrigiert

Ausgangspunkt ist Remote-main und Tag `v1.4.0` auf
`af4c7b1381fa7734a78a41e72c10c2a17b01aa27`. Der Nutzer hat den UI-Patch übernommen;
der Release-Lauf scheitert jedoch bereits beim Parsen des aufgerufenen Modell-Workflows.

**Ursache:** `.github/workflows/dice-model-test.yml` verwendet in `jobs.real-models.env`
den Ausdruck `runner.temp`. Der Runner-Kontext ist an dieser Position nicht verfügbar.
Die frühere allgemeine YAML-Prüfung erkennt diesen GitHub-spezifischen Fehler nicht.
Die [offizielle Kontextliste](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability)
unterscheidet ausdrücklich Job-Umgebung und Ausführungsschritte.

**Korrektur:** Ein erster Ausführungsschritt schreibt den aus `RUNNER_TEMP` abgeleiteten
Datenpfad nach `GITHUB_ENV`. Damit erhalten Modelldownload und Backend denselben Pfad.
Die Kontrollen für Originalgewichte, Browseroberfläche und native Archive bleiben erforderlich.

`workflow-lint.yml` prüft künftig alle Workflowdateien mit actionlint **1.7.12** auf Syntax,
Ausdrücke und zulässige Kontexte. Der Linux-Download ist durch eine feste SHA-256-Prüfsumme
abgesichert. Der Workflow läuft bei Änderungen auf main, Pull Requests, manuell und als
Release-Voraussetzung. Zusätzliche Shell-/Python-Linter werden dabei nicht vorausgesetzt;
die GitHub-Actions-Prüfungen sind vollständig aktiv.

**Gezielte lokale Verifikation am 11.12.2026:**

- Der originale Modell-Workflow wird von actionlint mit Exit 1 und genau dem unzulässigen
  Runner-Kontext abgewiesen; alle vier korrigierten Workflowdateien bestehen mit Exit 0.
- Der tatsächliche Initialisierungsschritt wurde mit normalem temporärem Pfad und mit
  Leerzeichen ausgeführt. Beide nachfolgenden Testprozesse erhalten denselben Modellpfad.
- Der vollständige neue Prüf-Schritt (Download, SHA-256-Prüfung, Entpacken und actionlint)
  wurde zusätzlich unverändert aus der Workflowdatei ausgeführt und bestand.
- Versionsangaben, Paket-JSON und Dokumentationsanker sind konsistent; `git diff --check` ist sauber.
- Anwendungscode, Schema 3 und Modelle sind gegenüber 1.4.0 unverändert. Die unten aufgeführten
  429 Pakettests und der Produktionsbuild gehören zum Lauf vom 10.12.2026; sie wurden für diesen
  reinen Workflow-/Versionsnachtrag nicht als neue Vollprüfung wiederholt.

**Veröffentlichung:** Den Korrekturpatch auf 1.4.0 anwenden, main pushen und anschließend den
neuen Tag **`v1.4.1`** erstellen. `v1.4.0` nicht überschreiben: Ein Re-run des alten Tag-Laufs
verwendet weiterhin dessen fehlerhafte Dateien. Erst nach erfolgreicher Release-Pipeline und
vollständigen Linux-Assets auf dem VPS `./wuerfelchronist update` ausführen. Kein weiterer
Modelldownload und keine zusätzliche Migration von Schema 3 nötig. Der Nutzer pusht selbst;
durch diese Arbeitsumgebung wurden kein Tag, Release oder VPS verändert.

## UI/UX-Stand 1.4.0

Ausgangspunkt ist Remote-main **`e16f96207b74db56dad9d9d985ced25516a32544`** (1.3.0).
Dieser Stand enthält die globale Würfelbibliothek und die dieCamera-Integration bereits.
Der neue Patch enthält ausschließlich die darauf aufbauende UI/UX-Überarbeitung. Nicht mit den
früheren Gesamtpatches kombinieren. Die Änderungen entstehen in einer isolierten Arbeitskopie;
Mac-Checkout und Nutzer-VPS wurden nicht verändert. Der Nutzer pusht und veröffentlicht selbst.

### Vereinbarter Umfang

Interviewantworten: `1 A`, `2 B`, `3 B,D,E,F`, `4 C,B`, `5 A,B`, `6 B`, `7 C`, `8 B`.
Würfelchronist bleibt ein Werkzeug für die Spielleitung. Einstieg ist die Kampagnenübersicht;
konkrete Direktlinks und Refresh erhalten dagegen die Seite. Priorität haben Kamera, Chronik,
Bibliothek und Vorbereitung auf Desktop/Laptop und Tablet. Die Arbeitsfläche orientiert sich an
Roll20, die Inhaltsübersichten an D&D Beyond. Zwei mittelalterliche Darstellungen, persönliche
Kontopräferenz und ausdrücklich aktivierbare Abenteuerdarstellung. Abenteuer, Datensatz,
Unterreiter und unfertige Texte bleiben erhalten; Filter und offene Zusatzbereiche starten neu.
Der vor der Umsetzung geschriebene [UI/UX-Plan](UI-UX-PLAN.md) hält Entscheidungen und Abnahme fest.

### Implementierung

- **Navigation:** `lib/navigation.ts` bildet validierte Hash-Adressen ab. `App.tsx` verwendet
  eine gemeinsame Route für Inhalt, Kontext und History. Bestehende Kontotrennung bleibt erhalten.
  Normale Startadresse öffnet die Übersicht; direkte Adressen und Refresh erhalten das Ziel.
  Unterreiter/Datensätze liegen in der URL und werden zusätzlich pro Konto/Abenteuer/Bereich
  gemerkt. Aktuelle Links erzeugen keine doppelten History-Einträge. Abgebrochene History-Navigation
  stellt die Position wieder her, ohne den vorherigen Eintrag zu überschreiben.
- **Ansichten:** `lib/view-state.tsx` bindet Vorbereitung, Helden, Bibliothek, Logbuch und
  Begegnungen an die Route. Ladezustände sind von fehlenden Dokumenten getrennt. Explizit
  ausgewählte fehlende oder fremde Datensätze werden niemals durch einen anderen Editor ersetzt.
  Suchergebnisse werden bei einer neuen Anfrage geleert; verspätete Ergebnisse werden verworfen.
- **Darstellung:** `appearance-state.ts` und `appearance.ts` verbinden lokale Startkopie,
  Offline-Warteschlange und autorisierten Kontoabgleich. `public/theme-init.js` setzt bekannte
  Farben vor React und Styles. Tabs behalten ihre eigene effektive Abenteuerdarstellung.
  Persönliche Auswahl und tatsächlich wirksame Darstellung sind sichtbar getrennt.
  Nur Pergament (`aventurien`) und Abendlicht (`duester`) sind auswählbar. Alte IDs werden beim
  Lesen zugeordnet; Abenteuerinhalte bleiben erhalten.
- **Server:** authentifiziertes `GET`/`PUT /api/preferences/appearance`, strikt validierte Daten
  und Revisionsvergleich. SQLite-Schema **3** ergänzt `appearance_preferences`. Sicherungen und
  Wiederherstellung sind angepasst. Ein Downgrade benötigt das Vorabbackup; ältere Server
  akzeptieren Schema 3 nicht. Native Verwaltung, Host-Nginx und Bindung bleiben unverändert.
- **Neue Texte:** `lib/drafts.ts` sichert Werte unmittelbar pro Konto und Kontext. Eine lokale
  gemeinsame Fassung und eine eigene Tabsicherung verhindern stillen Verlust bei parallelen
  Bearbeitungen. Ein Konflikt zeigt beide Fassungen zur Auswahl. Erfolgreiches Speichern löscht
  nur die tatsächlich gespeicherte Fassung; neue Eingaben während eines Auftrags bleiben erhalten.
  Fehler und doppelte Formularübermittlung werden abgefangen. Spontane Szene/NSC/Quest werden
  einschließlich Verknüpfungen und Protokoll transaktional angelegt.
- **Bestehende Editoren:** `autosave-journal.ts` sichert den Zustand vor der Verzögerung in
  SessionStorage. Nach Kontowahl wird das Journal vor normalem Sync wiederhergestellt.
  Transaktionale Empfangsmarken verhindern doppelte Anwendung nach Refresh oder in kopierten Tabs.
  Überschneidungen, gelöschte Dokumente und ungültige Sicherungen führen zur bewussten
  Wiederherstellung mit Vergleich/Export/Verwerfen. Die Tabsicherung ist kein dauerhafter Ersatz
  für gespeicherte Dokumente und kann bei blockiertem Speicher ebenfalls fehlschlagen.
- **Arbeitsfläche:** `WorkspaceShell.tsx`, zentrale Styles und Kamera-Styles bilden Kopfleiste,
  breite Arbeitsfläche, direkt erreichbare Aufgaben, Tabletmenü und Statusfußzeile. Laufende
  Aufnahme und Kamera bleiben außerhalb des Menüs bedienbar. Der doppelte Kamera-Unterbereich
  bei Helden entfällt zugunsten des Hauptbereichs. Kamera und Aufnahme überleben normale Navigation.

### Prüfung und Freigabe

**Finaler lokaler Prüfstand vom 10.12.2026:** Node 24.24.0, Corepack/pnpm 10.28.0,
frische Installation mit unverändertem Lockfile. **429/429 Tests** in 58 Testdateien bestanden:
82 Shared, 68 Server und 279 Web. TypeScript aller drei Pakete bestanden. Der native
Verwaltungs-Regressionstest bestand, einschließlich Updatefehler, Prüfsummenfehler und Rollback.
Der Web-Produktionsbuild einschließlich Service Worker bestand: 73 Dateien im Offline-Cache,
Buildkennung `c79ba1dee5fd1867572e`. Die vorhandene Warnung über große JavaScript-Chunks bleibt
sichtbar; es wurde keine Warnschwelle angehoben. Der Hauptchunk umfasst etwa 804 kB beziehungsweise
253 kB gzip. Große optionale Modell-/WASM-Dateien gehören weiterhin nicht zum ersten Offline-Cache.

Die 13 Entwurftests, acht Ansichtsprüfungen, zehn App-Navigationstests und sechs Shelltests
prüfen die veränderten Abläufe. Weitere Tests decken Konto-/Tabtrennung, veraltete Antworten,
Offline-Präferenzen, Speicherfehler, Reload vor Autosave und abgebrochene History-Navigation ab.
Zwei echte konkurrierende IndexedDB-Verbindungen reproduzieren das Löschen eines Spielabends
während eines Logbucheintrags: Der Schreibvorgang schlägt jetzt fehl und erhält den Text,
statt einen erfolgreichen No-op zu melden. Auch ein späterer erfolgreicher Versuch ist geprüft.
Die Headerhöhe wird dynamisch gemessen; Tests prüfen Größenwechsel und Observer-Cleanup, damit
Kamera-/Aufnahmestatus keine feststehenden Inhaltslisten verdecken.

Alle 26 Browserfälle (14 bestehende plus zwölf neue) sind von Playwright erkannt; eine separate
strikte TypeScript-Prüfung der E2E-Dateien bestand. Das ist eine Syntax-/Konfigurationsprüfung,
kein erfolgreicher Browserlauf. Workflow-YAML ist syntaktisch gelesen, Versionsangaben sind
konsistent und `git diff --check` ist sauber.

**Browsergrenze:** Der Download der Playwright-Browser wurde mit HTTP 403 durch die
Umgebungsrichtlinie abgewiesen. Der Cloud-Browser konnte den lokalen Testserver nicht erreichen.
Kein echter Browserlauf und keine visuelle Desktop-/Tablet-Abnahme werden für 1.4.0 behauptet.
Die zwölf neuen Browserfälle (vier Szenarien in Chromium, Firefox und Tablet-WebKit) sowie die
bestehenden Funktionsabläufe sind über `.github/workflows/ui-test.yml` eingerichtet. Der Workflow
baut die Produktions-App, nutzt zwei getrennte leere Testdatenbanken und archiviert die Ergebnisse.
Release-Publishing wartet jetzt zusätzlich auf diesen Workflow. Der bestehende Pflichtlauf mit
echten dieCamera-Gewichten bleibt erhalten. Kamera-/Audiohardware muss weiterhin vor Ort geprüft werden.

Kein Tag, kein GitHub-Release und kein VPS-Update wurden durch diese Arbeitsumgebung ausgelöst.
Für das bestehende native Setup bleibt `127.0.0.1:3200` bestehen; Hash-Routen brauchen keine neuen
Nginx-Regeln. Bereits installierte Modelle müssen für das UI-Update nicht erneut geladen werden.

## Historischer Arbeitsstand 1.3.0

Ausgangspunkt ist der globale Bibliotheksstand 1.2.0 (lokaler Baum `dd7402737894487d583e3d3269e033ed29d3727c`),
aufgebaut auf dem exakten Remote-Stand 1.1.0 `f18ecc74`. 1.2.0 war bei der Prüfung noch nicht
auf Remote-main übernommen. Der Gesamtpatch enthält deshalb beide Stufen; alternativ den
Einzelpatch auf bereits angewendetes 1.2.0 anwenden. Kein Push oder VPS-Zugriff durch die Arbeitsumgebung.

Die vortrainierte dieCamera-Erkennung nutzt die drei Originalmodelle aus der fixierten Revision
`35480b8` mit dem dokumentierten dreistufigen Vertrag. Keine eigenen Trainingsdaten erforderlich.
Der Upstream-Anwendungscode war nicht erreichbar; die Adapterlogik ist nach dem Modellvertrag
implementiert, nicht aus diesem Code übernommen. `modelle wuerfel` installiert Gewichte und Klassenlisten
geprüft, `modelle` installiert beide Modellgruppen. Browser verwenden einen lokalen WASM-Worker
und einen gemeinsamen, integritätsgeprüften Modellcache. Keine Übertragung von Bildern oder
Spieler-/Kontodaten an die Inferenz. Kalibrierung, manuelle Bestätigung und bisherige Muster bleiben erhalten.

21 isolierte neue Node-Tests bestanden einschließlich Mehrfach-Downloads, Korruptionsfällen,
Worker-Isolation, Abbruch, legaler Werte und Koordinaten. Vollständiges pnpm, echte Gewichte und
Browserlauf waren durch DNS/Browser-Richtlinie blockiert; weitere Vitest-Kameratests und ein echter
Modell-Workflow (Chromium, optional Firefox/WebKit) sind hinzugefügt, aber hier noch nicht ausgeführt.
Der Release-Workflow veröffentlicht nur, wenn der echte Modelltest bestanden ist. Prüfe zusätzlich
Lizenzpflichten und reale Hardware. Siehe [WUERFELMODELLE.md](WUERFELMODELLE.md).

## Historischer Arbeitsstand 1.2.0

Ausgangspunkt für 1.2.0 ist der veröffentlichte Repository-Baum `f18ecc74f85685ddec55ce2241b05bd6a39a0324`
(1.1.0; Baum `04765c15825fb77d251932ad2d07398b79075531`). Die neue Funktion ist die globale,
versionierte und moderierte Würfelbibliothek. Die native Anwendung, persönliche Würfelsätze und
bestehende Spielstände bleiben erhalten. Die gemeinsame Bibliothek beginnt ohne Trainingsdaten.
Details, Freigabeablauf und künftiger ML-Plan: [WUERFELBIBLIOTHEK.md](WUERFELBIBLIOTHEK.md).

- `packages/shared/src/model/wuerfelmuster.ts`: gemeinsamer Merkmalsvertrag, Normalisierung und Vorschläge.
- `apps/server/src/wuerfelmuster.ts` und `db/database.ts`: Schema 2, Freigaben, Deduplizierung, Limits, Revision.
- `apps/web/src/lib/wuerfel/global-stand.ts` und `global.ts`: validierte Snapshots, Cache, Kontowechsel.
- `lesen.ts` und `laufzeit.ts`: maskierte Merkmale, persönliche Erkennung zuerst, globale Vorschläge danach.
- `GlobaleWuerfelmuster.tsx`: Einreichen mit Vorschau, gemeinsame Statusanzeige, administrative Freigabe.

Die neuen Regressionstests liegen in Shared, Server und Web. 14 gezielte, unabhängig von pnpm
ausgeführte Node-Prüfungen mit tatsächlicher SQLite-Datenbank (node:sqlite-Testadapter),
Merkmalsextraktion und Cache-Logik bestanden. Die strikte TypeScript-Prüfung der reinen
Merkmals-, Erkennungs- und Cache-Module bestand. Der vollständige pnpm-Testlauf, paketweite
Typprüfung, Produktionsbuild und Browser-E2E sind für 1.2.0 noch offen: Die npm-Registry war
in dieser Arbeitsumgebung nicht erreichbar. Der frühere 1.1.0-Prüfstand unten ist historisch.
Kein neuronales Modell, keine unbekannten Modelldateien und keine weiteren Serverdienste
wurden hinzugefügt.

### Ausgangsstand 1.1.0

Ausgangspunkt der neuen Oberfläche ist der abgeschlossene Reviewstand **1.0.2**, Commit
`3882ae4` (`Prepare 1.0.2 with verified draft releases and current operations docs`) auf `origin/main`. Der aktuelle
Arbeitsbranch ist `design/editorial-1.1.0`; Zielbranch bleibt `main`. Version 1.1.0 ordnet Navigation,
Kampagnenübersicht, Spieltisch und Logbuch neu und vereinheitlicht die visuelle Gestaltung.

Die vorherigen Korrekturen basieren auf `818f1705d3a3a6de5bb4bbfba46910d1543cc555`
(`Scope navigation and rule data to the selected adventure (1.0.1)`). Version 1.0.2 behebt die
zwölf Befunde des Reviews und die dabei gefundenen unmittelbaren Folgefehler; diese bleiben enthalten.
Der Nutzer übernimmt den Push und die Veröffentlichung selbst. Die Änderungen werden als
Git-Patch geliefert; aus dieser Prüfumgebung wurde sein Mac oder VPS nicht verändert.
Ein veröffentlichtes oder auf dem VPS installiertes Release 1.1.0 wird hier nicht behauptet.

Zuletzt vom Nutzer gemeldeter Betriebsstand: native Installation unter dem Linux-Benutzer
`wuerfelchronist`, Host-Nginx sowie funktionierendes HTTPS und Login. Die gemeldete Backend-Adresse
ist **127.0.0.1:3200**, die Konfiguration liegt unter `~/wuerfelchronist/configuration/environment`.
Dieser Betriebsstand wurde hier nicht erneut auf dem VPS geprüft. Der Updatebefehl ist
`./wuerfelchronist update`. Die tatsächlich installierte Version vor einem Eingriff mit
`./wuerfelchronist version` prüfen. Das Update auf 1.2.0 migriert SQLite von Schema 1 auf 2. Es erhält Daten, Modelle, Konfiguration
sowie den bestehenden Kontospeicher im Browser. Das aktuelle 1.4.0 ergänzt anschließend Schema 3
für Kontopräferenzen. Vor dem Update die vorhandene Serversicherung behalten.

### Oberfläche in 1.1.0

- **Gestaltung:** gedämpftes Pergament, Tinte, Siegelrot und Olive; lokale EB Garamond für
  Überschriften/Vorlesetext und Inter für Bedienung. 8-px-Grundraster, feine Linien, klar gewichtete
  Bereiche und zurückhaltende Funktionszeichen. Das Konzept steht in [DESIGN.md](DESIGN.md).
- **Navigation:** Hauptaufgaben direkt, Bibliothek/Begegnungen/Helden/Würfelkamera unter
  **Vorbereitung**. Mobil öffnet **Bereiche** die Navigation. Bereichswechsel schließt das mobile
  Menü und setzt den Fokus in den Arbeitsbereich; Escape schließt das Menü.
- **Übersicht:** breites Kampagnenregister und schmaler Importbereich, auf kleineren Bildschirmen
  untereinander. Anlageformulare öffnen erst über **Neue Kampagne** beziehungsweise **Neues Abenteuer**.
  Fokusführung, Abbrechen/Escape und Erhalt des Entwurfs; parallele Anlage wird verhindert.
  Datei und Beispiele zeigen eine Vorschau und benötigen anschließend **Importieren**. Fehler
  behalten Datei und Ziel für einen erneuten Versuch. Kampagnenlöschung steht unter **Kampagne verwalten**.
- **Spieltisch:** aktuelle Szene als Schwerpunkt, Kampf und Quests daneben oder darunter.
  Lesemodus bleibt erreichbar. Spontane Szene/NSC, neue Quest, Kämpferanlage sowie Zustände und
  Stammdaten sind aufklappbar. Bestehende Regeln, atomare Treffer und Kameraübernahme bleiben erhalten.
- **Logbuch:** Zusammenfassung und offene Fäden im Vordergrund; Zeitleiste und Aufnahmefunktionen
  stehen in Details. Während einer laufenden Sitzung bleibt die Zeitleiste geöffnet.
- **Weitere Bereiche:** Bibliothek mit schmaler Ergebnisliste und breiter Detailansicht;
  Theme-Auswahl als auswählbare Zeilen. Die vier vorhandenen Theme-IDs bleiben stabil;
  Browser-Themefarben folgen der Gestaltung. Keine Änderung der Daten- oder Betriebsstruktur.
- **Tests:** `apps/web/test/uebersicht.test.tsx` und `apps/web/test/shell-navigation.test.tsx` prüfen veränderte
  Interaktionen. `e2e/abenteuer-kontext.ts` stellt `bereichOeffnen(page, name)` für mobile Navigation
  und den aufklappbaren Vorbereitungsbereich bereit; bestehende Inhaltsprüfungen bleiben bestehen.

### Korrekturen in 1.0.2

- **Konten und Abmelden:** sichtbarer Abmeldeknopf in der Navigation, eindeutige Fehleranzeige
  bei HTTP-Fehlern und wieder aktivierter Sync. Offline-Abmeldung bleibt möglich; ein dauerhafter,
  kontogebundener Marker verhindert automatische Wiederanmeldung bis zur bewussten Anmeldung.
  Ein offener Serverwiderruf wird mit der ursprünglichen Konto-ID wiederholt. Ein zwischenzeitlich
  in einem anderen Tab angemeldetes Konto wird dabei nicht abgemeldet. Navigation und Editor
  sind während des Abmeldens gesperrt; offene Änderungen und Audio werden vorher gespeichert.
- **Anmeldesicherheit:** Loginversuche werden vor Argon2 atomar reserviert. Sitzungserstellung
  und eigener Passwortwechsel prüfen den verifizierten Hash nochmals in der Schreibtransaktion,
  sodass ein zwischenzeitlicher Adminreset nicht umgangen wird. Unbekannte Namen verwenden einen
  festen Dummy-Hash mit denselben Parametern statt eines weiteren Hash-Aufrufs pro Request.
- **Autosave:** kontogebundene Warteschlange überlebt das Schließen einer Ansicht. Fehlgeschlagene
  Änderungen werden vor späteren Änderungen erneut eingereiht. Globale Warnung und erneuter
  Speicherversuch; Navigation und Logout warten auf offene Schreibvorgänge. Bei vollem
  Gerätespeicher bleiben noch nicht gespeicherte Entwürfe im geöffneten Tab, nicht dauerhaft
  über einen Browserabsturz hinweg. Der Browser warnt vor dem Schließen mit offenen Änderungen.
- **Bibliothek:** D&D-Kreaturen und DSA-Kreaturen/NSCs werden beim Speichern strukturell geprüft
  und mit Schema-Standardwerten persistiert. Zusätzliche Datenfelder bleiben erhalten. Ungültige
  Imports rollen gemeinsam mit ihren Dokumentänderungen zurück. Ältere ungültige Einträge zeigen
  Originaldaten und eine Warnung. Eigene HTTP-Uploads dürfen nicht als offizielle Regeldaten
  markiert werden. Einzelne dauerhaft abgelehnte Uploads blockieren andere Bibliothekseinträge
  nicht; sie bleiben lokal und werden mit Namen angezeigt.
- **Dokumentabgleich:** Eltern und Vorfahren werden gegen den ganzen Batch geprüft, einschließlich
  neuer Eltern und Zyklen. Fremde, fehlende oder gelöschte Eltern erzeugen lösbare Konflikte.
  Auch die Löschung eines Elternteils mit zwischenzeitlich neuem Serverkind wird abgefangen.
  Lokale Inhalte bleiben erhalten; Wiederzuordnung, Export und Zurücknehmen der Löschung sind
  möglich. Uploads sind auf 5.000 Änderungen und 20 MiB tatsächliche UTF-8-Requestgröße begrenzt.
  Eltern werden vor neuen Kindern, Kinder vor gelöschten Eltern übertragen. Ein übergroßes
  Dokument oder ein ungelöster Konflikt blockiert die übrigen Dokumente nicht.
- **Aufnahme:** verspätete Freigaben oder Fehler eines abgebrochenen Mikrofonstarts können eine
  neue Aufnahme derselben Sitzung nicht mehr entfernen; Tracks werden korrekt geschlossen.
- **Kampf:** Treffer lesen die aktuellen Ressourcen, Rüstung und Zustände in der Transaktion.
  Lebenspunkte, persistente Heldenressourcen und Ereignis werden gemeinsam gespeichert.
  Speicherfehler behalten Schadenseingabe und Würfel für einen erneuten Versuch.
- **Sprecher:** explizite Anzahl wird bis zur Zahl vorhandener Sprachstücke eingehalten, auch bei
  ähnlichen oder identischen Vektoren. Der feste Modus verwendet begrenzte Iterationen ohne
  quadratische Distanzmatrix; automatische Erkennung und manuelle Zuordnung bleiben erhalten.
- **Offline-App:** optionale WASM-Dateien werden auch unter gehashten `assets/`-Namen vom
  Erstcache ausgenommen. Die benötigte Laufzeit wird bei Nutzung geladen und bleibt danach
  offline verfügbar. Vor Offline-Transkription Modelle und Laufzeit online laden.
- **Release:** neue Releases bleiben Entwürfe, bis alle vorgesehenen Pakete und Prüfsummen
  vollständig hochgeladen sind. Erst anschließend werden sie veröffentlicht und als neuestes
  Release markiert. Ein manueller Workflow-Lauf erzeugt Actions-Artefakte, der Tag-Push ein Release.

Seit 1.0.1 stehen ohne gültiges Abenteuer nur Kampagnenübersicht und allgemeine Einstellungen zur
Verfügung. Bibliothek, Helden, Importwege und Kamera-Heldenzuordnung folgen dem Regelsystem des
Abenteuers. Die Bibliothek ist innerhalb des Systems für die Spielleiter des Servers gemeinsam;
persönliche Kampagnen, Abenteuer und Sitzungen sind kontogetrennt. Audio bleibt lokal.

## Nutzer und Regeln

- Deutsch, kurz und in ganzen Sätzen antworten. Aktueller Auftrag: funktionale, ruhige Oberfläche
  mit klarer Hierarchie und mittelalterlicher Anmutung; aktuelle Referenzen D&D Beyond und Roll20.
  Zwei Darstellungen, große Arbeitsfläche, Desktop und Tablet, ausschließlich Spielleitungswerkzeug.
  Keine Neonfarben, Glüheffekte, Emoji-Navigation oder gleichgewichtige Dreier-Kartenraster.
  Die Reviewkorrekturen erhalten und Bedienungsanleitung, Tests sowie Releaseangaben angleichen.
- Das Tool schlägt vor und schreibt nichts vor. Alles muss während des Spiels leicht änderbar sein.
- Keine KI-Funktionen, die Texte erzeugen oder zusammenfassen. Lokale Erkennung wie Transkription
  oder Würfelkamera ist erlaubt.
- Jede Commit-Nachricht endet mit einer Co-Authored-By-Zeile für das Modell, das committet.
- **Push:** Der Nutzer pusht selbst. Lokal committen und einen anwendbaren Git-Patch bereitstellen.
  Keine Veröffentlichung, kein Tag-Push und kein Eingriff in seinen VPS durch diese Prüfumgebung.
- Repository: https://github.com/Galaktron234/Wuerfelchronist.git, Zielbranch `main`.
  Git-Zugriff zum Lesen funktionierte bei dieser Prüfung; ältere gegenteilige Übergaben sind überholt.

## Aufbau und Prüfbefehle

- `packages/shared`: Zod-Schemas, Regeln, Parser und gemeinsame Sync-Grenzen.
- `apps/server`: Fastify 5, better-sqlite3, läuft mit tsx und liefert `apps/web/dist` aus.
- `apps/web`: React 19, Vite 7 und Dexie; Datenbanken sind nach Konto getrennt.
- `e2e`: bestehende Playwright-Reihe mit Chromium; neue UI-Reihe mit Chromium, Firefox und
  Tablet-WebKit. Ergebnisse unter `e2e/out`, `test-results` und `playwright-report/ui-ux`.
- Native Releases: `deployment/native/`, `.github/workflows/release.yml`, systemd und Host-Nginx.
  Docker/Caddy bleibt optional; der Produktname ist in jeder Sprache **Würfelchronist**.
- Entwicklung: Node.js ab 22 und **pnpm 10.28.0**. Die gebündelte native Node-Version steht in
  `deployment/native/NODE_VERSION`. Keine unbeabsichtigte Umstellung auf globales pnpm 11.

```sh
pnpm install --frozen-lockfile
pnpm -r --workspace-concurrency=1 test
pnpm -r typecheck
pnpm --filter @wuerfelchronist/web build
bash deployment/native/test-management.sh
```

**Historischer Prüfstand 1.1.0 vom 10.12.2026:** **316 Tests** (shared 78, web 183, server 55),
Typprüfung aller Pakete und Web-Produktionsbuild einschließlich Offline-Cache erfolgreich.
Alle **14 echten Browser-E2E-Tests** bestehen mit frischer SQLite-Datenbank und Chromium 158;
kein Test wurde übersprungen oder wiederholt. Der vollständige Lauf dauerte rund 146 Sekunden.
Der Browser wurde in der Prüfumgebung über einen expliziten `executablePath` mit aktiver Sandbox
gestartet; daraus entsteht keine zusätzliche Browserabhängigkeit im Repository. Die reguläre
Playwright-Konfiguration verwendete in 1.1.0 den Browserkanal Chrome; aktuell wird
der von Playwright verwaltete Chromium-Browser verwendet.

Die Hauptbereiche und beide Kameraabläufe bestehen die axe-Prüfung auf schwere/kritische
Verstöße. Acht weitere axe-Prüfungen von Anmeldung, Übersicht, hellem/dunklem Spieltisch und
Einstellungen in allen vier Themes melden keine Verstöße. Browseraufnahmen bei 360, 390,
768 und 1440 px zeigen keinen horizontalen Überlauf. Tests decken Formularfokus, Escape,
Entwurfserhalt, Importwiederholung, Systemwechsel sowie den Konfliktportal-Fokus ab.
Der Voll-Lauf ergab für die lokale Prüfumgebung: Suche Median 8 ms, Maximum 35 ms,
sichtbarer Spieltisch 75 ms und Navigation nach Neuladen 121 ms; das sind keine VPS-Garantien.

Die Kameratests verwenden kontrollierte Videobilder. Für den Liegenbleiben-Fall führt die
synthetische Rollbahn außerhalb des ruhenden Würfels entlang; die alte Bahn hatte ihn selbst
überzeichnet und damit abhängig vom Kameratakt als bewegt markiert. Die Auslassen-, Berührungs-
und Hand-Assertions sind erhalten. Alle versionierten Dateien unter `e2e/out` wurden nach der
Prüfung wiederhergestellt, sodass der Patch keine neuen Testkonten oder Exportdaten enthält.

Parallel laufende Kameratests und volle Testpakete können in begrenzten Umgebungen die
5-s-Importtests überlasten. Der vollständige Paketlauf wurde deshalb mit
`pnpm -r --workspace-concurrency=1 test` geprüft; die fachlichen Assertions und Timeouts wurden
nicht gelockert. Die bekannten Buildhinweise zu Chunkgröße und Zod-Kommentaren bleiben bestehen.

**Historischer Prüfstand 1.0.2:** Am 10.12.2026 erfolgreich: **305 Tests** (shared 78, web 172,
server 55), Typprüfung aller drei Pakete, Web-Produktionsbuild einschließlich Offline-Cache und
nativer Verwaltungs-Regressionstest. Das sind 64 zusätzliche Tests gegenüber dem Ausgangsstand.
Der damalige Web-Build meldete Hinweise zur Chunkgröße und zu Kommentaren in einer Zod-Abhängigkeit
und endete erfolgreich. Die Release-Veröffentlichung wurde mit simulierten GitHub-Antworten geprüft.
Diese Ergebnisse beschreiben den Ausgangsstand und ersetzen keine Prüfung von 1.1.0.

Für 1.0.2 war damals kein vollständiger Browser-E2E-Lauf möglich. Diese frühere Einschränkung gilt
nicht als Aussage über die heutige Prüfumgebung. React-Interaktionstests laufen mit jsdom.
Die Release-Builds für 1.1.0 mit echten Archiven auf Oracle Linux 8/9/10 erfolgen in der CI nach
dem Tag-Push. Auf dem Nutzer-VPS wurde 1.1.0 nicht installiert; Kamera-/Audioqualität mit echter
Hardware bleibt in einer Proberunde zu prüfen.

Für E2E eine frische Datenbank verwenden, weil die Reihe die Ersteinrichtung testet:

```sh
WUERFELCHRONIST_WEB_ROOT="$PWD/apps/web/dist" WUERFELCHRONIST_DATA_DIR="$(mktemp -d)" PORT=3000 pnpm --filter @wuerfelchronist/server start
# Zweites Terminal nach erfolgreichem Serverstart:
pnpm exec playwright test -c e2e/playwright.config.ts
```

## Betrieb und Veröffentlichung

- Aktuelle Anleitung: [INSTALLATION.md](INSTALLATION.md); optionale Containerinstallation:
  [INSTALLATION-DOCKER.md](INSTALLATION-DOCKER.md). Bedienung: [ANLEITUNG.md](ANLEITUNG.md),
  Oberflächenkonzept: [DESIGN.md](DESIGN.md).
- Das Linux-Archiv enthält Laufzeit, Produktionsabhängigkeiten, Web-Build und Regeldaten.
  Auf dem VPS werden kein Docker, Node.js, pnpm oder Compiler benötigt. Einmalig Benutzer und
  `loginctl enable-linger` einrichten; der laufende Dienst braucht keine Root-Rechte.
- `install.sh` registriert den systemd-Benutzerdienst unter `~/wuerfelchronist`. Daten und
  Konfiguration liegen außerhalb der Versionsordner; `current` zeigt auf das aktive Release.
  Bei bestehenden Installationen ausschließlich `update` verwenden.
- Standardport einer Neuinstallation: 3000, vorhandener Nutzer-VPS: 3200. Nur Loopback-Bindung.
  `start`, `restart` und `status` prüfen Dienst und Health-Endpunkt und geben die tatsächliche
  Nginx-`proxy_pass`-Adresse aus. Ein Portkonflikt führt zum Fehler, nicht zu einem zufälligen Port.
- `update` prüft Archiv und Prüfsumme vor Dienststop, sichert die DB und testet den Neustart.
  Bei Startfehler wird die vorherige Version ausgewählt; der Dienst bleibt gestoppt. Eine nötige
  Datenbankwiederherstellung wird ausdrücklich mit `restore` durchgeführt.
- Erstes Administratorkonto mit `konto` anlegen, bevor Host-Nginx die App veröffentlicht. Das
  Web-Setup ist nativ deaktiviert. HTTPS, Zertifikate, DNS, SELinux und Firewalls verwaltet der Host.
- Sicherungen enthalten serverseitige Konten, Dokumente und Bibliothek. Browserexporte enthalten
  lokale Dokumente und eigene Bibliothekseinträge. Kontopräferenzen und globale Würfelmuster
  gehören zur Serversicherung. Offene Formularentwürfe/Tabsicherungen, Audio, Kamerakalibrierung, persönliche Trainingsmuster und
  lokale Wurfwarteschlange gehören zu keinem dieser Backups. Gespeicherte Wurftexte und Transkripte
  gehören zu den Dokumenten. Aufbewahrung: 14 Sicherungstage.
- Release: Paketversionen, Docker-Image/Label und aktuelle Dokumentationsbeispiele gemeinsam
  pflegen. Der Nutzer pusht `main` und verwendet nach erfolgreicher Prüfung den Tag-Befehl aus `ready`. Nach erfolgreicher CI müssen
  ARM64-Archiv und zugehörige `.sha256`-Datei vorliegen. Workflow-Validierung, UI-Workflow und echter
  Würfelmodelltest sind Pflichtgates. Erst nach veröffentlichtem vollständigem Release auf dem VPS updaten.

## Würfelkamera: Schritte 1 bis 4 implementiert

Der ursprüngliche Plan steht im Doc https://claude.ai/artifact/R2Ui43BCJt2DLGe14arF4T.
Die Bedienung ist in `docs/ANLEITUNG.md` beschrieben.

Vorgaben des Nutzers:

- Eine gemeinsame Schale, eigene Würfelfarbe je Spieler; unsichere Farben ausdrücklich prüfen.
- DSA: Ein bis drei neue W20 füllen freie Felder von links nach rechts.
- Jeder Wert braucht eine Bestätigung des SL und bleibt anschließend editierbar.
- Externe Webcam oder Handy als Webcam, Verarbeitung ausschließlich lokal.
- Kein echtes Kameramaterial verfügbar; Bildtests sind synthetisch.

### Laufzeit und Erkennung

- `apps/web/src/lib/wuerfel/laufzeit.ts` besitzt Stream, Video, Erkennung und flüchtige Vorschläge.
  `App.tsx` initialisiert sie mit dem Kontospeicher und übergibt den aktuellen Spielabend.
  Navigation beendet den Stream nicht; Kamera aus, Logout und Kontowechsel stoppen ihn.
  Auch verspätete Berechtigungsantworten werden abgebrochen, ihre Tracks geschlossen.
- Einstellungen sind pro Kontospeicher in localStorage abgelegt. Der kleine Hintergrund liegt in
  Dexie `meta`. Auflösung und Kamerawechsel werden geprüft; neue Kameras brauchen neue Kalibrierung.
- `bild.ts`, `erkennung.ts`, `farbe.ts`: Hintergrundabzug, Stillstand, Hände, alte/neue Würfel,
  Zählung und Farbabstand. Eingelernte Größen helfen bei gemischten Würfelarten; mehrdeutige
  Anzahlen bleiben unsicher. Ein erneuter Wurf am selben Ort wird als neu erkannt.
- Bewegungsverfolgung verwendet ein kleines Bild, Lesen und Nachlernen das Originalbild.
  Ideal werden 1920×1080 angefordert. Höchstens acht ungeprüfte Würfe liegen im Speicher.
  Kamerabilder werden weder gespeichert noch gesendet; Ausnahmen sind der lokale Hintergrund
  und abstrahierte Trainingsmuster. Ausschalten verwirft ungeprüfte Würfe, keine bestätigten Werte.

### Sätze, Muster und Bestätigung

- `WuerfelKamera.tsx`/`.css`: eigener Eintrag **Würfelkamera** in der Hauptnavigation,
  Registrierung, Bearbeitung und Entfernen von Sätzen, Heldzuordnung, Farbwarnings und Seitenübersicht.
  `KameraStatus` bleibt unter der Kopfleiste sichtbar, auch bei geschlossenem Tabletmenü; `KameraWurfProtokoll` ist auch am Spieltisch eingebettet.
- `saetze.ts` speichert Spieler, Held, Art, Anzahl, Bezeichnung, Farbe, Fläche, Muster und Kamera-ID.
  Die Dexie-Tabelle `wuerfelsaetze` bleibt lokal im jeweiligen Konto. Seit 1.2.0 enthält eine separate,
  kontounabhängige Dexie-Datenbank ausschließlich freigegebene globale Würfelmerkmale. Metadatenänderungen erhalten
  zwischenzeitlich eingelernte Muster; ein Artwechsel setzt unpassende Muster zurück.
- `lesen.ts` vergleicht 32×32-Tintenmuster über Drehungen und Verschiebungen. Höchstens vier Muster
  je gültigem Wert. Ein sicherer Vorschlag setzt vollständige, gültige Seitenabdeckung voraus,
  zusätzlich eine Güte von mindestens 0,75 und Abstand von mindestens 0,04.
- Im Anlernmodus werden sichtbare Werte explizit eingegeben und die Muster übernommen.
  Im normalen Betrieb sind Spieler, Held, Art und Wert korrigierbar. Bestätigung und Nachlernen
  erfolgen gemeinsam in einer Transaktion. Trainingswürfe erscheinen nicht im Logbuch.
- W4, W6, W8, W10, W12 und W20 sind abgedeckt. W4 verwendet einen größeren Ausschnitt mit
  Silhouettenmaske für die Randbeschriftung; die tatsächlichen Bauformen müssen noch am Gerät
  geprüft werden. W6-Augen werden als Muster gelernt, nicht gesondert gezählt.
- `werte.ts`: Wertebereiche, Wurftexte, Vorteil/Nachteil und W100. Ein Zehnerwürfel (`w10z`)
  hat Werte 0, 10, …, 90; der normale W10 hat 1–10, gedruckte 0 = 10. W100 entsteht ausschließlich
  aus einem ausdrücklich bestätigten Paar desselben Spielers. 00 + 0 = 100. Alle 100 Kombinationen
  werden getestet; weitere Würfel desselben Bildes können getrennt bestätigt werden.

### Speicherung und Spieltisch

- `wuerfe.ts` speichert bestätigte, bildfreie Werte in `meta` unter
  `wuerfelkamera.bestaetigte.v1`, gebunden an Konto, Spieler/Held und gegebenenfalls Sitzung.
  Höchstens 200 offene Werte; keine offene Eingabe wird still verdrängt. Bis zu 100 verbrauchte
  Vorschläge bleiben als Gerätehistorie. Bestätigung und Verwendung sind zusätzlich Ereignisse
  vom Typ `wurf` im Spielabend und werden mit dessen Dokument synchronisiert.
- Bestätigungs-IDs verhindern doppelte Logs; Verbrauch ist transaktional und verhindert die
  Mehrfachverwendung durch Doppelklick oder konkurrierende Ansichten. Andere oder beendete Sitzungen
  werden abgewiesen. Ungebundene Würfe können einem laufenden Spielabend bewusst zugeordnet werden.
- Die Initiative wird mit Log und Verbrauch in derselben Transaktion gespeichert. Speicherfehler
  rollen alles zurück. Verschwindet oder wechselt das Zielformular während der Übernahme, bricht
  ein AbortSignal die noch offene Transaktion ab, und der Wurf bleibt verfügbar.
- `KameraWurfAuswahl.tsx` zeigt ausschließlich bestätigte, noch verfügbare Vorschläge. Fremde
  Spieler und das Überschreiben vorhandener Eingaben benötigen eine ausdrückliche Auswahl.
  Verwerfen lässt den bestehenden Logbucheintrag erhalten.
- `Spieltisch.tsx`: DSA-Proben füllen freie W20-Felder, D&D verlangt einen oder zwei W20 passend
  zu Normal/Vorteil/Nachteil. Initiative addiert W6 bzw. W20 zur Basis. Ein editierbarer
  Angriffscheck nutzt die bestehenden DSA/D&D-Regeln. Schadenswürfel plus Modifikator füllen
  ausschließlich das Eingabefeld; erst die Trefferaktion ändert Lebenspunkte. Sie liest dafür den
  aktuellen Kämpfer und speichert Schaden, persistente Heldenressourcen und Log gemeinsam.
- Automatische Tests decken gültige Werte, Rotation, Kalibrierung, Training, Bestätigung,
  Kontogrenzen, Sitzungsgrenzen, Doppelklick und Übernahme in die Spieltischfelder ab.
  `e2e/wuerfelkamera.spec.ts` zeichnet gedrehte Zahlen und enthält Einrichtung, Anlernen,
  Bestätigung, Navigation und erneutes Öffnen. Beide Kamera-Browsertests bestehen auf 1.1.0;
  eine Proberunde mit echter Webcam bleibt erforderlich.

## Projektnotizen

Die aktuellen Bedien- und Betriebsabläufe stehen in den Dokumenten dieses Repositorys:

- [Projektübersicht](../README.md)
- [Installation und Betrieb auf Oracle Linux](INSTALLATION.md)
- [Anleitung für Spielleiter](ANLEITUNG.md)
- [Gestaltung und Bedienkonzept](DESIGN.md)

Historische Planungslinks aus der früheren Übergabe:

- Plan des Gesamttools: https://claude.ai/artifact/17bd5tZvZ4uBm93FNc5NeG
- Logo: https://claude.ai/artifact/FfpWTXURpTN2Sy3RRhBfu4
