// Spielablauf: Heldin läuft vorwärts, lenkt, springt über Hindernisse, sammelt Energie,
// wirft nach hinten auf den Verfolger (betäubt ihn 3 s) und brüllt (kurzer Tempo-Schub).
import * as THREE from 'three';
import { baueHeld, baueVerfolger, baueWurfobjekt } from './figuren.js';
import * as steuerung from './steuerung.js';
import { klang } from './audio.js';
import { LEVEL, baueWelt } from './welt.js';
import { ladeModelle } from './modelle.js';

const leinwand = document.getElementById('leinwand');
const hud = document.getElementById('hud');
const ueberlagerung = document.getElementById('ueberlagerung');

const renderer = new THREE.WebGLRenderer({ canvas: leinwand, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);

szene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
const sonne = new THREE.DirectionalLight(0xffffff, 2.2);
sonne.castShadow = true;
sonne.shadow.mapSize.set(1024, 1024);
Object.assign(sonne.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 });
szene.add(sonne, sonne.target);

const welt = baueWelt(szene);
// 3D-Modelle aus dem Figuren-Schritt (public/modelle/). IDs stehen in public/modelle/figuren.json.
// glTF-Modelle schauen meist nach +z; die Figuren laufen nach -z, daher drehungY = Math.PI.
const modelle = await ladeModelle();
const held = mitAnimation(modelle.neu('heldin', { hoehe: 1.8, drehungY: Math.PI })) ?? baueHeld();
const verfolger = mitAnimation(modelle.neu('verfolger', { hoehe: 2.2, drehungY: Math.PI })) ?? baueVerfolger();
szene.add(held, verfolger);
const knoepfe = steuerung.einrichten(document.getElementById('knoepfe'));

// Einfache Bewegung für geladene Modelle (die haben keine eigene Animation)
function mitAnimation(gruppe) {
  if (!gruppe) return null;
  const m = gruppe.userData.modell;
  const y0 = m.position.y;
  gruppe.userData.animiere = (t, tempo = 6) => {
    m.position.y = y0 + Math.abs(Math.sin(t * tempo * 1.2)) * 0.12;
    m.rotation.z = Math.sin(t * tempo * 0.6) * 0.06;
  };
  return gruppe;
}

let zustand = 'start'; // start | spielt | gewonnen | verloren
let s; // Spielstand
const wuerfe = [];

function neuerStand() {
  s = {
    x: 0, y: 0, z: 0, vy: 0,
    herzen: LEVEL.herzen, energie: 0,
    boostBis: 0, gebremstBis: 0, unverwundbarBis: 0,
    werfenBereitAb: 0, bruellenBereitAb: 0,
    abstand: LEVEL.startAbstand, betaeubtBis: 0,
  };
  for (const h of welt.hindernisse) { h.aktiv = true; h.obj.visible = true; }
  for (const e of welt.sammel) { e.aktiv = true; e.obj.visible = true; }
  for (const w of wuerfe.splice(0)) szene.remove(w.obj);
  steuerung.zuruecksetzen();
}

function anzeigen(symbol, knopf) {
  ueberlagerung.hidden = false;
  ueberlagerung.innerHTML = `<div>${symbol}</div><button aria-label="los">${knopf}</button>`;
  ueberlagerung.querySelector('button').onclick = starten;
}

function starten() {
  neuerStand();
  zustand = 'spielt';
  ueberlagerung.hidden = true;
}

