'use strict';
// Protocollo di trasferimento file v2 (public/js/yondesk.js) su una coppia di canali finti.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
require('../public/js/yondesk.js');
const { FileTransfer } = globalThis.Yondesk;

function pair() {
  const mk = () => ({ readyState: 'open', bufferedAmount: 0, binaryType: '', onmessage: null, listeners: [],
    addEventListener(ev, fn) { if (ev === 'close') this.listeners.push(fn); } });
  const a = mk(), b = mk();
  let inFlightAB = 0, maxAB = 0;
  const deliver = (from, to, data) => {
    const isBin = typeof data !== 'string';
    if (isBin && from === a) { inFlightAB += data.byteLength; maxAB = Math.max(maxAB, inFlightAB); }
    setImmediate(() => { if (to.readyState === 'open' && to.onmessage) to.onmessage({ data }); });
  };
  a.send = (d) => deliver(a, b, d); b.send = (d) => deliver(b, a, d);
  const close = () => { for (const c of [a, b]) { c.readyState = 'closed'; c.listeners.forEach(f => f()); } };
  return { a, b, close, stats: () => ({ maxAB }), consumed: (n) => { inFlightAB -= n; } };
}
const blobOf = (buf, name) => Object.assign(new Blob([buf]), { name });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

test('file di 5 MB integro con Blob in memoria', async () => {
  const p = pair();
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b);
  const data = crypto.randomBytes(5 * 1024 * 1024 + 123);
  const got = new Promise(r => rx.on('file', r));
  const sent = new Promise(r => tx.on('sent', r));
  tx.send(blobOf(data, 'prova.bin'));
  const f = await got; await sent;
  assert.equal(f.name, 'prova.bin');
  assert.equal(f.size, data.length);
  assert.equal(sha(Buffer.from(await f.blob.arrayBuffer())), sha(data));
});

test('destinatario lento: mai più di 8 MB non confermati in viaggio', async () => {
  const p = pair();
  let written = 0;
  const slowSink = () => ({
    write: async (buf) => { await new Promise(r => setTimeout(r, 2)); written += buf.byteLength; p.consumed(buf.byteLength); },
    close: async () => ({ path: '/tmp/x' }), abort: async () => {}
  });
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b, { sink: slowSink });
  const data = crypto.randomBytes(20 * 1024 * 1024);
  const got = new Promise(r => rx.on('file', r));
  tx.send(blobOf(data, 'grande.bin'));
  const f = await got;
  assert.equal(f.path, '/tmp/x');
  assert.equal(written, data.length);
  assert.ok(p.stats().maxAB <= 8 * 1024 * 1024 + 2 * 1024 * 1024, 'in viaggio: ' + p.stats().maxAB);
});

test('coda: più file inviati uno dopo l\'altro', async () => {
  const p = pair();
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b);
  const names = [];
  rx.on('file', f => names.push(f.name));
  const done = new Promise(r => { let n = 0; tx.on('sent', () => { if (++n === 3) r(); }); });
  for (const n of ['a.txt', 'b.txt', 'c.txt']) tx.send(blobOf(Buffer.from(n.repeat(1000)), n));
  await done;
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(names, ['a.txt', 'b.txt', 'c.txt']);
});

test('file vuoto', async () => {
  const p = pair();
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b);
  const got = new Promise(r => rx.on('file', r));
  tx.send(blobOf(Buffer.alloc(0), 'vuoto.txt'));
  const f = await got;
  assert.equal(f.size, 0);
});

test('annullato dal destinatario: il mittente si ferma e la scrittura viene scartata', async () => {
  const p = pair();
  let aborted = false;
  const sink = () => ({ write: async () => { await new Promise(r => setTimeout(r, 1)); }, close: async () => ({}), abort: async () => { aborted = true; } });
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b, { sink });
  rx.on('progress', (x) => { if (x.sent > 2 * 1024 * 1024) rx.cancel(x.id); });
  const cancelled = new Promise(r => tx.on('cancelled', r));
  tx.send(blobOf(crypto.randomBytes(30 * 1024 * 1024), 'stop.bin'));
  const c = await cancelled;
  assert.equal(c.name, 'stop.bin');
  await new Promise(r => setTimeout(r, 50));
  assert.ok(aborted);
});

test('errore di scrittura sul destinatario: entrambi i lati avvisati', async () => {
  const p = pair();
  const sink = () => ({ write: async () => { throw new Error('disco pieno'); }, close: async () => ({}), abort: async () => {} });
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b, { sink });
  const rxErr = new Promise(r => rx.on('error', r));
  const txStop = new Promise(r => tx.on('cancelled', r));
  tx.send(blobOf(crypto.randomBytes(3 * 1024 * 1024), 'x.bin'));
  assert.match((await rxErr).reason, /disco pieno/);
  await txStop;
});

test('canale chiuso a metà: invio interrotto', async () => {
  const p = pair();
  const sink = () => ({ write: async () => { await new Promise(r => setTimeout(r, 2)); }, close: async () => ({}), abort: async () => {} });
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b, { sink });
  rx.on('progress', (x) => { if (x.sent > 1024 * 1024) p.close(); });
  const stopped = new Promise(r => tx.on('cancelled', r));
  tx.send(blobOf(crypto.randomBytes(20 * 1024 * 1024), 'cade.bin'));
  await stopped;
});

test('blocchi da 256 KB quando la connessione lo consente, 64 KB altrimenti', async () => {
  for (const [mm, want] of [[262144, 262144], [65536, 65536], [() => 1073741823, 262144], [0, 65536]]) {
    const p = pair();
    const sizes = [];
    const orig = p.a.send; p.a.send = (d) => { if (typeof d !== 'string') sizes.push(d.byteLength); orig(d); };
    const tx = new FileTransfer(p.a, { maxMessageSize: mm }), rx = new FileTransfer(p.b);
    const got = new Promise(r => rx.on('file', r));
    tx.send(blobOf(crypto.randomBytes(600 * 1024), 'c.bin'));
    await got;
    assert.equal(Math.max(...sizes), want);
  }
});

test('file rifiutato dal destinatario (sola visione): il mittente riceve il motivo', async () => {
  const p = pair();
  const tx = new FileTransfer(p.a), rx = new FileTransfer(p.b, { sink: () => { const e = new Error('denied'); e.code = 'denied'; return Promise.reject(e); } });
  const txC = new Promise(r => tx.on('cancelled', r)), rxC = new Promise(r => rx.on('cancelled', r));
  tx.send(blobOf(crypto.randomBytes(2 * 1024 * 1024), 'no.bin'));
  assert.equal((await txC).reason, 'denied');
  assert.equal((await rxC).reason, 'denied');
});
