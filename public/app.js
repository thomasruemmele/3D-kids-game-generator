const $ = (s) => document.querySelector(s);
let status = null;
let projekt = null;
let quelle = null; // EventSource des laufenden Auftrags
let laeuft = false;
let konzeptGeaendert = false;
let abfrage = null; // Timer, solange Tripo-Modelle entstehen
const beschaeftigt = new Set(); // Figuren, für die gerade Bilder entstehen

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
const melde = (fehler) => alert(fehler.message || fehler);
const zeit = (iso) => new Date(iso).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' });
const istBild = (k) => /^image\//.test(k.typ) || /\.(png|jpe?g|webp)$/i.test(k.datei);
const kontextUrl = (datei) => `/api/projekte/${projekt.slug}/kontext/${encodeURIComponent(datei)}`;
const figurUrl = (id, datei) => `/api/projekte/${projekt.slug}/figuren/${id}/datei/${encodeURIComponent(datei)}`;
const figuren = () => projekt.figuren || [];

async function statusLaden() {
  status = await api('/api/status');
  const h = (ok) => (ok ? '✓' : '✗');
  $('#status').textContent = `Claude ${status.modell} · API-Schlüssel ${h(status.apiSchluessel)} · Claude Code ${h(status.claudeCli)}`
    + ` · Nano Banana ${h(status.nanoBanana)} · Tripo ${h(status.tripo)}`;
  $('#hinweis-api').textContent = status.apiSchluessel
    ? `(Deckel ${status.budget.konzept} $ pro Konzept, ${status.budget.neu} $ pro neuem Spiel, ${status.budget.aenderung} $ pro Änderung)`
    : '(kein Schlüssel in .env)';
  $('#hinweis-abo').textContent = status.claudeCli ? '(nutzt dein Abo-Limit)' : '(Claude Code nicht gefunden)';
  $('input[value=api]').disabled = !status.apiSchluessel;
  $('input[value=abo]').disabled = !status.claudeCli;
  if (!status.apiSchluessel && status.claudeCli) $('input[value=abo]').checked = true;
  $('#engine').innerHTML = Object.entries(status.engines)
    .map(([id, e]) => `<option value="${id}" ${e.verfuegbar ? '' : 'disabled'}>${esc(e.name)}${e.verfuegbar ? '' : ` – ${esc(e.hinweis)}`}</option>`)
    .join('');
}

async function listeLaden() {
  const projekte = await api('/api/projekte');
  $('#projektliste').innerHTML = projekte
    .map((p) => `<li><a href="#${p.slug}" class="${projekt?.slug === p.slug ? 'aktiv' : ''}">${esc(p.name)}</a></li>`)
    .join('') || '<li class="hinweis">Noch keine Projekte</li>';
}

// ---------- Anzeige ----------

function zeigeSchritte() {
  const f = figuren();
  const mitBild = f.filter((x) => x.gewaehltesBild).length;
  const mitModell = f.filter((x) => x.modell?.status === 'fertig').length;
  const schritte = [
    ['Konzept', Boolean(projekt.konzept)],
    [`Bilder ${mitBild}/${f.length}`, f.length > 0 && mitBild === f.length],
    [`3D ${mitModell}/${f.length}`, f.length > 0 && mitModell === f.length],
    [`Spiel ${projekt.versionen.length ? `v${projekt.versionen.at(-1).nummer}` : ''}`, projekt.versionen.length > 0],
  ];
  $('#schritte').innerHTML = schritte.map(([t, ok], i) => `<li class="${ok ? 'ok' : ''}"><span class="nr">${i + 1}</span> ${esc(t)}${ok ? ' ✓' : ''}</li>`).join('');
}

function zeigeKontext() {
  $('#kontextliste').innerHTML = projekt.kontext.map((k) => {
    const url = kontextUrl(k.datei);
    const bild = istBild(k) ? `<img src="${url}" alt="" loading="lazy">` : '';
    return `<li>${bild}<a href="${url}" target="_blank">${esc(k.datei)}</a>${k.beschriftung ? `<br><small>${esc(k.beschriftung)}</small>` : ''}
      <button class="weg" data-datei="${esc(k.datei)}" title="Entfernen">×</button></li>`;
  }).join('') || '<li class="hinweis">Noch nichts hochgeladen</li>';
}

