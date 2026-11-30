// Jedes Spiel bekommt einen eigenen Ordner als Git-Repo (wie ein normales Projekt auf GitHub).
// Der Generator verweist mit einem Link unter projekte/<slug> darauf.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function befehl(cmd, args, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve({ code: -1, out: String(e) }));
    p.on('close', (code) => resolve({ code, out: out.trim() }));
  });
}

export const git = (args, cwd) => befehl('git', args, cwd);

let gitDa;
export async function gitVerfuegbar() {
  if (gitDa === undefined) gitDa = (await git(['--version'])).code === 0;
  return gitDa;
}

// GitHub-CLI (gh): nur nötig für "Auf GitHub sichern". Prüft auch, ob jemand angemeldet ist.
let ghStand = { zeit: 0 };
export async function githubCli() {
  if (Date.now() - ghStand.zeit < 60_000) return ghStand.wert;
  const r = await befehl('gh', ['auth', 'status']);
  const wert = r.code === -1 ? { installiert: false, angemeldet: false } : { installiert: true, angemeldet: r.code === 0 };
  ghStand = { zeit: Date.now(), wert };
  return wert;
}

export async function fernAdresse(ordner) {
  const r = await git(['remote', 'get-url', 'origin'], ordner);
  return r.code === 0 ? r.out : null;
}

function ausfuellen(text, werte) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => werte[k] ?? '').replace(/\n{3,}/g, '\n\n');
}

// Legt die Grunddateien aus vorlagen/projekt/ an (README, CLAUDE.md, .gitignore) und macht ein Git-Repo daraus.
export async function einrichten(ordner, vorlagen, werte) {
  const quelle = path.join(vorlagen, 'projekt');
  const dateien = { 'README.md': 'README.md', 'CLAUDE.md': 'CLAUDE.md', 'gitignore.txt': '.gitignore' };
  for (const [von, nach] of Object.entries(dateien)) {
    const ziel = path.join(ordner, nach);
    try { await fs.access(ziel); continue; } catch { /* anlegen */ }
    await fs.writeFile(ziel, ausfuellen(await fs.readFile(path.join(quelle, von), 'utf8'), werte));
  }
  if (!(await gitVerfuegbar())) return { git: false };
  try { await fs.access(path.join(ordner, '.git')); return { git: true }; } catch { /* neu */ }
  const init = await git(['init', '-q', '-b', 'main'], ordner);
  if (init.code !== 0) return { git: false, hinweis: init.out };
  await git(['add', '-A'], ordner);
  // Ohne eingerichteten Git-Namen klappt der erste Commit nicht. Dann bleibt das Repo leer, das ist kein Fehler.
  const commit = await git(['commit', '-q', '-m', `Neues Spiel: ${werte.name}`], ordner);
  return { git: true, hinweis: commit.code === 0 ? undefined : 'Git kennt noch keinen Namen. Einmal im Terminal: git config --global user.name "Dein Name" und git config --global user.email "du@example.com"' };
}

// Link projekte/<slug> -> Ordner. Unter Windows als Junction, die braucht keine Administratorrechte.
export async function verlinken(ordner, link) {
  await fs.mkdir(path.dirname(link), { recursive: true });
  await fs.symlink(ordner, link, process.platform === 'win32' ? 'junction' : 'dir');
}

// Neues privates Repo auf GitHub anlegen und den Stand hochladen (über die GitHub-CLI des Nutzers).
export async function aufGithub(ordner, name) {
  const gh = await githubCli();
  if (!gh.installiert) throw new Error('Dafür braucht es die GitHub-CLI (gh): https://cli.github.com, danach im Terminal einmal "gh auth login".');
  if (!gh.angemeldet) throw new Error('Die GitHub-CLI ist nicht angemeldet. Im Terminal einmal "gh auth login" ausführen, dann nochmal versuchen.');
  if (await fernAdresse(ordner)) throw new Error('Dieses Projekt ist schon mit GitHub verbunden.');
  await git(['add', '-A'], ordner);
  const offen = (await git(['status', '--porcelain'], ordner)).out;
  if (offen) await git(['commit', '-q', '-m', 'Stand aus dem 3D Kids Game Generator'], ordner);
  const r = await befehl('gh', ['repo', 'create', name, '--private', '--source', ordner, '--remote', 'origin', '--push'], ordner);
  if (r.code !== 0) throw new Error(`GitHub-Repo anlegen hat nicht geklappt: ${r.out.slice(-500)}`);
  return { adresse: await fernAdresse(ordner) };
}
