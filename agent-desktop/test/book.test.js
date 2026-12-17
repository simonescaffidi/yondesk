'use strict';
const test = require('node:test');
const assert = require('node:assert');
const B = require('../src/book');

test('aggiunge, aggiorna per ID e rimuove', () => {
  let { list, entry } = B.upsert([], { id: '123 456 789', name: 'PC Rossi', group: 'Studio Rossi' });
  assert.equal(entry.id, '123456789');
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

test('la modifica non perde la password cifrata', () => {
  let { list } = B.upsert([], { id: '111222333', name: 'Server' });
  list[0].pass = 'cifrata';
  ({ list } = B.upsert(list, { key: list[0].key, id: '111222333', name: 'Server 2' }));
  assert.equal(list[0].pass, 'cifrata');
  assert.equal(B.publicView(list)[0].hasPass, true);
  assert.equal(B.publicView(list)[0].pass, undefined);
});

test('ricerca su nome, gruppo, note e ID; ordinamento per gruppo', () => {
  let l = [];
  l = B.upsert(l, { id: '111111111', name: 'Cassa', group: 'Bar Mare' }).list;
  l = B.upsert(l, { id: '222222222', name: 'Ufficio', group: 'Avvocato Bianchi', notes: 'Windows 11' }).list;
  l = B.upsert(l, { id: '333333333', name: 'Portatile' }).list;
  assert.deepEqual(B.search(l, '').map(x => x.name), ['Ufficio', 'Cassa', 'Portatile']);
  assert.deepEqual(B.search(l, 'bar').map(x => x.name), ['Cassa']);
  assert.deepEqual(B.search(l, 'windows').map(x => x.name), ['Ufficio']);
  assert.deepEqual(B.search(l, '333 333').map(x => x.name), ['Portatile']);
  assert.deepEqual(B.groups(l), ['Avvocato Bianchi', 'Bar Mare']);
});

test('recenti: in cima l\'ultimo, senza doppioni, al massimo 15', () => {
  let r = [];
  for (let i = 0; i < 20; i++) r = B.pushRecent(r, String(100000000 + i), 'PC ' + i, i);
  r = B.pushRecent(r, '100000010', 'PC 10', 99);
  assert.equal(r.length, B.MAX_RECENTS);
  assert.equal(r[0].id, '100000010');
  assert.equal(r.filter(x => x.id === '100000010').length, 1);
});

test('esportazione senza password e importazione', () => {
  let l = B.upsert([], { id: '444555666', name: 'NAS', group: 'Casa' }).list;
  l[0].pass = 'cifrata';
  const json = B.exportJson(l);
  assert.ok(!json.includes('cifrata'));
  const res = B.importJson([], json);
  assert.equal(res.added, 1);
  assert.equal(res.list[0].name, 'NAS');
  const again = B.importJson(res.list, json);
  assert.equal(again.updated, 1);
  assert.equal(again.list.length, 1);
  assert.throws(() => B.importJson([], 'non json'), /File non valido/);
});
