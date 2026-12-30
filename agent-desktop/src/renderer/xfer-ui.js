'use strict';
/*
 * Trasferimento file nell'app desktop: destinazione su disco (via main process) e lista dei
 * trasferimenti con avanzamento, velocità, annulla e "Mostra nella cartella".
 * Usato sia dalla finestra operatore (viewer) sia dal pannello dell'assistito.
 */
(function () {
  const TA = window.Yondesk;

  function diskSink(meta) {
    let h = null;
    const ready = window.agent.xfer.open({ name: meta.name, size: meta.size }).then(r => { h = r; return r; });
    // i blocchi da 64 KB vengono uniti in scritture da 1 MB: meno passaggi verso il main process
    let pend = [], pendLen = 0;
    const flush = async () => {
      if (!pendLen) return;
      const out = new Uint8Array(pendLen); let o = 0;
      for (const b of pend) { out.set(new Uint8Array(b), o); o += b.byteLength; }
      pend = []; pendLen = 0;
      await window.agent.xfer.write(h.handle, out.buffer);
    };
    return ready.then(() => ({
      write: async (buf) => { pend.push(buf); pendLen += buf.byteLength; if (pendLen >= 1024 * 1024) await flush(); },
      close: async () => { await flush(); return { path: await window.agent.xfer.close(h.handle) }; },
      abort: () => { pend = []; pendLen = 0; return window.agent.xfer.abort(h.handle); }
    }));
  }

  function fmtBytes(n) {
    if (!(n >= 0)) return '';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i ? n.toFixed(n < 10 ? 1 : 0) : n) + ' ' + u[i];
  }
  const fmtSpeed = (bytes, ms) => ms > 500 ? fmtBytes(bytes / (ms / 1000)) + '/s' : '';

  const SILENT_TXT = 'Il dispositivo collegato non riceve file: usa l\'app per telefono o una versione di Yondesk senza trasferimento file.';

  /* Collega un FileTransfer a una lista nel DOM. Restituisce { send(files) }.
   * onSilent(true|false): l'altro lato non risponde ai file (per disattivare il pulsante di invio). */
  function attach(fileTx, listEl, onChange, onSilent) {
    const rows = new Map();
    function row(ev) {
      let r = rows.get(ev.id);
      if (r) return r;
      const el = document.createElement('div');
      el.className = 'xf';
      el.innerHTML = '<div class="xf-top"><span class="xf-dir"></span><span class="xf-name"></span><span class="xf-size"></span></div>' +
        '<div class="xf-bar"><i></i></div><div class="xf-bot"><span class="xf-st"></span><span class="xf-act"></span></div>';
      el.querySelector('.xf-dir').textContent = ev.dir === 'in' ? '↓' : '↑';
      el.querySelector('.xf-name').textContent = ev.name;
      el.querySelector('.xf-size').textContent = fmtBytes(ev.size);
      listEl.prepend(el);
      r = { el, ev, last: 0 };
      rows.set(ev.id, r);
      setAction(r, 'Annulla', () => fileTx.cancel(ev.id));
      if (onChange) onChange();
      return r;
    }
    function setAction(r, label, fn) {
      const a = r.el.querySelector('.xf-act'); a.textContent = '';
      if (!label) return;
      const b = document.createElement('button'); b.textContent = label; b.onclick = fn; a.appendChild(b);
    }
    const st = (r, t, cls) => { const s = r.el.querySelector('.xf-st'); s.textContent = t; r.el.dataset.state = cls || ''; };
    const bar = (r, f) => { r.el.querySelector('.xf-bar i').style.width = Math.min(100, Math.round(f * 100)) + '%'; };

    fileTx.on('queued', (ev) => { const r = row(ev); st(r, 'In coda'); });
    fileTx.on('incoming', (ev) => { const r = row(ev); st(r, 'In arrivo…'); });
    fileTx.on('progress', (ev) => {
      const r = row(ev);
      const now = Date.now();
      if (now - r.last < 150 && ev.sent < ev.size) return; // aggiorna la UI al massimo ~7 volte al secondo
      r.last = now;
      bar(r, ev.size ? ev.sent / ev.size : 1);
      if (ev.dir === 'out' && ev.sent >= ev.size) { st(r, 'In attesa di conferma…'); return; }
      st(r, `${Math.round((ev.size ? ev.sent / ev.size : 1) * 100)}% · ${fmtBytes(ev.sent)} · ${fmtSpeed(ev.sent, ev.ms)}`);
    });
    fileTx.on('sent', (ev) => { const r = row(ev); bar(r, 1); st(r, 'Inviato · ' + fmtSpeed(ev.size, ev.ms), 'ok'); setAction(r); });
    fileTx.on('file', (ev) => {
      const r = row(ev); bar(r, 1); st(r, 'Ricevuto · ' + fmtSpeed(ev.size, ev.ms), 'ok');
      if (ev.path) setAction(r, 'Mostra nella cartella', () => window.agent.xfer.show(ev.path));
    });
    const why = { channel: 'Interrotto: sessione chiusa', denied: 'Rifiutato: in sola visione l\'operatore non può inviare file', write: 'Errore di scrittura sul dispositivo che riceve', remote: 'Annullato dall\'altro lato',
      noreply: 'Nessuna risposta: il dispositivo collegato non riceve file' };
    fileTx.on('cancelled', (ev) => { const r = row(ev); st(r, why[ev.reason] || 'Annullato', 'ko'); setAction(r); });
    fileTx.on('error', (ev) => { const r = row(ev); st(r, 'Errore: ' + (ev.reason === 'size' ? 'file incompleto' : ev.reason), 'ko'); setAction(r); });
    // l'altro lato non risponde ai file (app per telefono, versioni vecchie): avviso fisso e invio disattivato
    let note = null;
    fileTx.on('silent', () => {
      if (!note) { note = document.createElement('div'); note.className = 'xf-note'; note.textContent = SILENT_TXT; }
      listEl.prepend(note);
      if (onChange) onChange();
      if (onSilent) onSilent(true);
    });
    fileTx.on('alive', () => { if (note) note.remove(); if (onSilent) onSilent(false); });

    return { send: (files) => { for (const f of files) if (f && f.size >= 0) fileTx.send(f); } };
  }

  /* allowIn: funzione che dice se accettare file in arrivo (l'assistito in sola visione li rifiuta).
   * noReplyMs: attesa di una risposta prima di dichiarare che l'altro lato non riceve file (0 = predefinita). */
  function make(ch, peer, allowIn, noReplyMs) {
    const sink = (meta) => {
      if (allowIn && !allowIn()) { const e = new Error('denied'); e.code = 'denied'; return Promise.reject(e); }
      return diskSink(meta);
    };
    return new TA.FileTransfer(ch, { sink, noReplyMs, maxMessageSize: () => (peer && peer.maxMessageSize ? peer.maxMessageSize() : 0) });
  }

  window.YondeskXfer = { diskSink, attach, fmtBytes, make };
})();
