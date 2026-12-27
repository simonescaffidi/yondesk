'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agent', {
  platform: process.platform,
  permissions: () => ipcRenderer.invoke('permissions'),
  openPermission: (kind) => ipcRenderer.invoke('open-permission', kind),
  attention: () => ipcRenderer.send('attention'),
  listSources: () => ipcRenderer.invoke('list-sources'),
  getConfig: () => ipcRenderer.invoke('config-get'),
  setConfig: (patch) => ipcRenderer.invoke('config-set', patch),
  setUnattendedPassword: (password) => ipcRenderer.invoke('unattended-set', password),
  verifyUnattended: (password) => ipcRenderer.invoke('unattended-verify', password),
  sessionStart: (info) => ipcRenderer.send('session-start', info),
  sessionEnd: () => ipcRenderer.send('session-end'),
  sendInput: (ev) => ipcRenderer.send('input', ev),
  forceStop: () => ipcRenderer.send('force-stop'),
  onToggleUnattended: (cb) => ipcRenderer.on('toggle-unattended', (e, v) => cb(v)),
  onForceStop: (cb) => ipcRenderer.on('force-stop', () => cb()),
  onSessionInfo: (cb) => ipcRenderer.on('session-info', (e, info) => cb(info)),
  // operatore / finestra viewer
  openViewer: (target) => ipcRenderer.invoke('open-viewer', target),
  onViewerTarget: (cb) => ipcRenderer.on('viewer-target', (e, t) => cb(t)),
  // rubrica dei dispositivi
  book: {
    list: () => ipcRenderer.invoke('book-list'),
    save: (entry) => ipcRenderer.invoke('book-save', entry),
    remove: (key) => ipcRenderer.invoke('book-delete', key),
    folderSave: (f) => ipcRenderer.invoke('book-folder-save', f),
    folderDelete: (key) => ipcRenderer.invoke('book-folder-delete', key),
    move: (m) => ipcRenderer.invoke('book-move', m),
    pass: (key) => ipcRenderer.invoke('book-pass', key),
    used: (id, name) => ipcRenderer.invoke('book-used', id, name),
    exportFile: () => ipcRenderer.invoke('book-export'),
    importFile: () => ipcRenderer.invoke('book-import')
  },
  // file ricevuti: scritti su disco a blocchi dal main process
  xfer: {
    open: (meta) => ipcRenderer.invoke('xfer-open', meta),
    write: (handle, data) => ipcRenderer.invoke('xfer-write', handle, data),
    close: (handle) => ipcRenderer.invoke('xfer-close', handle),
    abort: (handle) => ipcRenderer.invoke('xfer-abort', handle),
    show: (p) => ipcRenderer.invoke('xfer-show', p)
  }
});