function aktualisieren(dt, t) {
  if (zustand !== 'spielt') return;
  const e = steuerung.eingabe;

  // Lenken und springen
  s.x += ((e.rechts ? 1 : 0) - (e.links ? 1 : 0)) * LEVEL.lenkTempo * dt;
  s.x = THREE.MathUtils.clamp(s.x, -LEVEL.wegBreite / 2 + 0.6, LEVEL.wegBreite / 2 - 0.6);
  if (steuerung.gedrueckt('springen') && s.y <= 0.001) { s.vy = LEVEL.sprungKraft; klang.sprung(); }
  s.vy -= 25 * dt;
  s.y = Math.max(0, s.y + s.vy * dt);
  if (s.y === 0) s.vy = 0;

  const tempo = LEVEL.tempo * (t < s.boostBis ? 1.6 : 1) * (t < s.gebremstBis ? 0.45 : 1);
  s.z -= tempo * dt;

  // Werfen: fliegt nach hinten zum Verfolger
  if (steuerung.gedrueckt('werfen') && t >= s.werfenBereitAb) {
    s.werfenBereitAb = t + 1.5;
    const w = baueWurfobjekt();
    w.position.set(s.x, s.y + 1.2, s.z + 0.5);
    szene.add(w);
    wuerfe.push({ obj: w });
    klang.werfen();
  }
  // Brüllen: kurzer Schub, Verfolger erschrickt
  if (steuerung.gedrueckt('bruellen') && t >= s.bruellenBereitAb) {
    s.bruellenBereitAb = t + 6;
    s.boostBis = t + 1.5;
    s.abstand = Math.min(LEVEL.maxAbstand, s.abstand + 2);
    klang.bruellen();
  }

  // Verfolger
  const verfolgerTempo = t < s.betaeubtBis ? 0 : LEVEL.verfolgerTempo;
  s.abstand = Math.min(LEVEL.maxAbstand, s.abstand + (tempo - verfolgerTempo) * dt);
  const verfolgerZ = s.z + s.abstand;
  if (s.abstand <= 1.2 && t >= s.unverwundbarBis) {
    klang.treffer();
    if (!LEVEL.leicht) s.herzen -= 1;
    s.abstand = LEVEL.startAbstand;
    s.unverwundbarBis = t + 2;
    if (s.herzen <= 0) { zustand = 'verloren'; klang.verloren(); anzeigen(LEVEL.symbole.verloren, LEVEL.symbole.nochmal); }
  }

  for (const w of [...wuerfe]) {
    w.obj.position.z += 22 * dt;
    w.obj.rotation.x += 8 * dt;
    if (w.obj.position.z >= verfolgerZ - 1) {
      s.betaeubtBis = t + 3;
      klang.treffer();
      szene.remove(w.obj);
      wuerfe.splice(wuerfe.indexOf(w), 1);
    }
  }

  // Zusammenstöße
  for (const h of welt.hindernisse) {
    if (h.aktiv && Math.abs(h.z - s.z) < 0.6 && Math.abs(h.x - s.x) < 0.9 && s.y < 1.2) {
      h.aktiv = false;
      s.gebremstBis = t + 1;
      klang.treffer();
    }
  }
  for (const e2 of welt.sammel) {
    if (e2.aktiv && Math.abs(e2.z - s.z) < 0.9 && Math.abs(e2.x - s.x) < 1 && s.y < 1.6) {
      e2.aktiv = false;
      e2.obj.visible = false;
      s.energie += 1;
      s.boostBis = Math.max(s.boostBis, t + 0.8);
      klang.sammeln();
    }
  }

  if (-s.z >= LEVEL.laenge) { zustand = 'gewonnen'; klang.gewonnen(); anzeigen(LEVEL.symbole.gewonnen, LEVEL.symbole.nochmal); }
}

function zeichnen(dt, t) {
  held.position.set(s.x, s.y, s.z);
  held.visible = !(t < s.unverwundbarBis && Math.floor(t * 10) % 2 === 0);
  held.userData.animiere?.(t, zustand === 'spielt' ? LEVEL.tempo : 2);
  verfolger.position.set(s.x * 0.6, 0, s.z + s.abstand);
  verfolger.userData.animiere?.(t);
  verfolger.rotation.z = t < s.betaeubtBis ? Math.sin(t * 20) * 0.3 : 0;
  for (const e of welt.sammel) e.figur.userData.animiere?.(t);
  for (const d of welt.deko) if (Math.abs(d.position.z - s.z) < 60) d.userData.animiere?.(t);

  kamera.position.lerp(new THREE.Vector3(s.x * 0.5, 7.5, s.z + 17), Math.min(1, dt * 5));
  kamera.lookAt(s.x * 0.5, 0.5, s.z - 3);
  sonne.position.set(s.x + 8, 20, s.z + 6);
  sonne.target.position.set(s.x, 0, s.z - 4);

  const anteil = Math.min(1, -s.z / LEVEL.laenge);
  const naehe = 1 - Math.min(1, (s.abstand - 1) / (LEVEL.maxAbstand - 1));
  hud.innerHTML = `<span>${LEVEL.symbole.herz.repeat(Math.max(0, s.herzen))}</span>
    <span>${LEVEL.symbole.energie} ${s.energie}</span>
    <div class="fortschritt"><i style="width:${(anteil * 100).toFixed(1)}%"></i></div>
    <span class="gefahr" style="transform:scale(${(0.7 + naehe * 0.8).toFixed(2)})">${LEVEL.symbole.gefahr}</span>`;
  knoepfe.werfen.disabled = t < s.werfenBereitAb;
  knoepfe.bruellen.disabled = t < s.bruellenBereitAb;

  renderer.render(szene, kamera);
}

function groesse() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  kamera.aspect = w / h;
  kamera.fov = w < h ? 75 : 60; // Hochformat: etwas mehr Überblick
  kamera.updateProjectionMatrix();
}
addEventListener('resize', groesse);
groesse();

neuerStand();
anzeigen(LEVEL.symbole.start, LEVEL.symbole.start);
ueberlagerung.querySelector('div').textContent = '';

const uhr = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(uhr.getDelta(), 0.05);
  const t = uhr.elapsedTime;
  aktualisieren(dt, t);
  zeichnen(dt, t);
});

// Für den automatischen Test (scripts/smoke-test.mjs)
window.__spiel = {
  get zustand() { return zustand; },
  get distanz() { return -s.z; },
  starten,
};
