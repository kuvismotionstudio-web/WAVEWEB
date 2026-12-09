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

// === FORM FILLING ===
// Tells the browser UI when an empty field for a name, an address, an e-mail
// or a phone number gets the focus, so it can offer the data saved in
// Settings. The data arrives here only after the user clicks that offer, and
// goes only into empty, visible fields of the same form. Until a form is
// sent, nothing goes to the UI but the field's position and which kinds of
// field the form has; a form being sent is reported with what was typed into
// its name and address fields, so the UI can ask whether to keep it.
(() => {
  const BY_AUTOCOMPLETE = {
    'given-name': 'firstName', 'family-name': 'lastName', name: 'fullName', email: 'email',
    tel: 'phone', 'tel-national': 'phone', organization: 'company',
    'street-address': 'address', 'address-line1': 'address', 'address-level2': 'city',
    'postal-code': 'zip', country: 'country', 'country-name': 'country',
  };
  // Never touched: payment, identity numbers, logins, codes, search
  // (names are read with "_", "-" and "." turned into spaces)
  const SKIP = /card|credit|\bcc\b|cvv|cvc|karta|karty|iban|konto|account.?n|pesel|\bnip\b|regon|passw|has[lł]o|login|user.?name|u[zż]ytkownik|nick|search|szukaj|captcha|\botp\b|token|coupon|promo|rabat|voucher|message|wiadomo|comment|komentarz|uwagi|subject|temat|paczkomat|punkt\w* (odbioru|nadania)|pickup.?point|locker|\bprefix\b|prefiks|kierunkow|(area|dial|calling).?code/;
  // the second line of an address stays empty
  const SECOND_LINE = /(line|address|adres|street|ulica) ?[23]\b|additional|dodatk|ci[aą]g dalszy/;
  // First match wins, so the narrower kinds come first
  const RULES = [
    ['email', /e.?mail/],
    ['phone', /phone|mobile|telefon|kom[oó]rk|\btel\b|tel.?(no|num|nr)/],
    ['company', /company|organi[sz]ation|firma|firmy/],
    ['fullName', /full.?name|your.?name|imi[eę] i nazw/],
    ['firstName', /first.?name|given.?name|\bfname\b|imi[eę]/],
    ['lastName', /last.?name|family.?name|surname|\blname\b|nazwisk/],
    ['fullName', /\bname\b|odbiorc/],
    ['flat', /flat|apartment|\bapt\b|(nr|numer).?(lokalu|mieszkania)|lokal\b|mieszkani/],
    ['house', /house.?(no|num|nr)|building.?(no|num)|street.?(no|num)|(nr|numer).?(domu|budynku)/],
    ['zip', /\bzip\b|zip.?code|postal|post.?code|kod.?poczt/],
    ['city', /city|town|locality|miasto|miejscowo/],
    ['country', /country|\bkraj\b|pa[nń]stwo/],
    ['street', /street|ulica|\bul\b/],
    ['address', /address|adres/],
  ];
  const TEXT_TYPES = new Set(['text', 'email', 'tel', '']);

  function describe(el) {
    let label = '';
    try { label = Array.from(el.labels || []).map(l => l.textContent).join(' '); } catch (_) {}
    return [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), label].filter(Boolean).join(' ').toLowerCase().replace(/[_\-.[\]]+/g, ' ').slice(0, 300);
  }
  function kindOf(el) {
    if (!el || el.disabled || el.readOnly) return '';
    const tag = el.tagName;
    if (tag === 'INPUT') { if (!TEXT_TYPES.has(el.type)) return ''; } else if (tag !== 'SELECT' && tag !== 'TEXTAREA') return '';
    const text = describe(el);
    const tokens = String(el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/);
    if (tokens.some(token => /^cc-|password|one-time-code|username|address-line[23]/.test(token)) || SKIP.test(text) || SECOND_LINE.test(text)) return '';
    let kind = '';
    for (const token of tokens) if (BY_AUTOCOMPLETE[token]) { kind = BY_AUTOCOMPLETE[token]; break; }
    if (!kind) {
      if (el.type === 'email') kind = 'email';
      else for (const [name, pattern] of RULES) if (pattern.test(text)) { kind = name; break; }
    }
    if (!kind && el.type === 'tel') kind = 'phone';
    if (tag === 'SELECT' && kind !== 'country') return '';
    // a box for "PL", not for the country's name
    if (kind === 'country' && tag !== 'SELECT' && /country.?code|kod.?kraju/.test(text)) return '';
    if (tag === 'TEXTAREA' && kind !== 'address' && kind !== 'street') return '';
    return kind;
  }
  // A field the user can see: not hidden, not transparent, not a speck, not off the page
  function visible(el) {
    try { if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; } catch (_) {}
    const r = el.getBoundingClientRect();
    return r.width > 8 && r.height > 8 && r.right + window.scrollX > 0 && r.bottom + window.scrollY > 0;
  }
  const scopeOf = el => el.form || el.closest('form') || document;
  function fieldsIn(scope) {
    const found = [];
    scope.querySelectorAll('input, select, textarea').forEach(el => {
      const kind = kindOf(el);
      if (kind && visible(el)) found.push({ el, kind });
    });
    return found;
  }

  let last = null;      // the field the offer was made for
  let shown = false;
  let armed = false;    // a set has been picked with the arrow keys
  const clear = () => { armed = false; if (shown) { shown = false; ipcRenderer.sendToHost('form-field-clear'); } };

  // The offer from the keyboard: arrows pick a set, Enter takes it. Enter is
  // left alone until an arrow was used, so sending a form works as always.
  document.addEventListener('keydown', e => {
    if (!shown || e.target !== last || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopImmediatePropagation();
      armed = true;
      ipcRenderer.sendToHost('form-key', e.key === 'ArrowDown' ? 'down' : 'up');
    } else if (e.key === 'Enter' && armed) {
      e.preventDefault();
      e.stopImmediatePropagation();
      ipcRenderer.sendToHost('form-key', 'enter');
    } else if (e.key === 'Escape') clear();
  }, true);

  document.addEventListener('focusin', e => {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.value) { clear(); return; }
    const kind = kindOf(el);
    if (!kind || !visible(el)) { clear(); return; }
    const scope = scopeOf(el);
    const kinds = [...new Set(fieldsIn(scope).map(field => field.kind))];
    // one lonely field is not a form to fill; next to a password it is a login
    const hasPassword = !!scope.querySelector('input[type="password"]');
    if (kinds.length < 2 || (hasPassword && kinds.length < 3)) { clear(); return; }
    last = el;
    shown = true;
    const r = el.getBoundingClientRect();
    ipcRenderer.sendToHost('form-field', { x: r.left, y: r.top, w: r.width, h: r.height, kinds });
  }, true);
  document.addEventListener('focusout', () => setTimeout(() => { if (document.activeElement !== last) clear(); }, 0), true);
  document.addEventListener('input', e => { if (e.target === last) clear(); }, true);
  document.addEventListener('scroll', clear, true);
  window.addEventListener('pagehide', clear);

  function put(el, value) {
    if (!value) return false;
    if (el.tagName === 'SELECT') {
      if (el.selectedIndex > 0) return false;
      const want = value.toLowerCase();
      const names = /^(polska|poland|pl)$/.test(want) ? ['polska', 'poland', 'pl'] : [want];
      const option = Array.from(el.options).find(o => names.includes(o.text.trim().toLowerCase()) || names.includes(String(o.value).trim().toLowerCase()));
      if (!option) return false;
      el.value = option.value;
    } else {
      if (el.value) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      // through the element's own setter, so pages built with frameworks notice
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // A form being sent: what was typed into its name and address fields goes
  // to the UI, which may ask whether to keep it for next time.
  document.addEventListener('submit', e => {
    try {
      const form = e.target;
      if (!form || form.tagName !== 'FORM') return;
      const got = {};
      fieldsIn(form).forEach(({ el, kind }) => {
        let value = el.tagName === 'SELECT' ? (el.selectedIndex > 0 ? el.options[el.selectedIndex].text : '') : el.value;
        value = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 160);
        if (value && !got[kind]) got[kind] = value;
      });
      const data = {};
      ['firstName', 'lastName', 'email', 'phone', 'company', 'zip', 'city', 'country'].forEach(key => { if (got[key]) data[key] = got[key]; });
      if (got.fullName && !data.firstName && !data.lastName) {
        const words = got.fullName.split(' ');
        data.lastName = words.length > 1 ? words.pop() : '';
        data.firstName = words.join(' ');
      }
      const line = got.street || got.address || '';
      if (got.house) {
        data.street = line;
        data.house = got.house + (got.flat ? '/' + got.flat : '');
      } else {
        // "Długa 5/12", "Długa 5 m. 12": the number comes off the end
        const parts = line.match(/^(.*?\D)\s+(\d+\s?[a-zA-Z]?)(?:\s*(?:\/|m\.?|lok\.?)\s*(\d+\w?))?$/);
        if (parts) { data.street = parts[1].trim(); data.house = parts[2].replace(/\s/g, '') + (parts[3] ? '/' + parts[3] : ''); }
        else if (line) data.street = line;
      }
      Object.keys(data).forEach(key => { if (!data[key]) delete data[key]; });
      if (Object.keys(data).length >= 4) ipcRenderer.sendToHost('form-seen', data);
    } catch (_) {}
  }, true);

  ipcRenderer.on('form-fill', (_e, data) => {
    if (!last || !last.isConnected || !data || typeof data !== 'object') return;
    const get = key => String(data[key] == null ? '' : data[key]).trim();
    const fields = fieldsIn(scopeOf(last));
    const has = kind => fields.some(field => field.kind === kind);
    const [houseNo, flatNo] = get('house').split('/').map(part => part.trim());
    const line = [get('street'), get('house')].filter(Boolean).join(' ');
    const values = {
      firstName: get('firstName'), lastName: get('lastName'),
      fullName: [get('firstName'), get('lastName')].filter(Boolean).join(' '),
      email: get('email'), phone: get('phone'), company: get('company'),
      // one field for the whole line, or the street and its number apart
      street: has('house') ? get('street') : line,
      address: has('house') ? get('street') : line,
      house: has('flat') ? houseNo : get('house'),
      flat: flatNo || '',
      zip: get('zip'), city: get('city'), country: get('country'),
    };
    let filled = 0;
    fields.forEach(({ el, kind }) => { if (put(el, values[kind])) filled++; });
    clear();
    ipcRenderer.sendToHost('form-filled', filled);
  });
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
