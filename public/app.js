const $ = (s, wurzel = document) => wurzel.querySelector(s);
let status = null;
let projekt = null;
let quelle = null; // EventSource des laufenden Auftrags
let laeuft = false;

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
const ROLLEN_TEXT = { heldin: 'Heldin/Held', verfolger: 'Verfolger', gegner: 'Gegner', freund: 'Freund', sammelobjekt: 'Sammelobjekt', wurfobjekt: 'Wurfobjekt', hindernis: 'Hindernis', deko: 'Deko' };
const FORMEN_TEXT = { zweibeiner: 'Zweibeiner', vierbeiner: 'Vierbeiner', schwimmer: 'Schwimmer', flieger: 'Flieger', ding: 'Gegenstand' };
const ARTEN_TEXT = { konzept: 'Konzept', bilder: 'Figurenbilder', modelle: '3D-Modelle', neu: 'Spiel bauen', aenderung: 'Änderung' };

const figurUrl = (id, datei) => `/api/projekte/${projekt.slug}/figuren/${id}/${encodeURIComponent(datei)}`;
const kontextUrl = (datei) => `/api/projekte/${projekt.slug}/kontext/${encodeURIComponent(datei)}`;

async function statusLaden() {
  status = await api('/api/status');
  const h = (ok) => (ok ? '✓' : '✗');
  $('#status').textContent = `Claude ${status.modell} · API-Schlüssel ${h(status.apiSchluessel)} · Claude Code ${h(status.claudeCli)} · Nano Banana ${h(status.bildSchluessel)} · Meshy ${h(status.meshySchluessel)}`;
  $('#hinweis-api').textContent = status.apiSchluessel
    ? `(Deckel ${status.budget.konzept} $ Konzept, ${status.budget.neu} $ neues Spiel, ${status.budget.aenderung} $ Änderung)`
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

function schritteZeigen() {
  const f = projekt.figuren;
  const schritte = [
    ['Kontext', projekt.kontext.length > 0],
    ['Konzept', Boolean(projekt.konzept)],
    ['Figurenbilder', f.length > 0 && f.every((x) => x.gewaehlt)],
    ['3D-Modelle', f.length > 0 && f.every((x) => x.modell)],
    ['Spiel', projekt.versionen.length > 0],
  ];
  $('#schritte').innerHTML = schritte.map(([name, ok], i) => `<li class="${ok ? 'ok' : ''}"><span>${ok ? '✓' : i + 1}</span>${name}</li>`).join('');
}

async function projektLaden(slug) {
  projekt = await api(`/api/projekte/${slug}`);
  $('#projekt').hidden = false;
  $('#projekt-name').textContent = projekt.name;
  $('#projekt-beschreibung').value = projekt.beschreibung || '';
  $('#engine').value = projekt.engine;
  $('#neu-bauen').textContent = projekt.versionen.length ? 'Spiel komplett neu bauen' : 'Spiel bauen';
  $('#aendern').hidden = !projekt.versionen.length;
  schritteZeigen();

  $('#kontextliste').innerHTML = projekt.kontext.map((k) => {
    const url = kontextUrl(k.datei);
    const bild = /^image\//.test(k.typ) ? `<img src="${url}" alt="">` : '';
    return `<li>${bild}<a href="${url}" target="_blank">${esc(k.datei)}</a>${k.beschriftung ? `<br><small>${esc(k.beschriftung)}</small>` : ''}
      <button class="weg" data-datei="${esc(k.datei)}" title="Entfernen">×</button></li>`;
  }).join('') || '<li class="hinweis">Noch nichts hochgeladen</li>';

  await konzeptZeigen();
  figurenZeigen();

  const mitModell = projekt.figuren.filter((f) => f.modell).length;
  $('#spiel-hinweis').textContent = `Claude programmiert das Spiel ${projekt.konzept ? 'nach dem ausgearbeiteten Konzept' : 'direkt aus dem Kontext (noch kein ausgearbeitetes Konzept)'}`
    + `${mitModell ? ` und verwendet ${mitModell} 3D-Modell${mitModell === 1 ? '' : 'e'} aus Schritt 3` : ''}. Ein neues Spiel dauert etwa 10–30 Minuten.`;

  $('#versionen').innerHTML = [...projekt.versionen].reverse().map((v) => {
    const url = `/spiel/${projekt.slug}/v${v.nummer}/`;
    const kosten = v.kostenUsd != null ? ` · ${v.modus === 'abo' ? 'Abo (Richtwert ' : ''}${v.kostenUsd.toFixed(2)} $${v.modus === 'abo' ? ')' : ''}` : '';
    return `<li>
      ${v.screenshot ? `<a href="${url}" target="_blank"><img src="${url}_screenshot.png" alt="Screenshot v${v.nummer}"></a>` : '<span></span>'}
      <div><a class="spielen" href="${url}" target="_blank">▶ v${v.nummer} spielen</a>
      <small>${new Date(v.erstellt).toLocaleString('de-AT')} · ${v.art === 'neu' ? 'neu gebaut' : 'Änderung'} · ${v.modus === 'api' ? 'API' : 'Abo'}${kosten}${v.modelle?.length ? ` · ${v.modelle.length} 3D-Modell(e)` : ''}${v.agentErfolg ? '' : ' · ⚠ Agent nicht ganz fertig'}${v.testOk === false ? ' · ⚠ Browser-Test nicht bestanden' : ''}</small>
      ${v.wunsch ? `<p>„${esc(v.wunsch)}“</p>` : ''}
      ${v.zusammenfassung ? `<details><summary>Was Claude gemacht hat</summary><p>${esc(v.zusammenfassung)}</p></details>` : ''}</div>
    </li>`;
  }).join('') || '<li class="hinweis">Noch keine Version</li>';

  if (projekt.aktiverLauf) laufVerfolgen(projekt.aktiverLauf.id, projekt.aktiverLauf.art);
  else knoepfe(false);
  listeLaden();
}

async function konzeptZeigen() {
  const { text } = await api(`/api/projekte/${projekt.slug}/konzept`);
  const k = projekt.konzept;
  $('#konzept-bereich').hidden = !text;
  if (document.activeElement !== $('#konzept-text')) $('#konzept-text').value = text;
  $('#konzept-starten').textContent = text ? 'Konzept neu ausarbeiten' : 'Konzept ausarbeiten';
  $('#konzept-info').textContent = k
    ? `· ${new Date(k.erstellt).toLocaleString('de-AT')}${k.kostenUsd != null ? ` · ${k.modus === 'abo' ? 'Abo, Richtwert ' : ''}${k.kostenUsd.toFixed(2)} $` : ''}${k.vonHandGeaendert ? ' · von dir überarbeitet' : ''}`
    : '';
}

function figurenZeigen() {
  const f = projekt.figuren;
  $('#figuren-info').textContent = f.length ? `· ${f.filter((x) => x.gewaehlt).length}/${f.length} mit Bild · ${f.filter((x) => x.modell).length}/${f.length} mit 3D-Modell` : '';
  const vorlagenAuswahl = projekt.kontext.filter((k) => /^image\//.test(k.typ) || /\.pdf$/i.test(k.datei));
  $('#figurenliste').innerHTML = f.map((fig) => {
    const vorlagen = vorlagenAuswahl.map((k) => `<label class="vorlage ${fig.vorlagen.includes(k.datei) ? 'an' : ''}" title="${esc(k.datei)}">
        <input type="checkbox" data-feld="vorlage" value="${esc(k.datei)}" ${fig.vorlagen.includes(k.datei) ? 'checked' : ''}>
        ${/^image\//.test(k.typ) ? `<img src="${kontextUrl(k.datei)}" alt="">` : `<span class="pdf">PDF</span>`}
        <small>${esc(k.beschriftung || k.datei)}</small></label>`).join('') || '<small>Keine Bilder im Kontext</small>';
    const bilder = fig.bilder.map((b) => `<figure class="${fig.gewaehlt === b.datei ? 'gewaehlt' : ''}">
        <img src="${figurUrl(fig.id, b.datei)}?${encodeURIComponent(b.erstellt)}" alt="" data-aktion="waehlen" data-datei="${esc(b.datei)}" title="${b.wunsch ? `Wunsch: ${esc(b.wunsch)}` : 'Klicken zum Auswählen'}">
        <button class="weg" data-aktion="bild-weg" data-datei="${esc(b.datei)}" title="Bild löschen">×</button>
        ${fig.gewaehlt === b.datei ? '<figcaption>gewählt</figcaption>' : ''}</figure>`).join('');
    const m = fig.modell;
    const modellVeraltet = m && fig.gewaehlt && m.ausBild !== fig.gewaehlt;
    return `<li class="figur" data-id="${fig.id}">
      <div class="figur-kopf">
        <input data-feld="name" value="${esc(fig.name)}" aria-label="Name">
        <select data-feld="rolle">${status.rollen.map((r) => `<option value="${r}" ${fig.rolle === r ? 'selected' : ''}>${ROLLEN_TEXT[r] || r}</option>`).join('')}</select>
        <select data-feld="form">${status.formen.map((r) => `<option value="${r}" ${fig.form === r ? 'selected' : ''}>${FORMEN_TEXT[r] || r}</option>`).join('')}</select>
        <button class="leise" data-aktion="figur-weg" title="Figur entfernen">Entfernen</button>
      </div>
      ${fig.ausKonzeptEntfernt ? '<p class="warn">Diese Figur steht nicht mehr im Konzept. Sie bleibt, weil sie schon Bilder hat.</p>' : ''}
      <textarea data-feld="beschreibung" rows="2" placeholder="Aussehen (Farben, Formen, Merkmale) – hilft Nano Banana">${esc(fig.beschreibung)}</textarea>
      ${fig.verhalten ? `<small>Im Spiel: ${esc(fig.verhalten)}</small>` : ''}
      <div class="figur-spalten">
        <div><h4>Vorlagen</h4><div class="vorlagen">${vorlagen}</div></div>
        <div><h4>Figurenbilder (Nano Banana)</h4>
          <div class="bilder">${bilder || '<small>Noch kein Bild</small>'}</div>
          <div class="mini-form">
            <input data-feld="bildwunsch" placeholder="Optional: Wunsch, z. B. „größere Ohren“">
            <button data-aktion="bild" ${status.bildSchluessel ? '' : 'disabled title="GEMINI_API_KEY fehlt in .env"'}>${fig.bilder.length ? 'Neues Bild' : 'Bild erzeugen'}</button>
          </div></div>
        <div><h4>3D-Modell (Meshy)</h4>
          ${m ? `<model-viewer src="${figurUrl(fig.id, m.datei)}?${encodeURIComponent(m.erstellt)}" ${m.vorschau ? `poster="${figurUrl(fig.id, m.vorschau)}"` : ''} camera-controls auto-rotate shadow-intensity="1" alt="3D-Modell ${esc(fig.name)}"></model-viewer>
            <small>${new Date(m.erstellt).toLocaleString('de-AT')}${m.credits != null ? ` · ${m.credits} Credits` : ''}</small>` : '<small>Noch kein Modell</small>'}
          ${modellVeraltet ? '<p class="warn">Das Modell stammt von einem anderen Bild als dem gewählten.</p>' : ''}
          <div class="mini-form"><button data-aktion="modell" ${fig.gewaehlt && status.meshySchluessel ? '' : `disabled title="${status.meshySchluessel ? 'Zuerst ein Bild wählen' : 'MESHY_API_KEY fehlt in .env'}"`}>${m ? '3D-Modell neu erstellen' : '3D-Modell erstellen'}</button></div>
        </div>
      </div>
    </li>`;
  }).join('') || '<li class="hinweis">Noch keine Figuren. Arbeite zuerst das Konzept aus (Schritt 2) oder füge Figuren von Hand hinzu.</li>';
  $('#alle-bilder').disabled = laeuft || !status.bildSchluessel || !f.some((x) => !x.bilder.length);
  $('#alle-modelle').disabled = laeuft || !status.meshySchluessel || !f.some((x) => x.gewaehlt && !x.modell);
  $('#alle-bilder').title = status.bildSchluessel ? '' : 'GEMINI_API_KEY fehlt in .env';
  $('#alle-modelle').title = status.meshySchluessel ? '' : 'MESHY_API_KEY fehlt in .env';
  for (const b of document.querySelectorAll('#figurenliste button[data-aktion=bild], #figurenliste button[data-aktion=modell]')) {
    if (laeuft) b.disabled = true;
  }
}

function knoepfe(an) {
  laeuft = an;
  for (const b of [$('#neu-bauen'), $('#aendern button'), $('#konzept-starten')]) b.disabled = an;
  $('#abbrechen').hidden = !an;
  if (projekt) figurenZeigen();
}

function laufVerfolgen(id, art) {
  quelle?.close();
  $('#lauf-karte').hidden = false;
  $('#protokoll').innerHTML = '';
  $('#lauf-art').textContent = ARTEN_TEXT[art] || art || '';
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
      projektLaden(projekt.slug);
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
    // neue Bilder/Modelle gleich anzeigen, wenn gerade niemand in der Figurenliste tippt
    if (e.art === 'bild' && !$('#figurenliste').contains(document.activeElement)) {
      api(`/api/projekte/${projekt.slug}`).then((p) => { projekt = p; figurenZeigen(); schritteZeigen(); }).catch(() => {});
    }
  };
}

async function laufStarten(art, { wunsch, figuren } = {}) {
  const modus = document.querySelector('input[name=modus]:checked')?.value;
  if (['konzept', 'neu', 'aenderung'].includes(art) && !modus) return melde('Bitte API-Guthaben oder Claude-Abo wählen.');
  const lauf = await api(`/api/projekte/${projekt.slug}/laeufe`, { method: 'POST', body: JSON.stringify({ art, modus, wunsch, figuren }) });
  laufVerfolgen(lauf.id, art);
  $('#lauf-karte').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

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
  const form = new FormData();
  const dateien = ev.target.dateien.files;
  if (!dateien.length) return melde('Bitte Dateien auswählen.');
  for (const d of dateien) {
    form.append('dateien', d);
    form.append('beschriftung', ev.target.beschriftung.value);
  }
  try {
    await api(`/api/projekte/${projekt.slug}/kontext`, { method: 'POST', body: form });
    ev.target.reset();
    projektLaden(projekt.slug);
  } catch (e) { melde(e); }
};

$('#kontextliste').onclick = async (ev) => {
  const datei = ev.target.dataset?.datei;
  if (!datei || !confirm(`${datei} entfernen?`)) return;
  await api(`/api/projekte/${projekt.slug}/kontext/${encodeURIComponent(datei)}`, { method: 'DELETE' }).catch(melde);
  projektLaden(projekt.slug);
};

$('#projekt-beschreibung').onchange = (ev) => api(`/api/projekte/${projekt.slug}`, { method: 'PATCH', body: JSON.stringify({ beschreibung: ev.target.value }) }).catch(melde);
$('#engine').onchange = (ev) => api(`/api/projekte/${projekt.slug}`, { method: 'PATCH', body: JSON.stringify({ engine: ev.target.value }) }).catch(melde);

// Schritt 2: Konzept
$('#konzept-form').onsubmit = (ev) => {
  ev.preventDefault();
  if (projekt.konzept && !confirm('Das Konzept wird neu ausgearbeitet. Claude behält deine Änderungen im Text bei, soweit möglich. Fortfahren?')) return;
  laufStarten('konzept', { wunsch: ev.target.hinweis.value }).then(() => ev.target.reset()).catch(melde);
};
$('#konzept-speichern').onclick = async () => {
  try {
    projekt = { ...projekt, ...(await api(`/api/projekte/${projekt.slug}/konzept`, { method: 'PUT', body: JSON.stringify({ text: $('#konzept-text').value }) })) };
    $('#konzept-gespeichert').textContent = `Gespeichert ${new Date().toLocaleTimeString('de-AT')}`;
  } catch (e) { melde(e); }
};

// Schritt 3: Figuren
$('#alle-bilder').onclick = () => laufStarten('bilder').catch(melde);
$('#alle-modelle').onclick = () => laufStarten('modelle').catch(melde);

$('#neue-figur').onsubmit = async (ev) => {
  ev.preventDefault();
  try {
    await api(`/api/projekte/${projekt.slug}/figuren`, { method: 'POST', body: JSON.stringify({ name: ev.target.name.value }) });
    ev.target.reset();
    projektLaden(projekt.slug);
  } catch (e) { melde(e); }
};

async function figurAendern(id, felder) {
  const p = await api(`/api/projekte/${projekt.slug}/figuren/${id}`, { method: 'PATCH', body: JSON.stringify(felder) });
  projekt = { ...projekt, ...p };
}

$('#figurenliste').onchange = async (ev) => {
  const li = ev.target.closest('li.figur');
  const feld = ev.target.dataset.feld;
  if (!li || !feld || feld === 'bildwunsch') return;
  try {
    if (feld === 'vorlage') {
      const vorlagen = [...li.querySelectorAll('input[data-feld=vorlage]:checked')].map((i) => i.value);
      await figurAendern(li.dataset.id, { vorlagen });
      ev.target.closest('label')?.classList.toggle('an', ev.target.checked);
    } else {
      await figurAendern(li.dataset.id, { [feld]: ev.target.value });
    }
  } catch (e) { melde(e); }
};

$('#figurenliste').onclick = async (ev) => {
  const aktion = ev.target.dataset?.aktion;
  const li = ev.target.closest('li.figur');
  if (!aktion || !li) return;
  const id = li.dataset.id;
  const fig = projekt.figuren.find((f) => f.id === id);
  try {
    if (aktion === 'waehlen') {
      await figurAendern(id, { gewaehlt: ev.target.dataset.datei });
      figurenZeigen(); schritteZeigen();
    } else if (aktion === 'bild-weg') {
      if (!confirm('Dieses Bild löschen?')) return;
      await api(`/api/projekte/${projekt.slug}/figuren/${id}/bilder/${encodeURIComponent(ev.target.dataset.datei)}`, { method: 'DELETE' });
      projektLaden(projekt.slug);
    } else if (aktion === 'figur-weg') {
      if (!confirm(`${fig.name} mit allen Bildern und dem 3D-Modell entfernen?`)) return;
      await api(`/api/projekte/${projekt.slug}/figuren/${id}`, { method: 'DELETE' });
      projektLaden(projekt.slug);
    } else if (aktion === 'bild') {
      await laufStarten('bilder', { figuren: [id], wunsch: $('input[data-feld=bildwunsch]', li).value });
    } else if (aktion === 'modell') {
      if (fig.modell && !confirm('Das 3D-Modell wird neu erstellt (kostet erneut Meshy-Credits). Fortfahren?')) return;
      await laufStarten('modelle', { figuren: [id] });
    }
  } catch (e) { melde(e); }
};

// Schritt 4: Spiel
$('#neu-bauen').onclick = () => {
  if (projekt.versionen.length && !confirm('Das Spiel wird komplett neu aufgebaut (alte Versionen bleiben spielbar). Fortfahren?')) return;
  laufStarten('neu').catch(melde);
};

$('#aendern').onsubmit = (ev) => {
  ev.preventDefault();
  laufStarten('aenderung', { wunsch: ev.target.wunsch.value }).then(() => ev.target.reset()).catch(melde);
};

window.onhashchange = () => location.hash.length > 1 && projektLaden(location.hash.slice(1)).catch(melde);

await statusLaden().catch(melde);
await listeLaden();
if (location.hash.length > 1) projektLaden(location.hash.slice(1)).catch(melde);
