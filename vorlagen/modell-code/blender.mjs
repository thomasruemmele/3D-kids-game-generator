// Startet Blender im Hintergrund mit einem Python-Skript (bpy) und gibt seine Ausgabe weiter.
// Aufruf: node blender.mjs modell.py [weitere Argumente fürs Skript]
// Im Skript stehen die weiteren Argumente nach "--":  sys.argv[sys.argv.index("--") + 1:]
import { spawn } from 'node:child_process';

const BLENDER = '__BLENDER__' || process.env.BLENDER_BEFEHL;
const [skript, ...rest] = process.argv.slice(2);
if (!skript) { console.error('Aufruf: node blender.mjs <skript.py> [argumente]'); process.exit(2); }
if (!BLENDER) { console.error('Blender wurde nicht gefunden (BLENDER_BEFEHL in der .env des Generators setzen).'); process.exit(2); }
const kind = spawn(BLENDER, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', skript, '--', ...rest], { stdio: 'inherit' });
const zeit = setTimeout(() => { console.error('Blender läuft länger als 10 Minuten, abgebrochen.'); kind.kill('SIGKILL'); }, 10 * 60_000);
kind.on('error', (e) => { console.error(`Blender ließ sich nicht starten: ${e.message}`); process.exit(2); });
kind.on('close', (code) => { clearTimeout(zeit); process.exit(code ?? 1); });
