'use strict';
const test = require('node:test');
const assert = require('node:assert');
const B = require('../src/book');
const T = require('../src/renderer/book-tree');

const keyOf = (folders, path) => {
  const fmap = T.index(folders);
  const f = folders.find(x => T.pathText(fmap, x.key) === path);
  return f && f.key;
};
/* gruppo › sottogruppo › cliente, come li organizza un tecnico */
function sampleTree() {
  let f = [];
  f = B.ensurePath(f, ['Contratti', 'Capo d\'Orlando', 'Studio Rossi']).folders;
  f = B.ensurePath(f, ['Contratti', 'Capo d\'Orlando', 'Bar Mare']).folders;
  f = B.ensurePath(f, ['Contratti', 'Brolo', 'Farmacia Neri']).folders;
  f = B.ensurePath(f, ['Privati']).folders;
  return f;
}

test('aggiunge, aggiorna per ID e rimuove', () => {
  let { list, entry } = B.upsert([], { id: '123 456 789', name: 'PC Rossi' });
  assert.equal(entry.id, '123456789');
  assert.equal(entry.folder, '');
  assert.equal(list.length, 1);
  ({ list } = B.upsert(list, { id: '123456789', name: 'PC Rossi ufficio' }));
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'PC Rossi ufficio');
  assert.equal(list[0].key, entry.key);
  list = B.remove(list, entry.key);
  assert.equal(list.length, 0);
});

test('ID troppo corto rifiutato', () => {
  assert.throws(() => B.upsert([], { id: '12', name: 'x' }), /ID non valido/);
});

test('la modifica non perde password cifrata né cartella', () => {
  let { list } = B.upsert([], { id: '111222333', name: 'Server', folder: 'k1' });
  list[0].pass = 'cifrata';
  ({ list } = B.upsert(list, { key: list[0].key, id: '111222333', name: 'Server 2' }));
  assert.equal(list[0].pass, 'cifrata');
  assert.equal(list[0].folder, 'k1');
  assert.equal(B.publicView(list)[0].hasPass, true);
  assert.equal(B.publicView(list)[0].pass, undefined);
});

test('recenti: in cima l\'ultimo, senza doppioni, al massimo 15', () => {
  let r = [];
  for (let i = 0; i < 20; i++) r = B.pushRecent(r, String(100000000 + i), 'PC ' + i, i);
  r = B.pushRecent(r, '100000010', 'PC 10', 99);
  assert.equal(r.length, B.MAX_RECENTS);
  assert.equal(r[0].id, '100000010');
  assert.equal(r.filter(x => x.id === '100000010').length, 1);
});

test('cartelle annidate: gruppo › sottogruppo › cliente, nomi unici solo tra cartelle sorelle', () => {
  const f = sampleTree();
  assert.deepEqual(T.flat(f).map(x => x.path), [
    'Contratti', 'Contratti › Brolo', 'Contratti › Brolo › Farmacia Neri',
    'Contratti › Capo d\'Orlando', 'Contratti › Capo d\'Orlando › Bar Mare', 'Contratti › Capo d\'Orlando › Studio Rossi',
    'Privati'
  ]);
  const capo = keyOf(f, 'Contratti › Capo d\'Orlando');
  assert.throws(() => B.upsertFolder(f, { name: 'studio rossi', parent: capo }), /già una cartella/);
  const ok = B.upsertFolder(f, { name: 'Studio Rossi', parent: keyOf(f, 'Privati') }); // stesso nome altrove: ammesso
  assert.equal(ok.folders.length, f.length + 1);
  assert.throws(() => B.upsertFolder(f, { name: '   ' }), /nome della cartella/);
  assert.throws(() => B.upsertFolder(f, { name: 'X', parent: 'inesistente' }), /non trovata/);
  // i separatori dei percorsi non entrano nei nomi
  assert.equal(B.upsertFolder([], { name: 'A > B' }).folder.name, 'A - B');
});

test('spostare cartelle: niente cicli, al massimo 8 livelli; la modifica tiene note e posizione', () => {
  let f = sampleTree();
  const contratti = keyOf(f, 'Contratti'), rossi = keyOf(f, 'Contratti › Capo d\'Orlando › Studio Rossi');
  assert.throws(() => B.upsertFolder(f, { key: contratti, parent: rossi }), /dentro sé stessa/);
  assert.throws(() => B.upsertFolder(f, { key: contratti, parent: contratti }), /dentro sé stessa/);
  f = B.upsertFolder(f, { key: rossi, notes: 'Ref. Mario 333 1234567' }).folders;
  f = B.upsertFolder(f, { key: rossi, parent: keyOf(f, 'Privati') }).folders;
  const fm = T.index(f);
  assert.equal(T.pathText(fm, rossi), 'Privati › Studio Rossi');
  assert.equal(fm.get(rossi).notes, 'Ref. Mario 333 1234567');
  let deep = B.ensurePath([], ['1', '2', '3', '4', '5', '6', '7', '8']).folders;
  assert.equal(deep.length, 8);
  assert.throws(() => B.upsertFolder(deep, { name: '9', parent: keyOf(deep, '1 › 2 › 3 › 4 › 5 › 6 › 7 › 8') }), /8 livelli/);
  const other = B.ensurePath(deep, ['A', 'B']).folders;
  assert.throws(() => B.upsertFolder(other, { key: keyOf(other, '1'), parent: keyOf(other, 'A') }), /8 livelli/);
});

