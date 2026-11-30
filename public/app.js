// Oberfläche des 3D Kids Game Generators: Projekte links, rechts die Bauanleitung in fünf Schritten.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

let status = null;
let projekt = null;
let schritt = null; // material | konzept | figuren | modelle | spiel
let gewaehlteFigur = null;
let quelle = null; // EventSource des laufenden Auftrags
let laufInfo = null; // { id, art, start }
let laufUhr = null;
let konzeptGeaendert = false;
let abfrage = null; // Timer, solange Tripo-Modelle entstehen
const beschaeftigt = new Set(); // Figuren, für die gerade Bilder entstehen

const SCHRITTE = [
  { id: 'material', name: 'Material', ikon: 'ordner' },
  { id: 'konzept', name: 'Konzept', ikon: 'buch' },
  { id: 'figuren', name: 'Figuren', ikon: 'figur' },
  { id: 'modelle', name: '3D-Modelle', ikon: 'wuerfel' },
  { id: 'spiel', name: 'Spiel', ikon: 'spiel' },
];
const ARTEN = { konzept: 'Claude arbeitet das Konzept aus', neu: 'Claude baut das Spiel', aenderung: 'Claude setzt deine Änderung um', modell: 'Claude modelliert per Code' };

// ---------- Hilfen ----------

const IKONEN = {
  plus: 'M12 5v14M5 12h14',
  upload: 'M12 15V3M7 8l5-5 5 5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  sparkle: 'M12 3l1.9 4.6 4.6 1.9-4.6 1.9L12 16l-1.9-4.6-4.6-1.9 4.6-1.9zM19 15l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z',
  wuerfel: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  play: 'M7 4.5l12 7.5-12 7.5z',
  muell: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6',
  check: 'M5 12.5l4.5 4.5L19 7',
  neu: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  x: 'M6 6l12 12M18 6L6 18',
  warnung: 'M12 9v4M12 17h.01M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  pfeil: 'M5 12h14M13 6l6 6-6 6',
  datei: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6',
  buch: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  figur: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2M9 9.5h.01M15 9.5h.01',
  ordner: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  spiel: 'M6 11h4M8 9v4M15 12h.01M18 10h.01M17.3 5H6.7a4 4 0 0 0-4 3.6L2 15a3 3 0 0 0 5.1 2.4L9 15.5h6l1.9 1.9A3 3 0 0 0 22 15l-.7-6.4A4 4 0 0 0 17.3 5z',
  stift: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
};
const ikon = (name, klasse = '') => `<svg class="ikon ${klasse}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IKONEN[name]}"/></svg>`;
function ikonenEinsetzen(wurzel = document) {
  for (const el of $$('[data-ikon]', wurzel)) {
    if (el.querySelector(':scope > svg.ikon')) continue;
    el.insertAdjacentHTML('afterbegin', ikon(el.dataset.ikon));
  }
}

async function api(pfad, optionen = {}) {
  const res = await fetch(pfad, {
    ...optionen,
    headers: optionen.body && !(optionen.body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
  });
  const daten = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(daten.fehler || res.statusText);
  return daten;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const zeit = (iso) => new Date(iso).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' });
const dollar = (n) => `${n.toFixed(2).replace('.', ',')} $`;
const istBild = (k) => /^image\//.test(k.typ) || /\.(png|jpe?g|webp)$/i.test(k.datei);
const kontextUrl = (datei) => `/api/projekte/${projekt.slug}/kontext/${encodeURIComponent(datei)}`;
const figurUrl = (id, datei) => `/api/projekte/${projekt.slug}/figuren/${id}/datei/${encodeURIComponent(datei)}`;
const figuren = () => projekt?.figuren || [];

// Kurze Meldungen unten rechts statt alert()
function melde(text, art = 'fehler') {
  const el = document.createElement('div');
  el.className = `meldung meldung-${art}`;
  el.setAttribute('role', art === 'fehler' ? 'alert' : 'status');
  el.innerHTML = `${ikon(art === 'fehler' ? 'warnung' : 'check')}<span>${esc(text?.message || text)}</span><button type="button" aria-label="Schließen">${ikon('x')}</button>`;
  el.querySelector('button').onclick = () => el.remove();
  $('#meldungen').append(el);
  setTimeout(() => el.remove(), art === 'fehler' ? 12000 : 5000);
}
const fehler = (e) => melde(e, 'fehler');

// Bezahlweg für Claude: eine gemeinsame Wahl, gemerkt im Browser
let modus = (() => { try { return localStorage.getItem('modus'); } catch { return null; } })();
function modusGruppen() {
  const api = status?.apiSchluessel;
  const abo = status?.claudeCli;
  if (modus === 'api' && !api) modus = null;
  if (modus === 'abo' && !abo) modus = null;
  modus ||= api ? 'api' : abo ? 'abo' : null;
  for (const [i, el] of $$('[data-modus-gruppe]').entries()) {
    el.innerHTML = `<span class="modus-titel">Bezahlen über</span><div class="segment" role="radiogroup" aria-label="Claude bezahlen über">
      <label title="${api ? 'zieht API-Guthaben ab' : 'kein ANTHROPIC_API_KEY in .env'}"><input type="radio" name="modus-${i}" value="api" ${modus === 'api' ? 'checked' : ''} ${api ? '' : 'disabled'}><span>API-Guthaben</span></label>
      <label title="${abo ? 'nutzt dein Abo-Limit' : 'Claude Code nicht gefunden'}"><input type="radio" name="modus-${i}" value="abo" ${modus === 'abo' ? 'checked' : ''} ${abo ? '' : 'disabled'}><span>Claude-Abo</span></label>
    </div>`;
  }
}
document.addEventListener('change', (ev) => {
  if (!ev.target.matches('[data-modus-gruppe] input')) return;
  modus = ev.target.value;
  try { localStorage.setItem('modus', modus); } catch { /* egal */ }
  modusGruppen();
});

// ---------- Wege für Bilder und 3D-Modelle (Auswahl bleibt im Browser gespeichert) ----------

function merken(name, wert) { try { localStorage.setItem(name, JSON.stringify(wert)); } catch { /* egal */ } }
function erinnern(name, ersatz) { try { const w = JSON.parse(localStorage.getItem(name)); return w ?? ersatz; } catch { return ersatz; } }
const wahl = {
  bildWeg: erinnern('bildWeg', 'nanobanana'),
  bildModell: erinnern('bildModell', {}),       // pro Weg
  modellWeg: erinnern('modellWeg', 'tripo'),
  modellOptionen: erinnern('modellOptionen', {}), // pro Weg: { option: wert }
};
const bildWege = () => status?.bildwege || [];
const modellWege = () => status?.modellwege || [];
const aktuellerBildWeg = () => bildWege().find((w) => w.id === wahl.bildWeg) || bildWege()[0];
const aktuellerModellWeg = () => modellWege().find((w) => w.id === wahl.modellWeg) || modellWege()[0];
const wegName = (id) => modellWege().find((w) => w.id === id)?.kurz || (id ? id : 'Tripo');
function modellOptionenFuer(w) {
  const gespeichert = wahl.modellOptionen[w.id] || {};
  return Object.fromEntries(w.optionen.map((o) => [o.id, o.werte.some((x) => x.id === gespeichert[o.id]) ? gespeichert[o.id] : o.standard]));
}

function auswahlFeld({ name, wert, optionen, beschriftung, deaktiviert = false }) {
  return `<label class="wahl"><span>${esc(beschriftung)}</span><select data-wahl="${name}" ${deaktiviert ? 'disabled' : ''}>${optionen.map((o) =>
    `<option value="${esc(o.id)}" ${o.id === wert ? 'selected' : ''} ${o.aus ? 'disabled' : ''}>${esc(o.name)}${o.zusatz ? ` – ${esc(o.zusatz)}` : ''}</option>`).join('')}</select></label>`;
}

function bildWegWahl(arbeitet) {
  const w = aktuellerBildWeg();
  if (!w) return '';
  const modell = w.modelle.length ? (wahl.bildModell[w.id] && w.modelle.some((m) => m.id === wahl.bildModell[w.id]) ? wahl.bildModell[w.id] : w.standardModell) : null;
  return `<div class="weg-wahl">
    ${auswahlFeld({ name: 'bildweg', wert: w.id, beschriftung: 'Bild-Weg', deaktiviert: arbeitet, optionen: bildWege().map((x) => ({ id: x.id, name: x.name, zusatz: x.fehlt ? 'Schlüssel fehlt' : '' })) })}
    ${w.modelle.length ? auswahlFeld({ name: 'bildmodell', wert: modell, beschriftung: 'Modell', deaktiviert: arbeitet, optionen: w.modelle }) : ''}
    <p class="weg-info"><span>${esc(w.beschreibung)}</span> <small class="leise">${esc(w.kosten)}</small>${w.fehlt ? ` <small class="warn">${ikon('warnung')}${esc(w.fehlt)}</small>` : ''}</p>
  </div>`;
}

function modellWegWahl() {
  const w = aktuellerModellWeg();
  if (!w) return '';
  const o = modellOptionenFuer(w);
  return `<div class="weg-wahl weg-wahl-breit">
    ${auswahlFeld({ name: 'modellweg', wert: w.id, beschriftung: '3D-Weg', optionen: modellWege().map((x) => ({ id: x.id, name: x.name, zusatz: x.fehlt ? 'Schlüssel fehlt' : '' })) })}
    ${w.optionen.map((opt) => auswahlFeld({ name: `modelloption:${opt.id}`, wert: o[opt.id], beschriftung: opt.name, optionen: opt.werte })).join('')}
    ${w.art === 'agent' ? '<div class="modus" data-modus-gruppe></div>' : ''}
    <p class="weg-info"><span>${esc(w.beschreibung)}</span> <small class="leise">${esc(w.kosten)}</small>${w.fehlt ? ` <small class="warn">${ikon('warnung')}${esc(w.fehlt)}</small>` : ''}${w.id === 'code' && !w.blender ? ' <small class="leise">Blender nicht gefunden, Claude nimmt Python.</small>' : ''}</p>
  </div>`;
}

document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-wahl]');
  if (!el) return;
  const [art, opt] = el.dataset.wahl.split(':');
  if (art === 'bildweg') { wahl.bildWeg = el.value; merken('bildWeg', wahl.bildWeg); }
  if (art === 'bildmodell') { wahl.bildModell[wahl.bildWeg] = el.value; merken('bildModell', wahl.bildModell); }
  if (art === 'modellweg') { wahl.modellWeg = el.value; merken('modellWeg', wahl.modellWeg); }
  if (art === 'modelloption') {
    const w = aktuellerModellWeg();
    wahl.modellOptionen[w.id] = { ...(wahl.modellOptionen[w.id] || {}), [opt]: el.value };
    merken('modellOptionen', wahl.modellOptionen);
  }
  if (art.startsWith('bild')) zeigeFigurDetail(); else { zeigeModelle(); modusGruppen(); ikonenEinsetzen(); }
});

