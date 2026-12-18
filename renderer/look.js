// ===== WAVEWEB — remaining line icons and the "page failed to load" cover =====
// Loaded right after polish.js (before browser.js): it extends the icon set
// at load time and otherwise only defines functions browser.js calls later.
'use strict';

Object.assign(WW_ICONS, {
  eye: '<path d="M2.500 12s3.500-6.500 9.500-6.500S21.500 12 21.500 12s-3.500 6.500-9.500 6.500S2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
  eyeOff: '<path d="M4 4l16 16"/><path d="M9.500 5.900A9.700 9.700 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a15.800 15.800 0 0 1-3 3.800M6.300 7.800A15.600 15.600 0 0 0 2.500 12s3.500 6.500 9.500 6.500c1.300 0 2.500-.300 3.600-.800"/><path d="M10 10a2.800 2.800 0 0 0 4 4"/>',
  alert: '<path d="M12 4L3 19.500h18z"/><path d="M12 10v4.500M12 17.200h.010"/>',
  drop: '<path d="M12 3.500c3.500 4.200 5.500 7 5.500 9.800a5.500 5.500 0 0 1-11 0c0-2.800 2-5.600 5.500-9.800z"/>',
  wind: '<path d="M3 9h10.500a2.500 2.500 0 1 0-2.500-2.500M3 13.500h15a2.500 2.500 0 1 1-2.500 2.500M3 18h7"/>',
  location: '<path d="M12 21s6.500-6 6.500-11a6.500 6.500 0 0 0-13 0c0 5 6.500 11 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
  wifiOff: '<path d="M4 4l16 16"/><path d="M8.500 15.500a5 5 0 0 1 5.300-1.100M5.500 12.300A9 9 0 0 1 9 10.200M12.500 9a9 9 0 0 1 6 3.300M2.500 9a14 14 0 0 1 3.300-2.300M10.300 5.100A14 14 0 0 1 21.500 9"/><path d="M12 19h.010"/>',
  crop: '<path d="M7 3v14h14M3 7h14v14"/>',
});
Object.assign(WW_EMOJI_ICON, {
  '📥': 'down', '📦': 'layers', '👁': 'eye', '🙈': 'eyeOff', '⚠': 'alert', '💧': 'drop', '💨': 'wind',
  '🌍': 'globe', '📍': 'location', '⬚': 'crop', '＋': 'plus',
});

/* ============================================================
   PAGE FAILED TO LOAD
   Shown as a cover over the tab instead of navigating to an
   error document, so the address bar keeps the address that
   failed and "back" still means what it meant.
   ============================================================ */
// Chromium net error codes worth a sentence of their own.
function errorKind(code) {
  if (code === 'https') return 'https';
  if (code === -106) return 'offline';
  if (code === -105 || code === -137 || code === -300) return 'notFound';
  if (code === -102 || code === -104 || code === -101 || code === -100) return 'refused';
  if (code === -118 || code === -7 || code === -324) return 'timeout';
  if (code <= -200 && code > -300) return 'certificate';
  return 'generic';
}

// Called from the tab webview's did-fail-load handler in browser.js.
async function wwTabLoadFailed(tab, e) {
  if (e.isMainFrame === false) return;
  const url = e.validatedURL || tab.url || '';
  // HTTPS-only mode moved this http:// address to https:// and the secure
  // version failed: warn instead of showing a plain error. Offline stays offline.
  if (e.errorCode !== -106 && url.startsWith('https://')) {
    let insecure = null;
    try { insecure = await window.electronAPI.httpsOnlyCheck(url); } catch (_) {}
    if (insecure) { wwHttpsBlocked(tab, insecure); return; }
  }
  tab.loadError = { code: e.errorCode, description: e.errorDescription || '', url };
  if (url && !url.startsWith('chrome-error:')) tab.url = url;
  if (tab.id === activeTabId) setUrlBar(tab.url);
  errorRefresh();
}