async function zeigeKonzept({ neuLaden = false } = {}) {
  $('#konzept-starten').textContent = projekt.konzept ? 'Konzept überarbeiten lassen' : 'Konzept ausarbeiten';
  $('#konzept-box').hidden = !projekt.konzept;
  if (!projekt.konzept) return;
  const k = projekt.konzept;
  $('#konzept-info').textContent = `Zuletzt ausgearbeitet am ${zeit(k.aktualisiert)} über ${k.modus === 'abo' ? 'das Abo' : 'API-Guthaben'}`
    + `${k.kostenUsd != null ? ` (${k.kostenUsd.toFixed(2)} $${k.modus === 'abo' ? ', Richtwert' : ''})` : ''}.`;
  if (konzeptGeaendert && !neuLaden) return;
  const { text } = await api(`/api/projekte/${projekt.slug}/konzept`);
  $('#konzept-text').value = text;
  konzeptGeaendert = false;
  $('#konzept-gespeichert').textContent = '';
}

function zeigeFiguren() {
  const bilder = projekt.kontext.filter(istBild);
  const ohneSchluessel = !status?.nanoBanana;
  $('#figurenliste').innerHTML = figuren().map((f) => {
    const arbeitet = beschaeftigt.has(f.id);
    const zeichnungen = bilder.length
      ? bilder.map((k) => `<label class="zeichnung ${f.zeichnungen.includes(k.datei) ? 'an' : ''}" title="${esc(k.datei)}">
          <input type="checkbox" data-aktion="zeichnung" data-id="${f.id}" value="${esc(k.datei)}" ${f.zeichnungen.includes(k.datei) ? 'checked' : ''}>
          <img src="${kontextUrl(k.datei)}" alt="${esc(k.datei)}" loading="lazy"></label>`).join('')
      : '<p class="hinweis">Noch keine Bilddateien im Material.</p>';
    const ergebnisse = f.bilder.length
      ? [...f.bilder].reverse().map((b) => `<button type="button" class="bildwahl ${f.gewaehltesBild === b.datei ? 'gewaehlt' : ''}"
          data-aktion="waehlen" data-id="${f.id}" data-datei="${esc(b.datei)}" title="Dieses Bild verwenden">
          <img src="${figurUrl(f.id, b.datei)}" alt="Bild ${b.nummer}" loading="lazy">${f.gewaehltesBild === b.datei ? '<span>✓ gewählt</span>' : ''}</button>`).join('')
      : '<p class="hinweis">Noch keine Bilder erzeugt.</p>';
    return `<details class="figur" data-figur="${f.id}" ${f.gewaehltesBild ? '' : 'open'}>
      <summary>${f.gewaehltesBild ? `<img class="mini" src="${figurUrl(f.id, f.gewaehltesBild)}" alt="">` : ''}<b>${esc(f.name)}</b> <small>${esc(f.rolle)}</small>
        ${f.gewaehltesBild ? '<span class="pille gut">Bild gewählt</span>' : ''}</summary>
      <div class="felder">
        <label>Name <input data-feld="name" data-id="${f.id}" value="${esc(f.name)}"></label>
        <label>Rolle im Spiel <input data-feld="rolle" data-id="${f.id}" value="${esc(f.rolle)}"></label>
        <label class="breit">Aussehen (Englisch, für Nano Banana) <textarea data-feld="beschreibung" data-id="${f.id}" rows="3">${esc(f.beschreibung)}</textarea></label>
        <label class="breit">Stil-Wunsch (optional) <input data-feld="stil" data-id="${f.id}" value="${esc(f.stil)}" placeholder="z. B. wie ein weiches Plüschtier, leuchtende Farben"></label>
      </div>
      <p class="unterzeile">Zeichnungen und Fotos dieser Figur</p>
      <div class="zeichnungen">${zeichnungen}</div>
      <div class="zeile">
        <button type="button" data-aktion="bilder" data-id="${f.id}" ${arbeitet || ohneSchluessel ? 'disabled' : ''}>${arbeitet ? 'Nano Banana zeichnet …' : 'Bilder erzeugen'}</button>
        <select data-anzahl="${f.id}" ${arbeitet ? 'disabled' : ''}><option value="1">1 Bild</option><option value="2" selected>2 Bilder</option><option value="4">4 Bilder</option></select>
        ${ohneSchluessel ? '<small>GEMINI_API_KEY fehlt in .env</small>' : ''}
        <button type="button" class="leise rechts" data-aktion="loeschen" data-id="${f.id}">Figur entfernen</button>
      </div>
      <div class="bilder">${ergebnisse}</div>
    </details>`;
  }).join('') || `<p class="hinweis">${projekt.konzept ? 'Im Konzept wurden keine Figuren gefunden. Leg sie unten an.' : 'Die Figuren kommen aus Schritt 1. Du kannst sie auch selbst anlegen.'}</p>`;
}

