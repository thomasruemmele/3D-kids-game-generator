// Ein "Lauf" ist ein Auftrag im Hintergrund. Es gibt einen pro Schritt:
//   konzept    1. Claude arbeitet das Spielkonzept aus und legt die Figurenliste an
//   bilder     2. Nano Banana erzeugt Figurenbilder aus Zeichnungen und Fotos
//   modelle    3. Meshy macht aus dem gewählten Figurenbild ein 3D-Modell (GLB)
//   neu        4. Claude programmiert das Spiel (mit Konzept und 3D-Modellen)
//   aenderung     Änderungswunsch am fertigen Spiel
// Läufe laufen weiter, auch wenn der Browser geschlossen wird.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as projekte from './projekte.js';
import * as runner from './runner.js';
import * as figuren from './figuren.js';
import * as bilder from './bilder.js';
import * as modelle3d from './modelle3d.js';

const laeufe = new Map(); // id -> lauf
export const ARTEN = { konzept: 'Konzept ausarbeiten', bilder: 'Figurenbilder', modelle: '3D-Modelle', neu: 'Neues Spiel', aenderung: 'Änderung' };
const MIT_CLAUDE = ['konzept', 'neu', 'aenderung'];

export function aktiverLauf(slug) {
  return [...laeufe.values()].find((l) => l.slug === slug && l.status === 'laeuft') || null;
}

export function holen(id) {
  return laeufe.get(id) || null;
}

export async function anleitungLesen(name) {
  return fs.readFile(path.join(projekte.VORLAGEN, `anleitung-${name}.md`), 'utf8');
}

function kontextListe(projekt) {
  return projekt.kontext.length
    ? projekt.kontext.map((k) => `- ../kontext/${k.datei}${k.beschriftung ? ` – zeigt: ${k.beschriftung}` : ''}`).join('\n')
    : '- (keine Dateien hochgeladen)';
}

function kopf(projekt) {
  return `Projekt: ${projekt.name}\n${projekt.beschreibung ? `Beschreibung: ${projekt.beschreibung}\n` : ''}\nKontext-Dateien (Spielkonzept, eingescannte Zeichnungen, Fotos):\n${kontextListe(projekt)}\n`;
}

function konzeptPrompt({ projekt, wunsch }) {
  return `${kopf(projekt)}
Auftrag: Arbeite aus diesem Kontext das Spielkonzept aus und lege die Figurenliste an. Schreibe konzept.md und figuren.json in diesen Ordner, genau wie in deiner Anleitung beschrieben.${wunsch?.trim() ? `\n\nHinweis von Thomas dazu:\n"""${wunsch.trim()}"""` : ''}`;
}

