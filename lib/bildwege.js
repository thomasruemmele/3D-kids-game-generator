// Bild-Wege für Schritt 2: Aus Zeichnungen/Fotos werden saubere Figuren-Bilder. Jeder Weg hat:
//   id, name, beschreibung, kosten, modelle (Auswahl), bereit() -> null oder Grund, erzeugen({ prompt, referenzen, modell })
// erzeugen() liefert ein Array von { daten: Buffer, mime }. "hochladen" erzeugt nichts selbst: das Bild kommt von dir
// (z. B. aus der kostenlosen Gemini-App, ChatGPT oder einem anderen Programm).
import fs from 'node:fs/promises';
import path from 'node:path';
import * as nanobanana from './nanobanana.js';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
export const istBild = (datei) => Boolean(MIME[path.extname(datei).toLowerCase()]);
const env = (name) => process.env[name]?.trim() || '';

async function alsDataUrl(datei) {
  const mime = MIME[path.extname(datei).toLowerCase()] || 'image/png';
  return `data:${mime};base64,${(await fs.readFile(datei)).toString('base64')}`;
}

async function holeBild(url, kopf = {}) {
  if (url.startsWith('data:')) {
    const [kopfteil, daten] = url.split(',');
    return { daten: Buffer.from(daten, 'base64'), mime: kopfteil.slice(5).split(';')[0] || 'image/png' };
  }
  const res = await fetch(url, { headers: kopf, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Bild-Download: HTTP ${res.status}`);
  return { daten: Buffer.from(await res.arrayBuffer()), mime: res.headers.get('content-type') || 'image/png' };
}

async function jsonAnfrage(url, optionen, wer) {
  const res = await fetch(url, { ...optionen, signal: optionen.signal || AbortSignal.timeout(300_000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* kein JSON */ }
  if (!res.ok) {
    const grund = json?.error?.message || json?.detail?.[0]?.msg || json?.detail || json?.message || text;
    throw new Error(`${wer}: HTTP ${res.status} ${String(typeof grund === 'string' ? grund : JSON.stringify(grund)).slice(0, 300)}`);
  }
  if (!json) throw new Error(`${wer}: unerwartete Antwort`);
  return json;
}

// ---------------------------------------------------------------- fal.ai Warteschlange (auch für 3D benutzt)
export async function falAusfuehren(app, eingabe, { fortschritt, maxMinuten = 20 } = {}) {
  if (!env('FAL_KEY')) throw new Error('Kein FAL_KEY in .env – fal.ai ist nicht eingerichtet.');
  const basis = process.env.FAL_BASIS || 'https://queue.fal.run';
  const kopf = { Authorization: `Key ${env('FAL_KEY')}`, 'Content-Type': 'application/json' };
  const start = await jsonAnfrage(`${basis}/${app}`, { method: 'POST', headers: kopf, body: JSON.stringify(eingabe) }, `fal ${app}`);
  const statusUrl = start.status_url || `${basis}/${app}/requests/${start.request_id}/status`;
  const ergebnisUrl = start.response_url || `${basis}/${app}/requests/${start.request_id}`;
  const ende = Date.now() + maxMinuten * 60_000;
  for (let runde = 0; ; runde++) {
    const s = await jsonAnfrage(statusUrl, { headers: kopf }, `fal ${app} Status`);
    if (s.status === 'COMPLETED') break;
    if (s.status === 'FAILED' || s.error) throw new Error(`fal ${app}: ${s.error || 'fehlgeschlagen'}`);
    if (Date.now() > ende) throw new Error(`fal ${app} hat nach ${maxMinuten} Minuten nicht geantwortet.`);
    fortschritt?.(Math.min(95, 5 + runde * 4));
    await new Promise((r) => setTimeout(r, 3000));
  }
  return jsonAnfrage(ergebnisUrl, { headers: kopf }, `fal ${app} Ergebnis`);
}

// ---------------------------------------------------------------- die Wege
export const WEGE = [
  {
    id: 'nanobanana',
    name: 'Nano Banana (Google Gemini)',
    beschreibung: 'Googles Bildmodell über die Gemini-API. Nimmt alle angehakten Zeichnungen als Vorlage.',
    kosten: 'ca. 0,04–0,15 $ pro Bild',
    modelle: [
      { id: 'gemini-3.1-flash-image-preview', name: 'Nano Banana 2 (schnell, gut)' },
      { id: 'gemini-3-pro-image-preview', name: 'Nano Banana Pro (beste Qualität, teurer)' },
      { id: 'gemini-2.5-flash-image', name: 'Nano Banana (älter, günstig)' },
    ],
    standardModell: () => nanobanana.modell(),
    bereit: () => (nanobanana.hatSchluessel() ? null : 'GEMINI_API_KEY fehlt in .env'),
    erzeugen: ({ prompt, referenzen, modell }) => nanobanana.bildErzeugen({ prompt, referenzDateien: referenzen, modell }),
  },
  {
    id: 'openai',
    name: 'OpenAI GPT Image',
    beschreibung: 'Das Bildmodell von ChatGPT über die OpenAI-API. Nimmt bis zu 4 Zeichnungen als Vorlage.',
    kosten: 'ca. 0,05–0,20 $ pro Bild',
    modelle: [
      { id: 'gpt-image-1.5', name: 'GPT Image 1.5' },
      { id: 'gpt-image-1', name: 'GPT Image 1' },
      { id: 'gpt-image-1-mini', name: 'GPT Image 1 mini (günstig)' },
    ],
    standardModell: () => env('OPENAI_BILD_MODELL') || 'gpt-image-1.5',
    bereit: () => (env('OPENAI_API_KEY') ? null : 'OPENAI_API_KEY fehlt in .env'),
    async erzeugen({ prompt, referenzen, modell }) {
      const form = new FormData();
      form.append('model', modell);
      form.append('prompt', prompt);
      form.append('size', '1024x1024');
      for (const datei of referenzen.slice(0, 4)) {
        const mime = MIME[path.extname(datei).toLowerCase()] || 'image/png';
        form.append('image[]', new Blob([await fs.readFile(datei)], { type: mime }), path.basename(datei));
      }
      const basis = process.env.OPENAI_BASIS || 'https://api.openai.com/v1';
      const json = await jsonAnfrage(`${basis}/images/edits`, {
        method: 'POST', headers: { Authorization: `Bearer ${env('OPENAI_API_KEY')}` }, body: form,
      }, 'OpenAI');
      const bilder = [];
      for (const d of json.data || []) {
        if (d.b64_json) bilder.push({ daten: Buffer.from(d.b64_json, 'base64'), mime: 'image/png' });
        else if (d.url) bilder.push(await holeBild(d.url));
      }
      if (!bilder.length) throw new Error('OpenAI hat kein Bild geliefert.');
      return bilder;
    },
  },
  {
    id: 'fal-flux',
    name: 'FLUX Kontext (fal.ai)',
    beschreibung: 'FLUX-Bildmodell von Black Forest Labs über fal.ai. Nimmt die erste angehakte Zeichnung als Vorlage.',
    kosten: 'ca. 0,04–0,08 $ pro Bild',
    modelle: [
      { id: 'fal-ai/flux-pro/kontext', name: 'FLUX.1 Kontext [pro]' },
      { id: 'fal-ai/flux-pro/kontext/max', name: 'FLUX.1 Kontext [max] (genauer)' },
    ],
    standardModell: () => env('FAL_BILD_APP') || 'fal-ai/flux-pro/kontext',
    bereit: () => (env('FAL_KEY') ? null : 'FAL_KEY fehlt in .env'),
    async erzeugen({ prompt, referenzen, modell }) {
      const json = await falAusfuehren(modell, {
        prompt, image_url: await alsDataUrl(referenzen[0]), aspect_ratio: '1:1', output_format: 'png', num_images: 1,
      }, { maxMinuten: 5 });
      const urls = (json.images || []).map((b) => b.url).filter(Boolean);
      if (!urls.length) throw new Error('fal.ai hat kein Bild geliefert.');
      return Promise.all(urls.map((u) => holeBild(u)));
    },
  },
  {
    id: 'lokal-sd',
    name: 'Stable Diffusion auf deinem Rechner',
    kurz: 'Stable Diffusion',
    beschreibung: 'Kostenlos, läuft auf deinem Rechner: AUTOMATIC1111, Forge oder SD.Next mit eingeschalteter API (--api). '
      + 'Nimmt die erste angehakte Zeichnung als Vorlage (img2img).',
    kosten: 'kostenlos (eigener Rechner)',
    modelle: [
      { id: 'img2img', name: 'img2img, mittlere Stärke' },
      { id: 'img2img-frei', name: 'img2img, freier (weicht mehr ab)' },
    ],
    standardModell: () => 'img2img',
    bereit: () => null,   // ob der Dienst läuft, zeigt sich beim Erzeugen
    async erzeugen({ prompt, referenzen, modell }) {
      const basis = (env('SD_WEBUI_URL') || 'http://127.0.0.1:7860').replace(/\/$/, '');
      const init = (await fs.readFile(referenzen[0])).toString('base64');
      let json;
      try {
        json = await jsonAnfrage(`${basis}/sdapi/v1/img2img`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            init_images: [init], prompt, negative_prompt: 'text, letters, watermark, multiple characters, scary, blurry',
            denoising_strength: modell === 'img2img-frei' ? 0.75 : 0.55, steps: 30, cfg_scale: 6, width: 1024, height: 1024,
          }),
          signal: AbortSignal.timeout(15 * 60_000),
        }, 'Stable Diffusion');
      } catch (err) {
        if (/fetch failed|ECONNREFUSED/i.test(String(err.cause?.code || err.message))) {
          throw new Error(`Stable Diffusion antwortet nicht unter ${basis}. Läuft es mit --api? (Adresse über SD_WEBUI_URL in .env)`);
        }
        throw err;
      }
      const bilder = (json.images || []).map((b64) => ({ daten: Buffer.from(b64, 'base64'), mime: 'image/png' }));
      if (!bilder.length) throw new Error('Stable Diffusion hat kein Bild geliefert.');
      return bilder;
    },
  },
  {
    id: 'hochladen',
    name: 'Selbst hochladen (z. B. Gemini-App, ChatGPT)',
    kurz: 'Hochgeladen',
    beschreibung: 'Kostenlos über die Apps in deinem Abo: Kopiere den Auftrag, hänge dort die Zeichnungen an, '
      + 'lade das fertige Bild hier hoch.',
    kosten: 'kostenlos bzw. im Abo der App',
    modelle: [],
    standardModell: () => null,
    bereit: () => null,
    hochladen: true,
  },
];

export function weg(id) {
  const w = WEGE.find((x) => x.id === (id || 'nanobanana'));
  if (!w) throw new Error(`Unbekannter Bild-Weg: ${id}`);
  return w;
}

export function uebersicht() {
  return WEGE.map((w) => ({
    id: w.id, name: w.name, kurz: w.kurz || w.name.replace(/ \(.*\)$/, ''), beschreibung: w.beschreibung, kosten: w.kosten, hochladen: Boolean(w.hochladen),
    modelle: w.modelle, standardModell: w.standardModell(), fehlt: w.bereit(),
  }));
}
