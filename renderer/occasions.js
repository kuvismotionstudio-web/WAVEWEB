// ===== WAVEWEB — occasions: holidays and special days =====
// On a day from the calendar below the new tab page greets with a wish, takes
// the colours and the icon of the day and, with animations set to Full, gets
// something in the air: snow, hearts, confetti, bats. A small mark of the day
// sits next to the logo in the title bar.
// Everything is decided from the computer's own date; nothing is fetched.
// Loaded before browser.js, whose clock asks greet() for the words every second.
// The look is in occasions.css.
'use strict';

const wwOccasions = (function () {
  const root = document.documentElement;
  const byId = id => document.getElementById(id);
  const KEY = 'ww_occasions';
  const SEEN = 'ww_occ_seen';

  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    tree: '<path d="M12 3l4 5h-2l3.500 4.500h-2L19 17H5l3.500-4.500h-2L10 8H8z"/><path d="M12 17v4"/>',
    gift: '<rect x="4" y="9" width="16" height="4" rx="1"/><path d="M6 13v7h12v-7M12 9v11"/><path d="M12 9c-1.200-3-5-3.800-5-1.600 0 1.600 2.800 1.600 5 1.600zM12 9c1.200-3 5-3.800 5-1.600 0 1.600-2.800 1.600-5 1.600z"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.600 5.600l2.800 2.800M15.600 15.600l2.800 2.800M18.400 5.600l-2.800 2.800M8.400 15.600l-2.800 2.800"/>',
    heart: '<path d="M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z"/>',
    donut: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.800"/><path d="M7 9.500l1 1M15.500 7l.800 1.200M17 13.500l-1.200.600M8 15.500l1.200-.500M12.500 17.200l.300 1.200"/>',
    flower: '<path d="M12 13c-3 0-4.500-2.600-4.500-6L10 8.500 12 5l2 3.500L16.500 7c0 3.400-1.500 6-4.500 6z"/><path d="M12 13v8M12 18.500c-2 0-3.600-1.100-4-3M12 17c2 0 3.600-1.100 4-3"/>',
    egg: '<path d="M12 3.500c3.300 0 6 5 6 9.500a6 6 0 0 1-12 0c0-4.500 2.700-9.500 6-9.500z"/><path d="M6.300 11.500l2 1.600 1.800-1.600 1.900 1.600 1.900-1.600 1.800 1.600 2-1.600"/>',
    balloon: '<ellipse cx="12" cy="9.500" rx="5.500" ry="6.500"/><path d="M12 16l-1.200 1.800h2.400zM12 17.800c0 1.600-1.600 1.800-1 3.700"/>',
    pumpkin: '<path d="M12 7.500c-5 0-8 2.400-8 6.200S7 20 12 20s8-2.500 8-6.300-3-6.200-8-6.200z"/><path d="M12 7.500c-.800-1.500-.300-3 1.500-4"/><path d="M8.500 11.500l1.300 1.800H7.200zM15.500 11.500l1.300 1.800h-2.600zM8 15.500c1.300 1.200 2.600 1.700 4 1.700s2.700-.500 4-1.700"/>',
    candle: '<rect x="8.500" y="10.500" width="7" height="10" rx="1.500"/><path d="M12 3.500c1.500 1.800 2.200 2.900 2.200 3.900a2.200 2.200 0 0 1-4.400 0c0-1 .700-2.100 2.200-3.900z"/>',
    flag: '<path d="M5.500 3.500v17M5.500 4.500h13l-2.800 4 2.800 4h-13"/>',
  };

  // ---------- the calendar ----------
  // md: [month, first day, last day]; easter: [first, last] in days from Easter Sunday.
  // only: shown just in that language of the interface (days kept in Poland).
  // name and wish are the Polish wording, used when the locale file has no entry.
  // The first match wins, so days kept everywhere come before local ones.
  const LIST = [
    { id: 'newyear', md: [1, 1], air: 'fireworks', icon: 'spark', g: ['#ffd76a', '#ff7ad9'], name: 'Nowy Rok', wish: 'Szczęśliwego Nowego Roku' },
    { id: 'valentines', md: [2, 14], air: 'hearts', icon: 'heart', g: ['#ff8fb1', '#ff3d6e'], name: 'Walentynki', wish: 'Miłych walentynek' },
    { id: 'womensday', md: [3, 8], air: 'petals', icon: 'flower', g: ['#ff9ec4', '#c77dff'], name: 'Dzień Kobiet', wish: 'Dziś Dzień Kobiet' },
    { id: 'easter', easter: [-1, 1], air: 'petals', icon: 'egg', g: ['#ffe066', '#7ed957'], name: 'Wielkanoc', wish: 'Wesołych Świąt Wielkanocnych' },
    { id: 'halloween', md: [10, 31], air: 'bats', garnish: 'web', icon: 'pumpkin', g: ['#ff9d4d', '#b56cff'], name: 'Halloween', wish: 'Wesołego Halloween' },
    { id: 'christmas', md: [12, 22, 26], air: 'snow', garnish: 'lights', icon: 'tree', g: ['#7ee2a0', '#ffd15c'], name: 'Boże Narodzenie', wish: 'Wesołych Świąt' },
    { id: 'nye', md: [12, 31], air: 'confetti', icon: 'spark', g: ['#ffd76a', '#6ad1ff'], name: 'Sylwester', wish: 'Udanego Sylwestra', countdown: true },
    { id: 'fatthursday', easter: [-52, -52], only: 'pl', air: 'sprinkles', icon: 'donut', g: ['#ffb86b', '#ff7eb6'], name: 'Tłusty Czwartek', wish: 'Smacznego Tłustego Czwartku' },
    { id: 'mothersday', md: [5, 26], only: 'pl', air: 'hearts', icon: 'flower', g: ['#ff9ec4', '#ff6b8a'], name: 'Dzień Matki', wish: 'Dziś Dzień Matki', sub: 'Pamiętaj o życzeniach' },
    { id: 'childrensday', md: [6, 1], only: 'pl', air: 'confetti', icon: 'balloon', g: ['#6ad1ff', '#ffd15c'], name: 'Dzień Dziecka', wish: 'Wesołego Dnia Dziecka' },
    { id: 'allsaints', md: [11, 1], only: 'pl', air: 'embers', icon: 'candle', g: ['#ffcf8a', '#ff9d4d'], name: 'Wszystkich Świętych', wish: 'Wszystkich Świętych', sub: 'Spokojnego dnia' },
    { id: 'independence', md: [11, 11], only: 'pl', air: 'flag', icon: 'flag', g: ['#ffffff', '#ff4d5e'], name: 'Święto Niepodległości', wish: 'Święto Niepodległości', sub: '11 listopada' },
    { id: 'mikolajki', md: [12, 6], only: 'pl', air: 'snow', garnish: 'lights', icon: 'gift', g: ['#ff7a7a', '#ffd15c'], name: 'Mikołajki', wish: 'Wesołych mikołajek' },
  ];

  // What is in the air. n: how many, d: seconds for one crossing, sz: size in px,
  // sw: how far a piece drifts sideways, c: colours.
  const AIR = {
    snow: { n: 36, d: [10, 19], sz: [4, 9], sw: [10, 36] },
    hearts: { n: 16, d: [11, 19], sz: [11, 20], sw: [10, 30], c: ['#ff5c8a', '#ff8fb1', '#ff3d6e', '#ffb3c8'] },
    confetti: { n: 38, d: [7, 13], sz: [9, 14], sw: [12, 44], c: ['#ffd15c', '#ff5c8a', '#6ad1ff', '#7ee2a0', '#c77dff'] },
    sprinkles: { n: 32, d: [8, 14], sz: [8, 12], sw: [10, 30], c: ['#ffb3c8', '#ffe29a', '#b9e6ff', '#c9f2c7', '#fff'], shape: 'confetti' },
    petals: { n: 22, d: [10, 17], sz: [10, 17], sw: [20, 60], c: ['#ffc2d8', '#ffe1ec', '#fff3b8', '#fff'] },
    flag: { n: 18, d: [11, 18], sz: [10, 16], sw: [20, 50], c: ['#ffffff', '#e8203c'], shape: 'petals' },
    embers: { n: 14, d: [10, 17], sz: [3, 6], sw: [6, 20], c: ['#ffb45e', '#ff8a3c', '#ffd08a'] },
    bats: { n: 8, d: [15, 26], sz: [26, 42], sw: [0, 0], c: ['#c7a6ff', '#ff9d4d'] },
    fireworks: { n: 7, d: [4, 6.500], c: ['#ffd15c', '#ff5c8a', '#6ad1ff', '#7ee2a0', '#c77dff', '#ffffff'] },
  };
  const RISING = { hearts: 1, embers: 1 };

  // An occasion of the user's own (a birthday, an anniversary, a premiere) picks
  // one of these effects; the icon and the colours come with it.
  const OWN_LOOK = {
    confetti: ['balloon', ['#6ad1ff', '#ffd15c'], 'Konfetti'],
    fireworks: ['spark', ['#ffd76a', '#ff7ad9'], 'Fajerwerki'],
    hearts: ['heart', ['#ff8fb1', '#ff3d6e'], 'Serca'],
    petals: ['flower', ['#ff9ec4', '#c77dff'], 'Płatki'],
    snow: ['gift', ['#9ad8ff', '#e9f6ff'], 'Śnieg'],
    embers: ['candle', ['#ffcf8a', '#ff9d4d'], 'Światełka'],
  };
  const OWN_MAX = 24;
  const OWN_SOON = [0, 3, 7, 30];   // days of counting down before the day

  // ---------- dates ----------
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
  }
  function span(o, y) {
    // an own occasion with a year happens once, in that year
    if (o.year) y = o.year;
    if (o.md) return [new Date(y, o.md[0] - 1, o.md[1]), new Date(y, o.md[0] - 1, o.md[2] || o.md[1])];
    const e = easter(y);
    const at = n => new Date(e.getFullYear(), e.getMonth(), e.getDate() + n);
    return [at(o.easter[0]), at(o.easter[1])];
  }
  const lang = () => (typeof LANG === 'string' ? LANG : 'pl');
  const mine = () => LIST.filter(o => !o.only || o.only === lang());
  // The user's own days come first: a birthday on Christmas Eve is a birthday
  const all = () => own.concat(mine());
  const dayOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // Every occasion of the day, own ones first: the first leads (greeting, badge,
  // effect), the rest are named in the line under the greeting
  function findAll(now) {
    const day = dayOf(now).getTime();
    return all().filter(o => { const [a, b] = span(o, now.getFullYear()); return day >= a.getTime() && day <= b.getTime(); });
  }
  const find = now => findAll(now)[0] || null;
  // "A, B and C" in the language of the interface
  function names(list) {
    const words = list.slice(0, 3).map(nameOf);
    try { return new Intl.ListFormat(typeof LANG === 'string' ? LANG : 'pl', { style: 'long', type: 'conjunction' }).format(words); } catch (_) { return words.join(', '); }
  }
  // The next one that has not started yet
  function next(now) {
    const day = dayOf(now).getTime();
    let best = null;
    for (const o of all()) {
      for (const y of [now.getFullYear(), now.getFullYear() + 1]) {
        const start = span(o, y)[0];
        if (start.getTime() > day && (!best || start < best.start)) best = { o, start };
      }
    }
    return best;
  }

  // ---------- words ----------
  function tr(key, fallback, args) {
    const full = 'occ.' + key;
    const v = typeof t === 'function' ? t(full, args) : full;
    if (v !== full) return v;
    return args ? fallback.replace(/\{(\w+)\}/g, (m, name) => (name in args ? args[name] : m)) : fallback;
  }
  const nameOf = o => (o.own ? o.name : tr('n_' + o.id, o.name));
  const wishOf = o => (o.own ? o.name : tr('w_' + o.id, o.wish));

  // ---------- what is saved ----------
  // own: the user's own days as saved, { id, name, m, d, y (0: every year), air, soon }
  const state = { on: true, fx: true, own: [] };
  let own = [];   // the same days in the shape of the calendar above
  // Whatever was read from a file is checked piece by piece before it is used
  function cleanOwn(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const ids = new Set();
    for (const raw of list) {
      if (!raw || typeof raw !== 'object' || out.length >= OWN_MAX) continue;
      const name = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim().slice(0, 60).trim() : '';
      const m = Math.floor(Number(raw.m)), d = Math.floor(Number(raw.d)), y = Math.floor(Number(raw.y)) || 0;
      // 29 February stays: in a year without one it is kept on 1 March
      if (!name || !(m >= 1 && m <= 12) || !(d >= 1 && d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])) continue;
      let id = typeof raw.id === 'string' && /^own-[a-z0-9]{1,16}$/.test(raw.id) ? raw.id : '';
      while (!id || ids.has(id)) id = 'own-' + Math.random().toString(36).slice(2, 10);
      ids.add(id);
      out.push({
        id, name, m, d, y: y >= 1900 && y <= 2200 ? y : 0,
        air: OWN_LOOK[raw.air] ? raw.air : raw.air === '' ? '' : 'confetti',
        soon: OWN_SOON.includes(Number(raw.soon)) ? Number(raw.soon) : 0,
      });
    }
    return out;
  }
  function shapeOwn() {
    own = state.own.map(e => {
      const look = OWN_LOOK[e.air] || OWN_LOOK.confetti;
      return { id: e.id, own: true, md: [e.m, e.d], year: e.y, air: e.air, icon: look[0], g: look[1], name: e.name, wish: e.name, soon: e.soon };
    });
  }
  function take(o) {
    if (!o || typeof o !== 'object') return;
    if (typeof o.on === 'boolean') state.on = o.on;
    if (typeof o.fx === 'boolean') state.fx = o.fx;
    if (Array.isArray(o.own)) { state.own = cleanOwn(o.own); shapeOwn(); }
  }
  try { take(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (_) {}
  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
    // `settings` belongs to browser.js; the settings file is what a backup carries
    try { settings.occasions = { on: state.on, fx: state.fx, own: state.own }; window.electronAPI.settingsSet(settings); } catch (_) {}
  }

  // ---------- the day ----------
  let today = null;       // the occasion the calendar gives for the current date
  let dayKey = '';
  let todayRest = [];     // the day's other occasions, named under the greeting
  let shown = null;       // an occasion picked in settings to look at; not saved
  let welcome = '';       // "id:year" still waiting for its one greeting burst
  let sky, fx, badge, garnish;
  const current = () => shown || (state.on ? today : null);
  const wow = () => root.classList.contains('ww-wow');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // ---------- the air ----------
  // Everything that flies is drawn on one canvas per layer, in one loop.
  // (First built as an animated element per piece: 76 of them doubled the
  // browser's own work on an idle new tab page and fireworks dropped it to 46
  // frames a second, measured. A canvas costs a fraction of that.)
  // The loop runs only while there is somebody to show it to: the new tab page
  // is on screen and not resting (motion.js), or a flurry is still falling.
  const SHAPE = {
    flake: 'M12 2v20M3.300 7l17.400 10M3.300 17L20.700 7M12 6L9.500 3.500M12 6l2.500-2.500M12 18l-2.500 2.500M12 18l2.500 2.500M6.800 9l-3.400.900M6.800 9l-.900-3.400M17.200 15l3.400-.900M17.200 15l.900 3.400M6.800 15l-3.400-.900M6.800 15l-.900 3.400M17.200 9l3.400.900M17.200 9l.900-3.400',
    heart: 'M12 21s-8.500-5.200-8.500-11.300A4.800 4.800 0 0 1 12 6.600a4.800 4.800 0 0 1 8.500 3.100C20.500 15.800 12 21 12 21z',
    leaf: 'M3 21C3 10 10 3 21 3c0 11-7 18-18 18z',
    bat: 'M24 8c1-1 1.500-2.500 1.500-4l1.500 2.500c1 0 1.500.500 2 1.500 3-4 8-6 17-6-3 3-4 6-4 10-3-2-6-2-8 0-1-2-4-2-5 1-1 3-3 6-5 9-2-3-4-6-5-9-1-3-4-3-5-1-2-2-5-2-8 0C6 8 5 5 2 2c9 0 14 2 17 6 .500-1 1-1.500 2-1.500L22.500 4c0 1.500.500 3 1.500 4z',
  };
  const paths = {};
  const shape = name => paths[name] || (paths[name] = new Path2D(SHAPE[name]));
  // A soft round flake, drawn once and stamped from then on
  const dots = {};
  function dot(light) {
    const key = light ? 'l' : 'd';
    if (dots[key]) return dots[key];
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const rgb = light ? '111, 155, 204' : '255, 255, 255';
    const fill = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    fill.addColorStop(0, `rgba(${rgb}, 1)`);
    fill.addColorStop(0.45, `rgba(${rgb}, 0.85)`);
    fill.addColorStop(0.75, `rgba(${rgb}, 0)`);
    g.fillStyle = fill;
    g.fillRect(0, 0, 32, 32);
    return (dots[key] = c);
  }

  const EDGE = 40;   // how far outside the layer a piece starts and ends
  // One piece. `once`: part of a flurry, it crosses a single time and is gone.
  function makePiece(kind, once, w, h) {
    const a = AIR[kind];
    const size = rnd(a.sz[0], a.sz[1]);
    const d = rnd(a.d[0], a.d[1]) * (once ? 0.45 : 1);
    const up = !!RISING[kind];
    const p = {
      s: a.shape || kind, size, once, alpha: rnd(0.6, 1), color: a.c ? pick(a.c) : '#fff',
      x: rnd(-0.02, 1.02) * w, y: 0, vx: 0, vy: (h + 2 * EDGE) / d * (up ? -1 : 1),
      amp: rnd(a.sw[0], a.sw[1]), ph: rnd(0, 6.28), freq: rnd(0.7, 1.6), rot: rnd(0, 6.28), vr: rnd(-2.2, 2.2),
    };
    if (p.s === 'bats') {
      const dir = Math.random() < 0.5 ? 1 : -1;
      p.vx = (w + 2 * EDGE) / d * dir;
      p.vy = 0;
      p.y = rnd(0.05, 0.75) * h;
      p.x = once ? (dir > 0 ? -EDGE - rnd(0, w * 0.4) : w + EDGE + rnd(0, w * 0.4)) : rnd(0, w);
      p.amp = rnd(8, 26);
      p.flap = rnd(0, 6.28);
    } else {
      p.y = once ? (up ? h + EDGE + rnd(0, h * 0.35) : -EDGE - rnd(0, h * 0.35)) : rnd(-EDGE, h + EDGE);
    }
    if (p.s === 'snow') p.s = size > 7.2 ? 'flake' : 'dot';
    return p;
  }
  // One firework: sparks that fly out of a point, an outer ring and a smaller one
  function makeFirework(once, w, h) {
    const a = AIR.fireworks;
    const d = rnd(a.d[0], a.d[1]) * (once ? 0.45 : 1);
    const f = { s: 'fw', once, d, t: once ? -rnd(0, 1.8) : rnd(0, d) };
    aim(f, w, h);
    return f;
  }
  function aim(f, w, h) {
    const a = AIR.fireworks;
    const r = rnd(70, 135);
    const ring = (n, radius) => Array.from({ length: n }, (_, i) => [i * 6.283 / n + rnd(-0.12, 0.12), radius * rnd(0.88, 1.08)]);
    f.x = rnd(0.08, 0.92) * w;
    f.y = rnd(0.1, 0.54) * h;
    f.color = pick(a.c);
    f.c2 = pick(a.c);
    f.out = ring(14, r);
    f.inn = ring(8, r * 0.52);
  }
  // Moves a piece on by dt seconds; false when a flurry piece has left
  function step(p, dt, w, h) {
    if (p.s === 'fw') {
      p.t += dt;
      if (p.t < p.d) return true;
      if (p.once) return false;
      p.t = 0;
      aim(p, w, h);
      return true;
    }
    p.ph += p.freq * dt;
    p.rot += p.vr * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.flap !== undefined) p.flap += 11 * dt;
    const out = p.vy > 0 ? p.y > h + EDGE : p.vy < 0 ? p.y < -EDGE : p.vx > 0 ? p.x > w + EDGE : p.x < -EDGE;
    if (!out) return true;
    if (p.once) return false;
    if (p.vy) { p.y = p.vy > 0 ? -EDGE : h + EDGE; p.x = rnd(-0.02, 1.02) * w; }
    else { p.x = p.vx > 0 ? -EDGE : w + EDGE; p.y = rnd(0.05, 0.75) * h; }
    return true;
  }
  function sparks(ctx, f, list, color, len, reach, fade) {
    const line = (from, alpha, stroke) => {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      for (const [angle, radius] of list) {
        const far = radius * reach;
        const near = Math.max(0, far - len * from);
        const cos = Math.cos(angle), sin = Math.sin(angle);
        ctx.moveTo(f.x + cos * near, f.y + sin * near);
        ctx.lineTo(f.x + cos * far, f.y + sin * far);
      }
      ctx.stroke();
    };
    line(1, fade * 0.5, color);      // the tail
    line(0.55, fade, color);         // the bright half
    line(0.14, fade * 0.9, '#fff');  // the tip
  }
  function drawOne(ctx, p, light) {
    if (p.s === 'fw') {
      if (p.t < 0) return;
      const u = p.t / p.d;
      if (u > 0.42) return;
      const fly = Math.min(1, u / 0.26);
      const fade = u < 0.26 ? 1 : 1 - (u - 0.26) / 0.16;
      const reach = (1 - Math.pow(1 - fly, 3)) * (1 + (1 - fade) * 0.14);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      // light adds up where sparks cross (on a light theme that would wash out)
      if (!light) ctx.globalCompositeOperation = 'lighter';
      sparks(ctx, p, p.out, p.color, 22, reach, fade);
      sparks(ctx, p, p.inn, p.c2, 14, reach, fade);
      ctx.globalCompositeOperation = 'source-over';
      return;
    }
    const swing = Math.sin(p.ph) * p.amp;
    const x = p.x + (p.vx ? 0 : swing);
    const y = p.y + (p.vx ? swing : 0);
    ctx.globalAlpha = p.alpha;
    if (p.s === 'dot') { ctx.drawImage(dot(light), x - p.size, y - p.size, p.size * 2, p.size * 2); return; }
    if (p.s === 'embers') {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha * 0.22;
      ctx.beginPath(); ctx.arc(x, y, p.size * 1.7, 0, 6.283); ctx.fill();
      ctx.globalAlpha = p.alpha;
      ctx.beginPath(); ctx.arc(x, y, p.size / 2, 0, 6.283); ctx.fill();
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    if (p.s === 'confetti') {
      ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.ph * 2.2));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    } else if (p.s === 'bats') {
      const k = p.size / 48;
      ctx.scale(p.vx > 0 ? k : -k, k * (0.45 + 0.55 * Math.abs(Math.sin(p.flap))));
      ctx.translate(-24, -8);
      ctx.fillStyle = light ? '#3a2a4d' : p.color;
      ctx.fill(shape('bat'));
    } else {
      const k = (p.s === 'flake' ? p.size * 2 : p.size) / 24;
      ctx.rotate(p.s === 'petals' ? p.rot : Math.sin(p.ph) * 0.3);
      ctx.scale(k, p.s === 'petals' ? k * (0.5 + 0.5 * Math.abs(Math.cos(p.ph * 1.4))) : k);
      ctx.translate(-12, -12);
      if (p.s === 'flake') {
        ctx.strokeStyle = light ? '#6f9bcc' : '#fff';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.stroke(shape('flake'));
      } else {
        ctx.fillStyle = p.color;
        ctx.fill(shape(p.s === 'hearts' ? 'heart' : 'leaf'));
        // a white petal on a light page needs an edge to be seen at all
        if (light && p.s === 'petals') {
          ctx.strokeStyle = 'rgba(40, 40, 60, 0.28)';
          ctx.lineWidth = 1.2;
          ctx.stroke(shape('leaf'));
        }
      }
    }
    ctx.restore();
  }

  // A layer: a canvas, what flies on it, and what waits for the canvas to get a size
  function makeLayer(box) {
    const canvas = document.createElement('canvas');
    box.append(canvas);
    return { canvas, ctx: canvas.getContext('2d'), list: [], queue: [], w: 0, h: 0, dpr: 1 };
  }
  function fit(L, w, h) {
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (L.w === w && L.h === h && L.dpr === dpr) return;
    L.w = w; L.h = h; L.dpr = dpr;
    L.canvas.width = Math.round(w * dpr);
    L.canvas.height = Math.round(h * dpr);
  }
  function wipe(L) {
    L.list.length = 0;
    L.queue.length = 0;
    L.ctx.setTransform(1, 0, 0, 1, 0, 0);
    L.ctx.clearRect(0, 0, L.canvas.width, L.canvas.height);
  }
  function add(L, kind, once, times) {
    if (!AIR[kind]) return;
    L.queue.push([kind, once, times || 1]);
    run();
  }
  function draw(L, dt) {
    if (!L.w || !L.h) return;
    while (L.queue.length) {
      const [kind, once, times] = L.queue.shift();
      const n = Math.round(AIR[kind].n * times);
      for (let i = 0; i < n; i++) L.list.push(kind === 'fireworks' ? makeFirework(once, L.w, L.h) : makePiece(kind, once, L.w, L.h));
    }
    const ctx = L.ctx;
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    ctx.clearRect(0, 0, L.w, L.h);
    for (let i = 0; i < L.list.length; i++) {
      const p = L.list[i];
      if (!step(p, dt, L.w, L.h)) { L.list.splice(i--, 1); continue; }
      drawOne(ctx, p, lightNow);
    }
    ctx.globalAlpha = 1;
  }

  let skyL, fxL, pageEl, lightNow = false;
  let frame = 0, last = 0;
  const busy = L => L.list.length > 0 || L.queue.length > 0;
  const skyShows = () => !!pageEl && pageEl.classList.contains('active') && !document.body.classList.contains('nt-rest');
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!wow()) { wipe(skyL); wipe(fxL); fxL.canvas.hidden = true; return; }
    let more = false;
    if (busy(skyL) && skyShows()) { draw(skyL, dt); more = busy(skyL); }
    if (busy(fxL)) {
      draw(fxL, dt);
      if (busy(fxL)) more = true; else fxL.canvas.hidden = true;
    }
    if (more) frame = requestAnimationFrame(tick);
  }
  function run() {
    if (frame || !skyL) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  // A string of lights across the top: the wire and four colours of bulbs, each
  // colour one repeating picture, so the whole string is five elements.
  const uri = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
  function lights() {
    const box = el('div', 'occ-lights');
    box.style.backgroundImage = uri('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="44" viewBox="0 0 96 44"><path d="M0 3Q48 31 96 3" fill="none" stroke="rgba(160,170,190,.55)" stroke-width="1.3"/></svg>');
    ['#ff5a5a', '#ffd15c', '#5cd68a', '#6aa8ff'].forEach((c, i) => {
      const x = 48 + 96 * i;
      const g = el('i');
      g.style.backgroundImage = uri(`<svg xmlns="http://www.w3.org/2000/svg" width="384" height="44" viewBox="0 0 384 44"><defs><radialGradient id="g"><stop offset="0" stop-color="${c}" stop-opacity=".55"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>`
        + `<circle cx="${x}" cy="27" r="15" fill="url(#g)"/><rect x="${x - 2.5}" y="16.500" width="5" height="4.500" rx="1" fill="#8a93a6"/><ellipse cx="${x}" cy="27" rx="4.600" ry="6.200" fill="${c}"/><ellipse cx="${x - 1.500}" cy="24.500" rx="1.200" ry="2" fill="#fff" fill-opacity=".55"/></svg>`);
      g.style.setProperty('--dl', (i * -0.7) + 's');
      box.append(g);
    });
    return box;
  }
  // A web in the corner with a spider on its thread
  function web() {
    const box = el('div', 'occ-web');
    box.innerHTML = '<svg class="occ-web-net" viewBox="0 0 160 160" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" aria-hidden="true">'
      + '<path d="M160 0L0 22M160 0L28 70M160 0L78 124M160 0L132 160"/>'
      + '<path d="M118 6Q124 24 136 30Q146 38 155 40M76 12Q88 46 110 60Q130 76 149 80M36 17Q54 68 84 90Q112 114 142 120"/></svg>'
      + '<span class="occ-spider"><svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">'
      + '<ellipse cx="12" cy="14" rx="4" ry="4.600"/><circle cx="12" cy="8.500" r="2.400"/>'
      + '<path fill="none" d="M8.500 12L4 9.500M8 14.500H3.500M8.500 17L4.500 20M15.500 12L20 9.500M16 14.500h4.500M15.500 17l4 3"/></svg></span>';
    return box;
  }

  function isLight() {
    const ink = getComputedStyle(root).getPropertyValue('--ink-rgb').split(',').map(Number);
    return ink.length === 3 && ink[0] + ink[1] + ink[2] < 380;
  }

  // The start-up logo or the first-run guide is on top of everything
  function covered() {
    const splash = byId('splash');
    const guide = byId('onboarding-overlay');
    return !!(splash && splash.getClientRects().length) || !!(guide && !guide.classList.contains('hidden'));
  }

  // ---------- painting ----------
  let painted = '';
  function paint(force) {
    if (!sky) return;
    const o = current();
    const air = o && state.fx && wow() ? o.air : '';
    lightNow = isLight();
    const stamp = [o ? o.id : '', air, lightNow ? 'l' : 'd', lang()].join(':');
    if (stamp === painted && !force) return;
    painted = stamp;
    if (o) root.dataset.occ = o.id; else delete root.dataset.occ;
    root.classList.toggle('occ-light', lightNow);
    garnish.replaceChildren();
    wipe(skyL);
    badge.hidden = !o;
    if (!o) return;
    badge.innerHTML = svg(ICON[o.icon]);
    badge.title = wishOf(o);
    badge.setAttribute('aria-label', wishOf(o));
    badge.style.setProperty('--g1', o.g[0]);
    if (o.garnish === 'lights') garnish.append(lights());
    if (o.garnish === 'web') garnish.append(web());
    if (air) add(skyL, air, false);
  }

  // A short, thick flurry: over the new tab page the first time the day is met,
  // over the whole window when the mark in the title bar is clicked.
  function celebrate(L) {
    const o = current();
    if (!o || !wow()) return false;
    if (L === fxL) {
      wipe(fxL);
      fxL.canvas.hidden = false;
      fit(fxL, window.innerWidth, window.innerHeight);
    }
    add(L, o.air, true, o.air === 'bats' ? 2 : 1.5);
    return true;
  }

  function refreshDay(now) {
    const key = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate() + ':' + lang();
    if (key === dayKey) return;
    dayKey = key;
    const list = findAll(now);
    today = list[0] || null;
    todayRest = list.slice(1);
    const tag = today ? today.id + ':' + now.getFullYear() : '';
    welcome = tag && localStorage.getItem(SEEN) !== tag ? tag : '';
    paint();
    if (panel) buildSettings();
  }

  // Asked by the clock in browser.js every second. Returns nothing on an ordinary
  // day; otherwise the wish, the icon and the colours for the greeting.
  // `live` is a line that changes every second (the countdown on New Year's Eve).
  function greet(now) {
    refreshDay(now);
    const o = current();
    if (!o) return null;
    if (welcome && sky && !shown && state.on && state.fx && wow() && document.visibilityState === 'visible') {
      const page = byId('newtab-page');
      if (page && page.classList.contains('active') && !covered()) {
        localStorage.setItem(SEEN, welcome);
        welcome = '';
        celebrate(skyL);
      }
    }
    const out = { id: o.id, text: wishOf(o), sub: o.sub ? tr('s_' + o.id, o.sub) : '', icon: svg(ICON[o.icon]), g1: o.g[0], g2: o.g[1], live: '', also: '' };
    // the day's other occasions (not while one is only being looked at from settings)
    if (o === today && !shown && todayRest.length) out.also = tr('also', 'Dziś także: {names}', { names: names(todayRest) });
    if (o.countdown && o === today) {
      const left = Math.max(0, Math.floor((new Date(now.getFullYear() + 1, 0, 1) - now) / 1000));
      const two = n => String(n).padStart(2, '0');
      out.live = tr('countdown', 'Do Nowego Roku {t}', { t: two(Math.floor(left / 3600)) + ':' + two(Math.floor(left / 60) % 60) + ':' + two(left % 60) });
    }
    return out;
  }

  // The countdown line: the nearest own occasion that is a few days away and asked
  // for one ("In 3 days: ..."); several on that same day are named together.
  // Empty when there is none.
  function soon(now) {
    if (!state.on || shown) return '';
    const day = dayOf(now).getTime();
    let best = 0;
    let who = [];
    for (const o of own) {
      if (!o.soon) continue;
      for (const y of [now.getFullYear(), now.getFullYear() + 1]) {
        const start = span(o, y)[0].getTime();
        const days = Math.round((start - day) / 86400000);
        if (days < 1 || days > o.soon) continue;
        if (!best || days < best) { best = days; who = [o]; }
        else if (days === best && !who.includes(o)) who.push(o);
      }
    }
    if (!best) return '';
    return best === 1
      ? tr('soon1', 'Jutro: {name}', { name: names(who) })
      : tr('soonN', 'Za {n} dni: {name}', { n: best, name: names(who) });
  }

  // ---------- settings ----------
  let panel = null;
  function row(title, sub, control) {
    const r = el('div', 'settings-row');
    const label = el('div', 'settings-label');
    label.append(el('span', '', title));
    if (sub) label.append(el('small', '', sub));
    r.append(label);
    if (control) r.append(control);
    return r;
  }
  function toggle(checked, onChange) {
    const label = el('label', 'toggle');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    input.addEventListener('change', () => onChange(input.checked));
    label.append(input, el('span', 'toggle-slider'));
    return label;
  }
  function buildSettings() {
    const host = byId('settings-content');
    if (!host) return;
    const before = [...host.querySelectorAll('.settings-section[data-category="appearance"]:not(.occ-section)')].pop();
    if (!before) return;
    if (panel) panel.remove();
    panel = el('div', 'settings-section occ-section');
    panel.dataset.category = 'appearance';
    panel.append(el('div', 'settings-section-title', tr('title', 'Okazje i święta')));
    const active = document.querySelector('.set-cat.active');
    if (active && active.dataset.cat !== 'appearance' && active.dataset.cat !== 'all') panel.classList.add('hidden-by-cat');

    const now = new Date();
    const pickBox = el('select', 'settings-select');
    [['', tr('lookAuto', 'Według kalendarza')]].concat(all().map(o => [o.id, nameOf(o)])).forEach(([v, text]) => {
      const opt = el('option', '', text);
      opt.value = v;
      pickBox.append(opt);
    });
    pickBox.value = shown ? shown.id : '';
    pickBox.addEventListener('change', () => look(pickBox.value));

    const coming = next(now);
    const when = d => d.toLocaleDateString(lang() === 'pl' ? 'pl-PL' : 'en-US', { day: 'numeric', month: 'long' });
    const nowLine = today
      ? tr('todayIs', 'Dziś: {name}', { name: nameOf(today) })
      : coming ? tr('nextIs', 'Najbliższa: {name}, {date}', { name: nameOf(coming.o), date: when(coming.start) }) : '';

    panel.append(
      row(tr('on', 'Świętuj okazje'), tr('onSub', 'W dni takie jak Boże Narodzenie, Halloween czy Nowy Rok nowa karta wita życzeniami i dostaje dekorację, a obok logo pojawia się znaczek. Liczy się tylko data w komputerze, nic nie jest pobierane.'),
        toggle(state.on, v => { state.on = v; save(); paint(true); kick(); })),
      row(tr('fx', 'Efekty w tle'), tr('fxSub', 'Śnieg, konfetti, serca i podobne na nowej karcie. Działają tylko przy animacjach ustawionych na „Pełne”.'),
        toggle(state.fx, v => { state.fx = v; save(); paint(true); })),
      row(tr('look', 'Zobacz okazję'), (nowLine ? nowLine + '. ' : '') + tr('lookSub', 'Wybierz dowolną, żeby zobaczyć ją teraz. Podgląd znika po ponownym uruchomieniu.'), pickBox),
      ownBox(),
    );
    before.insertAdjacentElement('afterend', panel);
  }

  // The user's own days: the list, and a small form to add one
  const loc = () => (lang() === 'pl' ? 'pl-PL' : 'en-US');
  function ownWhen(e) {
    const date = new Date(e.y || 2000, e.m - 1, e.d);
    return e.y
      ? date.toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' })
      : date.toLocaleDateString(loc(), { day: 'numeric', month: 'long' }) + ', ' + tr('yearly', 'co roku');
  }
  function ownChanged() {
    shapeOwn();
    save();
    if (shown && shown.own && !own.some(o => o.id === shown.id)) shown = null;
    dayKey = '';
    refreshDay(new Date());
    paint(true);
    buildSettings();
    kick();
  }
  function ownBox() {
    const box = el('div', 'occ-own');
    box.append(el('div', 'occ-own-title', tr('ownTitle', 'Własne okazje')));
    box.append(el('div', 'occ-own-sub', tr('ownSub', 'Urodziny, rocznica, premiera: w ten dzień nowa karta świętuje tak samo jak w święta.')));
    const list = el('div', 'occ-own-list');
    state.own.forEach(e => {
      const item = el('div', 'occ-own-item');
      const icon = el('span', 'occ-own-icon');
      const look = OWN_LOOK[e.air] || OWN_LOOK.confetti;
      icon.innerHTML = svg(ICON[look[0]]);
      icon.style.color = look[1][0];
      const text = el('div', 'occ-own-text');
      text.append(el('span', '', e.name), el('small', '', ownWhen(e)));
      const del = el('button', 'occ-own-del', '×');
      del.type = 'button';
      del.title = tr('ownRemove', 'Usuń');
      del.setAttribute('aria-label', tr('ownRemove', 'Usuń') + ': ' + e.name);
      del.addEventListener('click', () => { state.own = state.own.filter(x => x.id !== e.id); ownChanged(); });
      item.append(icon, text, del);
      list.append(item);
    });
    if (state.own.length) box.append(list);

    const form = el('form', 'occ-own-form');
    const name = el('input', 'settings-input occ-own-name');
    name.type = 'text';
    name.maxLength = 60;
    name.placeholder = tr('ownName', 'np. Urodziny Ani');
    name.setAttribute('aria-label', tr('ownNameLabel', 'Nazwa okazji'));
    const date = el('input', 'settings-input');
    date.type = 'date';
    date.min = '1900-01-01';
    date.max = '2200-12-31';
    date.setAttribute('aria-label', tr('ownDate', 'Data'));
    const select = (label, options, value) => {
      const s = el('select', 'settings-select');
      s.setAttribute('aria-label', label);
      options.forEach(([v, text]) => { const opt = el('option', '', text); opt.value = v; s.append(opt); });
      s.value = value;
      return s;
    };
    const repeat = select(tr('ownRepeat', 'Powtarzanie'), [['1', tr('yearlyCap', 'Co roku')], ['0', tr('onceCap', 'Tylko raz')]], '1');
    const air = select(tr('ownAir', 'Efekt'),
      Object.keys(OWN_LOOK).map(k => [k, tr('air_' + k, OWN_LOOK[k][2])]).concat([['', tr('air_none', 'Bez efektu')]]), 'confetti');
    const soonBox = select(tr('ownSoon', 'Odliczanie'),
      OWN_SOON.map(n => [String(n), n ? tr('soonOpt', 'Odliczaj {n} dni wcześniej', { n }) : tr('soonOff', 'Bez odliczania')]), '7');
    const addBtn = el('button', 'ww-btn-accent occ-own-add', tr('ownAdd', 'Dodaj okazję'));
    addBtn.type = 'submit';
    const note = el('div', 'occ-own-note');
    note.setAttribute('role', 'status');
    form.append(name, date, repeat, air, soonBox, addBtn, note);
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const text = name.value.replace(/\s+/g, ' ').trim();
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.value);
      if (!text) { note.textContent = tr('ownNeedName', 'Wpisz nazwę okazji.'); name.focus(); return; }
      if (!m) { note.textContent = tr('ownNeedDate', 'Wybierz datę.'); date.focus(); return; }
      if (state.own.length >= OWN_MAX) { note.textContent = tr('ownFull', 'To już {n} okazji: usuń którąś, żeby dodać nową.', { n: OWN_MAX }); return; }
      const added = cleanOwn(state.own.concat([{
        name: text, m: Number(m[2]), d: Number(m[3]), y: repeat.value === '1' ? 0 : Number(m[1]), air: air.value, soon: Number(soonBox.value),
      }]));
      if (added.length === state.own.length) { note.textContent = tr('ownNeedDate', 'Wybierz datę.'); return; }
      state.own = added;
      ownChanged();
    });
    box.append(form);
    return box;
  }
  // The greeting is rebuilt by the clock; do not wait a second for it
  function kick() { try { if (typeof updateClock === 'function') updateClock(); } catch (_) {} }
  function look(id) {
    shown = own.find(o => o.id === id) || LIST.find(o => o.id === id) || null;
    paint(true);
    kick();
    if (shown) celebrate(fxL); else { wipe(fxL); fxL.canvas.hidden = true; }
  }

  // ---------- start ----------
  function start() {
    // The sky is not put inside #newtab-bg: that layer slowly turns and grows,
    // and a string of lights must hang straight. A holder of no height that
    // sticks to the top of the page keeps the sky in view when the page scrolls.
    const bg = byId('newtab-bg');
    const page = byId('newtab-page');
    const hold = el('div');
    hold.id = 'occ-sky-hold';
    hold.setAttribute('aria-hidden', 'true');
    sky = el('div');
    sky.id = 'occ-sky';
    hold.append(sky);
    skyL = makeLayer(sky);
    garnish = el('div');
    garnish.id = 'occ-garnish';
    sky.append(garnish);
    pageEl = page;
    if (bg && page) {
      bg.insertAdjacentElement('afterend', hold);
      // the page is display:none while a site is shown: it has no size then, and
      // the last one is kept
      new ResizeObserver(() => {
        if (!page.clientHeight) return;
        sky.style.height = page.clientHeight + 'px';
        fit(skyL, page.clientWidth, page.clientHeight);
        run();
      }).observe(page);
      // shown again, or woken from its rest: the loop picks up where it stopped
      new MutationObserver(run).observe(page, { attributeFilter: ['class'] });
    }
    fx = el('div');
    fx.id = 'occ-fx';
    fx.setAttribute('aria-hidden', 'true');
    document.body.append(fx);
    fxL = makeLayer(fx);
    fxL.canvas.hidden = true;
    window.addEventListener('resize', () => { if (busy(fxL)) fit(fxL, window.innerWidth, window.innerHeight); });
    badge = el('button');
    badge.id = 'occ-badge';
    badge.type = 'button';
    badge.hidden = true;
    badge.addEventListener('click', () => {
      const o = current();
      if (!o) return;
      celebrate(fxL);
      if (typeof showToast === 'function') showToast(wishOf(o));
    });
    const logo = byId('logo');
    if (logo) logo.insertAdjacentElement('afterend', badge);

    refreshDay(new Date());
    paint(true);
    buildSettings();
    window.addEventListener('i18n-applied', () => { dayKey = ''; refreshDay(new Date()); paint(true); buildSettings(); kick(); });
    // Animations switched on or off, or another theme: the air follows
    new MutationObserver(() => paint()).observe(root, { attributeFilter: ['class', 'data-theme', 'data-tone'] });
    window.addEventListener('ww-nt-rest', run);
    window.electronAPI.settingsGet().then(saved => {
      if (!saved || !saved.occasions) return;
      const was = JSON.stringify(state);
      take(saved.occasions);
      if (JSON.stringify(state) === was) return;
      localStorage.setItem(KEY, JSON.stringify(state));
      paint(true);
      buildSettings();
      kick();
    }).catch(() => {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  return {
    greet, soon, look, current: () => current(), list: () => all().map(o => o.id),
    // the user's own days, for checks: read them, or replace them all
    _own: list => { if (list) { state.own = cleanOwn(list); ownChanged(); } return state.own.map(e => ({ ...e })); },
    // for checks: what the calendar says for a date, and what is flying now
    _find: find, _next: next, _easter: easter,
    _stat: () => ({ sky: skyL ? skyL.list.length : 0, fx: fxL ? fxL.list.length : 0, loop: !!frame }),
    _calm: () => { if (fxL) { wipe(fxL); fxL.canvas.hidden = true; } },
  };
})();
