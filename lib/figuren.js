// Spielfiguren eines Projekts: Liste in projekt.json (Feld "figuren"), Dateien unter figuren/<id>/.
//   { id, name, rolle, form, beschreibung, verhalten,
//     vorlagen: [Kontext-Dateien],            Zeichnungen/Fotos als Vorlage
//     bilder: [{ datei, erstellt, wunsch }],   von Nano Banana erzeugt
//     gewaehlt: "bild-2.png",                  dieses Bild wird zum 3D-Modell
//     modell: { datei, erstellt, ausBild, credits, taskId, vorschau } }
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as projekte from './projekte.js';
import { istBild } from './bilder.js';

export const ROLLEN = ['heldin', 'verfolger', 'gegner', 'freund', 'sammelobjekt', 'wurfobjekt', 'hindernis', 'deko'];
export const FORMEN = ['zweibeiner', 'vierbeiner', 'schwimmer', 'flieger', 'ding'];

export function idAus(name) {
  return projekte.slugify(name || 'figur').slice(0, 40) || 'figur';
}

export function figurOrdner(slug, id, ...teile) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Ungültige Figur');
  return projekte.projektPfad(slug, 'figuren', id, ...teile);
}

function bereinigen(roh, projekt, vorher = {}) {
  const dateien = new Set(projekt.kontext.map((k) => k.datei));
  return {
    name: String(roh.name || '').trim().slice(0, 80) || vorher.name || '',
    rolle: ROLLEN.includes(roh.rolle) ? roh.rolle : (vorher.rolle || 'deko'),
    form: FORMEN.includes(roh.form) ? roh.form : (vorher.form || 'ding'),
    beschreibung: String(roh.beschreibung || '').slice(0, 1500),
    verhalten: String(roh.verhalten || '').slice(0, 800),
    vorlagen: [].concat(roh.vorlagen || []).map(String).filter((d) => dateien.has(d)),
  };
}

// Übernimmt konzept/figuren.json (vom Konzept-Agenten) in das Projekt.
// Schon erzeugte Bilder und Modelle bleiben erhalten, wenn die Figur gleich heißt (gleiche id).
export async function ausKonzeptUebernehmen(slug) {
  const roh = JSON.parse(await fs.readFile(projekte.projektPfad(slug, 'konzept', 'figuren.json'), 'utf8'));
  const liste = Array.isArray(roh) ? roh : roh.figuren;
  if (!Array.isArray(liste)) throw new Error('figuren.json enthält keine Liste');
  return projekte.aendern(slug, (projekt) => {
    const alt = new Map(projekt.figuren.map((f) => [f.id, f]));
    const neu = [];
    for (const r of liste) {
      const daten = bereinigen(r, projekt);
      if (!daten.name) continue;
      let id = idAus(r.id || daten.name);
      while (neu.some((f) => f.id === id)) id += '-2';
      const vorher = alt.get(id);
      neu.push({ ...(vorher || { bilder: [], gewaehlt: null, modell: null }), ...daten, id });
      alt.delete(id);
    }
    // Figuren, die schon Bilder/Modelle haben, nicht stillschweigend verlieren.
    for (const f of alt.values()) if (f.bilder?.length || f.modell) neu.push({ ...f, ausKonzeptEntfernt: true });
    projekt.figuren = neu;
  });
}

export function anlegen(slug, { name }) {
  if (!name?.trim()) throw new Error('Bitte einen Namen für die Figur angeben');
  return projekte.aendern(slug, (projekt) => {
    let id = idAus(name);
    let n = 2;
    while (projekt.figuren.some((f) => f.id === id)) id = `${idAus(name)}-${n++}`;
    projekt.figuren.push({ id, ...bereinigen({ name }, projekt), bilder: [], gewaehlt: null, modell: null });
  });
}

export function aktualisieren(slug, id, felder) {
  return projekte.aendern(slug, (projekt) => {
    const f = projekt.figuren.find((x) => x.id === id);
    if (!f) throw new Error('Figur nicht gefunden');
    const sauber = bereinigen({ ...f, ...felder }, projekt, f);
    Object.assign(f, sauber);
    delete f.ausKonzeptEntfernt;
    if (felder.gewaehlt !== undefined) {
      if (felder.gewaehlt && !f.bilder.some((b) => b.datei === felder.gewaehlt)) throw new Error('Bild nicht gefunden');
      f.gewaehlt = felder.gewaehlt || null;
    }
  });
}

export async function entfernen(slug, id) {
  const projekt = await projekte.aendern(slug, (p) => {
    p.figuren = p.figuren.filter((f) => f.id !== id);
  });
  await fs.rm(figurOrdner(slug, id), { recursive: true, force: true });
  return projekt;
}

export function bildEntfernen(slug, id, datei) {
  return projekte.aendern(slug, async (projekt) => {
    const f = projekt.figuren.find((x) => x.id === id);
    if (!f) throw new Error('Figur nicht gefunden');
    f.bilder = f.bilder.filter((b) => b.datei !== datei);
    if (f.gewaehlt === datei) f.gewaehlt = f.bilder.at(-1)?.datei || null;
    await fs.rm(figurOrdner(slug, id, path.basename(datei)), { force: true });
  });
}

// Pfade der Vorlagen als Bilddateien. PDF-Scans werden auf dem Mac mit "sips" in PNG umgewandelt (erste Seite).
export async function vorlagenAlsBilder(slug, figur) {
  const pfade = [];
  for (const datei of figur.vorlagen || []) {
    const quelle = projekte.projektPfad(slug, 'kontext', datei);
    if (istBild(datei)) { pfade.push(quelle); continue; }
    if (/\.pdf$/i.test(datei) && process.platform === 'darwin') {
      const ziel = projekte.projektPfad(slug, 'figuren', '_vorlagen', `${datei}.png`);
      await fs.mkdir(path.dirname(ziel), { recursive: true });
      const ok = await new Promise((resolve) => {
        const p = spawn('sips', ['-s', 'format', 'png', quelle, '--out', ziel], { stdio: 'ignore' });
        p.on('error', () => resolve(false));
        p.on('close', (code) => resolve(code === 0));
      });
      if (ok) pfade.push(ziel);
    }
  }
  return pfade;
}

export async function naechsterBildname(slug, id) {
  await fs.mkdir(figurOrdner(slug, id), { recursive: true });
  const vorhanden = await fs.readdir(figurOrdner(slug, id));
  let n = 1;
  while (vorhanden.includes(`bild-${n}.png`)) n++;
  return `bild-${n}.png`;
}

// Kopiert fertige 3D-Modelle ins Spiel (public/modelle/<id>.glb) und schreibt eine Übersicht modelle.json.
export async function insSpielKopieren(projekt, spielOrdner) {
  const ziel = path.join(spielOrdner, 'public', 'modelle');
  await fs.rm(ziel, { recursive: true, force: true });
  const liste = [];
  for (const f of projekt.figuren) {
    if (!f.modell?.datei) continue;
    await fs.mkdir(ziel, { recursive: true });
    await fs.copyFile(figurOrdner(projekt.slug, f.id, f.modell.datei), path.join(ziel, `${f.id}.glb`));
    liste.push({ id: f.id, name: f.name, rolle: f.rolle, form: f.form, beschreibung: f.beschreibung, verhalten: f.verhalten, datei: `modelle/${f.id}.glb` });
  }
  if (liste.length) await fs.writeFile(path.join(ziel, 'modelle.json'), JSON.stringify(liste, null, 2));
  return liste;
}
