// Abgleich eines Projekts mit GitHub, wenn der Projektordner ein Git-Repo ist.
// Ablauf: eigene Änderungen festhalten (commit), neuen Stand holen (pull --rebase), hochladen (push).
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as projekte from './projekte.js';

function git(args, cwd) {
  return new Promise((resolve) => {
    const p = spawn('git', args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve({ code: -1, out: String(e) }));
    p.on('close', (code) => resolve({ code, out: out.trim() }));
  });
}

async function pruefen(schritt, ergebnis) {
  if (ergebnis.code !== 0) throw new Error(`${schritt} hat nicht geklappt: ${ergebnis.out.slice(-600)}`);
  return ergebnis.out;
}

const sperren = new Set();

export async function abgleichen(slug) {
  const ordner = await fs.realpath(projekte.projektPfad(slug));
  try { await fs.access(path.join(ordner, '.git')); } catch { throw new Error('Dieses Projekt ist kein Git-Repo.'); }
  if (sperren.has(slug)) throw new Error('Der Abgleich läuft schon.');
  sperren.add(slug);
  try {
    await pruefen('git add', await git(['add', '-A'], ordner));
    const offen = (await git(['status', '--porcelain'], ordner)).out;
    let festgehalten = 0;
    if (offen) {
      festgehalten = offen.split('\n').length;
      const stempel = new Date().toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' });
      await pruefen('git commit', await git(['commit', '-q', '-m', `Stand aus dem Spiele-Generator, ${stempel}`], ordner));
    }
    const zweig = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], ordner)).out || 'main';
    const fern = await git(['ls-remote', '--heads', 'origin', zweig], ordner);
    if (fern.code !== 0) throw new Error(`GitHub ist nicht erreichbar oder verlangt eine Anmeldung. Details: ${fern.out.slice(-400)}`);
    let geholt = 0;
    if (fern.out) {
      await pruefen('git fetch', await git(['fetch', '-q', 'origin', zweig], ordner));
      geholt = Number((await git(['rev-list', '--count', 'HEAD..FETCH_HEAD'], ordner)).out || 0);
      if (geholt) {
        const rebase = await git(['rebase', '-q', 'FETCH_HEAD'], ordner);
        if (rebase.code !== 0) {
          await git(['rebase', '--abort'], ordner);
          throw new Error(`Der neue Stand von GitHub passt nicht automatisch zu deinen Änderungen. Deine Änderungen sind gesichert, aber nicht hochgeladen. Details: ${rebase.out.slice(-400)}`);
        }
      }
    }
    await pruefen('git push', await git(['push', '-q', 'origin', zweig], ordner));
    return { festgehalten, geholt };
  } finally {
    sperren.delete(slug);
  }
}
