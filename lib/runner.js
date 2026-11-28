// Startet Claude als Programmier-Agenten – auf zwei Wegen:
//   modus "api": Claude Agent SDK mit ANTHROPIC_API_KEY  -> zahlt über API-Guthaben (Claude Console)
//   modus "abo": Claude Code CLI ("claude -p") mit deinem Login -> läuft über dein Claude-Abo
// Beide liefern dieselben Nachrichten (system / assistant / user / result),
// die hier in einfache Protokoll-Ereignisse übersetzt werden.
import { spawn } from 'node:child_process';
import readline from 'node:readline';

// Was der Agent darf, ohne nachzufragen. Alles andere wird im Hintergrund abgelehnt.
export const ERLAUBTE_WERKZEUGE = [
  'Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep', 'TodoWrite',
  'Bash(npm:*)', 'Bash(npx:*)', 'Bash(node:*)',
  'Bash(ls:*)', 'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(mv:*)', 'Bash(cat:*)',
  'Bash(head:*)', 'Bash(tail:*)', 'Bash(wc:*)', 'Bash(file:*)', 'Bash(rm -rf dist)',
];

// Konzept-Schritt: nur lesen und Texte schreiben, keine Programme ausführen.
export const KONZEPT_WERKZEUGE = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'TodoWrite', 'Bash(ls:*)'];

export function modell() {
  return process.env.MODELL || 'claude-opus-5-5';
}

export function hatApiSchluessel() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.startsWith('sk-'));
}

