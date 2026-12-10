# Vortrainierte Würfelerkennung – 1.3.0 (Release-Kandidat)

## Ziel und Architektur

Kein eigenes Training, keine verpflichtenden persönlichen Vorlagen. Würfelchronist nutzt die
öffentlich bereitgestellten dieCamera-Gewichte und ONNX Runtime Web. Der VPS stellt die
Artefakte bereit, während der Browser bei einem ruhigen Wurf ausschließlich den markierten
Schalenbereich an einen lokalen Worker übergibt. Es gibt keinen externen Bilderkennungsdienst.

1. Die bestehende klassische Kameraerkennung bestimmt Bewegung, Stillstand, neue Würfel und
   den Hintergrund. Die Schale muss einmal kalibriert werden; bei zusammenhängenden oder
   nicht erkannten Vordergrundflächen kann auch das Modell keinen Spielwurf erzeugen.
2. `dice-shape.onnx` lokalisiert und typisiert Würfel im Schalenbild (640 × 640, Letterbox,
   RGB/NCHW, standardisierter YOLOv8-Ausgang, NMS).
3. `dice-value-glyph.onnx` lokalisiert die Beschriftung. Nur eindeutig einem Würfel zugeordnete
   Zahlenausschnitte werden klassifiziert. `dice-value.onnx` liest sie nach Skalierung auf
   224 × 224 und ImageNet-Normalisierung. Die Originalklassenlisten bestimmen die Reihenfolge.
   Für Vorschläge gelten zusätzliche konservative Mindestabstände und Grenzen; die Konfidenz
   wird bewusst über alle Klassen normalisiert, nicht nur über die erlaubten Werte.
4. Ergebnisse werden eindeutig den vorhandenen Würfelrahmen zugeordnet. Sichere persönliche
   Vorlagen behalten Vorrang; bei fehlendem Modellwert kann die gemeinsame Bibliothek helfen.
   Manuell bearbeitete, ausgelassene, bestätigte oder zu einem anderen Kontext gehörende
   Würfel werden nie nachträglich überschrieben. Kein Modellresultat wird automatisch verbucht.

