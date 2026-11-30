// Projekte liegen als normale Ordner unter ./projekte/<slug>/
// (<slug> darf auch ein symbolischer Link auf einen Ordner woanders sein, z. B. ein eigenes Git-Repo)
//   projekt.json   Name, Engine, Kontext-Beschriftungen, Versionen
//   kontext/       hochgeladene Dateien (Konzept, Zeichnungen)
//   spiel/         Quellcode des Spiels (aus der Vorlage, wird vom Agenten bearbeitet)
//   versionen/vN/  gebaute, spielbare Versionen
//   laeufe/        Protokolle der Agenten-Läufe
import fs from 'node:fs/promises';
import path from 'node:path';
import * as repo from './repo.js';

export const WURZEL = path.resolve(process.env.PROJEKTE_ORDNER || 'projekte');
export const VORLAGEN = path.resolve('vorlagen');
// Hier entstehen die Ordner der neuen Spiele, jedes als eigenes Git-Repo. Standard: neben dem Generator-Ordner.
export const SPIELE_ORDNER = path.resolve(process.env.SPIELE_ORDNER || '..');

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
    if (!e.isDirectory() && !e.isSymbolicLink()) continue;
    try { projekte.push(await laden(e.name)); } catch { /* kein Projekt */ }
  }
  return projekte.sort((a, b) => (b.geaendert || '').localeCompare(a.geaendert || ''));
}

export async function laden(slug) {
  const roh = await fs.readFile(projektPfad(slug, 'projekt.json'), 'utf8');
  const projekt = JSON.parse(roh);
  projekt.git = await existiert(projektPfad(slug, '.git'));
  projekt.ordner = await fs.realpath(projektPfad(slug));
  projekt.github = projekt.git ? await repo.fernAdresse(projekt.ordner) : null;
  return projekt;
}

export async function speichern(projekt) {
  projekt.geaendert = new Date().toISOString();
  const ziel = projektPfad(projekt.slug, 'projekt.json');
  const { git: _git, aktiverLauf: _lauf, ordner: _ordner, github: _github, ...daten } = projekt;
  await fs.writeFile(ziel + '.tmp', JSON.stringify(daten, null, 2));
  await fs.rename(ziel + '.tmp', ziel);
  return projekt;
}

// Neues Spiel: eigener Ordner unter SPIELE_ORDNER (eigenes Git-Repo), im Generator unter projekte/<slug> verlinkt.
// Mit eigenesRepo=false entsteht der Ordner wie früher direkt unter projekte/.
export async function anlegen({ name, beschreibung = '', engine = 'threejs', eigenesRepo = true }) {
  if (!name?.trim()) throw new Error('Bitte einen Namen angeben');
  let slug = slugify(name);
  let n = 2;
  const belegt = async (s) => (await existiert(projektPfad(s))) || (eigenesRepo && await existiert(path.join(SPIELE_ORDNER, s)));
  while (await belegt(slug)) slug = `${slugify(name)}-${n++}`;
  const ordner = eigenesRepo ? path.join(SPIELE_ORDNER, slug) : projektPfad(slug);
  for (const d of ['kontext', 'versionen', 'laeufe']) {
    await fs.mkdir(path.join(ordner, d), { recursive: true });
  }
  if (eigenesRepo) await repo.verlinken(ordner, projektPfad(slug));
  const projekt = await speichern({
    slug,
    name: name.trim(),
    beschreibung,
    engine: ENGINES[engine] ? engine : 'threejs',
    kontext: [],
    versionen: [],
    erstellt: new Date().toISOString(),
  });
  if (eigenesRepo) {
    const ergebnis = await repo.einrichten(ordner, VORLAGEN, { name: projekt.name, slug, beschreibung });
    if (ergebnis.hinweis) projekt.hinweis = ergebnis.hinweis;
  }
  return projekt;
}

// Vorhandenen Spiel-Ordner (z. B. ein geklontes Spiel-Repo) im Generator anzeigen.
export async function verknuepfen(pfad) {
  if (!pfad?.trim()) throw new Error('Bitte den Pfad zum Spiel-Ordner angeben');
  const ordner = path.resolve(pfad.trim().replace(/^~(?=$|[\\/])/, process.env.HOME || process.env.USERPROFILE || '~'));
  let daten;
  try { daten = JSON.parse(await fs.readFile(path.join(ordner, 'projekt.json'), 'utf8')); } catch {
    throw new Error(`In ${ordner} liegt keine projekt.json. Das ist kein Spiel aus dem Generator.`);
  }
  const slug = /^[a-z0-9-]+$/.test(daten.slug || '') ? daten.slug : slugify(path.basename(ordner));
  if (await existiert(projektPfad(slug))) throw new Error(`Ein Projekt "${slug}" gibt es im Generator schon.`);
  await repo.verlinken(ordner, projektPfad(slug));
  for (const d of ['kontext', 'versionen', 'laeufe']) await fs.mkdir(path.join(ordner, d), { recursive: true });
  return aendern(slug, (p) => { p.slug = slug; p.kontext ||= []; p.versionen ||= []; });
}

export async function kontextHinzufuegen(slug, datei, beschriftung) {
  return aendern(slug, async (projekt) => {
    const sauber = datei.originalname.normalize('NFC').replace(/[^\p{L}\p{N}._ -]+/gu, '_');
    let ziel = sauber;
    let n = 2;
    while (projekt.kontext.some((k) => k.datei === ziel)) {
      const ext = path.extname(sauber);
      ziel = `${path.basename(sauber, ext)}-${n++}${ext}`;
    }
    await fs.copyFile(datei.path, projektPfad(slug, 'kontext', ziel));
    await fs.rm(datei.path, { force: true });
    projekt.kontext.push({ datei: ziel, beschriftung: beschriftung || '', groesse: datei.size, typ: datei.mimetype });
  });
}

export async function kontextEntfernen(slug, dateiname) {
  return aendern(slug, async (projekt) => {
    const eintrag = projekt.kontext.find((k) => k.datei === dateiname);
    if (!eintrag) throw new Error('Datei nicht gefunden');
    await fs.rm(projektPfad(slug, 'kontext', path.basename(dateiname)), { force: true });
    projekt.kontext = projekt.kontext.filter((k) => k !== eintrag);
  });
}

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
export async function versionSichern(slug, info) {
  const dist = projektPfad(slug, 'spiel', 'dist');
  if (!(await existiert(path.join(dist, 'index.html')))) throw new Error('Kein gebautes Spiel gefunden (spiel/dist/index.html fehlt)');
  return aendern(slug, async (projekt) => {
    const nummer = (projekt.versionen.at(-1)?.nummer || 0) + 1;
    const ziel = projektPfad(slug, 'versionen', `v${nummer}`);
    await fs.cp(dist, ziel, { recursive: true });
    const screenshot = projektPfad(slug, 'spiel', 'test-ergebnis', 'screenshot.png');
    let hatScreenshot = false;
    if (await existiert(screenshot)) {
      await fs.copyFile(screenshot, path.join(ziel, '_screenshot.png'));
      hatScreenshot = true;
    }
    const version = { nummer, erstellt: new Date().toISOString(), screenshot: hatScreenshot, ...info };
    projekt.versionen.push(version);
    return version;
  });
}

export { existiert };

// Serialisiert Änderungen an projekt.json pro Projekt (mehrere Hintergrund-Aufgaben gleichzeitig).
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
