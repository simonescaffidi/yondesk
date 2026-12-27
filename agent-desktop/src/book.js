'use strict';
/*
 * Rubrica dei dispositivi dell'operatore (solo su questo PC, nessun dato sul server).
 * Cartelle annidate senza livelli fissi (es. Gruppo › Sottogruppo › Cliente) con i dispositivi dentro.
 * Cartella: { key, name, parent, notes, created }      parent = '' per il livello principale
 * Voce:     { key, id, name, folder, group, notes, pass?, lastUsed, created }
 *  - folder: chiave della cartella ('' = senza cartella)
 *  - group: percorso testuale della cartella, ricalcolato a ogni salvataggio (compatibilità con la 1.2.0,
 *    che aveva solo il campo "Cliente o gruppo", e file esportati leggibili)
 *  - pass: password salvata, già cifrata dal sistema operativo (safeStorage) dal main process
 * Recenti: ultimi 15 ID a cui ci si è collegati, aggiornati a ogni connessione.
 */
const crypto = require('crypto');
const T = require('./renderer/book-tree');

const MAX_RECENTS = 15;
const MAX_ENTRIES = 5000;
const MAX_FOLDERS = 2000;
const txt = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const cleanId = (v) => String(v == null ? '' : v).replace(/\D/g, '').slice(0, 12);
const newKey = () => crypto.randomBytes(8).toString('hex');
const pick = (v, prev, def) => (v !== undefined && v !== null ? v : prev !== undefined ? prev : def);

/* ---------------- dispositivi ---------------- */

function normalize(e, prev) {
  const id = cleanId(e && e.id);
  if (id.length < 6) throw new Error('ID non valido');
  const now = Date.now();
  return {
    key: (prev && prev.key) || txt(e.key, 40) || newKey(),
    id,
    name: txt(e.name, 80) || 'Dispositivo ' + id,
    folder: txt(pick(e.folder, prev && prev.folder, ''), 40),
    group: (prev && prev.group) || '',
    notes: txt(e.notes, 1000),
    pass: prev ? prev.pass : undefined,
    lastUsed: (prev && prev.lastUsed) || 0,
    created: (prev && prev.created) || now
  };
}

/* Inserisce o aggiorna (stessa key, altrimenti stesso ID). */
function upsert(list, entry) {
  list = Array.isArray(list) ? list.slice() : [];
  let i = entry.key ? list.findIndex(x => x.key === entry.key) : -1;
  if (i < 0) i = list.findIndex(x => x.id === cleanId(entry.id));
  const next = normalize(entry, i >= 0 ? list[i] : null);
  if (i >= 0) list[i] = next; else { if (list.length >= MAX_ENTRIES) throw new Error('Rubrica piena'); list.push(next); }
  return { list, entry: next };
}

function remove(list, key) { return (list || []).filter(x => x.key !== key); }

function touch(list, id, when) {
  id = cleanId(id);
  return (list || []).map(x => x.id === id ? { ...x, lastUsed: when || Date.now() } : x);
}

function pushRecent(recents, id, name, when) {
  id = cleanId(id);
  if (!id) return recents || [];
  const r = (recents || []).filter(x => x.id !== id);
  r.unshift({ id, name: txt(name, 80), when: when || Date.now() });
  return r.slice(0, MAX_RECENTS);
}

/* Sposta un dispositivo in una cartella ('' = fuori dalle cartelle). */
function moveDevice(list, folders, key, to) {
  const fmap = T.index(folders);
  const dest = to && fmap.has(to) ? to : '';
  if (to && !dest) throw new Error('Cartella non trovata');
  if (!(list || []).some(x => x.key === key)) throw new Error('Dispositivo non trovato');
  return list.map(x => x.key === key ? { ...x, folder: dest } : x);
}

/* ---------------- cartelle ---------------- */

const cleanName = (v) => txt(v, 60).replace(/[›>]/g, '-'); // i separatori dei percorsi non vanno nei nomi

