---
name: einrichten
description: Richtet den 3D Kids Game Generator auf diesem Rechner ein und startet ihn. Prüft Node.js und Git, installiert die Pakete, legt .env an, testet die Spielvorlage und erklärt die Schlüssel. Verwenden beim ersten Öffnen des Ordners, bei "installieren", "einrichten", "wie fange ich an" oder wenn die App nicht startet.
---

# Generator einrichten

Ziel: Am Ende läuft die App unter <http://localhost:4321> und die Person weiß, welchen Weg sie für Claude nutzt und
was er kostet. Sprich Deutsch, einfach und ohne Fachjargon. Ein Schritt nach dem anderen. Sag nach jedem Schritt kurz, was geklappt hat.

## Schritte

1. **Werkzeuge prüfen.** `node -v` (mindestens 22.12, ältere Versionen können die Spiele nicht bauen), `npm -v`, `git --version`.
   Fehlt etwas, nenne den Download (Node.js LTS von <https://nodejs.org>, Git von <https://git-scm.com>) und warte, bis die
   Person es installiert hat. Installiere nichts systemweit selbst.
   Optional: `claude --version` für den Abo-Modus und `gh --version` für „Auf GitHub sichern“.
2. **Pakete installieren:** `npm install` im Generator-Ordner.
3. **`.env` anlegen**, falls sie fehlt: `.env.example` nach `.env` kopieren (macOS/Linux `cp .env.example .env`,
   Windows `copy .env.example .env`). Eine vorhandene `.env` nie überschreiben und nie lesen.
4. **Bezahlweg für Claude klären**, mit einer Frage:
   - *Claude-Abo*: braucht Claude Code mit Anmeldung (`claude`, dann `/login`). Kostet nichts extra, verbraucht aber Nutzungslimit.
   - *API-Guthaben*: braucht einen Schlüssel aus <https://platform.claude.com> → API Keys. Grob 3–8 $ pro neuem Spiel.
   Den Schlüssel trägt die Person selbst in `.env` bei `ANTHROPIC_API_KEY=` ein. Nie in den Chat kopieren lassen.
   Danach prüfen mit `npm run zugang`. Der Befehl zeigt nur die letzten vier Zeichen.
5. **Bilder und 3D-Modelle erklären**, ohne Pflicht. Kostenlos geht: Bild selbst hochladen (z. B. mit der kostenlosen
   Gemini-App erzeugt) und 3D über Hugging Face (Hunyuan3D, TRELLIS) oder „Per Code bauen“. Bessere Qualität gibt es mit
   bezahlten Schlüsseln (Gemini, Tripo, Meshy, fal.ai). Die Tabellen stehen in `README.md`. Hinweis: Im kostenlosen
   Tripo-Tarif sind Modelle öffentlich.
6. **Spielvorlage testen:** `npm run vorlage:test`. Meldet der Test, dass der Browser fehlt:
   `cd vorlagen/threejs && npx playwright install chromium`, dann erneut testen.
7. **Wo die Spiele liegen:** Neue Spiele entstehen als eigene Ordner neben dem Generator-Ordner. Anderer Ort: in `.env`
   `SPIELE_ORDNER=` setzen. Jedes Spiel ist ein eigenes Git-Repo. Für den ersten Commit braucht Git einen Namen. Fehlt er,
   bitte die Person, im Terminal `git config --global user.name "…"` und `git config --global user.email "…"` selbst auszuführen.
8. **Starten:** Die Person startet im Terminal `npm start` und öffnet <http://localhost:4321>. Startest du selbst, dann
   im Hintergrund, und sag, wie man die App wieder beendet (Strg+C im Terminal).
9. **Erstes Spiel:** Links ein Projekt anlegen, Geschichte und Zeichnungen hochladen, dann der Bauanleitung folgen.

## Grenzen

- Keine Schlüssel lesen, ausgeben oder in Dateien außer `.env` schreiben.
- Nichts kaufen, keine Konten anlegen, nichts hochladen oder veröffentlichen.
- Bei Fehlern die Meldung kurz erklären und den nächsten konkreten Schritt nennen.
