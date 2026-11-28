const $ = (s) => document.querySelector(s);
let status = null;
let projekt = null;
let quelle = null; // EventSource des laufenden Auftrags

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

async function statusLaden() {
  status = await api('/api/status');
  $('#status').textContent = `Modell ${status.modell} · API-Schlüssel ${status.apiSchluessel ? '✓' : '✗'} · Claude Code ${status.claudeCli ? '✓' : '✗'}`;
  $('#hinweis-api').textContent = status.apiSchluessel
    ? `(Deckel ${status.budget.neu} $ pro neuem Spiel, ${status.budget.aenderung} $ pro Änderung)`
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

async function projektLaden(slug) {
  projekt = await api(`/api/projekte/${slug}`);
  $('#projekt').hidden = false;
  $('#projekt-name').textContent = projekt.name;
  $('#projekt-beschreibung').value = projekt.beschreibung || '';
  $('#engine').value = projekt.engine;
  $('#neu-bauen').textContent = projekt.versionen.length ? 'Spiel komplett neu bauen' : 'Spiel bauen';
  $('#aendern').hidden = !projekt.versionen.length;

  $('#kontextliste').innerHTML = projekt.kontext.map((k) => {
    const url = `/api/projekte/${projekt.slug}/kontext/${encodeURIComponent(k.datei)}`;
    const bild = /^image\//.test(k.typ) ? `<img src="${url}" alt="">` : '';
    return `<li>${bild}<a href="${url}" target="_blank">${esc(k.datei)}</a>${k.beschriftung ? `<br><small>${esc(k.beschriftung)}</small>` : ''}
      <button class="weg" data-datei="${esc(k.datei)}" title="Entfernen">×</button></li>`;
  }).join('') || '<li class="hinweis">Noch nichts hochgeladen</li>';

  $('#versionen').innerHTML = [...projekt.versionen].reverse().map((v) => {
    const url = `/spiel/${projekt.slug}/v${v.nummer}/`;
    const kosten = v.kostenUsd != null ? ` · ${v.modus === 'abo' ? 'Abo (Richtwert ' : ''}${v.kostenUsd.toFixed(2)} $${v.modus === 'abo' ? ')' : ''}` : '';
    return `<li>
      ${v.screenshot ? `<a href="${url}" target="_blank"><img src="${url}_screenshot.png" alt="Screenshot v${v.nummer}"></a>` : '<span></span>'}
      <div><a class="spielen" href="${url}" target="_blank">▶ v${v.nummer} spielen</a>
      <small>${new Date(v.erstellt).toLocaleString('de-AT')} · ${v.art === 'neu' ? 'neu gebaut' : 'Änderung'} · ${v.modus === 'api' ? 'API' : 'Abo'}${kosten}${v.agentErfolg ? '' : ' · ⚠ Agent nicht ganz fertig'}${v.testOk === false ? ' · ⚠ Browser-Test nicht bestanden' : ''}</small>
      ${v.wunsch ? `<p>„${esc(v.wunsch)}“</p>` : ''}
      ${v.zusammenfassung ? `<details><summary>Was Claude gemacht hat</summary><p>${esc(v.zusammenfassung)}</p></details>` : ''}</div>
    </li>`;
  }).join('') || '<li class="hinweis">Noch keine Version</li>';

  if (projekt.aktiverLauf) laufVerfolgen(projekt.aktiverLauf.id);
  else knoepfe(false);
  listeLaden();
}

function knoepfe(laeuft) {
  $('#neu-bauen').disabled = laeuft;
  $('#aendern button').disabled = laeuft;
  $('#abbrechen').hidden = !laeuft;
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
  };
}

async function laufStarten(art, wunsch) {
  const modus = document.querySelector('input[name=modus]:checked')?.value;
  if (!modus) return melde('Bitte API-Guthaben oder Claude-Abo wählen.');
  const lauf = await api(`/api/projekte/${projekt.slug}/laeufe`, { method: 'POST', body: JSON.stringify({ art, modus, wunsch }) });
  laufVerfolgen(lauf.id);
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

$('#neu-bauen').onclick = () => {
  if (projekt.versionen.length && !confirm('Das Spiel wird komplett neu aufgebaut (alte Versionen bleiben spielbar). Fortfahren?')) return;
  laufStarten('neu').catch(melde);
};

$('#aendern').onsubmit = (ev) => {
  ev.preventDefault();
  laufStarten('aenderung', ev.target.wunsch.value).then(() => ev.target.reset()).catch(melde);
};

window.onhashchange = () => location.hash.length > 1 && projektLaden(location.hash.slice(1)).catch(melde);

await statusLaden().catch(melde);
await listeLaden();
if (location.hash.length > 1) projektLaden(location.hash.slice(1)).catch(melde);
