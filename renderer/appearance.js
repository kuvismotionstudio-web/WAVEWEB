// ===== WAVEWEB — appearance options =====
// Tab shapes, corner rounding, fonts, the user's own theme, the layout of the
// new tab page and the rest of "Settings → Appearance".
// Loaded before browser.js: the saved look is painted at once from a
// localStorage mirror; the settings rows are built when everything has loaded.
// Every choice is an attribute or a variable on <html> (or on the new tab page)
// that appearance.css reads. Nothing here animates.
'use strict';

const wwLook = (function () {
  const root = document.documentElement;
  const byId = id => document.getElementById(id);
  const KEY = 'ww_look';

  const NT_BLOCKS = ['intro', 'search', 'sites', 'widgets', 'quote', 'recent'];
  const NT_PARTS = ['greet', 'clock', 'sites', 'weather', 'tabs', 'blocked', 'quote', 'recent', 'chips', 'brand'];
  const SCHEDULE_THEMES = ['default', 'ocean', 'sunset', 'forest', 'lavender', 'graphite', 'amoled', 'fjord', 'mocha', 'neon', 'light', 'paper', 'custom'];
  const CHOICES = {
    tabShape: ['pill', 'classic', 'line'],
    tabWidth: ['shrink', 'fixed', 'icons'],
    tabPreview: ['thumb', 'text', 'off'],
    urlBar: ['full', 'center'],
    font: ['system', 'bahnschrift', 'verdana', 'trebuchet', 'georgia', 'mono'],
    uiSize: ['90', '100', '110', '125'],
    glass: ['glass', 'solid'],
    scrollbar: ['thin', 'accent', 'wide', 'hidden'],
    motion: ['full', 'reduced', 'off'],
    incognito: ['strong', 'subtle'],
    ntLayout: ['two', 'one'],
    clock: ['big', 'small', 'analog'],
    tileSize: ['s', 'm', 'l'],
    tilesRow: ['auto', '4', '5', '6', '8', '10'],
    rTheme: ['dark', 'sepia', 'gray', 'black'],
    rWidth: ['narrow', 'normal', 'wide'],
    rLine: ['tight', 'normal', 'loose'],
    rFont: ['Georgia,serif', 'system-ui,sans-serif', "'Courier New',monospace"],
  };
  const FLAGS = ['tabTint', 'urlShort', 'clockSec', 'tileLabels'];
  const DEFAULTS = {
    tabShape: 'pill', tabWidth: 'shrink', tabPreview: 'thumb', tabTint: false,
    urlBar: 'full', urlShort: false,
    round: 100, font: 'system', uiSize: '100', glass: 'glass', scrollbar: 'thin', motion: 'full', incognito: 'strong',
    ntLayout: 'two', ntOrder: NT_BLOCKS.slice(), ntHide: [], clock: 'big', clockSec: true,
    tileSize: 'm', tilesRow: 'auto', tileLabels: true, bgPreset: 'aurora',
    custom: { bg: '#10131c', surface: '#1a2030', text: '#eef1f8' },
    schedule: { on: false, day: 'light', night: 'default', from: '07:00', to: '19:00' },
    rTheme: 'dark', rWidth: 'normal', rLine: 'normal', rSize: 16, rFont: 'Georgia,serif',
  };

  // Backgrounds for the new tab page, drawn by CSS: no image files.
  const PRESETS = [
    ['aurora', 'Zorza', 'radial-gradient(90% 70% at 15% 10%, rgba(40,220,160,.55), transparent 60%), radial-gradient(80% 60% at 85% 20%, rgba(120,90,255,.55), transparent 62%), radial-gradient(90% 70% at 50% 110%, rgba(30,150,255,.45), transparent 60%), #070b16'],
    ['sunset', 'Zachód', 'linear-gradient(180deg, #1b1035 0%, #5a1f5e 38%, #c2415a 68%, #f59a4a 100%)'],
    ['dawn', 'Świt', 'linear-gradient(180deg, #16254a 0%, #45507e 40%, #c98a86 78%, #f3c98d 100%)'],
    ['deep', 'Głębia', 'radial-gradient(120% 90% at 50% 0%, #1466a8 0%, #0b3566 40%, #05142e 78%, #020814 100%)'],
    ['forest', 'Las', 'radial-gradient(100% 80% at 20% 0%, rgba(120,200,120,.35), transparent 60%), linear-gradient(160deg, #0c2a1c 0%, #0a1f17 50%, #06120e 100%)'],
    ['ember', 'Żar', 'radial-gradient(90% 70% at 50% 115%, rgba(255,120,30,.7), transparent 60%), radial-gradient(70% 50% at 80% 100%, rgba(255,40,60,.5), transparent 60%), #120607'],
    ['plum', 'Śliwka', 'radial-gradient(90% 80% at 80% 10%, rgba(210,90,200,.5), transparent 60%), linear-gradient(150deg, #2a1038, #120818)'],
    ['neon', 'Neon', 'radial-gradient(70% 55% at 10% 100%, rgba(255,43,209,.55), transparent 60%), radial-gradient(70% 55% at 95% 0%, rgba(43,217,255,.5), transparent 60%), #07030f'],
    ['accent', 'Akcent', 'radial-gradient(90% 70% at 0% 0%, rgba(var(--accent-rgb), .6), transparent 60%), radial-gradient(80% 70% at 100% 100%, rgba(var(--accent2-rgb), .5), transparent 60%), #0a0a12'],
    ['night', 'Noc', 'radial-gradient(1px 1px at 20px 30px, rgba(255,255,255,.9) 50%, transparent 51%) 0 0 / 180px 180px, radial-gradient(1.5px 1.5px at 110px 80px, rgba(255,255,255,.7) 50%, transparent 51%) 0 0 / 240px 240px, radial-gradient(1px 1px at 60px 140px, rgba(180,200,255,.8) 50%, transparent 51%) 0 0 / 200px 200px, linear-gradient(180deg, #050816, #0c1330 60%, #1a1f4a)'],
    ['grid', 'Siatka', 'linear-gradient(rgba(255,255,255,.05) 1px, transparent 1px) 0 0 / 44px 44px, linear-gradient(90deg, rgba(255,255,255,.05) 1px, transparent 1px) 0 0 / 44px 44px, radial-gradient(80% 60% at 50% 0%, rgba(var(--accent-rgb), .30), transparent 65%), #0a0b12'],
    ['dots', 'Kropki', 'radial-gradient(rgba(255,255,255,.10) 1.2px, transparent 1.4px) 0 0 / 22px 22px, linear-gradient(135deg, #14162a, #0b0c16)'],
    ['waves', 'Fale', 'repeating-radial-gradient(circle at 50% 130%, rgba(255,255,255,.045) 0 2px, transparent 2px 46px), linear-gradient(180deg, #0b1830, #071021)'],
    ['graphite', 'Grafit', 'repeating-linear-gradient(135deg, rgba(255,255,255,.025) 0 2px, transparent 2px 14px), linear-gradient(160deg, #23252b, #101114)'],
    ['mist', 'Mgła', 'radial-gradient(100% 70% at 50% 100%, rgba(200,210,230,.35), transparent 65%), linear-gradient(180deg, #2a3140, #151922)'],
    ['sand', 'Piasek', 'linear-gradient(160deg, #3a2f22 0%, #6b5536 50%, #a8875a 100%)'],
  ].map(([id, name, css]) => ({ id, name, css }));

  const FONTS = {
    system: null,
    bahnschrift: "'Bahnschrift', 'Segoe UI', system-ui, sans-serif",
    verdana: "Verdana, 'Segoe UI', system-ui, sans-serif",
    trebuchet: "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif",
    georgia: "Georgia, 'Times New Roman', serif",
    mono: "'Cascadia Code', 'Cascadia Mono', Consolas, monospace",
  };
  const FONT_FACE = { bahnschrift: 'Bahnschrift', verdana: 'Verdana', trebuchet: 'Trebuchet MS', georgia: 'Georgia', mono: 'Consolas' };

  const R_ICON = { dark: '🌙', sepia: '📜', gray: '◐', black: '🌑' };
  const R_WIDTH = { narrow: 560, normal: 720, wide: 920 };
  const R_LINE = { tight: 1.5, normal: 1.75, loose: 2.05 };

  // ---------- colour maths ----------
  const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hexOf = rgb => '#' + rgb.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, share) => hexOf(rgbOf(a).map((c, i) => c + (rgbOf(b)[i] - c) * share));
  const luminance = hex => {
    const [r, g, b] = rgbOf(hex).map(c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  // The whole palette from three colours
  function customPalette(c) {
    const light = luminance(c.bg) > 0.4;
    const far = light ? '#000000' : '#ffffff';
    const vars = {
      '--bg-0': mix(c.bg, '#000000', light ? 0.04 : 0.28),
      '--bg-1': c.bg,
      '--bg-2': c.surface,
      '--bg-3': mix(c.surface, c.text, 0.07),
      '--bg-4': mix(c.surface, c.text, 0.13),
      '--bg-5': mix(c.surface, c.text, 0.21),
      '--text-0': mix(c.text, far, 0.5),
      '--text-1': c.text,
      '--text-2': mix(c.text, c.bg, 0.34),
      '--text-3': mix(c.text, c.bg, 0.58),
    };
    if (light) {
      vars['--ink-rgb'] = rgbOf(mix(c.text, '#000000', 0.2)).join(', ');
      vars['--surf-alt'] = `rgba(${rgbOf(c.surface).join(', ')}, 0.94)`;
    } else {
      vars['--surf-keep'] = '30%';
      vars['--surf-alt'] = mix(c.bg, c.surface, 0.4);
    }
    return { light, vars };
  }

  // ---------- the saved look ----------
  function clean(o) {
    o = o && typeof o === 'object' ? o : {};
    const look = {};
    for (const k in CHOICES) look[k] = CHOICES[k].includes(String(o[k])) ? String(o[k]) : DEFAULTS[k];
    for (const k of FLAGS) look[k] = typeof o[k] === 'boolean' ? o[k] : DEFAULTS[k];
    const round = Math.round(Number(o.round) / 25) * 25;
    look.round = round >= 0 && round <= 200 ? round : 100;
    const size = Math.round(Number(o.rSize));
    look.rSize = size >= 12 && size <= 28 ? size : 16;
    const order = Array.isArray(o.ntOrder) ? o.ntOrder.filter((b, i, all) => NT_BLOCKS.includes(b) && all.indexOf(b) === i) : [];
    look.ntOrder = order.concat(NT_BLOCKS.filter(b => !order.includes(b)));
    look.ntHide = Array.isArray(o.ntHide) ? NT_PARTS.filter(p => o.ntHide.includes(p)) : [];
    look.bgPreset = PRESETS.some(p => p.id === o.bgPreset) ? o.bgPreset : DEFAULTS.bgPreset;
    const c = o.custom && typeof o.custom === 'object' ? o.custom : {};
    look.custom = { bg: isHex(c.bg) ? c.bg : DEFAULTS.custom.bg, surface: isHex(c.surface) ? c.surface : DEFAULTS.custom.surface, text: isHex(c.text) ? c.text : DEFAULTS.custom.text };
    const s = o.schedule && typeof o.schedule === 'object' ? o.schedule : {};
    const time = (v, fb) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fb);
    look.schedule = {
      on: s.on === true,
      day: SCHEDULE_THEMES.includes(s.day) ? s.day : DEFAULTS.schedule.day,
      night: SCHEDULE_THEMES.includes(s.night) ? s.night : DEFAULTS.schedule.night,
      from: time(s.from, DEFAULTS.schedule.from),
      to: time(s.to, DEFAULTS.schedule.to),
    };
    return look;
  }
  let look;
  try { look = clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { look = clean({}); }

  let saveTimer = 0;
  function save() {
    localStorage.setItem(KEY, JSON.stringify(look));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      // `settings` belongs to browser.js; it is there by the time anything is changed
      try { settings.look = look; window.electronAPI.settingsSet(settings); } catch (_) {}
    }, 350);
  }

  // ---------- themes ----------
  const minutes = hhmm => parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(3), 10);
  function isDay(s) {
    const d = new Date(), now = d.getHours() * 60 + d.getMinutes();
    const from = minutes(s.from), to = minutes(s.to);
    return from <= to ? now >= from && now < to : now >= from || now < to;
  }
  function shownTheme() {
    // the active workspace's own theme comes first (daily.js keeps this mirror)
    const own = localStorage.getItem('ww_ws_theme') || '';
    if (/^[a-z]{3,12}$/.test(own)) return own;
    if (look.schedule.on) return isDay(look.schedule) ? look.schedule.day : look.schedule.night;
    return localStorage.getItem('ww_theme') || 'default';
  }
  let paintedTheme = null;
  let customVars = [];
  function paintTheme() {
    let theme = shownTheme();
    paintedTheme = theme + (theme === 'custom' ? JSON.stringify(look.custom) : '');
    if (theme === 'system') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'default';
    customVars.forEach(name => root.style.removeProperty(name));
    customVars = [];
    delete root.dataset.tone;
    if (theme === 'custom') {
      const palette = customPalette(look.custom);
      customVars = Object.keys(palette.vars);
      customVars.forEach(name => root.style.setProperty(name, palette.vars[name]));
      root.dataset.tone = 'custom';
      theme = palette.light ? 'light' : 'default';
    } else if (theme === 'paper') {
      root.dataset.tone = 'paper';
      theme = 'light';
    }
    if (theme === 'default') delete root.dataset.theme; else root.dataset.theme = theme;
  }
  // the hour may have moved the theme on
  setInterval(() => {
    if (!look.schedule.on) return;
    const theme = shownTheme();
    if (theme + (theme === 'custom' ? JSON.stringify(look.custom) : '') !== paintedTheme) paintTheme();
  }, 30000);

  // ---------- corner rounding ----------
  // The interface writes its corner radii in ~600 rules. To scale them all, each
  // of those declarations is repeated once, in the same order, multiplied by a
  // variable. The sheet exists only while the slider is away from 100%.
  function scaleRadius(value) {
    return value.replace(/(?:calc|var|min|max|clamp)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|-?\d*\.?\d+px/g, tok => {
      if (!tok.includes('(')) {
        const n = parseFloat(tok);
        if (!n) return tok;
        return `calc(${tok} * var(${n >= 99 ? '--ww-pill' : '--ww-round'}))`;   // 99px and up are pills
      }
      return `calc(${tok} * var(--ww-round))`;
    });
  }
  function buildRoundSheet() {
    const corners = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'];
    const out = [];
    const walk = rules => {
      for (const r of rules) {
        if (r instanceof CSSStyleRule) {
          const st = r.style;
          let decl = '';
          const all = st.getPropertyValue('border-radius');
          if (all) decl = `border-radius:${scaleRadius(all)}${st.getPropertyPriority('border-radius') ? ' !important' : ''};`;
          else for (const c of corners) {
            const v = st.getPropertyValue(c);
            if (v) decl += `${c}:${scaleRadius(v)}${st.getPropertyPriority(c) ? ' !important' : ''};`;
          }
          if (decl) out.push(`${r.selectorText}{${decl}}`);
        } else if (r instanceof CSSMediaRule || r instanceof CSSSupportsRule
          || (window.CSSLayerBlockRule && r instanceof CSSLayerBlockRule)
          || (window.CSSContainerRule && r instanceof CSSContainerRule)) {
          const mark = out.length;
          out.push(r.cssText.slice(0, r.cssText.indexOf('{') + 1));
          walk(r.cssRules);
          if (out.length === mark + 1) out.length = mark; else out.push('}');
        }
      }
    };
    for (const sheet of document.styleSheets) {
      if (sheet.ownerNode && sheet.ownerNode.id === 'ww-round-sheet') continue;
      try { walk(sheet.cssRules); } catch (_) {}
    }
    const style = document.createElement('style');
    style.id = 'ww-round-sheet';
    style.textContent = out.join('\n');
    document.head.appendChild(style);
  }
  function paintRound() {
    const sheet = byId('ww-round-sheet');
    if (look.round === 100) {
      if (sheet) sheet.remove();
      root.style.removeProperty('--ww-round');
      root.style.removeProperty('--ww-pill');
      return;
    }
    const factor = look.round / 100;
    root.style.setProperty('--ww-round', String(factor));
    root.style.setProperty('--ww-pill', String(Math.min(1, factor * 4)));
    if (!sheet) buildRoundSheet();
  }

  // ---------- everything that is an attribute or a variable ----------
  const attr = (el, name, value, plain) => { if (!el) return; if (value === plain || value == null) el.removeAttribute(name); else el.setAttribute(name, value); };
  let zoomPainted = '100';
  function paint() {
    attr(root, 'data-tabshape', look.tabShape, 'pill');
    attr(root, 'data-tabwidth', look.tabWidth, 'shrink');
    attr(root, 'data-tabtint', look.tabTint ? 'on' : null);
    attr(root, 'data-urlbar', look.urlBar, 'full');
    attr(root, 'data-glass', look.glass, 'glass');
    attr(root, 'data-scrollbar', look.scrollbar, 'thin');
    attr(root, 'data-motion', look.motion, 'full');
    attr(root, 'data-incog', look.incognito, 'strong');
    if (FONTS[look.font]) root.style.setProperty('--font-ui', FONTS[look.font]); else root.style.removeProperty('--font-ui');
    attr(root, 'data-font', look.font, 'system');
    if (look.uiSize !== zoomPainted) {
      zoomPainted = look.uiSize;
      try { window.electronAPI.uiZoom(Number(look.uiSize) / 100); } catch (_) {}
      [150, 700].forEach(ms => setTimeout(() => document.querySelectorAll('webview').forEach(pageZoomKeep), ms));
    }
    paintRound();
    paintNewtab();
  }

  function paintNewtab() {
    const page = byId('newtab-page');
    if (!page) return;
    attr(page, 'data-ntlayout', look.ntLayout, 'two');
    look.ntOrder.forEach((block, i) => page.style.setProperty('--o-' + block, String(i + 1)));
    const hide = look.ntHide;
    attr(page, 'data-nt-hide', hide.length ? hide.join(' ') : null);
    const noWidgets = ['weather', 'tabs', 'blocked'].every(p => hide.includes(p));
    attr(page, 'data-nt-side', noWidgets && hide.includes('quote') ? 'empty' : null);
    attr(page, 'data-clock', look.clock, 'big');
    attr(page, 'data-clocksec', look.clockSec ? null : 'off');
    attr(page, 'data-tiles', look.tileSize, 'm');
    attr(page, 'data-tilesrow', look.tilesRow === 'auto' ? null : 'fixed');
    if (look.tilesRow === 'auto') page.style.removeProperty('--tiles-row'); else page.style.setProperty('--tiles-row', look.tilesRow);
    attr(page, 'data-tilelabels', look.tileLabels ? null : 'off');
  }

  // ---------- interface size ----------
  // Chromium hands the zoom of the interface down to every page inside it.
  // The option is about the browser, not the pages: each page gets its own
  // zoom back (the one the user set for that tab).
  function pageZoomKeep(wv) {
    try {
      const tab = tabs.find(x => x.webview === wv);
      const want = (tab && tab.zoom) || 1;
      if (Math.abs(wv.getZoomFactor() - want) > 0.005) wv.setZoomFactor(want);
    } catch (_) {}
  }
  ['did-navigate', 'dom-ready'].forEach(type => document.addEventListener(type, e => {
    if (look.uiSize !== '100' && e.target && e.target.tagName === 'WEBVIEW') pageZoomKeep(e.target);
  }, true));

  // ---------- analogue clock ----------
  let analog = null, analogStamp = '';
  function clock(now) {
    if (look.clock !== 'analog') return;
    const page = byId('newtab-page'), host = byId('newtab-clock');
    if (!page || !host || !page.classList.contains('active')) return;
    if (!analog) {
      analog = document.createElement('div');
      analog.id = 'nt-analog';
      const ticks = Array.from({ length: 12 }, (_, i) =>
        `<line class="tick${i % 3 ? '' : ' major'}" x1="50" y1="${i % 3 ? 8 : 6}" x2="50" y2="${i % 3 ? 11 : 13}" transform="rotate(${i * 30} 50 50)"/>`).join('');
      analog.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="face" cx="50" cy="50" r="47"/>${ticks}`
        + '<line class="hand hour" x1="50" y1="52" x2="50" y2="27"/><line class="hand min" x1="50" y1="53" x2="50" y2="15"/>'
        + '<line class="hand sec" x1="50" y1="58" x2="50" y2="12"/><circle class="pin" cx="50" cy="50" r="2.4"/></svg>';
      host.parentNode.insertBefore(analog, host);
    }
    const s = now.getSeconds(), m = now.getMinutes(), h = now.getHours() % 12;
    const stamp = look.clockSec ? `${h}:${m}:${s}` : `${h}:${m}`;
    if (stamp === analogStamp) return;
    analogStamp = stamp;
    const turn = (sel, deg) => { analog.querySelector(sel).style.transform = `rotate(${deg}deg)`; };
    turn('.hour', h * 30 + m * 0.5);
    turn('.min', m * 6 + (look.clockSec ? s * 0.1 : 0));
    if (look.clockSec) turn('.sec', s * 6);
  }

  // ---------- tab colour from the site icon ----------
  const tints = new Map();
  // Twelve hue buckets weighted by how colourful each pixel is (greys do not
  // vote); the winner is lifted so it reads as a glow on any theme.
  function iconColor(d) {
    const buckets = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
    for (let i = 0; i + 3 < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (d[i + 3] < 140) continue;
      const max = Math.max(r, g, b), sat = max - Math.min(r, g, b);
      if (sat < 36 || max < 50) continue;
      let hue = max === r ? ((g - b) / sat) % 6 : max === g ? (b - r) / sat + 2 : (r - g) / sat + 4;
      if (hue < 0) hue += 6;
      const bucket = buckets[Math.min(11, Math.floor(hue * 2))];
      bucket[0] += r * sat; bucket[1] += g * sat; bucket[2] += b * sat; bucket[3] += sat;
    }
    const top = buckets.reduce((a, b) => (b[3] > a[3] ? b : a));
    if (top[3] < 36 * 10) return null;     // hardly any colour in it
    const rgb = [0, 1, 2].map(i => top[i] / top[3]);
    const k = Math.max(1, 190 / (Math.max(...rgb) || 1));
    return rgb.map(c => Math.min(255, Math.round(c * k))).join(', ');
  }
  async function iconTint(url) {
    // a picture from another site cannot be read here: main hands over its bytes
    const src = url.startsWith('data:image/') ? url : await window.electronAPI.faviconData(url);
    if (!src) return null;
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 24, 24);
    return iconColor(ctx.getImageData(0, 0, 24, 24).data);
  }
  function favicon(tab) {
    const el = document.querySelector(`.tab[data-tab-id="${tab.id}"]`);
    if (!el) return;
    const url = tab.favicon;
    if (!look.tabTint || tab.incognito || !url) { el.classList.remove('has-tint'); return; }
    const use = rgb => {
      if (tab.favicon !== url || !look.tabTint) return;
      el.classList.toggle('has-tint', !!rgb);
      if (rgb) el.style.setProperty('--tint', rgb);
    };
    if (tints.has(url)) { use(tints.get(url)); return; }
    iconTint(url).catch(() => null).then(rgb => {
      if (tints.size > 400) tints.clear();
      tints.set(url, rgb);
      use(rgb);
    });
  }
  function tintAll() {
    try { tabs.forEach(favicon); } catch (_) {}
  }

  // ---------- short address ----------
  // The field keeps the whole address; only what is drawn over it changes, so
  // nothing that reads the field is affected.
  let shortEl = null;
  function shortRefresh() {
    const bar = byId('url-bar');
    if (!bar || !shortEl) return;
    let host = '';
    // streamer mode (streamer.js) shows the short address whatever the look says
    if ((look.urlShort || window.wwStreamOn) && document.activeElement !== bar) {
      try {
        const u = new URL(bar.value);
        if (u.protocol === 'http:' || u.protocol === 'https:') host = u.hostname.replace(/^www\./, '');
      } catch (_) {}
    }
    if (shortEl.textContent !== host) shortEl.textContent = host;
    if (host) {
      // drawn exactly where the field draws its own text
      const cs = getComputedStyle(bar);
      shortEl.style.left = bar.offsetLeft + 'px';
      shortEl.style.paddingLeft = cs.paddingLeft;
      shortEl.style.font = cs.font;
      shortEl.style.letterSpacing = cs.letterSpacing;
    }
    bar.parentNode.classList.toggle('url-short', !!host);
  }
  function shortInit() {
    const bar = byId('url-bar');
    if (!bar || shortEl) return;
    shortEl = document.createElement('span');
    shortEl.id = 'url-short-text';
    shortEl.setAttribute('aria-hidden', 'true');
    bar.insertAdjacentElement('afterend', shortEl);
    // the address is written by code in many places: watch the field itself
    const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(bar, 'value', {
      configurable: true,
      get() { return own.get.call(this); },
      set(v) { own.set.call(this, v); shortRefresh(); },
    });
    window.wwShortUrlRefresh = shortRefresh;
    bar.addEventListener('focus', shortRefresh);
    bar.addEventListener('blur', () => setTimeout(shortRefresh, 0));
    shortRefresh();
  }

  // ---------- reader ----------
  function readerApply() {
    const overlay = byId('reader-overlay'), content = byId('reader-content');
    if (!overlay || !content) return;
    overlay.classList.remove('reader-light');
    attr(overlay, 'data-rtheme', look.rTheme, 'dark');
    content.style.fontSize = look.rSize + 'px';
    content.style.setProperty('--reader-font-size', look.rSize + 'px');
    content.style.setProperty('--reader-width', R_WIDTH[look.rWidth] + 'px');
    content.style.setProperty('--reader-line', String(R_LINE[look.rLine]));
    content.style.fontFamily = look.rFont;
    const family = byId('reader-font-family');
    if (family) family.value = look.rFont;
    const button = byId('reader-theme-toggle');
    if (button) {
      button.textContent = R_ICON[look.rTheme];
      button.title = tr('rThemeTip', 'Motyw czytnika: {name}', { name: tr('rTheme_' + look.rTheme, look.rTheme) });
    }
  }
  function reader(what, arg) {
    const next = (key) => { const all = CHOICES[key]; look[key] = all[(all.indexOf(look[key]) + 1) % all.length]; };
    if (what === 'size') look.rSize = Math.max(12, Math.min(28, look.rSize + arg));
    else if (what === 'font') { if (CHOICES.rFont.includes(arg)) look.rFont = arg; }
    else if (what === 'theme') next('rTheme');
    else if (what === 'width') next('rWidth');
    else if (what === 'line') next('rLine');
    save();
    readerApply();
  }

  // ---------- changing an option ----------
  function set(key, value) {
    look[key] = value;
    look = clean(look);
    save();
    paint();
    if (key === 'tabTint') tintAll();
    if (key === 'urlShort') shortRefresh();
    if (key === 'motion' && window.wwPower) window.wwPower.sync();
    if (key === 'bgPreset' && typeof applyNewtabBackground === 'function') applyNewtabBackground();
    if (key === 'schedule' || key === 'custom') paintTheme();
    if (key === 'ntHide' && !look.ntHide.includes('weather') && typeof loadWeatherWidget === 'function') loadWeatherWidget();
    if (key === 'clock' || key === 'clockSec') { analogStamp = ''; clock(new Date()); }
  }

  // The first paint: before browser.js, so nothing flashes in the old look
  paint();

  /* ============================================================
     SETTINGS
     ============================================================ */
  function tr(key, fallback, args) {
    const full = 'look.' + key;
    const v = typeof t === 'function' ? t(full, args) : full;
    if (v !== full) return v;
    return args ? fallback.replace(/\{(\w+)\}/g, (m, name) => (name in args ? args[name] : m)) : fallback;
  }
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function row(title, sub, control, cls) {
    const r = el('div', 'settings-row lk-row' + (cls ? ' ' + cls : ''));
    const label = el('div', 'settings-label');
    label.append(el('span', '', title));
    if (sub) label.append(el('small', '', sub));
    r.append(label);
    if (control) r.append(control);
    return r;
  }
  function select(options, value, onChange) {
    const s = el('select', 'settings-select');
    options.forEach(([v, text]) => { const o = el('option', '', text); o.value = v; s.append(o); });
    s.value = String(value);
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }
  const choice = (key, labels) => select(CHOICES[key].map((v, i) => [v, labels[i]]), look[key], v => set(key, v));
  function toggle(checked, onChange) {
    const label = el('label', 'toggle');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    input.addEventListener('change', () => onChange(input.checked));
    label.append(input, el('span', 'toggle-slider'));
    return label;
  }
  const flag = key => toggle(look[key], v => set(key, v));
  function section(title) {
    const s = el('div', 'settings-section lk-section');
    s.dataset.category = 'appearance';
    s.append(el('div', 'settings-section-title', title));
    const active = document.querySelector('.set-cat.active');
    if (active && active.dataset.cat !== 'appearance' && active.dataset.cat !== 'all') s.classList.add('hidden-by-cat');
    return s;
  }

  function fontInstalled(name) {
    const ctx = document.createElement('canvas').getContext('2d');
    const sample = 'mmmmmmmmmmlliWW@#gy';
    return ['monospace', 'serif'].some(base => {
      ctx.font = `72px ${base}`;
      const plain = ctx.measureText(sample).width;
      ctx.font = `72px "${name}", ${base}`;
      return ctx.measureText(sample).width !== plain;
    });
  }

  function themeName(id) {
    const key = 'settingsLbl.theme' + id[0].toUpperCase() + id.slice(1);
    const v = t(key);
    return v === key ? id : v;
  }

  // ----- themes -----
  function buildThemes() {
    const s = section(tr('secTheme', 'Motywy'));
    s.id = 'lk-themes';

    // your own theme
    const colors = el('div', 'lk-colors');
    const warn = el('small', 'lk-warn', tr('contrastLow', 'Tekst słabo widać na tym tle'));
    const check = () => { warn.hidden = contrast(look.custom.text, look.custom.bg) >= 4 && contrast(look.custom.text, look.custom.surface) >= 4; };
    [['bg', tr('cBg', 'Tło')], ['surface', tr('cSurface', 'Panele')], ['text', tr('cText', 'Tekst')]].forEach(([part, name]) => {
      const label = el('label', 'lk-color');
      const input = el('input');
      input.type = 'color';
      input.value = look.custom[part];
      input.dataset.part = part;
      input.addEventListener('input', () => {
        look.custom[part] = input.value;
        save();
        useCustom();
        paintTheme();
        check();
      });
      label.append(input, el('span', '', name));
      colors.append(label);
    });
    const customRow = row(tr('custom', 'Własny motyw'), tr('customSub', 'Wybierz trzy kolory, reszta dobierze się sama'), colors, 'lk-stack');
    customRow.querySelector('.settings-label').append(warn);
    check();
    s.append(customRow);

    // a theme as a file
    const fileBox = el('div', 'lk-buttons');
    const exportBtn = el('button', 'settings-btn', tr('export', 'Zapisz'));
    const importBtn = el('button', 'settings-btn', tr('import', 'Wczytaj'));
    const file = el('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    exportBtn.addEventListener('click', exportTheme);
    importBtn.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const picked = file.files && file.files[0];
      file.value = '';
      if (!picked) return;
      let data = null;
      try { data = JSON.parse(await picked.text()); } catch (_) {}
      const c = data && data.app === 'WAVEWEB' && data.kind === 'theme' && data.colors;
      if (!c || !isHex(c.bg) || !isHex(c.surface) || !isHex(c.text)) { showToast(tr('importBad', 'To nie jest plik motywu WAVEWEB')); return; }
      look.custom = { bg: c.bg.toLowerCase(), surface: c.surface.toLowerCase(), text: c.text.toLowerCase() };
      save();
      if (typeof data.accent === 'string' && /^[0-9a-f]{6}$/i.test(data.accent)) selectAccent(data.accent);
      useCustom();
      paintTheme();
      colors.querySelectorAll('input').forEach(i => { i.value = look.custom[i.dataset.part]; });
      check();
      showToast(tr('imported', 'Motyw wczytany'));
    });
    fileBox.append(exportBtn, importBtn, file);
    s.append(row(tr('themeFile', 'Motyw w pliku'), tr('themeFileSub', 'Zapisz swój motyw albo wczytaj cudzy'), fileBox));

    // by time of day
    const themes = SCHEDULE_THEMES.map(id => [id, themeName(id)]);
    const sched = (patch) => set('schedule', Object.assign({}, look.schedule, patch));
    const detail = el('div', 'lk-sub');
    const time = (key) => {
      const input = el('input', 'settings-select lk-time');
      input.type = 'time';
      input.value = look.schedule[key];
      input.addEventListener('change', () => { if (input.value) sched({ [key]: input.value }); });
      return input;
    };
    detail.append(
      row(tr('schedDay', 'W dzień'), '', select(themes, look.schedule.day, v => sched({ day: v }))),
      row(tr('schedNight', 'Wieczorem i w nocy'), '', select(themes, look.schedule.night, v => sched({ night: v }))),
      row(tr('schedFrom', 'Dzień od'), '', time('from')),
      row(tr('schedTo', 'Dzień do'), '', time('to')),
    );
    const syncSchedule = () => {
      detail.hidden = !look.schedule.on;
      const pick = byId('setting-theme');
      if (pick) {
        pick.disabled = look.schedule.on;
        pick.title = look.schedule.on ? tr('schedNote', 'Motyw wybiera teraz pora dnia') : '';
      }
    };
    s.append(row(tr('schedule', 'Motyw według pory dnia'), tr('scheduleSub', 'Jeden motyw w dzień, inny wieczorem'),
      toggle(look.schedule.on, v => { sched({ on: v }); syncSchedule(); })), detail);
    syncSchedule();
    return s;
  }
  // Picking a colour switches to the user's theme, the way picking it in the list would
  function useCustom() {
    const pick = byId('setting-theme');
    if (!pick || pick.value === 'custom' || look.schedule.on) return;
    pick.value = 'custom';
    pick.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function exportTheme() {
    const data = { app: 'WAVEWEB', kind: 'theme', v: 1, colors: look.custom, accent: localStorage.getItem('ww_accent_color') || 'ff1a35' };
    const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = 'waveweb-theme.json';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(href); a.remove(); }, 100);
  }

  // ----- tabs and the address bar -----
  function buildTabs() {
    const s = section(tr('secTabs', 'Karty i pasek adresu'));
    s.append(
      row(tr('tabShape', 'Kształt kart'), tr('tabShapeSub', 'Jak wyglądają karty na pasku'),
        choice('tabShape', [tr('shapePill', 'Pastylki'), tr('shapeClassic', 'Klasyczne'), tr('shapeLine', 'Podkreślenie')])),
      row(tr('tabWidth', 'Szerokość kart'), tr('tabWidthSub', 'Co robią karty, gdy jest ich dużo'),
        choice('tabWidth', [tr('widthShrink', 'Zwężają się'), tr('widthFixed', 'Stała, pasek się przewija'), tr('widthIcons', 'Same ikony w tle')])),
      row(tr('tabTint', 'Kolor karty z ikony strony'), tr('tabTintSub', 'Aktywna karta bierze odcień z ikony witryny'), flag('tabTint')),
      row(tr('tabPreview', 'Podgląd karty po najechaniu'), tr('tabPreviewSub', 'Co pokazuje się nad kartą w tle'),
        choice('tabPreview', [tr('previewThumb', 'Miniatura strony'), tr('previewText', 'Tytuł i adres'), tr('previewOff', 'Wyłączony')])),
      row(tr('urlBar', 'Pasek adresu'), tr('urlBarSub', 'Szerokość pola adresu'),
        choice('urlBar', [tr('urlFull', 'Na całą szerokość'), tr('urlCenter', 'Węższy, na środku')])),
      row(tr('urlShort', 'Skrócony adres'), tr('urlShortSub', 'Pokazuje samą domenę, cały adres po kliknięciu'), flag('urlShort')),
    );
    return s;
  }

  // ----- the whole interface -----
  function buildInterface() {
    const s = section(tr('secUi', 'Interfejs'));
    const range = el('input', 'settings-range');
    range.type = 'range';
    range.min = '0'; range.max = '200'; range.step = '25';
    range.value = String(look.round);
    const value = el('span', 'lk-value', look.round + '%');
    range.addEventListener('input', () => { value.textContent = range.value + '%'; set('round', Number(range.value)); });
    const roundBox = el('div', 'lk-range');
    roundBox.append(range, value);

    const fonts = CHOICES.font.filter(f => f === 'system' || fontInstalled(FONT_FACE[f]));
    const fontNames = {
      system: tr('fontSystem', 'Systemowa (Segoe UI)'), bahnschrift: 'Bahnschrift', verdana: 'Verdana', trebuchet: 'Trebuchet',
      georgia: tr('fontGeorgia', 'Georgia (szeryfowa)'), mono: tr('fontMono', 'Stała szerokość'),
    };
    s.append(
      row(tr('round', 'Zaokrąglenie rogów'), tr('roundSub', 'Od ostrych do mocno okrągłych'), roundBox),
      row(tr('font', 'Czcionka interfejsu'), tr('fontSub', 'Krój pisma w przeglądarce; strony zostają bez zmian'),
        select(fonts.map(f => [f, fontNames[f]]), look.font, v => set('font', v))),
      row(tr('uiSize', 'Rozmiar interfejsu'), tr('uiSizeSub', 'Powiększa paski, panele i tekst przeglądarki'),
        select(CHOICES.uiSize.map(v => [v, v + '%']), look.uiSize, v => set('uiSize', v))),
      row(tr('glass', 'Panele'), tr('glassSub', 'Szkło rozmywa to, co pod spodem; matowe są pełne'),
        choice('glass', [tr('glassOn', 'Szkło'), tr('glassOff', 'Matowe')])),
      row(tr('scrollbar', 'Paski przewijania'), tr('scrollbarSub', 'W panelach i listach przeglądarki'),
        choice('scrollbar', [tr('sbThin', 'Cienkie'), tr('sbAccent', 'W kolorze akcentu'), tr('sbWide', 'Szerokie'), tr('sbHidden', 'Ukryte')])),
      row(tr('motion', 'Animacje'), tr('motionSub', 'Ograniczone: bez ruchomego tła, poświaty i światła pod kursorem. Wyłączone: bez żadnych przejść'),
        choice('motion', [tr('motionFull', 'Pełne'), tr('motionReduced', 'Ograniczone'), tr('motionOff', 'Wyłączone')])),
      row(tr('incognito', 'Wygląd kart incognito'), tr('incognitoSub', 'Wyraźny zmienia kolor pasków, gdy jesteś w karcie incognito'),
        choice('incognito', [tr('incogStrong', 'Wyraźny'), tr('incogSubtle', 'Dyskretny')])),
    );
    return s;
  }

  // ----- the new tab page -----
  const BLOCK_NAME = { intro: 'Powitanie i zegar', search: 'Wyszukiwarka', sites: 'Skróty', widgets: 'Kafle: pogoda, karty, blokady', quote: 'Cytat', recent: 'Ostatnio odwiedzone' };
  const PART_NAME = { greet: 'Powitanie', clock: 'Zegar', sites: 'Skróty', weather: 'Pogoda', tabs: 'Otwarte karty', blocked: 'Zablokowane', quote: 'Cytat', recent: 'Ostatnio odwiedzone', chips: 'Liczniki u góry', brand: 'Logo' };
  function buildNewtab() {
    const s = section(tr('secNt', 'Nowa karta'));
    s.id = 'lk-newtab';

    const order = el('div', 'lk-order');
    const drawOrder = () => {
      order.textContent = '';
      look.ntOrder.forEach((block, i) => {
        const item = el('div', 'lk-order-item');
        item.append(el('span', 'lk-order-n', String(i + 1)), el('span', 'lk-order-name', tr('block_' + block, BLOCK_NAME[block])));
        const move = (delta, sign, label) => {
          const b = el('button', 'lk-move', sign);
          b.title = label;
          b.setAttribute('aria-label', label);
          b.disabled = i + delta < 0 || i + delta >= look.ntOrder.length;
          b.addEventListener('click', () => {
            const next = look.ntOrder.slice();
            next.splice(i + delta, 0, next.splice(i, 1)[0]);
            set('ntOrder', next);
            drawOrder();
          });
          return b;
        };
        item.append(move(-1, '↑', tr('moveUp', 'Wyżej')), move(1, '↓', tr('moveDown', 'Niżej')));
        order.append(item);
      });
    };
    drawOrder();

    const parts = el('div', 'lk-chips');
    NT_PARTS.forEach(part => {
      const chip = el('button', 'lk-chip', tr('part_' + part, PART_NAME[part]));
      const sync = () => { const on = !look.ntHide.includes(part); chip.classList.toggle('on', on); chip.setAttribute('aria-pressed', String(on)); };
      chip.addEventListener('click', () => {
        set('ntHide', look.ntHide.includes(part) ? look.ntHide.filter(p => p !== part) : look.ntHide.concat(part));
        sync();
      });
      sync();
      parts.append(chip);
    });

    s.append(
      row(tr('ntLayout', 'Układ'), tr('ntLayoutSub', 'Rozmieszczenie strony nowej karty'), choice('ntLayout', [tr('ntTwo', 'Dwie kolumny'), tr('ntOne', 'Jedna kolumna')])),
      row(tr('ntOrder', 'Kolejność'), tr('ntOrderSub', 'Przesuwaj strzałkami; w dwóch kolumnach każda kolumna ma swoją kolejność'), order, 'lk-stack'),
      row(tr('ntShow', 'Widoczne elementy'), tr('ntShowSub', 'Kliknij, żeby ukryć albo pokazać'), parts, 'lk-stack'),
      row(tr('clock', 'Styl zegara'), '', choice('clock', [tr('clockBig', 'Cyfrowy duży'), tr('clockSmall', 'Cyfrowy mały'), tr('clockAnalog', 'Analogowy')])),
      row(tr('clockSec', 'Sekundy'), tr('clockSecSub', 'Pokazuj sekundy na zegarze'), flag('clockSec')),
      row(tr('tileSize', 'Rozmiar skrótów'), '', choice('tileSize', [tr('sizeS', 'Małe'), tr('sizeM', 'Średnie'), tr('sizeL', 'Duże')])),
      row(tr('tilesRow', 'Skróty w rzędzie'), '', select(CHOICES.tilesRow.map(v => [v, v === 'auto' ? tr('auto', 'Automatycznie') : v]), look.tilesRow, v => set('tilesRow', v))),
      row(tr('tileLabels', 'Podpisy skrótów'), tr('tileLabelsSub', 'Nazwy stron pod ikonami'), flag('tileLabels')),
    );
    return s;
  }

  // ----- the gallery of backgrounds (inside the existing "background" rows) -----
  function buildGallery() {
    const box = byId('bg-gallery');
    if (!box) return;
    box.textContent = '';
    PRESETS.forEach(p => {
      const b = el('button', 'bg-swatch');
      b.style.background = p.css;
      b.title = tr('bg_' + p.id, p.name);
      b.append(el('span', '', tr('bg_' + p.id, p.name)));
      b.classList.toggle('active', p.id === look.bgPreset);
      b.addEventListener('click', () => {
        set('bgPreset', p.id);
        box.querySelectorAll('.bg-swatch').forEach(x => x.classList.toggle('active', x === b));
      });
      box.append(b);
    });
  }

  function buildSettings() {
    const host = byId('settings-content');
    const anchor = host && host.querySelector('.settings-section[data-category="appearance"]:not(.lk-section)');
    if (!anchor) return;
    host.querySelectorAll('.lk-section').forEach(n => n.remove());
    let after = anchor;
    [buildThemes(), buildTabs(), buildInterface(), buildNewtab()].forEach(s => { after.insertAdjacentElement('afterend', s); after = s; });
    buildGallery();
    const chip = byId('incog-chip');
    if (chip) chip.lastChild.textContent = tr('incogChip', 'Incognito');
    readerApply();
  }

  function start() {
    // the bars say so while an incognito tab is shown
    const bar = byId('url-bar-wrapper');
    if (bar && !byId('incog-chip')) {
      const chip = el('span');
      chip.id = 'incog-chip';
      chip.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11h18M6.500 11l1.500-5.500h8l1.500 5.500"/><circle cx="7.500" cy="16" r="2.800"/><circle cx="16.500" cy="16" r="2.800"/><path d="M10.300 16h3.400"/></svg><b></b>';
      bar.parentNode.insertBefore(chip, bar);
    }
    shortInit();
    buildSettings();
    window.addEventListener('i18n-applied', buildSettings);
    // The settings file is what a backup carries: it wins over the local mirror
    window.electronAPI.settingsGet().then(saved => {
      if (!saved || !saved.look) return;
      const fromFile = clean(saved.look);
      if (JSON.stringify(fromFile) === JSON.stringify(look)) return;
      look = fromFile;
      localStorage.setItem(KEY, JSON.stringify(look));
      paint();
      paintTheme();
      tintAll();
      shortRefresh();
      if (window.wwPower) window.wwPower.sync();
      if (typeof applyNewtabBackground === 'function') applyNewtabBackground();
      buildSettings();
    }).catch(() => {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  return {
    get: key => look[key],
    set,
    paintTheme,
    clock,
    favicon,
    reader,
    readerApply,
    hidden: part => look.ntHide.includes(part),
    calm: () => look.motion !== 'full',
    preset: () => PRESETS.find(p => p.id === look.bgPreset) || PRESETS[0],
  };
})();
