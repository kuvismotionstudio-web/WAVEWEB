const { ipcRenderer, contextBridge } = require('electron');

// === FINGERPRINT PROTECTION ===
// Trackers recognise a computer without cookies by reading how it draws a
// canvas, renders audio and which GPU/CPU it reports. In the page's own world
// (before its scripts run) those reads get a faint per-site noise and generic
// hardware values. The noise seed changes every launch and differs per site,
// so one site stays consistent while different sites and sessions can't be
// linked. Pixels and samples change by at most 1/255 — nothing visible.
(() => {
  let host = '';
  try { host = location.hostname; } catch (_) {}
  if (!host || !/^https?:$/.test(location.protocol)) return;
  let cfg = null;
  try { cfg = ipcRenderer.sendSync('fp-config', host); } catch (_) {}
  if (!cfg || !cfg.enabled || !contextBridge.executeInMainWorld) return;
  try {
    contextBridge.executeInMainWorld({ func: wwFingerprintShield, args: [cfg.key + '|' + host] });
  } catch (_) {}
})();

// Runs in the page world: must not use anything from this file's scope.
function wwFingerprintShield(seedText) {
  // --- deterministic PRNG from the seed (FNV-1a + mulberry32)
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) { h ^= seedText.charCodeAt(i); h = Math.imul(h, 16777619); }
  const seed = h >>> 0;
  const rand = (n) => {
    let t = (seed + Math.imul(n | 0, 0x9E3779B1)) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // --- make wrapped functions still look native to toString checks
  const nativeNames = new WeakMap();
  const fnToString = Function.prototype.toString;
  const patchedToString = function toString() {
    if (nativeNames.has(this)) return 'function ' + nativeNames.get(this) + '() { [native code] }';
    return fnToString.call(this);
  };
  nativeNames.set(patchedToString, 'toString');
  Function.prototype.toString = patchedToString;
  const wrap = (proto, name, make) => {
    if (!proto) return;
    const desc = Object.getOwnPropertyDescriptor(proto, name);
    if (!desc || typeof desc.value !== 'function') return;
    const replacement = make(desc.value);
    nativeNames.set(replacement, name);
    Object.defineProperty(proto, name, { ...desc, value: replacement });
  };
  const getter = (proto, name, value) => {
    if (!proto) return;
    const get = { [name]() { return value; } }[name];
    nativeNames.set(get, 'get ' + name);
    try { Object.defineProperty(proto, name, { get, configurable: true, enumerable: true }); } catch (_) {}
  };

  // --- canvas: nudge a few colour channels of non-transparent pixels
  const noisePixels = (data, width) => {
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue; // blank stays blank
      const r = rand((i >> 2) + width * 7919);
      if (r < 0.06) {
        const ch = i + ((r * 1000) | 0) % 3;
        data[ch] = data[ch] >= 255 ? 254 : data[ch] + 1;
      }
    }
  };
  const C2D = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  const origGetImageData = C2D && C2D.getImageData;
  wrap(C2D, 'getImageData', orig => function getImageData(...args) {
    const img = orig.apply(this, args);
    try { noisePixels(img.data, img.width); } catch (_) {}
    return img;
  });
  // toDataURL/toBlob: export a noised copy, the page's own canvas is untouched
  const noisedCopy = (canvas) => {
    const w = canvas.width, hgt = canvas.height;
    if (!w || !hgt || w * hgt > 4000000) return null;
    const copy = document.createElement('canvas');
    copy.width = w; copy.height = hgt;
    const ctx = copy.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0);
    const img = origGetImageData.call(ctx, 0, 0, w, hgt);
    noisePixels(img.data, w);
    ctx.putImageData(img, 0, 0);
    return copy;
  };
  const CanvasProto = window.HTMLCanvasElement && HTMLCanvasElement.prototype;
  wrap(CanvasProto, 'toDataURL', orig => function toDataURL(...args) {
    let copy = null;
    try { copy = noisedCopy(this); } catch (_) {}
    return orig.apply(copy || this, args);
  });
  wrap(CanvasProto, 'toBlob', orig => function toBlob(...args) {
    let copy = null;
    try { copy = noisedCopy(this); } catch (_) {}
    return orig.apply(copy || this, args);
  });

  // --- WebGL: report a common GPU instead of the real one
  const GL_VENDOR = 'Google Inc. (Intel)';
  const GL_RENDERER = 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)';
  const glParam = orig => function getParameter(p) {
    if (p === 37445) return GL_VENDOR;   // UNMASKED_VENDOR_WEBGL
    if (p === 37446) return GL_RENDERER; // UNMASKED_RENDERER_WEBGL
    return orig.call(this, p);
  };
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype, 'getParameter', glParam);
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype, 'getParameter', glParam);

  // --- audio: offline renders (the fingerprinting kind) get inaudible noise
  const noiseBuffer = (buffer) => {
    try {
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const data = buffer.getChannelData(c);
        for (let i = 0; i < data.length; i += 97) data[i] += (rand(i + c * 104729) - 0.5) * 1e-7;
      }
    } catch (_) {}
    return buffer;
  };
  wrap(window.OfflineAudioContext && OfflineAudioContext.prototype, 'startRendering', orig => function startRendering(...args) {
    return orig.apply(this, args).then(noiseBuffer);
  });
  wrap(window.AnalyserNode && AnalyserNode.prototype, 'getFloatFrequencyData', orig => function getFloatFrequencyData(array) {
    orig.call(this, array);
    try { for (let i = 0; i < array.length; i += 13) array[i] += (rand(i) - 0.5) * 0.1; } catch (_) {}
  });

  // --- hardware: the most common values instead of the real ones
  getter(Navigator.prototype, 'hardwareConcurrency', 8);
  if ('deviceMemory' in Navigator.prototype) getter(Navigator.prototype, 'deviceMemory', 8);
}

