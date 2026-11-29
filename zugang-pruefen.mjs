// Prüft, worüber der API-Modus abrechnet, ohne etwas zu bauen: npm run zugang
// Startet Claude kurz, liest die Startmeldung (Zugang, Organisation) und bricht ab, bevor gearbeitet wird.
import { ueberschrieben, schluesselHinweis } from './lib/umgebung.js';
import { UMLEITUNGEN, hatApiSchluessel, modell, abrechnung } from './lib/runner.js';
import { query } from '@anthropic-ai/claude-agent-sdk';

console.log(`API-Schlüssel: ${hatApiSchluessel() ? schluesselHinweis() : 'fehlt'}`);
if (ueberschrieben.includes('ANTHROPIC_API_KEY')) console.log('Im Terminal war ein ANDERER ANTHROPIC_API_KEY gesetzt (früher hätte der gewonnen).');
const fremd = UMLEITUNGEN.filter((n) => process.env[n]);
console.log(`Weitere Zugangs-Variablen im Terminal: ${fremd.length ? fremd.join(', ') + ' (werden im API-Modus entfernt)' : 'keine'}`);
if (!hatApiSchluessel()) process.exit(1);

const env = { ...process.env };
for (const n of UMLEITUNGEN) delete env[n];
const abort = new AbortController();
const q = query({ prompt: 'Antworte nur mit OK.', options: { model: modell(), maxTurns: 1, settingSources: ['project'], allowedTools: [], abortController: abort, env } });
try {
  for await (const msg of q) {
    if (msg.type === 'system' && msg.subtype === 'init') {
      const a = await abrechnung(q, msg.apiKeySource);
      console.log(a.text);
      console.log(JSON.stringify({ zugang: a.quelle, ...a.konto }, null, 2));
      abort.abort();
      break;
    }
  }
} catch (err) {
  if (!abort.signal.aborted) console.error('Fehler:', err.message);
}
process.exit(0);
