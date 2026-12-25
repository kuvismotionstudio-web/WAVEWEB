// ===== WAVEWEB Browser =====
'use strict';

// ===== DOM REFS =====
const $ = id => document.getElementById(id);
const tabsContainer = $('tabs-container');
const webviewContainer = $('webview-container');
const newtabPage = $('newtab-page');
const urlBar = $('url-bar');
const securityIcon = $('security-icon');
const loadingBar = $('loading-bar');
const urlTooltip = $('url-tooltip');
const findBar = $('find-bar');
const findInput = $('find-input');
const findCount = $('find-count');
const zoomIndicator = $('zoom-indicator');

const btnBack = $('btn-back');
const btnForward = $('btn-forward');
const btnReload = $('btn-reload');
const btnHome = $('btn-home');
const btnBookmarkPage = $('btn-bookmark-page');
const btnDownloads = $('btn-downloads');
const btnHistory = $('btn-history');
const btnBookmarksPanel = $('btn-bookmarks-panel');
const btnAISidebar = $('btn-ai-sidebar');
const btnSettings = $('btn-settings');
const dlBadge = $('dl-badge');
const btnClipboard = $('btn-clipboard');
const btnPerf = $('btn-perf');
const btnScripts = $('btn-scripts');

// Panels
const panelDownloads = $('panel-downloads');
const panelPasswords = $('panel-passwords');
const btnPasswords = $('btn-passwords');
const panelHistory = $('panel-history');
const panelBookmarks = $('panel-bookmarks');
const panelSettingsEl = $('panel-settings');
const aiSidebar = $('ai-sidebar');

const PANELS = {
  downloads: panelDownloads,
  passwords: panelPasswords,
  history: panelHistory,
  bookmarks: panelBookmarks,
  settings: panelSettingsEl,
  'ai-sidebar': aiSidebar,
  clipboard: $('panel-clipboard'),
  perf: $('panel-perf'),
  scripts: $('panel-scripts'),
};

// ===== STATE =====
let tabs = [];
let activeTabId = null;
let incognitoPartition = null;
let incognitoDarkHosts = [];
let activePanel = null;
let aiModel = 'local';
let aiPipeline = null;
let aiLoading = false;
let settings = { adBlock: true, saveHistory: true, searchEngine: 'google', homepage: '', zoom: 1, showBookmarksBar: false, safetyScreen: true };
let adsBlockedCount = parseInt(localStorage.getItem('ww_ads_blocked') || '0');
let zoomHideTimeout;
let _webviewPreloadPath = null;
let activeDownloads = {};
let splitContext = null; // { enabled, tabId, active, ratio, panes:{A:{url,webview},B:{url,webview}}, activeUrl:{A,B} }
let downloadHistoryCount = 0;
let closedTabs = JSON.parse(localStorage.getItem('ww_closed_tabs') || '[]');

// ===== I18N =====
let LANG = 'pl';
let DICT = null;

// ===== SEARCH ENGINES =====
const SEARCH_ENGINES = {
  google: 'https://www.google.com/search?q=',
  bing: 'https://www.bing.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  brave: 'https://search.brave.com/search?q=',
  ecosia: 'https://www.ecosia.org/search?q=',
};

// ===== SAFETY SCREEN =====
const SAFETY_CATEGORIES = {
  adult: {
    icon: '🔞',
    domains: [
      'pornhub.com', 'xvideos.com', 'xnxx.com', 'xhamster.com', 'redtube.com',
      'youporn.com', 'brazzers.com', 'bangbros.com', 'realitykings.com', 'mofos.com',
      'naughtyamerica.com', 'digitalplayground.com', 'team-skeet.com', 'blacked.com',
      'briansclub.cm', 'onlyfans.com', 'fansly.com', 'manyvids.com', 'chaturbate.com',
      'stripchat.com', 'bongacams.com', 'livejasmin.com', 'camsoda.com', 'flirt4free.com',
      'spankbang.com', 'eporner.com', 'tube8.com', 'tnaflix.com', 'porntube.com',
      'fuq.com', 'youjizz.com', 'beeg.com', 'daftsex.com', 'sxyprn.com',
      'hentaihaven.xxx', 'nhentai.net', 'hanime.tv', 'hentaidude.com', 'hentai-manga.org',
      'pornoxo.com', 'thumbzilla.com', 'xtube.com', 'tnaflix.com', 'youporn.com',
      'motherless.com', 'efukt.com', 'bestgore.com', 'rule34.xxx', 'e621.net',
    ],
  },
  gambling: {
    icon: '🎰',
    domains: [
      'bet365.com', 'paddypower.com', 'williamhill.com', 'ladbrokes.com', 'coral.co.uk',
      'betfair.com', 'skybet.com', 'bwin.com', 'unibet.com', 'betway.com',
      '888.com', '888casino.com', '888sport.com', 'pokerstars.com', 'partypoker.com',
      'partycasino.com', 'casumo.com', 'leovegas.com', 'mr-green.com', 'royal-panda.com',
      'casino.com', 'slotomania.com', 'chumba-casino.com', 'luckynuggetcasino.com',
      'roobet.com', 'stake.com', 'stake.us', 'bc.game', 'rollbit.com',
      'bitstarz.com', 'mbitcasino.com', 'cloudbet.com', 'fortunejack.com',
      'draftkings.com', 'fanduel.com', 'betmgm.com', 'caesarscasino.com',
      'wynnbet.com', 'barstoolsportsbook.com', 'pointsbet.com',
      'ggpoker.com', 'wsop.com', 'globalpoker.com', 'clubwpt.com',
    ],
  },
  phishing: {
    icon: '🎣',
    domains: [
      'paypa1.com', 'g00gle.com', 'amaz0n.com', 'appld.com', 'micr0soft.com',
      'faceb00k.com', 'tw1tter.com', '1nstagram.com', 'linkedln.com',
      'secure-bankofamerica.com', 'verify-paypal.com', 'apple-id-verify.com',
      'account-chase.com', 'signin-wellsfargo.com', 'secure-citibank.com',
      'login-coinbase.com', 'verify-crypto.com', 'blockchain-wallet.com',
      'free-iphone.com', 'free-giftcards.com', 'congratulations-you-won.com',
      'nigerianprince.com', 'lotterywinner.com', 'claim-reward.com',
    ],
  },
  malware: {
    icon: '🦠',
    domains: [
      'cracksnow.com', 'keygenguru.com', 'warezworld.com', 'piratebaymirror.com',
      'megaupload-link.com', 'rapidshare-hack.com', 'free-torrents.com',
      'crackzip.com', 'serialkeysoftware.com', 'freeactivators.com',
    ],
  },
  drugs: {
    icon: '💊',
    domains: [
      'silkroad.com', 'silkroad6berutulxyl.onion', 'dreammarket.com',
      'wallstreetmarket.com', 'dark0de.com', 'versus-market.com',
    ],
  },
};

const _safetyWhitelisted = new Set();

function checkSafetyScreen(url) {
  if (!settings.safetyScreen) return null;
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    for (const [category, data] of Object.entries(SAFETY_CATEGORIES)) {
      if (_safetyWhitelisted.has(hostname)) continue;
      for (const domain of data.domains) {
        if (hostname === domain || hostname.endsWith('.' + domain)) {
          return { category, ...data, url };
        }
      }
    }
    // An address that imitates a well-known site (g00gle.com, allegro-pl.shop…)
    if (!_safetyWhitelisted.has(hostname) && typeof wwLookalike === 'function') {
      const fake = wwLookalike(hostname);
      if (fake) return { category: 'lookalike', icon: '🎭', url, brand: fake.real };
    }
  } catch (_) {}
  return null;
}

function showSafetyScreen(info) {
  const el = $('safety-screen');
  if (!el) return;
  $('safety-icon').innerHTML = wwSvg('alert');
  $('safety-title').textContent = t(`safety.${info.category}Title`);
  $('safety-reason').textContent = t(`safety.${info.category}Reason`, { brand: info.brand || '' });
  $('safety-url').textContent = info.url;
  el.classList.remove('hidden');
  el._safetyUrl = info.url;
  el._safetyDomain = (() => { try { return new URL(info.url).hostname; } catch(_) { return ''; } })();
}

function hideSafetyScreen() {
  const el = $('safety-screen');
  if (el) el.classList.add('hidden');
}

function initSafetyScreen() {
  const el = $('safety-screen');
  if (!el) return;
  $('safety-go-back').addEventListener('click', () => {
    hideSafetyScreen();
    const tab = tabs.find(t => t.id === activeTabId);
    if (tab?.webview) {
      try { if (tab.webview.canGoBack()) tab.webview.goBack(); else tab.webview.src = 'about:blank'; } catch(_) {}
    }
  });
  $('safety-proceed').addEventListener('click', () => {
    const domain = el._safetyDomain;
    if (domain) _safetyWhitelisted.add(domain);
    hideSafetyScreen();
  });
}
initSafetyScreen();

// ===== FILE TYPE ICONS =====
const FILE_ICONS = {
  pdf: '📄', zip: '🗜️', rar: '🗜️', '7z': '🗜️', tar: '🗜️', gz: '🗜️',
  mp3: '🎵', wav: '🎵', flac: '🎵', ogg: '🎵', m4a: '🎵',
  mp4: '🎬', mkv: '🎬', avi: '🎬', mov: '🎬', webm: '🎬',
  jpg: '🖼️', jpeg: '🖼️', png: '🖼️', gif: '🖼️', webp: '🖼️', svg: '🖼️',
  exe: '⚙️', msi: '⚙️', dmg: '💿', pkg: '📦', deb: '📦', rpm: '📦',
  doc: '📝', docx: '📝', xls: '📊', xlsx: '📊', ppt: '📊', pptx: '📊',
  txt: '📃', json: '📋', xml: '📋', csv: '📊',
  js: '🟨', ts: '🔷', py: '🐍', java: '☕',
};

function getFileIcon(filename) {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return FILE_ICONS[ext] || '📎';
}

function formatBytes(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + ' MB';
  return (bytes / 1073741824).toFixed(2) + ' GB';
}

function formatSpeed(bps) {
  if (!bps) return '';
  if (bps < 1024) return bps + ' B/s';
  if (bps < 1048576) return (bps / 1024).toFixed(0) + ' KB/s';
  return (bps / 1048576).toFixed(1) + ' MB/s';
}

function timeAgo(dateStr) {
  const d = new Date(dateStr);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 604800) return wwAgo(diff * 1000);
  return d.toLocaleDateString(wwLoc());
}

// ===== GENERATE ID =====
const fallbackFavicon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='9' fill='%23444'/%3E%3C/svg%3E";
function uid() {
  return Math.random().toString(36).slice(2, 11);
}

// ===== DARK MODE FOR WEBSITES =====
const DARK_MODE_CSS = `
html { filter: invert(0.88) hue-rotate(180deg) !important; }
img, video, canvas, svg, iframe, embed, object, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) !important; }
`;

function applyDarkMode(wv, host) {
  if (!wv) return;
  const forcedHosts = wv.hasAttribute('partition') ? incognitoDarkHosts : settings.forcedDarkHosts || [];
  const forced = host && forcedHosts.includes(host);
  if (!settings.darkMode && !forced) return;
  try {
    wv.executeJavaScript(`
      (function() {
        let style = document.getElementById('ww-dark-mode');
        if (style) return;
        style = document.createElement('style');
        style.id = 'ww-dark-mode';
        style.textContent = ${JSON.stringify(DARK_MODE_CSS)};
        document.documentElement.appendChild(style);
      })();
    `);
  } catch (_) {}
}

function removeDarkMode(wv) {
  if (!wv) return;
  try {
    wv.executeJavaScript(`
      document.getElementById('ww-dark-mode')?.remove();
    `);
  } catch (_) {}
}

// Per-site forced dark mode toggle (independent of the global setting)
function toggleForcedDark() {
  const tab = tabs.find(t => t.id === activeTabId);
  const host = getHost(tab?.url || '');
  if (!host) { showToast(t('toast.noDarkHost')); return; }
  const hosts = tab.incognito ? incognitoDarkHosts : settings.forcedDarkHosts || [];
  const enabled = !hosts.includes(host);
  const updatedHosts = enabled ? [...hosts, host] : hosts.filter(h => h !== host);
  if (tab.incognito) {
    incognitoDarkHosts = updatedHosts;
  } else {
    settings.forcedDarkHosts = updatedHosts;
    saveSettings();
  }
  if (tab?.webview) {
    if (enabled) applyDarkMode(tab.webview, host);
    else if (!settings.darkMode) removeDarkMode(tab.webview);
  }
  $('btn-dark')?.classList.toggle('active', enabled);
  showToast((enabled ? t('toast.darkOn') : t('toast.darkOff')) + ' ' + host);
}
$('btn-dark')?.addEventListener('click', toggleForcedDark);

// ===== QR SHARE (send to phone) =====
function renderQR(url) {
  const canvas = $('qr-canvas');
  const wrap = $('qr-canvas-wrap');
  try {
    const qr = window.WWQR.encode(url);
    const cell = 9;
    const pad = 4;
    const px = qr.size * cell + pad * 2;
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < qr.size; r++)
      for (let c = 0; c < qr.size; c++)
        if (qr.modules[r][c]) ctx.fillRect(pad + c * cell, pad + r * cell, cell, cell);
    $('qr-popup-url').textContent = url;
    $('qr-popup-url').title = url;
    $('qr-popup').classList.remove('hidden');
  } catch (_) {
    showToast(t('toast.qrFail'));
  }
}
function closeQRPopup() { $('qr-popup').classList.add('hidden'); }
$('btn-qr')?.addEventListener('click', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  const url = tab?.url || urlBar.value || '';
  if (!url || url === 'about:blank' || url.startsWith('chrome://')) {
    showToast(t('toast.qrNoUrl'));
    return;
  }
  renderQR(url);
});
$('qr-close')?.addEventListener('click', closeQRPopup);
$('qr-popup')?.addEventListener('click', (e) => {
  if (e.target === $('qr-popup')) closeQRPopup();
});
$('qr-copy')?.addEventListener('click', () => {
  navigator.clipboard.writeText($('qr-popup-url').textContent || '')
    .then(() => showToast(t('toast.qrCopied')))
    .catch(() => showToast(t('toast.copyFail')));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('qr-popup') && !$('qr-popup').classList.contains('hidden')) {
    closeQRPopup();
  }
});

// ===== SPLIT SCREEN VIEW =====
function splitPaneWebview(tab) {
  const wv = document.createElement('webview');
  setWebviewPartition(wv, tab);
  if (_webviewPreloadPath) wv.setAttribute('preload', _webviewPreloadPath);
  wv.setAttribute('allowpopups', '');
  wv.setAttribute('webpreferences', 'contextIsolation=yes');
  wv.style.position = 'absolute';
  wv.style.width = '100%';
  wv.style.height = '100%';
  wv.style.display = 'flex';
  return wv;
}

function splitBarEl(id, pane, url) {
  const bar = document.createElement('div');
  bar.className = 'split-bar';
  const back = document.createElement('button');
  back.className = 'split-bar-btn';
  back.textContent = '←';
  back.dataset.action = 'back';
  bar.appendChild(back);
  const input = document.createElement('input');
  input.className = 'split-bar-input';
  input.dataset.pane = pane;
  input.value = url && url !== 'about:blank' ? url : '';
  input.placeholder = t('split.placeholder');
  bar.appendChild(input);
  const fwd = document.createElement('button');
  fwd.className = 'split-bar-btn';
  fwd.textContent = '→';
  fwd.dataset.action = 'forward';
  bar.appendChild(fwd);
  const reload = document.createElement('button');
  reload.className = 'split-bar-btn';
  reload.textContent = '↻';
  reload.dataset.action = 'reload';
  bar.appendChild(reload);
  return bar;
}

function enterSplit() {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview) return;
  exitSplit(false);
  const wvB = splitPaneWebview(tab);
  wvB.src = 'about:blank';
  webviewContainer.appendChild(wvB);

  const barA = splitBarEl('barA', 'A', tab.url);
  const barB = splitBarEl('barB', 'B', '');
  webviewContainer.appendChild(barA);
  webviewContainer.appendChild(barB);

  const paneB = document.createElement('div');
  paneB.className = 'split-pane';
  paneB.dataset.pane = 'B';
  paneB.appendChild(wvB);
  webviewContainer.appendChild(paneB);

  splitContext = {
    enabled: true,
    tabId: activeTabId,
    ratio: 0.5,
    panes: {
      A: { url: tab.url || '', webview: tab.webview, bar: barA },
      B: { url: 'about:blank', webview: wvB, bar: barB }
    }
  };
  webviewContainer.classList.add('split');
  const divider = document.createElement('div');
  divider.className = 'split-divider';
  divider.innerHTML = '<span class="split-handle">⠿</span>';
  webviewContainer.appendChild(divider);
  updateSplitDivider(splitContext.ratio);
  setupSplitInteractions();
  $('btn-split')?.classList.add('active');
  // Focus the empty right pane's urlbar so user can type immediately
  barB.querySelector('.split-bar-input')?.focus();
  showToast(t('split.toast'));
}

function exitSplit(clearUrl = true) {
  if (!splitContext) return;
  const tab = tabs.find(t => t.id === splitContext.tabId);
  if (tab?.webview) {
    tab.webview.style.top = '';
    tab.webview.style.bottom = '';
    tab.webview.style.left = '';
    tab.webview.style.width = '';
    tab.webview.style.height = '';
    tab.webview.style.inset = '';
    tab.webview.style.boxShadow = '';
  }
  document.querySelectorAll('.split-divider, .split-pane, .split-bar').forEach(el => el.remove());
  if (splitContext.panes) {
    splitContext.panes.B.webview?.remove();
  }
  webviewContainer.classList.remove('split');
  webviewContainer.style.removeProperty('--split-pos');
  $('btn-split')?.classList.remove('active');
  splitContext = null;
  setUrlBar('');
  if (clearUrl && tab) { setUrlBar(tab?.url || ''); updateNavButtons(tab); }
  if (tab?.loading) { /* noop */ }
}

function toggleSplit() {
  if (splitContext?.enabled && splitContext.tabId === activeTabId) {
    exitSplit();
  } else {
    enterSplit();
  }
}

function splitNavWv(pane) {
  return splitContext?.enabled ? splitContext.panes[pane].webview : null;
}

function setupSplitInteractions() {
  document.querySelectorAll('.split-bar').forEach(bar => {
    const pane = bar.querySelector('.split-bar-input')?.dataset.pane;
    bar.querySelector('.split-bar-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const wv = splitNavWv(pane);
        if (wv) { wv.src = resolveUrl(e.target.value); }
        e.target.blur();
      }
    });
    bar.querySelectorAll('.split-bar-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wv = splitNavWv(pane);
        if (!wv) return;
        if (btn.dataset.action === 'back' && wv.canGoBack()) wv.goBack();
        else if (btn.dataset.action === 'forward' && wv.canGoForward()) wv.goForward();
        else if (btn.dataset.action === 'reload') wv.reload();
      });
    });
  });
  const divEl = webviewContainer.querySelector('.split-divider');
  if (divEl) {
    divEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      splitContext.dragging = true;
    });
  }
}

function updateSplitDivider(ratio) {
  if (!splitContext) return;
  splitContext.ratio = Math.min(0.85, Math.max(0.15, ratio));
  const pct = (splitContext.ratio * 100) + '%';
  const rest = (100 - splitContext.ratio * 100) + '%';
  const a = splitContext.panes.A.webview;
  const paneB = webviewContainer.querySelector('.split-pane[data-pane="B"]');
  a.style.top = '34px';
  a.style.bottom = '0';
  a.style.left = '0';
  a.style.width = pct;
  if (paneB) {
    paneB.style.top = '34px';
    paneB.style.bottom = '0';
    paneB.style.left = pct;
    paneB.style.width = rest;
  }
  const b = splitContext.panes.B.webview;
  b.style.top = '0';
  b.style.left = '0';
  b.style.width = '100%';
  b.style.height = '100%';
  webviewContainer.style.setProperty('--split-pos', pct);
  const barA = splitContext.panes.A.bar;
  const barB = splitContext.panes.B.bar;
  if (barA) { barA.style.width = pct; }
  if (barB) { barB.style.left = pct; barB.style.width = rest; }
}

$('btn-split')?.addEventListener('click', toggleSplit);

// Divider drag
document.addEventListener('mousemove', (e) => {
  if (!splitContext?.dragging) return;
  const rect = webviewContainer.getBoundingClientRect();
  const ratio = (e.clientX - rect.left) / rect.width;
  updateSplitDivider(ratio);
});
document.addEventListener('mouseup', () => {
  if (splitContext) splitContext.dragging = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && splitContext?.enabled) {
    exitSplit();
  }
});

// ===== CALCULATOR =====
function calcMath(expr) {
  // Only safe chars
  if (!/^[\d+\-*/.()%^ ,e]+$/.test(expr.trim())) return null;
  // Must contain at least one operator
  if (!/[+\-*/%^]/.test(expr)) return null;
  try {
    const sanitized = expr.replace(/\^/g, '**').replace(/,/g, '.');
    const result = Function('"use strict"; return (' + sanitized + ')')();
    if (typeof result === 'number' && isFinite(result)) {
      return Number.isInteger(result) ? result : parseFloat(result.toFixed(4));
    }
  } catch (_) {}
  return null;
}

// ===== SETTINGS INIT =====
function t(key, args) {
  if (!DICT) return key;
  let node = DICT;
  for (const part of key.split('.')) {
    node = node && typeof node === 'object' ? node[part] : undefined;
  }
  if (typeof node !== 'string') return key;
  if (args) {
    for (const [k, v] of Object.entries(args)) {
      node = node.split(`{${k}}`).join(String(v));
    }
  }
  return node;
}

function dictGet(ns, key) { return t(`${ns}.${key}`); }
// t() under another name, for the places where "t" is a tab or a toast.
// "fallback" is used while the locale is not loaded yet.
function wwT(key, args, fallback) { const v = t(key, args); return v === key && fallback != null ? fallback : v; }
// Dates and numbers follow the language of the interface, not of Windows.
const wwLoc = () => (LANG === 'en' ? 'en-US' : 'pl-PL');
// "5 min temu" / "5m ago", from a number of milliseconds
function wwAgo(ms) {
  if (ms < 60000) return wwT('ui.justNow');
  if (ms < 3600000) return wwT('ui.minAgo', { n: Math.floor(ms / 60000) });
  if (ms < 86400000) return wwT('ui.hourAgo', { n: Math.floor(ms / 3600000) });
  return wwT('ui.dayAgo', { n: Math.floor(ms / 86400000) });
}

// Pluralized lookup: node value is an array of forms [one, few, many] (PL) or [one, other] (EN)
function tp(key, n, args) {
  if (!DICT) return key;
  let node = DICT;
  for (const part of key.split('.')) {
    node = node && typeof node === 'object' ? node[part] : undefined;
  }
  if (!Array.isArray(node) || node.length === 0) return t(key, args);
  let idx = 0;
  if (LANG === 'en') {
    idx = n === 1 ? 0 : 1;
  } else {
    const mod10 = Math.abs(n) % 10;
    const mod100 = Math.abs(n) % 100;
    if (n === 1) idx = 0;
    else if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) idx = 1;
    else idx = 2;
  }
  let out = node.length > idx ? node[idx] : node[0];
  if (args) {
    for (const [k, v] of Object.entries(args)) out = out.replace(`{${k}}`, String(v));
  }
  return out;
}

function applyI18nToStatic() {
  if (!DICT) return;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    let val = t(key);
    if (val === key) return;
    let args = null;
    if (el.dataset.i18nArgs) { try { args = JSON.parse(el.dataset.i18nArgs); } catch (_) {} }
    if (args) { for (const [k, v] of Object.entries(args)) val = val.replace(`{${k}}`, String(v)); }
    const mode = el.dataset.i18nMode || 'text';
    if (mode === 'placeholder') el.setAttribute('placeholder', val);
    else if (mode === 'title') el.setAttribute('title', val);
    else if (mode === 'html') el.innerHTML = val;
    else el.textContent = val;
  });
  // an element can have its tooltip, hint or spoken name translated as well
  for (const [data, name] of [['data-i18n-title', 'title'], ['data-i18n-placeholder', 'placeholder'], ['data-i18n-aria', 'aria-label']]) {
    document.querySelectorAll('[' + data + ']').forEach(el => {
      const key = el.getAttribute(data);
      const val = t(key);
      if (val !== key) el.setAttribute(name, val);
    });
  }
}

async function loadLocale() {
  const lang = settings.lang || 'pl';
  LANG = (lang === 'en') ? 'en' : 'pl';
  try {
    DICT = await window.electronAPI.localeGet(LANG);
  } catch (_) { DICT = null; }
  document.documentElement.lang = LANG;
  applyI18nToStatic();
  try { window.dispatchEvent(new CustomEvent('i18n-applied', { detail: { lang: LANG } })); } catch (_) {}
}

async function initSettings() {
  const s = await window.electronAPI.settingsGet();
  settings = { ...settings, ...s };

  $('setting-search-engine').value = settings.searchEngine || 'google';
  $('setting-homepage').value = settings.homepage || '';
  $('setting-lang').value = settings.lang || 'pl';
  $('setting-adblock').checked = settings.adBlock !== false;
  $('setting-history').checked = settings.saveHistory !== false;
  // integrations (renderer/youtube.js, renderer/presence.js)
  $('setting-sb-enabled').checked = settings.sbEnabled !== false;
  $('setting-sb-selfpromo').checked = settings.sbSelfpromo === true;
  $('setting-sb-interaction').checked = settings.sbInteraction === true;
  $('setting-sb-intro').checked = settings.sbIntro === true;
  $('setting-sb-outro').checked = settings.sbOutro === true;
  $('setting-yt-dislikes').checked = settings.ytDislikes === true;
  $('setting-discord-presence').checked = settings.discordPresence === true;
  $('setting-discord-id').value = settings.discordClientId || '';
  $('setting-listen-count').checked = settings.listenCount !== false;
  $('setting-show-bookmarks-bar').checked = settings.showBookmarksBar === true;
  $('setting-clear-on-exit').checked = settings.clearOnExit === true;
  $('setting-zoom').value = settings.zoom || 1;
  $('setting-dark-mode').checked = settings.darkMode === true;
  $('setting-safety-screen').checked = settings.safetyScreen !== false;
  $('setting-https-only').checked = settings.httpsOnly !== false;
  $('setting-fp-protect').checked = settings.fpProtect !== false;
  $('setting-webrtc-protect').checked = settings.webrtcProtect !== false;
  $('setting-secure-dns').value = ['cloudflare', 'google', 'quad9', 'off'].includes(settings.secureDns) ? settings.secureDns : 'cloudflare';

  // Appearance
  const theme = THEMES.includes(settings.theme) ? settings.theme : 'default';
  $('setting-theme').value = theme;
  applyTheme(theme);
  $('setting-compact').checked = settings.compact === true;
  $('setting-skip-intro').checked = settings.skipIntro === true;
  // The intro is decided before settings load, so it reads this copy.
  localStorage.setItem('ww_skip_intro', settings.skipIntro === true ? '1' : '0');
  applyDensity(settings.compact === true);
  try { setWallpaperBlob(await wallpaperStore('readonly', store => store.get('wallpaper')) || null); } catch (_) {}
  applyNewtabBackground();

  // Download path
  updateDownloadPathLabel(settings.downloadPath);

  // System info
  try {
    const info = await window.electronAPI.getSystemInfo();
    _webviewPreloadPath = (info && info.webviewPreload) || null;
    const infoEl = $('system-info-content');
    const rows = [
      ['Wersja', (info && info.version) || 'nieznane', 'sysVersion'],
      ['Electron', (info && info.electronVersion) || 'nieznane'],
      ['Chromium', (info && info.chromiumVersion) || 'nieznane'],
      ['Node', (info && info.nodeVersion) || 'nieznane'],
      ['Platforma', (info && info.platform) || 'nieznane', 'sysPlatform'],
      ['RAM', (info && info.memory) || 'nieznane'],
      ['Katalog pobierania', (info && info.downloadsPath) || 'nieznane', 'sysDownloads'],
    ];
    if (infoEl) {
      // the names are translated when the locale arrives (it loads after this)
      infoEl.innerHTML = rows.map(([k, v, key]) =>
        `<div class="system-info-row"><span${key ? ` data-i18n="ui.${key}"` : ''}>${wwT('ui.' + key, null, k)}</span><span>${v}</span></div>`
      ).join('');
    }
  } catch (_) {}
}

function saveSettings() {
  settings.searchEngine = $('setting-search-engine').value;
  settings.homepage = $('setting-homepage').value;
  settings.lang = $('setting-lang').value;
  settings.adBlock = $('setting-adblock').checked;
  settings.saveHistory = $('setting-history').checked;
  settings.sbEnabled = $('setting-sb-enabled').checked;
  settings.sbSelfpromo = $('setting-sb-selfpromo').checked;
  settings.sbInteraction = $('setting-sb-interaction').checked;
  settings.sbIntro = $('setting-sb-intro').checked;
  settings.sbOutro = $('setting-sb-outro').checked;
  settings.ytDislikes = $('setting-yt-dislikes').checked;
  settings.discordPresence = $('setting-discord-presence').checked;
  settings.discordClientId = $('setting-discord-id').value.replace(/\D/g, '').slice(0, 20);
  settings.listenCount = $('setting-listen-count').checked;
  settings.clearOnExit = $('setting-clear-on-exit').checked;
  settings.showBookmarksBar = $('setting-show-bookmarks-bar').checked;
  settings.zoom = parseFloat($('setting-zoom').value);
  settings.aiModel = $('setting-ai-model').value;
  settings.darkMode = $('setting-dark-mode').checked;
  settings.safetyScreen = $('setting-safety-screen').checked;
  settings.httpsOnly = $('setting-https-only').checked;
  settings.fpProtect = $('setting-fp-protect').checked;
  settings.webrtcProtect = $('setting-webrtc-protect').checked;
  settings.secureDns = $('setting-secure-dns').value;
  settings.theme = $('setting-theme').value;
  settings.compact = $('setting-compact').checked;
  settings.skipIntro = $('setting-skip-intro').checked;
  localStorage.setItem('ww_skip_intro', settings.skipIntro ? '1' : '0');
  settings.bgEffect = $('setting-bg-effect').value;
  settings.bgDim = parseInt($('setting-bg-dim').value, 10);
  settings.bgBlur = parseInt($('setting-bg-blur').value, 10);
  window.electronAPI.settingsSet(settings);
  if (window.wwYouTubeRefresh) window.wwYouTubeRefresh();
  if (window.wwPresenceRefresh) window.wwPresenceRefresh();
  loadBookmarksBar();
  // Apply/remove dark mode from all webviews (respecting per-site forced dark)
  tabs.forEach(t => {
    const host = getHost(t.url);
    const forced = host && (settings.forcedDarkHosts || []).includes(host);
    if (settings.darkMode || forced) applyDarkMode(t.webview, host);
    else removeDarkMode(t.webview);
  });
}

// Auto-save settings on change
document.querySelectorAll('#settings-content select, #settings-content input[type=checkbox]')
  .forEach(el => el.addEventListener('change', saveSettings));

$('setting-homepage').addEventListener('blur', saveSettings);
$('setting-discord-id').addEventListener('blur', saveSettings);

// Settings → About: the licence, the third-party notices and the privacy policy open in a tab
document.querySelectorAll('[data-about-doc]').forEach(btn => btn.addEventListener('click', () => {
  const doc = btn.dataset.aboutDoc === 'PRIVACY' ? (LANG === 'en' ? 'PRIVACY.en.md' : 'PRIVACY.md') : btn.dataset.aboutDoc;
  closeAllPanels();
  createTab('https://github.com/kuvismotionstudio-web/WAVEWEB/blob/master/' + doc);
}));

// Live language reload (foundation: static labels + injected strings refresh)
$('setting-lang')?.addEventListener('change', async (e) => {
  settings.lang = e.target.value;
  await loadLocale();
  showToast(t('common.ok'));
});

function updateDownloadPathLabel(path) {
  const label = $('download-path-label');
  if (!label) return;
  if (path) {
    const parts = path.replace(/\\/g, '/').split('/');
    const short = parts.length > 2 ? '.../' + parts.slice(-2).join('/') : path;
    label.textContent = short;
    label.title = path;
    delete label.dataset.i18n;
  } else {
    // This can run before the locale has loaded; data-i18n lets the
    // static pass fill the text in once it has.
    label.dataset.i18n = 'settingsLbl.downloadsSub';
    label.textContent = DICT ? t('settingsLbl.downloadsSub') : '';
    label.title = '';
  }
}

$('btn-change-download-path').addEventListener('click', async () => {
  const chosen = await window.electronAPI.selectDownloadPath();
  if (chosen) {
    settings.downloadPath = chosen;
    updateDownloadPathLabel(chosen);
    saveSettings();
  }
});

// Settings search & category filter
$('settings-search')?.addEventListener('input', function () {
  const q = this.value.toLowerCase().trim();
  const activeCat = document.querySelector('.set-cat.active')?.dataset.cat || 'general';
  document.querySelectorAll('.settings-section').forEach(section => {
    const catMatch = activeCat === 'all' || section.dataset.category === activeCat;
    if (!q) {
      section.classList.toggle('hidden-by-search', false);
      section.classList.toggle('hidden-by-cat', !catMatch);
      return;
    }
    const text = section.textContent.toLowerCase();
    const matches = text.includes(q);
    section.classList.toggle('hidden-by-search', !matches);
    section.classList.toggle('hidden-by-cat', !catMatch && !matches);
  });
});

// Category tabs
document.querySelectorAll('.set-cat').forEach(btn => {
  btn.addEventListener('click', function () {
    document.querySelectorAll('.set-cat').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    const cat = this.dataset.cat;
    document.querySelectorAll('.settings-section').forEach(section => {
      const match = cat === 'all' || section.dataset.category === cat;
      section.classList.toggle('hidden-by-cat', !match);
      section.classList.toggle('hidden-by-search', false);
    });
    // Clear search
    if ($('settings-search')) $('settings-search').value = '';
  });
});

// Accent color: sets the base variables every accent shade in style.css derives from.
const ACCENT_SECONDARY = {
  '6c63ff': 'b46cff',
  '0078d4': '4dc9f6',
  '00d4a0': '4dc9f6',
  'ff1a35': 'ff4444',
  'ff8844': 'ffd060',
  'ffd060': 'ff8844',
  'ff2bd1': '2bd9ff',
};
function hexToRgbTriplet(hex) {
  const n = parseInt(hex, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}
function applyAccent(color) {
  if (!/^[0-9a-f]{6}$/i.test(color || '')) return;
  color = color.toLowerCase();
  // Without a known pairing, use a lighter shade of the accent itself.
  const secondary = ACCENT_SECONDARY[color] ||
    color.match(/../g).map(c => Math.round(parseInt(c, 16) * 0.7 + 255 * 0.3).toString(16).padStart(2, '0')).join('');
  const root = document.documentElement.style;
  root.setProperty('--accent', '#' + color);
  root.setProperty('--accent-rgb', hexToRgbTriplet(color));
  root.setProperty('--accent2', '#' + secondary);
  root.setProperty('--accent2-rgb', hexToRgbTriplet(secondary));
}

// Applies an accent and reflects it in the swatches; a color matching no
// preset swatch belongs to the custom picker.
function selectAccent(color, save = true) {
  if (!/^[0-9a-f]{6}$/i.test(color || '')) return;
  color = color.toLowerCase();
  applyAccent(color);
  if (save) localStorage.setItem('ww_accent_color', color);
  document.querySelectorAll('.accent-opt').forEach(b => b.classList.toggle('active', b.dataset.color === color));
  const isPreset = !!document.querySelector(`#accent-picker .accent-opt[data-color="${color}"]`);
  $('accent-custom')?.classList.toggle('active', !isPreset);
  if (!isPreset && $('accent-custom-input')) $('accent-custom-input').value = '#' + color;
}

// Accent color picker
document.querySelectorAll('.accent-opt').forEach(btn => {
  btn.addEventListener('click', function () { selectAccent(this.dataset.color); });
});

// Custom accent color (native color input inside the rainbow swatch)
$('accent-custom-input')?.addEventListener('input', function () {
  selectAccent(this.value.replace('#', ''));
});

// Load saved accent color
const savedAccent = localStorage.getItem('ww_accent_color');
if (savedAccent) selectAccent(savedAccent, false);
// the active workspace may have an accent of its own (daily.js keeps this mirror)
if (/^[0-9a-f]{6}$/i.test(localStorage.getItem('ww_ws_accent') || '')) applyAccent(localStorage.getItem('ww_ws_accent'));

// ===== APPEARANCE: theme, density, new-tab background =====
// Themes are palettes in style.css selected by <html data-theme>; these two
// also bring their own accent when picked.
const THEME_ACCENT = { default: 'ff1a35', ocean: '0078d4', sunset: 'ff7a3d', forest: '2fbf71', lavender: '9b7bff', fjord: '7fb2d9', mocha: 'd9a36a', neon: 'ff2bd1', paper: 'c2552d' };
const THEMES = ['default', 'ocean', 'sunset', 'forest', 'lavender', 'graphite', 'amoled', 'fjord', 'mocha', 'neon', 'light', 'paper', 'custom', 'system'];
const systemLightQuery = matchMedia('(prefers-color-scheme: light)');

function applyTheme(theme) {
  if (!THEMES.includes(theme)) theme = 'default';
  // Mirrored to localStorage so the next start paints the right theme
  // before the settings file has loaded.
  localStorage.setItem('ww_theme', theme);
  // appearance.js paints it: the chosen theme, the one for this time of day,
  // or the user's own colours
  wwLook.paintTheme();
}
systemLightQuery.addEventListener('change', () => wwLook.paintTheme());

function applyDensity(compact) {
  if (compact) document.documentElement.dataset.density = 'compact';
  else delete document.documentElement.dataset.density;
  localStorage.setItem('ww_compact', compact ? '1' : '0');
}

applyTheme(localStorage.getItem('ww_theme') || 'default');
applyDensity(localStorage.getItem('ww_compact') === '1');

// The wallpaper image lives in IndexedDB (too large for the settings file).
function wallpaperStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('waveweb-ui', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode);
      const req = run(tx.objectStore('kv'));
      tx.oncomplete = () => { open.result.close(); resolve(req && req.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
let _wallpaperUrl = null;
function setWallpaperBlob(blob) {
  if (_wallpaperUrl) URL.revokeObjectURL(_wallpaperUrl);
  _wallpaperUrl = blob ? URL.createObjectURL(blob) : null;
  if (_wallpaperUrl) document.documentElement.style.setProperty('--nt-wallpaper', `url("${_wallpaperUrl}")`);
  else document.documentElement.style.removeProperty('--nt-wallpaper');
}

function applyNewtabBackground() {
  let effect = settings.bgEffect || 'gradient';
  if (effect === 'none') effect = 'solid'; // legacy value
  if (!['gradient', 'solid', 'image', 'preset'].includes(effect)) effect = 'gradient';
  const dim = Number.isFinite(settings.bgDim) ? settings.bgDim : 35;
  const blur = Number.isFinite(settings.bgBlur) ? settings.bgBlur : 0;
  const root = document.documentElement;
  root.style.setProperty('--nt-dim', String(dim / 100));
  root.style.setProperty('--nt-blur', blur + 'px');
  // A background from the gallery is drawn by the layer that shows a custom image
  const preset = effect === 'preset' ? wwLook.preset() : null;
  if (preset) { root.dataset.ntpreset = preset.id; root.style.setProperty('--nt-preset', preset.css); }
  else { delete root.dataset.ntpreset; root.style.removeProperty('--nt-preset'); }
  // "Custom image" without an image yet keeps the animated gradient
  root.dataset.ntbg = preset ? 'image' : (effect === 'image' && !_wallpaperUrl) ? 'gradient' : effect;
  if ($('setting-bg-effect')) $('setting-bg-effect').value = effect;
  if ($('setting-bg-dim')) $('setting-bg-dim').value = dim;
  if ($('setting-bg-blur')) $('setting-bg-blur').value = blur;
  if ($('wallpaper-settings')) $('wallpaper-settings').hidden = effect !== 'image' && effect !== 'preset';
  if ($('wallpaper-file-row')) $('wallpaper-file-row').hidden = effect !== 'image';
  if ($('bg-gallery')) $('bg-gallery').hidden = effect !== 'preset';
  const status = $('wallpaper-status');
  if (status) {
    status.dataset.i18n = _wallpaperUrl ? 'settingsLbl.wallpaperSet' : 'settingsLbl.wallpaperNone';
    status.textContent = t(status.dataset.i18n);
  }
  if ($('btn-wallpaper-remove')) $('btn-wallpaper-remove').hidden = !_wallpaperUrl;
}

$('btn-wallpaper-choose')?.addEventListener('click', () => $('wallpaper-file').click());
$('wallpaper-file')?.addEventListener('change', async function () {
  const file = this.files && this.files[0];
  this.value = '';
  if (!file) return;
  try {
    await createImageBitmap(file).then(b => b.close()); // reject non-images
    await wallpaperStore('readwrite', store => store.put(file, 'wallpaper'));
    setWallpaperBlob(file);
  } catch (_) {
    showToast(t('settingsLbl.wallpaperError'));
  }
  applyNewtabBackground();
});
$('btn-wallpaper-remove')?.addEventListener('click', async () => {
  try { await wallpaperStore('readwrite', store => store.delete('wallpaper')); } catch (_) {}
  setWallpaperBlob(null);
  applyNewtabBackground();
});
['setting-bg-dim', 'setting-bg-blur'].forEach(id => {
  $(id)?.addEventListener('input', () => {
    settings.bgDim = parseInt($('setting-bg-dim').value, 10);
    settings.bgBlur = parseInt($('setting-bg-blur').value, 10);
    applyNewtabBackground();
  });
  $(id)?.addEventListener('change', () => saveSettings());
});
$('setting-theme')?.addEventListener('change', (e) => {
  applyTheme(e.target.value);
  if (THEME_ACCENT[e.target.value]) selectAccent(THEME_ACCENT[e.target.value]);
});
$('setting-compact')?.addEventListener('change', (e) => applyDensity(e.target.checked));
$('setting-bg-effect')?.addEventListener('change', (e) => {
  settings.bgEffect = e.target.value;
  applyNewtabBackground();
});

// ===== CLOCK =====
let _quoteTimer = null;
const GREET_ICONS = {
  Morning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 17a5.500 5.500 0 0 1 11 0"/><path d="M3 17h18M5 20.500h14M12 4v3.500M4.600 9.200l2.300 2.300M19.400 9.200l-2.300 2.300"/><path d="M9.500 6.500L12 4l2.500 2.500"/></svg>',
  Afternoon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.300"/><path d="M12 2.800v2.400M12 18.800v2.400M2.800 12h2.400M18.800 12h2.400M5.500 5.500l1.700 1.700M16.800 16.800l1.700 1.700M18.500 5.500l-1.700 1.700M7.200 16.800l-1.700 1.700"/></svg>',
  Evening: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d="M6.500 17a5.500 5.500 0 0 1 11 0"/><path d="M3 17h18M5 20.500h14M12 3.500V7M4.600 9.200l2.300 2.300M19.400 9.200l-2.300 2.300"/><path d="M9.500 4.500L12 7l2.500-2.500"/></svg>',
  Night: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d="M19.500 14.800A7.800 7.800 0 0 1 9.200 4.500a7.800 7.800 0 1 0 10.300 10.300z"/><path d="M16.500 4.200l.600 1.700 1.700.600-1.700.600-.600 1.700-.600-1.700-1.700-.600 1.700-.600z"/></svg>',
};

function updateClock() {
  const now = new Date();
  const h = now.getHours().toString().padStart(2, '0');
  const m = now.getMinutes().toString().padStart(2, '0');
  const s = now.getSeconds().toString().padStart(2, '0');
  const date = now.toLocaleDateString(LANG === 'pl' ? 'pl-PL' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const clockEl = $('newtab-clock');
  if (clockEl) {
    clockEl.innerHTML = `<span class="clock-time"><span class="clock-hh">${h}</span><span class="clock-colon">:</span><span class="clock-mm">${m}</span><span class="clock-sec">${s}</span></span><span class="clock-date">${esc(date)}</span>`;
  }
  const greetEl = $('newtab-greet');
  if (greetEl) {
    const hour = now.getHours();
    const part = hour >= 5 && hour < 12 ? 'Morning' : hour >= 12 && hour < 18 ? 'Afternoon' : hour >= 18 && hour < 23 ? 'Evening' : 'Night';
    // Rebuilt only when the time of day (or the language) changes: this runs
    // every second and would otherwise restart the entrance animation.
    // On a holiday the wish takes the place of the greeting (occasions.js)
    const occ = wwOccasions.greet(now);
    // the countdown to an own occasion: "In 3 days: ...", also on a holiday
    const soon = wwOccasions.soon(now);
    // Under a wish: the running countdown, the day's other occasions and the
    // countdown to an own one; with none of them, the day's own line
    const more = occ ? [occ.live, occ.also, soon].filter(Boolean).join(' · ') : '';
    const sub = occ ? (more || occ.sub || t('startpage.greet' + part)) : (soon || t('startpage.greetSub' + part));
    const stamp = part + ':' + LANG + ':' + (DICT ? 1 : 0) + ':' + (occ ? occ.id + '|' + occ.text + '|' + occ.also : '') + ':' + soon;
    if (greetEl.dataset.stamp !== stamp) {
      greetEl.dataset.stamp = stamp;
      greetEl.dataset.part = part.toLowerCase();
      if (occ) {
        // the colours of the day; occasions.css turns them into the greeting's own
        greetEl.dataset.occ = occ.id;
        greetEl.style.setProperty('--og1', occ.g1);
        greetEl.style.setProperty('--og2', occ.g2);
      } else {
        delete greetEl.dataset.occ;
        greetEl.style.removeProperty('--og1');
        greetEl.style.removeProperty('--og2');
      }
      const letters = [...(occ ? occ.text : t('startpage.greet' + part))].map((ch, i) =>
        ch === ' ' ? ' ' : `<span style="--i:${i}">${esc(ch)}</span>`).join('');
      greetEl.innerHTML = `<span class="greet-icon"><span class="greet-bob">${occ ? occ.icon : GREET_ICONS[part]}</span></span><span class="greet-body"><span class="greet-text">${letters}</span><span class="greet-sub">${esc(sub)}</span></span>`;
    } else if (occ && occ.live) {
      // the countdown: only the words change, nothing is rebuilt
      const subEl = greetEl.querySelector('.greet-sub');
      if (subEl && subEl.textContent !== sub) subEl.textContent = sub;
    }
  }
  wwLook.clock(now);
}
updateClock();
setInterval(updateClock, 1000);

// ===== STATS =====
function updateStats() {
  const blockedEl = $('stat-blocked-count');
  const tabsEl = $('stat-tabs-count');
  if (blockedEl) blockedEl.textContent = adsBlockedCount;
  if (tabsEl) tabsEl.textContent = tabs.length;
  // Update newtab widgets
  const wBlocked = $('widget-blocked-count');
  const wTabs = $('widget-tab-count');
  if (wBlocked) wBlocked.textContent = adsBlockedCount;
  if (wTabs) wTabs.textContent = tabs.length;
}

// ===== TOP SITES =====
const DEFAULT_SITES = [
  { url: 'https://google.com', title: 'Google', icon: 'G', cl: 'ql-g' },
  { url: 'https://youtube.com', title: 'YouTube', icon: '▶', cl: 'ql-yt' },
  { url: 'https://github.com', title: 'GitHub', icon: '<svg width=20 height=20 viewBox="0 0 24 24" fill=currentColor><path d="M12 2C6.48 2 2 6.48 2 12c0 4.42 2.87 8.17 6.84 9.5.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.1-1.47-1.1-1.47-.9-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02A9.56 9.56 0 0 1 12 6.8c.85 0 1.71.11 2.51.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10.01 10.01 0 0 0 22 12c0-5.52-4.48-10-10-10z"/></svg>', cl: 'ql-gh' },
  { url: 'https://chatgpt.com', title: 'ChatGPT', icon: 'AI', cl: 'ql-ai' },
  { url: 'https://x.com', title: 'X', icon: '𝕏', cl: 'ql-x' },
  { url: 'https://reddit.com', title: 'Reddit', icon: 'R', cl: 'ql-rd' },
  { url: 'https://wikipedia.org', title: 'Wikipedia', icon: 'W', cl: 'ql-wp' },
  { url: 'https://netflix.com', title: 'Netflix', icon: 'N', cl: 'ql-nf' },
];

function getPinnedSites() {
  const raw = localStorage.getItem('ww_pinned_sites');
  if (raw) {
    try { return JSON.parse(raw); } catch(_) {}
  }
  return [...DEFAULT_SITES];
}

function savePinnedSites(sites) {
  localStorage.setItem('ww_pinned_sites', JSON.stringify(sites));
}

function addPinnedSite(url, title) {
  const sites = getPinnedSites();
  const initial = (title || url)[0].toUpperCase();
  sites.push({ url, title: title || url, icon: initial, cl: '' });
  savePinnedSites(sites);
  renderTopSites();
}

function removePinnedSite(index) {
  const sites = getPinnedSites();
  sites.splice(index, 1);
  savePinnedSites(sites);
  renderTopSites();
}

function trackTopSite(url, title, favicon) {
  try {
    const host = new URL(url).hostname;
    let sites = JSON.parse(localStorage.getItem('ww_topsites') || '{}');
    if (!sites[host]) sites[host] = { url, title: title || url, favicon: favicon || '', count: 0 };
    sites[host].count = (sites[host].count || 0) + 1;
    sites[host].title = title || sites[host].title;
    sites[host].favicon = favicon || sites[host].favicon;
    const entries = Object.entries(sites).sort((a, b) => b[1].count - a[1].count).slice(0, 100);
    localStorage.setItem('ww_topsites', JSON.stringify(Object.fromEntries(entries)));
  } catch(e) {}
}

// Popular sites offered as one-click suggestions in the "Add shortcut" window
const ADD_SITE_SUGGESTIONS = [
  { name: 'YouTube', url: 'https://www.youtube.com/' },
  { name: 'GitHub', url: 'https://github.com/' },
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Netflix', url: 'https://www.netflix.com/' },
  { name: 'Reddit', url: 'https://www.reddit.com/' },
  { name: 'Wikipedia', url: 'https://pl.wikipedia.org/' },
  { name: 'Gmail', url: 'https://mail.google.com/' },
  { name: 'Spotify', url: 'https://open.spotify.com/' },
  { name: 'Allegro', url: 'https://allegro.pl/' },
  { name: 'Instagram', url: 'https://www.instagram.com/' },
  { name: 'Facebook', url: 'https://www.facebook.com/' },
  { name: 'Twitch', url: 'https://www.twitch.tv/' },
  { name: 'X', url: 'https://x.com/' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com/' },
  { name: 'Discord', url: 'https://discord.com/app' },
  { name: 'Claude', url: 'https://claude.ai/' },
];

// "github.com" -> "Github", "pl.wikipedia.org" -> "Wikipedia"
function siteNameFromHost(host) {
  const known = ADD_SITE_SUGGESTIONS.find(s => getHost(s.url) === host);
  if (known) return known.name;
  const parts = host.replace(/^www\./, '').split('.');
  const label = parts.length > 2 && parts[0].length <= 3 ? parts[1] : parts[0];
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : host;
}

function showAddSiteModal() {
  let existing = $('add-site-modal-wrap');
  if (existing) existing.remove();

  const pinnedHosts = new Set(getPinnedSites().map(site => getHost(site.url)));
  const suggestions = ADD_SITE_SUGGESTIONS.filter(s => !pinnedHosts.has(getHost(s.url))).slice(0, 8);
  const ic = {
    link: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
    text: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5 7V5h14v2M12 5v14M9 19h6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    plusSm: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  const overlay = document.createElement('div');
  overlay.id = 'add-site-modal-wrap';
  overlay.className = 'as-overlay';
  overlay.innerHTML = `
    <div class="as-card as-site" role="dialog" aria-modal="true" aria-labelledby="as-site-title">
      <div class="as-card-glow"></div>
      <button class="as-close" id="add-site-close" title="${esc(t('addSite.cancel'))}">${ic.close}</button>
      <div class="as-preview" aria-hidden="true">
        <div class="as-prev-tile">
          <span class="as-prev-icon" id="as-prev-icon">${ic.plus}</span>
          <span class="as-prev-name" id="as-prev-name">${esc(t('addSite.previewName'))}</span>
        </div>
      </div>
      <h3 class="as-title" id="as-site-title">${esc(t('addSite.title'))}</h3>
      <p class="as-sub">${esc(t('addSite.subtitle'))}</p>
      <div class="as-field">
        <label class="as-label" for="add-site-url">${esc(t('addSite.urlLabel'))}</label>
        <div class="as-input-wrap">
          <span class="as-lead" id="as-lead-url">${ic.link}</span>
          <input id="add-site-url" type="text" placeholder="example.com" autocomplete="off" spellcheck="false" />
        </div>
      </div>
      <div class="as-field">
        <label class="as-label" for="add-site-title">${esc(t('addSite.nameLabel'))}</label>
        <div class="as-input-wrap">
          <span class="as-lead">${ic.text}</span>
          <input id="add-site-title" type="text" placeholder="${esc(t('addSite.namePlaceholder'))}" autocomplete="off" spellcheck="false" />
        </div>
      </div>
      ${suggestions.length ? `
      <div class="as-suggest-label">${esc(t('addSite.suggestions'))}</div>
      <div class="as-suggest">
        ${suggestions.map((s, i) => `<button class="as-chip" data-url="${esc(s.url)}" data-name="${esc(s.name)}" style="--i:${i}"><img src="${esc(siteFavicon(s.url))}" alt="" draggable="false" onerror="this.remove()" />${esc(s.name)}</button>`).join('')}
      </div>` : ''}
      <div class="as-actions">
        <button id="add-site-cancel" class="as-btn as-btn-ghost">${esc(t('addSite.cancel'))}</button>
        <button id="add-site-confirm" class="as-btn as-btn-primary">${ic.plusSm}<span>${esc(t('addSite.confirm'))}</span></button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const urlInput = overlay.querySelector('#add-site-url');
  const titleInput = overlay.querySelector('#add-site-title');
  const lead = overlay.querySelector('#as-lead-url');
  const prevIcon = overlay.querySelector('#as-prev-icon');
  const prevName = overlay.querySelector('#as-prev-name');
  const tileEl = overlay.querySelector('.as-prev-tile');

  const hostOf = raw => {
    try { const h = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw).hostname; return h.includes('.') && !h.endsWith('.') ? h : ''; }
    catch (_) { return ''; }
  };

  // The tile at the top shows the shortcut as it will look on the start page
  let lastHost = null;
  function updatePreview() {
    const host = hostOf(urlInput.value.trim());
    const suggested = host ? siteNameFromHost(host) : '';
    titleInput.placeholder = suggested || t('addSite.namePlaceholder');
    prevName.textContent = titleInput.value.trim() || suggested || t('addSite.previewName');
    tileEl.classList.toggle('ready', !!host);
    if (host === lastHost) return;
    lastHost = host;
    if (!host) {
      prevIcon.innerHTML = ic.plus;
      lead.innerHTML = ic.link;
      return;
    }
    const src = siteFavicon('https://' + host);
    const big = new Image();
    big.alt = '';
    big.onerror = () => { prevIcon.textContent = suggested.charAt(0).toUpperCase(); };
    big.src = src;
    prevIcon.replaceChildren(big);
    const small = big.cloneNode();
    small.onerror = () => { lead.innerHTML = ic.link; };
    lead.replaceChildren(small);
    tileEl.classList.remove('pop'); void tileEl.offsetWidth; tileEl.classList.add('pop');
  }
  let favTimer = null;
  urlInput.addEventListener('input', () => {
    clearTimeout(favTimer);
    favTimer = setTimeout(updatePreview, 220);
  });
  titleInput.addEventListener('input', updatePreview);

  overlay.querySelectorAll('.as-chip').forEach(chip => chip.addEventListener('click', () => {
    urlInput.value = chip.dataset.url;
    titleInput.value = chip.dataset.name;
    overlay.querySelectorAll('.as-chip.on').forEach(other => other.classList.remove('on'));
    chip.classList.add('on');
    updatePreview();
    overlay.querySelector('#add-site-confirm').focus();
  }));

  function close() {
    overlay.classList.add('closing');
    setTimeout(() => overlay.remove(), 180);
  }
  overlay.querySelector('#add-site-cancel').addEventListener('click', close);
  overlay.querySelector('#add-site-close').addEventListener('click', close);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  overlay.querySelector('#add-site-confirm').addEventListener('click', () => {
    let url = urlInput.value.trim();
    const host = hostOf(url);
    if (!host) {
      const wrap = urlInput.parentElement;
      wrap.classList.remove('as-error');
      void wrap.offsetWidth;
      wrap.classList.add('as-error');
      urlInput.focus();
      return;
    }
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    addPinnedSite(url, titleInput.value.trim() || siteNameFromHost(host));
    close();
  });
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); titleInput.focus(); }
  });
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); overlay.querySelector('#add-site-confirm').click(); }
  });
  urlInput.focus();
}

function renderTopSites() {
  const container = $('newtab-top-sites');
  if (!container) return;
  try {
    const sites = getPinnedSites();
    container.innerHTML = sites.map((s, i) => {
      // The site's own icon; the first letter stays as the fallback
      const letter = (s.title || getHost(s.url) || '?').trim()[0].toUpperCase();
      const icon = `<div class="ql-icon ql-fav"><img src="${esc(s.favicon || siteFavicon(s.url))}" alt="" draggable="false" data-fb="${esc(letter)}" onerror="this.parentNode.classList.remove('ql-fav');this.parentNode.textContent=this.dataset.fb" /></div>`;
      return `<div class="top-site" data-url="${esc(s.url)}" data-index="${i}">
        ${icon}
        <span class="top-site-title">${esc(s.title)}</span>
        <button class="top-site-remove" data-index="${i}" title="${esc(t('startpage.removeShortcut'))}">✕</button>
      </div>`;
    }).join('') + `<div class="top-site top-site-add" id="top-site-add-btn" title="${esc(t('addSite.title'))}">
      <div class="ql-icon">+</div>
      <span class="top-site-title">${esc(t('startpage.addShortcut'))}</span>
    </div>`;

    container.querySelectorAll('.top-site:not(.top-site-add)').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.classList.contains('top-site-remove')) return;
        navigate(el.dataset.url);
      });
      el.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); createTab(el.dataset.url); } });
    });

    container.querySelectorAll('.top-site-remove').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        removePinnedSite(parseInt(btn.dataset.index));
      });
    });

    const addBtn = $('top-site-add-btn');
    if (addBtn) addBtn.addEventListener('click', showAddSiteModal);
  } catch(e) {}
}

// ===== NEWTAB QUOTE =====
const MOTIVATIONAL_QUOTES = [
  "Nikt nie przyjdzie zrobić tego za ciebie. Wstawaj.",
  "Motywacja przychodzi po pierwszym kroku, nie przed nim.",
  "Za rok podziękujesz sobie za to, co zrobisz dziś.",
  "Zmęczenie mija. Duma zostaje.",
  "Nie musisz mieć ochoty. Musisz zacząć.",
  "Wymówki nic nie ważą, a i tak cię przygniatają.",
  "Dyscyplina robi to, czego motywacji się nie chce.",
  "Mały krok dziś bije wielki plan na kiedyś.",
  "Twoja konkurencja właśnie pracuje. A ty?",
  "Strach to znak, że idziesz w dobrą stronę.",
  "Gotowość to mit. Zacznij, zanim poczujesz pewność.",
  "Twoje „kiedyś” właśnie się skończyło.",
  "Odpuść perfekcję. Dowieź.",
  "Nie czekaj na idealny moment. Zrób go.",
  "Każde powtórzenie się liczy. Nawet to brzydkie.",
  "Trudno teraz, łatwiej potem. Łatwo teraz, trudniej potem.",
  "Przestań planować. Zrób pierwszą rzecz z listy.",
  "Porażka to nie wyrok. To dane.",
  "Ktoś z mniejszym talentem właśnie robi to, o czym ty tylko myślisz.",
  "Pięć minut. Tylko tyle. Reszta przyjdzie sama.",
  "Komfort jest miły. Ale nic w nim nie rośnie.",
  "Nie negocjuj ze sobą. Działaj.",
  "Twoje przyszłe ja patrzy. Daj mu powód do dumy.",
  "Wolno to wciąż szybciej niż wcale.",
  "Nie konkuruj z innymi. Bądź lepszą wersją siebie z wczoraj.",
  "Zrób dziś coś, za co jutro przybijesz sobie piątkę.",
  "Głowa mówi „nie dam rady”. Ciało jeszcze nie skończyło.",
  "Ambicja bez działania to tylko marzenie z lepszym PR-em.",
  "Nikt nie liczy twoich upadków. Liczy się, że wstajesz.",
  "Ciężka praca nie gwarantuje sukcesu. Brak pracy gwarantuje porażkę.",
  "Odłóż telefon. Weź się za swoje.",
  "Każdy mistrz zaczynał od zera.",
  "Nie pytaj, czy dasz radę. Zapytaj, kiedy zaczynasz.",
  "Wątpliwości giną w ruchu.",
  "Dziś nie musi być idealnie. Musi być zrobione.",
  "Twoja granica jest dalej, niż myślisz. Sprawdź.",
  "Znajdziesz sposób albo wymówkę. Wybierz.",
  "Mimo zmęczenia. Mimo stresu. Ale zrób to.",
  "Sukces to nudne rzeczy robione codziennie.",
  "Najtrudniejsze jest pierwsze kliknięcie. Kliknij.",
  "Zamknij kartę z memami. Otwórz tę z celem.",
  "Każda godzina zainwestowana dziś kiedyś zapracuje na ciebie.",
  "Lepiej spróbować i przegrać, niż całe życie się zastanawiać.",
  "Wiek, czas, pieniądze. Wymówki mają wiele imion.",
  "Najgorsze zadanie zrób jako pierwsze. Reszta dnia pójdzie z górki.",
  "Twoim celom jest obojętne, jak się dziś czujesz.",
  "Postęp jest, nawet gdy go nie widać. Nie przestawaj.",
  "Pracuj tak, żeby nie dało się cię zignorować.",
  "Ludzie zobaczą efekt. Ty znasz cenę. Warto.",
  "Do sukcesu nie ma windy. Są schody. Wchodź.",
  "Odwaga to nie brak strachu. To ruch mimo niego.",
  "Jeszcze jeden krok. Zawsze jeszcze jeden.",
  "Za tydzień ten problem będzie wspomnieniem. Rozwiąż go dziś.",
  "Brak energii? Ruch ją produkuje. Wstań i zacznij.",
  "Talent otwiera drzwi. Upór przez nie przechodzi.",
  "Dziś siejesz. Jutro zbierasz.",
  "Marzenie bez terminu to tylko życzenie. Ustal datę.",
  "To, kim chcesz być, zaczyna się od tego, co zrobisz w ciągu najbliższej godziny.",
  "Przestań przewijać. Zacznij tworzyć.",
  "Nie masz czasu? Masz priorytety.",
];

const QUOTE_INTERVAL_MS = 15000;
let _quoteIdx = -1;

function renderNewtabQuote() {
  const el = $('newtab-quote');
  const textEl = $('newtab-quote-text');
  if (!el || !textEl) return;
  const quotes = (DICT?.quotes && DICT.quotes.length) ? DICT.quotes : MOTIVATIONAL_QUOTES;
  // Never show the same quote twice in a row
  let idx = Math.floor(Math.random() * quotes.length);
  if (quotes.length > 1 && idx === _quoteIdx) idx = (idx + 1) % quotes.length;
  _quoteIdx = idx;
  textEl.textContent = quotes[idx];
  el.style.setProperty('--quote-interval', QUOTE_INTERVAL_MS + 'ms');
  el.classList.remove('quote-fade');
  void el.offsetWidth;
  el.classList.add('quote-fade');
  if (_quoteTimer) clearTimeout(_quoteTimer);
  _quoteTimer = null;
  // The progress bar's animation drives the rotation, so hovering the card
  // (which pauses the bar) also pauses the quote. With reduced motion the bar
  // is static, so fall back to a plain timer.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    _quoteTimer = setTimeout(renderNewtabQuote, QUOTE_INTERVAL_MS);
  }
}

(() => {
  const el = $('newtab-quote');
  if (!el) return;
  el.querySelector('.nt-quote-progress')?.addEventListener('animationend', (e) => {
    if (e.animationName === 'quoteProgress') renderNewtabQuote();
  });
  el.addEventListener('click', renderNewtabQuote);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); renderNewtabQuote(); }
  });
})();

// ===== NEW TAB WAVE CANVAS =====
function initNewtabWaves() {
  const canvas = $('newtab-waves');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  let frame = 0;
  let previousTime;
  let phase = 0;
  let width = 0;
  let height = 0;
  let accent;

  function drawLayer(offsetY, amplitude, speed, color, opacity, offset) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.globalAlpha = opacity;
    ctx.lineWidth = 1.2;
    ctx.moveTo(0, offsetY + Math.sin(phase * speed + offset) * amplitude);
    for (let x = 4; x <= width; x += 4) {
      const y = offsetY + Math.sin(x / width * Math.PI * 4 + phase * speed + offset) * amplitude;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function draw(time) {
    if (previousTime !== undefined) phase += (time - previousTime) * 0.0003;
    previousTime = time;
    ctx.clearRect(0, 0, width, height);
    const base = height * 0.78;
    drawLayer(base, 18, 1, accent, 0.10, 0);
    drawLayer(base + 24, 30, 1.35, accent, 0.07, 1.8);
    drawLayer(base + 52, 44, 1.7, '#00d4a0', 0.05, 3.1);
    // At rest (see motion.js) the waves stay as one still picture
    if (!motion.matches && !document.body.classList.contains('nt-rest')) frame = requestAnimationFrame(draw);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    previousTime = undefined;
    if (visible && !document.hidden && width && height) draw(performance.now());
  }

  function updateAccent() {
    accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff1a35';
    refresh();
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    refresh();
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(updateAccent).observe(document.documentElement, { attributeFilter: ['style'] });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('ww-nt-rest', refresh);
  motion.addEventListener('change', refresh);
  updateAccent();
}

// ===== PANELS =====
function closeAllPanels(clearActive = true) {
  Object.values(PANELS).forEach(panel => {
    panel.classList.remove('open');
    panel.inert = true;
  });
  if (clearActive) {
    activePanel = null;
    [btnDownloads, btnHistory, btnBookmarksPanel, btnSettings, btnAISidebar, $('btn-notes'), btnPasswords, btnClipboard, btnPerf, btnScripts]
      .forEach(b => b?.classList.remove('active'));
  }
}

function openPanel(name) {
  const panel = PANELS[name];
  if (!panel) return;
  if (activePanel === name) {
    closeAllPanels();
    return;
  }

  closeAllPanels(false);
  activePanel = name;
  panel.classList.add('open');
  panel.inert = false;

  // Highlight active btn
  const btns = {
    downloads: btnDownloads, passwords: btnPasswords,
    history: btnHistory,
    bookmarks: btnBookmarksPanel, settings: btnSettings,
    'ai-sidebar': btnAISidebar,
    'notes': $('btn-notes'),
    clipboard: btnClipboard,
    perf: btnPerf,
    scripts: btnScripts,
  };
  Object.values(btns).forEach(b => b?.classList.remove('active'));
  if (btns[name]) btns[name].classList.add('active');

  // Load panel data
  if (name === 'history') loadHistoryPanel();
  if (name === 'bookmarks') loadBookmarksPanel();
  if (name === 'downloads') { renderActiveSection(); _refreshDlSummary(); loadDownloadsHistory(); }
  if (name === 'passwords') loadPasswordsPanel();
  // these were drawn only by their toolbar buttons, so the command palette opened them empty
  if (name === 'notes') renderNotesList();
  if (name === 'sessions') renderSessionsList();
  if (name === 'scripts') renderScriptsPanel();
  if (name === 'lyrics' && typeof window.wwLyricsOpened === 'function') window.wwLyricsOpened();
  if (name === 'extensions') renderExtensionsList();
  if (name === 'privacy' && typeof renderPrivacyPanel === 'function') renderPrivacyPanel();
  if (name === 'ai-sidebar') {
    if (aiPipeline) $('ai-api-setup').classList.add('hidden');
    else $('ai-api-setup').classList.remove('hidden');
  }
}

// Panel close buttons
document.querySelectorAll('.panel-close-btn').forEach(btn => {
  btn.addEventListener('click', () => closeAllPanels());
});

// Panel buttons
btnDownloads.addEventListener('click', () => openPanel('downloads'));
btnHistory.addEventListener('click', () => openPanel('history'));
btnBookmarksPanel.addEventListener('click', () => openPanel('bookmarks'));
btnSettings.addEventListener('click', () => openPanel('settings'));
btnAISidebar.addEventListener('click', () => openPanel('ai-sidebar'));
$('btn-notes')?.addEventListener('click', () => { openPanel('notes'); renderNotesList(); });
btnPasswords.addEventListener('click', () => { openPanel('passwords'); loadPasswordsPanel(); });
btnClipboard.addEventListener('click', () => { openPanel('clipboard'); renderClipboardPanel(); });
btnPerf.addEventListener('click', () => { openPanel('perf'); renderPerfPanel(); });
$('perf-refresh')?.addEventListener('click', () => renderPerfPanel());
btnScripts.addEventListener('click', () => { openPanel('scripts'); renderScriptsPanel(); });

// ===== TAB MANAGEMENT =====
function createTab(url = null, incognito = false) {
  if (incognito && !tabs.some(tab => tab.incognito)) window.electronAPI.setIncognitoState(true);
  const id = uid();
  const tab = {
    id,
    incognito,
    url: url || '',
    title: wwT('ui.newTab', null, 'Nowa karta'),
    favicon: null,
    webview: null,
    loading: false,
    zoom: settings.zoom || 1,
    canGoBack: false,
    canGoForward: false,
    pinned: false,
    group: '',
    // Workspace; null until extras.js has loaded and assigns one
    ws: typeof wsNewTabId === 'function' ? wsNewTabId() : null,
  };

  tabs.push(tab);

  const tabEl = document.createElement('div');
  tabEl.className = 'tab';
  tabEl.classList.toggle('incognito', incognito);
  tabEl.dataset.tabId = id;
  tabEl.draggable = true;
  tabEl.innerHTML = `
    <img class="tab-favicon" src="${defaultFavicon()}" />
    <span class="tab-title">${esc(wwT('ui.newTab', null, 'Nowa karta'))}</span>
    <button class="tab-close" title="${esc('Zamknij' + (window.wwKeys ? (window.wwKeys.label('Ctrl+W') ? ' (' + window.wwKeys.label('Ctrl+W') + ')' : '') : ' (Ctrl+W)'))}">✕</button>
  `;

  tabEl.addEventListener('click', e => {
    if (!e.target.classList.contains('tab-close')) switchTab(id);
  });

  // Tab preview on hover
  let previewTimeout = null;
  tabEl.addEventListener('mouseenter', e => {
    if (e.target.classList.contains('tab-close')) return;
    previewTimeout = setTimeout(() => showTabPreview(id, tabEl), 450);
  });
  tabEl.addEventListener('mouseleave', () => {
    clearTimeout(previewTimeout);
    hideTabPreview();
  });

  tabEl.addEventListener('auxclick', e => {
    if (e.button === 1) { e.preventDefault(); closeTab(id); }
  });

  tabEl.querySelector('.tab-close').addEventListener('click', e => {
    e.stopPropagation();
    closeTab(id);
  });

  // Context menu on tab
  tabEl.addEventListener('contextmenu', e => {
    e.preventDefault();
    showTabContextMenu(id, e.clientX, e.clientY);
  });

  // Drag events for tab reordering
  tabEl.addEventListener('dragstart', e => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    tabEl.classList.add('dragging');
    _dragSourceId = id;
  });

  tabEl.addEventListener('dragend', () => {
    tabEl.classList.remove('dragging');
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('drop-left', 'drop-right'));
    _dragSourceId = null;
  });

  tabsContainer.appendChild(tabEl);

  // scroll the new tab into view
  requestAnimationFrame(() => {
    const scroll = document.getElementById('tabs-scroll');
    if (scroll) scroll.scrollLeft = scroll.scrollWidth;
  });

  if (url) {
    attachWebview(tab, url);
  }

  switchTab(id);
  updateStats();
  updateTabGroups();
  return id;
}

function defaultFavicon() {
  return `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238a8fa3' stroke-width='1.8' stroke-linecap='round'><circle cx='12' cy='12' r='9'/><path d='M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18'/></svg>`;
}

function setWebviewPartition(wv, tab) {
  if (!tab.incognito) return;
  if (!incognitoPartition) {
    incognitoPartition = 'incognito-' + crypto.randomUUID();
    window.electronAPI.setIncognitoState(true, incognitoPartition);
  }
  wv.setAttribute('partition', incognitoPartition);
}

function attachWebview(tab, url) {
  const wv = document.createElement('webview');
  setWebviewPartition(wv, tab);
  if (_webviewPreloadPath) wv.setAttribute('preload', _webviewPreloadPath);
  wv.setAttribute('src', url);
  wv.setAttribute('allowpopups', '');
  wv.setAttribute('webpreferences', 'contextIsolation=yes');
  wv.style.position = 'absolute';
  wv.style.inset = '0';
  wv.style.width = '100%';
  wv.style.height = '100%';
  wv.style.display = 'none';

  tab.webview = wv;
  tab.url = url;

  // Password manager — listener added once per webview
  wv.addEventListener('console-message', (e) => {
    if (!tab.incognito && e.message.startsWith('__WW_LOGIN__')) {
      try {
        const data = JSON.parse(e.message.slice(12));
        if (tab.url) showSavePasswordPrompt(wv, tab.url, data.username, data.password);
      } catch (_) {}
    }
  });

  // Mouse back/forward buttons & zoom (via ipc-message from webview-preload)
  wv.addEventListener('ipc-message', e => {
    if (typeof selOnMessage === 'function') selOnMessage(tab, wv, e);
    if (typeof formOnMessage === 'function') formOnMessage(tab, wv, e);
    if (e.channel === 'link-peek' && typeof openPeek === 'function') openPeek(e.args[0], tab.incognito);
    if (e.channel === 'us-notify') {
      // a user script's GM_notification; at most one every two seconds per tab
      const now = Date.now();
      if (now - (tab._scriptNoteAt || 0) > 2000) {
        tab._scriptNoteAt = now;
        const head = String(e.args[0] || '').slice(0, 80), text = String(e.args[1] || '').slice(0, 300);
        showToast(text ? `${head}: ${text}` : head);
      }
    }
    if (e.channel === 'mouse-nav') {
      const btn = e.args[0];
      if (btn === 3 && tab.webview?.canGoBack()) tab.webview.goBack();
      if (btn === 4 && tab.webview?.canGoForward()) tab.webview.goForward();
    }
    if (e.channel === 'zoom') {
      const delta = e.args[0];
      if (tab.id === activeTabId) setZoom(delta);
    }
  });

  wv.addEventListener('did-start-loading', () => onStartLoading(tab.id));
  wv.addEventListener('did-stop-loading', () => {
    onStopLoading(tab.id);
    // a page that never announced a title
    if (!tab.pageFresh) { try { const got = wv.getTitle(); if (got) pageTitleArrived(tab, got); } catch (_) {} }
    applyDarkMode(wv, getHost(tab.url));
  });
  if (typeof memoryHook === 'function') memoryHook(tab, wv);
  wv.addEventListener('did-fail-load', (e) => {
    if (e.errorCode === -3) return; // Aborted, ignore
    onStopLoading(tab.id);
    wwTabLoadFailed(tab, e);
  });
  wv.addEventListener('page-title-updated', e => {
    setTabTitle(tab.id, e.title);
    pageTitleArrived(tab, e.title);
  });
  wv.addEventListener('page-favicon-updated', e => {
    if (e.favicons?.[0]) { setTabFavicon(tab.id, e.favicons[0]); pageIconArrived(tab, e.favicons[0]); }
  });
  wv.addEventListener('did-navigate', e => {
    // a new document: the tab still carries the title and icon of the previous one
    tab.pageFresh = false;
    onNavigated(tab.id, e.url);
    if (e.url && !e.url.startsWith('about:')) {
      if (!tab.incognito) {
        watchLoginForm(wv, e.url);
        autofillPasswords(wv, e.url);
      }
      applyDarkMode(wv);
    }
    const safetyBlock = checkSafetyScreen(e.url);
    if (safetyBlock) {
      showSafetyScreen(safetyBlock);
    } else {
      hideSafetyScreen();
    }
  });
  wv.addEventListener('did-navigate-in-page', e => {
    onNavigated(tab.id, e.url, false);
    if (!tab.incognito && e.url && !e.url.startsWith('about:')) autofillPasswords(wv, e.url);
    const safetyBlock = checkSafetyScreen(e.url);
    if (safetyBlock) {
      showSafetyScreen(safetyBlock);
    } else {
      hideSafetyScreen();
    }
  });

  // URL tooltip on hover
  wv.addEventListener('update-target-url', e => {
    if (e.url) {
      urlTooltip.textContent = e.url;
      urlTooltip.classList.add('visible');
    } else {
      urlTooltip.classList.remove('visible');
    }
  });

  // Context menu
  wv.addEventListener('context-menu', e => {
    const p = e.params || {};
    window.electronAPI.showContextMenu({
      webviewId: wv.getWebContentsId(),
      x: p.x, y: p.y,
      pageURL: tab?.url || '',
      linkURL: p.linkURL || '',
      linkText: p.linkText || '',
      selectionText: p.selectionText || '',
      mediaType: p.mediaType || '',
      srcURL: p.srcURL || '',
      canGoBack: tab?.webview?.canGoBack() ? true : false,
      canGoForward: tab?.webview?.canGoForward() ? true : false,
      hasVideo: !!p.hasVideoContents,
      misspelledWord: p.misspelledWord || '',
      dictionarySuggestions: p.dictionarySuggestions || [],
      isEditable: !!p.isEditable,
      editFlags: p.editFlags || {},
    });
  });

  webviewContainer.appendChild(wv);
  if (typeof wwTabWebviewAttached === 'function') wwTabWebviewAttached(tab, wv);
}

// The new tab page is one element shared by all tabs, so the text typed in its
// search field is kept per tab: a new tab starts empty, and an unfinished
// query comes back when you return to the tab it was typed in.
function newtabDraftShow(tab) { $('newtab-input').value = (tab && tab.ntDraft) || ''; }

function switchTab(id) {
  if (typeof closePeek === 'function') closePeek(true);
  if (splitContext?.enabled && splitContext.tabId !== id) exitSplit();
  // Tab sleeping measures idle time from the moment a tab was last on screen
  const prevTab = tabs.find(t => t.id === activeTabId);
  if (prevTab) prevTab.lastActive = Date.now();
  if (prevTab && prevTab.id !== id) prevTab.ntDraft = (prevTab.webview || prevTab.url) ? '' : $('newtab-input').value;
  if (prevTab && prevTab.id !== id && typeof canvasRememberTab === 'function') canvasRememberTab(prevTab);
  activeTabId = id;

  document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
  const tabEl = document.querySelector(`[data-tab-id="${id}"]`);
  if (tabEl) tabEl.classList.add('active');

  // Only tab webviews: Wave Dock apps keep their own visibility
  document.querySelectorAll('#webview-container webview').forEach(wv => { wv.style.display = 'none'; wv.classList.remove('active'); });

  const tab = tabs.find(t => t.id === id);
  if (!tab) return;
  tab.lastActive = Date.now();
  if (typeof wsOnSwitchTab === 'function') wsOnSwitchTab(tab);
  if (typeof selHide === 'function') selHide();
  if (typeof focusRefresh === 'function') setTimeout(focusRefresh, 0);
  setTimeout(errorRefresh, 0);
  // A sleeping tab gets its page back the moment it is shown again
  if (tab.sleeping && !tab.webview && tab.url) attachWebview(tab, tab.url);
  updateStatusBar();
  newtabPage.classList.toggle('incognito', tab.incognito);
  document.body.classList.toggle('incog-view', !!tab.incognito);
  hideSuggestions();

  if (typeof ambientRefresh === 'function') ambientRefresh();
  if (typeof memoryTabShown === 'function') memoryTabShown(tab);
  if (tab.webview) {
    tab.webview.style.display = 'flex';
    tab.webview.classList.add('active');
    newtabPage.classList.remove('active');
    setUrlBar(tab.url);
    updateNavButtons(tab);
    checkBookmarkState(tab.url);
    if ($('btn-dark')) {
      const h = getHost(tab.url);
      const hosts = tab.incognito ? incognitoDarkHosts : settings.forcedDarkHosts || [];
      $('btn-dark').classList.toggle('active', Boolean(h && hosts.includes(h)));
    }
  } else {
    newtabPage.classList.add('active');
    hideSafetyScreen();
    urlBar.value = '';
    setSecurityIcon('');
    btnBack.disabled = true;
    btnForward.disabled = true;
    btnBookmarkPage.classList.remove('bookmarked');
    if (!prevTab || prevTab.id !== id) newtabDraftShow(tab);
    newtabPage.querySelector('#newtab-input')?.focus();
    renderTopSites();
    renderNewtabQuote();
    renderSearchHistory();
  }
}

function afterAnimation(element, name, complete) {
  const animation = element.getAnimations().find(candidate => candidate.animationName === name);
  if (animation) animation.finished.then(complete, complete);
  else complete();
}

function closeTab(id) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx === -1) return;

  const tab = tabs[idx];
  if (tab.pinned) return; // Don't close pinned tabs via button
  if (splitContext?.enabled && splitContext.tabId === id) exitSplit(false);

  // Save to recently closed (if not incognito and has URL)
  if (tab.url && !tab.incognito && !tab.movedOut) {
    closedTabs.unshift({ url: tab.url, title: tab.title || wwT('ui.newTab', null, 'Nowa karta'), at: Date.now(), icon: typeof tab.favicon === 'string' && tab.favicon.length < 2000 ? tab.favicon : '' });
    if (closedTabs.length > 30) closedTabs.length = 30;
    localStorage.setItem('ww_closed_tabs', JSON.stringify(closedTabs));
  }

  const tabEl = document.querySelector(`[data-tab-id="${id}"]`);
  if (tabEl) {
    tabEl.inert = true;
    tabEl.classList.add('closing');
    afterAnimation(tabEl, 'tabClose', () => tabEl.remove());
  }
  if (tab.webview) tab.webview.remove();
  if (typeof wwTabClosed === 'function') wwTabClosed(tab);
  tabs.splice(idx, 1);
  if (tab.incognito && !tabs.some(other => other.incognito)) {
    window.electronAPI.setIncognitoState(false);
    incognitoPartition = null;
    incognitoDarkHosts = [];
  }

  if (tabs.length === 0) { createTab(); return; }

  if (activeTabId === id) {
    // Stay inside the closed tab's workspace
    const pool = typeof wsTabsLike === 'function' ? wsTabsLike(tab) : tabs;
    if (!pool.length) { createTab(); return; }
    const next = tabs.slice(idx).find(candidate => pool.includes(candidate)) || pool[pool.length - 1];
    switchTab(next.id);
  }
  updateStats();
  updateTabGroups();
}

function reopenClosedTab() {
  const entry = closedTabs.shift();
  if (entry) {
    localStorage.setItem('ww_closed_tabs', JSON.stringify(closedTabs));
    createTab(entry.url);
  } else {
    showToast(t('toast.noClosedTabs'), 1500);
  }
}

function setTabTitle(id, title) {
  const tab = tabs.find(t => t.id === id);
  if (tab) tab.title = title || t('common.untitled');
  const el = document.querySelector(`[data-tab-id="${id}"] .tab-title`);
  // streamer mode covers e-mail addresses in what is shown; tab.title keeps the real one
  if (el) el.textContent = window.wwStreamMask ? window.wwStreamMask(title || t('common.untitled')) : (title || t('common.untitled'));
}

function setTabFavicon(id, url) {
  const tab = tabs.find(t => t.id === id);
  if (tab) tab.favicon = url;
  const el = document.querySelector(`[data-tab-id="${id}"] .tab-favicon`);
  if (el) {
    el.src = url;
    el.onerror = () => { el.src = defaultFavicon(); };
  }
  if (tab) wwLook.favicon(tab);
}

// ===== NAVIGATION =====
function navigate(url, tabId = null) {
  const resolved = resolveUrl(url);
  if (!resolved) return;

  const id = tabId || activeTabId;
  const tab = tabs.find(t => t.id === id);
  if (!tab) return;

  if (tab.webview) {
    tab.webview.src = resolved;
  } else {
    attachWebview(tab, resolved);
    // leaving the new tab page: the query has been used
    tab.ntDraft = '';
    if (id === activeTabId) $('newtab-input').value = '';
    newtabPage.classList.remove('active');
    tab.webview.style.display = 'flex';
    tab.webview.classList.add('active');
  }
  tab.url = resolved;
  if (id === activeTabId) setUrlBar(resolved);
}

function resolveUrl(input) {
  input = (input || '').trim();
  if (!input) return '';
  if (/^https?:\/\//i.test(input)) return input;
  // "yt cats": a keyword followed by a query picks the search engine
  const viaKey = typeof wwDaily !== 'undefined' ? wwDaily.keyMatch(input) : null;
  if (viaKey) return viaKey.url;
  if (/^localhost(:\d+)?/i.test(input) || /^\d{1,3}\.\d{1,3}\.\d{1,3}/.test(input)) return 'http://' + input;
  // any number of labels (pl.wikipedia.org, www.youtube.com), optional port, then a path, query, hash or the end
  if (/^[\w-]+(\.[\w-]+)*\.[a-z][\w-]+(:\d+)?([\/?#]|$)/i.test(input) && !input.includes(' ')) return 'https://' + input;
  const engine = SEARCH_ENGINES[settings.searchEngine] || SEARCH_ENGINES.google;
  return engine + encodeURIComponent(input);
}

function setUrlBar(url) {
  urlBar.value = url;
  setSecurityIcon(url);
  if (typeof wwDaily !== 'undefined') wwDaily.shareRefresh(url);
}

const PHISHING_KEYWORDS = ['login', 'signin', 'verify', 'account', 'secure', 'update', 'confirm', 'password', 'banking', 'paypal'];
const PHISHING_TLDS = ['.tk', '.ml', '.ga', '.cf', '.gq', '.buzz', '.xyz', '.top', '.club', '.online', '.site', '.click', '.link', '.download', '.racing'];

function detectPhishing(url) {
  try {
    const { hostname, pathname } = new URL(url);
    const host = hostname.toLowerCase().replace(/^www\./, '');

    // Check for IP address instead of domain
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(host)) return true;

    // Check for suspicious TLDs
    if (PHISHING_TLDS.some(tld => host.endsWith(tld))) return true;

    // Check for excessive subdomains (e.g. paypal.login.evil.com)
    const parts = host.split('.');
    if (parts.length > 3) return true;

    // Check for homograph attacks (cyrillic in domain)
    if (/[а-яА-ЯёЁ]/.test(host)) return true;
    if (typeof wwLookalike === 'function' && wwLookalike(host)) return true;

    // Check for brand name + phishing keywords in path
    const pathLower = pathname.toLowerCase();
    const knownBrands = ['paypal', 'apple', 'google', 'microsoft', 'amazon', 'netflix', 'facebook', 'instagram', 'bank', 'wellsfargo', 'chase', 'citibank', 'coinbase'];
    if (knownBrands.some(b => host.includes(b)) && PHISHING_KEYWORDS.some(k => pathLower.includes(k))) return true;

    return false;
  } catch (_) { return false; }
}

function setSecurityIcon(url) {
  const wrap = $('url-bar-wrapper');
  if (!url) { securityIcon.innerHTML = ''; wrap?.classList.remove('phishing'); return; }

  if (detectPhishing(url)) {
    securityIcon.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 3L2 21h20L12 3z" stroke="#ff4444" stroke-width="2" stroke-linejoin="round"/><line x1="12" y1="10" x2="12" y2="14" stroke="#ff4444" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="0.8" fill="#ff4444"/></svg>`;
    securityIcon.title = wwT('ui.secPhishing');
    wrap?.classList.add('phishing');
  } else if (url.startsWith('https://')) {
    securityIcon.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2" stroke="#00d4a0" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="#00d4a0" stroke-width="2" stroke-linecap="round"/></svg>`;
    securityIcon.title = wwT('ui.secHttps');
    wrap?.classList.remove('phishing');
  } else {
    securityIcon.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2" stroke="#ff8844" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 8 0" stroke="#ff8844" stroke-width="2" stroke-linecap="round"/></svg>`;
    securityIcon.title = wwT('ui.secHttp');
    wrap?.classList.remove('phishing');
  }
}

function updateNavButtons(tab) {
  if (!tab?.webview) {
    btnBack.disabled = true;
    btnForward.disabled = true;
    return;
  }
  try {
    btnBack.disabled = !tab.webview.canGoBack();
    btnForward.disabled = !tab.webview.canGoForward();
  } catch (_) {
    btnBack.disabled = true;
    btnForward.disabled = true;
  }
}

// A navigation is recorded (history, recent pages, top sites) before the new
// page has said what it is called, so those records used to keep the title of
// the previous page, or "New tab". They are now completed when the title and
// the icon arrive.
function historyComplete(tab, patch) {
  if (tab.histPending !== tab.url || Date.now() - (tab.histAt || 0) > 20000) return;
  tab.histPatch = Object.assign(tab.histPatch || { url: tab.url }, patch);
  clearTimeout(tab.histTimer);
  tab.histTimer = setTimeout(() => historyFlush(tab), 700);
}
function historyFlush(tab) {
  clearTimeout(tab.histTimer);
  const patch = tab.histPatch;
  tab.histPatch = null;
  if (patch) window.electronAPI.historyTitle(patch);
}
function pageTitleArrived(tab, title) {
  if (!tab) return;
  tab.pageFresh = true;
  const url = tab.url;
  if (!title || tab.incognito || !url || url.startsWith('about:') || url.startsWith('chrome')) return;
  historyComplete(tab, { title });
  try {
    const recent = JSON.parse(localStorage.getItem('ww_search_history') || '[]');
    const hit = recent.find(h => h.url === url);
    if (hit && hit.title !== title) { hit.title = title; localStorage.setItem('ww_search_history', JSON.stringify(recent)); }
  } catch (_) {}
  try {
    const host = new URL(url).hostname;
    const sites = JSON.parse(localStorage.getItem('ww_topsites') || '{}');
    if (sites[host] && sites[host].title !== title) { sites[host].title = title; localStorage.setItem('ww_topsites', JSON.stringify(sites)); }
  } catch (_) {}
}
function pageIconArrived(tab, favicon) {
  if (!tab || tab.incognito || !favicon || favicon.length > 2000 || !tab.url || tab.url.startsWith('about:')) return;
  historyComplete(tab, { favicon });
  try {
    const host = new URL(tab.url).hostname;
    const sites = JSON.parse(localStorage.getItem('ww_topsites') || '{}');
    if (sites[host] && sites[host].favicon !== favicon) { sites[host].favicon = favicon; localStorage.setItem('ww_topsites', JSON.stringify(sites)); }
  } catch (_) {}
}
// Titles that older versions wrote for a page opened in a fresh tab
const WW_BLANK_TITLES = new Set(['Nowa karta', 'New tab', 'New Tab']);

function onNavigated(id, url, saveToHistory = true) {
  const tab = tabs.find(t => t.id === id);
  if (!tab) return;
  // Chromium's internal error document is not an address anyone visited
  if (String(url).startsWith('chrome-error:')) return;
  if (tab.histPatch) historyFlush(tab);
  tab.url = url;
  // what is known about the page right now: nothing yet after a real navigation
  const navTitle = (tab.pageFresh && tab.title) || '';
  const navIcon = (tab.pageFresh && tab.favicon) || '';
  if (typeof focusRefresh === 'function') focusRefresh();
  if (typeof selHide === 'function') selHide();

  if (id === activeTabId) {
    setUrlBar(url);
    updateNavButtons(tab);
    checkBookmarkState(url);
  }

  // Save to search history for newtab widget
  if (tab.url && !tab.incognito && !tab.url.startsWith('chrome://') && !tab.url.startsWith('about:')) {
    saveSearchHistory(tab.url, navTitle);
  }

  // A new page in the tab being translated locally ends that translation
  if (_localTr && _localTr.tabId === tab.id && saveToHistory) localTranslateStop(false);

  // Reset translate state on manual nav
  if (translateActive && !_localTr && !url.startsWith('https://translate.google.com/translate?')) {
    translateActive = false;
    translateOriginalUrl = '';
    $('btn-translate')?.classList.remove('active');
  }

  if (saveToHistory && settings.saveHistory && !tab.incognito && url && !url.startsWith('about:')) {
    window.electronAPI.historyAdd({
      url,
      title: navTitle || url,
      favicon: navIcon,
    });
    tab.histPending = url;
    tab.histAt = Date.now();
    // one more page for the summary of the year (year.js)
    if (typeof wwYear !== 'undefined') wwYear._page();
  }

  // Track top sites
  if (!tab.incognito && url && !url.startsWith('about:')) {
    trackTopSite(url, navTitle, navIcon);
  }
}

// ===== LOADING =====
let _loadProgress = 0;
let _loadTimer;

function onStartLoading(id) {
  errorClear(id);
  const tabEl = document.querySelector(`[data-tab-id="${id}"]`);
  if (tabEl) tabEl.classList.add('loading');

  if (id !== activeTabId) return;
  clearInterval(_loadTimer);
  _loadProgress = 5;
  loadingBar.style.width = '5%';
  loadingBar.style.opacity = '1';
  loadingBar.style.animationPlayState = 'running';
  _loadTimer = setInterval(() => {
    if (_loadProgress < 75) {
      _loadProgress += Math.random() * 8 + 2;
      loadingBar.style.width = Math.min(_loadProgress, 75) + '%';
    }
  }, 180);
}

function onStopLoading(id) {
  const tabEl = document.querySelector(`[data-tab-id="${id}"]`);
  if (tabEl) tabEl.classList.remove('loading');

  if (id !== activeTabId) return;
  clearInterval(_loadTimer);
  loadingBar.style.width = '100%';
  setTimeout(() => {
    loadingBar.style.opacity = '0';
    // its shimmer only runs while a page loads (it repaints on every frame)
    setTimeout(() => { loadingBar.style.width = '0'; loadingBar.style.animationPlayState = 'paused'; }, 300);
  }, 300);

  const tab = tabs.find(t => t.id === id);
  if (tab) updateNavButtons(tab);
}

// ===== URL BAR EVENTS =====
urlBar.addEventListener('focus', () => urlBar.select());
urlBar.addEventListener('blur', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.url) urlBar.value = tab.url;
});
urlBar.addEventListener('keydown', e => {
  if (e.key === 'Enter') { navigate(urlBar.value); urlBar.blur(); }
  if (e.key === 'Escape') { urlBar.blur(); }
});

// Nav buttons
function activeNavWebview() {
  return tabs.find(t => t.id === activeTabId)?.webview;
}
btnBack.addEventListener('click', () => {
  const wv = activeNavWebview();
  if (wv?.canGoBack()) wv.goBack();
});
btnForward.addEventListener('click', () => {
  const wv = activeNavWebview();
  if (wv?.canGoForward()) wv.goForward();
});
btnReload.addEventListener('click', () => {
  const wv = activeNavWebview();
  if (wv) {
    const isSplit = splitContext?.enabled;
    const busy = isSplit ? wv.isLoading() : tabs.find(t => t.id === activeTabId)?.loading;
    if (busy) wv.stop();
    else wv.reload();
  }
});
btnHome.addEventListener('click', () => {
  const hp = settings.homepage || 'about:blank';
  if (hp === 'about:blank' || hp === '') {
    const tab = tabs.find(t => t.id === activeTabId);
    if (tab) {
      if (tab.webview) { tab.webview.remove(); tab.webview = null; }
      // the page that failed to load is gone with its view: so is its cover
      tab.loadError = null;
      errorRefresh();
      tab.url = '';
      tab.title = wwT('ui.newTab', null, 'Nowa karta');
      setTabTitle(tab.id, wwT('ui.newTab', null, 'Nowa karta'));
      setTabFavicon(tab.id, defaultFavicon());
      newtabPage.classList.add('active');
      hideSafetyScreen();
      urlBar.value = '';
      tab.ntDraft = '';
      newtabDraftShow(tab);
    }
  } else {
    navigate(hp);
  }
});

function goHome() {
  const hp = settings.homepage || 'about:blank';
  if (hp === 'about:blank' || hp === '') {
    const tab = tabs.find(t => t.id === activeTabId);
    if (tab) {
      if (tab.webview) { tab.webview.remove(); tab.webview = null; }
      // the page that failed to load is gone with its view: so is its cover
      tab.loadError = null;
      errorRefresh();
      tab.url = '';
      tab.title = wwT('ui.newTab', null, 'Nowa karta');
      setTabTitle(tab.id, wwT('ui.newTab', null, 'Nowa karta'));
      setTabFavicon(tab.id, defaultFavicon());
      newtabPage.classList.add('active');
      hideSafetyScreen();
      urlBar.value = '';
      tab.ntDraft = '';
      newtabDraftShow(tab);
    }
  } else {
    navigate(hp);
  }
}

// ===== NEW TAB =====
$('new-tab-btn').addEventListener('click', () => createTab());

$('newtab-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') navigate($('newtab-input').value);
});
$('newtab-go').addEventListener('click', () => navigate($('newtab-input').value));

document.querySelectorAll('.quick-link').forEach(el => {
  el.addEventListener('click', () => navigate(el.dataset.url));
});

// ===== BOOKMARKS =====
async function checkBookmarkState(url) {
  if (!url) { btnBookmarkPage.classList.remove('bookmarked'); return; }
  const bookmarks = await window.electronAPI.bookmarksGet();
  if (bookmarks.find(b => b.url === url)) {
    btnBookmarkPage.classList.add('bookmarked');
    btnBookmarkPage.title = wwT('ui.bmRemove');
  } else {
    btnBookmarkPage.classList.remove('bookmarked');
    btnBookmarkPage.title = wwT('ui.bmAdd');
  }
}

btnBookmarkPage.addEventListener('click', async () => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.url) return;
  const bookmarks = await window.electronAPI.bookmarksGet();
  if (bookmarks.find(b => b.url === tab.url)) {
    window.electronAPI.bookmarksRemove(tab.url);
    btnBookmarkPage.classList.remove('bookmarked');
    btnBookmarkPage.title = wwT('ui.bmAdd');
    showToast(t('toast.unbookmarked'));
  } else {
    window.electronAPI.bookmarksAdd({ url: tab.url, title: tab.title, favicon: tab.favicon });
    btnBookmarkPage.classList.add('bookmarked');
    btnBookmarkPage.title = wwT('ui.bmRemove');
    showToast(t('toast.bookmarked'));
  }
  if (activePanel === 'bookmarks') loadBookmarksPanel();
  loadBookmarksBar();
});

// ===== TRANSLATE =====
const TRANSLATE_LANGS = [
  { code: 'pl', name: 'Polski' },
  { code: 'en', name: 'English' },
  { code: 'de', name: 'Deutsch' },
  { code: 'fr', name: 'Fran\u00e7ais' },
  { code: 'es', name: 'Espa\u00f1ol' },
  { code: 'it', name: 'Italiano' },
  { code: 'pt', name: 'Portugu\u00eas' },
  { code: 'ru', name: '\u0420\u0443\u0441\u0441\u043a\u0438\u0439' },
  { code: 'ja', name: '\u65e5\u672c\u8a9e' },
  { code: 'ko', name: '\ud55c\uad6d\uc5b4' },
  { code: 'zh-CN', name: '\u4e2d\u6587' },
  { code: 'ar', name: '\u0627\u0644\u0639\u0631\u0628\u064a\u0629' },
];
let translateActive = false;
let translateOriginalUrl = '';

function translateMode() {
  return localStorage.getItem('ww-translate-mode') === 'google' ? 'google' : 'local';
}
function renderTranslateMode() {
  document.querySelectorAll('#translate-mode .tp-mode-btn').forEach(b => {
    const on = b.dataset.mode === translateMode();
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on);
  });
}
document.querySelectorAll('#translate-mode .tp-mode-btn').forEach(b => b.addEventListener('click', e => {
  e.stopPropagation();
  localStorage.setItem('ww-translate-mode', b.dataset.mode);
  renderTranslateMode();
}));

function renderTranslateLangs() {
  renderTranslateMode();
  const container = $('translate-langs');
  if (!container) return;
  container.innerHTML = TRANSLATE_LANGS.map(l => `
    <button class="tp-lang" data-lang="${l.code}">
      <span class="tp-lang-name">${l.name}</span>
      <span class="tp-lang-code">${l.code}</span>
    </button>
  `).join('');
  container.querySelectorAll('.tp-lang').forEach(btn => {
    btn.addEventListener('click', () => {
      translatePage(btn.dataset.lang);
      hideTranslatePopup();
    });
  });
}

$('btn-translate')?.addEventListener('click', e => {
  e.stopPropagation();
  const popup = $('translate-popup');
  if (!popup) return;
  if (translateActive) { showOriginal(); hideTranslatePopup(); return; }
  if (!popup.classList.contains('hidden')) { hideTranslatePopup(); return; }
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.url || tab.url.startsWith('about:') || tab.url.startsWith('chrome')) {
    showToast(t('toast.translateFail'));
    return;
  }
  renderTranslateLangs();
  popup.classList.remove('hidden');
  setTimeout(() => document.addEventListener('click', onTranslateOutside, true), 10);
});

// Clicks inside the popup (the mode switch) keep it open
function onTranslateOutside(e) {
  if (e.target.closest?.('#translate-popup')) return;
  document.removeEventListener('click', onTranslateOutside, true);
  hideTranslatePopup();
}

function hideTranslatePopup() {
  const popup = $('translate-popup');
  if (popup) popup.classList.add('hidden');
  document.removeEventListener('click', onTranslateOutside, true);
}

$('btn-translate-original')?.addEventListener('click', () => {
  showOriginal();
  hideTranslatePopup();
});

function translatePage(targetLang) {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.url) return;
  if (translateMode() === 'local') { localTranslate(tab, targetLang); return; }
  translateOriginalUrl = tab.url;
  translateActive = true;
  $('btn-translate')?.classList.add('active');
  const proxyUrl = `https://translate.google.com/translate?hl=${targetLang}&sl=auto&u=${encodeURIComponent(tab.url)}`;
  navigate(proxyUrl);
}

// ----- Local translation (built-in model, nothing is sent anywhere) -----
// The page's text nodes are collected (what is on screen first), translated in
// small batches by the local model and written back as each batch is ready.
// "Show original" puts the saved text back without reloading.
let _localTr = null; // { tabId, wv, lang, cancelled, toast }

const LT_COLLECT = `(() => {
  window.__wwTr?.restore();
  const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','CODE','PRE','TEXTAREA','INPUT','SELECT','OPTION','svg','SVG','MATH','KBD','SAMP','VAR','CANVAS','IFRAME','TEMPLATE']);
  const skipEl = e => {
    for (; e && e !== document.body; e = e.parentElement) {
      if (SKIP.has(e.tagName) || e.isContentEditable || e.getAttribute('translate') === 'no' || e.classList.contains('notranslate')) return true;
    }
    return false;
  };
  const nodes = [], orig = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: n => {
      const t = n.nodeValue;
      if (!t || t.trim().length < 2 || !/\\p{L}/u.test(t)) return NodeFilter.FILTER_REJECT;
      return skipEl(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  let n;
  while ((n = walker.nextNode()) && nodes.length < 3000) { nodes.push(n); orig.push(n.nodeValue); }
  window.__wwTr = {
    nodes, orig,
    apply(map) {
      for (const k in map) {
        const node = nodes[k];
        if (!node || !node.isConnected || typeof map[k] !== 'string') continue;
        const o = orig[k];
        node.nodeValue = o.match(/^\\s*/)[0] + map[k] + o.match(/\\s*$/)[0];
      }
    },
    restore() {
      nodes.forEach((node, i) => { if (node.isConnected) node.nodeValue = orig[i]; });
      window.__wwTr = null;
    },
  };
  // On screen first, then below, then above
  const vh = innerHeight;
  return nodes.map((node, i) => {
    const r = node.parentElement.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    const key = r.bottom < 0 ? 2e6 - r.bottom : (r.top < vh ? r.top : 1e6 + r.top);
    return { i, key, t: orig[i].replace(/\\s+/g, ' ').trim() };
  }).filter(Boolean).sort((a, b) => a.key - b.key).map(x => ({ i: x.i, t: x.t }));
})()`;

function ltToast(html) {
  if (!_localTr) return;
  if (!_localTr.toast || !_localTr.toast.isConnected) _localTr.toast = showUpdateToast('', 0);
  _localTr.toast.innerHTML = html;
  _localTr.toast.querySelector('[data-lt-stop]')?.addEventListener('click', () => localTranslateStop(true));
}

function ltLocalModel() {
  return typeof aiLocalModel === 'function' ? aiLocalModel() : 'qwen3';
}

let _ltDownloadPct = -1;
window.electronAPI.on('ai-download-progress', (data) => {
  if (!_localTr || !_localTr.downloading || !data?.total) return;
  const pct = Math.min(100, Math.round(((data.loaded || 0) / data.total) * 100));
  if (pct === _ltDownloadPct) return;
  _ltDownloadPct = pct;
  ltToast(`${wwT('ui.ltDownloading')} ${pct}% <button class="lt-stop" data-lt-stop>${wwT('common.cancel')}</button>`);
});

function ltAsk(html, yes) {
  return new Promise(resolve => {
    const t = showUpdateToast(`${html}<div class="lt-ask"><button class="lt-yes">${yes}</button><button class="lt-no">${wwT('common.cancel')}</button></div>`, 0);
    const done = v => { closeToast(t); resolve(v); };
    t.querySelector('.lt-yes').addEventListener('click', () => done(true));
    t.querySelector('.lt-no').addEventListener('click', () => done(false));
  });
}

async function localTranslate(tab, lang) {
  const wv = tab.webview;
  if (!wv) return;
  if (_localTr) localTranslateStop(true);

  const model = ltLocalModel();
  let ready = false;
  try { ready = !!(await window.electronAPI.aiLocalStatus())[model]; } catch (_) {}
  if (!ready && !await ltAsk(wwT('ui.ltNeedModel'), wwT('ui.download'))) return;

  _localTr = { tabId: tab.id, wv, lang, cancelled: false, toast: null, downloading: !ready };
  translateActive = true;
  translateOriginalUrl = '';
  $('btn-translate')?.classList.add('active');
  const run = _localTr;

  try {
    if (!ready) {
      ltToast(`${wwT('ui.ltDownloading')} <button class="lt-stop" data-lt-stop>${wwT('common.cancel')}</button>`);
      await window.electronAPI.aiLoadModel(model);
      run.downloading = false;
      if (run.cancelled) return;
    }
    ltToast(`${wwT('ui.ltPreparing')} <button class="lt-stop" data-lt-stop>${wwT('ui.stop')}</button>`);
    const items = await wv.executeJavaScript(LT_COLLECT);
    if (run.cancelled) return;
    if (!items.length) { localTranslateStop(false); showToast(t('toast.translateFail')); return; }

    // Same text appears many times (menus, buttons): translate it once
    const groups = new Map();
    for (const it of items) {
      const key = it.t.slice(0, 600);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it.i);
    }
    const unique = [...groups.keys()];

    // Batches of up to ~900 characters / 30 lines keep each answer short
    const batches = [];
    let cur = [], len = 0;
    for (const text of unique) {
      if (cur.length && (len + text.length > 900 || cur.length >= 30)) { batches.push(cur); cur = []; len = 0; }
      cur.push(text); len += text.length;
    }
    if (cur.length) batches.push(cur);

    let done = 0;
    for (let b = 0; b < batches.length; b++) {
      if (run.cancelled) return;
      ltToast(`${wwT('ui.ltWorking')} ${Math.round(done / unique.length * 100)}% <button class="lt-stop" data-lt-stop>${wwT('ui.stop')}</button>`);
      const out = await window.electronAPI.aiTranslate({ texts: batches[b], target: lang, model, id: 'translate' });
      if (run.cancelled) return;
      const map = {};
      batches[b].forEach((text, k) => {
        if (out[k]) for (const i of groups.get(text)) map[i] = out[k];
      });
      await wv.executeJavaScript(`window.__wwTr?.apply(${JSON.stringify(map)})`).catch(() => {});
      done += batches[b].length;
    }
    run.finished = true;
    if (run.toast) closeToast(run.toast);
    run.toast = null;
    showToast(wwT('ui.ltDone'), 2500);
  } catch (err) {
    if (run.cancelled) return;
    console.error('[translate] local failed:', err);
    localTranslateStop(true);
    showToast(wwT('ui.ltFailed'), 3500);
  }
}

// restore: put the original text back on the page
function localTranslateStop(restore) {
  const run = _localTr;
  if (!run) return;
  run.cancelled = true;
  _localTr = null;
  if (run.toast) closeToast(run.toast);
  // Only stop the model mid-translation; a finished one leaves it loaded
  if (!run.finished) window.electronAPI.aiLocalAbort();
  if (restore) run.wv.executeJavaScript('window.__wwTr?.restore()').catch(() => {});
  translateActive = false;
  $('btn-translate')?.classList.remove('active');
}

function showOriginal() {
  if (_localTr || (translateActive && !translateOriginalUrl)) {
    // local translation: running or finished on the current page
    if (_localTr) localTranslateStop(true);
    else {
      tabs.find(t => t.id === activeTabId)?.webview?.executeJavaScript('window.__wwTr?.restore()').catch(() => {});
      translateActive = false;
      $('btn-translate')?.classList.remove('active');
    }
    return;
  }
  if (!translateActive || !translateOriginalUrl) return;
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab) return;
  translateActive = false;
  $('btn-translate')?.classList.remove('active');
  navigate(translateOriginalUrl);
  translateOriginalUrl = '';
}

// Bookmarks search & import/export
// ===== READING LIST =====
function getReadingList() {
  try { return JSON.parse(localStorage.getItem('ww_readinglist') || '[]'); } catch(e) { return []; }
}
function saveReadingList(list) {
  localStorage.setItem('ww_readinglist', JSON.stringify(list));
}
function toggleReadingList(url, title, favicon) {
  let list = getReadingList();
  const idx = list.findIndex(item => item.url === url);
  if (idx >= 0) { list.splice(idx, 1); showToast(t('toast.rlistRemoved')); }
  else { list.unshift({ url, title: title || url, favicon: favicon || '', date: Date.now() }); showToast(t('toast.rlistAdded')); }
  saveReadingList(list);
  renderReadingList();
}
function renderReadingList() {
  const container = $('reading-list');
  if (!container) return;
  const list = getReadingList();
  if (!list.length) { container.innerHTML = ''; return; }
  container.innerHTML = `<div style="padding:6px 14px;font-size:10px;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.07em">Lista do przeczytania</div>` +
    list.map(item => `
    <div class="panel-item" data-url="${esc(item.url)}">
      <div class="panel-item-icon">${item.favicon ? `<img src="${esc(item.favicon)}" width="16" height="16" onerror="this.style.display='none'" />` : '📖'}</div>
      <div class="panel-item-info">
        <div class="panel-item-title">${esc(item.title)}</div>
        <div class="panel-item-sub">${esc(item.url)}</div>
      </div>
      <div class="panel-item-actions">
        <button class="panel-item-btn danger" data-action="del-rl" data-url="${esc(item.url)}" title="${esc(wwT('common.delete'))}">✕</button>
      </div>
    </div>
  `).join('');
  container.querySelectorAll('.panel-item').forEach(el => {
    el.addEventListener('click', e => {
      if (e.target.dataset.action === 'del-rl') {
        let list = getReadingList().filter(i => i.url !== e.target.dataset.url);
        saveReadingList(list);
        renderReadingList();
        return;
      }
      navigate(el.dataset.url);
      closeAllPanels();
    });
  });
}
$('btn-read-later').addEventListener('click', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.url && !tab.url.startsWith('about:')) toggleReadingList(tab.url, tab.title, tab.favicon);
});
$('bookmarks-search').addEventListener('input', async function () {
  const all = await window.electronAPI.bookmarksGet();
  renderFilteredBookmarks(all, this.value);
});
$('history-search').addEventListener('input', async function () {
  const all = await window.electronAPI.historyGet();
  renderFilteredHistory(all, this.value);
});
$('bm-export-btn').addEventListener('click', async () => {
  const ok = await window.electronAPI.bookmarksExport();
  showToast(ok ? t('toast.bookmarksExported') : t('toast.exportCancelled'));
});
$('bm-import-btn').addEventListener('click', async () => {
  const count = await window.electronAPI.bookmarksImport();
  showToast(count > 0 ? tp('toast.bookmarksImported', count, { n: count }) : t('toast.noNewBookmarks'));
  loadBookmarksPanel();
  loadBookmarksBar();
});

async function loadBookmarksPanel() {
  const bookmarks = await window.electronAPI.bookmarksGet();
  const q = $('bookmarks-search').value;
  renderFilteredBookmarks(bookmarks, q);
  renderReadingList();
}

function renderFilteredBookmarks(bookmarks, q) {
  const list = $('bookmarks-list');
  const filtered = q ? bookmarks.filter(b => b.title?.toLowerCase().includes(q.toLowerCase()) || b.url?.toLowerCase().includes(q.toLowerCase())) : bookmarks;

  if (!filtered.length) {
    list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('⭐')}</div><span>${t('panel.emptyBookmarks')}</span></div>`;
    return;
  }
  list.innerHTML = filtered.map(b => `
    <div class="panel-item" data-url="${esc(b.url)}">
      <div class="panel-item-icon">
        ${b.favicon ? `<img src="${esc(b.favicon)}" width="18" height="18" onerror="this.style.display='none'" />` : '⭐'}
      </div>
      <div class="panel-item-info">
        <div class="panel-item-title">${esc(b.title || b.url)}</div>
        <div class="panel-item-sub">${esc(b.url)}</div>
      </div>
      <div class="panel-item-actions">
        <button class="panel-item-btn danger" data-action="del-bm" data-url="${esc(b.url)}" title="${esc(wwT('common.delete'))}">🗑</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.panel-item').forEach(el => {
    el.addEventListener('click', e => {
      if (e.target.dataset.action === 'del-bm') {
        window.electronAPI.bookmarksRemove(e.target.dataset.url);
        loadBookmarksPanel();
        loadBookmarksBar();
        checkBookmarkState(tabs.find(t => t.id === activeTabId)?.url);
        return;
      }
      navigate(el.dataset.url);
      closeAllPanels();
    });
  });
}

// ===== BOOKMARKS BAR =====
function loadBookmarksBar() {
  const listEl = $('bookmarks-bar-list');
  const bar = $('bookmarks-bar');
  const show = settings.showBookmarksBar;
  bar.classList.toggle('hidden', !show);
  if (!show) return;

  window.electronAPI.bookmarksGet().then(bookmarks => {
    _bbAll = bookmarks;
    if (!bookmarks.length) {
      listEl.innerHTML = `<span class="bb-drop-hint">${t('panel.bbDropHint')}</span>`;
      updateBbMore();
      return;
    }
    listEl.innerHTML = bookmarks.slice(0, 30).map(b => `
      <div class="bb-item" data-url="${esc(b.url)}" title="${esc(b.title || b.url)}">
        <img class="bb-favicon" src="${esc(b.favicon || siteFavicon(b.url) || defaultFavicon())}" alt="" draggable="false" onerror="this.onerror=null;this.src=defaultFavicon()" />
        <span class="bb-label">${esc(b.title || b.url).replace(/(.{30})..+/, '$1…')}</span>
        <button class="bb-remove" data-url="${esc(b.url)}" title="${esc(t('common.remove'))}">✕</button>
      </div>
    `).join('');

    listEl.querySelectorAll('.bb-item').forEach(el => {
      el.addEventListener('click', e => {
        if (e.target.classList.contains('bb-remove')) {
          e.stopPropagation();
          window.electronAPI.bookmarksRemove(e.target.dataset.url);
          loadBookmarksBar();
          checkBookmarkState(tabs.find(t => t.id === activeTabId)?.url);
          return;
        }
        navigate(el.dataset.url);
      });
      el.addEventListener('auxclick', e => {
        if (e.button === 1) { e.preventDefault(); createTab(el.dataset.url); }
      });
    });
    updateBbMore();
  });
}

// Bookmarks that do not fit on the bar. The wheel moves the bar sideways, and
// the button at its end lists the ones that are out of sight (the bar itself
// shows the first 30).
let _bbAll = [];
const bbScroll = $('bookmarks-bar-scroll');
const bbMoreBtn = $('bb-more-btn');
function bbOutOfSight() {
  const view = bbScroll.getBoundingClientRect();
  const onBar = [...bbScroll.querySelectorAll('.bb-item')];
  const seen = new Set(onBar.filter(el => {
    const r = el.getBoundingClientRect();
    return r.left >= view.left - 1 && r.right <= view.right + 1;
  }).map(el => el.dataset.url));
  return _bbAll.filter(b => !seen.has(b.url));
}
function updateBbMore() {
  // measured against the room the bar has without the button, so that showing
  // the button cannot be the reason it stays
  const shown = !bbMoreBtn.classList.contains('hidden');
  const room = bbScroll.clientWidth + (shown ? bbMoreBtn.offsetWidth + 2 : 0);
  const over = _bbAll.length > 0 && (bbScroll.scrollWidth > room + 1 || _bbAll.length > 30);
  bbMoreBtn.classList.toggle('hidden', !over);
}
bbScroll.addEventListener('wheel', e => {
  if (e.ctrlKey || bbScroll.scrollWidth <= bbScroll.clientWidth) return;
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // a sideways gesture scrolls by itself
  e.preventDefault();
  bbScroll.scrollLeft += e.deltaY;
}, { passive: false });
new ResizeObserver(updateBbMore).observe(bbScroll);
bbMoreBtn.addEventListener('click', e => {
  e.stopPropagation();
  const items = bbOutOfSight().map(b => ({
    label: String(b.title || b.url).replace(/(.{60}).+/, '$1…'),
    icon: '🔖',
    action: () => navigate(b.url),
  }));
  if (!items.length) return;
  const r = bbMoreBtn.getBoundingClientRect();
  createContextMenu(items, Math.max(8, r.right - 240), r.bottom + 4);
});

// Drag URLs onto bookmarks bar to save
const bookmarksBar = $('bookmarks-bar');
bookmarksBar.addEventListener('dragover', e => {
  e.preventDefault();
  bookmarksBar.classList.add('drag-over');
});
bookmarksBar.addEventListener('dragleave', () => {
  bookmarksBar.classList.remove('drag-over');
});
bookmarksBar.addEventListener('drop', e => {
  e.preventDefault();
  bookmarksBar.classList.remove('drag-over');
  const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (url && /^https?:\/\//i.test(url)) {
    window.electronAPI.bookmarksAdd({ url, title: url, favicon: '' });
    loadBookmarksBar();
    showToast(t('toast.bookmarked'));
  }
});

// ===== ADBLOCK PRO =====
PANELS['adblock'] = $('panel-adblock');
let adblockTotalBlocked = adsBlockedCount;

// Ad-blocked event from main
window.electronAPI.on('ad-blocked', (data) => {
  adblockTotalBlocked = data.total;
  adsBlockedCount = data.total;
  localStorage.setItem('ww_ads_blocked', String(data.total));
  updateAdblockStats();
  updateStats();
});

function updateAdblockStats() {
  $('ab-total-blocked').textContent = adblockTotalBlocked;
  window.electronAPI.adblockStats().then(stats => {
    const domainCount = Object.keys(stats.domains || {}).length;
    $('ab-domains-blocked').textContent = domainCount;
    window.electronAPI.adblockFilterCount().then(c => { $('ab-filters-count').textContent = c; });

    // Top domains
    const topEl = $('ab-top-domains');
    const sorted = Object.entries(stats.domains || {}).sort((a, b) => b[1] - a[1]).slice(0, 15);
    const maxCount = sorted.length ? sorted[0][1] : 1;
    topEl.innerHTML = sorted.length
      ? sorted.map(([domain, count]) => `
        <div class="ab-domain-bar-wrap">
          <span>${esc(domain)}</span>
          <div class="ab-domain-bar-track">
            <div class="ab-domain-bar-fill" style="width:${(count / maxCount * 100).toFixed(0)}%"></div>
          </div>
          <span class="ab-domain-count">${count}</span>
        </div>
      `).join('')
      : `<div style="padding:12px;text-align:center;color:var(--text-3);font-size:11px">${t('adblock.noData')}</div>`;
  });
}

// AdBlock enable toggle
$('ab-enabled')?.addEventListener('change', function () {
  window.electronAPI.adblockSetEnabled(this.checked);
  settings.adBlock = this.checked;
  window.electronAPI.settingsSet(settings);
});

// Reset stats
$('ab-reset-stats')?.addEventListener('click', () => {
  window.electronAPI.adblockResetStats();
  adblockTotalBlocked = 0;
  adsBlockedCount = 0;
  localStorage.setItem('ww_ads_blocked', '0');
  updateAdblockStats();
  showToast(t('toast.resetStats'));
});

// Whitelist
function loadWhitelist() {
  window.electronAPI.adblockWhitelistGet().then(list => {
    const el = $('ab-whitelist');
    if (!list.length) {
      el.innerHTML = '<div style="padding:6px;font-size:10px;color:var(--text-3)">' + esc(wwT('ui.abNoAllow')) + '</div>';
      return;
    }
    el.innerHTML = list.map(d => `
      <div class="ab-list-item"><span>${esc(d)}</span><button data-domain="${esc(d)}" title="${esc(wwT('common.delete'))}">✕</button></div>
    `).join('');
    el.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        window.electronAPI.adblockWhitelistRemove(btn.dataset.domain);
        loadWhitelist();
      });
    });
  });
}

$('ab-whitelist-add')?.addEventListener('click', () => {
  const val = $('ab-whitelist-input').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (val) {
    window.electronAPI.adblockWhitelistAdd(val);
    $('ab-whitelist-input').value = '';
    loadWhitelist();
    showToast(`${t('toast.whitelistAdded')}: ${val}`);
  }
});
$('ab-whitelist-input')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') $('ab-whitelist-add')?.click();
});

// Custom filters
function loadCustomFilters() {
  window.electronAPI.adblockCustomFilters().then(list => {
    const el = $('ab-custom-filters');
    if (!list.length) {
      el.innerHTML = '<div style="padding:6px;font-size:10px;color:var(--text-3)">' + esc(wwT('ui.abNoFilters')) + '</div>';
      return;
    }
    el.innerHTML = list.map(f => `
      <div class="ab-list-item"><span>${esc(f)}</span><button data-filter="${esc(f)}" title="${esc(wwT('common.delete'))}">✕</button></div>
    `).join('');
    el.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        window.electronAPI.adblockCustomFilterRemove(btn.dataset.filter);
        loadCustomFilters();
      });
    });
  });
}

$('ab-filter-add')?.addEventListener('click', () => {
  const val = $('ab-filter-input').value.trim();
  if (val) {
    window.electronAPI.adblockCustomFilterAdd(val);
    $('ab-filter-input').value = '';
    loadCustomFilters();
    showToast(t('toast.filterAdded'));
  }
});
$('ab-filter-input')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') $('ab-filter-add')?.click();
});

// Filter subscriptions (EasyList/uBlock lists)
const SUBSCRIPTION_PRESETS = [
  { name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt', desc: 'Reklamy (EN)', key: 'abAds' },
  { name: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt', desc: 'Trackery', key: 'abTrackers' },
  { name: 'uBlock filters – Ads', url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.min.txt', desc: 'Reklamy uBO', key: 'abUbo' },
  { name: 'uBlock filters – Badware', url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt', desc: 'Złośliwe oprogramowanie/phishing', key: 'abBadware' },
  { name: 'Polskie Filtry', url: 'https://raw.githubusercontent.com/MajkiIT/polish-ads-filter/master/polish-adblock-filters/adblock.txt', desc: 'Polskie reklamy', key: 'abPolish' },
];

function populateSubPresets() {
  const sel = $('ab-sub-preset');
  if (!sel) return;
  sel.innerHTML = '<option value="">' + esc(wwT('ui.abChoose', null, '— Wybierz listę —')) + '</option>' +
    SUBSCRIPTION_PRESETS.map(p => `<option value="${esc(p.url)}">${esc(p.name)} · ${esc(wwT('ui.' + p.key, null, p.desc))}</option>`).join('');
}
populateSubPresets();
window.addEventListener('i18n-applied', populateSubPresets);

const subStatuses = {}; // id -> {status, error}

function renderSubscriptions(subs) {
  const el = $('ab-subscriptions');
  if (!el) return;
  if (!subs || !subs.length) {
    el.innerHTML = '<div style="padding:6px;font-size:10px;color:var(--text-3)">' + esc(wwT('ui.abNoLists')) + '</div>';
    return;
  }
  el.innerHTML = subs.map(s => {
    const st = subStatuses[s.id];
    const statusTxt = st?.status === 'updating' ? t('adblock.updating')
      : st?.status === 'error' ? `⚠ ${esc(st.error || t('adblock.error'))}`
      : s.lastUpdate ? `${t('adblock.rulesCount', { n: s.rules.toLocaleString() })} · ${timeAgo(new Date(s.lastUpdate).toISOString())}`
      : s.updating ? t('adblock.updating') : `${t('adblock.rulesCount', { n: s.rules.toLocaleString() })} · ${t('adblock.notLoaded')}`;
    return `
      <div class="ab-sub-item ${st?.status === 'error' ? 'error' : ''}" data-id="${s.id}">
        <div class="ab-sub-main">
          <div class="ab-sub-name">${esc(s.name)}</div>
          <div class="ab-sub-meta" data-meta="${s.id}">${statusTxt}</div>
        </div>
        <div class="ab-sub-actions">
          <button class="panel-item-btn" data-act="update" data-id="${s.id}" title="${esc(wwT('ui.abUpdateNow'))}">↻</button>
          <label class="toggle mini" title="${esc(wwT('ui.turnOn'))}">
            <input type="checkbox" data-act="toggle" data-id="${s.id}" ${s.enabled ? 'checked' : ''}/>
            <span class="toggle-slider"></span>
          </label>
          <button class="panel-item-btn danger" data-act="remove" data-id="${s.id}" title="${esc(wwT('common.delete'))}">✕</button>
        </div>
      </div>`;
  }).join('');

  el.querySelectorAll('button[data-act]').forEach(btn => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const id = btn.dataset.id;
      if (btn.dataset.act === 'update') {
        subStatuses[id] = { status: 'updating' };
        updateSubItemMeta(id);
        await window.electronAPI.adblockSubscriptionUpdate(id);
      } else if (btn.dataset.act === 'remove') {
        window.electronAPI.adblockSubscriptionRemove(id);
        showToast(t('toast.filterListRemoved'));
      }
    });
  });
  el.querySelectorAll('input[data-act="toggle"]').forEach(tgl => {
    tgl.addEventListener('change', () => {
      window.electronAPI.adblockSubscriptionToggle(tgl.dataset.id, tgl.checked);
    });
  });
}

function updateSubItemMeta(id) {
  const metaEl = document.querySelector(`[data-meta="${id}"]`);
  if (!metaEl) return;
  const st = subStatuses[id];
  if (st?.status === 'updating') metaEl.textContent = 'Aktualizowanie…';
}

async function loadSubscriptions() {
  const subs = await window.electronAPI.adblockSubscriptionsGet();
  renderSubscriptions(subs);
}

$('ab-sub-add-preset')?.addEventListener('click', async () => {
  const url = $('ab-sub-preset').value;
  if (!url) { showToast(t('toast.chooseListFirst')); return; }
  const preset = SUBSCRIPTION_PRESETS.find(p => p.url === url);
  const res = await window.electronAPI.adblockSubscriptionAdd({ name: preset?.name, url });
  showToast(res.ok ? t('toast.subscriptionAdded', { name: preset?.name }) : res.error || t('toast.addFail'));
});

$('ab-sub-add-custom')?.addEventListener('click', async () => {
  const url = $('ab-sub-custom-url').value.trim();
  if (!url) return;
  const res = await window.electronAPI.adblockSubscriptionAdd({ name: '', url });
  if (res.ok) $('ab-sub-custom-url').value = '';
  showToast(res.ok ? t('toast.filterListAdded') : res.error || t('toast.addFail'));
});
$('ab-sub-custom-url')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') $('ab-sub-add-custom')?.click();
});

$('ab-sub-update-all')?.addEventListener('click', async () => {
  showToast(t('toast.updatingFilters'));
  await window.electronAPI.adblockSubscriptionsUpdateAll();
  showToast(t('toast.filtersUpdated'));
});

window.electronAPI.on('adblock-sub-status', (data) => {
  subStatuses[data.id] = { status: data.status, error: data.error };
  updateSubItemMeta(data.id);
  if (data.status === 'ok') {
    setTimeout(() => { delete subStatuses[data.id]; loadSubscriptions(); updateAdblockStats(); }, 1200);
  } else if (data.status === 'error') {
    loadSubscriptions();
  }
});

window.electronAPI.on('adblock-subs-changed', () => {
  loadSubscriptions();
  updateAdblockStats();
});

// Add adblock button to navbar
const btnAdblock = (() => {
  const btn = document.createElement('button');
  btn.className = 'nav-btn';
  btn.id = 'btn-adblock';
  btn.title = wwT('ui.abTip', null, 'Bloker reklam');
  btn.dataset.i18nTitle = 'ui.abTip';
  btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 2l9 4v6c0 5-3.5 9.7-9 11-5.5-1.3-9-6-9-11V6l9-4z" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M8 12l3 3 5-5" stroke="#00d4a0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  btn.addEventListener('click', () => { openPanel('adblock'); updateAdblockStats(); loadWhitelist(); loadCustomFilters(); loadSubscriptions(); });
  // Mount inside the main menu (privacy group)
  ($('am-group-privacy') || $('nav-right'))?.appendChild(btn);
  return btn;
})();

// Listen for panel open
const _origOpenPanelAd = openPanel;
openPanel = function(name) {
  _origOpenPanelAd(name);
  if (name === 'adblock') {
    updateAdblockStats();
    loadWhitelist();
    loadCustomFilters();
    loadSubscriptions();
  }
};

// ===== HISTORY =====
async function loadHistoryPanel() {
  const history = await window.electronAPI.historyGet();
  renderFilteredHistory(history, '');
}

function histGroupLabel(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Date.now() - d.getTime();
  if (d.toDateString() === now.toDateString()) return wwT('ui.today');
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return wwT('ui.yesterday');
  if (diff < 7 * 86400000) return d.toLocaleDateString(wwLoc(), { weekday: 'long' });
  return d.toLocaleDateString(wwLoc(), { weekday: 'long', month: 'long', day: 'numeric' });
}

function histTimeLabel(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Date.now() - d.getTime();
  if (diff < 3600000) {
    const mins = Math.floor(diff / 60000);
    return wwAgo(diff);
  }
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(wwLoc(), { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return wwT('ui.yesterday') + ' ' + d.toLocaleTimeString(wwLoc(), { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(wwLoc(), { month: 'short', day: 'numeric' }) + ' ' +
    d.toLocaleTimeString(wwLoc(), { hour: '2-digit', minute: '2-digit' });
}

function hlText(text, q) {
  if (!q) return esc(text);
  const safe = esc(text);
  const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
  return safe.replace(re, '<b class="hist-hl">$1</b>');
}

function renderFilteredHistory(history, q) {
  const list = $('history-list');
  const filtered = q
    ? history.filter(h => h.title?.toLowerCase().includes(q.toLowerCase()) || h.url?.toLowerCase().includes(q.toLowerCase()))
    : history;

  const todayCount = history.filter(h => new Date(h.date).toDateString() === new Date().toDateString()).length;
  const statsEl = $('history-stats');
  if (statsEl) statsEl.textContent = t('panel.historyTotal', { n: history.length }) + (todayCount ? ' · ' + t('panel.historyToday', { n: todayCount }) : '');

  if (!filtered.length) {
    const msg = q ? t('panel.historyNoSearch', { q: esc(q) }) : t('panel.historyEmpty');
    list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('🕐')}</div><span>${msg}</span></div>`;
    return;
  }

  const groups = {};
  const groupOrder = [];
  filtered.forEach(h => {
    const label = histGroupLabel(h.date);
    if (!groups[label]) { groups[label] = []; groupOrder.push(label); }
    groups[label].push(h);
  });

  list.innerHTML = groupOrder.map(day => {
    const items = groups[day];
    return `
      <div class="panel-group-label"><span>${esc(day)}</span><span class="hist-group-count">${items.length}</span></div>
      ${items.map(h => {
        const title = hlText(h.title || h.url, q);
        const urlText = hlText(h.url || '', q);
        const time = histTimeLabel(h.date);
        const initial = (h.title || h.url || '?')[0]?.toUpperCase() || '?';
        return `<div class="panel-item hist-item" data-url="${esc(h.url)}" data-date="${esc(h.date)}">
          <div class="panel-item-icon hist-icon">
            ${h.favicon ? `<img src="${esc(h.favicon)}" width="18" height="18" onerror="this.style.display='none';this.parentElement.classList.add('hist-icon-text')" />` : ''}
            <span class="hist-icon-letter" ${h.favicon ? 'style="display:none"' : ''}>${initial}</span>
          </div>
          <div class="panel-item-info">
            <div class="panel-item-title">${title}</div>
            <div class="panel-item-sub">${urlText}</div>
          </div>
          <span class="hist-time">${time}</span>
          <div class="panel-item-actions">
            <button class="panel-item-btn" data-action="open-new" title="${esc(wwT('ui.openNewTab'))}">🚀</button>
            <button class="panel-item-btn" data-action="copy" title="${esc(wwT('ui.copyUrl'))}">🔗</button>
            <button class="panel-item-btn danger" data-action="delete" title="${esc(wwT('common.delete'))}">🗑</button>
          </div>
        </div>`;
      }).join('')}
    `;
  }).join('');

  list.querySelectorAll('.hist-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.panel-item-btn')) return;
      navigate(el.dataset.url);
      closeAllPanels();
    });
    el.querySelectorAll('.panel-item-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const url = el.dataset.url;
        const action = btn.dataset.action;
        if (action === 'open-new') {
          createTab(url);
          closeAllPanels();
          showToast(t('toast.openedNewTab'));
        } else if (action === 'copy') {
          await navigator.clipboard.writeText(url);
          showToast(t('toast.urlCopied'));
        } else if (action === 'delete') {
          await window.electronAPI.historyDelete(url);
          el.style.opacity = '0';
          el.style.transform = 'translateX(30px)';
          setTimeout(() => el.remove(), 200);
          showToast(t('toast.entryRemoved'));
        }
      });
    });
  });
  list.querySelectorAll('.hist-icon-text img[onerror]').forEach(img => {
    img.addEventListener('error', () => {
      img.style.display = 'none';
      const letter = img.nextElementSibling;
      if (letter) letter.style.display = '';
    });
  });
}

$('history-search').addEventListener('input', async function () {
  const all = await window.electronAPI.historyGet();
  renderFilteredHistory(all, this.value);
});

$('history-clear-btn').addEventListener('click', async () => {
  const existing = $('hist-clear-modal');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'hist-clear-modal';
  overlay.className = 'as-overlay';
  overlay.innerHTML = `
    <div class="as-card hist-clear-card" role="dialog" aria-modal="true">
      <div class="as-card-glow"></div>
      <div class="as-icon">🗑</div>
      <h3 class="as-title">${t('panel.histClearTitle')}</h3>
      <p class="as-sub">${t('panel.histClearSub')}</p>
      <div class="hist-clear-opts">
        <button class="as-btn as-btn-ghost" data-range="3600000">${t('panel.histClear1h')}</button>
        <button class="as-btn as-btn-ghost" data-range="86400000">${t('panel.histClear24h')}</button>
        <button class="as-btn as-btn-ghost" data-range="604800000">${t('panel.histClear7d')}</button>
        <button class="as-btn as-btn-ghost" data-range="2592000000">${t('panel.histClear30d')}</button>
        <button class="as-btn as-btn-danger" data-range="all">${t('common.clearAll')}</button>
      </div>
      <div class="as-actions">
        <button class="as-btn as-btn-ghost" id="hist-clear-cancel">${t('common.cancel')}</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  function close() { overlay.remove(); }
  overlay.querySelector('#hist-clear-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  overlay.querySelectorAll('[data-range]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const range = btn.dataset.range;
      if (range === 'all') {
        await window.electronAPI.historyClear();
        localStorage.removeItem('ww_search_history');
        if (typeof wwUsage !== 'undefined') wwUsage.clear();
      } else {
        const ms = parseInt(range, 10);
        await window.electronAPI.historyClearRange(ms);
        // time on sites is kept by the day: the days this range reaches into go
        if (typeof wwUsage !== 'undefined') wwUsage.clear(Math.ceil(ms / 86400000) + 1);
        // the new tab's "recently visited" list goes too; entries saved before
        // they carried a time can't be dated, so they are dropped as well
        const cutoff = Date.now() - ms;
        const recent = JSON.parse(localStorage.getItem('ww_search_history') || '[]');
        localStorage.setItem('ww_search_history', JSON.stringify(recent.filter(h => h.time && h.time < cutoff)));
      }
      renderSearchHistory();
      close();
      loadHistoryPanel();
      showToast(t('toast.clearedHistory'));
    });
  });
});

// ===== DOWNLOADS =====
let _dlFilter = 'all';
let _dlSearchTerm = '';

function getFileMeta(filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  const types = {
    audio: ['mp3','wav','flac','ogg','m4a','aac'],
    video: ['mp4','mkv','avi','mov','webm','flv'],
    image: ['jpg','jpeg','png','gif','webp','svg','ico','bmp','heic'],
    archive: ['zip','rar','7z','tar','gz','bz2','xz'],
    doc: ['pdf','doc','docx','txt','md','rtf','odt','xls','xlsx','csv','ppt','pptx','json','xml'],
    app: ['exe','msi','dmg','pkg','deb','rpm','apk'],
  };
  const type = Object.keys(types).find(k => types[k].includes(ext)) || 'other';
  const colors = {
    audio: '#8b5cf6', video: '#ec4899', image: '#f59e0b', archive: '#10b981',
    doc: '#3b82f6', app: '#f43f5e', other: '#64748b',
  };
  return { ext, type, color: colors[type] };
}

function formatETA(seconds) {
  if (!seconds || !isFinite(seconds) || seconds < 0) return '';
  if (seconds < 60) return Math.round(seconds) + 's left';
  const m = Math.floor(seconds / 60);
  if (m < 60) return m + 'm left';
  const h = Math.floor(m / 60);
  return h + 'h ' + (m % 60) + 'm left';
}

// Receive events from main
window.electronAPI.on('download-started', (dl) => {
  activeDownloads[dl.id] = { ...dl, progress: 0, speed: 0, startedAt: Date.now(), paused: false, canPause: dl.canPause, canResume: dl.canResume };
  renderActiveDownload(dl.id);
  showDownloadToast(dl.id);
  updateDlBadge();
  _refreshDlSummary();
  if (!panelDownloads.classList.contains('hidden')) renderDownloadsPanel();
});

window.electronAPI.on('download-progress', (data) => {
  if (activeDownloads[data.id]) {
    activeDownloads[data.id].receivedBytes = data.receivedBytes;
    activeDownloads[data.id].totalBytes = data.totalBytes;
    activeDownloads[data.id].speed = data.speed;
    if (typeof data.canPause === 'boolean') activeDownloads[data.id].canPause = data.canPause;
    if (typeof data.canResume === 'boolean') activeDownloads[data.id].canResume = data.canResume;
    const pct = data.totalBytes > 0 ? Math.round((data.receivedBytes / data.totalBytes) * 100) : 0;
    activeDownloads[data.id].progress = pct;
    updateActiveDownloadUI(data.id, pct, data.speed, data.receivedBytes, data.totalBytes);
    syncDownloadButtons(data.id);
    updateToastProgress(data.id);
    _refreshDlSummary();
  }
});

window.electronAPI.on('download-completed', (data) => {
  delete activeDownloads[data.id];
  removeActiveDownloadUI(data.id);
  finishToast(data.id, data.filename, data.savePath, data.totalBytes);
  updateDlBadge();
  _refreshDlSummary();
  if (activePanel === 'downloads') renderDownloadsPanel();
});

window.electronAPI.on('download-failed', (data) => {
  delete activeDownloads[data.id];
  removeActiveDownloadUI(data.id);
  failToast(data.id);
  updateDlBadge();
  _refreshDlSummary();
  if (activePanel === 'downloads') renderDownloadsPanel();
});

function updateDlBadge() {
  const count = Object.keys(activeDownloads).length;
  if (count > 0) {
    dlBadge.textContent = count;
    dlBadge.classList.remove('hidden');
  } else {
    dlBadge.classList.add('hidden');
  }
}

function _refreshDlSummary() {
  const active = Object.values(activeDownloads).filter(d => !d.paused);
  const totalSpeed = active.reduce((s, d) => s + (d.speed || 0), 0);
  const activeCount = Object.keys(activeDownloads).length;
  const num = id => { const el = $(id); if (el) el.textContent = id === 'dl-sum-speed' ? (activeCount ? formatSpeed(totalSpeed) : '—') : String(id === 'dl-sum-total' ? 0 : activeCount); };
  num('dl-sum-active');
  num('dl-sum-speed');
  const totalEl = $('dl-sum-total');
  if (totalEl) window.electronAPI.downloadsGet().then(h => { totalEl.textContent = String((h || []).length); }).catch(() => {});
}

function renderActiveDownload(id) {
  const dl = activeDownloads[id];
  const container = $('active-downloads');
  const meta = getFileMeta(dl.filename);
  const el = document.createElement('div');
  el.className = 'dl-active-item';
  el.id = `dl-active-${id}`;
  el.setAttribute('data-id', id);
  el.innerHTML = `
    <div class="dl-active-header">
      <span class="dl-status-icon" style="border-color:${meta.color}55;background:${meta.color}14">${getFileIcon(dl.filename)}</span>
      <div class="dl-active-main">
        <div class="dl-active-name" title="${esc(dl.filename)}">${esc(dl.filename)}</div>
        <div class="dl-active-meta">
          <span id="dl-sz-${id}">—</span>
          <span id="dl-speed-${id}">Starting…</span>
          <span id="dl-eta-${id}" class="dl-eta"></span>
        </div>
      </div>
      <div class="dl-pct-big" id="dl-pct-${id}">0%</div>
    </div>
    <div class="dl-progress-track">
      <div class="dl-progress-fill" id="dl-pf-${id}" style="width:0%"></div>
      <div class="dl-progress-dot" id="dl-pd-${id}" style="left:0%"></div>
    </div>
    <div class="dl-active-actions">
      <button class="dl-ctl-btn" id="dl-pause-${id}"><svg viewBox="0 0 24 24" width="14" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
      <button class="dl-ctl-btn danger" id="dl-cancel-${id}" title="Cancel"><svg viewBox="0 0 24 24" width="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
  `;
  container.prepend(el);

  $(`dl-pause-${id}`).addEventListener('click', () => toggleDownloadPause(id));
  $(`dl-cancel-${id}`).addEventListener('click', () => cancelDownload(id));
  syncDownloadButtons(id);
}

function toggleDownloadPause(id) {
  const dl = activeDownloads[id];
  if (!dl || dl.paused === undefined) return;
  if (dl.paused) {
    window.electronAPI.downloadResume(id);
    dl.paused = false;
  } else {
    window.electronAPI.downloadPause(id);
    dl.paused = true;
  }
  syncDownloadButtons(id);
  updateToastProgress(id);
  _refreshDlSummary();
}

function cancelDownload(id) {
  // a cancelled download is not a failed one: close its card instead
  const toast = document.getElementById('toast-' + id);
  if (toast) { toast.dataset.cancelled = '1'; closeToast(toast); }
  window.electronAPI.downloadCancel(id);
  delete activeDownloads[id];
  removeActiveDownloadUI(id);
  updateDlBadge();
  _refreshDlSummary();
  showToast(t('toast.downloadCancelled'));
}

function syncDownloadButtons(id) {
  const dl = activeDownloads[id];
  if (!dl) return;
  const btn = $(`dl-pause-${id}`);
  const fill = $(`dl-pf-${id}`);
  const dot = $(`dl-pd-${id}`);
  const speedEl = $(`dl-speed-${id}`);
  const etaEl = $(`dl-eta-${id}`);
  const item = $(`dl-active-${id}`);
  if (btn) {
    btn.innerHTML = dl.paused
      ? '<svg viewBox="0 0 24 24" width="14" fill="currentColor"><path d="M6 4l14 8-14 8z"/></svg>'
      : '<svg viewBox="0 0 24 24" width="14" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
    btn.title = dl.paused ? wwT('ui.resume') : wwT('ui.pause');
    btn.classList.toggle('is-paused', !!dl.paused);
    btn.disabled = !dl.paused && !dl.canPause; // a paused download can always be resumed
    btn.setAttribute('data-label', dl.paused ? 'resume' : 'pause');
  }
  if (fill) fill.classList.toggle('paused', !!dl.paused);
  if (dot) dot.classList.toggle('paused', !!dl.paused);
  if (item) item.classList.toggle('is-paused', !!dl.paused);
  if (speedEl && dl.paused) speedEl.textContent = 'Wstrzymano';
  if (etaEl) etaEl.textContent = dl.paused ? '' : formatETA(((dl.totalBytes || 0) - (dl.receivedBytes || 0)) / (dl.speed || 0));
}

function updateActiveDownloadUI(id, pct, speed, received, total) {
  const pf = $(`dl-pf-${id}`);
  const dot = $(`dl-pd-${id}`);
  const sp = $(`dl-speed-${id}`);
  const pctEl = $(`dl-pct-${id}`);
  const sz = $(`dl-sz-${id}`);
  const etaEl = $(`dl-eta-${id}`);
  if (pf) pf.style.width = pct + '%';
  if (dot) dot.style.left = `calc(${pct}% - ${pct * 0.06}px)`;
  if (sp && !activeDownloads[id]?.paused) sp.textContent = formatSpeed(speed);
  if (pctEl) pctEl.textContent = pct + '%';
  if (sz) sz.textContent = `${formatBytes(received)} / ${formatBytes(total)}`;
  if (etaEl && speed > 0 && total > 0) etaEl.textContent = formatETA((total - received) / speed);
}

function removeActiveDownloadUI(id) {
  $(`dl-active-${id}`)?.remove();
  _refreshDlSummary();
  if (!panelDownloads.classList.contains('hidden')) renderDownloadsPanel();
}

function renderActiveSection() {
  const container = $('active-downloads');
  const ids = Object.keys(activeDownloads);
  if (ids.length === 0) {
    container.innerHTML = '';
    return;
  }
  ids.forEach(id => { if (!$(`dl-active-${id}`)) renderActiveDownload(id); });
}

function renderDownloadsPanel() {
  renderActiveSection();
  loadDownloadsHistory();
}

async function loadDownloadsHistory() {
  const list = $('downloads-list');
  const history = (await window.electronAPI.downloadsGet()) || [];
  const term = _dlSearchTerm.trim().toLowerCase();
  let filtered = history;
  if (term) filtered = filtered.filter(d => (d.filename || '').toLowerCase().includes(term));
  if (_dlFilter === 'active') filtered = filtered.filter(d => activeDownloads[d.id]);
  if (_dlFilter === 'completed') filtered = filtered.filter(d => !activeDownloads[d.id]);
  const hasActive = Object.keys(activeDownloads).length > 0;

  if (!filtered.length) {
    const emptyText = (history.length === 0)
      ? (hasActive ? '' : wwT('ui.dlNone'))
      : wwT('ui.nothingHere');
    list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('📥')}</div><span>${emptyText}</span></div>`;
    return;
  }

  list.innerHTML = filtered.map(dl => {
    const meta = getFileMeta(dl.filename || '');
    const isActive = !!activeDownloads[dl.id];
    return `
    <div class="dl-history-item" data-path="${esc(dl.savePath)}">
      <div class="dl-file-icon" style="border-color:${meta.color}44;background:${meta.color}12;color:${meta.color}">
        <svg viewBox="0 0 24 24" width="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
        <span class="dl-file-ext">${esc(dl.filename ? dl.filename.split('.').pop().slice(0,4).toUpperCase() : 'FILE')}</span>
      </div>
      <div class="dl-info">
        <div class="dl-name" title="${esc(dl.filename)}">${esc(dl.filename)}${isActive ? ' <span class="dl-badge-active">●</span>' : ''}</div>
        <div class="dl-meta">${formatBytes(dl.size)} · ${timeAgo(dl.date)}${typeof wwIsDangerousFile === 'function' && wwIsDangerousFile(dl.filename) ? ` · <span class="dl-danger">${esc(t('panel.dlDangerShort'))}</span>` : ''}</div>
      </div>
      <div class="dl-actions">
        <button class="dl-act-btn" data-action="open" data-path="${esc(dl.savePath)}" title="${t('panel.dlOpen')}"><svg viewBox="0 0 24 24" width="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/></svg></button>
        <button class="dl-act-btn" data-action="folder" data-path="${esc(dl.savePath)}" title="${t('panel.dlFolder')}"><svg viewBox="0 0 24 24" width="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></button>
        <button class="dl-act-btn danger" data-action="delete" data-id="${esc(dl.id)}" title="${t('panel.dlRemove')}"><svg viewBox="0 0 24 24" width="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg></button>
      </div>
    </div>`;
  }).join('');

  list.querySelectorAll('.dl-history-item').forEach(el => {
    el.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      const action = btn?.dataset.action;
      if (!action) { window.electronAPI.openFile(el.dataset.path); return; }
      const path = btn.dataset.path;
      if (action === 'open') { window.electronAPI.openFile(path); return; }
      if (action === 'folder') { window.electronAPI.showInFolder(path); return; }
      if (action === 'delete') {
        e.stopPropagation();
        window.electronAPI.downloadsDeleteOne(btn.dataset.id);
        el.style.opacity = '0';
        setTimeout(() => loadDownloadsHistory(), 150);
      }
    });
  });
}

$('dl-search').addEventListener('input', (e) => {
  _dlSearchTerm = e.target.value;
  loadDownloadsHistory();
});

document.querySelectorAll('.dl-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.dl-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    _dlFilter = tab.dataset.filter;
    loadDownloadsHistory();
  });
});

$('dl-clear-btn').addEventListener('click', () => {
  if (confirm(t('panel.dlClearConfirm'))) {
    window.electronAPI.downloadsClear();
    loadDownloadsHistory();
    showToast(t('toast.clearedDownloadHistory'));
  }
});

// ===== DOWNLOAD TOAST =====
// One card per download: a file badge inside a progress ring, name, live
// size / speed / time left, pause and cancel. On completion the ring turns
// into a check with a small burst and offers Open / Show in folder.
const DLX_ICONS = {
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.2-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="6.5" width="11" height="11" rx="2.2"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
  open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5h5v5M19 5l-8 8M17 14v4a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5 18V8.5A1.5 1.5 0 0 1 6.5 7H10"/></svg>',
};

function dlxLeft(seconds) {
  if (!seconds || !isFinite(seconds) || seconds < 0) return '';
  let s = Math.max(1, Math.round(seconds));
  if (s < 60) return t('panel.dlLeft', { t: s + ' s' });
  const m = Math.round(s / 60);
  if (m < 60) return t('panel.dlLeft', { t: m + ' min' });
  return t('panel.dlLeft', { t: Math.floor(m / 60) + ' h ' + (m % 60) + ' min' });
}

function dlxCard(id, filename) {
  const meta = getFileMeta(filename || '');
  const ext = filename && filename.includes('.') ? meta.ext.slice(0, 4).toUpperCase() : '';
  const toast = document.createElement('div');
  toast.className = 'dl-toast dlx';
  if (id) toast.id = `toast-${id}`;
  toast.style.setProperty('--ft', meta.color);
  const burst = Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg"></i>`).join('');
  toast.innerHTML = `
    <div class="dlx-ring">
      <svg class="dlx-ring-svg" viewBox="0 0 48 48" aria-hidden="true">
        <circle class="dlx-ring-bg" cx="24" cy="24" r="21"/>
        <circle class="dlx-ring-fg" cx="24" cy="24" r="21" pathLength="100"/>
      </svg>
      <span class="dlx-ext">${ext ? esc(ext) : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>'}</span>
      <svg class="dlx-check" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5.5 12.5l4.2 4.2L18.5 7.8"/></svg>
      <svg class="dlx-cross" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M7.5 7.5l9 9M16.5 7.5l-9 9"/></svg>
      <span class="dlx-burst" aria-hidden="true">${burst}</span>
    </div>
    <div class="dlx-body">
      <div class="dlx-name" title="${esc(filename || '')}">${esc(filename || '')}</div>
      <div class="dlx-meta"><span class="dlx-status"></span><span class="dlx-pct"></span></div>
      <div class="dlx-bar"><i class="dlx-fill"></i></div>
    </div>
    <div class="dlx-actions"><span class="dlx-acts"></span><button class="dlx-btn dlx-hide" title="${esc(t('common.close'))}">${DLX_ICONS.close}</button></div>
    <span class="dlx-timer"></span>`;
  toast.querySelector('.dlx-hide').addEventListener('click', () => closeToast(toast));
  // the countdown bar of a finished card closes it; hovering pauses it (CSS)
  toast.querySelector('.dlx-timer').addEventListener('animationend', () => closeToast(toast));
  $('downloads-toast-container').appendChild(toast);
  return toast;
}

function showDownloadToast(id) {
  const dl = activeDownloads[id];
  if (!dl) return;
  const toast = dlxCard(id, dl.filename);
  toast.dataset.state = 'active';
  const actions = toast.querySelector('.dlx-acts');
  actions.innerHTML = `
    <button class="dlx-btn dlx-pause">${DLX_ICONS.pause}</button>
    <button class="dlx-btn dlx-stop danger" title="${esc(t('common.cancel'))}">${DLX_ICONS.stop}</button>`;
  actions.querySelector('.dlx-pause').addEventListener('click', () => toggleDownloadPause(id));
  actions.querySelector('.dlx-stop').addEventListener('click', () => cancelDownload(id));
  updateToastProgress(id);
}

function closeToast(toast) {
  if (!toast?.isConnected || toast.classList.contains('closing')) return;
  toast.inert = true;
  toast.classList.add('closing');
  afterAnimation(toast, 'toastSlideOut', () => toast.remove());
}

function updateToastProgress(id) {
  const toast = $(`toast-${id}`);
  const dl = activeDownloads[id];
  if (!toast || !dl || toast.dataset.state === 'done' || toast.dataset.state === 'failed') return;
  const received = dl.receivedBytes || 0;
  const total = dl.totalBytes || 0;
  const known = total > 0;
  const pct = known ? Math.min(100, Math.round((received / total) * 100)) : 0;
  toast.dataset.state = dl.paused ? 'paused' : 'active';
  toast.classList.toggle('indeterminate', !known);
  toast.classList.toggle('has-progress', pct > 0);
  toast.style.setProperty('--p', known ? pct : 0);

  let status;
  if (dl.paused) status = t('panel.dlPaused');
  else if (!received) status = t('panel.dlStarting');
  else {
    const size = known ? t('panel.dlOf', { a: formatBytes(received), b: formatBytes(total) }) : formatBytes(received);
    const speed = dl.speed ? formatSpeed(dl.speed) : '';
    const left = known && dl.speed ? dlxLeft((total - received) / dl.speed) : '';
    status = [size, speed, left].filter(Boolean).join(' · ');
  }
  toast.querySelector('.dlx-status').textContent = status;
  toast.querySelector('.dlx-pct').textContent = known ? pct + '%' : '';

  const pause = toast.querySelector('.dlx-pause');
  if (pause) {
    pause.innerHTML = dl.paused ? DLX_ICONS.play : DLX_ICONS.pause;
    pause.title = dl.paused ? t('panel.dlResume') : t('panel.dlPause');
    pause.disabled = !dl.paused && !dl.canPause;
  }
}

function finishToast(id, filename, savePath, totalBytes) {
  const toast = $(`toast-${id}`) || dlxCard(id, filename);
  toast.dataset.state = 'done';
  toast.classList.remove('indeterminate');
  toast.style.setProperty('--p', 100);
  toast.querySelector('.dlx-status').textContent = totalBytes ? t('panel.dlDoneSize', { size: formatBytes(totalBytes) }) : t('panel.doneSub');
  toast.querySelector('.dlx-pct').textContent = '';
  // A program or script: say so before anyone opens it (opening asks again)
  const dangerous = typeof wwIsDangerousFile === 'function' && wwIsDangerousFile(filename);
  toast.classList.toggle('dlx-danger', dangerous);
  if (dangerous) toast.querySelector('.dlx-status').textContent = t('panel.dlDanger');
  const actions = toast.querySelector('.dlx-acts');
  actions.innerHTML = `
    <button class="dlx-open">${DLX_ICONS.open}<span>${esc(t('panel.openNow'))}</span></button>
    <button class="dlx-btn dlx-folder" title="${esc(t('panel.dlFolder'))}">${DLX_ICONS.folder}</button>`;
  actions.querySelector('.dlx-open').addEventListener('click', () => { window.electronAPI.openFile(savePath); closeToast(toast); });
  actions.querySelector('.dlx-folder').addEventListener('click', () => { window.electronAPI.showInFolder(savePath); closeToast(toast); });
  toast.style.setProperty('--life', '9s');
}

function failToast(id) {
  const toast = $(`toast-${id}`);
  if (!toast || toast.dataset.cancelled) return;
  toast.dataset.state = 'failed';
  toast.classList.remove('indeterminate');
  toast.querySelector('.dlx-status').textContent = t('panel.dlFailSub');
  toast.querySelector('.dlx-pct').textContent = '';
  toast.querySelector('.dlx-acts').innerHTML = '';
  toast.style.setProperty('--life', '6s');
}

// ===== WAVEPASS (Password Manager) =====
let _wpUnlocked = false;
let _wpData = [];
let _wpFiltered = [];
let _wpRevealed = {};
let _wpAudit = null; // { counts: { id: leaks }, failed, at } after a password report

async function loadPasswordsPanel() {
  const autoLockSel = $('wp-auto-lock');
  if (autoLockSel) autoLockSel.value = String(settings.wpAutoLock ?? 5);
  const hasPin = await window.electronAPI.passwordsHasPin();
  $('wp-lock-btn').classList.toggle('hidden', !hasPin);

  if (!hasPin) {
    // No PIN set — show setup mode
    $('wp-locked').classList.remove('hidden');
    $('wp-vault').classList.add('hidden');
    $('wp-unlock-error').textContent = '';
    $('wp-lock-icon').textContent = '🔑';
    $('wp-lock-title').textContent = t('wp.welcomeTitle');
    $('wp-lock-sub').textContent = t('wp.welcomeSub');
    $('wp-unlock-input').placeholder = t('wp.createPinPlaceholder');
    $('wp-unlock-input').value = '';
    $('wp-unlock-input').classList.remove('hidden');
    $('wp-unlock-input').focus();
    $('wp-unlock-btn').textContent = t('wp.setPin');
    $('wp-unlock-btn').classList.remove('hidden');
    $('wp-setup-btn').classList.add('hidden');
    return;
  }

  const unlocked = await window.electronAPI.passwordsIsUnlocked();
  _wpUnlocked = unlocked;
  if (unlocked) {
    $('wp-locked').classList.add('hidden');
    $('wp-vault').classList.remove('hidden');
    renderPasswordsList();
  } else {
    $('wp-locked').classList.remove('hidden');
    $('wp-vault').classList.add('hidden');
    $('wp-unlock-error').textContent = '';
    $('wp-lock-icon').textContent = '🔐';
    $('wp-lock-title').textContent = t('wp.lockedTitle');
    $('wp-lock-sub').textContent = t('wp.lockedSub');
    $('wp-unlock-input').placeholder = t('wp.pinPlaceholder');
    $('wp-unlock-input').value = '';
    $('wp-unlock-input').classList.remove('hidden');
    $('wp-unlock-input').focus();
    $('wp-unlock-btn').textContent = t('wp.unlock');
    $('wp-unlock-btn').classList.remove('hidden');
    $('wp-setup-btn').classList.add('hidden');
  }
}

// ===== PASSWORD GENERATOR =====
function generatePassword(length = 16, opts = {}) {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const digits = '0123456789';
  const symbols = '!@#$%^&*()_+-=[]{}|;:,.<>?';
  let chars = upper + lower + digits;
  if (opts.symbols !== false) chars += symbols;
  let pwd = '';
  // Ensure at least one of each type
  pwd += upper[Math.floor(Math.random() * upper.length)];
  pwd += lower[Math.floor(Math.random() * lower.length)];
  pwd += digits[Math.floor(Math.random() * digits.length)];
  if (opts.symbols !== false) pwd += symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = pwd.length; i < length; i++) {
    pwd += chars[Math.floor(Math.random() * chars.length)];
  }
  return pwd.split('').sort(() => Math.random() - 0.5).join('');
}

function passwordStrength(pwd) {
  let score = 0;
  if (pwd.length >= 10) score++;
  if (pwd.length >= 16) score++;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score++;
  if (/\d/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;
  return { label: t(`wp.strength${score}`), score };
}

function updateGeneratedPassword() {
  const len = Math.min(64, Math.max(8, parseInt($('wp-gen-len')?.value || '16', 10)));
  const sym = $('wp-gen-symbols')?.checked !== false;
  const pwd = generatePassword(len, { symbols: sym });
  $('wp-gen-pwd').textContent = pwd;
  const st = passwordStrength(pwd);
  const fill = $('wp-gen-strength-fill');
  if (fill) fill.style.width = Math.round(((st.score + 1) / 6) * 100) + '%';
  const lab = $('wp-gen-strength-label');
  if (lab) lab.textContent = st.label;
  const val = $('wp-gen-len-val');
  if (val) val.textContent = len;
}

$('btn-gen-password')?.addEventListener('click', () => {
  $('wp-gen-result').classList.remove('hidden');
  updateGeneratedPassword();
});

$('wp-gen-len')?.addEventListener('input', updateGeneratedPassword);
$('wp-gen-symbols')?.addEventListener('change', updateGeneratedPassword);

$('wp-gen-copy')?.addEventListener('click', () => {
  const pwd = $('wp-gen-pwd').textContent;
  if (pwd) copySensitive(pwd, wwT('ui.password'));
});

$('wp-gen-close')?.addEventListener('click', () => {
  $('wp-gen-result').classList.add('hidden');
});

function renderPasswordsList() {
  const list = $('wp-list');
  const q = ($('wp-search')?.value || '').toLowerCase();
  const items = q ? _wpFiltered : _wpData;
  if (!items.length) {
    const msg = q ? t('wp.noMatch', { q }) : t('wp.noPasswords');
    list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('🔑')}</div><span>${msg}</span></div>`;
    return;
  }
  list.innerHTML = items.map(p => {
    const host = getHost(p.url);
    const initial = host ? host[0].toUpperCase() : '?';
    const revealed = _wpRevealed[p.id] === true;
    const pwRow = revealed
      ? `<div class="wp-item-password">${esc(p.password)}</div>`
      : `<div class="wp-item-mask">••••••••</div>`;
    const totpRow = p.totp
      ? `<button class="wp-totp" data-action="copy-totp" title="${esc(t('wp.totpCopy'))}"><span class="wp-totp-code">··· ···</span><span class="wp-totp-ring"></span></button>`
      : '';
    const badges = wpIssueTags(p).map(tag => `<span class="wp-tag wp-tag-${tag}">${esc(t('wp.tag_' + tag))}</span>`).join('');
    return `<div class="wp-item" data-id="${esc(p.id)}">
      <div class="wp-item-icon">${initial}</div>
      <div class="wp-item-info">
        <div class="wp-item-site">${esc(host || p.url)}</div>
        <div class="wp-item-username">${esc(p.username || '—')}</div>
        ${pwRow}
        ${badges ? `<div class="wp-tags">${badges}</div>` : ''}
        ${totpRow}
      </div>
      <div class="wp-item-actions">
        <button class="wp-item-btn" data-action="reveal" title="${revealed ? t('wp.hidePassword') : t('wp.showPassword')}">${revealed ? '🙈' : '👁'}</button>
        <button class="wp-item-btn" data-action="copy-user" title="${t('wp.copyUser')}">👤</button>
        <button class="wp-item-btn" data-action="copy-pass" title="${t('wp.copyPwd')}">🔑</button>
        <button class="wp-item-btn" data-action="edit" title="${esc(wwT('ui.editEntry'))}">✏️</button>
        <button class="wp-item-btn danger" data-action="delete" title="${esc(wwT('common.delete'))}">🗑</button>
      </div>
    </div>`;
  }).join('');
  list.querySelectorAll('.wp-item-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const item = btn.closest('.wp-item');
      const entry = _wpData.find(p => p.id === item.dataset.id);
      if (!entry) return;
      const action = btn.dataset.action;
      if (action === 'copy-user') {
        await navigator.clipboard.writeText(entry.username);
        showToast(t('toast.userCopied'));
      } else if (action === 'copy-pass') {
        copySensitive(entry.password, wwT('ui.password'));
      } else if (action === 'reveal') {
        _wpRevealed[entry.id] = !_wpRevealed[entry.id];
        renderPasswordsList();
      } else if (action === 'edit') {
        openPasswordEditor(entry);
      } else if (action === 'delete') {
        if (!confirm(t('wp.deleteConfirm'))) return;
        await window.electronAPI.passwordsDelete(entry.id);
        _wpData = _wpData.filter(p => p.id !== entry.id);
        filterPasswordsList();
        renderPasswordsList();
        showToast(t('toast.passwordRemoved'));
      }
    });
  });
  list.querySelectorAll('.wp-totp').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const entry = _wpData.find(p => p.id === btn.closest('.wp-item').dataset.id);
      const otp = entry && await wwTotp(entry.totp);
      if (otp) copySensitive(otp.code, t('wp.totpLabel'));
    });
  });
  wpTickTotp();
  list.querySelectorAll('.wp-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.wp-item-btn') || e.target.closest('.wp-totp')) return;
      const entry = _wpData.find(p => p.id === el.dataset.id);
      if (entry) openPasswordEditor(entry);
    });
  });
}

// ===== WAVEPASS: 2FA codes =====
// Codes refresh every second while the list is on screen.
async function wpTickTotp() {
  const rows = document.querySelectorAll('#wp-list .wp-totp');
  for (const row of rows) {
    const entry = _wpData.find(p => p.id === row.closest('.wp-item')?.dataset.id);
    const otp = entry && await wwTotp(entry.totp);
    const codeEl = row.querySelector('.wp-totp-code');
    if (!otp) { codeEl.textContent = t('wp.totpInvalid'); row.classList.add('bad'); continue; }
    const half = Math.ceil(otp.code.length / 2);
    codeEl.textContent = otp.code.slice(0, half) + ' ' + otp.code.slice(half);
    row.style.setProperty('--p', (otp.remaining / otp.period).toFixed(3));
    row.classList.toggle('ending', otp.remaining <= 5);
  }
}
setInterval(() => {
  if (_wpUnlocked && activePanel === 'passwords' && document.querySelector('#wp-list .wp-totp')) wpTickTotp();
}, 1000);

// ===== WAVEPASS: password report (leaked, weak, reused) =====
function wpReusedCounts() {
  const seen = new Map();
  _wpData.forEach(p => { if (p.password) seen.set(p.password, (seen.get(p.password) || 0) + 1); });
  return seen;
}
// Issue tags shown on an entry once a report has been run
function wpIssueTags(entry, reused = null) {
  if (!_wpAudit) return [];
  const tags = [];
  if ((_wpAudit.counts[entry.id] || 0) > 0) tags.push('leaked');
  if (wwIsWeakPassword(entry.password)) tags.push('weak');
  if (((reused || wpReusedCounts()).get(entry.password) || 0) > 1) tags.push('reused');
  return tags;
}

async function wpRunAudit() {
  const box = $('wp-report');
  box.classList.remove('hidden');
  box.innerHTML = `<div class="wp-report-loading"><span class="wp-report-spin"></span>${esc(t('wp.reportChecking'))}</div>`;
  let res = { counts: {}, failed: 0 };
  try { res = await window.electronAPI.passwordsAudit(); } catch (_) { res.failed = 1; }
  _wpAudit = { counts: res.counts || {}, failed: res.failed || 0, at: Date.now() };
  renderPasswordReport();
  filterPasswordsList();
  renderPasswordsList();
}

function renderPasswordReport() {
  const box = $('wp-report');
  if (!box || !_wpAudit) return;
  const reused = wpReusedCounts();
  const issues = _wpData.map(p => ({ p, tags: wpIssueTags(p, reused) })).filter(x => x.tags.length);
  const count = tag => issues.filter(x => x.tags.includes(tag)).length;
  const leaked = count('leaked'), weak = count('weak'), dup = count('reused');
  const ok = !issues.length;
  const order = { leaked: 0, weak: 1, reused: 2 };
  issues.sort((a, b) => order[a.tags[0]] - order[b.tags[0]]);
  const title = !_wpData.length ? t('wp.reportEmpty') : ok ? t('wp.reportOk') : tp('wp.reportIssues', issues.length, { n: issues.length });
  box.innerHTML = `
    <div class="wp-report-head">
      <div class="wp-report-badge ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '!'}</div>
      <div class="wp-report-title"><b>${esc(title)}</b><span>${esc(t('wp.reportPrivacy'))}</span></div>
      <button class="wp-report-close" title="${esc(t('wp.close'))}">✕</button>
    </div>
    <div class="wp-report-stats">
      <div class="wp-report-stat ${leaked ? 'leaked' : ''}"><b>${leaked}</b><span>${esc(t('wp.reportLeaked'))}</span></div>
      <div class="wp-report-stat ${weak ? 'weak' : ''}"><b>${weak}</b><span>${esc(t('wp.reportWeak'))}</span></div>
      <div class="wp-report-stat ${dup ? 'reused' : ''}"><b>${dup}</b><span>${esc(t('wp.reportReused'))}</span></div>
    </div>
    ${_wpAudit.failed ? `<div class="wp-report-warn">${esc(t('wp.reportOffline'))}</div>` : ''}
    ${issues.length ? `<div class="wp-report-list">${issues.map(({ p, tags }) => {
      const leaks = _wpAudit.counts[p.id] || 0;
      const why = tags.map(tag => tag === 'leaked'
        ? t('wp.whyLeaked', { n: leaks.toLocaleString(settings.lang === 'en' ? 'en-US' : 'pl-PL') })
        : t('wp.why_' + tag)).join(' · ');
      return `<div class="wp-report-item" data-id="${esc(p.id)}">
        <span class="wp-report-dot ${tags[0]}"></span>
        <div class="wp-report-info"><b>${esc(getHost(p.url) || p.url)}</b><span>${esc(p.username || '—')}</span><em>${esc(why)}</em></div>
        <button class="wp-report-fix" data-act="site" title="${esc(t('wp.reportOpenSite'))}">${esc(t('wp.reportChange'))}</button>
      </div>`;
    }).join('')}</div>` : ''}`;
  box.querySelector('.wp-report-close').addEventListener('click', () => box.classList.add('hidden'));
  box.querySelectorAll('.wp-report-item').forEach(row => {
    const entry = _wpData.find(p => p.id === row.dataset.id);
    if (!entry) return;
    row.querySelector('.wp-report-fix').addEventListener('click', (e) => {
      e.stopPropagation();
      createTab(entry.url);
      showToast(t('wp.reportChangeHint'));
    });
    row.addEventListener('click', () => openPasswordEditor(entry));
  });
}

$('wp-report-btn')?.addEventListener('click', () => {
  const box = $('wp-report');
  if (!box.classList.contains('hidden') && _wpAudit) { box.classList.add('hidden'); return; }
  wpRunAudit();
});

// ===== COMMAND PALETTE (Ctrl+K) =====
// A command's texts are read when the palette is drawn, so they follow the language.
function cmdDef(id, cat, rest) {
  return Object.defineProperties(rest, {
    name: { get: () => t('cmd.' + id), enumerable: true },
    desc: { get: () => t('cmd.' + id + 'D'), enumerable: true },
    cat: { get: () => t('cmd.cat.' + cat), enumerable: true },
  });
}
const CMD_COMMANDS = [
  cmdDef('newTab', 'tabs', { icon: '➕', shortcut: 'Ctrl+T', action: () => createTab() }),
  cmdDef('closeTab', 'tabs', { icon: '❌', shortcut: 'Ctrl+W', action: () => closeTab(activeTabId) }),
  cmdDef('reopenTab', 'tabs', { icon: '♻️', shortcut: 'Ctrl+Shift+T', action: () => reopenClosedTab() }),
  cmdDef('nextTab', 'tabs', { icon: '➡️', shortcut: 'Ctrl+Tab', action: () => { const i = tabs.findIndex(t => t.id === activeTabId); if (tabs[i + 1]) switchTab(tabs[i + 1].id); else if (tabs[0]) switchTab(tabs[0].id); } }),
  cmdDef('prevTab', 'tabs', { icon: '⬅️', shortcut: 'Ctrl+Shift+Tab', action: () => { const i = tabs.findIndex(t => t.id === activeTabId); if (tabs[i - 1]) switchTab(tabs[i - 1].id); else if (tabs[tabs.length - 1]) switchTab(tabs[tabs.length - 1].id); } }),
  cmdDef('pinTab', 'tabs', { icon: '📌', action: () => { const t = tabs.find(t => t.id === activeTabId); if (t) pinTab(t.id); } }),

  cmdDef('back', 'navigate', { icon: '◀️', shortcut: 'Alt+←', action: () => btnBack.click() }),
  cmdDef('forward', 'navigate', { icon: '▶️', shortcut: 'Alt+→', action: () => btnForward.click() }),
  cmdDef('reload', 'navigate', { icon: '🔄', shortcut: 'Ctrl+R', action: () => btnReload.click() }),
  cmdDef('home', 'navigate', { icon: '🏠', action: () => goHome() }),
  cmdDef('addressBar', 'navigate', { icon: '🔗', shortcut: 'Ctrl+L', action: () => { urlBar.focus(); urlBar.select(); } }),

  cmdDef('zoomIn', 'view', { icon: '🔍', shortcut: 'Ctrl++', action: () => setZoom(0.1) }),
  cmdDef('zoomOut', 'view', { icon: '🔎', shortcut: 'Ctrl+-', action: () => setZoom(-0.1) }),
  cmdDef('zoomReset', 'view', { icon: '1️⃣', shortcut: 'Ctrl+0', action: () => { const t = tabs.find(t => t.id === activeTabId); if (t?.webview) { t.zoom = 1; t.webview.setZoomFactor(1); if (typeof wwDaily !== 'undefined') wwDaily.zoomRemember(t); } } }),
  cmdDef('fullscreen', 'view', { icon: '⛶', shortcut: 'F11', action: () => toggleFullscreen() }),
  cmdDef('verticalTabs', 'view', { icon: '📐', action: () => toggleVerticalTabs() }),
  cmdDef('bookmarksBar', 'view', { icon: '🔖', action: () => toggleBookmarksBar() }),
  cmdDef('find', 'view', { icon: '🔎', shortcut: 'Ctrl+F', action: () => openFindBar() }),
  cmdDef('viewSource', 'view', { icon: '📄', shortcut: 'Ctrl+U', action: () => showTabSource() }),
  cmdDef('screenshot', 'view', { icon: '📸', shortcut: 'Ctrl+Shift+S', action: () => takeScreenshot() }),
  cmdDef('screenshotArea', 'view', { icon: '🖼️', action: () => startRegionScreenshot() }),
  cmdDef('screenshotFull', 'view', { icon: '📄', action: () => takeFullPageScreenshot() }),
  cmdDef('pip', 'view', { icon: '📺', action: () => togglePiP() }),

  cmdDef('downloads', 'panels', { icon: '⬇️', shortcut: 'Ctrl+J', action: () => openPanel('downloads') }),
  cmdDef('history', 'panels', { icon: '📜', shortcut: 'Ctrl+H', action: () => openPanel('history') }),
  cmdDef('bookmarks', 'panels', { icon: '🔖', shortcut: 'Ctrl+B', action: () => openPanel('bookmarks') }),
  cmdDef('passwords', 'panels', { icon: '🔑', shortcut: 'Ctrl+Shift+P', action: () => openPanel('passwords') }),
  cmdDef('notes', 'panels', { icon: '📝', shortcut: 'Ctrl+M', action: () => openPanel('notes') }),
  cmdDef('settings', 'panels', { icon: '⚙️', action: () => openPanel('settings') }),
  cmdDef('ai', 'panels', { icon: '🤖', shortcut: 'Ctrl+I', action: () => openPanel('ai-sidebar') }),
  cmdDef('scripts', 'panels', { icon: '📜', action: () => openPanel('scripts') }),
  cmdDef('lyrics', 'panels', { icon: '🎤', action: () => openPanel('lyrics') }),
  cmdDef('lyricsFull', 'panels', { icon: '🎤', action: () => window.wwLyricsFull && window.wwLyricsFull(true) }),
  cmdDef('clipboard', 'panels', { icon: '📋', action: () => { openPanel('clipboard'); renderClipboardPanel(); } }),
  cmdDef('sessions', 'panels', { icon: '📑', shortcut: 'Ctrl+Shift+E', action: () => openPanel('sessions') }),
  cmdDef('extensions', 'panels', { icon: '🧩', shortcut: 'Ctrl+Shift+X', action: () => openPanel('extensions') }),
  cmdDef('perf', 'panels', { icon: '📊', action: () => { openPanel('perf'); renderPerfPanel(); } }),
  cmdDef('adblock', 'panels', { icon: '🛡', action: () => openPanel('adblock') }),

  cmdDef('darkMode', 'features', { icon: '🌙', shortcut: 'Ctrl+Shift+D', action: () => { settings.darkMode = !settings.darkMode; tabs.forEach(t => { if (settings.darkMode) applyDarkMode(t.webview, getHost(t.url)); else removeDarkMode(t.webview); }); $('setting-dark-mode').checked = settings.darkMode; saveSettings(); showToast(t('toast.darkGlobal') + (settings.darkMode ? ' ✓' : ' ✗')); } }),
  cmdDef('reader', 'features', { icon: '📖', shortcut: 'Ctrl+Shift+R', action: () => toggleReaderMode() }),
  cmdDef('translate', 'features', { icon: '🌐', action: async () => { const lang = await wwPrompt(wwT('ui.translatePrompt'), 'pl'); if (lang) translatePage(lang); } }),
  cmdDef('clearData', 'features', { icon: '🗑', action: () => clearBrowsingData() }),
  cmdDef('incognito', 'features', { icon: '🕵', shortcut: 'Ctrl+Shift+N', action: () => createIncognitoTab() }),
  cmdDef('devtools', 'features', { icon: '🔧', shortcut: 'F12', action: () => toggleDevTools() }),
  cmdDef('muteAll', 'features', { icon: '🔇', shortcut: 'Ctrl+Shift+M', action: () => { const anyMuted = tabs.some(t => t.muted); muteAllTabs(!anyMuted); } }),
  cmdDef('lockPasswords', 'features', { icon: '🔒', action: () => lockPasswords() }),
  cmdDef('split', 'features', { icon: '🖥️', shortcut: 'Ctrl+Shift+2', action: () => toggleSplit() }),
  cmdDef('sendPhone', 'features', { icon: '📱', action: () => { const t = tabs.find(t => t.id === activeTabId); if (t?.url) renderQR(t.url); } }),
  cmdDef('clearClipboard', 'features', { icon: '🧹', action: () => { if (confirm(t('toast.clipboardClearConfirm'))) { window.electronAPI.clipboardClear(true); renderClipboardPanel(); } } }),
  cmdDef('clearDownloads', 'features', { icon: '🧹', action: () => { if (confirm(t('panel.dlClearConfirm'))) { window.electronAPI.downloadsClear(); loadDownloadsHistory(); showToast(t('toast.clearedDownloadHistory')); } } }),
  cmdDef('newNote', 'panels', { icon: '✏️', action: () => { openPanel('notes'); $('notes-new-btn')?.click(); } }),
];

let _cmdIdx = 0;
let _cmdFiltered = [];

// Lock WavePass vault (used by command palette)
async function lockPasswords() {
  await window.electronAPI.passwordsLock();
  showVaultLocked();
}

function openCommandPalette() {
  const el = $('cmd-palette');
  const input = $('cmd-input');
  el.classList.remove('hidden');
  input.value = '';
  input.focus();
  _cmdIdx = 0;
  filterCommands('');
}
function closeCommandPalette() {
  $('cmd-palette').classList.add('hidden');
}
function filterCommands(q) {
  const list = $('cmd-results');
  q = q.toLowerCase().trim();
  _cmdFiltered = q ? CMD_COMMANDS.filter(c =>
    c.name.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q) || c.cat.toLowerCase().includes(q)
  ) : CMD_COMMANDS.slice();
  _cmdIdx = 0;

  let html = '';
  let lastCat = '';
  _cmdFiltered.forEach((cmd, i) => {
    if (cmd.cat !== lastCat) {
      lastCat = cmd.cat;
      html += `<div class="cmd-category">${esc(cmd.cat)}</div>`;
    }
    html += `<div class="cmd-item${i === 0 ? ' selected' : ''}" data-idx="${i}">
      <div class="cmd-item-icon">${wwIconHtml(cmd.icon)}</div>
      <div class="cmd-item-info">
        <div class="cmd-item-name">${esc(cmd.name)}</div>
        <div class="cmd-item-desc">${esc(cmd.desc)}</div>
      </div>
      ${cmd.shortcut && (!window.wwKeys || window.wwKeys.label(cmd.shortcut)) ? `<span class="cmd-item-shortcut">${esc(window.wwKeys ? window.wwKeys.label(cmd.shortcut) : cmd.shortcut)}</span>` : ''}
    </div>`;
  });
  list.innerHTML = html;
  list.querySelectorAll('.cmd-item').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.idx);
      closeCommandPalette();
      _cmdFiltered[idx]?.action();
    });
  });
}
function moveCmd(delta) {
  const items = $('cmd-results')?.querySelectorAll('.cmd-item') || [];
  if (!items.length) return;
  items[_cmdIdx]?.classList.remove('selected');
  _cmdIdx = (_cmdIdx + delta + items.length) % items.length;
  items[_cmdIdx]?.classList.add('selected');
  items[_cmdIdx]?.scrollIntoView({ block: 'nearest' });
}

$('cmd-input')?.addEventListener('input', e => filterCommands(e.target.value));
$('cmd-input')?.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveCmd(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveCmd(-1); }
  else if (e.key === 'Enter') { e.preventDefault(); closeCommandPalette(); _cmdFiltered[_cmdIdx]?.action(); }
  else if (e.key === 'Escape') { closeCommandPalette(); }
});
$('.cmd-backdrop')?.addEventListener('click', closeCommandPalette);

// ===== QUICK SWITCHER (Ctrl+Tab) =====
let _qsActive = false;
let _qsIdx = 0;
let _qsList = [];

function openQuickSwitcher() {
  _qsActive = true;
  // Only the current workspace's tabs
  _qsList = typeof wsVisibleTabs === 'function' ? wsVisibleTabs() : [...tabs];
  _qsIdx = Math.max(0, _qsList.findIndex(t => t.id === activeTabId));
  renderQuickSwitcher();
  $('quick-switcher')?.classList.remove('hidden');
}
function closeQuickSwitcher() {
  _qsActive = false;
  $('quick-switcher')?.classList.add('hidden');
}
function renderQuickSwitcher() {
  const list = $('qs-list');
  if (!list) return;
  list.innerHTML = _qsList.map((t, i) => `
    <div class="qs-item${i === _qsIdx ? ' active' : ''}" data-idx="${i}">
      <img class="qs-favicon" src="${esc(t.favicon || defaultFavicon())}" onerror="this.onerror=null;this.src=defaultFavicon()" />
      <div class="qs-info">
        <div class="qs-title">${esc(t.title || wwT('ui.newTab', null, 'Nowa karta'))}</div>
        <div class="qs-url">${esc(t.url || 'about:blank')}</div>
      </div>
    </div>
  `).join('');
  list.querySelectorAll('.qs-item').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.idx);
      closeQuickSwitcher();
      if (_qsList[idx]) switchTab(_qsList[idx].id);
    });
  });
}

// ===== VERTICAL TABS =====
function toggleVerticalTabs() {
  document.body.classList.toggle('vertical-tabs');
  $('tabsbar')?.classList.toggle('vertical-mode');
  const btn = $('btn-vertical-tabs');
  if (btn) btn.classList.toggle('active');
  localStorage.setItem('ww_vertical_tabs', document.body.classList.contains('vertical-tabs') ? '1' : '');
}

// ===== TAB GROUPS =====
const GROUP_COLORS = ['#ff1a35','#ff4444','#ff8800','#ffcc00','#00d4a0','#00a8ff','#6c63ff','#cc44ff','#ff44aa','#888888'];
let _groupMenuOpen = false;

function showGroupMenu(tabId, x, y) {
  closeGroupMenu();
  const tab = tabs.find(t => t.id === tabId);
  if (!tab) return;

  const menu = document.createElement('div');
  menu.className = 'group-menu';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  menu.innerHTML = `
    <div class="group-menu-item" data-action="none">${esc(wwT('ui.groupNone'))}</div>
    <div class="group-menu-item" data-action="new">${esc(wwT('ui.groupNew'))}</div>
    <div style="display:flex;gap:4px;padding:6px 10px;flex-wrap:wrap;">
      ${GROUP_COLORS.map(c => `<div class="group-color-dot" style="background:${c}" data-color="${c}"></div>`).join('')}
    </div>
  `;
  document.body.appendChild(menu);
  _groupMenuOpen = true;

  menu.querySelector('[data-action="none"]').addEventListener('click', () => { tab.group = ''; closeGroupMenu(); updateTabGroups(); });
  menu.querySelector('[data-action="new"]').addEventListener('click', async () => {
    const name = await wwPrompt(t('ctxMenu.groupNamePrompt'), t('ctxMenu.group'));
    if (name) { tab.group = name; tab.groupColor = GROUP_COLORS[Math.floor(Math.random() * GROUP_COLORS.length)]; closeGroupMenu(); updateTabGroups(); }
  });
  menu.querySelectorAll('.group-color-dot').forEach(dot => {
    dot.addEventListener('click', () => {
      if (!tab.group) { tab.group = wwT('ui.group'); }
      tab.groupColor = dot.dataset.color;
      closeGroupMenu();
      updateTabGroups();
    });
  });
}
function closeGroupMenu() {
  document.querySelectorAll('.group-menu').forEach(m => m.remove());
  _groupMenuOpen = false;
}
function updateTabGroups() {
  const bar = $('tab-group-bar');
  if (!bar) return;
  const groups = {};
  tabs.forEach(t => {
    if (t.group && (typeof wsIsVisible !== 'function' || wsIsVisible(t))) {
      if (!groups[t.group]) groups[t.group] = { color: t.groupColor || '#888', count: 0 };
      groups[t.group].count++;
    }
  });
  bar.innerHTML = Object.entries(groups).map(([name, g]) => `
    <div class="tab-group-pill" data-group="${esc(name)}">
      <div class="group-dot" style="background:${g.color}"></div>
      <span>${esc(name)}</span>
      <span class="group-count">${g.count}</span>
    </div>
  `).join('');

  // Color tabs in DOM
  tabs.forEach(t => {
    const el = document.querySelector(`[data-tab-id="${t.id}"]`);
    if (el && t.group) {
      el.style.borderTopColor = t.groupColor || 'transparent';
    }
  });
  if (typeof groupsApply === 'function') groupsApply();
}

// ===== WEATHER WIDGET =====
// Weather comes from Open-Meteo (no key needed). A chosen city is looked up
// by name; without one the location is estimated from the network address.
const WEATHER_CODES = {
  0: 'clear', 1: 'mostlyClear', 2: 'partlyCloudy', 3: 'overcast', 45: 'fog', 48: 'fog',
  51: 'drizzle', 53: 'drizzle', 55: 'drizzle', 56: 'drizzle', 57: 'drizzle',
  61: 'rain', 63: 'rain', 65: 'heavyRain', 66: 'freezingRain', 67: 'freezingRain',
  71: 'snow', 73: 'snow', 75: 'heavySnow', 77: 'snow', 80: 'showers', 81: 'showers', 82: 'heavyRain',
  85: 'snow', 86: 'heavySnow', 95: 'storm', 96: 'storm', 99: 'storm',
};
let _weatherPlace = null; // { key, lat, lon, name }

async function weatherJson(url) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  return resp.json();
}

async function weatherPlace(city) {
  const key = city.toLowerCase();
  if (_weatherPlace && _weatherPlace.key === key) return _weatherPlace;
  let place = null;
  if (city) {
    const data = await weatherJson('https://geocoding-api.open-meteo.com/v1/search?count=1&language=' + (LANG === 'en' ? 'en' : 'pl') + '&name=' + encodeURIComponent(city));
    const hit = data.results && data.results[0];
    if (hit) place = { lat: hit.latitude, lon: hit.longitude, name: [hit.name, hit.admin1].filter(Boolean).join(', ') };
  } else {
    const data = await weatherJson('https://ipwho.is/?fields=success,city,region,latitude,longitude');
    if (data.success) place = { lat: data.latitude, lon: data.longitude, name: [data.city, data.region].filter(Boolean).join(', ') };
  }
  if (place) _weatherPlace = { key, ...place };
  return place;
}

async function loadWeatherWidget() {
  const w = document.querySelector('#newtop-widgets .widget-weather');
  if (!w || wwLook.hidden('weather')) return;
  const sub = w.querySelector('.widget-sub');
  const fail = key => {
    w.querySelector('.widget-value').textContent = '--°C';
    // Stops the locale refresh from putting "Loading…" back
    sub.dataset.i18n = 'startpage.' + key;
    sub.textContent = t('startpage.' + key);
  };
  try {
    const city = (settings.weatherCity || '').trim();
    const place = await weatherPlace(city);
    if (!place) { fail(city ? 'weatherNoCity' : 'weatherNoPlace'); return; }
    const data = await weatherJson('https://api.open-meteo.com/v1/forecast?current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code'
      + '&latitude=' + encodeURIComponent(place.lat) + '&longitude=' + encodeURIComponent(place.lon));
    const cur = data.current;
    if (!cur || typeof cur.temperature_2m !== 'number') { fail('weatherError'); return; }
    const desc = t('weather.' + (WEATHER_CODES[cur.weather_code] || 'unknown'));
    w.querySelector('.widget-value').textContent = Math.round(cur.temperature_2m) + '°C';
    delete sub.dataset.i18n;
    sub.textContent = [place.name, desc].filter(Boolean).join(' · ')
;
    const stats = document.createElement('span');
    stats.className = 'widget-stats';
    stats.innerHTML = `<i>${wwSvg('drop')}${Math.round(cur.relative_humidity_2m)}%</i><i>${wwSvg('wind')}${Math.round(cur.wind_speed_10m)} km/h</i>`;
    sub.appendChild(stats);
    const label = $('weather-city-label');
    if (label) {
      label.innerHTML = wwSvg(city ? 'location' : 'globe');
      label.title = place.name || city;
    }
  } catch (_) {
    fail('weatherError');
  }
}

// Refresh dynamic start-page content when the UI language changes
window.addEventListener('i18n-applied', () => {
  try { renderTopSites(); } catch (_) {}
  try { renderNewtabQuote(); } catch (_) {}
  try {
    const weatherValue = document.querySelector('#newtop-widgets .widget-weather .widget-value');
    if (weatherValue && weatherValue.textContent !== '--°C') loadWeatherWidget();
  } catch (_) {}
});

function showWeatherCityInput() {
  const box = document.querySelector('.widget-city-input');
  const input = $('weather-city-input');
  if (!box || !input) return;
  box.classList.remove('hidden');
  input.value = settings.weatherCity || '';
  input.focus();
  input.select();
}

function applyWeatherCity() {
  const input = $('weather-city-input');
  const box = document.querySelector('.widget-city-input');
  if (!input || !box) return;
  const city = input.value.trim();
  if (city) {
    settings.weatherCity = city;
    window.electronAPI.settingsSet(settings);
    showToast(t('toast.weatherSet') + ': ' + city);
  } else {
    delete settings.weatherCity;
    window.electronAPI.settingsSet(settings);
    showToast(t('toast.weatherAuto'));
    $('weather-city-label').innerHTML = wwSvg('globe');
  }
  box.classList.add('hidden');
  loadWeatherWidget();
}

$('weather-city-label')?.addEventListener('click', (e) => {
  e.stopPropagation();
  showWeatherCityInput();
});
$('weather-city-ok')?.addEventListener('click', applyWeatherCity);
$('weather-city-input')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') applyWeatherCity();
  if (e.key === 'Escape') document.querySelector('.widget-city-input')?.classList.add('hidden');
});
$('weather-city-input')?.addEventListener('blur', (e) => {
  setTimeout(() => {
    if (!document.querySelector('.widget-city-input')?.contains(document.activeElement)) {
      document.querySelector('.widget-city-input')?.classList.add('hidden');
    }
  }, 120);
});

// ===== SEARCH HISTORY =====
function siteFavicon(url) {
  const host = getHost(url);
  if (!host) return '';
  return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=64';
}
function renderSearchHistory() {
  const list = $('newtab-recent-list');
  if (!list) return;
  const history = JSON.parse(localStorage.getItem('ww_search_history') || '[]');
  const section = $('newtab-recent');
  if (section) section.hidden = !history.length;
  if (!history.length) { list.innerHTML = ''; return; }
  list.innerHTML = history.slice(0, 6).map(h => {
    const host = getHost(h.url);
    const known = WW_BLANK_TITLES.has(h.title) ? '' : h.title;
    const initial = (known || host || '?').trim().charAt(0).toUpperCase() || '🌐';
    const title = (known || h.url || '').replace(/^(https?:\/\/)/i, '').replace(/\/$/, '');
    return `
      <div class="newtab-recent-item" role="button" tabindex="0" data-url="${esc(h.url)}" title="${esc(known || title)}" data-initial="${esc(initial)}">
        <div class="newtab-recent-card">
          <img class="newtab-recent-fav" alt="" src="${esc(siteFavicon(h.url))}" onerror="this.style.display='none';this.parentNode.querySelector('.newtab-recent-initial').style.display='flex'">
          <span class="newtab-recent-initial">${esc(initial)}</span>
          <span class="newtab-recent-host">${esc(host || title)}</span>
          <span class="newtab-recent-title">${esc(title.length > 46 ? title.slice(0, 45) + '…' : title)}</span>
        </div>
        <span class="newtab-recent-x" title="${t('common.removeFromList')}">✕</span>
      </div>`;
  }).join('');
  list.querySelectorAll('.newtab-recent-item').forEach(el => {
    const url = el.dataset.url;
    el.addEventListener('click', (e) => {
      if (e.target.closest('.newtab-recent-x')) return; // let remove handler own it
      navigate(url);
    });
    el.addEventListener('auxclick', (e) => {
      if (e.button === 1) {
        e.preventDefault();
        const activeBefore = activeTabId;
        const id = createTab(url);
        if (id && activeBefore !== undefined) switchTab(activeBefore);
      }
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(url); }
    });
    el.querySelector('.newtab-recent-x')?.addEventListener('click', (e) => {
      e.stopPropagation();
      let hist = JSON.parse(localStorage.getItem('ww_search_history') || '[]');
      hist = hist.filter(x => x.url !== url);
      localStorage.setItem('ww_search_history', JSON.stringify(hist));
      renderSearchHistory();
      showToast(t('toast.recentRemoved'));
    });
  });
}
function saveSearchHistory(url, title) {
  if (!url || url === 'about:blank' || url.startsWith('chrome://')) return;
  let history = JSON.parse(localStorage.getItem('ww_search_history') || '[]');
  history = history.filter(h => h.url !== url);
  history.unshift({ url, title: title || url, time: Date.now() });
  if (history.length > 12) history.length = 12;
localStorage.setItem('ww_search_history', JSON.stringify(history));
}

function getHost(url) {
  try { return new URL(url).hostname.replace('www.', ''); } catch (_) { return ''; }
}

const WP_USER_SEL = 'input[type="email"], input[autocomplete="username"], input[autocomplete="email"], input[name="email" i], input[name="login" i], input[name="username" i], input[name="user" i], input[id*="user" i], input[id*="login" i], input[type="text"][autocomplete="username"]';
const WP_PASS_SEL = 'input[type="password"], input[autocomplete="current-password"]';

function filterPasswordsList() {
  const q = ($('wp-search')?.value || '').toLowerCase();
  if (!q) { _wpFiltered = []; return; }
  _wpFiltered = _wpData.filter(p => {
    const host = getHost(p.url);
    return host.includes(q) || p.username.toLowerCase().includes(q) || p.url.toLowerCase().includes(q);
  });
}

// Save password prompt
async function showSavePasswordPrompt(webview, url, username, password) {
  const hasPin = await window.electronAPI.passwordsHasPin();
  if (!hasPin) return;
  const unlocked = await window.electronAPI.passwordsIsUnlocked();
  if (!unlocked) return;
  const existing = await window.electronAPI.passwordsGetForUrl(url);
  const sameUser = existing.find(e => e.username === username);
  if (sameUser && sameUser.password === password) return; // unchanged
  if (localStorage.getItem('wp_never_' + getHost(url))) return; // user chose "Never" for this site

  const el = $('wp-save-prompt');
  $('wp-save-prompt-url').textContent = getHost(url) || url;
  $('wp-save-prompt-title').textContent = sameUser ? t('wp.updatePrompt') : t('wp.savePrompt');
  el.classList.remove('hidden');

  const cleanup = () => { el.classList.add('hidden'); };
  $('wp-save-prompt-save').onclick = async () => {
    await window.electronAPI.passwordsSave({ url, username, password });
    _wpData = await window.electronAPI.passwordsGetAll();
    filterPasswordsList();
    if (activePanel === 'passwords') renderPasswordsList();
    showToast(sameUser ? t('wp.updated') : t('wp.saved'));
    cleanup();
  };
  $('wp-save-prompt-ignore').onclick = () => {
    localStorage.setItem('wp_never_' + getHost(url), '1');
    cleanup();
  };
  $('wp-save-prompt-close').onclick = cleanup;
}

// Autofill: inject credentials into login form
async function autofillPasswords(webview, url) {
  const hasPin = await window.electronAPI.passwordsHasPin();
  if (!hasPin) return;
  const unlocked = await window.electronAPI.passwordsIsUnlocked();
  if (!unlocked) return;
  const creds = await window.electronAPI.passwordsGetForUrl(url);
  if (!creds.length) return;

  // 2FA step: one saved login for this site with a 2FA key -> fill the
  // one-time-code field if the page shows one
  const withTotp = creds.filter(c => c.totp);
  if (withTotp.length === 1) {
    const otp = await wwTotp(withTotp[0].totp);
    if (otp && otp.remaining >= 3) {
      webview.executeJavaScript(`
        (function(code){
          const sel = 'input[autocomplete="one-time-code"], input[name*="otp" i], input[id*="otp" i], input[name*="totp" i], input[id*="totp" i], input[name*="2fa" i], input[id*="2fa" i], input[name*="mfa" i], input[name*="twofactor" i]';
          const okType = el => ['text', 'tel', 'number', ''].includes(el.type) || (el.type === 'password' && el.autocomplete === 'one-time-code');
          const f = Array.from(document.querySelectorAll(sel)).find(el =>
            okType(el) && !el.value && !el.disabled && !el.readOnly && el.offsetParent !== null &&
            !(el.maxLength > 0 && el.maxLength < code.length));
          if (!f) return false;
          f.focus();
          f.value = code;
          f.dispatchEvent(new Event('input', {bubbles:true}));
          f.dispatchEvent(new Event('change', {bubbles:true}));
          return true;
        })(${JSON.stringify(otp.code)});
      `).then(filled => { if (filled) showToast(t('wp.totpFilled')); }).catch(() => {});
    }
  }

  function inject(cred) {
    webview.executeJavaScript(`
      (function(){
        const u = document.querySelector('${WP_USER_SEL}');
        const p = document.querySelector('${WP_PASS_SEL}');
        if (u && p) {
          u.value = ${JSON.stringify(cred.username)};
          p.value = ${JSON.stringify(cred.password)};
          u.dispatchEvent(new Event('input', {bubbles:true}));
          p.dispatchEvent(new Event('input', {bubbles:true}));
          u.dispatchEvent(new Event('change', {bubbles:true}));
          p.dispatchEvent(new Event('change', {bubbles:true}));
        }
      })();
    `);
  }

  if (creds.length === 1) {
    inject(creds[0]);
  } else {
    // Multiple credentials — show picker toast
    const t = showUpdateToast(`
      <div style="display:flex;flex-direction:column;gap:8px;width:100%;">
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="width:28px;height:28px;border-radius:8px;background:var(--bg-4);display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:14px;">🔑</div>
          <span style="font-weight:500;color:var(--text-1);font-size:13px;">Znaleziono ${creds.length} kont</span>
        </div>
        ${creds.map((c, i) => `
          <button class="wp-pick-btn" data-idx="${i}" style="
            display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border:1px solid var(--border);
            border-radius:var(--r-sm);background:var(--bg-3);color:var(--text-1);cursor:pointer;text-align:left;
            transition:background 0.15s,border-color 0.15s;
          ">
            <div style="width:24px;height:24px;border-radius:6px;background:var(--accent);display:flex;align-items:center;justify-content:center;font-size:11px;color:#fff;font-weight:600;">${esc(c.username[0] || '?')}</div>
            <div style="display:flex;flex-direction:column;">
              <span style="font-size:12px;font-weight:500;">${esc(c.username)}</span>
            </div>
          </button>
        `).join('')}
      </div>
    `, 10000);
    t.querySelectorAll('.wp-pick-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        inject(creds[idx]);
        t.remove();
      });
    });
  }
}

function wpPinEnter(ev) {
  if (ev.key === 'Enter') { ev.preventDefault(); $('wp-unlock-btn').click(); }
}
$('wp-unlock-input').addEventListener('keydown', wpPinEnter);

$('wp-unlock-btn').addEventListener('click', async () => {
  const pin = $('wp-unlock-input').value;
  if (!pin || !/^\d{4,6}$/.test(pin)) { $('wp-unlock-error').textContent = t('wp.pinInvalid'); wpShake(); return; }

  const hasPin = await window.electronAPI.passwordsHasPin();
  if (!hasPin) {
    // Setup mode
    const confirm = $('wp-unlock-confirm')?.value || '';
    if (!confirm) {
      // Show confirm field on first click
      // Add confirm field
      if (!$('wp-unlock-confirm')) {
        const confirmEl = document.createElement('input');
        confirmEl.type = 'password';
        confirmEl.id = 'wp-unlock-confirm';
        confirmEl.className = 'wp-pin-input';
        confirmEl.placeholder = t('wp.confirmPinPlaceholder');
        confirmEl.maxLength = 6;
        confirmEl.autocomplete = 'off';
        confirmEl.style.marginTop = '8px';
        confirmEl.addEventListener('keydown', wpPinEnter);
        $('wp-unlock-input').parentNode.insertBefore(confirmEl, $('wp-unlock-error'));
        confirmEl.focus();
      }
      $('wp-unlock-error').textContent = t('wp.confirmPinSub');
      $('wp-unlock-btn').textContent = t('wp.confirm');
      return;
    }
    if (pin !== confirm) { $('wp-unlock-error').textContent = t('wp.pinsMismatch'); $('wp-unlock-confirm').value = ''; wpShake(); return; }
    await window.electronAPI.passwordsSetPin(pin);
    _wpUnlocked = true;
    _wpData = [];
    $('wp-locked').classList.add('hidden');
    $('wp-vault').classList.remove('hidden');
    $('wp-lock-btn').classList.remove('hidden');
    $('wp-unlock-confirm')?.remove();
    renderPasswordsList();
    showToast(t('toast.wavepassReady'));
    return;
  }

  // Unlock mode
  const ok = await window.electronAPI.passwordsCheckPin(pin);
  if (!ok) {
    $('wp-unlock-error').textContent = t('wp.wrongPin');
    $('wp-unlock-input').value = '';
    wpShake();
    return;
  }
  _wpUnlocked = true;
  _wpData = await window.electronAPI.passwordsGetAll();
  $('wp-locked').classList.add('hidden');
  $('wp-vault').classList.remove('hidden');
  $('wp-search')?.focus();
  renderPasswordsList();
});

$('wp-lock-btn').addEventListener('click', async () => {
  await window.electronAPI.passwordsLock();
  showVaultLocked();
});

function showVaultLocked() {
  _wpUnlocked = false;
  const vault = $('wp-vault');
  const locked = $('wp-locked');
  if (vault) vault.classList.add('hidden');
  if (locked) locked.classList.remove('hidden');
  const err = $('wp-unlock-error');
  if (err) err.textContent = '';
  $('wp-unlock-input').value = '';
  $('wp-unlock-input').placeholder = t('wp.pinPlaceholder');
  $('wp-unlock-input').classList.remove('hidden');
  $('wp-unlock-btn').textContent = t('wp.unlock');
  $('wp-unlock-btn').classList.remove('hidden');
  $('wp-lock-icon').textContent = '🔐';
  $('wp-lock-title').textContent = t('wp.lockedTitle');
  $('wp-lock-sub').textContent = t('wp.lockedSub');
  $('wp-unlock-confirm')?.remove();
  _wpAudit = null;
  $('wp-report')?.classList.add('hidden');
}

function wpShake() {
  const c = $('wp-locked');
  if (!c) return;
  c.classList.remove('wp-pin-shake');
  void c.offsetWidth;
  c.classList.add('wp-pin-shake');
}

function copySensitive(text, label) {
  navigator.clipboard.writeText(text);
  showToast(`${label} ${t('toast.clippedAuto')}`);
  setTimeout(() => { navigator.clipboard.writeText(''); }, 30000);
}

function openPasswordEditor(entry) {
  let existing = $('wp-editor-wrap');
  if (existing) existing.remove();

  const url = entry ? entry.url : '';
  const username = entry ? entry.username : '';
  const password = entry ? entry.password : '';
  const totp = entry && entry.totp ? entry.totp : '';

  const overlay = document.createElement('div');
  overlay.id = 'wp-editor-wrap';
  overlay.className = 'as-overlay';
  overlay.innerHTML = `
    <div class="as-card wp-editor" role="dialog" aria-modal="true">
      <div class="as-card-glow"></div>
      <div class="as-icon">${wwSvg('key')}</div>
      <h3 class="as-title">${entry ? t('wp.editTitle') : t('wp.editTitleNew')}</h3>
      <p class="as-sub">${entry ? esc(getHost(entry.url) || t('wp.editDataSavedLogin')) : t('wp.editDataPrompt')}</p>
      <div class="as-field">
        <label class="as-label" for="wp-ed-url">URL</label>
        <div class="as-input-wrap"><input id="wp-ed-url" type="text" value="${esc(url)}" placeholder="https://example.com" autocomplete="off" spellcheck="false" /></div>
      </div>
      <div class="as-field">
        <label class="as-label" for="wp-ed-user">${t('wp.editUsername')}</label>
        <div class="as-input-wrap"><input id="wp-ed-user" type="text" value="${esc(username)}" placeholder="you@example.com" autocomplete="off" spellcheck="false" /></div>
      </div>
      <div class="as-field">
        <label class="as-label" for="wp-ed-pass">${t('wp.password')}</label>
        <div class="as-input-wrap"><input id="wp-ed-pass" type="password" value="${esc(password)}" placeholder="••••••" autocomplete="off" /><button class="wp-ed-eye" id="wp-ed-eye" tabindex="-1">${wwSvg('eye')}</button></div>
      </div>
      <div class="as-field">
        <label class="as-label" for="wp-ed-totp">${t('wp.totpField')}</label>
        <div class="as-input-wrap"><input id="wp-ed-totp" type="password" value="${esc(totp)}" placeholder="${esc(t('wp.totpPlaceholder'))}" autocomplete="off" spellcheck="false" /></div>
        <div class="wp-ed-hint" id="wp-ed-totp-hint">${esc(t('wp.totpHint'))}</div>
      </div>
      <div class="as-actions">
        <button class="as-btn as-btn-ghost" id="wp-ed-cancel">${t('common.cancel')}</button>
        <button class="as-btn as-btn-primary" id="wp-ed-save">${t('common.save')}</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const urlInput = overlay.querySelector('#wp-ed-url');
  const userInput = overlay.querySelector('#wp-ed-user');
  const passInput = overlay.querySelector('#wp-ed-pass');
  const totpInput = overlay.querySelector('#wp-ed-totp');
  const totpHint = overlay.querySelector('#wp-ed-totp-hint');
  const eyeBtn = overlay.querySelector('#wp-ed-eye');
  totpInput.addEventListener('input', () => {
    const val = totpInput.value.trim();
    const valid = !val || !!wwTotpParse(val);
    totpHint.textContent = valid ? t('wp.totpHint') : t('wp.totpBad');
    totpHint.classList.toggle('bad', !valid);
  });

  eyeBtn.addEventListener('click', () => {
    const show = passInput.type === 'password';
    passInput.type = show ? 'text' : 'password';
    eyeBtn.innerHTML = wwSvg(show ? 'eyeOff' : 'eye');
  });

  function close() { overlay.remove(); }
  overlay.querySelector('#wp-ed-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  overlay.querySelector('#wp-ed-save').addEventListener('click', async () => {
    let url = urlInput.value.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    const totpVal = totpInput.value.trim();
    if (totpVal && !wwTotpParse(totpVal)) { totpHint.textContent = t('wp.totpBad'); totpHint.classList.add('bad'); totpInput.focus(); return; }
    await window.electronAPI.passwordsSave({ id: entry ? entry.id : undefined, url, username: userInput.value.trim(), password: passInput.value, totp: totpVal });
    _wpData = await window.electronAPI.passwordsGetAll();
    // a changed password hasn't been checked for leaks yet
    if (_wpAudit && entry && entry.password !== passInput.value) delete _wpAudit.counts[entry.id];
    filterPasswordsList();
    renderPasswordsList();
    if (_wpAudit && !$('wp-report').classList.contains('hidden')) renderPasswordReport();
    close();
    showToast(entry ? t('wp.editSaved') : t('wp.editSavedNew'));
  });

  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); userInput.focus(); }
  });
  userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); passInput.focus(); }
  });
  passInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); totpInput.focus(); }
  });
  totpInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); overlay.querySelector('#wp-ed-save').click(); }
  });

  urlInput.focus();
  if (url) userInput.select();
}

let _wpActThrottle = 0;
function pingPasswordsActivity() {
  if (!_wpUnlocked) return;
  const now = Date.now();
  if (now - _wpActThrottle < 15000) return;
  _wpActThrottle = now;
  window.electronAPI.passwordsActivity();
}
window.addEventListener('mousemove', pingPasswordsActivity);
window.addEventListener('keydown', pingPasswordsActivity);
window.addEventListener('click', pingPasswordsActivity);
window.addEventListener('wheel', pingPasswordsActivity);

$('wp-auto-lock')?.addEventListener('change', () => {
  const sel = $('wp-auto-lock');
  settings.wpAutoLock = parseInt(sel.value, 10);
  window.electronAPI.settingsSet(settings);
  if (_wpUnlocked) window.electronAPI.passwordsActivity();
});

window.electronAPI.on('passwords-locked', () => {
  if (!_wpUnlocked) return;
  showVaultLocked();
  showToast(t('toast.wavepassAutoLock'));
});

$('wp-add-btn')?.addEventListener('click', () => openPasswordEditor(null));

// Search passwords
$('wp-search')?.addEventListener('input', () => {
  filterPasswordsList();
  renderPasswordsList();
});

// Detect form submission in webview for save prompt
function watchLoginForm(webview, url) {
  webview.executeJavaScript(`
    (function(){
      const USER = '${WP_USER_SEL}';
      const PASS = '${WP_PASS_SEL}';
      const readLogin = () => {
        const u = document.querySelector(USER);
        const p = document.querySelector(PASS);
        return { username: u ? u.value : '', password: p ? p.value : '' };
      };
      const emit = () => {
        const d = readLogin();
        if (d.username && d.password) setTimeout(() => { console.log('__WW_LOGIN__' + JSON.stringify(d)); }, 200);
      };
      document.querySelectorAll('form').forEach(f => {
        const p = f.querySelector(PASS);
        if (!p) return;
        f.addEventListener('submit', function() {
          const d = readLogin();
          setTimeout(() => { console.log('__WW_LOGIN__' + JSON.stringify(d)); }, 200);
        }, { once: true });
        f.querySelectorAll('button[type="submit"], input[type="submit"]').forEach(b => {
          b.addEventListener('click', emit, { once: true });
        });
      });
      document.querySelectorAll('button[type="submit"], input[type="submit"]').forEach(b => {
        if (!b.closest('form')) b.addEventListener('click', emit, { once: true });
      });
    })();
  `);
}

// ===== SETTINGS ACTIONS =====
$('setting-ai-model')?.addEventListener('change', function () {
  // Changing model requires reloading the pipeline
  aiPipeline = null;
  showToast(t('toast.aiModelOnMsg'));
});

$('clear-all-data-btn').addEventListener('click', async () => {
  const types = {
    history: $('cd-history').checked,
    cache: $('cd-cache').checked,
    cookies: $('cd-cookies').checked,
    downloads: $('cd-downloads').checked,
  };
  if (!Object.values(types).some(Boolean)) return showToast(t('toast.pickDataType'));
  if (!confirm(t('settingsLbl.clearDataConfirm'))) return;
  await window.electronAPI.clearBrowsingData(types);
  // time on sites is a record of where you have been: it goes with the history
  if (types.history && typeof wwUsage !== 'undefined') wwUsage.clear();
  showToast(t('toast.clearedSelected'));
});

// ===== AI SIDEBAR =====
let _aiLoadPromise = null;
let _aiLoadMsg = null;
let _aiLoadOnDisk = false;

function aiProgressHTML(pct, label) {
  const bar = Math.max(3, Math.round(pct));
  return `<div class="ai-progress${pct >= 100 ? ' done' : ''}"><div class="ai-progress-bar" style="width:${bar}%"></div><span>${label || wwT('ui.modelDownloading')} · ${bar}%</span></div>`;
}

window.electronAPI.on('ai-download-progress', (data) => {
  if (!_aiLoadMsg || !data || data.status === 'initiate') return;
  const total = data.total || 0;
  let loaded = data.loaded || 0;
  if (data.buffer) loaded += data.buffer?.byteLength || data.buffer?.length || 0;
  const pct = total && total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
  const name = data.file?.split('/').pop() || '';
  // A model already on disk is only being read into memory
  const label = _aiLoadOnDisk ? t('ai.loadingModel') : name ? `${t('ai.downloadingFile')} ${name}` : t('ai.downloadingFile');
  _aiLoadMsg.querySelector('.ai-bubble').innerHTML = aiProgressHTML(pct, label);
});

async function loadAIModel() {
  if (aiPipeline) return true;
  if (_aiLoadPromise) return _aiLoadPromise;
  const loading = aiLocalModel();
  _aiLoadOnDisk = !!(aiChat.localOnDisk && aiChat.localOnDisk[loading]);
  const note = addAIMessage('bot', '');
  note.querySelector('.ai-bubble').innerHTML = aiProgressHTML(2, _aiLoadOnDisk ? t('ai.loadingModel') : t('ai.downloading', { size: AI_LOCAL_SIZE[loading] || 3 }));
  _aiLoadMsg = note;
  _aiLoadPromise = window.electronAPI.aiLoadModel(loading).then(() => {
    aiPipeline = true;
    _aiLoadPromise = null;
    _aiLoadMsg = null;
    note.remove();
    if (aiChat.localOnDisk) aiChat.localOnDisk[loading] = true;
    addAIMessage('bot', t('ai.modelReady'));
    return true;
  }).catch(err => {
    _aiLoadPromise = null;
    _aiLoadMsg = null;
    note.remove();
    // Too little disk space and a missing graphics card get their own words
    const disk = /WW_DISK:([\d.]+)/.exec(String(err && err.message));
    if (disk) addAIMessage('bot', t('ai.diskFull', { size: disk[1].replace('.', ',') }));
    else if (AI_LOCAL_GPU[loading]) addAIMessage('bot', t('ai.gpuFail'));
    else addAIMessage('bot', t('ai.modelFail') + err.message);
    return false;
  });
  return _aiLoadPromise;
}

const aiMessages = $('ai-messages');

function formatAI(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[(.+?)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank">$1</a>')
    .replace(/\n/g, '<br>');
}

function addAIMessage(role, text) {
  const msg = document.createElement('div');
  msg.className = `ai-msg ai-msg-${role === 'bot' ? 'bot' : 'user'}`;
  msg.innerHTML = `
    <div class="ai-avatar">${role === 'bot' ? '' : wwSvg('incognito')}</div>
    <div class="ai-bubble">${formatAI(text)}</div>
  `;
  aiMessages.appendChild(msg);
  aiMessages.scrollTop = aiMessages.scrollHeight;
  return msg;
}

function addAILoading() {
  const msg = document.createElement('div');
  msg.className = 'ai-msg ai-msg-bot';
  msg.innerHTML = `<div class="ai-avatar"></div><div class="ai-bubble loading"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>`;
  aiMessages.appendChild(msg);
  aiMessages.scrollTop = aiMessages.scrollHeight;
  return msg;
}

// sendAIMessage() lives in ai.js: it adds the page text and the conversation history.

$('ai-send').addEventListener('click', () => sendAIMessage($('ai-input').value));
$('ai-input').addEventListener('keydown', e => { if (e.key === 'Enter') sendAIMessage($('ai-input').value); });

$('ai-load-model').addEventListener('click', async () => {
  const ok = await loadAIModel();
  if (ok) $('ai-api-setup').classList.add('hidden');
});

$('ai-summarize').addEventListener('click', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.url && !tab.url.startsWith('about')) sendAIMessage(t('ai.summarizePrompt', { url: tab.url }));
  else addAIMessage('bot', t('ai.noPageToSummarize'));
});

$('ai-translate').addEventListener('click', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.url) sendAIMessage(t('ai.translatePrompt', { url: tab.url }));
  else addAIMessage('bot', t('ai.noPage'));
});

$('ai-explain').addEventListener('click', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.url) sendAIMessage(t('ai.explainPrompt', { url: tab.url }));
  else addAIMessage('bot', t('ai.noPage'));
});

$('ai-clear-chat').addEventListener('click', () => aiChatReset());

// ===== FIND IN PAGE =====
function openFindBar() {
  findBar.classList.remove('hidden');
  findInput.focus();
  findInput.select();
}

function closeFindBar() {
  findBar.classList.add('hidden');
  const tab = tabs.find(t => t.id === activeTabId);
  tab?.webview?.stopFindInPage('clearSelection');
  findCount.textContent = '';
}

function findInPage(forward = true) {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview || !findInput.value) return;
  tab.webview.findInPage(findInput.value, { forward, matchCase: false });
  tab.webview.addEventListener('found-in-page', e => {
    findCount.textContent = e.result?.matches ? `${e.result.activeMatchOrdinal} ${LANG === 'en' ? 'of' : 'z'} ${e.result.matches}` : t('common.noResults');
    findBar.classList.toggle('no-match', !e.result?.matches);
  }, { once: true });
}

findInput.addEventListener('input', () => {
  if (findInput.value) findInPage(true);
  else {
    const tab = tabs.find(t => t.id === activeTabId);
    tab?.webview?.stopFindInPage('clearSelection');
    findCount.textContent = '';
  }
});
findInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') findInPage(!e.shiftKey);
  if (e.key === 'Escape') closeFindBar();
});
$('find-prev').addEventListener('click', () => findInPage(false));
$('find-next').addEventListener('click', () => findInPage(true));
$('find-close').addEventListener('click', closeFindBar);

// ===== ZOOM =====
let _zoomTimeout;

function setZoom(delta) {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview) return;
  tab.zoom = Math.min(3, Math.max(0.25, (tab.zoom || 1) + delta));
  tab.webview.setZoomFactor(tab.zoom);
  const pct = Math.round(tab.zoom * 100);
  zoomIndicator.textContent = pct + '%';
  zoomIndicator.classList.remove('hidden');
  clearTimeout(_zoomTimeout);
  _zoomTimeout = setTimeout(() => zoomIndicator.classList.add('hidden'), 1500);
  updateStatusBar();
  if (typeof wwDaily !== 'undefined') wwDaily.zoomRemember(tab);
}

document.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  setZoom(delta);
}, { passive: false });

// ===== FULLSCREEN =====
let _fullscreen = false;
function setFullscreen(fs) {
  _fullscreen = fs;
  document.getElementById('browser-body').classList.toggle('fullscreen', fs);
}
async function toggleFullscreen() {
  _fullscreen = !_fullscreen;
  setFullscreen(_fullscreen);
  window.electronAPI.toggleFullscreen();
}
window.electronAPI.on('fullscreen-changed', (fs) => setFullscreen(fs));

// ===== DEVTOOLS =====
function toggleDevTools() {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.webview) {
    if (tab.webview.isDevToolsOpened()) tab.webview.closeDevTools();
    else tab.webview.openDevTools();
  }
}

// ===== TAB SEARCH =====
let _tsActive = -1;
function showTabSearch() {
  const overlay = $('tab-search-overlay');
  overlay.classList.remove('hidden');
  const input = $('tab-search-input');
  input.value = '';
  input.focus();
  _tsActive = -1;
  renderTabSearch('');
}
function hideTabSearch() {
  $('tab-search-overlay').classList.add('hidden');
}
function renderTabSearch(q) {
  const list = $('tab-search-results');
  const ql = q.toLowerCase();
  const results = ql ? tabs.filter(t => (t.title || '').toLowerCase().includes(ql) || (t.url || '').toLowerCase().includes(ql)) : tabs;
  if (!results.length) {
    list.innerHTML = '<div class="ts-empty">' + esc(wwT('ui.noTabs')) + '</div>';
    return;
  }
  _tsActive = -1;
  list.innerHTML = results.map(t => {
    const title = t.title || wwT('ui.newTab', null, 'Nowa karta');
    const url = t.url || 'about:blank';
    const fav = t.favicon && (t.favicon.startsWith('http://') || t.favicon.startsWith('https://') || t.favicon.startsWith('data:')) ? esc(t.favicon) : '';
    return `<div class="ts-item" data-id="${t.id}"><img src="${fav || esc(defaultFavicon())}" onerror="this.onerror=null;this.src=defaultFavicon()" /><span class="ts-title">${esc(title)}</span><span class="ts-url">${esc(url)}</span></div>`;
  }).join('');
  list.querySelectorAll('.ts-item').forEach(el => {
    el.addEventListener('click', () => {
      switchTab(el.dataset.id);
      hideTabSearch();
    });
    el.addEventListener('mouseenter', () => {
      document.querySelectorAll('.ts-item').forEach(e => e.classList.remove('active'));
      el.classList.add('active');
      _tsActive = [...el.parentElement.children].indexOf(el);
    });
  });
}
$('tab-search-input').addEventListener('input', function() { renderTabSearch(this.value); });
$('tab-search-input').addEventListener('keydown', e => {
  const items = document.querySelectorAll('.ts-item');
  if (e.key === 'ArrowDown') { e.preventDefault(); _tsActive = Math.min(_tsActive + 1, items.length - 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); _tsActive = Math.max(_tsActive - 1, 0); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    const idx = _tsActive >= 0 ? _tsActive : 0;
    if (items[idx]) { items[idx].click(); }
  }
  else if (e.key === 'Escape') { hideTabSearch(); }
  items.forEach((el, i) => el.classList.toggle('active', i === _tsActive));
  if (_tsActive >= 0 && items[_tsActive]) items[_tsActive].scrollIntoView({ block: 'nearest' });
});
$('tab-search-overlay').addEventListener('mousedown', e => {
  if (e.target === $('tab-search-overlay')) hideTabSearch();
});

// ===== TOAST =====
function showToast(msg, duration = 2500) {
  const container = $('downloads-toast-container');
  const t = document.createElement('div');
  t.className = 'dl-toast ww-toast';
  const parts = wwToastParts(msg);
  t.style.setProperty('--toast-ms', duration + 'ms');
  t.innerHTML = `<span class="ww-toast-icon">${parts.icon}</span><span class="ww-toast-text">${esc(parts.text)}</span><span class="ww-toast-bar"></span>`;
  container.appendChild(t);
  setTimeout(() => closeToast(t), duration);
}

function showUpdateToast(html, duration) {
  const container = $('downloads-toast-container');
  const t = document.createElement('div');
  t.className = 'dl-toast';
  t.style.padding = '10px 16px';
  t.style.fontSize = '13px';
  t.innerHTML = html;
  container.appendChild(t);
  if (duration) setTimeout(() => closeToast(t), duration);
  return t;
}

// The update window and the first-run onboarding live in intro.js.

// The intro plays to the end (wave drawn, name in) even when start-up is
// instant, then zooms away while the browser rises in behind it.
function dismissSplash() {
  const splash = $('splash');
  if (!splash || splash.dataset.leaving) return;
  splash.dataset.leaving = '1';
  const word = splash.querySelector('.intro-word');
  const playing = word ? word.getAnimations().map(a => a.finished.catch(() => {})) : [];
  // A hidden window may not advance animations; never hold the browser back for long.
  Promise.race([Promise.all(playing), new Promise(r => setTimeout(r, 2500))]).then(() => {
    const root = document.documentElement;
    root.classList.add('ww-entering');
    splash.classList.add('fade-out');
    setTimeout(() => splash.remove(), 750);
    setTimeout(() => root.classList.remove('ww-entering'), 1300);
  });
}

// ===== DEFAULT BROWSER =====
// Windows does not let a program make itself the default browser: the button
// opens Settings on WAVEWEB's page, and the row updates when the user comes back.
async function refreshDefaultBrowserRow() {
  const sub = $('default-browser-sub'), btn = $('btn-default-browser');
  if (!sub || !btn || !window.electronAPI.defaultBrowserStatus) return null;
  const st = await window.electronAPI.defaultBrowserStatus().catch(() => null);
  if (!st) return null;
  const key = st.isDefault ? 'subIs' : st.registered ? 'subNot' : 'subUnreg';
  sub.textContent = t('defaultBrowser.' + key);
  btn.textContent = t(st.isDefault ? 'defaultBrowser.btnDone' : 'defaultBrowser.btn');
  btn.disabled = !!st.isDefault || !st.registered;
  $('default-browser-row')?.classList.toggle('is-default', !!st.isDefault);
  return st;
}

async function openDefaultBrowserSettings() {
  const res = await window.electronAPI.defaultBrowserOpen().catch(() => null);
  if (res?.ok) showToast(t('defaultBrowser.toastOpened'), 6000);
  else showToast(t('defaultBrowser.subUnreg'), 5000);
}

function initDefaultBrowserSetting() {
  $('btn-default-browser')?.addEventListener('click', openDefaultBrowserSettings);
  refreshDefaultBrowserRow();
  window.addEventListener('focus', () => refreshDefaultBrowserRow());
}

// Asked once, on a later start (not during the first-run onboarding).
async function maybeAskDefaultBrowser() {
  if (localStorage.getItem('ww_default_asked')) return;
  const st = await refreshDefaultBrowserRow();
  if (!st || st.isDefault || !st.registered) return;
  localStorage.setItem('ww_default_asked', '1');
  const toast = showUpdateToast(`
    <div style="display:flex;align-items:center;gap:10px;width:100%;">
      <div class="ww-toast-icon">${wwSvg('globe')}</div>
      <span style="flex:1;font-weight:500;color:var(--text-1);font-size:13px;">${esc(t('defaultBrowser.promptText'))}</span>
      <button class="db-prompt-yes" style="background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;border:none;border-radius:var(--r-sm);padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;">${esc(t('defaultBrowser.promptBtn'))}</button>
      <button class="db-prompt-no" style="background:transparent;color:var(--text-3);border:none;padding:6px 6px;font-size:12px;cursor:pointer;white-space:nowrap;">${esc(t('defaultBrowser.promptLater'))}</button>
    </div>
  `, 14000);
  toast.querySelector('.db-prompt-yes')?.addEventListener('click', () => { closeToast(toast); openDefaultBrowserSettings(); });
  toast.querySelector('.db-prompt-no')?.addEventListener('click', () => closeToast(toast));
}

// ===== ESCAPE HELPER =====
function esc(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ===== GENERIC CONTEXT MENU =====
let _ctxActiveEl = null;
let _ctxDismiss = null;   // closes the menu that is open now and takes its listeners away

// Closes the open menu, if there is one. Escape pressed in a web page and the
// window losing focus never reach this document; the main process reports
// them and they end up here.
function ctxDismiss(instant) { if (_ctxDismiss) _ctxDismiss(instant); }
window.electronAPI.on('ui-dismiss', () => ctxDismiss());

// A web page is another process: a mouse press on it is never seen by this
// document, so a menu could not close on it. While a menu is open the pages
// therefore take no mouse input (body.ctx-open in style.css) and the press
// lands on the box behind the page. It closes the menu like any other press,
// and is then handed on to the page here - pressed, dragged and released at
// the same points - so the click that closes a menu still does its job, the
// way it does with a Windows menu.
function ctxPassToPage(e) {
  if (e.button > 2 || !e.target || !e.target.contains) return;
  const wv = [...document.querySelectorAll('webview')].find(w => {
    if (!e.target.contains(w)) return false;   // something of the UI lies on top of the page there
    const r = w.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
  });
  if (!wv || typeof wv.sendInputEvent !== 'function') return;
  e.preventDefault();   // the press must not take the keyboard focus out of the page
  const button = ['left', 'middle', 'right'][e.button];
  const send = (type, ev, more, held) => {
    const r = wv.getBoundingClientRect();
    const modifiers = [ev.shiftKey && 'shift', ev.ctrlKey && 'control', ev.altKey && 'alt', ev.metaKey && 'meta', held && button + 'ButtonDown'].filter(Boolean);
    try { wv.sendInputEvent({ type, x: Math.round(ev.clientX - r.left), y: Math.round(ev.clientY - r.top), modifiers, ...more }); } catch (_) {}
  };
  if (document.activeElement !== wv) { try { wv.focus(); } catch (_) {} }
  send('mouseMove', e);
  send('mouseDown', e, { button, clickCount: 1 }, true);
  const move = ev => send('mouseMove', ev, null, true);
  const up = ev => {
    if (ev.button !== e.button) return;
    window.removeEventListener('mousemove', move, true);
    window.removeEventListener('mouseup', up, true);
    send('mouseUp', ev, { button, clickCount: 1 });
  };
  window.addEventListener('mousemove', move, true);
  window.addEventListener('mouseup', up, true);
}

function createContextMenu(items, x, y, opts = {}) {
  ctxDismiss('now');
  document.querySelectorAll('.ctx-menu, .ctx-submenu').forEach(el => el.remove());

  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  menu.setAttribute('role', 'menu');

  const allButtons = [];
  const subs = new Set();   // the submenu boxes of this menu that are on screen

  // Optional smart header
  if (opts.header) {
    const head = document.createElement('div');
    head.className = 'ctx-header';
    const headIcon = document.createElement('span');
    headIcon.className = 'ctx-header-icon';
    headIcon.textContent = opts.header.icon || 'ℹ';
    const headBody = document.createElement('span');
    headBody.className = 'ctx-header-body';
    const headTitle = document.createElement('span');
    headTitle.className = 'ctx-header-title';
    headTitle.textContent = opts.header.title || '';
    const headSub = document.createElement('span');
    headSub.className = 'ctx-header-sub';
    headSub.textContent = opts.header.sub || '';
    headBody.appendChild(headTitle);
    headBody.appendChild(headSub);
    head.appendChild(headIcon);
    head.appendChild(headBody);
    menu.appendChild(head);
  }

  const _ctxStack = [menu];

  function makeItem(item, container) {
    if (item.header) { makeHeader(container, item); return null; }

    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'ctx-separator';
      container.appendChild(sep);
      return null;
    }

    const btn = document.createElement('button');
    btn.className = 'ctx-item' + (item.disabled ? ' disabled' : '');
    btn.setAttribute('role', 'menuitem');
    btn.tabIndex = item.disabled ? -1 : 0;

    if (item.icon) {
      const icon = document.createElement('span');
      icon.className = 'ctx-icon';
      wwSetIcon(icon, item.icon);
      btn.appendChild(icon);
    } else if (!item.dot && !item.active) {
      // Keeps the labels of icon-less items in line with the others
      const spacer = document.createElement('span');
      spacer.className = 'ctx-icon';
      btn.appendChild(spacer);
    }

    const mid = document.createElement('span');
    mid.className = 'ctx-mid';

    const label = document.createElement('span');
    label.className = 'ctx-label';
    label.textContent = item.label;
    mid.appendChild(label);

    if (item.subtitle) {
      const sub = document.createElement('span');
      sub.className = 'ctx-subtitle';
      sub.textContent = item.subtitle;
      mid.appendChild(sub);
    }
    btn.appendChild(mid);

    if (item.dot) {
      const dotEl = document.createElement('span');
      dotEl.style.cssText = 'width:10px;height:10px;border-radius:50%;background:' + item.dot + ';flex-shrink:0;margin-right:6px;';
      if (item.active) {
        dotEl.style.boxShadow = '0 0 8px ' + item.dot;
        dotEl.style.outline = '2px solid rgba(255,255,255,0.15)';
        dotEl.style.outlineOffset = '1px';
      }
      btn.insertBefore(dotEl, mid);
    }
    if (item.active && !item.dot) {
      const check = document.createElement('span');
      check.className = 'ctx-icon ctx-check';
      wwSetIcon(check, '✓');
      btn.insertBefore(check, mid);
    }

    if (item.shortcut) {
      const k = document.createElement('span');
      k.className = 'ctx-keycap';
      k.textContent = window.wwKeys ? window.wwKeys.label(item.shortcut) : item.shortcut;
      btn.appendChild(k);
    }

    if (item.submenu) {
      const arrow = document.createElement('span');
      arrow.className = 'ctx-sub-arrow';
      arrow.textContent = '›';
      btn.appendChild(arrow);

      let subEl = null;
      let subTimeout = null;
      function showSub() {
        if (subTimeout) clearTimeout(subTimeout);
        if (subEl) { subEl.style.display = ''; return; }
        const r = btn.getBoundingClientRect();
        subEl = document.createElement('div');
        subEl.className = 'ctx-submenu';
        subEl.setAttribute('role', 'menu');
        _ctxStack.push(subEl);
        buildItems(subEl, item.submenu);
        document.body.appendChild(subEl);
        subs.add(subEl);
        requestAnimationFrame(() => {
          // sizes from the layout, not from the box on screen: the menu may still be growing in
          const rr = { width: subEl.offsetWidth, height: subEl.offsetHeight };
          subEl.style.left = Math.min((r.right + 4), window.innerWidth - rr.width - 8) + 'px';
          subEl.style.top = Math.max(8, Math.min(r.top, window.innerHeight - rr.height - 8)) + 'px';
        });
      }
      function hideSub() {
        if (subTimeout) clearTimeout(subTimeout);
        subTimeout = setTimeout(() => { if (subEl) { subEl.remove(); subs.delete(subEl); subEl = null; _ctxStack.pop(); } }, 150);
      }
      btn.addEventListener('mouseenter', () => { if (subTimeout) clearTimeout(subTimeout); showSub(); });
      btn.addEventListener('mouseleave', hideSub);
      btn.addEventListener('focus', showSub);
    }

    const run = () => {
      if (item.disabled) return;
      if (typeof item.action === 'function') {
        item.action();
      } else if (typeof item.action === 'string') {
        window.electronAPI.contextMenuAction(item.action, item.arg, opts.webviewId);
      }
      if (!item.submenu) closeMenu(true);
    };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setActive(btn);
      run();
    });
    btn.addEventListener('mouseenter', () => setActive(btn));

    allButtons.push(btn);
    container.appendChild(btn);
    return btn;
  }

  function makeHeader(container, item) {
    const h = document.createElement('div');
    h.className = 'ctx-header-item';
    h.textContent = item.label;
    container.appendChild(h);
  }

  function buildItems(container, list) {
    _ctxStack.push(container);
    list.forEach(item => makeItem(item, container));
    _ctxStack.pop();
  }

  buildItems(menu, items);

  function setActive(btn) {
    allButtons.forEach(b => b.classList.remove('active-kb'));
    _ctxActiveEl = btn && !btn.disabled ? btn : null;
    if (_ctxActiveEl) { _ctxActiveEl.classList.add('active-kb'); }
  }
  const firstEnabled = allButtons.find(b => !b.disabled);
  setActive(firstEnabled);

  document.body.appendChild(menu);
  requestAnimationFrame(() => {
    // sizes from the layout, not from the box on screen: the menu may still be growing in
    const r = { left: menu.offsetLeft, top: menu.offsetTop, width: menu.offsetWidth, height: menu.offsetHeight };
    r.right = r.left + r.width; r.bottom = r.top + r.height;
    if (r.right > window.innerWidth) menu.style.left = (window.innerWidth - r.width - 8) + 'px';
    if (r.bottom > window.innerHeight) menu.style.top = (window.innerHeight - r.height - 8) + 'px';
    if (r.left < 0) menu.style.left = '8px';
    if (r.top < 0) menu.style.top = '8px';
    // the menu grows out of the point that was clicked, wherever it had to be moved to
    const ox = Math.max(0, Math.min(r.width, x - menu.offsetLeft));
    const oy = Math.max(0, Math.min(r.height, y - menu.offsetTop));
    menu.style.transformOrigin = `${Math.round(ox)}px ${Math.round(oy)}px`;
  });

  // instant: true = no closing animation; 'now' = taken away at once (another menu is about to open)
  let closed = false;
  function closeMenu(instant) {
    if (closed) return;
    closed = true;
    if (_ctxDismiss === closeMenu) _ctxDismiss = null;
    document.body.classList.remove('ctx-open');
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('mousedown', onOutside, true);
    document.removeEventListener('wheel', onWheel, true);
    const gone = () => {
      menu.remove();
      subs.forEach(s => s.remove());
      subs.clear();
      // only this menu's own highlight: another menu may be open by now
      if (_ctxActiveEl && allButtons.includes(_ctxActiveEl)) _ctxActiveEl = null;
    };
    if (instant === 'now') { gone(); return; }
    menu.classList.add('closing');
    setTimeout(gone, instant ? 0 : 120);
  }
  _ctxDismiss = closeMenu;
  document.body.classList.add('ctx-open');

  // A press of any mouse button outside the menu closes it; so does the wheel
  // (the pages do not scroll while they take no mouse input).
  const inMenu = e => !!(e.target && e.target.closest && e.target.closest('.ctx-menu, .ctx-submenu'));
  const onOutside = (e) => {
    if (inMenu(e)) return;
    closeMenu();
    ctxPassToPage(e);
  };
  const onWheel = (e) => { if (!inMenu(e)) closeMenu(); };
  document.addEventListener('mousedown', onOutside, true);
  document.addEventListener('wheel', onWheel, { capture: true, passive: true });

  function onKey(e) {
    const enabled = allButtons.filter(b => !b.disabled);
    if (enabled.length === 0) return;
    let idx = enabled.indexOf(_ctxActiveEl);
    switch (e.key) {
      case 'ArrowDown':
      case 'Tab':
        e.preventDefault();
        idx = (idx + 1) % enabled.length;
        setActive(enabled[idx]);
        break;
      case 'ArrowUp':
        e.preventDefault();
        idx = (idx - 1 + enabled.length) % enabled.length;
        setActive(enabled[idx]);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (_ctxActiveEl) _ctxActiveEl.click();
        break;
      case 'Escape':
        e.preventDefault();
        closeMenu(true);
        break;
      default: break;
    }
  }
  window.addEventListener('keydown', onKey);
  menu.addEventListener('keydown', onKey);
}


// ===== TAB CONTEXT MENU =====
function showTabContextMenu(tabId, x, y) {
  const tab = tabs.find(t => t.id === tabId);
  const isPinned = tab?.pinned;
  const groupColor = tab?.group || '';
  const groupItems = GROUP_COLORS.map(c => ({
    label: c || t('ctxMenu.none'),
    dot: c || null,
    active: c === groupColor,
    action: () => setGroupColor(tabId, c),
  }));

  createContextMenu([
    { icon: '➕', label: t('ctxMenu.newTab'), action: () => createTab() },
    { icon: '🔄', label: t('ctxMenu.reload'), action: () => tab?.webview?.reload() },
    { icon: '📋', label: t('ctxMenu.duplicateTab'), action: () => { if (tab?.url) createTab(tab.url, tab.incognito); } },
    ...(typeof wwDaily !== 'undefined' ? [{ icon: '↗', label: t('daily.outMenu'), disabled: !wwDaily.popOutAllowed(tab), action: () => wwDaily.popOut(tabId) }] : []),
    { icon: '🔇', label: t('ctxMenu.muteTab'), action: () => muteTab(tabId) },
    { icon: '🌙', label: t('ctxMenu.sleepTab'), disabled: !tab?.webview || tabId === activeTabId, action: async () => {
      const memKB = await sleepTab(tabId, { force: true }) ? (tabs.find(x => x.id === tabId)?.sleepMemKB || 0) : -1;
      showToast(memKB < 0 ? t('toast.tabCantSleep') : memKB > 0 ? t('toast.tabSleptMem', { mem: fmtMem(memKB) }) : t('toast.tabSlept'));
    } },
    { icon: '💤', label: t('ctxMenu.sleepOthers'), disabled: !tabs.some(x => x.id !== tabId && x.webview && !x.pinned), action: async () => {
      const others = tabs.filter(x => x.id !== tabId && x.id !== activeTabId && !x.pinned && x.webview);
      const before = sleepStats.freedKB;
      const results = await Promise.all(others.map(x => sleepTab(x.id)));
      const n = results.filter(Boolean).length;
      const skipped = others.length - n;
      if (!n) { showToast(t('toast.sleepNone')); return; }
      showToast(t('toast.sleptMany', { n, mem: fmtMem(sleepStats.freedKB - before) }) + (skipped ? ' ' + t('toast.sleepSkipped', { n: skipped }) : ''), 5000);
    } },
    { icon: '📋', label: t('ctxMenu.copyUrl'), action: () => { if (tab?.url) { navigator.clipboard.writeText(tab.url); showToast(t('toast.urlCopied')); } } },
    { icon: '🔍', label: t('ctxMenu.inspect'), action: () => { const t = tabs.find(t2 => t2.id === tabId); if (t?.webview) t.webview.openDevTools(); } },
    { separator: true },
    { icon: '📌', label: isPinned ? t('ctxMenu.unpinTab') : t('ctxMenu.pinTab'), action: () => pinTab(tabId) },
    { icon: '🏷', label: t('ctxMenu.setGroupName'), action: async () => {
      const name = await wwPrompt(t('ctxMenu.groupNamePrompt'), tab?.group || '');
      if (name !== null && tab) {
        tab.group = name;
        updateTabGroups();
      }
    }},
    { icon: '🎨', label: t('ctxMenu.groupColor'), submenu: groupItems },
    { icon: '📑', label: t('group.bySite'), action: () => groupBySite() },
    { separator: true },
    { icon: '✕', label: t('ctxMenu.closeTab'), action: () => closeTab(tabId) },
    { label: t('ctxMenu.closeRight'), action: () => { const idx = tabs.findIndex(t => t.id === tabId); if (idx >= 0) tabs.filter((t,i) => i > idx).forEach(t => closeTab(t.id)); } },
    { label: t('ctxMenu.closeOthers'), action: () => { tabs.filter(t => t.id !== tabId).forEach(t => closeTab(t.id)); } },
    ...(typeof wwDaily !== 'undefined' ? [{ icon: '♻', label: t('daily.closedMenu'), action: () => wwDaily.closedMenu(document.querySelector(`.tab[data-tab-id="${CSS.escape(tabId)}"]`)) }] : []),
    { separator: true },
    { label: t('ctxMenu.copyAllUrls'), action: () => {
      const urls = tabs.filter(t => t.url && t.incognito === tab?.incognito).map(t => t.url);
      navigator.clipboard.writeText(urls.join('\n'));
      showToast(tp('toast.urlsCopied', urls.length, { n: urls.length }));
    } },
  ], x, y);
}

function muteTab(tabId) {
  const tab = tabs.find(t => t.id === tabId);
  if (!tab?.webview) return;
  tab.muted = !tab.muted;
  // a page covered by focus mode or by its daily limit stays silent either way
  tab.webview.setAudioMuted(tab.muted || !!tab.focusMuted || !!tab.usageMuted);
  const tabEl = document.querySelector(`[data-tab-id="${tabId}"]`);
  if (tabEl) {
    let muteEl = tabEl.querySelector('.tab-muted');
    if (!muteEl && tab.muted) {
      muteEl = document.createElement('span');
      muteEl.className = 'tab-muted';
      muteEl.textContent = '🔇';
      tabEl.insertBefore(muteEl, tabEl.querySelector('.tab-close'));
    } else if (muteEl && !tab.muted) {
      muteEl.remove();
    }
  }
}

function muteAllTabs(muted = true) {
  tabs.forEach(t => {
    if (t.webview) {
      t.muted = muted;
      t.webview.setAudioMuted(muted || !!t.focusMuted || !!t.usageMuted);
      const tabEl = document.querySelector(`[data-tab-id="${t.id}"]`);
      if (tabEl) {
        let muteEl = tabEl.querySelector('.tab-muted');
        if (muted && !muteEl) {
          muteEl = document.createElement('span');
          muteEl.className = 'tab-muted';
          muteEl.textContent = '🔇';
          tabEl.insertBefore(muteEl, tabEl.querySelector('.tab-close'));
        } else if (!muted && muteEl) {
          muteEl.remove();
        }
      }
    }
  });
  showToast(muted ? wwT('ui.mutedAll') : wwT('ui.unmutedAll'), 1200);
}

function pinTab(tabId) {
  const tab = tabs.find(t => t.id === tabId);
  if (!tab) return;
  tab.pinned = !tab.pinned;
  const tabEl = document.querySelector(`[data-tab-id="${tabId}"]`);
  if (!tabEl) return;

  if (tab.pinned) {
    tabEl.classList.add('pinning');
    setTimeout(() => {
      tabEl.classList.remove('pinning');
      tabEl.classList.add('pinned');
      const idx = tabs.findIndex(t => t.id === tabId);
      tabs.splice(idx, 1);
      tabs.unshift(tab);
      tabsContainer.insertBefore(tabEl, tabsContainer.firstChild);
    }, 250);
  } else {
    tabEl.classList.remove('pinned');
    tabEl.classList.add('unpinning');
    // Move tab after remaining pinned tabs
    const pinnedN = tabs.filter(t => t.pinned).length; // count excluding this one
    const oldIdx = tabs.findIndex(t => t.id === tabId);
    if (oldIdx !== pinnedN) {
      tabs.splice(oldIdx, 1);
      tabs.splice(pinnedN, 0, tab);
      const ref = tabsContainer.children[pinnedN];
      tabsContainer.insertBefore(tabEl, ref || null);
    }
    setTimeout(() => {
      tabEl.classList.remove('unpinning');
    }, 250);
  }
}

function setGroupColor(tabId, color) {
  const tab = tabs.find(t => t.id === tabId);
  if (!tab) return;
  tab.group = color ? (tab.group || 'Group') : '';
  tab.groupColor = color || '';
  const tabEl = document.querySelector(`[data-tab-id="${tabId}"]`);
  if (tabEl) {
    tabEl.style.setProperty('--group-color', color || 'transparent');
    tabEl.classList.toggle('has-group', !!color);
    if (color) {
      tabEl.style.borderTopColor = color;
    } else {
      tabEl.style.borderTopColor = '';
    }
  }
  updateTabGroups();
}

// ===== TAB DRAG & DROP =====
let _dragSourceId = null;

tabsContainer.addEventListener('dragover', e => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const tabEl = e.target.closest('.tab');
  if (!tabEl || tabEl.dataset.tabId === _dragSourceId) return;

  const rect = tabEl.getBoundingClientRect();
  const midX = rect.left + rect.width / 2;
  if (e.clientX < midX) {
    tabEl.classList.add('drop-left');
    tabEl.classList.remove('drop-right');
  } else {
    tabEl.classList.add('drop-right');
    tabEl.classList.remove('drop-left');
  }
});

tabsContainer.addEventListener('dragleave', e => {
  const tabEl = e.target.closest('.tab');
  if (tabEl) tabEl.classList.remove('drop-left', 'drop-right');
});

tabsContainer.addEventListener('drop', e => {
  e.preventDefault();
  const targetEl = e.target.closest('.tab');
  if (!targetEl || !_dragSourceId) return;
  const targetId = targetEl.dataset.tabId;
  if (targetId === _dragSourceId) return;

  const srcIdx = tabs.findIndex(t => t.id === _dragSourceId);
  const dstIdx = tabs.findIndex(t => t.id === targetId);
  if (srcIdx === -1 || dstIdx === -1) return;

  const [movedTab] = tabs.splice(srcIdx, 1);
  const insertIdx = dstIdx > srcIdx ? dstIdx : dstIdx;
  tabs.splice(insertIdx, 0, movedTab);

  const srcEl = document.querySelector(`[data-tab-id="${_dragSourceId}"]`);
  const dstEl = targetEl;
  const rect = dstEl.getBoundingClientRect();
  const midX = rect.left + rect.width / 2;
  if (e.clientX < midX) {
    dstEl.parentNode.insertBefore(srcEl, dstEl);
  } else {
    dstEl.parentNode.insertBefore(srcEl, dstEl.nextSibling);
  }

  document.querySelectorAll('.tab').forEach(t => t.classList.remove('drop-left', 'drop-right'));
  _dragSourceId = null;
});

// ===== IPC EVENT LISTENERS =====
window.electronAPI.on('save-to-reading-list', (data) => {
  toggleReadingList(data.url, data.title, '');
  if (activePanel === 'bookmarks') renderReadingList();
});
window.electronAPI.on('open-link-newtab', (url, incognito) => createTab(url, incognito));
window.electronAPI.on('open-link', (url) => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.webview && url) tab.webview.loadURL(url);
  else if (url) createTab(url);
});
window.electronAPI.on('open-link-incognito', (url) => createIncognitoTab(url));
window.electronAPI.on('open-link-background', (url, incognito) => {
  const activeBefore = activeTabId;
  const id = createTab(url, incognito);
  if (id && activeBefore !== undefined) switchTab(activeBefore);
});
// The page menu belongs to the browser, so a click in it takes the focus away
// from the page, and a page without focus does not let its text be changed or
// selected. These give the page (the one the menu was opened on) its focus
// back before anything is done in it.
function wwPageById(webviewId) {
  return [...document.querySelectorAll('webview')].find(w => { try { return w.getWebContentsId() === webviewId; } catch (_) { return false; } })
    || tabs.find(t => t.id === activeTabId)?.webview || null;
}
async function wwRefocusPage(wv) {
  wv.focus();
  for (let i = 0; i < 20; i++) {
    if (await wv.executeJavaScript('document.hasFocus()')) return;
    await new Promise(r => setTimeout(r, 25));
  }
}
// What Ctrl+A would select: the text of the field being edited, otherwise the whole page.
window.electronAPI.on('select-all', async (webviewId) => {
  const wv = wwPageById(webviewId);
  if (!wv) return;
  try { await wwRefocusPage(wv); wv.selectAll(); } catch (_) {}
});
// Undo, redo, cut, copy and paste from the menu of a text field.
window.electronAPI.on('edit-command', async (command, webviewId) => {
  if (!['undo', 'redo', 'cut', 'copy', 'paste', 'pasteAndMatchStyle'].includes(command)) return;
  const wv = wwPageById(webviewId);
  if (!wv) return;
  try { await wwRefocusPage(wv); wv[command](); } catch (_) {}
});
window.electronAPI.on('open-find', () => openFindBar());
window.electronAPI.on('bookmark-url', async (data) => {
  const url = data?.url;
  if (!url) return;
  const bookmarks = await window.electronAPI.bookmarksGet();
  if (!bookmarks.find(b => b.url === url)) {
    window.electronAPI.bookmarksAdd({ url, title: data?.title || url });
    showToast(t('toast.bookmarked'));
  } else {
    showToast(t('toast.alreadyBookmarked'));
  }
  if (activePanel === 'bookmarks') loadBookmarksPanel();
  loadBookmarksBar();
});
window.electronAPI.on('bookmark-page', async (url) => {
  const tab = tabs.find(t => t.id === activeTabId);
  const target = url || tab?.url;
  if (!target) return;
  const bookmarks = await window.electronAPI.bookmarksGet();
  if (!bookmarks.find(b => b.url === target)) {
    window.electronAPI.bookmarksAdd({ url: target, title: tab?.title || target });
    showToast(t('toast.bookmarked'));
  } else {
    showToast(t('toast.alreadyBookmarked'));
  }
  if (activePanel === 'bookmarks') loadBookmarksPanel();
  loadBookmarksBar();
});
// A spelling suggestion picked from the page menu. That menu belongs to the
// browser, so the click took the focus away from the page, and a page without
// focus does not let its text be changed. The page gets the focus back first.
// Right-clicking a marked word selects it, so the suggestion is then typed over
// that selection, the way the keyboard would do it: the page sees ordinary
// input and its own undo keeps working. Chromium's own replacement is the
// fallback (a field inside a frame); on its own it is not enough, because a
// single-line field drops its spelling marks the moment it loses focus.
window.electronAPI.on('replace-text', async (arg, webviewId) => {
  const word = arg && typeof arg.replacement === 'string' ? arg.replacement : '';
  const target = arg && typeof arg.target === 'string' ? arg.target : '';
  if (!word) return;
  const wv = wwPageById(webviewId);
  if (!wv) return;
  try {
    await wwRefocusPage(wv);
    const selected = await wv.executeJavaScript(`(() => {
      let el = document.activeElement;
      while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
      if (!el || el.tagName === 'IFRAME' || el.tagName === 'FRAME') return null;
      try { if (typeof el.value === 'string' && typeof el.selectionStart === 'number') return el.value.slice(el.selectionStart, el.selectionEnd); } catch (_) {}
      return String(window.getSelection() || '');
    })()`).catch(() => null);
    if (target && selected === target) await wv.insertText(word);
    else wv.replaceMisspelling(word);
  } catch (_) {}
});
window.electronAPI.on('context-toast', (msg) => showToast(msg));
// Something was copied while the clipboard panel is open: the list follows.
window.electronAPI.on('clipboard-new-entry', () => {
  if (activePanel === 'clipboard' && typeof window.renderClipboardPanel === 'function') window.renderClipboardPanel();
});
window.electronAPI.on('search-selection', (text, incognito) => {
  const url = (SEARCH_ENGINES[settings.searchEngine] || SEARCH_ENGINES.google) + encodeURIComponent(text);
  createTab(url, incognito);
});
window.electronAPI.on('nav-back', () => btnBack.click());
window.electronAPI.on('nav-forward', () => btnForward.click());
window.electronAPI.on('nav-reload', () => btnReload.click());
function showTabSource(url, incognito) {
  if (url) return createTab('view-source:' + url, incognito);
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab?.url) createTab('view-source:' + tab.url, tab.incognito);
}
window.electronAPI.on('view-source', showTabSource);
window.electronAPI.on('print-page', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  tab?.webview?.print();
});
window.electronAPI.on('inspect-element', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  tab?.webview?.openDevTools();
});
window.electronAPI.on('show-context-menu-renderer', (data) => {
  // the menu is put together in the main process; its texts are translated here
  (data.items || []).forEach(item => {
    if (item.key) item.label = wwT('pageMenu.' + item.key, item.q != null ? { q: item.q } : null, item.label);
    if (item.shortcut === '⇧+klik') item.shortcut = wwT('pageMenu.shiftClick', null, item.shortcut);
  });
  const tab = tabs.find(t => t.id === activeTabId);
  const host = tab?.url ? (function(){ try { return new URL(tab.url).hostname.replace(/^www\./, ''); } catch(_) { return ''; } })() : '';
  createContextMenu(data.items, data.x, data.y, {
    webviewId: data.webviewId,
    header: host && host !== 'newtab' ? { icon: '🌐', title: host, sub: tab.url.replace(/#.*/, '') } : undefined,
  });
});

// ===== BOOKMARKS BAR TOGGLE =====
function toggleBookmarksBar() {
  settings.showBookmarksBar = !settings.showBookmarksBar;
  loadBookmarksBar();
  showToast(settings.showBookmarksBar ? t('toast.barVisible') : t('toast.barHidden'));
}

// ===== PICTURE-IN-PICTURE TOGGLE =====
function togglePiP() {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview) { showToast(t('toast.noPipPage')); return; }
  tab.webview.executeJavaScript(`
    (function() {
      const video = document.querySelector('video');
      if (video) {
        if (document.pictureInPictureElement) document.exitPictureInPicture();
        else video.requestPictureInPicture();
      }
    })()
  `).catch(() => showToast(t('toast.pipUnavailable')));
}

// ===== CLEAR BROWSING DATA =====
function clearBrowsingData() {
  window.electronAPI.clearBrowsingData({ history: true, cache: true, cookies: true, download: true }).then(() => {
    if (typeof wwUsage !== 'undefined') wwUsage.clear();
    showToast(t('toast.clearedBrowsing'));
  });
}

// ===== KEYBOARD SHORTCUTS =====
document.addEventListener('keydown', e => {
  const ctrl = e.ctrlKey || e.metaKey;
  if (!ctrl) {
    if (e.key === 'F5') { btnReload.click(); e.preventDefault(); }
    if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); }
    if (e.key === 'F12') { e.preventDefault(); toggleDevTools(); }
    return;
  }

  // Quick Switcher Ctrl+Tab / Ctrl+Shift+Tab: each press moves the
  // selection, releasing Ctrl switches to it.
  if (e.key === 'Tab') {
    e.preventDefault();
    if (!_qsActive) openQuickSwitcher();
    if (_qsList.length) {
      _qsIdx = e.shiftKey
        ? (_qsIdx - 1 + _qsList.length) % _qsList.length
        : (_qsIdx + 1) % _qsList.length;
      renderQuickSwitcher();
    }
    return;
  }

  // Ctrl+K — Command Palette
  if (e.key.toLowerCase() === 'k' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    const cp = $('cmd-palette');
    if (cp?.classList.contains('hidden')) openCommandPalette();
    else closeCommandPalette();
    return;
  }

  if (e.shiftKey && e.key.toLowerCase() === 'p') {
    e.preventDefault(); openPanel('passwords'); loadPasswordsPanel(); return;
  }
  if (e.shiftKey && e.key.toLowerCase() === 't') {
    e.preventDefault(); reopenClosedTab(); return;
  }
  if (e.shiftKey && e.key.toLowerCase() === 'm') {
    e.preventDefault(); muteAllTabs(!tabs.some(t => t.muted)); return;
  }
  if (e.shiftKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    settings.darkMode = !settings.darkMode;
    tabs.forEach(t => {
      if (settings.darkMode) applyDarkMode(t.webview, getHost(t.url));
      else removeDarkMode(t.webview);
    });
    // saving reads the switch in Settings, so it has to show the new state first
    $('setting-dark-mode').checked = settings.darkMode;
    saveSettings();
    showToast(t('toast.darkGlobal') + (settings.darkMode ? ' ✓' : ' ✗'));
    return;
  }
  // With Shift these keys are other shortcuts (Ctrl+Shift+F is the browsing
  // memory, not "find on page") or none; only "+" may need Shift to be typed.
  if (e.shiftKey && e.key !== '+' && e.key !== '=') return;
  switch (e.key.toLowerCase()) {
    case 't': e.preventDefault(); createTab(); break;
    case 'w': e.preventDefault(); closeTab(activeTabId); break;
    case 'r': if (e.shiftKey) break; e.preventDefault(); btnReload.click(); break;
    case 'l': e.preventDefault(); urlBar.focus(); urlBar.select(); break;
    case 'b': e.preventDefault(); openPanel('bookmarks'); break;
    case 'h': e.preventDefault(); openPanel('history'); break;
    case 'j': e.preventDefault(); openPanel('downloads'); break;
    case 'i': e.preventDefault(); openPanel('ai-sidebar'); break;
    case 'f': e.preventDefault(); openFindBar(); break;
    case 'p': e.preventDefault(); tabs.find(t => t.id === activeTabId)?.webview?.print(); break;
    case '+':
    case '=': e.preventDefault(); setZoom(0.1); break;
    case '-': e.preventDefault(); setZoom(-0.1); break;
    case '0': e.preventDefault(); {
      const tab = tabs.find(t => t.id === activeTabId);
      if (tab?.webview) { tab.zoom = 1; tab.webview.setZoomFactor(1); updateStatusBar(); showToast(t('toast.zoomReset')); if (typeof wwDaily !== 'undefined') wwDaily.zoomRemember(tab); }
      break;
    }
    default:
      // Ctrl+1-9 for tab switching
      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        const idx = parseInt(e.key) - 1;
        const visible = typeof wsVisibleTabs === 'function' ? wsVisibleTabs() : tabs;
        if (visible[idx]) switchTab(visible[idx].id);
      }
  }
});

// Alt+Left/Right for back/forward
document.addEventListener('keydown', e => {
  if (e.altKey) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); btnBack.click(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); btnForward.click(); }
  }
});

// ===== URL SUGGESTIONS =====
const urlSuggestions = $('url-suggestions');
let _suggestIdx = -1;
let _suggestItems = [];

urlBar.addEventListener('input', () => buildSuggestions(urlBar.value));
urlBar.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSuggest(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveSuggest(-1); }
  else if (e.key === 'Tab' && _suggestItems.length) {
    e.preventDefault();
    if (_suggestIdx >= 0) applySuggest(_suggestItems[_suggestIdx]);
    else applySuggest(_suggestItems[0]);
  }
});
urlBar.addEventListener('blur', () => setTimeout(() => hideSuggestions(), 150));

async function buildSuggestions(query) {
  query = query.trim();
  if (!query || query.length < 2) { hideSuggestions(); return; }
  const tabId = activeTabId;
  const incognito = tabs.find(tab => tab.id === tabId)?.incognito;

  const items = [];
  const q = query.toLowerCase();

  // A search keyword says first where Enter will take you
  const viaKey = typeof wwDaily !== 'undefined' ? wwDaily.keyMatch(query) : null;
  if (viaKey) items.push({ type: 'keyword', icon: '🔍', title: viaKey.name + ': ' + viaKey.query, url: viaKey.url });

  // Calculator - detect math expressions
  const mathResult = calcMath(query);
  if (mathResult !== null) {
    items.push({ type: 'calc', icon: '🧮', title: `= ${mathResult}`, url: '' });
  }

  // History matches
  // streamer mode: nothing of the user's own past is suggested while the screen is shared
  const hush = !!window.wwStreamOn;
  const history = incognito || hush ? [] : await window.electronAPI.historyGet();
  const histMatches = history.filter(h =>
    h.url?.toLowerCase().includes(q) || h.title?.toLowerCase().includes(q)
  ).slice(0, 4);
  histMatches.forEach(h => items.push({ type: 'history', icon: '🕐', title: h.title || h.url, url: h.url }));

  // Bookmark matches
  const bookmarks = hush ? [] : await window.electronAPI.bookmarksGet();
  const bmMatches = bookmarks.filter(b =>
    b.url?.toLowerCase().includes(q) || b.title?.toLowerCase().includes(q)
  ).slice(0, 3);
  bmMatches.forEach(b => items.push({ type: 'bookmark', icon: '⭐', title: b.title || b.url, url: b.url }));

  // Search suggestion
  if (!query.includes('.') || query.includes(' ')) {
    items.push({ type: 'search', icon: '🔍', title: query, url: SEARCH_ENGINES[settings.searchEngine] + encodeURIComponent(query) });
  }

  // Direct URL
  if (/^[\w-]+\.[\w]{2,}/.test(query) && !query.includes(' ')) {
    items.push({ type: 'url', icon: '🌐', title: query, url: 'https://' + query });
  }

  if (tabId !== activeTabId || query !== urlBar.value.trim()) return;
  _suggestItems = items;
  _suggestIdx = -1;
  renderSuggestions(items);
}

function renderSuggestions(items) {
  if (!items.length) { hideSuggestions(); return; }
  urlSuggestions.innerHTML = items.map((it, i) => `
    <div class="suggest-item" data-idx="${i}">
      ${wwSuggestIcon(it)}
      <div class="suggest-text">
        <div class="suggest-title">${esc(it.title)}</div>
        <div class="suggest-url">${esc(it.url)}</div>
      </div>
      ${it.type === 'calc' ? '' : `<span class="suggest-type">${esc(t('suggest.' + it.type))}</span>`}
    </div>
  `).join('');
  urlSuggestions.querySelectorAll('.suggest-item').forEach((el, i) => {
    el.addEventListener('mousedown', () => applySuggest(items[i]));
  });
  urlSuggestions.classList.remove('hidden');
}

function hideSuggestions() {
  urlSuggestions.classList.add('hidden');
  _suggestIdx = -1;
}

function moveSuggest(dir) {
  _suggestIdx = Math.max(-1, Math.min(_suggestItems.length - 1, _suggestIdx + dir));
  urlSuggestions.querySelectorAll('.suggest-item').forEach((el, i) => {
    el.classList.toggle('selected', i === _suggestIdx);
  });
  if (_suggestIdx >= 0) urlBar.value = _suggestItems[_suggestIdx].url;
}

function applySuggest(item) {
  hideSuggestions();
  navigate(item.url);
  urlBar.blur();
}

// ===== NOTES =====
let notes = JSON.parse(localStorage.getItem('ww_notes') || '[]');
let activeNoteId = null;
let _noteSaveTimer;

PANELS['notes'] = $('panel-notes');

function saveNotes() {
  localStorage.setItem('ww_notes', JSON.stringify(notes));
}

function openNotesPanel() {
  openPanel('notes');
  renderNotesList();
}

function renderNotesList() {
  const list = $('notes-list');
  $('notes-list-view').classList.remove('hidden');
  $('notes-editor-view').classList.add('hidden');

  if (!notes.length) {
    list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('📝')}</div><span>${t('notes.empty')}</span></div>`;
    return;
  }
  list.innerHTML = notes.map(n => `
    <div class="note-item" data-id="${n.id}">
      <div class="note-item-title">${esc(n.title || t('common.untitled'))}</div>
      <div class="note-item-preview">${esc(n.body.slice(0, 80))}</div>
      <div class="note-item-meta">${timeAgo(n.updated)}</div>
    </div>
  `).join('');
  list.querySelectorAll('.note-item').forEach(el => {
    el.addEventListener('click', () => openNoteEditor(el.dataset.id));
  });
}

function openNoteEditor(id) {
  const note = notes.find(n => n.id === id);
  if (!note) return;
  activeNoteId = id;
  $('notes-title-input').value = note.title;
  $('notes-textarea').value = note.body;
  $('notes-list-view').classList.add('hidden');
  $('notes-editor-view').classList.remove('hidden');
}

$('notes-new-btn').addEventListener('click', () => {
  const tab = tabs.find(t => t.id === activeTabId);
  const note = {
    id: uid(),
    title: tab?.title ? `Note: ${tab.title.slice(0, 30)}` : 'New Note',
    body: tab?.url ? `Source: ${tab.url}\n\n` : '',
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
  };
  notes.unshift(note);
  saveNotes();
  openNotesPanel();
  openNoteEditor(note.id);
});

$('notes-back-btn').addEventListener('click', () => {
  renderNotesList();
  activeNoteId = null;
});

$('notes-delete-btn').addEventListener('click', () => {
  if (!activeNoteId) return;
  notes = notes.filter(n => n.id !== activeNoteId);
  saveNotes();
  activeNoteId = null;
  renderNotesList();
});

['notes-title-input', 'notes-textarea'].forEach(id => {
  $(id)?.addEventListener('input', () => {
    if (!activeNoteId) return;
    const note = notes.find(n => n.id === activeNoteId);
    if (!note) return;
    note.title = $('notes-title-input').value || t('common.untitled');
    note.body = $('notes-textarea').value;
    note.updated = new Date().toISOString();
    clearTimeout(_noteSaveTimer);
    _noteSaveTimer = setTimeout(saveNotes, 500);
  });
});

// ===== SESSION MANAGER =====
PANELS['sessions'] = $('panel-sessions');
const btnSessions = $('btn-sessions') || (() => {
  const btn = document.createElement('button');
  btn.className = 'nav-btn';
  btn.id = 'btn-sessions';
  btn.title = wwT('ui.sessionsTip', null, 'Sesje (Ctrl+Shift+E)');
  btn.dataset.i18nTitle = 'ui.sessionsTip';
  btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 4h16v16H4z" stroke="currentColor" stroke-width="1.8" rx="2"/><path d="M8 8h8M8 12h8M8 16h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  btn.addEventListener('click', () => { openPanel('sessions'); renderSessionsList(); });
  ($('am-group-productivity') || $('nav-right'))?.appendChild(btn);
  return btn;
})();

function renderSessionsList() {
  const list = $('sessions-list');
  window.electronAPI.sessionsList().then(sessions => {
    if (!sessions.length) {
      list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('📦')}</div><span>${t('session.empty')}</span></div>`;
      return;
    }
    list.innerHTML = sessions.map(s => `
      <div class="session-item" data-id="${s.id}">
        <div class="session-item-icon">${s.board ? '🗂️' : '📑'}</div>
        <div class="session-item-info">
          <div class="session-item-title">${esc(s.name || t('session.unnamed'))}</div>
          <div class="session-item-sub">${tp('session.tabsCount', s.tabs?.length || 0, { n: s.tabs?.length || 0 })} · ${timeAgo(s.date)}</div>
        </div>
        <div class="session-item-actions">
          <button class="session-item-btn" data-action="restore" title="${esc(wwT('ui.restore'))}">▶</button>
          <button class="session-item-btn danger" data-action="delete" title="${esc(wwT('common.delete'))}">🗑</button>
        </div>
      </div>
    `).join('');

    list.querySelectorAll('.session-item').forEach(el => {
      el.addEventListener('click', e => {
        const action = e.target.closest('[data-action]')?.dataset.action;
        if (action === 'restore') { restoreSession(el.dataset.id); return; }
        if (action === 'delete') {
          if (confirm(t('session.deleteConfirm'))) {
            window.electronAPI.sessionDelete(el.dataset.id);
            renderSessionsList();
            showToast(t('toast.sessionRemoved'));
          }
          return;
        }
        restoreSession(el.dataset.id);
      });
    });
  });
}

function getSessionTabs(list = tabs) {
  return list.filter(t => t.url && !t.incognito).map(t => ({
    url: t.url,
    title: t.title || t.url,
    favicon: t.favicon || '',
    ws: t.ws || '',
    // groups and the place on the Wave Canvas board come back with the tab
    ...(t.group && t.groupColor ? { group: t.group, groupColor: t.groupColor } : {}),
    ...(t.canvasPos ? { pos: [Math.round(t.canvasPos.x), Math.round(t.canvasPos.y)] } : {}),
  }));
}

function saveCurrentSession(name) {
  const tabData = getSessionTabs();
  if (!tabData.length) { showToast(t('toast.noTabsToSave')); return; }
  const session = {
    id: uid(),
    name: name || `${wwT('ui.session')} ${new Date().toLocaleDateString(wwLoc())}`,
    tabs: tabData,
    date: new Date().toISOString(),
  };
  window.electronAPI.sessionSave(session);
  showToast(t('toast.sessionSaved'));
  renderSessionsList();
}

function restoreSession(id) {
  window.electronAPI.sessionGet(id).then(session => {
    if (!session?.tabs?.length) { showToast(t('toast.sessionEmpty')); return; }
    session.tabs.forEach(t => (typeof wsRestoreTab === 'function' ? wsRestoreTab(t) : createTab(t.url)));
    showToast(tp('toast.sessionTabsRestored', session.tabs.length, { n: session.tabs.length }));
    closeAllPanels();
    if (session.board && typeof canvasRestoreBoard === 'function') canvasRestoreBoard(session.board);
  });
}

function saveLastSession() {
  const tabData = getSessionTabs();
  if (tabData.length > 0) {
    window.electronAPI.sessionSaveLast({ tabs: tabData, date: new Date().toISOString() });
  }
}

// Crash recovery: the open tabs are also written down every half a minute, and
// only when something changed, so an unexpected end loses next to nothing.
// The first minute is left alone: the previous run's tabs are still on offer.
const _sessionStartedAt = Date.now();
let _lastSessionSig = '';
setInterval(() => {
  if (Date.now() - _sessionStartedAt < 60000) return;
  const tabData = getSessionTabs();
  if (!tabData.length) return;
  const sig = JSON.stringify(tabData.map(d => [d.url, d.ws, d.group || '']));
  if (sig === _lastSessionSig) return;
  _lastSessionSig = sig;
  window.electronAPI.sessionSaveLast({ tabs: tabData, date: new Date().toISOString() });
}, 30000);

// Auto-save on quit
window.electronAPI.on('before-quit-save', () => {
  saveLastSession();
});

// Restore last session prompt
async function checkLastSession() {
  const last = await window.electronAPI.sessionGetLast();
  if (last?.tabs?.length > 0) {
    // Show restore bar in new tab page or a notification
    const bar = $('session-auto');
    if (bar) {
      const restoreBtn = $('session-restore-last');
      if (restoreBtn) {
        restoreBtn.addEventListener('click', () => {
          last.tabs.forEach(t => (typeof wsRestoreTab === 'function' ? wsRestoreTab(t) : createTab(t.url)));
          showToast('📑 ' + tp('toast.lastSessionTabsRestored', last.tabs.length, { n: last.tabs.length }));
          bar.style.display = 'none';
        });
      }
    }
  }
}

// Session save dialog
$('session-save-btn')?.addEventListener('click', async () => {
  const name = await wwPrompt(t('session.namePrompt'), `${wwT('ui.session')} ${new Date().toLocaleDateString(wwLoc())}`);
  if (name !== null) saveCurrentSession(name);
});


// Periodic auto-save
setInterval(saveLastSession, 60000);

// ===== EXTENSIONS PANEL =====
PANELS['extensions'] = $('panel-extensions');

function renderExtensionsList() {
  const list = $('extensions-list');
  Promise.all([window.electronAPI.extensionsList(), window.electronAPI.webstoreList().catch(() => [])]).then(([exts, store]) => {
    if (!exts.length && !store.length) {
      list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('🧩')}</div><span>${wwT('ui.extNone')}</span></div>`;
      return;
    }
    const storeHtml = store.map(ext => `
      <div class="ext-item ws-item" data-id="${esc(ext.id)}">
        <div class="ext-icon">${ext.icon ? `<img src="${esc(ext.icon)}" alt="" width="24" height="24" />` : esc(ext.name[0]?.toUpperCase() || '?')}</div>
        <div class="ext-info">
          <div class="ext-name">${esc(ext.name)}<span class="ext-ver">v${esc(ext.version)}</span></div>
          <div class="ext-desc" title="${esc(ext.description)}">${esc(ext.description) || 'Chrome Web Store'}</div>
          <div class="ws-actions">
            ${ext.hasPopup ? '<button class="ext-act" data-ws="popup">' + esc(wwT('common.open')) + '</button>' : ''}
            ${ext.hasOptions ? '<button class="ext-act" data-ws="options">' + esc(wwT('ui.extOptions')) + '</button>' : ''}
            <button class="ext-act" data-ws="update">${esc(wwT('ui.extUpdate'))}</button>
            <button class="ext-act danger" data-ws="remove">${esc(wwT('common.delete'))}</button>
          </div>
        </div>
        <label class="toggle">
          <input type="checkbox" class="ws-toggle" ${ext.enabled ? 'checked' : ''} />
          <span class="toggle-slider"></span>
        </label>
      </div>
    `).join('');
    renderExtToolbar(store);
    list.innerHTML = storeHtml +(exts.length && store.length ? '<div class="ws-section">' + esc(wwT('ui.extLocal')) + '</div>' : '') + exts.map(ext => `
      <div class="ext-item">
        <div class="ext-icon">${ext.name[0]?.toUpperCase() || '?'}</div>
        <div class="ext-info">
          <div class="ext-name">${esc(ext.name)}<span class="ext-ver">v${esc(ext.version)}</span>
            ${ext.hasBackground ? '<span class="ext-badge">bg</span>' : ''}
            ${ext.contentScripts?.length ? '<span class="ext-badge">cs</span>' : ''}
          </div>
          <div class="ext-desc">${esc(ext.description) || esc(wwT('ui.extNoDesc'))}</div>
        </div>
        <label class="toggle">
          <input type="checkbox" class="ext-toggle" ${ext.enabled ? 'checked' : ''} />
          <span class="toggle-slider"></span>
        </label>
      </div>
    `).join('');

    list.querySelectorAll('.ext-toggle').forEach((cb, i) => {
      cb.addEventListener('change', function () {
        const id = exts[i].id;
        window.electronAPI.extensionToggle(id, this.checked);
        showToast(this.checked ? t('extensions.enabled') : t('extensions.disabled'));
      });
    });

    list.querySelectorAll('.ws-item').forEach(item => {
      const id = item.dataset.id;
      item.querySelector('.ws-toggle').addEventListener('change', async function () {
        const res = await window.electronAPI.webstoreToggle(id, this.checked);
        if (!res.ok) { this.checked = !this.checked; showToast('❌ ' + (res.error || wwT('ui.failed'))); return; }
        showToast(this.checked ? t('extensions.enabled') : t('extensions.disabled'));
        renderExtToolbar();
      });
      item.querySelectorAll('.ext-act').forEach(btn => btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const act = btn.dataset.ws;
        if (act === 'popup') {
          if (!await window.electronAPI.webstorePopup(id)) showToast(wwT('ui.extOnToOpen'));
        } else if (act === 'options') {
          const url = await window.electronAPI.webstoreOptionsUrl(id);
          if (url) createTab(url); else showToast(wwT('ui.extOnForOptions'));
        } else if (act === 'update') {
          webstoreInstall(id, item.querySelector('.ext-name').firstChild.textContent);
        } else if (act === 'remove') {
          let gone = false;
          try { gone = await window.electronAPI.webstoreRemove(id); } catch (_) {}
          if (gone) { showToast(wwT('ui.extRemoved')); renderExtensionsList(); }
        }
      }));
    });
  });
}

// ----- Extension icons on the toolbar -----
// Every enabled store extension gets an icon next to the other nav buttons.
// Click: its popup (or options page when it has none). Right click: the panel.
async function renderExtToolbar(store) {
  const bar = $('nav-extensions');
  if (!bar) return;
  if (!store) { try { store = await window.electronAPI.webstoreList(); } catch (_) { store = []; } }
  const shown = store.filter(x => x.enabled);
  bar.hidden = !shown.length;
  bar.innerHTML = '';
  for (const ext of shown) {
    const btn = document.createElement('button');
    btn.className = 'nav-btn ext-tool-btn';
    btn.title = ext.name;
    btn.dataset.id = ext.id;
    if (ext.icon) {
      const img = document.createElement('img');
      img.src = ext.icon;
      img.alt = '';
      img.width = 16; img.height = 16;
      img.draggable = false;
      btn.appendChild(img);
    } else {
      btn.textContent = ext.name[0]?.toUpperCase() || '?';
    }
    btn.addEventListener('click', async () => {
      if (ext.hasPopup) {
        const r = btn.getBoundingClientRect();
        if (await window.electronAPI.webstorePopup(ext.id, { x: r.left, y: r.top, w: r.width, h: r.height })) return;
      }
      const url = ext.hasOptions && await window.electronAPI.webstoreOptionsUrl(ext.id);
      if (url) createTab(url);
      else { openPanel('extensions'); renderExtensionsList(); }
    });
    btn.addEventListener('contextmenu', e => {
      e.preventDefault();
      openPanel('extensions');
      renderExtensionsList();
    });
    bar.appendChild(btn);
  }
}
renderExtToolbar();
window.electronAPI.on('extensions-reloaded', () => renderExtToolbar());
window.electronAPI.on('webstore-updated', (names) => {
  renderExtToolbar();
  if (activePanel === 'extensions') renderExtensionsList();
  if (names?.length) showToast(`🧩 Zaktualizowano: ${names.join(', ')}`, 4500);
});

// ----- Chrome Web Store install -----
let _wsBusy = false;
async function webstoreInstall(input, pageName) {
  if (_wsBusy) return;
  _wsBusy = true;
  const btn = $('ws-install-btn');
  if (btn) btn.disabled = true;
  try {
    const res = await window.electronAPI.webstoreInstall(input, pageName);
    if (res.ok) {
      showToast(`✅ Dodano: ${res.name}`, 3500);
      if ($('ws-install-input')) $('ws-install-input').value = '';
      if (activePanel === 'extensions') renderExtensionsList();
      const wv = tabs.find(t => t.id === activeTabId)?.webview;
      if (wv && WS_DETAIL_RE.test(wv.getURL())) webstoreDecoratePage(wv, wv.getURL());
    } else if (!res.cancelled) {
      showToast('❌ ' + (res.error || wwT('ui.extInstallFailed')), 4500);
    }
  } finally {
    _wsBusy = false;
    if (btn) btn.disabled = false;
  }
}

$('ws-install-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('ws-install-input').value.trim();
  if (v) webstoreInstall(v);
});
$('ws-open-store')?.addEventListener('click', () => createTab('https://chromewebstore.google.com/'));

// On a store detail page, put an "Add to WAVEWEB" button into the page.
// The store is a single-page app, so this runs on in-page navigations too.
const WS_DETAIL_RE = /^https:\/\/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/(?:[^/?#]+\/)?([a-p]{32})/;
// The store sees a non-Chrome browser: it shows a "switch to Chrome" banner and
// greys out its own "Add to Chrome" button. Hide the banner and turn that
// button into a working "Add to WAVEWEB". The store re-renders as you move
// around, so a MutationObserver keeps the changes applied.
async function webstoreDecoratePage(wv, url) {
  const m = WS_DETAIL_RE.exec(url || '');
  const id = m ? m[1] : '';
  let installed = false;
  if (id) { try { installed = (await window.electronAPI.webstoreList()).some(x => x.id === id); } catch (_) {} }
  wv.executeJavaScript(`(() => {
    const S = window.__wwStore || (window.__wwStore = {});
    S.id = ${JSON.stringify(id)};
    S.label = ${JSON.stringify(installed ? wwT('ui.storeUpdate') : wwT('ui.storeAdd'))};

    const BANNER = /przełącz się na Chrome|Switch to Chrome|switch to Chrome/i;
    const ADD = /^(Dodaj do Chrome|Add to Chrome|Dodaj do WAVEWEB|✓ Zaktualizuj w WAVEWEB|Add to WAVEWEB|✓ Update in WAVEWEB)$/;

    const send = () => {
      if (!S.id) return;
      const name = document.querySelector('h1')?.textContent?.trim() || document.title;
      console.log('__WW_CRX__' + JSON.stringify({ id: S.id, name }));
    };

    const hideBanner = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        if (!BANNER.test(n.textContent)) continue;
        // climb while the box still holds only the banner (text + its link),
        // never into the block with the title or the add button
        let el = n.parentElement;
        const ok = p => p && p !== document.body && !p.querySelector('h1, h2')
          && ![...p.querySelectorAll('button')].some(b => ADD.test(b.textContent.trim()))
          && p.innerText.trim().length < 180;
        while (ok(el.parentElement)) el = el.parentElement;
        el.style.setProperty('display', 'none', 'important');
      }
    };

    const fixButton = () => {
      let found = false;
      document.querySelectorAll('button').forEach(b => {
        if (!ADD.test(b.textContent.trim())) return;
        found = true;
        if (!S.id) return;
        b.disabled = false;
        b.removeAttribute('disabled');
        b.removeAttribute('aria-disabled');
        b.style.cssText += ';background:linear-gradient(135deg,#7c5cff,#00b8ff)!important;color:#fff!important;cursor:pointer!important;opacity:1!important;pointer-events:auto!important';
        const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        let t, last = null;
        while ((t = walker.nextNode())) if (t.textContent.trim()) last = t;
        if (last && last.textContent !== S.label) last.textContent = S.label;
        if (!b.__ww) {
          b.__ww = true;
          b.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); send(); }, true);
        }
      });
      return found;
    };

    // Fallback when the store's own button is not there
    const floating = (show) => {
      let f = document.getElementById('ww-crx-btn');
      if (!show) { f?.remove(); return; }
      if (!f) {
        f = document.createElement('button');
        f.id = 'ww-crx-btn';
        f.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:2147483647;padding:13px 22px;border:0;border-radius:999px;'
          + 'background:linear-gradient(135deg,#7c5cff,#00b8ff);color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer;'
          + 'box-shadow:0 10px 30px rgba(80,60,255,.45)';
        f.onclick = send;
        document.body.appendChild(f);
      }
      f.textContent = '＋ ' + S.label;
    };

    S.apply = () => {
      if (!document.body) return;
      hideBanner();
      const native = fixButton();
      floating(!!S.id && !native && Date.now() - S.since > 2500);
    };
    S.since = Date.now();
    if (!S.observer) {
      let queued = false;
      S.observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; S.apply(); });
      });
      S.observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      setInterval(() => S.apply(), 1500);
    }
    S.apply();
  })()`).catch(() => {});
}

function setupWebstore(tab) {
  const wv = tab.webview;
  const onNav = (e) => { if (/chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(e.url)) webstoreDecoratePage(wv, e.url); };
  wv.addEventListener('did-navigate', onNav);
  wv.addEventListener('did-navigate-in-page', onNav);
  wv.addEventListener('dom-ready', () => onNav({ url: wv.getURL() }));
  wv.addEventListener('console-message', (e) => {
    if (!e.message.startsWith('__WW_CRX__')) return;
    if (!WS_DETAIL_RE.test(wv.getURL())) return; // only from the store itself
    try {
      const { id, name } = JSON.parse(e.message.slice(10));
      webstoreInstall(id, name);
    } catch (_) {}
  });
}

// Extensions reload button
$('ext-reload-btn')?.addEventListener('click', () => {
  window.electronAPI.extensionReloadAll();
  setTimeout(renderExtensionsList, 300);
  showToast(t('toast.extReloaded'));
});

// Reload on event
window.electronAPI.on('extensions-reloaded', () => {
  if (activePanel === 'extensions') renderExtensionsList();
});

// Add extensions button to navbar
const btnExtensions = (() => {
  const btn = document.createElement('button');
  btn.className = 'nav-btn';
  btn.id = 'btn-extensions';
  btn.title = wwT('ui.extTip', null, 'Rozszerzenia');
  btn.dataset.i18nTitle = 'ui.extTip';
  btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M10 4h4v3h-4zM17 10h3v4h-3zM4 10h3v4H4z" stroke="currentColor" stroke-width="1.8"/><path d="M10 17h4v3h-4z" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8"/></svg>`;
  btn.addEventListener('click', () => { openPanel('extensions'); renderExtensionsList(); });
  ($('am-group-system') || $('nav-right'))?.appendChild(btn);
  return btn;
})();

// Inject content scripts into webviews on navigation
function setupExtensionContentScripts(webview, tabId) {
  webview.addEventListener('did-navigate', (e) => {
    injectExtContentScripts(webview, e.url);
  });
  webview.addEventListener('did-navigate-in-page', (e) => {
    injectExtContentScripts(webview, e.url);
  });
}

function injectExtContentScripts(webview, url) {
  window.electronAPI.extensionsList().then(exts => {
    exts.filter(e => e.enabled && e.contentScripts?.length).forEach(ext => {
      ext.contentScripts.forEach(cs => {
        if (!cs.matches.some(m => matchPatternExt(m, url))) return;
        // Inject CSS
        cs.css?.forEach(cssFile => {
          window.electronAPI.extensionReadFile(ext.id, cssFile).then(css => {
            if (css) webview.insertCSS(css).catch(() => {});
          });
        });
        // Inject JS
        cs.js?.forEach(jsFile => {
          window.electronAPI.extensionReadFile(ext.id, jsFile).then(js => {
            if (js) {
              const wrapped = `
                (function() {
                  const chrome = ${generateChromeAPIExt(ext.id)};
                  ${js}
                })();
              `;
              webview.executeJavaScript(wrapped).catch(() => {});
            }
          });
        });
      });
    });
  });
}

function generateChromeAPIExt(extId) {
  return `{
    runtime: {
      id: '${extId}',
      sendMessage: function(msg, cb) { /* would need IPC bridge */ },
      onMessage: { addListener: function(cb) { window.__extOnMessage = cb; } }
    },
    storage: {
      local: {
        get: function(keys, cb) { /* would need IPC bridge */ },
        set: function(items, cb) { /* would need IPC bridge */ }
      }
    }
  }`;
}

function matchPatternExt(pattern, url) {
  if (pattern === '<all_urls>') return true;
  try {
    new URL(url);
    let reStr = pattern;
    if (reStr.startsWith('http://')) {
      reStr = '^http:\\/\\/' + reStr.slice(7);
    } else if (reStr.startsWith('https://')) {
      reStr = '^https:\\/\\/' + reStr.slice(8);
    } else if (reStr.startsWith('*://')) {
      reStr = '^.*:\\/\\/' + reStr.slice(4);
    }
    reStr = reStr.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    reStr = reStr.replace(/\*/g, '.*');
    return new RegExp(reStr, 'i').test(url);
  } catch(e) { return false; }
}

// Override attachWebview to inject content scripts
const _origAttachWebview = attachWebview;
attachWebview = function(tab, url) {
  _origAttachWebview(tab, url);
  const wv = tab.webview;
  if (wv && !tab.incognito) {
    setupExtensionContentScripts(wv, tab.id);
    setupWebstore(tab);
  }
};

// ===== READER MODE =====
let readerActive = false;

async function toggleReaderMode() {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview) return;

  const overlay = $('reader-overlay');
  if (readerActive) {
    overlay.classList.add('hidden');
    readerActive = false;
    stopTTS();
    $('btn-reader').classList.remove('active');
    return;
  }

  // Extract page content via executeJavaScript
  try {
    const result = await tab.webview.executeJavaScript(`
      (function() {
        const title = document.title;
        const h1 = document.querySelector('h1')?.innerText || '';
        // Try to find main content
        const selectors = ['article', 'main', '[role="main"]', '.post-content', '.article-body', '.entry-content', '#content', '.content', 'body'];
        let el = null;
        for (const s of selectors) { el = document.querySelector(s); if (el) break; }
        if (!el) el = document.body;
        const base = document.baseURI;
        const abs = (u) => {
          if (!u) return '';
          try { return new URL(u, base).href; } catch (_) { return u; }
        };
        // Remove scripts, ads, navs, social, footers
        const clone = el.cloneNode(true);
        clone.querySelectorAll('script,style,nav,footer,header,aside,.ad,.advertisement,[class*="ad-"],[class*="social"],[class*="share"],[id*="cookie"],[class*="cookie"],[class*="newsletter"],[class*="comment"],iframe,form,input,button,figure').forEach(e => e.remove());
        // Drop empty / too-short paragraphs to reduce cruft
        clone.querySelectorAll('p').forEach(p => {
          const t = (p.innerText || '').trim();
          if (t.length < 8) p.remove();
        });
        // Drop headings with no following text (junk)
        clone.querySelectorAll('h1,h2,h3,h4').forEach(h => {
          if (!(h.innerText || '').trim()) h.remove();
        });
        // Rewrite relative URLs so images/links work in the overlay
        clone.querySelectorAll('a[href]').forEach(a => a.setAttribute('href', abs(a.getAttribute('href'))));
        clone.querySelectorAll('img[src]').forEach(i => {
          const s = abs(i.getAttribute('src'));
          if (s) i.setAttribute('src', s);
        });
        const html = clone.innerHTML;
        const words = (clone.innerText || '').trim().split(/\\s+/).filter(w => w.length > 0).length;
        return { title, h1, html, words, url: location.href };
      })()
    `);

    const words = result.words || 0;
    const mins = Math.max(1, Math.round(words / 200));
    const meta = $('reader-meta');
    meta.textContent = (result.h1 || tab.url || '') + '';
    // Show source + reading stats meta line
    const srcHost = getHost(result.url || tab.url || '');
    meta.innerHTML = '';
    const metaHost = document.createElement('span');
    metaHost.className = 'reader-meta-src';
    metaHost.textContent = srcHost || tab.url || '';
    const metaWords = document.createElement('span');
    metaWords.className = 'reader-meta-stats';
    metaWords.textContent = words > 0 ? t('reader.metaStats', { w: words.toLocaleString('pl'), m: mins }) : '';
    meta.appendChild(metaHost);
    if (metaWords.textContent) meta.appendChild(metaWords);

    $('reader-content').innerHTML = `
      <h1>${esc(result.h1 || result.title)}</h1>
      ${result.html}
    `;
    // Intercept link clicks to navigate within the webview
    $('reader-content').querySelectorAll('a[href]').forEach(a => {
      a.addEventListener('click', (e) => {
        const href = a.getAttribute('href');
        if (!href || href.startsWith('#')) { e.preventDefault(); return; }
        if (e.ctrlKey || e.metaKey || e.button === 1) return;
        e.preventDefault();
        toggleReaderMode();     // close reader (toggles)
        setTimeout(() => navigate(href), 0);
      });
    });
    // Reset styles for this page
    wwLook.readerApply();
    overlay.classList.remove('hidden');
    readerActive = true;
    $('btn-reader').classList.add('active');
  } catch (e) {
    showToast(t('toast.readerUnavailable'));
  }
}

$('reader-copy')?.addEventListener('click', () => {
  const text = $('reader-content').querySelectorAll('h1,h2,h3,p,li,blockquote').length
    ? Array.from($('reader-content').querySelectorAll('h1,h2,h3,p,li,blockquote')).map(n => n.innerText.trim()).filter(Boolean).join('\n\n')
    : $('reader-content').innerText;
  if (!text) { showToast(t('toast.readerNoText')); return; }
  navigator.clipboard.writeText(text).then(() => showToast(t('toast.readerCopied')))
    .catch(() => showToast(t('toast.copyFail')));
});

$('reader-dl')?.addEventListener('click', () => {
  const text = Array.from($('reader-content').querySelectorAll('h1,h2,h3,p,li,blockquote')).map(n => n.innerText.trim()).filter(Boolean).join('\n\n');
  if (!text) { showToast(t('toast.readerNoSave')); return; }
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = (getHost(tabs.find(t => t.id === activeTabId)?.url || '') || 'artykul') + '.txt';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(href); a.remove(); }, 100);
  showToast(t('toast.readerSaved'));
});

$('btn-reader').addEventListener('click', toggleReaderMode);
$('reader-close').addEventListener('click', () => {
  $('reader-overlay').classList.add('hidden');
  readerActive = false;
  stopTTS();
  $('btn-reader').classList.remove('active');
});

$('reader-font-inc').addEventListener('click', () => wwLook.reader('size', 2));
$('reader-font-dec').addEventListener('click', () => wwLook.reader('size', -2));
$('reader-font-family').addEventListener('change', function() { wwLook.reader('font', this.value); });
$('reader-theme-toggle').addEventListener('click', () => wwLook.reader('theme'));
$('reader-width')?.addEventListener('click', () => wwLook.reader('width'));
$('reader-line')?.addEventListener('click', () => wwLook.reader('line'));

// Text-to-Speech with pause/resume and chunking
let ttsSpeaking = false;
let ttsPaused = false;
let ttsUtterance = null;

$('reader-tts').addEventListener('click', () => {
  if (ttsSpeaking && !ttsPaused) {
    speechSynthesis.pause();
    ttsPaused = true;
    $('reader-tts').textContent = '▶️';
    return;
  }
  if (ttsPaused) {
    speechSynthesis.resume();
    ttsPaused = false;
    $('reader-tts').textContent = '⏸';
    return;
  }
  const text = $('reader-content').innerText;
  if (!text) return;

  // Split into chunks of ~200 chars for reliability
  const chunks = text.match(/.{1,200}(\s|$)/g) || [text];
  let idx = 0;

  function speakNext() {
    if (idx >= chunks.length) {
      ttsSpeaking = false;
      ttsPaused = false;
      $('reader-tts').textContent = '🔊';
      return;
    }
    const utt = new SpeechSynthesisUtterance(chunks[idx]);
    utt.onend = () => { idx++; speakNext(); };
    utt.onerror = () => { ttsSpeaking = false; ttsPaused = false; $('reader-tts').textContent = '🔊'; };
    ttsUtterance = utt;
    speechSynthesis.speak(utt);
  }

  ttsSpeaking = true;
  ttsPaused = false;
  $('reader-tts').textContent = '⏸';
  speakNext();
});
function stopTTS() {
  speechSynthesis.cancel();
  ttsSpeaking = false;
  ttsPaused = false;
  ttsUtterance = null;
  $('reader-tts').textContent = '🔊';
}

// ===== PAGE RESOURCE STATS =====
async function showPageStats() {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview) return;
  try {
    const stats = await tab.webview.executeJavaScript(`({
      images: document.images.length,
      scripts: document.scripts.length,
      stylesheets: document.styleSheets.length,
      links: document.links.length,
      iframes: document.querySelectorAll('iframe').length,
      videos: document.querySelectorAll('video').length,
      audios: document.querySelectorAll('audio').length,
      fonts: document.querySelectorAll('link[rel=stylesheet][href*=font]').length + document.querySelectorAll('style:has(@font-face)').length,
      totalSize: document.documentElement.innerHTML.length,
      headings: document.querySelectorAll('h1,h2,h3').length,
      paragraphs: document.querySelectorAll('p').length,
    })`);
    showToast(t('toast.pageStats', { i: stats.images, s: stats.scripts, v: stats.videos, l: stats.links, f: stats.iframes, h: stats.headings, k: (stats.totalSize/1024).toFixed(0) }));
  } catch (_) { showToast(t('toast.statsFail')); }
}

// ===== READING TIME ESTIMATOR =====
async function showReadingTime() {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview) return;
  try {
    const wordCount = await tab.webview.executeJavaScript(`
      (function() {
        const article = document.querySelector('article') || document.querySelector('[role=main]') || document.body;
        if (!article) return 0;
        const text = article.innerText || '';
        const words = text.trim().split(/\\s+/).filter(w => w.length > 0).length;
        return words;
      })()
    `);
    if (wordCount > 50) {
      const mins = Math.max(1, Math.round(wordCount / 200));
      showToast(t('toast.readTime', { m: mins, w: wordCount }), 3000);
    } else {
      showToast(t('toast.notArticle'), 1500);
    }
  } catch (_) { showToast(t('toast.readTimeFail')); }
}

// ===== SCREENSHOT =====
$('btn-screenshot').addEventListener('click', (e) => {
  e.stopPropagation();
  toggleScreenshotMenu();
});

function flashEffect() {
  const flash = document.createElement('div');
  flash.className = 'screenshot-flash';
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 500);
}

async function copyPngToClipboard(png) {
  const blob = new Blob([png], { type: 'image/png' });
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch (_) {
    // Fallback: save to file
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waveweb-screenshot-${Date.now()}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    return false;
  }
}

function getActiveWebview() {
  const tab = tabs.find(t => t.id === activeTabId);
  return tab?.webview || null;
}

// --- Screenshot mode menu ---
let ssMenuEl = null;
function toggleScreenshotMenu() {
  if (ssMenuEl) { closeScreenshotMenu(); return; }
  ssMenuEl = document.createElement('div');
  ssMenuEl.className = 'ss-menu';
  ssMenuEl.innerHTML = `
    <button data-mode="visible">${wwSvg('monitor')}<span>${esc(t('shot.modeVisible'))}</span><small>Ctrl+Shift+S</small></button>
    <button data-mode="region">${wwSvg('crop')}<span>${esc(t('shot.modeRegion'))}</span><small>${esc(t('shot.modeRegionHint'))}</small></button>
    <button data-mode="fullpage">${wwSvg('file')}<span>${esc(t('shot.modeFull'))}</span><small>${esc(t('shot.modeFullHint'))}</small></button>
  `;
  document.body.appendChild(ssMenuEl);
  const r = $('btn-screenshot').getBoundingClientRect();
  ssMenuEl.style.top = (r.bottom + 8) + 'px';
  ssMenuEl.style.right = (window.innerWidth - r.right) + 'px';
  ssMenuEl.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      closeScreenshotMenu();
      if (btn.dataset.mode === 'visible') takeScreenshot();
      else if (btn.dataset.mode === 'region') startRegionScreenshot();
      else takeFullPageScreenshot();
    });
  });
  setTimeout(() => document.addEventListener('mousedown', ssOutsideClose), 0);
}
function ssOutsideClose(e) {
  if (ssMenuEl && !ssMenuEl.contains(e.target)) closeScreenshotMenu();
}
function closeScreenshotMenu() {
  ssMenuEl?.remove();
  ssMenuEl = null;
  document.removeEventListener('mousedown', ssOutsideClose);
}

// --- Mode 1: visible area ---
async function takeScreenshot() {
  const wv = getActiveWebview();
  if (!wv) { showToast(t('toast.noShotPage')); return; }
  try {
    const img = await wv.capturePage();
    flashEffect();
    await openShotEditor(img.toDataURL(), wv.hasAttribute('partition'));
  } catch (e) {
    showToast(t('toast.shotFail') + ': ' + e.message);
  }
}

// --- Mode 2: region select ---
function startRegionScreenshot() {
  if ($('ss-region-overlay')) return;
  const wv = getActiveWebview();
  if (!wv) { showToast(t('toast.noShotPage')); return; }

  const overlay = document.createElement('div');
  overlay.id = 'ss-region-overlay';
  const box = document.createElement('div');
  box.className = 'ss-selection-box hidden';
  const label = document.createElement('div');
  label.className = 'ss-dim-label hidden';
  overlay.appendChild(box);
  overlay.appendChild(label);
  document.body.appendChild(overlay);

  let sx = 0, sy = 0, dragging = false;

  const onKeyDown = (e) => { if (e.key === 'Escape') cleanup(); };
  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    dragging = true;
    sx = e.clientX; sy = e.clientY;
    box.classList.remove('hidden');
    label.classList.remove('hidden');
    updateBox(e.clientX, e.clientY);
  };
  const onMouseMove = (e) => {
    if (!dragging) return;
    updateBox(e.clientX, e.clientY);
  };
  const onMouseUp = async (e) => {
    if (!dragging) return;
    dragging = false;
    const rect = box.getBoundingClientRect();
    cleanup();
    if (rect.width < 8 || rect.height < 8) return;
    await cropAndCopyRegion(rect);
  };

  function updateBox(cx, cy) {
    const x = Math.min(sx, cx), y = Math.min(sy, cy);
    const w = Math.abs(cx - sx), h = Math.abs(cy - sy);
    box.style.left = x + 'px'; box.style.top = y + 'px';
    box.style.width = w + 'px'; box.style.height = h + 'px';
    label.textContent = `${Math.round(w)} × ${Math.round(h)}`;
    label.style.left = x + 'px';
    label.style.top = Math.max(2, y - 22) + 'px';
  }

  function cleanup() {
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
    overlay.remove();
  }

  overlay.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
  document.addEventListener('keydown', onKeyDown, true);
}

async function cropAndCopyRegion(rect) {
  const wv = getActiveWebview();
  if (!wv) return;
  try {
    const wvRect = wv.getBoundingClientRect();
    // Intersect selection with webview area
    const x0 = Math.max(rect.left, wvRect.left);
    const y0 = Math.max(rect.top, wvRect.top);
    const x1 = Math.min(rect.right, wvRect.right);
    const y1 = Math.min(rect.bottom, wvRect.bottom);
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) { showToast(t('toast.outOfPage')); return; }

    const img = await wv.capturePage();
    const cropped = img.crop({
      x: Math.round(x0 - wvRect.left),
      y: Math.round(y0 - wvRect.top),
      width: Math.round(w),
      height: Math.round(h),
    });
    flashEffect();
    await openShotEditor(cropped.toDataURL(), wv.hasAttribute('partition'));
  } catch (e) {
    showToast(t('toast.captureFail') + ': ' + e.message);
  }
}

// --- Mode 3: full page (scroll capture & stitch) ---
async function takeFullPageScreenshot() {
  const wv = getActiveWebview();
  if (!wv) { showToast(t('toast.noShotPage')); return; }
  showToast(t('toast.capturingFull'), 4000);
  let originalY = 0;
  try {
    const m = await wv.executeJavaScript(`(() => {
      const d = document.documentElement;
      return {
        sh: Math.max(d.scrollHeight, document.body ? document.body.scrollHeight : 0),
        vh: window.innerHeight,
        y: window.scrollY,
      };
    })()`);
    if (!m || !m.sh) throw new Error('Cannot read page size');
    originalY = m.y;

    const dpr = await wv.executeJavaScript('window.devicePixelRatio') || 1;
    const vw = wv.clientWidth || 1200;
    const scale = Math.min(1, 1400 / vw);
    const MAXH = 12000;
    const targetH = Math.min(m.sh, MAXH);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vw * scale * dpr));
    canvas.height = Math.max(1, Math.round(targetH * scale * dpr));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const step = Math.max(200, Math.floor(m.vh * 0.9));
    for (let y = 0; y < targetH; y += step) {
      await wv.executeJavaScript(`window.scrollTo(0, ${y}); true`);
      await new Promise(r => setTimeout(r, 260));
      const shot = await wv.capturePage();
      const bmp = await createImageBitmap(new Blob([shot.toPNG()], { type: 'image/png' }));
      const dy = Math.round(y * scale * dpr);
      const dh = Math.round((m.vh * scale * dpr)) + Math.ceil(4 * dpr);
      ctx.drawImage(bmp, 0, 0, bmp.width, bmp.height, 0, dy, canvas.width, dh);
      if (bmp.close) bmp.close();
    }

    await wv.executeJavaScript(`window.scrollTo(0, ${originalY}); true`);
    flashEffect();

    const dataUrl = canvas.toDataURL('image/png');
    const savedPath = await window.electronAPI.screenshotSave({
      dataUrl,
      filename: `waveweb-fullpage-${Date.now()}.png`,
      incognito: wv.hasAttribute('partition'),
    });
    if (savedPath) showToast(t('toast.shotFullSaved'));
    else showToast(t('toast.shotFullFail'));
  } catch (e) {
    try { await wv.executeJavaScript(`window.scrollTo(0, ${originalY}); true`); } catch (_) {}
    showToast(t('toast.shotFullCaptureFail') + ': ' + e.message);
  }
}

// ===== PICTURE IN PICTURE =====
$('btn-pip').addEventListener('click', async () => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (!tab?.webview) return;
  try {
    await tab.webview.executeJavaScript(`
      (function() {
        const video = document.querySelector('video');
        if (video) {
          if (document.pictureInPictureElement) {
            document.exitPictureInPicture();
          } else {
            video.requestPictureInPicture();
          }
        } else {
          alert('Na tej stronie nie znaleziono wideo.');
        }
      })()
    `);
  } catch(e) {
    showToast(t('toast.pipPageUnavailable'));
  }
});

// ===== INCOGNITO TAB =====
function createIncognitoTab(url = null) {
  const id = createTab(url, true);
  showToast(t('toast.incognitoInfo'));
  return id;
}

$('btn-incognito').addEventListener('click', () => createIncognitoTab());

// ===== MOUSE GESTURES =====
const gestureIndicator = (() => {
  const el = document.createElement('div');
  el.id = 'gesture-indicator';
  document.body.appendChild(el);
  return el;
})();

let _gestureStart = null;
let _gestureTimer;

document.addEventListener('mousedown', e => {
  if (e.button === 2) { // right mouse button
    _gestureStart = { x: e.clientX, y: e.clientY };
  }
});

document.addEventListener('mousemove', e => {
  if (!_gestureStart || e.buttons !== 2) return;
  const dx = e.clientX - _gestureStart.x;
  const dy = e.clientY - _gestureStart.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist > 30) {
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (Math.abs(angle) < 30) showGesture(wwT('ui.gForward'));
    else if (Math.abs(angle) > 150) showGesture(wwT('ui.gBack'));
    else if (angle < -60 && angle > -120) showGesture(wwT('ui.gNewTab'));
    else if (angle > 60 && angle < 120) showGesture(wwT('ui.gCloseTab'));
  }
});

document.addEventListener('mouseup', e => {
  if (e.button === 2 && _gestureStart) {
    const dx = e.clientX - _gestureStart.x;
    const dy = e.clientY - _gestureStart.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 50) {
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      if (Math.abs(angle) < 30) { btnForward.click(); e.preventDefault(); }
      else if (Math.abs(angle) > 150) { btnBack.click(); e.preventDefault(); }
      else if (angle < -60 && angle > -120) createTab();
      else if (angle > 60 && angle < 120) closeTab(activeTabId);
    }
    _gestureStart = null;
    hideGesture();
  }
});

function showGesture(text) {
  gestureIndicator.textContent = text;
  gestureIndicator.classList.add('show');
  clearTimeout(_gestureTimer);
}
function hideGesture() {
  gestureIndicator.classList.remove('show');
}

// ===== STATUS BAR =====
function updateStatusBar() {
  const tab = tabs.find(t => t.id === activeTabId);
  const zoomEl = $('status-zoom');
  if (zoomEl) {
    const pct = Math.round((tab?.zoom || 1) * 100);
    zoomEl.textContent = pct + '%';
    // Worth showing only when it differs from the normal size
    zoomEl.classList.toggle('hidden', pct === 100 || !tab?.webview);
  }

  const incEl = $('status-incognito');
  if (incEl) {
    incEl.classList.toggle('hidden', !tab?.incognito);
  }
}

setInterval(updateStatusBar, 2000);

// Show URL in status bar on hover over links
document.addEventListener('mouseover', e => {
  const a = e.target.closest('a[href]');
  if (a) {
    $('status-text').textContent = a.href;
  }
});
document.addEventListener('mouseout', e => {
  if (e.target.closest('a[href]')) $('status-text').textContent = '';
});

// ===== KEYBOARD SHORTCUTS POPUP =====
function hideShortcuts() {
  const popup = $('shortcuts-popup');
  if (!popup || popup.classList.contains('hidden') || popup.classList.contains('closing')) return;
  popup.inert = true;
  popup.classList.add('closing');
  afterAnimation($('shortcuts-modal'), 'scModalOut', () => {
    if (!popup.classList.contains('closing')) return;
    popup.classList.add('hidden');
    popup.classList.remove('closing');
  });
}
$('shortcuts-close').addEventListener('click', hideShortcuts);
$('shortcuts-backdrop').addEventListener('click', hideShortcuts);

function showShortcuts() {
  const popup = $('shortcuts-popup');
  popup.classList.remove('hidden', 'closing');
  popup.inert = false;
}

// notes panel button registered in init

// ===== EXTRA KEYBOARD SHORTCUTS =====
document.addEventListener('keydown', e => {
  // ? key = shortcuts help (not in input)
  if (e.key === '?' && !['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) {
    showShortcuts();
  }

  const ctrl = e.ctrlKey || e.metaKey;
  if (!ctrl) return;

  // Ctrl+Shift combos
  if (e.shiftKey) {
    switch (e.key.toLowerCase()) {
      case 'a': e.preventDefault(); showTabSearch(); break;
      case 'r': e.preventDefault(); toggleReaderMode(); break;
      case 's': e.preventDefault(); takeScreenshot(); break;
      case 'n': e.preventDefault(); createIncognitoTab(); break;
      case 'e': e.preventDefault(); openPanel('sessions'); renderSessionsList(); break;
      case 'x': e.preventDefault(); openPanel('extensions'); renderExtensionsList(); break;
    }
  }

  // Ctrl+D = bookmark (Ctrl+Shift+D is the dark mode switch)
  if (e.key.toLowerCase() === 'd' && !e.shiftKey) {
    e.preventDefault();
    btnBookmarkPage.click();
  }

  // Ctrl+M = notes
  if (e.key.toLowerCase() === 'm' && !e.shiftKey) {
    e.preventDefault();
    openPanel('notes');
    renderNotesList();
  }

  // Ctrl+U = view source
  if (e.key.toLowerCase() === 'u' && !e.shiftKey) {
    e.preventDefault();
    showTabSource();
  }
});


// ===== INIT =====
(async function init() {
  try {
    performance.mark('ww-init');
    await initSettings();
    await loadLocale();

    // AI init: nothing to do — model loads on first message
    $('ai-api-setup')?.classList.remove('hidden');

    // Register notes panel
    PANELS['notes'] = $('panel-notes');

    // Started from a link in another app (WAVEWEB as the default browser)
    const launchUrl = await window.electronAPI.takeLaunchUrl?.().catch(() => null);
    createTab(launchUrl || null);
    initNewtabWaves();
    loadBookmarksBar();
    updateStats();
    updateStatusBar();

    setInterval(updateStats, 30000);

    // Auto-updater
    initUpdater();

    // Vertical tabs restore
    if (localStorage.getItem('ww_vertical_tabs')) {
      document.body.classList.add('vertical-tabs');
      $('tabsbar')?.classList.add('vertical-mode');
      $('btn-vertical-tabs')?.classList.add('active');
    }
    $('btn-vertical-tabs')?.addEventListener('click', toggleVerticalTabs);

    // Quick switcher — close on Ctrl release
    document.addEventListener('keyup', e => {
      if (!e.ctrlKey && !e.metaKey && _qsActive) {
        closeQuickSwitcher();
        if (_qsList[_qsIdx]) switchTab(_qsList[_qsIdx].id);
      }
    });

    // Weather widget
    loadWeatherWidget();
    setInterval(loadWeatherWidget, 600000); // refresh every 10 min

    // Onboarding
    if (!localStorage.getItem('ww_onboarded')) {
      setTimeout(startOnboarding, 400);
    } else {
      setTimeout(maybeAskDefaultBrowser, 4000);
    }
    initDefaultBrowserSetting();

    // Check for last session
  checkLastSession();
  const last = await window.electronAPI.sessionGetLast();
  // After a crash, a power cut or a killed process the offer stays until answered
  let endedBadly = false;
  try { endedBadly = !!(await window.electronAPI.sessionEndedBadly()); } catch (_) {}
  if (last?.tabs?.length > 0) {
    setTimeout(() => {
      const n = last.tabs.length;
      // named so it doesn't hide t(), the translation helper used below
      const restoreToast = showUpdateToast(`
        <div style="display:flex;align-items:center;gap:10px;width:100%;">
          <div class="ww-toast-icon">${wwSvg('layers')}</div>
          <div style="display:flex;flex-direction:column;flex:1;gap:1px;">
            ${endedBadly ? `<span style="font-weight:600;color:var(--text-1);font-size:13px;">${t('toast.crashTitle')}</span>` : ''}
            <span style="font-weight:500;color:var(--text-${endedBadly ? 2 : 1});font-size:${endedBadly ? 12 : 13}px;">${tp('toast.restorePrompt', n, { n })}</span>
          </div>
          <button id="session-restore-toast-btn" style="
            background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;border:none;border-radius:var(--r-sm);
            padding:6px 14px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;
          ">${t('toast.restoreBtn')}</button>
          ${endedBadly ? `<button id="session-restore-toast-no" title="${t('common.close')}" style="background:none;border:none;color:var(--text-3);font-size:13px;cursor:pointer;padding:4px 6px;">✕</button>` : ''}
        </div>
      `, endedBadly ? 0 : 8000);
      restoreToast.querySelector('#session-restore-toast-btn')?.addEventListener('click', () => {
        last.tabs.forEach(tab => (typeof wsRestoreTab === 'function' ? wsRestoreTab(tab) : createTab(tab.url)));
        closeToast(restoreToast);
        showToast(tp('toast.sessionTabsRestored', n, { n }));
      });
      restoreToast.querySelector('#session-restore-toast-no')?.addEventListener('click', () => closeToast(restoreToast));
    }, 1500);
  }

  console.log('%c🌊 WAVEWEB', 'color:#ff1a35;font-weight:900;font-size:18px;');
  console.log('%cBrowser ready', 'color:#ff4444;font-size:12px;');

  performance.mark('ww-ready');
  dismissSplash();
  } catch (err) {
    console.error('[WAVEWEB] Init error:', err);
    dismissSplash();
  }

  function renderClipboardPanel() {
  const list = $('clipboard-list');
  if (!list) return;
  window.electronAPI.clipboardGetHistory().then(items => {
    if (!items || !items.length) {
      list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('📋')}</div><span>${t('clipboard.empty')}</span></div>`;
      return;
    }
    list.innerHTML = items.map(item => {
      const preview = (item.text || '').substring(0, 120).replace(/</g, '&lt;');
      const timeAgo = item.timestamp ? formatTimeAgo(item.timestamp) : '';
      return `<div class="panel-item clip-item" data-id="${esc(item.id)}">
        <div class="panel-item-icon" style="font-size:12px;">${item.pinned ? '📌' : '📋'}</div>
        <div class="panel-item-info">
          <div class="panel-item-title" style="white-space:normal;max-height:36px;overflow:hidden;">${esc(preview)}</div>
          <div class="panel-item-sub">${esc(timeAgo)}${item.pinned ? ' • ' + esc(wwT('ui.pinned')) : ''}</div>
        </div>
        <div class="panel-item-actions">
          <button class="panel-item-btn" data-action="copy" title="${esc(wwT('common.copy'))}">📋</button>
          <button class="panel-item-btn" data-action="pin" title="${item.pinned ? 'Odepnij' : 'Przypnij'}">${item.pinned ? '📌' : '📎'}</button>
          <button class="panel-item-btn danger" data-action="delete" title="${esc(wwT('common.delete'))}">✕</button>
        </div>
      </div>`;
    }).join('');

    list.querySelectorAll('.panel-item').forEach(el => {
      const id = el.dataset.id;
      el.querySelector('[data-action="copy"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        const item = items.find(i => i.id === id);
        if (item) { await window.electronAPI.clipboardCopy(item.text); showToast(t('toast.copied')); }
      });
      el.querySelector('[data-action="pin"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.electronAPI.clipboardPin(id);
        renderClipboardPanel();
      });
      el.querySelector('[data-action="delete"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.electronAPI.clipboardDelete(id);
        renderClipboardPanel();
      });
    });
  });
}
$('clipboard-clear-btn')?.addEventListener('click', async () => {
  await window.electronAPI.clipboardClear(true);
  renderClipboardPanel();
  showToast(t('toast.clipboardCleared'));
});
$('clipboard-search')?.addEventListener('input', () => {
  const q = ($('clipboard-search')?.value || '').toLowerCase();
  const items = $('clipboard-list')?.querySelectorAll('.panel-item') || [];
  items.forEach(el => {
    const text = el.textContent.toLowerCase();
    el.style.display = text.includes(q) ? '' : 'none';
  });
});

function formatTimeAgo(ts) {
  const diff = Date.now() - ts;
  return wwAgo(diff);
}

// ===== PERFORMANCE PANEL =====
function formatUptime(sec) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  let s = '';
  if (d) s += d + 'd ';
  if (h) s += h + 'h ';
  if (m) s += m + 'm';
  return s.trim() || '0m';
}

let _perfInterval = null;
let _perfPoints = [];

function perfBarClass(pct) {
  if (pct >= 85) return 'danger';
  if (pct >= 60) return 'warn';
  return '';
}

function perfHealth(cpu, memPct) {
  if (cpu >= 85 || memPct >= 90) return { text: wwT('ui.perfHigh'), cls: 'danger' };
  if (cpu >= 55 || memPct >= 70) return { text: wwT('ui.perfMid'), cls: 'warn' };
  return { text: wwT('ui.perfOk'), cls: 'ok' };
}

function perfChartBars(container, points, maxVal, unit) {
  const el = $(container);
  if (!el) return;
  if (!points || !points.length) { el.innerHTML = '<span class="perf-chart-empty">collecting…</span>'; return; }
  const last = Math.max(1, maxVal || 100);
  let html = '';
  for (let i = 0; i < points.length; i++) {
    const v = points[i];
    const pct = Math.min(100, (v / last) * 100);
    const hpx = Math.max(3, Math.round((pct / 100) * 56));
    const cls = perfBarClass(pct);
    html += `<span class="perf-chart-bar ${cls}" style="height:${hpx}px" title="${unit ? unit + ': ' : ''}${unit === 'MB/GB' ? formatBytes(v) : Math.round(v * 10) / 10}"></span>`;
  }
  el.innerHTML = html;
}

function renderPerfPanel() {
  if (_perfInterval) clearInterval(_perfInterval);

  const setBar = (id, pct, clsId) => {
    const el = $(id);
    if (!el) return;
    el.style.width = Math.min(100, pct || 0) + '%';
    el.classList.remove('danger', 'warn');
    const c = perfBarClass(pct);
    if (c) el.classList.add(c);
  };
  const setText = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
  const paint = (s) => {
    if (!s) return;
    const e = s.electron || {}, sys = s.system || {};
    setText('perf-sys-ram', `${formatBytes(sys.usedMem || 0)} / ${formatBytes(sys.totalMem || 0)}`);
    setBar('perf-sys-ram-bar', sys.memPercent);
    setText('perf-elec-heap', `${formatBytes(e.heapUsed || 0)} / ${formatBytes(e.heapTotal || 0)}`);
    setBar('perf-elec-heap-bar', e.heapTotal ? ((e.heapUsed || 0) / e.heapTotal) * 100 : 0);
    setText('perf-cpu-load', `${e.appCpuPct || 0}%`);
    setBar('perf-cpu-bar', e.appCpuPct);
    setText('perf-cpu-cores', (sys.cpuCores || '—') + ' core' + ((sys.cpuCores || 0) === 1 ? '' : 's'));
    setText('perf-rss', formatBytes(e.rss || 0));
    setText('perf-heap-used', formatBytes(e.heapUsed || 0));
    setText('perf-heap-total', formatBytes(e.heapTotal || 0));
    setText('perf-external', formatBytes(e.external || 0));
    setText('perf-procs', (e.appProcesses || '—') + ' procs');
    setText('perf-total-mem', formatBytes(sys.totalMem || 0));
    setText('perf-free-mem', formatBytes(sys.freeMem || 0));
    setText('perf-cpu-model', sys.cpuModel || '—');
    setText('perf-uptime', formatUptime(sys.uptime || 0));
    setText('perf-platform', (sys.platform || '') + ' ' + (sys.arch || ''));
    setText('perf-load1', sys.loadAvg1 ?? '—');
    setText('perf-load5', sys.loadAvg5 ?? '—');
    setText('perf-load15', sys.loadAvg15 ?? '—');

    // Charts
    setText('perf-cpu-now', (e.appCpuPct || 0) + '%');
    setText('perf-mem-now', formatBytes(e.rss || 0));
    if (_perfPoints.length > 60) _perfPoints.shift();
    _perfPoints.push({
      cpu: e.appCpuPct || 0,
      mem: e.rss || 0,
      memPct: sys.memPercent || 0,
    });
    perfChartBars('perf-cpu-chart', _perfPoints.map(p => p.cpu), 100, 'CPU');
    const memTotal = e.heapTotal || 0;
    perfChartBars('perf-mem-chart', _perfPoints.map(p => p.mem), memTotal > 0 ? memTotal : 1024 * 1024 * 1024, 'MB/GB');

    // Health
    const health = perfHealth(e.appCpuPct || 0, parseFloat(sys.memPercent) || 0);
    const dot = $('perf-health-dot');
    const t = $('perf-health-text');
    if (dot) { dot.className = 'perf-health-dot ' + health.cls; }
    if (t) t.textContent = health.text;
  };
  const update = async () => {
    try {
      const s = await window.electronAPI.perfGetStats();
      paint(s);
    } catch (err) {
      console.error('[perf] failed:', err);
    }
  };
  paint({ electron: {}, system: {} });
  _perfPoints = [];
  update();
  _perfInterval = setInterval(update, 2000);
}

// ===== USER SCRIPTS PANEL =====
async function renderScriptsPanel() {
  const list = $('scripts-list');
  if (!list) return;
  const scripts = await window.electronAPI.userScriptsGet();
  if (!scripts || !scripts.length) {
    list.innerHTML = `<div class="panel-empty"><div class="panel-empty-icon">${wwIconHtml('📜')}</div><span>${t('scripts.empty')}</span></div>`;
    return;
  }
  let status = {};
  try { status = (await window.electronAPI.userScriptsStatus(tabs.find(x => x.id === activeTabId)?.url || '')) || {}; } catch (_) {}
  // where a script runs: its own list of sites (a Tampermonkey header) or the pattern field
  const where = (s, st) => (st && st.sites && (!s.pattern || s.pattern === '*') ? tp('scripts.sites', st.sites, { n: st.sites }) : esc(s.pattern || '*'));
  // how it is doing: an error, a missing library, running on the page in front
  const state = st => {
    if (!st) return '';
    const first = String(st.error || '').split('\n')[0].replace(/\(line (\d+)\)$/, (m, n) => t('scripts.atLine', { n }));
    if (first) return `<div class="script-state bad" title="${esc(st.error)}">${t('scripts.error', { msg: esc(first) })}</div>`;
    if (st.assetError) return `<div class="script-state bad" title="${esc(st.assetError)}">${t('scripts.libFailed')}</div>`;
    if (st.waiting) return `<div class="script-state">${t('scripts.libWaiting')}</div>`;
    const lines = [];
    if (st.here) lines.push(`<div class="script-state good">${t(st.runs ? 'scripts.runsHere' : 'scripts.reloadToRun')}</div>`);
    if (st.unsupported && st.unsupported.length) lines.push(`<div class="script-state" title="${esc(st.unsupported.join(', '))}">${t('scripts.unsupported', { list: esc(st.unsupported.slice(0, 3).join(', ')) })}</div>`);
    return lines.join('');
  };
  list.innerHTML = scripts.map((s, i) => `
    <div class="panel-item script-item" data-index="${i}">
      <div class="panel-item-icon" style="font-size:12px;">${s.type === 'css' ? '🎨' : '📜'}</div>
      <div class="panel-item-info">
        <div class="panel-item-title">${esc(s.name || t('scripts.unnamed'))}</div>
        <div class="panel-item-sub">${where(s, status[s.id])} • ${s.type || 'js'}${s.enabled !== false ? '' : ' • ' + t('scripts.disabled')}</div>
        ${state(status[s.id])}
      </div>
      <div class="panel-item-actions">
        <button class="panel-item-btn" data-action="edit" title="${t('common.edit')}">✏️</button>
        <button class="panel-item-btn danger" data-action="delete" title="${t('common.delete')}">✕</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.script-item').forEach(el => {
    el.querySelector('[data-action="edit"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(el.dataset.index);
      editScript(idx, scripts[idx]);
    });
    el.querySelector('[data-action="delete"]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const idx = parseInt(el.dataset.index);
      scripts.splice(idx, 1);
      await window.electronAPI.userScriptsSave(scripts);
      renderScriptsPanel();
      showToast(t('toast.scriptDeleted'));
      if (typeof wwDaily !== 'undefined') wwDaily.scriptsChanged();
    });
  });
}

let _editScriptIdx = -1;
let _editScriptNew = false;   // the editor holds a script that is not saved yet
function editScript(idx, script) {
  const editor = $('scripts-editor');
  if (!editor) return;
  _editScriptIdx = idx;
  _editScriptNew = idx < 0;
  editor.classList.remove('hidden');
  $('scripts-list').classList.add('hidden');
  $('script-name').value = script?.name || '';
  $('script-type').value = script?.type || 'js';
  $('script-pattern').value = script?.pattern || '*';
  $('script-code').value = script?.code || '';
  $('script-delete-btn')?.classList.toggle('hidden', idx < 0);
  $('script-name').focus();
  editor.scrollTop = 0;
  scriptHeaderHint(false);
}

// What a Tampermonkey / Greasemonkey header (// ==UserScript== …) says about a script
function scriptHeader(code) {
  const m = /^[ \t]*\/\/[ \t]*==UserScript==[ \t]*\r?\n([\s\S]*?)^[ \t]*\/\/[ \t]*==\/UserScript==/m.exec(String(code || ''));
  if (!m) return null;
  const all = key => [...m[1].matchAll(new RegExp('^[ \\t]*//[ \\t]*@' + key + '[ \\t]+(.+?)[ \\t]*$', 'gm'))].map(x => x[1]);
  return { name: all('name')[0] || '', sites: all('match').length + all('include').length };
}
function scriptHeaderHint(fill) {
  const hint = $('script-hint');
  if (!hint) return;
  const head = $('script-type').value === 'css' ? null : scriptHeader($('script-code').value);
  if (head && fill && !$('script-name').value.trim() && head.name) $('script-name').value = head.name.slice(0, 120);
  hint.textContent = head ? (head.sites ? tp('scripts.hintSites', head.sites, { n: head.sites }) : t('scripts.hintHeader')) : '';
  hint.classList.toggle('hidden', !head);
}
$('script-code')?.addEventListener('input', () => scriptHeaderHint(true));
$('script-type')?.addEventListener('change', () => scriptHeaderHint(false));

function closeScriptEditor() {
  _editScriptIdx = -1;
  _editScriptNew = false;
  $('scripts-editor')?.classList.add('hidden');
  $('scripts-list')?.classList.remove('hidden');
}

$('scripts-add-btn')?.addEventListener('click', () => editScript(-1, null));
$('script-cancel-btn')?.addEventListener('click', closeScriptEditor);
$('scripts-save-btn')?.addEventListener('click', async () => {
  if (_editScriptIdx < 0 && !_editScriptNew) return;
  const scripts = await window.electronAPI.userScriptsGet() || [];
  const data = {
    name: $('script-name').value.trim(),
    type: $('script-type').value,
    pattern: $('script-pattern').value.trim() || '*',
    code: $('script-code').value,
    enabled: true,
  };
  if (!data.name) { showToast(t('toast.scriptNameReq')); return; }
  if (_editScriptNew || _editScriptIdx >= scripts.length) scripts.push(data);
  else {
    // what a script has stored is kept under its id: an edit must not lose it
    if (scripts[_editScriptIdx] && scripts[_editScriptIdx].id) data.id = scripts[_editScriptIdx].id;
    scripts[_editScriptIdx] = data;
  }
  await window.electronAPI.userScriptsSave(scripts);
  closeScriptEditor();
  renderScriptsPanel();
  // a script starts with the page: the pages already open need a reload
  showToast(t(data.type === 'css' ? 'toast.scriptSaved' : 'toast.scriptSavedReload'));
  if (typeof wwDaily !== 'undefined') wwDaily.scriptsChanged();
});

$('script-delete-btn')?.addEventListener('click', async () => {
  if (_editScriptIdx < 0) return;
  const scripts = await window.electronAPI.userScriptsGet() || [];
  if (_editScriptIdx < scripts.length) {
    scripts.splice(_editScriptIdx, 1);
    await window.electronAPI.userScriptsSave(scripts);
  }
  closeScriptEditor();
  renderScriptsPanel();
  showToast(t('toast.scriptDeleted'));
  if (typeof wwDaily !== 'undefined') wwDaily.scriptsChanged();
});

window.renderScriptsPanel = renderScriptsPanel;
window.editScript = editScript;   // daily.js opens the editor for "style for this site"
// a script ran, failed or got its library: the open list shows it
window.electronAPI.onUserScriptsStatus?.(() => {
  if ($('panel-scripts')?.classList.contains('open') && !$('scripts-list')?.classList.contains('hidden')) renderScriptsPanel();
});
  const tabPreviewEl = document.getElementById('tab-preview');
  const tabPreviewImg = document.getElementById('tab-preview-img');
  const tabPreviewTitle = document.getElementById('tab-preview-title');
  const tabPreviewUrl = document.getElementById('tab-preview-url');
  let activePreviewTab = null;

  function showTabPreview(id, tabEl) {
    const tab = tabs.find(t => t.id === id);
    if (!tab || id === activeTabId) return;
    if (!tab.webview && !tab.sleeping) return;
    const mode = wwLook.get('tabPreview');
    if (mode === 'off') return;
    tabPreviewEl.classList.toggle('tp-text', mode === 'text');
    activePreviewTab = id;

    // Position below the tab
    const rect = tabEl.getBoundingClientRect();
    const previewWidth = 260;
    let left = rect.left + (rect.width / 2) - (previewWidth / 2);
    left = Math.max(8, Math.min(left, window.innerWidth - previewWidth - 8));
    tabPreviewEl.style.left = left + 'px';

    // Set info
    tabPreviewTitle.textContent = tab.title || t('common.untitled');
    tabPreviewUrl.textContent = tab.url || 'about:blank';

    // A sleeping tab has no page to capture: say so, and what it saved
    tabPreviewEl.classList.toggle('is-sleeping', !!tab.sleeping);
    if (tab.sleeping) {
      tabPreviewImg.style.opacity = '0';
      tabPreviewEl.querySelector('.tp-sleep-sub').textContent = tab.sleepMemKB > 0
        ? t('tabSleep.previewMem', { mem: fmtMem(tab.sleepMemKB) })
        : t('tabSleep.previewWake');
      tabPreviewEl.classList.remove('hidden');
      return;
    }

    if (mode === 'text') { tabPreviewEl.classList.remove('hidden'); return; }

    // A page that is not on screen is not painted, so it cannot be captured
    // now (asking for a capture never got an answer, and the preview waited
    // for ever). The picture is the one kept when the tab was last on screen
    // (canvasRememberTab, on leaving a tab), as long as the tab is still on
    // that site. A tab that has no picture yet - opened in the background and
    // never looked at - shows its title and address only.
    const kept = tab.thumb && tab.thumb.src && sameSite(tab.thumb.url, tab.url) ? tab.thumb.src : '';
    if (kept) {
      if (tabPreviewImg.getAttribute('src') !== kept) tabPreviewImg.src = kept;
      tabPreviewImg.style.opacity = '1';
    } else {
      tabPreviewImg.style.opacity = '0';
      tabPreviewEl.classList.add('tp-text');
    }
    tabPreviewEl.classList.remove('hidden');
  }

  function sameSite(a, b) {
    try { return new URL(a).host === new URL(b).host; } catch (_) { return false; }
  }

  function hideTabPreview() {
    activePreviewTab = null;
    tabPreviewEl.classList.add('hidden');
  }

  window.renderClipboardPanel = renderClipboardPanel;
  window.renderPerfPanel = renderPerfPanel;
  window.renderScriptsPanel = renderScriptsPanel;
  window.formatTimeAgo = formatTimeAgo;
  window.hideTabPreview = hideTabPreview;
  window.showTabPreview = showTabPreview;
})();
