const { app, BrowserWindow, ipcMain, session, dialog, shell, Notification, webContents, clipboard, net, Menu, utilityProcess } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const https = require('https');
const AdblockEngine = require('./adblock-engine');
const { NET_TYPE_MAP } = require('./adblock-engine');
const webstore = require('./webstore');

let mainWindow;

// ===== AUTO UPDATER =====
// electron-updater takes ~140 ms to load, so it is not loaded while the
// browser starts: the first check waits until the window is up.
const bootedAt = Date.now();
let _autoUpdater = null;
let downloadedUpdateVersion = '';
const updaterFail = (err) => {
  console.error('[updater] check failed:', err && err.stack ? err.stack : err);
  if (mainWindow) mainWindow.webContents.send('update-error', (err && err.message) || 'Nieznany błąd aktualizacji');
};
function loadUpdater() {
  if (_autoUpdater) return _autoUpdater;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = { info: (m) => console.log('[updater]', m), warn: (m) => console.warn('[updater]', m), error: (m) => console.error('[updater]', m), debug: (m) => {} };

  autoUpdater.on('checking-for-update', () => {
    if (mainWindow) mainWindow.webContents.send('update-checking');
  });

  autoUpdater.on('update-available', (info) => {
    if (mainWindow) mainWindow.webContents.send('update-available', {
      version: info.version,
      releaseDate: info.releaseDate,
      releaseNotes: info.releaseNotes || '',
    });
  });

  autoUpdater.on('update-not-available', () => {
    if (mainWindow) mainWindow.webContents.send('update-not-available');
  });

  autoUpdater.on('download-progress', (progress) => {
    if (mainWindow) mainWindow.webContents.send('update-download-progress', {
      percent: progress.percent,
      bytesPerSecond: progress.bytesPerSecond,
      transferred: progress.transferred,
      total: progress.total,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    downloadedUpdateVersion = info.version;
    if (mainWindow) mainWindow.webContents.send('update-downloaded', {
      version: info.version,
      releaseDate: info.releaseDate,
    });
  });

  autoUpdater.on('error', (err) => {
    if (mainWindow) mainWindow.webContents.send('update-error', err.message);
  });
  _autoUpdater = autoUpdater;
  return autoUpdater;
}
function withUpdater(run) {
  const wait = _autoUpdater ? 0 : Math.max(0, 4000 - (Date.now() - bootedAt));
  const go = () => { try { run(loadUpdater()); } catch (err) { updaterFail(err); } };
  if (wait) setTimeout(go, wait); else go();
}

// ===== DEFAULT BROWSER =====
// When WAVEWEB is the default browser, Windows starts it with the link or the
// web file to open as an argument ("WAVEWEB.exe" "https://..." / "C:\...\page.html").
const LAUNCH_FILE_EXT = new Set(['.htm', '.html', '.xhtml', '.shtml', '.svg', '.pdf', '.webp']);
function launchArgToUrl(arg) {
  const a = String(arg || '').trim();
  if (!a || a.startsWith('-')) return null;
  if (/^https?:\/\//i.test(a)) {
    try { return new URL(a).href; } catch (_) { return null; }
  }
  if (/^file:\/\//i.test(a)) return a;
  if (!path.isAbsolute(a) || !LAUNCH_FILE_EXT.has(path.extname(a).toLowerCase())) return null;
  try { return fs.statSync(a).isFile() ? require('url').pathToFileURL(a).href : null; } catch (_) { return null; }
}
function launchUrlFromArgs(argv) {
  for (const arg of argv.slice(1)) {
    const url = launchArgToUrl(arg);
    if (url) return url;
  }
  return null;
}
// A link the browser was started with; the window takes it once it is ready.
let pendingLaunchUrl = launchUrlFromArgs(process.argv);
// Started from the shortcut of a site installed as an app (src/site-apps.js)
let pendingSiteApp = require('./site-apps').idFromArgs(process.argv);
let siteApps = null;
ipcMain.handle('take-launch-url', () => {
  const url = pendingLaunchUrl;
  pendingLaunchUrl = null;
  return url;
});

function regQuery(key, value) {
  return new Promise(resolve => {
    require('child_process').execFile('reg', ['query', key, '/v', value], { windowsHide: true }, (err, out) => {
      if (err) return resolve(null);
      const m = String(out).match(new RegExp('\\s' + value + '\\s+REG_\\w+\\s+(.*)'));
      resolve(m ? m[1].trim() : null);
    });
  });
}
async function defaultBrowserStatus() {
  if (process.platform !== 'win32') {
    return { supported: true, registered: true, isDefault: app.isDefaultProtocolClient('https'), scope: null };
  }
  const [user, machine, https, http] = await Promise.all([
    regQuery('HKCU\\Software\\RegisteredApplications', 'WAVEWEB'),
    regQuery('HKLM\\Software\\RegisteredApplications', 'WAVEWEB'),
    regQuery('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', 'ProgId'),
    regQuery('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', 'ProgId'),
  ]);
  return {
    supported: true,
    registered: !!(user || machine),
    scope: user ? 'user' : machine ? 'machine' : null,
    isDefault: https === 'WAVEWEBURL' && (!http || http === 'WAVEWEBURL'),
  };
}
ipcMain.handle('default-browser-status', () => defaultBrowserStatus());
// Windows 10/11 do not let a program make itself the default browser, so this
// opens Settings on WAVEWEB's page, where the user confirms with one click.
ipcMain.handle('default-browser-open', async () => {
  const st = await defaultBrowserStatus();
  if (process.platform !== 'win32') return { ok: app.setAsDefaultProtocolClient('https') && app.setAsDefaultProtocolClient('http') };
  if (!st.registered) return { ok: false, reason: 'not-registered' };
  const q = st.scope === 'machine' ? 'registeredAppMachine' : 'registeredAppUser';
  try { await shell.openExternal('ms-settings:defaultapps?' + q + '=WAVEWEB'); }
  catch (_) { await shell.openExternal('ms-settings:defaultapps').catch(() => {}); }
  return { ok: true };
});

// Single instance lock — a link clicked in another app opens in the window
// that is already running instead of starting a second browser.
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine) => {
    // the shortcut of an installed site: its own window, the browser stays where it is
    const appId = require('./site-apps').idFromArgs(commandLine);
    if (appId && siteApps && siteApps.open(appId)) return;
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      const url = launchUrlFromArgs(commandLine);
      if (url) mainWindow.webContents.send('open-link-newtab', url);
    }
  });
}

// ===== DATA PATHS =====
const userDataPath = app.getPath('userData');
const downloadsPath = app.getPath('downloads');
const historyFile = path.join(userDataPath, 'history.json');
const bookmarksFile = path.join(userDataPath, 'bookmarks.json');
const settingsFile = path.join(userDataPath, 'settings.json');
const tabGroupsFile = path.join(userDataPath, 'tab-groups.json');
const clipboardFile = path.join(userDataPath, 'clipboard.json');
const userScriptsFile = path.join(userDataPath, 'user-scripts.json');

function getDownloadPath() {
  const s = loadJSON(settingsFile, {});
  return s.downloadPath || downloadsPath;
}

function getHostSafe(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; }
}

// ===== AUTH HOST WHITELIST =====
// Full network bypass for OAuth / social-login ecosystems. Google, Facebook,
// Microsoft and others load many sub-resources (scripts, fonts, images) from
// companion domains that do NOT match AUTH_ALLOW regexes but are REQUIRED for
// the login flow to complete. Treating these hosts as always-allowed prevents
// the ad blocker from silently breaking "Sign in with ..." buttons.
const AUTH_HOSTS = [
  'accounts.google.com', 'myaccount.google.com', 'ssl.gstatic.com',
  'www.gstatic.com', 'lh3.googleusercontent.com', 'lh5.googleusercontent.com',
  'lh6.googleusercontent.com', 'googleusercontent.com', 'play.google.com',
  'googleapis.com', 'gstatic.com', 'client4.google.com', 'accounts.youtube.com',
  'apis.google.com', 'oauth.googleusercontent.com',
  'connect.facebook.net', 'connect.facebook.com', 'www.facebook.com', 'm.facebook.com',
  'fbcdn.net', 'facebook.com',
  'login.microsoftonline.com', 'login.microsoft.com', 'login.live.com',
  'microsoftonline.com', 'graph.microsoft.com', 'graph.windows.net',
  'github.com', 'githubusercontent.com', 'githublogin.com', 'github-cloud.s3.amazonaws.com',
  'appleid.apple.com', 'apple.com', 'icloud.com',
  'discord.com', 'discordapp.com', 'cdn.discordapp.com',
  'id.twitch.tv', 'accounts.twitch.tv', 'twitch.tv',
  'accounts.spotify.com', 'spotify.com', 'scdn.co',
  'login.yahoo.com', 'yahoo.com', 'oath.com',
  'auth.linkedin.com', 'linkedin.com', 'static.licdn.com',
  'oauth.reddit.com', 'reddit.com', 'redd.it',
  'login.vk.com', 'vk.com', 'id.vk.com',
  'login.facebook.com', 'www.linkedin.com',
  'twitter.com', 'x.com', 'platform.twitter.com', 'abs.twimg.com', 'twimg.com',
  'login.paypal.com', 'paypal.com',
  'steamcommunity.com', 'steampowered.com',
  'dropbox.com', 'gitlab.com', 'bitbucket.org', 'atlassian.com',
];

function isAuthHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return AUTH_HOSTS.some(d => host === d || host.endsWith('.' + d));
  } catch (_) { return false; }
}

// Texts made here (dialogs, errors) follow the language of the interface.
const uiPl = () => (loadJSON(settingsFile, {}).lang || 'pl') === 'pl';
const L = (pl, en) => (uiPl() ? pl : en);
// an error from a module that carries its English text in ".en"
const errText = (err) => (uiPl() ? err.message : (err.en || err.message)) || String(err);

function loadJSON(file, def) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {}
  return def;
}

function saveJSON(file, data) {
  try { fs.writeFileSync(file, JSON.stringify(data, null, 2)); } catch (e) {}
}

// Site permissions, privacy statistics, import from other browsers
const extras = require('./extras')({
  userDataPath,
  loadJSON,
  saveJSON,
  getMainWindow: () => mainWindow,
  files: { bookmarks: bookmarksFile, history: historyFile },
});

// Wave AI through Claude with the user's own API key
require('./ai-cloud')({ userDataPath, getMainWindow: () => mainWindow });
// Browsing memory (page text and pictures, local only)
const memory = require('./memory')({ userDataPath });
const watch = require('./watch')({ userDataPath, getMainWindow: () => mainWindow });

// ===== AD BLOCK PRO =====
let AD_PATTERNS = [];
let adBlockEnabled = true;
let adBlockStats = { total: 0, domains: {} };
let adWhitelist = [];
let customFilters = [];
const adblockFile = path.join(userDataPath, 'adblock.json');
const whitelistFile = path.join(userDataPath, 'ad-whitelist.json');

function loadAdBlockData() {
  const data = loadJSON(adblockFile, {});
  customFilters = data.customFilters || [];
  adWhitelist = loadJSON(whitelistFile, []);
}

function saveAdBlockData() {
  saveJSON(adblockFile, { customFilters });
}

function saveWhitelist() {
  saveJSON(whitelistFile, adWhitelist);
}

// Built-in pattern library (expanded)
const BUILTIN_PATTERNS = [
  // Ad networks
  /doubleclick\.net/, /googlesyndication\.com/, /googletagmanager\.com/,
  /googleadservices\.com/, /googleads\.g\.doubleclick\.net/, /adservice\.google\./,
  /pagead2\.googlesyndication/, /ad\.google\.com/,
  /facebook\.com\/tr/, /connect\.facebook\.net\/.*\/analytics/,
  /ads\.twitter\.com/, /analytics\.twitter\.com/, /platform\.twitter\.com\/i\/adsct/,
  /amazon-adsystem\.com/, /adtago\.s3\.amazonaws\.com/,
  
  // Ad exchanges & DSPs
  /adnxs\.com/, /adsrvr\.org/, /advertising\.com/, /adbrite\.com/,
  /adcolony\.com/, /admob\.com/, /moatads\.com/, /rubiconproject\.com/,
  /pubmatic\.com/, /openx\.net/, /criteo\.com/, /casalemedia\.com/,
  /contextweb\.com/, /dotomi\.com/, /exelator\.com/, /mathtag\.com/,
  /media\.net/, /outbrain\.com/, /taboola\.com/, /tidaltv\.com/,
  /tremorhub\.com/, /triplelift\.com/, /undertone\.com/, /yieldmo\.com/,
  /yieldmanager\.com/, /yieldlab\.net/, /spotx\.tv/, /indexww\.com/,
  /sovrn\.com/, /sharethrough\.com/, /adzerk\.net/, /reachmod\.com/,
  /krxd\.net/, /rlcdn\.com/, /agkn\.com/, /demdex\.net/,
  /adsafeprotected\.com/, /moat\.com/, /integral\.ad/,
  
  // Analytics & tracking
  /scorecardresearch\.com/, /quantserve\.com/, /comscore\.com/,
  /bing\.com\/bat\.js/, /bat\.bing\.com/,
  /hotjar\.com/, /mixpanel\.com/, /segment\.com\/analytics/,
  /amplitude\.com/, /fullstory\.com/, /heap\.io/, /mouseflow\.com/,
  /clicky\.com/, /statcounter\.com/, /histats\.com/,
  /googletagmanager\.com\/ns\.html/,
  
  // Content & recommendation
  /taboola\.com\/.*\/widget/, /outbrain\.com\/.*\/widget/,
  /revcontent\.com/, /contentad\.com/, /mgid\.com/,
  
  // Remarketing / retargeting
  /adroll\.com/, /criteo\.com\/.*\/retargeting/, /perfectaudience\.com/,
  /addthis\.com/, /addtoany\.com/, /sharethis\.com/,
  
  // Popunders / popups
  /popads\.net/, /popcash\.net/, /propellerads\.com/,
  /trafficjunky\.net/, /exoclick\.com/, /juicyads\.com/,
  /adsterra\.com/, /clickadu\.com/, /adbucks\.pw/,
  
  // Malvertising / unwanted
  /adf\.ly/, /shorte\.st/, /linkbucks\.com/, /adfly\.com/,
  /adfoc\.us/, /bc\.vc/, /destyy\.com/, /ow\.ly\/.*\/sess/,
  
  // Social widgets & buttons (tracking)
  /platform\.twitter\.com\/widgets/, /platform\.linkedin\.com\/in\/?/,
  /apis\.google\.com\/js\/plusone\.js/, /connect\.facebook\.net\/en_US\/sdk/,
  
  // Generic ad patterns
  /\/ads\//, /\/adz\//, /\/banners?\//, /\/sponsor/,
  /\/analytics\//, /\/pixel\//, /\/beacon\//,
  // the name must start a path segment, or "load.php" / "upload.js" match too
  /[\/_.-]ad\.(?:js|php)\b/, /[\/_.-]ads\.js\b/, /analytics\.js/,
  /\.ads\b/, /\b_ad\b/, /\badframe/,
  
  // Common CDN ad patterns
  /cdn\.adpushup\.com/, /cdn\.taboola\.com/, /cdn\.outbrain\.com/,
  /cdn\.criteo\.net/, /cdn\.moat\.com/, /cdn\.adsafeprotected\.com/,
  
  // Crypto miners (detection)
  /coinhive\.com/, /miner\./, /cryptoloot\.pro/,
];

// ===== HTTPS-ONLY MODE + FINGERPRINT PROTECTION =====
// Both are on by default. HTTPS-only upgrades top-level http:// navigations to
// https://; when the secure version fails, the renderer shows a warning cover
// (it asks httpsOnlyCheck whether a failed address was one we upgraded).
let httpsOnlyEnabled = true;
let fpProtectEnabled = true;
let fpExceptions = [];
// Changes every launch, so a site cannot link visits across sessions; the
// per-site seed is derived from it in the page, keeping one site consistent.
const fpSessionKey = crypto.randomBytes(16).toString('hex');
const httpsAllowedHosts = new Set();   // "Open anyway" — remembered until restart
const httpsUpgraded = new Map();       // https url -> { http url, time }
const httpsUpgradeTimes = new Map();   // host -> recent upgrade timestamps (loop guard)

function applyPrivacySettings(s) {
  httpsOnlyEnabled = s.httpsOnly !== false;
  fpProtectEnabled = s.fpProtect !== false;
  fpExceptions = Array.isArray(s.fpExceptions) ? s.fpExceptions.filter(h => typeof h === 'string') : [];
  applyWebRtcPolicy(s.webrtcProtect !== false);
  applySecureDns(typeof s.secureDns === 'string' ? s.secureDns : 'cloudflare');
}

// ===== WEBRTC IP PROTECTION =====
// Video calls keep working, but a page can no longer read this computer's
// local network addresses, or its real IP past a VPN: WebRTC only uses the
// interface the system routes public traffic through.
let webrtcProtectEnabled = true;
const WEBRTC_SAFE = 'default_public_interface_only';
function applyWebRtcPolicy(on) {
  webrtcProtectEnabled = on;
  for (const wc of webContents.getAllWebContents()) {
    try { wc.setWebRTCIPHandlingPolicy(on ? WEBRTC_SAFE : 'default'); } catch (_) {}
  }
}
app.on('web-contents-created', (event, wc) => {
  try { if (webrtcProtectEnabled) wc.setWebRTCIPHandlingPolicy(WEBRTC_SAFE); } catch (_) {}
});

