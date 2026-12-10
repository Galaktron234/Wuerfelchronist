# Würfelchronist: Gestaltung und Bedienkonzept

Arbeitsstand **1.4.0** · **10.12.2026**.

Die Oberfläche ist ein persönlicher Arbeitsplatz für die Spielleitung. Aus den Referenzen
D&D Beyond und Roll20 übernimmt das Konzept zwei gewünschte Eigenschaften: gut durchsuchbare
Inhalte und eine große zentrale Arbeitsfläche. Abenteuer, Regelsystem und aktuelle Aufgabe
bleiben erkennbar. Der Umfang und die Entscheidungen aus dem Interview stehen im
[UI/UX-Plan](UI-UX-PLAN.md).

## Farben und Darstellungen

Zwei Darstellungen verwenden dieselben Komponenten und dieselbe Informationshierarchie:

| Rolle | Pergament | Abendlicht |
| --- | --- | --- |
| Seitenhintergrund | `#F5F1E8` | `#24211F` |
| Arbeitsflächen und Eingaben | `#FCFAF5` | `#2D2926` |
| Haupttext | `#292720` | `#F0E9DF` |
| Ergänzende Angaben | `#666055` | `#C2B5A7` |
| Hauptaktion und Auswahl | `#763D32` | `#D3A28C` |
| Trennlinien | `#D9D2C4` | `#514943` |
| Bestätigung | `#475B44` | `#B3C49C` |

**Pergament** verbindet helles Papier mit Tinte und Siegelrot. **Abendlicht** verwendet warmes
Dunkelgrau, helle Schrift und Kupfer. Die mittelalterliche Anmutung entsteht durch diese Farben
und die Schrift; Flächen bleiben ruhig und gut lesbar. Keine Neonverläufe, Glüheffekte oder
Emoji-Navigation. Ein ausgewähltes Element ist auch an Beschriftung, Rahmen oder Form erkennbar.

Die persönliche Auswahl wird im Konto gespeichert und auf dessen Geräte abgeglichen. Die
Option **Darstellung des Abenteuers verwenden** ist zunächst ausgeschaltet. Erst nach bewusster
Aktivierung darf das geöffnete Abenteuer die Darstellung bestimmen, auch in dessen allgemeinen
Einstellungen. Ohne Abenteuer gilt wieder die persönliche Auswahl. Die Einstellungsseite benennt
Auswahl, wirksame Darstellung und Ursprung getrennt.

Die technischen IDs bleiben `aventurien` und `duester`. Bereits gespeicherte Werte `kueste` und
`finsterwald` werden beim Lesen auf Pergament beziehungsweise Abendlicht abgebildet. Das lädt
bestehende Abenteuer ohne eine Umschreibung ihrer Inhalte. Es gibt keine weiteren auswählbaren
Farbvarianten.

Ein externes Startskript setzt die bekannte Darstellung vor React und den ersten Styles.
Die effektive Abenteuerdarstellung wird je Tab gesichert, damit ein anderes offenes Abenteuer
beim Neuladen nicht dessen Farben einsetzen kann. Offline gewählte Änderungen bleiben lokal
vorgemerkt. Der Kontoabgleich verwendet Revisionsprüfungen, verwirft veraltete Antworten und
zeigt ausstehende oder fehlgeschlagene Übertragungen an.

## Typografie, Raster und Bedienziele

- **EB Garamond** für Überschriften und Vorlesetext, **Inter** für Navigation, Eingaben und Tabellen.
  Beide Schriften werden lokal über `@fontsource` ausgeliefert.
- **8-px-Grundraster:** 8, 16, 24, 32, 40 und 48 px ordnen Abstände nach Informationsstufe.
- **1-px-Trennlinien** gliedern Zeilen und Arbeitsbereiche. Breite und Raum gewichten Inhalte;
  gleichförmige Dreier-Kartenraster gehören nicht zum Aufbau.
- Einfache **1,5-px-Funktionszeichen** unterstützen wenige Aktionen mit verständlichem Text.
- Hauptaktionen und Navigation haben mindestens **44 px Bedienhöhe**. Tastaturfokus bleibt
  sichtbar; der Sprunglink **Zum Inhalt** führt direkt in die Arbeitsfläche.
- Die geprüften Text-/Flächenpaare der beiden Farbpaletten müssen mindestens **4,5:1** erreichen.
  Die automatisierte Tokenprüfung ersetzt keine vollständige Browserprüfung.

## Arbeitsfläche und Navigation

Die Kopfleiste enthält Produkt, aktives Abenteuer, Regelsystem und Konto. Die nächste Zeile
führt unmittelbar zu Übersicht, Spieltisch, Würfelkamera, Logbuch, Bibliothek und Vorbereitung.
Begegnungen und Helden bleiben erreichbar, ebenso Einstellungen und Abmelden. Eine dauerhafte
Seitenleiste nimmt keinen Platz von der Arbeitsfläche weg.

