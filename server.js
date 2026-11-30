// 3D Kids Game Generator – lokaler Server. Start: npm start, dann http://localhost:4321 öffnen.
import { ueberschrieben, schluesselHinweis } from './lib/umgebung.js'; // zuerst: lädt .env
import express from 'express';
import multer from 'multer';
import os from 'node:os';
import path from 'node:path';
import * as projekte from './lib/projekte.js';
import * as laeufe from './lib/laeufe.js';
import * as runner from './lib/runner.js';
import * as figuren from './lib/figuren.js';
import * as nanobanana from './lib/nanobanana.js';
import * as tripo from './lib/tripo.js';
import * as bildwege from './lib/bildwege.js';
import * as modellwege from './lib/modellwege.js';
import * as gitAbgleich from './lib/git.js';
import * as repo from './lib/repo.js';
import fs from 'node:fs/promises';


const [nodeHaupt, nodeNeben] = process.versions.node.split('.').map(Number);
if (nodeHaupt < 22 || (nodeHaupt === 22 && nodeNeben < 12)) {
  console.warn(`Achtung: Node.js ${process.versions.node} ist zu alt. Die Spiele brauchen mindestens 22.12 (https://nodejs.org, LTS).`);
}

const app = express();
const upload = multer({ dest: path.join(os.tmpdir(), 'spiele-generator-uploads'), limits: { fileSize: 50 * 1024 * 1024 }, defParamCharset: 'utf8' });
const PORT = Number(process.env.PORT || 4321);
// Nur auf diesem Rechner erreichbar, außer HOST wird bewusst gesetzt (z. B. 0.0.0.0 fürs Tablet im WLAN).
const HOST = process.env.HOST || '127.0.0.1';

app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));
// PDF-Seiten im Browser in Bilder umwandeln (pdf.js) und 3D-Vorschau (model-viewer), beides lokal aus node_modules
app.use('/vendor/pdfjs', express.static('node_modules/pdfjs-dist/build'));
app.use('/vendor/model-viewer', express.static('node_modules/@google/model-viewer/dist'));
app.use('/vendor/figtree', express.static('node_modules/@fontsource-variable/figtree'));

const asyncRoute = (fn) => (req, res) => fn(req, res).catch((err) => {
  res.status(400).json({ fehler: err.message || String(err) });
});

app.get('/api/status', asyncRoute(async (_req, res) => {
  res.json({
    modell: runner.modell(),
    apiSchluessel: runner.hatApiSchluessel(),
    claudeCli: await runner.claudeCliVerfuegbar(),
    nanoBanana: nanobanana.hatSchluessel() ? nanobanana.modell() : null,
    tripo: tripo.hatSchluessel(),
    bildwege: bildwege.uebersicht(),
    modellwege: modellwege.uebersicht(),
    engines: projekte.ENGINES,
    git: await repo.gitVerfuegbar(),
    githubCli: await repo.githubCli(),
    spieleOrdner: projekte.SPIELE_ORDNER,
    budget: {
      konzept: Number(process.env.BUDGET_KONZEPT_USD || 3),
      neu: Number(process.env.BUDGET_NEU_USD || 10),
      aenderung: Number(process.env.BUDGET_AENDERUNG_USD || 3),
    },
  });
}));

app.get('/api/projekte', asyncRoute(async (_req, res) => {
  res.json(await projekte.liste());
}));

app.post('/api/projekte', asyncRoute(async (req, res) => {
  res.json(await projekte.anlegen(req.body || {}));
}));

app.post('/api/projekte/verknuepfen', asyncRoute(async (req, res) => {
  res.json(await projekte.verknuepfen(req.body?.pfad));
}));

app.get('/api/projekte/:slug', asyncRoute(async (req, res) => {
  const projekt = await projekte.laden(req.params.slug);
  res.json({ ...projekt, aktiverLauf: laeufe.oeffentlich(laeufe.aktiverLauf(projekt.slug)) });
}));

app.patch('/api/projekte/:slug', asyncRoute(async (req, res) => {
  const projekt = await projekte.laden(req.params.slug);
  const { name, beschreibung, engine } = req.body || {};
  if (typeof name === 'string' && name.trim()) projekt.name = name.trim();
  if (typeof beschreibung === 'string') projekt.beschreibung = beschreibung;
  if (engine && projekte.ENGINES[engine]) projekt.engine = engine;
  res.json(await projekte.speichern(projekt));
}));

app.post('/api/projekte/:slug/kontext', upload.array('dateien', 30), asyncRoute(async (req, res) => {
  const beschriftungen = [].concat(req.body.beschriftung || []);
  let projekt;
  for (const [i, datei] of (req.files || []).entries()) {
    projekt = await projekte.kontextHinzufuegen(req.params.slug, datei, beschriftungen[i] || '');
  }
  res.json(projekt || await projekte.laden(req.params.slug));
}));

app.delete('/api/projekte/:slug/kontext/:datei', asyncRoute(async (req, res) => {
  res.json(await projekte.kontextEntfernen(req.params.slug, req.params.datei));
}));

app.get('/api/projekte/:slug/kontext/:datei', (req, res) => {
  res.sendFile(projekte.projektPfad(req.params.slug, 'kontext', path.basename(req.params.datei)));
});


// Schritt 1: ausgearbeitetes Konzept lesen/ändern
app.get('/api/projekte/:slug/konzept', asyncRoute(async (req, res) => {
  const text = await fs.readFile(projekte.projektPfad(req.params.slug, 'konzept', 'konzept.md'), 'utf8').catch(() => '');
  res.json({ text });
}));

app.put('/api/projekte/:slug/konzept', asyncRoute(async (req, res) => {
  const ordner = projekte.projektPfad(req.params.slug, 'konzept');
  await fs.mkdir(ordner, { recursive: true });
  await fs.writeFile(`${ordner}/konzept.md`, String(req.body?.text ?? ''));
  res.json({ ok: true });
}));

