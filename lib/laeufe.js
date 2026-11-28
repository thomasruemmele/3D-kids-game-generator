// Ein "Lauf" = ein Auftrag an den Agenten: neues Spiel bauen oder ein Änderungswunsch.
// Läufe laufen im Hintergrund weiter, auch wenn der Browser geschlossen wird.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as projekte from './projekte.js';
import * as runner from './runner.js';

const laeufe = new Map(); // id -> lauf

export function aktiverLauf(slug) {
  return [...laeufe.values()].find((l) => l.slug === slug && l.status === 'laeuft') || null;
}

export function holen(id) {
  return laeufe.get(id) || null;
}

export async function anleitungLesen(engine) {
  return fs.readFile(path.join(projekte.VORLAGEN, `anleitung-${engine}.md`), 'utf8');
}

function promptBauen({ projekt, art, wunsch }) {
  const kontext = projekt.kontext.length
    ? projekt.kontext.map((k) => `- ../kontext/${k.datei}${k.beschriftung ? ` – zeigt: ${k.beschriftung}` : ''}`).join('\n')
    : '- (keine Dateien hochgeladen)';
  const kopf = `Projekt: ${projekt.name}\n${projekt.beschreibung ? `Beschreibung: ${projekt.beschreibung}\n` : ''}\nKontext-Dateien (Spielkonzept, eingescannte Zeichnungen):\n${kontext}\n`;
  if (art === 'neu') {
    return `${kopf}
Auftrag: Baue aus diesem Kontext ein spielbares Spiel. Lies zuerst ALLE Kontext-Dateien (Zeichnungen genau ansehen), dann NOTIZEN.md und CLAUDE.md. Arbeite die Schritte aus CLAUDE.md ab und höre erst auf, wenn "npm run build" und "npm run test" erfolgreich sind. Konzentriere dich auf ein kleines, aber rundes erstes Level statt auf alles auf einmal.`;
  }
  return `${kopf}
Auftrag: Das Spiel existiert schon in diesem Ordner. Lies NOTIZEN.md und den relevanten Code, dann setze diesen Änderungswunsch um:

"""${wunsch}"""

Ändere nur, was dafür nötig ist. Höre erst auf, wenn "npm run build" und "npm run test" erfolgreich sind, und ergänze NOTIZEN.md.`;
}

function befehl(cmd, args, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32' });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve({ code: -1, out: String(e) }));
    p.on('close', (code) => resolve({ code, out }));
  });
}