// ===== SECURE DNS (DNS over HTTPS) =====
// "automatic" mode: lookups go encrypted to the chosen provider, and fall back
// to the system's normal DNS whenever that fails (captive Wi-Fi, firewalls),
// so turning it on can never cut the browser off the internet.
const SECURE_DNS_SERVERS = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  google: 'https://dns.google/dns-query',
  quad9: 'https://dns.quad9.net/dns-query',
};
let secureDnsApplied = null;
function applySecureDns(provider) {
  if (!app.isReady() || provider === secureDnsApplied) return;
  try {
    const server = SECURE_DNS_SERVERS[provider];
    if (server) {
      app.configureHostResolver({ enableBuiltInResolver: true, secureDnsMode: 'automatic', secureDnsServers: [server] });
    } else {
      app.configureHostResolver({ secureDnsMode: 'off', secureDnsServers: [] });
    }
    secureDnsApplied = provider;
  } catch (e) { console.warn('[secure-dns]', e.message); }
}

// Hosts that normally have no certificate: the machine itself, the home
// network (routers, printers, NAS) and single-label intranet names.
function isLocalHost(host) {
  if (!host) return true;
  if (host.startsWith('[')) return true; // IPv6 literal
  if (!host.includes('.')) return true;
  if (/\.(local|localhost|lan|home|internal|test|arpa)$/i.test(host)) return true;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const a = +m[1], b = +m[2];
    return a === 10 || a === 127 || a === 0 || (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  return false;
}

// Returns the https:// address to send a top-level request to, or null to
// leave it alone. Sets `loop` when the site keeps sending us back to http.
function httpsUpgradeFor(rawUrl) {
  if (!httpsOnlyEnabled || !rawUrl.startsWith('http://')) return null;
  let u;
  try { u = new URL(rawUrl); } catch (_) { return null; }
  const host = u.hostname.toLowerCase();
  if (u.port && u.port !== '80') return null; // dev servers etc. rarely speak TLS on the same port
  if (isLocalHost(host) || httpsAllowedHosts.has(host)) return null;
  const now = Date.now();
  const recent = (httpsUpgradeTimes.get(host) || []).filter(time => now - time < 6000);
  recent.push(now);
  httpsUpgradeTimes.set(host, recent);
  // The https page redirected back to http several times in a row: the site
  // has no working secure version.
  if (recent.length > 3) { httpsUpgradeTimes.delete(host); return { loop: true }; }
  u.protocol = 'https:';
  const target = u.toString();
  httpsUpgraded.set(target, { http: rawUrl, time: now });
  if (httpsUpgraded.size > 200) httpsUpgraded.delete(httpsUpgraded.keys().next().value);
  return { url: target };
}

ipcMain.handle('https-only-check', (e, url) => {
  const hit = typeof url === 'string' && httpsUpgraded.get(url);
  return hit && Date.now() - hit.time < 5 * 60 * 1000 ? hit.http : null;
});
ipcMain.handle('https-only-allow', (e, url) => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host) httpsAllowedHosts.add(host);
    return true;
  } catch (_) { return false; }
});
// Read synchronously by the webview preload before any page script runs.
ipcMain.on('fp-config', (e, host) => {
  const h = String(host || '').toLowerCase();
  const exempt = fpExceptions.some(d => h === d || h.endsWith('.' + d));
  e.returnValue = { enabled: fpProtectEnabled && !exempt, key: fpSessionKey };
});

// ===== DOWNLOAD SAFETY =====
// Files that run code when opened. They download normally; opening one from
// WAVEWEB asks first. Every finished download also gets the Windows "from the
// internet" mark, so SmartScreen / Defender / Office Protected View check it
// on open, exactly as with files from Chrome or Edge.
const DANGEROUS_EXT = new Set([
  'exe', 'msi', 'msix', 'msixbundle', 'appx', 'appxbundle', 'bat', 'cmd', 'com', 'scr', 'pif',
  'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'ps1', 'psm1', 'hta', 'cpl', 'msc', 'jar', 'reg',
  'lnk', 'scf', 'inf', 'application', 'gadget', 'msp', 'dll',
]);
function isDangerousFile(name) {
  const ext = path.extname(String(name || '')).slice(1).toLowerCase();
  return DANGEROUS_EXT.has(ext);
}
function markFromInternet(savePath, url, incognito) {
  if (process.platform !== 'win32') return;
  const lines = ['[ZoneTransfer]', 'ZoneId=3'];
  // A private window leaves no trace of where the file came from
  if (!incognito && /^https?:/i.test(url || '')) lines.push('HostUrl=' + url);
  else lines.push('HostUrl=about:internet');
  // NTFS alternate data stream; silently skipped on FAT/exFAT drives
  try { fs.writeFileSync(savePath + ':Zone.Identifier', lines.join('\r\n') + '\r\n'); } catch (_) {}
}

// ===== AUTH / OAUTH ALLOW =====
// Endpoints required for "Continue with Google/Facebook/Discord/..." buttons.
// These must never be blocked by the ad-blocker, and OAuth popups must be
// allowed to open (popup flow relies on window.opener to return the token).
const AUTH_ALLOW = [
  // Facebook
  /connect\.facebook\.net\/(en_US\/)?sdk/,
  /connect\.facebook\.net\/(signin|config|sc)/,
  /(www|m|mbasic)\.facebook\.com\/(dialog|login|oauth|v\d+\.\d+\.php)/,
  /facebook\.com\/dialog\//,
  /facebook\.com\/login\.php/,
  // Google
  /accounts\.google\.com/,
  /apis\.google\.com\/js\/(platform|plusone)\.js/,
  /(accounts\.)?google\.com\/o\/oauth2/,
  /accounts\.google\.com\/signin/,
  /googleapis\.com\/identitytoolkit/,
  /www\.gstatic\.com\/firebasejs/,
  /(www\.google\.com|www\.gstatic\.com)\/recaptcha/,
  // Microsoft / Live
  /login\.live\.com/,
  /login\.microsoftonline\.com/,
  /login\.microsoft\.com/,
  /microsoftonline\.com\/.*\/oauth2/,
  // GitHub
  /github\.com\/(login|session|authorize|oauth)/,
  // Discord
  /(discord|discordapp)\.com\/api\/oauth2/,
  /(discord|discordapp)\.com\/(oauth2|authorize|login|register)/,
  // Apple
  /appleid\.apple\.com/,
  /appleid\.cdn-apple\.com/,
  // X / Twitter
  /(twitter|x)\.com\/(i\/oauth2|i\/flow\/login|oauth|authorize|oauth2)/,
  /api\.twitter\.com\/oauth/,
  // LinkedIn
  /linkedin\.com\/(oauth|uas\/login|oauth\/v2|oauth2)/,
  // Reddit
  /reddit\.com\/(api\/v1\/authorize|login)/,
  /oauth\.reddit\.com/,
  // Twitch
  /id\.twitch\.tv\/(oauth2|authorize)/,
  // Spotify
  /accounts\.spotify\.com\/(authorize|login)/,
  // TikTok
  /tiktok\.com\/(auth|login|oauth2)/,
  // Amazon
  /amazon\.com\/ap\/(oa2?|signin)/,
  // Yahoo
  /login\.yahoo\.com/,
  // VK
  /(oauth|id)\.vk\.com/,
  // Steam
  /steamcommunity\.com\/(openid|login)/,
  // Dropbox / GitLab / Bitbucket
  /dropbox\.com\/(oauth2|login)/,
  /gitlab\.com\/oauth/,
  /bitbucket\.org\/site\/oauth2/,
];

function isAuthUrl(url) {
  if (isAuthHost(url)) return true;
  try {
    if (AUTH_ALLOW.some(re => re.test(url))) return true;
    const host = new URL(url).hostname;
    return /oauth|authorize/i.test(url) && (host.endsWith('.com') || host.endsWith('.net') || host.endsWith('.org'));
  } catch (_) { return false; }
}

// AUTH_HOSTS lists whole sites (it exists to keep the ad blocker away from
// them), so a host match alone must not turn a plain link into a popup window.
function isLoginPopup(url, disposition) {
  let signInAddress = false;
  try {
    signInAddress = AUTH_ALLOW.some(re => re.test(url)) || /oauth|authorize/i.test(new URL(url).pathname);
  } catch (_) {}
  if (signInAddress) return true;
  return disposition === 'new-window' && isAuthUrl(url);
}

function rebuildPatterns() {
  // Built-in regex layer (fast fallback). Custom filters + subscriptions
  // are handled by the AdblockEngine.
  AD_PATTERNS = [...BUILTIN_PATTERNS];
}

loadAdBlockData();
rebuildPatterns();

// ===== FILTER SUBSCRIPTIONS (EasyList/uBlock engine) =====
const ablockEngine = new AdblockEngine();
const adblockDir = path.join(userDataPath, 'adblock');
const listsDir = path.join(adblockDir, 'lists');
const subsFile = path.join(adblockDir, 'subscriptions.json');
const SUBSCRIPTION_PRESETS = [
  { name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt', desc: 'Ads (EN)' },
  { name: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt', desc: 'Trackers' },
  { name: 'uBlock filters – Ads', url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.min.txt', desc: 'uBO ads' },
  { name: 'uBlock filters – Badware', url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt', desc: 'Malware/phishing' },
  { name: 'Polskie Filtry', url: 'https://raw.githubusercontent.com/MajkiIT/polish-ads-filter/master/polish-adblock-filters/adblock.txt', desc: 'Polskie reklamy' },
];

let subscriptions = loadJSON(subsFile, null);
if (!Array.isArray(subscriptions)) {
  // First run — default subscriptions
  subscriptions = SUBSCRIPTION_PRESETS.slice(0, 2).map((p, i) => ({
    id: crypto.createHash('md5').update(p.url).digest('hex').slice(0, 12),
    name: p.name,
    url: p.url,
    enabled: true,
    lastUpdate: 0,
    rules: 0,
  }));
  saveJSON(subsFile, subscriptions);
}

try { fs.mkdirSync(listsDir, { recursive: true }); } catch (_) {}

const subUpdating = new Set();

function saveSubscriptions() {
  saveJSON(subsFile, subscriptions);
}

function listFilePath(id) {
  return path.join(listsDir, id + '.txt');
}

async function fetchSubscription(sub) {
  if (subUpdating.has(sub.id)) return { ok: false, error: 'already updating' };
  subUpdating.add(sub.id);
  sendSubStatus(sub.id, 'updating');
  try {
    const res = await net.fetch(sub.url, { signal: AbortSignal.timeout(45000) });
    if (!res.ok) throw new Error(L('Błąd HTTP ', 'HTTP error ') + res.status);
    const text = await res.text();
    if (!text || text.length < 50) throw new Error(L('Pusta lista filtrów', 'The filter list is empty'));
    fs.writeFileSync(listFilePath(sub.id), text);
    sub.lastUpdate = Date.now();
    saveSubscriptions();
    // Full rebuild — prevents duplicate rules on repeated updates
    rebuildAdblockEngine();
    sendSubStatus(sub.id, 'ok', sub.rules);
    mainWindow?.webContents.send('adblock-subs-changed');
    return { ok: true, rules };
  } catch (err) {
    sendSubStatus(sub.id, 'error', null, err.message || String(err));
    return { ok: false, error: err.message || String(err) };
  } finally {
    subUpdating.delete(sub.id);
  }
}

function sendSubStatus(id, status, rules, error) {
  try {
    mainWindow?.webContents.send('adblock-sub-status', { id, status, rules, error });
  } catch (_) {}
}

function rebuildAdblockEngine() {
  ablockEngine.clear();
  // Custom filters through the real parser (supports @@, $options, ## etc.)
  customFilters.forEach(f => ablockEngine.addLine(f));
  for (const sub of subscriptions) {
    if (!sub.enabled) continue;
    try {
      const file = listFilePath(sub.id);
      if (fs.existsSync(file)) {
        const text = fs.readFileSync(file, 'utf8');
        const n = ablockEngine.loadFromText(text);
        sub.rules = n;
      }
    } catch (_) {}
  }
  ablockEngine.finalize();
  saveSubscriptions();
}
// Not built here: parsing the filter lists takes a few hundred ms, so it runs
// right after the window has been asked for (see app.whenReady), while the
// window's own process is still loading. It finishes before the window can
// ask for anything, so no page ever loads without it.

// Auto-update stale subscriptions (>24h): shortly after start + every 6h
async function updateStaleSubscriptions(force = false) {
  const now = Date.now();
  for (const sub of subscriptions) {
    if (!sub.enabled) continue;
    if (force || !sub.lastUpdate || now - sub.lastUpdate > 24 * 3600 * 1000) {
      await fetchSubscription(sub);
    }
  }
}
setTimeout(() => { updateStaleSubscriptions().catch(() => {}); }, 20000);
setInterval(() => { updateStaleSubscriptions().catch(() => {}); }, 6 * 3600 * 1000);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#07070d',
    // Shown once the first frame is painted, already maximized, so the window
    // does not appear small and then jump to full size.
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    // Started from the shortcut of a site installed as an app: the app's window
    // is what was asked for, so the browser itself waits minimized on the taskbar.
    const appId = pendingSiteApp;
    pendingSiteApp = null;
    if (appId && siteApps && siteApps.open(appId)) {
      mainWindow.once('restore', () => { if (!mainWindow.isDestroyed()) mainWindow.maximize(); });
      mainWindow.minimize();
      return;
    }
    mainWindow.maximize();
    mainWindow.show();
  });
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  mainWindow.webContents.on('did-attach-webview', (_event, contents) => configureWebview(contents));
  mainWindow.webContents.on('will-attach-webview', (event, _preferences, params) => {
    if (params.partition?.startsWith('incognito-') && !incognitoPartitions.has(params.partition)) event.preventDefault();
  });
  mainWindow.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) endIncognitoSession();
  });
  mainWindow.on('closed', endIncognitoSession);
  // a menu of the UI does not outlive the window going to the background
  mainWindow.on('blur', uiDismiss);
  // tab windows never outlive the main window, however it was closed
  mainWindow.on('closed', () => closePopouts());

  // Hold the window open just long enough to save the session and, if the
  // user asked for it, clear browsing data; then let it close for real.
  mainWindow.on('close', (event) => {
    if (sessionFinished) return;
    event.preventDefault();
    if (finishingSession) return;
    finishingSession = true;
    closePopouts();
    const win = mainWindow;
    finishSession(win).finally(() => {
      sessionFinished = true;
      try { fs.unlinkSync(runningFlag); } catch (_) {}
      if (!win.isDestroyed()) win.close();
    });
  });

  mainWindow.on('enter-full-screen', () => {
    mainWindow.webContents.send('fullscreen-changed', true);
  });
  mainWindow.on('leave-full-screen', () => {
    mainWindow.webContents.send('fullscreen-changed', false);
  });

  adBlockEnabled = loadJSON(settingsFile, {}).adBlock !== false;
  applyPrivacySettings(loadJSON(settingsFile, {}));
  configureBrowsingSession(session.defaultSession);
}

const configuredSessions = new WeakSet();
const activeDownloads = {};

