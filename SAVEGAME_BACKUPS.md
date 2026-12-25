# Spielstände und Backups

## Gespeicherte Daten

Ein Spielstand enthält ausschließlich freigegebene Spielfelder:

- `progress`: insgesamt gelöste Aufgaben und Challenges, Tageszähler und letztes Aktivitätsdatum.
- `dailyChallenges`, `kopfnussChallenge`, `zeitChallenge` und `challengeDate`: Aufgaben, Status und Datum der Tages-Challenges.
- `streak`: aktueller und längster Streak, letztes Aktivitätsdatum, Freeze- und Verluststatus.
- `diamonds`, `diamondsEarned`, `streakStones`, `milestoneProgress`.
- `unlockedPacks`, `packTasksSinceUnlock`, `unlockedBackgrounds`, `selectedBackground`.
- `learningProfile`, `audioMuted`.
- `eventStates`: für jede konfigurierte oder lokal bekannte Event-ID Währung, Aufgabenfortschritt und freigeschaltete Hintergründe, auch wenn ein Event gerade inaktiv ist.
- Metadaten: eindeutige `id`, `createdAt`, `updatedAt` (ISO-Zeitstempel), `appVersion`, `schemaVersion`, `mode`, letzter Challenge-Typ und berechnete Vorschauwerte.

Archiv, Dateizugriffe, Ordner-Handles, Erinnerungsdaten, Entwicklungsrechte, Debugdaten, Caches und temporäre UI-Zustände gehören nicht zum Spielstand. Produktion und Entwicklung verwenden getrennte Archive, Einstellungen und Ordner-Handles.

## Formate, Versionen und Grenzen

- Spielstand-Schema: Version **1**. Backup-Format: `kopfnuss-savegame-backup`, Formatversion **1**.
- Es werden höchstens fünf lokale Archivstände und höchstens fünf externe Spielstände angezeigt bzw. verwaltet. Ein manueller Export enthält den aktuellen Stand sowie bis zu vier weitere unterschiedliche Stände.
- Importdateien sind auf 5 MiB begrenzt. Vor dem Schreiben werden Format, Version, Pflichtfelder, Datentypen und Wertebereiche geprüft. Nicht unterstützte und neuere Schemata werden abgelehnt.
- Version 1 wird validiert und auf erlaubte Felder reduziert. Die derzeitige Implementierung kennt keine Migration aus einem älteren, anders versionierten Schema; das Alias-Feld `saveGameSchemaVersion: 1` wird unterstützt.
- Ein Import verändert den Spielstand erst nach ausdrücklicher Bestätigung. Vor dem Ersetzen wird der aktuelle Zustand gesichert; bei fehlgeschlagenem Schreiben bleibt die Wiederherstellung geschützt.

Die Prüfungen sind lokal und nicht kryptografisch: Sie können einen beschädigten oder manipulierten JSON-Inhalt erkennen, aber nicht die Echtheit eines Backups beweisen.

## Lokales Archiv und Ordnersicherung

Das Archiv bevorzugt IndexedDB und verwendet den bisherigen lokalen Speicher als Rückfall, sofern IndexedDB nicht verfügbar ist. Die laufenden Spieldaten bleiben im bestehenden Speichersystem. Ein Snapshot pro erfolgreichem Challenge-Abschluss wird still im Hintergrund gespeichert; Folgeänderungen aktualisieren den jüngsten Stand ohne neue Archiv-ID.

Die optionale automatische Ordnersicherung ist standardmäßig aus und wird nur bei sicherem Kontext, File System Access API, Schreibfunktionen, IndexedDB und Web Locks zur tabübergreifenden Schreibserialisierung angeboten. Der Ordner wird nur nach bewusster Auswahl und Berechtigungsfreigabe verknüpft. Ein eigener Unterordner je Installation und Modus enthält höchstens fünf bestätigte automatische JSON-Backups. Manuelle Downloads bleiben davon getrennt. Unbekannte oder nachträglich ersetzte Dateien werden nicht überschrieben oder gelöscht. Beim Ausschalten und beim Reset werden nur die lokale Verknüpfung und Metadaten entfernt; bereits geschriebene externe Dateien bleiben bestehen.

Der Browser kann Berechtigungen entziehen oder den gewählten Ordner unzugänglich machen. Dann pausiert die automatische Sicherung und muss im Spielstand-Menü erneut verbunden werden. Während des Spiels werden keine Berechtigungsdialoge geöffnet. Bei nicht unterstützten Browsern bleibt der manuelle Download verfügbar.

## 14-Tage-Erinnerung

Die Erinnerung ist standardmäßig aktiviert und wird ab 50 gelösten Aufgaben relevant. Ein erfolgreicher manueller Download oder bestätigtes automatisches Ordner-Backup gilt als externes Backup; ein lokaler Autosave nicht. Bei neuem Fortschritt kann frühestens 14 × 24 Stunden nach dem letzten externen Backup bzw. dem letzten Aufschieben erinnert werden. Die Auswahl und Zeitpunkte sind pro Modus gespeichert, außerhalb der Spielstand-Snapshots.

## Kurztest auf dem Handy

1. Öffne **Spielstand** und exportiere ein Backup. Prüfe, dass der Browser den Download meldet; sichere die Datei an einem erreichbaren Ort.
2. Wenn die Funktion angeboten wird, wähle ausdrücklich einen Testordner, schließe eine Challenge ab und prüfe den erzeugten Unterordner. Wiederhole den Abschluss sechsmal und kontrolliere, dass höchstens fünf automatische Dateien verbleiben.
3. Lade die Backup-Datei über das Onboarding eines frischen Testprofils und bestätige erst nach Prüfung der Vorschau. Vergleiche Klasse, Diamanten, Streak und Hintergründe.
4. Teste den Offline-Neustart nach dem App-Update sowie Abbruch und Reset ausschließlich mit einem entbehrlichen Profil.

## Browser-Testmatrix

| Umgebung | Status dieses Changes | Prüfschritt |
| --- | --- | --- |
| Android Chrome | Nicht auf echtem Gerät getestet | Download, Ordnerauswahl, sechs automatische Sicherungen, Offline-Neustart |
| iOS Safari | Nicht getestet; keine Emulation als Ersatz gewertet | Import/Export-Dateiauswahl, Onboarding und Offline-Neustart |
| Desktop Chrome | Automatisierte API-Simulation; echter Browser nicht getestet | Ordnerberechtigung, Rotation, ersetzte Datei und manuelle Datei im selben Verzeichnis |
| Firefox | Nicht auf echtem Browser getestet | Menü blendet optionale Ordnersicherung aus; manueller Download bleibt verfügbar |
| Installierte PWA | Nicht auf echtem Gerät getestet | Update aus altem Cache, Offline-Neustart und Backup-Auswahl |

Das Löschen von Websitedaten kann IndexedDB und damit lokale Speicherstände sowie die Ordnerverknüpfung entfernen. Es löscht keine externen Backups. Externe Dateien müssen gegebenenfalls manuell auf dem jeweiligen Gerät ausgewählt werden.
