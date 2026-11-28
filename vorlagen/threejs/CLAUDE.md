# Spiel-Projekt (Three.js)

Dieser Ordner ist ein Browser-Spiel mit Vite + Three.js. Es startet als funktionierende Vorlage
(Verfolgungs-Lauf mit lenken, springen, werfen, brüllen) und wird von dir zum Spiel aus dem Konzept umgebaut.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `src/main.js` | Spielablauf, Kamera, Zusammenstöße, HUD, Start/Gewonnen/Verloren |
| `src/welt.js` | `LEVEL`-Einstellungen (Tempo, Länge, Farben, Symbole) und Aufbau der Welt |
| `src/figuren.js` | Heldin, Verfolger, Hindernisse, Sammel- und Wurfobjekte, Deko aus 3D-Grundformen |
| `src/stil.js` | Toon-Material und Umrisslinien (Filzstift-Look) – für alle Figuren verwenden |
| `src/modelle.js` | `mitModell()`: fertige 3D-Modelle (GLB) aus `public/modelle/` laden, mit Ersatzfigur |
| `KONZEPT.md` | ausgearbeitetes Spielkonzept aus dem Konzept-Schritt (falls vorhanden, nur lesen) |
| `public/modelle/` | 3D-Modelle der Figuren und `modelle.json` (falls vorhanden, nicht ändern) |
| `src/steuerung.js` | Tastatur + große Touch-Knöpfe, `eingabe` und `gedrueckt()` |
| `src/audio.js` | einfache Geräusche per WebAudio |
| `scripts/smoke-test.mjs` | automatischer Test im unsichtbaren Browser |
| `NOTIZEN.md` | dein Gedächtnis zwischen den Läufen – immer lesen und aktualisieren |

## Arbeitsschritte

1. Kontext lesen: zuerst `KONZEPT.md` (falls vorhanden), dann alle Dateien in `../kontext/` (Zeichnungen genau ansehen: Farben, Formen, Beschriftungen in Kinderschrift)
   und `public/modelle/modelle.json` (falls vorhanden: welche Figuren schon ein fertiges 3D-Modell haben).
2. `NOTIZEN.md` lesen. Kurz planen (TodoWrite), was in diesem Lauf entsteht.
3. Umsetzen: zuerst `LEVEL` in `src/welt.js` und die Figuren in `src/figuren.js` an Konzept und Zeichnungen anpassen,
   dann Spielregeln in `src/main.js`. Lieber ein kleines, rundes Level als viele halbe.
   Figuren mit fertigem 3D-Modell: `mitModell('<id>', baueErsatz(), { hoehe })` aus `src/modelle.js` verwenden (siehe unten).
4. `npm install` (nur falls `node_modules` fehlt), dann `npm run build`.
5. `npm run test`. Schau dir danach `test-ergebnis/screenshot.png` und `test-ergebnis/startbildschirm.png` an
   (mit dem Read-Werkzeug) und prüfe: Sieht man Heldin, Verfolger und Weg? Passen Farben zu den Zeichnungen?
   Fehlt der Browser: `npx playwright install chromium`, dann erneut testen.
6. Fehler beheben, bis Build und Test grün sind.
7. `NOTIZEN.md` aktualisieren: was umgesetzt ist, welche Zeichnung zu welcher Figur wurde, offene Ideen.
8. Zum Schluss eine kurze Zusammenfassung auf Deutsch (3–6 Sätze) für Thomas: was neu ist und wie man spielt.

## 3D-Modelle aus dem Figuren-Schritt

Wenn `public/modelle/modelle.json` existiert, wurden die Figuren dort aus den Kinderzeichnungen schon als 3D-Modell erzeugt.
Diese Modelle sind das Aussehen der Figur. Baue sie nicht aus Grundformen nach, sondern lade sie:

```js
import { mitModell } from './modelle.js';
const held = mitModell('hasenmaus', baueHeld(), { hoehe: 1.4 }); // baueHeld() bleibt als Ersatzfigur
// in der Spielschleife wie gewohnt: held.userData.animiere(zeit, tempo)
```

- `mitModell` lädt im Hintergrund und gibt sofort eine Gruppe zurück. Für Kollisionen also feste Maße benutzen, nicht die Modellgröße.
- Die Modelle haben keine Knochen. `animiere` lässt sie beim Laufen hüpfen und schaukeln (`wackeln: 0` schaltet das ab).
  Für mehr Leben die ganze Gruppe drehen, kippen oder skalieren (z. B. Sprung strecken, Treffer quetschen).
- Blickrichtung prüfen: Voreingestellt ist `drehung: Math.PI`. Schaut die Figur auf dem Test-Screenshot falsch herum, `drehung` anpassen.
- Für Gegenstände, die oft vorkommen (Sammel- oder Wurfobjekte), lieber `{ umrisse: false }` und wenige Exemplare gleichzeitig.
- Die Dateien in `public/modelle/` nicht verändern oder löschen. Sie werden bei jedem Lauf neu hineinkopiert.

## Regeln

- Zielgruppe Kinder (ca. 7 Jahre): kein Lesen nötig (Symbole statt Text), große Knöpfe, freundlich, nichts Gruseliges.
- Muss auf Tablet/Handy (Touch, Hochformat und Querformat) und am Computer (Tastatur) laufen.
- `window.__spiel` mit `zustand`, `distanz` und `starten()` muss erhalten bleiben (braucht der Test).
  Wenn sich das Spielprinzip ändert, `distanz` sinnvoll als "Fortschritt" weiterführen.
- Keine externen Dateien aus dem Internet laden; alles lokal, damit `dist/` offline spielbar ist.
  Bilder aus `../kontext/` dürfen nach `public/` kopiert und als Textur verwendet werden (z. B. Zeichnung als Plakat oder Sprite).
- Nur in diesem Ordner arbeiten. `../kontext/` nur lesen.
- Shell: Du bist schon im Spiel-Ordner, also kein `cd`. Erlaubt sind nur einfache Befehle wie `npm …`, `npx …`, `node …`, `ls`, `cat`, `mkdir`, `cp`, `mv`
  (kein `python`, keine mit `;` verketteten Befehle). Dateien liest und änderst du mit den Read/Edit/Write-Werkzeugen.
- `vite.config.js` mit `base: './'` nicht ändern.