function configureBrowsingSession(profile) {
  if (configuredSessions.has(profile)) return;
  configuredSessions.add(profile);
  const incognito = !profile.isPersistent();

  // ===== PERMISSION HANDLER =====
  // Camera, microphone, location and notifications are decided per site
  // (remembered answer, otherwise the user is asked).
  profile.setPermissionRequestHandler((webContents, permission, callback, details) => {
    extras.handlePermissionRequest(webContents, permission, callback, details, incognito);
  });
  profile.setPermissionCheckHandler(extras.handlePermissionCheck);

  // ===== AD BLOCKER =====
  profile.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    // HTTPS-only: upgrade top-level navigations before anything else
    if (details.resourceType === 'mainFrame' && details.method === 'GET') {
      const upgrade = httpsUpgradeFor(details.url);
      if (upgrade && upgrade.url) { callback({ redirectURL: upgrade.url }); return; }
      if (upgrade && upgrade.loop) {
        try {
          const wcId = details.webContents && !details.webContents.isDestroyed() ? details.webContents.id : details.webContentsId;
          mainWindow?.webContents.send('https-only-failed', { webContentsId: wcId, url: details.url });
        } catch (_) {}
        callback({ cancel: true });
        return;
      }
    }
    if (adBlockEnabled && mainWindow) {
      const url = details.url;
      // Never block top-level navigations — a blocked main document makes the
      // browser unusable. Ads are subresources; let the page itself load and
      // the engine blocks its sub-requests instead.
      if (details.resourceType === 'mainFrame') { callback({}); return; }

      // The browser's own lookups (src/youtube.js: SponsorBlock, the dislike count) are
      // not a page's adverts: "sponsor.ajay.app" would fall to the "/sponsor" pattern.
      // Only requests no page made, and only to those two services.
      if (details.webContentsId == null && !details.webContents && /^https:\/\/(?:sponsor\.ajay\.app|returnyoutubedislikeapi\.com)\//.test(url)) { callback({}); return; }

      // Check whitelist — exact domain match (not substring)
      const isWhitelisted = adWhitelist.some(d => {
        try {
          const host = new URL(url).hostname;
          return host === d || host.endsWith('.' + d);
        } catch(_) { return false; }
      });
      if (isWhitelisted) { callback({}); return; }

      // OAuth / social login endpoints must never be blocked
      if (isAuthUrl(url)) { callback({}); return; }

      const pageHost = getHostSafe(details.referrer || details.originURL || '');
      let blocked = false;

      // Legacy built-in regex layer
      if (AD_PATTERNS.some(r => r.test(url))) {
        blocked = true;
      } else {
        // EasyList/uBlock engine (subscriptions + custom filters)
        const type = NET_TYPE_MAP[details.resourceType] || 'other';
        try {
          const hit = ablockEngine.match(url, type, pageHost);
          if (hit) blocked = true;
        } catch (_) {}
      }

      if (blocked) {
        if (incognito) { callback({ cancel: true }); return; }
        // Track stats
        adBlockStats.total++;
        try {
          const host = new URL(url).hostname;
          adBlockStats.domains[host] = (adBlockStats.domains[host] || 0) + 1;
        } catch(e) {}
        // The report is per visited site: prefer the tab's own address over
        // the referrer, which inside an ad frame is the ad's host.
        let visitedHost = '';
        try { visitedHost = getHostSafe(details.webContents && !details.webContents.isDestroyed() ? details.webContents.getURL() : ''); } catch (_) {}
        extras.recordBlocked(visitedHost || pageHost, url);
        // Send event to renderer
        try {
          mainWindow.webContents.send('ad-blocked', { url, total: adBlockStats.total });
        } catch(e) {}
        callback({ cancel: true });
      } else {
        callback({});
      }
    } else {
      callback({});
    }
  });

  // ===== DOWNLOAD MANAGER =====
  profile.on('will-download', (event, item, source) => {
    if (watch.isChecker(source)) { event.preventDefault(); return; }   // background page checks never download
    const dlDir = getDownloadPath();
    const savePath = path.join(dlDir, item.getFilename());
    item.setSavePath(savePath);

    const downloadId = crypto.randomUUID();
    activeDownloads[downloadId] = item;

    try {
      mainWindow.webContents.send('download-started', {
        id: downloadId,
        filename: item.getFilename(),
        url: item.getURL(),
        totalBytes: item.getTotalBytes(),
        savePath,
        // DownloadItem has no canPause(): a running download can always be paused
        canPause: true,
        canResume: typeof item.canResume === 'function' && item.canResume(),
      });
    } catch (_) {}

    item.on('updated', (event, state) => {
      if (state === 'progressing') {
        try {
          const canPause = !item.isPaused();
          const canResume = typeof item.canResume === 'function' && item.canResume();
          mainWindow.webContents.send('download-progress', {
            id: downloadId,
            receivedBytes: item.getReceivedBytes(),
            totalBytes: item.getTotalBytes(),
            speed: item.getCurrentBytesPerSecond(),
            state,
            canPause,
            canResume,
          });
        } catch (_) {}
      } else if (state === 'interrupted') {
        mainWindow.webContents.send('download-failed', { id: downloadId });
      }
    });

    item.once('done', (event, state) => {
      delete activeDownloads[downloadId];
      if (state === 'completed') {
        markFromInternet(savePath, item.getURL(), incognito);
        mainWindow.webContents.send('download-completed', {
          id: downloadId,
          filename: item.getFilename(),
          savePath,
          totalBytes: item.getTotalBytes(),
          dangerous: isDangerousFile(item.getFilename()),
        });
        if (incognito) return;
        // Save to download history
        const dlHistory = loadJSON(path.join(userDataPath, 'downloads.json'), []);
        dlHistory.unshift({
          id: downloadId,
          filename: item.getFilename(),
          url: item.getURL(),
          savePath,
          size: item.getTotalBytes(),
          date: new Date().toISOString(),
        });
        saveJSON(path.join(userDataPath, 'downloads.json'), dlHistory.slice(0, 500));
      } else {
        mainWindow.webContents.send('download-failed', { id: downloadId });
      }
    });
  });
}

app.on('session-created', profile => {
  if (!profile.isPersistent()) configureBrowsingSession(profile);
});

// Download pause/resume IPC
ipcMain.on('download-pause', (e, id) => {
  try {
    const item = activeDownloads[id];
    if (item && !item.isPaused()) item.pause();
  } catch (_) {}
});
ipcMain.on('download-resume', (e, id) => {
  try {
    const item = activeDownloads[id];
    // a paused download resumes even when canResume() (meant for interrupted ones) says no
    if (item && (item.isPaused() || item.canResume())) item.resume();
  } catch (_) {}
});
ipcMain.on('download-cancel', (e, id) => {
  try {
    const item = activeDownloads[id];
    if (item) item.cancel();
  } catch (_) {}
});

app.whenReady().then(() => {
  // Drop Electron's default menu: its hidden accelerators (Ctrl+R, Ctrl+Shift+R,
  // Ctrl+W) act on the whole app window instead of the active tab.
  Menu.setApplicationMenu(null);
  webstore.init(app.getPath('userData'), session.defaultSession);
  webstore.loadAll().catch(e => console.warn('[webstore]', e.message));
  createWindow();
  rebuildAdblockEngine();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ===== IPC HANDLERS =====

// Auto Updater
ipcMain.on('update-check', () => {
  withUpdater(u => u.checkForUpdates().catch(updaterFail));
});
ipcMain.on('update-download', () => {
  withUpdater(u => u.downloadUpdate().catch(updaterFail));
});
// "Install the update": our own window puts it in (src/update-window.js). When that is not
// possible, the downloaded installer runs with its classic window, as before.
let updateInstallStarted = false;
ipcMain.on('update-install', () => {
  if (updateInstallStarted) return;
  updateInstallStarted = true;
  withUpdater(async (u) => {
    let own = false;
    try {
      // an update that brings a separate package file is left to the regular way
      const plain = !(u.downloadedUpdateHelper && u.downloadedUpdateHelper.packageFile);
      own = app.isPackaged && plain && await require('./update-window').start({
        installer: u.installerPath,
        resourcesDir: process.resourcesPath,
        tempDir: app.getPath('temp'),
        version: downloadedUpdateVersion,
        appDir: path.dirname(process.execPath),
        lang: uiPl() ? 'pl' : 'en',
      });
    } catch (err) {
      console.error('[updater] own window failed:', err);
    }
    try {
      if (own) {
        // the window runs the installer itself: the updater must not run it again on quit
        u.autoInstallOnAppQuit = false;
        u.quitAndInstallCalled = true;
        app.quit();
      } else {
        updateInstallStarted = false;
        u.quitAndInstall(false, true);
      }
    } catch (err) {
      updateInstallStarted = false;
      updaterFail(err);
    }
  });
});

// Window controls
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window-close', () => mainWindow?.close());
ipcMain.on('window-toggle-fullscreen', () => {
  if (!mainWindow) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
});
ipcMain.handle('window-is-fullscreen', () => mainWindow?.isFullScreen() ?? false);

// History
// Older versions saved a page opened in a fresh tab under the tab's placeholder
// title; such entries are shown by their address.
const BLANK_TITLES = new Set(['Nowa karta', 'New tab', 'New Tab']);
const hostOf = (url) => { try { return new URL(url).hostname || url; } catch (_) { return url; } };
ipcMain.handle('history-get', () => loadJSON(historyFile, []).map(h => (h && BLANK_TITLES.has(h.title) ? { ...h, title: hostOf(h.url) } : h)));
// The title and icon of a page arrive after its visit was saved
ipcMain.on('history-title', (e, info) => {
  if (!info || typeof info.url !== 'string') return;
  const history = loadJSON(historyFile, []);
  const entry = history.find(h => h && h.url === info.url);   // newest first
  if (!entry || Date.now() - new Date(entry.date).getTime() > 5 * 60 * 1000) return;
  let changed = false;
  if (typeof info.title === 'string' && info.title && entry.title !== info.title) { entry.title = info.title.slice(0, 300); changed = true; }
  if (typeof info.favicon === 'string' && info.favicon && info.favicon.length <= 2000 && entry.favicon !== info.favicon) { entry.favicon = info.favicon; changed = true; }
  if (changed) saveJSON(historyFile, history);
});
ipcMain.on('history-add', (e, entry) => {
  const history = loadJSON(historyFile, []);
  history.unshift({ ...entry, date: new Date().toISOString() });
  saveJSON(historyFile, history.slice(0, 5000));
});
ipcMain.on('history-delete', (e, url) => {
  const history = loadJSON(historyFile, []);
  saveJSON(historyFile, history.filter(h => h.url !== url));
  memory.forgetUrl(url);
});
ipcMain.on('history-clear-range', (e, ms) => {
  const history = loadJSON(historyFile, []);
  // "Last hour" removes the last hour: keep only what is older than the cutoff
  const cutoff = Date.now() - ms;
  saveJSON(historyFile, history.filter(h => new Date(h.date).getTime() < cutoff));
  memory.forgetSince(cutoff);
});
ipcMain.on('history-clear', () => { saveJSON(historyFile, []); memory.clear(); });

// Clear browsing data
ipcMain.handle('clear-browsing-data', async (e, types) => {
  const ses = session.defaultSession;
  types = types || {};
  if (types.history) { saveJSON(historyFile, []); memory.clear(); listens.clear(); }
  if (types.cache) await ses.clearCache();
  if (types.cookies || types.indexedDB || types.localStorage) await ses.clearStorageData({ storages: ['cookies', 'localStorage', 'sessionStorage', 'indexdb', 'indexeddb'] });
  if (types.downloads || types.download) saveJSON(path.join(userDataPath, 'downloads.json'), []);
  return true;
});

// Bookmarks
ipcMain.handle('bookmarks-get', () => loadJSON(bookmarksFile, []));
ipcMain.on('bookmarks-add', (e, bookmark) => {
  const bookmarks = loadJSON(bookmarksFile, []);
  if (!bookmarks.find(b => b.url === bookmark.url)) {
    bookmarks.unshift({ ...bookmark, date: new Date().toISOString() });
    saveJSON(bookmarksFile, bookmarks);
  }
});
ipcMain.on('bookmarks-remove', (e, url) => {
  const bookmarks = loadJSON(bookmarksFile, []).filter(b => b.url !== url);
  saveJSON(bookmarksFile, bookmarks);
});
ipcMain.handle('bookmarks-export', async () => {
  const bookmarks = loadJSON(bookmarksFile, []);
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];
  bookmarks.forEach(b => {
    const ts = b.date ? Math.floor(new Date(b.date).getTime() / 1000) : Math.floor(Date.now() / 1000);
    const icon = b.favicon ? ` ICON="${b.favicon.replace(/"/g, '&quot;')}"` : '';
    lines.push(`  <DT><A HREF="${b.url.replace(/"/g, '&quot;')}" ADD_DATE="${ts}"${icon}>${b.title || b.url}</A>`);
  });
  lines.push('</DL><p>');
  const content = lines.join('\n');
  const { filePath: result } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: 'bookmarks.html',
    filters: [{ name: 'Bookmark HTML', extensions: ['html', 'htm'] }],
  });
  if (result) {
    try { fs.writeFileSync(result, content, 'utf8'); return true; } catch(e) {}
  }
  return false;
});
ipcMain.handle('bookmarks-import', async () => {
  const { filePaths } = await dialog.showOpenDialog(mainWindow, {
    filters: [{ name: 'Bookmark HTML', extensions: ['html', 'htm'] }],
    properties: ['openFile'],
  });
  if (!filePaths?.length) return 0;
  try {
    const html = fs.readFileSync(filePaths[0], 'utf8');
    const bookmarks = loadJSON(bookmarksFile, []);
    const regex = /<A\s+HREF="([^"]*)"[^>]*>([^<]*)<\/A>/gi;
    let match, count = 0;
    while ((match = regex.exec(html)) !== null) {
      const url = match[1];
      const title = match[2].trim() || url;
      if (!bookmarks.find(b => b.url === url)) {
        bookmarks.unshift({ url, title, date: new Date().toISOString() });
        count++;
      }
    }
    if (count > 0) saveJSON(bookmarksFile, bookmarks);
    return count;
  } catch(e) { return 0; }
});

// Downloads history
ipcMain.handle('downloads-get', () => loadJSON(path.join(userDataPath, 'downloads.json'), []));
ipcMain.on('downloads-clear', () => saveJSON(path.join(userDataPath, 'downloads.json'), []));
ipcMain.on('downloads-delete-one', (e, id) => {
  const stock = loadJSON(path.join(userDataPath, 'downloads.json'), []);
  saveJSON(path.join(userDataPath, 'downloads.json'), stock.filter(d => String(d.id) !== String(id)));
});

// Open file in system
ipcMain.on('open-file', async (e, filePath) => {
  if (typeof filePath !== 'string' || !filePath) return;
  if (isDangerousFile(filePath)) {
    const pl = (loadJSON(settingsFile, {}).lang || 'pl') === 'pl';
    const name = path.basename(filePath);
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'WAVEWEB',
      message: pl ? `Otworzyć plik „${name}”?` : `Open “${name}”?`,
      detail: pl
        ? 'Ten plik może uruchomić program na komputerze. Otwieraj go tylko, jeśli pochodzi ze strony, której ufasz.'
        : 'This file can run a program on your computer. Only open it if it comes from a site you trust.',
      buttons: pl ? ['Otwórz', 'Anuluj'] : ['Open', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (response !== 0) return;
  }
  shell.openPath(filePath);
});
ipcMain.on('show-in-folder', (e, filePath) => {
  shell.showItemInFolder(filePath);
});

// Settings
ipcMain.handle('settings-get', () => loadJSON(settingsFile, { adBlock: true, theme: 'dark', searchEngine: 'google' }));
ipcMain.on('settings-set', (e, settings) => {
  saveJSON(settingsFile, settings);
  if (settings && typeof settings === 'object') applyPrivacySettings(settings);
});

// ===== I18N: locale loader =====
const LOCALES_DIR = path.join(__dirname, '../renderer/locales');
const SUPPORTED_LOCALES = ['pl', 'en'];
ipcMain.handle('locale-get', (e, lang) => {
  const code = SUPPORTED_LOCALES.includes(lang) ? lang : 'en';
  const file = path.join(LOCALES_DIR, code + '.json');
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {}
  return {};
});

// Download path selector
ipcMain.handle('select-download-path', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    defaultPath: getDownloadPath(),
    properties: ['openDirectory']
  });
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

// AdBlock IPC
ipcMain.handle('adblock-stats', () => ({ ...adBlockStats }));
ipcMain.on('adblock-reset-stats', () => { adBlockStats = { total: 0, domains: {} }; });
ipcMain.handle('adblock-whitelist-get', () => [...adWhitelist]);
ipcMain.on('adblock-whitelist-add', (e, domain) => {
  if (!adWhitelist.includes(domain)) { adWhitelist.push(domain); saveWhitelist(); }
});
ipcMain.on('adblock-whitelist-remove', (e, domain) => {
  adWhitelist = adWhitelist.filter(d => d !== domain);
  saveWhitelist();
});
ipcMain.handle('adblock-custom-filters', () => [...customFilters]);
ipcMain.on('adblock-custom-filter-add', (e, filter) => {
  if (!customFilters.includes(filter)) { customFilters.push(filter); saveAdBlockData(); rebuildPatterns(); rebuildAdblockEngine(); }
});
ipcMain.on('adblock-custom-filter-remove', (e, filter) => {
  customFilters = customFilters.filter(f => f !== filter);
  saveAdBlockData();
  rebuildPatterns();
  rebuildAdblockEngine();
});
ipcMain.on('adblock-set-enabled', (e, enabled) => {
  adBlockEnabled = enabled;
});
ipcMain.handle('adblock-filter-count', () => AD_PATTERNS.length + ablockEngine.ruleCount);

// Filter subscriptions
ipcMain.handle('adblock-subscriptions-get', () => {
  return subscriptions.map(s => ({
    id: s.id, name: s.name, url: s.url, desc: s.desc || '',
    enabled: !!s.enabled, lastUpdate: s.lastUpdate || 0,
    rules: s.rules || 0, updating: subUpdating.has(s.id),
  }));
});

ipcMain.handle('adblock-subscription-add', async (e, { name, url }) => {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) throw new Error('bad url');
  } catch (_) {
    return { ok: false, error: L('Nieprawidłowy adres URL', 'This address is not valid') };
  }
  const id = crypto.createHash('md5').update(url).digest('hex').slice(0, 12);
  if (subscriptions.some(s => s.id === id)) return { ok: false, error: L('Lista już została dodana', 'This list has already been added') };
  const sub = {
    id,
    name: (name && name.trim()) || getHostSafe(url) || 'Lista niestandardowa',
    url, enabled: true, lastUpdate: 0, rules: 0,
  };
  subscriptions.push(sub);
  saveSubscriptions();
  mainWindow?.webContents.send('adblock-subs-changed');
  fetchSubscription(sub).then(() => {}).catch(() => {});
  return { ok: true };
});

ipcMain.on('adblock-subscription-remove', (e, id) => {
  subscriptions = subscriptions.filter(s => s.id !== id);
  saveSubscriptions();
  try { fs.unlinkSync(listFilePath(id)); } catch (_) {}
  rebuildAdblockEngine();
  mainWindow?.webContents.send('adblock-subs-changed');
});

ipcMain.on('adblock-subscription-toggle', (e, { id, enabled }) => {
  const sub = subscriptions.find(s => s.id === id);
  if (!sub) return;
  sub.enabled = !!enabled;
  saveSubscriptions();
  rebuildAdblockEngine();
  mainWindow?.webContents.send('adblock-subs-changed');
});

ipcMain.handle('adblock-subscription-update', async (e, id) => {
  const sub = subscriptions.find(s => s.id === id);
  if (!sub) return { ok: false, error: 'Nie znaleziono' };
  return fetchSubscription(sub);
});

