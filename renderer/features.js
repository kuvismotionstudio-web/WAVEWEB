// ===== WAVEWEB — Wave Dock, tab sleeping, media pill =====
// Loaded after browser.js and shares its globals (tabs, settings, t, $ ...).
'use strict';

/* ============================================================
   MEDIA SOURCES
   Every tab webview and every Dock app webview is a possible
   source of sound. The pill in the navbar controls the newest
   one that is actually audible.
   ============================================================ */
const mediaSources = new Map(); // key -> source

function mediaTrack(key, wv, info) {
  const src = {
    key, wv,
    playing: false,     // media element running (may be silent)
    audible: false,     // has produced sound since the last navigation
    pausedByUs: false,  // paused from the pill, so the pill keeps it for resuming
    dismissed: false,   // hidden with the pill's ✕ until it starts again
    muted: false,       // Dock apps only; tabs use tab.muted
    startedAt: 0,
    pausedAt: 0,
    metaAt: 0,
    meta: null,
    ...info,
  };
  mediaSources.set(key, src);
  wv.addEventListener('media-started-playing', () => {
    src.playing = true;
    src.pausedByUs = false;
    src.dismissed = false;
    src.startedAt = Date.now();
    mediaRefresh();
    window.dispatchEvent(new CustomEvent('ww-media-start', { detail: src }));   // the equalizer follows (mediactl.js)
  });
  wv.addEventListener('media-paused', () => {
    src.playing = false;
    src.pausedAt = Date.now();
    mediaRefresh();
  });
  wv.addEventListener('did-navigate', () => {
    src.playing = false;
    src.audible = false;
    src.pausedByUs = false;
    src.meta = null;
    mediaRefresh();
  });
  return src;
}

function mediaUntrack(key) {
  if (mediaSources.delete(key)) mediaRefresh();
}

function mediaCurrent() {
  let best = null;
  for (const src of mediaSources.values()) {
    if (src.dismissed) continue;
    if (!((src.playing && src.audible) || src.pausedByUs)) continue;
    if (!best || src.startedAt > best.startedAt) best = src;
  }
  return best;
}

function mediaIsMuted(src) {
  if (src.kind === 'tab') return !!tabs.find(tab => tab.id === src.id)?.muted;
  return src.muted;
}

function mediaFetchMeta(src) {
  if (Date.now() - src.metaAt < 4000) return;
  src.metaAt = Date.now();
  src.wv.executeJavaScript(`(() => {
    const m = navigator.mediaSession && navigator.mediaSession.metadata;
    return m ? { title: m.title || '', artist: m.artist || '' } : null;
  })()`).then(meta => {
    const changed = JSON.stringify(meta) !== JSON.stringify(src.meta);
    src.meta = meta;
    if (changed) mediaRefresh();
  }).catch(() => {});
}

function mediaRefresh() {
  // Per-source indicators: equalizer on the tab, pulse on the Dock icon
  for (const src of mediaSources.values()) {
    const live = src.playing && src.audible;
    if (src.kind === 'tab') {
      const el = document.querySelector(`.tab[data-tab-id="${CSS.escape(src.id)}"]`);
      if (!el) continue;
      let eq = el.querySelector('.tab-audio');
      const show = live && !mediaIsMuted(src);
      if (show && !eq) {
        eq = document.createElement('span');
        eq.className = 'tab-audio ww-eq';
        eq.innerHTML = '<i></i><i></i><i></i>';
        eq.addEventListener('click', e => { e.stopPropagation(); muteTab(src.id); mediaRefresh(); });
        el.insertBefore(eq, el.querySelector('.tab-close'));
      } else if (!show && eq) {
        eq.remove();
      }
    } else {
      document.querySelector(`.dock-app[data-id="${CSS.escape(src.id)}"]`)?.classList.toggle('playing', live);
    }
  }

  const pill = $('media-pill');
  if (!pill) return;
  const cur = mediaCurrent();
  pill.hidden = !cur;
  if (!cur) return;
  pill.classList.toggle('paused', !cur.playing);
  pill.classList.toggle('muted', mediaIsMuted(cur));
  const meta = cur.meta && cur.meta.title ? cur.meta : null;
  const title = meta ? (meta.artist ? `${meta.title} · ${meta.artist}` : meta.title) : (cur.getTitle() || '');
  if ($('media-title').textContent !== title) $('media-title').textContent = title;
  const icon = cur.getIcon() || defaultFavicon();
  const img = $('media-icon');
  if (img.dataset.src !== icon) {
    img.dataset.src = icon;
    img.src = icon;
    img.onerror = () => { img.src = defaultFavicon(); };
  }
}

