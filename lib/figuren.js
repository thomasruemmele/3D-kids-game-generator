// Spielfiguren: aus dem Konzept (figuren.json) -> Bilder (Bild-Wege) -> 3D-Modell (3D-Wege).
// Dateien: projekte/<slug>/figuren/<id>/bild-<n>.png, modell.glb
import fs from 'node:fs/promises';
import path from 'node:path';
import * as projekte from './projekte.js';
import { existsSync } from 'node:fs';
import * as nanobanana from './nanobanana.js';
import * as bildwege from './bildwege.js';
import * as modellwege from './modellwege.js';

export function figurPfad(slug, id, ...teile) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Ungültige Figuren-ID');
  return projekte.projektPfad(slug, 'figuren', id, ...teile);
}

function finden(projekt, id) {
  const figur = (projekt.figuren || []).find((f) => f.id === id);
  if (!figur) throw new Error('Figur nicht gefunden');
  return figur;
}

function neueFigur(daten) {
  return {
    id: daten.id,
    name: daten.name || daten.id,
    rolle: daten.rolle || '',
    beschreibung: daten.beschreibung || '',
    zeichnungen: Array.isArray(daten.zeichnungen) ? daten.zeichnungen : [],
    stil: '',
    bilder: [],
    gewaehltesBild: null,
    modell: null,
  };
}

// Übernimmt die Figurenliste aus konzept/figuren.json, behält schon erzeugte Bilder und Modelle.
export async function ausKonzeptUebernehmen(slug) {
  const roh = await fs.readFile(projekte.projektPfad(slug, 'konzept', 'figuren.json'), 'utf8');
  let liste = JSON.parse(roh);
  if (!Array.isArray(liste)) liste = liste.figuren || [];
  return projekte.aendern(slug, (projekt) => {
    const alt = new Map((projekt.figuren || []).map((f) => [f.id, f]));
    const kontextNamen = new Set(projekt.kontext.map((k) => k.datei));
    projekt.figuren = liste
      .filter((f) => f && (f.id || f.name))
      .map((f) => {
        const id = projekte.slugify(f.id || f.name);
        const zeichnungen = (f.zeichnungen || []).map((z) => path.basename(String(z))).filter((z) => kontextNamen.has(z));
        const vorher = alt.get(id);
        if (vorher) return { ...vorher, name: f.name || vorher.name, rolle: f.rolle ?? vorher.rolle, beschreibung: f.beschreibung ?? vorher.beschreibung, zeichnungen: zeichnungen.length ? zeichnungen : vorher.zeichnungen };
        return neueFigur({ ...f, id, zeichnungen });
      });
    // Figuren, die schon Bilder/Modelle haben, nicht stillschweigend verlieren
    for (const [id, f] of alt) {
      if (!projekt.figuren.some((n) => n.id === id) && (f.bilder?.length || f.modell)) projekt.figuren.push(f);
    }
    return projekt.figuren;
  });
}

export async function anlegen(slug, { name }) {
  if (!name?.trim()) throw new Error('Bitte einen Namen angeben');
  return projekte.aendern(slug, (projekt) => {
    projekt.figuren ||= [];
    let id = projekte.slugify(name);
    let n = 2;
    while (projekt.figuren.some((f) => f.id === id)) id = `${projekte.slugify(name)}-${n++}`;
    const figur = neueFigur({ id, name: name.trim() });
    projekt.figuren.push(figur);
    return figur;
  });
}

export async function bearbeiten(slug, id, daten) {
  return projekte.aendern(slug, (projekt) => {
    const figur = finden(projekt, id);
    for (const feld of ['name', 'rolle', 'beschreibung', 'stil']) {
      if (typeof daten[feld] === 'string') figur[feld] = daten[feld];
    }
    if (Array.isArray(daten.zeichnungen)) {
      const erlaubt = new Set(projekt.kontext.map((k) => k.datei));
      figur.zeichnungen = daten.zeichnungen.filter((z) => erlaubt.has(z));
    }
    if (daten.gewaehltesBild !== undefined) {
      if (daten.gewaehltesBild && !figur.bilder.some((b) => b.datei === daten.gewaehltesBild)) throw new Error('Bild nicht gefunden');
      figur.gewaehltesBild = daten.gewaehltesBild || null;
    }
    return figur;
  });
}

export async function entfernen(slug, id) {
  await projekte.aendern(slug, (projekt) => {
    finden(projekt, id);
    projekt.figuren = projekt.figuren.filter((f) => f.id !== id);
  });
  await fs.rm(figurPfad(slug, id), { recursive: true, force: true });
}