async function dateiSenden(url, feld, datei) {
  const form = new FormData();
  form.append(feld, datei, datei.name);
  const res = await fetch(url, { method: 'POST', body: form });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.fehler || `HTTP ${res.status}`);
  return json;
}

// ---------- Status und Projektliste ----------

async function statusLaden() {
  status = await api('/api/status');
  const dienste = [
    ['Claude über API', status.apiSchluessel, 'ANTHROPIC_API_KEY fehlt'],
    ['Claude-Abo', status.claudeCli, 'Claude Code nicht gefunden'],
    ['Bild-Wege', status.bildwege.some((w) => !w.fehlt && !w.hochladen), 'nur Hochladen', status.bildwege.filter((w) => !w.fehlt && !w.hochladen).map((w) => w.kurz).join(', ')],
    ['3D-Wege', status.modellwege.some((w) => !w.fehlt && w.art !== 'hochladen'), 'nur Hochladen', status.modellwege.filter((w) => !w.fehlt && w.art !== 'hochladen').map((w) => w.kurz).join(', ')],
  ];
  $('#dienste').innerHTML = `<p class="rail-titel">Verbindungen</p><ul>${dienste.map(([n, ok, fehlt, liste]) =>
    `<li class="${ok ? 'an' : 'aus'}" title="${esc(liste || (ok ? 'bereit' : fehlt))}"><i></i>${esc(n)}${ok ? (liste ? `<small>${esc(liste)}</small>` : '') : `<small>${esc(fehlt)}</small>`}</li>`).join('')}</ul>`;
  $('#engine').innerHTML = Object.entries(status.engines)
    .map(([id, e]) => `<option value="${id}" ${e.verfuegbar ? '' : 'disabled'}>${esc(e.name)}${e.verfuegbar ? '' : ` (${esc(e.hinweis)})`}</option>`)
    .join('');
  modusGruppen();
}

async function listeLaden() {
  const liste = await api('/api/projekte');
  $('#projektliste').innerHTML = liste
    .map((p) => `<li><a href="#${p.slug}" ${projekt?.slug === p.slug ? 'aria-current="page"' : ''}>${esc(p.name)}</a></li>`)
    .join('') || '<li class="rail-leer">Noch keine Projekte</li>';
}

// ---------- Schritte ----------

function schrittStand(id) {
  const f = figuren();
  switch (id) {
    case 'material': return { fertig: projekt.kontext.length > 0, info: projekt.kontext.length ? `${projekt.kontext.length} Dateien` : 'leer' };
    case 'konzept': return { fertig: Boolean(projekt.konzept), info: projekt.konzept ? 'fertig' : 'offen' };
    case 'figuren': {
      const n = f.filter((x) => x.gewaehltesBild).length;
      return { fertig: f.length > 0 && n === f.length, info: f.length ? `${n} von ${f.length} Bildern` : 'offen' };
    }
    case 'modelle': {
      const n = f.filter((x) => x.modell?.status === 'fertig').length;
      const laeuft = f.some((x) => x.modell?.status === 'laeuft');
      return { fertig: f.length > 0 && n === f.length, info: f.length ? `${n} von ${f.length}${laeuft ? ' · baut' : ''}` : 'offen' };
    }
    case 'spiel': return { fertig: projekt.versionen.length > 0, info: projekt.versionen.length ? `Version ${projekt.versionen.at(-1).nummer}` : 'offen' };
    default: return { fertig: false, info: '' };
  }
}

function ersterOffenerSchritt() {
  return SCHRITTE.find((s) => !schrittStand(s.id).fertig)?.id || 'spiel';
}

function zeigeSchritte() {
  $('#schritte').innerHTML = SCHRITTE.map((s, i) => {
    const { fertig, info } = schrittStand(s.id);
    const aktiv = s.id === schritt;
    return `<li><a href="#${projekt.slug}/${s.id}" role="tab" aria-selected="${aktiv}" aria-controls="schritt-${s.id}"
      class="${fertig ? 'fertig' : ''} ${aktiv ? 'aktiv' : ''}">
      <span class="nr">${fertig ? ikon('check') : i + 1}</span><span class="name">${s.name}<small>${esc(info)}</small></span></a></li>`;
  }).join('');
  for (const s of SCHRITTE) $(`#schritt-${s.id}`).hidden = s.id !== schritt;
}