function normalizeFolder(f, prev) {
  const name = cleanName(pick(f.name, prev && prev.name, ''));
  if (!name) throw new Error('Scrivi il nome della cartella');
  return {
    key: (prev && prev.key) || txt(f.key, 40) || newKey(),
    name,
    parent: txt(pick(f.parent, prev && prev.parent, ''), 40),
    notes: txt(pick(f.notes, prev && prev.notes, ''), 1000),
    created: (prev && prev.created) || Date.now()
  };
}

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
function nameTaken(folders, parent, name, exceptKey) {
  return folders.some(f => f.key !== exceptKey && (f.parent || '') === (parent || '') && sameName(f.name, name));
}

/* Crea o modifica una cartella (anche spostandola): niente cicli, al massimo MAX_DEPTH livelli,
 * nomi unici tra cartelle sorelle. */
function upsertFolder(folders, f) {
  folders = Array.isArray(folders) ? folders.slice() : [];
  f = f || {};
  const i = f.key ? folders.findIndex(x => x.key === f.key) : -1;
  const next = normalizeFolder(f, i >= 0 ? folders[i] : null);
  const fmap = T.index(folders);
  if (next.parent && !fmap.has(next.parent)) throw new Error('Cartella superiore non trovata');
  if (next.parent) {
    if (next.parent === next.key || (i >= 0 && T.descendants(folders, next.key).has(next.parent))) throw new Error('Una cartella non può stare dentro sé stessa');
    const levels = T.depth(fmap, next.parent) + 1 + (i >= 0 ? T.height(folders, next.key) : 0);
    if (levels > T.MAX_DEPTH) throw new Error(`Al massimo ${T.MAX_DEPTH} livelli di cartelle`);
  }
  if (nameTaken(folders, next.parent, next.name, next.key)) throw new Error('Qui c\'è già una cartella con questo nome');
  if (i >= 0) folders[i] = next;
  else { if (folders.length >= MAX_FOLDERS) throw new Error('Troppe cartelle'); folders.push(next); }
  return { folders, folder: next };
}

/* Elimina una cartella: sottocartelle e dispositivi salgono di un livello, nessun dispositivo va perso.
 * Se al livello superiore c'è già una cartella con lo stesso nome, quella spostata prende " (2)". */
function removeFolder(folders, devices, key) {
  const f = (folders || []).find(x => x.key === key);
  if (!f) throw new Error('Cartella non trovata');
  const up = f.parent || '';
  const rest = folders.filter(x => x.key !== key);
  for (let i = 0; i < rest.length; i++) {
    const x = rest[i];
    if (x.parent !== key) continue;
    let name = x.name, n = 2;
    while (nameTaken(rest, up, name, x.key)) name = `${x.name.slice(0, 54)} (${n++})`;
    rest[i] = { ...x, parent: up, name };
  }
  return { folders: rest, devices: (devices || []).map(d => d.folder === key ? { ...d, folder: up } : d) };
}

/* Cartelle di un percorso ["Clienti", "Studio Rossi"]: usa quelle che ci sono (maiuscole ignorate),
 * crea le mancanti. Restituisce la chiave dell'ultima ('' per un percorso vuoto). */
function ensurePath(folders, names) {
  folders = Array.isArray(folders) ? folders.slice() : [];
  let parent = '';
  for (const raw of (names || []).slice(0, T.MAX_DEPTH)) {
    const name = cleanName(raw);
    if (!name) continue;
    const hit = folders.find(x => (x.parent || '') === parent && sameName(x.name, name));
    if (hit) { parent = hit.key; continue; }
    const r = upsertFolder(folders, { name, parent });
    folders = r.folders; parent = r.folder.key;
  }
  return { folders, key: parent };
}

/* Rubrica della 1.2.0 (solo "Cliente o gruppo"): ogni gruppo diventa una cartella. Vale anche per un
 * percorso "A › B" scritto da questa versione e risalvato da una versione precedente. */
