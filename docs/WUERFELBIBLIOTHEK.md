# Globale Würfelbibliothek – Architektur und Ausbauplan

Würfelchronist 1.2.0 · Merkmalsformat 1 · Stand 10.12.2026

## Ziel und Architektur

Ein gemeinsam gepflegter Bestand unterstützt alle Spielleiter derselben Installation. Es wird
kein Video zum Server gestreamt, kein GPU-Dienst betrieben und kein persönlicher Würfelsatz geteilt.

```text
Kamera → lokaler Hintergrundabzug und Silhouette → persönlicher Mustervergleich
                                                    │ bei unsicherer/fehlender Vorlage
                                                    ↓
                                          gemeinsamer Merkmalsvergleich (Browser)
                                                    ↓
                                          Wertvorschlag → menschliche Bestätigung
                                                    │ gesondertes Opt-in
                                                    ↓
          Vorschau → POST /api/wuerfelmuster → Prüfwarteschlange (SQLite)
                                                    ↓ Admin-Freigabe
          Offline-Cache ← GET /api/wuerfelmuster ← versionierter gemeinsamer Bestand
```

Die persönliche Zuordnung verwendet weiter Farbe, Größe und Kamera-Kalibrierung. Die globale
Bibliothek schlägt nur den Wert für eine bekannte/ausgewählte Würfelart vor. Die automatische
Erkennung des Würfeltyps sowie beliebiger Schriftarten ist nicht Bestandteil dieses Ausbaus.

## Datenvertrag und Datenschutz

Ein Beitrag besteht aus genau `format`, `art`, `wert`, `merkmal`. Format 1 verwendet 256 ganze
Zahlen (16 × 16, -127 bis 127). Die lokale Extraktion verwendet nur eine erodierte erkannte
Silhouette, normalisiert Helligkeit und Kontrast, verdichtet die 32 × 32-Vorlage und quantisiert
sie. Zu wenig Vordergrund, Kontrast oder Varianz führt zur Ablehnung. Das freigegebene Merkmal
ist eine grobe, anschaubare Darstellung der Würfelseite, kein garantiert anonymes Datum: Eine
fehlerhafte Segmentierung oder absichtlich eingereichte Daten können problematische Inhalte
enthalten. Daher immer die Merkmalsvorschau und den angegebenen Wert prüfen; im Zweifel nicht
teilen bzw. nicht freigeben. Es werden keine Rohbilder, Bildausschnitte, EXIF-Daten,
Spielernamen, Kamera-IDs, Abenteuer-IDs, Zeitstempel von Würfen oder Nutzer-IDs in den gemeinsamen
Mustern gespeichert. Ein separater, nicht mit Mustern verknüpfter Kontozähler begrenzt Einreichungen;
dieser Zähler und übliche HTTP-/Anmeldedaten sind nicht Teil der ausgelieferten Bibliothek.

Die Übertragung erfordert Anmeldung und zwei ausdrückliche Bedienhandlungen. Persönliche
Muster früherer Versionen werden nicht automatisch veröffentlicht. Die Prüfung umfasst die
Wertebereiche W4, W6, W8, W10, W10-Zehner, W12 und W20. W100 bleibt ein Paar zweier W10.
Die Servervalidierung schützt Struktur und Ressourcen, kann aber die tatsächliche Augenzahl
nicht aus einem beliebigen Client-Upload beweisen. Dafür ist die Moderation erforderlich.

## Server und Grenzen

- SQLite-Migration 2 ergänzt `wuerfelmuster` und `wuerfelmuster_limit`. Alte Tabellen bleiben bestehen.
- SHA-256 dedupliziert identische Merkmale je Format und Würfelart. Derselbe Vektor mit abweichender
  Beschriftung wird nicht übernommen. Ähnliche, aber nicht identische Merkmale können vorkommen.
- Jeder Beitrag wartet auf Freigabe; nur Administratoren dürfen freigeben oder entfernen. Die
  Freigabe ist begrenzt auf sechs Muster je Art/Wert (maximal 420 aktive Muster). Die Warteschlange
  umfasst höchstens 512 neue Muster; je Konto höchstens 48 neue Beiträge pro UTC-Tag.
- `GET /api/wuerfelmuster` liefert nur freigegebene Muster. Die SHA-256-Revision identifiziert
  den vollständigen aktiven Stand; `?revision=...` liefert bei Übereinstimmung nur eine kleine
  Bestätigung. Neue und widerrufene Muster wirken nach dem nächsten erfolgreichen Abgleich.
- Globale Merkmale und wartende Beiträge sind in SQLite-Server-Sicherungen enthalten. Persönliche
  Browser-Exporte enthalten sie nicht. Die bisherige native Updatefunktion bleibt unverändert.

## Browser und Offlinebetrieb

