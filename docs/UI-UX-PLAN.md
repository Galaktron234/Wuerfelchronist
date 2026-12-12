# UI/UX-Überarbeitung 1.4.0

Stand: 10. Dezember 2026. Ausgangspunkt: `e16f962` (1.3.0).

Die folgenden Entscheidungen dokumentieren den ursprünglichen Stand. Seit 1.4.6 gilt
das [aktuelle Bedienkonzept](DESIGN.md) mit linker Desktopnavigation, manuell schaltbarer
Vorbereitung und einzelnen Ausnahmen vom Kontotheme.

## Entscheidungen aus dem Interview

Würfelchronist bleibt ein Werkzeug für die Spielleitung. Ein normaler Einstieg öffnet die
Kampagnen- und Abenteuerübersicht. Ein vorhandener Direktlink oder Refresh behält dagegen
die konkrete Seite und deren Kontext. Desktop/Laptop und Tablet sind die wichtigsten Geräte.
Kamera, Chronik, Nachschlagen und Vorbereitung haben Vorrang. Bestehende Spielregeln,
Kontentrennung, Kamera- und Audiofunktionen bleiben erhalten.

Die Gestaltung verbindet einen großen zentralen Arbeitsbereich mit gut durchsuchbaren
Inhaltsübersichten. Referenzen sind die Arbeitsfläche von Roll20 und die Inhaltsstruktur von
D&D Beyond, keine Nachbildung ihrer Marken oder eine Erweiterung zum gemeinsamen VTT.
Spielerrollen, Karteneditor, Tokens und gemeinsame Spielräume gehören nicht zu diesem Auftrag.

Es gibt zwei gleichwertige mittelalterliche Darstellungen: helles Pergament mit Siegelrot und
warme dunkle Flächen mit Kupfer/Messing. Die persönliche Auswahl gehört zum Konto und wird
über dessen Geräte abgeglichen. Ein Abenteuer darf seine Darstellung ausschließlich nach
ausdrücklicher Aktivierung dieser persönlichen Option vorgeben. Vorhandene alte Theme-IDs
werden beim Lesen auf die beiden Modi abgebildet; Spielinhalte werden nicht umgeschrieben.

Erhalten bleiben Abenteuer, konkreter Datensatz/Charakter, Unterreiter und unvollständige
Texteingaben. Suche, Filter und aufgeklappte Bereiche werden nicht dauerhaft gespeichert.
Texteingaben bleiben lokal auf diesem Browser; fertige Dokumente nutzen den bestehenden Abgleich.

## Umsetzung

1. **Eine Quelle für Navigation:** validierte Hash-Adressen für Hauptseiten, Abenteuer,
   Unterreiter und Datensätze. Echte Links unterstützen neue Tabs und Direktaufrufe, ohne
   zusätzliche Nginx-Regeln. History-Navigation verwendet dieselben Speicher- und
   Kontextwechselregeln wie normale Links. Noch ladende Dokumente werden nicht als gelöscht
   behandelt. Bei endgültig fehlenden Zielen bleibt die Adresse mit einer verständlichen
   Rückkehrmöglichkeit sichtbar, statt einen anderen Datensatz zu bearbeiten.
2. **Eine Quelle für Darstellung:** validierte Kontopräferenz, lokale Startkopie vor dem ersten
   Rendern, autorisierter Serverabgleich und ausdrückliche Abenteuer-Option. Veraltete Antworten
   überschreiben keine neuere Auswahl. Offline-Änderungen werden erneut abgeglichen, Fehler
   bleiben sichtbar. Die ausgewählte und die wirksame Darstellung sind nachvollziehbar.
3. **Neue Arbeitsfläche:** kompakte Kopfleiste mit Abenteuerkontext, fokussierte Navigation,
   breite Inhaltsfläche und zurückhaltende Betriebsanzeige. Kamera, Logbuch, Bibliothek und
   Vorbereitung sind direkt erreichbar. Listen und Detailansichten bekommen eindeutige
   Hierarchie; Funktionen werden nicht allein zur optischen Vereinfachung entfernt.
