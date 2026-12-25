// ===== WAVEWEB — the year in WAVEWEB =====
// A summary of the year, told in a few slides: time online, favourite sites,
// the hour most pages are opened at, music, blocked ads; the last slide is a
// card that can be saved as a picture.
// The numbers are small yearly totals kept in the browser's own storage on
// this computer ("ww_year_2026"): seconds per site and, for each day, seconds,
// pages opened and at which hours. Nothing is sent anywhere. Incognito tabs
// are never counted (the counts come from time on sites and from the history,
// which leave them out). Clearing the history clears these totals as well.
// The first year starts from what the browser still remembers: 30 days of time
// on sites and the saved history; each slide says since when it counts.
// Loaded after usage.js and shares the globals of browser.js. Look: kit.css.
'use strict';

const wwYear = (function () {
  const api = window.electronAPI;
  const PRE = 'ww_year_';
  const HOSTS = 600;              // sites kept per year; the least used go first
  const byId = id => document.getElementById(id);
  const startedAt = Date.now();

  function tr(key, fallback, args) {
    const full = 'year.' + key;
    const v = typeof t === 'function' ? t(full, args) : full;
    if (v !== full) return v;
    return args ? fallback.replace(/\{(\w+)\}/g, (m, name) => (name in args ? args[name] : m)) : fallback;
  }
  const loc = () => (typeof LANG === 'string' && LANG !== 'pl' ? 'en-US' : 'pl-PL');
  const num = n => Math.round(n).toLocaleString(loc());
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const two = n => String(n).padStart(2, '0');
  const dayKey = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const dateOf = key => { const p = key.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const longDay = key => dateOf(key).toLocaleDateString(loc(), { day: 'numeric', month: 'long' });
  // 2700 s -> "45 min", 150000 s -> "41 h 40 min"
  function span(sec) {
    const m = Math.round(sec / 60);
    if (m < 1) return '<1 min';
    return m < 60 ? m + ' min' : num(Math.floor(m / 60)) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  }

  // ---------- what is kept ----------
  // { hosts: { host: seconds }, days: { 'MM-DD': { s, p, h: { hour: pages } } },
  //   sinceT, sinceP, sinceA: the day time / pages / blocked ads count from,
  //   ads, seedT, seedP }
  const HOST = /^[a-z0-9.-]{1,120}$/;
  const cache = new Map();
  const dirty = new Set();
  function clean(raw) {
    const out = { hosts: {}, days: {}, sinceT: '', sinceP: '', sinceA: '', ads: 0, seedT: false, seedP: false };
    if (!raw || typeof raw !== 'object') return out;
    const day = v => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : '');
    out.sinceT = day(raw.sinceT); out.sinceP = day(raw.sinceP); out.sinceA = day(raw.sinceA);
    out.ads = Math.max(0, Math.floor(Number(raw.ads)) || 0);
    out.seedT = raw.seedT === true; out.seedP = raw.seedP === true;
    if (raw.hosts && typeof raw.hosts === 'object') {
      for (const host of Object.keys(raw.hosts)) {
        const sec = Math.floor(Number(raw.hosts[host]));
        if (HOST.test(host) && sec > 0) out.hosts[host] = sec;
      }
    }
    if (raw.days && typeof raw.days === 'object') {
      for (const key of Object.keys(raw.days)) {
        const d = raw.days[key];
        if (!/^\d\d-\d\d$/.test(key) || !d || typeof d !== 'object') continue;
        const entry = { s: Math.min(86400, Math.max(0, Math.floor(Number(d.s)) || 0)), p: Math.max(0, Math.floor(Number(d.p)) || 0), h: {} };
        if (d.h && typeof d.h === 'object') {
          for (const hour of Object.keys(d.h)) {
            const n = Math.floor(Number(d.h[hour]));
            if (/^\d{1,2}$/.test(hour) && Number(hour) < 24 && n > 0) entry.h[Number(hour)] = n;
          }
        }
        if (entry.s || entry.p) out.days[key] = entry;
      }
    }
    return out;
  }
  function store(year) {
    const key = String(year);
    if (!cache.has(key)) {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(PRE + key) || 'null'); } catch (_) {}
      cache.set(key, clean(raw));
    }
    return cache.get(key);
  }
  let savedAt = 0;
  function flush(force) {
    if (!dirty.size || (!force && Date.now() - savedAt < 30000)) return;
    for (const key of dirty) {
      const data = cache.get(key);
      if (!data) continue;
      const hosts = Object.keys(data.hosts);
      if (hosts.length > HOSTS + 100) {
        hosts.sort((a, b) => data.hosts[b] - data.hosts[a]).slice(HOSTS).forEach(h => delete data.hosts[h]);
      }
      try { localStorage.setItem(PRE + key, JSON.stringify(data)); } catch (_) {}
    }
    dirty.clear();
    savedAt = Date.now();
  }
  const dayOf = (data, full) => data.days[full.slice(5)] || (data.days[full.slice(5)] = { s: 0, p: 0, h: {} });
  const earlier = (a, b) => (!a || (b && b < a) ? b : a);

  // seconds in front of a site (from usage.js)
  function addTime(host, sec, full) {
    if (!HOST.test(host) || !(sec > 0) || !/^\d{4}-\d\d-\d\d$/.test(full)) return;
    const data = store(full.slice(0, 4));
    data.hosts[host] = (data.hosts[host] || 0) + sec;
    const d = dayOf(data, full);
    d.s = Math.min(86400, d.s + sec);
    data.sinceT = earlier(data.sinceT, full);
    dirty.add(full.slice(0, 4));
  }
  // a page went into the history (from browser.js)
  function addPage(when) {
    const at = when instanceof Date ? when : new Date();
    const full = dayKey(at);
    const data = store(at.getFullYear());
    const d = dayOf(data, full);
    d.p += 1;
    d.h[at.getHours()] = (d.h[at.getHours()] || 0) + 1;
    data.sinceP = earlier(data.sinceP, full);
    dirty.add(String(at.getFullYear()));
  }
  function addAds(n) {
    const now = new Date();
    const data = store(now.getFullYear());
    if (!data.sinceA) data.sinceA = dayKey(now);
    data.ads += n;
    dirty.add(String(now.getFullYear()));
  }

  // What the browser already remembers goes in once: the days of time on sites
  // right away (before anything new is counted), the history a moment later.
  function seed() {
    const now = new Date();
    const year = String(now.getFullYear());
    const data = store(year);
    if (!data.seedT) {
      data.seedT = true;
      try {
        const days = typeof wwUsage !== 'undefined' ? wwUsage._days() : {};
        for (const full of Object.keys(days)) {
          if (full.slice(0, 4) !== year) continue;
          for (const host of Object.keys(days[full])) addTime(host, days[full][host], full);
        }
      } catch (_) {}
      dirty.add(year);
    }
    if (!data.seedP) {
      setTimeout(async () => {
        let list = [];
        try { list = (await api.historyGet()) || []; } catch (_) { return; }
        if (data.seedP) return;
        data.seedP = true;
        for (const entry of list) {
          const at = entry && entry.date ? new Date(entry.date) : null;
          // pages opened since this start were counted as they came
          if (!at || isNaN(at) || at.getFullYear() !== Number(year) || at.getTime() >= startedAt) continue;
          addPage(at);
        }
        dirty.add(year);
        flush(true);
      }, 3000);
    }
  }

  // The history was cleared: from `from` on (a day key), or all of it. `gone`
  // is what time on sites held for the days it dropped: { day: { host: s } }.
  function forget(from, gone) {
    if (!from) {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PRE)) keys.push(k.slice(PRE.length)); }
      // only years that are kept, or about to be: a year merely looked at stays unwritten
      for (const key of new Set([...keys, ...dirty])) {
        const data = store(key);
        // blocked ads are a plain count, not a trace of where somebody has been
        Object.assign(data, { hosts: {}, days: {}, sinceT: '', sinceP: '', seedT: true, seedP: true });
        dirty.add(key);
      }
      flush(true);
      return;
    }
    for (const full of Object.keys(gone || {})) {
      const data = store(full.slice(0, 4));
      for (const host of Object.keys(gone[full])) {
        const left = (data.hosts[host] || 0) - gone[full][host];
        if (left > 0) data.hosts[host] = left; else delete data.hosts[host];
      }
      dirty.add(full.slice(0, 4));
    }
    for (const key of new Set([from.slice(0, 4), String(new Date().getFullYear())])) {
      const data = store(key);
      for (const md of Object.keys(data.days)) { if (key + '-' + md >= from) delete data.days[md]; }
      dirty.add(key);
    }
    flush(true);
  }

  // ---------- the numbers of a year ----------
  function numbers(year) {
    const data = store(year);
    const keys = Object.keys(data.days).sort();
    let seconds = 0, pages = 0, best = null, streak = 0, run = 0, prev = null;
    const hours = new Array(24).fill(0), week = new Array(7).fill(0);
    for (const md of keys) {
      const d = data.days[md];
      const full = year + '-' + md;
      seconds += d.s;
      pages += d.p;
      if (d.s > 0 && (!best || d.s > best.s)) best = { day: full, s: d.s };
      for (const hour of Object.keys(d.h)) hours[Number(hour)] += d.h[hour];
      const date = dateOf(full);
      week[date.getDay()] += d.s || d.p * 30;
      run = prev && Math.round((date - prev) / 86400000) === 1 ? run + 1 : 1;
      streak = Math.max(streak, run);
      prev = date;
    }
    const sites = Object.keys(data.hosts).map(host => ({ host, s: data.hosts[host] })).sort((a, b) => b.s - a.s);
    const topHour = hours.some(n => n > 0) ? hours.indexOf(Math.max(...hours)) : -1;
    const topWeek = week.some(n => n > 0) ? week.indexOf(Math.max(...week)) : -1;
    return {
      year: Number(year), seconds, pages, days: keys.length, best, streak, hours, topHour, topWeek,
      sites: sites.slice(0, 5), siteCount: sites.length, ads: data.ads,
      sinceT: data.sinceT, sinceP: data.sinceP, sinceA: data.sinceA,
    };
  }
  async function gather(year) {
    flush(true);
    const n = numbers(year);
    n.music = { total: 0, songs: 0, top: [], artists: [] };
    try { n.music = (await api.listensYear(Number(year))) || n.music; } catch (_) {}
    n.empty = n.seconds < 60 && n.pages < 5 && !n.music.total;
    return n;
  }
  function years() {
    const set = new Set([String(new Date().getFullYear())]);
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PRE) && /^\d{4}$/.test(k.slice(PRE.length))) set.add(k.slice(PRE.length));
    }
    // the current year always; another one only when it holds something
    const now = String(new Date().getFullYear());
    return [...set].filter(y => y === now || Object.keys(store(y).days).length > 0).sort();
  }
  const weekday = i => new Date(2024, 0, 7 + i).toLocaleDateString(loc(), { weekday: 'long' });   // 7 Jan 2024 was a Sunday
  const since = key => (key ? tr('since', 'Liczone od {day}', { day: longDay(key) }) : '');

  // ---------- the slides ----------
  function slides(n) {
    const list = [];
    const text = (cls, s) => el('div', cls, s);
    const facts = rows => {
      const box = el('div', 'year-facts');
      rows.filter(Boolean).forEach(([label, value]) => {
        const row = el('div', 'year-fact');
        row.append(el('span', '', label), el('b', '', value));
        box.append(row);
      });
      return box;
    };

    list.push({ id: 'intro', build(root) {
      root.append(text('year-kicker', 'WAVEWEB'), text('year-huge', String(n.year)), text('year-line', tr('introLine', 'Twój rok w przeglądarce')));
      root.append(text('year-note', n.empty
        ? tr('early', 'Na razie jest tu niewiele: liczenie dopiero ruszyło. Zajrzyj za jakiś czas.')
        : tr('introNote', 'Wszystko policzone na tym komputerze i nigdzie niewysyłane.')));
      const other = years().filter(y => Number(y) !== n.year);
      if (other.length) {
        const row = el('div', 'year-years');
        other.forEach(y => {
          const b = el('button', 'year-chip', y);
          b.type = 'button';
          b.addEventListener('click', e => { e.stopPropagation(); open(Number(y)); });
          row.append(b);
        });
        root.append(row);
      }
    } });
    if (n.empty) return list;

    if (n.seconds >= 60) {
      list.push({ id: 'time', build(root) {
        root.append(text('year-kicker', tr('timeKicker', 'Czas w sieci')), text('year-big', span(n.seconds)), text('year-line', tr('timeLine', 'łącznie na stronach w tym roku')));
        root.append(facts([
          [tr('daysWith', 'Dni z przeglądarką'), num(n.days)],
          n.best && [tr('bestDay', 'Najdłuższy dzień'), longDay(n.best.day) + ' · ' + span(n.best.s)],
          n.streak > 1 && [tr('streak', 'Najdłuższa seria dni z rzędu'), num(n.streak)],
        ]));
        root.append(text('year-note', since(n.sinceT)));
      } });
    }
    if (n.sites.length) {
      list.push({ id: 'sites', build(root) {
        root.append(text('year-kicker', tr('sitesKicker', 'Twoje strony')), text('year-mid', n.sites[0].host), text('year-line', tr('sitesLine', 'numer jeden tego roku')));
        const box = el('div', 'year-bars');
        const top = n.sites[0].s || 1;
        n.sites.forEach((site, i) => {
          const row = el('div', 'year-bar');
          row.style.setProperty('--i', String(i));
          const track = el('div', 'year-bar-track');
          const fill = el('i');
          fill.style.width = Math.max(2, Math.round(site.s / top * 100)) + '%';
          track.append(fill);
          const head = el('div', 'year-bar-head');
          head.append(el('span', '', (i + 1) + '. ' + site.host), el('b', '', span(site.s)));
          row.append(head, track);
          box.append(row);
        });
        root.append(box);
        if (n.siteCount > n.sites.length) root.append(text('year-note', tr('sitesMore', 'Różnych stron: {n}', { n: num(n.siteCount) })));
      } });
    }
    if (n.topHour >= 0) {
      list.push({ id: 'rhythm', build(root) {
        root.append(text('year-kicker', tr('rhythmKicker', 'Twój rytm')), text('year-big', two(n.topHour) + ':00'), text('year-line', tr('rhythmLine', 'o tej porze otwierasz najwięcej stron')));
        const chart = el('div', 'year-hours');
        chart.setAttribute('role', 'img');
        chart.setAttribute('aria-label', tr('hoursLabel', 'Otwarte strony według godziny'));
        const top = Math.max(...n.hours) || 1;
        n.hours.forEach((count, hour) => {
          const bar = el('i', hour === n.topHour ? 'top' : '');
          bar.style.height = Math.max(3, Math.round(count / top * 100)) + '%';
          bar.style.setProperty('--i', String(hour));
          bar.title = two(hour) + ':00 · ' + num(count);
          chart.append(bar);
        });
        const axis = el('div', 'year-hours-axis');
        ['0', '6', '12', '18', '23'].forEach(h => axis.append(el('span', '', h)));
        root.append(chart, axis, facts([
          [tr('pages', 'Otwarte strony'), num(n.pages)],
          n.topWeek >= 0 && [tr('weekday', 'Ulubiony dzień tygodnia'), weekday(n.topWeek)],
        ]));
        root.append(text('year-note', since(n.sinceP)));
      } });
    }
    if (n.music.total > 0) {
      list.push({ id: 'music', build(root) {
        root.append(text('year-kicker', tr('musicKicker', 'Muzyka')), text('year-big', num(n.music.total)), text('year-line', tr('musicLine', 'odsłuchań w przeglądarce')));
        const box = el('div', 'year-songs');
        n.music.top.forEach((song, i) => {
          const row = el('div', 'year-song');
          row.style.setProperty('--i', String(i));
          const name = el('div', 'year-song-name');
          name.append(el('span', '', song.title), el('small', '', song.artist));
          row.append(el('em', '', String(i + 1)), name, el('b', '', '×' + num(song.n)));
          box.append(row);
        });
        root.append(box, facts([
          n.music.artists[0] && [tr('artist', 'Najczęściej słuchany wykonawca'), n.music.artists[0].artist],
          [tr('songs', 'Różnych utworów'), num(n.music.songs)],
        ]));
      } });
    }
    if (n.ads > 0) {
      list.push({ id: 'shield', build(root) {
        root.append(text('year-kicker', tr('adsKicker', 'Spokój')), text('year-big', num(n.ads)), text('year-line', tr('adsLine', 'reklam i trackerów zatrzymanych po drodze')));
        root.append(text('year-note', since(n.sinceA)));
      } });
    }
    list.push({ id: 'card', build(root) {
      root.append(text('year-kicker', tr('cardKicker', 'Twój rok na jednej karcie')));
      const canvas = card(n);
      canvas.className = 'year-card';
      const save = el('button', 'year-save', tr('save', 'Zapisz jako obraz'));
      save.type = 'button';
      save.addEventListener('click', async e => {
        e.stopPropagation();
        const d = new Date();
        const stamp = d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds());
        let saved = null;
        try { saved = await api.screenshotSave({ dataUrl: canvas.toDataURL('image/png'), filename: 'waveweb-rok-' + n.year + '-' + stamp + '.png', incognito: false }); } catch (_) {}
        if (typeof showToast === 'function') showToast(saved ? tr('saved', 'Karta zapisana w folderze pobierania') : tr('saveFail', 'Nie udało się zapisać karty'), 3500);
      });
      root.append(canvas, save, text('year-note', tr('cardNote', 'Na karcie są nazwy Twoich stron i utworów: Ty decydujesz, komu ją pokażesz.')));
    } });
    return list;
  }

  // The card: drawn by hand on a canvas, so the picture never depends on how
  // the window happens to look.
  function card(n) {
    const W = 1080, H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const rgb = (css.getPropertyValue('--accent-rgb') || '255, 82, 82').trim();
    const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
    c.fillStyle = '#0d0d14';
    c.fillRect(0, 0, W, H);
    const glow = (x, y, r, a) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb}, ${a})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    };
    glow(140, 80, 760, 0.42);
    glow(1000, 1280, 700, 0.26);
    const fit = (s, max) => {
      s = String(s);
      if (c.measureText(s).width <= max) return s;
      while (s.length > 1 && c.measureText(s + '…').width > max) s = s.slice(0, -1);
      return s + '…';
    };
    const write = (s, x, y, size, weight, color, max) => {
      c.font = `${weight} ${size}px ${FONT}`;
      c.fillStyle = color;
      c.fillText(max ? fit(s, max) : String(s), x, y);
    };
    const INK = '#f4f4fb', SOFT = 'rgba(244, 244, 251, 0.62)';
    c.textBaseline = 'alphabetic';
    write('WAVEWEB', 84, 132, 30, 700, SOFT);
    write(String(n.year), 84, 318, 190, 800, INK);
    write(tr('introLine', 'Twój rok w przeglądarce'), 88, 378, 38, 500, SOFT, 900);

    // four numbers in a grid
    const cells = [
      n.seconds >= 60 && [span(n.seconds), tr('cTime', 'czasu w sieci')],
      n.pages > 0 && [num(n.pages), tr('cPages', 'otwartych stron')],
      n.days > 0 && [num(n.days), tr('cDays', 'dni z przeglądarką')],
      n.topHour >= 0 && [two(n.topHour) + ':00', tr('cHour', 'ulubiona pora')],
      n.music.total > 0 && [num(n.music.total), tr('cListens', 'odsłuchań')],
      n.ads > 0 && [num(n.ads), tr('cAds', 'zatrzymanych reklam')],
    ].filter(Boolean).slice(0, 4);
    cells.forEach((cell, i) => {
      const x = 84 + (i % 2) * 468, y = 470 + Math.floor(i / 2) * 190;
      c.fillStyle = 'rgba(255, 255, 255, 0.06)';
      c.beginPath(); c.roundRect(x, y, 444, 166, 28); c.fill();
      write(cell[0], x + 30, y + 86, 62, 750, INK, 384);
      write(cell[1], x + 32, y + 132, 28, 500, SOFT, 384);
    });
    let y = 470 + Math.ceil(cells.length / 2) * 190 + 56;
    if (n.sites.length) {
      write(tr('cSites', 'Najczęściej'), 84, y, 28, 600, SOFT);
      n.sites.slice(0, 3).forEach((site, i) => {
        y += 62;
        write((i + 1) + '.', 84, y, 42, 700, `rgb(${rgb})`);
        write(site.host, 140, y, 42, 650, INK, 600);
        c.textAlign = 'right';
        write(span(site.s), W - 84, y, 34, 500, SOFT);
        c.textAlign = 'left';
      });
      y += 84;
    }
    if (n.music.top[0] && y < H - 150) {
      write(tr('cSong', 'Utwór roku'), 84, y, 28, 600, SOFT);
      write(n.music.top[0].title, 84, y + 58, 42, 650, INK, W - 168);
      write(n.music.top[0].artist, 84, y + 104, 32, 500, SOFT, W - 168);
    }
    return canvas;
  }

  // ---------- the window ----------
  let modal = null, at = 0, list = [], shown = 0;
  function show(i) {
    if (!modal) return;
    at = Math.max(0, Math.min(list.length - 1, i));
    const stage = modal.querySelector('.year-stage');
    const slide = el('div', 'year-slide');
    slide.dataset.slide = list[at].id;
    list[at].build(slide);
    stage.replaceChildren(slide);
    modal.querySelectorAll('.year-seg').forEach((seg, k) => seg.classList.toggle('done', k <= at));
    modal.querySelector('.year-prev').disabled = at === 0;
    modal.querySelector('.year-next').disabled = at === list.length - 1;
  }
  async function open(year) {
    const want = Number(year) || (() => {
      // in January the year that has just ended is the one to look back at
      const now = new Date();
      const last = String(now.getFullYear() - 1);
      return now.getMonth() === 0 && localStorage.getItem(PRE + last) ? Number(last) : now.getFullYear();
    })();
    const n = await gather(want);
    close();
    shown = want;
    list = slides(n);
    modal = el('div', 'ww-modal');
    modal.id = 'year-modal';
    modal.tabIndex = -1;
    const box = el('div', 'year-box');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', tr('title', 'Rok w WAVEWEB'));
    const segs = el('div', 'year-segs');
    list.forEach(() => segs.append(el('i', 'year-seg')));
    const x = el('button', 'year-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', tr('close', 'Zamknij'));
    x.addEventListener('click', e => { e.stopPropagation(); close(); });
    const prev = el('button', 'year-nav year-prev', '‹');
    prev.type = 'button';
    prev.setAttribute('aria-label', tr('prev', 'Wstecz'));
    prev.addEventListener('click', e => { e.stopPropagation(); show(at - 1); });
    const next = el('button', 'year-nav year-next', '›');
    next.type = 'button';
    next.setAttribute('aria-label', tr('next', 'Dalej'));
    next.addEventListener('click', e => { e.stopPropagation(); show(at + 1); });
    box.append(segs, x, el('div', 'year-stage'), prev, next);
    // a click on the right half goes on, on the left half goes back
    box.addEventListener('click', e => {
      if (e.target.closest('button, canvas')) return;
      const r = box.getBoundingClientRect();
      show(at + (e.clientX - r.left > r.width * 0.35 ? 1 : -1));
    });
    modal.append(box);
    modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
    modal.addEventListener('keydown', e => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); show(at + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); show(at - 1); }
    });
    document.body.append(modal);
    show(0);
    modal.focus();
  }
  function close() {
    if (modal) modal.remove();
    modal = null;
  }

  // ---------- start ----------
  seed();
  setInterval(() => flush(false), 30000);
  window.addEventListener('pagehide', () => flush(true));
  window.addEventListener('beforeunload', () => flush(true));
  let lastAds = -1;
  try {
    api.on('ad-blocked', data => {
      const total = data && Number(data.total);
      const add = Number.isFinite(total) && lastAds >= 0 && total > lastAds ? total - lastAds : 1;
      if (Number.isFinite(total)) lastAds = total;
      addAds(Math.min(add, 50));
    });
  } catch (_) {}
  byId('btn-year')?.addEventListener('click', () => open());
  window.addEventListener('i18n-applied', () => { if (modal) open(shown); });
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({
      get name() { return tr('title', 'Rok w WAVEWEB'); },
      get desc() { return tr('cmdDesc', 'Podsumowanie roku: czas, strony, muzyka i karta do zapisania'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '🎉', action: () => open(),
    });
  }
  // Once a year, when there is something to look back at, a single note says so
  setTimeout(() => {
    try {
      const now = new Date();
      const year = now.getMonth() === 11 && now.getDate() >= 10 ? now.getFullYear() : now.getMonth() === 0 && now.getDate() <= 20 ? now.getFullYear() - 1 : 0;
      if (!year || settings.yearTold === year) return;
      const n = numbers(String(year));
      if (n.seconds < 1800 && n.pages < 100) return;
      settings.yearTold = year;
      api.settingsSet(settings);
      if (typeof showToast === 'function') showToast(tr('ready', 'Twój rok {year} w WAVEWEB jest gotowy: znajdziesz go w menu', { year }), 9000);
    } catch (_) {}
  }, 25000);

  return {
    open, close,
    // for other parts of the browser
    _time: addTime, _page: addPage, _forget: forget,
    // for checks
    _numbers: numbers, _gather: gather, _store: year => JSON.parse(JSON.stringify(store(year))), _flush: () => flush(true),
    _put: (year, data) => { cache.set(String(year), clean(data)); dirty.add(String(year)); flush(true); },
    _at: () => (modal ? list[at].id : ''), _show: show, _ids: () => list.map(s => s.id),
  };
})();