Der Cache `wuerfelchronist-globale-wuerfelmuster` ist pro Origin und Browserprofil einmal vorhanden,
nicht pro Nutzerkonto. Er speichert nur validierte, freigegebene Snapshots. Kameraansicht und Start
lösen einen Abgleich aus, während die Kamera läuft zusätzlich alle fünf Minuten bei bestehender
Verbindung und beim Wiederverbinden. Offline, bei fehlerhafter Antwort oder unbekanntem Format bleibt
der letzte gültige Stand erhalten. Ein erfolgreich geladener leerer Stand löscht alte Vorschläge.
Bei einem Cache-Schreibfehler wird die neue Bibliothek im Arbeitsspeicher weiter genutzt, der
fehlende Offline-Speicher sichtbar gemeldet. Eine Offline-Einreichung wird nicht automatisch
nachgesendet; erneut versuchen, solange der zugehörige Wurf offen ist.

Sichere lokale Muster haben Vorrang. Bei fehlender oder unsicherer persönlicher Vorlage werden
40 Drehvarianten eines 16 × 16-Deskriptors gegen die begrenzten Muster der ausgewählten Art
verglichen. Der Wert wird nur vorgeschlagen, wenn mindestens zwei verschiedene Werte vorliegen,
der beste Kosinuswert mindestens 0,82 beträgt und der Vorsprung zum zweitbesten Wert mindestens
0,08 ist. Diese Schwellen sind Ausgangswerte, keine garantierte Genauigkeit. Globale Vorschläge
sind nie als sicher markiert und müssen vor Verwendung bestätigt werden. Der Vergleich findet
nur bei erkanntem Stillstand bzw. ausdrücklicher Nachfrage statt, nicht auf jedem Videoframe.

## Ausbau zu einem hybriden ONNX-Modell

Nicht Bestandteil von 1.2.0: Es gibt keine verifizierten vortrainierten Gewichte und keinen realen
validierten Datensatz für alle benötigten Würfelarten im Repository. Die gemeinsame Bibliothek
ist zunächst eine musterbasierte, inkrementell wachsende Lösung. Für ein lernendes neuronales Modell:

1. Separaten, rechtmäßig erhobenen und ausdrücklich für Training freigegebenen Datensatz aufbauen.
   Die 16 × 16-Merkmale allein reichen nicht für zuverlässige Objektlokalisierung oder universelle OCR.
   Wenn dafür Fotos nötig werden, neues Opt-in und eigener Daten-/Löschprozess; keine stillschweigende
   Umwidmung bisheriger Merkmale. Abdeckung von Form, Augen/Ziffern, Farben, Glanz, Schatten, Drehung,
   W4-Beschriftung und W10-Nullen; reale Aufnahmegeräte und Würfelsätze trennen.
2. Training/Validierung nach physischem Würfelsatz und Gerät trennen (kein Frame-Leakage).
   Pro Würfelart und Wert Präzision, Recall, Fehlklassifikationen, Ablehnungsrate sowie Latenz und
   RAM auf Zielgeräten messen. Unsichere oder unbekannte Würfel ablehnen statt Werte erzwingen.
3. Versioniertes ONNX-Artefakt mit Lizenz, Format, Prüfsumme, reproduzierbarer Trainingskonfiguration
   und Evaluationsbericht veröffentlichen. Erst nach bestandener Freigabe zentral auf dem Server
   bereitstellen, im Browser lokal und optional ausführen. Die bestehende klassische Pipeline und
   manuelle Bestätigung bleiben Fallback.
4. Regressionstests mit realen, separat erhobenen Bildsätzen und Browser-Benchmarks vor jedem
   Modellwechsel; Rücknahme schlechter Modellversionen ohne Änderung der privaten Spielstände.

## Prüfungen

Neue Vitest-Fälle prüfen Merkmalsvertrag, Deduplizierung/Freigabe/Entfernung, Berechtigungen,
Kontowechsel, Migration, Offline-Fallback, isolierte Bildextraktion und ausdrückliche Einreichung.
Vor Veröffentlichung `pnpm -r test`, `pnpm -r typecheck`, `pnpm --filter @wuerfelchronist/web build`,
Browser-E2E und Linux-Release-Workflow ausführen. Die echten Erkennungswerte müssen zusätzlich mit
realen Würfeln und Kameras überprüft werden.

Im Arbeitsstand 1.2.0 bestanden 14 gezielte Node-Prüfungen mit kompilierten reinen Modulen
und echter SQLite-Datenbank über einen node:sqlite-Testadapter; die strikte Typprüfung der
reinen Module bestand ebenfalls. Im synthetischen Test wurde ein gedrehter W20 mit anderer
Farbe und anderem Hintergrund als Wert 3 erkannt. Dies ist kein Nachweis realer
Erkennungsgenauigkeit. Die vollständigen pnpm- und Browser-Prüfungen waren wegen fehlender
Abhängigkeiten und nicht erreichbarer npm-Registry noch nicht ausführbar.