test('eliminare una cartella: il contenuto sale di un livello, nessun PC perso', () => {
  let f = sampleTree();
  f = B.ensurePath(f, ['Contratti', 'Bar Mare']).folders; // omonima al livello superiore
  const capo = keyOf(f, 'Contratti › Capo d\'Orlando'), rossi = keyOf(f, 'Contratti › Capo d\'Orlando › Studio Rossi');
  let d = B.upsert([], { id: '111111111', name: 'Cassa', folder: capo }).list;
  d = B.upsert(d, { id: '222222222', name: 'Ufficio', folder: rossi }).list;
  const r = B.removeFolder(f, d, capo);
  const fm = T.index(r.folders);
  assert.equal(r.folders.length, f.length - 1);
  assert.equal(T.pathText(fm, rossi), 'Contratti › Studio Rossi');
  assert.ok(T.flat(r.folders).some(x => x.path === 'Contratti › Bar Mare (2)'));
  assert.equal(r.devices.length, 2);
  assert.equal(r.devices.find(x => x.id === '111111111').folder, keyOf(f, 'Contratti'));
  assert.equal(r.devices.find(x => x.id === '222222222').folder, rossi);
  // cartella del livello principale: il contenuto finisce fuori dalle cartelle
  const r2 = B.removeFolder(r.folders, r.devices, keyOf(r.folders, 'Contratti'));
  assert.equal(r2.devices.find(x => x.id === '111111111').folder, '');
  assert.throws(() => B.removeFolder(f, d, 'nessuna'), /non trovata/);
});

test('spostare un dispositivo in un\'altra cartella o fuori', () => {
  const f = sampleTree(), privati = keyOf(f, 'Privati');
  let d = B.upsert([], { id: '333333333', name: 'Portatile' }).list;
  d = B.moveDevice(d, f, d[0].key, privati);
  assert.equal(d[0].folder, privati);
  d = B.moveDevice(d, f, d[0].key, '');
  assert.equal(d[0].folder, '');
  assert.throws(() => B.moveDevice(d, f, d[0].key, 'inesistente'), /Cartella non trovata/);
  assert.throws(() => B.moveDevice(d, f, 'nessuno', privati), /Dispositivo non trovato/);
});

test('percorso scritto a mano: usa le cartelle esistenti senza doppioni (maiuscole ignorate)', () => {
  let f = sampleTree();
  const n = f.length;
  const r = B.ensurePath(f, T.splitPath('contratti > CAPO D\'ORLANDO › Ottica Blu'));
  assert.equal(r.folders.length, n + 1);
  assert.equal(T.pathText(T.index(r.folders), r.key), 'Contratti › Capo d\'Orlando › Ottica Blu');
  assert.equal(B.ensurePath(f, []).key, '');
  assert.deepEqual(T.splitPath('  A >  > B ›C  '), ['A', 'B', 'C']);
});

test('migrazione dalla 1.2.0: i gruppi diventano cartelle, una volta sola', () => {
  const old = [
    { key: 'a', id: '111111111', name: 'Cassa', group: 'Bar Mare', notes: '', lastUsed: 0, created: 1 },
    { key: 'b', id: '222222222', name: 'Ufficio', group: 'Bar Mare', notes: '', lastUsed: 0, created: 1 },
    { key: 'c', id: '333333333', name: 'Portatile', group: '', notes: '', lastUsed: 0, created: 1 },
    { key: 'd', id: '444444444', name: 'Server', group: 'Contratti › Studio Rossi', notes: '', lastUsed: 0, created: 1 } // risalvato da una versione vecchia
  ];
  const m = B.migrate(old, []);
  assert.equal(m.changed, true);
  const fm = T.index(m.folders);
  assert.deepEqual(T.flat(m.folders).map(x => x.path), ['Bar Mare', 'Contratti', 'Contratti › Studio Rossi']);
  assert.equal(m.devices[0].folder, m.devices[1].folder);
  assert.equal(T.pathText(fm, m.devices[0].folder), 'Bar Mare');
  assert.equal(m.devices[2].folder, '');
  assert.equal(T.pathText(fm, m.devices[3].folder), 'Contratti › Studio Rossi');
  const again = B.migrate(m.devices, m.folders);
  assert.equal(again.changed, false);
  assert.equal(again.folders.length, 3);
});

