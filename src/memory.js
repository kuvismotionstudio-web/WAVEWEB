// Browsing memory: the text of pages you have read, kept on this computer so
// you can find a page by what it said ("that chickpea recipe from last week"),
// plus a small picture of the page each time its content changed, so you can
// look back at how it was. Nothing here ever leaves the machine.
//
// Never stored: private windows, pages showing a password field, and mail /
// messenger / banking style hosts (see SENSITIVE below) or hosts the user
// excluded. Clearing history clears the matching memory.
const { ipcMain, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const MAX_PAGES = 3000;
const MAX_TEXT = 6000;
const MAX_SHOTS = 400;
const SHOTS_PER_URL = 8;
const SHOT_GAP_MS = 15 * 60 * 1000;

// Hosts whose pages are personal by nature
const SENSITIVE = [
  /^mail\./, /^poczta\./, /^outlook\./, /^webmail\./, /(^|\.)proton\.me$/, /(^|\.)tutanota\.com$/,
  /(^|\.)messenger\.com$/, /^web\.whatsapp\.com$/, /^web\.telegram\.org$/, /(^|\.)discord\.com$/, /(^|\.)slack\.com$/, /^teams\./,
  /bank/, /(^|\.)paypal\.com$/, /(^|\.)revolut\.com$/, /(^|\.)wise\.com$/, /(^|\.)blik\.com$/, /(^|\.)przelewy24\.pl$/, /(^|\.)payu\./,
  /^accounts\./, /^login\./, /^auth\./, /^id\./, /^secure\./, /^konto\./, /^moje\./,
  /(^|\.)gov\.pl$/, /(^|\.)epuap\./, /pacjent/, /(^|\.)1password\./, /(^|\.)bitwarden\./, /(^|\.)lastpass\./,
];

// One character in, one character out, so positions in the folded text are
// positions in the original (used to cut the snippet).
const FOLD_MAP = { 'ł': 'l', 'đ': 'd', 'ø': 'o', 'ß': 's', 'æ': 'a', 'œ': 'o', 'þ': 't', 'ı': 'i' };
function fold(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const code = text.charCodeAt(i);
    if (code < 128) { out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : c; continue; }
    let l = c.toLowerCase();
    if (l.length !== 1) { out += c; continue; }
    if (FOLD_MAP[l]) { out += FOLD_MAP[l]; continue; }
    const d = l.normalize('NFD');
    out += d.length > 1 && d.charCodeAt(0) < 0x250 ? d[0] : l;
  }
  return out;
}

const STOP = new Set(('i w z na do o a to ze sie nie jest jak co ten ta te tym tego dla po od za czy ale lub oraz przez pod nad przy bez u ' +
  'the a an of to in on for and or is are was were be it this that with from at by as about what which how ' +
  'strona strony stronie artykul sprzed temu ktory ktora ktore gdzie byl byla bylo').split(' '));

// "ciecierzycą", "ciecierzycy", "ciecierzyca" all contain "ciecierzy"
function stems(query) {
  const words = fold(String(query || '')).split(/[^a-z0-9]+/).filter(w => w.length >= 2);
  let keep = words.filter(w => !STOP.has(w));
  if (!keep.length) keep = words;
  return [...new Set(keep.map(w => (w.length >= 7 ? w.slice(0, -2) : w.length >= 5 ? w.slice(0, -1) : w)))].slice(0, 8);
}

// "wczoraj", "last week" ... -> a window of time that scores higher
function timeHint(query) {
  const q = fold(String(query || ''));
  const day = 86400000;
  const now = Date.now();
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const today = midnight.getTime();
  if (/\b(dzis|dzisiaj|today)\b/.test(q)) return [today, now];
  if (/\b(wczoraj|yesterday)\b/.test(q)) return [today - day, today];
  if (/\b(przedwczoraj)\b/.test(q)) return [today - 2 * day, today - day];
  if (/(tydzien temu|sprzed tygodnia|zeszl\w+ tygodni|ubiegl\w+ tygodni|last week|a week ago)/.test(q)) return [now - 11 * day, now - 4 * day];
  if (/(w tym tygodniu|this week)/.test(q)) return [now - 7 * day, now];
  if (/(miesiac temu|sprzed miesiaca|zeszl\w+ miesiac|last month|a month ago)/.test(q)) return [now - 45 * day, now - 20 * day];
  return null;
}
const TIME_WORDS = /\b(dzis|dzisiaj|today|wczoraj|yesterday|przedwczoraj|tydzien|tygodnia|tygodniu|week|miesiac|miesiaca|month|temu|sprzed|ago|last|zeszlym|zeszlego|ubieglym|tym|this)\b/g;