// The site has no working https:// version (HTTPS-only mode is on).
function wwHttpsBlocked(tab, insecureUrl) {
  tab.loadError = { code: 'https', description: 'ERR_HTTPS_ONLY', url: insecureUrl };
  tab.url = insecureUrl;
  if (tab.id === activeTabId) setUrlBar(tab.url);
  errorRefresh();
}
window.electronAPI.on('https-only-failed', info => {
  const tab = tabs.find(candidate => {
    try { return candidate.webview && candidate.webview.getWebContentsId() === info.webContentsId; } catch (_) { return false; }
  });
  if (tab) { onStopLoading(tab.id); wwHttpsBlocked(tab, info.url); }
});

// Called when a tab starts loading: whatever failed before is being retried.
function errorClear(id) {
  const tab = tabs.find(candidate => candidate.id === id);
  if (tab && tab.loadError) { tab.loadError = null; errorRefresh(); }
}

function errorRefresh() {
  const tab = tabs.find(candidate => candidate.id === activeTabId);
  const error = tab && tab.webview ? tab.loadError : null;
  let cover = document.getElementById('error-cover');
  if (!error) { cover?.remove(); return; }
  if (!cover) {
    cover = document.createElement('div');
    cover.id = 'error-cover';
    cover.className = 'ww-cover';
    cover.innerHTML = `<div class="ww-cover-card">
      <div class="ww-cover-icon"></div>
      <div class="ww-cover-title"></div>
      <div class="ww-cover-sub"></div>
      <div class="ww-cover-chip"></div>
      <div class="ww-cover-actions"><button class="ww-btn" data-act="back"></button><button class="ww-btn-accent" data-act="retry"></button></div>
      <div class="ww-cover-foot"></div>
    </div>`;
    cover.querySelector('[data-act="retry"]').addEventListener('click', () => {
      const current = tabs.find(candidate => candidate.id === activeTabId);
      if (!current?.webview || !current.loadError) return;
      const target = current.loadError.url || current.url;
      const allowInsecure = current.loadError.code === 'https';
      current.loadError = null;
      errorRefresh();
      // "Open anyway": remember the choice for this site until restart
      (allowInsecure ? window.electronAPI.httpsOnlyAllow(target) : Promise.resolve())
        .catch(() => {})
        .then(() => current.webview.loadURL(target).catch(() => {}));
    });
    cover.querySelector('[data-act="back"]').addEventListener('click', () => {
      const current = tabs.find(candidate => candidate.id === activeTabId);
      if (!current?.webview) return;
      current.loadError = null;
      errorRefresh();
      if (current.webview.canGoBack()) current.webview.goBack();
      else closeTab(current.id);
    });
    document.getElementById('content-area').appendChild(cover);
  }
  const kind = errorKind(error.code);
  cover.dataset.kind = kind;
  cover.querySelector('.ww-cover-icon').innerHTML = wwSvg(kind === 'offline' ? 'wifiOff' : (kind === 'certificate' || kind === 'https') ? 'lock' : kind === 'timeout' ? 'clock' : 'alert');
  cover.querySelector('.ww-cover-title').textContent = t('err.' + kind + 'Title');
  cover.querySelector('.ww-cover-sub').textContent = t('err.' + kind + 'Sub');
  let host = error.url;
  try { host = new URL(error.url).host || error.url; } catch (_) {}
  cover.querySelector('.ww-cover-chip').textContent = host;
  cover.querySelector('[data-act="retry"]').textContent = t(kind === 'https' ? 'err.httpsContinue' : 'err.retry');
  cover.querySelector('[data-act="back"]').textContent = t('err.back');
  cover.querySelector('.ww-cover-foot').textContent = kind === 'https' ? 'HTTPS-only' : (error.description || 'ERR') + ' (' + error.code + ')';
}

/* Suggestion row for the address bar: the site's icon, falling back to a line icon. */
function wwSuggestIcon(item) {
  const fallback = wwIconHtml(item.icon);
  if (!item.url || item.type === 'search' || item.type === 'keyword' || item.type === 'calc') return `<span class="suggest-icon">${fallback}</span>`;
  return `<span class="suggest-icon suggest-fav"><img src="${esc(siteFavicon(item.url))}" alt="" draggable="false" onerror="this.remove()" /></span>`;
}