$('media-toggle')?.addEventListener('click', () => {
  const cur = mediaCurrent();
  if (!cur) return;
  if (cur.playing) {
    cur.pausedByUs = true;
    cur.wv.executeJavaScript(`document.querySelectorAll('video,audio').forEach(m => {
      if (!m.paused) { m.pause(); m.dataset.wwPaused = '1'; }
    })`, true).catch(() => {});
  } else {
    cur.wv.executeJavaScript(`document.querySelectorAll('video,audio').forEach(m => {
      if (m.dataset.wwPaused) { delete m.dataset.wwPaused; const p = m.play(); if (p) p.catch(() => {}); }
    })`, true).catch(() => {});
  }
});
$('media-mute')?.addEventListener('click', () => {
  const cur = mediaCurrent();
  if (!cur) return;
  if (cur.kind === 'tab') muteTab(cur.id);
  else { cur.muted = !cur.muted; try { cur.wv.setAudioMuted(cur.muted); } catch (_) {} }
  mediaRefresh();
});
$('media-title')?.addEventListener('click', () => mediaCurrent()?.focus());
$('media-dismiss')?.addEventListener('click', () => {
  const cur = mediaCurrent();
  if (!cur) return;
  cur.dismissed = true;
  cur.pausedByUs = false;
  mediaRefresh();
});

// The media events say "something is playing", not "it makes sound" — a muted
// autoplay clip fires them too. Audibility is only available by asking.
setInterval(() => {
  if (!mediaSources.size) return;
  for (const src of mediaSources.values()) {
    let audible = false;
    try { audible = src.wv.isCurrentlyAudible(); } catch (_) {}
    // Audibility lingers for a moment after a pause; don't let it undo one
    if (audible && Date.now() - src.pausedAt > 3000) {
      src.audible = true;
      if (!src.playing) { src.playing = true; if (!src.startedAt) src.startedAt = Date.now(); }
    }
  }
  const cur = mediaCurrent();
  if (cur) mediaFetchMeta(cur);
  mediaRefresh();
}, 1500);

/* ============================================================
   TAB SLEEPING
   A sleeping tab keeps its place, title and address but gives
   up its page (and the memory behind it) until it is shown
   again. switchTab() wakes it.
   ============================================================ */
function wwTabWebviewAttached(tab, wv) {
  if (window.wwYouTubeAttach) window.wwYouTubeAttach(tab, wv);   // renderer/youtube.js
  const woke = tab.sleeping;
  tab.sleeping = false;
  document.querySelector(`.tab[data-tab-id="${CSS.escape(tab.id)}"]`)?.classList.remove('sleeping');
  // Back where the reader left off: scroll position from before the tab slept
  const scroll = woke ? tab.sleepScroll : null;
  const sleptUrl = tab.url;
  tab.sleepScroll = null;
  tab.sleepMemKB = 0;
  if (scroll) {
    wv.addEventListener('did-finish-load', function restore() {
      wv.removeEventListener('did-finish-load', restore);
      if (wv.getURL() !== sleptUrl) return;
      setTimeout(() => wv.executeJavaScript(`window.scrollY < 10 && window.scrollTo(${scroll.x | 0}, ${scroll.y | 0})`).catch(() => {}), 350);
    });
  }
  mediaTrack('tab:' + tab.id, wv, {
    kind: 'tab',
    id: tab.id,
    getTitle: () => tab.title || tab.url,
    getIcon: () => tab.favicon,
    focus: () => switchTab(tab.id),
  });
}

function wwTabClosed(tab) {
  mediaUntrack('tab:' + tab.id);
}

function canSleepTab(tab) {
  if (!tab || !tab.webview || !tab.url) return false;
  if (tab.id === activeTabId || tab.loading) return false;
  if (splitContext?.enabled && splitContext.tabId === tab.id) return false;
  const media = mediaSources.get('tab:' + tab.id);
  if (media && (media.playing || media.pausedByUs)) return false;
  return true;
}

// What a tab would lose by sleeping: unsent text in a form, scroll position,
// and how much memory its page holds.
const SLEEP_PROBE = `(() => {
  const skip = ['hidden','submit','button','checkbox','radio','file','image','reset','range','color'];
  const fields = [...document.querySelectorAll('input, textarea')];
  const typed = fields.some(f => !skip.includes((f.type || '').toLowerCase()) && f.value.trim() !== '' && f.value !== f.defaultValue);
  const ed = document.activeElement;
  const editing = !!(ed && ed.isContentEditable && (ed.textContent || '').trim());
  return { dirty: typed || editing, x: window.scrollX, y: window.scrollY };
})()`;

async function tabSleepSnapshot(tab) {
  const wv = tab.webview;
  const snap = { dirty: false, x: 0, y: 0, memKB: 0 };
  const timeout = new Promise(res => setTimeout(() => res(null), 1500));
  try {
    const id = wv.getWebContentsId();
    snap.memKB = (await Promise.race([window.electronAPI.tabMemory?.(id), timeout])) || 0;
  } catch (_) {}
  try {
    const r = await Promise.race([wv.executeJavaScript(SLEEP_PROBE), timeout]);
    if (r) Object.assign(snap, { dirty: !!r.dirty, x: +r.x || 0, y: +r.y || 0 });
  } catch (_) {}
  return snap;
}

const sleepStats = { tabs: 0, freedKB: 0 };

function fmtMem(kb) {
  const mb = kb / 1024;
  return mb >= 1024 ? (mb / 1024).toLocaleString(LANG === 'en' ? 'en-US' : 'pl-PL', { maximumFractionDigits: 1 }) + ' GB' : Math.max(1, Math.round(mb)) + ' MB';
}

