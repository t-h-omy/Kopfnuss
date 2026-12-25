# Kopfnuss 1.33

Kopfrechnen für die bayerische Grundschule und das Gymnasium (G9).

## Ausprobieren

Im entpackten Projektordner `python3 -m http.server 8000` starten und http://localhost:8000 öffnen. Die App verwendet JavaScript-Module und lädt JSON-Dateien über HTTP.

Beim ersten Start die Klasse wählen und mindestens ein Thema markieren. Für Klasse 1 ist „Plus bis 5“ voreingestellt. Ab Klasse 2 beginnt die Vorauswahl mit einer Wiederholung. Über ☰ → Klasse · Themen ändern kann man jederzeit Themen einzeln hinzufügen oder abwählen. Für eine gezielte Übung nur ein Thema markieren.

Die Auswahl bleibt auf diesem Gerät im jeweiligen Browser gespeichert. Beim Wechsel werden offene Runden neu bestückt. Geschaffte Runden, Sterne, Streak und Diamanten bleiben erhalten. Es gibt keinen automatischen Klassenwechsel oder Freischalttermin.

## Spielstände und Backups

Automatische Spielstände werden lokal im Browser gespeichert; bis zu fünf Stände bleiben auf dem Gerät. Unter ☰ → **Spielstand** kannst du sie ansehen, laden oder ein JSON-Backup exportieren bzw. importieren. Auf unterstützten Browsern kann zusätzlich freiwillig ein eigener Ordner für bis zu fünf automatische Sicherungen ausgewählt werden. Datei-Backups sind wichtig, wenn du das Gerät wechselst oder Websitedaten löschst: IndexedDB und damit lokale automatische Speicherstände können beim Löschen der Websitedaten ebenfalls entfernt werden. Externe Dateien bleiben erhalten und müssen auf einem anderen Gerät gegebenenfalls manuell ausgewählt werden.

Details zu Datenfeldern, Formaten, Wiederherstellung, Browsergrenzen und einem kurzen Handy-Prüfschritt stehen in [SAVEGAME_BACKUPS.md](SAVEGAME_BACKUPS.md).

## Fachlicher Umfang

41 Aufgabentypen für kurze Übungen mit nicht negativen ganzzahligen Antworten. Die Auswahl orientiert sich am bayerischen LehrplanPLUS. Die Aufteilung innerhalb der Doppeljahrgangsstufen der Grundschule und die Wiederholungsthemen sind didaktische Vorschläge. Der Trainer deckt nur einen Ausschnitt der Lernbereiche ab. Für die Oberstufe enthält er kurze Rechenübungen, keine vollständigen Abituraufgaben.

- [Grundschule 1/2](https://www.lehrplanplus.bayern.de/fachlehrplan/grundschule/2/mathematik)
- [Grundschule 3/4](https://www.lehrplanplus.bayern.de/fachlehrplan/grundschule/4/mathematik)
- [Gymnasium ab Klasse 5](https://www.lehrplanplus.bayern.de/fachlehrplan/gymnasium/5/mathematik)
- [Gymnasium 12](https://www.lehrplanplus.bayern.de/fachlehrplan/gymnasium%20/12/mathematik/regulaer)
- [Gymnasium 13](https://www.lehrplanplus.bayern.de/fachlehrplan/gymnasium/13/mathematik)

## Entwicklung

In logic/curriculum.js definiert grades je Klasse die Wiederholungs- und Wahlthemen. topics enthält die Rechenregeln. logic/challengeGenerator.js verwendet das Profil für Tages-, Super-, Zeit- und Kopfnuss-Runden. Die alten Generatoren sind als Rückfall für Aufrufe ohne Profil erhalten. Ältere technische Dokumente beschreiben den früheren Stand.

Mit Node.js 24 im Projektordner `node tests/curriculum.mjs` ausführen. Der Test prüft die Themenfilter, den Antwortbereich und die Übernahme bestehender Runden mit simuliertem Browserspeicher.
