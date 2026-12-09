# Würfelchronist installieren (Oracle Linux, Docker)

Diese Anleitung bringt den Würfelchronisten auf einen eigenen Server mit HTTPS unter deiner Domain,
zum Beispiel `pnp.corporate-esports-challenge.de`. Sie gilt für Oracle Linux 8, 9 und 10, auch in
der Oracle Cloud (x86 oder ARM/Ampere).

Am Ende laufen zwei Container:

- **app**: der Würfelchronist (Server und Oberfläche). Daten liegen im Ordner `daten/` neben der
  `compose.yaml`.
- **caddy**: nimmt HTTPS-Anfragen an und holt das Zertifikat von Let's Encrypt selbst.

## Was du brauchst

- Einen Server mit Oracle Linux, SSH-Zugang und `sudo`.
- 1 CPU und 1 GB RAM genügen; 2 GB RAM sind beim ersten Bauen des Images angenehmer. Speicherplatz:
  etwa 2 GB für Images, dazu die Daten (die Datenbank ist anfangs etwa 17 MB groß, jede Sicherung
  etwa 5 MB).
- Einen DNS-Eintrag (A-Record) für deine Domain, der auf die öffentliche IP des Servers zeigt.
- Freie Ports 80 und 443.

## 1. Docker installieren

