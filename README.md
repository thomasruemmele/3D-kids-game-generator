# Spiele-Generator

Eine kleine App, die auf deinem Mac läuft: Du lädst ein Spielkonzept und eingescannte Kinderzeichnungen hoch,
wählst die Engine und den Bezahlweg, und Claude programmiert daraus ein spielbares 3D-Spiel für den Browser.
Änderungswünsche schreibst du einfach dazu („Der Hai ist zu schnell“), jede Runde wird eine neue Version.

## Bezahlweg: API-Guthaben oder Claude-Abo

| Modus | Wie es läuft | Was es kostet |
| --- | --- | --- |
| **API-Guthaben** | Claude Agent SDK mit deinem API-Schlüssel aus der Claude Console | zieht API-Guthaben ab, auch Aktionsguthaben, das für das Agent SDK gilt. Grob 3–8 $ pro neuem Spiel, 0,50–2 $ pro Änderung. Pro Lauf gibt es einen Kostendeckel (`.env`). |
| **Claude-Abo** | Claude Code auf deinem Mac (`claude -p`), angemeldet mit deinem Claude-Konto | im Abo enthalten, verbraucht aber dein Nutzungslimit (ein neues Spiel kann einen großen Teil eines 5-Stunden-Fensters brauchen) |

In beiden Modi arbeitet derselbe Agent mit denselben Anweisungen. Der Generator schaltet nur um, wie er sich anmeldet.
Hinweis: Anthropic hat angekündigt, dass `claude -p` künftig standardmäßig ohne Abo-Login läuft. Falls der Abo-Modus dann nicht mehr geht, sag Bescheid. Das lässt sich anpassen.

## Einrichten (einmalig)

Voraussetzungen: [Node.js](https://nodejs.org) ab Version 20.12 (`node -v`), Git und für den Abo-Modus
[Claude Code](https://code.claude.com) (`claude` im Terminal, einmal mit `/login` anmelden).

```bash
cd ~/github
git clone https://github.com/thomasruemmele/spiele-generator.git
cd spiele-generator
npm install
cp .env.example .env          # dann .env öffnen und ANTHROPIC_API_KEY eintragen
npm run vorlage:test           # prüft die Spielvorlage (installiert sie und testet im Browser)
```

Falls `vorlage:test` meldet, dass der Browser fehlt: `cd vorlagen/threejs && npx playwright install chromium`.

Den API-Schlüssel legst du in der [Claude Console](https://platform.claude.com) unter „API Keys“ an. Er gehört nur in die Datei `.env`
(die wird nie zu GitHub hochgeladen), nicht in einen Chat.

## Starten

```bash
npm start
```

Dann im Browser <http://localhost:4321> öffnen.

1. Projekt anlegen, z. B. „Hasenmaus-Abenteuer“.
2. Kontext hochladen: Konzept (PDF, Markdown, Text) und Zeichnungen (PDF, JPG, PNG). Optional dazuschreiben, was eine Zeichnung zeigt.
3. Engine (zurzeit Three.js) und Bezahlweg wählen.
4. **Spiel bauen**. Das Live-Protokoll zeigt, was Claude gerade macht. Ein neues Spiel dauert etwa 10–30 Minuten.
5. Unter **Versionen** auf „▶ spielen“ klicken. Danach mit **Änderung umsetzen** weiter verbessern.

Vom Tablet im selben WLAN spielen: in `.env` `HOST=0.0.0.0` setzen, neu starten und am Tablet `http://<IP-deines-Macs>:4321` öffnen.
Das ist dann ohne Passwort für alle im WLAN erreichbar.

## Was wo liegt

```
projekte/<projekt>/
  projekt.json      Name, Kontext, Versionen, Kosten
  kontext/          deine Uploads
  spiel/            Quellcode des Spiels (Vite + Three.js), hier arbeitet Claude
  versionen/vN/     fertige, spielbare Versionen (statische Webseite, auch zum Weitergeben)
  laeufe/           Protokolle aller Läufe
  archiv/           alte Spiel-Ordner nach "komplett neu bauen"
vorlagen/threejs/   Startvorlage für neue Spiele (Steuerung, Toon-Look, Test)
vorlagen/anleitung-threejs.md   Grundanweisung für den Agenten
```

`projekte/` ist nicht im Git-Repository, damit die Zeichnungen privat bleiben.

## Sicherheit

Der Agent läuft auf deinem Mac, im Ordner `projekte/<projekt>/spiel/`. Er darf dort Dateien bearbeiten und nur
bestimmte Befehle ausführen (`npm`, `npx`, `node`, `ls`, `cat`, `mkdir`, `cp`, `mv` …). Alles andere wird automatisch abgelehnt.
Die Liste steht in `lib/runner.js`.

## Technik

- `server.js`: Express-Server mit Upload, Läufen und Live-Protokoll (Server-Sent Events)
- `lib/runner.js`: startet den Agenten über das Agent SDK (API) oder `claude -p` (Abo)
- `lib/laeufe.js`: Ablauf eines Laufs: Agent arbeiten lassen, dann selbst `npm run build` und `npm run test`, Version sichern
- `public/`: Oberfläche
