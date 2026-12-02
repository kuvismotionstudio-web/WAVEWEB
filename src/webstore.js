// Chrome Web Store extensions: download the CRX, unpack it and load it into a
// session with Electron's own extension support (not the userData/extensions
// shim, which only injects content scripts).
const { net, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');

const ID_RE = /^[a-p]{32}$/;

let rootDir = '';
let stateFile = '';
let state = {};          // id -> { enabled, installedAt, version }
let targetSession = null;

function init(userDataPath, ses) {
  rootDir = path.join(userDataPath, 'webstore-extensions');
  stateFile = path.join(userDataPath, 'webstore-extensions.json');
  targetSession = ses;
  fs.mkdirSync(rootDir, { recursive: true });
  try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch (_) { state = {}; }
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
  if (buf.length < 16 || buf.toString('latin1', 0, 4) !== 'Cr24') throw new Error('To nie jest plik CRX');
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
  throw new Error('Nieobsługiwana wersja CRX: ' + version);
}

// ----- ZIP (stored + deflate, no zip64) -----

function unzipTo(zip, destDir) {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Uszkodzone archiwum rozszerzenia');
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const root = path.resolve(destDir);

  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('Uszkodzone archiwum rozszerzenia');
    const method = zip.readUInt16LE(p + 10);
    const compSize = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const localOff = zip.readUInt32LE(p + 42);
    const name = zip.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (compSize === 0xffffffff || localOff === 0xffffffff) throw new Error('Archiwum ZIP64 nie jest obsługiwane');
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
    else throw new Error('Nieobsługiwana kompresja w archiwum');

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
    if (!s.enabled || !fs.existsSync(path.join(rootDir, id, 'manifest.json'))) continue;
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
  if (!res.ok) throw new Error(`Chrome Web Store odpowiedział ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('Rozszerzenie niedostępne (może być płatne lub usunięte)');
  return buf;
}

async function install(id) {
  if (!ID_RE.test(id)) throw new Error('Nieprawidłowy identyfikator rozszerzenia');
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

  const ext = await loadOne(id);
  const manifest = readManifest(finalDir);
  state[id] = { enabled: true, installedAt: state[id]?.installedAt || Date.now(), version: manifest.version };
  saveState();
  if (ext.id !== id) console.warn(`[webstore] loaded as ${ext.id}, store id ${id}`);
  return { id, name: localize(finalDir, manifest, manifest.name), version: manifest.version };
}

function list() {
  return Object.entries(state).map(([id, s]) => {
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

function remove(id) {
  if (!ID_RE.test(id)) return false;
  unloadOne(id);
  fs.rmSync(path.join(rootDir, id), { recursive: true, force: true });
  delete state[id];
  saveState();
  return true;
}

function nameOf(id) {
  try {
    const dir = path.join(rootDir, id);
    const m = readManifest(dir);
    return localize(dir, m, m.name);
  } catch (_) { return id; }
}

// The toolbar popup, in a small window next to the main one
function openPopup(id, parent) {
  const ext = extApi().getExtension(id);
  if (!ext) return false;
  const page = popupPath(ext.manifest);
  if (!page) return false;
  const win = new BrowserWindow({
    width: 380, height: 560,
    parent, show: false, resizable: true, minimizable: false, maximizable: false,
    title: nameOf(id), autoHideMenuBar: true, backgroundColor: '#ffffff',
    webPreferences: { session: targetSession, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  if (parent && !parent.isDestroyed()) {
    const b = parent.getBounds();
    win.setPosition(b.x + b.width - 400, b.y + 90);
  }
  win.loadURL(`chrome-extension://${id}/${page.replace(/^\//, '')}`);
  win.once('ready-to-show', () => win.show());
  win.on('blur', () => { if (!win.isDestroyed() && !win.webContents.isDevToolsOpened()) win.close(); });
  return true;
}

function optionsUrl(id) {
  const ext = extApi().getExtension(id);
  const page = ext && optionsPath(ext.manifest);
  return page ? `chrome-extension://${id}/${page.replace(/^\//, '')}` : null;
}

module.exports = { init, loadAll, parseId, install, list, setEnabled, remove, nameOf, openPopup, optionsUrl };
