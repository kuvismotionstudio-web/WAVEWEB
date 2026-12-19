'use strict';
// User scripts written for Tampermonkey / Greasemonkey.
//
// Such a script starts with a header (// ==UserScript== … // ==/UserScript==)
// that says where it runs (@match, @include, @exclude), when (@run-at) and what
// it needs (@grant, @require, @resource, @connect), and it calls GM functions
// (GM_getValue, GM_xmlhttpRequest, GM.info …) that a plain page does not have.
// This file reads the header, keeps what the scripts store, fetches their
// libraries and answers their requests. src/webview-preload.js puts the script
// into the page together with the GM functions.
//
// A script without a header is a plain snippet: it runs where the panel's
// "pattern" field says, after the page has loaded.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');
const { pathToFileURL } = require('url');

const MAX_VALUE = 2 * 1024 * 1024;         // one stored value
const MAX_VALUES = 10 * 1024 * 1024;       // everything one script stores
const MAX_ASSET = 10 * 1024 * 1024;        // one library or resource
const MAX_RESPONSE = 50 * 1024 * 1024;     // one answer to GM_xmlhttpRequest

// What the script may ask for in @grant and gets. Anything else is named in
// the panel as not available.
const SUPPORTED = new Set([
  'none', 'unsafeWindow', 'window.close', 'window.focus',
  'GM_info', 'GM.info', 'GM_log', 'GM.log',
  'GM_getValue', 'GM.getValue', 'GM_setValue', 'GM.setValue', 'GM_deleteValue', 'GM.deleteValue',
  'GM_listValues', 'GM.listValues', 'GM_addValueChangeListener', 'GM_removeValueChangeListener',
  'GM_addStyle', 'GM.addStyle', 'GM_addElement', 'GM.addElement',
  'GM_xmlhttpRequest', 'GM.xmlHttpRequest', 'GM.xmlhttpRequest',
  'GM_openInTab', 'GM.openInTab', 'GM_setClipboard', 'GM.setClipboard',
  'GM_notification', 'GM.notification',
  'GM_getResourceText', 'GM.getResourceText', 'GM_getResourceURL', 'GM.getResourceUrl', 'GM.getResourceURL',
]);

const esc = s => s.replace(/[.+?^${}()|[\]\\*]/g, '\\$&');

// @include / @exclude: an address with * for "anything", or /a regular expression/
function globRe(p) {
  if (p.length > 2 && p[0] === '/') {
    const end = p.lastIndexOf('/');
    if (end > 0) {
      try { return new RegExp(p.slice(1, end), p.slice(end + 1).includes('i') ? 'i' : ''); } catch (_) { return null; }
    }
  }
  return new RegExp('^' + esc(p).replace(/\\\*/g, '.*') + '$', 'i');
}

// @match: scheme://host/path, where *.example.com also covers example.com
function matchRe(p) {
  if (p === '<all_urls>' || p === '*') return /^(https?|file):/i;
  const m = /^(\*|[a-z][a-z0-9+.-]*):\/\/([^/]*)(\/.*)?$/i.exec(p);
  if (!m) return globRe(p);
  const scheme = m[1] === '*' ? 'https?' : esc(m[1]);
  const host = m[2];
  const any = s => esc(s).replace(/\\\*/g, '[^/]*');
  const hostRe = !host || host === '*' ? '[^/]*' : host.startsWith('*.') ? '(?:[^/]*\\.)?' + any(host.slice(2)) : any(host);
  const pathRe = m[3] ? esc(m[3]).replace(/\\\*/g, '.*') : '(?:/.*)?';
  return new RegExp('^' + scheme + '://' + hostRe + '(?::\\d+)?' + pathRe + '$', 'i');
}

