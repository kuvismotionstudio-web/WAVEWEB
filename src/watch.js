// ===== WAVEWEB — page watching =====
// The user marks a fragment of a page (a price, a status, a headline). Every
// so often the page is loaded quietly in a hidden window, the fragment is read
// again and, when it differs, the browser says what it was and what it is now.
// Checks run one at a time and only for pages the user chose to watch.
'use strict';

const { BrowserWindow, ipcMain, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

const MAX_WATCHES = 30;
const MAX_VALUE = 2000;
const INTERVALS = [5, 15, 30, 60, 360, 1440];   // minutes
const LOAD_TIMEOUT = 25000;

// Reads the fragment in the page: the first selector that matches wins.
const READ = selectors => `(() => {
  const list = ${JSON.stringify(selectors)};
  for (const s of list) {
    let el = null;
    try { el = document.querySelector(s); } catch (_) {}
    if (!el) continue;
    const text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    if (text) return text.slice(0, ${MAX_VALUE});
  }
  return null;
})()`;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, MAX_VALUE);

module.exports = function initWatch({ userDataPath, getMainWindow }) {
  const file = path.join(userDataPath, 'watches.json');
  let list = [];
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(d)) list = d; } catch (_) {}
  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => fs.promises.writeFile(file, JSON.stringify(list)).catch(() => {}), 300);
  };
  const tell = (channel, data) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) win.webContents.send(channel, data);
  };

  let busy = false;
  const queue = [];
  const checkers = new Set();   // webContents ids of the hidden windows, so a check can never start a download

  async function read(w) {
    const win = new BrowserWindow({
      show: false, width: 1366, height: 900, skipTaskbar: true, focusable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    });
    const wc = win.webContents;
    wc.setAudioMuted(true);
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-prevent-unload', e => e.preventDefault());
    checkers.add(wc.id);
    const wcId = wc.id;
    try {
      const loaded = await Promise.race([
        wc.loadURL(w.url).then(() => true, () => false),
        sleep(LOAD_TIMEOUT).then(() => 'slow'),
      ]);
      if (loaded === false) return { error: 'load' };
      // pages often fill prices and statuses in after the first paint
      for (let i = 0; i < 4; i++) {
        await sleep(i ? 2500 : 1500);
        if (wc.isDestroyed()) return { error: 'load' };
        const value = await wc.executeJavaScript(READ(w.selectors), true).catch(() => null);
        if (value) return { value: clean(value) };
      }
      return { error: 'missing' };
    } finally {
      checkers.delete(wcId);
      if (!win.isDestroyed()) win.destroy();
    }
  }

  async function check(id) {
    const w = list.find(x => x.id === id);
    if (!w) return null;
    const res = await read(w).catch(() => ({ error: 'load' }));
    const now = list.find(x => x.id === id);   // may have been removed meanwhile
    if (!now) return null;
    now.checkedAt = Date.now();
    now.error = res.error || '';
    let changed = false;
    if (res.value && res.value !== now.value) {
      now.prev = now.value;
      now.value = res.value;
      now.changedAt = Date.now();
      now.seen = false;
      now.history = [...(now.history || []), { ts: now.changedAt, value: res.value }].slice(-12);
      changed = true;
    }
    save();
    tell(changed ? 'watch-changed' : 'watch-checked', now);
    return now;
  }

  async function drain() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) await check(queue.shift());
    } finally { busy = false; }
  }
  const enqueue = id => { if (!queue.includes(id)) queue.push(id); drain(); };

  // once a minute: whatever is due goes to the queue
  setInterval(() => {
    const now = Date.now();
    for (const w of list) {
      if (w.paused) continue;
      if (now - (w.checkedAt || 0) >= (w.intervalMin || 30) * 60000) enqueue(w.id);
    }
  }, 60000).unref?.();

  const mine = e => { const win = getMainWindow(); return !!win && e.sender === win.webContents; };

  ipcMain.handle('watch-list', e => (mine(e) ? list : []));
  ipcMain.handle('watch-add', (e, d) => {
    if (!mine(e) || !d || !/^https?:/i.test(String(d.url || ''))) return { ok: false, error: 'bad' };
    const selectors = (Array.isArray(d.selectors) ? d.selectors : []).filter(s => typeof s === 'string' && s && s.length < 600).slice(0, 3);
    const value = clean(d.value);
    if (!selectors.length || !value) return { ok: false, error: 'bad' };
    if (list.length >= MAX_WATCHES) return { ok: false, error: 'full' };
    const now = Date.now();
    const w = {
      id: now.toString(36) + Math.random().toString(36).slice(2, 7),
      url: String(d.url).slice(0, 2000), title: String(d.title || '').slice(0, 200),
      // the page's own icon, so showing the list never asks an outside service about watched sites
      favicon: /^(https?:|data:image\/)/i.test(String(d.favicon || '')) ? String(d.favicon).slice(0, 4000) : '',
      selectors, value, prev: '', createdAt: now, checkedAt: now, changedAt: 0,
      intervalMin: 30, seen: true, error: '', history: [{ ts: now, value }],
    };
    list.unshift(w);
    save();
    return { ok: true, watch: w };
  });
  ipcMain.handle('watch-remove', (e, id) => {
    if (!mine(e)) return false;
    list = list.filter(w => w.id !== id);
    save();
    return true;
  });
  ipcMain.handle('watch-update', (e, id, patch) => {
    if (!mine(e)) return null;
    const w = list.find(x => x.id === id);
    if (!w || !patch) return null;
    if (INTERVALS.includes(patch.intervalMin)) w.intervalMin = patch.intervalMin;
    if (typeof patch.paused === 'boolean') w.paused = patch.paused;
    if (patch.seen === true) w.seen = true;
    save();
    return w;
  });
  ipcMain.handle('watch-seen-all', e => {
    if (!mine(e)) return false;
    list.forEach(w => { w.seen = true; });
    save();
    return true;
  });
  ipcMain.handle('watch-check', (e, id) => {
    if (!mine(e)) return false;
    if (id) enqueue(id); else list.forEach(w => enqueue(w.id));
    return true;
  });
  // The renderer words the message (it knows the language); this shows it.
  ipcMain.on('watch-notify', (e, d) => {
    if (!mine(e) || !Notification.isSupported()) return;
    const n = new Notification({ title: String(d?.title || '').slice(0, 120), body: String(d?.body || '').slice(0, 300), silent: false });
    n.on('click', () => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      win.show(); win.focus();
      win.webContents.send('watch-open', d?.id);
    });
    n.show();
  });

  return { count: () => list.length, isChecker: wc => !!wc && checkers.has(wc.id) };
};
