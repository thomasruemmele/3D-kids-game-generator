// Einfache Geräusche ohne Audiodateien (WebAudio). Später durch echte Sounds/Stimmen ersetzbar.
let ctx;
function ton(frequenz, dauer = 0.15, typ = 'sine', lautstaerke = 0.2, ende = frequenz) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = typ;
    o.frequency.setValueAtTime(frequenz, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(ende, 1), ctx.currentTime + dauer);
    g.gain.setValueAtTime(lautstaerke, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dauer);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dauer);
  } catch { /* kein Audio – egal */ }
}

export const klang = {
  sprung: () => ton(300, 0.2, 'sine', 0.2, 600),
  sammeln: () => { ton(700, 0.08, 'triangle'); setTimeout(() => ton(1000, 0.1, 'triangle'), 70); },
  treffer: () => ton(180, 0.3, 'sawtooth', 0.15, 60),
  werfen: () => ton(500, 0.15, 'square', 0.08, 250),
  bruellen: () => ton(120, 0.6, 'sawtooth', 0.25, 60),
  gewonnen: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => ton(f, 0.2, 'triangle'), i * 140)),
  verloren: () => [400, 300, 200].forEach((f, i) => setTimeout(() => ton(f, 0.25, 'sine'), i * 180)),
};
