# Würfelchronist 1.4.9 – Installation auf Oracle Linux

Stand: 12.12.2026 · [Repository](https://github.com/Galaktron234/Wuerfelchronist) ·
Standard: natives Linux-Release mit eigenem Benutzer und Host-Nginx.
Die [Docker-Variante](INSTALLATION-DOCKER.md) ist optional und für diese Anleitung nicht erforderlich.

**Stand 1.4.9 ist ein Release-Kandidat.** Diese Anleitung beschreibt den vorbereiteten Stand,
keine bereits erfolgte Veröffentlichung oder Installation. Vor dem Release müssen die
Workflow-Validierung, UI-Browserprüfung, Prüfung der echten Würfelmodelle und der native ARM64-Build erfolgreich sein.

## Bereits installiert: auf 1.4.9 aktualisieren

Für die erweiterte DSA5-Bibliothek nach dem Programmupdate einmal
`./wuerfelchronist rules update` ausführen. Die Option `--offline` lässt das Wiki aus.

1.4.9 verwendet das Kontotheme als Standard und speichert Ausnahmen einzeln im Abenteuer.
Das native Paket enthält Node 22.

Sobald das Release **v1.4.9** mit dem ARM64-Paket und seiner SHA-256-Datei veröffentlicht ist,
per SSH als `wuerfelchronist` anmelden und im bestehenden Installationsordner ausführen:

```sh
cd ~/wuerfelchronist
./wuerfelchronist backup
./wuerfelchronist update
./wuerfelchronist version
./wuerfelchronist status
```

`version` muss danach **1.4.9** anzeigen. Das Update erhält Datenbank, Modelle und
`configuration/environment`; den Installationsassistenten nicht erneut ausführen. Beim bestehenden
VPS bleibt **127.0.0.1:3200** mit Host-Nginx bestehen. Die neue Navigation verwendet Adressen
mit `#/…`; dafür sind keine Änderungen an Nginx erforderlich.

Seit 1.4.0 verwendet die App **SQLite-Schema 3**; 1.4.9 ergänzt keine weitere Migration.
Konten, Abenteuer und bestehende Würfelmerkmale bleiben erhalten. Die Voreinstellung gehört zum Konto,
eine Ausnahme zum jeweiligen Abenteuer. Nach dem Update alle Würfelchronist-Tabs und
installierten App-Fenster schließen und die Anwendung neu öffnen. Unten in den Einstellungen
steht die geladene Version. Bei einem abweichenden Stand zuerst die installierte Version,
das Nginx-Ziel und offene Fenster prüfen. Browserdaten mit lokalen Entwürfen nicht löschen.

Bei älteren Installationen erfolgt die Migration beim ersten Start:

| Ausgangsstand | Migration auf 1.4.9 |
| --- | --- |
| 1.0.x oder 1.1.0, Schema 1 | Schema 2 für globale Würfelmerkmale, anschließend Schema 3 für Darstellungspräferenzen |
| 1.2.0 oder 1.3.0, Schema 2 | Schema 3 für Darstellungspräferenzen |
| 1.4.0 bis 1.4.7, Schema 3 | Keine zusätzliche Migration |

Die Sicherung **vor diesem Update** aufbewahren. Version 1.3.0 und ältere Anwendungen können
Schema 3 nicht öffnen. Eine Rückkehr erfordert den passenden alten Anwendungsstand und die
Vorab-Sicherung; nur das Programm zurückzusetzen genügt nicht. Die Wiederherstellung dafür mit
dem Verwaltungsbefehl der alten Zielversion durchführen: Der Befehl aus 1.4.9 würde eine ältere
Sicherung erneut auf Schema 3 migrieren.
Offene Browseransichten vorher speichern lassen, anschließend alle Würfelchronist-Tabs schließen und
die App neu öffnen, damit der neue Offline-Appcache aktiv wird. Browserdaten nicht löschen.
**Beim Wechsel von 1.4.1 oder älter benötigt die Würfelkamera das seit 1.4.2 verwendete W6-Modell.**
`./wuerfelchronist modelle wuerfel` ergänzt das Modell und seine Klassenliste (ca. 20,6 MB)
und prüft vorhandene Dateien. Die Modellrevision bleibt gleich. Bei einer Erstinstallation
werden vier Netze und ihre Klassenlisten geladen (insgesamt ca. 204 MB).
Wer die Würfelkamera nicht verwendet, kann diesen Schritt auslassen. Anschließend die Kamera
einmal online öffnen und den Modelldownload im jeweiligen Browser abschließen, bevor sie offline
verwendet wird. Ohne Argument lädt `modelle` beide Modellgruppen; `modelle sprache` nur die
Sprachmodelle. Details: [Würfelmodelle](WUERFELMODELLE.md). Die Bedienung der neuen Oberfläche
beschreibt die [Anleitung für Spielleiter](ANLEITUNG.md).

Die folgenden Abschnitte beschreiben eine **Neuinstallation**. Deren Standardport ist 3000.

## 1. Voraussetzungen und Benutzer

Das Release enthält die Node-Laufzeit, die gebaute Oberfläche, die Regeldaten und die
Produktionsabhängigkeiten. Auf dem Zielserver brauchst du **kein Docker, kein pnpm,
keine separate Node-Installation und keinen Compiler**. Das Paket ist für Oracle Linux 8, 9 und 10 auf
**ARM64** (z. B. Oracle Ampere) vorgesehen. Prüfe vor der Installation, dass `uname -m`
auf dem VPS `aarch64` ausgibt.

Einmalig auf dem Host mit einem Administrationskonto, bei einer Oracle-Cloud-Instanz gewöhnlich `opc`:

```sh
cat /etc/oracle-release
uname -m
sudo dnf install -y curl tar gzip coreutils util-linux ca-certificates libstdc++ libgcc
sudo useradd --create-home --shell /bin/bash wuerfelchronist
sudo loginctl enable-linger wuerfelchronist
```

Bei einem bereits vorhandenen Benutzer `useradd` überspringen. Der Dienstbenutzer braucht
keine sudo- oder Docker-Gruppenmitgliedschaft. SSH-Schlüssel für diesen Benutzer einrichten,
die Installation ausschließlich unter diesem Benutzer ausführen. Per SSH direkt als
`wuerfelchronist` anmelden; ein gewöhnliches `su` stellt nicht auf jedem System die systemd-
Benutzersitzung bereit. `systemctl --user show-environment` muss erfolgreich sein.
`loginctl enable-linger` startet und erhält den Benutzermanager auch ohne aktive Anmeldung.

Für denselben bereits bei `opc` funktionierenden Termius-Schlüssel die **öffentlichen** Schlüssel
übernehmen (als `opc` mit sudo, nicht als `root` per SSH):

```sh
sudo install -d -m 700 -o wuerfelchronist -g wuerfelchronist /home/wuerfelchronist/.ssh
sudo install -m 600 -o wuerfelchronist -g wuerfelchronist /home/opc/.ssh/authorized_keys /home/wuerfelchronist/.ssh/authorized_keys
sudo restorecon -RF /home/wuerfelchronist/.ssh
```

Dies gilt für einen neuen Benutzer ohne eigene `authorized_keys`; vorhandene Schlüssel gezielt
ergänzen. In Termius danach einen Host mit Benutzer **wuerfelchronist** und demselben privaten
Schlüssel öffnen. Der private Schlüssel bleibt in Termius.

## 2. Release laden und installieren

Im [Release-Bereich](https://github.com/Galaktron234/Wuerfelchronist/releases) das passende Paket
und dessen gleichnamige `.sha256`-Datei herunterladen. Bei einem privaten Repository die beiden
Dateien mit dem berechtigten GitHub-Konto herunterladen und per SCP in das Home des
Dienstbenutzers übertragen. Für einen veröffentlichten öffentlichen Release geht auch `curl`.
Die Dateien werden erst durch die Release-Pipeline erzeugt.

Als Benutzer `wuerfelchronist` kannst du beide Dateien eines öffentlichen Releases direkt laden.

```sh
cd ~
archive="wuerfelchronist-1.4.9-linux-arm64.tar.gz"
curl -fLO "https://github.com/Galaktron234/Wuerfelchronist/releases/download/v1.4.9/$archive"
curl -fLO "https://github.com/Galaktron234/Wuerfelchronist/releases/download/v1.4.9/$archive.sha256"
sha256sum -c "$archive.sha256"
```

Nur bei erfolgreicher Prüfsummenprüfung und aus vertrauenswürdiger Quelle fortfahren:

```sh
tar -xzf "$archive"
cd "${archive%.tar.gz}"
./install.sh
```

Das Skript prüft Architektur, Laufzeit und native Module, legt die Installation unter
`~/wuerfelchronist` an, registriert den Benutzerdienst und startet ihn. Beim erfolgreichen Start
erscheint beispielsweise:

```text
Würfelchronist läuft auf http://127.0.0.1:3000
Nginx: proxy_pass http://127.0.0.1:3000;
```

Diese Ausgabe stammt aus dem tatsächlich laufenden Dienstprozess; bei einem Portkonflikt
wird kein Ersatzport gewählt. Ist der Start fehlgeschlagen, bleibt die installierte Struktur
für die Fehlerbehebung bestehen. `./install.sh` nicht erneut ausführen, sondern Konfiguration
prüfen und den Verwaltungsbefehl verwenden.

## 3. Ersteinrichtung und Port

Vor Veröffentlichung das erste Administratorkonto anlegen. Das Passwort wird interaktiv abgefragt:

```sh
cd ~/wuerfelchronist
./wuerfelchronist konto admin "Administrator"
./wuerfelchronist status
```

Das erste Konto ist automatisch Administrator. Das Web-Setup ist bei der nativen Installation deaktiviert; das erste Konto wird ausschließlich
über den Verwaltungsbefehl angelegt. Die App bindet nur an `127.0.0.1`, damit ausschließlich lokale Prozesse bzw. der Host-Nginx
sie erreichen. Produktions-Cookies sind absichtlich HTTPS-gebunden.

Die Datei `~/wuerfelchronist/configuration/environment` enthält:

```sh
WUERFELCHRONIST_PORT=3000
WUERFELCHRONIST_ZEITZONE=Europe/Berlin
WUERFELCHRONIST_SICHERUNG_STUNDE=3
```

Bei einem Portkonflikt z. B. **3200** wählen (1024–65535). Konfiguration nur durch den Dienstbenutzer
ändern; sie verwendet Bash-Syntax. Nach dem Ändern `./wuerfelchronist restart` ausführen und
**die neu ausgegebene Adresse in Nginx übernehmen**. Die Adresse bleibt sonst bei Neustarts gleich.

## 4. Host-Nginx anbinden

Dieser Schritt gehört zum Administrator des Hosts, nicht zum Dienstbenutzer. Nginx muss auf
demselben Host laufen (nicht in einem separaten Container). Bei Bedarf Nginx gemäß der
[Oracle-Anleitung](https://docs.oracle.com/en/learn/ol-nginx/) installieren. DNS und ein gültiges
HTTPS-Zertifikat mit automatischer Erneuerung für die gewünschte Domain einrichten.
`wuerfelchronist.example.org` ist eine Beispieldomain.

Im vorhandenen **HTTPS-Serverblock** für die Domain die folgende Konfiguration ergänzen.
Eine vorhandene `location /` entsprechend ersetzen. Den Port aus der Ausgabe von
`./wuerfelchronist start` verwenden. Das Beispiel zeigt den vorhandenen Nutzer-VPS mit **3200**;
bei einer unveränderten Neuinstallation stattdessen den ausgegebenen Standardport **3000** einsetzen:

```nginx
client_max_body_size 20m;

location / {
    proxy_pass http://127.0.0.1:3200;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header Connection "";
}
```

HTTP auf HTTPS umleiten. Die von der App gesendeten Cross-Origin-Opener-/Embedder-/Resource-
Policy-Header nicht überschreiben: Sie werden für Browser-Transkription benötigt. Die Vorlage
setzt voraus, dass Nginx der direkt erreichbare öffentliche Proxy ist; bei einem vorgeschalteten
CDN oder Load Balancer die vertrauenswürdigen Proxy-Adressen gesondert einrichten.
Das App-Limit für Requests liegt bei 20 MiB. Kamera, Mikrofon und PWA benötigen vertrauenswürdiges
HTTPS auf dem Endgerät. Zertifikat und Erneuerung verwaltet der Host, nicht Würfelchronist.

Bei SELinux `Enforcing` prüfen, ob der Nginx-Prozess zum lokalen Backend verbinden darf. Die
übliche Freigabe für Reverse-Proxy-Betrieb ist (wirkt hostweit für die HTTP-Dienst-Domäne):

```sh
sudo setsebool -P httpd_can_network_connect 1
sudo nginx -t
sudo systemctl reload nginx
```

Falls `firewalld` aktiv ist, TCP 80/443 in der tatsächlich verwendeten öffentlichen Zone erlauben.
Beispiel für die Zone `public` (vorher prüfen, bestehende SSH-Regeln nicht entfernen):

```sh
sudo firewall-cmd --get-active-zones
sudo firewall-cmd --permanent --zone=public --add-service=http
sudo firewall-cmd --permanent --zone=public --add-service=https
sudo firewall-cmd --reload
```

Gegebenenfalls auch die Firewall des VPS-Anbieters entsprechend konfigurieren. **Port 3000 bzw.
der konfigurierte Backend-Port wird nicht öffentlich geöffnet.** Bei Oracle Cloud Infrastructure
zusätzlich die VCN-/NSG-Regeln prüfen. Eine Oracle-Linux-Installation bedeutet nicht automatisch OCI.

Anschließend `https://wuerfelchronist.example.org` (eigene Domain) aufrufen und anmelden.

## 5. Verwaltung

Alle Befehle als eigener Dienstbenutzer unter `~/wuerfelchronist` ausführen:

| Befehl | Wirkung |
| --- | --- |
| `./wuerfelchronist start` | Startet den Dienst, wartet auf den Health-Endpunkt und gibt das Nginx-Ziel aus |
| `./wuerfelchronist stop` | Stoppt den Dienst geordnet |
| `./wuerfelchronist restart` | Neustart mit Bereitschaftsprüfung und Nginx-Ziel |
| `./wuerfelchronist status` | systemd-Status und tatsächliche Backend-Adresse |
| `./wuerfelchronist logs` | Die letzten 100 Journal-Einträge |
| `./wuerfelchronist logs --follow` | Laufende Logs, beenden mit Strg+C |
| `./wuerfelchronist backup` | Konsistente komprimierte SQLite-Sicherung |
| `./wuerfelchronist backup --list` | Sicherungen auflisten |
| `./wuerfelchronist restore DATEI` | Dienst stoppen, bisherigen Stand sichern, DB wiederherstellen, zuvor laufenden Dienst wieder starten |
| `./wuerfelchronist rules update` | Beide Regelsysteme abgleichen und das DSA5-Bestiarium abrufen |
| `./wuerfelchronist rules update --verbose` | Zusätzlich den Status und die URL jeder Wiki-Seite ausgeben |
| `./wuerfelchronist rules update --offline` | Nur die im Release enthaltenen Regeldaten abgleichen |
| `./wuerfelchronist update` | Neuestes stabiles öffentliches GitHub-Release beziehen und installieren |
| `./wuerfelchronist update 1.4.9` | Bestimmtes veröffentlichtes Release installieren |
| `./wuerfelchronist update ARCHIV` | Lokales Release-Archiv mit gleichnamiger `.sha256` prüfen und installieren |
| `./wuerfelchronist version` | Installierte Version und Architektur |
| `./wuerfelchronist konto NAME "Anzeigename" [--admin]` | Konto anlegen |
| `./wuerfelchronist passwort NAME` | Passwort zurücksetzen und Sitzungen abmelden |
| `./wuerfelchronist konten` | Konten auflisten |
| `./wuerfelchronist modelle [MODELL]` | Sprach- und Würfelmodelle laden; Auswahl: `sprache` oder `wuerfel` |

Der systemd-Benutzerdienst wird beim Systemstart aktiviert und nach einem Absturz neu gestartet.
`stop` hält ihn bis zum nächsten ausdrücklichen Start oder nächsten Systemstart an. Bei längerem
gewolltem Stillstand `systemctl --user disable --now wuerfelchronist.service` ausführen; mit
`systemctl --user enable wuerfelchronist.service` und `./wuerfelchronist start` wieder aktivieren.

### Regelwerke aktualisieren

Als Dienstbenutzer im Installationsordner ausführen. Anwendung und Nginx können weiterlaufen.

```sh
cd ~/wuerfelchronist
./wuerfelchronist rules update
```

- **D&D 2024 und DSA5** werden mit den mitgelieferten Ständen SRD 5.2.1 und Optolith 1.5.2
  abgeglichen. Neue Versionen dieser Datenpakete kommen mit einem Programmrelease.
- **Das DSA5-Bestiarium** wird beim ausdrücklichen Aufruf online aus dem
  [Bestiarium von Ulisses](https://dsa.ulisses-regelwiki.de/bestiarium.html) eingelesen.
  Der Dienst folgt den Unterkategorien und ordnet Kulturschaffende den NSCs zu.
  Der Abruf erfolgt einzeln, mit höchstens einem Seitenstart pro Sekunde.
  Für mehrere hundert Seiten entsprechend Zeit einplanen und die SSH-Verbindung offen lassen.
- **Ohne Internet** gleicht `./wuerfelchronist rules update --offline` nur die Paketdaten ab.
  Bereits importierte Wiki-Werte bleiben erhalten. Programmstart und `./wuerfelchronist update`
  lösen keinen Bestiarium-Abruf aus.
- **Bei Abbruch** denselben Befehl erneut starten. Für den Wiederanlauf verwendet der Import
  erfolgreich geladene Seiten aus den letzten 24 Stunden in `data/regelwiki-cache.db`.
  Nach erfolgreichem Online-Lauf wird der Zwischenspeicher geleert. Bei einem dauerhaften
  Fehler durch eine ungültige Zwischenspeicherung die Datei bei beendetem Import entfernen.
- **Das Ergebnis** nennt neue, geänderte, unveränderte und beibehaltene Einträge je Quelle.
  Bei Netzfehlern oder Konflikten mit eigenen IDs erfolgt keine teilweise Übernahme.
  Der Online-Lauf zählt NSCs und Kreaturen sowie die darin enthaltenen Vorlagen und
  unvollständigen Einträge. Übersichten, Beschreibungen, fehlende Seiten (404/410) und
  nicht sicher lesbare Werteblöcke werden getrennt gezählt. Mit `--verbose` siehst du
  die Gründe und URLs. Alte Bibliothekseinträge bleiben erhalten. Geänderte Werte erreichen die
  Geräte beim nächsten Abgleich. Vor einer Offline-Runde einmal online öffnen.
- **Nutzung** für die private Runde. Die [Hinweise von Ulisses](https://ulisses-regelwiki.de/impressum.html)
  behandeln private, nicht kommerzielle Kopien. Eine ausdrückliche Zusage für vollständige
  automatisierte Abrufe liegt nicht vor. Wiki-Daten bleiben außerhalb des Release-Pakets.
  Alle angemeldeten Konten desselben Servers können die Einträge lesen. Sicherungen enthalten
  die Bibliothek und gehören ebenfalls in private Ablage.

## 6. Dateien, Sicherung und Updates

```text
~/wuerfelchronist/
  wuerfelchronist           Verwaltungsbefehl (Verweis auf current)
  current                   Verweis auf aktive Version
  releases/1.4.9/           Anwendung, Node-Laufzeit, Dienstdatei
  configuration/environment
  data/wuerfelchronist.db   SQLite-Datenbank
  data/sicherungen/         Komprimierte Datenbanksicherungen
  data/modelle/             Optional heruntergeladene Sprach- und Würfelmodelle
  state/                    Startstatus und Verwaltungssperre
```

Tägliche und manuelle Sicherungen enthalten serverseitige Konten einschließlich persönlicher
Darstellungspräferenzen, Dokumente, Bibliothek sowie freigegebene und wartende globale Würfelmerkmale;
Aufbewahrung: 14 Sicherungstage. Regelmäßig eine Kopie **außerhalb des VPS** aufbewahren. Die
Konfiguration separat sichern, Modelle lassen sich erneut herunterladen. Browserlokales Audio,
persönliche Kameramuster, Kalibrierung, noch offene lokale Entwürfe und noch nicht synchronisierte Änderungen sind nicht in der
Serverdatenbank enthalten. Transkripte und Wurftexte sind enthalten, sobald sie synchronisiert sind.

Wiederherstellung (Beispieldatei ersetzen):

```sh
./wuerfelchronist backup --list
./wuerfelchronist restore wuerfelchronist-2026-12-09.db.gz
```

Ein Fehler lässt den Dienst gestoppt. Vorherigen Stand aus den Logs und Sicherungen prüfen.
Ist die aktuelle DB bereits beschädigt und deshalb nicht sicherbar, den Dienst stoppen und die
Datei `data/wuerfelchronist.db` zusammen mit eventuell vorhandenen `-wal`- und `-shm`-Dateien
in ein separates, geschütztes Verzeichnis verschieben (nicht löschen), danach `restore` erneut
ausführen.
Die vorherige DB wird zusätzlich aufbewahrt. Nach der Wiederherstellung wird ein neuer
Datenstand vergeben; Browser gleichen neu ab. Eine Sicherung bewusst auswählen, da dadurch
neuere serverseitige Daten zurückgesetzt werden können.

Updates beziehen Archive und SHA-256-Prüfsummen aus dem offiziellen Release. Bei privatem
Repository beide Dateien manuell herunterladen/übertragen und lokal aktualisieren:

```sh
./wuerfelchronist update ~/wuerfelchronist-1.4.9-linux-arm64.tar.gz
```

Bei späteren Releases die Version im Dateinamen ersetzen. Das Release muss zuvor erfolgreich gebaut und auf GitHub veröffentlicht worden sein. Das Skript prüft das Archiv vor dem Stoppen, legt eine Sicherung an,
wechselt den Versionsverweis und startet einen zuvor laufenden Dienst neu. Daten und Konfiguration
bleiben unverändert erhalten. Bei einem Startfehler wird die vorherige Version wieder ausgewählt,
der Dienst bleibt aber gestoppt: Vor dem Neustart prüfen, ob die DB bereits durch das Update
migriert wurde. Bei Bedarf die unmittelbar vor dem Update angelegte Sicherung einspielen. Alte
Release-Verzeichnisse werden nicht automatisch gelöscht. Kein automatischer Downgrade.

Die SHA-256-Datei erkennt Übertragungsfehler; sie ist keine unabhängige Herausgebersignatur.
Nur Archive aus dem vertrauenswürdigen Projekt-Release installieren. Ein lokales Archiv darf
nicht aus einer unbekannten Quelle stammen.

Bei einem Domainwechsel zuerst ausstehende Dokumente synchronisieren und benötigte lokale
Aufnahmen transkribieren. Browser speichern Daten pro Origin und Konto; neue Domain bedeutet
neuen Browser-Speicher. Kamera neu einrichten und benötigte Modelle im Browser laden. Alte Adresse
erst abschalten, wenn alle dort benötigten gerätelokalen Inhalte verarbeitet sind.

## 7. Release erstellen (Entwicklung, nicht VPS)

GitHub Actions (`.github/workflows/release.yml`) erstellt ausschließlich das native Linux-ARM64-Paket.
Der Build verwendet eine festgelegte Node-LTS-Version (`deployment/native/NODE_VERSION`),
`pnpm@10.28.0` und das Lockfile. Native Module werden auf Oracle Linux 8 gebaut und das
Archiv in frischen Oracle-Linux-8/9/10-Containern mit echtem Backend, Datenbank, Konto,
Sicherung und Wiederherstellung geprüft. Docker ist dabei nur Build-/Testwerkzeug in CI.
Die JavaScript-Actions laufen seit 1.4.2 unter Node 24; das ändert weder die App-Laufzeit
Node 22 noch die im nativen Paket gebündelte Version aus `NODE_VERSION`.

### Prüfen und veröffentlichen

1. Im Repository die Version in `package.json`, `apps/server/package.json`,
   `apps/web/package.json` und `packages/shared/package.json` angleichen. Für diesen Stand
   ist `1.4.9` vorgesehen. Docker-Label, Compose und Dokumentation mitführen.
2. Änderungen committen und `git push origin main` ausführen. GitHub startet **Linux-Release**
   automatisch. Die Versionsprüfung läuft zuerst. Anschließend laufen Workflow-Prüfung,
   Browser-Tests, echte Würfelmodell-Inferenz in Chromium und der native ARM64-Build
   mit den drei Oracle-Linux-Prüfungen parallel. Ein manueller Lauf über **Run workflow**
   prüft ebenfalls, auch wenn ein Tag ausgewählt wurde. Beide Wege erzeugen Testartefakte.
3. Den erfolgreichen Lauf für den gewünschten Commit unter **Actions → Linux-Release**
   öffnen. Der Job **ready** zeigt in der Zusammenfassung den Git-Befehl mit der vollständigen
   Commit-ID. Nach Freigabe und Klärung der Lizenzpflichten diesen Befehl lokal im Repository
   ausführen. So bleibt der Tag an den geprüften Stand gebunden, auch wenn `main` inzwischen
   weitere Commits enthält. Nur eine freie Version verwenden. Den fehlerhaften Tag `v1.4.8`
   auf Commit `1daa923` mit Paketversion `1.4.7` bestehen lassen.
4. Der Tag-Push startet **Linux-Release** erneut. Bei einer Abweichung nennt der erste Job
   die Paketversion und den erwarteten Tag. Nur ein erfolgreicher Tag-Push-Lauf kann
   **publish** ausführen. Dieser kontrolliert das Tag-Ziel vor dem Upload und vor der Freigabe.

Erst wenn Workflow-Validierung, ARM64-Build, Smoke-Tests, der UI-Testworkflow und der Test mit den echten ONNX-Gewichten erfolgreich sind und Archiv und Prüfsumme vollständig
im Entwurf liegen, veröffentlicht der Workflow das GitHub-Release. Die automatisch angebotenen
Dateien **Source code (zip/tar.gz)** sind keine installierbaren Linux-Pakete. Vor jedem neuen Release die Versionen der Paketmanifeste und die Dokumentation
angleichen, die gebündelte Node-Version sicherheitsbezogen pflegen und die Checks wiederholen.

## 8. Fehlerbehebung

| Problem | Prüfen |
| --- | --- |
| `systemctl --user` nicht erreichbar | Direkte SSH-Anmeldung als Dienstbenutzer; `loginctl enable-linger` und Benutzersitzung |
| Port belegt | `ss -ltnp`, Konfiguration ändern, `restart`, Nginx-Ziel anpassen |
| Dienst startet nicht | `./wuerfelchronist logs`, Speicher/Platz, Release-Architektur und native Module |
| Nginx 502 | `./wuerfelchronist status`, beim vorhandenen VPS `curl http://127.0.0.1:3200/api/health`, Nginx-Logs, SELinux; bei Neuinstallation den ausgegebenen Port verwenden |
| 413 bei Import | Nginx `client_max_body_size 20m`; auch die App begrenzt Requests auf 20 MiB |
| Login-/Kamera-/Mikrofonfehler | Gültiges HTTPS, Browser-Berechtigungen, Konto prüfen |
| Passwort vergessen | `./wuerfelchronist passwort NAME` |
| Modell fehlt | `./wuerfelchronist modelle`, anschließend Browser-Download abschließen |
| Release enthält nur Source Code | Tag-Lauf von `Linux-Release` einschließlich UI- und Würfelmodellprüfung sowie ARM64-Archiv und Prüfsumme prüfen; keine Source-Archive an `update` übergeben |
| Nach Update alte Oberfläche | Offene Arbeit speichern, alle Tabs und installierte App-Fenster schließen, App erneut öffnen; Browserdaten erhalten |

Der Shell-Regressionstest prüft Installation, Portwechsel, Sicherung, Update und den Rückwechsel
bei einem Startfehler mit Testdoubles. Der native Build von **1.4.9** und seine Oracle-Linux-Matrix
werden beim Tag-Lauf geprüft. Ergebnisse eines früheren Tags gelten nicht als Freigabe für
1.4.9. Den vollständigen aktuellen Prüfstand und offene Nachweise dokumentiert
[HANDOVER.md](HANDOVER.md). Der Nutzer hatte seine vorhandene Installation mit Nginx und HTTPS
bestätigt; Version 1.4.9 wurde hier nicht auf seinem VPS installiert oder veröffentlicht.
Kamera- und Audio-Praxistests mit den tatsächlich verwendeten Geräten bleiben zusätzlich erforderlich.