function refreshSleepStats() {
  const sub = $('tab-sleep-sub');
  if (!sub) return;
  sub.textContent = sleepStats.tabs
    ? t('settingsLbl.tabSleepSub') + ' · ' + t('tabSleep.freed', { mem: fmtMem(sleepStats.freedKB), n: sleepStats.tabs })
    : t('settingsLbl.tabSleepSub');
}

// Auto-sleep never takes a tab with unsent text; the explicit menu item (force) does.
async function sleepTab(id, { force = false } = {}) {
  const tab = tabs.find(candidate => candidate.id === id);
  if (!canSleepTab(tab) || tab.sleepPending) return false;
  tab.sleepPending = true;
  const snap = await tabSleepSnapshot(tab);
  tab.sleepPending = false;
  // the tab may have been opened, started playing or begun loading meanwhile
  if (!canSleepTab(tab)) return false;
  if (snap.dirty && !force) return false;
  tab.sleepScroll = snap.y > 0 || snap.x > 0 ? { x: snap.x, y: snap.y } : null;
  tab.sleepMemKB = snap.memKB;
  sleepStats.tabs++;
  sleepStats.freedKB += snap.memKB;
  refreshSleepStats();
  try { tab.webview.remove(); } catch (_) {}
  tab.webview = null;
  tab.sleeping = true;
  tab.loading = false;
  tab.canGoBack = false;
  tab.canGoForward = false;
  mediaUntrack('tab:' + tab.id);
  document.querySelector(`.tab[data-tab-id="${CSS.escape(tab.id)}"]`)?.classList.add('sleeping');
  return true;
}

setInterval(() => {
  // The battery saver puts tabs to sleep after 5 minutes, whatever is chosen here
  const minutes = Number(window.wwPower ? window.wwPower.sleepMinutes(settings.tabSleepMin ?? 60) : settings.tabSleepMin ?? 60);
  if (!(minutes > 0)) return;
  const limit = minutes * 60000;
  const now = Date.now();
  tabs.forEach(tab => {
    if (!tab.lastActive) tab.lastActive = now;
    // Pinned tabs are the ones people expect to stay live
    if (tab.pinned || now - tab.lastActive < limit) return;
    sleepTab(tab.id).then(ok => {
      // unsent text: look again after another full interval, not every 30 s
      if (!ok && tab.webview && canSleepTab(tab)) tab.lastActive = Date.now();
    });
  });
}, 30000);

$('setting-tab-sleep')?.addEventListener('change', e => {
  settings.tabSleepMin = parseInt(e.target.value, 10) || 0;
  window.electronAPI.settingsSet(settings);
});

/* ============================================================
   WAVE DOCK
   ============================================================ */
const DOCK_CATALOG = [
  { id: 'whatsapp',  name: 'WhatsApp',      url: 'https://web.whatsapp.com/', icon: 'https://www.whatsapp.com/' },
  { id: 'messenger', name: 'Messenger',     url: 'https://www.messenger.com/' },
  { id: 'telegram',  name: 'Telegram',      url: 'https://web.telegram.org/', icon: 'https://telegram.org/' },
  { id: 'discord',   name: 'Discord',       url: 'https://discord.com/app' },
  { id: 'instagram', name: 'Instagram',     url: 'https://www.instagram.com/' },
  { id: 'x',         name: 'X',             url: 'https://x.com/' },
  { id: 'spotify',   name: 'Spotify',       url: 'https://open.spotify.com/' },
  { id: 'ytmusic',   name: 'YouTube Music', url: 'https://music.youtube.com/' },
  { id: 'youtube',   name: 'YouTube',       url: 'https://www.youtube.com/' },
  { id: 'twitch',    name: 'Twitch',        url: 'https://www.twitch.tv/' },
  { id: 'gmail',     name: 'Gmail',         url: 'https://mail.google.com/' },
  { id: 'claude',    name: 'Claude',        url: 'https://claude.ai/' },
];
const DOCK_DEFAULT = ['whatsapp', 'messenger', 'discord', 'spotify', 'ytmusic'];
// Each known app glows in its own colour; added sites use the accent.
const DOCK_BRAND = {
  whatsapp: '37, 211, 102', messenger: '10, 124, 255', telegram: '42, 171, 238',
  discord: '88, 101, 242', instagram: '225, 48, 108', x: '160, 168, 184',
  spotify: '30, 215, 96', ytmusic: '255, 0, 51', youtube: '255, 0, 51',
  twitch: '145, 70, 255', gmail: '234, 67, 53', claude: '217, 119, 87',
};
function dockBrand(app) {
  return (app && DOCK_BRAND[app.id]) || 'var(--accent-rgb)';
}
const DOCK_MIN_W = 320;
const DOCK_MAX_W = 760;

const dock = { enabled: true, autoHide: false, apps: [], width: 420, active: null };
const dockViews = new Map(); // app id -> webview

// Sites that sniff the browser treat the Electron tokens as "unsupported";
// the Dock presents itself as the Chrome it is built on.
const DOCK_UA = navigator.userAgent
  .replace(/\sElectron\/\S+/, '')
  .replace(/\)\s\S+\/\S+\sChrome\//, ') Chrome/');

