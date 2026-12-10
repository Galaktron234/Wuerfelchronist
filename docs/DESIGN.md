# Würfelchronist: Gestaltung und Bedienkonzept

Arbeitsstand **1.3.0** · **10.12.2026**.

Die Oberfläche verbindet die Klarheit eines Arbeitswerkzeugs mit der Ruhe eines gesetzten
Spielleiterbuchs. Linear, Stripe und Braun dienen als Referenzen für Hierarchie und Präzision.
Die mittelalterliche Anmutung entsteht durch Schrift, Materialfarben und großzügigen Raum.
Jede Ansicht gewichtet ihre Hauptaufgabe; weitere Werkzeuge werden bei Bedarf geöffnet.

## Farben und Themes

Die Standardpalette **Aventurien** verwendet folgende Rollen:

| Rolle | Farbwert | Verwendung |
| --- | --- | --- |
| Pergament | `#F5F1E8` | Seitenhintergrund |
| Helles Papier | `#FCFAF5` | Eingaben und Arbeitsflächen |
| Tinte / Ink | `#292720` | Lesetext und Beschriftungen |
| Gedämpfte Tinte | `#666055` | ergänzende Angaben |
| Siegelrot | `#763D32` | Hauptaktionen und Auswahl |
| Olive | `#475B44` | Bestätigung und positiver Status |
| Trennlinie | `#D9D2C4` | Gliederung von Abschnitten und Zeilen |

Die vier bestehenden Theme-IDs bleiben erhalten; alle verwenden dieselbe Hierarchie:

| Theme | ID | Charakter |
| --- | --- | --- |
| Aventurien | `aventurien` | Helles Pergament, Tinte, Siegelrot |
| Finsterwald | `finsterwald` | Dunkles Moos, Kreide, Messing |
| Küste | `kueste` | Kalk, Treibholz, Seegrün |
| Düster | `duester` | Asche, warmer Stein, Kupfer |

Theme-Auswahl erfolgt über auswählbare Zeilen mit Farbproben. Text, Zustände und Auswahl bleiben
auch durch Beschriftung beziehungsweise Form erkennbar. Browserrahmen und Manifest verwenden
Farben aus derselben Palette. Die Textkontraste werden anhand der Theme-Tokens geprüft.

## Typografie, Maße und Zeichen

- **EB Garamond** für Überschriften und Vorlesetext; **Inter** für Navigation, Eingaben und
  dichte Informationen. Beide Schriften werden lokal über `@fontsource` ausgeliefert.
- **8-px-Grundraster** für Abstände: 8, 16, 24, 32, 40 und 48 px. Kleine optische Zwischenräume
  ergänzen das Raster; Abstände trennen Aufgaben und Informationsstufen.
- **1-px-Linien** gliedern Register, Tabellen und Nebenbereiche. Flächen sind matt, Ecken knapp
  gerundet. Breite und Abstand bestimmen die Gewichtung der Bereiche.
- **1,5-px-Linien** für einfache Funktionszeichen und das reduzierte Würfelzeichen. Aktionen
  tragen verständliche Textlabels; ein Zeichen ersetzt keine notwendige Beschriftung.
- Hauptbedienelemente haben mindestens 44 px Höhe; Tastaturfokus erhält einen sichtbaren Umriss.
  Dekorative Neonfarben, Glüheffekte und Emoji-Navigation gehören nicht zum Konzept.

## Aufbau der Arbeitsbereiche

**Übersicht:** breites Kampagnenregister links, schmaler Importbereich rechts. Abenteuer sind
Zeilen innerhalb ihrer Kampagne. Import und Beispiele zeigen eine Vorschau mit ausdrücklicher
Bestätigung. Auf kleineren Bildschirmen folgt der Importbereich unter dem Register.

**Spieltisch:** die aktuelle Szene erhält den größten Raum. Vorlesetext, Proben und Fortsetzung
bilden die Hauptaufgabe; Kampf und Quests stehen daneben oder auf schmalen Bildschirmen darunter.
Der Lesemodus zeigt den Vorlesetext großflächig.

**Bibliothek:** eine schmale Ergebnisliste führt zur breiten Detailansicht.
**Logbuch:** Zusammenfassung und offene Fäden stehen nach dem Abend vorn; Zeitleiste und
Aufnahmen bleiben über klar benannte Details erreichbar.

## Interaktion und Fokus

Anlageformulare öffnen erst über **Neue Kampagne** oder **Neues Abenteuer**. Der Fokus wandert
in das erste Feld; Abbrechen oder Escape führt ihn zum Auslöser zurück und erhält den Entwurf.
Während Schreibvorgängen verhindern gesperrte Bedienelemente doppelte Aufträge. Fehler werden
am Vorgang angezeigt und erhalten die Angaben für einen erneuten Versuch.

Die Navigation zeigt die Hauptaufgaben direkt. **Vorbereitung** öffnet Bibliothek, Begegnungen,
Helden und Würfelkamera. Mobil öffnet **Bereiche** das Menü. Ein Bereichswechsel schließt es und
setzt den Fokus in den Arbeitsbereich. Sekundäre Werkzeuge wie **Spontaner NSC**, **Werte** oder
**Aufnahmen und Transkription** verwenden native aufklappbare Bereiche.
Aktive Aufnahme und Kamera zeigen ihren Status und die Stopptasten auch bei geschlossenem
Mobilmenü. Die normale Verbindungsanzeige bleibt im Menü.

## Umsetzung

Die Grundlage liegt in [styles.css](../apps/web/src/styles.css),
[themes.ts](../apps/web/src/lib/themes.ts) und [marke.tsx](../apps/web/src/marke.tsx).
Bedienwege beschreibt die [Anleitung](ANLEITUNG.md), den aktuellen Prüfstand das
[Handover](HANDOVER.md#aufbau-und-prüfbefehle).

## Gemeinsame Würfelmerkmale (1.2.0)

Ein einzelner Abschnitt in der Kameraansicht zeigt Anzahl und Stand der freigegebenen Vorlagen.
Die Beitragsaktion erscheint nur an einem einzelnen geeigneten Würfel mit gültigem Wert. Erst
nach der Vorschau folgt der zweite, ausdrückliche Schritt zum Teilen. Keine Änderung an der
primären Wurfbestätigung. Die Moderation steht getrennt unter den allgemeinen Einstellungen und
zeigt kompakte Vorschau, Würfelart, Wert und Entscheidung als Zeile, statt eines weiteren Grids.

## Vortrainierte Erkennung (1.3.0)

Ein Schalter und ein Status in der Würfelkamera zeigen Download, Initialisierung, laufende
Inferenz und Fehler. Modellvorschläge werden direkt bei der betreffenden Zahl gekennzeichnet.
Manuelles Korrigieren und Bestätigen bleiben auch während eines Downloads möglich.