function zeigeModelle() {
  const ohneSchluessel = !status?.tripo;
  $('#modellliste').innerHTML = figuren().map((f) => {
    const m = f.modell;
    const laeuftGerade = m?.status === 'laeuft';
    let anzeige = '<div class="leer">kein Modell</div>';
    if (m?.status === 'fertig') {
      anzeige = `<model-viewer src="${figurUrl(f.id, m.datei)}" camera-controls auto-rotate shadow-intensity="0.6" exposure="1.1"
        ${m.vorschau ? `poster="${figurUrl(f.id, 'modell-vorschau.webp')}"` : ''} alt="3D-Modell ${esc(f.name)}"></model-viewer>`;
    } else if (laeuftGerade) {
      anzeige = `<div class="leer">Tripo baut … ${m.fortschritt ?? 0} %<progress max="100" value="${m.fortschritt ?? 0}"></progress></div>`;
    } else if (f.gewaehltesBild) {
      anzeige = `<img src="${figurUrl(f.id, f.gewaehltesBild)}" alt="">`;
    }
    const veraltet = m?.status === 'fertig' && f.gewaehltesBild && m.ausBild !== f.gewaehltesBild;
    const info = [
      m?.status === 'fertig' ? `fertig am ${zeit(m.fertig)}${m.credits != null ? ` · ${m.credits} Tripo-Credits` : ''}` : '',
      veraltet ? '⚠ inzwischen ist ein anderes Bild gewählt' : '',
      m?.status === 'fehler' ? `⚠ ${esc(m.fehler)}` : '',
      !f.gewaehltesBild ? 'Zuerst in Schritt 2 ein Bild auswählen.' : '',
    ].filter(Boolean).join('<br>');
    const knopf = m?.status === 'fertig' ? 'Neu erzeugen' : '3D-Modell erzeugen';
    return `<div class="modell">
      ${anzeige}
      <b>${esc(f.name)}</b>
      <small>${info}</small>
      <div class="zeile">
        <button type="button" data-aktion="modell" data-id="${f.id}" ${!f.gewaehltesBild || laeuftGerade || ohneSchluessel ? 'disabled' : ''}>${knopf}</button>
        ${m?.status === 'fertig' ? `<a href="${figurUrl(f.id, m.datei)}" download="${f.id}.glb">GLB laden</a>` : ''}
      </div>
    </div>`;
  }).join('') || '<p class="hinweis">Noch keine Figuren.</p>';
  if (ohneSchluessel && figuren().length) $('#modellliste').insertAdjacentHTML('beforeend', '<p class="hinweis">TRIPO_API_KEY fehlt in .env.</p>');

  // Solange Tripo arbeitet, alle 5 Sekunden nachsehen
  clearTimeout(abfrage);
  if (figuren().some((f) => f.modell?.status === 'laeuft')) {
    abfrage = setTimeout(() => projektAktualisieren().catch(() => {}), 5000);
  }
}