ipcMain.handle('adblock-subscriptions-update-all', async () => {
  for (const sub of subscriptions.filter(s => s.enabled)) {
    await fetchSubscription(sub);
  }
  return { ok: true };
});

// Context menu for webview
ipcMain.on('show-context-menu', (e, params) => {
  const items = [];
  const pageURL = params.pageURL || '';
  const linkURL = params.linkURL || '';
  const sel = params.selectionText || '';
  const srcURL = params.srcURL || '';

  // ===== LINK =====
  if (linkURL) {
    items.push(
      { label: 'Otwórz link', key: 'openLink', icon: '↗', action: 'open-link', arg: linkURL, shortcut: '⏎' },
      { label: 'Otwórz link w nowej karcie', key: 'openLinkTab', icon: '⧉', action: 'open-link-newtab', arg: linkURL, shortcut: 'Ctrl+⇧+⏎' },
      { label: 'Otwórz link w nowej karcie (w tle)', key: 'openLinkBg', icon: '🡻', action: 'open-link-background', arg: linkURL },
      ...(/^https?:/i.test(linkURL) ? [{ label: 'Podgląd linku', key: 'peek', icon: '👁', action: 'link-peek', arg: linkURL, shortcut: '⇧+klik' }] : []),
      { label: 'Otwórz link w trybie incognito', key: 'openLinkIncognito', icon: '🕵', action: 'open-link-incognito', arg: linkURL },
      { separator: true },
      { label: 'Kopiuj adres linku', key: 'copyLink', icon: '📋', action: 'copy-text', arg: linkURL },
      { label: 'Oznacz link', key: 'bookmarkLink', icon: '📌', action: 'bookmark-url', arg: { url: linkURL, title: params.linkText || linkURL } },
      { label: 'Zapisz link na liście do przeczytania', key: 'readLater', icon: '⏱', action: 'save-to-reading-list', arg: { url: linkURL, title: params.linkText || linkURL } },
      { separator: true }
    );
  }

  // ===== MISSPELLED WORD =====
  if (params.misspelledWord && params.dictionarySuggestions && params.dictionarySuggestions.length > 0) {
    params.dictionarySuggestions.slice(0, 4).forEach(word => {
      items.push({ label: word, icon: '✓', action: 'replace-text', arg: { target: params.misspelledWord, replacement: word } });
    });
    items.push({ separator: true });
  }

  // ===== TEXT FIELD =====
  // What can be done right now comes from Chromium (editFlags); the commands
  // themselves run in the page, see 'edit-command' in the renderer.
  if (params.isEditable) {
    const can = params.editFlags || {};
    items.push(
      { label: 'Cofnij', key: 'undo', icon: '♻', action: 'edit-command', arg: 'undo', disabled: can.canUndo === false, shortcut: 'Ctrl+Z' },
      { label: 'Ponów', key: 'redo', action: 'edit-command', arg: 'redo', disabled: can.canRedo === false, shortcut: 'Ctrl+Y' },
      { separator: true },
      { label: 'Wytnij', key: 'cut', action: 'edit-command', arg: 'cut', disabled: can.canCut === false, shortcut: 'Ctrl+X' },
      { label: 'Kopiuj', key: 'copy', icon: '📋', action: 'edit-command', arg: 'copy', disabled: can.canCopy === false, shortcut: 'Ctrl+C' },
      { label: 'Wklej', key: 'paste', action: 'edit-command', arg: 'paste', disabled: can.canPaste === false, shortcut: 'Ctrl+V' },
      ...(can.canEditRichly ? [{ label: 'Wklej jako zwykły tekst', key: 'pastePlain', action: 'edit-command', arg: 'pasteAndMatchStyle', disabled: can.canPaste === false, shortcut: 'Ctrl+⇧+V' }] : []),
      { separator: true }
    );
  }

  // ===== SELECTION =====
  if (sel) {
    const preview = sel.replace(/\s+/g, ' ').trim().substring(0, 28);
    items.push(
      ...(params.isEditable ? [] : [{ label: 'Kopiuj', key: 'copy', icon: '📋', action: 'copy-text', arg: sel, shortcut: 'Ctrl+C' }]),
      { label: 'Szukaj „' + preview + '…”', key: 'search', q: preview, icon: '🔎', action: 'search-selection', arg: sel },
      { label: 'Tłumacz na polski', key: 'translatePl', icon: '🌐', action: 'translate-selection', arg: sel },
      { label: 'Udostępnij wybrane…', key: 'share', icon: '💬', action: 'share-selection', arg: sel },
      ...(/^https?:/i.test(pageURL) ? [{ label: 'Obserwuj ten fragment', key: 'watch', icon: '👁', action: 'watch-selection' }] : []),
      { separator: true }
    );
  }

  // ===== IMAGE / MEDIA =====
  if (params.mediaType === 'image' && srcURL) {
    items.push(
      { label: 'Pokaż obraz', key: 'showImage', icon: '🖼', action: 'open-link-newtab', arg: srcURL },
      { label: 'Zapisz obraz jako…', key: 'saveImage', icon: '💾', action: 'save-image', arg: srcURL },
      { label: 'Kopiuj obraz', key: 'copyImage', icon: '📇', action: 'copy-image', arg: srcURL },
      { label: 'Kopiuj adres obrazu', key: 'copyImageUrl', icon: '📎', action: 'copy-text', arg: srcURL },
      { label: 'Szukaj obrazu w Google', key: 'searchImage', icon: '🔍', action: 'search-image', arg: srcURL },
      { separator: true }
    );
  } else if (params.mediaType === 'canvas' || params.mediaType === 'video' || params.mediaType === 'audio') {
    items.push(
      { label: params.hasVideo ? 'Zapisz wideo jako…' : 'Zapisz media jako…', key: params.hasVideo ? 'saveVideo' : 'saveMedia', icon: '💾', action: 'save-image', arg: srcURL, disabled: !srcURL },
      { label: 'Kopiuj adres mediów', key: 'copyMediaUrl', icon: '📎', action: 'copy-text', arg: srcURL, disabled: !srcURL },
      { separator: true }
    );
  }

  // ===== PAGE NAVIGATION =====
  items.push(
    { label: 'Wstecz', key: 'back', icon: '◀', action: 'nav-back', disabled: params.canGoBack === false, shortcut: 'Alt+←' },
    { label: 'Dalej', key: 'forward', icon: '▶', action: 'nav-forward', disabled: params.canGoForward === false, shortcut: 'Alt+→' },
    { label: 'Odśwież', key: 'reload', icon: '🔄', action: 'nav-reload', shortcut: 'Ctrl+R' },
    { separator: true },
  );

  // ===== PAGE ACTIONS =====
  items.push(
    { label: 'Zaznacz wszystko', key: 'selectAll', icon: '⌘', action: 'select-all', shortcut: 'Ctrl+A' },
    { label: 'Szukaj na stronie…', key: 'find', icon: '🔍', action: 'open-find', shortcut: 'Ctrl+F' },
    { separator: true },
    { label: 'Dodaj stronę do zakładek', key: 'bookmarkPage', icon: '⭐', action: 'bookmark-page', arg: pageURL, shortcut: 'Ctrl+D' },
    { label: 'Zapisz stronę jako…', key: 'savePage', icon: '💾', action: 'save-page', arg: pageURL },
    { label: 'Drukuj…', key: 'print', icon: '🖨', action: 'print-page', shortcut: 'Ctrl+P' },
    { separator: true },
    { label: 'Pokaż kod źródłowy strony', key: 'viewSource', icon: '⌨', action: 'view-source', shortcut: 'Ctrl+U' },
    { label: 'Sprawdzanie elementu', key: 'inspect', icon: '🔎', action: 'inspect-element', shortcut: 'Ctrl+⇧+I' },
  );

  if (items.length > 0 && mainWindow) {
    mainWindow.webContents.send('show-context-menu-renderer', { items, x: params.x, y: params.y, webviewId: params.webviewId });
  }
});

// ===== EXTENDED CONTEXT MENU ACTIONS =====
ipcMain.on('context-menu-action', async (e, action, arg, webviewId) => {
  if (e.sender !== mainWindow?.webContents) return;
  const source = webviewId === undefined ? e.sender : webContents.fromId(webviewId);
  if (!source || (source !== e.sender && source.hostWebContents !== e.sender)) return;
  const incognito = !source.session.isPersistent();
  const { clipboard, dialog } = require('electron');

  switch (action) {
    // ---- clipboard / files handled in main ----
    case 'copy-text':
      clipboard.writeText(String(arg));
      return;
    case 'save-image':
      source.downloadURL(String(arg));
      return;
    case 'copy-image': {
      try {
        const res = await source.session.fetch(String(arg));
        const data = await res.arrayBuffer();
        if (data && data.byteLength) {
          const nativeImage = require('electron').nativeImage.createFromBuffer(Buffer.from(data));
          clipboard.writeImage(nativeImage);
          mainWindow.webContents.send('context-toast', L('Skopiowano obraz do schowka', 'Image copied to the clipboard'));
          return;
        }
      } catch (_) {}
      if (!source.isDestroyed()) source.downloadURL(String(arg));
      return;
    }
    // The page as it is open now goes to the place picked in the dialog: with
    // its pictures and styles in a folder beside it, or as one .mhtml file.
    case 'save-page': {
      if (source === e.sender || source.isDestroyed()) return;
      const name = String(source.getTitle() || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
        || L('strona', 'page');
      const result = await dialog.showSaveDialog(mainWindow, {
        title: L('Zapisz stronę jako', 'Save page as'),
        defaultPath: path.join(app.getPath('downloads'), name + '.html'),
        filters: [
          { name: L('Strona internetowa, kompletna', 'Web page, complete'), extensions: ['html', 'htm'] },
          { name: L('Strona internetowa, jeden plik', 'Web page, single file'), extensions: ['mhtml'] },
        ],
      });
      if (result.canceled || !result.filePath || source.isDestroyed()) return;
      let saved = false;
      try {
        const file = path.normalize(result.filePath);
        await source.savePage(file, /\.mhtml?$/i.test(file) ? 'MHTML' : 'HTMLComplete');
        saved = true;
      } catch (err) {
        console.error('[save-page]', err);
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('context-toast', saved
          ? L('Zapisano stronę', 'Page saved')
          : L('Nie udało się zapisać strony', 'The page could not be saved'));
      }
      return;
    }
    case 'search-image': {
      const imgURL = encodeURIComponent(String(arg));
      mainWindow.webContents.send('open-link-newtab', 'https://www.google.com/searchbyimage?image_url=' + imgURL, incognito);
      return;
    }
    case 'translate-selection': {
      const q = encodeURIComponent(String(arg));
      mainWindow.webContents.send('open-link-newtab', 'https://translate.google.com/?sl=auto&tl=pl&text=' + q, incognito);
      return;
    }
    case 'share-selection': {
      mainWindow.webContents.send('open-link-newtab', 'https://x.com/intent/post?text=' + encodeURIComponent(String(arg)), incognito);
      return;
    }

    case 'open-link':
      if (source !== e.sender) source.loadURL(String(arg)).catch(() => {});
      else e.sender.send(action, arg);
      return;
    case 'view-source':
      e.sender.send(action, source === e.sender ? undefined : source.getURL(), incognito);
      return;
    case 'open-link-newtab':
    case 'open-link-background':
    case 'search-selection':
    case 'link-peek':
      e.sender.send(action, arg, incognito);
      return;
    case 'watch-selection':
      e.sender.send(action, webviewId, incognito);
      return;

    // A spelling suggestion: the renderer hands the page its focus back first
    // (see 'replace-text' there), so it needs to know which page it was.
    case 'replace-text':
      if (source !== e.sender && arg && typeof arg.replacement === 'string') {
        mainWindow.webContents.send('replace-text', { target: String(arg.target || ''), replacement: arg.replacement }, webviewId);
      }
      return;

    // Undo, cut, paste and the like, in the page the menu was opened on.
    case 'edit-command':
      if (source !== e.sender && ['undo', 'redo', 'cut', 'copy', 'paste', 'pasteAndMatchStyle'].includes(arg)) {
        mainWindow.webContents.send('edit-command', arg, webviewId);
      }
      return;
    case 'select-all':
      mainWindow.webContents.send('select-all', webviewId);
      return;

    // ---- everything else runs in the renderer ----
    case 'open-link-incognito':
    case 'bookmark-url':
    case 'bookmark-page':
    case 'open-find':
    case 'nav-back':
    case 'nav-forward':
    case 'nav-reload':
    case 'print-page':
    case 'inspect-element':
    default:
      mainWindow.webContents.send(action, arg);
  }
});

// Shortcuts that belong to the browser even while a page has focus. Left to
// the page on purpose: copy/paste/undo/select-all/save and Ctrl+B / Ctrl+I,
// which web editors use for bold and italic. Ctrl+Alt is AltGr on many
// keyboard layouts (Polish letters), so it is never treated as a shortcut.
const PAGE_SHORTCUTS_CTRL = new Set(['t', 'w', 'l', 'h', 'j', 'f', 'p', 'k', 'd', 'm', '+', '=', '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'tab']);
const PAGE_SHORTCUTS_CTRL_SHIFT = new Set(['p', 't', 'd', 'a', 'r', 's', 'n', 'e', 'x', 'm', 'o', 'f', 'tab']);
// The user's own shortcuts (renderer/shortcuts.js): combinations to hand to
// the UI on top of the built-in ones, and built-in ones that no longer do
// anything and so are left to the page.
const keyCombo = require('../renderer/key-combo.js');
let keysExtra = new Set();
let keysFreed = new Set();
ipcMain.on('shortcuts-set', (e, data) => {
  const list = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string').slice(0, 200) : []);
  keysExtra = new Set(list(data && data.extra));
  keysFreed = new Set(list(data && data.freed));
});
function isBrowserShortcut(input, ctrl, key) {
  if (ctrl && input.alt) return false;
  if (!ctrl && !input.alt) return input.key === 'F11' || input.key === 'F12';
  if (input.alt) return !input.shift && (input.key === 'ArrowLeft' || input.key === 'ArrowRight');
  if (input.shift) return PAGE_SHORTCUTS_CTRL_SHIFT.has(key) || input.code === 'Digit2';
  return PAGE_SHORTCUTS_CTRL.has(key);
}

// Tells the browser UI to close the menu it has open (if any).
function uiDismiss() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('ui-dismiss');
}

// popout: the window of a page that lives outside the tabs (see "A tab in its
// own window"); its keys stay in that window instead of going to the main UI.
function configureWebview(wc, popout) {
  const incognito = !wc.session.isPersistent();
  // Tabs are see-through, so a local file or a plain-text document that sets
  // no background would show the dark browser UI behind black text. Give
  // those the page colour other browsers paint (white, or dark for pages that
  // ask for a dark colour scheme). Web pages are left exactly as they are.
  wc.on('did-finish-load', () => {
    wc.executeJavaScript(`(() => {
      const isFile = location.protocol === 'file:';
      const ct = document.contentType || '';
      const isText = !!ct && !ct.includes('html') && !ct.includes('xml') && !ct.startsWith('image/');
      if (!isFile && !isText) return false;
      const clear = el => !el || ['transparent', 'rgba(0, 0, 0, 0)'].includes(getComputedStyle(el).backgroundColor);
      return clear(document.documentElement) && clear(document.body);
    })()`, false).then(bare => {
      if (bare && !wc.isDestroyed()) wc.insertCSS('html { background-color: Canvas; }');
    }).catch(() => {});
  });
  // Keys pressed while a page has focus never reach the browser UI's keydown
  // handlers. Reload is done here; the other browser shortcuts are handed to
  // the UI, which replays them through its normal handlers.
  wc.on('before-input-event', (event, input) => {
    // The Ctrl+Tab switcher commits when Ctrl is released; tell the UI.
    if (input.type !== 'keyDown') return;
    if (popout) { popoutKey(popout, wc, event, input); return; }
    const ctrl = input.control || input.meta;
    const key = (input.key || '').toLowerCase();
    // Escape pressed in a page closes a menu of the UI too (the page still gets the key)
    if (key === 'escape') uiDismiss();
    const sendToUi = () => {
      event.preventDefault();
      mainWindow?.webContents.send('webview-shortcut', {
        key: input.key, code: input.code, ctrl: !!input.control, meta: !!input.meta, shift: !!input.shift, alt: !!input.alt,
      });
    };
    const combo = keyCombo(input);
    if (combo && keysFreed.has(combo)) return;
    if (combo && keysExtra.has(combo)) { sendToUi(); return; }
    if (!input.alt) {
      const isReload = (ctrl && !input.shift && key === 'r') || (!ctrl && input.key === 'F5');
      if (isReload) {
        event.preventDefault();
        wc.reload();
        return;
      }
    }
    if (!isBrowserShortcut(input, ctrl, key)) return;
    sendToUi();
  });
  wc.setWindowOpenHandler(({ url, disposition }) => {
    // OAuth / social login popups must open as real windows (not tabs),
    // because the parent page expects the token back via window.opener.
    // An ordinary link to github.com, reddit.com, x.com ... is not a login:
    // only a script-opened popup, or an address that is itself a sign-in
    // endpoint, gets a window. Everything else becomes a tab.
    if (isLoginPopup(url, disposition)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          ...(incognito ? { parent: mainWindow } : {}),
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          resizable: true,
          webPreferences: {
            session: wc.session,
            preload: path.join(__dirname, 'popup-stealth.js'),
            contextIsolation: true,
            nodeIntegration: false,
            webviewTag: false,
          },
        },
      };
    }
    // Popup blocking via $popup filter rules
    if (adBlockEnabled && /^https?:/i.test(url)) {
      try {
        const pageHost = getHostSafe(wc.getURL());
        if (ablockEngine.match(url, 'popup', pageHost)) {
          if (incognito) return { action: 'deny' };
          adBlockStats.total++;
          try {
            const host = getHostSafe(url);
            adBlockStats.domains[host] = (adBlockStats.domains[host] || 0) + 1;
          } catch (_) {}
          extras.recordBlocked(pageHost, url);
          mainWindow?.webContents.send('ad-blocked', { url, total: adBlockStats.total });
          return { action: 'deny' };
        }
      } catch (_) {}
    }
    mainWindow?.webContents.send('open-link-newtab', url, incognito);
    return { action: 'deny' };
  });

  // Cosmetic (element-hiding) filters — inject CSS on navigation
  const injectCosmetics = (_, url) => {
    if (!adBlockEnabled || !ablockEngine.hasCosmetic()) return;
    try {
      const host = getHostSafe(url);
      if (!host) return;
      const css = ablockEngine.getCosmeticCSS(host);
      if (css) wc.insertCSS(css, { cssOrigin: 'user' }).catch(() => {});
    } catch (_) {}
  };
  wc.on('did-navigate', injectCosmetics);
  wc.on('did-navigate-in-page', injectCosmetics);
  if (incognito) wc.on('did-create-window', window => configureWebview(window.webContents));
}

