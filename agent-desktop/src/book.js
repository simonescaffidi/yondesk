'use strict';
/*
 * Rubrica dei dispositivi dell'operatore (solo su questo PC, nessun dato sul server).
 * Voce: { key, id, name, group, notes, pass?, lastUsed, created }
 *  - key: identificativo interno della voce
 *  - pass: password salvata, già cifrata dal sistema operativo (safeStorage) dal main process
 * Recenti: ultimi 15 ID a cui ci si è collegati, aggiornati a ogni connessione.
 */
const crypto = require('crypto');

const MAX_RECENTS = 15;
const MAX_ENTRIES = 5000;
const txt = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const cleanId = (v) => String(v == null ? '' : v).replace(/\D/g, '').slice(0, 12);

function normalize(e, prev) {
  const id = cleanId(e && e.id);
  if (id.length < 6) throw new Error('ID non valido');
  const now = Date.now();
  return {
    key: (prev && prev.key) || txt(e.key, 40) || crypto.randomBytes(8).toString('hex'),
    id,
    name: txt(e.name, 80) || 'Dispositivo ' + id,
    group: txt(e.group, 60),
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

function groups(list) {
  return [...new Set((list || []).map(x => x.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
}

/* Ricerca su nome, ID, gruppo e note; senza testo restituisce tutto, ordinato per gruppo e nome. */
function search(list, q) {
  const s = txt(q, 80).toLowerCase();
  const digits = s.replace(/\D/g, '');
  const out = (list || []).filter(x => !s ||
    x.name.toLowerCase().includes(s) || x.group.toLowerCase().includes(s) || x.notes.toLowerCase().includes(s) ||
    (digits.length >= 2 && x.id.includes(digits)));
  // senza gruppo in fondo
  return out.sort((a, b) => (!a.group - !b.group) || a.group.localeCompare(b.group, 'it') || a.name.localeCompare(b.name, 'it'));
}

/* Esportazione: mai le password. */
function exportJson(list) {
  return JSON.stringify({ app: 'yondesk', kind: 'rubrica', version: 1, exported: new Date().toISOString(),
    devices: (list || []).map(({ id, name, group, notes }) => ({ id, name, group, notes })) }, null, 2);
}

/* Importazione: aggiunge o aggiorna per ID, restituisce quante voci nuove e aggiornate. */
function importJson(list, text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('File non valido'); }
  const items = Array.isArray(data) ? data : data && Array.isArray(data.devices) ? data.devices : null;
  if (!items) throw new Error('File non valido');
  let added = 0, updated = 0, cur = (list || []).slice();
  for (const it of items) {
    if (!it || cleanId(it.id).length < 6) continue;
    const exists = cur.some(x => x.id === cleanId(it.id));
    cur = upsert(cur, { id: it.id, name: it.name, group: it.group, notes: it.notes }).list;
    exists ? updated++ : added++;
  }
  return { list: cur, added, updated };
}

/* Versione per il renderer: al posto della password cifrata solo l'indicazione che c'è. */
function publicView(list) {
  return (list || []).map(({ pass, ...x }) => ({ ...x, hasPass: !!pass }));
}

module.exports = { normalize, upsert, remove, touch, pushRecent, groups, search, exportJson, importJson, publicView, cleanId, MAX_RECENTS };