// Schritt 2: Der gewählte Bild-Weg erzeugt "anzahl" Bilder parallel.
export async function bilderErzeugen(slug, id, { anzahl = 2, hinweis = '', weg: wegId, modell } = {}) {
  const weg = bildwege.weg(wegId);
  if (weg.hochladen) throw new Error('Bei diesem Weg lädst du das Bild selbst hoch.');
  const fehlt = weg.bereit();
  if (fehlt) throw new Error(fehlt);
  const modellId = weg.modelle.some((m) => m.id === modell) ? modell : weg.standardModell();
  const projekt = await projekte.laden(slug);
  const figur = finden(projekt, id);
  const referenzen = figur.zeichnungen
    .filter(bildwege.istBild)
    .map((z) => projekte.projektPfad(slug, 'kontext', z));
  if (!referenzen.length) throw new Error('Bitte der Figur mindestens eine Zeichnung oder ein Foto (Bilddatei) zuordnen.');
  const prompt = nanobanana.promptFuerFigur(figur, figur.stil, hinweis);
  await fs.mkdir(figurPfad(slug, id), { recursive: true });

  const ergebnisse = await Promise.allSettled(
    Array.from({ length: Math.min(Math.max(1, anzahl), 4) }, () => weg.erzeugen({ prompt, referenzen, modell: modellId })),
  );
  const fehler = ergebnisse.filter((e) => e.status === 'rejected').map((e) => e.reason.message);
  const neue = ergebnisse.filter((e) => e.status === 'fulfilled').flatMap((e) => e.value);
  if (!neue.length) throw new Error(fehler[0] || 'Kein Bild erzeugt');
  return bilderSpeichern(slug, id, neue, { hinweis, weg: weg.id, modell: modellId, fehler });
}

async function bilderSpeichern(slug, id, neue, { hinweis = '', weg, modell, fehler = [] }) {
  return projekte.aendern(slug, async (p) => {
    const f = finden(p, id);
    for (const bild of neue) {
      const nummer = (f.bilder.reduce((m, b) => Math.max(m, b.nummer || 0), 0)) + 1;
      const endung = bild.mime.includes('jpeg') ? 'jpg' : bild.mime.includes('webp') ? 'webp' : 'png';
      const datei = `bild-${nummer}.${endung}`;
      await fs.writeFile(figurPfad(slug, id, datei), bild.daten);
      f.bilder.push({ nummer, datei, erstellt: new Date().toISOString(), hinweis, weg, modell });
    }
    f.gewaehltesBild ||= f.bilder.at(-1)?.datei || null;
    return { figur: f, fehler };
  });
}

// Bild von woanders (z. B. Gemini-App, ChatGPT). Wird direkt ausgewählt.
export async function bildHochladen(slug, id, upload) {
  const endung = path.extname(upload.originalname || '').toLowerCase();
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[endung];
  if (!mime) throw new Error('Bitte ein Bild als PNG, JPG oder WebP hochladen.');
  await fs.mkdir(figurPfad(slug, id), { recursive: true });
  const daten = await fs.readFile(upload.path);
  await fs.rm(upload.path, { force: true });
  const { figur } = await bilderSpeichern(slug, id, [{ daten, mime }], { weg: 'hochladen', modell: upload.originalname });
  return projekte.aendern(slug, (p) => {
    const f = finden(p, id);
    f.gewaehltesBild = f.bilder.at(-1).datei;
    return { figur: f || figur, fehler: [] };
  });
}

// Der Auftrag, den die Bild-Wege bekommen – zum Kopieren für die Gemini-App oder ChatGPT.
export async function bildAuftrag(slug, id) {
  const figur = finden(await projekte.laden(slug), id);
  return { prompt: nanobanana.promptFuerFigur(figur, figur.stil, ''), zeichnungen: figur.zeichnungen };
}

// Schritt 3: Der gewählte 3D-Weg baut aus dem gewählten Bild ein Modell. Läuft im Hintergrund weiter.
const laufendeModelle = new Set();

