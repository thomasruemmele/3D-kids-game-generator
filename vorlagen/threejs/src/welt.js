// Level-Einstellungen und Aufbau der Welt. Für ein neues Spiel/Level vor allem LEVEL anpassen
// und in baueWelt() Boden, Deko und Platzierung der Objekte an das Konzept anpassen.
import * as THREE from 'three';
import { toon } from './stil.js';
import { baueHindernis, baueSammelobjekt, baueDeko } from './figuren.js';

export const LEVEL = {
  name: 'Level 1',
  laenge: 400,            // Meter bis zum Ziel
  tempo: 9,               // Grundtempo der Heldin (m/s)
  verfolgerTempo: 9.6,    // etwas schneller als die Heldin -> Druck
  startAbstand: 7,        // Meter zwischen Verfolger und Heldin beim Start
  maxAbstand: 10,
  wegBreite: 7,
  lenkTempo: 7,
  sprungKraft: 9,
  herzen: 3,
  leicht: false,          // true = unendlich Herzen (für die Kleinsten)
  himmel: 0x7fc8f8,
  nebel: 0x7fc8f8,
  boden: 0xe8d9a8,
  weg: 0xd9c48a,
  deko: [0x3fa34d, 0x56b85f, 0x2e8b57],
  symbole: { herz: '❤️', energie: '⭐', gefahr: '😱', gewonnen: '🏆', verloren: '😢', nochmal: '↻', start: '▶' },
};

// Einfacher Zufallsgenerator mit festem Startwert -> jedes Mal dasselbe Level
function zufall(seed = 7) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function baueWelt(szene) {
  const z = zufall();
  szene.background = new THREE.Color(LEVEL.himmel);
  szene.fog = new THREE.Fog(LEVEL.nebel, 25, 70);

  const boden = new THREE.Mesh(new THREE.PlaneGeometry(200, LEVEL.laenge + 200), toon(LEVEL.boden));
  boden.rotation.x = -Math.PI / 2;
  boden.position.z = -LEVEL.laenge / 2;
  boden.receiveShadow = true;
  szene.add(boden);

  const weg = new THREE.Mesh(new THREE.PlaneGeometry(LEVEL.wegBreite, LEVEL.laenge + 60), toon(LEVEL.weg));
  weg.rotation.x = -Math.PI / 2;
  weg.position.set(0, 0.01, -LEVEL.laenge / 2 + 10);
  weg.receiveShadow = true;
  szene.add(weg);

  const ziel = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.35, 8, 24, Math.PI), toon(0xffd34d));
  ziel.position.set(0, 0, -LEVEL.laenge);
  szene.add(ziel);

  const hindernisse = [];
  const sammel = [];
  const deko = [];
  const spuren = [-2.2, 0, 2.2];

  for (let pos = 25; pos < LEVEL.laenge - 10; pos += 6 + z() * 6) {
    const spur = spuren[Math.floor(z() * spuren.length)];
    if (z() < 0.55) {
      const h = baueHindernis();
      h.position.set(spur, 0, -pos);
      szene.add(h);
      hindernisse.push({ obj: h, x: spur, z: -pos, aktiv: true });
    } else {
      const s = baueSammelobjekt();
      const basis = new THREE.Group();
      basis.position.set(spur, 0, -pos);
      basis.add(s);
      szene.add(basis);
      sammel.push({ obj: basis, figur: s, x: spur, z: -pos, aktiv: true });
    }
  }

  for (let pos = 0; pos < LEVEL.laenge + 40; pos += 2.5) {
    for (const seite of [-1, 1]) {
      if (z() < 0.5) continue;
      const d = baueDeko(LEVEL.deko[Math.floor(z() * LEVEL.deko.length)]);
      d.position.set(seite * (LEVEL.wegBreite / 2 + 1 + z() * 8), 0, -pos);
      szene.add(d);
      deko.push(d);
    }
  }

  return { hindernisse, sammel, deko, ziel };
}