export async function starten({ slug, art, modus, wunsch }) {
  if (aktiverLauf(slug)) throw new Error('Für dieses Projekt läuft schon ein Auftrag.');
  if (!['neu', 'aenderung'].includes(art)) throw new Error('Unbekannte Art');
  if (art === 'aenderung' && !wunsch?.trim()) throw new Error('Bitte einen Änderungswunsch eingeben.');
  const projekt = await projekte.laden(slug);
  if (!projekte.ENGINES[projekt.engine]?.verfuegbar) throw new Error(`Engine ${projekt.engine} ist noch nicht verfügbar.`);
  if (art === 'neu' && !projekt.kontext.length) throw new Error('Bitte zuerst Spielkonzept oder Zeichnungen hochladen.');
  if (modus === 'api' && !runner.hatApiSchluessel()) throw new Error('Kein API-Schlüssel: Trage ANTHROPIC_API_KEY in die Datei .env ein (siehe README).');
  if (modus === 'abo' && !(await runner.claudeCliVerfuegbar())) throw new Error('Claude Code ("claude") wurde nicht gefunden. Siehe README.');

  const spielOrdner = await projekte.spielOrdnerVorbereiten(projekt, { zuruecksetzen: art === 'neu' && projekt.versionen.length > 0 });
  const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${randomUUID().slice(0, 6)}`;
  const protokollDatei = projekte.projektPfad(slug, 'laeufe', `${id}.jsonl`);
  const lauf = {
    id, slug, art, modus, wunsch: wunsch || '', status: 'laeuft',
    start: new Date().toISOString(), ereignisse: [], abonnenten: new Set(), abbrechen: null,
    datei: createWriteStream(protokollDatei, { flags: 'a' }),
  };
  laeufe.set(id, lauf);
  melden(lauf, { art: 'info', text: `${art === 'neu' ? 'Neues Spiel' : 'Änderung'} gestartet über ${modus === 'api' ? 'API-Guthaben' : 'Claude-Abo'}` });

  const budget = Number(art === 'neu' ? process.env.BUDGET_NEU_USD || 10 : process.env.BUDGET_AENDERUNG_USD || 3);
  ausfuehren(lauf, { projekt, spielOrdner, art, modus, wunsch, budget }).catch((err) => {
    melden(lauf, { art: 'fehler', text: err.message || String(err) });
    beenden(lauf, 'fehler');
  });
  return oeffentlich(lauf);
}

async function ausfuehren(lauf, { projekt, spielOrdner, art, modus, wunsch, budget }) {
  const anleitung = await anleitungLesen(projekt.engine);
  const { nachrichten, abbrechen } = await runner.starten({
    modus,
    prompt: promptBauen({ projekt, art, wunsch }),
    cwd: spielOrdner,
    zusatzOrdner: [projekte.projektPfad(projekt.slug, 'kontext')],
    anleitung,
    budgetUsd: budget,
  });
  lauf.abbrechen = abbrechen;

  let ergebnis = null;
  for await (const msg of nachrichten) {
    for (const e of runner.ereignisseAus(msg)) {
      if (e.art === 'ergebnis') ergebnis = e;
      melden(lauf, e);
    }
  }
  if (lauf.status === 'abgebrochen') return;

  // Unabhängig vom Agenten prüfen, ob das Spiel wirklich baut.
  melden(lauf, { art: 'info', text: 'Prüfe Build (npm run build) …' });
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  if (!(await vorhanden(path.join(spielOrdner, 'node_modules')))) {
    const inst = await befehl(npm, ['install', '--no-audit', '--no-fund'], spielOrdner);
    if (inst.code !== 0) throw new Error(`npm install fehlgeschlagen:\n${inst.out.slice(-1500)}`);
  }
  const build = await befehl(npm, ['run', 'build'], spielOrdner);
  if (build.code !== 0) throw new Error(`Build fehlgeschlagen:\n${build.out.slice(-1500)}`);
  melden(lauf, { art: 'info', text: 'Teste das Spiel im Browser (npm run test) …' });
  const test = await befehl(npm, ['run', 'test'], spielOrdner);
  const testOk = test.code === 0;
  melden(lauf, testOk
    ? { art: 'info', text: 'Browser-Test bestanden.' }
    : { art: 'warnung', text: `Browser-Test nicht bestanden:\n${test.out.slice(-800)}` });

  const projektAktuell = await projekte.laden(projekt.slug);
  const version = await projekte.versionSichern(projektAktuell, {
    art, modus, wunsch: wunsch || '', lauf: lauf.id,
    kostenUsd: ergebnis?.kostenUsd ?? null,
    agentErfolg: ergebnis?.erfolg ?? false,
    testOk,
    zusammenfassung: ergebnis?.text?.slice(0, 1500) || '',
  });
  melden(lauf, { art: 'version', text: `Version v${version.nummer} ist spielbar.`, version: version.nummer });
  beenden(lauf, ergebnis?.erfolg && testOk ? 'fertig' : 'fertig-mit-warnung');
}

async function vorhanden(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

function melden(lauf, ereignis) {
  const e = { zeit: new Date().toISOString(), ...ereignis };
  lauf.ereignisse.push(e);
  lauf.datei.write(JSON.stringify(e) + '\n');
  for (const senden of lauf.abonnenten) senden(e);
}

function beenden(lauf, status) {
  if (lauf.status !== 'laeuft') return;
  lauf.status = status;
  lauf.ende = new Date().toISOString();
  melden(lauf, { art: 'status', status });
  lauf.datei.end();
}

export function abbrechen(id) {
  const lauf = laeufe.get(id);
  if (!lauf || lauf.status !== 'laeuft') return false;
  lauf.status = 'abgebrochen';
  lauf.abbrechen?.();
  lauf.ende = new Date().toISOString();
  const e = { zeit: lauf.ende, art: 'status', status: 'abgebrochen' };
  lauf.ereignisse.push(e);
  lauf.datei.write(JSON.stringify(e) + '\n');
  for (const senden of lauf.abonnenten) senden(e);
  lauf.datei.end();
  return true;
}

export function abonnieren(id, senden) {
  const lauf = laeufe.get(id);
  if (!lauf) return null;
  for (const e of lauf.ereignisse) senden(e);
  lauf.abonnenten.add(senden);
  return () => lauf.abonnenten.delete(senden);
}

export function oeffentlich(lauf) {
  if (!lauf) return null;
  const { abonnenten, abbrechen: _a, datei, ereignisse, ...rest } = lauf;
  return { ...rest, anzahlEreignisse: ereignisse.length };
}
