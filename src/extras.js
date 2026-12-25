// Site permissions, privacy statistics and import from other browsers.
// Kept apart from main.js; main.js calls init() once and uses the returned hooks.
const { ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

module.exports = function initExtras({ userDataPath, loadJSON, saveJSON, getMainWindow, files }) {
  const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; } };
  const originOf = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.origin : ''; } catch (_) { return ''; } };

  /* ===================== SITE PERMISSIONS ===================== */
  // { "https://example.com": { camera: "allow" | "block", ... } } — a missing
  // entry means "ask".
  const permFile = path.join(userDataPath, 'site-permissions.json');
  const MANAGED = ['camera', 'microphone', 'geolocation', 'notifications'];
  // Harmless or user-gesture-gated permissions keep their old auto-grant.
  const AUTO_ALLOW = ['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'idle-detection'];
  let sitePerms = loadJSON(permFile, {});
  if (!sitePerms || typeof sitePerms !== 'object' || Array.isArray(sitePerms)) sitePerms = {};
  const pending = new Map(); // request id -> { resolve, timer }
  let nextRequestId = 1;

  function kindsFor(permission, details) {
    if (permission === 'media') {
      const types = (details && details.mediaTypes) || [];
      const kinds = [];
      if (types.includes('video')) kinds.push('camera');
      if (types.includes('audio')) kinds.push('microphone');
      return kinds.length ? kinds : ['camera', 'microphone'];
    }
    if (permission === 'camera' || permission === 'microphone') return [permission];
    if (MANAGED.includes(permission)) return [permission];
    return null;
  }

  function askUser(origin, kinds) {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return Promise.resolve(null);
    return new Promise(resolve => {
      const id = nextRequestId++;
      // An unanswered prompt is a "no" for now, without being remembered
      const timer = setTimeout(() => { pending.delete(id); resolve(null); }, 60000);
      pending.set(id, { resolve, timer });
      win.webContents.send('permission-request', { id, origin, kinds });
    });
  }

  ipcMain.on('permission-response', (_e, id, allow) => {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(allow === true);
  });

  function handlePermissionRequest(webContents, permission, callback, details, incognito) {
    // The browser's own interface listening to the sound of a tab: the request
    // arrives as "media" from the interface itself, and src/audio-tap.js then
    // decides which tab it gets. A page asking to capture the screen is refused.
    const win = getMainWindow();
    const own = !!win && !win.isDestroyed() && webContents === win.webContents;
    if (permission === 'display-capture' || (own && permission === 'media')) { callback(own); return; }
    const kinds = kindsFor(permission, details);
    if (!kinds) { callback(AUTO_ALLOW.includes(permission)); return; }
    const origin = originOf((details && details.requestingUrl) || webContents.getURL());
    if (!origin) { callback(false); return; }
    const saved = sitePerms[origin] || {};
    if (kinds.some(kind => saved[kind] === 'block')) { callback(false); return; }
    const unknown = kinds.filter(kind => saved[kind] !== 'allow');
    if (!unknown.length) { callback(true); return; }
    askUser(origin, unknown).then(answer => {
      if (answer === null) { callback(false); return; }
      // Private windows never leave a trace of which sites were visited
      if (!incognito) {
        sitePerms[origin] = { ...(sitePerms[origin] || {}) };
        unknown.forEach(kind => { sitePerms[origin][kind] = answer ? 'allow' : 'block'; });
        saveJSON(permFile, sitePerms);
      }
      callback(answer);
    });
  }

  // Synchronous checks (e.g. Notification.permission): only an explicit
  // "block" says no, everything else behaves as before.
  function handlePermissionCheck(_webContents, permission, requestingOrigin, details) {
    let kinds = null;
    if (permission === 'media') {
      const type = details && details.mediaType;
      kinds = type === 'video' ? ['camera'] : type === 'audio' ? ['microphone'] : null;
    } else if (MANAGED.includes(permission)) {
      kinds = [permission];
    }
    if (!kinds) return true;
    const saved = sitePerms[originOf(requestingOrigin || '')] || {};
    return !kinds.some(kind => saved[kind] === 'block');
  }

  ipcMain.handle('site-permissions-get', (_e, url) => {
    const saved = sitePerms[originOf(url)] || {};
    const out = {};
    MANAGED.forEach(kind => { out[kind] = saved[kind] === 'allow' || saved[kind] === 'block' ? saved[kind] : 'ask'; });
    return out;
  });
  ipcMain.handle('site-permissions-set', (_e, url, kind, value) => {
    const origin = originOf(url);
    if (!origin || !MANAGED.includes(kind)) return false;
    const entry = { ...(sitePerms[origin] || {}) };
    if (value === 'allow' || value === 'block') entry[kind] = value;
    else delete entry[kind];
    if (Object.keys(entry).length) sitePerms[origin] = entry;
    else delete sitePerms[origin];
    saveJSON(permFile, sitePerms);
    return true;
  });
  ipcMain.handle('site-data-clear', async (_e, url) => {
    const origin = originOf(url);
    if (!origin) return false;
    try {
      await session.defaultSession.clearStorageData({ origin });
      return true;
    } catch (_) { return false; }
  });

  /* ===================== PRIVACY STATISTICS ===================== */
  // { "2026-12-01": { total, trackers: { host: n }, sites: { pageHost: { total, trackers: { host: n } } } } }
  const statsFile = path.join(userDataPath, 'privacy-stats.json');
  const KEEP_DAYS = 30;
  let stats = loadJSON(statsFile, {});
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) stats = {};
  let statsDirty = false;
  // All-time counter, kept apart from the per-day stats (those keep 30 days)
  const totalFile = path.join(userDataPath, 'privacy-total.json');
  let allTime = loadJSON(totalFile, null);
  if (!allTime || typeof allTime.total !== 'number') allTime = { total: 0, since: new Date().toISOString() };
  const dayKey = (date = new Date()) => {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };

  function recordBlocked(pageHost, blockedUrl) {
    const tracker = hostOf(blockedUrl);
    if (!tracker) return;
    const key = dayKey();
    const day = stats[key] || (stats[key] = { total: 0, trackers: {}, sites: {} });
    day.total++;
    allTime.total++;
    day.trackers[tracker] = (day.trackers[tracker] || 0) + 1;
    if (pageHost) {
      const site = day.sites[pageHost] || (day.sites[pageHost] = { total: 0, trackers: {} });
      site.total++;
      site.trackers[tracker] = (site.trackers[tracker] || 0) + 1;
    }
    statsDirty = true;
  }

  function flushStats() {
    if (!statsDirty) return;
    statsDirty = false;
    const keys = Object.keys(stats).sort();
    while (keys.length > KEEP_DAYS) delete stats[keys.shift()];
    try { fs.writeFileSync(statsFile, JSON.stringify(stats)); } catch (_) {}
    try { fs.writeFileSync(totalFile, JSON.stringify(allTime)); } catch (_) {}
  }
  setInterval(flushStats, 15000).unref();

  const lastDays = (count) => {
    const days = [];
    for (let i = count - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      days.push(dayKey(date));
    }
    return days;
  };
  const topOf = (map, limit) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([host, count]) => ({ host, count }));

  ipcMain.handle('privacy-report', () => {
    const days = lastDays(7);
    const trackers = {};
    const sites = {};
    let total = 0;
    const perDay = days.map(key => {
      const day = stats[key];
      if (day) {
        total += day.total;
        for (const [host, n] of Object.entries(day.trackers || {})) trackers[host] = (trackers[host] || 0) + n;
        for (const [host, site] of Object.entries(day.sites || {})) sites[host] = (sites[host] || 0) + site.total;
      }
      return { date: key, total: day ? day.total : 0 };
    });
    return { days: perDay, total, allTime: allTime.total, since: allTime.since, trackerCount: Object.keys(trackers).length, trackers: topOf(trackers, 200), sites: topOf(sites, 6) };
  });

  ipcMain.handle('privacy-site', (_e, url) => {
    const host = hostOf(url);
    const trackers = {};
    let total = 0;
    lastDays(7).forEach(key => {
      const site = stats[key] && stats[key].sites && stats[key].sites[host];
      if (!site) return;
      total += site.total;
      for (const [tracker, n] of Object.entries(site.trackers || {})) trackers[tracker] = (trackers[tracker] || 0) + n;
    });
    return { host, total, trackers: topOf(trackers, 5) };
  });

  ipcMain.handle('privacy-reset', () => {
    stats = {};
    allTime = { total: 0, since: new Date().toISOString() };
    statsDirty = true;
    flushStats();
    return true;
  });

  /* ===================== IMPORT FROM OTHER BROWSERS ===================== */
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const BROWSERS = [
    { id: 'chrome', name: 'Google Chrome', dir: path.join(local, 'Google', 'Chrome', 'User Data') },
    { id: 'edge', name: 'Microsoft Edge', dir: path.join(local, 'Microsoft', 'Edge', 'User Data') },
    { id: 'brave', name: 'Brave', dir: path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data') },
    { id: 'vivaldi', name: 'Vivaldi', dir: path.join(local, 'Vivaldi', 'User Data') },
    // Opera: older versions keep a single profile right in the folder
    { id: 'opera', name: 'Opera', dir: path.join(roaming, 'Opera Software', 'Opera Stable'), flat: true },
    { id: 'operagx', name: 'Opera GX', dir: path.join(roaming, 'Opera Software', 'Opera GX Stable'), flat: true },
    // Firefox keeps bookmarks and history together in places.sqlite
    { id: 'firefox', name: 'Mozilla Firefox', dir: path.join(roaming, 'Mozilla', 'Firefox'), firefox: true },
  ];
  let sqlite = null;
  try { sqlite = require('node:sqlite'); } catch (_) {}

  // Firefox profiles are listed in profiles.ini
  function firefoxProfiles(base) {
    let text = '';
    try { text = fs.readFileSync(path.join(base, 'profiles.ini'), 'utf8'); } catch (_) { return []; }
    const found = [];
    text.split(/\r?\n\s*\r?\n/).forEach(block => {
      if (!/^\s*\[Profile\d+\]/m.test(block)) return;
      const get = name => { const m = block.match(new RegExp('^' + name + '=(.*)$', 'm')); return m ? m[1].trim() : ''; };
      const rel = get('Path');
      if (!rel) return;
      found.push({ key: rel, name: get('Name') || rel, dir: get('IsRelative') === '0' ? rel : path.join(base, rel) });
    });
    return found;
  }

  function listSources() {
    const sources = [];
    for (const browser of BROWSERS) {
      if (browser.firefox) {
        if (!sqlite) continue;
        for (const profile of firefoxProfiles(browser.dir)) {
          if (!fs.existsSync(path.join(profile.dir, 'places.sqlite'))) continue;
          sources.push({ browser: browser.id, browserName: browser.name, profile: profile.key, profileName: profile.name.slice(0, 60), hasBookmarks: true, hasHistory: true, dir: profile.dir, firefox: true });
        }
        continue;
      }
      if (browser.flat) {
        const hasBookmarks = fs.existsSync(path.join(browser.dir, 'Bookmarks'));
        const hasHistory = !!sqlite && fs.existsSync(path.join(browser.dir, 'History'));
        if (hasBookmarks || hasHistory) sources.push({ browser: browser.id, browserName: browser.name, profile: '.', profileName: '', hasBookmarks, hasHistory, dir: browser.dir });
      }
      let entries;
      try { entries = fs.readdirSync(browser.dir, { withFileTypes: true }); } catch (_) { continue; }
      let names = {};
      try {
        const state = JSON.parse(fs.readFileSync(path.join(browser.dir, 'Local State'), 'utf8'));
        names = (state.profile && state.profile.info_cache) || {};
      } catch (_) {}
      for (const entry of entries) {
        if (!entry.isDirectory() || !/^(Default|Profile \d+)$/.test(entry.name)) continue;
        const dir = path.join(browser.dir, entry.name);
        const hasBookmarks = fs.existsSync(path.join(dir, 'Bookmarks'));
        const hasHistory = !!sqlite && fs.existsSync(path.join(dir, 'History'));
        if (!hasBookmarks && !hasHistory) continue;
        sources.push({
          browser: browser.id,
          browserName: browser.name,
          profile: entry.name,
          profileName: (names[entry.name] && names[entry.name].name) || entry.name,
          hasBookmarks,
          hasHistory,
          dir,
        });
      }
    }
    return sources;
  }

  function readBookmarks(dir) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, 'Bookmarks'), 'utf8'));
    const found = [];
    const walk = node => {
      if (!node) return;
      if (node.type === 'url' && /^https?:/i.test(node.url || '')) found.push({ url: node.url, title: node.name || node.url });
      (node.children || []).forEach(walk);
    };
    Object.values(data.roots || {}).forEach(walk);
    return found;
  }

  function readHistory(dir) {
    // The browser keeps its database locked while it runs, so read a copy
    const copy = path.join(os.tmpdir(), `waveweb-import-${process.pid}-${Date.now()}.db`);
    fs.copyFileSync(path.join(dir, 'History'), copy);
    try {
      const db = new sqlite.DatabaseSync(copy, { readOnly: true });
      try {
        const rows = db.prepare(
          // Chromium timestamps are microseconds since 1601-01-01 — too large
          // for a JS number, so they are reduced to milliseconds in SQL.
          'SELECT url, title, CAST(last_visit_time / 1000 AS INTEGER) AS t FROM urls WHERE hidden = 0 AND last_visit_time > 0 ORDER BY last_visit_time DESC LIMIT 3000'
        ).all();
        return rows
          .filter(row => /^https?:/i.test(row.url || ''))
          .map(row => ({ url: row.url, title: row.title || row.url, date: new Date(Number(row.t) - 11644473600000).toISOString() }));
      } finally { db.close(); }
    } finally {
      try { fs.unlinkSync(copy); } catch (_) {}
    }
  }

  // Firefox may be running and holding its database, so a copy is read; the
  // write-ahead log goes along, because the newest entries are still in it.
  function readFirefox(dir, want) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'waveweb-import-'));
    try {
      const copy = path.join(tmp, 'places.sqlite');
      fs.copyFileSync(path.join(dir, 'places.sqlite'), copy);
      try { fs.copyFileSync(path.join(dir, 'places.sqlite-wal'), copy + '-wal'); } catch (_) {}
      const db = new sqlite.DatabaseSync(copy);
      try {
        const web = row => /^https?:/i.test(row.url || '');
        const out = { bookmarks: [], history: [] };
        if (want.bookmarks) {
          out.bookmarks = db.prepare(
            'SELECT p.url AS url, b.title AS title FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk WHERE b.type = 1 ORDER BY b.dateAdded DESC'
          ).all().filter(web).map(row => ({ url: row.url, title: row.title || row.url }));
        }
        if (want.history) {
          // microseconds since 1970, reduced to milliseconds in SQL
          out.history = db.prepare(
            'SELECT url, title, CAST(last_visit_date / 1000 AS INTEGER) AS t FROM moz_places WHERE hidden = 0 AND last_visit_date IS NOT NULL ORDER BY last_visit_date DESC LIMIT 3000'
          ).all().filter(web).map(row => ({ url: row.url, title: row.title || row.url, date: new Date(Number(row.t)).toISOString() }));
        }
        return out;
      } finally { db.close(); }
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    }
  }

  // the folder stays here: the interface gets names only
  ipcMain.handle('import-sources', () => listSources().map(({ dir, firefox, ...shown }) => shown));

  ipcMain.handle('import-run', (_e, request) => {
    const result = { bookmarks: 0, history: 0, errors: [] };
    const req = request || {};
    // Only profiles this module found itself; never a path from the renderer
    const source = listSources().find(item => item.browser === req.browser && item.profile === req.profile);
    if (!source) { result.errors.push('source'); return result; }
    const dir = source.dir;
    // Firefox: one file holds both, so it is opened once
    let fromFirefox = null;
    if (source.firefox) {
      try { fromFirefox = readFirefox(dir, { bookmarks: !!req.bookmarks, history: !!req.history }); }
      catch (_) { if (req.bookmarks) result.errors.push('bookmarks'); if (req.history) result.errors.push('history'); return result; }
    }

    if (req.bookmarks && source.hasBookmarks) {
      try {
        const bookmarks = loadJSON(files.bookmarks, []);
        const known = new Set(bookmarks.map(item => item.url));
        const now = new Date().toISOString();
        for (const item of (fromFirefox ? fromFirefox.bookmarks : readBookmarks(dir))) {
          if (known.has(item.url)) continue;
          known.add(item.url);
          bookmarks.push({ ...item, date: now });
          result.bookmarks++;
        }
        if (result.bookmarks) saveJSON(files.bookmarks, bookmarks);
      } catch (_) { result.errors.push('bookmarks'); }
    }

    if (req.history && source.hasHistory) {
      try {
        const history = loadJSON(files.history, []);
        const known = new Set(history.map(item => item.url));
        for (const item of (fromFirefox ? fromFirefox.history : readHistory(dir))) {
          if (known.has(item.url)) continue;
          known.add(item.url);
          history.push(item);
          result.history++;
        }
        if (result.history) {
          history.sort((a, b) => new Date(b.date) - new Date(a.date));
          saveJSON(files.history, history.slice(0, 5000));
        }
      } catch (_) { result.errors.push('history'); }
    }
    return result;
  });

  return { handlePermissionRequest, handlePermissionCheck, recordBlocked, flushStats };
};
