# 3D Kids Game Generator

Dieser Ordner ist eine lokale Web-App. Familien machen damit aus Kinderzeichnungen und einer Geschichte ein spielbares
3D-Spiel für den Browser. Die App läuft auf dem Rechner der Person, die diesen Ordner geöffnet hat, und zwar unter
<http://localhost:4321>. Jedes Spiel entsteht in einem eigenen Ordner mit eigenem Git-Repo neben diesem Ordner.

Antworte auf Deutsch, in kurzen Sätzen und ohne Fachjargon. Viele Nutzerinnen und Nutzer sind Eltern, keine Entwickler.

## Wenn jemand den Ordner zum ersten Mal öffnet

Biete an, die Installation mit dem Skill `einrichten` (`/einrichten`) zu machen. Er prüft Node.js und Git, installiert
die Pakete, legt `.env` an, testet die Spielvorlage und startet die App.

## Wichtige Regeln

- **Schlüssel nie im Chat.** API-Schlüssel (Anthropic, Gemini, Tripo usw.) trägt die Person selbst in `.env` ein.
  Bitte nie darum, einen Schlüssel in den Chat zu kopieren. Gib `.env` nie aus und lies sie nicht vor. Prüfen geht ohne
  Ausgabe des Werts, z. B. mit `npm run zugang` oder über die Seitenleiste „Verbindungen“ in der App.
- **Kosten ansprechen.** Bevor du einen Weg empfiehlst, sag, ob er etwas kostet (siehe Tabellen in `README.md`).
  Der Abo-Modus nutzt das Claude-Abo der Person, der API-Modus ihr API-Guthaben.
- **Zeichnungen bleiben privat.** `projekte/` und die Spiel-Ordner kommen nie in dieses Repo. Ein Spiel-Repo auf GitHub
  ist immer privat, außer die Familie will es ausdrücklich anders.
- **Kein Push und kein Veröffentlichen ohne ausdrücklichen Wunsch.** Das gilt für dieses Repo und für die Spiel-Repos.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `server.js` | Express-Server: Upload, Läufe, Live-Protokoll |
| `lib/projekte.js` | Projekte anlegen, laden und verknüpfen (`SPIELE_ORDNER`, Link unter `projekte/<slug>`) |
| `lib/repo.js` | Git-Repo für neue Spiele, Link (Windows: Junction), „Auf GitHub sichern“ über die GitHub-CLI |
| `lib/git.js` | „Mit GitHub abgleichen“ (commit, rebase, push) |
| `lib/laeufe.js`, `lib/runner.js` | Claude-Läufe über Agent SDK (API) oder `claude -p` (Abo) |
| `lib/figuren.js`, `lib/bildwege.js`, `lib/modellwege.js` | Spielfiguren, Bild-Wege, 3D-Wege |
| `public/` | Oberfläche |
| `vorlagen/threejs/` | Startvorlage für jedes Spiel (wird nach `<spiel>/spiel/` kopiert) |
| `vorlagen/projekt/` | README, CLAUDE.md und .gitignore für jedes neue Spiel-Repo |
| `vorlagen/anleitung-*.md` | Anweisungen an Claude für Konzept, Spiel und 3D-Modell per Code |

## Befehle

```bash
npm install            # Pakete installieren
npm run vorlage:test   # Spielvorlage bauen und im unsichtbaren Browser testen
npm run zugang         # prüfen, worüber der API-Modus abrechnet (ohne zu bauen)
npm start              # App starten, dann http://localhost:4321 öffnen
npm run verknuepfen -- <pfad>   # vorhandenes Spiel-Repo (z. B. frisch geklont) im Generator anzeigen
```

Nach jeder Änderung an `.env` oder am Server-Code die App neu starten.

## Am Generator selbst arbeiten

Ursache vor Fix. Nach Änderungen an `lib/` oder `server.js` die App starten und den betroffenen Weg im Browser prüfen.
Nach Änderungen an `vorlagen/threejs/` `npm run vorlage:test` laufen lassen. Die Anleitungen in `vorlagen/` sind die
Prompts für Claude: kurz, eindeutig und auf Deutsch halten.
