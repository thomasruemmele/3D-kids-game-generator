// Tripo API v3: Bild -> 3D-Modell (GLB). https://developers.tripo3d.com
import fs from 'node:fs/promises';
import path from 'node:path';

const BASIS = process.env.TRIPO_API_BASIS || 'https://openapi.tripo3d.com/v3'; // Basis nur für Tests überschreiben

export function hatSchluessel() {
  return Boolean(process.env.TRIPO_API_KEY?.trim());
}

function kopf() {
  if (!hatSchluessel()) throw new Error('Kein TRIPO_API_KEY in .env – Tripo ist nicht eingerichtet.');
  return { Authorization: `Bearer ${process.env.TRIPO_API_KEY.trim()}` };
}

async function antwort(res, was) {
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = null; }
  if (!res.ok || !json || json.code !== 0) {
    throw new Error(`Tripo ${was}: HTTP ${res.status} ${(json?.message || json?.error_message || text).toString().slice(0, 300)}`);
  }
  return json.data;
}

export async function bildHochladen(datei) {
  const form = new FormData();
  const mime = path.extname(datei).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
  form.append('file', new Blob([await fs.readFile(datei)], { type: mime }), path.basename(datei));
  const data = await antwort(await fetch(`${BASIS}/files`, { method: 'POST', headers: kopf(), body: form }), 'Upload');
  return data.file_token;
}

// Einstellungen für ein Spiel-Modell: wenige Dreiecke, mit Textur.
export async function aufgabeStarten(fileToken, { modell, dreiecke } = {}) {
  const body = {
    input: fileToken,
    model: modell || process.env.TRIPO_MODELL || 'v3.1-20260211',
    texture: true,
    pbr: true,
    smart_low_poly: true,
    face_limit: dreiecke || Number(process.env.TRIPO_DREIECKE || 15000),
    orientation: 'align_image',
  };
  const data = await antwort(await fetch(`${BASIS}/generation/image-to-model`, {
    method: 'POST', headers: { ...kopf(), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }), 'Aufgabe');
  return data.task_id;
}

export async function aufgabeAbfragen(taskId) {
  return antwort(await fetch(`${BASIS}/tasks/${encodeURIComponent(taskId)}`, { headers: kopf() }), 'Status');
}

export async function herunterladen(url, ziel) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download fehlgeschlagen: HTTP ${res.status}`);
  await fs.writeFile(ziel, Buffer.from(await res.arrayBuffer()));
}

export const ENDZUSTAENDE = new Set(['success', 'failed', 'cancelled', 'banned', 'expired']);
