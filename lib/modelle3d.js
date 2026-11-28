// 3D-Modelle aus Figurenbildern mit Meshy (Image to 3D), Ergebnis als GLB-Datei.
// Schlüssel: MESHY_API_KEY in .env (https://www.meshy.ai -> API Settings). Ein Modell mit Textur kostet ca. 30 Credits.
import fs from 'node:fs/promises';
import path from 'node:path';

const BASIS = 'https://api.meshy.ai/openapi/v1';

export function hatSchluessel() {
  return Boolean(process.env.MESHY_API_KEY?.trim());
}

function kopf() {
  return { Authorization: `Bearer ${process.env.MESHY_API_KEY.trim()}`, 'Content-Type': 'application/json' };
}

async function anfrage(url, optionen = {}) {
  const res = await fetch(url, { ...optionen, headers: kopf() });
  const text = await res.text();
  let daten;
  try { daten = JSON.parse(text); } catch { daten = null; }
  if (!res.ok) throw new Error(`Meshy meldet Fehler ${res.status}: ${daten?.message || text.slice(0, 400)}`);
  return daten;
}

const warten = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('abgebrochen')); }, { once: true });
});

// Startet die Umwandlung, wartet bis fertig und lädt die GLB-Datei nach ziel.
// fortschritt(prozent, status) wird beim Warten aufgerufen.
export async function erzeugen({ bildPfad, ziel, fortschritt, signal, posieren = true }) {
  if (!hatSchluessel()) throw new Error('Kein MESHY_API_KEY in .env – nötig für die 3D-Modelle (siehe README).');
  const ext = path.extname(bildPfad).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const dataUri = `data:${mime};base64,${(await fs.readFile(bildPfad)).toString('base64')}`;

  const koerper = {
    image_url: dataUri,
    ai_model: process.env.MESHY_MODELL || 'latest',
    should_texture: true,
    should_remesh: true,
    target_polycount: Number(process.env.MESHY_POLYGONE || 20000), // genug Detail, bleibt im Browser flüssig
    target_formats: ['glb'],
    origin_at: 'bottom',
  };
  if (posieren) koerper.pose_mode = 'a-pose';
  const { result: taskId } = await anfrage(`${BASIS}/image-to-3d`, { method: 'POST', body: JSON.stringify(koerper), signal });
  if (!taskId) throw new Error('Meshy hat keine Auftragsnummer geliefert.');
  fortschritt?.(0, 'PENDING', taskId);

  const start = Date.now();
  let aufgabe;
  while (true) {
    await warten(8000, signal);
    aufgabe = await anfrage(`${BASIS}/image-to-3d/${taskId}`, { signal });
    fortschritt?.(aufgabe.progress ?? 0, aufgabe.status, taskId);
    if (aufgabe.status === 'SUCCEEDED') break;
    if (aufgabe.status === 'FAILED' || aufgabe.status === 'CANCELED') {
      throw new Error(`Meshy: Umwandlung ${aufgabe.status === 'FAILED' ? 'fehlgeschlagen' : 'abgebrochen'}${aufgabe.task_error?.message ? ` – ${aufgabe.task_error.message}` : ''}`);
    }
    if (Date.now() - start > 20 * 60 * 1000) throw new Error('Meshy braucht länger als 20 Minuten – bitte später erneut versuchen.');
  }

  const glbUrl = aufgabe.model_urls?.glb;
  if (!glbUrl) throw new Error('Meshy hat keine GLB-Datei geliefert.');
  const glb = await fetch(glbUrl, { signal });
  if (!glb.ok) throw new Error(`GLB-Download fehlgeschlagen (${glb.status})`);
  await fs.mkdir(path.dirname(ziel), { recursive: true });
  await fs.writeFile(ziel, Buffer.from(await glb.arrayBuffer()));

  let vorschau = null;
  if (aufgabe.thumbnail_url) {
    const t = await fetch(aufgabe.thumbnail_url, { signal }).catch(() => null);
    if (t?.ok) {
      vorschau = path.join(path.dirname(ziel), 'modell-vorschau.png');
      await fs.writeFile(vorschau, Buffer.from(await t.arrayBuffer()));
    }
  }
  return { datei: path.basename(ziel), taskId, credits: aufgabe.consumed_credits ?? null, vorschau: vorschau && path.basename(vorschau) };
}