function parseMeta(code) {
  const m = /^[ \t]*\/\/[ \t]*==UserScript==[ \t]*\r?\n([\s\S]*?)^[ \t]*\/\/[ \t]*==\/UserScript==/m.exec(String(code || ''));
  if (!m) return null;
  const meta = {
    name: '', version: '', description: '', namespace: '', author: '', runAt: 'document-idle',
    match: [], include: [], exclude: [], grant: [], require: [], resource: [], connect: [],
    downloadURL: '', updateURL: '', homepage: '', icon: '', str: m[0],
  };
  const excludeMatch = [];
  for (const line of m[1].split(/\r?\n/)) {
    const l = /^[ \t]*\/\/[ \t]*@([\w:.-]+)(?:[ \t]+(.*?))?[ \t]*$/.exec(line);
    if (!l) continue;
    const key = l[1], val = (l[2] || '').trim();
    if (key === 'match' && val) meta.match.push(val);
    else if (key === 'include' && val) meta.include.push(val);
    else if (key === 'exclude' && val) meta.exclude.push(val);
    else if (key === 'exclude-match' && val) excludeMatch.push(val);
    else if (key === 'grant' && val) meta.grant.push(val);
    else if (key === 'require' && val) meta.require.push(val);
    else if (key === 'connect' && val) meta.connect.push(val.toLowerCase());
    else if (key === 'resource') {
      const r = /^(\S+)\s+(\S+)/.exec(val);
      if (r) meta.resource.push([r[1], r[2]]);
    }
    else if (key === 'run-at' && val) meta.runAt = val;
    else if (key === 'homepageURL' || key === 'homepage' || key === 'website') meta.homepage = val;
    else if (key === 'icon' || key === 'iconURL') meta.icon = val;
    else if (['name', 'version', 'description', 'namespace', 'author', 'downloadURL', 'updateURL'].includes(key)) meta[key] = val;
  }
  meta.matchRe = meta.match.map(matchRe).filter(Boolean);
  meta.includeRe = meta.include.map(globRe).filter(Boolean);
  meta.excludeRe = meta.exclude.map(globRe).concat(excludeMatch.map(matchRe)).filter(Boolean);
  meta.unsupported = meta.grant.filter(g => !SUPPORTED.has(g));
  if (!['document-start', 'document-body', 'document-end', 'document-idle'].includes(meta.runAt)) {
    meta.unsupported.push('@run-at ' + meta.runAt);
    meta.runAt = '';
  }
  return meta;
}

// The panel's own "pattern" field: an address with * for "anything"
// (https://example.com/*), or just a site name: "youtube.com" covers the site
// and its subdomains.
function patternMatches(pattern, url) {
  pattern = String(pattern || '').trim();
  if (!pattern || pattern === '*') return true;
  try {
    if (!/[*/:]/.test(pattern)) {
      const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
      const want = pattern.toLowerCase().replace(/^www\./, '');
      return host === want || host.endsWith('.' + want);
    }
    return new RegExp('^' + esc(pattern).replace(/\\\*/g, '.*') + '$', 'i').test(url);
  } catch (_) { return false; }
}

