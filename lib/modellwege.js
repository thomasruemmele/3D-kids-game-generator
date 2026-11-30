// 3D-Wege für Schritt 3: Aus dem gewählten Figuren-Bild (oder per Code) wird ein GLB-Modell.
// Arten:
//   aufgabe   – Dienst mit Auftragsnummer (Tripo, Meshy, fal.ai). Übersteht einen Server-Neustart.
//   direkt    – Hugging-Face-Space über Gradio (kostenlos, mit Warteschlange). Läuft, solange der Server läuft.
//   agent     – Claude schreibt ein Skript (Blender oder Python/Node) und baut das Modell aus Formen.
//   hochladen – fertige GLB-Datei von woanders (eigene Blender-Datei, Website, …).
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import * as tripo from './tripo.js';
import { falAusfuehren } from './bildwege.js';

const env = (name) => process.env[name]?.trim() || '';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

async function alsDataUrl(datei) {
  return `data:${MIME[path.extname(datei).toLowerCase()] || 'image/png'};base64,${(await fs.readFile(datei)).toString('base64')}`;
}

async function jsonAnfrage(url, optionen, wer) {
  const res = await fetch(url, { ...optionen, signal: AbortSignal.timeout(120_000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* kein JSON */ }
  if (!res.ok) throw new Error(`${wer}: HTTP ${res.status} ${String(json?.message || json?.detail || json?.error || text).slice(0, 300)}`);
  return json;
}

const DREIECKE = {
  id: 'dreiecke', name: 'Dreiecke',
  werte: [{ id: '8000', name: '8 000 (klein, Handy)' }, { id: '15000', name: '15 000 (Spiel)' }, { id: '30000', name: '30 000 (fein)' }],
};
const dreieckeStandard = () => env('TRIPO_DREIECKE') || '15000';

// ---------------------------------------------------------------- Blender finden
export function blenderBefehl() {
  if (env('BLENDER_BEFEHL')) return env('BLENDER_BEFEHL');
  for (const p of ['/Applications/Blender.app/Contents/MacOS/Blender', '/usr/bin/blender', '/usr/local/bin/blender', '/opt/homebrew/bin/blender', '/snap/bin/blender']) {
    if (existsSync(p)) return p;
  }
  if (process.platform === 'win32') {
    // Windows: neueste Version unter "C:\\Program Files\\Blender Foundation\\Blender 4.x\\blender.exe"
    const basis = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Blender Foundation');
    try {
      const treffer = readdirSync(basis).sort().reverse().map((d) => path.join(basis, d, 'blender.exe')).find((p) => existsSync(p));
      if (treffer) return treffer;
    } catch { /* nicht installiert */ }
  }
  const r = spawnSync('blender', ['--version'], { stdio: 'ignore' });
  return r.status === 0 ? 'blender' : null;
}

// ---------------------------------------------------------------- fal.ai als Auftrag (Nummer = Status- und Ergebnis-Adresse)
function falAufgabe({ id, name, kurz, beschreibung, kosten, app, eingabe }) {
  return {
    id, name, kurz, beschreibung, kosten, art: 'aufgabe',
    optionen: [],
    bereit: () => (env('FAL_KEY') ? null : 'FAL_KEY fehlt in .env'),
    async starten({ bild }) {
      const basis = process.env.FAL_BASIS || 'https://queue.fal.run';
      const json = await jsonAnfrage(`${basis}/${app()}`, {
        method: 'POST', headers: { Authorization: `Key ${env('FAL_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(eingabe(await alsDataUrl(bild))),
      }, `fal ${app()}`);
      return JSON.stringify({ status: json.status_url, ergebnis: json.response_url, nr: json.request_id });
    },
    async abfragen(taskId) {
      const t = JSON.parse(taskId);
      const kopf = { Authorization: `Key ${env('FAL_KEY')}` };
      const s = await jsonAnfrage(t.status, { headers: kopf }, 'fal Status');
      if (s.status === 'COMPLETED') {
        const e = await jsonAnfrage(t.ergebnis, { headers: kopf }, 'fal Ergebnis');
        const url = e.model_mesh?.url || e.model_glb?.url || e.glb?.url || e.model?.url;
        if (!url) return { status: 'fehler', fehler: 'fal.ai hat keine Modell-Adresse geliefert.' };
        return { status: 'fertig', fortschritt: 100, modellUrl: url };
      }
      if (s.status === 'FAILED' || s.error) return { status: 'fehler', fehler: `fal.ai: ${s.error || 'fehlgeschlagen'}` };
      return { status: 'laeuft', fortschritt: s.status === 'IN_PROGRESS' ? 50 : 10 };
    },
  };
}

// ---------------------------------------------------------------- Hugging Face Spaces (Gradio)
async function gradioVerbinden(space) {
  const { Client } = await import('@gradio/client');
  try {
    return await Client.connect(space, { token: env('HF_TOKEN') || undefined, events: ['data', 'status'] });
  } catch (err) {
    throw new Error(`Hugging Face: ${space} nicht erreichbar (${err.message}). Später nochmal versuchen oder HF_TOKEN in .env eintragen.`);
  }
}

// Füllt die Parameter eines Endpunkts: eigene Werte nach Namen, sonst die Voreinstellung des Space.
function argumente(api, endpunkt, werte) {
  const info = api.named_endpoints?.[endpunkt];
  if (!info) throw new Error(`Der Space kennt ${endpunkt} nicht. Vorhanden: ${Object.keys(api.named_endpoints || {}).join(', ')}`);
  const args = {};
  for (const p of info.parameters || []) {
    const name = p.parameter_name;
    if (name && Object.hasOwn(werte, name)) args[name] = werte[name];
    else if (name && p.parameter_has_default) args[name] = p.parameter_default;
    else if (name) args[name] = null;
  }
  return args;
}

async function gradioRufen(client, api, endpunkt, werte, fortschritt, von, bis) {
  const job = client.submit(endpunkt, argumente(api, endpunkt, werte));
  let daten = null;
  for await (const m of job) {
    if (m.type === 'data') daten = m.data;
    if (m.type === 'status') {
      if (m.stage === 'error') {
        if (/ZeroGPU|quota/i.test(m.message || '')) {
          throw new Error(env('HF_TOKEN')
            ? 'Hugging Face: Das kostenlose Rechen-Kontingent für heute ist aufgebraucht. Morgen wieder, oder einen anderen Weg wählen.'
            : 'Hugging Face: Ohne Anmeldung ist das kostenlose Kontingent aufgebraucht. Trag einen kostenlosen Token (huggingface.co/settings/tokens, Leserechte reichen) als HF_TOKEN in .env ein und starte den Generator neu.');
        }
        throw new Error(`Hugging Face (${endpunkt}): ${m.message || 'Fehler'}`);
      }
      if (m.queue && m.position != null) fortschritt?.(von, `Warteschlange: Platz ${m.position + 1}`);
      else if (m.progress_data?.[0]?.progress != null) fortschritt?.(Math.round(von + (bis - von) * m.progress_data[0].progress));
      else if (m.stage === 'pending') fortschritt?.(von + 2);
      if (m.stage === 'complete' && daten) break;
    }
  }
  if (!daten) throw new Error(`Hugging Face (${endpunkt}) hat nichts geliefert.`);
  return daten;
}

function dateienIn(daten) {
  const liste = [];
  const sammeln = (x) => {
    if (!x) return;
    if (Array.isArray(x)) { x.forEach(sammeln); return; }
    if (typeof x === 'object') {
      if (x.url || x.path) liste.push(x);
      else if (x.value) sammeln(x.value);
    }
  };
  sammeln(daten);
  return liste;
}

async function gradioDatei(datei, ziel) {
  const url = datei.url || datei.path;
  const res = await fetch(url, { headers: env('HF_TOKEN') ? { Authorization: `Bearer ${env('HF_TOKEN')}` } : {}, signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`Download vom Space: HTTP ${res.status}`);
  await fs.writeFile(ziel, Buffer.from(await res.arrayBuffer()));
}

const istGlb = (d) => /\.glb($|\?)/i.test(d.orig_name || d.path || d.url || '');

// ---------------------------------------------------------------- die Wege
export const WEGE = [
  {
    id: 'tripo', name: 'Tripo', art: 'aufgabe',
    beschreibung: 'Bild zu 3D-Modell mit Textur über die Tripo-API. Zuverlässig, gute Spiel-Modelle.',
    kosten: 'Tripo-Credits pro Modell',
    optionen: [
      {
        id: 'modell', name: 'Modell',
        werte: [{ id: 'v3.1-20260211', name: 'Tripo 3.1 (neu)' }, { id: 'v2.5-20250123', name: 'Tripo 2.5' }],
        standard: () => env('TRIPO_MODELL') || 'v3.1-20260211',
      },
      { ...DREIECKE, standard: dreieckeStandard },
    ],
    bereit: () => (tripo.hatSchluessel() ? null : 'TRIPO_API_KEY fehlt in .env'),
    async starten({ bild, optionen }) {
      const token = await tripo.bildHochladen(bild);
      return tripo.aufgabeStarten(token, { modell: optionen.modell, dreiecke: Number(optionen.dreiecke) || undefined });
    },
    async abfragen(taskId) {
      const d = await tripo.aufgabeAbfragen(taskId);
      if (d.status === 'success') {
        const url = d.output?.pbr_model || d.output?.model_url || d.output?.base_model;
        if (!url) return { status: 'fehler', fehler: 'Tripo hat keine Modell-Adresse geliefert.' };
        return { status: 'fertig', fortschritt: 100, modellUrl: url, vorschauUrl: d.output?.rendered_image_url, credits: d.credits_consumed ?? null };
      }
      if (tripo.ENDZUSTAENDE.has(d.status)) return { status: 'fehler', fehler: `Tripo: ${d.status}${d.error_message ? ` – ${d.error_message}` : ''}` };
      return { status: 'laeuft', fortschritt: d.progress ?? 0 };
    },
  },
  {
    id: 'meshy', name: 'Meshy', art: 'aufgabe',
    beschreibung: 'Bild zu 3D-Modell mit Textur über die Meshy-API.',
    kosten: 'Meshy-Credits pro Modell (ca. 20–30)',
    optionen: [
      {
        id: 'modell', name: 'Modell',
        werte: [{ id: 'latest', name: 'Meshy (neuestes)' }, { id: 'meshy-5', name: 'Meshy 5' }, { id: 'meshy-4', name: 'Meshy 4' }],
        standard: () => env('MESHY_MODELL') || 'latest',
      },
      { ...DREIECKE, standard: dreieckeStandard },
    ],
    bereit: () => (env('MESHY_API_KEY') ? null : 'MESHY_API_KEY fehlt in .env'),
    async starten({ bild, optionen }) {
      const basis = process.env.MESHY_BASIS || 'https://api.meshy.ai/openapi/v1';
      const json = await jsonAnfrage(`${basis}/image-to-3d`, {
        method: 'POST', headers: { Authorization: `Bearer ${env('MESHY_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_url: await alsDataUrl(bild), ai_model: optionen.modell || 'latest', should_texture: true, enable_pbr: true,
          should_remesh: true, topology: 'triangle', target_polycount: Number(optionen.dreiecke) || 15000,
        }),
      }, 'Meshy');
      if (!json?.result) throw new Error('Meshy hat keine Auftragsnummer geliefert.');
      return json.result;
    },
    async abfragen(taskId) {
      const basis = process.env.MESHY_BASIS || 'https://api.meshy.ai/openapi/v1';
      const d = await jsonAnfrage(`${basis}/image-to-3d/${encodeURIComponent(taskId)}`, { headers: { Authorization: `Bearer ${env('MESHY_API_KEY')}` } }, 'Meshy Status');
      if (d.status === 'SUCCEEDED') {
        if (!d.model_urls?.glb) return { status: 'fehler', fehler: 'Meshy hat keine GLB-Adresse geliefert.' };
        return { status: 'fertig', fortschritt: 100, modellUrl: d.model_urls.glb, vorschauUrl: d.thumbnail_url };
      }
      if (['FAILED', 'CANCELED', 'EXPIRED'].includes(d.status)) return { status: 'fehler', fehler: `Meshy: ${d.status}${d.task_error?.message ? ` – ${d.task_error.message}` : ''}` };
      return { status: 'laeuft', fortschritt: d.progress ?? 0 };
    },
  },
  {
    id: 'hunyuan-hf', name: 'Hunyuan3D 2.1 (Hugging Face, kostenlos)', kurz: 'Hunyuan3D (HF)', art: 'direkt',
    beschreibung: 'Open-Source-Modell von Tencent über den öffentlichen Hugging-Face-Space. Kostenlos mit kleinem Tageskontingent, '
      + 'mit HF_TOKEN mehr. Kann in der Warteschlange stehen.',
    kosten: 'kostenlos (Tageskontingent)',
    optionen: [{
      id: 'ergebnis', name: 'Ergebnis',
      werte: [{ id: 'textur', name: 'mit Farbe (Textur)' }, { id: 'form', name: 'nur Form (weiß, zum Einfärben)' }],
      standard: () => 'textur',
    }],
    bereit: () => null,
    async ausfuehren({ bild, optionen, zielDatei, fortschritt }) {
      const space = env('HF_HUNYUAN_SPACE') || 'tencent/Hunyuan3D-2.1';
      fortschritt(3, `Verbinde mit ${space}`);
      const client = await gradioVerbinden(space);
      const api = await client.view_api();
      const { handle_file } = await import('@gradio/client');
      const daten = await gradioRufen(client, api, env('HF_HUNYUAN_API') || '/generation_all', {
        image: handle_file(new Blob([await fs.readFile(bild)])), caption: null,
        mv_image_front: null, mv_image_back: null, mv_image_left: null, mv_image_right: null,
        steps: 30, guidance_scale: 5, seed: 1234, octree_resolution: 256, check_box_rembg: true, num_chunks: 8000, randomize_seed: false,
      }, fortschritt, 5, 95);
      const glbs = dateienIn(daten).filter(istGlb);
      const alle = glbs.length ? glbs : dateienIn(daten);
      if (!alle.length) throw new Error('Hunyuan3D hat keine Datei geliefert.');
      const mitTextur = alle.find((d) => /textur/i.test(d.orig_name || d.path || '')) || alle.at(-1);
      await gradioDatei(optionen.ergebnis === 'form' ? alle[0] : mitTextur, zielDatei);
    },
  },
  {
    id: 'trellis-hf', name: 'TRELLIS (Hugging Face, kostenlos)', kurz: 'TRELLIS (HF)', art: 'direkt',
    beschreibung: 'Open-Source-Modell von Microsoft über den öffentlichen Hugging-Face-Space. Kostenlos mit kleinem Tageskontingent, '
      + 'mit HF_TOKEN mehr.',
    kosten: 'kostenlos (Tageskontingent)',
    optionen: [{
      id: 'vereinfachen', name: 'Vereinfachen',
      werte: [{ id: '0.95', name: 'stark (wenige Dreiecke)' }, { id: '0.9', name: 'mittel' }, { id: '0.8', name: 'wenig (fein)' }],
      standard: () => '0.95',
    }],
    bereit: () => null,
    async ausfuehren({ bild, optionen, zielDatei, fortschritt }) {
      const space = env('HF_TRELLIS_SPACE') || 'JeffreyXiang/TRELLIS';
      fortschritt(3, `Verbinde mit ${space}`);
      const client = await gradioVerbinden(space);
      const api = await client.view_api();
      const { handle_file } = await import('@gradio/client');
      const hat = (e) => Boolean(api.named_endpoints?.[e]);
      if (hat('/start_session')) await gradioRufen(client, api, '/start_session', {}, fortschritt, 4, 5).catch(() => null);
      let eingabe = handle_file(new Blob([await fs.readFile(bild)]));
      if (hat('/preprocess_image')) {
        const vor = dateienIn(await gradioRufen(client, api, '/preprocess_image', { image: eingabe }, fortschritt, 5, 15))[0];
        if (vor?.url) eingabe = handle_file(vor.url);
      }
      await gradioRufen(client, api, '/image_to_3d', {
        image: eingabe, multiimages: [], is_multiimage: false, seed: 0, randomize_seed: false,
        ss_guidance_strength: 7.5, ss_sampling_steps: 12, slat_guidance_strength: 3, slat_sampling_steps: 12, multiimage_algo: 'stochastic',
      }, fortschritt, 15, 75);
      const glb = dateienIn(await gradioRufen(client, api, '/extract_glb', {
        mesh_simplify: Number(optionen.vereinfachen) || 0.95, texture_size: 1024,
      }, fortschritt, 75, 95)).find(istGlb);
      if (!glb) throw new Error('TRELLIS hat keine GLB-Datei geliefert.');
      await gradioDatei(glb, zielDatei);
    },
  },
  falAufgabe({
    id: 'hunyuan-fal', name: 'Hunyuan3D (fal.ai)', kurz: 'Hunyuan3D (fal)',
    beschreibung: 'Hunyuan3D über fal.ai: ohne Warteschlange, zahlt pro Modell.',
    kosten: 'ca. 0,16–0,50 $ pro Modell',
    app: () => env('FAL_HUNYUAN_APP') || 'fal-ai/hunyuan3d/v2',
    eingabe: (bild) => ({ input_image_url: bild, textured_mesh: true }),
  }),
  falAufgabe({
    id: 'trellis-fal', name: 'TRELLIS (fal.ai)', kurz: 'TRELLIS (fal)',
    beschreibung: 'TRELLIS über fal.ai: ohne Warteschlange, zahlt pro Modell.',
    kosten: 'ca. 0,02–0,05 $ pro Modell',
    app: () => env('FAL_TRELLIS_APP') || 'fal-ai/trellis',
    eingabe: (bild) => ({ image_url: bild, mesh_simplify: 0.95, texture_size: 1024 }),
  }),
  {
    id: 'code', name: 'Per Code bauen (Claude)', kurz: 'Code', art: 'agent',
    beschreibung: 'Claude modelliert die Figur mit einem Skript aus Formen, prüft sie auf Fotos und verbessert sie. '
      + 'Gut für Pflanzen, Korallen, Steine, Gebäude und alles, was gleichmäßig oder vielfach ist. Das Skript bleibt zum Nachbessern liegen.',
    kosten: 'Claude: API-Guthaben oder Abo (wie beim Spielbau)',
    optionen: [{
      id: 'werkzeug', name: 'Werkzeug',
      werte: [{ id: 'blender', name: 'Blender (Python-Skript)' }, { id: 'python', name: 'Python (trimesh)' }, { id: 'frei', name: 'Claude entscheidet' }],
      standard: () => (blenderBefehl() ? 'blender' : 'frei'),
    }],
    bereit: () => null,
    brauchtBild: false,
  },
  {
    id: 'hochladen', name: 'GLB-Datei hochladen', kurz: 'Hochgeladen', art: 'hochladen',
    beschreibung: 'Ein fertiges Modell von woanders: aus Blender exportiert, von einer Website oder aus einem anderen Programm.',
    kosten: 'kostenlos',
    optionen: [],
    bereit: () => null,
    brauchtBild: false,
  },
];

export function weg(id) {
  const w = WEGE.find((x) => x.id === (id || 'tripo'));
  if (!w) throw new Error(`Unbekannter 3D-Weg: ${id}`);
  return w;
}

export function optionenMitStandard(w, gewaehlt = {}) {
  const o = {};
  for (const opt of w.optionen) {
    const wert = gewaehlt[opt.id];
    o[opt.id] = opt.werte.some((x) => x.id === wert) ? wert : opt.standard();
  }
  return o;
}

export function uebersicht() {
  const blender = blenderBefehl();
  return WEGE.map((w) => ({
    id: w.id, name: w.name, kurz: w.kurz || w.name.replace(/ \(.*\)$/, ''), beschreibung: w.beschreibung, kosten: w.kosten, art: w.art,
    brauchtBild: w.brauchtBild !== false,
    optionen: w.optionen.map((o) => ({ id: o.id, name: o.name, werte: o.werte, standard: o.standard() })),
    fehlt: w.bereit(),
    ...(w.id === 'code' ? { blender: Boolean(blender) } : {}),
  }));
}
