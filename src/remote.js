// ===== Remote control from a phone =====
// Off until the user switches it on. Then the browser serves one small page on
// the home network; a phone that opens it (by scanning the QR code) can pause,
// skip, seek and change the volume of whatever is playing, and sees the song.
// The address carries a random code, so nobody on the network can steer the
// browser without having seen it. Only devices on the same local network are
// answered at all, nothing is sent to the internet, and there is no account.
// The page itself is in src/remote-page.js; the interface side in renderer/remote.js.
'use strict';

const http = require('http');
const os = require('os');
const dgram = require('dgram');
const crypto = require('crypto');
const page = require('./remote-page');

const PORT = 47823;
const OPS = new Set(['toggle', 'seek', 'to', 'vol', 'mute', 'next', 'prev']);
const text = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const num = (v, lo, hi, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

// Addresses of this computer on a local network, the most likely one first
function isLocal(ip) {
  const a = String(ip || '').replace(/^::ffff:/, '');
  return /^(10\.|192\.168\.|169\.254\.|127\.)/.test(a) || /^172\.(1[6-9]|2\d|3[01])\./.test(a) || a === '::1' || /^f[cd][0-9a-f]{2}:/i.test(a) || /^fe80:/i.test(a);
}
function localAddresses() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if (n.family === 'IPv4' && !n.internal && isLocal(n.address) && !n.address.startsWith('169.254.')) out.push(n.address);
    }
  }
  const rank = a => (a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : 2);
  return [...new Set(out)].sort((x, y) => rank(x) - rank(y));
}
// The address the computer would use to reach the outside: that is the network
// the phone is most likely on. Nothing is sent: a UDP socket is only pointed
// at a documentation address so the system names the route.
function routeAddress() {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    try {
      const s = dgram.createSocket('udp4');
      s.on('error', () => { try { s.close(); } catch (_) {} finish(''); });
      s.connect(9, '192.0.2.1', () => {
        let a = '';
        try { a = s.address().address; } catch (_) {}
        try { s.close(); } catch (_) {}
        finish(a);
      });
      setTimeout(() => finish(''), 800);
    } catch (_) { finish(''); }
  });
}

