'use strict';
/*
 * Rubrica dei dispositivi nella scheda "Offri assistenza": elenco per cliente/gruppo, ricerca,
 * stato in linea, recenti, aggiunta/modifica/eliminazione, importa/esporta.
 * I dati restano sul PC (main process); qui arrivano senza password.
 */
(function () {
  const $ = (s) => document.querySelector(s);
  const TA = window.Yondesk;
  let api = null, data = { devices: [], recents: [], groups: [], canSavePass: false }, online = new Set(), editing = null, timer = null;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function ago(t) {
    if (!t) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'ora'; if (m < 60) return m + ' min fa';
    const h = Math.round(m / 60); if (h < 24) return h + ' h fa';
    return new Date(t).toLocaleDateString('it-IT');
  }

  async function refresh() {
    data = await window.agent.book.list();
    render();
    askPresence();
  }

  function search(q) {
    const s = q.trim().toLowerCase(), digits = s.replace(/\D/g, '');
    return data.devices.filter(x => !s || x.name.toLowerCase().includes(s) || x.group.toLowerCase().includes(s) ||
      x.notes.toLowerCase().includes(s) || (digits.length >= 2 && x.id.includes(digits)))
      .sort((a, b) => (!a.group - !b.group) || a.group.localeCompare(b.group, 'it') || a.name.localeCompare(b.name, 'it'));
  }

  function connectEntry(x) {
    if (x.hasPass) window.agent.book.pass(x.key).then(p => p ? api.connect(x.id, p, x.name) : api.fill(x.id));
    else api.fill(x.id);
  }

  function render() {
    const list = $('#bk-list'); list.textContent = '';
    const items = search($('#bk-q').value);
    if (!items.length) list.appendChild(el('div', 'bk-empty', data.devices.length ? 'Nessun dispositivo trovato' : 'Nessun dispositivo salvato. Premi ＋ per aggiungerne uno.'));
    let group = null;
    for (const x of items) {
      if (x.group !== group) { group = x.group; list.appendChild(el('div', 'bk-group', group || 'Senza gruppo')); }
      const r = el('div', 'bk'); r.dataset.id = x.id;
      const dot = el('span', 'on-dot' + (online.has(x.id) ? ' on' : '')); dot.title = online.has(x.id) ? 'In linea' : 'Non in linea';
      const meta = el('div', 'meta');
      meta.appendChild(el('div', 'nm', x.name));
      meta.appendChild(el('div', 'sub', TA.formatId(x.id) + (x.hasPass ? ' · 🔑' : '') + (x.lastUsed ? ' · ' + ago(x.lastUsed) : '') + (x.notes ? ' · ' + x.notes : '')));
      if (x.notes) meta.title = x.notes;
      const go = el('button', 'go', 'Connetti'); go.onclick = () => connectEntry(x);
      const ed = el('button', null, '✎'); ed.title = 'Modifica'; ed.onclick = () => edit(x);
      const del = el('button', null, '🗑'); del.title = 'Elimina';
      del.onclick = async () => {
        if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Elimina?'; setTimeout(() => { del.dataset.sure = ''; del.textContent = '🗑'; }, 3000); return; }
        await window.agent.book.remove(x.key); refresh();
      };
      r.append(dot, meta, go, ed, del);
      list.appendChild(r);
    }
    // recenti (solo quelli non già in rubrica)
    const saved = new Set(data.devices.map(x => x.id));
    const rec = data.recents.filter(x => !saved.has(x.id)).slice(0, 8);
    $('#rc-card').style.display = rec.length ? 'block' : 'none';
    const rl = $('#rc-list'); rl.textContent = '';
    for (const x of rec) {
      const r = el('div', 'bk');
      r.append(el('span', 'on-dot' + (online.has(x.id) ? ' on' : '')));
      const meta = el('div', 'meta'); meta.append(el('div', 'nm', TA.formatId(x.id)), el('div', 'sub', ago(x.when)));
      const go = el('button', 'go', 'Connetti'); go.onclick = () => api.fill(x.id);
      const sv = el('button', null, '★ Salva'); sv.onclick = () => edit({ id: x.id });
      r.append(meta, go, sv); rl.appendChild(r);
    }
  }

  function askPresence() {
    const ids = [...new Set([...data.devices.map(x => x.id), ...data.recents.map(x => x.id)])];
    if (ids.length && api) api.presence(ids.slice(0, 300));
  }
  function setOnline(ids) { online = new Set(ids); render(); }

  function edit(x) {
    editing = x && x.key ? x : null;
    $('#bk-title').textContent = editing ? 'Modifica dispositivo' : 'Nuovo dispositivo';
    $('#bk-name').value = (x && x.name) || '';
    $('#bk-id').value = x && x.id ? TA.formatId(x.id) : '';
    $('#bk-group').value = (x && x.group) || '';
    $('#bk-notes').value = (x && x.notes) || '';
    $('#bk-pass').value = '';
    $('#bk-pass').disabled = !data.canSavePass;
    $('#bk-pass-note').textContent = data.canSavePass ? 'Cifrata con la chiave del sistema operativo e salvata solo su questo computer.' : 'Su questo sistema non è disponibile la cifratura: la password non si può salvare.';
    $('#bk-clear-row').style.display = editing && editing.hasPass ? 'flex' : 'none';
    $('#bk-clear').checked = false;
    $('#bk-err').textContent = '';
    const dl = $('#bk-groups'); dl.textContent = '';
    data.groups.forEach(g => { const o = document.createElement('option'); o.value = g; dl.appendChild(o); });
    $('#bk-dlg').showModal();
    (x && x.id ? $('#bk-name') : $('#bk-id')).focus();
  }

  async function save() {
    const entry = { key: editing ? editing.key : undefined, id: $('#bk-id').value, name: $('#bk-name').value, group: $('#bk-group').value, notes: $('#bk-notes').value };
    if ($('#bk-clear').checked) entry.clearPass = true; else if ($('#bk-pass').value) entry.pass = $('#bk-pass').value;
    try { await window.agent.book.save(entry); }
    catch (e) { $('#bk-err').textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); return; }
    $('#bk-dlg').close(); refresh();
  }

  function init(o) {
    api = o;
    $('#bk-q').oninput = render;
    $('#bk-add').onclick = () => edit(null);
    $('#bk-cancel').onclick = () => $('#bk-dlg').close();
    $('#bk-ok').onclick = save;
    $('#bk-dlg').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); save(); } });
    $('#bk-export').onclick = async () => { const p = await window.agent.book.exportFile(); if (p) flash('#bk-export', 'Esportata'); };
    $('#bk-import').onclick = async () => {
      try { const r = await window.agent.book.importFile(); if (r) { flash('#bk-import', `${r.added} nuovi, ${r.updated} aggiornati`); refresh(); } }
      catch { flash('#bk-import', 'File non valido'); }
    };
    // stato in linea aggiornato ogni 30 s mentre la scheda operatore è aperta
    clearInterval(timer);
    timer = setInterval(() => { if ($('#pane-operator').style.display !== 'none') askPresence(); }, 30000);
    document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => { if (t.dataset.pane === 'operator') askPresence(); }));
    refresh();
  }
  function flash(sel, txt) { const b = $(sel), o = b.textContent; b.textContent = txt; setTimeout(() => { b.textContent = o; }, 2500); }

  window.YondeskBook = { init, refresh, setOnline, edit };
})();
