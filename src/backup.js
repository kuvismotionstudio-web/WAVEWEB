// ===== WAVEWEB — backup and moving the profile =====
// One .wwbackup file holds what makes the browser "yours": settings,
// bookmarks, saved sessions, notes, the password vault (still locked with its
// PIN) and, when asked for, history. It can be protected with a password
// (AES-256-GCM, key from scrypt). Restoring first saves the present state to
// the profile's "backups" folder, then writes the files and restarts.
'use strict';

const { app, dialog, ipcMain, session } = require('electron');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

module.exports = function backup({ userDataPath, getMainWindow, runningFlag }) {
  const MAGIC = 'WAVEWEB-BACKUP';
  const FORMAT = 1;
  const EXT = 'wwbackup';
  const MAX_BYTES = 400 * 1024 * 1024;
  // Only these names are ever read from a copy or written back: a file from
  // somewhere else cannot put anything outside this list on disk.
  const FILES = [
    'settings.json', 'bookmarks.json', 'tab-groups.json', 'user-scripts.json',
    'watches.json', 'site-permissions.json', 'ad-whitelist.json', 'adblock.json',
    'sessions.json', 'last-session.json', 'passwords.enc',
  ];
  const HISTORY = 'history.json';
  // Values the browser window keeps for itself (notes, reading list, theme…)
  const LOCAL_KEY = /^(ww_|ww-|wp_)[\w.:-]{1,120}$/;
  const LOCAL_SKIP = new Set(['ww_focus_ends', 'ww_focus_start', 'ww_focus_hits', 'ww_focus_plan_done', 'ww_closed_tabs', 'ww_default_asked']);
  const SCRYPT = { N: 32768, r: 8, p: 1 };
  const safetyDir = path.join(userDataPath, 'backups');
  const SAFETY_KEEP = 3;

  let opened = null;   // the copy chosen for restoring: { sealed, payload }
  let ready = null;    // the payload approved for writing, between "restore" and "finish"

  const derive = (password, salt, params = SCRYPT) => new Promise((resolve, reject) => {
    crypto.scrypt(String(password), salt, 32, { ...params, maxmem: 256 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key)));
  });
  const aad = header => Buffer.from([MAGIC, header.format, header.created].join('|'));

  function cleanLocal(local) {
    const out = {};
    if (!local || typeof local !== 'object') return out;
    for (const [key, value] of Object.entries(local)) {
      if (typeof value !== 'string' || !LOCAL_KEY.test(key) || LOCAL_SKIP.has(key)) continue;
      out[key] = value;
    }
    return out;
  }

  function collect(withHistory, local) {
    const files = {};
    for (const name of withHistory ? [...FILES, HISTORY] : FILES) {
      try {
        const file = path.join(userDataPath, name);
        if (fs.existsSync(file)) files[name] = fs.readFileSync(file).toString('base64');
      } catch (_) {}
    }
    return { files, local: cleanLocal(local) };
  }

  async function seal(payload, password) {
    const raw = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
    const header = { magic: MAGIC, format: FORMAT, app: app.getVersion(), created: Date.now(), encrypted: !!password };
    if (!password) return JSON.stringify({ ...header, data: raw.toString('base64') });
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = await derive(password, salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad(header));
    const data = Buffer.concat([cipher.update(raw), cipher.final()]);
    return JSON.stringify({
      ...header,
      kdf: { name: 'scrypt', ...SCRYPT, salt: salt.toString('base64') },
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: data.toString('base64'),
    });
  }

  // Throws 'password' when the password does not fit, 'damaged' for anything else
  async function unseal(sealed, password) {
    let raw;
    if (sealed.encrypted) {
      const kdf = sealed.kdf || {};
      const params = { N: Number(kdf.N), r: Number(kdf.r), p: Number(kdf.p) };
      // a made-up file must not be able to ask for hours of work
      if (kdf.name !== 'scrypt' || !(params.N >= 1024 && params.N <= 262144) || params.r !== 8 || !(params.p >= 1 && params.p <= 4)) throw new Error('damaged');
      try {
        const key = await derive(password, Buffer.from(String(kdf.salt), 'base64'), params);
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(String(sealed.iv), 'base64'));
        decipher.setAAD(aad(sealed));
        decipher.setAuthTag(Buffer.from(String(sealed.tag), 'base64'));
        raw = Buffer.concat([decipher.update(Buffer.from(String(sealed.data), 'base64')), decipher.final()]);
      } catch (_) {
        throw new Error('password');
      }
    } else {
      raw = Buffer.from(String(sealed.data), 'base64');
    }
    let parsed;
    try { parsed = JSON.parse(zlib.gunzipSync(raw, { maxOutputLength: MAX_BYTES * 3 }).toString('utf8')); } catch (_) { throw new Error('damaged'); }
    if (!parsed || typeof parsed !== 'object' || !parsed.files || typeof parsed.files !== 'object') throw new Error('damaged');
    // keep only known files that are what they claim to be
    const files = {};
    for (const name of [...FILES, HISTORY]) {
      const value = parsed.files[name];
      if (typeof value !== 'string') continue;
      const bytes = Buffer.from(value, 'base64');
      if (name.endsWith('.json')) {
        try { JSON.parse(bytes.toString('utf8')); } catch (_) { continue; }
      }
      files[name] = bytes;
    }
    return { files, local: cleanLocal(parsed.local) };
  }

  const countOf = (payload, name) => {
    if (!payload.files[name]) return null;
    try {
      const data = JSON.parse(payload.files[name].toString('utf8'));
      return Array.isArray(data) ? data.length : (data && typeof data === 'object' ? Object.keys(data).length : 0);
    } catch (_) { return 0; }
  };
  const localCount = (payload, key) => {
    try {
      const data = JSON.parse(payload.local[key] || 'null');
      return Array.isArray(data) ? data.length : null;
    } catch (_) { return null; }
  };
  // What the window shows before anything is restored
  function summary(payload) {
    return {
      settings: !!payload.files['settings.json'],
      bookmarks: countOf(payload, 'bookmarks.json'),
      history: countOf(payload, HISTORY),
      sessions: countOf(payload, 'sessions.json'),
      scripts: countOf(payload, 'user-scripts.json'),
      watches: countOf(payload, 'watches.json'),
      passwords: !!payload.files['passwords.enc'],
      notes: localCount(payload, 'ww_notes'),
      reading: localCount(payload, 'ww_readinglist'),
    };
  }

  const stamp = (date = new Date()) => {
    const two = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  };

  // --- make a copy
  ipcMain.handle('backup-create', async (e, opts = {}) => {
    const win = getMainWindow();
    const password = typeof opts.password === 'string' ? opts.password : '';
    const result = await dialog.showSaveDialog(win, {
      title: 'WAVEWEB',
      defaultPath: path.join(app.getPath('documents'), `WAVEWEB-${stamp()}.${EXT}`),
      filters: [{ name: 'WAVEWEB backup', extensions: [EXT] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    try {
      const payload = collect(!!opts.history, opts.local);
      const text = await seal(payload, password);
      fs.writeFileSync(result.filePath, text);
      const check = await unseal(JSON.parse(fs.readFileSync(result.filePath, 'utf8')), password);
      return { ok: true, path: result.filePath, name: path.basename(result.filePath), bytes: Buffer.byteLength(text), encrypted: !!password, summary: summary(check) };
    } catch (err) {
      return { error: 'write' };
    }
  });

  // --- choose a copy to restore from
  ipcMain.handle('backup-open', async () => {
    const win = getMainWindow();
    const result = await dialog.showOpenDialog(win, {
      title: 'WAVEWEB',
      properties: ['openFile'],
      filters: [{ name: 'WAVEWEB backup', extensions: [EXT] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    opened = null;
    ready = null;
    try {
      const file = result.filePaths[0];
      if (fs.statSync(file).size > MAX_BYTES) return { error: 'damaged' };
      const sealed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!sealed || sealed.magic !== MAGIC || typeof sealed.data !== 'string') return { error: 'notBackup' };
      if (!(Number(sealed.format) <= FORMAT)) return { error: 'newer' };
      opened = { sealed, payload: null };
      const info = { name: path.basename(file), created: Number(sealed.created) || 0, app: String(sealed.app || ''), encrypted: !!sealed.encrypted, summary: null };
      if (!sealed.encrypted) {
        opened.payload = await unseal(sealed, '');
        info.summary = summary(opened.payload);
      }
      return info;
    } catch (err) {
      opened = null;
      return { error: err && err.message === 'damaged' ? 'damaged' : 'notBackup' };
    }
  });

  ipcMain.handle('backup-unlock', async (e, password) => {
    if (!opened) return { error: 'damaged' };
    try {
      opened.payload = await unseal(opened.sealed, typeof password === 'string' ? password : '');
      return { summary: summary(opened.payload) };
    } catch (err) {
      return { error: err && err.message === 'password' ? 'password' : 'damaged' };
    }
  });

  // --- restore, step 1: put the present state aside, hand the window its values
  ipcMain.handle('backup-restore', async (e, local) => {
    if (!opened || !opened.payload) return { error: 'damaged' };
    try {
      fs.mkdirSync(safetyDir, { recursive: true });
      const now = new Date();
      const two = n => String(n).padStart(2, '0');
      const name = `before-restore-${stamp(now)}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.${EXT}`;
      fs.writeFileSync(path.join(safetyDir, name), await seal(collect(true, local), ''));
      const old = fs.readdirSync(safetyDir).filter(file => file.startsWith('before-restore-') && file.endsWith('.' + EXT)).sort();
      old.slice(0, Math.max(0, old.length - SAFETY_KEEP)).forEach(file => { try { fs.unlinkSync(path.join(safetyDir, file)); } catch (_) {} });
    } catch (err) {
      // without a way back nothing is replaced
      return { error: 'safety' };
    }
    ready = opened.payload;
    return { ok: true, local: ready.local };
  });

  // --- restore, step 2: write the files and start again
  ipcMain.handle('backup-finish', async () => {
    if (!ready) return { error: 'damaged' };
    const payload = ready;
    ready = null;
    try {
      const win = getMainWindow();
      try { session.defaultSession.flushStorageData(); } catch (_) {}
      try { win && win.webContents.session.flushStorageData(); } catch (_) {}
      await new Promise(resolve => setTimeout(resolve, 700));
      for (const [name, bytes] of Object.entries(payload.files)) {
        let data = bytes;
        if (name === 'settings.json') {
          // a downloads folder from another computer may not exist here
          try {
            const settings = JSON.parse(bytes.toString('utf8'));
            if (settings && settings.downloadPath && !fs.existsSync(settings.downloadPath)) delete settings.downloadPath;
            data = Buffer.from(JSON.stringify(settings, null, 2), 'utf8');
          } catch (_) {}
        }
        const target = path.join(userDataPath, name);
        fs.writeFileSync(target + '.restore', data);
        fs.renameSync(target + '.restore', target);
      }
      // a clean start: no "restore the tabs after a crash" question
      try { fs.rmSync(runningFlag, { force: true }); } catch (_) {}
    } catch (err) {
      return { error: 'write' };
    }
    // Leaving at once, without the usual saving on the way out, so nothing
    // written above is replaced by what this run still has in memory.
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });
};
