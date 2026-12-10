# Übergabe: Würfelchronist (Stand 10.12.2026)

Diese Übergabe ist für das Modell, das die Arbeit übernimmt. Bitte zuerst ganz lesen.

## Aktueller Arbeitsstand

Version **1.0.0** wurde laut Nutzer auf einem Oracle-Linux-VPS unter dem eigenen Benutzer
`wuerfelchronist` installiert; Host-Nginx und HTTPS sowie die Anmeldung funktionieren. Der konfigurierte
Backend-Port ist 3200. Version **1.0.1** bereitet die abenteuerzentrierte Navigation und die verbindliche
Trennung von DSA5 und D&D 2024 vor. Die installierte Datenbank, Konfiguration und browserlokalen Daten
bleiben beim nativen Update erhalten. Keine Umbenennung der Produktkennungen oder neue Datenmigration.
Der Produktname lautet **Würfelchronist** in allen Oberflächensprachen.
Der neue Standard ist eine native Installation als eigener Linux-Benutzer mit systemd und
vorhandenem Host-Nginx. Caddy gehört ausschließlich zur optionalen Compose-Variante.
Release-Build, Verwaltungsbefehle und Installationsablauf liegen in `deployment/native/` und
`.github/workflows/release.yml`.

Die Fehlerkorrekturen sind in `3cbf50c` abgeschlossen und bauen auf
`4c290d4112af0cacf56cec54b428d4847c516e72` auf. Die Würfelkamera-Schritte 2 bis 4 sind mit
**`01cdc07`** implementiert. Die Oracle-Linux-Dokumentation (`9c1cfad`) und die V1-Namensumstellung bauen auf diesem Stand auf.
Die Commit-IDs der erneut angewendeten Patches können abweichen.
Der Nutzer übernimmt den Push selbst. Aus dieser Arbeitsumgebung besteht kein Zugriff auf seinen
Mac oder VPS; es wurden hier keine Installation auf Oracle Linux und keine Docker-Laufzeitprüfung
auf seiner Hardware durchgeführt.

- Kontogetrennter Gerätespeicher ab der ersten Anmeldung, abgebrochene Syncs beim
  Kontowechsel und an das ursprüngliche Konto gebundenen laufenden Schreibvorgängen.
- Serialisierter Abgleich, aktuelle lokale Fassung bei Konfliktauflösung, dauerhafte Uploadwarteschlange
  für eigene Bibliothekseinträge und erneuter Bibliotheksabgleich nach Server-Wiederherstellung.
- Atomare Ersteinrichtung des Administrators; einheitlicher Verwaltungsbefehl, Modell- und SRD-Import.
- Heldenressourcen bleiben zwischen Kämpfen erhalten. Pausierte Kämpfe behalten ihren Szenenkontext.
  Initiative wird vor der ersten Runde eingegeben; bestehende Kämpfe können nicht versehentlich ersetzt werden.
- D&D-Monster behalten Rettungswürfe, Fertigkeiten, Immunitäten, Resistenzen und Originaldaten.
  DSA5 berücksichtigt Kampfreflexe, den AsP-Faktor der Tradition und die zusätzliche Schmerzstufe bei 5 LeP.
- Aufnahme überlebt Navigation. Transkript und Löschung seiner Audioquellen werden atomar gespeichert.
  Dokumentlöschung umfasst Unterdokumente; automatische Speicherung bleibt beim ursprünglichen Konto.
- Vollständiger Build-Cache für Offline-Start, geschützte Modellcaches und echte 404-Antworten für fehlende Assets.
  Erneute Würfe am selben Ort werden erkannt; ein Kameratausch verwirft die alte Kalibrierung.

V1 startet mit einer frischen SQLite-Datenbank und einem vollständigen IndexedDB-Schema je Konto.
Der frühere gemeinsame Browser-Datenspeicher und dessen Rettungsexport entfallen. Die
Anmeldung für den Offline-Start liegt separat von den Kontodaten. Die Erkennung von Änderungen
an Regeldaten, die Wiederherstellung aus Sicherungen und das versionierte Datenbankschema
bleiben für den zukünftigen Betrieb erhalten. Audio bleibt lokal.

