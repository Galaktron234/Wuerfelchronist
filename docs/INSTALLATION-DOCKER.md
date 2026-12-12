# Optionale Docker-Installation auf Oracle Linux

> Standard für V1 ist die [native Installation mit Host-Nginx](INSTALLATION.md).
> Diese Anleitung gilt ausschließlich bei bewusst gewähltem Containerbetrieb.

**Version 1.4.6 (Release-Kandidat) · Dokumentationsstand: 12.12.2026.** Repository:
[Galaktron234/Wuerfelchronist](https://github.com/Galaktron234/Wuerfelchronist), Branch `main`.
Die Anleitung passt zum Docker-Setup im Repository und zu Oracle Linux 8, 9 und 10 auf
`x86_64` oder `aarch64`/ARM64. Docker führt diese Varianten in seiner
[Oracle-Linux-Anleitung](https://docs.docker.com/engine/install/oraclelinux/) auf.
Ein echter Start auf deinem VPS wurde durch die Dokumentationsprüfung nicht ersetzt.
Vor einer Veröffentlichung müssen die Workflows **Oberfläche – Navigation und Darstellung**
und **Würfelmodelle – echte Inferenz** sowie die nativen Linux-Builds erfolgreich sein.
Die Versionsangabe allein bestätigt diese Prüfungen nicht.
Den aktuellen Prüfstand für 1.4.6 und noch ausstehende Nachweise beschreibt
[HANDOVER.md](HANDOVER.md). Ergebnisse früherer Tags gelten nicht als Freigabe für diesen Stand.

## Aufbau und Wahl des Webservers

Der optionale Containerbetrieb besteht aus zwei Containern:

| Dienst | Aufgabe | Erreichbarkeit |
| --- | --- | --- |
| `app` | Fastify-Server, gebaute Oberfläche, SQLite und Regeldaten | Port 3000 ausschließlich im Compose-Netz |
| `caddy` | HTTPS, Zertifikate, HTTP-Weiterleitung, Kompression und Reverse Proxy | TCP 80/443; optional HTTP/3 über UDP 443 |

**Warum Caddy?** Für diese einzelne Web-App übernimmt Caddy Beschaffung und Erneuerung der
TLS-Zertifikate sowie die Weiterleitung von HTTP auf HTTPS direkt aus der Domainangabe.
Es ist damit wenig zusätzliche Zertifikatsverwaltung nötig. Caddy kann öffentliche Zertifikate
über unterstützte ACME-Anbieter beziehen; die Konfiguration legt sich nicht ausschließlich auf
Let's Encrypt fest. Siehe [Caddy: Automatic HTTPS](https://caddyserver.com/docs/automatic-https).

**Nginx ist ebenfalls möglich.** Die App hängt fachlich nicht von Caddy ab. Wenn auf dem VPS bereits
Nginx mit gepflegter HTTPS-Konfiguration läuft, kann er den Würfelchronisten zusätzlich bedienen.
Die [Nginx-Alternative weiter unten](#alternative-vorhandenen-nginx-auf-dem-vps-verwenden) beschreibt
das erforderliche Backend und die Header. Nginx unterstützt auch ein
[ACME-Modul](https://nginx.org/en/docs/http/ngx_http_acme_module.html); dessen Verfügbarkeit hängt
von der verwendeten Version und Paketierung ab. Oracle Linux verlangt keinen der beiden Proxys.

Die App verwendet im Container `node:22-bookworm-slim`, der Build pnpm `10.28.0`; Caddy verwendet
`caddy:2`. Auf dem VPS selbst brauchst du für diesen Betriebsweg weder Node.js noch pnpm.
Die folgenden Schritte beschreiben eine Neuinstallation von **Würfelchronist 1.4.6**.
Alle technischen Kennungen verwenden den
vollständigen Namen in ASCII-Schreibweise. Der Compose-Projektname ist `wuerfelchronist`,
das lokale Image `wuerfelchronist:1.4.6`, der Verwaltungsbefehl `wuerfelchronist`,
die Datenbank `daten/wuerfelchronist.db`. Konfigurationsvariablen beginnen mit
`WUERFELCHRONIST_`. Die früheren Entwicklungsstände werden nicht unterstützt.

Die Anleitung verwendet `~/Wuerfelchronist` als Installationsordner. Die Compose-Datei
legt den Projektnamen explizit fest, unabhängig vom Verzeichnisnamen. Benannte Caddy-Volumes
heißen standardmäßig `wuerfelchronist_caddy-daten` und `wuerfelchronist_caddy-config`.
Bei späteren Updates oder Umzügen muss der Datenordner `daten/` erhalten bleiben.
Bedienung und neue Oberfläche sind in der [Anleitung](ANLEITUNG.md) und im
[Gestaltungskonzept](DESIGN.md) beschrieben. Die Versionsangabe dokumentiert den Repository-Stand;
sie bestätigt keine bereits erfolgte Veröffentlichung oder Installation auf einem VPS.

## 1. Voraussetzungen prüfen

Benötigt werden Oracle Linux, SSH-Zugang mit `sudo`, eine Domain und ausgehender HTTPS-Zugriff zum
Laden von Code, Paketen und Images. DNS-A-Einträge müssen zur öffentlichen IPv4-Adresse zeigen;
einen AAAA-Eintrag nur setzen, wenn IPv6 auf dem VPS tatsächlich erreichbar ist.
`wuerfelchronist.example.org` in dieser Anleitung und in `.env.example` ist ein Platzhalter.

```sh
cat /etc/oracle-release
uname -m
free -h
df -h
sudo ss -ltnp
```

Für einen kleinen VPS mit lokalem Image-Build sind **2 vCPU, 4 GB RAM und mindestens 10 GB freier
Platz ein Planungswert**, keine gemessene Mindestanforderung. Build-Cache, Updates, Modelle und
Sicherungen benötigen zusätzlichen Platz. Der Build braucht mehr Reserven als die laufende App;
Bildauswertung und Transkription rechnen auf dem Browsergerät. Bei wenig RAM das Image auf einem
passenden Build-System für die Zielarchitektur bauen.

Prüfe mit `ss`, ob bereits Nginx, Apache, ein anderer Caddy oder ein Container TCP 80/443 verwendet.
Nutze in diesem Fall den vorhandenen Proxy oder plane dessen Umstellung bewusst; zwei Dienste
können dieselbe IP und denselben Port nicht gleichzeitig belegen.

## 2. Docker Engine und Compose installieren

Ist Docker bereits installiert und in Benutzung, prüfe zunächst `docker version` und
`docker compose version`. Installiere nicht parallel eine zweite Containerumgebung.
Für eine neue Docker-Installation gelten die
[offiziellen Oracle-Linux-Schritte](https://docs.docker.com/engine/install/oraclelinux/):

```sh
rpm -q docker-ce docker-ce-cli podman podman-docker runc
sudo dnf install -y dnf-plugins-core git
sudo dnf config-manager --add-repo https://download.docker.com/linux/oracle/docker-ce.repo
sudo dnf install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker run --rm hello-world
sudo docker compose version
```

`rpm` darf nicht installierte Pakete melden. Wenn Podman, ein altes Docker oder andere konfligierende
Pakete vorhanden sind, zuerst deren Container und Nutzung prüfen. Die offizielle Docker-Anleitung
nennt die zu entfernenden Konfliktpakete; entferne Podman oder `runc` nicht pauschal auf einem VPS,
auf dem darüber bereits andere Dienste laufen.

Bei der GPG-Abfrage den aktuell dokumentierten Fingerabdruck prüfen:
`060A 61C5 1B55 8A7F 742B 77AA C52F EB6B 621E 9F35`.

Die restlichen Beispiele verwenden `docker` ohne `sudo`. Dafür kannst du dein Administrationskonto
zur Docker-Gruppe hinzufügen und dich anschließend über SSH neu anmelden:

```sh
sudo usermod -aG docker "$USER"
```

Die Docker-Gruppe ermöglicht weitreichende Administration des Hosts. Alternativ verwendest du
weiterhin `sudo docker …`. Details stehen in den
[Docker-Nachinstallationsschritten](https://docs.docker.com/engine/install/linux-postinstall/).

## 3. Host- und Provider-Firewall einrichten

Für den Containerbetrieb TCP **80** und **443** freigeben. UDP **443** ist zusätzlich für HTTP/3
vorgesehen; ohne diese UDP-Freigabe funktioniert HTTPS weiterhin über TCP. Port **3000 wird nicht
öffentlich freigegeben**.

Wenn `firewalld` läuft, zuerst die Zone der öffentlichen Netzwerkschnittstelle bestimmen:

```sh
sudo firewall-cmd --state
sudo firewall-cmd --get-active-zones
```

Im folgenden Beispiel `public` durch diese Zone ersetzen. Nicht einfach eine vorhandene
Firewall-Konfiguration austauschen oder SSH-Regeln löschen.

```sh
WUERFELCHRONIST_FIREWALL_ZONE=public
sudo firewall-cmd --permanent --zone="$WUERFELCHRONIST_FIREWALL_ZONE" --add-service=http
sudo firewall-cmd --permanent --zone="$WUERFELCHRONIST_FIREWALL_ZONE" --add-service=https
sudo firewall-cmd --permanent --zone="$WUERFELCHRONIST_FIREWALL_ZONE" --add-port=443/udp
sudo firewall-cmd --reload
sudo firewall-cmd --zone="$WUERFELCHRONIST_FIREWALL_ZONE" --list-all
```

Läuft `firewalld` nicht, gelten die Regeln des bereits verwendeten Firewall-Systems; eine zweite
Firewall nicht blind daneben einschalten. Docker verwaltet außerdem Regeln für veröffentlichte
Containerports. Maßgeblich sind deshalb auch die tatsächlichen Portbindungen in `compose.yaml`;
der App-Port bleibt intern. Siehe [Docker und Firewalls](https://docs.docker.com/engine/network/packet-filtering-firewalls/)
und [Oracle Linux: Firewall-Zonen](https://docs.oracle.com/en/operating-systems/oracle-linux/9/firewall/firewall-ConfiguringfirewalldZones.html).

**Provider-Firewall:** Falls dein VPS-Anbieter eine zusätzliche Firewall hat, dort dieselben
Web-Ports zulassen. **Nur bei Oracle Cloud Infrastructure (OCI)** betrifft das insbesondere
Network Security Groups bzw. Security Lists des VCN. Für öffentliche Zugriffe IPv4-Quelle
`0.0.0.0/0`, TCP-Zielports 80/443; UDP 443 bei gewünschtem HTTP/3. Bei genutztem IPv6 auch die
entsprechenden IPv6-Regeln und die Erreichbarkeit prüfen. Oracle Linux als Betriebssystem allein
bedeutet nicht, dass der VPS bei OCI gehostet wird.

## 4. Repository und Domain einrichten

Auf dem VPS, für eine **neue** Installation:

```sh
cd ~
git clone https://github.com/Galaktron234/Wuerfelchronist.git
cd Wuerfelchronist
cp .env.example .env
vi .env
```

Bei einem privaten Repository brauchst du deinen vorhandenen Git-Zugang. Die Änderungen müssen
vorher im Repository angekommen sein. Alternativ kannst du auf deinem Entwicklungsrechner ein
Git-Bundle erstellen und auf den VPS übertragen:

```sh
git bundle create Wuerfelchronist.bundle main
```

Dort dann im gewünschten Elternordner klonen:

```sh
git clone --branch main ./Wuerfelchronist.bundle Wuerfelchronist
cd Wuerfelchronist
cp .env.example .env
vi .env
```

Die tatsächlich ausgewerteten Einstellungen in `.env` sind:

```dotenv
WUERFELCHRONIST_DOMAIN=wuerfelchronist.example.org
WUERFELCHRONIST_ZEITZONE=Europe/Berlin
WUERFELCHRONIST_SICHERUNG_STUNDE=3
```

Trage bei `WUERFELCHRONIST_DOMAIN` deine eigene Domain **ohne `https://` und ohne Pfad** ein. Mit der Zeitzone
und der Stunde von 0 bis 23 legst du den täglichen Sicherungszeitpunkt fest. Die obigen Werte
bedeuten 03:00 Uhr deutscher Ortszeit, einschließlich Sommer-/Winterzeit.

Konfiguration vor dem Start prüfen:

```sh
docker compose config --quiet
docker compose build --pull app
```

## 5. App starten und Administrator anlegen

Zuerst nur die App starten. In der Standardkonfiguration veröffentlicht sie keinen Host-Port,
und Caddy läuft bei dieser Neuinstallation noch nicht:

```sh
docker compose up -d --wait --wait-timeout 180 app
docker compose exec -it app wuerfelchronist konto admin "Spielleitung"
docker compose exec app wuerfelchronist konten
```

Das Passwort wird verdeckt abgefragt; mindestens zehn Zeichen. **Das erste Konto wird automatisch
Administrator.** Ein bestehendes Konto wird durch diesen Befehl nicht geändert. Weitere Konten
bekommen nur mit `--admin` Administratorrechte oder werden später in der Oberfläche verwaltet.

Der Server spielt die mitgelieferten Regeldaten beim Start ein. Der Healthcheck prüft
`/api/health`; bei einem langsamen Erststart die Logs ansehen und nötigenfalls länger warten.
Wenn du stattdessen die Web-Ersteinrichtung verwenden willst, halte sie bis zur Anlage des ersten
Kontos durch deine Zugriffsregeln privat. Der oben beschriebene CLI-Weg erledigt die Einrichtung
vor Veröffentlichung der Seite.

## 6. HTTPS mit Caddy veröffentlichen

Dieser Schritt gilt für den mitgelieferten Caddy. Für einen vorhandenen Host-Nginx stattdessen
die [Alternative](#alternative-vorhandenen-nginx-auf-dem-vps-verwenden) verwenden.

```sh
docker compose up -d caddy
docker compose ps
docker compose logs --tail=100 app caddy
```

Öffne jetzt deine Domain über HTTPS, zum Beispiel `https://wuerfelchronist.example.org` nach
Ersetzen des Platzhalters. Caddy übernimmt Zertifikate und Erneuerung, sobald DNS, erreichbare
Web-Ports und seine persistenten Volumes stimmen. Ein kurzer 502 während des App-Starts ist noch
kein Zertifikatsfehler; der App-Healthcheck und die Logs zeigen den Backendzustand.

Prüfen kannst du außerdem:

```sh
curl -fsS https://wuerfelchronist.example.org/api/health
```

Weitere Spielleiter-Konten werden unter **Einstellungen → Spielleiter-Konten** angelegt.
Kamera und Mikrofon werden auf dem jeweiligen Browsergerät freigegeben; an den VPS muss keine
Webcam angeschlossen werden.

### Regelwerke aktualisieren

```sh
docker compose exec app wuerfelchronist rules update
```

Der Befehl gleicht SRD und Optolith aus dem Image ab und lädt das DSA5-Bestiarium für die
private Runde. Mit `--offline` entfällt der Wiki-Abruf. Der Zwischenstand nach einem Abbruch
liegt in `daten/regelwiki-cache.db`. [Wiederaufnahme und Quellen](INSTALLATION.md#regelwerke-aktualisieren)

## 7. Sprach- und Würfelmodelle laden (optional)

```sh
docker compose exec app wuerfelchronist modelle
```

Der Befehl lädt die drei Sprachmodelle sowie die vortrainierten dieCamera-Würfelmodelle
nach `daten/modelle/` auf den Server. Mit `modelle sprache` oder `modelle wuerfel` nur
eine Gruppe laden. Die Würfelgewichte werden an einer festen Revision verifiziert. Die tatsächlichen Downloadgrößen stehen im Log; sie sind keine feste Speichergrenze.
Der Server stellt die Dateien anschließend unter derselben Domain bereit. Audioverarbeitung und
Sprechererkennung laufen auf dem Browsergerät, Audio wird dabei nicht zum VPS hochgeladen.

**Für Offline-Transkription reicht der Serverdownload allein nicht:** Öffne die Funktion auf dem
jeweiligen Browsergerät einmal mit Verbindung und lade die benötigten Modelle sowie die Laufzeit.
Auch die Web-App muss dort zunächst vollständig geladen und die gewünschten Dokumente abgeglichen
sein. Prüfe den geplanten Offlinebetrieb vor einem Spielabend. Die Würfelkamera benötigt keine Sprachmodelle. Ihre vortrainierte Erkennung lädt die dieCamera-
Gewichte und Klassenlisten (ca. 204 MB) separat beim ersten ruhigen Wurf im Browser; vorhandene Muster und
manuelle Eingabe funktionieren ohne diese Gewichte. Die globale Bibliothek aus Schema 2
benötigt keine zusätzlichen Bildmodelldateien. Siehe [Würfelmodelle](WUERFELMODELLE.md).

**Die Würfelkamera nutzt seit 1.4.2 ein zusätzliches W6-Modell.** Beim Update von 1.4.1 oder älter
`docker compose exec app wuerfelchronist modelle wuerfel` ausführen: Der Befehl ergänzt das
Modell und seine Klassenliste (ca. 20,6 MB) und prüft die vorhandenen Dateien. Die Modellrevision
bleibt gleich. Anschließend die Kamera auf jedem verwendeten Browsergerät einmal online öffnen
und den ergänzenden Download abschließen, bevor sie offline verwendet wird.

## Daten, SELinux und Sicherungen

| Speicherort | Inhalt | Durch `wuerfelchronist sichern` enthalten? |
| --- | --- | --- |
| `daten/wuerfelchronist.db` | Konten, Darstellungspräferenzen, synchronisierte Dokumente, Bibliothek, Regeldaten und gemeinsame Würfelmerkmale | Ja |
| `daten/sicherungen/` | Komprimierte Datenbankkopien | Hier werden neue Sicherungen abgelegt |
| `daten/modelle/` | Heruntergeladene Modelle | Nein; separat kopieren oder erneut laden |
| `.env` | Domain, Zeitzone und Betriebswerte | Nein |
| Compose-Volumes `caddy-daten`, `caddy-config` | Caddy-Zertifikate, Schlüssel und Zustand | Nein |
| Browsergerät | Audio, Kamerakalibrierung, Würfelsätze, lokale Wurfwarteschlange, offene Entwürfe und noch nicht abgeglichene Änderungen | Nein |

`compose.yaml` bindet `./daten:/daten:Z` und die Caddy-Datei mit `:ro,Z` ein. Die `Z`-Kennzeichnung
berücksichtigt SELinux für diese projektspezifischen Bind-Mounts. Der App-Einstieg richtet den
Datenordner ein, setzt dessen Besitzer auf `node:node` und startet den Server anschließend als
`node`. Verwende dafür keinen gemeinsam genutzten Home- oder Systemordner. SELinux muss für diesen
Aufbau nicht abgeschaltet werden. Bei Problemen zuerst `docker compose logs app caddy`,
`ls -Zd daten docker/Caddyfile` und die SELinux-Meldungen prüfen; siehe
[Docker: Bind-Mounts und SELinux](https://docs.docker.com/engine/storage/bind-mounts/).

### Regelmäßige Sicherung

Der Server erzeugt standardmäßig um **03:00 Uhr Europe/Berlin** eine konsistente SQLite-Sicherung.
Fehlt für den aktuellen Tag eine Sicherung, wird sie beim Start nachgeholt. Geplante Dateien heißen
`wuerfelchronist-JJJJ-MM-TT.db.gz`; manuelle Sicherungen enthalten zusätzlich `-HHMMSS`.
Behalten werden **14 unterschiedliche Sicherungstage**, jeweils einschließlich der manuellen
Dateien dieser Tage. Das entspricht bei Ausfalltagen nicht zwingend 14 Kalendertagen.

```sh
docker compose exec app wuerfelchronist sichern
docker compose exec app wuerfelchronist sicherungen
```

Admins können Sicherungen auch unter **Einstellungen → Sicherungen auf dem Server** anlegen und
herunterladen. Kopiere sie regelmäßig außerhalb des VPS. Sichere `.env` und gegebenenfalls die
Caddy-Volumes mit deinem vorhandenen Server-Backup gesondert. Ein laufendes SQLite-Datenbankfile
nicht als Ersatz für die konsistente Sicherung einfach kopieren. Für eine komplette Kopie von
`daten/` die App vorher stoppen oder ein geeignetes konsistentes Snapshot-Verfahren verwenden.

Die Datensicherung in der Web-Oberfläche exportiert Dokumente und eigene Bibliothekseinträge;
sie ersetzt keinen Export von lokalem Audio oder Kameramustern. Fertige Transkripte und bereits
protokollierte Würfelwerte gehören dagegen zu den synchronisierten Dokumenten.

### Wiederherstellen

Dateinamen aus `wuerfelchronist sicherungen` auswählen und die Beispieldatei im folgenden Befehl ersetzen.
Eine extern abgelegte Sicherung vorher in `daten/sicherungen/` kopieren. Im **bestehenden
Installationsordner** arbeiten:

```sh
docker compose exec app wuerfelchronist sichern
docker compose stop app
docker compose run --rm --no-deps app wuerfelchronist sicherungen
docker compose run --rm --no-deps app wuerfelchronist wiederherstellen wuerfelchronist-2026-12-09.db.gz
docker compose up -d --wait --wait-timeout 180 app
```

Erst nach erfolgreichem Wiederherstellen weitergehen. Falls die App bereits ausgefallen ist,
kann die zusätzliche Sicherung im ersten Schritt entfallen. Während die App steht, liefert der
Proxy vorübergehend keinen nutzbaren Backenddienst.

Die bisherige Datenbank bleibt unter `daten/wuerfelchronist.db.vor-wiederherstellung-…` erhalten.
Der Server setzt eine neue Datenstandskennung; Browser gleichen Dokumente und Bibliothek erneut
ab. Lokale, noch ausstehende Änderungen werden dabei wieder zur Synchronisierung angeboten;
bei Konflikten entscheidet der Nutzer. Browserlokales Audio und Kameramuster werden durch diese
Server-Wiederherstellung nicht wiederhergestellt.

## Verwaltung im Terminal

Alle Befehle im Installationsordner mit `docker compose exec app wuerfelchronist …` ausführen. Für die
Passworteingabe `docker compose exec -it app wuerfelchronist …` benutzen.

| Befehl | Wirkung |
| --- | --- |
| `wuerfelchronist konto BENUTZERNAME "Anzeigename" [--admin]` | Konto anlegen; das erste wird Administrator |
| `wuerfelchronist passwort BENUTZERNAME` | Passwort setzen, Login-Sperre aufheben und bestehende Sitzungen abmelden |
| `wuerfelchronist konten` | Konten auflisten |
| `wuerfelchronist sichern` | Konsistente Datenbanksicherung anlegen |
| `wuerfelchronist sicherungen` | Vorhandene Sicherungen anzeigen |
| `wuerfelchronist wiederherstellen DATEI` | Sicherung einspielen, ausschließlich bei gestoppter App |
| `wuerfelchronist rules update [--offline]` | Regeldaten beider Systeme abgleichen |
| `wuerfelchronist modelle` | Modelle auf den Server laden |

Nach fünf falschen Passwörtern ist ein Konto 15 Minuten gesperrt. Ein Admin bzw. der CLI-Befehl
`wuerfelchronist passwort` kann die Sperre durch ein neues Passwort aufheben.

## Aktualisieren

1.4.6 verwendet das Kontotheme als Standard und speichert Ausnahmen einzeln im Abenteuer.
Das Docker-Image verwendet Node 22.

Für **1.4.6** zunächst die erfolgreichen UI- und Würfelmodellprüfungen des vorgesehenen
Repository-Stands prüfen. Die native Release-Pipeline veröffentlicht weiterhin erst nach allen
Prüfungen und vier vollständigen Dateien: AMD64-/ARM64-Archiv sowie jeweils die SHA-256-Datei.
Ein Docker-Build aus `main` wartet nicht automatisch auf diese Release-Freigabe.

Im **bisherigen Installationsordner und Compose-Projekt** ausführen:

```sh
git status --short
docker compose exec app wuerfelchronist sichern
git pull --ff-only origin main
docker compose build --pull app
docker compose pull caddy
docker compose up -d --wait --wait-timeout 180
docker compose logs --tail=100 app caddy
```

Bei einem Update der Würfelkamera von 1.4.1 oder älter anschließend einmal
`docker compose exec app wuerfelchronist modelle wuerfel` ausführen.
Eigene Änderungen vor `git pull` klären. Der Build muss erfolgreich sein, bevor die neuen Container
starten. Datenbankanpassungen werden beim App-Start ausgeführt. `build --pull` prüft das Basisimage,
`pull caddy` das Proxy-Image; ein gewöhnliches `up --build` aktualisiert nicht automatisch alle
bereits vorhandenen Images. Bei Bundle-Übertragung kann der Pull-Schritt stattdessen beispielsweise
`git pull --ff-only ../Wuerfelchronist.bundle main` lauten.

Daten und Caddy-Volumes bleiben bei normalen Containerneustarts erhalten. `docker compose down -v`
würde benannte Volumes löschen und gehört nicht zu diesem Updateablauf. Wer die Nginx-Alternative
verwendet, behält deren zusätzliche `-f`-Optionen bei und aktualisiert/startet nur `app`.

Version 1.4.6 verwendet wie 1.4.0 bis 1.4.4 **SQLite-Schema 3** für kontogebundene Themes und den ausdrücklichen
Abenteuer-Override. Beim Wechsel von 1.4.0 bis 1.4.4 gibt es keine zusätzliche Migration. Versionen
1.2.0/1.3.0 bringen Schema 2 mit; ältere 1.0.x-/1.1.0-Stände werden zunächst von Schema 1 auf 2
und anschließend auf 3 migriert. Bestehende Konten und Abenteuer
bleiben erhalten. Die Sicherung vor dem Update aufbewahren: Für eine Rückkehr zu 1.3.0 oder
älter werden sowohl das alte Image als auch die Vorab-Sicherung benötigt. Das alte Programm
kann Schema 3 nicht öffnen. Die Rückkehr-Sicherung mit dem Verwaltungsbefehl des alten Images
einspielen; der Wiederherstellungsbefehl aus 1.4.6 migriert ältere Sicherungen erneut auf Schema 3.

Die Navigation nutzt `#/…`-Adressen und benötigt keine zusätzlichen Nginx-Rewrite-Regeln.
Nach dem Update offene Arbeit speichern, alle App-Tabs und App-Fenster schließen und erneut
öffnen, damit der neue Offline-Appcache aktiv wird. Browserdaten erhalten: Darin liegen lokale
Entwürfe, Aufnahmen und Kameraeinstellungen.

## Domain wechseln

Vorher auf der alten Adresse ausstehende Dokumente synchronisieren. Lokale Aufnahmen bei Bedarf
in Text umwandeln und diesen synchronisieren; **„Alles abgeglichen“ überträgt kein lokales Audio,
keine persönlichen Kameramuster und keine Gerätewarteschlange**. Der Browser speichert diese Daten pro Origin
und Konto, daher stehen sie auf einer neuen Domain nicht automatisch bereit.

Dann DNS für die neue Domain einrichten, `WUERFELCHRONIST_DOMAIN` in der bestehenden `.env` ändern und mit
`docker compose up -d caddy` den Caddy-Dienst aktualisieren. Bei eigenem Nginx stattdessen dessen
Domain- und Zertifikatskonfiguration anpassen. Auf der neuen Adresse anmelden, Dokumente laden,
Kamera neu einrichten und benötigte Modelle im Browser laden. Die alte Adresse erst aufgeben,
wenn die benötigten gerätelokalen Inhalte verarbeitet wurden.

## Alternative: vorhandenen Nginx auf dem VPS verwenden

Dieser Abschnitt setzt einen **bereits betriebenen Host-Nginx mit gültigem HTTPS-Zertifikat und
eingerichteter Erneuerung** voraus. Für eine Nginx-Neuinstallation siehe die
[Oracle-Anleitung](https://docs.oracle.com/en/learn/ol-nginx/) und die
[Nginx-Dokumentation](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).
Die mitgelieferte Compose-Variante verwendet Caddy; die folgende Alternative ersetzt dessen öffentliche Rolle.

Erstelle neben `compose.yaml` eine eigene Datei `compose.nginx.local.yaml`:

```yaml
services:
  app:
    ports:
      - "127.0.0.1:3200:3000"
```

Der App-Port ist damit am Loopback-Interface unter **127.0.0.1:3200** erreichbar; im Container
bleibt er 3000. Das Beispiel entspricht dem bereits verwendeten Nginx-Ziel. Bei einem Nginx **im Container**
zeigt `127.0.0.1` auf diesen Container; dafür ist stattdessen ein gemeinsam eingerichtetes
Container-Netz erforderlich. Die folgende Vorlage gilt ausdrücklich für Host-Nginx.

```sh
docker compose stop caddy
docker compose -f compose.yaml -f compose.nginx.local.yaml config --quiet
docker compose -f compose.yaml -f compose.nginx.local.yaml up -d --wait --wait-timeout 180 app
```

Bei allen weiteren Verwaltungs-, Update- und Wiederherstellungsbefehlen in diesem Modus dieselben
beiden `-f`-Optionen verwenden. Caddy nicht zusätzlich starten. Der Administrator kann wie oben
angelegt werden, bevor der neue Nginx-VHost aktiviert wird.

Ergänze im bestehenden **HTTPS-Serverblock für deine Domain** die folgenden Einstellungen. Eine
bereits vorhandene `location /` entsprechend ersetzen, keinen zweiten gleichnamigen Block anlegen:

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

Die 20 MiB entsprechen dem App-Limit; Nginx soll größere, für die App gültige Importe nicht schon
mit seinem Standardlimit abweisen. Diese Header-Vorlage setzt Nginx als direkt erreichbaren
öffentlichen Proxy voraus. Bei einem vorgeschalteten CDN oder Load Balancer dessen vertrauenswürdige
Proxy-Adressen separat korrekt konfigurieren. Die App vertraut im Docker-Betrieb den Forwarded-Headern,
daher bleibt ihr Backend-Port intern bzw. auf Loopback beschränkt.

Die von der App gesendeten `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy` und
`Cross-Origin-Resource-Policy` durchreichen. Sie werden für die Browser-Transkription benötigt.
Zertifikate, Erneuerung, HTTP-zu-HTTPS-Weiterleitung und gegebenenfalls HSTS bleiben Teil deiner
bestehenden Nginx-Konfiguration.

Bei SELinux `Enforcing` benötigt Host-Nginx die Berechtigung, zum Backend zu verbinden:

```sh
sudo setsebool -P httpd_can_network_connect 1
sudo nginx -t
sudo systemctl reload nginx
```

Diese Freigabe ist ein Host-Nginx-Schritt, kein zusätzlicher Schritt für den mitgelieferten
Caddy-Container. Hintergrund:
[NGINX als Reverse Proxy unter SELinux](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/deploying_web_servers_and_reverse_proxies/setting-up-and-configuring-nginx_deploying-web-servers-and-reverse-proxies).

## Lokal ausprobieren

Für lokale Entwicklung sind die Befehle im [README](../README.md#entwicklung) vorgesehen.
Für das Docker-Setup kannst du auf dem **lokalen Rechner** `WUERFELCHRONIST_DOMAIN=localhost` setzen und
zuerst App und Konto, danach Caddy wie oben starten.

Caddy verwendet dann eine lokale CA. Deren öffentliches Stammzertifikat lässt sich exportieren:

```sh
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./wuerfelchronist-local-ca.crt
```

Dieses Zertifikat auf dem Browsergerät im passenden Vertrauensspeicher installieren. Der Caddy-
Container kann den Vertrauensspeicher des Macs, Windows-Rechners oder Browsers nicht automatisch
ändern. Erst mit korrekt vertrautem HTTPS Kamera, Mikrofon und PWA testen; eine weggeklickte
Zertifikatswarnung ist dafür kein verlässlicher Ersatz. `localhost` bezeichnet stets das Gerät,
auf dem der Browser läuft, nicht den entfernten VPS. Die
[Caddy-Anleitung für lokales HTTPS mit Docker](https://caddyserver.com/docs/running#local-https-with-docker)
beschreibt die jeweiligen Vertrauensspeicher.

## Fehlersuche

| Problem | Prüfen |
| --- | --- |
| Seite nicht erreichbar | DNS A/AAAA, öffentliche IP, Provider-Firewall, aktive Host-Zone und `docker compose ps` |
| Port ist belegt | `sudo ss -ltnp`; vorhandenen Proxy verwenden oder Portkonflikt gezielt auflösen |
| Kein Zertifikat | `docker compose logs --tail=100 caddy`; DNS, TCP 80/443, ACME-Erreichbarkeit, Caddy-Datenvolume |
| 502 / App nicht gesund | `docker compose logs --tail=100 app`; Regeldatenimport, RAM, freier Speicher, Datenrechte |
| Build wird beendet | RAM/Swap und freien Platz prüfen; das Image gegebenenfalls auf einem anderen Build-System erstellen |
| SELinux-/Dateirechtefehler | `ls -Zd daten docker/Caddyfile`, Mountoptionen `:Z`/`:ro,Z` und konkrete AVC-Meldung prüfen |
| Passwort vergessen | `docker compose exec -it app wuerfelchronist passwort BENUTZERNAME` |
| Modelle fehlen | `docker compose exec app wuerfelchronist modelle`, danach den Download im jeweiligen Browsergerät abschließen |
| Kamera/Mikrofon fehlt | Gültiges HTTPS und Browserfreigabe auf dem Endgerät prüfen; die Webcam gehört zum Browsergerät |
| Login über HTTP funktioniert nicht | HTTPS verwenden; Produktions-Cookies sind absichtlich `Secure` |
| 413 bei Nginx-Import | `client_max_body_size 20m`; auch die App begrenzt Requests auf 20 MiB |
| Daten nach Pfadwechsel scheinbar weg | Alten `daten/`-Ordner, bisherigen Compose-Projektnamen und dessen Volumes prüfen |

`restart: unless-stopped` startet beendete Container erneut. Ein bloßer Status `unhealthy` löst
damit keinen automatischen Neustart aus; in diesem Fall zuerst die Ursache in den Logs prüfen.
