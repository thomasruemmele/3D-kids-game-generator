// Fertige 3D-Modelle (GLB) aus dem Figuren-Schritt des Spiele-Generators verwenden.
// Die Modelle liegen in public/modelle/<id>.glb, die Übersicht steht in public/modelle/modelle.json.
//
//   import { mitModell } from './modelle.js';
//   const held = mitModell('hasenmaus', baueHeld(), { hoehe: 1.6 });
//
// mitModell() gibt sofort eine THREE.Group zurück. Darin steckt zuerst die Ersatzfigur aus Grundformen.
// Sobald das Modell geladen ist, ersetzt es die Ersatzfigur. Fehlt die Datei, bleibt die Ersatzfigur, ohne Fehler.
// userData.animiere(zeit, tempo) funktioniert in beiden Fällen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toon } from './stil.js';

const umrissMaterial = new THREE.MeshBasicMaterial({ color: 0x1b1b1b, side: THREE.BackSide });

const loader = new GLTFLoader();
const cache = new Map(); // id -> Promise<gltf>

function laden(id) {
  if (!cache.has(id)) {
    cache.set(id, new Promise((resolve, reject) => {
      loader.load(`${import.meta.env.BASE_URL}modelle/${id}.glb`, resolve, undefined, reject);
    }));
  }
  return cache.get(id);
}

// Optionen:
//   hoehe     Zielhöhe in Metern (das Modell wird darauf skaliert, Füße auf y = 0)
//   drehung   Drehung um die Hochachse. Die Modelle schauen meist nach +Z, die Spielfiguren der Vorlage nach -Z,
//             daher ist Math.PI voreingestellt. Prüfe es auf dem Test-Screenshot.
//   toonLook  true = Toon-Material mit der Original-Textur, passend zum Filzstift-Look. false = Original-Material.
//   umrisse   schwarze Umrisslinie wie bei den anderen Figuren
//   wackeln   einfache Lauf-Animation (hüpfen, schaukeln), falls das Modell keine eigene Animation hat
export function mitModell(id, ersatz = new THREE.Group(), { hoehe = 1.6, drehung = Math.PI, toonLook = true, umrisse = true, wackeln = 1 } = {}) {
  const huelle = new THREE.Group();
  const koerper = new THREE.Group(); // wird animiert, huelle bewegt das Spiel
  huelle.add(koerper);
  koerper.add(ersatz);
  huelle.userData.geladen = false;
  let mixer = null;
  let letzteZeit = null;

  huelle.userData.animiere = (t, tempo = 1) => {
    if (!huelle.userData.geladen) { ersatz.userData.animiere?.(t, tempo); return; }
    const dt = letzteZeit == null ? 0 : Math.min(t - letzteZeit, 0.1);
    letzteZeit = t;
    if (mixer) { mixer.update(dt * Math.max(tempo, 0.3)); return; }
    if (!wackeln) return;
    const schritt = t * (4 + tempo * 2);
    koerper.position.y = Math.abs(Math.sin(schritt)) * 0.08 * hoehe * wackeln;
    koerper.rotation.z = Math.sin(schritt) * 0.06 * wackeln;
    koerper.rotation.x = -0.04 * Math.min(tempo, 2) * wackeln;
  };

  laden(id).then((gltf) => {
    const modell = gltf.scene.clone(true);
    modell.rotation.y = drehung;
    // auf Zielhöhe skalieren, Füße auf den Boden, mittig
    const box = new THREE.Box3().setFromObject(modell);
    const groesse = box.getSize(new THREE.Vector3());
    const faktor = hoehe / Math.max(groesse.y, 0.001);
    modell.scale.setScalar(faktor);
    box.setFromObject(modell);
    const mitte = box.getCenter(new THREE.Vector3());
    modell.position.x -= mitte.x;
    modell.position.z -= mitte.z;
    modell.position.y -= box.min.y;

    modell.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
      if (toonLook) {
        const alt = o.material;
        o.material = toon(alt.map ? 0xffffff : (alt.color?.getHex?.() ?? 0xffffff), { map: alt.map || null });
      }
    });
    if (umrisse) umrissUmMitte(modell, 0.025 * hoehe / faktor);

    if (gltf.animations?.length) {
      mixer = new THREE.AnimationMixer(modell);
      const lauf = gltf.animations.find((a) => /run|walk|lauf/i.test(a.name)) || gltf.animations[0];
      mixer.clipAction(lauf).play();
    }
    koerper.remove(ersatz);
    koerper.add(modell);
    huelle.userData.geladen = true;
    huelle.userData.modell = modell;
  }).catch(() => {
    console.warn(`3D-Modell "${id}" nicht gefunden, nutze Ersatzfigur.`);
  });

  return huelle;
}

// Umrisslinie wie in stil.js, aber um die Mitte des Meshes skaliert (GLB-Modelle haben ihren Ursprung oft an den Füßen).
// dicke ist in Modell-Einheiten. Bei animierten (geriggten) Meshes wird keine Umrisslinie angelegt.
function umrissUmMitte(objekt, dicke) {
  const meshes = [];
  objekt.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.istUmriss) meshes.push(o); });
  for (const m of meshes) {
    m.geometry.computeBoundingSphere();
    const kugel = m.geometry.boundingSphere;
    const faktor = 1 + dicke / Math.max(kugel.radius, 0.001);
    const huelle = new THREE.Mesh(m.geometry, umrissMaterial);
    huelle.userData.istUmriss = true;
    huelle.scale.setScalar(faktor);
    huelle.position.copy(kugel.center).multiplyScalar(1 - faktor);
    m.add(huelle);
  }
}