Neu in 1.0.1: Ohne gültiges ausgewähltes Abenteuer nur Kampagnenübersicht und allgemeine Einstellungen.
Mit Abenteuer werden alle Fachbereiche freigeschaltet. Bibliothek, Werteblockimport, Heldenliste,
Importmöglichkeiten und Kamera-Heldenzuordnung folgen dem System des Abenteuers. Die Ansichten werden
beim Wechsel neu geladen; bisherige Abenteuer, Sitzungen und Daten bleiben gespeichert. Aufnahmen werden
vor dem Wechsel sicher gestoppt; unbestätigte Kamerawürfe nach ausdrücklicher Bestätigung verworfen.
Geräteweite Kamerakalibrierung und ungebundene Würfelsätze bleiben wiederverwendbar. Die Browser- und
Release-Prüfung von 1.0.1 ist vor dem Tag auszuführen.

Die fertige Würfelkamera, ihre Integrationspunkte und die verbleibende Hardwareprüfung sind unten beschrieben.

## Nutzer und Regeln

- Der Nutzer schreibt Deutsch. Antworte auf Deutsch, kurz und in ganzen Sätzen.
- Aktueller Auftrag: abenteuerzentrierte Navigation und Trennung der beiden Regelsysteme für das Update 1.0.1. Die native Installation und die bestehenden Daten müssen erhalten bleiben.
- Grundsatz: Das Tool schlägt vor und schreibt nichts vor. Alles muss während des Spiels leicht änderbar sein.
- Keine KI-Funktionen, die Texte erzeugen oder zusammenfassen. Lokale Erkennung wie die Transkription oder die Würfelkamera ist in Ordnung.
- Jede Commit-Nachricht endet mit einer Co-Authored-By-Zeile für das Modell, das committet.
- **Push:** Der Nutzer hat zuletzt ausdrücklich festgelegt, dass er selbst pusht. Änderungen lokal
  committen und einen anwendbaren Patch bereitstellen. Ziel bleibt
  https://github.com/Galaktron234/Wuerfelchronist.git (Branch `main`). Der vorherige Pushversuch
  scheiterte an fehlendem Git-Zugriff; die verbundenen GitHub-Zugangsdaten erreichen dieses Repository nicht.

## Wo der Code liegt

- Repository: https://github.com/Galaktron234/Wuerfelchronist.git, Branch `main`.
- Die Arbeitskopie wurde aus dem ZIP einschließlich der Git-Historie und den drei bisherigen
  Patches wiederhergestellt. Der lokale Mac-Pfad ist in der aktuellen Umgebung nicht erreichbar.
- Ausgangscommits:
  - `01cdc07`: Würfelkamera mit Anlernen, Bestätigung und Übernahme am Spieltisch fertiggestellt
  - `3cbf50c`: Fehlerkorrekturen zu Datenhaltung, Kontowechsel, Abgleich und Spielzuständen
  - `4c290d4`, `26b516d`: Übergabe und Push-Ziel
  - `5d98043`, `2c95eb7`: Würfelkamera Schritt 2, Zwischenstand
  - `37c1db3`: Würfelkamera Schritt 1
  - `c83b78e`: Name Würfelchronist
  - `b2f5ffe`: M4 (Docker)

## Aufbau (Monorepo, pnpm)

- `packages/shared`: zod-Schemas und Regeln.
- `apps/server`: Fastify 5, better-sqlite3, läuft mit tsx. Liefert `apps/web/dist` aus.
- `apps/web`: React 19, Vite 7, Dexie (offline). Der Abgleich mit dem Server läuft über `lib/sync.ts`.
- `e2e`: Playwright. Der Kanal ist chrome; die Ergebnisse landen in `e2e/out`.
- Betrieb: native Releases, systemd und Host-Nginx; Dockerfile, compose.yaml und Caddy optional. Anleitungen in
  [INSTALLATION.md](INSTALLATION.md) und [ANLEITUNG.md](ANLEITUNG.md).