test('percorso testuale sempre aggiornato; cartella sparita = fuori dalle cartelle', () => {
  const f = sampleTree(), bar = keyOf(f, 'Contratti › Capo d\'Orlando › Bar Mare');
  const d = B.withPaths([{ key: 'x', id: '555555555', name: 'Cassa', folder: bar }, { key: 'y', id: '666666666', name: 'Vecchio', folder: 'sparita' }], f);
  assert.equal(d[0].group, 'Contratti › Capo d\'Orlando › Bar Mare');
  assert.equal(d[1].folder, '');
  assert.equal(d[1].group, '');
});

test('esportazione senza password; importazione che unisce le cartelle per percorso', () => {
  let f = sampleTree();
  const rossi = keyOf(f, 'Contratti › Capo d\'Orlando › Studio Rossi');
  f = B.upsertFolder(f, { key: rossi, notes: 'Ref. Mario' }).folders;
  let d = B.upsert([], { id: '444555666', name: 'NAS', folder: rossi }).list;
  d[0].pass = 'cifrata';
  const json = B.exportJson(d, f);
  assert.ok(!json.includes('cifrata'));
  assert.equal(JSON.parse(json).devices[0].group, 'Contratti › Capo d\'Orlando › Studio Rossi');
  // su un altro PC vuoto: stesse cartelle (anche vuote) e note
  const res = B.importJson([], [], json);
  assert.equal(res.added, 1);
  assert.equal(res.foldersAdded, f.length);
  assert.deepEqual(T.flat(res.folders).map(x => x.path), T.flat(f).map(x => x.path));
  const fm = T.index(res.folders);
  assert.equal(T.pathText(fm, res.devices[0].folder), 'Contratti › Capo d\'Orlando › Studio Rossi');
  assert.equal(fm.get(res.devices[0].folder).notes, 'Ref. Mario');
  // reimportare non crea doppioni
  const again = B.importJson(res.devices, res.folders, json);
  assert.equal(again.updated, 1);
  assert.equal(again.devices.length, 1);
  assert.equal(again.folders.length, res.folders.length);
  assert.equal(again.foldersAdded, 0);
  assert.throws(() => B.importJson([], [], 'non json'), /File non valido/);
});

test('importazione di un file della 1.2.0 (solo gruppo)', () => {
  const v1 = JSON.stringify({ app: 'yondesk', kind: 'rubrica', version: 1, devices: [{ id: '777888999', name: 'Cassa', group: 'Bar Mare', notes: 'x' }, { id: '777888990', name: 'Senza', group: '' }] });
  const res = B.importJson([], sampleTree(), v1);
  assert.equal(res.added, 2);
  assert.equal(res.foldersAdded, 1);
  const fm = T.index(res.folders);
  assert.equal(T.pathText(fm, res.devices[0].folder), 'Bar Mare');
  assert.equal(res.devices[1].folder, '');
});

test('ricerca (finestra): nome, note, ID e cartelle del percorso; conteggi con i PC in linea', () => {
  const f = sampleTree();
  const k = (p) => keyOf(f, p);
  const d = [
    { key: '1', id: '111111111', name: 'Cassa', notes: '', folder: k('Contratti › Capo d\'Orlando › Bar Mare') },
    { key: '2', id: '222222222', name: 'Ufficio', notes: 'Windows 11', folder: k('Contratti › Capo d\'Orlando › Studio Rossi') },
    { key: '3', id: '333333333', name: 'Banco', notes: '', folder: k('Contratti › Brolo › Farmacia Neri') },
    { key: '4', id: '444444444', name: 'Portatile', notes: '', folder: '' }
  ];
  assert.deepEqual(T.filter(d, f, '').map(x => x.device.name), ['Portatile', 'Banco', 'Cassa', 'Ufficio']);
  assert.deepEqual(T.filter(d, f, 'capo').map(x => x.device.name), ['Cassa', 'Ufficio']);
  assert.deepEqual(T.filter(d, f, 'windows').map(x => x.device.name), ['Ufficio']);
  assert.deepEqual(T.filter(d, f, '333 333').map(x => x.device.name), ['Banco']);
  assert.deepEqual(T.filter(d, f, 'rossi')[0].path, ['Contratti', 'Capo d\'Orlando', 'Studio Rossi']);
  const c = T.counts(f, d, new Set(['111111111', '333333333']));
  assert.deepEqual(c.get(k('Contratti')), { total: 3, online: 2 });
  assert.deepEqual(c.get(k('Contratti › Capo d\'Orlando')), { total: 2, online: 1 });
  assert.deepEqual(c.get(k('Privati')), { total: 0, online: 0 });
});
