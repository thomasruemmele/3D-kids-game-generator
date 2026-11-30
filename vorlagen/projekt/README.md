# {{name}}

{{beschreibung}}

Ein 3D-Spiel, gebaut aus Kinderzeichnungen und einer Geschichte mit dem
[3D Kids Game Generator](https://github.com/thomasruemmele/3D-kids-game-generator).
Dieser Ordner ist ein eigenes Git-Repo. Der Generator zeigt ihn unter `projekte/{{slug}}` an.

## Was wo liegt

Die Ordner braucht der Generator genau so, bitte nicht umbenennen.

| Ordner | Inhalt |
| --- | --- |
| `kontext/` | Material: Geschichte oder Konzept, Zeichnungen und Fotos |
| `konzept/` | `konzept.md` (das ausgearbeitete Spielkonzept) und `figuren.json` (Liste der Spielfiguren) |
| `figuren/<id>/` | Figuren-Bilder und 3D-Modelle (`.glb`) pro Figur |
| `spiel/` | Quellcode des Spiels (Three.js, Vite) |
| `versionen/vN/` | fertige, spielbare Versionen (statische Webseiten) |
| `laeufe/` | Protokolle der Generator-Läufe (nicht im Repo) |

`projekt.json` gehört dem Generator: Material, Figuren mit gewähltem Bild und Modell, Versionen.

## Spielen

Im Generator unter **Versionen** auf „▶ spielen“ klicken. Ohne Generator:

```bash
cd spiel
npm install
npm run dev
```

Eine fertige Version aus `versionen/vN/` ist eine statische Webseite und läuft auf jedem einfachen Webserver.

## Mit Claude Code weiterbauen

Diesen Ordner in Claude Code als Projekt öffnen. Claude liest `CLAUDE.md` und kennt dann Aufbau und Regeln.
