# 3D Kids Game Generator

> **English summary:** A local web app that turns children's drawings and a story into a playable 3D browser game,
> built by Claude (Anthropic). Clone it, open the folder in Claude Code, run `/einrichten` (setup) and follow the
> steps in the app: material, concept, character images, 3D models, game. Every game lives in its own Git repository
> next to the generator. The interface and the instructions for Claude are in German. MIT licensed.

Eine kleine App, die auf deinem Rechner läuft (macOS, Windows oder Linux). Du lädst eine Geschichte oder ein Spielkonzept
und eingescannte Kinderzeichnungen oder Fotos hoch. Daraus entsteht in vier Schritten ein spielbares 3D-Spiel für den Browser:

1. **Konzept**: Claude arbeitet das Spielkonzept aus und schreibt eine Liste der Spielfiguren. Du kannst es danach von Hand ändern.
2. **Figuren-Bilder**: Ein Bildmodell (Nano Banana, OpenAI, FLUX, Stable Diffusion oder ein selbst hochgeladenes Bild) macht aus den
   Zeichnungen saubere Figuren-Bilder. Du wählst pro Figur das schönste.
3. **3D-Modelle**: Tripo, Meshy, Hunyuan3D oder TRELLIS bauen aus dem gewählten Bild ein 3D-Modell (GLB mit Textur).
   Oder Claude modelliert die Figur per Code (Blender oder Python), oder du lädst eine fertige GLB-Datei hoch.
4. **Spiel**: Claude programmiert das Spiel (Three.js) und verwendet dabei die 3D-Modelle.

Änderungswünsche schreibst du einfach dazu („Der Hai ist zu schnell“), jede Runde wird eine neue Version.

**Jedes Spiel ist ein eigenes Repo.** Legst du in der App ein Projekt an, entsteht neben dem Generator ein eigener Ordner
mit eigenem Git-Repo, z. B. `~/github/hasenmaus-abenteuer`. Darin liegen Material, Konzept, Figuren, Quellcode und alle
Versionen. Den Ordner kannst du mit einem Klick als privates Repo auf GitHub sichern und auch in Claude Code als eigenes
Projekt öffnen und dort weiterbauen.

## Beispiel: Hasenmaus-Abenteuer

| Kinderzeichnung | Im Spiel |
| --- | --- |
| <img src="docs/bilder/beispiel-zeichnung.jpg" width="400" alt="Kinderzeichnung der Unterwasser-Welt"> | <img src="docs/bilder/beispiel-spiel.jpg" width="400" alt="Dieselbe Unterwasser-Welt im 3D-Spiel"> |

<img src="docs/bilder/beispiel-figuren-3d.jpg" width="600" alt="Oben Kinderzeichnungen von Seepferdchen, Hai und Qualle, darunter die 3D-Modelle daraus">