// Tab preview — capture webview thumbnail
// Memory a sleeping tab gives back: the working set of its renderer process,
// split evenly when several pages share that process (same-site tabs).
ipcMain.handle('tab-memory', (e, webviewId) => {
  try {
    const wc = webContents.fromId(webviewId);
    if (!wc || wc.isDestroyed()) return 0;
    const pid = wc.getOSProcessId();
    const m = app.getAppMetrics().find(x => x.pid === pid);
    if (!m?.memory) return 0;
    const sharing = webContents.getAllWebContents().filter(w => !w.isDestroyed() && w.getOSProcessId() === pid).length || 1;
    // private memory: what really goes away with the process (shared DLL pages do not)
    return Math.round((m.memory.privateBytes || m.memory.workingSetSize || 0) / sharing); // KB
  } catch (_) { return 0; }
});

// Ambient mode: the colours of the page in view, read from a tiny copy of the
// frame. For each third of the width (the glow above the page) and each third
// of the height (the glow beside it) the colours are averaged with vivid
// pixels counting more, so a video or a photo lights the glow and plain text
// on white or black barely does.
// capturePage waits for the next frame, and a page that is not being painted
// (window covered or minimised) may never produce one: give up after a while
const captureWithin = (wc, ms) => Promise.race([wc.capturePage(), new Promise(r => setTimeout(() => r(null), ms))]);

ipcMain.handle('ambient-sample', async (e, webviewId, rect) => {
  try {
    const wc = webContents.fromId(webviewId);
    if (!wc || wc.isDestroyed()) return null;
    // a playing video: only its picture, not the page around it
    const r = rect && rect.width >= 32 && rect.height >= 32
      ? { x: Math.max(0, Math.round(rect.x)), y: Math.max(0, Math.round(rect.y)), width: Math.round(rect.width), height: Math.round(rect.height) }
      : null;
    const img = await (r ? Promise.race([wc.capturePage(r), new Promise(res => setTimeout(() => res(null), 1500))]) : captureWithin(wc, 1500));
    if (!img) return null;
    if (img.isEmpty()) return null;
    const W = 24, H = 14;
    const bmp = img.resize({ width: W, height: H, quality: 'good' }).toBitmap(); // BGRA
    const acc = () => ({ r: 0, g: 0, b: 0, w: 0, s: 0, n: 0 });
    const cols = [acc(), acc(), acc()], rows = [acc(), acc(), acc()];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const b = bmp[i], g = bmp[i + 1], r = bmp[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const sat = mx ? (mx - mn) / mx : 0;
      const w = 0.04 + sat * sat * (mx / 255);
      for (const a of [cols[Math.min(2, (x * 3 / W) | 0)], rows[Math.min(2, (y * 3 / H) | 0)]]) {
        a.r += r * w; a.g += g * w; a.b += b * w; a.w += w; a.s += sat * (mx / 255); a.n++;
      }
    }
    const out = a => [Math.round(a.r / a.w), Math.round(a.g / a.w), Math.round(a.b / a.w), +(a.s / a.n).toFixed(3)];
    return { top: cols.map(out), side: rows.map(out) };
  } catch (_) { return null; }
});

// Wave Canvas tile picture: small, so dozens of tabs cost only a few MB
ipcMain.handle('capture-thumb', async (e, webviewId) => {
  try {
    const wc = webContents.fromId(webviewId);
    if (!wc || wc.isDestroyed()) return null;
    const img = await captureWithin(wc, 2000);
    if (!img || img.isEmpty()) return null;
    const { width, height } = img.getSize();
    if (width < 40 || height < 40) return null;
    return 'data:image/jpeg;base64,' + img.resize({ width: 560, quality: 'good' }).toJPEG(72).toString('base64');
  } catch (_) { return null; }
});

ipcMain.handle('capture-page', async (e, webviewId) => {
  try {
    const wc = webContents.fromId(webviewId);
    if (!wc || wc.isDestroyed()) return null;
    // a page that is not on screen never answers: give up instead of waiting for ever
    const image = await Promise.race([wc.capturePage({ x: 0, y: 0, width: 1280, height: 720 }), new Promise(r => setTimeout(() => r(null), 1500))]);
    if (!image || image.isEmpty()) return null;
    return image.toDataURL({ mimeType: 'image/jpeg', quality: 0.7 });
  } catch (_) {
    return null;
  }
});

// The bytes of a site icon, for the "tab colour from the site icon" option: the
// interface cannot read the pixels of a picture from another site, so it asks
// for them here. The icon is fetched the way the tab strip already loads it
// (same session, so it normally comes from the cache); nothing goes anywhere else.
ipcMain.handle('favicon-data', async (e, url) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return null;
  if (typeof url !== 'string' || url.length > 4000 || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await session.defaultSession.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 1500000) return null;
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mime = /^image\/[a-z0-9.+-]+$/.test(type) ? type : 'image/x-icon';
    return 'data:' + mime + ';base64,' + buf.toString('base64');
  } catch (_) {
    return null;
  }
});

// Screenshot — save PNG data URL to download dir + history
ipcMain.handle('screenshot-save', (e, { dataUrl, filename, incognito }) => {
  try {
    if (!dataUrl || !filename) return null;
    const b64 = dataUrl.split(',')[1];
    if (!b64) return null;
    const p = path.join(getDownloadPath(), filename);
    fs.writeFileSync(p, Buffer.from(b64, 'base64'));
    if (incognito) return p;
    const dlHistory = loadJSON(path.join(userDataPath, 'downloads.json'), []);
    dlHistory.unshift({
      id: Date.now().toString(),
      filename,
      url: '',
      savePath: p,
      size: Buffer.byteLength(b64, 'base64'),
      date: new Date().toISOString(),
      type: 'screenshot',
    });
    saveJSON(path.join(userDataPath, 'downloads.json'), dlHistory.slice(0, 500));
    return p;
  } catch (_) {
    return null;
  }
});

// Print
ipcMain.on('print-page', () => {
  const wins = BrowserWindow.getAllWindows();
  if (wins.length > 0) wins[0].webContents.print();
});

// Sessions
const sessionsFile = path.join(userDataPath, 'sessions.json');
const lastSessionFile = path.join(userDataPath, 'last-session.json');

ipcMain.handle('sessions-list', () => loadJSON(sessionsFile, []));
ipcMain.handle('session-get', (e, id) => {
  const sessions = loadJSON(sessionsFile, []);
  return sessions.find(s => s.id === id) || null;
});
ipcMain.on('session-save', (e, session) => {
  const sessions = loadJSON(sessionsFile, []);
  const existing = sessions.findIndex(s => s.id === session.id);
  if (existing >= 0) sessions[existing] = session;
  else sessions.unshift(session);
  saveJSON(sessionsFile, sessions.slice(0, 50));
});
ipcMain.on('session-delete', (e, id) => {
  const sessions = loadJSON(sessionsFile, []).filter(s => s.id !== id);
  saveJSON(sessionsFile, sessions);
});
ipcMain.on('session-save-last', (e, data) => {
  saveJSON(lastSessionFile, data);
});
ipcMain.handle('session-get-last', () => loadJSON(lastSessionFile, null));

// ===== CRASH RECOVERY =====
// A marker file exists only while the browser runs. Finding it at start-up
// means the last run did not end the normal way (crash, power cut, killed),
// and the renderer then offers the tabs back without a time limit.
const runningFlag = path.join(userDataPath, 'running.flag');
let endedBadly = false;
if (gotTheLock) {
  try { endedBadly = fs.existsSync(runningFlag); fs.writeFileSync(runningFlag, String(Date.now())); } catch (_) {}
}
ipcMain.handle('session-ended-badly', () => endedBadly);

// Data for filling forms (name, address, e-mail, phone)
const formData = require('./forms')({ userDataPath });
// Backup and moving the profile to another computer
require('./backup')({ userDataPath, getMainWindow: () => mainWindow, runningFlag, extra: { 'form-data.json': formData.backup } });

// Auto-save last session on quit + clear data on exit
let sessionFinished = false;
let finishingSession = false;

async function finishSession(win) {
  try {
    win.webContents.send('before-quit-save');
    // Give renderer time to persist session
    await new Promise(r => setTimeout(r, 300));
    const settings = loadJSON(settingsFile, {});
    if (settings.clearOnExit) {
      const ses = session.defaultSession;
      await ses.clearCache();
      saveJSON(historyFile, []);
      memory.clear();
      listens.clear();
      saveJSON(path.join(userDataPath, 'downloads.json'), []);
      await ses.clearStorageData({ storages: ['cookies', 'localStorage', 'sessionStorage'] });
    }
  } catch (_) {}
}

// Quitting by any other route (updater, taskbar) goes through the window's
// close handler first, which does the cleanup and then quits again.
app.on('before-quit', (event) => {
  extras.flushStats();
  if (sessionFinished || !mainWindow || mainWindow.isDestroyed()) return;
  event.preventDefault();
  mainWindow.close();
});


// ===== EXTENSIONS SYSTEM =====
const extensionsDir = path.join(userDataPath, 'extensions');
const extensionsStateFile = path.join(userDataPath, 'extensions-state.json');
let extensions = [];
let extensionAPIs = {};

function ensureExtensionsDir() {
  if (!fs.existsSync(extensionsDir)) {
    fs.mkdirSync(extensionsDir, { recursive: true });
  }
}

function loadExtensions() {
  ensureExtensionsDir();
  const state = loadJSON(extensionsStateFile, {});
  extensions = [];
  extensionAPIs = {};

  try {
    const dirs = fs.readdirSync(extensionsDir, { withFileTypes: true })
      .filter(d => d.isDirectory());

    dirs.forEach(dir => {
      const extDir = path.join(extensionsDir, dir.name);
      const manifestPath = path.join(extDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) return;

      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const ext = {
          id: dir.name,
          dir: extDir,
          manifest,
          enabled: state[dir.name] !== false,
          bgWindow: null,
          bgReady: false,
        };
        extensions.push(ext);
      } catch(e) {
        console.error(`Failed to load extension ${dir.name}:`, e.message);
      }
    });
  } catch(e) {}

  // Initialize background scripts for enabled extensions
  extensions.filter(e => e.enabled).forEach(ext => {
    if (ext.manifest.background?.scripts?.length) {
      initBackgroundScript(ext);
    }
  });
}

function initBackgroundScript(ext) {
  // Create hidden webview for background script
  const bgHtml = `
    <!DOCTYPE html><html><body>
    <script>
      const chrome = ${generateChromeAPI(ext.id)};
      ${ext.manifest.background.scripts.map(s => {
        try { return fs.readFileSync(path.join(ext.dir, s), 'utf8'); } catch(e) { return ''; }
      }).join('\n')}
    <\/script>
    </body></html>
  `;

  // Inject chrome API into renderer for webviews
  extensionAPIs[ext.id] = {
    manifest: ext.manifest,
    contentScripts: ext.manifest.content_scripts || [],
    chromeAPI: generateChromeAPI(ext.id),
  };
}

function generateChromeAPI(extId) {
  return `
    (function() {
      const _extId = '${extId}';
      const _listeners = {};
      const _storage = {};
      const _tabData = {};

      const chrome = {
        runtime: {
          id: _extId,
          sendMessage: function(msg, cb) {
            // Will be handled via IPC
            window.__extSendMessage(_extId, msg, cb);
          },
          onMessage: {
            addListener: function(cb) {
              window.__extOnMessage = cb;
            }
          },
          onInstalled: {
            addListener: function(cb) {
              // Fire immediately for now
              setTimeout(() => cb({ reason: 'install' }), 100);
            }
          }
        },
        tabs: {
          query: function(q, cb) {
            window.__extTabsQuery(_extId, q, cb);
          },
          create: function(opts, cb) {
            window.__extTabsCreate(_extId, opts, cb);
          },
          sendMessage: function(tabId, msg, cb) {
            window.__extTabsSendMessage(_extId, tabId, msg, cb);
          }
        },
        storage: {
          local: {
            get: function(keys, cb) {
              window.__extStorageGet(_extId, keys, cb);
            },
            set: function(items, cb) {
              window.__extStorageSet(_extId, items, cb);
            }
          }
        },
        action: {
          onClicked: {
            addListener: function(cb) {
              window.__extActionOnClicked = cb;
            }
          },
          setBadgeText: function(opts) {
            window.__extSetBadge(_extId, opts.text || '');
          }
        }
      };

      window.chrome = chrome;
      return chrome;
    })();
  `;
}

function injectContentScripts(webContents, url) {
  extensions.filter(e => e.enabled).forEach(ext => {
    const csList = ext.manifest.content_scripts || [];
    csList.forEach(cs => {
      const matches = cs.matches || [];
      if (!matches.some(m => matchPattern(m, url))) return;

      // Inject CSS
      (cs.css || []).forEach(cssFile => {
        try {
          const css = fs.readFileSync(path.join(ext.dir, cssFile), 'utf8');
          webContents.insertCSS(css);
        } catch(e) {}
      });

      // Inject JS
      (cs.js || []).forEach(jsFile => {
        try {
          const js = fs.readFileSync(path.join(ext.dir, jsFile), 'utf8');
          const wrapped = `
            (function() {
              const chrome = ${generateChromeAPI(ext.id)};
              ${js}
            })();
          `;
          webContents.executeJavaScript(wrapped).catch(() => {});
        } catch(e) {}
      });
    });
  });
}

function matchPattern(pattern, url) {
  if (pattern === '<all_urls>') return true;
  try {
    new URL(url);
    // Convert Chrome match pattern to regex
    let reStr = pattern;
    // Handle protocol part first (before * gets replaced by .*)
    if (reStr.startsWith('http://')) {
      reStr = '^http:\\/\\/' + reStr.slice(7);
    } else if (reStr.startsWith('https://')) {
      reStr = '^https:\\/\\/' + reStr.slice(8);
    } else if (reStr.startsWith('*://')) {
      reStr = '^.*:\\/\\/' + reStr.slice(4);
    }
    // Escape special regex chars (but not * which we want as wildcard)
    reStr = reStr.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    // Replace remaining * with .*
    reStr = reStr.replace(/\*/g, '.*');
    return new RegExp(reStr, 'i').test(url);
  } catch(e) { return false; }
}

function saveExtensionsState() {
  const state = {};
  extensions.forEach(e => { state[e.id] = e.enabled; });
  saveJSON(extensionsStateFile, state);
}

// Extension IPC
ipcMain.handle('extensions-list', () => extensions.map(e => ({
  id: e.id,
  name: e.manifest.name || e.id,
  version: e.manifest.version || '0.0.1',
  description: e.manifest.description || '',
  enabled: e.enabled,
  hasBackground: !!e.manifest.background,
  contentScripts: (e.manifest.content_scripts || []).map(cs => ({
    matches: cs.matches || [],
    js: cs.js || [],
    css: cs.css || [],
  })),
})));

ipcMain.on('extension-toggle', (e, extId, enabled) => {
  const ext = extensions.find(x => x.id === extId);
  if (ext) {
    ext.enabled = enabled;
    saveExtensionsState();
    // Reload will be needed for content scripts to take effect
  }
});

ipcMain.on('extension-reload-all', () => {
  loadExtensions();
  // Notify renderer
  if (mainWindow) mainWindow.webContents.send('extensions-reloaded');
});

// Load extensions on startup
loadExtensions();

// ===== CHROME WEB STORE =====
ipcMain.handle('webstore-list', () => webstore.list());