// „Teile“-Kasten wie in einer Bauanleitung: was in den Schritt hineingeht und was herauskommt
function teile(el, { brauchst, entsteht, kosten, weiter }) {
  $(el).innerHTML = `<div class="teile-box">
      <p class="teile-titel">Dafür brauchst du</p>
      ${brauchst}
      <p class="teile-titel">Es entsteht</p>
      <p>${entsteht}</p>
      ${kosten ? `<p class="teile-titel">Kosten</p><p>${kosten}</p>` : ''}
    </div>
    ${weiter ? `<a class="knopf knopf-weiter" href="#${projekt.slug}/${weiter.id}">${weiter.text}${ikon('pfeil')}</a>` : ''}`;
}

function bilderReihe(urls, leer) {
  if (!urls.length) return `<p class="leise">${leer}</p>`;
  const zeigen = urls.slice(0, 6);
  return `<div class="teile-bilder">${zeigen.map((u) => `<img src="${u}" alt="" loading="lazy">`).join('')}${urls.length > 6 ? `<span>+${urls.length - 6}</span>` : ''}</div>`;
}

// ---------- 1 Material ----------

function zeigeMaterial() {
  $('#kontextliste').innerHTML = projekt.kontext.map((k) => {
    const url = kontextUrl(k.datei);
    const vorschau = istBild(k) ? `<img src="${url}" alt="" loading="lazy">` : `<span class="datei-ikon">${ikon('datei')}<b>${esc((k.datei.split('.').pop() || '').toUpperCase())}</b></span>`;
    return `<li>
      <a href="${url}" target="_blank" class="material-bild">${vorschau}</a>
      <div class="material-text"><a href="${url}" target="_blank">${esc(k.datei)}</a>${k.beschriftung ? `<small>${esc(k.beschriftung)}</small>` : ''}</div>
      <button class="knopf-icon klein" type="button" data-datei="${esc(k.datei)}" aria-label="${esc(k.datei)} entfernen">${ikon('muell')}</button>
    </li>`;
  }).join('');
  const bilder = projekt.kontext.filter(istBild).map((k) => kontextUrl(k.datei));
  teile('#teile-material', {
    brauchst: '<p>Ein Spielkonzept, auch handschriftlich oder als Foto. Zeichnungen oder Fotos von jeder Figur, die im Spiel vorkommen soll.</p>',
    entsteht: projekt.kontext.length ? `${projekt.kontext.length} ${projekt.kontext.length === 1 ? 'Datei' : 'Dateien'}, davon ${bilder.length} ${bilder.length === 1 ? 'Bild' : 'Bilder'}` : 'Noch nichts hochgeladen',
    weiter: projekt.kontext.length ? { id: 'konzept', text: 'Weiter zum Konzept' } : null,
  });
}

// ---------- 2 Konzept ----------

async function zeigeKonzept({ neuLaden = false } = {}) {
  const k = projekt.konzept;
  $('#konzept-starten').lastChild.textContent = k ? 'Konzept überarbeiten lassen' : 'Konzept ausarbeiten';
  $('#konzept-box').hidden = !k;
  teile('#teile-konzept', {
    brauchst: bilderReihe(projekt.kontext.filter(istBild).map((x) => kontextUrl(x.datei)), projekt.kontext.length ? 'Dein Material (ohne Bilder)' : 'Zuerst Material hochladen'),
    entsteht: figuren().length ? `Konzept und ${figuren().length} Spielfiguren: ${figuren().map((f) => esc(f.name)).join(', ')}` : 'Ausgearbeitetes Konzept und die Liste der Spielfiguren',
    kosten: `über API höchstens ${status?.budget.konzept ?? 3} $, meist deutlich weniger. Über das Abo im Limit enthalten.`,
    weiter: k ? { id: 'figuren', text: 'Weiter zu den Figuren' } : null,
  });
  if (!k) return;
  $('#konzept-info').textContent = k.modus === 'uebernommen' ? `Übernommen am ${zeit(k.aktualisiert)}${k.herkunft ? ` aus ${k.herkunft}` : ''}` : `Ausgearbeitet am ${zeit(k.aktualisiert)} über ${k.modus === 'abo' ? 'das Abo' : 'API-Guthaben'}`
    + `${k.kostenUsd != null ? `, ${k.modus === 'abo' ? 'Richtwert ' : ''}${dollar(k.kostenUsd)}` : ''}`;
  if (konzeptGeaendert && !neuLaden) return;
  const { text } = await api(`/api/projekte/${projekt.slug}/konzept`);
  $('#konzept-text').value = text;
  konzeptGeaendert = false;
  $('#konzept-gespeichert').textContent = '';
}

// ---------- 3 Figuren ----------

function figurStatus(f) {
  if (beschaeftigt.has(f.id)) return ['arbeitet', 'Bilder entstehen'];
  if (f.gewaehltesBild) return ['fertig', `${f.bilder.length} ${f.bilder.length === 1 ? 'Bild' : 'Bilder'}`];
  if (f.bilder.length) return ['offen', 'Bild auswählen'];
  if (!f.zeichnungen.length) return ['offen', 'Zeichnung zuordnen'];
  return ['offen', 'Bilder erzeugen'];
}

function zeigeFiguren() {
  const f = figuren();
  if (!f.some((x) => x.id === gewaehlteFigur)) gewaehlteFigur = f[0]?.id || null;
  $('#figurenliste').innerHTML = f.map((x) => {
    const [art, text] = figurStatus(x);
    const bild = x.gewaehltesBild ? figurUrl(x.id, x.gewaehltesBild) : x.zeichnungen[0] && istBild({ datei: x.zeichnungen[0] }) ? kontextUrl(x.zeichnungen[0]) : null;
    return `<li role="option" aria-selected="${x.id === gewaehlteFigur}" data-figur="${x.id}" tabindex="0">
      <span class="mini">${bild ? `<img src="${bild}" alt="">` : ikon('figur')}</span>
      <span class="figur-name"><b>${esc(x.name)}</b><small>${esc(x.rolle || '')}</small></span>
      <span class="punkt punkt-${art}" title="${esc(text)}"></span>
    </li>`;
  }).join('') || `<li class="liste-leer">${projekt.konzept ? 'Im Konzept stehen keine Figuren. Leg unten eine an.' : 'Die Figuren kommen aus dem Konzept. Du kannst sie auch selbst anlegen.'}</li>`;
  zeigeFigurDetail();
}