export async function modellStarten(slug, id, { weg: wegId, optionen: gewaehlt } = {}) {
  const weg = modellwege.weg(wegId);
  if (weg.art === 'agent' || weg.art === 'hochladen') throw new Error('Dieser Weg wird anders gestartet.');
  const fehlt = weg.bereit();
  if (fehlt) throw new Error(fehlt);
  const optionen = modellwege.optionenMitStandard(weg, gewaehlt);
  const projekt = await projekte.laden(slug);
  const figur = finden(projekt, id);
  if (!figur.gewaehltesBild) throw new Error('Bitte zuerst ein Bild auswählen.');
  if (laufendeModelle.has(`${slug}/${id}`) || figur.modell?.status === 'laeuft') throw new Error('Für diese Figur wird schon ein Modell gebaut.');
  const bild = figurPfad(slug, id, figur.gewaehltesBild);
  const basis = { status: 'laeuft', fortschritt: 0, weg: weg.id, optionen, ausBild: figur.gewaehltesBild, gestartet: new Date().toISOString() };

  if (weg.art === 'aufgabe') {
    const taskId = await weg.starten({ bild, optionen });
    await modellSetzen(slug, id, { ...basis, taskId }, { altesBehalten: true });
    beobachten(slug, id, weg, taskId);
    return taskId;
  }
  // direkt (Hugging Face): läuft als Promise im Hintergrund
  await modellSetzen(slug, id, basis, { altesBehalten: true });
  const schluessel = `${slug}/${id}`;
  laufendeModelle.add(schluessel);
  const datei = `modell-${weg.id}-${Date.now()}.glb`;
  let zuletzt = 0;
  const fortschritt = (p, text) => {
    if (Date.now() - zuletzt < 1500 && !text) return;
    zuletzt = Date.now();
    projekte.aendern(slug, (pr) => { const f = finden(pr, id); if (f.modell?.status === 'laeuft') Object.assign(f.modell, { fortschritt: p, ...(text ? { hinweis: text } : {}) }); }).catch(() => {});
  };
  weg.ausfuehren({ bild, optionen, zielDatei: figurPfad(slug, id, datei), fortschritt })
    .then(() => fertigMelden(slug, id, { datei }))
    .catch((err) => fehlerMelden(slug, id, err))
    .finally(() => laufendeModelle.delete(schluessel));
  return null;
}

// Behält während eines neuen Versuchs das alte, fertige Modell (für Spiel und Vorschau), bis das neue da ist.
async function modellSetzen(slug, id, modell, { altesBehalten = false } = {}) {
  await projekte.aendern(slug, (p) => {
    const f = finden(p, id);
    const alt = f.modell?.status === 'fertig' ? f.modell : f.modell?.vorher;
    f.modell = altesBehalten && alt ? { ...modell, vorher: alt } : modell;
  });
}

async function fertigMelden(slug, id, { datei, vorschau = false, credits = null, extra = {} }) {
  await projekte.aendern(slug, (p) => {
    const f = finden(p, id);
    const { vorher: _v, hinweis: _h, ...rest } = f.modell || {};
    f.modell = { ...rest, ...extra, status: 'fertig', fortschritt: 100, datei, vorschau, credits, fertig: new Date().toISOString() };
  });
}

async function fehlerMelden(slug, id, err) {
  await projekte.aendern(slug, (p) => {
    const f = (p.figuren || []).find((x) => x.id === id);
    if (f?.modell) f.modell = { ...f.modell, status: 'fehler', fehler: err.message || String(err) };
  }).catch(() => {});
}

function beobachten(slug, id, weg, taskId) {
  const schluessel = `${slug}/${id}`;
  laufendeModelle.add(schluessel);
  const start = Date.now();
  const schritt = async () => {
    try {
      const d = await weg.abfragen(taskId);
      if (d.status === 'fertig') {
        const datei = `modell-${Date.now()}.glb`;
        await herunterladen(d.modellUrl, figurPfad(slug, id, datei));
        let vorschau = false;
        if (d.vorschauUrl) {
          const name = `modell-vorschau${path.extname(new URL(d.vorschauUrl).pathname) || '.webp'}`;
          vorschau = await herunterladen(d.vorschauUrl, figurPfad(slug, id, name)).then(() => name, () => false);
        }
        await fertigMelden(slug, id, { datei, vorschau, credits: d.credits ?? null });
        laufendeModelle.delete(schluessel);
        return;
      }
      if (d.status === 'fehler') throw new Error(d.fehler);
      if (Date.now() - start > 30 * 60 * 1000) throw new Error(`${weg.name} hat nach 30 Minuten nicht geantwortet.`);
      await projekte.aendern(slug, (p) => { const f = finden(p, id); if (f.modell) f.modell.fortschritt = d.fortschritt ?? f.modell.fortschritt; });
      setTimeout(schritt, 5000);
    } catch (err) {
      laufendeModelle.delete(schluessel);
      await fehlerMelden(slug, id, err);
    }
  };
  setTimeout(schritt, 3000);
}

async function herunterladen(url, ziel) {
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`Download fehlgeschlagen: HTTP ${res.status}`);
  await fs.writeFile(ziel, Buffer.from(await res.arrayBuffer()));
}