// Schritt 2 und 3: Spielfiguren
app.post('/api/projekte/:slug/figuren', asyncRoute(async (req, res) => {
  res.json(await figuren.anlegen(req.params.slug, req.body || {}));
}));

app.patch('/api/projekte/:slug/figuren/:id', asyncRoute(async (req, res) => {
  res.json(await figuren.bearbeiten(req.params.slug, req.params.id, req.body || {}));
}));

app.delete('/api/projekte/:slug/figuren/:id', asyncRoute(async (req, res) => {
  await figuren.entfernen(req.params.slug, req.params.id);
  res.json({ ok: true });
}));

app.post('/api/projekte/:slug/figuren/:id/bilder', asyncRoute(async (req, res) => {
  res.json(await figuren.bilderErzeugen(req.params.slug, req.params.id, req.body || {}));
}));

app.post('/api/projekte/:slug/figuren/:id/bilder/hochladen', upload.single('bild'), asyncRoute(async (req, res) => {
  if (!req.file) throw new Error('Kein Bild bekommen.');
  res.json(await figuren.bildHochladen(req.params.slug, req.params.id, req.file));
}));

app.get('/api/projekte/:slug/figuren/:id/auftrag', asyncRoute(async (req, res) => {
  res.json(await figuren.bildAuftrag(req.params.slug, req.params.id));
}));

// Schritt 3: { weg, optionen, modus, wunsch } – "code" startet Claude als Lauf, die anderen einen Dienst
app.post('/api/projekte/:slug/figuren/:id/modell', asyncRoute(async (req, res) => {
  const { weg, optionen, modus, wunsch } = req.body || {};
  if (weg === 'code') {
    const lauf = await laeufe.starten({ slug: req.params.slug, art: 'modell', modus, wunsch, figur: req.params.id, optionen });
    return res.json({ lauf });
  }
  res.json({ taskId: await figuren.modellStarten(req.params.slug, req.params.id, { weg, optionen }) });
}));

app.post('/api/projekte/:slug/figuren/:id/modell/hochladen', upload.single('modell'), asyncRoute(async (req, res) => {
  if (!req.file) throw new Error('Keine Datei bekommen.');
  await figuren.modellHochladen(req.params.slug, req.params.id, req.file);
  res.json({ ok: true });
}));

app.get('/api/projekte/:slug/figuren/:id/datei/:datei', (req, res) => {
  res.sendFile(figuren.figurPfad(req.params.slug, req.params.id, path.basename(req.params.datei)));
});

app.post('/api/projekte/:slug/abgleichen', asyncRoute(async (req, res) => {
  if (laeufe.aktiverLauf(req.params.slug)) throw new Error('Bitte warten, bis Claude fertig ist. Dann abgleichen.');
  res.json(await gitAbgleich.abgleichen(req.params.slug));
}));

app.post('/api/projekte/:slug/github', asyncRoute(async (req, res) => {
  if (laeufe.aktiverLauf(req.params.slug)) throw new Error('Bitte warten, bis Claude fertig ist.');
  res.json(await gitAbgleich.sichern(req.params.slug));
}));

app.post('/api/projekte/:slug/laeufe', asyncRoute(async (req, res) => {
  const { art, modus, wunsch } = req.body || {};
  res.json(await laeufe.starten({ slug: req.params.slug, art, modus, wunsch }));
}));

app.post('/api/laeufe/:id/abbrechen', (req, res) => {
  res.json({ ok: laeufe.abbrechen(req.params.id) });
});

// Live-Protokoll als Server-Sent Events
app.get('/api/laeufe/:id/ereignisse', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  const senden = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  const abmelden = laeufe.abonnieren(req.params.id, senden);
  if (!abmelden) {
    senden({ art: 'fehler', text: 'Lauf nicht gefunden (Server wurde neu gestartet?)' });
    return res.end();
  }
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); abmelden(); });
});

// Fertige Spiele: /spiel/<projekt>/v<nummer>/
app.use('/spiel/:slug/:version', (req, res, next) => {
  const { slug, version } = req.params;
  if (!/^v\d+$/.test(version)) return res.status(404).end();
  express.static(projekte.projektPfad(slug, 'versionen', version))(req, res, next);
});

figuren.wiederaufnehmen().catch((e) => console.error('Tripo-Aufgaben:', e.message));

app.listen(PORT, HOST, () => {
  console.log(`3D Kids Game Generator läuft: http://localhost:${PORT}`);
  console.log(`Neue Spiele entstehen in: ${projekte.SPIELE_ORDNER}`);
  console.log(`Modell: ${runner.modell()} · API-Schlüssel ${runner.hatApiSchluessel() ? `gefunden (${schluesselHinweis()})` : 'fehlt (nur Abo-Modus möglich)'}`);
  if (ueberschrieben.length) console.log(`Hinweis: ${ueberschrieben.join(', ')} war auch im Terminal gesetzt, mit anderem Wert. Der Generator nimmt den Wert aus .env.`);
  const fremd = runner.UMLEITUNGEN.filter((n) => process.env[n]);
  if (fremd.length) console.log(`Hinweis: ${fremd.join(', ')} ist im Terminal gesetzt. Im API-Modus wird das ignoriert, damit über den API-Schlüssel abgerechnet wird.`);
  const bereit = (liste) => liste.filter((w) => !w.fehlt).map((w) => w.name).join(', ');
  console.log(`Bild-Wege: ${bereit(bildwege.uebersicht())}`);
  console.log(`3D-Wege: ${bereit(modellwege.uebersicht())}${modellwege.blenderBefehl() ? ' · Blender gefunden' : ''}`);
});
