/*
 * Rubrica dei dispositivi: funzioni pure sulle cartelle annidate (gruppi, sottogruppi, clienti).
 * Usate dalla finestra (window.YondeskBookTree) e dal main process / dai test (require).
 * Cartella: { key, name, parent, notes }   parent = '' per il livello principale
 * Voce:     { key, id, name, folder, notes, ... }   folder = '' se fuori dalle cartelle
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YondeskBookTree = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SEP = ' › ';
  const MAX_DEPTH = 8;
  const low = (s) => String(s == null ? '' : s).trim().toLowerCase();

  function index(folders) {
    const m = new Map();
    for (const f of folders || []) if (f && f.key) m.set(f.key, f);
    return m;
  }

  /* Chiavi dalla radice alla cartella (protetto da cicli e dati rovinati) */
  function chain(fmap, key) {
    const out = [], seen = new Set();
    let k = key;
    while (k && fmap.has(k) && !seen.has(k) && out.length < 64) { seen.add(k); out.unshift(k); k = fmap.get(k).parent; }
    return out;
  }
  const pathNames = (fmap, key) => chain(fmap, key).map(k => fmap.get(k).name);
  const pathText = (fmap, key) => pathNames(fmap, key).join(SEP);

  /* Sottocartelle dirette di ogni cartella ('' = livello principale), in ordine alfabetico */
  function children(folders) {
    const fmap = index(folders), m = new Map();
    for (const f of fmap.values()) {
      const p = f.parent && fmap.has(f.parent) && f.parent !== f.key ? f.parent : '';
      if (!m.has(p)) m.set(p, []);
      m.get(p).push(f);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.name.localeCompare(b.name, 'it'));
    return m;
  }

  function descendants(folders, key) {
    const kids = children(folders), out = new Set(), stack = [key];
    while (stack.length) {
      for (const c of kids.get(stack.pop()) || []) if (!out.has(c.key)) { out.add(c.key); stack.push(c.key); }
    }
    return out;
  }

  /* Livello della cartella (1 = livello principale) e livelli sotto di lei (0 = nessuna sottocartella) */
  const depth = (fmap, key) => chain(fmap, key).length;
  function height(folders, key) {
    const kids = children(folders);
    const h = (k, d) => { let m = 0; if (d < 64) for (const c of kids.get(k) || []) m = Math.max(m, 1 + h(c.key, d + 1)); return m; };
    return h(key, 0);
  }

  /* PC e PC in linea di ogni cartella, sottocartelle comprese */
  function counts(folders, devices, online) {
    const fmap = index(folders), res = new Map();
    for (const k of fmap.keys()) res.set(k, { total: 0, online: 0 });
    for (const d of devices || []) {
      for (const k of chain(fmap, d.folder)) { const c = res.get(k); c.total++; if (online && online.has(d.id)) c.online++; }
    }
    return res;
  }

  /* Ricerca su nome, note, ID (almeno 2 cifre) e nomi delle cartelle del percorso */
  function filter(devices, folders, q) {
    const fmap = index(folders), s = low(q), digits = s.replace(/\D/g, '');
    const out = [];
    for (const d of devices || []) {
      const path = pathNames(fmap, d.folder);
      const hit = !s || [d.name, d.notes, ...path].some(x => low(x).includes(s)) || (digits.length >= 2 && String(d.id).includes(digits));
      if (hit) out.push({ device: d, path });
    }
    return out.sort((a, b) => a.path.join(SEP).localeCompare(b.path.join(SEP), 'it') || a.device.name.localeCompare(b.device.name, 'it'));
  }

  /* Percorso scritto a mano: "Clienti > Studio Rossi" oppure "Clienti › Studio Rossi" */
  function splitPath(text) {
    return String(text == null ? '' : text).split(/[›>]/)
      .map(x => x.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, MAX_DEPTH);
  }

  /* Elenco piatto in ordine di albero, per menu e suggerimenti: [{ key, name, path, depth }] */
  function flat(folders) {
    const kids = children(folders), out = [];
    const walk = (k, d, prefix) => {
      for (const f of kids.get(k) || []) {
        const p = prefix ? prefix + SEP + f.name : f.name;
        out.push({ key: f.key, name: f.name, path: p, depth: d });
        if (d < 64) walk(f.key, d + 1, p);
      }
    };
    walk('', 1, '');
    return out;
  }

  return { SEP, MAX_DEPTH, index, chain, pathNames, pathText, children, descendants, depth, height, counts, filter, splitPath, flat };
});