Nach der offiziellen Docker-Anleitung für Oracle Linux
(<https://docs.docker.com/engine/install/oraclelinux/>):

```sh
# Podman und alte Docker-Pakete entfernen (darf "nicht installiert" melden)
sudo dnf remove docker docker-client docker-client-latest docker-common docker-latest \
  docker-latest-logrotate docker-logrotate docker-engine podman runc

sudo dnf -y install dnf-plugins-core git
sudo dnf config-manager --add-repo https://download.docker.com/linux/oracle/docker-ce.repo
sudo dnf install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker

# Damit du docker ohne sudo nutzen kannst (danach einmal ab- und wieder anmelden)
sudo usermod -aG docker $USER
```

Fragt `dnf` nach dem GPG-Schlüssel, muss der Fingerabdruck
`060A 61C5 1B55 8A7F 742B 77AA C52F EB6B 621E 9F35` lauten.

## 2. Ports öffnen

Auf dem Server (firewalld):

```sh
sudo firewall-cmd --permanent --add-service=http --add-service=https
sudo firewall-cmd --permanent --add-port=443/udp
sudo firewall-cmd --reload
```

**Oracle Cloud zusätzlich:** In der Cloud-Konsole unter *Networking → Virtual Cloud Networks →
dein VCN → Security Lists* (oder in der Network Security Group der Instanz) zwei Ingress-Regeln
anlegen: Quelle `0.0.0.0/0`, TCP, Zielport `80` und `443`. Ohne diese Regeln kommt nichts an,
auch wenn firewalld offen ist.

## 3. Code holen und einrichten

Aus deinem Git-Repository (nachdem du den Code gepusht hast):

```sh
git clone https://github.com/<du>/sl-zentrale.git
cd sl-zentrale
```

Oder ohne GitHub aus der Bundle-Datei `sl-zentrale.bundle` (vorher per `scp` hochladen):

```sh
git clone sl-zentrale.bundle sl-zentrale
cd sl-zentrale
```

Domain eintragen:

```sh
cp .env.example .env
nano .env        # SLZ_DOMAIN=pnp.corporate-esports-challenge.de
```

## 4. Starten

```sh
docker compose up -d --build
```

Das erste Bauen dauert einige Minuten. Danach prüfen:

```sh
docker compose ps            # app sollte "healthy" sein
docker compose logs -f app   # Strg+C beendet die Anzeige
```

Im Log steht beim ersten Start, dass die Regeldaten eingespielt wurden (SRD 5.2.1 und Optolith)
und dass die erste Sicherung angelegt ist.

## 5. Erstes Konto anlegen

Öffne `https://<deine-domain>` im Browser. Beim allerersten Aufruf erscheint **„Einrichten“**:
Das Konto, das du dort anlegst, wird Administrator. Mach das direkt nach dem Start,
denn bis dahin könnte das jeder tun, der die Adresse kennt.

Alternativ legst du das erste Konto im Terminal an, bevor die Seite erreichbar ist:

```sh
docker compose exec -it app slz konto galak "Galak"
```

Weitere Spielleiter legst du danach in der App unter **Einstellungen → Spielleiter-Konten** an.

## 6. Sprachmodelle für die Transkription laden (optional)

Für Logbuch-Transkript und Sprechererkennung braucht der Browser drei Modelle (zusammen etwa
110 MB). Der Server lädt sie einmal und liefert sie danach selbst aus; das Audio verlässt dein Gerät nie.

```sh
docker compose exec app slz modelle
```

## Verwaltung im Terminal

Alle Befehle laufen im Container mit `docker compose exec app slz …`:

| Befehl | Wirkung |
| --- | --- |
| `slz konto <name> "<Anzeigename>" [--admin]` | Konto anlegen (Passwort wird abgefragt, dafür `exec -it`) |
| `slz passwort <name>` | Passwort neu setzen; hebt auch eine Login-Sperre auf |
| `slz konten` | Konten auflisten |
| `slz sichern` | Sicherung sofort anlegen |
| `slz sicherungen` | Sicherungen auflisten |
| `slz wiederherstellen <datei>` | Sicherung einspielen (siehe unten) |
| `slz modelle` | Sprachmodelle laden |

Nach 5 falschen Passwörtern ist ein Konto 15 Minuten gesperrt. `slz passwort` oder ein Admin in
den Einstellungen hebt die Sperre sofort auf.

## Sicherungen

- Jede Nacht um 3 Uhr (einstellbar in `.env`: `SLZ_SICHERUNG_STUNDE`) legt der Server eine
  komplette Sicherung der Datenbank an: `daten/sicherungen/wuerfelchronist-JJJJ-MM-TT.db.gz`.
- Aufgehoben werden die Sicherungen der letzten 14 Tage.
- War der Server nachts aus, sichert er beim nächsten Start.
- In der App sieht ein Admin die Sicherungen unter **Einstellungen → Sicherungen auf dem Server**,
  kann sofort sichern und jede Sicherung herunterladen.

**Bitte kopiere regelmäßig eine Sicherung auf ein anderes Gerät**, denn wenn der Server
ausfällt, sind auch seine Sicherungen weg. Von deinem Rechner aus:

```sh
scp '<server>:~/sl-zentrale/daten/sicherungen/*.db.gz' ./wuerfelchronist-sicherungen/
```

### Wiederherstellen

```sh
cd ~/sl-zentrale
docker compose exec app slz sicherungen                      # gewünschte Datei aussuchen
docker compose stop app
docker compose run --rm app slz wiederherstellen wuerfelchronist-2026-12-09.db.gz
docker compose up -d
```

Die bisherige Datenbank bleibt als `daten/sl-zentrale.db.vor-wiederherstellung-…` liegen.
Browser, die danach wieder online gehen, gleichen sich mit dem zurückgespielten Stand ab; was sie
seit der Sicherung offline geändert haben, laden sie erneut hoch.

## Aktualisieren

```sh
cd ~/sl-zentrale
git pull                       # bzw. neue Bundle-Datei: git pull ../sl-zentrale.bundle main
docker compose up -d --build
docker image prune -f          # alte Images aufräumen
```

Datenbank-Änderungen spielt der Server beim Start selbst ein. Vor größeren Updates schadet ein
`docker compose exec app slz sichern` nicht.

## Domain ändern

`SLZ_DOMAIN` in `.env` ändern, DNS-Eintrag anlegen, dann `docker compose up -d`. Caddy holt das
neue Zertifikat selbst. Die Browser müssen sich unter der neuen Adresse einmal neu anmelden; ihre
lokalen Daten liegen pro Adresse, darum vorher auf dem alten Gerät abgleichen lassen
(„Alles abgeglichen“).

## Lokal ausprobieren

Auf einem Rechner mit Docker: in `.env` `SLZ_DOMAIN=localhost` setzen und
`docker compose up -d --build`. Dann `https://localhost` öffnen; Caddy nutzt ein eigenes,
lokales Zertifikat, das der Browser einmal als unsicher meldet.

## Fehlersuche

| Problem | Lösung |
| --- | --- |
| Seite nicht erreichbar | `docker compose ps`; Ports 80/443 in firewalld **und** in der Oracle-Cloud-Security-List offen? |
| Kein Zertifikat | `docker compose logs caddy`; zeigt der DNS-Eintrag auf die richtige IP? Port 80 muss für Let's Encrypt erreichbar sein. |
| app startet neu | `docker compose logs app` |
| „Berechtigung verweigert“ für `daten/` (SELinux) | Die `compose.yaml` setzt `:Z` für die Ordner; sonst `sudo chcon -Rt container_file_t daten` |
| Passwort vergessen | `docker compose exec -it app slz passwort <name>` |
| Transkription meldet fehlende Modelle | `docker compose exec app slz modelle` |