// Does a saved script or style belong to this address? A header's own list of
// sites decides first; the panel's pattern can narrow it further.
function runsOn(script, meta, url) {
  if (meta) {
    const bare = url.replace(/#.*$/, '');
    const hit = list => list.some(re => re.test(bare) || re.test(url));
    if ((meta.matchRe.length || meta.includeRe.length) && !hit(meta.matchRe) && !hit(meta.includeRe)) return false;
    if (hit(meta.excludeRe)) return false;
  }
  return patternMatches(script.pattern, url);
}

// Does the script parse at all? It is only compiled here, never run. A script
// that waits at its top level (await) parses only as an async function.
function parses(code) {
  const tryAs = head => { new vm.Script(head + 'function () {\n' + code + '\n})', { filename: 'userscript', lineOffset: -1 }); };
  try { tryAs('('); return { async: false, error: '' }; } catch (first) {
    try { tryAs('(async '); return { async: true, error: '' }; } catch (_) {}
    const line = (/^userscript:(\d+)/m.exec(String(first && first.stack)) || [])[1];
    return { async: false, error: String(first && first.name) + ': ' + String(first && first.message) + (line ? ' (line ' + line + ')' : '') };
  }
}

const MIME = { css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', woff2: 'font/woff2', woff: 'font/woff', html: 'text/html', txt: 'text/plain' };

function createUserScripts({ app, ipcMain, net, clipboard, scriptsFile, userDataPath, loadJSON, saveJSON, onChange }) {
  const valuesFile = path.join(userDataPath, 'userscript-values.json');
  const cacheDir = path.join(userDataPath, 'userscript-cache');
  let appUrl = '';
  try { appUrl = pathToFileURL(app.getAppPath()).href.toLowerCase(); } catch (_) {}

  let entries = [];            // the scripts that can run: { id, s, meta }
  let byId = new Map();
  const stats = new Map();     // id -> { runs, error, waiting, assetError }; for the panel, never saved
  let values = null;           // id -> { key: JSON text }

  let changeTimer = null;
  const changed = () => {
    if (changeTimer || typeof onChange !== 'function') return;
    changeTimer = setTimeout(() => { changeTimer = null; try { onChange(); } catch (_) {} }, 400);
  };
  const stat = id => { let st = stats.get(id); if (!st) { st = { runs: 0, error: '', waiting: false, assetError: '' }; stats.set(id, st); } return st; };

  // ----- the list -----
  // Every script gets an id that stays with it: what it stores is kept under it.
  function withIds(list) {
    const seen = new Set();
    let touched = false;
    for (const s of list) {
      if (!s || typeof s !== 'object') continue;
      if (typeof s.id !== 'string' || !/^[0-9a-f]{16}$/.test(s.id) || seen.has(s.id)) {
        s.id = crypto.randomBytes(8).toString('hex');
        touched = true;
      }
      seen.add(s.id);
    }
    return touched;
  }
  function reload(given) {
    let list = Array.isArray(given) ? given : loadJSON(scriptsFile, []);
    if (!Array.isArray(list)) list = [];
    list = list.filter(s => s && typeof s === 'object');
    if (withIds(list) || Array.isArray(given)) saveJSON(scriptsFile, list);
    const before = new Map(entries.map(it => [it.id, it.s.code]));
    entries = [];
    byId = new Map();
    for (const s of list) {
      if (s.type === 'css' || s.enabled === false || s.deleted || typeof s.code !== 'string' || !s.code.trim()) continue;
      const it = { id: s.id, s, meta: parseMeta(s.code) };
      entries.push(it);
      byId.set(it.id, it);
    }
    for (const id of Array.from(stats.keys())) if (!byId.has(id)) stats.delete(id);
    failed.clear();
    for (const it of entries) {
      const st = stat(it.id);
      st.assetError = '';
      st.waiting = false;
      // a script that was rewritten starts with a clean record; the others keep theirs
      if (before.get(it.id) !== it.s.code) { st.error = ''; st.runs = 0; }
    }
    if (values) {
      let pruned = false;
      for (const id of Object.keys(values)) if (!list.some(s => s.id === id)) { delete values[id]; pruned = true; }
      if (pruned) saveValuesSoon();
    }
    for (const it of entries) if (!assetsOf(it)) fetchAssets(it);
    return list;
  }

  // ----- what scripts store (GM_setValue) -----
  let valuesTimer = null;
  const loadValues = () => {
    if (values) return values;
    const v = loadJSON(valuesFile, {});
    values = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    return values;
  };
  const flushValues = () => {
    if (!valuesTimer) return;
    clearTimeout(valuesTimer);
    valuesTimer = null;
    try { fs.writeFileSync(valuesFile, JSON.stringify(values)); } catch (_) {}
  };
  const saveValuesSoon = () => { if (!valuesTimer) valuesTimer = setTimeout(flushValues, 500); };
  const valuesOf = id => {
    const all = loadValues();
    const own = all[id];
    return own && typeof own === 'object' && !Array.isArray(own) ? own : {};
  };

  // ----- libraries and resources (@require, @resource) -----
  const mem = new Map();        // address -> its bytes
  const inFlight = new Set();
  const failed = new Set();
  const fileOf = url => path.join(cacheDir, crypto.createHash('sha256').update(url).digest('hex').slice(0, 40));
  const assetUrl = raw => {
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
      u.hash = '';
      return u.href;
    } catch (_) { return ''; }
  };
  const cached = url => {
    if (mem.has(url)) return mem.get(url);
    let buf = null;
    try { buf = fs.readFileSync(fileOf(url)); } catch (_) {}
    if (buf) mem.set(url, buf);
    return buf;
  };
  // null: a library is still missing, the script waits for it
  function assetsOf(it) {
    const out = { requires: [], resources: {} };
    if (!it.meta) return out;
    for (const raw of it.meta.require) {
      const u = assetUrl(raw);
      const buf = u && cached(u);
      if (!buf) return null;
      out.requires.push(buf.toString('utf8'));
    }
    for (const [name, raw] of it.meta.resource) {
      const u = assetUrl(raw);
      const buf = u && cached(u);
      if (!buf) { if (u && !failed.has(u)) return null; continue; }   // a resource that cannot be fetched does not hold the script
      const ext = (/\.([a-z0-9]+)$/i.exec(new URL(u).pathname) || [])[1];
      out.resources[name] = { text: buf.toString('utf8'), url: 'data:' + (MIME[String(ext).toLowerCase()] || 'application/octet-stream') + ';base64,' + buf.toString('base64') };
    }
    return out;
  }
  async function fetchOne(u) {
    const res = await net.fetch(u, { credentials: 'omit', redirect: 'follow' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (Number(res.headers.get('content-length') || 0) > MAX_ASSET) throw new Error('too large');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_ASSET) throw new Error('too large');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(fileOf(u), buf);
    mem.set(u, buf);
  }
  function fetchAssets(it) {
    if (!it.meta) return;
    const st = stat(it.id);
    const wanted = it.meta.require.concat(it.meta.resource.map(r => r[1]));
    let waiting = false;
    for (const raw of wanted) {
      const u = assetUrl(raw);
      if (!u) { st.assetError = String(raw).slice(0, 200); continue; }
      if (cached(u) || failed.has(u)) continue;
      waiting = true;
      if (inFlight.has(u)) continue;
      inFlight.add(u);
      app.whenReady().then(() => fetchOne(u)).catch(() => { failed.add(u); st.assetError = u.slice(0, 200); })
        .then(() => { inFlight.delete(u); st.waiting = wanted.some(w => inFlight.has(assetUrl(w))); changed(); });
    }
    if (waiting !== st.waiting) { st.waiting = waiting; changed(); }
  }

  // ----- what a page gets -----
  const infoOf = it => {
    const m = it.meta || {};
    return {
      scriptHandler: 'WAVEWEB',
      version: app.getVersion(),
      injectInto: 'page',
      scriptMetaStr: m.str || '',
      script: {
        uuid: it.id,
        name: m.name || it.s.name || '',
        version: m.version || '',
        description: m.description || '',
        namespace: m.namespace || '',
        author: m.author || '',
        matches: m.match || [],
        includes: m.include || [],
        excludes: m.exclude || [],
        grant: m.grant || [],
        resources: (m.resource || []).map(r => ({ name: r[0], url: r[1] })),
        'run-at': m.runAt || 'document-idle',
        runAt: m.runAt || 'document-idle',
        downloadURL: m.downloadURL || null,
        updateURL: m.updateURL || null,
        homepage: m.homepage || null,
        icon: m.icon || null,
      },
    };
  };
  const pageUrlOk = url => typeof url === 'string' && url.length <= 8000 && /^(https?|file):\/\//i.test(url)
    && !(appUrl && url.toLowerCase().startsWith(appUrl));   // never the browser's own pages
  function forPage(url) {
    if (!entries.length || !pageUrlOk(url)) return null;
    const scripts = [];
    for (const it of entries) {
      if (it.meta && !it.meta.runAt) continue;
      if (!runsOn(it.s, it.meta, url)) continue;
      if (checked(it).error) continue;
      const assets = assetsOf(it);
      if (!assets) { fetchAssets(it); continue; }
      scripts.push({
        id: it.id, name: (it.meta && it.meta.name) || it.s.name || '', runAt: it.meta ? it.meta.runAt : 'document-idle',
        code: it.s.code, async: checked(it).async, requires: assets.requires, resources: assets.resources,
        values: valuesOf(it.id), info: infoOf(it),
      });
    }
    return scripts.length ? { scripts } : null;
  }

  // Only our own code inside an ordinary (not incognito) page speaks here.
  const fromPage = e => {
    try {
      const wc = e.sender;
      return !!wc && !wc.isDestroyed() && wc.getType() === 'webview' && wc.session.isPersistent();
    } catch (_) { return false; }
  };
  // checked once, when a script is first needed
  const checked = it => it.check || (it.check = parses(it.s.code));
  const scriptOf = (e, id) => (fromPage(e) && typeof id === 'string' && byId.get(id)) || null;
  const granted = (it, ...names) => !!it.meta && names.some(n => it.meta.grant.includes(n));

  ipcMain.on('userscripts-for', (e, url) => {
    let out = null;
    try { if (fromPage(e)) out = forPage(url); } catch (_) {}
    e.returnValue = out;
  });
  ipcMain.on('us-ran', (e, id) => {
    const it = scriptOf(e, id);
    if (!it) return;
    const st = stat(it.id);
    st.runs++;
    st.error = '';   // a fresh start; if it fails again, the error comes right back
    changed();
  });
  ipcMain.on('us-error', (e, id, message) => {
    const it = scriptOf(e, id);
    if (!it) return;
    stat(it.id).error = String(message || '').slice(0, 600);
    changed();
  });
  ipcMain.on('us-value', (e, id, op, key, json) => {
    const it = scriptOf(e, id);
    if (!it || typeof key !== 'string' || key.length > 500) return;
    const all = loadValues();
    const own = valuesOf(it.id);
    if (op === 'delete') {
      if (!Object.prototype.hasOwnProperty.call(own, key)) return;
      delete own[key];
    } else if (op === 'set') {
      if (typeof json !== 'string' || json.length > MAX_VALUE) return;
      let total = json.length;
      for (const k of Object.keys(own)) if (k !== key) total += String(own[k]).length;
      if (total > MAX_VALUES) return;
      try { JSON.parse(json); } catch (_) { return; }
      own[key] = json;
    } else return;
    all[it.id] = own;
    saveValuesSoon();
  });
  ipcMain.handle('us-values', (e, id) => {
    const it = scriptOf(e, id);
    return it ? valuesOf(it.id) : null;
  });
  ipcMain.on('us-clipboard', (e, id, text) => {
    const it = scriptOf(e, id);
    if (!it || !granted(it, 'GM_setClipboard', 'GM.setClipboard') || typeof text !== 'string' || text.length > 1024 * 1024) return;
    try { clipboard.writeText(text); } catch (_) {}
  });

  // ----- GM_xmlhttpRequest: a request the page itself could not make -----
  const pending = new Map();   // "<page>:<request>" -> stop it
  const connectOk = (it, host, pageHost) => {
    const list = it.meta.connect;
    if (!list.length || host === pageHost) return true;   // older scripts name no hosts at all
    return list.some(c => c === '*' || (c === 'self' && host === pageHost)
      || (c === 'localhost' && (host === 'localhost' || host === '127.0.0.1'))
      || host === c || host.endsWith('.' + c));
  };
  function request(ses, url, d, onStop) {
    return new Promise((resolve, reject) => {
      const method = /^[A-Za-z]{1,12}$/.test(String(d.method || '')) ? String(d.method).toUpperCase() : 'GET';
      const mode = d.redirect === 'manual' || d.redirect === 'error' ? d.redirect : 'follow';
      const req = net.request({ method, url, session: ses, redirect: mode, useSessionCookies: !d.anonymous, credentials: d.anonymous ? 'omit' : 'include' });
      let finalUrl = url;
      let settled = false;
      const done = (fn, v) => { if (!settled) { settled = true; fn(v); } };
      const headers = d.headers && typeof d.headers === 'object' ? d.headers : {};
      for (const k of Object.keys(headers).slice(0, 100)) {
        if (/^(host|content-length|connection|transfer-encoding)$/i.test(k)) continue;
        try { req.setHeader(k, String(headers[k]).slice(0, 8000)); } catch (_) {}
      }
      req.on('redirect', (status, _method, redirectUrl, responseHeaders) => {
        if (mode !== 'manual') { finalUrl = redirectUrl; return; }
        // the script wants the redirect itself, not where it leads
        const raw = Object.keys(responseHeaders || {}).map(k => k + ': ' + [].concat(responseHeaders[k]).join(', ')).join('\r\n');
        done(resolve, { status, statusText: '', finalUrl: url, headers: raw, type: '', body: Buffer.alloc(0) });
        try { req.abort(); } catch (_) {}
      });
      req.on('response', res => {
        const chunks = [];
        let size = 0;
        res.on('data', c => {
          size += c.length;
          if (size > MAX_RESPONSE) { done(reject, new Error('response too large')); try { req.abort(); } catch (_) {} return; }
          chunks.push(c);
        });
        res.on('end', () => {
          const raw = [];
          const h = res.rawHeaders || [];
          for (let i = 0; i + 1 < h.length; i += 2) raw.push(h[i] + ': ' + h[i + 1]);
          const type = [].concat(res.headers['content-type'] || '')[0] || '';
          done(resolve, { status: res.statusCode, statusText: res.statusMessage || '', finalUrl, headers: raw.join('\r\n'), type, body: Buffer.concat(chunks) });
        });
        res.on('error', err => done(reject, err));
        res.on('aborted', () => done(reject, new Error('aborted')));
      });
      req.on('error', err => done(reject, err));
      req.on('abort', () => done(reject, new Error('aborted')));
      onStop(() => { try { req.abort(); } catch (_) {} });
      if (d.body != null && method !== 'GET' && method !== 'HEAD') {
        req.write(d.bodyB64 ? Buffer.from(String(d.body), 'base64') : String(d.body));
      }
      req.end();
    });
  }
  ipcMain.handle('us-xhr', async (e, id, reqId, d) => {
    const it = scriptOf(e, id);
    if (!it || !d || typeof d !== 'object') return { error: 'refused', message: 'not available' };
    if (!granted(it, 'GM_xmlhttpRequest', 'GM.xmlHttpRequest', 'GM.xmlhttpRequest')) {
      return { error: 'refused', message: 'the script has no @grant GM_xmlhttpRequest' };
    }
    let url, pageHost = '';
    try { url = new URL(String(d.url)); } catch (_) { return { error: 'refused', message: 'bad address' }; }
    try { pageHost = new URL(e.sender.getURL()).hostname.toLowerCase(); } catch (_) {}
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: 'refused', message: 'only http and https addresses' };
    if (!connectOk(it, url.hostname.toLowerCase(), pageHost)) {
      return { error: 'refused', message: 'the script has no @connect for ' + url.hostname };
    }
    const key = e.sender.id + ':' + String(reqId).slice(0, 80);
    let stop = () => {};
    let why = '';
    const timeout = Number(d.timeout) > 0 ? setTimeout(() => { why = 'timeout'; stop(); }, Math.min(Number(d.timeout), 600000)) : null;
    pending.set(key, () => { why = why || 'abort'; stop(); });
    try {
      const r = await request(e.sender.session, url.href, d, fn => { stop = fn; });
      const out = { status: r.status, statusText: r.statusText, finalUrl: r.finalUrl, headers: r.headers, type: r.type };
      if (d.binary) out.b64 = r.body.toString('base64');
      else {
        const charset = (/charset\s*=\s*"?([\w-]+)/i.exec(d.overrideMimeType || r.type) || [])[1] || 'utf-8';
        try { out.text = new TextDecoder(charset).decode(r.body); } catch (_) { out.text = r.body.toString('utf8'); }
      }
      return out;
    } catch (err) {
      return { error: why || 'network', message: String((err && err.message) || err).slice(0, 300) };
    } finally {
      if (timeout) clearTimeout(timeout);
      pending.delete(key);
    }
  });
  ipcMain.on('us-xhr-abort', (e, reqId) => {
    if (!fromPage(e)) return;
    const stop = pending.get(e.sender.id + ':' + String(reqId).slice(0, 80));
    if (stop) stop();
  });

  // ----- for the panel -----
  function status(url) {
    const out = {};
    const here = pageUrlOk(url);
    for (const it of entries) {
      const st = stat(it.id);
      const m = it.meta;
      out[it.id] = {
        header: !!m,
        sites: m ? m.match.length + m.include.length : 0,
        version: m ? m.version : '',
        unsupported: m ? m.unsupported.slice(0, 12) : [],
        here: here && !(m && !m.runAt) && runsOn(it.s, m, url),
        runs: st.runs, error: checked(it).error || st.error, waiting: st.waiting, assetError: st.assetError,
      };
    }
    return out;
  }

  app.on('will-quit', flushValues);
  reload();

  return {
    reload,
    status,
    // for styles, which main.js still puts into pages itself
    matches: (script, url) => patternMatches(script && script.pattern, url),
    // tests
    _forPage: forPage,
  };
}

module.exports = createUserScripts;
module.exports.parseMeta = parseMeta;
module.exports.runsOn = runsOn;
module.exports.patternMatches = patternMatches;