Auf schmaleren Bildschirmen öffnet **Bereiche** dieselbe Navigation. Escape und Bereichswechsel
schließen sie; danach erhält der passende Auslöser beziehungsweise Arbeitsbereich den Fokus.
Laufende Kamera und Aufnahme haben eine eigene sichtbare Statuszeile, auch bei geschlossenem
Menü. Der Verbindungs- und Abgleichstatus mit dem Zugang zu Konflikten steht unter der Arbeitsfläche.

| Bereich | Gewichtung |
| --- | --- |
| Übersicht | Breites Register mit Abenteuerzeilen; Import als schmalerer Nebenbereich |
| Vorbereitung | Datensatzliste und größere Bearbeitungsfläche; Reiter für Szenen, NSCs, Quests und Prüfung |
| Spieltisch | Aktuelle Szene und Vorlesetext im Schwerpunkt; Kampf und Quests daneben oder darunter |
| Würfelkamera | Große Kamerafläche; Einrichtung und Wurfprüfung klar zugeordnet |
| Bibliothek | Kategorie und Suche über einer schmalen Ergebnisliste; breites Eintragsdetail |
| Helden | Figurenliste mit ausgewähltem Charakter und dessen Detailansicht |
| Logbuch | Spielabend oder Chronik; Zusammenfassung und offene Fäden vor der Zeitleiste |

Tablet-Ansichten ordnen die Nebenbereiche unter dem Hauptinhalt an, wenn zwei Spalten die
Bedienung einengen würden. Formulare öffnen bei Bedarf. Sekundäre Werkzeuge wie **Spontaner NSC**,
**Werte** oder **Aufnahmen und Transkription** bleiben aufklappbar.

## Verhalten bei Navigation und Neuladen

Ein normaler Einstieg ohne konkrete Adresse öffnet die Übersicht. Gültige Hash-Adressen
enthalten dagegen Abenteuer, Hauptbereich, Unterreiter und ausgewählten Datensatz. Echte Links
ermöglichen neue Tabs; Browser-Zurück und -Vorwärts folgen denselben Speicherregeln wie normale
Navigation. Host-Nginx benötigt für diese Adressen keine zusätzliche Weiterleitung.

Beim Bereichswechsel wird die zuletzt benutzte Unteransicht dieses Kontos und Abenteuers
wieder geöffnet. Suche, Filter und geöffnete Zusatzbereiche sind vorübergehend. Fehlende,
gelöschte oder unzugängliche Ziele führen zu einem Hinweis; sie werden nicht durch einen
anderen bearbeitbaren Datensatz ersetzt. Noch ladende Dokumente haben einen eigenen Ladezustand.

Neue Texte werden pro Konto und Kontext lokal gesichert. Eine zusätzliche Kopie je Tab
bewahrt konkurrierende Fassungen; die Auswahl zwischen ihnen erfolgt ausdrücklich. Bereits
bestehende Editoren führen ein Journal für Neuladen während der Autosave-Verzögerung. Bei
überlappenden Änderungen, Löschungen oder Speicherfehlern zeigt die Oberfläche die betroffene
Fassung und bietet Wiederholung beziehungsweise Export an. Ausgeblendete Formulare oder
fehlgeschlagene Speicherversuche leeren keine Eingaben.

## Bestehende Kameraabläufe

Die Wurfbestätigung bleibt die Hauptaktion der Kamera. Vortrainierte Erkennung zeigt Download,
Initialisierung, Inferenz oder Fehler am zugehörigen Werkzeug; ein späterer Vorschlag ersetzt
keine manuelle Korrektur. Ein gemeinsames Würfelmerkmal wird erst nach Vorschau und ausdrücklicher
Freigabe übertragen. Administrative Moderation liegt in den allgemeinen Einstellungen.

## Code und Prüfung

- Rahmen und Fokusführung: [WorkspaceShell.tsx](../apps/web/src/views/WorkspaceShell.tsx).
- Raster und Komponenten: [styles.css](../apps/web/src/styles.css),
  [WuerfelKamera.css](../apps/web/src/views/WuerfelKamera.css).
- Darstellung: [themes.ts](../apps/web/src/lib/themes.ts),
  [appearance.ts](../apps/web/src/lib/appearance.ts), [theme-init.js](../apps/web/public/theme-init.js).
- Navigation: [navigation.ts](../apps/web/src/lib/navigation.ts) und
  [view-state.tsx](../apps/web/src/lib/view-state.tsx).
- Lokale Texte: [drafts.ts](../apps/web/src/lib/drafts.ts) und
  [autosave-journal.ts](../apps/web/src/lib/autosave-journal.ts).

Die Bedienwege stehen in der [Anleitung](ANLEITUNG.md), tatsächlich ausgeführte Prüfungen und
verbleibende Grenzen im [Handover](HANDOVER.md). Die Browserprüfung der neuen Gestaltung ist in
`e2e/ui-ux.spec.ts` und dem UI-Workflow vorbereitet; sie konnte in dieser Arbeitsumgebung nicht
laufen. Die Codeumsetzung gilt deshalb noch nicht als visuell auf echten Geräten abgenommen.
