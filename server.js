// Spiele-Generator – lokaler Server. Start: npm start, dann http://localhost:4321 öffnen.
import express from 'express';
import multer from 'multer';
import os from 'node:os';
import path from 'node:path';
import * as projekte from './lib/projekte.js';
import * as laeufe from './lib/laeufe.js';
import * as runner from './lib/runner.js';
import * as figuren from './lib/figuren.js';
import * as bilder from './lib/bilder.js';
import * as modelle3d from './lib/modelle3d.js';
import fs from 'node:fs/promises';

try { process.loadEnvFile('.env'); } catch { /* keine .env – ok */ }

const app = express();
const upload = multer({ dest: path.join(os.tmpdir(), 'spiele-generator-uploads'), limits: { fileSize: 50 * 1024 * 1024 } });
const PORT = Number(process.env.PORT || 4321);
// Nur auf diesem Rechner erreichbar, außer HOST wird bewusst gesetzt (z. B. 0.0.0.0 fürs Tablet im WLAN).
const HOST = process.env.HOST || '127.0.0.1';

app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));
// 3D-Vorschau der Figuren in der Oberfläche (lokal, ohne Internet)
app.get('/vendor/model-viewer.min.js', (_req, res) => {
  res.sendFile(path.resolve('node_modules/@google/model-viewer/dist/model-viewer.min.js'));
});

const asyncRoute = (fn) => (req, res) => fn(req, res).catch((err) => {
  res.status(400).json({ fehler: err.message || String(err) });
});

app.get('/api/status', asyncRoute(async (_req, res) => {
  res.json({
    modell: runner.modell(),
    apiSchluessel: runner.hatApiSchluessel(),
    claudeCli: await runner.claudeCliVerfuegbar(),
    engines: projekte.ENGINES,
    budget: {
      konzept: Number(process.env.BUDGET_KONZEPT_USD || 2),
      neu: Number(process.env.BUDGET_NEU_USD || 10),
      aenderung: Number(process.env.BUDGET_AENDERUNG_USD || 3),
    },
    bildSchluessel: bilder.hatSchluessel(),
    bildModell: bilder.bildModell(),
    meshySchluessel: modelle3d.hatSchluessel(),
    rollen: figuren.ROLLEN,
    formen: figuren.FORMEN,
  });
}));

app.get('/api/projekte', asyncRoute(async (_req, res) => {
  res.json(await projekte.liste());
}));

app.post('/api/projekte', asyncRoute(async (req, res) => {
  res.json(await projekte.anlegen(req.body || {}));
}));

app.get('/api/projekte/:slug', asyncRoute(async (req, res) => {
  const projekt = await projekte.laden(req.params.slug);
  res.json({ ...projekt, aktiverLauf: laeufe.oeffentlich(laeufe.aktiverLauf(projekt.slug)) });
}));

app.patch('/api/projekte/:slug', asyncRoute(async (req, res) => {
  const { name, beschreibung, engine } = req.body || {};
  res.json(await projekte.aendern(req.params.slug, (projekt) => {
    if (typeof name === 'string' && name.trim()) projekt.name = name.trim();
    if (typeof beschreibung === 'string') projekt.beschreibung = beschreibung;
    if (engine && projekte.ENGINES[engine]) projekt.engine = engine;
  }));
}));

// Schritt 1: ausgearbeitetes Konzept lesen und von Hand überarbeiten
app.get('/api/projekte/:slug/konzept', asyncRoute(async (req, res) => {
  const text = await fs.readFile(projekte.projektPfad(req.params.slug, 'konzept', 'konzept.md'), 'utf8').catch(() => '');
  res.json({ text });
}));

app.put('/api/projekte/:slug/konzept', asyncRoute(async (req, res) => {
  const text = String(req.body?.text ?? '');
  await fs.mkdir(projekte.projektPfad(req.params.slug, 'konzept'), { recursive: true });
  await fs.writeFile(projekte.projektPfad(req.params.slug, 'konzept', 'konzept.md'), text);
  res.json(await projekte.aendern(req.params.slug, (p) => {
    p.konzept = { ...(p.konzept || { erstellt: new Date().toISOString() }), vonHandGeaendert: new Date().toISOString() };
  }));
}));

// Schritt 2/3: Figuren
app.post('/api/projekte/:slug/figuren', asyncRoute(async (req, res) => {
  res.json(await figuren.anlegen(req.params.slug, req.body || {}));
}));

app.patch('/api/projekte/:slug/figuren/:id', asyncRoute(async (req, res) => {
  res.json(await figuren.aktualisieren(req.params.slug, req.params.id, req.body || {}));
}));

app.delete('/api/projekte/:slug/figuren/:id', asyncRoute(async (req, res) => {
  res.json(await figuren.entfernen(req.params.slug, req.params.id));
}));

app.delete('/api/projekte/:slug/figuren/:id/bilder/:datei', asyncRoute(async (req, res) => {
  res.json(await figuren.bildEntfernen(req.params.slug, req.params.id, req.params.datei));
}));

app.get('/api/projekte/:slug/figuren/:id/:datei', (req, res) => {
  try {
    res.sendFile(figuren.figurOrdner(req.params.slug, req.params.id, path.basename(req.params.datei)));
  } catch { res.status(404).end(); }
});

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

app.post('/api/projekte/:slug/laeufe', asyncRoute(async (req, res) => {
  const { art, modus, wunsch, figuren: figurIds } = req.body || {};
  res.json(await laeufe.starten({ slug: req.params.slug, art, modus, wunsch, figurIds }));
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

app.listen(PORT, HOST, () => {
  console.log(`Spiele-Generator läuft: http://localhost:${PORT}`);
  console.log(`Modell: ${runner.modell()} · API-Schlüssel ${runner.hatApiSchluessel() ? 'gefunden' : 'fehlt (nur Abo-Modus möglich)'}`);
  console.log(`Figurenbilder (Nano Banana, ${bilder.bildModell()}): ${bilder.hatSchluessel() ? 'bereit' : 'GEMINI_API_KEY fehlt'} · 3D-Modelle (Meshy): ${modelle3d.hatSchluessel() ? 'bereit' : 'MESHY_API_KEY fehlt'}`);
});