- Entwicklungsumgebung: Node.js ab 22, pnpm 10.28.0 laut `package.json`.

Befehle:

- Unit-Tests: `pnpm -r test`. Am 09.12.2026 mit der fertigen Würfelkamera (`01cdc07`) alle 231 grün:
  shared 76, web 120, server 35. Nach der letzten Korrektur der Kamerawechsel-Reihenfolge
  wurden die 17 betroffenen Laufzeit-/UI-Tests erneut erfolgreich ausgeführt.
- Typen prüfen: `pnpm -r typecheck`. Am Kamera-Stand erfolgreich.
- Produktionsbuild: `pnpm -r build`. Am Kamera-Stand erfolgreich, einschließlich Offline-Cache.
- e2e:
  1. Web bauen.
  2. Aus dem Repository mit frischer Datenbank starten:
     `WUERFELCHRONIST_WEB_ROOT="$PWD/apps/web/dist" WUERFELCHRONIST_DATA_DIR="$(mktemp -d)" PORT=3000 pnpm --filter @wuerfelchronist/server start`.
  3. Warten, bis der Server antwortet.
  4. In einem zweiten Terminal `pnpm exec playwright test -c e2e/playwright.config.ts` ausführen.
     Die Testentdeckung mit `--list`
     findet jetzt 14 Tests; der ältere Übergabestand meldete 13 ausgeführte grüne Tests.
  - In der bisherigen Korrekturumgebung nicht erneut ausführbar: Ein funktionsfähiger Browser fehlt;
    der versuchte Browserdownload wurde mit HTTP 403 abgewiesen. Die Browserläufe scheiterten
    vor dem eigentlichen Testinhalt.
    `m2.spec.ts` ist auf den ausdrücklichen Beginn der ersten Runde angepasst.
  - Die volle Reihe braucht eine frische Datenbank, weil m1 die Einrichtung testet.
  - Nach jedem Web-Build den Server neu starten. Sonst liefert er alte Dateien aus.

Die V1-Namensumstellung ist statisch geprüft. Der erneute Lauf von Unit-Tests, Typprüfung und
Produktionsbuild ist in der aktuellen Umgebung blockiert: pnpm und Projektabhängigkeiten fehlen,
und die npm-Registry konnte wegen eines DNS-Fehlers nicht erreicht werden. Die oben genannten
231 Anwendungstests stammen aus dem Kamera-Feature-Abschluss, nicht vom umbenannten Stand.
Vor der Veröffentlichung den vollständigen Test- und Build-Lauf wiederholen. Browser-E2E,
Kamera-/Audio-Praxistests sowie die Docker-/Nginx-Laufzeitprüfung auf Oracle Linux bleiben offen.

## Betrieb auf Oracle Linux

- Standard: eigenständiges Linux-Archiv, kein Docker, Node.js, pnpm oder Compiler auf dem VPS.
  Zielarchitekturen sind AMD64 und ARM64. Der Release-Workflow baut auf Oracle Linux 8 und prüft
  die fertigen Archive in Oracle Linux 8, 9 und 10. Das ist die vorgesehene Testmatrix, noch kein
  Nachweis erfolgreicher CI-Läufe. Der native Shell-Verwaltungstest mit Testdoubles ist grün.
- `install.sh` installiert unter `~/wuerfelchronist`, registriert den systemd-Benutzerdienst und
  startet ihn. `loginctl enable-linger` wird einmalig durch den Host-Administrator ausgeführt.
  Der laufende Dienst benötigt keine Root-Rechte. Daten, Konfiguration und Release-Verzeichnisse
  bleiben separat; die aktive Version wird über den Symlink `current` ausgewählt.
- Der Backend-Port ist standardmäßig 3000, konfigurierbar in `configuration/environment`;
  ausschließlich `127.0.0.1` wird gebunden. `start`, `restart` und `status` prüfen Prozess-ID,
  Dienststatus und Health-Endpunkt und geben die tatsächliche Nginx-`proxy_pass`-Adresse aus.
  Ein Portkonflikt führt zum Fehler, nicht zu einem zufälligen neuen Port.