ipcMain.handle('webstore-install', async (e, input, pageName) => {
  const id = webstore.parseId(input);
  if (!id) return { ok: false, error: 'To nie jest link do rozszerzenia z Chrome Web Store' };
  const name = String(pageName || '').replace(/\s*[-–]\s*Chrome Web Store\s*$/i, '').trim().slice(0, 120);
  const already = webstore.list().some(x => x.id === id);
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: 'question',
    buttons: [already ? L('Zaktualizuj', 'Update') : L('Dodaj rozszerzenie', 'Add extension'), L('Anuluj', 'Cancel')],
    defaultId: 0, cancelId: 1,
    title: 'Chrome Web Store',
    message: uiPl() ? `${already ? 'Zaktualizować' : 'Dodać'} „${name || id}”?` : `${already ? 'Update' : 'Add'} “${name || id}”?`,
    detail: L('Rozszerzenie dostanie dostęp do stron zgodnie ze swoimi uprawnieniami. Instaluj tylko te, którym ufasz.', 'The extension will get access to sites according to its permissions. Install only the ones you trust.'),
  });
  if (response !== 0) return { ok: false, cancelled: true };
  try {
    const info = await webstore.install(id);
    mainWindow?.webContents.send('extensions-reloaded');
    return { ok: true, ...info };
  } catch (err) {
    console.error('[webstore] install failed:', err);
    return { ok: false, error: errText(err) };
  }
});

ipcMain.handle('webstore-toggle', async (e, id, enabled) => {
  try { return { ok: await webstore.setEnabled(id, enabled) }; }
  catch (err) { return { ok: false, error: errText(err) }; }
});

ipcMain.handle('webstore-remove', async (e, id) => {
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: 'warning', buttons: [L('Usuń', 'Remove'), L('Anuluj', 'Cancel')], defaultId: 1, cancelId: 1,
    title: L('Usuń rozszerzenie', 'Remove extension'), message: uiPl() ? `Usunąć „${webstore.nameOf(id)}”?` : `Remove “${webstore.nameOf(id)}”?`,
  });
  if (response !== 0) return false;
  try { return await webstore.remove(id); }
  catch (err) { console.error('[webstore] remove failed:', err); return false; }
});

ipcMain.handle('webstore-popup', (e, id, anchor) => {
  const a = anchor && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(anchor[k])) ? anchor : null;
  return webstore.openPopup(id, mainWindow, a);
});
ipcMain.handle('webstore-options-url', (e, id) => webstore.optionsUrl(id));

// Extensions update themselves: a minute after start (if the last check is
// over a day old), then once a day while the browser is open.
const WS_UPDATE_EVERY = 24 * 60 * 60 * 1000;
async function webstoreAutoUpdate() {
  try {
    const updated = await webstore.checkUpdates();
    if (updated.length) mainWindow?.webContents.send('webstore-updated', updated);
  } catch (err) {
    console.warn('[webstore] update check failed:', err.message);
  }
}
app.whenReady().then(() => {
  setTimeout(() => {
    if (Date.now() - webstore.lastUpdateCheck() > WS_UPDATE_EVERY) webstoreAutoUpdate();
    setInterval(webstoreAutoUpdate, WS_UPDATE_EVERY);
  }, 60 * 1000);
});

// Inject content scripts into webviews when they navigate
ipcMain.on('extension-inject-content', (e, webviewId, url) => {
  // Find the webview webContents - this runs from renderer
  // Content scripts are injected from renderer side
});

// Extension: read file for content script injection
ipcMain.handle('extension-read-file', (e, extId, filePath) => {
  const ext = extensions.find(x => x.id === extId);
  if (!ext) return null;
  try {
    const fullPath = path.join(ext.dir, filePath);
    if (fs.existsSync(fullPath)) {
      return fs.readFileSync(fullPath, 'utf8');
    }
  } catch(e) {}
  return null;
});

// Extension storage handlers
const extStorageFile = path.join(userDataPath, 'ext-storage.json');
ipcMain.handle('ext-storage-get', (e, extId, keys) => {
  const all = loadJSON(extStorageFile, {});
  const store = all[extId] || {};
  if (keys === null) return store;
  if (typeof keys === 'string') return { [keys]: store[keys] };
  if (Array.isArray(keys)) {
    const result = {};
    keys.forEach(k => { result[k] = store[k]; });
    return result;
  }
  return store;
});
ipcMain.on('ext-storage-set', (e, extId, items) => {
  const all = loadJSON(extStorageFile, {});
  if (!all[extId]) all[extId] = {};
  Object.assign(all[extId], items);
  saveJSON(extStorageFile, all);
});

// Sound and video controls of a page (volume, speed, loop, frame)
require('./media-ctl').setup({ ipcMain, webContents, getMainWindow: () => mainWindow });
// The sound of a tab, measured by the interface (spectrum, moving with the music)
require('./audio-tap').setup({ ipcMain, webContents, getMainWindow: () => mainWindow });
// Gamer mode: a speed limit for the network of tabs and a lower priority for them
require('./gamer').setup({ ipcMain, app, webContents, getMainWindow: () => mainWindow });
// Streamer mode: e-mail addresses on pages are covered while it is on
require('./streamer').setup({ ipcMain, app, webContents, webFrameMain: require('electron').webFrameMain, getMainWindow: () => mainWindow });
// Remote control from a phone on the home network (off until switched on)
const phoneRemote = require('./remote').setup({ ipcMain, app, userDataPath, loadJSON, saveJSON, getMainWindow: () => mainWindow, path });
app.whenReady().then(() => setTimeout(() => {
  phoneRemote.autoStart().then(data => { if (data && data.on && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('remote-started', data); }).catch(() => {});
}, 2500));

// Time on sites (renderer/usage.js): is the main window in front, and for how
// many seconds has nobody touched the keyboard or the mouse
ipcMain.handle('usage-pulse', (e) => {
  if (!mainWindow || mainWindow.isDestroyed() || e.sender !== mainWindow.webContents) return null;
  let idle = 0;
  try { idle = require('electron').powerMonitor.getSystemIdleTime(); } catch (_) {}
  return { focused: mainWindow.isFocused() && !mainWindow.isMinimized(), idle };
});

// Get system info for settings
ipcMain.handle('get-system-info', () => ({
  platform: process.platform,
  version: app.getVersion(),
  electronVersion: process.versions.electron,
  chromiumVersion: process.versions.chrome,
  nodeVersion: process.versions.node,
  downloadsPath: getDownloadPath(),
  defaultDownloadsPath: downloadsPath,
  userDataPath,
  memory: Math.round(os.totalmem() / 1024 / 1024 / 1024) + ' GB',
  webviewPreload: path.join(__dirname, 'webview-preload.js'),
}));

// ===== AI (Transformers.js) =====
let _aiPipeline = null;
let _aiPipelinePromise = null;

// Built-in models, run through ONNX Runtime. The two small ones run on the
// processor; both were tried on the same Polish prompts and Qwen3 answered all
// of them correctly. The big one runs on the graphics card.
//
// `files` are paths in the model's repository. An entry { from, to } is saved
// under another name: the big model is published in a layout made for a
// different runtime, and is put here where Transformers.js looks for it.
const QWEN_BIG_DIR = 'onnxruntime/webgpu/webgpu-int4-kld-block-32/';
const LOCAL_MODELS = {
  qwen3big: {
    repo: 'onnx-community/Qwen3-8B-ONNX',
    // Measured on a 16 GB card: about 6.2 GB of its memory once loaded and up
    // to 9 GB while reading the longest question it is given.
    // 4-bit weights; "fp32" only says that the file name carries no suffix
    dtype: 'fp32',
    device: 'webgpu',
    files: [
      { from: QWEN_BIG_DIR + 'config.json', to: 'config.json' },
      { from: QWEN_BIG_DIR + 'tokenizer.json', to: 'tokenizer.json' },
      { from: QWEN_BIG_DIR + 'tokenizer_config.json', to: 'tokenizer_config.json' },
      { from: QWEN_BIG_DIR + 'chat_template.jinja', to: 'chat_template.jinja' },
      { from: QWEN_BIG_DIR + 'model.onnx', to: 'onnx/model.onnx' },
      { from: QWEN_BIG_DIR + 'model.onnx.data', to: 'onnx/model.onnx.data' },
    ],
    // Not in the repository; without it the library would ask the network
    // for it on every start
    write: { 'generation_config.json': '{"bos_token_id":151643,"eos_token_id":[151645,151643],"pad_token_id":151643}' },
    noThink: true,
    // Measured on long pages: with up to about 3000 tokens of question the
    // answers were right, from 3400 neighbouring numbers got mixed up, and
    // past 4100 the text fell apart. The question is kept under 3000.
    contextTokens: 3600,
    maxNewTokens: 600,
  },
  qwen3: {
    repo: 'onnx-community/Qwen3-4B-ONNX',
    dtype: 'q4f16',
    files: ['onnx/model_q4f16.onnx', 'onnx/model_q4f16.onnx_data', 'onnx/model_q4f16.onnx_data_1'],
    // Qwen3 reasons out loud unless told not to; the panel wants the answer only
    noThink: true,
  },
  llama32: {
    repo: 'onnx-community/Llama-3.2-3B-Instruct-ONNX',
    dtype: 'q4',
    files: ['onnx/model_q4.onnx', 'onnx/model_q4.onnx_data', 'onnx/model_q4.onnx_data_1'],
  },
};
const AI_DL_PARTS = 6;
// Below this size a file is fetched in one piece
const AI_DL_SMALL = 32 * 1024 * 1024;
// A model on the graphics card holds several GB of its memory. It is let go
// after this long without a question, so games and video keep their memory.
const AI_GPU_IDLE_MS = 3 * 60 * 1000;
const localFile = file => (typeof file === 'string' ? { from: file, to: file } : file);

function _resolveUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'WaveWeb/1.1' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const loc = res.headers.location;
        return resolve(_resolveUrl(loc.startsWith('http') ? loc : new URL(loc, url).href));
      }
      // Only the headers are wanted here. (Reading on would fetch the whole
      // file a second time, next to the real download.)
      res.destroy();
      resolve({ url, total: Number(res.headers['content-length'] || 0) });
    }).on('error', reject);
  });
}

function _downloadRange(url, start, end, filePath, onBytes) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'Range': `bytes=${start}-${end}`, 'User-Agent': 'WaveWeb/1.1' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const loc = res.headers.location;
        return resolve(_downloadRange(loc.startsWith('http') ? loc : new URL(loc, url).href, start, end, filePath, onBytes));
      }
      const ws = fs.createWriteStream(filePath);
      if (onBytes) res.on('data', chunk => onBytes(chunk.length));
      res.pipe(ws);
      ws.on('finish', resolve);
      ws.on('error', reject);
    }).on('error', reject);
  });
}

function _downloadWhole(url, filePath) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'WaveWeb/1.1' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const loc = res.headers.location;
        res.resume();
        return resolve(_downloadWhole(loc.startsWith('http') ? loc : new URL(loc, url).href, filePath));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const ws = fs.createWriteStream(filePath);
      res.pipe(ws);
      ws.on('finish', resolve);
      ws.on('error', reject);
    }).on('error', reject);
  });
}

// `saveAs` is where the file goes under the model's folder when that differs
// from its path in the repository.
async function _parallelDownload(repo, basePath, filename, sendProgress, saveAs) {
  const fileUrl = `https://huggingface.co/${repo}/resolve/main/${encodeURIComponent(filename).replace(/%2F/g, '/')}`;
  const targetPath = path.join(basePath, ...(saveAs || filename).split('/'));
  const { url: resolvedUrl, total } = await _resolveUrl(fileUrl);
  if (total <= 0) {
    // A small text file may come without a length: nothing to split
    if (!saveAs || fs.existsSync(targetPath)) return;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    await _downloadWhole(resolvedUrl, targetPath + '.part');
    fs.renameSync(targetPath + '.part', targetPath);
    return;
  }

  const existing = fs.existsSync(targetPath) ? fs.statSync(targetPath).size : 0;
  if (existing === total) return;

  if (total < AI_DL_SMALL) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    await _downloadWhole(resolvedUrl, targetPath + '.part');
    fs.renameSync(targetPath + '.part', targetPath);
    if (sendProgress) sendProgress({ status: 'progress', file: filename, loaded: total, total });
    return;
  }

  // The pieces and the joined file share the disk for a moment
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const disk = fs.statfsSync(path.dirname(targetPath));
    const free = Number(disk.bavail) * Number(disk.bsize);
    const need = total * 1.2;
    if (free > 0 && free < need) throw new Error('WW_DISK:' + (need / 1e9).toFixed(1));
  } catch (err) {
    if (String(err && err.message).startsWith('WW_DISK:')) throw err;
  }

  const tmpDir = targetPath + '.dl';
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  fs.mkdirSync(tmpDir, { recursive: true });

  const chunkSize = Math.ceil(total / AI_DL_PARTS);
  // Progress follows the bytes as they arrive (a part of a big model takes
  // minutes), reported a few times a second
  let loaded = 0;
  let lastSent = 0;
  const report = force => {
    const now = Date.now();
    if (!sendProgress || (!force && now - lastSent < 250)) return;
    lastSent = now;
    sendProgress({ status: 'progress', file: filename, loaded: Math.min(loaded, total), total });
  };

  await Promise.all(Array.from({ length: AI_DL_PARTS }, (_, i) => {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize - 1, total - 1);
    return _downloadRange(resolvedUrl, start, end, path.join(tmpDir, String(i)), n => { loaded += n; report(false); });
  }));
  loaded = total;
  report(true);

  const ws = fs.createWriteStream(targetPath);
  for (let i = 0; i < AI_DL_PARTS; i++) {
    await new Promise((resolve, reject) => {
      const rs = fs.createReadStream(path.join(tmpDir, String(i)));
      rs.pipe(ws, { end: false });
      rs.on('close', resolve);
      rs.on('error', reject);
    });
    // Freed as soon as it has been copied, so a big model does not need
    // twice its size in free space
    try { fs.unlinkSync(path.join(tmpDir, String(i))); } catch (_) {}
  }
  ws.end();
  await new Promise((resolve) => ws.on('finish', resolve));

  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
}

function localModelsDir() {
  return path.join(userDataPath, 'models');
}

// The model itself lives in a utility process (ai-local-worker.js): computing
// an answer keeps a processor busy for a long time and must not stall the
// window. This side downloads the files, starts the worker and relays.
let _aiWorker = null;
let _aiWorkerCalls = new Map();
let _aiWorkerNextCall = 1;
let _aiLoaded = null;        // model id the worker holds
let _aiLoading = null;       // { id, promise } while a load is in flight
let _aiIdleTimer = null;     // lets a model on the graphics card go when unused

// Called when the worker finishes something: a model on the graphics card is
// unloaded after a while with no question. It loads again on the next one.
function aiRestWhenIdle() {
  clearTimeout(_aiIdleTimer);
  _aiIdleTimer = null;
  const model = LOCAL_MODELS[_aiLoaded];
  if (!model || model.device !== 'webgpu') return;
  _aiIdleTimer = setTimeout(() => {
    _aiIdleTimer = null;
    if (_aiWorkerCalls.size || _aiLoading) return;
    aiStopWorker();
  }, AI_GPU_IDLE_MS);
}

function aiSendToWindow(channel, payload) {
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload); } catch (_) {}
}

function aiWorker() {
  if (_aiWorker) return _aiWorker;
  const worker = utilityProcess.fork(path.join(__dirname, 'ai-local-worker.js'), [], { serviceName: 'WAVEWEB local AI' });
  worker.on('message', msg => {
    if (!msg) return;
    if (msg.type === 'progress') aiSendToWindow('ai-download-progress', msg.data);
    else if (msg.type === 'delta') aiSendToWindow('ai-cloud-delta', { id: msg.id, text: msg.text });
    else if (msg.type === 'result') {
      const call = _aiWorkerCalls.get(msg.call);
      if (!call) return;
      _aiWorkerCalls.delete(msg.call);
      if (msg.ok) call.resolve(msg);
      else call.reject(new Error(msg.error || 'model error'));
    }
  });
  worker.on('exit', () => {
    if (_aiWorker === worker) { _aiWorker = null; _aiLoaded = null; }
    for (const call of _aiWorkerCalls.values()) call.reject(new Error('stopped'));
    _aiWorkerCalls.clear();
  });
  _aiWorker = worker;
  return worker;
}

function aiWorkerCall(message) {
  return new Promise((resolve, reject) => {
    const call = _aiWorkerNextCall++;
    clearTimeout(_aiIdleTimer);
    _aiIdleTimer = null;
    _aiWorkerCalls.set(call, {
      resolve: value => { resolve(value); setImmediate(aiRestWhenIdle); },
      reject: err => { reject(err); setImmediate(aiRestWhenIdle); },
    });
    aiWorker().postMessage({ ...message, call });
  });
}

function aiStopWorker() {
  const worker = _aiWorker;
  _aiWorker = null;
  _aiLoaded = null;
  _aiLoading = null;
  clearTimeout(_aiIdleTimer);
  _aiIdleTimer = null;
  if (worker) { try { worker.kill(); } catch (_) {} }
}

// Makes sure the chosen model is downloaded and loaded in the worker.
function ensureLocalModel(modelId) {
  const id = LOCAL_MODELS[modelId] ? modelId : 'qwen3';
  if (_aiLoaded === id && _aiWorker) return Promise.resolve(id);
  if (_aiLoading && _aiLoading.id === id) return _aiLoading.promise;
  const model = LOCAL_MODELS[id];
  const promise = (async () => {
    const modelsDir = localModelsDir();
    fs.mkdirSync(modelsDir, { recursive: true });
    fs.rmSync(path.join(modelsDir, 'opalitestudios'), { recursive: true, force: true });
    const cacheDir = path.join(modelsDir, model.repo);
    for (const file of model.files.map(localFile)) {
      aiSendToWindow('ai-download-progress', { status: 'initiate', name: model.repo, file: file.to });
      await _parallelDownload(model.repo, cacheDir, file.from, data => aiSendToWindow('ai-download-progress', data), file.to);
    }
    for (const [name, text] of Object.entries(model.write || {})) {
      const target = path.join(cacheDir, name);
      if (!fs.existsSync(target)) fs.writeFileSync(target, text);
    }
    await aiWorkerCall({ type: 'load', repo: model.repo, dtype: model.dtype, device: model.device || 'cpu', modelsDir });
    _aiLoaded = id;
    aiRestWhenIdle();
    return id;
  })();
  _aiLoading = { id, promise };
  const done = () => { if (_aiLoading && _aiLoading.promise === promise) _aiLoading = null; };
  promise.then(done, done);
  return promise;
}

