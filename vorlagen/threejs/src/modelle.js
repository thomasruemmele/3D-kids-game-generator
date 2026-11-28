// Lädt die 3D-Modelle der Spielfiguren (GLB aus dem Figuren-Schritt, liegen in public/modelle/).
// Übersicht: public/modelle/figuren.json  ->  [{ id, name, rolle, modell: "modelle/<id>.glb" | null, bild }]
//
// Benutzung in main.js:
//   const modelle = await ladeModelle();               // einmal beim Start
//   const held = modelle.neu('heldin', { hoehe: 1.6 }) ?? baueHeld();   // Fallback: Grundformen
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toon, umriss } from './stil.js';

// PBR-Materialien in den Toon-Look umwandeln, Textur und Farbe bleiben erhalten.
function toonisieren(objekt, mitUmriss) {
  objekt.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    const alt = o.material;
    o.material = toon(alt.color ? alt.color.getHex() : 0xffffff, alt.map ? { map: alt.map } : {});
    if (alt.map) o.material.color.set(0xffffff);
    o.castShadow = true;
  });
  if (mitUmriss) umriss(objekt, 0.02);
  return objekt;
}

// Bringt ein Modell auf eine Zielhöhe, stellt es auf den Boden (y = 0) und zentriert es.
function normalisieren(objekt, hoehe) {
  const box = new THREE.Box3().setFromObject(objekt);
  const groesse = box.getSize(new THREE.Vector3());
  const faktor = hoehe / Math.max(groesse.y, 1e-6);
  objekt.scale.multiplyScalar(faktor);
  box.setFromObject(objekt);
  const mitte = box.getCenter(new THREE.Vector3());
  objekt.position.x -= mitte.x;
  objekt.position.z -= mitte.z;
  objekt.position.y -= box.min.y;
  return objekt;
}

export async function ladeModelle() {
  const vorlagen = new Map();
  let liste = [];
  try {
    const res = await fetch('./modelle/figuren.json');
    if (res.ok) liste = await res.json();
  } catch { /* keine Modelle – Spiel nutzt Grundformen */ }
  const loader = new GLTFLoader();
  await Promise.all(liste.filter((f) => f.modell).map(async (f) => {
    try {
      const gltf = await loader.loadAsync(`./${f.modell}`);
      vorlagen.set(f.id, gltf.scene);
    } catch (e) {
      console.warn(`Modell ${f.id} konnte nicht geladen werden`, e);
    }
  }));
  return {
    liste,
    hat: (id) => vorlagen.has(id),
    // Gibt eine neue, normalisierte Kopie zurück (in einer Gruppe, damit Position/Drehung frei bleiben) oder null.
    neu(id, { hoehe = 1.5, drehungY = 0, umriss: mitUmriss = true } = {}) {
      const vorlage = vorlagen.get(id);
      if (!vorlage) return null;
      const kopie = toonisieren(vorlage.clone(true), mitUmriss);
      normalisieren(kopie, hoehe);
      kopie.rotation.y = drehungY;
      const gruppe = new THREE.Group();
      gruppe.add(kopie);
      gruppe.userData.modell = kopie;
      return gruppe;
    },
  };
}
