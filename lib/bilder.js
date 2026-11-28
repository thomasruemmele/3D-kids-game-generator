// Figurenbilder mit "Nano Banana" (Google Gemini Bildmodell).
// Aus Kinderzeichnungen oder Fotos wird ein sauberes Figurenbild, das sich gut in ein 3D-Modell umwandeln lässt.
// Schlüssel: GEMINI_API_KEY in .env (https://aistudio.google.com -> "Get API key").
import fs from 'node:fs/promises';
import path from 'node:path';

const ENDPUNKT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export function bildModell() {
  return process.env.BILD_MODELL || 'gemini-nano-banana-2.1';
}

export function hatSchluessel() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
export function istBild(datei) {
  return Boolean(MIME[path.extname(datei).toLowerCase()]);
}

// Grundauftrag für jedes Figurenbild. Die Vorgaben (eine Figur, ganzer Körper, neutraler Hintergrund,
// ausgestreckte Arme) machen den nächsten Schritt "Bild -> 3D-Modell" deutlich zuverlässiger.
export function figurPrompt(figur, wunsch = '') {
  return `Die angehängten Bilder sind Kinderzeichnungen oder Fotos der Spielfigur "${figur.name}" für ein Kinder-Videospiel.
${figur.beschreibung ? `Beschreibung der Figur: ${figur.beschreibung}\n` : ''}
Erzeuge daraus EIN Bild dieser Figur als freundliche, farbenfrohe 3D-Spielfigur (wie ein Spielzeug aus weichem Vinyl, Cartoon-Stil):
- Bleib der Zeichnung treu: dieselben Farben, Formen, Proportionen und auffälligen Merkmale (Ohren, Flossen, Muster, Accessoires). Mach sie nicht realistisch, nicht gruselig.
- Genau eine Figur, ganzer Körper von Kopf bis Fuß sichtbar, nichts abgeschnitten, Blick schräg nach vorne zur Kamera.
- Neutrale Haltung: aufrecht stehend, Arme (falls vorhanden) leicht vom Körper abgespreizt, Beine leicht auseinander.
- Reiner weißer Hintergrund, weiches gleichmäßiges Licht, keine Schatten am Boden, kein Text, keine Beschriftungen, kein Rahmen.
${wunsch ? `\nZusätzlicher Wunsch: ${wunsch}\n` : ''}`;
}

// Erzeugt ein Bild und speichert es als PNG unter ziel. Gibt { datei } zurück.
export async function erzeugen({ vorlagen, prompt, ziel, signal }) {
  if (!hatSchluessel()) throw new Error('Kein GEMINI_API_KEY in .env – nötig für Nano Banana (siehe README).');
  const input = [];
  for (const pfad of vorlagen) {
    const mime = MIME[path.extname(pfad).toLowerCase()];
    if (!mime) continue;
    input.push({ type: 'image', mime_type: mime, data: (await fs.readFile(pfad)).toString('base64') });
  }
  input.push({ type: 'text', text: prompt });

  const res = await fetch(ENDPUNKT, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env.GEMINI_API_KEY.trim(),
      'Api-Revision': process.env.GEMINI_API_REVISION || '2026-05-20',
    },
    body: JSON.stringify({
      model: bildModell(),
      input,
      response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: '1:1', image_size: '2K' },
    }),
  });
  const text = await res.text();
  let daten;
  try { daten = JSON.parse(text); } catch { daten = null; }
  if (!res.ok) {
    throw new Error(`Nano Banana meldet Fehler ${res.status}: ${daten?.error?.message || text.slice(0, 400)}`);
  }
  const base64 = bildAusAntwort(daten);
  if (!base64) {
    throw new Error(`Nano Banana hat kein Bild geliefert. ${textAusAntwort(daten) || text.slice(0, 400)}`);
  }
  await fs.mkdir(path.dirname(ziel), { recursive: true });
  await fs.writeFile(ziel, Buffer.from(base64, 'base64'));
  return { datei: path.basename(ziel) };
}

// Interactions-API: output_image bzw. steps[].content[] mit type "image".
// Zur Sicherheit auch das ältere generateContent-Format (candidates[].content.parts[].inlineData).
function bildAusAntwort(d) {
  if (!d) return null;
  if (d.output_image?.data) return d.output_image.data;
  for (const step of d.steps || []) {
    for (const block of step.content || []) {
      if (block.type === 'image' && block.data) return block.data;
    }
  }
  for (const k of d.candidates || []) {
    for (const p of k.content?.parts || []) {
      const inline = p.inlineData || p.inline_data;
      if (inline?.data) return inline.data;
    }
  }
  return null;
}

function textAusAntwort(d) {
  const teile = [];
  for (const step of d?.steps || []) for (const b of step.content || []) if (b.type === 'text' && b.text) teile.push(b.text);
  for (const k of d?.candidates || []) for (const p of k.content?.parts || []) if (p.text) teile.push(p.text);
  return teile.join(' ').slice(0, 400);
}
