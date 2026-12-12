# Würfelchronist: Anleitung für Spielleiter

Version **1.4.9** · Stand: **12.12.2026**.

Beim Anlegen einer Szene, eines NSCs, einer Quest oder einer Begegnung zeigt die App den
neuen Editor erst nach dem Speichern und Seitenwechsel. So bleiben Eingaben dem richtigen
Eintrag zugeordnet. Scheitert das Anlegen, bleibt eine sichtbare Fehlermeldung mit einem
erneuten Versuch; der bisherige Eintrag bleibt erhalten.
Für den Betrieb auf einem Oracle-Linux-VPS siehe [Installation](INSTALLATION.md).
Eine auf diesem Gerät bereits angemeldete Sitzung kann die Einstellungen auch offline neu laden.
Änderst du offline das Theme, übernimmt die App deine Auswahl sofort. Sobald die Verbindung
zurückkehrt, gleicht sie die Auswahl mit deinem Konto ab. Den Status siehst du unter
**Einstellungen → Aussehen**.
Die Schritte zum Aktualisieren stehen in der [Updateanleitung](INSTALLATION.md#bereits-installiert-auf-145-aktualisieren).
Die geladene Version steht am Ende der Einstellungen.

Der Würfelchronist begleitet dich bei Vorbereitung, Spielabend und Nachbereitung, für **DSA5** und
**D&D 2024**. Gewürfelt wird weiter mit echten Würfeln: Die App fragt die Ergebnisse ab und
rechnet. Die Geschichte gibt sie nicht vor. Szenen, Ausgänge und Begegnungen sind Vorschläge, und
am Tisch lässt sich alles sofort ändern.

## Erste Schritte

1. **Anmelden.** Bei der nativen Serverinstallation legt die Verwaltung das erste Administrator-Konto
   mit `./wuerfelchronist konto` an. Nur bei ausdrücklich aktiviertem Web-Setup erfolgt das im Browser. Weitere Spielleiter
   bekommen ihr Konto unter *Einstellungen → Spielleiter-Konten*. Jeder sieht nur seine eigenen
   Kampagnen. Bibliotheks- und Regeldaten sind systembezogen.
2. **Beispiel ansehen.** Unter *Kampagnen & Abenteuer* findest du zwei fertige Beispielabenteuer
   („Der Spuk von Wolfsfurt“ für DSA5, „Die Mine von Eschental“ für D&D 2024). Wähle ein Beispiel,
   prüfe die Vorschau und wähle unter *In Kampagne* eine neue oder passende vorhandene Kampagne.
   Erst **Importieren** legt die Kopie an und öffnet das Abenteuer.
3. **Als App installieren.** Im Browser über „Installieren“ bzw. „Zum Startbildschirm“. Die App
   funktioniert danach auch ohne Internet.

## Navigation

Ohne geöffnetes Abenteuer stehen **Kampagnen & Abenteuer** und **Einstellungen** zur Verfügung.
Am Desktop steht die Navigation links. **Abenteuer** öffnet Szenen, NSCs, Quests, Prüfung
und Abenteuereinstellungen. **Spieltisch** und **Logbuch** sind direkt erreichbar.
Unter **Vorbereitung** findest du **Bibliothek**, **Begegnungen**, **Helden** und **Würfelkamera**.
Nur du öffnest und schließt diese Gruppe. Der Browser merkt sich den Zustand pro Konto.

Auf kleinen Bildschirmen öffnet der Knopf **Bereiche** die Navigation. Nach einem Bereichswechsel
wird sie wieder geschlossen und der Arbeitsbereich erhält den Tastaturfokus. Mit Escape lässt
sich das geöffnete Menü schließen. **Abmelden** steht ebenfalls in der Navigation. Laufende
Aufnahme und Kamera haben darunter eine eigene Statuszeile, die auch bei geschlossenem Menü
sichtbar bleibt. Den Abgleichstatus und den Zugang zu Konflikten findest du unter der Arbeitsfläche.
Über **Zum Inhalt** kannst du die Navigation mit der Tastatur überspringen.

### Wieder öffnen und weiterarbeiten

Öffnest du die normale Startadresse, beginnt die App in der Kampagnenübersicht. Ein Neuladen,
Lesezeichen oder geteilter Direktlink behält dagegen die konkrete Seite: Abenteuer, Bereich,
Unterreiter und ausgewählter Datensatz bleiben in der Adresse erhalten. Browser-Zurück und
-Vorwärts funktionieren ebenso. Du kannst einen Bereich über seinen Link in einem neuen Tab öffnen.
Ein fremdes oder gelöschtes Ziel zeigt einen Hinweis; es öffnet keinen anderen Datensatz an seiner Stelle.

Beim Wechsel zurück in einen Bereich erscheint seine zuletzt gewählte Unteransicht für dieses
Konto und Abenteuer. Suchtexte, Filter und aufgeklappte Zusatzbereiche werden zurückgesetzt.
Neue Texteingaben bleiben lokal erhalten, auch wenn du das Formular schließt oder die Seite neu
lädst. Nach dem Neuladen musst du ein geschlossenes Anlageformular gegebenenfalls erneut öffnen.
Noch nicht gespeicherte Entwürfe werden nicht auf andere Geräte übertragen.

### Persönliche Darstellung

Unter **Einstellungen → Aussehen** wählst du **Pergament** oder **Abendlicht**. Die Auswahl
gehört zu deinem Konto und wird auf dessen Geräte abgeglichen. Der angezeigte Status sagt,
ob die Übertragung abgeschlossen ist. Ohne Verbindung gilt deine Auswahl sofort auf diesem
Gerät und wird später erneut abgeglichen.

Alle Abenteuer folgen zunächst dem Kontotheme, unabhängig vom Regelsystem. Unter
**Abenteuer → Einstellungen** kannst du für das aktuelle Abenteuer **Pergament** oder
**Abendlicht** festlegen. Wähle **Kontotheme**, damit es wieder deiner allgemeinen Auswahl
folgt. Die Übersicht und die persönlichen Einstellungen zeigen immer das Kontotheme.
Früher automatisch zugewiesene Farben werden ignoriert. Prüfe alte individuelle Ausnahmen
nach dem Update und wähle sie bei Bedarf erneut.

## Vorbereitung

**Kampagne und Abenteuer** (*Kampagnen & Abenteuer*): **Neue Kampagne** öffnet das Formular für
Name und Regelsystem. Mit **Anlegen** wird die Kampagne gespeichert. Wähle anschließend in dieser
Kampagne **Neues Abenteuer**, trage den Namen ein und bestätige mit **Anlegen**. Das neue Abenteuer
wird geöffnet. Die Formulare bleiben bis zur jeweiligen Auswahl geschlossen. **Abbrechen** oder
Escape schließt ein Formular und setzt den Fokus zurück auf seinen Auslöser; die Eingabe bleibt
beim erneuten Öffnen erhalten.

Das Kampagnenregister zeigt vorhandene Abenteuer zeilenweise. **Öffnen** führt ins Abenteuer,
**Geöffnet** zurück in das bereits gewählte Abenteuer und **Exportieren** erstellt seine Datei.
Unter **Kampagne verwalten → Kampagne löschen** lässt sich nach Bestätigung die Kampagne mit ihren
Abenteuern löschen. Ein einzelnes Abenteuer löschst du in seinen **Einstellungen**.

**Dateiimport**: Im Bereich **Abenteuer importieren** neben dem Register, auf kleineren Bildschirmen
darunter, **Datei wählen (.wuerfelchronist.json)** verwenden. In der Vorschau Titel und Regelsystem
prüfen, die Zielkampagne wählen und **Importieren** drücken. Beispiele verwenden dieselbe Vorschau.
Bei einem Importfehler bleiben Datei und Ziel für einen erneuten Versuch ausgewählt; **Abbrechen**
schließt die Vorschau.

Das Regelsystem des Abenteuers bestimmt Kategorien, Regeldaten und Importfunktionen; ein separater
Systemwechsel in der Bibliothek entfällt. Unter **Kampagnen & Abenteuer** öffnest du ein anderes Abenteuer oder wählst **Abenteuer schließen**. Beim Wechsel werden Kamera und gegebenenfalls laufende Audioaufnahme gestoppt;
bei einer Aufnahme oder offenen Kamerawürfen erfolgt vorher eine Nachfrage. Ein laufender Spielabend
bleibt erhalten und kann später fortgesetzt werden. Innerhalb eines Abenteuers bleiben Kamera und Aufnahme
bei Seitenwechseln aktiv. Auch vor Beginn eines Spielabends bestätigte neue Kamerawürfe bleiben dem gewählten Abenteuer zugeordnet. Im Abenteuer gibt es die Reiter:

- *Szenen*: Titel, Ort, Vorlesetext, „Was passiert“, „Wenn es hängt“, Geheimes (nur SL), Proben,
  Beteiligte, Ausgänge und Belohnung. `@Name` im Text verknüpft einen NSC. Neue Szenen werden
  automatisch an die vorige angehängt; die Reihenfolge änderst du mit den Pfeilen.
- *NSCs*: Name, Rolle, Beschreibung, Geheimes und auf Wunsch Werte aus der Bibliothek.
- *Quests*: Ziele und Hinweise mit Status.
- *Prüfung*: zeigt, was fehlt (z. B. Szene ohne Ausgang, Probe ohne Modifikator). Ist etwas Absicht,
  begründest du es als **SL-Entscheid**, dann verschwindet die Warnung.
- *Einstellungen*: Helden der Gruppe, Stufen (D&D) und Theme des Abenteuers.

**Bibliothek** zeigt für DSA5 anfangs **Alle Kategorien**. Suche beispielsweise nach
„Adlerauge“ oder „Dolch“. Die 3.451 Optolith-Einträge enthalten keine fertigen NSC- oder
Kreaturenwerte. Mit dem [Regelupdate](INSTALLATION.md#regelwerke-aktualisieren) ergänzt die
Serververwaltung NSCs und Kreaturen aus der Regel-Wiki. Suche danach etwa „Gardist“ oder
„Waldwolf“. Vergleiche bei Warnungen die erkannten Werte unter **Notizen und Quellenwerte**
mit der Vorlage. Wähle in **Begegnungen** einen Eintrag über **Gegner aus der Bibliothek** aus.

Bei einer **Kreaturenvorlage** wie dem Peingeplagten suchst du zunächst einen
**Ursprungskörper**. Du kannst einen eigenen NSC oder eine andere Kreatur mit konkreten
Werten auswählen. Die Vorschau übernimmt ausdrücklich mit UK gekennzeichnete Grundwerte
und rechnet einfache Zuschläge oder Abzüge ein. Prüfe besondere Fähigkeiten, Ausrüstung
und Bedingungen unter **Quellenwerte**. Bleibt ein Wert offen, kannst du ihn ergänzen.
**Gegner hinzufügen** übernimmt das Ergebnis nur für diese Begegnung. Mit **Werte**
änderst du es später. Für zwei verschiedene Ursprungskörper füge die Vorlage zweimal hinzu.

Bei einem **unvollständigen Werteblock** bleiben nicht erkannte Felder leer.
Zum Kämpfen brauchst du positive LeP und eine Initiative wie `12` oder `12+1W6`.
Andere fehlende Grundwerte werden angezeigt und können offen bleiben.
Am Spieltisch steht dieselbe Auswahl unter **Kämpfer hinzufügen** zur Verfügung.
Die Bibliothek kannst du nach „Kreaturenvorlage“ oder „Unvollständig“ durchsuchen.

Unter **Werteblock einfügen** wählst du **NSC** oder **Kreatur**, fügst den
Text ein, klickst auf **Werte erkennen** und gibst die Quelle an. Nach dem Speichern
öffnet sich die passende Kategorie. Figuren unter **Abenteuer → NSCs** bleiben Teil der
Geschichte und können mit einem Werteblock verknüpft werden. D&D verwendet die SRD 5.2.1.

Ungültige Datenstrukturen werden beim Speichern oder Dateiimport abgewiesen. Bereits vorhandene
fehlerhafte Einträge zeigen eine Warnung und ihre Originaldaten; sie bleiben erhalten. Korrigiere
den betroffenen Werteblock und importiere ihn erneut. Eigene Einträge sind für die Spielleiter
dieser Serverinstallation gemeinsam nutzbar; persönliche Abenteuer sind nach Konten getrennt.

**Helden**: Im DSA5-Abenteuer werden nur DSA5-Helden mit Optolith-Import angezeigt. Im D&D-Abenteuer stehen nur D&D-Charaktere mit D&D-Beyond-Link (öffentlich), JSON-Import oder manuellem Formular zur Verfügung. Die Charaktere sind weiterhin innerhalb desselben Systems wiederverwendbar; die aktive Gruppe wird in den Abenteuer-Einstellungen ausgewählt.

**Begegnungen**: Gegner aus der Bibliothek zusammenstellen, einer Szene zuordnen, Taktik notieren.
Für D&D berechnet die App die Schwierigkeit aus den Stufen der Gruppe; für DSA5 stellt sie die Werte
gegenüber. *Gegnerkarten drucken* macht Karten für den Tisch.

## Am Spieltisch

*Spieltisch → Spielabend beginnen.* Das Cockpit zeigt die aktuelle Szene mit Vorlesetext, Proben,
Beteiligten und Vorschlägen, wie es weitergehen kann. Die Szene bekommt den größeren Bereich;
Kampf und Quests stehen daneben, auf kleineren Bildschirmen darunter. Jede Szene ist jederzeit
über **Szene wechseln** erreichbar.

- **Lesemodus**: zeigt den Vorlesetext der aktuellen Szene in einer großen, ruhigen Ansicht.
  **Schließen** führt zum Spieltisch zurück. **Szene bearbeiten** öffnet den Editor;
  **Fertig bearbeitet** kehrt zur Spielansicht zurück.
- **Proben**: Probe antippen, Held wählen, gewürfelte Werte eintragen; die App rechnet Ergebnis und
  Qualitätsstufe (DSA5) bzw. Gesamtwert gegen SG (D&D). *Ins Protokoll* hält es fest.
- **Spontan**: **Spontane Szene** aufklappen, einen Titel eintragen und **Anlegen** wählen.
  **Freie Probe** ergänzt eine ungeplante Probe, die sich bei Bedarf in die Szene übernehmen lässt.
  Unter **Spontaner NSC** stehen Name und Rolle für eine neue Figur bereit.
- **Kampf**: *Kampf beginnen* oder aus einer Begegnung starten. Initiative eintragen und
  *Erste Runde beginnen* wählen. Danach mit *Nächster Zug* weiterschalten. Treffer mit TP eingeben
  (bei DSA5 wird RS abgezogen). Kämpfer und ihre aktuellen Ressourcen lassen sich ändern.
  Lebenspunkte, AsP/KaP und Zustände der Helden bleiben zwischen Kämpfen erhalten. Endet der
  Spielabend mitten im Kampf, wird dieser beim nächsten Spielabend fortgesetzt.
  Treffer verwenden den zuletzt gespeicherten Zustand des Ziels. Schaden, Heldenressourcen und
  Ereignis werden gemeinsam gespeichert; bei einem Fehler bleibt die Eingabe zum Wiederholen stehen.
  **Kämpfer hinzufügen** öffnet Bibliotheksauswahl und freie Eingabe. Ein Klick auf den Namen
  eines Kämpfers öffnet seine Aktionen; **Zustand** und **Werte** enthalten die seltener benötigten
  Eingaben, darunter Ressourcen, Rüstung und **Kopie**.
- **Quests** abhaken oder unter **Neue Quest** ergänzen. **Ziel hinzufügen** legt ein weiteres
  Ziel an. **Schnellnotiz** erreichst du mit der Taste `N`.
- **Aufnahme** (optional): nimmt den Abend auf und läuft beim Wechsel zwischen den Bereichen
  weiter. Aufnahmestatus und Stoppknopf stehen bei der Navigation, auch bei geschlossenem **Bereiche**-Menü. Beim Beenden
  des Spielabends oder Abmelden wird die Aufnahme gestoppt und gespeichert. Das Audio bleibt
  auf deinem Gerät.

## Würfelkamera

Unter **Vorbereitung → Würfelkamera** richtest du
eine Kamera über der Schale ein. Die App erkennt still liegende Würfel, schlägt Spieler und Werte
vor und übernimmt ausschließlich bestätigte Werte. Manuelle Eingaben bleiben überall möglich.

### Einrichten (persönliches Anlernen optional)

1. **Kamera starten.** Externe USB-Webcam oder ein Handy als Webcam möglichst senkrecht über der
   Schale aufstellen, mit gleichmäßigem Licht und gut lesbaren Zahlen.
2. **Schalenbereich ziehen.** Im Kamerabild den Boden der Schale markieren. Alles außerhalb wird
   ignoriert. Für genaue Grenzen gibt es zusätzlich Prozentfelder.
3. **Leere Schale aufnehmen.** Schale leeren, Hände herausnehmen und aufnehmen. Nach deutlichen
   Änderungen von Licht oder Kameraposition erneut aufnehmen.
4. **Einen Würfel einmessen.** Genau einen Würfel hineinlegen. Weitere Größen lernt die App mit
   den jeweiligen Würfelsätzen. Berührende oder überlappende Würfel können trotzdem unsicher sein.
5. **Würfelsatz anlegen (optional).** Für jeden Spieler und jede Würfelart einen eigenen Satz registrieren:
   Spielername, optional ein Held des gewählten Regelsystems, Art, Anzahl und Bezeichnung. Würfelsätze ohne Heldenbindung sind systemübergreifend wiederverwendbar; gerätebezogene Kalibrierung bleibt erhalten. Verschiedene Farben
   helfen bei der Zuordnung. Ähnliche Farben werden ausdrücklich als unsicher angezeigt.
6. **Anlernen (optional).** Beim Satz *Anlernen* wählen, seine Würfel einzeln oder nebeneinander würfeln und
   die sichtbaren Werte in den Ausschnitten eintragen. Mit *Muster übernehmen* speichern. Alle
   Seiten und verschiedene Drehungen anlernen; die Seitenübersicht zeigt den Fortschritt.
   Anschließend *Anlernen beenden* wählen. Trainingswürfe gelangen nicht ins Spielprotokoll.

Mit installierten dieCamera-Modellen genügt die Schalenkalibrierung, um erste Typ- und
Wertvorschläge ohne Anlernen zu erhalten. **Vortrainierte Erkennung** ist standardmäßig aktiv;
beim ersten ruhigen Wurf werden die Gewichte und Klassenlisten vom eigenen Server geladen (ca. 204 MB).
Warte auf den Vorschlag oder trage Art und Wert sofort selbst ein. Die Modelle können keinen
Spieler identifizieren; ordne ihn bei Bedarf selbst zu. Spätere Ergebnisse überschreiben keine
manuellen Korrekturen. Bei knappen Ressourcen kann die Modellerkennung ausgeschaltet werden.
Wenn Gewichte fehlen oder nicht geladen werden können, `./wuerfelchronist modelle wuerfel` auf
dem Server ausführen und **Beim nächsten Wurf erneut versuchen** wählen. Details und Grenzen:
[Würfelmodelle](WUERFELMODELLE.md).

Unterstützt werden **W4, W6, W8, W10, W12 und W20** sowie der **W10-Zehnerwürfel** für W100.
Beim normalen W10 wird eine aufgedruckte **0 als 10** eingetragen; beim Zehnerwürfel stehen die
Werte **0, 10, …, 90**, wobei 0 die aufgedruckte 00 bedeutet. Beim W4 gelten je nach Bauart die
zusammengehörigen Zahlen an Spitze oder Basis. Diese Beschriftungen besonders sorgfältig prüfen.
W10-Zehnerwürfel, nicht zuverlässig erkannte W4 und W6 mit Augen manuell prüfen oder optional als Muster anlernen.

### Gemeinsame Würfelmuster nutzen und beitragen

In **Würfelkamera** zeigt die globale Würfelbibliothek an, wie viele freigegebene
Merkmale auf dem Gerät verfügbar sind. Der Stand wird beim Öffnen, Kamerastart und während des
Betriebs regelmäßig aktualisiert. Ist der Server nicht erreichbar, bleibt der letzte gültige Stand
lokal nutzbar. Ohne gespeicherten Stand funktioniert die persönliche Erkennung wie bisher.

1. Würfelsatz mit Spieler und Würfelart anlegen. Beim ersten Wurf Satz auswählen; ein globaler
   Vorschlag kann dann bereits einen Wert liefern. Bei einem Würfel ohne Satz die Art auswählen und
   **Globalen W…-Wert vorschlagen** anklicken. Die Bibliothek entscheidet nicht über Würfelart oder Spieler.
2. Jeden Vorschlag überprüfen. Nur bestätigte Würfe werden am Spieltisch verwendet. Persönliche
   sichere Vorlagen haben Vorrang; ansonsten liefert die vortrainierte Erkennung Vorschläge, die
   globale Bibliothek ist eine Rückfalloption. Beide Quellen werden ausdrücklich gekennzeichnet.
3. Zum gemeinsamen Lernen einen einzelnen, neuen Würfel aufnehmen. Art und sichtbaren Wert
   überprüfen und **Geprüftes Muster beitragen** anklicken. Die kleine Merkmalsvorschau prüfen
   und **Merkmal freigeben lassen** wählen. Normales Bestätigen lädt keine Merkmale hoch.
4. Administratoren öffnen **Einstellungen → Globale Würfelmuster verwalten → Zur Prüfung**.
   Eindeutig lesbare, richtig beschriftete Muster können freigegeben werden. Unklare Muster ablehnen;
   bereits freigegebene Muster lassen sich unter **Freigegeben** widerrufen.

Der gemeinsame Bestand startet leer, wächst mit geprüften Beiträgen und enthält höchstens sechs
Muster je Art und Wert. Zum Einreichen muss der Server erreichbar sein; es gibt keine automatische
Offline-Übertragung. Ein fehlgeschlagener Beitrag kann erneut versucht werden, solange der Wurf offen ist.
Kameraeinstellungen, Spielerzuordnung und Spielprotokoll bleiben separat. Die globale Bibliothek ist
kein neuronales Bilderkennungsmodell; die Kameraerkennung selbst läuft weiterhin auf dem Gerät.

### Würfe prüfen und bestätigen

Sobald die Würfel still liegen, erscheint ihr Bild im **Wurfprotokoll**. Bereits liegende Würfel
sind markiert und zunächst ausgelassen. Neue Würfel stehen von links nach rechts. Korrigiere bei
Bedarf Satz, Spieler, Held, Art und Wert, dann wähle *Bestätigen* für die betreffende Spielergruppe.
Auch ein als passend erkannter Vorschlag braucht diese Bestätigung. Sie verbessert bei einem
passenden Satz zugleich die lokalen Muster. Unbrauchbare Würfe lassen sich verwerfen.

Für **W100** genau einen Zehnerwürfel und einen normalen W10 desselben Spielers auswählen und
*Als W100-Paar bestätigen* aktivieren. Die App kombiniert beide erst nach dieser ausdrücklichen
Wahl: beispielsweise 30 + 7 = 37, 00 + 4 = 4 und 00 + 0 = 100. Weitere Würfel lassen sich separat
bestätigen. Ein einzelner Zehnerwürfel kann nicht versehentlich als normaler Wurf verwendet werden.

### Am Spieltisch verwenden

Die Kamera läuft beim Wechsel zwischen Bereichen weiter. Bei der Navigation findest du
Status, Prüfknopf und *Kamera aus*, auch bei geschlossenem **Bereiche**-Menü. Am Spieltisch kannst du ausstehende Würfe unter
*Kamerawürfe prüfen* direkt bestätigen. In den jeweiligen Eingaben wählst du anschließend einen
**bestätigten Wurf** aus und klickst auf *Werte übernehmen*:

- **DSA-Probe:** Ein bis drei W20 füllen freie Felder von links nach rechts.
- **D&D-Probe oder Angriff:** Normal genau ein W20, bei Vorteil oder Nachteil genau zwei.
  Beide Einzelwerte bleiben sichtbar; die App verwendet den höheren bzw. niedrigeren.
- **Initiative:** Ein W6 bei DSA bzw. ein W20 bei D&D wird zur Initiative-Basis addiert.
- **Angriff:** AT und Modifikator bei DSA bzw. Angriffsbonus und Ziel-RK bei D&D bleiben editierbar.
  Das Ergebnis lässt sich protokollieren; Schaden wird weiterhin gesondert angewendet.
- **Schaden:** Die Würfelsumme plus Schadensmodifikator füllt zunächst das Schadensfeld.
  Erst *Treffer* verändert die Lebenspunkte des ausgewählten Ziels.

Vorhandene Eingaben werden nur nach ausdrücklicher Freigabe ersetzt. Würfe anderer oder nicht
zugeordneter Spieler benötigen ebenfalls eine bewusste Auswahl. Jeder bestätigte Vorschlag lässt
sich nur einmal übernehmen. Bestätigung und Verwendung erscheinen während eines Spielabends im
Logbuch. Würfe ohne laufenden Abend werden bei der Verwendung dem gewählten Abend zugeordnet;
Würfe aus einem anderen Abend werden nicht angeboten. Nicht benötigte bestätigte Vorschläge
lassen sich verwerfen, ihr vorhandener Logbucheintrag bleibt erhalten.

### Speicherung und Grenzen

Kamerabilder werden lokal verarbeitet. Noch ungeprüfte Ausschnitte liegen nur im Arbeitsspeicher;
*Kamera aus*, Abmelden oder Neuladen verwirft sie. Höchstens acht Würfe warten gleichzeitig auf
Prüfung. Bestätigte Werte, persönliche Muster und Kalibrierung bleiben auf dem Gerät und sind nach Konten
getrennt. Nur bestätigte Textwerte im Spielprotokoll werden regulär abgeglichen. Die separate,
freiwillige Musterfreigabe sendet ausschließlich normalisierte, quantisierte Würfelmerkmale mit Art
und Wert. Die Vorschau zeigt die Daten, die übertragen werden; bei möglichen persönlichen Inhalten
nicht teilen. Es gibt keine automatische Übertragung vollständiger oder zugeschnittener Fotos.
Nach einem Neuladen startet die Kamera erst wieder auf deinen Klick.

Nach einem Kamerawechsel müssen Schalenbereich, Hintergrund, Würfelgröße und die Muster für die
neue Kamera eingerichtet werden. Für als sicher markierte lokale Vorschläge braucht jeder Satz weiterhin alle Seiten;
Glanz, ähnliche Farben, Verdeckungen und kleine oder mehrdeutige Ziffern erfordern Korrekturen.
Die automatischen Bildtests verwenden synthetische Würfel. Die tatsächliche Erkennungsqualität
mit deiner Kamera und deinen Würfeln muss in einer Proberunde geprüft werden.

## Nach dem Spielabend

Im **Logbuch** stehen nach dem Abend Zusammenfassung, Belohnungen und offene Fäden im Vordergrund.
**Zeitleiste** klappt Protokoll und Notizen auf; während eines laufenden Abends ist sie geöffnet.
Weitere Fäden ergänzt **Faden hinzufügen**.

Unter **Aufnahmen und Transkription** findest du die gespeicherten Aufnahmen. Wenn du
aufgenommen hast, erzeugt *In Text umwandeln* den Text direkt auf deinem Gerät. Erst wenn das
Transkript gespeichert ist, werden die dafür verarbeiteten Audiostücke gelöscht. Mit
*Sprecher erkennen (anonym)* bekommt jede Stimme eine Nummer (S1, S2 …); du gibst
jedem Sprecher einmal einen Namen, einzelne Zeilen kannst du von Hand umhängen. Nur der Text geht
auf den Server. Die *Kampagnen-Chronik* fasst
alle Abende zusammen und lässt sich drucken.

Eine vorgegebene Sprecherzahl wird bei der Gruppierung berücksichtigt, höchstens bis zur Zahl
vorhandener Sprachstücke. Die Zuordnung ist ein Vorschlag und kann weiterhin von Hand korrigiert werden.

Eine noch laufende Aufnahme wird vor der Umwandlung gestoppt. Wenn bereits ein Transkript vorhanden
ist, muss dessen Ersetzung ausdrücklich bestätigt werden. Änderungen am bestehenden Transkript
während der Berechnung verhindern ein stilles Überschreiben; die Audioquelle bleibt dann erhalten.

## Ohne Internet

Öffne die App zunächst online, melde dich an und lasse die benötigten Abenteuer und Regeldaten
abgleichen. Danach kannst du mit diesem lokal verfügbaren Bestand offline arbeiten. Für
Transkription und Sprechererkennung müssen die Modelle und die benötigte WASM-Laufzeit einmal
vom eigenen Server in den Browser geladen worden sein. Öffne und teste die gewünschte Funktion
dafür vorher online; die normale App-Installation lädt diese großen optionalen Dateien nicht mit.
Die Modelle stellt die Serververwaltung unter [Installation](INSTALLATION.md) bereit.

Dokumentänderungen werden lokal gespeichert und abgeglichen, sobald wieder Verbindung besteht
(Anzeige unter der Arbeitsfläche: „Alles abgeglichen“). Haben zwei Geräte dasselbe offline geändert, zeigt die
App einen **Konflikt**: eigene Fassung behalten, Serverfassung übernehmen oder beide behalten.
Wurde das übergeordnete Abenteuer oder die Kampagne auf einem anderen Gerät gelöscht, bleibt
dein lokaler Eintrag im Konfliktdialog erhalten. Dort kannst du ihn einem passenden bestehenden
Ziel zuordnen oder exportieren. Würde eine Löschung neu hinzugekommene Untereinträge verbergen,
lässt sich die Löschung zurücknehmen. Große Warteschlangen werden automatisch in Teilmengen
abgeglichen. Ein einzelner zu großer Eintrag bleibt mit Warnung lokal; andere Einträge werden
weiterhin übertragen.
Eigene importierte Bibliothekseinträge werden ebenfalls vorgemerkt und später hochgeladen.
Der lokale Dokumentenspeicher und die Abenteuerauswahl sind nach Konten getrennt. Audio und die
lokalen Daten der Würfelkamera bleiben auf dem jeweiligen Gerät.

### Entwürfe und Speicherfehler

Neue Texte wie Kampagnennamen, Schnellnotizen und Werteblockimporte werden sofort im lokalen
Browserspeicher gesichert. Änderungen in bestehenden Editoren haben zusätzlich eine Sicherung
je Tab für die kurze Verzögerung bis zum automatischen Speichern. Beim Neuladen stellt die App
passende Änderungen wieder her, bevor sie den normalen Dokumentabgleich beginnt.

Bearbeiten zwei Tabs denselben neuen Entwurf, zeigt die App beide Fassungen. Mit **Fassung dieses
Tabs behalten** oder **Gespeicherte Fassung übernehmen** wählst du ausdrücklich aus. Der Text
dieses Tabs übersteht ein Neuladen; bei einem ungelösten Konflikt vor dem Schließen sichern oder
kopieren. Die zusätzliche Tabsicherung ist kein dauerhafter Ersatz für gespeicherte Dokumente.

Hat sich ein vorhandenes Dokument seit der Entwurfssicherung überschneidend geändert oder wurde
es gelöscht, wird es nicht automatisch überschrieben oder neu angelegt. Vergleiche die Fassungen
und nutze die angebotene Übernahme, **Entwurf herunterladen** oder **Entwurf verwerfen**. Verwerfen
entfernt nur den Entwurf. Die Wiederherstellung bleibt jeweils an das ursprüngliche Konto gebunden.

Erscheint ein Speicherfehler, prüfe freien Gerätespeicher und nutze **Erneut speichern**.
Lass den Tab geöffnet, bis der Fehler geklärt ist. Bei blockiertem oder vollem Browserspeicher
kann auch die Wiederherstellungskopie fehlschlagen; davor warnt die App ausdrücklich. Kopiere
wichtige Texte in diesem Fall vor einem Neuladen. Navigation und Abmelden versuchen zuerst,
offene Editoränderungen vollständig zu speichern, und bleiben bei einem Fehler stehen.

## Daten sichern und weitergeben

- *Kampagnen & Abenteuer → Exportieren* in der jeweiligen Abenteuerzeile speichert ein Abenteuer als `.wuerfelchronist.json`, inklusive eigener Gegner. Beim
  Import entsteht eine Kopie, wahlweise in einer vorhandenen Kampagne.
- *Einstellungen → Datensicherung* lädt deine lokal vorhandenen Kampagnen, Abenteuer, Helden,
  Logbücher und eigenen Bibliothekseinträge als `.wuerfelchronist.json` herunter. Vor einem vollständigen
  Export den Abgleich abschließen lassen.
- Der Server sichert zusätzlich seine SQLite-Datenbank. Standardmäßig geschieht das täglich um
  03:00 Uhr in der konfigurierten Zeitzone, in der mitgelieferten Konfiguration `Europe/Berlin`.
  Er behält Dateien der letzten **14 Sicherungstage**. Admins sehen diese Sicherungen in den
  Einstellungen und können sie herunterladen.

**Audioaufnahmen, Kamerakalibrierung, persönliche angelernte Würfelsätze und die lokale Liste bestätigter
Kamerawürfe sind in diesen Exporten und Server-Sicherungen nicht enthalten.** Die gemeinsame Würfelbibliothek
ist dagegen zusammen mit den abgeglichenen persönlichen Darstellungspräferenzen Teil der
SQLite-Server-Sicherung und nicht Teil des persönlichen JSON-Exports. Noch offene lokale
Formularentwürfe und die Tabsicherung sind ebenfalls keine Server-Sicherung. Bereits im Logbuch
gespeicherte Wurftexte und Transkripte gehören dagegen zu den Dokumenten und werden mitgesichert.
Der Browserbestand ist an Gerät, Browserprofil und Adresse der App gebunden. Vor einem Wechsel
der Domain oder des Geräts Dokumente abgleichen und exportieren sowie benötigte Aufnahmen
transkribieren; die Kamera wird am neuen Gerät erneut eingerichtet.

Die serverseitige Sicherung und Wiederherstellung sowie das Kopieren auf ein anderes Gerät
beschreibt die [Installationsanleitung](INSTALLATION.md).

## Drucken

*Drucken …* im Abenteuer (wahlweise mit Geheimnissen und Gegnerkarten), Gegnerkarten in
*Begegnungen*, Spielabend und Chronik im *Logbuch*. Im Druckdialog des Browsers lässt sich auch
eine PDF erzeugen.

## Konto

*Einstellungen → Mein Konto*: Passwort ändern (andere Geräte werden abgemeldet). Nach 5 falschen
Passwörtern ist ein Konto 15 Minuten gesperrt; ein Admin kann das Passwort zurücksetzen.

**Abmelden** steht direkt in der Navigation und weiterhin unter *Einstellungen → Mein Konto*.
Zuerst werden offene Änderungen und die Audioaufnahme gespeichert; Kamera und Mikrofon werden
gestoppt. Bei einem Serverfehler bleibt die Anmeldung mit Fehlermeldung bestehen, damit du den
Vorgang wiederholen kannst. Ohne Verbindung wirst du auf diesem Gerät abgemeldet; die noch offene
Serverabmeldung wird beim nächsten Verbindungsversuch wiederholt. Ein Neuladen öffnet das Konto
in diesem Zustand nicht automatisch. Vor einer neuen Anmeldung muss die offene Serverabmeldung
abgeschlossen sein.
