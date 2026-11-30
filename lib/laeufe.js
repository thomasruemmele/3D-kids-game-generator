// Ein "Lauf" = ein Auftrag an den Agenten: neues Spiel bauen oder ein Änderungswunsch.
// Läufe laufen im Hintergrund weiter, auch wenn der Browser geschlossen wird.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as projekte from './projekte.js';
import * as runner from './runner.js';
import * as figurenModul from './figuren.js';
import * as modellwege from './modellwege.js';

const laeufe = new Map(); // id -> lauf

export function aktiverLauf(slug) {
  return [...laeufe.values()].find((l) => l.slug === slug && l.status === 'laeuft') || null;
}

export function holen(id) {
  return laeufe.get(id) || null;
}

export async function anleitungLesen(name) {
  return fs.readFile(path.join(projekte.VORLAGEN, `anleitung-${name}.md`), 'utf8');
}

const ARTEN = { konzept: 'Konzept ausarbeiten', neu: 'Neues Spiel', aenderung: 'Änderung', modell: '3D-Modell per Code' };

function kontextListe(projekt, praefix) {
  return projekt.kontext.length
    ? projekt.kontext.map((k) => `- ${praefix}${k.datei}${k.beschriftung ? ` – zeigt: ${k.beschriftung}` : ''}`).join('\n')
    : '- (keine Dateien hochgeladen)';
}

function figurenListe(figuren) {
  if (!figuren?.length) return '- (keine Figuren angelegt, nutze die Platzhalter aus der Vorlage)';
  return figuren.map((f) => `- ${f.id}: ${f.name}${f.rolle ? ` (${f.rolle})` : ''} – 3D-Modell: ${f.modell ? `public/${f.modell}` : 'keins, aus Grundformen bauen'}`
    + `${f.bild ? `, Bild: public/${f.bild}` : ''}${f.beschreibung ? `\n  ${f.beschreibung}` : ''}`).join('\n');
}

