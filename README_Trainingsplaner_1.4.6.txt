Trainingsplaner 1.4.6 - Reparaturpaket

Geaendert: testspiele.js (abgeschnittenen Code ergaenzt, Firebase-URL korrigiert, UI-Initialisierung, Firestore-Listener, Buttons), index.html, config.js, version.json, sw.js (Version/Cache angeglichen).
Nicht geaendert: app.js, bestehende Trainingsdaten, Firestore-Daten.

Auf GitHub nur die 5 enthaltenen Programmdateien an den entsprechenden Stellen ersetzen. Vorhandene andere Dateien nicht loeschen.

Pruefstatus: JavaScript-Syntaxpruefung bestanden; ZIP-Integritaet geprueft.
NICHT getestet: Firebase-Livezugriff, Browser/PWA-End-to-End, Firestore-Buchungsrechte und serverseitige Konfliktsicherung.
WARNUNG: Testspiel-Buchungen koennen ohne passende Firestore-Regeln fehlschlagen. Die Konfliktpruefung in testspiele.js ist weiterhin clientseitig und nicht produktionssicher. Die 10-Minuten-Regel, Spielzeiten und die Slot-Snapshot-Logik sind noch nicht vollstaendig umgesetzt. Das Paket ist eine Reparatur der fehlenden Oberflaeche, keine Produktionsfreigabe.
