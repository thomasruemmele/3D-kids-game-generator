// Projekte liegen als normale Ordner unter ./projekte/<slug>/
//   projekt.json   Name, Engine, Kontext-Beschriftungen, Versionen
//   kontext/       hochgeladene Dateien (Konzept, Zeichnungen)
//   spiel/         Quellcode des Spiels (aus der Vorlage, wird vom Agenten bearbeitet)
//   versionen/vN/  gebaute, spielbare Versionen
//   laeufe/        Protokolle der Agenten-Läufe
//   konzept/       ausgearbeitetes Spielkonzept (konzept.md) und Figurenliste (figuren.json)
//   figuren/<id>/  Figurenbilder (Nano Banana) und 3D-Modell (modell.glb)
import fs from 'node:fs/promises';
import path from 'node:path';

export const WURZEL = path.resolve(process.env.PROJEKTE_ORDNER || 'projekte');
export const VORLAGEN = path.resolve('vorlagen');

export const ENGINES = {
  threejs: { name: 'Three.js', verfuegbar: true },
  godot: { name: 'Godot 4', verfuegbar: false, hinweis: 'kommt in einer späteren Version' },
};

export function slugify(name) {
  const s = name
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return s || 'projekt';
}

export function projektPfad(slug, ...teile) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Ungültiger Projektname');
  return path.join(WURZEL, slug, ...teile);
}

async function existiert(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

export async function liste() {
  await fs.mkdir(WURZEL, { recursive: true });
  const eintraege = await fs.readdir(WURZEL, { withFileTypes: true });
  const projekte = [];
  for (const e of eintraege) {
    if (!e.isDirectory()) continue;
    try { projekte.push(await laden(e.name)); } catch { /* kein Projekt */ }
  }
  return projekte.sort((a, b) => (b.geaendert || '').localeCompare(a.geaendert || ''));
}

export async function laden(slug) {
  const roh = await fs.readFile(projektPfad(slug, 'projekt.json'), 'utf8');
  const projekt = JSON.parse(roh);
  projekt.figuren ||= []; // ältere Projekte ohne Figuren-Schritt
  projekt.konzept ||= null;
  return projekt;
}

export async function speichern(projekt) {
  projekt.geaendert = new Date().toISOString();
  const ziel = projektPfad(projekt.slug, 'projekt.json');
  await fs.writeFile(ziel + '.tmp', JSON.stringify(projekt, null, 2));
  await fs.rename(ziel + '.tmp', ziel);
  return projekt;
}

// Ändert projekt.json über eine Funktion, nacheinander pro Projekt (Läufe und Oberfläche schreiben gleichzeitig).
const sperren = new Map();
export function aendern(slug, fn) {
  const vorher = sperren.get(slug) || Promise.resolve();
  const jetzt = vorher.catch(() => {}).then(async () => {
    const projekt = await laden(slug);
    const ergebnis = await fn(projekt);
    await speichern(projekt);
    return ergebnis === undefined ? projekt : ergebnis;
  });
  sperren.set(slug, jetzt);
  return jetzt;
}

export async function anlegen({ name, beschreibung = '', engine = 'threejs' }) {
  if (!name?.trim()) throw new Error('Bitte einen Namen angeben');
  let slug = slugify(name);
  let n = 2;
  while (await existiert(projektPfad(slug))) slug = `${slugify(name)}-${n++}`;
  for (const d of ['kontext', 'versionen', 'laeufe', 'konzept', 'figuren']) {
    await fs.mkdir(projektPfad(slug, d), { recursive: true });
  }
  return speichern({
    slug,
    name: name.trim(),
    beschreibung,
    engine: ENGINES[engine] ? engine : 'threejs',
    kontext: [],
    konzept: null,
    figuren: [],
    versionen: [],
    erstellt: new Date().toISOString(),
  });
}

export function kontextHinzufuegen(slug, datei, beschriftung) {
  return aendern(slug, async (projekt) => {
  const sauber = datei.originalname.normalize('NFC').replace(/[^\p{L}\p{N}._ -]+/gu, '_');
  let ziel = sauber;
  let n = 2;
  while (projekt.kontext.some((k) => k.datei === ziel)) {
    const ext = path.extname(sauber);
    ziel = `${path.basename(sauber, ext)}-${n++}${ext}`;
  }
  await fs.rename(datei.path, projektPfad(slug, 'kontext', ziel));
  projekt.kontext.push({ datei: ziel, beschriftung: beschriftung || '', groesse: datei.size, typ: datei.mimetype });
  });
}

export function kontextEntfernen(slug, dateiname) {
  return aendern(slug, async (projekt) => {
  const eintrag = projekt.kontext.find((k) => k.datei === dateiname);
  if (!eintrag) throw new Error('Datei nicht gefunden');
  await fs.rm(projektPfad(slug, 'kontext', path.basename(dateiname)), { force: true });
  projekt.kontext = projekt.kontext.filter((k) => k !== eintrag);
  for (const f of projekt.figuren || []) f.vorlagen = (f.vorlagen || []).filter((d) => d !== dateiname);
  });
}

// Legt beim ersten Lauf den Spiel-Ordner aus der Engine-Vorlage an.
// Mit zuruecksetzen=true wird ein bestehender Spiel-Ordner nach archiv/ verschoben ("komplett neu bauen").
export async function spielOrdnerVorbereiten(projekt, { zuruecksetzen = false } = {}) {
  const ziel = projektPfad(projekt.slug, 'spiel');
  const vorhanden = await existiert(path.join(ziel, 'package.json')) || await existiert(path.join(ziel, 'project.godot'));
  if (vorhanden && !zuruecksetzen) return ziel;
  if (await existiert(ziel)) {
    await fs.mkdir(projektPfad(projekt.slug, 'archiv'), { recursive: true });
    const stempel = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    await fs.rename(ziel, projektPfad(projekt.slug, 'archiv', `spiel-${stempel}`));
  }
  const vorlage = path.join(VORLAGEN, projekt.engine);
  if (!(await existiert(vorlage))) throw new Error(`Keine Vorlage für Engine ${projekt.engine}`);
  await fs.cp(vorlage, ziel, {
    recursive: true,
    filter: (quelle) => !/[\\/](node_modules|dist|test-ergebnis)([\\/]|$)/.test(quelle),
  });
  return ziel;
}

// Kopiert das gebaute Spiel (spiel/dist) als neue Version.
export async function versionSichern(projekt, info) {
  return aendern(projekt.slug, (aktuell) => versionKopieren(aktuell, info));
}

async function versionKopieren(projekt, info) {
  const dist = projektPfad(projekt.slug, 'spiel', 'dist');
  if (!(await existiert(path.join(dist, 'index.html')))) throw new Error('Kein gebautes Spiel gefunden (spiel/dist/index.html fehlt)');
  const nummer = (projekt.versionen.at(-1)?.nummer || 0) + 1;
  const ziel = projektPfad(projekt.slug, 'versionen', `v${nummer}`);
  await fs.cp(dist, ziel, { recursive: true });
  const screenshot = projektPfad(projekt.slug, 'spiel', 'test-ergebnis', 'screenshot.png');
  let hatScreenshot = false;
  if (await existiert(screenshot)) {
    await fs.copyFile(screenshot, path.join(ziel, '_screenshot.png'));
    hatScreenshot = true;
  }
  const version = { nummer, erstellt: new Date().toISOString(), screenshot: hatScreenshot, ...info };
  projekt.versionen.push(version);
  return version;
}