function zeigeVersionen() {
  $('#neu-bauen').textContent = projekt.versionen.length ? 'Spiel komplett neu bauen' : 'Spiel bauen';
  $('#aendern').hidden = !projekt.versionen.length;
  $('#versionen').innerHTML = [...projekt.versionen].reverse().map((v) => {
    const url = `/spiel/${projekt.slug}/v${v.nummer}/`;
    const kosten = v.kostenUsd != null ? ` · ${v.modus === 'abo' ? 'Abo (Richtwert ' : ''}${v.kostenUsd.toFixed(2)} $${v.modus === 'abo' ? ')' : ''}` : '';
    return `<li>
      ${v.screenshot ? `<a href="${url}" target="_blank"><img src="${url}_screenshot.png" alt="Screenshot v${v.nummer}"></a>` : '<span></span>'}
      <div><a class="spielen" href="${url}" target="_blank">▶ v${v.nummer} spielen</a>
      <small>${zeit(v.erstellt)} · ${v.art === 'neu' ? 'neu gebaut' : 'Änderung'} · ${v.modus === 'api' ? 'API' : 'Abo'}${kosten}${v.agentErfolg ? '' : ' · ⚠ Agent nicht ganz fertig'}${v.testOk === false ? ' · ⚠ Browser-Test nicht bestanden' : ''}</small>
      ${v.wunsch ? `<p>„${esc(v.wunsch)}“</p>` : ''}
      ${v.zusammenfassung ? `<details><summary>Was Claude gemacht hat</summary><p>${esc(v.zusammenfassung)}</p></details>` : ''}</div>
    </li>`;
  }).join('') || '<li class="hinweis">Noch keine Version</li>';
}

// Figuren-Teil neu zeichnen, ohne offene/geschlossene Karten zu verlieren
function zeigeFigurenTeil() {
  const offen = new Map([...document.querySelectorAll('details.figur')].map((d) => [d.dataset.figur, d.open]));
  zeigeFiguren();
  for (const d of document.querySelectorAll('details.figur')) if (offen.has(d.dataset.figur)) d.open = offen.get(d.dataset.figur);
  zeigeModelle();
  zeigeSchritte();
}

async function projektAktualisieren() {
  if (!projekt) return;
  projekt = await api(`/api/projekte/${projekt.slug}`);
  zeigeFigurenTeil();
}

async function projektLaden(slug, { konzeptNeu = false } = {}) {
  const wechsel = projekt?.slug !== slug;
  projekt = await api(`/api/projekte/${slug}`);
  if (wechsel) konzeptGeaendert = false;
  $('#projekt').hidden = false;
  $('#projekt-name').textContent = projekt.name;
  $('#projekt-beschreibung').value = projekt.beschreibung || '';
  $('#engine').value = projekt.engine;
  zeigeKontext();
  await zeigeKonzept({ neuLaden: wechsel || konzeptNeu });
  if (wechsel) zeigeFiguren(); else zeigeFigurenTeil();
  zeigeModelle();
  zeigeVersionen();
  zeigeSchritte();
  if (projekt.aktiverLauf) { if (!laeuft) laufVerfolgen(projekt.aktiverLauf.id); } else knoepfe(false);
  listeLaden();
}

function knoepfe(an) {
  laeuft = an;
  $('#neu-bauen').disabled = an;
  $('#aendern button').disabled = an;
  $('#konzept-starten').disabled = an;
  $('#abbrechen').hidden = !an;
}

function laufVerfolgen(id) {
  quelle?.close();
  $('#lauf-karte').hidden = false;
  $('#protokoll').innerHTML = '';
  $('#lauf-status').textContent = 'läuft';
  $('#abbrechen').onclick = () => api(`/api/laeufe/${id}/abbrechen`, { method: 'POST' }).catch(melde);
  knoepfe(true);
  quelle = new EventSource(`/api/laeufe/${id}/ereignisse`);
  quelle.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.art === 'status') {
      const texte = { fertig: 'fertig ✓', 'fertig-mit-warnung': 'fertig, mit Warnung', fehler: 'Fehler', abgebrochen: 'abgebrochen' };
      $('#lauf-status').textContent = texte[e.status] || e.status;
      quelle.close();
      knoepfe(false);
      projektLaden(projekt.slug, { konzeptNeu: true }).catch(melde);
      return;
    }
    let text = e.text || '';
    if (e.art === 'ergebnis') {
      text = `${e.erfolg ? 'Agent fertig' : `Agent gestoppt (${e.grund})`} · ${e.schritte ?? '?'} Schritte · ${e.kostenUsd != null ? e.kostenUsd.toFixed(2) + ' $' : ''}\n${e.text || ''}`;
    }
    const li = document.createElement('li');
    li.className = e.art;
    li.textContent = `${new Date(e.zeit).toLocaleTimeString('de-AT')}  ${text}`;
    const box = $('#protokoll');
    const unten = box.scrollTop + box.clientHeight >= box.scrollHeight - 20;
    box.append(li);
    if (unten) box.scrollTop = box.scrollHeight;
  };
}