// Fertige GLB von woanders
export async function modellHochladen(slug, id, upload) {
  const kopf = Buffer.alloc(4);
  const fh = await fs.open(upload.path);
  await fh.read(kopf, 0, 4, 0);
  await fh.close();
  if (kopf.toString('ascii') !== 'glTF') { await fs.rm(upload.path, { force: true }); throw new Error('Das ist keine GLB-Datei (binäres glTF).'); }
  finden(await projekte.laden(slug), id);
  await fs.mkdir(figurPfad(slug, id), { recursive: true });
  const datei = `modell-hochgeladen-${Date.now()}.glb`;
  await fs.copyFile(upload.path, figurPfad(slug, id, datei));
  await fs.rm(upload.path, { force: true });
  await modellSetzen(slug, id, { status: 'laeuft', weg: 'hochladen', optionen: {}, ausBild: null, quelle: upload.originalname });
  await fertigMelden(slug, id, { datei });
}

// Per Code (Claude): Arbeitsordner, Start- und Ende-Meldung. Den Agenten startet laeufe.js.
export function codeOrdner(slug, id) {
  return figurPfad(slug, id, 'code');
}

export async function codeModellBeginnt(slug, id, { optionen, laufId }) {
  const projekt = await projekte.laden(slug);
  const figur = finden(projekt, id);
  if (figur.modell?.status === 'laeuft') throw new Error('Für diese Figur wird schon ein Modell gebaut.');
  await fs.mkdir(codeOrdner(slug, id), { recursive: true });
  await modellSetzen(slug, id, {
    status: 'laeuft', fortschritt: 0, weg: 'code', optionen, lauf: laufId, ausBild: figur.gewaehltesBild || null,
    gestartet: new Date().toISOString(), hinweis: 'Claude modelliert',
  }, { altesBehalten: true });
  return figur;
}

export async function codeModellEndet(slug, id, { fehler, kostenUsd }) {
  const ergebnis = path.join(codeOrdner(slug, id), 'modell.glb');
  if (fehler || !existsSync(ergebnis)) {
    await fehlerMelden(slug, id, new Error(fehler || 'Claude hat kein code/modell.glb geschrieben.'));
    return false;
  }
  const datei = `modell-code-${Date.now()}.glb`;
  await fs.copyFile(ergebnis, figurPfad(slug, id, datei));
  let vorschau = false;
  if (existsSync(path.join(codeOrdner(slug, id), 'vorschau.png'))) {
    await fs.copyFile(path.join(codeOrdner(slug, id), 'vorschau.png'), figurPfad(slug, id, 'modell-vorschau-code.png'));
    vorschau = 'modell-vorschau-code.png';
  }
  await fertigMelden(slug, id, { datei, vorschau, extra: { kostenUsd: kostenUsd ?? null } });
  return true;
}

// Nach einem Server-Neustart: Aufträge mit Nummer weiter beobachten, die anderen als abgebrochen markieren.
export async function wiederaufnehmen() {
  for (const projekt of await projekte.liste()) {
    for (const f of projekt.figuren || []) {
      if (f.modell?.status !== 'laeuft') continue;
      const weg = (() => { try { return modellwege.weg(f.modell.weg || 'tripo'); } catch { return null; } })();
      if (weg?.art === 'aufgabe' && f.modell.taskId) beobachten(projekt.slug, f.id, weg, f.modell.taskId);
      else await fehlerMelden(projekt.slug, f.id, new Error('Der Generator wurde neu gestartet, während das Modell entstand. Bitte nochmal starten.'));
    }
  }
}

// Schritt 4: fertige Modelle in den Spiel-Ordner kopieren (public/modelle/) und eine Übersicht schreiben.
export async function insSpielKopieren(slug, spielOrdner) {
  const projekt = await projekte.laden(slug);
  const ziel = path.join(spielOrdner, 'public', 'modelle');
  await fs.mkdir(ziel, { recursive: true });
  const uebersicht = [];
  for (const f of projekt.figuren || []) {
    const eintrag = { id: f.id, name: f.name, rolle: f.rolle, beschreibung: f.beschreibung, modell: null, bild: null };
    const m = f.modell?.status === 'fertig' ? f.modell : f.modell?.vorher;   // während eines neuen Versuchs das alte Modell
    if (m?.status === 'fertig' && m.datei) {
      await fs.copyFile(figurPfad(slug, f.id, m.datei), path.join(ziel, `${f.id}.glb`));
      eintrag.modell = `modelle/${f.id}.glb`;
    }
    if (f.gewaehltesBild) {
      const ext = path.extname(f.gewaehltesBild);
      await fs.copyFile(figurPfad(slug, f.id, f.gewaehltesBild), path.join(ziel, `${f.id}${ext}`));
      eintrag.bild = `modelle/${f.id}${ext}`;
    }
    uebersicht.push(eintrag);
  }
  await fs.writeFile(path.join(ziel, 'figuren.json'), JSON.stringify(uebersicht, null, 2));
  return uebersicht;
}