**[▶ Spielen und sehen, wie es entstanden ist: games.trina.dev](https://games.trina.dev)**

## So sieht der Generator aus

<img src="docs/bilder/generator-3d-modelle.jpg" width="720" alt="Generator-Oberfläche, Schritt 3D-Modelle mit Heldin, Seepferdchen, Hai und Fisch">

| Figuren: Zeichnungen auswählen, Bilder erzeugen | Spiel: Versionen spielen, Änderungen wünschen |
| --- | --- |
| <img src="docs/bilder/generator-figuren.jpg" width="400" alt="Schritt Figuren"> | <img src="docs/bilder/generator-spiel.jpg" width="400" alt="Schritt Spiel"> |

- **Weboberfläche oder Claude Code:** Jeden Schritt kannst du in der Weboberfläche mit einem Klick machen oder in
  Claude Code im Chat. Beides arbeitet im selben Spiel-Ordner, du kannst also jederzeit wechseln.
- **Claude-Abo oder API:** Für jeden Lauf wählst du, ob Claude über dein Claude-Abo (Claude Code) oder über
  API-Guthaben arbeitet. Mehr dazu unter [Bezahlweg](#bezahlweg-api-guthaben-oder-claude-abo).

## Installation

Voraussetzungen:

- [Node.js](https://nodejs.org) ab Version 22.12, am besten die aktuelle LTS-Version (prüfen mit `node -v`). Mit Node 20 lassen sich die Spiele nicht bauen.
- [Git](https://git-scm.com)
- [Claude Code](https://code.claude.com) (Terminal, Desktop-App oder IDE), angemeldet mit deinem Claude-Konto
  (Windows: mit dem offiziellen Installer einrichten, nicht über `npm install -g`, sonst findet der Abo-Modus `claude` nicht)
- optional: [GitHub-CLI](https://cli.github.com) (`gh auth login`), um Spiele mit einem Klick auf GitHub zu sichern
- optional: [Blender](https://www.blender.org), damit Claude 3D-Modelle per Code bauen kann

### Mit Claude Code (empfohlen)

1. Den Generator in einen Ordner deiner Wahl klonen, z. B. `~/github`:

   ```bash
   cd ~/github
   git clone https://github.com/thomasruemmele/3D-kids-game-generator.git
   ```

2. Den Ordner `3D-kids-game-generator` in Claude Code als Projekt öffnen. In der Desktop-App: neues Projekt, Ordner
   wählen. Im Terminal: `cd 3D-kids-game-generator` und dann `claude`.
3. `/einrichten` eingeben. Claude prüft Node.js und Git, installiert die Pakete, legt die Datei `.env` an, testet die
   Spielvorlage und erklärt dir die Schlüssel. Schlüssel trägst du selbst in `.env` ein, nie in den Chat.

### Von Hand

```bash
cd ~/github
git clone https://github.com/thomasruemmele/3D-kids-game-generator.git
cd 3D-kids-game-generator
npm install
cp .env.example .env          # Windows: copy .env.example .env – dann .env öffnen und Schlüssel eintragen
npm run vorlage:test          # prüft die Spielvorlage (installiert sie und testet im Browser)
```

Falls `vorlage:test` meldet, dass der Browser fehlt: `cd vorlagen/threejs && npx playwright install chromium`, dann
`cd ../..` und `npm run vorlage:test` noch einmal.

Jedes Spiel bekommt ein eigenes Git-Repo. Hast du Git noch nie benutzt, braucht es einmal deinen Namen:
`git config --global user.name "Dein Name"` und `git config --global user.email "du@example.com"`.
Für den Abo-Modus einmal `claude` starten und mit `/login` anmelden.

Nach jeder Änderung an `.env` den Server neu starten. Den Claude-API-Schlüssel legst du in der
[Claude Console](https://platform.claude.com) unter „API Keys“ an. Er gehört nur in die Datei `.env`
(die wird nie zu GitHub hochgeladen), nicht in einen Chat.

## Starten

```bash
npm start
```

Dann im Browser <http://localhost:4321> öffnen.

1. Projekt anlegen, z. B. „Hasenmaus-Abenteuer“. Der Generator legt dafür einen eigenen Spiel-Ordner mit Git-Repo an.
2. Material hochladen: Geschichte oder Konzept (PDF, Markdown, Text), Zeichnungen und Fotos (PDF, JPG, PNG).
   Optional dazuschreiben, was es zeigt. PDF-Seiten werden im Browser zusätzlich als Bilder (`<name>-seite-N.png`)
   abgelegt, damit die Bildmodelle sie sehen können.
3. Bezahlweg für Claude wählen (API-Guthaben oder Abo).
4. **Konzept ausarbeiten** (einige Minuten). Konzept lesen, bei Bedarf ändern und speichern.
5. **Spielfiguren**: pro Figur die passenden Zeichnungen anhaken, **Bilder erzeugen**, das beste Bild anklicken.
   Die englische Beschreibung und der Stil-Wunsch steuern, wie das Bild aussieht.
6. **3D-Modell erzeugen** pro Figur: oben den 3D-Weg wählen (1–3 Minuten, bei Hugging Face mit Warteschlange auch länger,
   per Code 10–30 Minuten; läuft auch bei geschlossener Seite weiter). Das Modell lässt sich drehen und ansehen.
   Während ein neuer Versuch läuft oder scheitert, bleibt das alte Modell erhalten.
7. **Spiel bauen**. Das Live-Protokoll zeigt, was Claude gerade macht. Ein neues Spiel dauert etwa 10–30 Minuten.
8. Unter **Versionen** auf „▶ spielen“ klicken. Danach mit **Änderung umsetzen** weiter verbessern.
   Wer später ein Figuren-Bild oder Modell austauscht, bekommt es mit der nächsten Änderung ins Spiel.

Vom Tablet im selben WLAN spielen: in `.env` `HOST=0.0.0.0` setzen, neu starten und am Tablet `http://<IP-deines-Rechners>:4321` öffnen.
Das ist dann ohne Passwort für alle im WLAN erreichbar.

## Bezahlweg: API-Guthaben oder Claude-Abo

| Modus | Wie es läuft | Was es kostet |
| --- | --- | --- |
| **API-Guthaben** | Claude Agent SDK mit deinem API-Schlüssel aus der Claude Console | zieht API-Guthaben ab, auch Aktionsguthaben, das für das Agent SDK gilt. Grob 3–8 $ pro neuem Spiel, 0,50–2 $ pro Änderung. Pro Lauf gibt es einen Kostendeckel (`.env`). |
| **Claude-Abo** | Claude Code auf deinem Rechner (`claude -p`), angemeldet mit deinem Claude-Konto | im Abo enthalten, verbraucht aber dein Nutzungslimit (ein neues Spiel kann einen großen Teil eines 5-Stunden-Fensters brauchen) |

Das gilt für Schritt 1 und 4. Schritt 2 und 3 laufen über eigene Konten:

| Dienst | Schlüssel in `.env` | Kosten |
| --- | --- | --- |
| Nano Banana (Schritt 2) | `GEMINI_API_KEY` aus [Google AI Studio](https://aistudio.google.com/apikey), Abrechnung muss aktiviert sein | etwa 0,07 $ pro Bild |
| Tripo (Schritt 3) | `TRIPO_API_KEY` von der [Tripo-API-Plattform](https://platform.tripo3d.ai) | Credits pro Modell (Guthaben dort kaufen). Achtung: im kostenlosen Tripo-Tarif sind Modelle öffentlich (CC BY) |

Fehlt ein Schlüssel, ist der passende Knopf ausgegraut. Figuren ohne 3D-Modell baut Claude im Spiel aus einfachen Formen.

In beiden Modi arbeitet derselbe Agent mit denselben Anweisungen. Der Generator schaltet nur um, wie er sich anmeldet.

Worüber wirklich abgerechnet wird, steht am Anfang jedes Laufs im Protokoll („Abrechnung über API-Schlüssel …abcd“).
Die vier Zeichen findest du in der Claude Console unter API Keys wieder; die Kosten stehen unter Usage/Cost bei der
Organisation und dem Workspace dieses Schlüssels. Prüfen ohne zu bauen: `npm run zugang`.
Werte aus `.env` haben Vorrang vor Variablen aus dem Terminal (z. B. einem anderen `ANTHROPIC_API_KEY` in `~/.zshrc`).
Hinweis: Anthropic hat angekündigt, dass `claude -p` künftig standardmäßig ohne Abo-Login läuft. Falls der Abo-Modus dann nicht mehr geht, bitte ein Issue anlegen.

## Bild-Wege und 3D-Wege

Welcher Weg genommen wird, wählst du direkt über den Knöpfen (die App merkt sich die Wahl). Ein Weg, dessen Schlüssel
in `.env` fehlt, steht in der Liste mit „Schlüssel fehlt“. Die Seitenleiste zeigt unter **Verbindungen**, was bereit ist.

**Figuren-Bilder**

| Weg | Braucht | Kosten |
|---|---|---|
| Nano Banana (Gemini 3.1 Flash, 3 Pro, 2.5 Flash) | `GEMINI_API_KEY` | ca. 0,04–0,15 $ pro Bild |
| OpenAI GPT Image (1.5, 1, mini) | `OPENAI_API_KEY` | ca. 0,01–0,20 $ pro Bild |
| FLUX Kontext über fal.ai (pro, max) | `FAL_KEY` | ca. 0,04–0,08 $ pro Bild |
| Stable Diffusion auf deinem Rechner | laufende A1111/Forge-WebUI mit `--api` (`SD_WEBUI_URL`) | kostenlos |
| Selbst hochladen | nichts | kostenlos |

Beim Hochladen kopiert **Auftrag kopieren** den fertigen Bild-Auftrag in die Zwischenablage. Den fügst du z. B. in der
kostenlosen Gemini-App oder in ChatGPT zusammen mit den Zeichnungen ein und lädst das Ergebnis mit **Bild hochladen** hoch.

**3D-Modelle**

| Weg | Braucht | Kosten |
|---|---|---|
| Tripo (v3.1, v2.5) | `TRIPO_API_KEY` | ca. 20–40 Credits pro Modell |
| Meshy (Meshy 5, 4) | `MESHY_API_KEY` | ca. 20–30 Credits pro Modell |
| Hunyuan3D 2.1 über Hugging Face | nichts (`HF_TOKEN` für mehr Rechenzeit) | kostenlos, mit Warteschlange |
| TRELLIS über Hugging Face | nichts (`HF_TOKEN` für mehr Rechenzeit) | kostenlos, mit Warteschlange |
| Hunyuan3D oder TRELLIS über fal.ai | `FAL_KEY` | ca. 0,02–0,50 $ pro Modell |
| Per Code bauen (Claude) | Claude (API oder Abo), am besten Blender | wie ein kleiner Spielbau-Lauf |
| GLB-Datei hochladen | nichts | kostenlos |

**Per Code bauen**: Claude schreibt ein Skript (Blender-Python oder Python mit trimesh), baut die Figur aus Kugeln, Kapseln,
Kurven und Bändern, macht mit `ansehen.mjs` Fotos aus vier Richtungen, vergleicht sie mit dem Figuren-Bild und den Zeichnungen
und bessert nach. Das eignet sich besonders für Pflanzen, Korallen, Steine, Gebäude und alles mit vielen gleichen Teilen.
Skripte, `NOTIZEN.md` und Fotos bleiben in `figuren/<id>/code/`: Ein zweiter Durchgang (mit Wunsch, z. B. „mehr Blätter“)
baut darauf auf. Blender wird an den üblichen Orten gesucht (macOS `/Applications`, Windows `C:\Program Files\Blender Foundation`, Linux `blender`), sonst `BLENDER_BEFEHL` in `.env` setzen.
Die Anleitung für Claude steht in `vorlagen/anleitung-modell-code.md`.

## Spiel-Repos

Neue Spiele entstehen in `SPIELE_ORDNER` (Standard: der Ordner, in dem der Generator liegt). Jedes Spiel ist ein
eigenes Git-Repo mit `README.md`, `CLAUDE.md` und `.gitignore` aus `vorlagen/projekt/`. Im Generator erscheint es über
einen Link unter `projekte/<spiel>` (unter Windows eine Verzeichnis-Verknüpfung, dafür braucht es keine Adminrechte).

```
<spiel>/                 eigenes Git-Repo, z. B. ~/github/hasenmaus-abenteuer
  projekt.json           Name, Material, Figuren, Versionen, Kosten (gehört dem Generator)
  kontext/               deine Uploads (Geschichte, Zeichnungen)
  konzept/               konzept.md und figuren.json aus Schritt 1
  figuren/<id>/          Figuren-Bilder und GLB-Modelle
  figuren/<id>/code/     Skripte, NOTIZEN.md und Fotos, wenn das Modell per Code entsteht
  spiel/                 Quellcode des Spiels (Vite + Three.js), hier arbeitet Claude
  versionen/vN/          fertige, spielbare Versionen (statische Webseite, auch zum Weitergeben)
  laeufe/                Protokolle aller Läufe (nicht im Repo)
  archiv/                alte Spiel-Ordner nach "komplett neu bauen" (nicht im Repo)
```

- **Auf GitHub sichern**: Der Knopf oben im Projekt legt mit der GitHub-CLI ein **privates** Repo in deinem Konto an
  und lädt den Stand hoch. Danach heißt der Knopf **Mit GitHub abgleichen**: Er hält deine Änderungen fest (commit),
  holt den neuen Stand von GitHub (rebase) und lädt alles hoch (push). Passen beide Stände nicht automatisch zusammen,
  bleibt dein Stand lokal gesichert und nichts wird überschrieben.
- **Vorhandenes Spiel öffnen**: Ein Spiel-Repo, das du woanders geklont hast (z. B. auf einem zweiten Rechner), zeigst du
  über „Vorhandenes Spiel öffnen …“ in der Seitenleiste oder mit `npm run verknuepfen -- ~/github/mein-spiel` im Generator an.
- **In Claude Code weiterbauen**: Den Spiel-Ordner als eigenes Projekt öffnen, lokal oder in der Cloud. So kannst du
  parallel im Generator und in Claude Code am selben Spiel arbeiten und über GitHub abgleichen.

## Generator-Ordner

```
server.js                  lokaler Server
lib/                       Projekte, Repos, Läufe, Figuren, Bild- und 3D-Wege
public/                    Oberfläche
vorlagen/threejs/          Startvorlage für neue Spiele (Steuerung, Toon-Look, Test)
vorlagen/projekt/          README, CLAUDE.md und .gitignore für neue Spiel-Repos
vorlagen/anleitung-*.md    Anweisungen an Claude für Konzept, Spiel und 3D-Modell per Code
vorlagen/modell-code/      Hilfsskripte dafür (Fotos vom Modell, Blender im Hintergrund)
projekte/                  Links auf deine Spiel-Ordner (nicht im Repo)
.claude/skills/einrichten/ Skill für Claude Code: Installation Schritt für Schritt
```

## Sicherheit und Datenschutz

- Die App ist nur auf deinem Rechner erreichbar (`127.0.0.1`), außer du setzt `HOST` bewusst anders.
- Zeichnungen und Spiele bleiben auf deinem Rechner und in deinen eigenen Repos. Sie gehen nur an die Dienste, die du
  für einen Schritt auswählst (Claude, das gewählte Bildmodell, der gewählte 3D-Dienst). Lies deren Bedingungen,
  besonders bei Fotos von Kindern. Im kostenlosen Tripo-Tarif sind Modelle öffentlich (CC BY).
- Schlüssel stehen nur in `.env`. Die Datei ist in `.gitignore` und kommt nie zu GitHub.
- Der Agent läuft im Ordner `<spiel>/spiel/`. Er darf dort Dateien bearbeiten und nur bestimmte Befehle ausführen
  (`npm`, `npx`, `node`, `ls`, `cat`, `mkdir`, `cp`, `mv` …). Alles andere wird automatisch abgelehnt. Die Liste steht in
  `lib/runner.js`. Beim 3D-Modell per Code arbeitet er in `figuren/<id>/code/` und darf zusätzlich `python3` und eine
  eigene venv benutzen (Liste in `lib/laeufe.js`). Er liest die Figuren-Bilder und Zeichnungen, ändert sie aber nicht.

## Technik

- `server.js`: Express-Server mit Upload, Läufen und Live-Protokoll (Server-Sent Events)
- `lib/projekte.js`: Projekte anlegen, laden, verknüpfen; `lib/repo.js`: Git-Repo, Link und GitHub für neue Spiele
- `lib/runner.js`: startet den Agenten über das Agent SDK (API) oder `claude -p` (Abo)
- `lib/laeufe.js`: Ablauf eines Laufs: Konzept schreiben lassen, oder Modelle ins Spiel kopieren, Agent arbeiten lassen, dann selbst `npm run build` und `npm run test`, Version sichern
- `lib/figuren.js`: Spielfiguren, Bilder und 3D-Modelle
- `lib/bildwege.js`: Bild-Wege (Nano Banana in `lib/nanobanana.js`, OpenAI, fal.ai, Stable Diffusion, Hochladen)
- `lib/modellwege.js`: 3D-Wege (Tripo in `lib/tripo.js`, Meshy, Hugging Face über `@gradio/client`, fal.ai, per Code, Hochladen)
- `lib/git.js`: Abgleich mit GitHub
- `public/`: Oberfläche

## Lizenz

[MIT](LICENSE). Die Spiele, Zeichnungen und Geschichten, die du damit machst, gehören dir.