// ===== WAVEPASS (Password Manager) =====
const passwordsFile = path.join(userDataPath, 'passwords.enc');
let _vaultKey = null; // Buffer: AES key derived from PIN, held in memory only

function deriveKey(pin, salt) {
  return crypto.pbkdf2Sync(pin, salt, 100000, 32, 'sha512');
}

function hashKey(key) {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function encryptVault(data, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(JSON.stringify(data), 'utf8');
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { iv: iv.toString('base64'), data: enc.toString('base64'), tag: tag.toString('base64') };
}

function decryptVault(encrypted, key) {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(encrypted.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(encrypted.tag, 'base64'));
    const dec = Buffer.concat([decipher.update(Buffer.from(encrypted.data, 'base64')), decipher.final()]);
    return JSON.parse(dec.toString('utf8'));
  } catch (_) { return null; }
}

ipcMain.handle('passwords-set-pin', (e, pin) => {
  const salt = crypto.randomBytes(32).toString('base64');
  const key = deriveKey(pin, Buffer.from(salt, 'base64'));
  const hash = hashKey(key);
  _vaultKey = key;
  resetVaultTimer();
  const settings = loadJSON(settingsFile, {});
  settings.wavepass = { salt, hash };
  saveJSON(settingsFile, settings);
  // Reset vault on PIN change
  if (fs.existsSync(passwordsFile)) fs.unlinkSync(passwordsFile);
  return true;
});

ipcMain.handle('passwords-check-pin', (e, pin) => {
  const settings = loadJSON(settingsFile, {});
  const wp = settings.wavepass;
  if (!wp?.salt || !wp?.hash) return false;
  const key = deriveKey(pin, Buffer.from(wp.salt, 'base64'));
  if (hashKey(key) !== wp.hash) return false;
  _vaultKey = key;
  resetVaultTimer();
  return true;
});

ipcMain.handle('passwords-is-unlocked', () => _vaultKey !== null);

ipcMain.handle('passwords-lock', () => {
  _vaultKey = null;
  if (_vaultTimer) clearTimeout(_vaultTimer);
  _vaultTimer = null;
  return true;
});

// Auto-lock: vault locks itself after a period without user activity
let _vaultTimer = null;
function resetVaultTimer() {
  if (_vaultTimer) clearTimeout(_vaultTimer);
  _vaultTimer = null;
  if (_vaultKey === null) return;
  const mins = (loadJSON(settingsFile, {})).wpAutoLock ?? 5;
  if (!mins || mins <= 0) return;
  _vaultTimer = setTimeout(() => {
    _vaultTimer = null;
    if (_vaultKey === null) return;
    _vaultKey = null;
    for (const wc of BrowserWindow.getAllWindows()) wc.webContents.send('passwords-locked');
  }, mins * 60 * 1000);
}

ipcMain.handle('passwords-activity', () => {
  resetVaultTimer();
  return true;
});

ipcMain.handle('passwords-has-pin', () => {
  const settings = loadJSON(settingsFile, {});
  return !!(settings.wavepass?.salt && settings.wavepass?.hash);
});

ipcMain.handle('passwords-get-all', () => {
  if (!_vaultKey) return [];
  if (!fs.existsSync(passwordsFile)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(passwordsFile, 'utf8'));
    const data = decryptVault(raw, _vaultKey);
    return data || [];
  } catch (_) { return []; }
});

ipcMain.handle('passwords-get-for-url', (e, url) => {
  if (!_vaultKey) return [];
  if (!fs.existsSync(passwordsFile)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(passwordsFile, 'utf8'));
    const data = decryptVault(raw, _vaultKey);
    if (!data) return [];
    const host = new URL(url).hostname;
    return data.filter(p => {
      try { return new URL(p.url).hostname === host; } catch(_) { return false; }
    });
  } catch (_) { return []; }
});

ipcMain.handle('passwords-save', (e, entry) => {
  if (!_vaultKey) return false;
  let data = [];
  if (fs.existsSync(passwordsFile)) {
    try {
      const raw = JSON.parse(fs.readFileSync(passwordsFile, 'utf8'));
      data = decryptVault(raw, _vaultKey) || [];
    } catch (_) { data = []; }
  }
  // Update the entry being edited (by id), else the one with the same
  // URL+username. Fields the caller didn't send (e.g. the 2FA key when a
  // login form updates the password) are kept.
  let idx = entry.id ? data.findIndex(p => p.id === entry.id) : -1;
  if (idx < 0) idx = data.findIndex(p => p.url === entry.url && p.username === entry.username);
  const clean = { url: String(entry.url || ''), username: String(entry.username || ''), password: String(entry.password || '') };
  if (typeof entry.totp === 'string') clean.totp = entry.totp.trim();
  const old = idx >= 0 ? data[idx] : {};
  const newEntry = { ...old, ...clean, id: old.id || Date.now().toString(), updated: new Date().toISOString() };
  if (!newEntry.totp) delete newEntry.totp;
  if (idx >= 0) data[idx] = newEntry;
  else data.unshift(newEntry);
  const encrypted = encryptVault(data, _vaultKey);
  fs.writeFileSync(passwordsFile, JSON.stringify(encrypted));
  return true;
});

// Bulk import (CSV exported from another browser). Existing URL+username
// pairs are left untouched.
ipcMain.handle('passwords-import', (e, entries) => {
  if (!_vaultKey || !Array.isArray(entries)) return -1;
  let data = [];
  if (fs.existsSync(passwordsFile)) {
    try {
      const raw = JSON.parse(fs.readFileSync(passwordsFile, 'utf8'));
      data = decryptVault(raw, _vaultKey) || [];
    } catch (_) { return -1; }
  }
  const known = new Set(data.map(p => p.url + '\n' + p.username));
  const stamp = Date.now();
  const now = new Date().toISOString();
  let added = 0;
  for (const entry of entries.slice(0, 5000)) {
    const url = String((entry && entry.url) || '').trim();
    const username = String((entry && entry.username) || '');
    const password = String((entry && entry.password) || '');
    if (!/^https?:\/\//i.test(url) || !password) continue;
    const key = url + '\n' + username;
    if (known.has(key)) continue;
    known.add(key);
    data.push({ url, username, password, id: stamp + '-' + added, updated: now });
    added++;
  }
  if (added) fs.writeFileSync(passwordsFile, JSON.stringify(encryptVault(data, _vaultKey)));
  return added;
});

ipcMain.handle('passwords-delete', (e, id) => {
  if (!_vaultKey) return false;
  if (!fs.existsSync(passwordsFile)) return false;
  try {
    const raw = JSON.parse(fs.readFileSync(passwordsFile, 'utf8'));
    const data = decryptVault(raw, _vaultKey) || [];
    const filtered = data.filter(p => p.id !== id);
    const encrypted = encryptVault(filtered, _vaultKey);
    fs.writeFileSync(passwordsFile, JSON.stringify(encrypted));
    return true;
  } catch (_) { return false; }
});

// Leak check (Have I Been Pwned, k-anonymity): only the first 5 characters of
// each password's SHA-1 leave the computer; the matching is done here.
// Returns { counts: { id: timesSeenInLeaks }, failed: number of lookups that
// didn't answer }.
ipcMain.handle('passwords-audit', async () => {
  if (!_vaultKey || !fs.existsSync(passwordsFile)) return { counts: {}, failed: 0 };
  let data = [];
  try { data = decryptVault(JSON.parse(fs.readFileSync(passwordsFile, 'utf8')), _vaultKey) || []; } catch (_) { return { counts: {}, failed: 0 }; }
  const byPrefix = new Map();
  for (const p of data) {
    if (!p.password) continue;
    const sha = crypto.createHash('sha1').update(p.password, 'utf8').digest('hex').toUpperCase();
    const prefix = sha.slice(0, 5);
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix).push({ id: p.id, suffix: sha.slice(5) });
  }
  const counts = {};
  let failed = 0;
  const prefixes = [...byPrefix.keys()];
  const worker = async () => {
    while (prefixes.length) {
      const prefix = prefixes.shift();
      try {
        const res = await net.fetch('https://api.pwnedpasswords.com/range/' + prefix, {
          headers: { 'Add-Padding': 'true', 'User-Agent': 'WAVEWEB-password-check' },
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const found = new Map();
        for (const line of (await res.text()).split('\n')) {
          const [suffix, n] = line.trim().split(':');
          if (suffix && n && n !== '0') found.set(suffix.toUpperCase(), parseInt(n, 10) || 0);
        }
        for (const item of byPrefix.get(prefix)) counts[item.id] = found.get(item.suffix) || 0;
      } catch (_) { failed++; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, prefixes.length) }, worker));
  return { counts, failed };
});

ipcMain.handle('passwords-has-entry', (e, url, username) => {
  if (!_vaultKey) return false;
  if (!fs.existsSync(passwordsFile)) return false;
  try {
    const raw = JSON.parse(fs.readFileSync(passwordsFile, 'utf8'));
    const data = decryptVault(raw, _vaultKey) || [];
    return data.some(p => p.url === url && p.username === username);
  } catch (_) { return false; }
});

ipcMain.handle('ai-load-model', async (_event, modelId) => {
  await ensureLocalModel(modelId);
  return true;
});

// Stops an answer in progress. The worker is ended; the model loads again
// on the next question.
ipcMain.on('ai-local-abort', () => aiStopWorker());

// Which built-in models are already on disk (so nobody is made to download
// gigabytes again just because the default changed).
ipcMain.handle('ai-local-status', () => {
  const out = {};
  for (const [id, model] of Object.entries(LOCAL_MODELS)) {
    out[id] = model.files.every(file => fs.existsSync(path.join(localModelsDir(), model.repo, ...localFile(file).to.split('/'))));
  }
  return out;
});

// A chat turn on the built-in model. `messages` is the conversation
// ({ role: 'system' | 'user' | 'assistant', content }); the answer is sent to
// the window piece by piece under `id` and returned whole at the end.
ipcMain.handle('ai-generate', async (_event, request) => {
  const req = request || {};
  const id = await ensureLocalModel(req.model);
  const messages = (Array.isArray(req.messages) ? req.messages : [])
    .filter(m => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .map(m => ({ role: m.role, content: m.content }));
  if (!messages.length) return '';
  const noThink = !!LOCAL_MODELS[id].noThink;
  if (noThink) {
    const last = messages[messages.length - 1];
    if (last.role === 'user') last.content += ' /no_think';
  }
  const result = await aiWorkerCall({ type: 'generate', id: req.id, messages, noThink, maxNewTokens: LOCAL_MODELS[id].maxNewTokens || 400, contextTokens: LOCAL_MODELS[id].contextTokens });
  return result.text || '';
});

// Page translation on the built-in model: nothing leaves the computer.
// `texts` is a batch of short strings from the page; the answer is the same
// list translated (an entry the model skipped comes back as null).
const TRANSLATE_LANG_NAMES = {
  pl: 'Polish', en: 'English', de: 'German', fr: 'French', es: 'Spanish', it: 'Italian', pt: 'Portuguese',
  uk: 'Ukrainian', ru: 'Russian', cs: 'Czech', sk: 'Slovak', nl: 'Dutch', sv: 'Swedish', tr: 'Turkish',
  ja: 'Japanese', ko: 'Korean', 'zh-CN': 'Simplified Chinese', ar: 'Arabic',
};
ipcMain.handle('ai-translate', async (_event, request) => {
  const req = request || {};
  const texts = (Array.isArray(req.texts) ? req.texts : []).map(t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 600));
  if (!texts.length) return [];
  const lang = TRANSLATE_LANG_NAMES[req.target] || TRANSLATE_LANG_NAMES.pl;
  const id = await ensureLocalModel(req.model);
  const lines = texts.map((t, i) => `${i + 1}|${t}`).join('\n');
  const messages = [
    { role: 'system', content:
      `You translate text from a web page into ${lang}. You get numbered lines in the form "N|text". `
      + `Reply with every line translated, in the same form "N|translation", one per line, same numbers, nothing else. `
      + `Keep names, brands, numbers, URLs and code as they are. If a line is already in ${lang}, copy it unchanged.` },
    { role: 'user', content: lines + (LOCAL_MODELS[id].noThink ? ' /no_think' : '') },
  ];
  const chars = texts.reduce((n, t) => n + t.length, 0);
  const maxNewTokens = Math.min(2048, Math.ceil(chars / 2) + texts.length * 6 + 32);
  const result = await aiWorkerCall({ type: 'generate', id: req.id || 'translate', messages, noThink: !!LOCAL_MODELS[id].noThink, maxNewTokens, greedy: true, contextTokens: LOCAL_MODELS[id].contextTokens });
  const out = new Array(texts.length).fill(null);
  for (const line of String(result.text || '').split('\n')) {
    const m = line.match(/^\s*(\d+)\s*[|:.)]\s*(.+?)\s*$/);
    if (!m) continue;
    const i = Number(m[1]) - 1;
    if (i >= 0 && i < texts.length && out[i] === null) out[i] = m[2];
  }
  return out;
});


// ===== TAB GROUPS =====
ipcMain.handle('tab-groups-get', () => loadJSON(tabGroupsFile, {}));
ipcMain.on('tab-groups-save', (e, groups) => {
  saveJSON(tabGroupsFile, groups);
});

// ===== INCOGNITO =====
const incognitoPartitions = new Set();
let incognitoActive = false;
let incognitoCleanups = 0;

async function clearIncognitoPartition(partition) {
  const profile = session.fromPartition(partition);
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.webContents.session === profile) window.destroy();
  }
  for (const contents of webContents.getAllWebContents()) {
    if (contents.getType() === 'webview' && contents.session === profile) contents.close();
  }
  await profile.closeAllConnections();
  await Promise.all([profile.clearData(), profile.clearAuthCache(), profile.clearHostResolverCache()]);
}

function endIncognitoSession() {
  if (!incognitoActive) return;
  incognitoActive = false;
  _lastClipboard = clipboard.readText();
  for (const partition of incognitoPartitions) {
    incognitoPartitions.delete(partition);
    incognitoCleanups++;
    clearIncognitoPartition(partition).catch(error => console.warn('[Incognito] Cleanup failed:', error.message)).finally(() => {
      _lastClipboard = clipboard.readText();
      incognitoCleanups--;
    });
  }
}

ipcMain.on('incognito-state', (event, active, partition) => {
  if (event.sender !== mainWindow?.webContents) return;
  if (active === true) {
    incognitoActive = true;
    if (typeof partition === 'string' && /^incognito-[0-9a-f-]{36}$/.test(partition)) incognitoPartitions.add(partition);
  } else {
    endIncognitoSession();
  }
});

// ===== CLIPBOARD MANAGER =====
let clipboardHistory = loadJSON(clipboardFile, []);
let _lastClipboard = clipboard.readText();

function pollClipboard() {
  const text = clipboard.readText();
  if (incognitoActive || incognitoCleanups) {
    _lastClipboard = text;
    return;
  }
  if (text && text !== _lastClipboard && text.trim().length > 0) {
    _lastClipboard = text;
    const entry = {
      id: Date.now().toString(),
      text: text.length > 5000 ? text.slice(0, 5000) : text,
      preview: text.slice(0, 120).replace(/\n/g, ' '),
      timestamp: new Date().toISOString(),
      pinned: false,
    };
    clipboardHistory.unshift(entry);
    clipboardHistory = clipboardHistory.slice(0, 200);
    saveJSON(clipboardFile, clipboardHistory);
    if (mainWindow) {
      try { mainWindow.webContents.send('clipboard-new-entry', entry); } catch (_) {}
    }
  }
}
setInterval(pollClipboard, 1000);

ipcMain.handle('clipboard-get-history', () => clipboardHistory);