function zeigeFigurDetail() {
  const f = figuren().find((x) => x.id === gewaehlteFigur);
  const box = $('#figur-detail');
  if (!f) { box.innerHTML = ''; return; }
  const arbeitet = beschaeftigt.has(f.id);
  const weg = aktuellerBildWeg();
  const ohneSchluessel = Boolean(weg?.fehlt);
  const bilder = projekt.kontext.filter(istBild);
  const zeichnungen = bilder.length
    ? bilder.map((k) => {
      const an = f.zeichnungen.includes(k.datei);
      return `<label class="zeichnung ${an ? 'an' : ''}" title="${esc(k.beschriftung || k.datei)}">
        <input type="checkbox" data-aktion="zeichnung" value="${esc(k.datei)}" ${an ? 'checked' : ''}>
        <img src="${kontextUrl(k.datei)}" alt="${esc(k.beschriftung || k.datei)}" loading="lazy"><span class="haken">${ikon('check')}</span></label>`;
    }).join('')
    : `<p class="leise">Im Material sind noch keine Bilder. <a href="#${projekt.slug}/material">Zeichnungen hochladen</a></p>`;
  const platzhalter = arbeitet ? Array.from({ length: Number($('#anzahl')?.value || 2) }, () => '<div class="bild-laedt" aria-hidden="true"></div>').join('') : '';
  const ergebnisse = [...f.bilder].reverse().map((b) => {
    const gewaehlt = f.gewaehltesBild === b.datei;
    return `<button type="button" class="bildwahl ${gewaehlt ? 'gewaehlt' : ''}" data-aktion="waehlen" data-datei="${esc(b.datei)}" aria-pressed="${gewaehlt}">
      <img src="${figurUrl(f.id, b.datei)}" alt="Bild ${b.nummer} von ${esc(f.name)}" loading="lazy">
      <span class="bild-marke">${gewaehlt ? `${ikon('check')} Gewählt` : 'Auswählen'}</span>${b.weg ? `<span class="bild-weg">${esc(bildWege().find((w) => w.id === b.weg)?.kurz || b.weg)}</span>` : ''}</button>`;
  }).join('');
  const hinweis = ohneSchluessel ? weg.fehlt : !f.zeichnungen.length && !weg?.hochladen ? 'Erst eine Zeichnung anhaken' : '';
  const kurz = weg?.kurz || '';
  const zeile = weg?.hochladen
    ? `<div class="erzeugen-zeile">
        <button type="button" class="knopf knopf-zweit" data-aktion="auftrag">${ikon('datei')}Auftrag kopieren</button>
        <label class="knopf knopf-haupt datei-knopf">${ikon('upload')}Bild hochladen<input type="file" accept="image/png,image/jpeg,image/webp" data-aktion="bild-hochladen" hidden></label>
        <small class="leise">In der <a href="https://gemini.google.com/app" target="_blank" rel="noopener">Gemini-App</a> oder in <a href="https://chatgpt.com" target="_blank" rel="noopener">ChatGPT</a> den Auftrag einfügen, die angehakten Zeichnungen anhängen, das Ergebnis speichern und hier hochladen.</small>
      </div>`
    : `<div class="erzeugen-zeile">
        <label class="unsichtbar" for="anzahl">Anzahl Bilder</label>
        <select id="anzahl" ${arbeitet ? 'disabled' : ''}><option value="1">1 Bild</option><option value="2" selected>2 Bilder</option><option value="4">4 Bilder</option></select>
        <button type="button" class="knopf knopf-haupt" data-aktion="bilder" ${arbeitet || ohneSchluessel || !f.zeichnungen.length ? 'disabled' : ''}>${ikon('sparkle')}${arbeitet ? `${esc(kurz)} zeichnet …` : f.bilder.length ? 'Weitere Bilder erzeugen' : 'Bilder erzeugen'}</button>
        ${hinweis ? `<small class="leise">${esc(hinweis)}</small>` : ''}
      </div>`;

  box.innerHTML = `<div class="detail-kopf">
      <div><h3>${esc(f.name)}</h3><p class="leise">${esc(f.rolle || 'Rolle noch offen')}</p></div>
      <button type="button" class="knopf-icon" data-aktion="loeschen" aria-label="${esc(f.name)} entfernen" title="Figur entfernen">${ikon('muell')}</button>
    </div>
    <div class="teile-box teile-inline">
      <p class="teile-titel">Zeichnungen und Fotos von ${esc(f.name)}</p>
      <div class="zeichnungen">${zeichnungen}</div>
    </div>
    <div class="erzeugen">
      ${bildWegWahl(arbeitet)}
      ${zeile}
      <div class="bilder">${platzhalter}${ergebnisse || (arbeitet ? '' : '<p class="leer-hinweis">Hier erscheinen die Bilder. Klick danach das schönste an, daraus entsteht das 3D-Modell.</p>')}</div>
    </div>
    <details class="figur-felder">
      <summary>${ikon('stift')} Beschreibung und Stil bearbeiten</summary>
      <div class="felder">
        <label>Name <input data-feld="name" value="${esc(f.name)}" autocomplete="off"></label>
        <label>Rolle im Spiel <input data-feld="rolle" value="${esc(f.rolle)}" autocomplete="off"></label>
        <label class="breit">Aussehen <small>auf Englisch, so verstehen es die Bildmodelle am besten</small><textarea data-feld="beschreibung" rows="4">${esc(f.beschreibung)}</textarea></label>
        <label class="breit">Stil-Wunsch <small>optional</small><input data-feld="stil" value="${esc(f.stil)}" placeholder="z. B. wie ein weiches Plüschtier, leuchtende Farben" autocomplete="off"></label>
      </div>
    </details>`;
}

// ---------- 4 3D-Modelle ----------

