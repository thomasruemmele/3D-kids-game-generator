# Spiel-Projekt (Three.js)

Dieser Ordner ist ein Browser-Spiel mit Vite + Three.js. Es startet als funktionierende Vorlage
(Verfolgungs-Lauf mit lenken, springen, werfen, brüllen) und wird von dir zum Spiel aus dem Konzept umgebaut.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `src/main.js` | Spielablauf, Kamera, Zusammenstöße, HUD, Start/Gewonnen/Verloren |
| `src/welt.js` | `LEVEL`-Einstellungen (Tempo, Länge, Farben, Symbole) und Aufbau der Welt |
| `src/modelle.js` | lädt die fertigen 3D-Modelle (GLB) der Spielfiguren aus `public/modelle/`, Toon-Look, Größe normalisieren |
| `public/modelle/figuren.json` | Übersicht der Figuren aus dem Figuren-Schritt: id, name, rolle, Modell- und Bild-Pfad |
| `src/figuren.js` | Figuren aus 3D-Grundformen, als Fallback, wenn es für eine Figur kein Modell gibt |
| `src/stil.js` | Toon-Material und Umrisslinien (Filzstift-Look) – für alle Figuren verwenden |
| `src/steuerung.js` | Tastatur + große Touch-Knöpfe, `eingabe` und `gedrueckt()` |
| `src/audio.js` | einfache Geräusche per WebAudio |
| `scripts/smoke-test.mjs` | automatischer Test im unsichtbaren Browser |
| `NOTIZEN.md` | dein Gedächtnis zwischen den Läufen – immer lesen und aktualisieren |

## Arbeitsschritte

1. Lesen: das ausgearbeitete Konzept `../konzept/konzept.md` (falls vorhanden die Hauptquelle), die Figuren-Bilder in `public/modelle/`
   und die Original-Dateien in `../kontext/` (Zeichnungen genau ansehen: Farben, Formen, Beschriftungen in Kinderschrift).
2. `NOTIZEN.md` lesen. Kurz planen (TodoWrite), was in diesem Lauf entsteht.
3. Umsetzen: zuerst `LEVEL` in `src/welt.js` an das Konzept anpassen. Figuren: Gibt es in `public/modelle/figuren.json`
   ein Modell, dann `modelle.neu('<id>', { hoehe, drehungY })` verwenden (siehe Beispiel in `src/main.js`, die IDs dort
   an die echten IDs anpassen). Nur für Figuren ohne Modell eigene aus Grundformen in `src/figuren.js` bauen, passend zu
   Zeichnung und Figuren-Bild. Danach die Spielregeln in `src/main.js`. Lieber ein kleines, rundes Level als viele halbe.
4. `npm install` (nur falls `node_modules` fehlt), dann `npm run build`.
5. `npm run test`. Schau dir danach alle Bilder in `test-ergebnis/` an (Startbildschirm, Spiel, später, Hochformat)
   (mit dem Read-Werkzeug) und prüfe: Sieht man Heldin, Verfolger und Weg? Passen Farben zu den Zeichnungen?
   Fehlt der Browser: `npx playwright install chromium`, dann erneut testen.
6. Fehler beheben, bis Build und Test grün sind.
7. `NOTIZEN.md` aktualisieren: was umgesetzt ist, welche Zeichnung zu welcher Figur wurde, offene Ideen.
8. Zum Schluss eine kurze Zusammenfassung auf Deutsch (3–6 Sätze) für die Familie: was neu ist und wie man spielt.

## Qualität (Messlatte für jeden Lauf)

Ziel ist ein Spiel, das für ein 7-jähriges Kind atemberaubend aussieht und sich großartig anfühlt. Prüfe vor dem Abschluss jeden Punkt:

**Welt und Licht**
- Stimmige Lichtstimmung passend zur Welt, mit Tiefe: Nebel oder Farbverlauf in die Ferne, weiche Schatten, Hintergrund mit Silhouetten statt leerem Himmel.
- Bewegung überall: Pflanzen wiegen sich (Vertex-Shader oder Sinus), Partikel schweben (Instanced Points oder Sprites), Licht flackert oder wandert (z. B. Kaustiken am Boden, Lichtstrahlen von oben).
- Nachbearbeitung aus `three/examples/jsm/postprocessing/` (liegt lokal im Paket three): z. B. `EffectComposer` + `UnrealBloomPass` für Leuchtendes, `OutputPass`, sanfte Vignette per `ShaderPass`. Leuchtende Dinge bekommen `emissive` und glühen durch Bloom.
- Farben aus den Kinderzeichnungen, kräftig und freundlich. Der Look darf "wie eine lebendig gewordene Zeichnung" wirken (Toon-Material, Umrisse), aber mit modernem Licht.