function spielPrompt({ projekt, art, wunsch, hatKonzept, modellListe }) {
  const konzept = hatKonzept
    ? '\nDas ausgearbeitete Spielkonzept steht in KONZEPT.md in diesem Ordner. Es ist die wichtigste Vorgabe, die Dateien in ../kontext/ sind die Originale dazu.\n'
    : '';
  const modelle = modellListe.length
    ? `\nFertige 3D-Modelle der Figuren (aus den Zeichnungen erzeugt) liegen in public/modelle/ und sind in public/modelle/modelle.json beschrieben:\n${modellListe.map((m) => `- ${m.datei}: ${m.name} (${m.rolle})`).join('\n')}\nBenutze sie für diese Figuren mit mitModell() aus src/modelle.js (siehe CLAUDE.md) statt sie aus Grundformen nachzubauen. Figuren ohne Modell baust du wie gewohnt aus Grundformen.\n`
    : '';
  if (art === 'neu') {
    return `${kopf(projekt)}${konzept}${modelle}
Auftrag: Baue daraus ein spielbares Spiel. Lies zuerst ${hatKonzept ? 'KONZEPT.md, dann ' : ''}die Kontext-Dateien (Zeichnungen genau ansehen), dann NOTIZEN.md und CLAUDE.md. Arbeite die Schritte aus CLAUDE.md ab und höre erst auf, wenn "npm run build" und "npm run test" erfolgreich sind. Konzentriere dich auf ein kleines, aber rundes erstes Level statt auf alles auf einmal.`;
  }
  return `${kopf(projekt)}${konzept}${modelle}
Auftrag: Das Spiel existiert schon in diesem Ordner. Lies NOTIZEN.md und den relevanten Code, dann setze diesen Änderungswunsch um:

"""${wunsch}"""

Ändere nur, was dafür nötig ist. Wenn neue 3D-Modelle in public/modelle/ dazugekommen sind, die noch nicht verwendet werden, baue sie mit ein. Höre erst auf, wenn "npm run build" und "npm run test" erfolgreich sind, und ergänze NOTIZEN.md.`;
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

async function vorhanden(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

function budgetFuer(art) {
  if (art === 'konzept') return Number(process.env.BUDGET_KONZEPT_USD || 2);
  if (art === 'neu') return Number(process.env.BUDGET_NEU_USD || 10);
  return Number(process.env.BUDGET_AENDERUNG_USD || 3);
}

// figurIds: welche Figuren (leer = alle, die den Schritt noch brauchen)
export async function starten({ slug, art, modus, wunsch, figurIds }) {
  if (aktiverLauf(slug)) throw new Error('Für dieses Projekt läuft schon ein Auftrag.');
  if (!ARTEN[art]) throw new Error('Unbekannte Art');
  if (art === 'aenderung' && !wunsch?.trim()) throw new Error('Bitte einen Änderungswunsch eingeben.');
  const projekt = await projekte.laden(slug);

  if (MIT_CLAUDE.includes(art)) {
    if (!['api', 'abo'].includes(modus)) throw new Error('Bitte API-Guthaben oder Claude-Abo wählen.');
    if (modus === 'api' && !runner.hatApiSchluessel()) throw new Error('Kein API-Schlüssel: Trage ANTHROPIC_API_KEY in die Datei .env ein (siehe README).');
    if (modus === 'abo' && !(await runner.claudeCliVerfuegbar())) throw new Error('Claude Code ("claude") wurde nicht gefunden. Siehe README.');
  }
  if (art === 'konzept' && !projekt.kontext.length) throw new Error('Bitte zuerst Spielkonzept oder Zeichnungen hochladen.');
  if (art === 'neu') {
    if (!projekte.ENGINES[projekt.engine]?.verfuegbar) throw new Error(`Engine ${projekt.engine} ist noch nicht verfügbar.`);
    if (!projekt.kontext.length && !projekt.konzept) throw new Error('Bitte zuerst Spielkonzept oder Zeichnungen hochladen.');
  }

  let auswahl = [];
  if (art === 'bilder' || art === 'modelle') {
    const ids = [].concat(figurIds || []);
    const gesucht = ids.length ? projekt.figuren.filter((f) => ids.includes(f.id)) : projekt.figuren;
    if (art === 'bilder') {
      if (!bilder.hatSchluessel()) throw new Error('Kein GEMINI_API_KEY in .env – nötig für Nano Banana (siehe README).');
      auswahl = ids.length ? gesucht : gesucht.filter((f) => !f.bilder.length);
      const ohneVorlage = auswahl.filter((f) => !f.vorlagen.length && !f.beschreibung);
      if (ohneVorlage.length) throw new Error(`Für ${ohneVorlage.map((f) => f.name).join(', ')} fehlt eine Vorlage oder Beschreibung.`);
    } else {
      if (!modelle3d.hatSchluessel()) throw new Error('Kein MESHY_API_KEY in .env – nötig für die 3D-Modelle (siehe README).');
      auswahl = (ids.length ? gesucht : gesucht.filter((f) => !f.modell)).filter((f) => f.gewaehlt);
    }
    if (!auswahl.length) {
      throw new Error(art === 'bilder' ? 'Keine Figur braucht ein neues Bild.' : 'Keine Figur mit gewähltem Bild, die noch ein 3D-Modell braucht.');
    }
  }

  const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${randomUUID().slice(0, 6)}`;
  await fs.mkdir(projekte.projektPfad(slug, 'laeufe'), { recursive: true });
  const lauf = {
    id, slug, art, modus: MIT_CLAUDE.includes(art) ? modus : null, wunsch: wunsch || '', status: 'laeuft',
    figuren: auswahl.map((f) => f.id),
    start: new Date().toISOString(), ereignisse: [], abonnenten: new Set(), abbrechen: null,
    datei: createWriteStream(projekte.projektPfad(slug, 'laeufe', `${id}.jsonl`), { flags: 'a' }),
  };
  laeufe.set(id, lauf);
  const ueber = MIT_CLAUDE.includes(art) ? ` über ${modus === 'api' ? 'API-Guthaben' : 'Claude-Abo'}` : '';
  melden(lauf, { art: 'info', text: `${ARTEN[art]} gestartet${ueber}` });

  const aufgabe = art === 'konzept' ? konzeptAusfuehren(lauf, { projekt, modus, wunsch })
    : art === 'bilder' ? bilderAusfuehren(lauf, { projekt, auswahl, wunsch })
      : art === 'modelle' ? modelleAusfuehren(lauf, { projekt, auswahl })
        : spielAusfuehren(lauf, { projekt, art, modus, wunsch });
  aufgabe.catch((err) => {
    if (lauf.status !== 'laeuft') return;
    melden(lauf, { art: 'fehler', text: err.message || String(err) });
    beenden(lauf, 'fehler');
  });
  return oeffentlich(lauf);
}

// Lässt den Agenten arbeiten und gibt sein Ergebnis-Ereignis zurück.
async function agentLaufen(lauf, optionen) {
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

// 1. Konzept
async function konzeptAusfuehren(lauf, { projekt, modus, wunsch }) {
  const ordner = projekte.projektPfad(projekt.slug, 'konzept');
  await fs.mkdir(ordner, { recursive: true });
  const ergebnis = await agentLaufen(lauf, {
    modus,
    prompt: konzeptPrompt({ projekt, wunsch }),
    cwd: ordner,
    zusatzOrdner: [projekte.projektPfad(projekt.slug, 'kontext')],
    anleitung: await anleitungLesen('konzept'),
    budgetUsd: budgetFuer('konzept'),
    werkzeuge: runner.KONZEPT_WERKZEUGE,
  });
  if (lauf.status === 'abgebrochen') return;
  if (!(await vorhanden(path.join(ordner, 'konzept.md')))) throw new Error('Der Agent hat keine konzept.md geschrieben.');
  let figurenOk = true;
  try {
    const p = await figuren.ausKonzeptUebernehmen(projekt.slug);
    melden(lauf, { art: 'info', text: `Figuren übernommen: ${p.figuren.map((f) => f.name).join(', ') || '(keine)'}` });
  } catch (err) {
    figurenOk = false;
    melden(lauf, { art: 'warnung', text: `figuren.json konnte nicht gelesen werden: ${err.message}. Figuren bitte von Hand anlegen.` });
  }
  await projekte.aendern(projekt.slug, (p) => {
    p.konzept = {
      erstellt: new Date().toISOString(), modus, lauf: lauf.id,
      kostenUsd: ergebnis?.kostenUsd ?? null, zusammenfassung: ergebnis?.text?.slice(0, 1500) || '',
    };
  });
  beenden(lauf, ergebnis?.erfolg && figurenOk ? 'fertig' : 'fertig-mit-warnung');
}

// 2. Figurenbilder (alle ausgewählten Figuren gleichzeitig)
async function bilderAusfuehren(lauf, { projekt, auswahl, wunsch }) {
  const abort = new AbortController();
  lauf.abbrechen = () => abort.abort();
  let fehler = 0;
  await Promise.all(auswahl.map(async (figur) => {
    try {
      const vorlagen = await figuren.vorlagenAlsBilder(projekt.slug, figur);
      melden(lauf, { art: 'info', text: `${figur.name}: Nano Banana malt (${vorlagen.length} Vorlage${vorlagen.length === 1 ? '' : 'n'}) …` });
      const datei = await figuren.naechsterBildname(projekt.slug, figur.id);
      await bilder.erzeugen({
        vorlagen,
        prompt: bilder.figurPrompt(figur, wunsch),
        ziel: figuren.figurOrdner(projekt.slug, figur.id, datei),
        signal: abort.signal,
      });
      await projekte.aendern(projekt.slug, (p) => {
        const f = p.figuren.find((x) => x.id === figur.id);
        if (!f) return;
        f.bilder.push({ datei, erstellt: new Date().toISOString(), wunsch: wunsch || '', modell: bilder.bildModell() });
        if (!f.gewaehlt) f.gewaehlt = datei;
      });
      melden(lauf, { art: 'bild', text: `${figur.name}: Bild fertig (${datei})`, figur: figur.id, datei });
    } catch (err) {
      if (abort.signal.aborted) return;
      fehler++;
      melden(lauf, { art: 'warnung', text: `${figur.name}: ${err.message}` });
    }
  }));
  if (lauf.status !== 'laeuft') return;
  beenden(lauf, fehler === 0 ? 'fertig' : fehler === auswahl.length ? 'fehler' : 'fertig-mit-warnung');
}

// 3. 3D-Modelle (alle ausgewählten Figuren gleichzeitig, Meshy rechnet ein paar Minuten pro Modell)
async function modelleAusfuehren(lauf, { projekt, auswahl }) {
  const abort = new AbortController();
  lauf.abbrechen = () => abort.abort();
  let fehler = 0;
  await Promise.all(auswahl.map(async (figur) => {
    try {
      melden(lauf, { art: 'info', text: `${figur.name}: 3D-Modell aus ${figur.gewaehlt} wird erstellt (dauert meist 2–5 Minuten) …` });
      let zuletzt = -1;
      const ergebnis = await modelle3d.erzeugen({
        bildPfad: figuren.figurOrdner(projekt.slug, figur.id, figur.gewaehlt),
        ziel: figuren.figurOrdner(projekt.slug, figur.id, 'modell.glb'),
        posieren: figur.form === 'zweibeiner',
        signal: abort.signal,
        fortschritt: (prozent, status) => {
          const stufe = Math.floor(prozent / 25);
          if (stufe !== zuletzt) { zuletzt = stufe; melden(lauf, { art: 'werkzeug', text: `${figur.name}: ${status} ${prozent} %` }); }
        },
      });
      await projekte.aendern(projekt.slug, (p) => {
        const f = p.figuren.find((x) => x.id === figur.id);
        if (f) f.modell = { ...ergebnis, ausBild: figur.gewaehlt, erstellt: new Date().toISOString() };
      });
      melden(lauf, { art: 'bild', text: `${figur.name}: 3D-Modell fertig${ergebnis.credits != null ? ` (${ergebnis.credits} Credits)` : ''}`, figur: figur.id });
    } catch (err) {
      if (abort.signal.aborted) return;
      fehler++;
      melden(lauf, { art: 'warnung', text: `${figur.name}: ${err.message}` });
    }
  }));
  if (lauf.status !== 'laeuft') return;
  beenden(lauf, fehler === 0 ? 'fertig' : fehler === auswahl.length ? 'fehler' : 'fertig-mit-warnung');
}

// 4. Spiel programmieren oder ändern
async function spielAusfuehren(lauf, { projekt, art, modus, wunsch }) {
  const spielOrdner = await projekte.spielOrdnerVorbereiten(projekt, { zuruecksetzen: art === 'neu' && projekt.versionen.length > 0 });
  const konzeptDatei = projekte.projektPfad(projekt.slug, 'konzept', 'konzept.md');
  const hatKonzept = await vorhanden(konzeptDatei);
  if (hatKonzept) await fs.copyFile(konzeptDatei, path.join(spielOrdner, 'KONZEPT.md'));
  const modellListe = await figuren.insSpielKopieren(projekt, spielOrdner);
  if (hatKonzept || modellListe.length) {
    const teile = [hatKonzept && 'Konzept', modellListe.length && `${modellListe.length} 3D-Modell(e): ${modellListe.map((m) => m.name).join(', ')}`].filter(Boolean);
    melden(lauf, { art: 'info', text: `Übergebe ans Spiel: ${teile.join(' und ')}` });
  }

  const ergebnis = await agentLaufen(lauf, {
    modus,
    prompt: spielPrompt({ projekt, art, wunsch, hatKonzept, modellListe }),
    cwd: spielOrdner,
    zusatzOrdner: [projekte.projektPfad(projekt.slug, 'kontext')],
    anleitung: await anleitungLesen(projekt.engine),
    budgetUsd: budgetFuer(art),
  });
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

  const version = await projekte.versionSichern(projekt, {
    art, modus, wunsch: wunsch || '', lauf: lauf.id,
    kostenUsd: ergebnis?.kostenUsd ?? null,
    agentErfolg: ergebnis?.erfolg ?? false,
    testOk,
    modelle: modellListe.map((m) => m.id),
    zusammenfassung: ergebnis?.text?.slice(0, 1500) || '',
  });
  melden(lauf, { art: 'version', text: `Version v${version.nummer} ist spielbar.`, version: version.nummer });
  beenden(lauf, ergebnis?.erfolg && testOk ? 'fertig' : 'fertig-mit-warnung');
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