function dockSave() {
  settings.dockEnabled = dock.enabled;
  settings.dockAutoHide = dock.autoHide;
  settings.dockApps = dock.apps;
  settings.dockWidth = dock.width;
  window.electronAPI.settingsSet(settings);
}

// Some web apps live on a subdomain that has no icon of its own
function dockIconUrl(app) {
  const known = DOCK_CATALOG.find(entry => entry.id === app.id);
  return siteFavicon((known && known.icon) || app.url);
}

function dockIconEl(app) {
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.src = dockIconUrl(app);
  img.onerror = () => {
    const letter = document.createElement('span');
    letter.className = 'dock-letter';
    letter.textContent = (app.name || '?').trim().charAt(0).toUpperCase();
    img.replaceWith(letter);
  };
  return img;
}

function renderDock() {
  const rail = $('wave-dock');
  const list = $('dock-apps');
  if (!rail || !list) return;
  rail.hidden = !dock.enabled;
  document.body.classList.toggle('dock-on', dock.enabled);
  document.body.classList.toggle('dock-auto', dock.enabled && dock.autoHide);
  if ($('setting-dock-autohide')) $('setting-dock-autohide').checked = dock.autoHide;
  $('btn-dock')?.classList.toggle('active', dock.enabled);
  if ($('setting-dock')) $('setting-dock').checked = dock.enabled;
  list.textContent = '';
  dock.apps.forEach((app, index) => {
    const btn = document.createElement('button');
    btn.className = 'dock-app';
    btn.dataset.id = app.id;
    btn.setAttribute('aria-label', app.name);
    btn.draggable = true;
    // The entrance animation is staggered, and plays only the first time
    if (dock.drawn) btn.style.animation = 'none';
    else btn.style.setProperty('--i', index);
    btn.addEventListener('mouseenter', () => dockTip(btn, app));
    btn.addEventListener('mouseleave', dockTipHide);
    btn.addEventListener('mousedown', dockTipHide);
    btn.classList.toggle('active', dock.active === app.id);
    btn.classList.toggle('loaded', dockViews.has(app.id));
    btn.style.setProperty('--brand-rgb', dockBrand(app));
    btn.appendChild(dockIconEl(app));
    btn.addEventListener('click', () => dockOpen(app.id));
    btn.addEventListener('contextmenu', e => { e.preventDefault(); dockAppMenu(app, e.clientX, e.clientY); });
    list.appendChild(btn);
  });
  dock.drawn = true;
  const glider = document.createElement('i');
  glider.id = 'dock-glider';
  list.appendChild(glider);
  dockMagnifyInit(list);
  // Icons may grow past the rail, so it only clips when it really has to scroll
  rail.classList.toggle('scrolls', list.scrollHeight > list.clientHeight + 4);
  dockRenderPanel();
  mediaRefresh();
}

// Label beside the hovered icon: the app's name and, if so, that it is running.
function dockTip(btn, app) {
  dockTipHide();
  const tip = document.createElement('div');
  tip.id = 'dock-tip';
  tip.style.setProperty('--brand-rgb', dockBrand(app));
  tip.appendChild(document.createTextNode(app.name));
  const media = mediaSources.get('dock:' + app.id);
  const state = media && media.playing && media.audible ? t('dock.playing') : dockViews.has(app.id) ? t('dock.running') : '';
  if (state) {
    const small = document.createElement('small');
    small.textContent = state;
    tip.appendChild(small);
  }
  const r = btn.getBoundingClientRect();
  const rail = $('wave-dock').getBoundingClientRect();
  tip.style.left = Math.round(rail.right + 12) + 'px';
  tip.style.top = Math.round(r.top + r.height / 2) + 'px';
  document.body.appendChild(tip);
}

function dockTipHide() {
  $('dock-tip')?.remove();
}

// The open app is marked by one light that glides from icon to icon.
function dockMoveGlider(id) {
  const glider = $('dock-glider');
  if (!glider) return;
  const btn = id && document.querySelector(`.dock-app[data-id="${CSS.escape(id)}"]`);
  glider.classList.toggle('on', !!btn);
  if (!btn) return;
  glider.style.setProperty('--brand-rgb', btn.style.getPropertyValue('--brand-rgb') || 'var(--accent-rgb)');
  glider.style.transform = `translateY(${btn.offsetTop + btn.offsetHeight / 2}px)`;
}