async function laufStarten(art, wunsch) {
  const modus = document.querySelector('input[name=modus]:checked')?.value;
  if (!modus) return melde('Bitte API-Guthaben oder Claude-Abo wählen.');
  const lauf = await api(`/api/projekte/${projekt.slug}/laeufe`, { method: 'POST', body: JSON.stringify({ art, modus, wunsch }) });
  laufVerfolgen(lauf.id);
  $('#lauf-karte').scrollIntoView({ behavior: 'smooth', block: 'start' });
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

$('#neues-projekt').onsubmit = async (ev) => {
  ev.preventDefault();
  try {
    const p = await api('/api/projekte', { method: 'POST', body: JSON.stringify({ name: ev.target.name.value }) });
    ev.target.reset();
    location.hash = p.slug;
  } catch (e) { melde(e); }
};

$('#upload').onsubmit = async (ev) => {
  ev.preventDefault();
  const dateien = [...ev.target.dateien.files];
  const beschriftung = ev.target.beschriftung.value;
  if (!dateien.length) return melde('Bitte Dateien auswählen.');
  const knopf = ev.target.querySelector('button');
  knopf.disabled = true;
  const hochladen = async (liste, text) => {
    const form = new FormData();
    for (const d of liste) { form.append('dateien', d); form.append('beschriftung', text(d)); }
    await api(`/api/projekte/${projekt.slug}/kontext`, { method: 'POST', body: form });
  };
  try {
    knopf.textContent = 'Lade hoch …';
    await hochladen(dateien, () => beschriftung);
    for (const pdf of dateien.filter((d) => /\.pdf$/i.test(d.name))) {
      knopf.textContent = `Wandle ${pdf.name} in Bilder um …`;
      try {
        const { bilder, seiten } = await pdfSeitenAlsBilder(pdf);
        await hochladen(bilder, (b) => `${beschriftung || pdf.name} – Seite ${b.name.match(/seite-(\d+)/)[1]}${seiten > bilder.length ? ` (von ${seiten})` : ''}`);
      } catch (e) {
        console.warn('PDF-Umwandlung', e);
        melde(`Die PDF ${pdf.name} ist hochgeladen, aber die Seiten konnten nicht als Bilder abgelegt werden: ${e.message}`);
      }
    }
    ev.target.reset();
  } catch (e) { melde(e); }
  knopf.disabled = false;
  knopf.textContent = 'Hochladen';
  projektLaden(projekt.slug).catch(melde);
};

$('#kontextliste').onclick = async (ev) => {
  const datei = ev.target.dataset?.datei;
  if (!datei || !confirm(`${datei} entfernen?`)) return;
  await api(`/api/projekte/${projekt.slug}/kontext/${encodeURIComponent(datei)}`, { method: 'DELETE' }).catch(melde);
  projektLaden(projekt.slug);
};

$('#projekt-beschreibung').onchange = (ev) => api(`/api/projekte/${projekt.slug}`, { method: 'PATCH', body: JSON.stringify({ beschreibung: ev.target.value }) }).catch(melde);
$('#engine').onchange = (ev) => api(`/api/projekte/${projekt.slug}`, { method: 'PATCH', body: JSON.stringify({ engine: ev.target.value }) }).catch(melde);

// Schritt 1
$('#konzept-lauf').onsubmit = (ev) => {
  ev.preventDefault();
  if (konzeptGeaendert && !confirm('Deine ungespeicherten Änderungen am Konzept gehen verloren. Trotzdem starten?')) return;
  laufStarten('konzept', ev.target.wunsch.value).then(() => ev.target.reset()).catch(melde);
};
$('#konzept-text').oninput = () => { konzeptGeaendert = true; $('#konzept-gespeichert').textContent = 'nicht gespeichert'; };
$('#konzept-speichern').onclick = async () => {
  try {
    await api(`/api/projekte/${projekt.slug}/konzept`, { method: 'PUT', body: JSON.stringify({ text: $('#konzept-text').value }) });
    konzeptGeaendert = false;
    $('#konzept-gespeichert').textContent = 'gespeichert ✓';
  } catch (e) { melde(e); }
};

// Schritt 2 und 3
const figurAendern = (id, daten) => api(`/api/projekte/${projekt.slug}/figuren/${id}`, { method: 'PATCH', body: JSON.stringify(daten) });

$('#figurenliste').onchange = async (ev) => {
  const el = ev.target;
  try {
    if (el.dataset.feld) {
      await figurAendern(el.dataset.id, { [el.dataset.feld]: el.value });
      if (el.dataset.feld === 'name') await projektAktualisieren();
    } else if (el.dataset.aktion === 'zeichnung') {
      const id = el.dataset.id;
      const gewaehlt = [...document.querySelectorAll(`input[data-aktion=zeichnung][data-id="${id}"]:checked`)].map((c) => c.value);
      el.closest('label').classList.toggle('an', el.checked);
      await figurAendern(id, { zeichnungen: gewaehlt });
      projekt.figuren.find((f) => f.id === id).zeichnungen = gewaehlt;
    }
  } catch (e) { melde(e); }
};

$('#figurenliste').onclick = async (ev) => {
  const el = ev.target.closest('[data-aktion]');
  if (!el || el.dataset.aktion === 'zeichnung') return;
  const { id } = el.dataset;
  try {
    if (el.dataset.aktion === 'waehlen') {
      await figurAendern(id, { gewaehltesBild: el.dataset.datei });
      await projektAktualisieren();
    } else if (el.dataset.aktion === 'loeschen') {
      if (!confirm('Figur mit allen Bildern und Modellen entfernen?')) return;
      await api(`/api/projekte/${projekt.slug}/figuren/${id}`, { method: 'DELETE' });
      await projektAktualisieren();
    } else if (el.dataset.aktion === 'bilder') {
      const anzahl = Number(document.querySelector(`select[data-anzahl="${id}"]`).value);
      beschaeftigt.add(id);
      zeigeFigurenTeil();
      try {
        const { fehler } = await api(`/api/projekte/${projekt.slug}/figuren/${id}/bilder`, { method: 'POST', body: JSON.stringify({ anzahl }) });
        if (fehler?.length) melde(`Nicht alle Bilder sind gelungen: ${fehler[0]}`);
      } finally {
        beschaeftigt.delete(id);
        await projektAktualisieren();
      }
    }
  } catch (e) { melde(e); }
};

$('#modellliste').onclick = async (ev) => {
  const el = ev.target.closest('[data-aktion=modell]');
  if (!el) return;
  const f = figuren().find((x) => x.id === el.dataset.id);
  if (f.modell?.status === 'fertig' && !confirm('Ein neues Modell kostet wieder Tripo-Credits. Fortfahren?')) return;
  el.disabled = true;
  try {
    await api(`/api/projekte/${projekt.slug}/figuren/${f.id}/modell`, { method: 'POST' });
  } catch (e) { melde(e); }
  await projektAktualisieren();
};

$('#neue-figur').onsubmit = async (ev) => {
  ev.preventDefault();
  try {
    await api(`/api/projekte/${projekt.slug}/figuren`, { method: 'POST', body: JSON.stringify({ name: ev.target.name.value }) });
    ev.target.reset();
    await projektAktualisieren();
  } catch (e) { melde(e); }
};

// Schritt 4
$('#neu-bauen').onclick = () => {
  if (projekt.versionen.length && !confirm('Das Spiel wird komplett neu aufgebaut (alte Versionen bleiben spielbar). Fortfahren?')) return;
  const f = figuren();
  const ohne = f.filter((x) => x.modell?.status !== 'fertig');
  if (f.length && ohne.length && !confirm(`${ohne.map((x) => x.name).join(', ')} ${ohne.length === 1 ? 'hat' : 'haben'} noch kein 3D-Modell und ${ohne.length === 1 ? 'wird' : 'werden'} aus einfachen Formen gebaut. Trotzdem starten?`)) return;
  laufStarten('neu').catch(melde);
};

$('#aendern').onsubmit = (ev) => {
  ev.preventDefault();
  laufStarten('aenderung', ev.target.wunsch.value).then(() => ev.target.reset()).catch(melde);
};

window.onbeforeunload = () => (konzeptGeaendert ? true : undefined);
window.onhashchange = () => location.hash.length > 1 && projektLaden(location.hash.slice(1)).catch(melde);

await statusLaden().catch(melde);
await listeLaden();
if (location.hash.length > 1) projektLaden(location.hash.slice(1)).catch(melde);
