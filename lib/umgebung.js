// Lädt .env, bevor irgendein anderes Modul etwas liest. Werte aus .env haben Vorrang vor dem Terminal:
// Sonst würde z. B. ein ANTHROPIC_API_KEY aus ~/.zshrc (anderer Schlüssel, andere Organisation) still gewinnen.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const ueberschrieben = [];

try {
  const werte = parseEnv(readFileSync('.env', 'utf8'));
  for (const [name, wert] of Object.entries(werte)) {
    if (!wert.trim()) continue; // leere Zeile in .env nimmt nichts weg
    if (process.env[name] && process.env[name] !== wert) ueberschrieben.push(name);
    process.env[name] = wert;
  }
} catch { /* keine .env – ok */ }

// Kurzer Hinweis auf einen Schlüssel, wie ihn auch die Claude Console zeigt (nur die letzten 4 Zeichen).
export function schluesselHinweis(name = 'ANTHROPIC_API_KEY') {
  const s = process.env[name]?.trim();
  return s ? `…${s.slice(-4)}` : '(keiner)';
}
