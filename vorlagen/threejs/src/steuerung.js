// Vier Aktionen wie im Spielkonzept: lenken (links/rechts), springen, werfen, brüllen.
// Tastatur: Pfeiltasten oder A/D, Leertaste/W = springen, E = werfen, R = brüllen.
// Touch/Maus: große Knöpfe unten.
export const eingabe = { links: false, rechts: false, springen: false, werfen: false, bruellen: false };
const einmalig = new Set(); // Aktionen, die pro Druck nur einmal auslösen

const TASTEN = {
  ArrowLeft: 'links', KeyA: 'links',
  ArrowRight: 'rechts', KeyD: 'rechts',
  Space: 'springen', ArrowUp: 'springen', KeyW: 'springen',
  KeyE: 'werfen', KeyF: 'werfen',
  KeyR: 'bruellen', KeyQ: 'bruellen',
};

export function einrichten(knoepfeElement) {
  addEventListener('keydown', (e) => {
    const a = TASTEN[e.code];
    if (!a) return;
    e.preventDefault();
    if (!eingabe[a]) einmalig.add(a);
    eingabe[a] = true;
  });
  addEventListener('keyup', (e) => {
    const a = TASTEN[e.code];
    if (a) eingabe[a] = false;
  });

  const knoepfe = [
    ['links', '⬅️'], ['rechts', '➡️'],
    ['springen', '⬆️'], ['werfen', '🎯'], ['bruellen', '📣'],
  ];
  knoepfeElement.innerHTML = '<div class="gruppe" data-seite="l"></div><div class="gruppe" data-seite="r"></div>';
  const elemente = {};
  for (const [aktion, symbol] of knoepfe) {
    const b = document.createElement('button');
    b.textContent = symbol;
    b.dataset.aktion = aktion;
    b.setAttribute('aria-label', aktion);
    const an = (e) => { e.preventDefault(); if (!eingabe[aktion]) einmalig.add(aktion); eingabe[aktion] = true; b.classList.add('an'); };
    const aus = (e) => { e.preventDefault(); eingabe[aktion] = false; b.classList.remove('an'); };
    b.addEventListener('pointerdown', an);
    b.addEventListener('pointerup', aus);
    b.addEventListener('pointerleave', aus);
    b.addEventListener('pointercancel', aus);
    knoepfeElement.querySelector(['links', 'rechts'].includes(aktion) ? '[data-seite=l]' : '[data-seite=r]').append(b);
    elemente[aktion] = b;
  }
  return elemente;
}

// true genau einmal pro Tastendruck
export function gedrueckt(aktion) {
  if (einmalig.has(aktion)) { einmalig.delete(aktion); return true; }
  return false;
}

export function zuruecksetzen() {
  einmalig.clear();
  for (const k of Object.keys(eingabe)) eingabe[k] = false;
}
