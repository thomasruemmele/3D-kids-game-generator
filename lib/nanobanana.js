// Nano Banana = Googles Gemini-Bildmodell. Erzeugt aus Kinderzeichnungen/Fotos saubere Figuren-Bilder,
// die sich gut als Vorlage für Bild-zu-3D eignen (eine Figur, ganzer Körper, neutraler Hintergrund).
import fs from 'node:fs/promises';
import path from 'node:path';

export function modell() {
  return process.env.GEMINI_BILD_MODELL || 'gemini-3.1-flash-image-preview';
}

export function hatSchluessel() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
export const istBild = (datei) => Boolean(MIME[path.extname(datei).toLowerCase()]);

export function promptFuerFigur(figur, stil, hinweis) {
  return [
    `Create a single character design image for a 3D children's video game (players are about 7 years old).`,
    `Character: ${figur.name}${figur.rolle ? ` (${figur.rolle})` : ''}. ${figur.beschreibung || ''}`.trim(),
    `The attached images are the child's original drawings or photos of this character. Keep its colors, proportions, `
      + `patterns and distinctive features faithful to the drawing, but turn it into a clean, appealing, three-dimensional-looking character.`,
    stil ? `Style: ${stil}` : 'Style: friendly stylized 3D cartoon, soft rounded shapes, flat clean colors, like a toy figure.',
    'Composition: exactly one character, full body, standing or in its natural pose, seen from a 3/4 front view, '
      + 'centered, the whole character visible with some margin, plain light grey background, even soft lighting, '
      + 'no shadows on the ground, no other objects, no text, no letters.',
    hinweis ? `Extra wishes: ${hinweis}` : '',
  ].filter(Boolean).join('\n\n');
}

// Gibt ein Array von { daten: Buffer, mime } zurück.
export async function bildErzeugen({ prompt, referenzDateien, modell: gewaehlt }) {
  if (!hatSchluessel()) throw new Error('Kein GEMINI_API_KEY in .env – Nano Banana ist nicht eingerichtet.');
  const parts = [{ text: prompt }];
  for (const datei of referenzDateien) {
    const mime = MIME[path.extname(datei).toLowerCase()];
    if (!mime) continue;
    parts.push({ inline_data: { mime_type: mime, data: (await fs.readFile(datei)).toString('base64') } });
  }
  const body = {
    contents: [{ parts }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1' } },
  };
  const res = await fetch(`${process.env.GEMINI_API_BASIS || 'https://generativelanguage.googleapis.com/v1beta'}/models/${gewaehlt || modell()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY.trim() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Nano Banana: HTTP ${res.status} ${text.slice(0, 300)}`);
  const daten = JSON.parse(text);
  const bilder = [];
  for (const kandidat of daten.candidates || []) {
    for (const p of kandidat.content?.parts || []) {
      const blob = p.inlineData || p.inline_data;
      if (blob?.data) bilder.push({ daten: Buffer.from(blob.data, 'base64'), mime: blob.mimeType || blob.mime_type || 'image/png' });
    }
  }
  if (!bilder.length) {
    const grund = daten.candidates?.[0]?.finishReason || daten.promptFeedback?.blockReason || 'unbekannt';
    throw new Error(`Nano Banana hat kein Bild geliefert (Grund: ${grund}).`);
  }
  return bilder;
}