// === MOUSE NAV ===
document.addEventListener('mouseup', (e) => {
  if (e.button === 3 || e.button === 4) {
    ipcRenderer.sendToHost('mouse-nav', e.button);
  }
});

// === LINK PREVIEW ===
// Shift+click on an ordinary link asks the browser to show it in a floating
// preview instead of a new window. Links that only act on this page
// (#anchors, javascript:, downloads) keep their normal behaviour.
document.addEventListener('click', (e) => {
  if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.button !== 0 || e.defaultPrevented) return;
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a || a.hasAttribute('download')) return;
  let url;
  try { url = new URL(a.href, location.href); } catch (_) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  const here = new URL(location.href);
  if (url.origin === here.origin && url.pathname === here.pathname && url.search === here.search) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  ipcRenderer.sendToHost('link-peek', url.href);
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') ipcRenderer.sendToHost('key-escape');
}, true);

// === CTRL+SCROLL ZOOM ===
document.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  e.stopPropagation();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  ipcRenderer.sendToHost('zoom', delta);
}, { passive: false });

// === TEXT SELECTION ===
// Tells the browser UI where a text selection is, so it can offer actions on
// it. Nothing is sent for form fields: those may hold passwords or card data.
(() => {
  let shown = false;
  const clear = () => { if (shown) { shown = false; ipcRenderer.sendToHost('selection-clear'); } };
  const report = () => {
    const sel = window.getSelection();
    const active = document.activeElement;
    const inField = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
    const text = sel && !sel.isCollapsed ? sel.toString().trim() : '';
    if (inField || text.length < 2 || text.length > 5000 || !sel.rangeCount) { clear(); return; }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (!r.width && !r.height) { clear(); return; }
    shown = true;
    ipcRenderer.sendToHost('selection', { text, x: r.left, y: r.top, w: r.width, h: r.height });
  };
  document.addEventListener('mouseup', e => { if (e.button === 0) setTimeout(report, 10); });
  document.addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') setTimeout(report, 10); });
  document.addEventListener('mousedown', clear, true);
  document.addEventListener('scroll', clear, true);
})();

// === STEALTH: Hide Electron from websites ===
try {
  // navigator.webdriver = false
  Object.defineProperty(navigator, 'webdriver', { get: () => false });

  // navigator.languages
  Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });

  // window.chrome object (sites check this to verify real Chrome)
  if (!window.chrome) {
    window.chrome = {};
  }
  if (!window.chrome.runtime) {
    window.chrome.runtime = {
      connect: function() {},
      sendMessage: function() {},
    };
  }

  // navigator.plugins — fake a few common Chrome plugins
  Object.defineProperty(navigator, 'plugins', {
    get: () => {
      const plugins = [
        { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
        { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '' },
        { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' },
      ];
      plugins.length = 3;
      return plugins;
    },
  });

  // navigator.platform
  Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });

  // Override permissions query for notifications (some sites check this)
  const origQuery = window.Notification?.permission ? Notification.permission : 'default';
  if (window.Notification) {
    Object.defineProperty(Notification, 'permission', { get: () => origQuery });
  }

  // Remove automation-related properties
  delete navigator.__proto__.webdriver;
} catch (_) {}