// Song lyrics for what is playing (src/lyrics.js): asked for by the lyrics panel only
ipcMain.handle('lyrics-find', async (e, query) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { found: false, reason: 'empty' };
  try { return await require('./lyrics').find(query); }
  catch (_) { return { found: false, reason: 'network' }; }
});
// The album that song is on, or that it is a single (src/musicbrainz.js)
ipcMain.handle('lyrics-release', async (e, query) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { kind: '' };
  try { return await require('./musicbrainz').release(query); }
  catch (_) { return { kind: '', failed: true }; }
});
// "About the artist" in the lyrics panel (src/artist.js): asked when its card is opened
// Who wrote, produced and played the song, for the panel's "About the song" card.
ipcMain.handle('lyrics-credits', async (e, query) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { found: false, reason: 'missing' };
  try { return await require('./musicbrainz').credits(query); }
  catch (_) { return { found: false, reason: 'network' }; }
});
// The album's label and track list, and who else recorded the song: asked by the
// same card once the credits are in.
ipcMain.handle('lyrics-album', async (e, query) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { found: false, reason: 'missing' };
  try { return await require('./musicbrainz').album(query); }
  catch (_) { return { found: false, reason: 'network' }; }
});
ipcMain.handle('lyrics-versions', async (e, query) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { found: false, reason: 'missing' };
  try { return await require('./musicbrainz').versions(query); }
  catch (_) { return { found: false, reason: 'network' }; }
});
// The opening of the song's Wikipedia article (src/artist.js)
ipcMain.handle('lyrics-song-article', async (e, query) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { found: false, reason: 'missing' };
  try { return await require('./artist').song(query); }
  catch (_) { return { found: false, reason: 'network' }; }
});
// What Genius knows about the song, asked with the user's own key (src/genius.js).
// The key is set in the settings and stays in this process.
const genius = require('./genius')({ userDataPath });
const fromUi = e => !!mainWindow && e.sender === mainWindow.webContents;
ipcMain.handle('lyrics-genius', async (e, query) => {
  if (!fromUi(e)) return { found: false, reason: 'missing' };
  try { return await genius.song(query); }
  catch (_) { return { found: false, reason: 'network' }; }
});
ipcMain.handle('genius-key-status', e => (fromUi(e) ? genius.status() : { canStore: false, set: false, hint: '' }));
ipcMain.handle('genius-key-set', async (e, value) => {
  if (!fromUi(e)) return { ok: false, reason: 'format' };
  try { return await genius.setKey(value); }
  catch (_) { return { ok: false, reason: 'write' }; }
});
ipcMain.handle('genius-key-clear', e => fromUi(e) && genius.clearKey());
// How many times a song was listened to: a local count (src/listens.js)
const listens = require('./listens')({ file: path.join(userDataPath, 'listens.json'), loadJSON, saveJSON });
ipcMain.handle('listens-add', (e, song) => (mainWindow && e.sender === mainWindow.webContents ? listens.add(song) : 0));
ipcMain.handle('listens-year', (e, year) => (mainWindow && e.sender === mainWindow.webContents ? listens.year(year) : null));
ipcMain.handle('listens-get', (e, song) => (mainWindow && e.sender === mainWindow.webContents ? listens.get(song) : { n: 0, first: 0, last: 0 }));
ipcMain.handle('lyrics-artist', async (e, query) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { found: false, reason: 'missing' };
  try { return await require('./artist').about(query); }
  catch (_) { return { found: false, reason: 'network' }; }
});
// YouTube: the sponsored parts of a video and its dislike count (src/youtube.js)
ipcMain.handle('yt-segments', async (e, videoId, categories) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return [];
  try { return await require('./youtube').segments(videoId, categories); }
  catch (_) { return []; }
});
ipcMain.handle('yt-votes', async (e, videoId) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return null;
  try { return await require('./youtube').votes(videoId); }
  catch (_) { return null; }
});
// What is playing, for the user's Discord status (src/discord.js); null clears it
ipcMain.on('presence-set', (e, clientId, song) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return;
  try { require('./discord').set(clientId, song); } catch (_) {}
});
ipcMain.on('clipboard-copy', (e, text) => {
  clipboard.writeText(text);
});
ipcMain.on('clipboard-delete', (e, id) => {
  clipboardHistory = clipboardHistory.filter(c => c.id !== id);
  saveJSON(clipboardFile, clipboardHistory);
});
ipcMain.on('clipboard-pin', (e, id) => {
  const entry = clipboardHistory.find(c => c.id === id);
  if (entry) entry.pinned = !entry.pinned;
  saveJSON(clipboardFile, clipboardHistory);
});
ipcMain.on('clipboard-clear', (e, unpinnedOnly) => {
  if (unpinnedOnly) {
    clipboardHistory = clipboardHistory.filter(c => c.pinned);
  } else {
    clipboardHistory = [];
  }
  saveJSON(clipboardFile, clipboardHistory);
});

// ===== PERFORMANCE MONITOR =====
let _perfHistory = [];
function collectPerfStats() {
  const mem = process.memoryUsage();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const cpus = os.cpus();
  const loadAvg = os.loadavg();
  let appCpuPct = 0, appProcCount = 0;
  try {
    const metrics = app.getAppMetrics();
    appProcCount = metrics.length;
    for (const m of metrics) appCpuPct += m.cpu.percentCPUUsage || 0;
  } catch (_) {}
  const stats = {
    timestamp: Date.now(),
    electron: {
      rss: mem.rss,
      heapUsed: mem.heapUsed,
      heapTotal: mem.heapTotal,
      external: mem.external,
      appCpuPct: Math.round(appCpuPct * 10) / 10,
      appProcesses: appProcCount,
    },
    system: {
      totalMem,
      freeMem,
      usedMem: totalMem - freeMem,
      memPercent: ((totalMem - freeMem) / totalMem * 100).toFixed(1),
      cpuModel: cpus[0]?.model || 'Unknown',
      cpuCores: cpus.length,
      loadAvg1: (loadAvg[0] || 0).toFixed(2),
      loadAvg5: (loadAvg[1] || 0).toFixed(2),
      loadAvg15: (loadAvg[2] || 0).toFixed(2),
      uptime: os.uptime(),
      platform: os.platform(),
      arch: os.arch(),
    },
  };
  _perfHistory.push(stats);
  if (_perfHistory.length > 60) _perfHistory.shift();
  return stats;
}
setInterval(collectPerfStats, 2000);

ipcMain.handle('perf-get-stats', () => collectPerfStats());
ipcMain.handle('perf-get-history', () => _perfHistory);

// ===== USER SCRIPTS =====
// Scripts (plain snippets and the Tampermonkey / Greasemonkey format) are put
// into pages by src/webview-preload.js with what src/userscripts.js gives it;
// styles are inserted below.
const userScripts = require('./userscripts')({
  app, ipcMain, net, clipboard, userDataPath, loadJSON, saveJSON,
  scriptsFile: userScriptsFile,
  onChange: () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('userscripts-status');
  },
});
const fromMainWindow = e => !!mainWindow && e.sender === mainWindow.webContents;
ipcMain.handle('userscripts-get', () => loadJSON(userScriptsFile, []));
ipcMain.on('userscripts-save', (e, scripts) => {
  if (!fromMainWindow(e) || !Array.isArray(scripts)) return;
  userScripts.reload(scripts);
});
ipcMain.handle('userscripts-status', (e, url) => (fromMainWindow(e) ? userScripts.status(typeof url === 'string' ? url : '') : {}));
// Styles inserted into the document a page shows now, so that an edited style
// can replace its previous version without a reload.
const userCssKeys = new Map();
const userCssWatched = new WeakSet();
ipcMain.on('userscripts-inject', async (e, webviewId, url, opts) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return;
  let wc = null;
  try { wc = webContents.fromId(webviewId); } catch (_) {}
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview' || !wc.session.isPersistent()) return;
  if (typeof url !== 'string' || !/^(https?|file):\/\//i.test(url)) return;
  const restyle = !!(opts && opts.restyle);   // in place of the styles already there
  const scripts = loadJSON(userScriptsFile, [])
    .filter(s => s && s.type === 'css' && s.enabled !== false && !s.deleted && typeof s.code === 'string' && s.code.trim() && userScripts.matches(s, url));
  const old = userCssKeys.get(webviewId) || [];
  userCssKeys.delete(webviewId);
  if (restyle) {
    for (const key of old) { try { await wc.removeInsertedCSS(key); } catch (_) {} }
  }
  const keys = [];
  for (const s of scripts) {
    if (wc.isDestroyed()) return;
    try { keys.push(await wc.insertCSS(s.code)); } catch (_) {}
  }
  if (keys.length) {
    userCssKeys.set(webviewId, keys);
    if (!userCssWatched.has(wc)) {
      userCssWatched.add(wc);
      wc.once('destroyed', () => userCssKeys.delete(webviewId));
    }
  }
});

// ===== SHARE =====
// "Send by e-mail" opens the system's mail program with the title and address
ipcMain.on('share-mail', (e, info) => {
  if (!mainWindow || e.sender !== mainWindow.webContents || !info) return;
  const url = typeof info.url === 'string' && /^https?:\/\//i.test(info.url) ? info.url.slice(0, 4000) : '';
  if (!url) return;
  const title = typeof info.title === 'string' ? info.title.slice(0, 200) : '';
  shell.openExternal('mailto:?subject=' + encodeURIComponent(title || url) + '&body=' + encodeURIComponent(url)).catch(() => {});
});

// ===== A TAB IN ITS OWN WINDOW =====
// A plain window for one page: back, forward, reload, the address and a way
// back to the tabs. It shares the normal session (logins, ad blocker). The page
// is loaded again when it moves, because a page cannot change windows.
const popouts = new Map();   // id of the window's own webContents -> { win, init, url, title, returned }
const isWebUrl = url => typeof url === 'string' && /^https?:\/\//i.test(url) && url.length <= 8000;

function popoutKey(win, wc, event, input) {
  const ctrl = input.control || input.meta;
  const key = (input.key || '').toLowerCase();
  const take = fn => { event.preventDefault(); try { fn(); } catch (_) {} };
  const plain = !ctrl && !input.alt && !input.shift;
  if ((ctrl && !input.shift && !input.alt && key === 'r') || (plain && input.key === 'F5')) return take(() => wc.reload());
  if (ctrl && !input.shift && !input.alt && key === 'w') return take(() => win.close());
  if (input.alt && !ctrl && input.key === 'ArrowLeft') return take(() => { if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); });
  if (input.alt && !ctrl && input.key === 'ArrowRight') return take(() => { if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); });
  if (plain && input.key === 'F11') return take(() => win.setFullScreen(!win.isFullScreen()));
}

// Brings the main window in front, also from the taskbar
function revealMain() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function popoutMenu(win, wc, params) {
  const pl = (loadJSON(settingsFile, {}).lang || 'pl') === 'pl';
  const L = (a, b) => (pl ? a : b);
  const items = [];
  const isApp = !!(popouts.get(win.webContents.id) || {}).app;
  if (isWebUrl(params.linkURL)) {
    items.push(
      { label: L('Otwórz link w głównym oknie', 'Open link in the main window'), click: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('open-link-newtab', params.linkURL, false); } },
      { label: L('Kopiuj adres linku', 'Copy link address'), click: () => clipboard.writeText(params.linkURL) },
      { type: 'separator' },
    );
  }
  if (params.isEditable) {
    const words = params.misspelledWord ? (params.dictionarySuggestions || []).slice(0, 4) : [];
    words.forEach(word => items.push({ label: word, click: () => { if (!wc.isDestroyed()) wc.replaceMisspelling(word); } }));
    if (words.length) items.push({ type: 'separator' });
    items.push({ role: 'cut', label: L('Wytnij', 'Cut') }, { role: 'copy', label: L('Kopiuj', 'Copy') }, { role: 'paste', label: L('Wklej', 'Paste') }, { type: 'separator' });
  } else if (params.selectionText) {
    items.push({ role: 'copy', label: L('Kopiuj', 'Copy') }, { type: 'separator' });
  }
  items.push(
    { label: L('Wstecz', 'Back'), enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
    { label: L('Dalej', 'Forward'), enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
    { label: L('Odśwież', 'Reload'), click: () => wc.reload() },
    { type: 'separator' },
    { label: L('Kopiuj adres strony', 'Copy page address'), click: () => clipboard.writeText(wc.getURL()) },
  );
  // a site installed as an app has no bar: this is its way into the browser
  if (isApp) {
    items.push({ type: 'separator' }, {
      label: L('Otwórz tę stronę w WAVEWEB', 'Open this page in WAVEWEB'),
      click: () => { if (mainWindow && !mainWindow.isDestroyed() && isWebUrl(wc.getURL())) { mainWindow.webContents.send('open-link-newtab', wc.getURL()); revealMain(); } },
    });
  }
  Menu.buildFromTemplate(items).popup({ window: win });
}

// When the main window goes, so do these; their pages land on the list of
// recently closed tabs first.
function closePopouts() {
  popouts.forEach(entry => {
    if (!entry.returned && !entry.app && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('popout-closed', { url: entry.url, title: entry.title });
    }
    entry.returned = true;
    try { entry.win.destroy(); } catch (_) {}
  });
}

ipcMain.handle('popout-open', (e, info) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return false;
  // what makes a window an installed app is never taken from the page of the UI
  return openPageWindow(info && typeof info === 'object' ? { ...info, app: null } : null);
});
// info.app (from site-apps.js only): { id, name, icon, appId, relaunch } makes the
// window the window of a site installed as an app: no bar, its own taskbar icon.
function openPageWindow(info) {
  if (!info || !isWebUrl(info.url)) return false;
  const asApp = info.app && typeof info.app === 'object' ? info.app : null;
  if (asApp) {
    // one window per app: a second click on the shortcut brings it forward
    const open = [...popouts.values()].find(entry => entry.app && entry.app.id === asApp.id);
    if (open) {
      try { if (open.win.isMinimized()) open.win.restore(); open.win.focus(); } catch (_) {}
      return true;
    }
  }
  if (popouts.size >= 12) return false;
  const { screen } = require('electron');
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const color = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : fallback);
  const look = info.look && typeof info.look === 'object' ? info.look : {};
  const labels = {};
  if (info.labels && typeof info.labels === 'object') {
    ['back', 'forward', 'reload', 'copy', 'copied', 'ret', 'retTip'].forEach(key => { labels[key] = str(info.labels[key], 120); });
  }
  const init = {
    url: info.url,
    title: str(info.title, 300),
    app: !!asApp,
    labels,
    look: {
      bg: color(look.bg, '#0b0b13'), bar: color(look.bar, '#12121c'), field: color(look.field, '#191926'),
      text: color(look.text, '#f3f3fc'), dim: color(look.dim, '#a2a2c8'), accent: color(look.accent, '#ff1a35'),
      light: !!look.light,
    },
  };
  const at = Number.isFinite(info.x) && Number.isFinite(info.y) ? { x: Math.round(info.x), y: Math.round(info.y) } : screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(at).workArea;
  const width = Math.min(1100, area.width), height = Math.min(760, area.height);
  const win = new BrowserWindow({
    x: Math.max(area.x, Math.min(at.x - 160, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(at.y - 20, area.y + area.height - height)),
    width, height, minWidth: 480, minHeight: 360,
    backgroundColor: init.look.bg,
    title: init.title || 'WAVEWEB',
    ...(asApp && asApp.icon ? { icon: asApp.icon } : {}),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'popout-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: true,
    },
  });
  win.removeMenu();
  // its own button on the taskbar, with the site's icon, instead of joining the browser's
  if (asApp && process.platform === 'win32') {
    try {
      win.setAppDetails({ appId: asApp.appId, ...(asApp.icon ? { appIconPath: asApp.icon, appIconIndex: 0 } : {}), relaunchCommand: asApp.relaunch, relaunchDisplayName: asApp.name });
    } catch (_) {}
  }
  const id = win.webContents.id;
  const entry = { win, init, url: init.url, title: init.title, returned: false, app: asApp };
  popouts.set(id, entry);
  win.webContents.on('will-attach-webview', (event, prefs, params) => {
    // the one page of this window: normal session, the same page helper as a tab
    if (params.partition) { event.preventDefault(); return; }
    prefs.preload = path.join(__dirname, 'webview-preload.js');
    delete prefs.preloadURL;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
  });
  win.webContents.on('did-attach-webview', (_event, contents) => {
    entry.page = contents;
    configureWebview(contents, win);
    contents.on('context-menu', (_e, params) => popoutMenu(win, contents, params));
  });
  // the same keys work while the focus is on the window's bar
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !entry.page || entry.page.isDestroyed()) return;
    popoutKey(win, entry.page, event, input);
  });
  // the window's own page stays what it is
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    popouts.delete(id);
    // a tab pulled out goes to the recently closed tabs; an app's window does not
    if (!entry.returned && !entry.app && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('popout-closed', { url: entry.url, title: entry.title });
    }
  });
  win.loadFile(path.join(__dirname, '../renderer/popout.html'));
  return true;
}
siteApps = require('./site-apps').setup({
  ipcMain, app, shell, getMainWindow: () => mainWindow, loadSettings: () => loadJSON(settingsFile, {}), openWindow: openPageWindow,
});
ipcMain.handle('popout-init', (e) => {
  const entry = popouts.get(e.sender.id);
  return entry ? entry.init : null;
});
ipcMain.on('popout-state', (e, state) => {
  const entry = popouts.get(e.sender.id);
  if (!entry || !state) return;
  if (isWebUrl(state.url)) entry.url = state.url;
  if (typeof state.title === 'string') {
    entry.title = state.title.slice(0, 300);
    const shown = entry.app ? entry.app.name + (entry.title && entry.title !== entry.app.name ? ' – ' + entry.title : '') : entry.title;
    try { entry.win.setTitle(shown || 'WAVEWEB'); } catch (_) {}
  }
});
ipcMain.on('popout-visit', (e, visit) => {
  if (!popouts.has(e.sender.id) || !visit || !isWebUrl(visit.url)) return;
  const history = loadJSON(historyFile, []);
  const title = typeof visit.title === 'string' && visit.title.trim() ? visit.title.trim().slice(0, 300) : visit.url;
  history.unshift({ url: visit.url, title, date: new Date().toISOString() });
  saveJSON(historyFile, history.slice(0, 5000));
});
ipcMain.on('popout-return', (e) => {
  const entry = popouts.get(e.sender.id);
  if (!entry) return;
  // an app's window has no "back to tabs": it is not a tab that was pulled out
  if (entry.app) return;
  entry.returned = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('popout-returned', { url: entry.url, title: entry.title });
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
  try { entry.win.close(); } catch (_) {}
});
