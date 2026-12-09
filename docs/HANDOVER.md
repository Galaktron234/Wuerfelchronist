# Übergabe: Würfelchronist (Stand 09.12.2026, 15:00 UTC)

Diese Übergabe ist für das Modell, das die Arbeit übernimmt. Bitte zuerst ganz lesen.

## Nutzer und Regeln

- Der Nutzer heißt Galaktron234 und schreibt Deutsch. Antworte auf Deutsch, kurz und in ganzen Sätzen.
- Arbeitsweise: erst ein Plan, dann gibt der Nutzer jeden Schritt mit „los“ frei. Erst danach entwickeln.
- Grundsatz: Das Tool schlägt vor und schreibt nichts vor. Alles muss während des Spiels leicht änderbar sein.
- Keine KI-Funktionen, die Texte erzeugen oder zusammenfassen. Lokale Erkennung wie die Transkription oder die Würfelkamera ist in Ordnung.
- Jede Commit-Nachricht endet mit einer Co-Authored-By-Zeile für das Modell, das committet.
- **Push:** Der Nutzer möchte jetzt, dass nach https://github.com/Galaktron234/Wuerfelchronist.git gepusht wird. Am 09.12. war sein GitHub-Konto noch nicht mit Claude verknüpft (`add_repo` meldete „link your GitHub account“). Er wurde gebeten, GitHub zu verbinden. Bis heute wurde noch nie gepusht.

## Wo der Code liegt

- Arbeitskopie im alten Container: `/home/user/sl-zentrale`. Ein neuer Container hat sie nicht.
- Gespiegelt im Projektordner: `/mnt/project-files/sl-zentrale/` (ohne node_modules) und `/mnt/project-files/sl-zentrale.bundle`, ein Git-Bundle mit der ganzen Historie.
- Wiederherstellen: `git clone /mnt/project-files/sl-zentrale.bundle sl-zentrale && cd sl-zentrale && pnpm install`
- Letzte Commits:
  - `5d98043`, `2c95eb7`: Würfelkamera Schritt 2, Zwischenstand
  - `37c1db3`: Würfelkamera Schritt 1
  - `c83b78e`: Name Würfelchronist
  - `b2f5ffe`: M4 (Docker)

## Aufbau (Monorepo, pnpm)

- `packages/shared`: zod-Schemas und Regeln.
- `apps/server`: Fastify 5, better-sqlite3, läuft mit tsx. Liefert `apps/web/dist` aus.
- `apps/web`: React 19, Vite 7, Dexie (offline). Der Abgleich mit dem Server läuft über `lib/sync.ts`.
- `e2e`: Playwright. Der Kanal ist chrome; die Ergebnisse landen in `e2e/out`.
- Betrieb: Dockerfile, compose.yaml und Caddy. Anleitungen in `docs/INSTALLATION.md` und `docs/ANLEITUNG.md`.

Befehle:

- Unit-Tests: `pnpm -r test`. Zuletzt waren alle grün: shared 66, web 28, server 27.
- Typen prüfen: `pnpm -r typecheck`.
- e2e:
  1. Web bauen.
  2. Server mit frischer Datenbank starten: `cd apps/server && SLZ_WEB_ROOT=../web/dist SLZ_DATA_DIR=/tmp/frisch PORT=3000 node --import tsx src/main.ts`.
  3. Warten, bis der Server antwortet. Der Start dauert etwa 7 Sekunden.
  4. `npx playwright test -c e2e/playwright.config.ts` ausführen. Zuletzt waren alle 13 grün.
  - Die volle Reihe braucht eine frische Datenbank, weil m1 die Einrichtung testet.
  - Nach jedem Web-Build den Server neu starten. Sonst liefert er alte Dateien aus.

## Fertige Meilensteine

- M1 bis M4 sind fertig: Regeldaten, Optolith- und D&D-Beyond-Import, Abenteuer, Spieltisch, Kampf, Logbuch mit Audio und Transkription, Export und Druck, Docker und Sicherungen.
- Der Name ist Würfelchronist. Technische Kennungen wie `sl-zentrale` und `@slz` bleiben bewusst unverändert.
- Noch offen beim Nutzer:
  - echte Server-Installation
  - Probesitzung mit der Gruppe
  - Transkription mit echtem Audio testen

## Laufende Arbeit: Würfelkamera

Der Plan steht im Doc https://claude.ai/artifact/R2Ui43BCJt2DLGe14arF4T.

Entscheidungen des Nutzers:

- Es wird nur in eine Schale gewürfelt.
- Jeder Spieler hat Würfel in einer eigenen Farbe. Die Zuordnung per Farbe muss genau sein.
- DSA: Pro Wurf kommen 1, 2 oder 3 W20. Die App erkennt die Anzahl und füllt Wurf 1 bis 3 der Reihe nach, von links nach rechts.
- Jeder Wert braucht die Bestätigung des SL.
- Kamera: eine externe Webcam oder ein Handy als Webcam.
- Es gibt kein echtes Testmaterial. Getestet wird mit erzeugten Bildern.

Die vier Schritte:

1. **Kamera und Schale.** Fertig (`37c1db3`).
   - Code in `apps/web/src/lib/wuerfel/bild.ts` und `erkennung.ts`. Ohne OpenCV, in reinem TypeScript.
   - Ablauf: Leere Schale als Hintergrund. Eine schattenfeste Maske trennt die Würfel ab. Komponenten werden mit k-Means geteilt, die Anzahl ergibt sich aus der eingemessenen Würfelfläche.
   - `WurfErkenner` liefert die Ereignisse bewegung, wurf, leer und hand. Würfel, die schon lagen, markiert er mit `liegtNoch`.
   - Oberfläche: `apps/web/src/views/WuerfelKamera.tsx`, erreichbar über Helden → Reiter „Würfelkamera“.
   - Einstellungen liegen in localStorage `slz.wuerfelkamera`, der Hintergrund in Dexie meta.
   - Der e2e-Test `e2e/wuerfelkamera.spec.ts` ersetzt getUserMedia durch einen Canvas.
2. **Würfel registrieren und lesen.** Freigegeben, Logik fertig, die Oberfläche fehlt noch.
   - `lesen.ts`:
     - `musterAus` nimmt ein Muster von 32×32 Pixeln, gemessen als „Tinte“, also als Abweichung vom Median.
     - `drehungen` erzeugt 40 Winkel mal 5 Verschiebungen.
     - `lesen(gedreht, muster, seiten)` meldet „sicher“ nur, wenn alle Seiten angelernt sind, die Güte mindestens 0,75 und der Abstand mindestens 0,04 beträgt.
     - `anlernen` behält höchstens 4 Muster je Seite.
     - Rechenzeit: etwa 60 ms für die Drehungen und 100 ms für 120 Muster.
   - `farbe.ts`: Lab-Werte und Abstand. Die Helligkeit zählt nur mit dem Faktor 0,6.
   - `saetze.ts`:
     - `WuerfelSatz` speichert Spieler, heldId, Art, Anzahl, Bezeichnung, Lab-Farbe, Fläche und Muster.
     - `messungUebernehmen` übernimmt eine bestätigte Messung in den Satz.
     - `zuordnen` vergleicht Farbe und Größe. Ab einem Abstand über 32 gehört der Würfel niemandem. Sicher ist die Zuordnung bei einem Abstand bis 18 und mindestens 8 Vorsprung vor dem nächsten Satz.
     - `aehnlichePaare` warnt bei einem Farbabstand unter 15.
   - Dexie-Tabelle `wuerfelsaetze` (Store-Version 3). Sie bleibt nur auf dem Gerät.
   - Tests: `apps/web/test/wuerfellesen.test.ts`. Der Generator in `test/wuerfelbild.ts` zeichnet 5×7-Ziffern; 6 und 9 sind unterstrichen.
   - **Nächste Arbeit an Schritt 2:**
     - a) In `WuerfelKamera.tsx` einen Bereich „Würfel der Spieler“ anlegen:
       - Satz anlegen mit dem Feld Spieler (Datalist mit den Heldennamen aus den Dokumenten vom Typ `held`), dazu Art, Anzahl und Bezeichnung.
       - Liste der Sätze mit Farbpunkt (`labZuCss`) und „Seiten bekannt x/20“.
       - Warnungen aus `aehnlichePaare`.
       - Entfernen.
     - b) Anlernmodus für einen Satz:
       - Bei jedem `wurf`-Ereignis zeigt die App die Ausschnitte mit Zahlfeldern, die mit der Lesung vorbefüllt sind.
       - „Übernehmen“ ruft `messungUebernehmen` mit `musterAus(großesBild, w, art)` bei Winkel 0 auf.
       - Das große Bild kommt per `getImageData` vom Video in voller Auflösung. Als Kameraauflösung besser 1920×1080 anfordern.
     - c) Würfelprotokoll statt „Zuletzt erkannt“:
       - Neue Würfel (`!liegtNoch`) mit `zuordnen` einem Spieler zuordnen und mit `lesen(drehungen(...), satz.muster, SEITEN[art])` ablesen.
       - Pro Wurf nach Spieler gruppieren. Wert und Spieler sind änderbar, unsichere Angaben markiert.
       - „Bestätigen“ lernt nach: Muster und Farbe gehen in den bestätigten Satz.
     - d) Den e2e-Test erweitern: Die falsche Kamera muss die Zahlen gedreht zeichnen (`ctx.rotate`). Dann anlernen und ablesen prüfen.
     - e) Den W6 vorerst ebenfalls per Muster lesen. Augenzählen ist optional.
3. **Am Spieltisch.** Werte als Vorschlag in die Probe übernehmen: DSA Wurf 1 bis 3, dazu Initiative, Angriff und Schaden. Würfe ins Logbuch schreiben. Dafür muss die Kamera-Laufzeit aus der Seite in einen App-weiten Dienst oder Provider wandern.
4. **Alle D&D-Würfel.** W4 bis W12 und W100, dazu Vorteil und Nachteil.

## Projektnotizen

Die Entscheidungen stehen auch im Projektgedächtnis unter `projekt-entscheidungen.md`. Weitere Dokumente:

- Plan des Gesamttools: https://claude.ai/artifact/17bd5tZvZ4uBm93FNc5NeG
- Logo: https://claude.ai/artifact/FfpWTXURpTN2Sy3RRhBfu4