**Spielgefühl ("Juice")**
- Kamera folgt weich, hat Schwung in Kurven, ein kleines Sichtfeld-Plus bei Tempo, leichtes Wackeln bei Treffern oder wenn der Verfolger ganz nah ist.
- Jede Aktion hat sichtbare und hörbare Rückmeldung: Partikel und Aufblitzen beim Sammeln, Quetschen und Strecken bei Sprüngen, kurze Zeitlupe bei besonderen Momenten, Spritzer und Blasen.
- Der Verfolger ist spürbar: Abstandsanzeige, Musik und Bildrand reagieren auf die Nähe, kurzer Schulterblick-Moment.
- Ein Anfang, der sofort fesselt (kurze Kamerafahrt oder Auftritt der Heldin) und ein Ende mit Feier (Befreiung, Tanz, Konfetti, Sterne).

**Klang**
- Musik und Geräusche mit WebAudio selbst erzeugen (keine Dateien aus dem Internet): eine fröhliche Melodie mit Begleitung, die bei Gefahr schneller und spannender wird, dazu eigene Klänge für Sammeln, Springen, Werfen, Treffer und Ziel. Ein Knopf schaltet den Ton aus.

**Kindgerecht und flüssig**
- Ohne Lesen spielbar: Symbole, Bewegung und Ton erklären alles. Große Knöpfe, nie frustrierend, nichts Gruseliges.
- Flüssig auf einem Tablet: Wiederholte Dinge mit `InstancedMesh`, Pixel-Verhältnis höchstens 2 und bei Bedarf automatisch kleiner, nicht mehr Schatten als nötig.
- Große Modelle verkleinern: Ist eine GLB in `public/modelle/` größer als etwa 3 MB, eine verkleinerte Kopie erzeugen und diese laden, z. B. `npx --yes @gltf-transform/cli optimize public/modelle/heldin.glb public/modelle/heldin-klein.glb --compress meshopt --texture-compress webp --texture-size 1024`. Mit meshopt braucht der GLTFLoader `setMeshoptDecoder(MeshoptDecoder)` aus `three/examples/jsm/libs/meshopt_decoder.module.js`. Die Originale nicht verändern.
- Texturierte Modelle (z. B. von Tripo) dürfen ihre Texturen behalten. Wenn sie im Toon-Look schlechter aussehen, ein passenderes Material wählen.

**Selbstkontrolle**
- `npm run test` macht mehrere Screenshots (`test-ergebnis/*.png`, auch im Hochformat). Sieh dir alle an. Wenn du bestimmte Momente sehen willst, erweitere `scripts/smoke-test.mjs` um weitere Screenshots (die bestehenden Prüfungen bleiben).
- Der Test-Browser rendert ohne Grafikkarte: Wenn er langsam ist, ist das kein Fehler des Spiels. Effekte dürfen aber nicht zu Fehlern in der Konsole führen.

## Regeln

- Zielgruppe Kinder (ca. 7 Jahre): kein Lesen nötig (Symbole statt Text), große Knöpfe, freundlich, nichts Gruseliges.
- Muss auf Tablet/Handy (Touch, Hochformat und Querformat) und am Computer (Tastatur) laufen.
- `window.__spiel` mit `zustand`, `distanz` und `starten()` muss erhalten bleiben (braucht der Test).
  Wenn sich das Spielprinzip ändert, `distanz` sinnvoll als "Fortschritt" weiterführen.
- Keine externen Dateien aus dem Internet laden; alles lokal, damit `dist/` offline spielbar ist.
  Bilder aus `../kontext/` dürfen nach `public/` kopiert und als Textur verwendet werden (z. B. Zeichnung als Plakat oder Sprite).
- Nur in diesem Ordner arbeiten. `../kontext/` und `../konzept/` nur lesen.
- Steht im Konzept ein Abschnitt „Vorgaben für den Spielbau“, sind diese Punkte verbindlich und gehen eigenen Ideen vor.
  Dort genannte Vorlagen in `../kontext/` (z. B. Code und Modelle in Unterordnern) dürfen in diesen Ordner kopiert werden.
- Shell: Du bist schon im Spiel-Ordner, also kein `cd`. Erlaubt sind nur einfache Befehle wie `npm …`, `npx …`, `node …`, `ls`, `cat`, `mkdir`, `cp`, `mv`
  (kein `python`, keine mit `;` verketteten Befehle). Dateien liest und änderst du mit den Read/Edit/Write-Werkzeugen.
- `vite.config.js` mit `base: './'` nicht ändern.
- Die GLB-Dateien in `public/modelle/` nicht verändern oder löschen (sie kommen aus dem Figuren-Schritt und werden bei jedem Lauf neu hineinkopiert).
  Modelle haben keine Knochen/Animation: Bewegung über Position, Drehung, Hüpfen, Wackeln (siehe `mitAnimation` in `src/main.js`).
