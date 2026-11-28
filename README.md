# Spiele-Generator

Eine kleine App, die auf deinem Mac läuft: Du lädst ein Spielkonzept und eingescannte Kinderzeichnungen oder Fotos hoch,
und daraus entsteht in vier Schritten ein spielbares 3D-Spiel für den Browser:

1. **Konzept**: Claude arbeitet das Spielkonzept aus und schreibt eine Liste der Spielfiguren. Du kannst es danach von Hand ändern.
2. **Figuren-Bilder**: Nano Banana (Googles Bildmodell) macht aus den Zeichnungen saubere Figuren-Bilder. Du wählst pro Figur das schönste.
3. **3D-Modelle**: Tripo baut aus dem gewählten Bild ein 3D-Modell (GLB mit Textur).
4. **Spiel**: Claude programmiert das Spiel und verwendet dabei die 3D-Modelle.

Änderungswünsche schreibst du einfach dazu („Der Hai ist zu schnell“), jede Runde wird eine neue Version.

## Bezahlweg: API-Guthaben oder Claude-Abo

| Modus | Wie es läuft | Was es kostet |
| --- | --- | --- |
| **API-Guthaben** | Claude Agent SDK mit deinem API-Schlüssel aus der Claude Console | zieht API-Guthaben ab, auch Aktionsguthaben, das für das Agent SDK gilt. Grob 3–8 $ pro neuem Spiel, 0,50–2 $ pro Änderung. Pro Lauf gibt es einen Kostendeckel (`.env`). |
| **Claude-Abo** | Claude Code auf deinem Mac (`claude -p`), angemeldet mit deinem Claude-Konto | im Abo enthalten, verbraucht aber dein Nutzungslimit (ein neues Spiel kann einen großen Teil eines 5-Stunden-Fensters brauchen) |

Das gilt für Schritt 1 und 4. Schritt 2 und 3 laufen über eigene Konten:

| Dienst | Schlüssel in `.env` | Kosten |
| --- | --- | --- |
| Nano Banana (Schritt 2) | `GEMINI_API_KEY` aus [Google AI Studio](https://aistudio.google.com/apikey), Abrechnung muss aktiviert sein | etwa 0,07 $ pro Bild |
| Tripo (Schritt 3) | `TRIPO_API_KEY` von der [Tripo-API-Plattform](https://platform.tripo3d.ai) | Credits pro Modell (Guthaben dort kaufen). Achtung: im kostenlosen Tripo-Tarif sind Modelle öffentlich (CC BY) |

Fehlt ein Schlüssel, ist der passende Knopf ausgegraut. Figuren ohne 3D-Modell baut Claude im Spiel aus einfachen Formen.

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
cp .env.example .env          # dann .env öffnen und die Schlüssel eintragen
npm run vorlage:test           # prüft die Spielvorlage (installiert sie und testet im Browser)
```

Falls `vorlage:test` meldet, dass der Browser fehlt: `cd vorlagen/threejs && npx playwright install chromium`.

Nach jeder Änderung an `.env` den Server neu starten. Den Claude-API-Schlüssel legst du in der [Claude Console](https://platform.claude.com) unter „API Keys“ an. Er gehört nur in die Datei `.env`
(die wird nie zu GitHub hochgeladen), nicht in einen Chat.

## Starten

```bash
npm start
```

Dann im Browser <http://localhost:4321> öffnen.

1. Projekt anlegen, z. B. „Hasenmaus-Abenteuer“.
2. Material hochladen: Konzept (PDF, Markdown, Text), Zeichnungen und Fotos (PDF, JPG, PNG). Optional dazuschreiben, was es zeigt.
   PDF-Seiten werden im Browser zusätzlich als Bilder (`<name>-seite-N.png`) abgelegt, damit Nano Banana sie sehen kann.
3. Bezahlweg für Claude wählen (API-Guthaben oder Abo).
4. **Konzept ausarbeiten** (einige Minuten). Konzept lesen, bei Bedarf ändern und speichern.
5. **Spielfiguren**: pro Figur die passenden Zeichnungen anhaken, **Bilder erzeugen**, das beste Bild anklicken.
   Die englische Beschreibung und der Stil-Wunsch steuern, wie das Bild aussieht.
6. **3D-Modell erzeugen** pro Figur (1–3 Minuten, läuft auch bei geschlossener Seite weiter). Das Modell lässt sich drehen und ansehen.
7. **Spiel bauen**. Das Live-Protokoll zeigt, was Claude gerade macht. Ein neues Spiel dauert etwa 10–30 Minuten.
8. Unter **Versionen** auf „▶ spielen“ klicken. Danach mit **Änderung umsetzen** weiter verbessern.
   Wer später ein Figuren-Bild oder Modell austauscht, bekommt es mit der nächsten Änderung ins Spiel.

Vom Tablet im selben WLAN spielen: in `.env` `HOST=0.0.0.0` setzen, neu starten und am Tablet `http://<IP-deines-Macs>:4321` öffnen.
Das ist dann ohne Passwort für alle im WLAN erreichbar.

## Was wo liegt

```
projekte/<projekt>/
  projekt.json      Name, Kontext, Versionen, Kosten
  kontext/          deine Uploads
  konzept/          konzept.md und figuren.json aus Schritt 1
  figuren/<id>/     Bilder von Nano Banana und GLB-Modelle von Tripo
  spiel/            Quellcode des Spiels (Vite + Three.js), hier arbeitet Claude
  versionen/vN/     fertige, spielbare Versionen (statische Webseite, auch zum Weitergeben)
  laeufe/           Protokolle aller Läufe
  archiv/           alte Spiel-Ordner nach "komplett neu bauen"
vorlagen/threejs/   Startvorlage für neue Spiele (Steuerung, Toon-Look, Test)
vorlagen/anleitung-konzept.md   Anweisung für Schritt 1
vorlagen/anleitung-threejs.md   Anweisung für Schritt 4
```

`projekte/` ist nicht im Git-Repository, damit die Zeichnungen privat bleiben.

## Projekt als eigenes Git-Repo (mit der Cloud abgleichen)

Ein Projekt kann ein eigenes privates Repo sein, damit du parallel hier im Generator und in Claude Code in der Cloud
daran arbeiten kannst. Dazu liegt das Repo irgendwo auf dem Mac, und `projekte/<projekt>` ist ein symbolischer Link darauf:

```
ln -s ~/github/hasenmaus-abenteuer projekte/hasenmaus-abenteuer
```

Sobald der Projektordner ein Git-Repo ist, zeigt der Generator oben den Knopf **Mit GitHub abgleichen**. Er hält deine
Änderungen fest (commit), holt den neuen Stand von GitHub (rebase) und lädt alles hoch (push). Passen beide Stände nicht
automatisch zusammen, bleibt dein Stand lokal gesichert und nichts wird überschrieben. Das Repo braucht eine `.gitignore`
mit mindestens `.env`, `spiel/node_modules/`, `spiel/dist/`, `laeufe/` und `archiv/`.

## Sicherheit

Der Agent läuft auf deinem Mac, im Ordner `projekte/<projekt>/spiel/`. Er darf dort Dateien bearbeiten und nur
bestimmte Befehle ausführen (`npm`, `npx`, `node`, `ls`, `cat`, `mkdir`, `cp`, `mv` …). Alles andere wird automatisch abgelehnt.
Die Liste steht in `lib/runner.js`.

## Technik

- `server.js`: Express-Server mit Upload, Läufen und Live-Protokoll (Server-Sent Events)
- `lib/runner.js`: startet den Agenten über das Agent SDK (API) oder `claude -p` (Abo)
- `lib/laeufe.js`: Ablauf eines Laufs: Konzept schreiben lassen, oder Modelle ins Spiel kopieren, Agent arbeiten lassen, dann selbst `npm run build` und `npm run test`, Version sichern
- `lib/figuren.js`, `lib/nanobanana.js`, `lib/tripo.js`: Spielfiguren, Bilder und 3D-Modelle
- `public/`: Oberfläche
