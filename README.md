# Kopfnuss 1.31

Kopfrechnen für die bayerische Grundschule und das Gymnasium (G9).

## Ausprobieren

Im entpackten Projektordner `python3 -m http.server 8000` starten und http://localhost:8000 öffnen. Die App verwendet JavaScript-Module und lädt JSON-Dateien über HTTP.

Beim ersten Start die Klasse wählen und mindestens ein Thema markieren. Für Klasse 1 ist „Plus bis 5“ voreingestellt. Ab Klasse 2 beginnt die Vorauswahl mit einer Wiederholung. Über ☰ → Klasse · Themen ändern kann man jederzeit Themen einzeln hinzufügen oder abwählen. Für eine gezielte Übung nur ein Thema markieren.

Die Auswahl bleibt auf diesem Gerät im jeweiligen Browser gespeichert. Beim Wechsel werden offene Runden neu bestückt. Geschaffte Runden, Sterne, Streak und Diamanten bleiben erhalten. Es gibt keinen automatischen Klassenwechsel oder Freischalttermin.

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
