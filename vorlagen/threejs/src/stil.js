// Gemeinsamer Look: Toon-Shading mit dicken Umrisslinien, damit alles wie gemalt wirkt.
import * as THREE from 'three';

let stufen;
function verlauf() {
  if (stufen) return stufen;
  // 3 harte Helligkeitsstufen statt weichem Verlauf -> "Filzstift"-Look
  const daten = new Uint8Array([90, 170, 255]);
  stufen = new THREE.DataTexture(daten, daten.length, 1, THREE.RedFormat);
  stufen.minFilter = THREE.NearestFilter;
  stufen.magFilter = THREE.NearestFilter;
  stufen.needsUpdate = true;
  return stufen;
}

export function toon(farbe, extra = {}) {
  return new THREE.MeshToonMaterial({ color: farbe, gradientMap: verlauf(), ...extra });
}

const umrissMaterial = new THREE.MeshBasicMaterial({ color: 0x1b1b1b, side: THREE.BackSide });

// Fügt jedem Mesh in der Gruppe eine schwarze, leicht größere Rückseite hinzu (Umrisslinie).
export function umriss(objekt, dicke = 0.06) {
  const meshes = [];
  objekt.traverse((o) => { if (o.isMesh && !o.userData.istUmriss) meshes.push(o); });
  for (const m of meshes) {
    const huelle = new THREE.Mesh(m.geometry, umrissMaterial);
    huelle.userData.istUmriss = true;
    m.geometry.computeBoundingSphere();
    const r = m.geometry.boundingSphere?.radius || 1;
    huelle.scale.setScalar(1 + dicke / Math.max(r, 0.1));
    m.add(huelle);
  }
  return objekt;
}

// Kleiner Helfer: Mesh aus Geometrie + Farbe, gleich mit Schatten.
export function teil(geometrie, farbe, position = [0, 0, 0]) {
  const m = new THREE.Mesh(geometrie, toon(farbe));
  m.position.set(...position);
  m.castShadow = true;
  return m;
}