4. **Gestaltungssystem:** lokale EB Garamond für Überschriften und erzählende Texte, Inter für
   Bedienung und Tabellen. 8-px-Abstandsraster, 1-px-Trennlinien, klare aktive Zustände und
   mindestens 44-px-Bedienziele für Touch. Keine Neonverläufe, Glüheffekte, Emoji-Navigation
   oder gleichgewichtigen Dreier-Kartenraster. Hell und dunkel verwenden gemeinsame Komponenten.
5. **Entwürfe:** neue Texte werden mit Konto- und Kontextschlüssel lokal gesichert; bestehende
   Dokument-Entwürfe überstehen auch das Neuladen während der Autosave-Verzögerung. Erfolgreiches
   Speichern entfernt den entsprechenden Entwurf. Speicherfehler werden nicht als Erfolg gemeldet.

## Abnahmekriterien

- Alle Hauptseiten sowie relevante Unterreiter und Datensätze überstehen Reload und History.
- Der Einstieg ohne Adresse ist die Übersicht, auch bei früher gewähltem Abenteuer.
- Kein stiller Theme-Wechsel beim Navigieren, Neuladen oder Laden eines Abenteuers.
- Persönliche Darstellung, aktive Abenteuer-Option und tatsächlich wirksames Theme sind korrekt
  angezeigt; zwei Konten vermischen weder Präferenzen noch Entwürfe.
- Parallele Tabs, schnelle Navigation, langsame/fehlende Serverantworten und Offline-Änderungen
  führen nicht zur Übernahme veralteter Zustände.
- Bei fehlenden/gelöschten/fremden Zielen wird kein anderes Dokument zur Bearbeitung geöffnet.
- Kamera und Aufnahme überleben normale Bereichswechsel; ein Abenteuerwechsel verwendet den
  vorhandenen bewussten Abschluss und bestätigt den Verlust unbestätigter Kamerawürfe.
- Desktop und Tablet: keine verdeckten Aktionen, kein horizontaler Seitenüberlauf, bedienbarer
  Tastaturfokus und ausreichender Kontrast in beiden Modi.
- Pakettests, TypeScript, Produktionsbuild und gezielte Browserprüfungen werden ausgeführt.
  Nicht ausführbare Hardware- oder Fremdmodellprüfungen werden ausdrücklich getrennt dokumentiert.

## Lieferung

Ein lokaler Commit und ein Git-Patch auf 1.3.0, aktualisierte Bedienungs-/Installationshinweise
und tatsächlich gemessene Prüfergebnisse. Der Nutzer pusht und veröffentlicht selbst; kein
VPS-Eingriff durch diese Arbeitsumgebung. Die neue Oberfläche ersetzt keine noch ausstehende
Prüfung der echten Würfelmodelle aus 1.3.0.

## Umsetzungsstand 10.12.2026

Die fünf Umsetzungsbereiche sind im Code umgesetzt. **429 Pakettests**, die Typprüfung, der
Web-Produktionsbuild und native Verwaltungsprüfungen bestehen. Das Handover enthält die genaue Aufteilung und den
abschließenden Buildstand. Die Navigation ist einschließlich History, verzögerter Daten und
fehlgeschlagener Speicherversuche geprüft; Konto- und Tabrennen sowie Entwurfswiederherstellung
haben eigene Regressionstests. README, Design-, Bedien-, Installations- und Übergabedokumentation
sowie Versionsangaben sind auf 1.4.0 angeglichen.

**Offene Abnahme:** Die echte Browserprüfung der neuen Oberfläche konnte hier nicht ausgeführt
werden. Der Download der Browser wurde abgewiesen; der Cloud-Browser erreicht den lokalen
Testserver nicht. Zwölf neue Browserfälle in drei Browserprofilen und die bestehenden 14 Abläufe
sind vorbereitet und typgeprüft. Der Release-Workflow verlangt ihren erfolgreichen Lauf vor
Veröffentlichung. Das ersetzt keine Proberunde mit den tatsächlichen Tablet-, Kamera- und
Audiogeräten. Die bestehende Freigabe mit Originalgewichten bleibt ebenfalls erforderlich.
