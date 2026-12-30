'use strict';
/*
 * Rubrica dei dispositivi nella scheda "Offri assistenza": cartelle annidate (gruppi, sottogruppi,
 * clienti) con i PC dentro, PC in linea anche per cartella, ricerca con percorso, trascinamento,
 * recenti, aggiunta/modifica/eliminazione, importa/esporta.
 * I dati restano sul PC (main process); qui arrivano senza password.
 */
(function () {
  const $ = (s) => document.querySelector(s);
  const TA = window.Yondesk, BT = window.YondeskBookTree;
  const CLOSED_KEY = 'yondesk.rubrica.chiuse';
  const DRAG = 'text/x-yondesk-rubrica';
  let api = null, data = { devices: [], folders: [], recents: [], canSavePass: false }, online = new Set();
  let fmap = new Map(), editing = null, editingFolder = null, timer = null;
  let closed = loadClosed(); // cartelle chiuse dall'utente: tutte le altre restano aperte

  function loadClosed() { try { const a = JSON.parse(localStorage.getItem(CLOSED_KEY) || '[]'); return new Set(Array.isArray(a) ? a : []); } catch { return new Set(); } }
  function saveClosed() { try { localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed])); } catch {} }
  function openFolder(key) { if (key && closed.delete(key)) saveClosed(); }

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const errText = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  function ago(t) {
    if (!t) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'ora'; if (m < 60) return m + ' min fa';
    const h = Math.round(m / 60); if (h < 24) return h + ' h fa';
    return new Date(t).toLocaleDateString('it-IT');
  }
  function message(t) { const m = $('#bk-msg'); m.textContent = t; clearTimeout(message.t); message.t = setTimeout(() => { m.textContent = ''; }, 4000); }

  async function refresh() {
    data = await window.agent.book.list();
    fmap = BT.index(data.folders);
    render();
    askPresence();
  }

  function connectEntry(x) {
    if (x.hasPass) window.agent.book.pass(x.key).then(p => p ? api.connect(x.id, p, x.name) : api.fill(x.id));
    else api.fill(x.id);
  }

  /* Elimina con conferma: primo clic "Elimina?", secondo clic entro 3 s */
  function twoClick(btn, label, fn) {
    btn.onclick = async () => {
      if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Elimina?'; setTimeout(() => { btn.dataset.sure = ''; btn.textContent = label; }, 3000); return; }
      try { await fn(); } catch (e) { message(errText(e)); }
      refresh();
    };
  }

  /* ---------- trascinamento: PC e cartelle dentro una cartella ('' = livello principale) ---------- */
  function draggable(node, kind, key) {
    node.draggable = true;
    node.addEventListener('dragstart', (e) => { e.dataTransfer.setData(DRAG, JSON.stringify({ kind, key })); e.dataTransfer.effectAllowed = 'move'; node.classList.add('dragging'); });
    node.addEventListener('dragend', () => node.classList.remove('dragging'));
  }
  function dropTarget(node, folderKey) {
    node.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || ![...e.dataTransfer.types].includes(DRAG)) return;
      e.preventDefault(); e.stopPropagation(); node.classList.add('drop');
    });
    node.addEventListener('dragleave', (e) => { if (e.target === node) node.classList.remove('drop'); });
    node.addEventListener('drop', async (e) => {
      if (!e.dataTransfer || ![...e.dataTransfer.types].includes(DRAG)) return;
      e.preventDefault(); e.stopPropagation(); node.classList.remove('drop');
      let m; try { m = JSON.parse(e.dataTransfer.getData(DRAG)); } catch { return; }
      if (!m || (m.kind === 'folder' && m.key === folderKey)) return;
      try { await window.agent.book.move({ kind: m.kind, key: m.key, to: folderKey }); openFolder(folderKey); }
      catch (err) { message(errText(err)); }
      refresh();
    });
  }

  /* ---------- righe ---------- */
  function deviceRow(x, depth, path) {
    const r = el('div', 'bk'); r.dataset.id = x.id; r.dataset.key = x.key; r.dataset.folder = x.folder || '';
    r.style.marginLeft = (depth * 14) + 'px';
    const dot = el('span', 'on-dot' + (online.has(x.id) ? ' on' : '')); dot.title = online.has(x.id) ? 'In linea' : 'Non in linea';
    const meta = el('div', 'meta');
    meta.appendChild(el('div', 'nm', x.name));
    const sub = [path, TA.formatId(x.id), x.hasPass ? '🔑' : '', x.lastUsed ? ago(x.lastUsed) : '', x.notes].filter(Boolean).join(' · ');
    meta.appendChild(el('div', 'sub', sub));
    meta.title = sub; // testo intero, anche quando la riga è troncata
    const go = el('button', 'go', 'Connetti'); go.onclick = () => connectEntry(x);
    const ed = el('button', null, '✎'); ed.title = 'Modifica'; ed.onclick = () => edit(x);
    const del = el('button', null, '🗑'); del.title = 'Elimina';
    twoClick(del, '🗑', () => window.agent.book.remove(x.key));
    r.append(dot, meta, go, ed, del);
    draggable(r, 'device', x.key);
    dropTarget(r, x.folder || ''); // lasciare un elemento su un PC lo mette nella stessa cartella
    return r;
  }

  function folderRow(f, depth, cnt) {
    const isClosed = closed.has(f.key);
    const r = el('div', 'bk-f' + (isClosed ? ' closed' : '')); r.dataset.key = f.key; r.dataset.path = BT.pathText(fmap, f.key);
    r.style.marginLeft = (depth * 14) + 'px';
    const toggle = () => { if (closed.has(f.key)) closed.delete(f.key); else closed.add(f.key); saveClosed(); render(); };
    const tg = el('button', 'tg', isClosed ? '▸' : '▾'); tg.title = isClosed ? 'Apri' : 'Chiudi'; tg.onclick = toggle;
    const dot = el('span', 'on-dot' + (cnt.online ? ' on' : '')); dot.title = cnt.online ? cnt.online + ' in linea' : 'Nessun PC in linea';
    const meta = el('div', 'meta'); meta.onclick = toggle;
    meta.appendChild(el('div', 'nm', f.name));
    const sub = [cnt.total === 1 ? '1 PC' : cnt.total + ' PC', cnt.online ? cnt.online + ' in linea' : '', f.notes].filter(Boolean).join(' · ');
    meta.appendChild(el('div', 'sub', sub));
    if (f.notes) meta.title = f.notes;
    const acts = el('div', 'acts');
    const addPc = el('button', null, '＋'); addPc.title = 'Aggiungi un PC in questa cartella'; addPc.onclick = () => edit({ folder: f.key });
    const addSub = el('button', null, '📁＋'); addSub.title = 'Nuova sottocartella'; addSub.onclick = () => editFolder({ parent: f.key });
    const ed = el('button', null, '✎'); ed.title = 'Modifica cartella'; ed.onclick = () => editFolder(f);
    const del = el('button', null, '🗑'); del.title = 'Elimina cartella: il contenuto sale di un livello';
    twoClick(del, '🗑', () => window.agent.book.folderDelete(f.key));
    acts.append(addPc, addSub, ed, del);
    r.append(tg, dot, meta, acts);
    draggable(r, 'folder', f.key);
    dropTarget(r, f.key);
    return r;
  }

  function render() {
    const list = $('#bk-list'); list.textContent = '';
    const q = $('#bk-q').value.trim();
    if (q) { // ricerca: elenco semplice con il percorso di ogni PC
      const items = BT.filter(data.devices, data.folders, q);
      if (!items.length) list.appendChild(el('div', 'bk-empty', 'Nessun dispositivo trovato'));
      for (const it of items) list.appendChild(deviceRow(it.device, 0, it.path.join(BT.SEP)));
    } else {
      if (!data.devices.length && !data.folders.length) list.appendChild(el('div', 'bk-empty', 'Rubrica vuota. Premi ＋ per aggiungere un PC o 📁＋ per creare una cartella (gruppo, cliente…).'));
      const kids = BT.children(data.folders), cnt = BT.counts(data.folders, data.devices, online);
      const inFolder = new Map();
      for (const d of data.devices) {
        const k = d.folder && fmap.has(d.folder) ? d.folder : '';
        if (!inFolder.has(k)) inFolder.set(k, []);
        inFolder.get(k).push(d);
      }
      for (const arr of inFolder.values()) arr.sort((a, b) => a.name.localeCompare(b.name, 'it'));
      const walk = (key, depth) => {
        for (const f of kids.get(key) || []) {
          list.appendChild(folderRow(f, depth, cnt.get(f.key)));
          if (closed.has(f.key)) continue;
          walk(f.key, depth + 1); // prima le sottocartelle, poi i PC della cartella
          for (const d of inFolder.get(f.key) || []) list.appendChild(deviceRow(d, depth + 1));
        }
      };
      walk('', 0);
      const loose = inFolder.get('') || [];
      if (loose.length && data.folders.length) { const h = el('div', 'bk-group', 'Senza cartella'); dropTarget(h, ''); list.appendChild(h); }
      for (const d of loose) list.appendChild(deviceRow(d, 0));
    }
    renderRecents();
  }

  function renderRecents() { // solo quelli non già in rubrica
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

  /* ---------- modulo del PC ---------- */
  function fillPaths() {
    const dl = $('#bk-folders'); dl.textContent = '';
    for (const f of BT.flat(data.folders)) { const o = document.createElement('option'); o.value = f.path; dl.appendChild(o); }
  }
  function edit(x) {
    editing = x && x.key ? x : null;
    $('#bk-title').textContent = editing ? 'Modifica dispositivo' : 'Nuovo dispositivo';
    $('#bk-name').value = (x && x.name) || '';
    $('#bk-id').value = x && x.id ? TA.formatId(x.id) : '';
    $('#bk-folder').value = x && x.folder && fmap.has(x.folder) ? BT.pathText(fmap, x.folder) : '';
    $('#bk-notes').value = (x && x.notes) || '';
    $('#bk-pass').value = '';
    $('#bk-pass').disabled = !data.canSavePass;
    $('#bk-pass-note').textContent = data.canSavePass ? 'Cifrata con la chiave del sistema operativo e salvata solo su questo computer.' : 'Su questo sistema non è disponibile la cifratura: la password non si può salvare.';
    $('#bk-clear-row').style.display = editing && editing.hasPass ? 'flex' : 'none';
    $('#bk-clear').checked = false;
    $('#bk-err').textContent = '';
    fillPaths();
    $('#bk-dlg').showModal();
    (x && x.id ? $('#bk-name') : $('#bk-id')).focus();
  }

  async function save() {
    const entry = { key: editing ? editing.key : undefined, id: $('#bk-id').value, name: $('#bk-name').value, folderPath: $('#bk-folder').value, notes: $('#bk-notes').value };
    if ($('#bk-clear').checked) entry.clearPass = true; else if ($('#bk-pass').value) entry.pass = $('#bk-pass').value;
    let saved;
    try { saved = await window.agent.book.save(entry); }
    catch (e) { $('#bk-err').textContent = errText(e); return; }
    $('#bk-dlg').close();
    await refresh();
    BT.chain(fmap, saved.folder).forEach(openFolder); // apre le cartelle dove è finito il PC
    render();
  }

  /* ---------- modulo della cartella ---------- */
  function editFolder(f) {
    editingFolder = f && f.key ? f : null;
    $('#bf-title').textContent = editingFolder ? 'Modifica cartella' : 'Nuova cartella';
    $('#bf-name').value = editingFolder ? f.name : '';
    $('#bf-notes').value = editingFolder ? (f.notes || '') : '';
    const sel = $('#bf-parent'); sel.textContent = '';
    const banned = editingFolder ? BT.descendants(data.folders, f.key) : new Set();
    if (editingFolder) banned.add(f.key);
    const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
    sel.appendChild(opt('', '— Livello principale —'));
    for (const x of BT.flat(data.folders)) if (!banned.has(x.key)) sel.appendChild(opt(x.key, x.path));
    sel.value = (f && f.parent && fmap.has(f.parent)) ? f.parent : '';
    $('#bf-err').textContent = '';
    $('#bf-dlg').showModal();
    $('#bf-name').focus();
  }

  async function saveFolder() {
    const f = { key: editingFolder ? editingFolder.key : undefined, name: $('#bf-name').value, parent: $('#bf-parent').value, notes: $('#bf-notes').value };
    try {
      const saved = await window.agent.book.folderSave(f);
      openFolder(saved.key); BT.chain(fmap, saved.parent).forEach(openFolder);
    } catch (e) { $('#bf-err').textContent = errText(e); return; }
    $('#bf-dlg').close(); refresh();
  }

  function init(o) {
    api = o;
    $('#bk-q').oninput = render;
    $('#bk-add').onclick = () => edit(null);
    $('#bk-addf').onclick = () => editFolder(null);
    $('#bk-cancel').onclick = () => $('#bk-dlg').close();
    $('#bk-ok').onclick = save;
    $('#bk-dlg').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); save(); } });
    $('#bf-cancel').onclick = () => $('#bf-dlg').close();
    $('#bf-ok').onclick = saveFolder;
    $('#bf-dlg').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); saveFolder(); } });
    dropTarget($('#bk-list'), ''); // spazio vuoto dell'elenco = fuori dalle cartelle
    $('#bk-export').onclick = async () => { const p = await window.agent.book.exportFile(); if (p) flash('#bk-export', 'Esportata'); };
    $('#bk-import').onclick = async () => {
      try {
        const r = await window.agent.book.importFile();
        if (r) { flash('#bk-import', `${r.added} nuovi, ${r.updated} aggiornati` + (r.foldersAdded ? `, ${r.foldersAdded} cartelle` : '')); refresh(); }
      } catch { flash('#bk-import', 'File non valido'); }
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