module.exports = function initMemory({ userDataPath }) {
  const dbFile = path.join(userDataPath, 'memory.db');
  const shotsDir = path.join(userDataPath, 'memory-shots');
  let db = null;
  let failed = false;

  function open() {
    if (db || failed) return db;
    try {
      const { DatabaseSync } = require('node:sqlite');
      db = new DatabaseSync(dbFile);
      db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        CREATE TABLE IF NOT EXISTS pages (
          id INTEGER PRIMARY KEY, url TEXT UNIQUE, host TEXT, title TEXT, ntitle TEXT,
          text TEXT, norm TEXT, sig TEXT, ts INTEGER, visits INTEGER DEFAULT 1);
        CREATE INDEX IF NOT EXISTS pages_ts ON pages(ts);
        CREATE TABLE IF NOT EXISTS shots (
          id INTEGER PRIMARY KEY, url TEXT, ts INTEGER, file TEXT, title TEXT, sig TEXT);
        CREATE INDEX IF NOT EXISTS shots_url ON shots(url, ts);
      `);
      fs.mkdirSync(shotsDir, { recursive: true });
    } catch (_) {
      db = null;
      failed = true;
    }
    return db;
  }

  const cleanUrl = url => String(url || '').split('#')[0];
  function hostOf(url) {
    try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; }
  }
  function isSensitive(host, excluded) {
    if (!host) return true;
    if (SENSITIVE.some(re => re.test(host))) return true;
    return (excluded || []).some(x => x && (host === x || host.endsWith('.' + x)));
  }

  function removeShotFiles(rows) {
    for (const row of rows) {
      try { fs.rmSync(path.join(shotsDir, row.file), { force: true }); } catch (_) {}
    }
  }

  function trim() {
    const count = db.prepare('SELECT COUNT(*) n FROM pages').get().n;
    if (count > MAX_PAGES) {
      db.prepare('DELETE FROM pages WHERE id IN (SELECT id FROM pages ORDER BY ts ASC LIMIT ?)').run(count - MAX_PAGES);
    }
    const shots = db.prepare('SELECT COUNT(*) n FROM shots').get().n;
    if (shots > MAX_SHOTS) {
      const old = db.prepare('SELECT id, file FROM shots ORDER BY ts ASC LIMIT ?').all(shots - MAX_SHOTS);
      removeShotFiles(old);
      db.prepare('DELETE FROM shots WHERE id IN (SELECT id FROM shots ORDER BY ts ASC LIMIT ?)').run(shots - MAX_SHOTS);
    }
  }

  const PROBE = `(() => {
    const visible = el => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
    if ([...document.querySelectorAll('input[type="password"]')].some(visible)) return { skip: 'password' };
    const root = document.querySelector('article') || document.querySelector('main, [role="main"]') || document.body;
    let text = (root && root.innerText) || '';
    if (text.length < 400 && root !== document.body) text = (document.body && document.body.innerText) || text;
    text = text.replace(/[ \\t\\u00a0]+/g, ' ').replace(/\\s*\\n\\s*/g, '\\n').trim();
    return { title: document.title || '', text: text.slice(0, ${MAX_TEXT}) };
  })()`;

  // Reads the page a tab shows and stores its text; takes a picture when the
  // tab is on screen and the content differs from the last picture.
  ipcMain.handle('memory-index', async (_e, { webviewId, visible, excluded } = {}) => {
    try {
      if (!open()) return { ok: false };
      const wc = webContents.fromId(webviewId);
      if (!wc || wc.isDestroyed() || !wc.session.isPersistent()) return { ok: false };
      const url = cleanUrl(wc.getURL());
      if (!/^https?:/i.test(url)) return { ok: false };
      const host = hostOf(url);
      if (isSensitive(host, excluded)) return { ok: false, skipped: 'host' };
      const page = await Promise.race([wc.executeJavaScript(PROBE, false), new Promise(r => setTimeout(() => r(null), 3000))]);
      if (!page || page.skip) return { ok: false, skipped: page && page.skip };
      if (wc.isDestroyed() || cleanUrl(wc.getURL()) !== url) return { ok: false };
      const text = String(page.text || '');
      if (text.length < 200) return { ok: false, skipped: 'short' };
      const title = String(page.title || '').slice(0, 300);
      const norm = fold(text);
      const sig = crypto.createHash('sha1').update(norm.slice(0, 2500)).digest('hex').slice(0, 16);
      const now = Date.now();
      const had = db.prepare('SELECT id, ts FROM pages WHERE url = ?').get(url);
      if (had) {
        // a reload within a minute is the same visit
        db.prepare('UPDATE pages SET title = ?, ntitle = ?, text = ?, norm = ?, sig = ?, ts = ?, visits = visits + ? WHERE id = ?')
          .run(title, fold(title), text, norm, sig, now, now - had.ts > 60000 ? 1 : 0, had.id);
      } else {
        db.prepare('INSERT INTO pages (url, host, title, ntitle, text, norm, sig, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(url, host, title, fold(title), text, norm, sig, now);
      }

      let shot = false;
      if (visible) {
        const last = db.prepare('SELECT ts, sig FROM shots WHERE url = ? ORDER BY ts DESC LIMIT 1').get(url);
        if (!last || (last.sig !== sig && now - last.ts > SHOT_GAP_MS)) {
          const img = await Promise.race([wc.capturePage(), new Promise(r => setTimeout(() => r(null), 2000))]);
          if (img && !img.isEmpty() && img.getSize().width >= 200) {
            const file = `${now}-${crypto.randomBytes(4).toString('hex')}.jpg`;
            await fs.promises.writeFile(path.join(shotsDir, file), img.resize({ width: 960, quality: 'good' }).toJPEG(66));
            db.prepare('INSERT INTO shots (url, ts, file, title, sig) VALUES (?, ?, ?, ?, ?)').run(url, now, file, title, sig);
            const mine = db.prepare('SELECT id, file FROM shots WHERE url = ? ORDER BY ts DESC').all(url);
            if (mine.length > SHOTS_PER_URL) {
              const extra = mine.slice(SHOTS_PER_URL);
              removeShotFiles(extra);
              for (const row of extra) db.prepare('DELETE FROM shots WHERE id = ?').run(row.id);
            }
            shot = true;
          }
        }
      }
      if (!had || shot) trim();
      return { ok: true, shot };
    } catch (_) {
      return { ok: false };
    }
  });

  const shotPath = file => (file ? path.join(shotsDir, file) : null);
  const latestShot = url => {
    const row = db.prepare('SELECT file FROM shots WHERE url = ? ORDER BY ts DESC LIMIT 1').get(url);
    return row ? shotPath(row.file) : null;
  };

  function snippet(text, norm, parts) {
    // the window of text with the most matches in it
    let best = -1, bestHits = 0;
    const hits = [];
    for (const s of parts) {
      let at = norm.indexOf(s);
      let n = 0;
      while (at !== -1 && n < 12) { hits.push(at); at = norm.indexOf(s, at + s.length); n++; }
    }
    hits.sort((a, b) => a - b);
    for (let i = 0; i < hits.length; i++) {
      let n = 0;
      for (let j = i; j < hits.length && hits[j] - hits[i] < 220; j++) n++;
      if (n > bestHits) { bestHits = n; best = hits[i]; }
    }
    if (best < 0) return text.slice(0, 220).replace(/\n/g, ' ');
    const from = Math.max(0, best - 70);
    const cut = text.slice(from, from + 260).replace(/\n/g, ' ');
    return (from > 0 ? '…' : '') + cut + (from + 260 < text.length ? '…' : '');
  }

  ipcMain.handle('memory-search', (_e, query, limit = 30) => {
    try {
      if (!open()) return { results: [], stems: [] };
      const window = timeHint(query);
      const parts = stems(window ? fold(String(query)).replace(TIME_WORDS, ' ') : query);
      if (!parts.length && !window) return { results: [], stems: [] };
      const like = s => '%' + s.replace(/[\\%_]/g, '\\$&') + '%';
      const cond = "(norm LIKE ? ESCAPE '\\' OR ntitle LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\')";
      const run = joiner => {
        if (!parts.length) return db.prepare('SELECT * FROM pages WHERE ts BETWEEN ? AND ? ORDER BY ts DESC LIMIT 200').all(window[0], window[1]);
        const sql = `SELECT * FROM pages WHERE ${parts.map(() => cond).join(joiner)} ORDER BY ts DESC LIMIT 300`;
        return db.prepare(sql).all(...parts.flatMap(s => [like(s), like(s), like(s)]));
      };
      let rows = run(' AND ');
      let loose = false;
      if (!rows.length && parts.length > 1) { rows = run(' OR '); loose = true; }
      const now = Date.now();
      const scored = rows.map(row => {
        let score = 0, matched = 0;
        for (const s of parts) {
          let n = 0, at = row.norm.indexOf(s);
          while (at !== -1 && n < 8) { n++; at = row.norm.indexOf(s, at + s.length); }
          const inTitle = row.ntitle.includes(s);
          if (n || inTitle || row.url.toLowerCase().includes(s)) matched++;
          score += Math.min(n, 8) + (inTitle ? 6 : 0) + (row.url.toLowerCase().includes(s) ? 2 : 0);
        }
        if (loose) score *= matched / parts.length;
        score += Math.max(0, 3 - (now - row.ts) / (10 * 86400000));
        score += Math.min(row.visits, 5) * 0.4;
        if (window) score += row.ts >= window[0] && row.ts <= window[1] ? 12 : 0;
        return { row, score };
      }).sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.min(60, limit)));
      return {
        stems: parts,
        results: scored.map(({ row }) => ({
          url: row.url, host: row.host, title: row.title, ts: row.ts, visits: row.visits,
          snippet: snippet(row.text, row.norm, parts), shot: latestShot(row.url),
        })),
      };
    } catch (_) {
      return { results: [], stems: [] };
    }
  });

  // What you looked at lately, newest first (the overlay's start screen)
  ipcMain.handle('memory-recent', (_e, limit = 40) => {
    try {
      if (!open()) return [];
      return db.prepare('SELECT url, host, title, ts, visits FROM pages ORDER BY ts DESC LIMIT ?').all(Math.min(120, limit))
        .map(row => ({ ...row, shot: latestShot(row.url) }));
    } catch (_) { return []; }
  });

  // Longer excerpts around the matches, for Wave AI to answer from
  ipcMain.handle('memory-excerpts', (_e, query, urls) => {
    try {
      if (!open()) return [];
      const parts = stems(query);
      return (urls || []).slice(0, 6).map(url => {
        const row = db.prepare('SELECT url, title, text, norm, ts FROM pages WHERE url = ?').get(url);
        if (!row) return null;
        let at = -1;
        for (const s of parts) { const i = row.norm.indexOf(s); if (i !== -1 && (at === -1 || i < at)) at = i; }
        const from = Math.max(0, (at === -1 ? 0 : at) - 300);
        return { url: row.url, title: row.title, ts: row.ts, text: row.text.slice(from, from + 1400) };
      }).filter(Boolean);
    } catch (_) { return []; }
  });

  // Every picture kept of one page, oldest first
  ipcMain.handle('memory-shots', (_e, url) => {
    try {
      if (!open()) return [];
      return db.prepare('SELECT id, ts, file, title FROM shots WHERE url = ? ORDER BY ts ASC').all(cleanUrl(url))
        .map(row => ({ id: row.id, ts: row.ts, title: row.title, file: shotPath(row.file) }));
    } catch (_) { return []; }
  });

  ipcMain.handle('memory-stats', () => {
    try {
      if (!open()) return { pages: 0, shots: 0, bytes: 0 };
      let bytes = 0;
      try { bytes += fs.statSync(dbFile).size; } catch (_) {}
      try { for (const f of fs.readdirSync(shotsDir)) bytes += fs.statSync(path.join(shotsDir, f)).size; } catch (_) {}
      return {
        pages: db.prepare('SELECT COUNT(*) n FROM pages').get().n,
        shots: db.prepare('SELECT COUNT(*) n FROM shots').get().n,
        bytes,
      };
    } catch (_) { return { pages: 0, shots: 0, bytes: 0 }; }
  });

  function forgetWhere(where, ...args) {
    if (!open()) return;
    try {
      removeShotFiles(db.prepare(`SELECT file FROM shots WHERE ${where}`).all(...args));
      db.prepare(`DELETE FROM shots WHERE ${where}`).run(...args);
      db.prepare(`DELETE FROM pages WHERE ${where}`).run(...args);
    } catch (_) {}
  }
  const api = {
    forgetUrl: url => forgetWhere('url = ?', cleanUrl(url)),
    forgetSince: cutoff => forgetWhere('ts >= ?', cutoff),
    forgetHost: host => {
      if (!open() || !host) return;
      try {
        const like = '%.' + host;
        const urls = db.prepare('SELECT url FROM pages WHERE host = ? OR host LIKE ?').all(host, like).map(r => r.url);
        for (const url of urls) api.forgetUrl(url);
      } catch (_) {}
    },
    clear: () => {
      if (!open()) return;
      try {
        db.exec('DELETE FROM pages; DELETE FROM shots; VACUUM;');
        for (const f of fs.readdirSync(shotsDir)) fs.rmSync(path.join(shotsDir, f), { force: true });
      } catch (_) {}
    },
    close: () => { try { db?.close(); } catch (_) {} db = null; },
  };
  ipcMain.handle('memory-forget', (_e, what) => {
    if (what && what.url) api.forgetUrl(what.url);
    else if (what && what.host) api.forgetHost(String(what.host).toLowerCase());
    else if (what && what.all) api.clear();
    return true;
  });
  return api;
};