// Icons swell smoothly as the pointer passes, the nearest one the most,
// like a dock on a desktop. Works out each icon's size from its distance.
function dockMagnifyInit(list) {
  if (list.dataset.mag || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  list.dataset.mag = '1';
  let frame = 0, y = null;
  const apply = () => {
    frame = 0;
    list.querySelectorAll('.dock-app').forEach(btn => {
      let mag = 1;
      if (y != null) {
        const r = btn.getBoundingClientRect();
        const d = Math.abs(y - (r.top + r.height / 2));
        mag = 1 + 0.3 * Math.max(0, 1 - d / 95) ** 2;
      }
      btn.style.setProperty('--mag', mag.toFixed(3));
    });
  };
  list.addEventListener('mousemove', e => { y = e.clientY; if (!frame) frame = requestAnimationFrame(apply); });
  list.addEventListener('mouseleave', () => { y = null; if (!frame) frame = requestAnimationFrame(apply); });
}

function dockWebview(app) {
  let wv = dockViews.get(app.id);
  if (wv) return wv;
  wv = document.createElement('webview');
  wv.setAttribute('src', app.url);
  wv.setAttribute('allowpopups', '');
  wv.setAttribute('webpreferences', 'contextIsolation=yes');
  wv.setAttribute('useragent', DOCK_UA);
  const syncLoading = () => {
    if (dock.active === app.id) $('dock-panel').classList.toggle('loading', wv.isLoading());
  };
  wv.addEventListener('did-start-loading', syncLoading);
  wv.addEventListener('did-stop-loading', syncLoading);
  wv.addEventListener('context-menu', e => {
    const p = e.params || {};
    window.electronAPI.showContextMenu({
      webviewId: wv.getWebContentsId(),
      x: p.x, y: p.y,
      pageURL: wv.getURL(),
      linkURL: p.linkURL || '',
      linkText: p.linkText || '',
      selectionText: p.selectionText || '',
      mediaType: p.mediaType || '',
      srcURL: p.srcURL || '',
      canGoBack: wv.canGoBack(),
      canGoForward: wv.canGoForward(),
      hasVideo: !!p.hasVideoContents,
      misspelledWord: p.misspelledWord || '',
      dictionarySuggestions: p.dictionarySuggestions || [],
      isEditable: !!p.isEditable,
      editFlags: p.editFlags || {},
    });
  });
  $('dock-view').appendChild(wv);
  dockViews.set(app.id, wv);
  mediaTrack('dock:' + app.id, wv, {
    kind: 'dock',
    id: app.id,
    getTitle: () => app.name,
    getIcon: () => dockIconUrl(app),
    focus: () => { if (!dock.enabled) dockSetEnabled(true); if (dock.active !== app.id) dockOpen(app.id); },
  });
  return wv;
}

function dockRenderPanel() {
  const panel = $('dock-panel');
  const app = dock.apps.find(candidate => candidate.id === dock.active);
  const open = dock.enabled && !!app;
  panel.hidden = !open;
  panel.style.setProperty('--dock-w', dock.width + 'px');
  dockViews.forEach((wv, id) => wv.classList.toggle('on', open && id === dock.active));
  document.querySelectorAll('.dock-app').forEach(btn => {
    btn.classList.toggle('active', open && btn.dataset.id === dock.active);
    btn.classList.toggle('loaded', dockViews.has(btn.dataset.id));
  });
  dockMoveGlider(open ? dock.active : null);
  $('wave-dock')?.style.setProperty('--dock-brand-rgb', open ? dockBrand(app) : 'var(--accent-rgb)');
  // a slide-out dock stays out while one of its apps is open beside it
  document.body.classList.toggle('dock-panel-open', open);
  if (typeof dockPeekSync === 'function') dockPeekSync();
  if (!open) return;
  panel.style.setProperty('--brand-rgb', dockBrand(app));
  $('dock-head-title').textContent = app.name;
  const icon = $('dock-head-icon');
  icon.hidden = false;
  icon.src = dockIconUrl(app);
  icon.onerror = () => { icon.hidden = true; };
  const wv = dockViews.get(app.id);
  let loading = false;
  try { loading = !!wv && wv.isLoading(); } catch (_) { loading = true; }
  panel.classList.toggle('loading', loading);
}

// Clicking the open app's icon again folds the panel away; the app keeps running.
function dockOpen(id) {
  const app = dock.apps.find(candidate => candidate.id === id);
  if (!app) return;
  if (dock.active === id) { dock.active = null; dockRenderPanel(); return; }
  dock.active = id;
  dockWebview(app);
  dockRenderPanel();
}

function dockUnload(id) {
  const wv = dockViews.get(id);
  if (wv) { try { wv.remove(); } catch (_) {} dockViews.delete(id); }
  mediaUntrack('dock:' + id);
  if (dock.active === id) dock.active = null;
  dockRenderPanel();
}

function dockRemove(id) {
  dockUnload(id);
  dock.apps = dock.apps.filter(app => app.id !== id);
  dockSave();
  renderDock();
}

function dockAdd(app) {
  if (dock.apps.some(existing => existing.id === app.id)) return;
  dock.apps.push({ id: app.id, name: app.name, url: app.url });
  dockSave();
  renderDock();
}

function dockSetEnabled(enabled) {
  dock.enabled = enabled;
  dockSave();
  renderDock();
}

/* ----- Slide-out mode -----
   The rail hides behind the left edge (a thin glowing mark stays) and slides
   out over the page when the pointer reaches the edge, so the page keeps its
   full width and nothing is drawn over it while you read. It moves with a
   transform only, which the compositor animates without relaying the page. */
function dockSetAutoHide(on) {
  dock.autoHide = on;
  dockSave();
  renderDock();
  dockPeek(false, true);
}
let _dockPeekTimer = 0;
function dockPeek(show, now) {
  const rail = $('wave-dock');
  if (!rail) return;
  clearTimeout(_dockPeekTimer);
  const apply = () => rail.classList.toggle('peek', show);
  if (now) apply();
  else _dockPeekTimer = setTimeout(apply, show ? 90 : 420);
}
// keep it out while something of the dock is in use
function dockBusy() {
  return document.body.classList.contains('dock-panel-open') || !!$('dock-picker') ||
    !!document.querySelector('.ctx-menu') || !!document.querySelector('.dock-app.dragging');
}
function dockPeekSync() {
  if (!document.body.classList.contains('dock-auto')) return;
  const rail = $('wave-dock');
  if (dockBusy()) dockPeek(true, true);
  else if (rail && !rail.matches(':hover')) dockPeek(false);
}
(() => {
  const rail = $('wave-dock');
  if (!rail) return;
  const edge = document.createElement('div');
  edge.id = 'dock-edge';
  edge.setAttribute('aria-hidden', 'true');
  rail.after(edge);
  edge.addEventListener('mouseenter', () => dockPeek(true));
  edge.addEventListener('mouseleave', () => { if (!rail.matches(':hover') && !dockBusy()) dockPeek(false); });
  rail.addEventListener('mouseenter', () => dockPeek(true, true));
  rail.addEventListener('mouseleave', () => { if (!dockBusy()) dockPeek(false); });
  // a context menu or the picker closing may leave the pointer elsewhere
  document.addEventListener('mousedown', () => setTimeout(dockPeekSync, 60), true);
  // keyboard users: focus inside the rail brings it out
  rail.addEventListener('focusin', () => dockPeek(true, true));
  rail.addEventListener('focusout', () => setTimeout(dockPeekSync, 0));
})();
$('setting-dock-autohide')?.addEventListener('change', e => dockSetAutoHide(e.target.checked));

function dockAppMenu(app, x, y) {
  const wv = dockViews.get(app.id);
  createContextMenu([
    { icon: '🔄', label: t('dock.reload'), disabled: !wv, action: () => wv?.reload() },
    { icon: '↗', label: t('dock.openTab'), action: () => createTab(wv ? wv.getURL() : app.url) },
    { icon: '⏻', label: t('dock.unload'), disabled: !wv, action: () => dockUnload(app.id) },
    { separator: true },
    { icon: '✕', label: t('dock.remove'), action: () => dockRemove(app.id) },
  ], x, y);
}

$('dock-back')?.addEventListener('click', () => {
  const wv = dockViews.get(dock.active);
  if (wv?.canGoBack()) wv.goBack();
});
$('dock-reload')?.addEventListener('click', () => dockViews.get(dock.active)?.reload());
$('dock-open-tab')?.addEventListener('click', () => {
  const wv = dockViews.get(dock.active);
  const app = dock.apps.find(candidate => candidate.id === dock.active);
  if (app) createTab(wv ? wv.getURL() : app.url);
});
$('dock-close')?.addEventListener('click', () => { dock.active = null; dockRenderPanel(); });
$('btn-dock')?.addEventListener('click', () => dockSetEnabled(!dock.enabled));
$('setting-dock')?.addEventListener('change', e => dockSetEnabled(e.target.checked));
$('wave-dock')?.addEventListener('contextmenu', e => {
  if (e.target.closest('.dock-app')) return;
  e.preventDefault();
  createContextMenu([
    { icon: '➕', label: t('dock.add'), action: () => dockTogglePicker(true) },
    { icon: dock.autoHide ? '📌' : '↔', label: dock.autoHide ? t('dock.pin') : t('dock.autoHide'), action: () => dockSetAutoHide(!dock.autoHide) },
    { icon: '✕', label: t('dock.hide'), action: () => dockSetEnabled(false) },
  ], e.clientX, e.clientY);
});

// ----- Panel resizing -----
$('dock-resize')?.addEventListener('pointerdown', e => {
  e.preventDefault();
  const handle = e.currentTarget;
  const panel = $('dock-panel');
  const startX = e.clientX;
  const startW = panel.getBoundingClientRect().width;
  handle.setPointerCapture(e.pointerId);
  // Webviews swallow pointer events, which would freeze the drag over them
  document.body.classList.add('dock-resizing');
  const move = ev => {
    const max = Math.max(DOCK_MIN_W, Math.min(DOCK_MAX_W, window.innerWidth - 420));
    dock.width = Math.round(Math.max(DOCK_MIN_W, Math.min(max, startW + ev.clientX - startX)));
    panel.style.setProperty('--dock-w', dock.width + 'px');
  };
  const up = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', up);
    document.body.classList.remove('dock-resizing');
    dockSave();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
});

// ----- "Add app" picker -----
function dockTogglePicker(show) {
  const existing = $('dock-picker');
  if (existing) {
    existing.remove();
    document.removeEventListener('mousedown', dockPickerOutside, true);
    if (show !== true) return;
  }
  if (show === false) return;

  const picker = document.createElement('div');
  picker.id = 'dock-picker';
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const inDock = id => dock.apps.some(existing => existing.id === id);

  // Header: title, a hint and how many apps are in the Dock
  const head = el('div', 'dp-head');
  const titles = el('div', 'dp-titles');
  titles.append(el('div', 'dp-title', t('dock.addTitle')), el('div', 'dp-sub', t('dock.addSub')));
  const count = el('span', 'dp-count');
  const updateCount = () => { count.textContent = t('dock.inDock', { n: dock.apps.length }); };
  updateCount();
  head.append(titles, count);

  // Ready-made apps, then the user's own sites, each tinted with its colour
  const grid = el('div', 'dp-grid');
  const tile = (app, index) => {
    const btn = el('button', 'dp-app');
    btn.style.setProperty('--brand-rgb', dockBrand(app));
    btn.style.setProperty('--i', index);
    btn.classList.toggle('added', inDock(app.id));
    btn.title = app.url;
    const icon = el('span', 'dp-icon');
    icon.appendChild(dockIconEl(app));
    const check = el('span', 'dp-check');
    check.innerHTML = '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
    btn.append(icon, el('span', 'dp-name', app.name), check);
    btn.addEventListener('click', () => {
      if (inDock(app.id)) dockRemove(app.id);
      else dockAdd(app);
      btn.classList.toggle('added', inDock(app.id));
      btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
      updateCount();
    });
    return btn;
  };
  DOCK_CATALOG.forEach((app, i) => grid.appendChild(tile(app, i)));
  dock.apps.filter(app => !DOCK_CATALOG.some(known => known.id === app.id))
    .forEach((app, i) => grid.appendChild(tile(app, DOCK_CATALOG.length + i)));

  // Own site: the address field shows the site's icon as soon as it looks valid
  const customLabel = el('div', 'dp-label', t('dock.customTitle'));
  const custom = el('form', 'dp-custom');
  const field = el('label', 'dp-field');
  const preview = el('span', 'dp-preview');
  const globe = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>';
  preview.innerHTML = globe;
  const input = el('input');
  input.type = 'text';
  input.spellcheck = false;
  input.placeholder = t('dock.customPh');
  field.append(preview, input);
  let previewTimer = 0;
  input.addEventListener('input', () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      const value = input.value.trim();
      let host = '';
      try { host = value ? new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value).hostname : ''; } catch (_) {}
      field.classList.toggle('valid', host.includes('.') && !host.endsWith('.'));
      if (!field.classList.contains('valid')) { preview.innerHTML = globe; return; }
      const img = el('img');
      img.alt = '';
      img.src = siteFavicon('https://' + host);
      img.onerror = () => { preview.innerHTML = globe; };
      preview.replaceChildren(img);
    }, 250);
  });
  const add = el('button');
  add.type = 'submit';
  add.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  add.appendChild(document.createTextNode(t('dock.addBtn')));
  custom.append(field, add);
  custom.addEventListener('submit', e => {
    e.preventDefault();
    let value = input.value.trim();
    if (!value) return;
    if (!/^https?:\/\//i.test(value)) value = 'https://' + value;
    let url;
    try { url = new URL(value); } catch (_) { url = null; }
    if (!url || !url.hostname.includes('.')) { showToast(t('dock.invalidUrl')); return; }
    if (dock.apps.some(existing => existing.url === url.href)) { showToast(t('dock.exists')); return; }
    dockAdd({ id: 'c' + Date.now().toString(36), name: url.hostname.replace(/^www\./, ''), url: url.href });
    dockTogglePicker(false);
  });
  picker.append(head, grid, customLabel, custom);
  document.body.appendChild(picker);

  const anchor = $('dock-add').getBoundingClientRect();
  const height = picker.getBoundingClientRect().height;
  const top = Math.round(Math.max(8, Math.min(anchor.top - 40, window.innerHeight - height - 8)));
  picker.style.left = Math.round(anchor.right + 14) + 'px';
  picker.style.top = top + 'px';
  // The little arrow points at the + button wherever the picker ends up
  picker.style.setProperty('--arrow-y', Math.round(anchor.top + anchor.height / 2 - top) + 'px');
  setTimeout(() => input.focus({ preventScroll: true }), 60);
  document.addEventListener('mousedown', dockPickerOutside, true);
}

