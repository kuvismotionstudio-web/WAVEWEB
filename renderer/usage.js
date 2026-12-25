// ===== WAVEWEB — time on sites =====
// Counts how long each site is actually in front of the user: the main window
// has the focus, the page is the active tab and somebody is there (keys or the
// mouse in the last two minutes, or the page is making sound).
// Everything stays on this computer, in the browser's own storage; nothing is
// sent anywhere. Incognito tabs are never counted.
// A site can get a daily limit: once it is used up the page is covered and
// muted, the same way focus mode covers a blocked page.
// Loaded after browser.js and shares its globals (tabs, settings, t ...).
// The look is in kit.css.
'use strict';

const wwUsage = (function () {
  const KEY = 'ww_usage';         // { 'YYYY-MM-DD': { host: seconds } }
  const MORE = 'ww_usage_more';   // { day, add: { site: extra seconds, or -1 for "no limit today" } }
  const TICK = 5;                 // seconds between two looks
  const KEEP_DAYS = 30;
  const IDLE = 120;               // seconds without keys or mouse before the user counts as away
  const TOP = 8;
  const byId = id => document.getElementById(id);

  function tr(key, fallback, args) {
    const full = 'usage.' + key;
    const v = typeof t === 'function' ? t(full, args) : full;
    if (v !== full) return v;
    return args ? fallback.replace(/\{(\w+)\}/g, (m, name) => (name in args ? args[name] : m)) : fallback;
  }
  const loc = () => (typeof LANG === 'string' && LANG !== 'pl' ? 'en-US' : 'pl-PL');
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const two = n => String(n).padStart(2, '0');
  const dayKey = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const dayAgo = n => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n); };
  // 45 s -> "<1 min", 3900 s -> "1 h 5 min"
  function fmt(sec) {
    if (sec <= 0) return '0 min';
    if (sec < 60) return '<1 min';
    const m = Math.round(sec / 60);
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  }

  // ---------- what is kept ----------
  const HOST = /^[a-z0-9.-]{1,120}$/;
  function cleanDays(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const day of Object.keys(raw)) {
      if (!/^\d{4}-\d\d-\d\d$/.test(day) || !raw[day] || typeof raw[day] !== 'object') continue;
      const hosts = {};
      for (const host of Object.keys(raw[day])) {
        const sec = Math.floor(Number(raw[day][host]));
        if (HOST.test(host) && sec > 0 && sec <= 86400) hosts[host] = sec;
      }
      if (Object.keys(hosts).length) out[day] = hosts;
    }
    return out;
  }
  let days = {};
  try { days = cleanDays(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
  let dirty = false, savedAt = 0;
  function flush(force) {
    if (!dirty || (!force && Date.now() - savedAt < 30000)) return;
    const oldest = dayKey(dayAgo(KEEP_DAYS - 1));
    Object.keys(days).forEach(day => { if (day < oldest) delete days[day]; });
    try { localStorage.setItem(KEY, JSON.stringify(days)); } catch (_) {}
    dirty = false;
    savedAt = Date.now();
  }
  function count(host, sec, day) {
    const key = day || dayKey(new Date());
    const list = days[key] || (days[key] = {});
    list[host] = Math.min(86400, (list[host] || 0) + sec);
    dirty = true;
    // the yearly totals (year.js) grow with the same seconds
    if (typeof wwYear !== 'undefined') wwYear._time(host, sec, key);
  }
  const total = day => Object.values(days[day] || {}).reduce((a, b) => a + b, 0);

  // ---------- settings: on/off and the limits ----------
  const conf = () => (settings && settings.usage && typeof settings.usage === 'object' ? settings.usage : {});
  const isOn = () => conf().on !== false;
  function limits() {
    const raw = conf().limits;
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const site of Object.keys(raw)) {
      const minutes = Math.round(Number(raw[site]));
      if (HOST.test(site) && site.includes('.') && minutes >= 1 && minutes <= 1440) out[site] = minutes;
    }
    return out;
  }
  function setConf(patch) {
    settings.usage = { on: isOn(), limits: limits(), ...patch };
    try { window.electronAPI.settingsSet(settings); } catch (_) {}
  }
  const covers = (site, host) => host === site || host.endsWith('.' + site);
  // The limit that applies to a host: the longest matching site wins
  function limitFor(host) {
    const all = limits();
    const site = Object.keys(all).filter(s => covers(s, host)).sort((a, b) => b.length - a.length)[0];
    return site ? { site, minutes: all[site] } : null;
  }
  const usedOn = (site, day) => Object.entries(days[day] || {}).reduce((sum, [host, sec]) => sum + (covers(site, host) ? sec : 0), 0);

  // "15 more minutes" and "no limit until tomorrow": kept for the current day only
  function more() {
    const today = dayKey(new Date());
    try {
      const m = JSON.parse(localStorage.getItem(MORE) || 'null');
      if (m && m.day === today && m.add && typeof m.add === 'object') return m;
    } catch (_) {}
    return { day: today, add: {} };
  }
  function grant(site, seconds) {
    const m = more();
    m.add[site] = seconds < 0 ? -1 : Math.max(0, Number(m.add[site]) || 0) + seconds;
    localStorage.setItem(MORE, JSON.stringify(m));
  }
  // The limit a host has run into today, or null
  function blocked(host) {
    if (!host || !isOn()) return null;
    const limit = limitFor(host);
    if (!limit) return null;
    const extra = Number(more().add[limit.site]) || 0;
    if (extra < 0) return null;
    const used = usedOn(limit.site, dayKey(new Date()));
    return used >= limit.minutes * 60 + extra ? { site: limit.site, minutes: limit.minutes, used } : null;
  }

  // ---------- counting ----------
  // The host a tab is showing, when it is a page that may be counted
  function hostOf(tab) {
    if (!tab || !tab.webview || tab.incognito || tab.loadError || !/^https?:/i.test(tab.url || '')) return '';
    return getHost(tab.url);
  }
  const activeTab = () => tabs.find(x => x.id === activeTabId);
  // pulse: { focused, idle } from the main process (tests pass their own)
  function tickWith(pulse) {
    if (!isOn()) return false;
    const tab = activeTab();
    const host = hostOf(tab);
    if (!host || !pulse || !pulse.focused) return false;
    // a page that is covered is not being used
    if (blocked(host) || (typeof focusBlocked === 'function' && focusBlocked(tab.url))) return false;
    let audible = false;
    try { audible = tab.webview.isCurrentlyAudible(); } catch (_) {}
    if (!(pulse.idle < IDLE || audible)) return false;
    count(host, TICK);
    return true;
  }
  async function tick() {
    let pulse = null;
    // counting switched off: nothing to ask the main process about
    if (isOn()) { try { pulse = await window.electronAPI.usagePulse(); } catch (_) {} }
    tickWith(pulse);
    flush(false);
    refresh();
  }

  // ---------- the cover over a page whose limit is used up ----------
  const muteOf = tab => !!tab.muted || !!tab.focusMuted || !!tab.usageMuted;
  function refresh() {
    tabs.forEach(tab => {
      if (!tab.webview) return;
      const hit = !!blocked(hostOf(tab));
      if (hit === !!tab.usageMuted) return;
      // throws until the page is ready: the flag is kept only once it worked
      const was = tab.usageMuted;
      tab.usageMuted = hit;
      try { tab.webview.setAudioMuted(muteOf(tab)); } catch (_) { tab.usageMuted = was; }
    });
    const tab = activeTab();
    const host = hostOf(tab);
    const hit = host ? blocked(host) : null;
    let cover = byId('usage-cover');
    if (!hit) { if (cover) cover.remove(); return; }
    if (!cover) {
      cover = el('div', 'ww-cover');
      cover.id = 'usage-cover';
      cover.innerHTML = `<div class="ww-cover-card">
        <div class="ww-cover-icon">${wwSvg('timer')}</div>
        <div class="ww-cover-title"></div>
        <div class="ww-cover-sub"></div>
        <div class="ww-cover-chip"></div>
        <div class="ww-cover-actions"><button class="ww-btn" data-act="back"></button><button class="ww-btn" data-act="more"></button><button class="ww-btn" data-act="off"></button></div>
        <div class="ww-cover-foot"></div>
      </div>`;
      cover.querySelector('[data-act="back"]').addEventListener('click', () => {
        const current = activeTab();
        if (current && current.webview && current.webview.canGoBack()) current.webview.goBack();
        else closeTab(activeTabId);
      });
      cover.querySelector('[data-act="more"]').addEventListener('click', () => { if (cover.dataset.site) { grant(cover.dataset.site, 900); refresh(); } });
      cover.querySelector('[data-act="off"]').addEventListener('click', () => { if (cover.dataset.site) { grant(cover.dataset.site, -1); refresh(); } });
      cover.querySelector('.ww-cover-foot').addEventListener('click', open);
      byId('content-area').appendChild(cover);
    }
    cover.dataset.site = hit.site;
    cover.querySelector('.ww-cover-title').textContent = tr('coverTitle', 'Limit na dziś wykorzystany');
    cover.querySelector('.ww-cover-sub').textContent = tr('coverSub', 'Na tę stronę przeznaczasz {limit} dziennie. Dziś to już {used}.', { limit: fmt(hit.minutes * 60), used: fmt(hit.used) });
    cover.querySelector('.ww-cover-chip').textContent = hit.site;
    cover.querySelector('[data-act="back"]').textContent = tr('coverBack', 'Wróć');
    cover.querySelector('[data-act="more"]').textContent = tr('coverMore', 'Jeszcze 15 minut');
    cover.querySelector('[data-act="off"]').textContent = tr('coverOff', 'Bez limitu do jutra');
    cover.querySelector('.ww-cover-foot').textContent = tr('title', 'Czas na stronach');
  }

  // ---------- the window with the numbers ----------
  let view = { day: '', week: false };   // which day the list shows; week: all seven together
  function week() {
    return Array.from({ length: 7 }, (_, i) => {
      const date = dayAgo(6 - i);
      const key = dayKey(date);
      return { key, date, sec: total(key) };
    });
  }
  function open() {
    byId('usage-modal')?.remove();
    const overlay = el('div', 'ww-modal');
    overlay.id = 'usage-modal';
    const card = el('div', 'ww-modal-card usage-card');
    let live = 0;
    const close = () => { clearInterval(live); overlay.remove(); };
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    const head = el('div', 'ww-modal-head');
    const x = el('button', 'ww-modal-x', '✕');
    x.addEventListener('click', close);
    head.append(el('div', 'ww-modal-title', tr('title', 'Czas na stronach')), x);
    const body = el('div', 'usage-body');
    card.append(head, body);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    overlay.tabIndex = -1;
    overlay.focus();
    view = { day: dayKey(new Date()), week: false };
    const draw = () => render(body, draw);
    draw();
    // numbers move while the window is open; not while something is being typed
    live = setInterval(() => {
      if (!overlay.isConnected) { clearInterval(live); return; }
      if (!body.contains(document.activeElement) || !/^(INPUT|SELECT)$/.test(document.activeElement.tagName)) draw();
    }, 10000);
  }

  function render(body, draw) {
    const today = dayKey(new Date());
    const seven = week();
    if (!seven.some(d => d.key === view.day)) view.day = today;
    body.replaceChildren();

    // --- today, large ---
    const big = el('div', 'usage-big');
    big.append(el('strong', '', fmt(total(today))), el('span', '', tr('today', 'dziś na stronach')));
    body.append(big);
    if (!isOn()) body.append(el('div', 'usage-off', tr('offNote', 'Liczenie jest wyłączone. Zebrane wcześniej dane zostają, dopóki ich nie wyczyścisz.')));

    // --- seven days: one bar a day ---
    const max = Math.max(...seven.map(d => d.sec), 1);
    const avg = Math.round(seven.reduce((a, d) => a + d.sec, 0) / 7);
    const idle = tr('avg', 'Średnio {time} dziennie w ostatnich 7 dniach', { time: fmt(avg) });
    const readout = el('div', 'usage-readout', idle);
    readout.setAttribute('aria-live', 'polite');
    const chart = el('div', 'usage-chart');
    chart.setAttribute('role', 'group');
    chart.setAttribute('aria-label', tr('chartLabel', 'Czas na stronach w ostatnich 7 dniach'));
    seven.forEach(d => {
      const col = el('button', 'usage-col' + (!view.week && d.key === view.day ? ' active' : ''));
      col.type = 'button';
      const label = d.date.toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + fmt(d.sec);
      col.setAttribute('aria-label', label);
      const bar = el('span', 'usage-bar');
      bar.style.height = d.sec ? Math.max(3, Math.round(d.sec / max * 100)) + '%' : '0';
      const track = el('span', 'usage-track');
      track.append(bar);
      col.append(track, el('span', 'usage-day', d.key === today ? tr('todayShort', 'dziś') : d.date.toLocaleDateString(loc(), { weekday: 'short' })));
      const show = () => { readout.textContent = label; };
      const hide = () => { readout.textContent = idle; };
      col.addEventListener('mouseenter', show);
      col.addEventListener('focus', show);
      col.addEventListener('mouseleave', hide);
      col.addEventListener('blur', hide);
      col.addEventListener('click', () => { view = { day: d.key, week: false }; draw(); });
      chart.append(col);
    });
    body.append(readout, chart);

    // --- sites of the chosen day, or of the whole week ---
    const scope = el('div', 'usage-scope');
    const chosen = seven.find(d => d.key === view.day);
    const dayChip = el('button', 'focus-chip' + (view.week ? '' : ' active'),
      view.day === today ? tr('scopeToday', 'Dziś') : chosen.date.toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' }));
    const weekChip = el('button', 'focus-chip' + (view.week ? ' active' : ''), tr('scopeWeek', '7 dni'));
    dayChip.type = weekChip.type = 'button';
    dayChip.addEventListener('click', () => { view.week = false; draw(); });
    weekChip.addEventListener('click', () => { view.week = true; draw(); });
    scope.append(dayChip, weekChip);
    body.append(scope);

    const sums = {};
    (view.week ? seven.map(d => d.key) : [view.day]).forEach(key => {
      Object.entries(days[key] || {}).forEach(([host, sec]) => { sums[host] = (sums[host] || 0) + sec; });
    });
    const rows = Object.entries(sums).sort((a, b) => b[1] - a[1]);
    const list = el('div', 'usage-list');
    if (!rows.length) {
      list.append(el('div', 'usage-empty', isOn() ? tr('empty', 'Jeszcze nic tu nie ma. Czas zaczyna się liczyć, gdy przeglądasz strony.') : tr('emptyOff', 'Brak danych z tego okresu.')));
    }
    const top = rows.slice(0, TOP);
    const rest = rows.slice(TOP);
    const biggest = top.length ? top[0][1] : 1;
    const all = limits();
    let hostBox, minBox;   // the limit form below; a row's button fills it in
    top.forEach(([host, sec]) => {
      const row = el('div', 'usage-row');
      const tile = el('span', 'usage-tile', host.replace(/^www\./, '').charAt(0).toUpperCase());
      const mid = el('div', 'usage-mid');
      const line = el('div', 'usage-line');
      line.append(el('span', 'usage-host', host), el('span', 'usage-time', fmt(sec)));
      const meter = el('span', 'usage-meter');
      const fill = el('i');
      fill.style.width = Math.max(2, Math.round(sec / biggest * 100)) + '%';
      meter.append(fill);
      mid.append(line, meter);
      const limit = limitFor(host);
      const btn = el('button', 'usage-limit' + (limit ? ' set' : ''), limit ? fmt(limit.minutes * 60) : tr('limitBtn', 'Limit'));
      btn.type = 'button';
      btn.title = limit ? tr('limitTip', 'Dzienny limit dla {site}: {time}', { site: limit.site, time: fmt(limit.minutes * 60) }) : tr('limitAddTip', 'Ustaw dzienny limit dla tej strony');
      btn.addEventListener('click', () => {
        hostBox.value = limit ? limit.site : host;
        minBox.value = limit ? String(limit.minutes) : '';
        minBox.focus();
      });
      row.append(tile, mid, btn);
      list.append(row);
    });
    if (rest.length) {
      const row = el('div', 'usage-row usage-rest');
      row.append(el('span', 'usage-tile', '+'), el('span', 'usage-host', tr('others', 'Pozostałe strony: {n}', { n: rest.length })), el('span', 'usage-time', fmt(rest.reduce((a, r) => a + r[1], 0))));
      list.append(row);
    }
    body.append(list);

    // --- daily limits ---
    body.append(el('div', 'ww-modal-sub', tr('limits', 'Dzienne limity')));
    body.append(el('div', 'imp-hint', tr('limitsSub', 'Gdy strona wykorzysta swój limit, zostaje zasłonięta i wyciszona do końca dnia, tak jak w trybie skupienia. Limit obejmuje też jej subdomeny.')));
    const tags = el('div', 'focus-sites');
    Object.keys(all).sort().forEach(site => {
      const tag = el('span', 'focus-site', site + ' · ' + fmt(all[site] * 60) + ' · ' + tr('usedToday', 'dziś {time}', { time: fmt(usedOn(site, today)) }));
      const remove = el('button', '', '✕');
      remove.type = 'button';
      remove.setAttribute('aria-label', tr('limitRemove', 'Usuń limit dla {site}', { site }));
      remove.addEventListener('click', () => { const next = limits(); delete next[site]; setConf({ limits: next }); refresh(); draw(); });
      tag.appendChild(remove);
      tags.appendChild(tag);
    });
    if (Object.keys(all).length) body.append(tags);
    const form = el('form', 'ws-new usage-form');
    hostBox = el('input', 'ws-input');
    hostBox.placeholder = tr('limitHost', 'strona, np. youtube.com');
    hostBox.setAttribute('aria-label', tr('limitHostLabel', 'Strona'));
    minBox = el('input', 'ws-input usage-min');
    minBox.type = 'number';
    minBox.min = '1';
    minBox.max = '1440';
    minBox.placeholder = tr('limitMin', 'minut');
    minBox.setAttribute('aria-label', tr('limitMinLabel', 'Minut dziennie'));
    [hostBox, minBox].forEach(field => field.addEventListener('keydown', e => e.stopPropagation()));
    const add = el('button', 'ww-btn-accent', tr('limitSet', 'Ustaw'));
    add.type = 'submit';
    const note = el('div', 'usage-note');
    note.setAttribute('role', 'status');
    form.append(hostBox, minBox, add);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const typed = hostBox.value.trim().toLowerCase();
      const site = (getHost(/^https?:/i.test(typed) ? typed : 'https://' + typed) || '').replace(/^www\./, '');
      const minutes = Math.round(Number(minBox.value));
      if (!site || !site.includes('.') || !HOST.test(site)) { note.textContent = tr('needHost', 'Wpisz adres strony, np. youtube.com.'); hostBox.focus(); return; }
      if (!(minutes >= 1 && minutes <= 1440)) { note.textContent = tr('needMin', 'Podaj limit od 1 do 1440 minut.'); minBox.focus(); return; }
      setConf({ limits: { ...limits(), [site]: minutes } });
      refresh();
      draw();
    });
    body.append(form, note);

    // --- on/off, clearing, where the data lives ---
    const foot = el('div', 'usage-foot');
    const sw = el('label', 'usage-switch');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = isOn();
    box.addEventListener('change', () => { setConf({ on: box.checked }); refresh(); draw(); });
    sw.append(box, el('span', '', tr('on', 'Licz czas na stronach')));
    const wipe = el('button', 'ww-btn', tr('clear', 'Wyczyść statystyki'));
    wipe.type = 'button';
    let armed = false;
    wipe.addEventListener('click', () => {
      if (!armed) { armed = true; wipe.textContent = tr('clearSure', 'Na pewno? Kliknij jeszcze raz'); return; }
      clear();
      draw();
    });
    foot.append(sw, wipe);
    body.append(foot, el('div', 'usage-privacy', tr('privacy', 'Dane z ostatnich {n} dni są zapisane tylko na tym komputerze. Karty incognito i strony w osobnych oknach nie są liczone.', { n: KEEP_DAYS })));
  }

  // Forgets what was counted: everything, or the last `daysBack` days
  function clear(daysBack) {
    // the yearly totals (year.js) lose the same days
    if (daysBack) {
      const from = dayKey(dayAgo(daysBack - 1));
      const gone = {};
      Object.keys(days).forEach(day => { if (day >= from) { gone[day] = days[day]; delete days[day]; } });
      if (typeof wwYear !== 'undefined') wwYear._forget(from, gone);
    } else {
      days = {};
      if (typeof wwYear !== 'undefined') wwYear._forget();
    }
    localStorage.removeItem(MORE);
    dirty = true;
    flush(true);
    refresh();
  }

  // ---------- start ----------
  setInterval(tick, TICK * 1000);
  // a tab switch or a new address must not wait five seconds for its cover
  setInterval(() => { if (byId('usage-cover') || Object.keys(limits()).length) refresh(); }, 1000);
  window.addEventListener('pagehide', () => flush(true));
  window.addEventListener('beforeunload', () => flush(true));
  byId('btn-usage')?.addEventListener('click', open);
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({
      get name() { return tr('title', 'Czas na stronach'); },
      get desc() { return tr('cmdDesc', 'Ile czasu spędzasz na których stronach, i dzienne limity'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '⏱', action: open,
    });
  }

  return {
    open, clear, fmt,
    // for checks
    _days: () => JSON.parse(JSON.stringify(days)), _count: count, _tick: tickWith, _blocked: blocked, _refresh: refresh,
    _flush: () => flush(true), _limits: limits, _setLimits: list => { setConf({ limits: list }); refresh(); },
  };
})();
