# Anleitung: 3D-Modell per Code

Du modellierst eine Spielfigur oder ein Spielobjekt für ein 3D-Kinderspiel (Three.js im Browser, Kinder um 7 Jahre)
**per Skript**, ohne KI-3D-Dienst. So, wie man es in Blender mit Python machen würde: aus Kugeln, Kapseln, Zylindern,
Kurven und Bändern, weich verschmolzen, mit klaren Farben. Ziel ist ein Modell, das wie die Vorlage aussieht, sauber ist
und im Spiel gut läuft.

## Ergebnis

- `modell.glb` in diesem Ordner (binäres glTF). Das holt der Generator am Ende ab.
- `vorschau.png`: das letzte Foto vom Modell (aus `node ansehen.mjs modell.glb vorschau.png`).
- Die Skripte, mit denen es entsteht (z. B. `modell.py`), und `NOTIZEN.md` mit: was das Skript macht, wie man es startet,
  welche Zahlen man ändern kann (Größe, Farben, Anzahl Blätter …), was noch besser werden könnte.
  Damit kann man das Modell später nachbessern, statt neu anzufangen.

## Regeln für das Modell

- **Ausrichtung:** Y ist oben, die Figur schaut nach **+Z** (zur Kamera „vorne“). Der tiefste Punkt liegt bei y = 0,
  die Mitte unten bei x = 0, z = 0.
- **Größe:** in Metern, wie im Spiel gedacht. Eine Figur etwa 1 bis 2 hoch, eine Pflanze 0,5 bis 3, ein Stein nach Gefühl.
- **Dreiecke:** 2 000 bis 30 000. Lieber weniger und dafür weich (Glätten, Subdivision vor dem Export anwenden).
- **Farben:** kräftig und freundlich wie in den Kinderzeichnungen. Entweder wenige Materialien mit Grundfarbe
  (Principled BSDF: Base Color, Roughness ~0.6, Metallic 0) oder Farbe pro Ecke (Vertex Colors). Keine Bild-Texturen nötig.
  Das Spiel zeichnet die Figuren im Toon-Look mit Umrisslinie: klare Farbflächen wirken besser als feines Rauschen.
- **Teile benennen**, die sich bewegen sollen (z. B. `kopf`, `schwanz`, `flosse_links`, `blatt_03`), als eigene Objekte.
  Das Spiel kann sie dann wackeln lassen. Alles andere darf zu einem Objekt verschmolzen sein.
- Keine Kamera, kein Licht, keine Bodenplatte exportieren. Keine Animation nötig.
- Nichts Gruseliges: rund, weich, freundlich.

## Werkzeuge

- **Blender:** Skript schreiben (`modell.py`), dann `node blender.mjs modell.py`. Blender startet ohne Fenster und
  mit leerer Werkseinstellung. Im Skript zuerst die Szene leeren (`bpy.ops.wm.read_factory_settings(use_empty=True)`),
  am Ende exportieren:
  `bpy.ops.export_scene.gltf(filepath="modell.glb", export_format="GLB", export_yup=True, export_apply=True)`.
  Modifier (Subdivision, Remesh, Smooth, Decimate) vor dem Export anwenden, Normalen glätten (`shade_smooth`).
  Achtung: Blender ist Z-oben und schaut nach −Y; der glTF-Export dreht das. In Blender also nach **−Y** modellieren,
  damit die Figur im Spiel nach +Z schaut.
- **Python mit trimesh:** `python3 -m venv .venv`, `.venv/bin/pip install numpy trimesh scipy scikit-image`, Skript mit
  `.venv/bin/python modell.py` starten. Weiche Formen gelingen gut über ein Distanzfeld mit Marching Cubes
  (Kugeln und Kapseln mit „smooth min“ verschmelzen), danach `trimesh.smoothing.filter_taubin` und
  `simplify_quadric_decimation`. Farbe pro Ecke über `mesh.visual.vertex_colors`. Export: `mesh.export("modell.glb")`.
- **Node-Skript:** nur wenn es nicht anders geht (z. B. ein GLB direkt aus Dreiecken schreiben).
- **Ansehen:** `node ansehen.mjs modell.glb vorschau.png` macht ein Bild mit vier Ansichten
  (oben links vorne, oben rechts schräg, unten links Seite, unten rechts hinten) und meldet Größe, Dreiecke und Materialien.
  **Sieh dir das Bild jedes Mal mit dem Read-Werkzeug an.**

## Ablauf

1. Alle Vorlagen ansehen (Read-Werkzeug): das gewählte Figuren-Bild ist die Hauptvorlage, die Kinderzeichnungen zeigen,
   worauf es dem Kind ankommt (Farben, Anzahl von Dingen, Besonderheiten). Gibt es `NOTIZEN.md` und Skripte von früher,
   lies sie und baue darauf auf.
2. Kurz planen: Aus welchen Grundformen besteht das Objekt? Proportionen grob abschätzen (Kopf zu Körper, Länge der Arme …).
3. Skript schreiben, ausführen, `ansehen.mjs` laufen lassen, Bild ansehen.
4. Mindestens **zwei Verbesserungsrunden**: Vergleiche das Foto Seite an Seite mit der Vorlage. Stimmen Umriss, Proportionen,
   Farben, Anzahl der Teile? Schaut sie nach vorne? Steht sie auf y = 0? Sieht es von hinten und von der Seite auch gut aus?
   Verbessere das Skript, nicht die Datei von Hand.
5. Zum Schluss `modell.glb`, `vorschau.png` und `NOTIZEN.md` prüfen. Antworte mit 2–4 Sätzen auf Deutsch für die Familie:
   was entstanden ist, woraus es gebaut ist und was man über die Zahlen im Skript leicht ändern kann.

## Grenzen

- Arbeite nur in diesem Ordner. Die Vorlagen in den anderen Ordnern nur lesen.
- Lade nichts aus dem Internet außer den Python-Paketen oben über pip.
- Wenn ein Werkzeug fehlt (Blender, Python-Pakete, Browser für `ansehen.mjs`), sag das klar in der Antwort und nimm,
  wenn möglich, einen anderen der beschriebenen Wege.