function zeigeModelle() {
  const weg = aktuellerModellWeg();
  const ohneSchluessel = Boolean(weg?.fehlt);
  const f = figuren();
  const fehlend = f.filter((x) => x.gewaehltesBild && !['fertig', 'laeuft'].includes(x.modell?.status));
  $('#alle-modelle').hidden = ohneSchluessel || fehlend.length < 2 || !['aufgabe', 'direkt'].includes(weg?.art);
  const brauchtBild = weg?.brauchtBild !== false;
  const laufAktiv = Boolean(laufInfo);
  $('#modellliste').innerHTML = (f.length ? modellWegWahl() : '') + (f.map((x) => {
    const m = x.modell;
    const kannStarten = (x.gewaehltesBild || !brauchtBild) && m?.status !== 'laeuft';
    const laeuft = m?.status === 'laeuft';
    let anzeige;
    const fertigesModell = m?.status === 'fertig' ? m : m?.vorher;
    const poster = (mm) => (mm.vorschau ? `poster="${figurUrl(x.id, typeof mm.vorschau === 'string' ? mm.vorschau : 'modell-vorschau.webp')}"` : '');
    if (m?.status === 'fertig') {
      anzeige = `<model-viewer src="${figurUrl(x.id, m.datei)}" camera-controls auto-rotate shadow-intensity="0.7" exposure="1.05" interaction-prompt="none"
        ${poster(m)} alt="3D-Modell von ${esc(x.name)}"></model-viewer>`;
    } else if (laeuft) {
      const p = m.fortschritt ?? 0;
      const titel = m.weg === 'code' ? 'Claude modelliert' : `${esc(wegName(m.weg))} baut`;
      anzeige = `<div class="modell-flaeche baut">${m.ausBild ? `<img src="${figurUrl(x.id, m.ausBild)}" alt="">` : ''}
        <div class="baut-info"><b>${titel}</b>${m.weg === 'code' ? '<small>siehe Protokoll</small>' : `<div class="balken" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div><span class="zahl">${p} %</span>`}${m.hinweis && m.weg !== 'code' ? `<small>${esc(m.hinweis)}</small>` : ''}</div></div>`;
    } else if (fertigesModell) {
      anzeige = `<model-viewer src="${figurUrl(x.id, fertigesModell.datei)}" camera-controls auto-rotate shadow-intensity="0.7" exposure="1.05" interaction-prompt="none"
        ${poster(fertigesModell)} alt="3D-Modell von ${esc(x.name)}"></model-viewer>`;
    } else if (x.gewaehltesBild) {
      anzeige = `<div class="modell-flaeche"><img src="${figurUrl(x.id, x.gewaehltesBild)}" alt="Gewähltes Bild von ${esc(x.name)}"></div>`;
    } else {
      anzeige = `<div class="modell-flaeche leer"><span>${ikon('figur')}</span>${brauchtBild ? `<a href="#${projekt.slug}/figuren" data-figur-link="${x.id}">Zuerst ein Bild wählen</a>` : '<small>ohne Bild, nach Beschreibung und Zeichnungen</small>'}</div>`;
    }
    const veraltet = m?.status === 'fertig' && m.ausBild && x.gewaehltesBild && m.ausBild !== x.gewaehltesBild;
    const info = m?.status === 'fertig'
      ? `${esc(wegName(m.weg))} · ${zeit(m.fertig)}${m.credits != null ? ` · ${m.credits} Credits` : ''}${m.kostenUsd != null ? ` · ${dollar(m.kostenUsd)}` : ''}`
      : m?.status === 'fehler' ? (fertigesModell ? 'Das vorige Modell bleibt im Spiel.' : '')
        : laeuft ? (m.weg === 'code' ? 'dauert 5 bis 20 Minuten' : ['hunyuan-hf', 'trellis-hf'].includes(m.weg) ? 'kann in der Warteschlange stehen' : 'dauert 1 bis 3 Minuten')
          : x.gewaehltesBild ? 'bereit' : '';
    return `<article class="modell ${m?.status || ''}">
      ${anzeige}
      <div class="modell-text">
        <b>${esc(x.name)}</b>
        ${info ? `<small class="leise">${info}</small>` : ''}
        ${veraltet ? `<small class="warn">${ikon('warnung')}Inzwischen ist ein anderes Bild gewählt</small>` : ''}
        ${m?.status === 'fehler' ? `<small class="schlecht">${ikon('warnung')}${esc(m.fehler)}</small>` : ''}
      </div>
      <div class="modell-aktionen">
        ${weg?.art === 'hochladen' && m?.status !== 'laeuft'
          ? `<label class="knopf ${fertigesModell ? 'knopf-zweit' : 'knopf-haupt'} datei-knopf">${ikon('upload')}GLB hochladen<input type="file" accept=".glb,model/gltf-binary" data-aktion="modell-hochladen" data-id="${x.id}" hidden></label>`
          : kannStarten ? `<button type="button" class="knopf ${fertigesModell ? 'knopf-zweit' : 'knopf-haupt'}" data-aktion="modell" data-id="${x.id}" ${ohneSchluessel || (weg?.art === 'agent' && laufAktiv) ? 'disabled' : ''}>${ikon(fertigesModell ? 'neu' : 'wuerfel')}${fertigesModell ? 'Neu erzeugen' : m?.status === 'fehler' ? 'Nochmal versuchen' : '3D-Modell erzeugen'}</button>` : ''}
        ${fertigesModell ? `<a class="knopf-icon" href="${figurUrl(x.id, fertigesModell.datei)}" download="${x.id}.glb" aria-label="GLB von ${esc(x.name)} herunterladen" title="GLB herunterladen">${ikon('download')}</a>` : ''}
      </div>
    </article>`;
  }).join('') || '<p class="leer-hinweis">Noch keine Figuren. Sie entstehen im Konzept-Schritt.</p>');

  modusGruppen();
  clearTimeout(abfrage);
  if (f.some((x) => x.modell?.status === 'laeuft')) abfrage = setTimeout(() => projektAktualisieren().catch(() => {}), 5000);
}

// ---------- 5 Spiel ----------

function versionInfo(v) {
  const kosten = v.modus === 'cloud' ? 'in Claude Code gebaut'
    : v.kostenUsd != null ? `${v.modus === 'abo' ? 'Abo, Richtwert ' : 'API, '}${dollar(v.kostenUsd)}` : v.modus === 'abo' ? 'Abo' : 'API';
  return `${zeit(v.erstellt)} · ${v.art === 'neu' ? 'neu gebaut' : 'Änderung'} · ${kosten}`;
}
function versionWarnungen(v) {
  return [
    v.agentErfolg ? '' : 'Claude ist nicht ganz fertig geworden',
    v.testOk === false ? 'Der automatische Browser-Test ist nicht durchgelaufen' : '',
  ].filter(Boolean).map((t) => `<small class="warn">${ikon('warnung')}${t}</small>`).join('');
}

function zeigeSpiel() {
  const v = projekt.versionen.at(-1);
  const hat = Boolean(v);
  $('#aendern').hidden = !hat;
  $('#neu-bauen').lastChild.textContent = hat ? 'Komplett neu bauen' : 'Spiel bauen';
  $('#neu-bauen').className = `knopf ${hat ? 'knopf-zweit' : 'knopf-haupt'}`;
  $('#neu-bauen-box').classList.toggle('nebensache', hat);
  $('#neu-bauen-box [data-modus-gruppe]').hidden = hat; // bei vorhandenem Spiel gilt die Wahl darüber
  $('#aktuelle-version').innerHTML = hat ? (() => {
    const url = `/spiel/${projekt.slug}/v${v.nummer}/`;
    return `<article class="version-gross">
      <a href="${url}" target="_blank" class="version-bild">${v.screenshot ? `<img src="${url}_screenshot.png" alt="Bildschirmfoto von Version ${v.nummer}">` : ''}<span class="play">${ikon('play')}</span></a>
      <div class="version-text">
        <h3>Version ${v.nummer}</h3>
        <p class="leise">${versionInfo(v)}</p>
        ${v.wunsch ? `<p class="wunsch">„${esc(v.wunsch)}“</p>` : ''}
        ${versionWarnungen(v)}
        <a class="knopf knopf-spielen" href="${url}" target="_blank">${ikon('play')}Spielen</a>
        ${v.zusammenfassung ? `<details><summary>Was Claude gemacht hat</summary><p>${esc(v.zusammenfassung)}</p></details>` : ''}
      </div>
    </article>`;
  })() : '';
  const alt = projekt.versionen.slice(0, -1).reverse();
  $('#versionen-box').hidden = !alt.length;
  $('#versionen').innerHTML = alt.map((x) => {
    const url = `/spiel/${projekt.slug}/v${x.nummer}/`;
    return `<li><a href="${url}" target="_blank" class="version-mini">${x.screenshot ? `<img src="${url}_screenshot.png" alt="" loading="lazy">` : ''}</a>
      <div><a href="${url}" target="_blank"><b>Version ${x.nummer}</b></a><small class="leise">${versionInfo(x)}</small>${x.wunsch ? `<small>„${esc(x.wunsch)}“</small>` : ''}</div></li>`;
  }).join('');
  const f = figuren();
  const modelle = f.filter((x) => x.modell?.status === 'fertig');
  teile('#teile-spiel', {
    brauchst: `${bilderReihe(f.filter((x) => x.gewaehltesBild).map((x) => figurUrl(x.id, x.gewaehltesBild)), 'Noch keine Figuren')}
      <p>${projekt.konzept ? 'Das ausgearbeitete Konzept' : 'Ohne ausgearbeitetes Konzept nimmt Claude dein Material'}${f.length ? `, ${modelle.length} von ${f.length} Figuren mit 3D-Modell` : ''}.</p>`,
    entsteht: 'Ein Browser-Spiel für Tablet und Computer. Jede Runde wird eine neue Version, alte bleiben spielbar.',
    kosten: `über API höchstens ${status?.budget.neu ?? 10} $ pro neuem Spiel und ${status?.budget.aenderung ?? 3} $ pro Änderung. Über das Abo im Limit enthalten.`,
  });
}

// ---------- Projekt laden und zeichnen ----------

function zeigeAlles({ konzeptNeu = false } = {}) {
  zeigeSchritte();
  zeigeMaterial();
  zeigeKonzept({ neuLaden: konzeptNeu }).catch(fehler);
  zeigeFiguren();
  zeigeModelle();
  zeigeSpiel();
  modusGruppen();
  ikonenEinsetzen();
}

