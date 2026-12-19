// Chrome Web Store extensions: download the CRX, unpack it and load it into a
// session with Electron's own extension support (not the userData/extensions
// shim, which only injects content scripts).
const { net, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');

const ID_RE = /^[a-p]{32}$/;
// an error with its English text beside the Polish one (main.js picks by language)
const fail = (pl, en) => Object.assign(new Error(pl), { en });

let rootDir = '';
let stateFile = '';
let state = {};          // id -> { enabled, installedAt, version }
let targetSession = null;

function init(userDataPath, ses) {
  rootDir = path.join(userDataPath, 'webstore-extensions');
  stateFile = path.join(userDataPath, 'webstore-extensions.json');
  targetSession = ses;
  fs.mkdirSync(rootDir, { recursive: true });
  let read = false;
  try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; read = true; } catch (_) { state = {}; }
  // Folders nobody knows about any more: an extension that was removed while
  // Windows still held some of its files, or an installation that was cut
  // short. Only when the list itself was read: without it nothing is deleted.
  if (read) {
    try {
      for (const name of fs.readdirSync(rootDir)) {
        const left = (ID_RE.test(name) && !state[name]) || /^\.[a-p]{32}-\d+$/.test(name);
        if (left) fs.rm(path.join(rootDir, name), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }, () => {});
      }
    } catch (_) {}
  }
}

function saveState() {
  try { fs.writeFileSync(stateFile, JSON.stringify(state, null, 2)); } catch (_) {}
}

function extApi() {
  // session.extensions arrived in Electron 35; older builds have it on session
  return targetSession.extensions || targetSession;
}