function dockPickerOutside(e) {
  if (e.target.closest('#dock-picker') || e.target.closest('#dock-add')) return;
  dockTogglePicker(false);
}

$('dock-add')?.addEventListener('click', () => dockTogglePicker());
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('dock-picker')) dockTogglePicker(false);
});
// A click inside a webview never reaches this document
window.addEventListener('blur', () => { if ($('dock-picker')) dockTogglePicker(false); });

/* ============================================================
   INIT
   ============================================================ */
(async function initFeatures() {
  let saved = {};
  try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
  dock.enabled = saved.dockEnabled !== false;
  dock.autoHide = saved.dockAutoHide === true;
  dock.apps = Array.isArray(saved.dockApps)
    ? saved.dockApps.filter(app => app && app.id && app.url).map(app => ({ id: String(app.id), name: String(app.name || app.url), url: String(app.url) }))
    : DOCK_CATALOG.filter(app => DOCK_DEFAULT.includes(app.id)).map(app => ({ ...app }));
  const width = Number(saved.dockWidth);
  dock.width = Number.isFinite(width) ? Math.max(DOCK_MIN_W, Math.min(DOCK_MAX_W, width)) : 420;
  if ($('setting-tab-sleep')) $('setting-tab-sleep').value = String(saved.tabSleepMin ?? 60);
  // Tabs opened before this file loaded
  tabs.forEach(tab => { if (tab.webview && !mediaSources.has('tab:' + tab.id)) wwTabWebviewAttached(tab, tab.webview); });
  renderDock();
})();