Quellen: [Modellkarte](https://huggingface.co/G-G-Games/diecamera-models/blob/35480b8/README.md),
[Modellverzeichnis](https://huggingface.co/G-G-Games/diecamera-models/tree/35480b8),
[upstream dieCamera](https://github.com/eschatus/diecamera). Der veröffentlichte Modellvertrag
war zugänglich, der upstream Anwendungscode und die tatsächlichen Gewichte in dieser Umgebung
nicht. Die Adapterlogik folgt dem dokumentierten Vertrag; sie ist noch nicht gegen die echten
Modelldateien verifiziert. Keine eigenen neuronalen Gewichte oder Trainingsbilder im Release.

## Installation und Betrieb

Als Dienstbenutzer auf dem Oracle-Linux-VPS (nach erfolgreichem Release-Update):

```sh
cd ~/wuerfelchronist
./wuerfelchronist modelle wuerfel  # dieCamera, ca. 183 MB zusätzliche Gewichte
./wuerfelchronist modelle         # alternativ sämtliche Sprach- und Würfelmodelle
# ./wuerfelchronist modelle sprache   # nur Sprachmodelle
```

Der Download löst den festgelegten Revisionspräfix `35480b8` in einen vollständigen Commit-Hash
auf, prüft ONNX-Dateien gegen die von Hugging Face gemeldeten LFS-SHA-256-Hashes und kleine
Klassenlisten gegen Git-Blob-Hashes. Das Manifest enthält vollständige Revision, SHA-256 und
Größe aller sechs Dateien. Nur geprüfte Dateien werden atomar übernommen; das Manifest kommt
zuletzt. Bereits vorhandene Artefakte werden geprüft und gegebenenfalls repariert. Kein Laden
von einem beweglichen `main`-Modellstand. Keine Änderung an Port, Nginx oder SQLite-Schema durch
1.3.0 gegenüber 1.2.0. Upgrades direkt von 1.1.0 enthalten zusätzlich die Migration auf Schema 2.

Der Browser lädt beim ersten ruhigen Wurf die Dateien vom eigenen Server. Cache-Hits werden
erneut verifiziert; beschädigte Einträge werden verworfen. Ein erfolgreich geladener Modellstand
bleibt unabhängig von Konten im Cache. WASM wird ebenfalls lokal bereitgestellt. Ausreichender
freier Speicher und ein vollständiger erster Online-Ladevorgang sind für Offline-Inferenz nötig.
Browser können Caches jederzeit verdrängen. Keine persistenten Würfelbilder im Modellcache.

ONNX verwendet vorerst bewusst CPU/WASM mit einem Thread, ohne WebGPU, ohne SharedArrayBuffer
und ohne spezielle Cross-Origin-Isolation am Proxy. Pro aktiver Kamera existiert ein Worker,
mit maximal einer laufenden Anfrage; die vorhandene Wurfwarteschlange begrenzt die Arbeit.
Stop, Kontowechsel, Schalenänderung und Kontextwechsel verwerfen ausstehende Berechnungen.
Fehler, fehlende Gewichte, Zeitlimits und nicht unterstützte Browser lassen Mustererkennung
und manuelle Eingaben nutzbar. Auf Geräten mit knappem RAM die Modellerkennung ausschalten.

## Modellgrenzen und Datenschutz

Die sechs Standardarten W4/W6/W8/W10/W12/W20 sind im dokumentierten Modellvertrag enthalten.
W10 mit 0 wird als 10 gelesen. W100-Zehnerwürfel werden nicht automatisch aus einem unbekannten
Modellwert konstruiert; manuell auswählen/korrigieren oder vorhandene Muster nutzen. W4-Bauformen,
W6 mit Augen, glänzende oder fremde Würfel und W10-6/9 müssen besonders geprüft werden.
Die optionalen spezialisierten W4-Gewichte und die alternative Zweipass-Pipeline sind nicht integriert:
für sie ist der konkrete Vertrag hier nicht verifiziert. Die Modellautoren berichten eine
begrenzte Werterkennung, besonders bei W20 und bei neuen Kamera-/Lichtsituationen; das Modell
ist deshalb ausdrücklich keine autonome Würfelauswertung. Alle Ergebnisse benötigen Bestätigung.
Die globale Bibliothek aus 1.2.0 ist eine Ergänzung, kein Trainingsdienst. Bilder bleiben im Gerät.

## Herkunft und Lizenz

Modellgewichte: G-G-Games/diecamera-models, Credits an @eschatus und @trivenigandhi gemäß
[Modellkarte](https://huggingface.co/G-G-Games/diecamera-models/blob/35480b8/README.md),
veröffentlicht unter [GNU AGPL-3.0](https://www.gnu.org/licenses/agpl-3.0.html).
ONNX Runtime Web: [ONNX Runtime, MIT](https://github.com/microsoft/onnxruntime).
Für die CI genutzte öffentliche Bilddaten: [G-G-Games/diecamera-frames](https://huggingface.co/datasets/G-G-Games/diecamera-frames),
Revision `5fca916`, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Die Gewichte werden nicht mit dem Anwendungsarchiv gebündelt. Die Oberfläche verlinkt Modellkarte
und Anwendungsquellcode. Privater Familiengebrauch beseitigt die Lizenzpflichten nicht. Vor
Weitergabe bzw. Netzwerkbereitstellung muss der Betreiber die erforderlichen Lizenztexte,
Urheberhinweise und den korrespondierenden Quellcode für Nutzer entsprechend den tatsächlich
anwendbaren Lizenzbedingungen verfügbar machen. Die Modellkarte nennt eine vorläufige Lizenzlage;
keine rechtliche Freigabe oder Änderung der Lizenz des Gesamtprojekts wurde vorgenommen.

## Test- und Freigabeplan

Lokaler Arbeitsstand: 21 neue isolierte Node-Tests mit kompilierten TypeScript-Modulen, echtem
Dateisystem und Testdoubles für HTTP, Cache und Worker. Geprüft: falsche Revision, fehlender Hash,
Teil-/Fehldownload, beschädigte Dateien, parallele Installationen, Cache-Quota, Offline-Cache,
Parallelität zweier Worker mit gleichen Request-IDs, verspätete Nachrichten, Stopp, Timeout,
Koordinaten bei Hoch-/Querformat, sechs Arten und legale Grenzen, mehrdeutige Zuordnungen,
leere Schale und viele Detektionen. Die Testdoubles sind keine echten ONNX-Gewichte.

Zusätzliche Vitest-Kamerafälle prüfen den echten App-Kameradienst (untrainierter Vorschlag,
manuelle Korrektur vor verspäteter Antwort, serielle Würfe, Kontowechsel, Fehler-Fallback).
Diese benötigen die Projektabhängigkeiten und konnten hier noch nicht laufen.

Die CI `Würfelmodelle – echte Inferenz` lädt die wirklichen Gewichte. Ein eigener Playwright-Test
führt alle drei Netze aus, liest vertrauenswürdig annotierte öffentliche Schalenbilder verschiedener
Aufnahmegeräte und aller sechs Arten, protokolliert Typ-/Werttreffer (mindestens drei annotierte Würfel pro Art, mindestens je ein
korrekter Typ und Wert als Freigabeschwelle), parallele getrennte Browserprofile und
Offline-Wiederholung sowohl mit geladenem Worker als auch erneuter Modellinitialisierung. Es ist ein Kompatibilitäts-Smoke-Test, keine unabhängige Qualitätsmessung:
der öffentliche Bildbestand wurde für Modelltraining verwendet. Der manuelle Workflow kann
Chromium, Firefox und WebKit mit emulierten Geräten prüfen; der Release-Workflow verlangt den
Chromium-Smoke-Test zusätzlich zu den bisherigen Linux-Builds. Der Test darf vor Veröffentlichung
nicht übersprungen werden. Auch der normale Unit-Testlauf und die üblichen Browser-E2E bleiben nötig.

In der Arbeitsumgebung waren npm-Registry und Hugging Face nicht erreichbar; Chromium verweigerte
lokale Navigation durch eine administrative Richtlinie. Daher wurden weder tatsächliche Inferenz
noch die vollständige App-Suite oder echte Geräte erfolgreich geprüft. Erst nach grüner CI und
kurzer Tischprobe mit den echten Würfeln (auch W4, W10/6/9, W100, mehrere gleichzeitige Würfe,
Hand im Bild, Lichtwechsel) als freigegeben betrachten. Für belastbare Qualität und Leistung
mit Smartphone, Tablet und PC unabhängig von den Trainingsdaten testen; keine erfundenen
Genauigkeits- oder Latenzwerte.