// Accept a bare id or any Chrome Web Store link that contains one
function parseId(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (ID_RE.test(s)) return s;
  const m = s.match(/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/(?:[^/?#]+\/)?([a-p]{32})/);
  return m ? m[1] : null;
}

// ----- CRX -----

function readVarint(buf, pos) {
  let result = 0, shift = 0, b;
  do {
    if (pos >= buf.length) throw new Error('bad varint');
    b = buf[pos++];
    result += (b & 0x7f) * 2 ** shift;
    shift += 7;
  } while (b & 0x80);
  return [result, pos];
}

// Minimal protobuf walk: returns [{field, value(Buffer)}] for length-delimited fields
function protoFields(buf) {
  const out = [];
  let pos = 0;
  while (pos < buf.length) {
    let tag; [tag, pos] = readVarint(buf, pos);
    const field = Math.floor(tag / 8), wire = tag & 7;
    if (wire === 2) {
      let len; [len, pos] = readVarint(buf, pos);
      out.push({ field, value: buf.subarray(pos, pos + len) });
      pos += len;
    } else if (wire === 0) {
      [, pos] = readVarint(buf, pos);
    } else if (wire === 5) pos += 4;
    else if (wire === 1) pos += 8;
    else throw new Error('bad wire type');
  }
  return out;
}

function idFromKey(key) {
  const hex = crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);
  return hex.replace(/[0-9a-f]/g, c => String.fromCharCode(97 + parseInt(c, 16)));
}

// Returns { zip, publicKey } where publicKey is the key whose hash is the id
function parseCrx(buf, expectedId) {
  if (buf.length < 16 || buf.toString('latin1', 0, 4) !== 'Cr24') throw fail('To nie jest plik CRX', 'This is not a CRX file');
  const version = buf.readUInt32LE(4);
  if (version === 3) {
    const headerLen = buf.readUInt32LE(8);
    const header = buf.subarray(12, 12 + headerLen);
    let publicKey = null;
    for (const f of protoFields(header)) {
      if (f.field !== 2 && f.field !== 3) continue; // sha256_with_rsa / sha256_with_ecdsa
      const key = protoFields(f.value).find(x => x.field === 1)?.value;
      if (key && idFromKey(key) === expectedId) { publicKey = key; break; }
    }
    return { zip: buf.subarray(12 + headerLen), publicKey };
  }
  if (version === 2) {
    const keyLen = buf.readUInt32LE(8), sigLen = buf.readUInt32LE(12);
    const key = buf.subarray(16, 16 + keyLen);
    return { zip: buf.subarray(16 + keyLen + sigLen), publicKey: idFromKey(key) === expectedId ? key : null };
  }
  throw fail('Nieobsługiwana wersja CRX: ' + version, 'Unsupported CRX version: ' + version);
}

// ----- ZIP (stored + deflate, no zip64) -----

function unzipTo(zip, destDir) {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw fail('Uszkodzone archiwum rozszerzenia', 'The extension archive is damaged');
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const root = path.resolve(destDir);

  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw fail('Uszkodzone archiwum rozszerzenia', 'The extension archive is damaged');
    const method = zip.readUInt16LE(p + 10);
    const compSize = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const localOff = zip.readUInt32LE(p + 42);
    const name = zip.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (compSize === 0xffffffff || localOff === 0xffffffff) throw fail('Archiwum ZIP64 nie jest obsługiwane', 'ZIP64 archives are not supported');
    const target = path.resolve(root, name);
    if (target !== root && !target.startsWith(root + path.sep)) continue; // path traversal
    if (name.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); continue; }

    const lNameLen = zip.readUInt16LE(localOff + 26);
    const lExtraLen = zip.readUInt16LE(localOff + 28);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = zip.subarray(start, start + compSize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw);
    else throw fail('Nieobsługiwana kompresja w archiwum', 'Unsupported compression in the archive');

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
}

// ----- Manifest helpers -----

function readManifest(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
}

// Resolve "__MSG_name__" strings from _locales
function localize(dir, manifest, value) {
  if (typeof value !== 'string') return value || '';
  const m = value.match(/^__MSG_(.+)__$/);
  if (!m) return value;
  const key = m[1].toLowerCase();
  const langs = [...new Set(['pl', 'en', 'en_US', manifest.default_locale].filter(Boolean))];
  for (const lang of langs) {
    try {
      const msgs = JSON.parse(fs.readFileSync(path.join(dir, '_locales', lang, 'messages.json'), 'utf8'));
      const hit = Object.entries(msgs).find(([k]) => k.toLowerCase() === key);
      if (hit?.[1]?.message) return hit[1].message;
    } catch (_) {}
  }
  return value;
}

function iconDataUrl(dir, manifest) {
  const icons = manifest.icons || manifest.action?.default_icon || manifest.browser_action?.default_icon;
  if (!icons) return '';
  const file = typeof icons === 'string' ? icons
    : icons[Object.keys(icons).map(Number).sort((a, b) => b - a).find(s => s <= 128) || Object.keys(icons)[0]];
  if (!file) return '';
  try {
    const full = path.resolve(dir, file);
    if (!full.startsWith(path.resolve(dir))) return '';
    const ext = path.extname(full).slice(1).toLowerCase();
    const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png';
    return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
  } catch (_) { return ''; }
}

function popupPath(manifest) {
  return manifest.action?.default_popup || manifest.browser_action?.default_popup || '';
}
function optionsPath(manifest) {
  return manifest.options_ui?.page || manifest.options_page || '';
}

// ----- Loading -----

async function loadOne(id) {
  const dir = path.join(rootDir, id);
  const api = extApi();
  if (api.getExtension(id)) return api.getExtension(id);
  return api.loadExtension(dir, { allowFileAccess: false });
}

function unloadOne(id) {
  const api = extApi();
  if (api.getExtension(id)) api.removeExtension(id);
}

async function loadAll() {
  for (const [id, s] of Object.entries(state)) {
    if (!ID_RE.test(id) || !s.enabled || !fs.existsSync(path.join(rootDir, id, 'manifest.json'))) continue;
    try { await loadOne(id); }
    catch (e) { console.warn(`[webstore] ${id} failed to load:`, e.message); }
  }
}

// ----- Public API -----

async function download(id) {
  const url = 'https://clients2.google.com/service/update2/crx?response=redirect'
    + `&prodversion=${process.versions.chrome}&acceptformat=crx2,crx3`
    + `&x=${encodeURIComponent(`id=${id}&installsource=ondemand&uc`)}`;
  const res = await net.fetch(url);
  if (!res.ok) throw fail(`Chrome Web Store odpowiedział ${res.status}`, `The Chrome Web Store answered ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw fail('Rozszerzenie niedostępne (może być płatne lub usunięte)', 'The extension is not available (it may be paid or removed)');
  return buf;
}

async function install(id) {
  if (!ID_RE.test(id)) throw fail('Nieprawidłowy identyfikator rozszerzenia', 'This is not a valid extension ID');
  const crx = await download(id);
  const { zip, publicKey } = parseCrx(crx, id);

  const finalDir = path.join(rootDir, id);
  const tmpDir = path.join(rootDir, `.${id}-${Date.now()}`);
  try {
    unzipTo(zip, tmpDir);
    const manifest = readManifest(tmpDir);
    // Keep the store id: Electron derives the id from "key" when present
    if (publicKey && !manifest.key) {
      manifest.key = publicKey.toString('base64');
      fs.writeFileSync(path.join(tmpDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    }
    unloadOne(id);
    fs.rmSync(finalDir, { recursive: true, force: true });
    fs.renameSync(tmpDir, finalDir);
  } catch (e) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw e;
  }

  // An update keeps the extension switched off if it was off
  const enabled = state[id] ? state[id].enabled !== false : true;
  if (enabled) {
    const ext = await loadOne(id);
    if (ext.id !== id) console.warn(`[webstore] loaded as ${ext.id}, store id ${id}`);
  }
  const manifest = readManifest(finalDir);
  state[id] = { enabled, installedAt: state[id]?.installedAt || Date.now(), version: manifest.version };
  saveState();
  return { id, name: localize(finalDir, manifest, manifest.name), version: manifest.version };
}

function list() {
  return Object.entries(state).filter(([id]) => ID_RE.test(id)).map(([id, s]) => {
    const dir = path.join(rootDir, id);
    let manifest;
    try { manifest = readManifest(dir); } catch (_) { return null; }
    return {
      id,
      name: localize(dir, manifest, manifest.name) || id,
      description: localize(dir, manifest, manifest.description),
      version: manifest.version || '',
      enabled: !!s.enabled,
      icon: iconDataUrl(dir, manifest),
      hasPopup: !!popupPath(manifest),
      hasOptions: !!optionsPath(manifest),
      mv: manifest.manifest_version || 2,
    };
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

async function setEnabled(id, enabled) {
  if (!state[id]) return false;
  state[id].enabled = !!enabled;
  saveState();
  if (enabled) await loadOne(id); else unloadOne(id);
  return true;
}

// The extension is forgotten first, so it is gone even when Windows still
// holds one of its files for a moment; what could not be deleted now is
// deleted at the next start (see init).
function remove(id) {
  if (!ID_RE.test(id)) return false;
  try { unloadOne(id); } catch (_) {}
  delete state[id];
  saveState();
  fs.promises.rm(path.join(rootDir, id), { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
    .catch(e => console.warn(`[webstore] ${id}: files left for the next start:`, e.message));
  return true;
}

function nameOf(id) {
  try {
    const dir = path.join(rootDir, id);
    const m = readManifest(dir);
    return localize(dir, m, m.name);
  } catch (_) { return id; }
}

// The toolbar popup, in a small frameless window under the icon that opened
// it (anchor = the icon's rect in the main window's page, in CSS pixels).
// Like Chrome, it takes the size of its page and closes when it loses focus.
let openPopupWin = null;
function openPopup(id, parent, anchor) {
  const ext = extApi().getExtension(id);
  if (!ext) return false;
  const page = popupPath(ext.manifest);
  if (!page) return false;
  if (openPopupWin && !openPopupWin.isDestroyed()) {
    const same = openPopupWin.__extId === id;
    openPopupWin.close();
    if (same) return true; // second click on the icon closes it
  }
  const win = new BrowserWindow({
    width: 360, height: 480, frame: false,
    parent, show: false, resizable: false, minimizable: false, maximizable: false, skipTaskbar: true,
    title: nameOf(id), backgroundColor: '#ffffff',
    webPreferences: { session: targetSession, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.__extId = id;
  openPopupWin = win;

  const place = (w, h) => {
    if (!parent || parent.isDestroyed()) return;
    const c = parent.getContentBounds();
    const zoom = parent.webContents.getZoomFactor() || 1;
    let x, y;
    if (anchor) {
      x = Math.round(c.x + (anchor.x + anchor.w) * zoom - w);
      y = Math.round(c.y + (anchor.y + anchor.h) * zoom + 6);
    } else {
      x = c.x + c.width - w - 16;
      y = c.y + 80;
    }
    win.setBounds({ x: Math.max(c.x + 8, x), y, width: w, height: h });
  };
  place(360, 480);

  win.webContents.on('did-finish-load', async () => {
    try {
      // Let the page lay itself out, then fit the window to it (Chrome's limits: 25..800 x 25..600)
      await new Promise(r => setTimeout(r, 60));
      const size = await win.webContents.executeJavaScript(
        '({ w: Math.ceil(document.documentElement.scrollWidth), h: Math.ceil(document.documentElement.scrollHeight) })');
      const w = Math.min(800, Math.max(25, size.w || 360));
      const h = Math.min(600, Math.max(25, size.h || 480));
      place(w, h);
    } catch (_) {}
    if (!win.isDestroyed()) win.show();
  });
  win.loadURL(`chrome-extension://${id}/${page.replace(/^\//, '')}`);
  win.on('blur', () => { if (!win.isDestroyed() && !win.webContents.isDevToolsOpened()) win.close(); });
  win.on('closed', () => { if (openPopupWin === win) openPopupWin = null; });
  return true;
}

// ----- Updates -----

function newer(a, b) {
  const pa = String(a || '').split('.').map(Number), pb = String(b || '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

// Asks the store which installed extensions have a newer version (one request
// for all of them) and installs those. Returns the names that were updated.
async function checkUpdates() {
  const items = list();
  if (!items.length) return [];
  const xs = items.map(x => `&x=${encodeURIComponent(`id=${x.id}&v=${x.version}&uc`)}`).join('');
  const url = 'https://clients2.google.com/service/update2/crx?response=updatecheck'
    + `&prodversion=${process.versions.chrome}&acceptformat=crx2,crx3${xs}`;
  const res = await net.fetch(url);
  if (!res.ok) throw new Error(`update check ${res.status}`);
  const xml = await res.text();
  const updated = [];
  for (const m of xml.matchAll(/<app appid="([a-p]{32})"[^>]*>([\s\S]*?)<\/app>/g)) {
    const [, id, body] = m;
    const v = body.match(/<updatecheck[^>]*\bversion="([^"]+)"/)?.[1];
    const cur = items.find(x => x.id === id);
    if (!cur || !v || !newer(v, cur.version)) continue;
    try {
      const info = await install(id);
      updated.push(`${info.name} ${info.version}`);
    } catch (e) {
      console.warn(`[webstore] update of ${id} failed:`, e.message);
    }
  }
  state.__lastUpdateCheck = Date.now();
  saveState();
  return updated;
}

function lastUpdateCheck() {
  return state.__lastUpdateCheck || 0;
}

function optionsUrl(id) {
  const ext = extApi().getExtension(id);
  const page = ext && optionsPath(ext.manifest);
  return page ? `chrome-extension://${id}/${page.replace(/^\//, '')}` : null;
}

module.exports = { init, loadAll, parseId, install, list, setEnabled, remove, nameOf, openPopup, optionsUrl, checkUpdates, lastUpdateCheck };