export async function claudeCliVerfuegbar() {
  return new Promise((resolve) => {
    const p = spawn(process.env.CLAUDE_BEFEHL || 'claude', ['--version'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', () => resolve(null));
    p.on('close', (code) => resolve(code === 0 ? out.trim() : null));
  });
}

// Wandelt eine SDK-/CLI-Nachricht in Protokoll-Ereignisse für die Oberfläche um.
export function* ereignisseAus(nachricht) {
  switch (nachricht.type) {
    case 'system':
      if (nachricht.subtype === 'init') {
        yield { art: 'info', text: `Agent gestartet (Modell ${nachricht.model}, Sitzung ${nachricht.session_id?.slice(0, 8)})`, sitzung: nachricht.session_id };
      }
      break;
    case 'assistant':
      for (const block of nachricht.message?.content || []) {
        if (block.type === 'text' && block.text?.trim()) {
          yield { art: 'text', text: block.text.trim() };
        } else if (block.type === 'tool_use') {
          yield { art: 'werkzeug', text: werkzeugKurz(block) };
        }
      }
      break;
    case 'user':
      for (const block of Array.isArray(nachricht.message?.content) ? nachricht.message.content : []) {
        if (block.type === 'tool_result' && block.is_error) {
          const inhalt = typeof block.content === 'string' ? block.content : JSON.stringify(block.content);
          yield { art: 'warnung', text: inhalt.slice(0, 400) };
        }
      }
      break;
    case 'result':
      yield {
        art: 'ergebnis',
        erfolg: nachricht.subtype === 'success' && !nachricht.is_error,
        grund: nachricht.subtype,
        text: (nachricht.result || '').slice(0, 4000),
        kostenUsd: nachricht.total_cost_usd,
        schritte: nachricht.num_turns,
        dauerMs: nachricht.duration_ms,
      };
      break;
    default:
      break;
  }
}

function werkzeugKurz(block) {
  const e = block.input || {};
  const kuerzen = (s, n = 140) => (s && s.length > n ? s.slice(0, n) + '…' : s || '');
  switch (block.name) {
    case 'Bash': return `Befehl: ${kuerzen(e.command)}`;
    case 'Write': return `Schreibe ${e.file_path}`;
    case 'Edit':
    case 'MultiEdit': return `Ändere ${e.file_path}`;
    case 'Read': return `Lese ${e.file_path}`;
    case 'Glob':
    case 'Grep': return `Suche ${kuerzen(e.pattern)}`;
    case 'TodoWrite': return `Plan: ${(e.todos || []).map((t) => `${t.status === 'completed' ? '✓' : '○'} ${t.content}`).join(' · ')}`;
    default: return `${block.name}`;
  }
}

// Startet einen Lauf. Gibt { nachrichten: AsyncIterable, abbrechen() } zurück.
export async function starten({ modus, prompt, cwd, zusatzOrdner, anleitung, budgetUsd, werkzeuge = ERLAUBTE_WERKZEUGE }) {
  if (modus === 'api') return starteApi({ prompt, cwd, zusatzOrdner, anleitung, budgetUsd, werkzeuge });
  if (modus === 'abo') return starteAbo({ prompt, cwd, zusatzOrdner, anleitung, werkzeuge });
  throw new Error(`Unbekannter Modus ${modus}`);
}

async function starteApi({ prompt, cwd, zusatzOrdner, anleitung, budgetUsd, werkzeuge }) {
  if (!hatApiSchluessel()) {
    throw new Error('Kein API-Schlüssel: Trage ANTHROPIC_API_KEY in die Datei .env ein (siehe README).');
  }
  const { query } = await import('@anthropic-ai/claude-agent-sdk');
  const abort = new AbortController();
  const env = { ...process.env };
  delete env.ANTHROPIC_AUTH_TOKEN; // sicherstellen, dass der API-Schlüssel benutzt wird
  const q = query({
    prompt,
    options: {
      cwd,
      additionalDirectories: zusatzOrdner,
      model: modell(),
      permissionMode: 'acceptEdits',
      allowedTools: werkzeuge,
      systemPrompt: { type: 'preset', preset: 'claude_code', append: anleitung },
      settingSources: ['project'],
      maxBudgetUsd: budgetUsd,
      abortController: abort,
      env,
    },
  });
  return { nachrichten: q, abbrechen: () => abort.abort() };
}

async function starteAbo({ prompt, cwd, zusatzOrdner, anleitung, werkzeuge }) {
  const env = { ...process.env };
  // Ohne diese Variablen nimmt Claude Code dein Abo-Login statt des API-Schlüssels.
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  const args = [
    '-p', prompt,
    '--output-format', 'stream-json',
    '--verbose',
    '--model', modell(),
    '--permission-mode', 'acceptEdits',
    '--setting-sources', 'project',
    '--append-system-prompt', anleitung,
    '--allowedTools', werkzeuge.join(','),
  ];
  for (const ordner of zusatzOrdner) args.push('--add-dir', ordner);

  const kind = spawn(process.env.CLAUDE_BEFEHL || 'claude', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  kind.stderr.on('data', (d) => { stderr += d; });
  const startFehler = new Promise((_, reject) => {
    kind.on('error', (err) => reject(err.code === 'ENOENT'
      ? new Error('Claude Code ist nicht installiert oder nicht im PATH ("claude" nicht gefunden). Siehe README.')
      : err));
  });
  startFehler.catch(() => {}); // wird im Lauf über Promise.race ausgewertet

  async function* nachrichten() {
    const zeilen = readline.createInterface({ input: kind.stdout });
    const ende = new Promise((resolve) => kind.on('close', resolve));
    let sawResult = false;
    const iter = zeilen[Symbol.asyncIterator]();
    while (true) {
      const next = await Promise.race([iter.next(), startFehler]);
      if (next.done) break;
      const zeile = next.value.trim();
      if (!zeile.startsWith('{')) continue;
      let msg;
      try { msg = JSON.parse(zeile); } catch { continue; }
      if (msg.type === 'result') sawResult = true;
      yield msg;
    }
    const code = await ende;
    if (!sawResult) {
      yield {
        type: 'result', subtype: 'error_during_execution', is_error: true,
        result: `Claude Code beendet (Code ${code}). ${stderr.slice(-1500)}`.trim(),
      };
    }
  }
  return { nachrichten: nachrichten(), abbrechen: () => kind.kill('SIGTERM') };
}
