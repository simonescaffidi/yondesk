/*
 * Yondesk client library (browser + agent nativo).
 * Modello: assistenza SOLO consensuale.
 *  - Signaling: WebSocket (/ws). Il server mette in contatto le parti, non vede i contenuti.
 *  - Media/dati: WebRTC peer-to-peer, cifrati end-to-end (DTLS-SRTP).
 *  - Nessuna sessione parte senza consenso verificabile sul dispositivo assistito.
 */
(function (global) {
  'use strict';

  function genPassword(len = 8) {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    const a = new Uint32Array(len);
    crypto.getRandomValues(a);
    return Array.from(a, n => chars[n % chars.length]).join('');
  }
  function genKey() {
    const a = new Uint8Array(24);
    crypto.getRandomValues(a);
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  }
  function formatId(id) {
    return String(id || '').replace(/\D/g, '').replace(/(\d{3})(?=\d)/g, '$1 ');
  }
  // Confronto a tempo costante
  function safeEqual(a, b) {
    a = String(a || ''); b = String(b || '');
    let diff = a.length ^ b.length;
    for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    return diff === 0;
  }

  class Emitter {
    constructor() { this._h = {}; }
    on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
    emit(ev, ...a) { (this._h[ev] || []).forEach(fn => { try { fn(...a); } catch (e) { console.error(e); } }); }
  }

  /* ---------------- Signaling ---------------- */
  class Signal extends Emitter {
    constructor(url) {
      super();
      this.url = url || ((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      this.queue = []; this.closed = false; this.retry = 0;
      this._open();
    }
    _open() {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => { this.retry = 0; this.emit('open'); this.queue.splice(0).forEach(m => this.ws.send(m)); };
      this.ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.emit('message', m); this.emit(m.type, m); };
      this.ws.onclose = () => { this.emit('close'); if (!this.closed) setTimeout(() => this._open(), Math.min(15000, 1000 * 2 ** this.retry++)); };
      this.ws.onerror = () => {};
    }
    send(m) { const s = JSON.stringify(m); if (this.ws.readyState === 1) this.ws.send(s); else this.queue.push(s); }
    close() { this.closed = true; try { this.ws.close(); } catch {} }
  }

  async function iceConfig(base) {
    try { return await (await fetch((base || '') + '/api/ice')).json(); }
    catch { return { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }; }
  }

  /* ---------------- Trasferimento file su data channel ----------------
   * Protocollo v2, pensato anche per file di molti GB:
   *  - mittente: {t:'offer', id, name, size, mime} → blocchi binari da 64 KB → {t:'eof', id}
   *  - destinatario: {t:'ack', id, n:0} appena riceve l'offerta, {t:'ack', id, n} ogni MB scritto,
   *    {t:'done', id} a file chiuso, {t:'cancel', id} per annullare
   * Il mittente non ha mai più di WINDOW byte non confermati in viaggio: il destinatario scrive su disco
   * (app desktop) o in un Blob (browser) senza accumulare in memoria. Un file alla volta, gli altri in coda.
   * Se l'altro lato non risponde mai (app per telefono, versioni senza trasferimento file) il mittente
   * si ferma con motivo 'noreply' invece di restare in attesa per sempre.
   */
  const FCHUNK = 64 * 1024;        // sempre accettato da ogni implementazione WebRTC
  const FCHUNK_MAX = 256 * 1024;   // usato se la connessione negozia messaggi più grandi (Chrome, Electron)
  const WINDOW = 8 * 1024 * 1024;
  const ACK_EVERY = 1024 * 1024;
  const NOREPLY_MS = 15000;        // attesa massima di una risposta dopo che i dati sono partiti

  // Destinazione predefinita: Blob in memoria (nei browser i Blob grandi finiscono su disco)
  function memorySink(meta) {
    const parts = [];
    return {
      write: async (buf) => { parts.push(buf); },
      close: async () => ({ blob: new Blob(parts, { type: meta.mime || 'application/octet-stream' }) }),
      abort: async () => { parts.length = 0; }
    };
  }

  class FileTransfer extends Emitter {
    constructor(channel, opts) {
      super();
      opts = opts || {};
      this.ch = channel; this.ch.binaryType = 'arraybuffer';
      this.sinkFactory = opts.sink || memorySink;
      this.maxMsg = opts.maxMessageSize; // numero o funzione: la dimensione si conosce solo a connessione stabilita
      this.noReplyMs = Number(opts.noReplyMs) > 0 ? Number(opts.noReplyMs) : NOREPLY_MS;
      this.silent = false; // l'altro lato non ha mai risposto: non riceve file
      this.queue = []; this.out = null; this.incoming = null; this.busy = false;
      this.ch.onmessage = (e) => this._onMessage(e.data);
      const lost = () => this._abortAll('channel');
      if (this.ch.addEventListener) this.ch.addEventListener('close', lost); else this.ch.onclose = lost;
    }

    /* Mette in coda un file (File o Blob con .name). Risolve a invio confermato. */
    send(file) {
      const id = genKey().slice(0, 10);
      const job = { id, file, name: file.name || 'file', size: file.size };
      const p = new Promise((res, rej) => { job.res = res; job.rej = rej; });
      p.catch(() => {});
      this.queue.push(job);
      this.emit('queued', { id, name: job.name, size: job.size, dir: 'out' });
      this._pump();
      return id;
    }

    cancel(id) {
      if (this.out && this.out.id === id) { this.out.cancelled = true; this.out.reason = 'local'; this._msg({ t: 'cancel', id }); this._wake(); return; }
      const i = this.queue.findIndex(j => j.id === id);
      if (i >= 0) { const [j] = this.queue.splice(i, 1); this.emit('cancelled', { id, name: j.name, dir: 'out' }); return; }
      if (this.incoming && this.incoming.id === id) { this._msg({ t: 'cancel', id }); this._abortIn('local'); }
    }

    _msg(o) { try { if (this.ch.readyState === 'open') this.ch.send(JSON.stringify(o)); } catch {} }
    _wake() { if (this.out && this.out.wake) { const w = this.out.wake; this.out.wake = null; w(); } }

    async _pump() {
      if (this.busy) return;
      this.busy = true;
      while (this.queue.length) {
        const job = this.queue.shift();
        try { await this._sendOne(job); job.res(); }
        catch (e) {
          let reason = (e && e.message) || 'error';
          if (reason === 'cancelled' && this.out && this.out.reason) reason = this.out.reason; // motivo indicato dal destinatario
          this.emit(reason === 'error' ? 'error' : 'cancelled', { id: job.id, name: job.name, dir: 'out', reason });
          job.rej(e);
        }
      }
      this.out = null; this.busy = false;
    }

    async _sendOne(job) {
      const { id, file, name, size } = job;
      if (this.silent) throw new Error('noreply');
      const out = this.out = { id, acked: 0, done: false, cancelled: false, wake: null, heard: false, eof: false, sent: 0, drainedAt: 0 };
      const wait = () => new Promise(r => { out.wake = r; });
      const check = () => {
        if (out.cancelled) throw new Error('cancelled');
        if (this.ch.readyState !== 'open') throw new Error('channel');
      };
      check();
      const watch = setInterval(() => this._watch(out), Math.max(50, Math.min(1000, this.noReplyMs / 4)));
      try {
        const mm = Number(typeof this.maxMsg === 'function' ? this.maxMsg() : this.maxMsg) || 0;
        const chunk = mm >= FCHUNK_MAX ? FCHUNK_MAX : FCHUNK;
        this._msg({ t: 'offer', v: 2, id, name, size, mime: file.type || '' });
        const t0 = Date.now();
        let offset = 0;
        while (offset < size) {
          check();
          if (offset - out.acked >= WINDOW) { await wait(); continue; }
          if (this.ch.bufferedAmount > 2 * 1024 * 1024) {
            await new Promise(r => {
              this.ch.bufferedAmountLowThreshold = 512 * 1024;
              const prev = this.ch.onbufferedamountlow;
              this.ch.onbufferedamountlow = () => { this.ch.onbufferedamountlow = prev || null; r(); };
              out.wake = r;
            });
            continue;
          }
          const buf = await file.slice(offset, offset + chunk).arrayBuffer();
          check();
          this.ch.send(buf); offset += buf.byteLength; out.sent = offset;
          this.emit('progress', { id, name, sent: offset, size, dir: 'out', ms: Date.now() - t0 });
        }
        this._msg({ t: 'eof', id }); out.eof = true;
        while (!out.done) { check(); await wait(); }
        this.emit('sent', { id, name, size, dir: 'out', ms: Date.now() - t0 });
      } finally { clearInterval(watch); }
    }

    /* Nessuna risposta dal destinatario dopo che i dati sono partiti (canale svuotato e almeno 1 MB o
     * il file intero inviati): l'altro lato non gestisce i file, inutile restare in attesa. */
    _watch(out) {
      if (out.heard || out.cancelled || this.out !== out) return;
      const drained = !(Number(this.ch.bufferedAmount) > 0) && (out.eof || out.sent >= ACK_EVERY);
      if (!drained) { out.drainedAt = 0; return; }
      const now = Date.now();
      if (!out.drainedAt) { out.drainedAt = now; return; }
      if (now - out.drainedAt < this.noReplyMs) return;
      this.silent = true;
      out.cancelled = true; out.reason = 'noreply';
      this._msg({ t: 'cancel', id: out.id, reason: 'noreply' });
      this.emit('silent', {});
      this._wake();
    }

    _onMessage(data) {
      if (typeof data !== 'string') return this._onChunk(data);
      let m; try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (this.silent) { this.silent = false; this.emit('alive', {}); } // l'altro lato si è fatto sentire
      const out = this.out;
      switch (m.t) {
        case 'ack': if (out && out.id === m.id) { out.heard = true; out.acked = Math.max(out.acked, Number(m.n) || 0); this._wake(); } break;
        case 'done': if (out && out.id === m.id) { out.heard = true; out.done = true; this._wake(); } break;
        case 'cancel':
          if (out && out.id === m.id) { out.heard = true; out.cancelled = true; out.reason = String(m.reason || '').slice(0, 40); this._wake(); }
          if (this.incoming && this.incoming.id === m.id) this._abortIn('remote');
          break;
        case 'offer': this._startIn(m); break;
        case 'eof': this._endIn(m.id); break;
      }
    }

    _startIn(m) {
      if (this.incoming) this._abortIn('replaced');
      const meta = { id: String(m.id || ''), name: String(m.name || 'file').slice(0, 255), size: Math.max(0, Number(m.size) || 0), mime: String(m.mime || '') };
      const inc = this.incoming = { ...meta, received: 0, written: 0, lastAck: 0, t0: Date.now(), failed: false, sink: null };
      this._msg({ t: 'ack', id: meta.id, n: 0 }); // "ci sono": il mittente sa subito che qui i file si ricevono
      inc.chain = Promise.resolve().then(() => this.sinkFactory(meta)).then(s => { inc.sink = s; });
      inc.chain.catch(e => this._failIn(inc, e));
      this.emit('incoming', { ...meta, dir: 'in' });
    }

    _onChunk(buf) {
      const inc = this.incoming;
      if (!inc || inc.failed) return;
      inc.received += buf.byteLength;
      this.emit('progress', { id: inc.id, name: inc.name, sent: inc.received, size: inc.size, dir: 'in', ms: Date.now() - inc.t0 });
      inc.chain = inc.chain.then(async () => {
        if (inc.failed || inc !== this.incoming) return;
        await inc.sink.write(buf);
        inc.written += buf.byteLength;
        if (inc.written - inc.lastAck >= ACK_EVERY) { inc.lastAck = inc.written; this._msg({ t: 'ack', id: inc.id, n: inc.written }); }
      });
      inc.chain.catch(e => this._failIn(inc, e));
    }

    _endIn(id) {
      const inc = this.incoming;
      if (!inc || inc.id !== id) return;
      inc.chain = inc.chain.then(async () => {
        if (inc.failed || inc !== this.incoming) return;
        if (inc.written !== inc.size) throw new Error('size');
        const res = (await inc.sink.close()) || {};
        this.incoming = null;
        this._msg({ t: 'ack', id, n: inc.written });
        this._msg({ t: 'done', id });
        this.emit('file', { id, name: inc.name, size: inc.size, ms: Date.now() - inc.t0, dir: 'in', ...res });
      });
      inc.chain.catch(e => this._failIn(inc, e));
    }

    _failIn(inc, e) {
      if (inc.failed) return;
      inc.failed = true;
      const reason = e && e.code === 'denied' ? 'denied' : 'write';
      this._msg({ t: 'cancel', id: inc.id, reason });
      if (inc.sink) Promise.resolve(inc.sink.abort()).catch(() => {});
      if (this.incoming === inc) this.incoming = null;
      this.emit(reason === 'denied' ? 'cancelled' : 'error', { id: inc.id, name: inc.name, dir: 'in', reason: reason === 'denied' ? 'denied' : (e && e.message) || 'write' });
    }

    _abortIn(reason) {
      const inc = this.incoming;
      if (!inc) return;
      inc.failed = true; this.incoming = null;
      inc.chain.then(() => inc.sink && inc.sink.abort()).catch(() => {});
      this.emit('cancelled', { id: inc.id, name: inc.name, dir: 'in', reason });
    }

    _abortAll(reason) {
      if (this.out) { this.out.cancelled = true; this._wake(); }
      this.queue.splice(0).forEach(j => { this.emit('cancelled', { id: j.id, name: j.name, dir: 'out', reason }); j.rej(new Error('cancelled')); });
      this._abortIn(reason);
    }
  }

  const QUALITY = {
    low:      { maxBitrate: 600000,  scaleResolutionDownBy: 2, maxFramerate: 15 },
    balanced: { maxBitrate: 2500000, scaleResolutionDownBy: 1, maxFramerate: 30 },
    high:     { maxBitrate: 8000000, scaleResolutionDownBy: 1, maxFramerate: 60 }
  };

  /*
   * Peer: wrapper RTCPeerConnection condiviso da host e viewer.
   * Canali dati: "ctrl" (eventi input/comandi), "chat", "file".
   * Regola di protocollo: è SEMPRE l'host (dispositivo assistito) ad aggiungere video e canali
   * dati, quindi a fare l'offerta; l'operatore risponde soltanto. Così le offerte non si incrociano.
   * La "perfect negotiation" qui sotto resta come rete di sicurezza.
   */
  class Peer extends Emitter {
    constructor(sig, sessionId, polite, ice) {
      super();
      this.sig = sig; this.sessionId = sessionId; this.polite = polite;
      this.pc = new RTCPeerConnection(ice);
      this.makingOffer = false; this.ignoreOffer = false;
      this.channels = {};
      this.pc.onicecandidate = ({ candidate }) => { if (candidate) this._sig({ candidate }); };
      this.pc.ontrack = (e) => this.emit('track', e.streams[0] || new MediaStream([e.track]));
      this.pc.onconnectionstatechange = () => {
        const st = this.pc.connectionState;
        console.debug('[yondesk] connessione', st);
        this.emit('state', st);
        clearTimeout(this._dt);
        if (st === 'failed' || st === 'closed') this.emit('closed');
        // rete instabile: aspetta qualche secondo prima di dichiarare chiusa la sessione
        else if (st === 'disconnected') this._dt = setTimeout(() => { if (this.pc.connectionState === 'disconnected') this.emit('closed'); }, 8000);
      };
      this.pc.ondatachannel = (e) => this._bind(e.channel);
      this.pc.onnegotiationneeded = async () => {
        try { this.makingOffer = true; await this.pc.setLocalDescription(); this._sig({ description: this.pc.localDescription }); }
        catch (e) { console.error(e); } finally { this.makingOffer = false; }
      };
    }
    createChannel(label, opts) { const ch = this.pc.createDataChannel(label, opts); this._bind(ch); return ch; }
    // dimensione massima di un messaggio sui canali dati, negoziata con l'altro lato (0 se non nota)
    maxMessageSize() { try { return (this.pc.sctp && this.pc.sctp.maxMessageSize) || 0; } catch { return 0; } }
    _bind(ch) {
      this.channels[ch.label] = ch;
      let announced = false;
      const open = () => { if (!announced) { announced = true; this.emit('channel', ch); } };
      ch.onopen = open;
      if (ch.readyState === 'open') queueMicrotask(open); // canale ricevuto già aperto
      ch.onmessage = (e) => this.emit('data:' + ch.label, e.data, ch);
    }
    _sig(data) { this.sig.send({ type: 'signal', sessionId: this.sessionId, data }); }
    async onSignal({ description, candidate }) {
      try {
        if (description) {
          const offerCollision = description.type === 'offer' && (this.makingOffer || this.pc.signalingState !== 'stable');
          this.ignoreOffer = !this.polite && offerCollision;
          if (offerCollision) console.debug('[yondesk] offerte incrociate:', this.polite ? 'cedo (rollback)' : 'ignoro quella remota');
          if (this.ignoreOffer) return;
          await this.pc.setRemoteDescription(description);
          if (description.type === 'offer') { await this.pc.setLocalDescription(); this._sig({ description: this.pc.localDescription }); }
        } else if (candidate) {
          try { await this.pc.addIceCandidate(candidate); } catch (e) { if (!this.ignoreOffer) throw e; }
        }
      } catch (e) { console.error('signal', e); }
    }
    async addStream(stream, quality) {
      for (const track of stream.getTracks()) {
        const sender = this.pc.addTrack(track, stream);
        if (track.kind === 'video' && quality && QUALITY[quality]) {
          const p = sender.getParameters(); p.encodings = [QUALITY[quality]];
          try { await sender.setParameters(p); } catch {}
        }
      }
    }
    close() { clearTimeout(this._dt); try { Object.values(this.channels).forEach(c => c.close()); this.pc.close(); } catch {} }
  }

  global.Yondesk = {
    Signal, Peer, FileTransfer, memorySink, iceConfig,
    genPassword, genKey, formatId, safeEqual, QUALITY
  };
})(typeof window !== 'undefined' ? window : globalThis);