function setup({ ipcMain, app, userDataPath, loadJSON, saveJSON, getMainWindow, path }) {
  const file = path.join(userDataPath, 'remote.json');
  let conf = loadJSON(file, {});
  if (!conf || typeof conf !== 'object' || Array.isArray(conf)) conf = {};
  if (typeof conf.token !== 'string' || !/^[a-f0-9]{32}$/.test(conf.token)) conf.token = '';
  conf.auto = conf.auto === true;
  conf.host = typeof conf.host === 'string' ? conf.host : '';
  const save = () => saveJSON(file, { token: conf.token, auto: conf.auto, host: conf.host });

  let server = null, bound = null;          // bound: { host, port }
  let state = { has: false }, version = 1, lang = 'pl', accent = 'ff1a35';
  const waiters = new Set();                // phones waiting for the next change
  const strikes = new Map();                // address -> { n, until }

  const own = e => { const w = getMainWindow(); return !!w && !w.isDestroyed() && e.sender === w.webContents; };
  const testHost = process.env.WW_REMOTE_HOST || '';

  async function candidates() {
    if (testHost) return [testHost];
    const list = localAddresses();
    const route = await routeAddress();
    if (route && list.includes(route)) return [route, ...list.filter(a => a !== route)];
    return list;
  }
  function info(extra) {
    return {
      on: !!server && !!bound,
      url: bound ? `http://${bound.host}:${bound.port}/${conf.token}/` : '',
      host: bound ? bound.host : '',
      auto: conf.auto,
      ...(extra || {}),
    };
  }

  function wake() {
    for (const w of waiters) { clearTimeout(w.timer); w.send(); }
    waiters.clear();
  }
  function stop() {
    wake();
    if (server) { try { server.close(); } catch (_) {} try { server.closeAllConnections(); } catch (_) {} }
    server = null;
    bound = null;
  }

  const HEAD = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  };
  function reply(res, code, type, body) {
    res.writeHead(code, { ...HEAD, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  }
  function tokenOk(given) {
    if (!conf.token || typeof given !== 'string' || given.length !== conf.token.length) return false;
    try { return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(conf.token)); } catch (_) { return false; }
  }

  function handle(req, res) {
    const from = req.socket.remoteAddress || '';
    if (!isLocal(from)) { res.destroy(); return; }
    const mark = strikes.get(from);
    if (mark && mark.until > Date.now()) { reply(res, 429, 'text/plain', 'wait'); return; }
    let parts = [];
    try { parts = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean); } catch (_) {}
    if (!tokenOk(parts[0])) {
      // a wrong code: after twenty of them the address waits five minutes
      const m = mark && Date.now() - mark.at < 60000 ? mark : { n: 0, at: Date.now(), until: 0 };
      m.n += 1;
      if (m.n >= 20) m.until = Date.now() + 300000;
      strikes.set(from, m);
      if (strikes.size > 500) strikes.clear();
      setTimeout(() => reply(res, 404, 'text/plain', 'not found'), 300);
      return;
    }
    const what = parts[1] || '';
    if (req.method === 'GET' && !what) {
      reply(res, 200, 'text/html; charset=utf-8', page.html({ lang, accent }));
      return;
    }
    if (req.method === 'GET' && what === 'state') {
      let seen = 0;
      try { seen = Number(new URL(req.url, 'http://x').searchParams.get('v')) || 0; } catch (_) {}
      // age: how many seconds ago the browser said this, so the phone can move the song's clock on
      const send = () => { if (!res.writableEnded) reply(res, 200, 'application/json', JSON.stringify({ v: version, s: state, age: state.at ? (Date.now() - state.at) / 1000 : 0 })); };
      if (seen !== version || waiters.size > 20) { send(); return; }
      // nothing new yet: answer when something changes, or after 20 s
      const w = { send, timer: setTimeout(() => { waiters.delete(w); send(); }, 20000) };
      waiters.add(w);
      req.on('close', () => { clearTimeout(w.timer); waiters.delete(w); });
      return;
    }
    if (req.method === 'POST' && what === 'cmd') {
      let body = '';
      req.on('data', chunk => { body += chunk; if (body.length > 300) req.destroy(); });
      req.on('end', () => {
        let cmd = null;
        try { cmd = JSON.parse(body); } catch (_) {}
        const needsNumber = cmd && (cmd.op === 'seek' || cmd.op === 'to' || cmd.op === 'vol');
        if (!cmd || typeof cmd !== 'object' || !OPS.has(cmd.op) || (needsNumber && !(typeof cmd.value === 'number' && Number.isFinite(cmd.value)))) { reply(res, 400, 'text/plain', 'bad'); return; }
        const out = { op: cmd.op };
        if (cmd.op === 'seek') out.value = num(cmd.value, -600, 600, 0);
        if (cmd.op === 'to') out.value = num(cmd.value, 0, 1, 0);          // a place in the song, 0–1
        if (cmd.op === 'vol') out.value = num(cmd.value, 0, 2, 1);
        const win = getMainWindow();
        if (win && !win.isDestroyed()) win.webContents.send('remote-cmd', out);
        reply(res, 200, 'application/json', '{"ok":true}');
      });
      return;
    }
    reply(res, 404, 'text/plain', 'not found');
  }

  async function start(wantHost) {
    stop();
    if (!conf.token) conf.token = crypto.randomBytes(16).toString('hex');
    const list = await candidates();
    if (!list.length) return info({ error: 'nonet', hosts: [] });
    const pick = wantHost && list.includes(wantHost) ? wantHost : conf.host && list.includes(conf.host) ? conf.host : list[0];
    const listen = port => new Promise(resolve => {
      const s = http.createServer(handle);
      s.requestTimeout = 30000;
      s.headersTimeout = 10000;
      s.maxConnections = 40;
      s.once('error', () => resolve(null));
      s.listen(port, pick, () => resolve(s));
    });
    const s = (await listen(PORT)) || (await listen(0));
    if (!s) return info({ error: 'listen', hosts: list });
    s.on('error', () => {});
    server = s;
    bound = { host: pick, port: s.address().port };
    if (wantHost) conf.host = pick;
    save();
    return info({ hosts: list });
  }

  ipcMain.handle('remote-info', async e => (own(e) ? info({ hosts: await candidates() }) : null));
  ipcMain.handle('remote-start', (e, host) => (own(e) ? start(typeof host === 'string' ? host : '') : null));
  ipcMain.handle('remote-stop', e => { if (!own(e)) return null; stop(); return info(); });
  ipcMain.handle('remote-auto', (e, on) => { if (!own(e)) return null; conf.auto = on === true; save(); return info(); });
  // a new code: every phone that had the old address is locked out
  ipcMain.handle('remote-new-code', async e => {
    if (!own(e)) return null;
    conf.token = crypto.randomBytes(16).toString('hex');
    save();
    wake();
    return info({ hosts: await candidates() });
  });
  // what is playing, told by the interface about once a second while the remote is on
  ipcMain.on('remote-state', (e, raw) => {
    if (!own(e) || !raw || typeof raw !== 'object') return;
    const next = { has: raw.has === true };
    if (next.has) {
      Object.assign(next, {
        title: text(raw.title, 200), artist: text(raw.artist, 200), source: text(raw.source, 80),
        playing: raw.playing === true, muted: raw.muted === true, skip: raw.skip === true,
        vol: num(raw.vol, 0, 2, 1), t: num(raw.t, 0, 1e7, 0), d: num(raw.d, 0, 1e7, 0),
        lines: Array.isArray(raw.lines) ? raw.lines.slice(0, 3).map(l => text(l, 240)) : null,
      });
    }
    if (raw.lang === 'pl' || raw.lang === 'en') lang = raw.lang;
    if (typeof raw.accent === 'string' && /^[0-9a-f]{6}$/i.test(raw.accent)) accent = raw.accent.toLowerCase();
    // the clock of the song moves on its own on the phone: only real changes wake it
    const key = s => JSON.stringify({ ...s, t: s.playing ? 0 : Math.round(s.t || 0) });
    const drift = next.has && state.has && next.playing && state.playing ? Math.abs((next.t - state.t) - (Date.now() - state.at) / 1000) : 0;
    const changed = key(next) !== key({ ...state, at: undefined }) || drift > 1.5;
    next.at = Date.now();
    if (changed) { state = next; version += 1; wake(); }
  });

  app.on('before-quit', stop);
  return {
    // the remote comes back with the browser when the user asked for that
    autoStart() { return conf.auto && conf.token ? start('') : Promise.resolve(null); },
    stop,
  };
}

module.exports = { setup };
