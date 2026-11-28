// Figuren aus einfachen 3D-Formen. HIER die Zeichnungen umsetzen:
// Farben, Proportionen und typische Merkmale (Ohren, Flossen, Streifen …) aus den Kinderzeichnungen übernehmen.
// Jede Funktion gibt eine THREE.Group zurück; userData.animiere(zeit, tempo) bewegt sie pro Bild.
import * as THREE from 'three';
import { teil, umriss } from './stil.js';

export function baueHeld() {
  const g = new THREE.Group();
  const koerper = teil(new THREE.SphereGeometry(0.55, 24, 16), 0x8fbf5a, [0, 0.75, 0]);
  koerper.scale.set(1, 1.15, 1);
  const kopf = teil(new THREE.SphereGeometry(0.4, 24, 16), 0x9fd067, [0, 1.55, -0.1]);
  const auge1 = teil(new THREE.SphereGeometry(0.08, 12, 8), 0x111111, [-0.15, 1.62, -0.45]);
  const auge2 = teil(new THREE.SphereGeometry(0.08, 12, 8), 0x111111, [0.15, 1.62, -0.45]);
  const ohr1 = teil(new THREE.CapsuleGeometry(0.09, 0.5, 4, 8), 0x9fd067, [-0.18, 2.1, -0.05]);
  const ohr2 = teil(new THREE.CapsuleGeometry(0.09, 0.5, 4, 8), 0x9fd067, [0.18, 2.1, -0.05]);
  ohr1.rotation.z = 0.2; ohr2.rotation.z = -0.2;
  const schwanz = teil(new THREE.CapsuleGeometry(0.05, 0.6, 4, 8), 0x7aa84a, [0, 0.6, 0.55]);
  schwanz.rotation.x = 1.1;
  g.add(koerper, kopf, auge1, auge2, ohr1, ohr2, schwanz);
  umriss(g);
  g.userData.animiere = (t, tempo) => {
    koerper.position.y = 0.75 + Math.abs(Math.sin(t * tempo * 1.2)) * 0.08;
    ohr1.rotation.x = ohr2.rotation.x = Math.sin(t * 8) * 0.15;
    schwanz.rotation.y = Math.sin(t * 6) * 0.4;
  };
  return g;
}

export function baueVerfolger() {
  const g = new THREE.Group();
  const koerper = teil(new THREE.CapsuleGeometry(0.7, 1.6, 6, 12), 0x5b6f86, [0, 1, 0]);
  koerper.rotation.x = Math.PI / 2;
  const flosse = teil(new THREE.ConeGeometry(0.35, 0.9, 4), 0x4a5c70, [0, 1.9, 0.1]);
  const maul = teil(new THREE.BoxGeometry(0.9, 0.12, 0.3), 0xffffff, [0, 0.8, -1.3]);
  const auge1 = teil(new THREE.SphereGeometry(0.1, 12, 8), 0x111111, [-0.4, 1.3, -1.1]);
  const auge2 = teil(new THREE.SphereGeometry(0.1, 12, 8), 0x111111, [0.4, 1.3, -1.1]);
  g.add(koerper, flosse, maul, auge1, auge2);
  umriss(g);
  g.userData.animiere = (t) => {
    g.rotation.y = Math.sin(t * 3) * 0.12;
    maul.scale.y = 1 + Math.abs(Math.sin(t * 5)) * 2;
  };
  return g;
}

export function baueSammelobjekt() {
  const g = new THREE.Group();
  const k = teil(new THREE.TorusGeometry(0.25, 0.1, 8, 16, Math.PI * 1.4), 0xff8a65, [0, 0.6, 0]);
  g.add(k);
  umriss(g, 0.03);
  g.userData.animiere = (t) => { g.rotation.y = t * 2; g.position.y = Math.sin(t * 3) * 0.1; };
  return g;
}

export function baueHindernis() {
  const g = new THREE.Group();
  const stamm = teil(new THREE.CylinderGeometry(0.15, 0.25, 1.4, 8), 0xe6b422, [0, 0.7, 0]);
  const ast1 = teil(new THREE.CylinderGeometry(0.08, 0.1, 0.8, 6), 0xe6b422, [0.3, 1.2, 0]);
  ast1.rotation.z = -0.8;
  const ast2 = teil(new THREE.CylinderGeometry(0.08, 0.1, 0.7, 6), 0xe6b422, [-0.28, 1.0, 0]);
  ast2.rotation.z = 0.9;
  g.add(stamm, ast1, ast2);
  umriss(g);
  return g;
}

export function baueWurfobjekt() {
  const g = new THREE.Group();
  const schirm = teil(new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x6ec6ff);
  g.add(schirm);
  for (let i = 0; i < 4; i++) {
    const tentakel = teil(new THREE.CapsuleGeometry(0.03, 0.35, 2, 4), 0x6ec6ff, [Math.cos(i * 1.57) * 0.15, -0.2, Math.sin(i * 1.57) * 0.15]);
    g.add(tentakel);
  }
  umriss(g, 0.03);
  return g;
}

export function baueDeko(farbe = 0x3fa34d) {
  // z. B. Seegras / Bäume am Wegrand
  const g = new THREE.Group();
  const halm = teil(new THREE.ConeGeometry(0.2, 1.8 + Math.random(), 5), farbe, [0, 0.9, 0]);
  g.add(halm);
  umriss(g, 0.03);
  g.userData.animiere = (t) => { halm.rotation.z = Math.sin(t * 1.5 + g.position.z) * 0.15; };
  return g;
}
