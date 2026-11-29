// Fotografiert ein GLB-Modell von vier Seiten (vorne, schräg, Seite, hinten) in ein Bild und meldet Größe und Dreiecke.
// Aufruf: node ansehen.mjs modell.glb vorschau.png
// Nutzt three.js und Playwright aus der Spielvorlage des Generators (vorlagen/threejs/node_modules).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const NM = '__NODE_MODULES__';
const [glb = 'modell.glb', aus = 'vorschau.png'] = process.argv.slice(2);
if (!fs.existsSync(glb)) { console.error(`${glb} gibt es nicht.`); process.exit(2); }
const require = createRequire(path.join(NM, 'x.js'));
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  console.error('Playwright fehlt. Im Generator-Ordner einmal "npm run vorlage:test" ausführen.'); process.exit(2);
}

const SEITE = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#dfe6ee}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script></head>
<body><canvas id="c" width="1000" height="1000"></canvas><script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
r.setSize(1000, 1000, false); r.outputColorSpace = THREE.SRGBColorSpace; r.setScissorTest(true);
const szene = new THREE.Scene();
szene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 1.6));
const sonne = new THREE.DirectionalLight(0xffffff, 2.2); sonne.position.set(3, 5, 4); szene.add(sonne);
const gegen = new THREE.DirectionalLight(0xbfd8ff, 0.8); gegen.position.set(-4, 2, -3); szene.add(gegen);
try {
  const gltf = await new GLTFLoader().loadAsync('/modell.glb');
  const m = gltf.scene; szene.add(m);
  const box = new THREE.Box3().setFromObject(m); const g = box.getSize(new THREE.Vector3()); const mitte = box.getCenter(new THREE.Vector3());
  let dreiecke = 0, ecken = 0, netze = 0; const mats = new Set(); let texturen = 0;
  m.traverse((o) => { if (o.isMesh) { netze++; const geo = o.geometry; ecken += geo.attributes.position.count;
    dreiecke += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    for (const mt of [].concat(o.material)) { mats.add(mt); if (mt.map) texturen++; } } });
  const boden = new THREE.Mesh(new THREE.CircleGeometry(Math.max(g.x, g.z) * 0.9, 48), new THREE.MeshLambertMaterial({ color: 0xc9d3dd }));
  boden.rotation.x = -Math.PI / 2; boden.position.y = box.min.y - 0.001; szene.add(boden);
  const radius = g.length() * 0.62 || 1;
  const kam = new THREE.PerspectiveCamera(32, 1, radius / 100, radius * 20);
  const ansichten = [[0, 0.15], [Math.PI / 4, 0.35], [Math.PI / 2, 0.1], [Math.PI, 0.15]];   // vorne (+Z), schräg, Seite (+X), hinten
  ansichten.forEach(([dreh, kipp], i) => {
    const x = (i % 2) * 500, y = (1 - Math.floor(i / 2)) * 500;
    r.setViewport(x, y, 500, 500); r.setScissor(x, y, 500, 500);
    const d = radius / Math.tan((kam.fov / 2) * Math.PI / 180);
    kam.position.set(mitte.x + Math.sin(dreh) * Math.cos(kipp) * d, mitte.y + Math.sin(kipp) * d, mitte.z + Math.cos(dreh) * Math.cos(kipp) * d);
    kam.lookAt(mitte); r.setClearColor(0xdfe6ee); r.render(szene, kam);
  });
  window.__info = { groesse: g.toArray().map((v) => +v.toFixed(3)), unten: +box.min.y.toFixed(3), mitte: mitte.toArray().map((v) => +v.toFixed(3)),
    dreiecke: Math.round(dreiecke), ecken, netze, materialien: mats.size, texturen };
} catch (e) { window.__info = { fehler: String(e) }; }
window.__fertig = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let datei = null; let typ = 'application/octet-stream';
  if (url === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(SEITE); }
  if (url === '/modell.glb') datei = path.resolve(glb);
  else if (url.startsWith('/three/')) { datei = path.join(NM, url); typ = 'text/javascript'; }
  if (!datei || !fs.existsSync(datei) || (url.startsWith('/three/') && !datei.startsWith(NM))) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': typ }); fs.createReadStream(datei).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  .catch((e) => { console.error(`Browser fehlt: ${e.message.split('\n')[0]}\nIm Generator-Ordner: cd vorlagen/threejs && npx playwright install chromium`); process.exit(2); });
const seite = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
seite.on('pageerror', (e) => console.error('Seitenfehler:', e.message));
await seite.goto(`http://127.0.0.1:${server.address().port}/`);
await seite.waitForFunction(() => window.__fertig, null, { timeout: 60_000 });
const info = await seite.evaluate(() => window.__info);
await seite.locator('#c').screenshot({ path: aus });
await browser.close(); server.close();
console.log(JSON.stringify(info));
console.log(`Bild: ${aus} (oben links vorne/+Z, oben rechts schräg, unten links Seite/+X, unten rechts hinten)`);
if (info.fehler) process.exit(1);