async function projektAktualisieren() {
  if (!projekt) return;
  projekt = await api(`/api/projekte/${projekt.slug}`);
  zeigeSchritte();
  zeigeFiguren();
  zeigeModelle();
  zeigeSpiel();
  if (schritt === 'konzept') zeigeKonzept().catch(fehler);
}

async function route() {
  const [slug, ziel] = location.hash.slice(1).split('/');
  if (!slug) {
    projekt = null;
    $('#projekt').hidden = true;
    $('#willkommen').hidden = false;
    listeLaden();
    return;
  }
  const wechsel = projekt?.slug !== slug;
  if (wechsel) {
    projekt = await api(`/api/projekte/${slug}`);
    konzeptGeaendert = false;
    gewaehlteFigur = null;
  }
  schritt = SCHRITTE.some((s) => s.id === ziel) ? ziel : ersterOffenerSchritt();
  $('#willkommen').hidden = true;
  $('#projekt').hidden = false;
  if (wechsel) {
    $('#projekt-name').textContent = projekt.name;
    document.title = `${projekt.name} · 3D Kids Game Generator`;
    knoepfeGithub();
    $('#projekt-beschreibung').value = projekt.beschreibung || '';
    $('#engine').value = projekt.engine;
    zeigeAlles({ konzeptNeu: true });
    listeLaden();
    if (projekt.aktiverLauf) laufVerfolgen(projekt.aktiverLauf);
    else laufZuruecksetzen();
  } else {
    zeigeSchritte();
  }
}

function knoepfeGithub() {
  $('#abgleichen').hidden = !projekt.github;
  $('#github-sichern').hidden = !projekt.git || !!projekt.github;
  $('#projekt-ordner').textContent = projekt.ordner ? `Ordner: ${projekt.ordner}${projekt.github ? ` · GitHub: ${projekt.github.replace(/^https:\/\/github\.com\/|^git@github\.com:|\.git$/g, '')}` : ''}` : '';
}

// ---------- Läufe ----------

function laufZuruecksetzen() {
  quelle?.close();
  clearInterval(laufUhr);
  laufInfo = null;
  $('#lauf').hidden = true;
  knoepfe(false);
}

function knoepfe(an) {
  for (const b of [$('#neu-bauen'), $('#aendern button'), $('#konzept-starten')]) b.disabled = an;
}

function laufVerfolgen(lauf) {
  quelle?.close();
  laufInfo = { id: lauf.id, art: lauf.art, start: new Date(lauf.start || Date.now()) };
  const box = $('#lauf');
  box.hidden = false;
  box.dataset.zustand = 'laeuft';
  $('#lauf-titel').textContent = ARTEN[lauf.art] || 'Claude arbeitet';
  $('#lauf-aktuell').textContent = 'startet …';
  $('#lauf-zeichen').innerHTML = '<span class="dreher"></span>';
  $('#protokoll').innerHTML = '';
  $('#abbrechen').hidden = false;
  $('#lauf-schliessen').hidden = true;
  $('#abbrechen').onclick = () => api(`/api/laeufe/${lauf.id}/abbrechen`, { method: 'POST' }).catch(fehler);
  knoepfe(true);
  clearInterval(laufUhr);
  const uhr = () => {
    const s = Math.max(0, Math.round((Date.now() - laufInfo.start) / 1000));
    $('#lauf-dauer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  uhr();
  laufUhr = setInterval(uhr, 1000);

  quelle = new EventSource(`/api/laeufe/${lauf.id}/ereignisse`);
  quelle.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.art === 'status') {
      const texte = { fertig: 'Fertig', 'fertig-mit-warnung': 'Fertig, mit Warnung', fehler: 'Hat nicht geklappt', abgebrochen: 'Abgebrochen' };
      box.dataset.zustand = e.status;
      $('#lauf-titel').textContent = `${texte[e.status] || e.status}`;
      $('#lauf-zeichen').innerHTML = ikon(e.status === 'fertig' ? 'check' : e.status === 'abgebrochen' ? 'x' : 'warnung');
      $('#abbrechen').hidden = true;
      $('#lauf-schliessen').hidden = false;
      clearInterval(laufUhr);
      quelle.close();
      knoepfe(false);
      const art = laufInfo.art;
      projektLaden({ konzeptNeu: art === 'konzept' }).then(() => {
        if (e.status !== 'fehler' && e.status !== 'abgebrochen') location.hash = `${projekt.slug}/${art === 'konzept' ? 'konzept' : art === 'modell' ? 'modelle' : 'spiel'}`;
      }).catch(fehler);
      return;
    }
    let text = e.text || '';
    if (e.art === 'ergebnis') {
      text = `${e.erfolg ? 'Claude ist fertig' : `Claude hat aufgehört (${e.grund})`} · ${e.schritte ?? '?'} Schritte${e.kostenUsd != null ? ` · ${dollar(e.kostenUsd)}` : ''}\n${e.text || ''}`;
    }
    if (['text', 'info', 'version', 'warnung', 'fehler'].includes(e.art) && text) {
      $('#lauf-aktuell').textContent = text.split('\n')[0].slice(0, 160);
    }
    if (e.art === 'fehler') $('#lauf-details').open = true;
    const li = document.createElement('li');
    li.className = e.art;
    li.innerHTML = `<time class="zahl">${new Date(e.zeit).toLocaleTimeString('de-AT')}</time><span></span>`;
    li.lastChild.textContent = text;
    const liste = $('#protokoll');
    const unten = liste.scrollTop + liste.clientHeight >= liste.scrollHeight - 24;
    liste.append(li);
    if (unten) liste.scrollTop = liste.scrollHeight;
  };
}

