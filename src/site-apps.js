// ===== Sites installed as apps =====
// A site gets a shortcut (Desktop, Start menu) with its own icon. The shortcut
// starts WAVEWEB with --ww-app=<id>; the site then opens in a window of its
// own, without the browser's bars. The list of apps lives in the settings
// file (settings.siteApps), kept by the window (renderer/siteapps.js); this
// file makes and removes the shortcut and icon files and reads the list when
// a shortcut is used.
// Windows only: shortcut files are a Windows thing.
'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ID = /^[a-f0-9]{10}$/;
const isWebUrl = url => typeof url === 'string' && /^https?:\/\//i.test(url) && url.length <= 2000;
const cleanName = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() : '');
// A name that can be a file name on Windows
function fileName(name) {
  const base = name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim();
  return base && !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? base : 'WAVEWEB app';
}

// The id a command line asks for, or null
function idFromArgs(argv) {
  for (const arg of argv.slice(1)) {
    const m = /^--ww-app=([a-f0-9]{10})$/.exec(String(arg || ''));
    if (m) return m[1];
  }
  return null;
}

// A 256x256 PNG wrapped as an .ico file (Windows reads a PNG inside an icon as it is)
function icoFromPng(png) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0);   // reserved
  head.writeUInt16LE(1, 2);   // an icon
  head.writeUInt16LE(1, 4);   // one picture
  head[6] = 0;                // width 256
  head[7] = 0;                // height 256
  head.writeUInt16LE(1, 10);  // planes
  head.writeUInt16LE(32, 12); // bits per pixel
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}
function pngFromDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,') || dataUrl.length > 1500000) return null;
  const png = Buffer.from(dataUrl.slice(22), 'base64');
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (png.length < 33 || !png.subarray(0, 8).equals(sig) || png.toString('latin1', 12, 16) !== 'IHDR') return null;
  if (png.readUInt32BE(16) !== 256 || png.readUInt32BE(20) !== 256) return null;
  return png;
}

function setup({ ipcMain, app, shell, getMainWindow, loadSettings, openWindow }) {
  const supported = process.platform === 'win32';
  const iconDir = path.join(app.getPath('userData'), 'site-apps');
  const iconFile = id => path.join(iconDir, id + '.ico');
  // WW_SITEAPP_DIR: tests keep their shortcuts out of the real Desktop and Start menu
  const places = () => {
    const test = process.env.WW_SITEAPP_DIR;
    return {
      desktop: test ? path.join(test, 'desktop') : app.getPath('desktop'),
      start: test ? path.join(test, 'start') : path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    };
  };
  const launchArgs = id => (app.isPackaged ? '' : '"' + app.getAppPath() + '" ') + '--ww-app=' + id;
  const fromMain = e => { const main = getMainWindow(); return !!main && !main.isDestroyed() && e.sender === main.webContents; };
  const listed = id => {
    const list = loadSettings().siteApps;
    return Array.isArray(list) ? list.find(a => a && a.id === id && isWebUrl(a.url)) || null : null;
  };
  // Only a shortcut of ours, in one of our two folders, for this very app
  function ownLink(file, id) {
    if (typeof file !== 'string' || path.extname(file).toLowerCase() !== '.lnk') return false;
    const dir = path.resolve(path.dirname(file)).toLowerCase();
    const p = places();
    if (dir !== path.resolve(p.desktop).toLowerCase() && dir !== path.resolve(p.start).toLowerCase()) return false;
    try { return String(shell.readShortcutLink(file).args || '').includes('--ww-app=' + id); } catch (_) { return false; }
  }

  // Opens the window of an installed app; false when the id is not on the list
  function open(id) {
    const entry = ID.test(id || '') ? listed(id) : null;
    if (!entry) return false;
    const icon = fs.existsSync(iconFile(id)) ? iconFile(id) : '';
    return openWindow({
      url: entry.url, title: cleanName(entry.name) || entry.url,
      app: { id, name: cleanName(entry.name) || entry.url, icon, appId: 'com.waveweb.browser.app.' + id, relaunch: '"' + process.execPath + '" ' + launchArgs(id) },
    });
  }

  ipcMain.handle('site-app-info', (e) => (fromMain(e) ? { supported } : null));

  ipcMain.handle('site-app-create', (e, info) => {
    if (!fromMain(e) || !supported || !info || typeof info !== 'object') return { ok: false, why: 'unsupported' };
    const name = cleanName(info.name);
    if (!name || !isWebUrl(info.url)) return { ok: false, why: 'input' };
    const png = pngFromDataUrl(info.icon);
    if (!png) return { ok: false, why: 'icon' };
    const want = [];
    const p = places();
    if (info.desktop) want.push(p.desktop);
    if (info.start) want.push(p.start);
    if (!want.length) return { ok: false, why: 'place' };
    const id = crypto.randomBytes(5).toString('hex');
    const links = [];
    try {
      fs.mkdirSync(iconDir, { recursive: true });
      fs.writeFileSync(iconFile(id), icoFromPng(png));
      for (const dir of want) {
        fs.mkdirSync(dir, { recursive: true });
        const base = fileName(name);
        let file = path.join(dir, base + '.lnk');
        for (let n = 2; fs.existsSync(file) && n < 30; n++) file = path.join(dir, base + ' (' + n + ').lnk');
        if (fs.existsSync(file)) continue;
        const done = shell.writeShortcutLink(file, 'create', {
          target: process.execPath, args: launchArgs(id), cwd: path.dirname(process.execPath),
          description: name, icon: iconFile(id), iconIndex: 0, appUserModelId: 'com.waveweb.browser.app.' + id,
        });
        if (done) links.push(file);
      }
    } catch (_) {}
    if (!links.length) {
      try { fs.unlinkSync(iconFile(id)); } catch (_) {}
      return { ok: false, why: 'write' };
    }
    return { ok: true, id, name, url: info.url, links };
  });

  ipcMain.handle('site-app-remove', (e, info) => {
    if (!fromMain(e) || !info || !ID.test(info.id || '')) return false;
    (Array.isArray(info.links) ? info.links.slice(0, 8) : []).forEach(file => {
      if (ownLink(file, info.id)) { try { fs.unlinkSync(file); } catch (_) {} }
    });
    try { fs.unlinkSync(iconFile(info.id)); } catch (_) {}
    return true;
  });

  ipcMain.handle('site-app-open', (e, id) => (fromMain(e) ? open(id) : false));

  return { open, idFromArgs, supported };
}

module.exports = { setup, idFromArgs };
