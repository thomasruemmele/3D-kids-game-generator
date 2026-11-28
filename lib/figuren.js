// Spielfiguren: aus dem Konzept (figuren.json) -> Bilder mit Nano Banana -> 3D-Modell mit Tripo.
// Dateien: projekte/<slug>/figuren/<id>/bild-<n>.png, modell.glb
import fs from 'node:fs/promises';
import path from 'node:path';
import * as projekte from './projekte.js';
import * as nanobanana from './nanobanana.js';
import * as tripo from './tripo.js';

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

// Schritt 2: Nano Banana erzeugt "anzahl" Bilder parallel.
export async function bilderErzeugen(slug, id, { anzahl = 2, hinweis = '' } = {}) {
  const projekt = await projekte.laden(slug);
  const figur = finden(projekt, id);
  const referenzen = figur.zeichnungen
    .filter(nanobanana.istBild)
    .map((z) => projekte.projektPfad(slug, 'kontext', z));
  if (!referenzen.length) throw new Error('Bitte der Figur mindestens eine Zeichnung oder ein Foto (Bilddatei) zuordnen.');
  const prompt = nanobanana.promptFuerFigur(figur, figur.stil, hinweis);
  await fs.mkdir(figurPfad(slug, id), { recursive: true });

  const ergebnisse = await Promise.allSettled(
    Array.from({ length: Math.min(Math.max(1, anzahl), 4) }, () => nanobanana.bildErzeugen({ prompt, referenzDateien: referenzen })),
  );
  const fehler = ergebnisse.filter((e) => e.status === 'rejected').map((e) => e.reason.message);
  const neue = ergebnisse.filter((e) => e.status === 'fulfilled').flatMap((e) => e.value);
  if (!neue.length) throw new Error(fehler[0] || 'Kein Bild erzeugt');

  return projekte.aendern(slug, async (p) => {
    const f = finden(p, id);
    for (const bild of neue) {
      const nummer = (f.bilder.reduce((m, b) => Math.max(m, b.nummer || 0), 0)) + 1;
      const datei = `bild-${nummer}.${bild.mime.includes('jpeg') ? 'jpg' : 'png'}`;
      await fs.writeFile(figurPfad(slug, id, datei), bild.daten);
      f.bilder.push({ nummer, datei, erstellt: new Date().toISOString(), hinweis, modell: nanobanana.modell() });
    }
    f.gewaehltesBild ||= f.bilder.at(-1)?.datei || null;
    return { figur: f, fehler };
  });
}

// Schritt 3: Tripo baut aus dem gewählten Bild ein 3D-Modell. Läuft im Hintergrund weiter.
const laufendeModelle = new Set();

export async function modellStarten(slug, id) {
  const projekt = await projekte.laden(slug);
  const figur = finden(projekt, id);
  if (!figur.gewaehltesBild) throw new Error('Bitte zuerst ein Bild auswählen.');
  if (laufendeModelle.has(`${slug}/${id}`)) throw new Error('Für diese Figur wird schon ein Modell gebaut.');
  const bild = figurPfad(slug, id, figur.gewaehltesBild);
  const token = await tripo.bildHochladen(bild);
  const taskId = await tripo.aufgabeStarten(token);
  await projekte.aendern(slug, (p) => {
    finden(p, id).modell = { status: 'laeuft', fortschritt: 0, taskId, ausBild: figur.gewaehltesBild, gestartet: new Date().toISOString() };
  });
  beobachten(slug, id, taskId);
  return taskId;
}

function beobachten(slug, id, taskId) {
  const schluessel = `${slug}/${id}`;
  laufendeModelle.add(schluessel);
  const start = Date.now();
  const schritt = async () => {
    try {
      const daten = await tripo.aufgabeAbfragen(taskId);
      if (daten.status === 'success') {
        const url = daten.output?.pbr_model || daten.output?.model_url || daten.output?.base_model;
        if (!url) throw new Error('Tripo hat keine Modell-Adresse geliefert.');
        const datei = `modell-${Date.now()}.glb`;
        await tripo.herunterladen(url, figurPfad(slug, id, datei));
        let vorschau = false;
        if (daten.output?.rendered_image_url) {
          vorschau = await tripo.herunterladen(daten.output.rendered_image_url, figurPfad(slug, id, 'modell-vorschau.webp')).then(() => true, () => false);
        }
        await projekte.aendern(slug, (p) => {
          const f = finden(p, id);
          f.modell = { ...f.modell, status: 'fertig', fortschritt: 100, datei, vorschau, credits: daten.credits_consumed ?? null, fertig: new Date().toISOString() };
        });
        laufendeModelle.delete(schluessel);
        return;
      }
      if (tripo.ENDZUSTAENDE.has(daten.status)) {
        throw new Error(`Tripo: ${daten.status}${daten.error_message ? ` – ${daten.error_message}` : ''}`);
      }
      if (Date.now() - start > 30 * 60 * 1000) throw new Error('Tripo hat nach 30 Minuten nicht geantwortet.');
      await projekte.aendern(slug, (p) => { const f = finden(p, id); if (f.modell) f.modell.fortschritt = daten.progress ?? f.modell.fortschritt; });
      setTimeout(schritt, 5000);
    } catch (err) {
      laufendeModelle.delete(schluessel);
      await projekte.aendern(slug, (p) => {
        const f = (p.figuren || []).find((x) => x.id === id);
        if (f?.modell) f.modell = { ...f.modell, status: 'fehler', fehler: err.message };
      }).catch(() => {});
    }
  };
  setTimeout(schritt, 3000);
}

// Nach einem Server-Neustart laufende Tripo-Aufgaben weiter beobachten.
export async function wiederaufnehmen() {
  for (const projekt of await projekte.liste()) {
    for (const f of projekt.figuren || []) {
      if (f.modell?.status === 'laeuft' && f.modell.taskId) beobachten(projekt.slug, f.id, f.modell.taskId);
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
    if (f.modell?.status === 'fertig' && f.modell.datei) {
      await fs.copyFile(figurPfad(slug, f.id, f.modell.datei), path.join(ziel, `${f.id}.glb`));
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
