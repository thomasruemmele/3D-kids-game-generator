# {{name}}: Spiel-Repo aus dem 3D Kids Game Generator

Dieser Ordner ist ein 3D-Browserspiel für Kinder. Es entsteht aus Kinderzeichnungen und einer Geschichte.
Er ist zugleich ein Projekt im 3D Kids Game Generator (dort unter `projekte/{{slug}}` verlinkt).
Arbeite hier wie in einem normalen Spiel-Repo. Achte aber darauf, dass der Generator den Ordner weiter lesen kann.

## Aufbau

- `kontext/`: Originalmaterial der Familie (Zeichnungen, Geschichte). Nur lesen, nie verändern oder löschen.
- `konzept/konzept.md` und `konzept/figuren.json`: das ausgearbeitete Konzept und die Figurenliste.
- `figuren/<id>/`: Figuren-Bilder (`bild-<n>.png`) und Modelle (`modell.glb`).
- `spiel/`: der Quellcode (Vite + Three.js). Hier wird programmiert. Die Regeln dafür stehen in `spiel/CLAUDE.md`.
- `versionen/vN/`: gebaute Versionen. Die legt der Generator an, nicht von Hand ändern.
- `projekt.json`: gehört dem Generator. Nur ändern, wenn es ausdrücklich gewünscht ist, und dann gültiges JSON erhalten.

## Arbeiten am Spiel

```bash
cd spiel
npm install        # nur beim ersten Mal
npm run dev        # Spiel im Browser ausprobieren
npm run build      # fertige Webseite nach spiel/dist
npm run test       # Test im unsichtbaren Browser, Bilder in spiel/test-ergebnis/
```

Nach Änderungen bauen und testen. Danach die Bilder in `spiel/test-ergebnis/` ansehen.
Eine neue spielbare Version entsteht im Generator über **Änderung umsetzen**. Alternativ den Inhalt von `spiel/dist/`
als nächstes `versionen/vN/` kopieren und die Version in `projekt.json` unter `versionen` ergänzen.

## Regeln

- Die Ordnernamen oben nicht umbenennen, sonst findet der Generator das Projekt nicht mehr.
- Schlüssel und Tokens nie ins Repo. Sie stehen nur in `.env`, und die ist in `.gitignore`.
- Die Zeichnungen gehören dem Kind. Dieses Repo bleibt privat, außer die Familie entscheidet es ausdrücklich anders.
- Kindgerecht bleiben: ohne Lesen spielbar, nichts Gruseliges, nie frustrierend.
