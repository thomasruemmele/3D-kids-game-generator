// Automatischer Test: baut nicht selbst, sondern startet das gebaute Spiel (dist/) in einem
// unsichtbaren Browser, drückt Start, steuert kurz, prüft auf Fehler und macht einen Screenshot.
// Aufruf: npm run build && npm run test
// Falls der Browser fehlt: npx playwright install chromium
import fs from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright';

const ORDNER = 'test-ergebnis';
await fs.mkdir(ORDNER, { recursive: true });
await fs.access('dist/index.html').catch(() => {
  console.error('dist/index.html fehlt – zuerst "npm run build" ausführen.');
  process.exit(1);
});

const server = await preview({ preview: { port: 4173, strictPort: false, open: false }, logLevel: 'error' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
}).catch(async (err) => {
  await server.close();
  if (/Executable doesn't exist|playwright install/i.test(err.message)) {
    console.error('Der Test-Browser fehlt noch. Einmal "npx playwright install chromium" in diesem Ordner ausführen, dann den Test wiederholen.');
  } else {
    console.error(`Der Test-Browser ließ sich nicht starten: ${err.message}`);
  }
  process.exit(1);
});
const fehler = [];
let ergebnis = { ok: false };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') fehler.push(`Konsole: ${m.text()}`); });
  page.on('pageerror', (e) => fehler.push(`Seitenfehler: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${ORDNER}/startbildschirm.png` });

  const hatApi = await page.evaluate(() => Boolean(window.__spiel));
  if (!hatApi) fehler.push('window.__spiel fehlt (Test-Schnittstelle in main.js)');
  else await page.evaluate(() => window.__spiel.starten());

  await page.waitForTimeout(800);
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(400); await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Space'); await page.waitForTimeout(600);
  await page.keyboard.press('KeyE'); await page.waitForTimeout(400);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(400); await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${ORDNER}/screenshot.png` });
  // weitere Momente: etwas später im Lauf und im Hochformat (Tablet/Handy)
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${ORDNER}/spaeter.png` });
  await page.setViewportSize({ width: 430, height: 860 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${ORDNER}/hochformat.png` });
  await page.setViewportSize({ width: 1280, height: 720 });

  const stand = hatApi ? await page.evaluate(() => ({ zustand: window.__spiel.zustand, distanz: window.__spiel.distanz })) : null;
  if (stand && !(stand.distanz > 1)) fehler.push(`Spiel bewegt sich nicht (Distanz ${stand.distanz})`);
  ergebnis = { ok: fehler.length === 0, stand, fehler };
} catch (e) {
  fehler.push(String(e));
  ergebnis = { ok: false, fehler };
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

await fs.writeFile(`${ORDNER}/ergebnis.json`, JSON.stringify(ergebnis, null, 2));
if (ergebnis.ok) {
  console.log(`TEST OK – Zustand ${ergebnis.stand?.zustand}, Distanz ${ergebnis.stand?.distanz?.toFixed(1)} m. Screenshots in ${ORDNER}/`);
} else {
  console.error('TEST FEHLGESCHLAGEN:\n- ' + fehler.join('\n- '));
  process.exit(1);
}