/* ============================================================
   LINK PREVIEW
   Shift+click (or "Podgląd linku" in the link menu) opens the page in a
   floating window over the current tab. Esc or a click outside closes it;
   "Otwórz w karcie" keeps it as a normal tab.
   ============================================================ */
let peekState = null;

function openPeek(url, incognito = false) {
  if (!url || !/^https?:/i.test(url)) return;
  if (settings.linkPeek === false) { createTab(url, incognito); return; }
  if (peekState) { peekState.wv.loadURL(url).catch(() => {}); return; }

  const host = $('browser-body');
  if (!host) { createTab(url, incognito); return; }
  const el = document.createElement('div');
  el.id = 'peek';
  el.innerHTML = `
    <div class="peek-backdrop"></div>
    <div class="peek-card" role="dialog" aria-modal="true" aria-label="${esc(t('peek.title'))}">
      <div class="peek-head">
        <div class="peek-nav">
          <button class="peek-hbtn peek-back" title="${esc(t('nav.back'))}" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button class="peek-hbtn peek-reload" title="${esc(t('nav.reload'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>
        </div>
        <img class="peek-fav" alt="" />
        <div class="peek-titles"><b class="peek-title"></b><span class="peek-url"></span></div>
        <button class="peek-open" title="${esc(t('peek.openTabTip'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-8 8"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg><span>${esc(t('peek.openTab'))}</span></button>
        <button class="peek-hbtn peek-x" title="${esc(t('peek.close'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <div class="peek-bar"><i></i></div>
      <div class="peek-body"></div>
    </div>`;

  const wv = document.createElement('webview');
  setWebviewPartition(wv, { incognito });
  if (_webviewPreloadPath) wv.setAttribute('preload', _webviewPreloadPath);
  wv.setAttribute('allowpopups', '');
  wv.setAttribute('webpreferences', 'contextIsolation=yes');
  wv.setAttribute('src', url);
  el.querySelector('.peek-body').appendChild(wv);

  const titleEl = el.querySelector('.peek-title'), urlEl = el.querySelector('.peek-url');
  const favEl = el.querySelector('.peek-fav'), backBtn = el.querySelector('.peek-back');
  const setUrl = u => {
    try { const p = new URL(u); urlEl.textContent = p.hostname.replace(/^www\./, '') + (p.pathname.length > 1 ? p.pathname : ''); }
    catch (_) { urlEl.textContent = u; }
    peekState && (peekState.url = u);
  };
  titleEl.textContent = t('common.loading');
  setUrl(url);
  favEl.src = defaultFavicon(); // the page's own icon replaces it once known
  favEl.onerror = () => { favEl.onerror = null; favEl.src = defaultFavicon(); };

  wv.addEventListener('page-title-updated', e => { titleEl.textContent = e.title || ''; });
  wv.addEventListener('page-favicon-updated', e => { if (e.favicons?.[0]) { favEl.style.visibility = ''; favEl.src = e.favicons[0]; } });
  const navState = () => { try { backBtn.disabled = !wv.canGoBack(); } catch (_) {} };
  wv.addEventListener('did-navigate', e => { setUrl(e.url); navState(); });
  wv.addEventListener('did-navigate-in-page', e => { if (e.isMainFrame) { setUrl(e.url); navState(); } });
  wv.addEventListener('did-start-loading', () => el.classList.add('loading'));
  wv.addEventListener('did-stop-loading', () => { el.classList.remove('loading'); navState(); });
  wv.addEventListener('ipc-message', e => {
    if (e.channel === 'link-peek') wv.loadURL(e.args[0]).catch(() => {});
    else if (e.channel === 'key-escape') closePeek();
    else if (e.channel === 'mouse-nav' && e.args[0] === 3 && wv.canGoBack()) wv.goBack();
  });

  backBtn.addEventListener('click', () => { if (wv.canGoBack()) wv.goBack(); });
  el.querySelector('.peek-reload').addEventListener('click', () => wv.reload());
  el.querySelector('.peek-x').addEventListener('click', () => closePeek());
  el.querySelector('.peek-backdrop').addEventListener('click', () => closePeek());
  el.querySelector('.peek-open').addEventListener('click', () => {
    const u = peekState?.url || url, inc = peekState?.incognito;
    closePeek(true);
    createTab(u, inc);
  });

  peekState = { el, wv, url, incognito };
  host.appendChild(el);
  if (typeof selHide === 'function') selHide();
  setTimeout(() => wv.focus(), 60);
}

function closePeek(instant = false) {
  const p = peekState;
  if (!p) return;
  peekState = null;
  const done = () => p.el.remove();
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
  p.el.classList.add('closing');
  setTimeout(done, 200);
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && peekState) { e.preventDefault(); closePeek(); } });
window.electronAPI.on('link-peek', (url, incognito) => openPeek(url, incognito));

$('setting-link-peek')?.addEventListener('change', e => {
  settings.linkPeek = e.target.checked;
  window.electronAPI.settingsSet(settings);
});
(async () => {
  let saved = {};
  try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
  if ($('setting-link-peek')) $('setting-link-peek').checked = saved.linkPeek !== false;
})();