- Verwaltung: `start`, `stop`, `restart`, `status`, `logs`, `backup`, `restore`, `update`, `version`,
  außerdem `konto`, `passwort`, `konten`, `modelle`. `update` prüft das Archiv, sichert die DB,
  wechselt das Release und prüft den Neustart. Bei fehlgeschlagenem Start wird die vorherige
  Version ausgewählt, der Dienst bleibt gestoppt; Datenbankwiederherstellung ist bewusst explizit.
- Vor Freischaltung des Host-Nginx das erste Administratorkonto mit `konto` anlegen. HTTPS,
  DNS, Host-/Provider-Firewall und SELinux bleiben beim Host-Administrator. Keine öffentliche
  Bindung des Backend-Ports. Die Beispieldomain ist `wuerfelchronist.example.org`.
- Die Datenbanksicherung enthält serverseitige Konten, Dokumente und Bibliothek. Der Browserexport
  enthält lokale Dokumente und eigene Bibliothekseinträge. Audio, Kamerakalibrierung, Trainingsmuster
  und lokale Wurfwarteschlange gehören zu keinem dieser Backups; gespeicherte Wurftexte und
  Transkripte gehören dagegen zu den Dokumenten. Die Aufbewahrung beträgt 14 Sicherungstage.
- Die optionale Docker-/Caddy-Variante ist separat in [INSTALLATION-DOCKER.md](INSTALLATION-DOCKER.md)
  dokumentiert. Die native [INSTALLATION.md](INSTALLATION.md) ist die maßgebliche V1-Anleitung.

## Fertige Meilensteine

- M1 bis M4 sind fertig: Regeldaten, Optolith- und D&D-Beyond-Import, Abenteuer, Spieltisch, Kampf, Logbuch mit Audio und Transkription, Export und Druck, Docker und Sicherungen.
- Version 1.0.0 enthält die native Release-Paketierung; der vollständige CI-Test- und Build-Lauf ist vor der Veröffentlichung erforderlich.
- Noch offen beim Nutzer:
  - echte Server-Installation
  - Probesitzung mit der Gruppe
  - Transkription mit echtem Audio testen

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

- `WuerfelKamera.tsx`/`.css`: direkter Navigationseintrag und bisheriger Helden-Reiter,
  Registrierung, Bearbeitung und Entfernen von Sätzen, Heldzuordnung, Farbwarnings und Seitenübersicht.
  `KameraStatus` bleibt in der Navigation sichtbar; `KameraWurfProtokoll` ist auch am Spieltisch eingebettet.
- `saetze.ts` speichert Spieler, Held, Art, Anzahl, Bezeichnung, Farbe, Fläche, Muster und Kamera-ID.
  Die Dexie-Tabelle `wuerfelsaetze` bleibt lokal im jeweiligen Konto. Metadatenänderungen erhalten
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
  ausschließlich das Eingabefeld; erst die vorhandene Trefferaktion ändert Lebenspunkte.
- Automatische Tests decken gültige Werte, Rotation, Kalibrierung, Training, Bestätigung,
  Kontogrenzen, Sitzungsgrenzen, Doppelklick und Übernahme in die Spieltischfelder ab.
  `e2e/wuerfelkamera.spec.ts` zeichnet gedrehte Zahlen und enthält Einrichtung, Anlernen,
  Bestätigung, Navigation und erneutes Öffnen. Browserdurchlauf und echte Webcam-Proberunde
  stehen in dieser Umgebung weiterhin aus (siehe Befehle oben).

## Projektnotizen

Die aktuellen Bedien- und Betriebsabläufe stehen in den Dokumenten dieses Repositorys:

- [Projektübersicht](../README.md)
- [Installation und Betrieb auf Oracle Linux](INSTALLATION.md)
- [Anleitung für Spielleiter](ANLEITUNG.md)

Historische Planungslinks aus der früheren Übergabe:

- Plan des Gesamttools: https://claude.ai/artifact/17bd5tZvZ4uBm93FNc5NeG
- Logo: https://claude.ai/artifact/FfpWTXURpTN2Sy3RRhBfu4