function migrate(devices, folders) {
  let fl = Array.isArray(folders) ? folders.slice() : [];
  let changed = false;
  const devs = (devices || []).map(d => {
    if (d.folder !== undefined && d.folder !== null) return d;
    changed = true;
    const names = T.splitPath(d.group);
    if (!names.length) return { ...d, folder: '' };
    const r = ensurePath(fl, names); fl = r.folders;
    return { ...d, folder: r.key };
  });
  return { devices: devs, folders: fl, changed };
}

/* Percorso testuale aggiornato su ogni voce; le voci con una cartella che non esiste più tornano fuori. */
function withPaths(devices, folders) {
  const fmap = T.index(folders);
  return (devices || []).map(d => {
    const folder = d.folder && fmap.has(d.folder) ? d.folder : '';
    return { ...d, folder, group: T.pathText(fmap, folder) };
  });
}

/* ---------------- esportazione / importazione ---------------- */

/* Mai le password. Il campo group (percorso) rende il file leggibile anche dalla 1.2.0. */
function exportJson(devices, folders) {
  const fmap = T.index(folders);
  return JSON.stringify({ app: 'yondesk', kind: 'rubrica', version: 2, exported: new Date().toISOString(),
    folders: (folders || []).map(({ key, name, parent, notes }) => ({ key, name, parent: parent || '', notes: notes || '' })),
    devices: (devices || []).map(({ id, name, folder, notes }) => ({ id, name, folder: folder || '', group: T.pathText(fmap, folder), notes })) }, null, 2);
}

/* Aggiunge o aggiorna per ID e unisce le cartelle per percorso (nessun doppione).
 * Legge anche i file della 1.2.0 (solo group). */
function importJson(devices, folders, text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('File non valido'); }
  const items = Array.isArray(data) ? data : data && Array.isArray(data.devices) ? data.devices : null;
  if (!items) throw new Error('File non valido');
  const inFolders = data && Array.isArray(data.folders) ? data.folders.filter(f => f && f.key) : [];
  const inMap = new Map(inFolders.map(f => [String(f.key), { name: f.name, parent: f.parent ? String(f.parent) : '' }]));
  const namesOf = (key) => T.pathNames(inMap, key);
  let fl = Array.isArray(folders) ? folders.slice() : [], cur = (devices || []).slice();
  let added = 0, updated = 0;
  const before = fl.length;
  for (const f of inFolders) { // anche le cartelle vuote, con le loro note
    const names = namesOf(String(f.key));
    if (!names.length) continue;
    const r = ensurePath(fl, names); fl = r.folders;
    const notes = txt(f.notes, 1000);
    const i = fl.findIndex(x => x.key === r.key);
    if (notes && i >= 0 && !fl[i].notes) fl[i] = { ...fl[i], notes };
  }
  for (const it of items) {
    if (!it || cleanId(it.id).length < 6) continue;
    const names = it.folder && inMap.has(String(it.folder)) ? namesOf(String(it.folder)) : T.splitPath(it.group);
    let folder = '';
    if (names.length) { const r = ensurePath(fl, names); fl = r.folders; folder = r.key; }
    const exists = cur.some(x => x.id === cleanId(it.id));
    cur = upsert(cur, { id: it.id, name: it.name, notes: it.notes, folder }).list;
    exists ? updated++ : added++;
  }
  return { devices: cur, folders: fl, added, updated, foldersAdded: fl.length - before };
}

/* Versione per il renderer: al posto della password cifrata solo l'indicazione che c'è. */
function publicView(list) {
  return (list || []).map(({ pass, ...x }) => ({ ...x, hasPass: !!pass }));
}

module.exports = {
  normalize, upsert, remove, touch, pushRecent, moveDevice,
  upsertFolder, removeFolder, ensurePath, migrate, withPaths,
  exportJson, importJson, publicView, cleanId, MAX_RECENTS, MAX_FOLDERS
};