function promptBauen({ projekt, art, wunsch, konzeptVorhanden, figuren }) {
  const kopf = `Projekt: ${projekt.name}\n${projekt.beschreibung ? `Beschreibung: ${projekt.beschreibung}\n` : ''}`;
  if (art === 'konzept') {
    return `${kopf}
Kontext-Dateien (Spielkonzept, eingescannte Zeichnungen, Fotos):
${kontextListe(projekt, '../kontext/')}
${konzeptVorhanden ? '\nEs gibt schon eine konzept.md in diesem Ordner. Überarbeite sie und behalte, was die Familie darin von Hand geändert hat.\n' : ''}${wunsch ? `\nWünsche der Familie dazu:\n"""${wunsch}"""\n` : ''}
Auftrag: Arbeite das Spielkonzept aus, wie in deiner Anleitung beschrieben, und schreibe konzept.md und figuren.json in diesen Ordner.`;
  }
  const basis = `${kopf}
Ausgearbeitetes Spielkonzept: ${konzeptVorhanden ? '../konzept/konzept.md (das ist die Hauptquelle)' : '(keins, nutze die Kontext-Dateien)'}
Kontext-Dateien (Original-Konzept, Zeichnungen):
${kontextListe(projekt, '../kontext/')}

Spielfiguren (aus dem Figuren-Schritt, Übersicht auch in public/modelle/figuren.json):
${figurenListe(figuren)}
`;
  if (art === 'neu') {
    return `${basis}
Auftrag: Baue daraus ein spielbares Spiel. Lies zuerst das Konzept, sieh dir die Figuren-Bilder an, dann NOTIZEN.md und CLAUDE.md. Verwende die fertigen 3D-Modelle (GLB) der Figuren über ladeModelle() aus src/modelle.js. Arbeite die Schritte aus CLAUDE.md ab und höre erst auf, wenn "npm run build" und "npm run test" erfolgreich sind. Konzentriere dich auf ein kleines, aber rundes erstes Level.`;
  }
  return `${basis}
Auftrag: Das Spiel existiert schon in diesem Ordner. Lies NOTIZEN.md und den relevanten Code, dann setze diesen Änderungswunsch um:

"""${wunsch}"""

Ändere nur, was dafür nötig ist. Neue oder geänderte 3D-Modelle liegen in public/modelle/. Höre erst auf, wenn "npm run build" und "npm run test" erfolgreich sind, und ergänze NOTIZEN.md.`;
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

export async function starten({ slug, art, modus, wunsch, figur, optionen }) {
  if (aktiverLauf(slug)) throw new Error('Für dieses Projekt läuft schon ein Auftrag.');
  if (!ARTEN[art]) throw new Error('Unbekannte Art');
  if (art === 'modell') return modellLaufStarten({ slug, modus, wunsch, figurId: figur, optionen });
  if (art === 'aenderung' && !wunsch?.trim()) throw new Error('Bitte einen Änderungswunsch eingeben.');
  const projekt = await projekte.laden(slug);
  if (art !== 'konzept' && !projekte.ENGINES[projekt.engine]?.verfuegbar) throw new Error(`Engine ${projekt.engine} ist noch nicht verfügbar.`);
  if (art !== 'aenderung' && !projekt.kontext.length) throw new Error('Bitte zuerst Spielkonzept oder Zeichnungen hochladen.');
  if (modus === 'api' && !runner.hatApiSchluessel()) throw new Error('Kein API-Schlüssel: Trage ANTHROPIC_API_KEY in die Datei .env ein (siehe README).');
  if (modus === 'abo' && !(await runner.claudeCliVerfuegbar())) throw new Error('Claude Code ("claude") wurde nicht gefunden. Siehe README.');

  const konzeptOrdner = projekte.projektPfad(slug, 'konzept');
  await fs.mkdir(konzeptOrdner, { recursive: true });
  const arbeitsOrdner = art === 'konzept'
    ? konzeptOrdner
    : await projekte.spielOrdnerVorbereiten(projekt, { zuruecksetzen: art === 'neu' && projekt.versionen.length > 0 });

  const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${randomUUID().slice(0, 6)}`;
  const protokollDatei = projekte.projektPfad(slug, 'laeufe', `${id}.jsonl`);
  await fs.mkdir(projekte.projektPfad(slug, 'laeufe'), { recursive: true }); // fehlt in frisch geklonten Repos
  const lauf = {
    id, slug, art, modus, wunsch: wunsch || '', status: 'laeuft',
    start: new Date().toISOString(), ereignisse: [], abonnenten: new Set(), abbrechen: null,
    datei: createWriteStream(protokollDatei, { flags: 'a' }),
  };
  laeufe.set(id, lauf);
  melden(lauf, { art: 'info', text: `${ARTEN[art]} gestartet über ${modus === 'api' ? 'API-Guthaben' : 'Claude-Abo'}` });

  const budget = Number({
    konzept: process.env.BUDGET_KONZEPT_USD || 3,
    neu: process.env.BUDGET_NEU_USD || 10,
    aenderung: process.env.BUDGET_AENDERUNG_USD || 3,
  }[art]);
  ausfuehren(lauf, { projekt, arbeitsOrdner, konzeptOrdner, art, modus, wunsch, budget }).catch((err) => {
    melden(lauf, { art: 'fehler', text: err.message || String(err) });
    beenden(lauf, 'fehler');
  });
  return oeffentlich(lauf);
}

// ---------------------------------------------------------------- 3D-Modell per Code (Claude)
const CODE_WERKZEUGE = ['Bash(python3:*)', 'Bash(python:*)', 'Bash(.venv/bin/python:*)', 'Bash(.venv/bin/pip:*)'];

async function modellLaufStarten({ slug, modus, wunsch, figurId, optionen: gewaehlt }) {
  if (modus === 'api' && !runner.hatApiSchluessel()) throw new Error('Kein API-Schlüssel: Trage ANTHROPIC_API_KEY in die Datei .env ein (siehe README).');
  if (modus === 'abo' && !(await runner.claudeCliVerfuegbar())) throw new Error('Claude Code ("claude") wurde nicht gefunden. Siehe README.');
  const weg = modellwege.weg('code');
  const optionen = modellwege.optionenMitStandard(weg, gewaehlt);
  const blender = modellwege.blenderBefehl();
  if (optionen.werkzeug === 'blender' && !blender) throw new Error('Blender wurde nicht gefunden. Installiere es oder trage BLENDER_BEFEHL in .env ein.');

  const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${randomUUID().slice(0, 6)}`;
  const ordner = figurenModul.codeOrdner(slug, figurId);
  const frueher = await vorhanden(path.join(ordner, 'NOTIZEN.md'));
  const figur = await figurenModul.codeModellBeginnt(slug, figurId, { optionen, laufId: id });
  await werkzeugeKopieren(ordner, blender);

  const lauf = await laufAnlegen({ id, slug, art: 'modell', modus, wunsch });
  lauf.figur = figurId;
  melden(lauf, { art: 'info', text: `${figur.name}: 3D-Modell per Code (${optionen.werkzeug}) über ${modus === 'api' ? 'API-Guthaben' : 'Claude-Abo'}` });
  const projekt = await projekte.laden(slug);
  (async () => {
    const ergebnis = await agentLaufenLassen(lauf, {
      modus,
      prompt: modellPrompt({ projekt, figur, optionen, wunsch, blender, frueher }),
      cwd: ordner,
      zusatzOrdner: [figurenModul.figurPfad(slug, figurId), projekte.projektPfad(slug, 'kontext')],
      anleitung: await anleitungLesen('modell-code'),
      budgetUsd: Number(process.env.BUDGET_MODELL_USD || 3),
      zusatzWerkzeuge: CODE_WERKZEUGE,
    });
    if (lauf.status === 'abgebrochen') { await figurenModul.codeModellEndet(slug, figurId, { fehler: 'Abgebrochen.' }); return; }
    const ok = await figurenModul.codeModellEndet(slug, figurId, { kostenUsd: ergebnis?.kostenUsd });
    melden(lauf, ok
      ? { art: 'version', text: `Das 3D-Modell von ${figur.name} ist fertig.` }
      : { art: 'fehler', text: 'Claude hat kein modell.glb geschrieben.' });
    beenden(lauf, ok ? (ergebnis?.erfolg ? 'fertig' : 'fertig-mit-warnung') : 'fehler');
  })().catch(async (err) => {
    await figurenModul.codeModellEndet(slug, figurId, { fehler: err.message || String(err) });
    melden(lauf, { art: 'fehler', text: err.message || String(err) });
    beenden(lauf, 'fehler');
  });
  return oeffentlich(lauf);
}

// Hilfsskripte in den Arbeitsordner: Fotos vom Modell (Browser) und Blender im Hintergrund
async function werkzeugeKopieren(ordner, blender) {
  const quelle = path.join(projekte.VORLAGEN, 'modell-code');
  const nm = path.join(projekte.VORLAGEN, 'threejs', 'node_modules');
  for (const datei of ['ansehen.mjs', 'blender.mjs']) {
    let text = await fs.readFile(path.join(quelle, datei), 'utf8');
    text = text.replaceAll("'__NODE_MODULES__'", JSON.stringify(nm)).replaceAll("'__BLENDER__'", JSON.stringify(blender || ''));
    await fs.writeFile(path.join(ordner, datei), text);
  }
}

function modellPrompt({ projekt, figur, optionen, wunsch, blender, frueher }) {
  const bilder = [
    ...(figur.gewaehltesBild ? [`- ../${figur.gewaehltesBild} (gewähltes Figuren-Bild, die wichtigste Vorlage)`] : []),
    ...figur.bilder.filter((b) => b.datei !== figur.gewaehltesBild).slice(-4).map((b) => `- ../${b.datei} (weiteres Figuren-Bild)`),
    ...figur.zeichnungen.map((z) => `- ${projekte.projektPfad(projekt.slug, 'kontext', z)} (Original-Zeichnung)`),
  ];
  const werkzeug = {
    blender: `Blender mit einem Python-Skript (bpy). Starten mit: node blender.mjs modell.py  (Blender: ${blender})`,
    python: 'Python mit numpy und trimesh in einer eigenen venv (python3 -m venv .venv, dann .venv/bin/pip install numpy trimesh scipy).',
    frei: `Wähle selbst: Blender (${blender ? 'vorhanden, starten mit node blender.mjs modell.py' : 'nicht installiert'}), Python mit trimesh (venv) oder ein Node-Skript.`,
  }[optionen.werkzeug];
  return [
    `Projekt: ${projekt.name}`,
    `Figur: ${figur.name}${figur.rolle ? ` (${figur.rolle})` : ''}`,
    `Beschreibung: ${figur.beschreibung || '(keine)'}`,
    figur.stil ? `Stil-Wunsch: ${figur.stil}` : '',
    '',
    'Vorlagen (alle ansehen):',
    bilder.join('\n') || '- (keine Bilder, nur die Beschreibung)',
    '',
    `Werkzeug: ${werkzeug}`,
    wunsch ? `\nWünsche der Familie:\n"""${wunsch}"""` : '',
    frueher ? '\nIn diesem Ordner liegen Skripte aus einem früheren Durchgang. Lies zuerst NOTIZEN.md und baue darauf auf.' : '',
    '',
    'Auftrag: Modelliere diese Figur per Skript als GLB-Datei modell.glb in diesem Ordner, wie in deiner Anleitung beschrieben. '
      + 'Prüfe das Ergebnis mit "node ansehen.mjs modell.glb vorschau.png" und verbessere es, bis es zu den Vorlagen passt.',
  ].filter((z) => z !== '').join('\n');
}

async function laufAnlegen({ id, slug, art, modus, wunsch }) {
  await fs.mkdir(projekte.projektPfad(slug, 'laeufe'), { recursive: true });
  const lauf = {
    id, slug, art, modus, wunsch: wunsch || '', status: 'laeuft',
    start: new Date().toISOString(), ereignisse: [], abonnenten: new Set(), abbrechen: null,
    datei: createWriteStream(projekte.projektPfad(slug, 'laeufe', `${id}.jsonl`), { flags: 'a' }),
  };
  laeufe.set(id, lauf);
  return lauf;
}

async function agentLaufenLassen(lauf, optionen) {
  // Echte Pfade übergeben, falls der Projektordner ein symbolischer Link ist (z. B. auf ein eigenes Repo)
  optionen = {
    ...optionen,
    cwd: await fs.realpath(optionen.cwd),
    zusatzOrdner: await Promise.all((optionen.zusatzOrdner || []).map((o) => fs.realpath(o))),
  };
  const { nachrichten, abbrechen } = await runner.starten(optionen);
  lauf.abbrechen = abbrechen;
  let ergebnis = null;
  for await (const msg of nachrichten) {
    for (const e of runner.ereignisseAus(msg)) {
      if (e.art === 'ergebnis') ergebnis = e;
      melden(lauf, e);
    }
  }
  return ergebnis;
}

async function ausfuehren(lauf, { projekt, arbeitsOrdner, konzeptOrdner, art, modus, wunsch, budget }) {
  const kontextOrdner = projekte.projektPfad(projekt.slug, 'kontext');
  const konzeptVorhanden = await vorhanden(path.join(konzeptOrdner, 'konzept.md'));

  if (art === 'konzept') {
    const ergebnis = await agentLaufenLassen(lauf, {
      modus,
      prompt: promptBauen({ projekt, art, wunsch, konzeptVorhanden }),
      cwd: arbeitsOrdner,
      zusatzOrdner: [kontextOrdner],
      anleitung: await anleitungLesen('konzept'),
      budgetUsd: budget,
    });
    if (lauf.status === 'abgebrochen') return;
    if (!(await vorhanden(path.join(konzeptOrdner, 'konzept.md')))) throw new Error('Der Agent hat keine konzept.md geschrieben.');
    try {
      const figuren = await figurenModul.ausKonzeptUebernehmen(projekt.slug);
      melden(lauf, { art: 'info', text: `${figuren.length} Spielfiguren übernommen: ${figuren.map((f) => f.name).join(', ')}` });
    } catch (err) {
      melden(lauf, { art: 'warnung', text: `figuren.json konnte nicht gelesen werden: ${err.message}` });
    }
    await projekte.aendern(projekt.slug, (p) => {
      p.konzept = { aktualisiert: new Date().toISOString(), kostenUsd: ergebnis?.kostenUsd ?? null, modus };
    });
    melden(lauf, { art: 'version', text: 'Konzept fertig. Prüfe es und mach mit den Spielfiguren weiter.' });
    beenden(lauf, ergebnis?.erfolg ? 'fertig' : 'fertig-mit-warnung');
    return;
  }

  const figuren = await figurenModul.insSpielKopieren(projekt.slug, arbeitsOrdner);
  const mitModell = figuren.filter((f) => f.modell).length;
  melden(lauf, { art: 'info', text: `${figuren.length} Figuren übergeben, davon ${mitModell} mit 3D-Modell.` });

  const ergebnis = await agentLaufenLassen(lauf, {
    modus,
    prompt: promptBauen({ projekt, art, wunsch, konzeptVorhanden, figuren }),
    cwd: arbeitsOrdner,
    zusatzOrdner: [kontextOrdner, konzeptOrdner],
    anleitung: await anleitungLesen(projekt.engine),
    budgetUsd: budget,
  });
  if (lauf.status === 'abgebrochen') return;
  const spielOrdner = arbeitsOrdner;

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

  const version = await projekte.versionSichern(projekt.slug, {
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