async function laufStarten(art, wunsch) {
  if (!modus) throw new Error('Weder API-Schlüssel noch Claude Code gefunden. Siehe README.');
  const lauf = await api(`/api/projekte/${projekt.slug}/laeufe`, { method: 'POST', body: JSON.stringify({ art, modus, wunsch }) });
  laufVerfolgen(lauf);
  $('#lauf').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function projektLaden(optionen = {}) {
  projekt = await api(`/api/projekte/${projekt.slug}`);
  zeigeAlles(optionen);
}

// ---------- PDF-Seiten als Bilder ----------

let pdfjs = null;
async function pdfSeitenAlsBilder(datei, maxSeiten = 12) {
  if (!pdfjs) {
    pdfjs = await import('/vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  }
  const pdf = await pdfjs.getDocument({ data: await datei.arrayBuffer() }).promise;
  const name = datei.name.replace(/\.pdf$/i, '');
  const bilder = [];
  for (let n = 1; n <= Math.min(pdf.numPages, maxSeiten); n++) {
    const seite = await pdf.getPage(n);
    const basis = seite.getViewport({ scale: 1 });
    const viewport = seite.getViewport({ scale: 1600 / Math.max(basis.width, basis.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await seite.render({ canvasContext: ctx, canvas, viewport }).promise;
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    bilder.push(new File([blob], `${name}-seite-${n}.png`, { type: 'image/png' }));
  }
  return { bilder, seiten: pdf.numPages };
}

// ---------- Ereignisse ----------

window.addEventListener('hashchange', () => route().catch(fehler));

$('#neues-projekt').onsubmit = async (ev) => {
  ev.preventDefault();
  try {
    const p = await api('/api/projekte', { method: 'POST', body: JSON.stringify({ name: ev.target.name.value }) });
    ev.target.reset();
    if (p.hinweis) melde(p.hinweis);
    location.hash = `${p.slug}/material`;
  } catch (e) { fehler(e); }
};

$('#projekt-beschreibung').onchange = (ev) => api(`/api/projekte/${projekt.slug}`, { method: 'PATCH', body: JSON.stringify({ beschreibung: ev.target.value }) })
  .then(() => melde('Beschreibung gespeichert', 'ok')).catch(fehler);
$('#engine').onchange = (ev) => api(`/api/projekte/${projekt.slug}`, { method: 'PATCH', body: JSON.stringify({ engine: ev.target.value }) }).catch(fehler);

// 1 Material: Auswahl, Ziehen und Ablegen, Hochladen
const ablage = $('#ablage-feld');
function auswahlAnzeigen() {
  const n = $('#dateien').files.length;
  $('#ablage-text').textContent = n ? `${n} ${n === 1 ? 'Datei' : 'Dateien'} ausgewählt: ${[...$('#dateien').files].map((d) => d.name).join(', ')}` : 'Dateien hierher ziehen oder auswählen';
  ablage.classList.toggle('gewaehlt', n > 0);
}
$('#dateien').onchange = auswahlAnzeigen;
for (const art of ['dragenter', 'dragover']) ablage.addEventListener(art, (ev) => { ev.preventDefault(); ablage.classList.add('ziel'); });
for (const art of ['dragleave', 'drop']) ablage.addEventListener(art, () => ablage.classList.remove('ziel'));
ablage.addEventListener('drop', (ev) => {
  ev.preventDefault();
  $('#dateien').files = ev.dataTransfer.files;
  auswahlAnzeigen();
});

$('#upload').onsubmit = async (ev) => {
  ev.preventDefault();
  const dateien = [...$('#dateien').files];
  const beschriftung = $('#beschriftung').value;
  if (!dateien.length) { fehler('Bitte zuerst Dateien auswählen.'); return; }
  const knopf = $('#hochladen');
  knopf.disabled = true;
  const hochladen = async (liste, text) => {
    const form = new FormData();
    for (const d of liste) { form.append('dateien', d); form.append('beschriftung', text(d)); }
    await api(`/api/projekte/${projekt.slug}/kontext`, { method: 'POST', body: form });
  };
  try {
    $('#ablage-text').textContent = 'Lade hoch …';
    await hochladen(dateien, () => beschriftung);
    for (const pdf of dateien.filter((d) => /\.pdf$/i.test(d.name))) {
      $('#ablage-text').textContent = `Lege die Seiten von ${pdf.name} als Bilder ab …`;
      try {
        const { bilder, seiten } = await pdfSeitenAlsBilder(pdf);
        await hochladen(bilder, (b) => `${beschriftung || pdf.name}, Seite ${b.name.match(/seite-(\d+)/)[1]}${seiten > bilder.length ? ` von ${seiten}` : ''}`);
      } catch (e) {
        console.warn('PDF-Umwandlung', e);
        fehler(`${pdf.name} ist hochgeladen, aber die Seiten ließen sich nicht als Bilder ablegen: ${e.message}`);
      }
    }
    ev.target.reset();
    melde(`${dateien.length} ${dateien.length === 1 ? 'Datei' : 'Dateien'} hochgeladen`, 'ok');
  } catch (e) { fehler(e); }
  knopf.disabled = false;
  auswahlAnzeigen();
  projektLaden().catch(fehler);
};

$('#kontextliste').onclick = async (ev) => {
  const datei = ev.target.closest('[data-datei]')?.dataset.datei;
  if (!datei || !confirm(`${datei} aus dem Material entfernen?`)) return;
  await api(`/api/projekte/${projekt.slug}/kontext/${encodeURIComponent(datei)}`, { method: 'DELETE' }).catch(fehler);
  projektLaden().catch(fehler);
};

// 2 Konzept
$('#konzept-lauf').onsubmit = (ev) => {
  ev.preventDefault();
  if (konzeptGeaendert && !confirm('Deine ungespeicherten Änderungen am Konzept gehen verloren. Trotzdem starten?')) return;
  laufStarten('konzept', ev.target.wunsch.value).then(() => ev.target.reset()).catch(fehler);
};
$('#konzept-text').oninput = () => { konzeptGeaendert = true; $('#konzept-gespeichert').textContent = 'Ungespeicherte Änderungen'; };
$('#konzept-speichern').onclick = async () => {
  try {
    await api(`/api/projekte/${projekt.slug}/konzept`, { method: 'PUT', body: JSON.stringify({ text: $('#konzept-text').value }) });
    konzeptGeaendert = false;
    $('#konzept-gespeichert').textContent = `Gespeichert um ${new Date().toLocaleTimeString('de-AT', { timeStyle: 'short' })}`;
  } catch (e) { fehler(e); }
};

// 3 Figuren
const figurAendern = (id, daten) => api(`/api/projekte/${projekt.slug}/figuren/${id}`, { method: 'PATCH', body: JSON.stringify(daten) });

function figurWaehlen(id) {
  gewaehlteFigur = id;
  for (const li of $$('#figurenliste [data-figur]')) li.setAttribute('aria-selected', String(li.dataset.figur === id));
  zeigeFigurDetail();
}
$('#figurenliste').onclick = (ev) => {
  const li = ev.target.closest('[data-figur]');
  if (li) figurWaehlen(li.dataset.figur);
};
$('#figurenliste').onkeydown = (ev) => {
  const li = ev.target.closest('[data-figur]');
  if (!li) return;
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); figurWaehlen(li.dataset.figur); }
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    const ziel = ev.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling;
    if (ziel?.dataset.figur) { ziel.focus(); figurWaehlen(ziel.dataset.figur); }
  }
};

$('#figur-detail').onchange = async (ev) => {
  const el = ev.target;
  const id = gewaehlteFigur;
  try {
    if (el.dataset.aktion === 'bild-hochladen' && el.files?.[0]) {
      await dateiSenden(`/api/projekte/${projekt.slug}/figuren/${id}/bilder/hochladen`, 'bild', el.files[0]);
      melde('Bild hochgeladen und ausgewählt.', 'ok');
      await projektAktualisieren();
    } else if (el.dataset.feld) {
      await figurAendern(id, { [el.dataset.feld]: el.value });
      const f = figuren().find((x) => x.id === id);
      f[el.dataset.feld] = el.value;
      if (['name', 'rolle'].includes(el.dataset.feld)) { zeigeFiguren(); zeigeModelle(); }
    } else if (el.dataset.aktion === 'zeichnung') {
      const gewaehlt = $$('#figur-detail input[data-aktion=zeichnung]:checked').map((c) => c.value);
      await figurAendern(id, { zeichnungen: gewaehlt });
      figuren().find((x) => x.id === id).zeichnungen = gewaehlt;
      zeigeFiguren();
    }
  } catch (e) { fehler(e); }
};

$('#figur-detail').onclick = async (ev) => {
  const el = ev.target.closest('[data-aktion]');
  if (!el || el.dataset.aktion === 'zeichnung') return;
  const id = gewaehlteFigur;
  const f = figuren().find((x) => x.id === id);
  try {
    if (el.dataset.aktion === 'waehlen') {
      await figurAendern(id, { gewaehltesBild: el.dataset.datei });
      await projektAktualisieren();
    } else if (el.dataset.aktion === 'loeschen') {
      if (!confirm(`${f.name} mit allen Bildern und Modellen entfernen?`)) return;
      await api(`/api/projekte/${projekt.slug}/figuren/${id}`, { method: 'DELETE' });
      gewaehlteFigur = null;
      await projektAktualisieren();
    } else if (el.dataset.aktion === 'auftrag') {
      const { prompt } = await api(`/api/projekte/${projekt.slug}/figuren/${id}/auftrag`);
      await navigator.clipboard.writeText(prompt).then(() => melde('Auftrag kopiert. Jetzt in der App einfügen und die Zeichnungen anhängen.', 'ok'), () => { window.prompt('Auftrag zum Kopieren:', prompt); });
    } else if (el.dataset.aktion === 'bilder') {
      const anzahl = Number($('#anzahl').value);
      const w = aktuellerBildWeg();
      const modell = w.modelle.length ? (wahl.bildModell[w.id] || w.standardModell) : null;
      beschaeftigt.add(id);
      zeigeFiguren();
      try {
        const antwort = await api(`/api/projekte/${projekt.slug}/figuren/${id}/bilder`, { method: 'POST', body: JSON.stringify({ anzahl, weg: w.id, modell }) });
        if (antwort.fehler?.length) fehler(`Nicht alle Bilder sind gelungen: ${antwort.fehler[0]}`);
      } finally {
        beschaeftigt.delete(id);
        await projektAktualisieren();
      }
    }
  } catch (e) { fehler(e); }
};

$('#neue-figur').onsubmit = async (ev) => {
  ev.preventDefault();
  try {
    const f = await api(`/api/projekte/${projekt.slug}/figuren`, { method: 'POST', body: JSON.stringify({ name: ev.target.name.value }) });
    ev.target.reset();
    gewaehlteFigur = f.id;
    await projektAktualisieren();
  } catch (e) { fehler(e); }
};

// 4 3D-Modelle
async function modellStarten(f) {
  const w = aktuellerModellWeg();
  if (w.art === 'agent' && !modus) throw new Error('Weder API-Schlüssel noch Claude Code gefunden. Siehe README.');
  const antwort = await api(`/api/projekte/${projekt.slug}/figuren/${f.id}/modell`, {
    method: 'POST', body: JSON.stringify({ weg: w.id, optionen: modellOptionenFuer(w), modus }),
  });
  if (antwort.lauf) { laufVerfolgen(antwort.lauf); $('#lauf').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
}
$('#modellliste').onchange = async (ev) => {
  const el = ev.target.closest('[data-aktion=modell-hochladen]');
  if (!el?.files?.[0]) return;
  try {
    await dateiSenden(`/api/projekte/${projekt.slug}/figuren/${el.dataset.id}/modell/hochladen`, 'modell', el.files[0]);
    melde('Modell übernommen.', 'ok');
  } catch (e) { fehler(e); }
  await projektAktualisieren();
};
$('#modellliste').onclick = async (ev) => {
  const link = ev.target.closest('[data-figur-link]');
  if (link) { gewaehlteFigur = link.dataset.figurLink; return; }
  const el = ev.target.closest('[data-aktion=modell]');
  if (!el) return;
  const f = figuren().find((x) => x.id === el.dataset.id);
  const w = aktuellerModellWeg();
  if (f.modell?.status === 'fertig' && !/kostenlos/.test(w.kosten) && !confirm(`Ein neues Modell für ${f.name} mit ${w.name} kostet wieder (${w.kosten}). Das alte bleibt, bis das neue fertig ist. Fortfahren?`)) return;
  el.disabled = true;
  try { await modellStarten(f); } catch (e) { fehler(e); }
  await projektAktualisieren();
};
$('#alle-modelle').onclick = async () => {
  const fehlend = figuren().filter((x) => x.gewaehltesBild && !['fertig', 'laeuft'].includes(x.modell?.status));
  const w = aktuellerModellWeg();
  if (!confirm(`${fehlend.length} 3D-Modelle mit ${w.name} erzeugen (${fehlend.map((x) => x.name).join(', ')})? Kosten: ${w.kosten}.`)) return;
  for (const f of fehlend) {
    try { await modellStarten(f); } catch (e) { fehler(`${f.name}: ${e.message}`); }
  }
  await projektAktualisieren();
};

// 5 Spiel
$('#neu-bauen').onclick = () => {
  if (projekt.versionen.length && !confirm('Das Spiel wird komplett neu aufgebaut. Alte Versionen bleiben spielbar. Fortfahren?')) return;
  const ohne = figuren().filter((x) => x.modell?.status !== 'fertig');
  if (figuren().length && ohne.length && !confirm(`${ohne.map((x) => x.name).join(', ')} ${ohne.length === 1 ? 'hat' : 'haben'} noch kein 3D-Modell. Claude baut ${ohne.length === 1 ? 'sie' : 'diese Figuren'} aus einfachen Formen. Trotzdem starten?`)) return;
  laufStarten('neu').catch(fehler);
};
$('#aendern').onsubmit = (ev) => {
  ev.preventDefault();
  if (!ev.target.wunsch.value.trim()) { fehler('Schreib kurz auf, was anders werden soll.'); return; }
  laufStarten('aenderung', ev.target.wunsch.value).then(() => ev.target.reset()).catch(fehler);
};

// Abgleich mit GitHub, wenn der Projektordner ein Git-Repo ist
$('#abgleichen').onclick = async () => {
  const knopf = $('#abgleichen');
  knopf.disabled = true;
  knopf.lastChild.textContent = 'Gleiche ab …';
  try {
    if (konzeptGeaendert) throw new Error('Bitte zuerst das Konzept speichern.');
    const { festgehalten, geholt } = await api(`/api/projekte/${projekt.slug}/abgleichen`, { method: 'POST' });
    const teile = [
      festgehalten ? `${festgehalten} ${festgehalten === 1 ? 'Änderung' : 'Änderungen'} hochgeladen` : 'Nichts Neues hochzuladen',
      geholt ? `${geholt} neue ${geholt === 1 ? 'Stand' : 'Stände'} von GitHub geholt` : 'GitHub hatte nichts Neues',
    ];
    melde(teile.join(' · '), 'ok');
    await projektLaden({ konzeptNeu: geholt > 0 });
  } catch (e) { fehler(e); }
  knopf.disabled = false;
  knopf.lastChild.textContent = 'Mit GitHub abgleichen';
};

$('#github-sichern').onclick = async () => {
  const knopf = $('#github-sichern');
  if (!confirm(`In deinem GitHub-Konto ein neues privates Repo „${projekt.ordner.split(/[\\/]/).pop()}“ anlegen und den Stand hochladen?`)) return;
  knopf.disabled = true;
  try {
    if (konzeptGeaendert) throw new Error('Bitte zuerst das Konzept speichern.');
    const { adresse } = await api(`/api/projekte/${projekt.slug}/github`, { method: 'POST' });
    melde(`Auf GitHub gesichert: ${adresse}`, 'ok');
    projekt = await api(`/api/projekte/${projekt.slug}`);
    knoepfeGithub();
  } catch (e) { fehler(e); }
  knopf.disabled = false;
};

$('#verknuepfen').onclick = async () => {
  const pfad = prompt('Pfad zum Spiel-Ordner (der Ordner mit projekt.json), z. B. ~/github/mein-spiel');
  if (!pfad) return;
  try {
    const p = await api('/api/projekte/verknuepfen', { method: 'POST', body: JSON.stringify({ pfad }) });
    location.hash = `${p.slug}/material`;
    await listeLaden();
  } catch (e) { fehler(e); }
};

$('#lauf-schliessen').onclick = () => { $('#lauf').hidden = true; };

window.onbeforeunload = () => (konzeptGeaendert ? true : undefined);

ikonenEinsetzen();
await statusLaden().catch(fehler);
await listeLaden();
route().catch(fehler);
