// ===== WAVEWEB — gamer mode =====
// For playing with the browser open next to the game. While it is on:
//  - a speed limit for the network traffic of pages in tabs (src/gamer.js);
//  - file downloads wait (a download is not a page, the limit does not reach
//    it) and go on by themselves when the mode is switched off;
//  - a lower processor priority for tabs, so the game goes first (src/gamer.js);
//  - a memory threshold: when the whole browser uses more than that, the tab
//    left alone for the longest is put to sleep, one every ten seconds, until
//    it fits (never the tab in front, pinned tabs, tabs that play or hold
//    unsent text) — the browser cannot be given a hard cap, so this is how
//    it stays under;
//  - decoration rests (animations, the glow, moving with the music).
// The choices are remembered (settings.gamer); the mode itself is always off
// after a restart, so a forgotten speed limit never slows the next day down.
// Loaded after features.js and power.js. The look is in kit.css.
'use strict';

const wwGamer = (function () {
  const api = window.electronAPI;
  const byId = id => document.getElementById(id);
  const NETS = [0, 1, 2, 5, 10, 25, 50];      // megabits a second; 0 = no limit
  const RAMS = [0, 2, 3, 4, 6, 8];            // gigabytes; 0 = off
  function tr(key, fallback, args) {
    const full = 'gamer.' + key;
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
  const loc = () => (typeof LANG === 'string' && LANG !== 'pl' ? 'en-US' : 'pl-PL');

  let on = false, timer = 0, slept = 0, stats = null;
  function conf() {
    const raw = typeof settings === 'object' && settings && settings.gamer && typeof settings.gamer === 'object' ? settings.gamer : {};
    return {
      net: NETS.includes(Number(raw.net)) ? Number(raw.net) : 0,
      ram: RAMS.includes(Number(raw.ram)) ? Number(raw.ram) : 4,
      dl: raw.dl !== false,
      cpu: raw.cpu !== false,
      calm: raw.calm !== false,
    };
  }
  function save(patch) {
    settings.gamer = { ...conf(), ...patch };
    try { api.settingsSet(settings); } catch (_) {}
  }

  // Downloads held here. One the user starts again by hand is left running:
  // an id is only ever paused once.
  const held = new Set();
  function holdDownloads() {
    if (!on || !conf().dl || typeof activeDownloads !== 'object' || typeof toggleDownloadPause !== 'function') return;
    for (const id of Object.keys(activeDownloads)) {
      const dl = activeDownloads[id];
      if (!dl || held.has(id) || dl.paused !== false) continue;
      held.add(id);
      toggleDownloadPause(id);
    }
  }
  function releaseDownloads() {
    for (const id of held) {
      try { if (activeDownloads[id] && activeDownloads[id].paused === true) toggleDownloadPause(id); } catch (_) {}
    }
    held.clear();
  }
  try { api.on('download-started', () => setTimeout(holdDownloads, 60)); } catch (_) {}

  // one tab to sleep when the browser is over the threshold
  async function tick(limitMB) {
    if (!on) return;
    try { stats = await api.gamerStats(); } catch (_) { stats = null; }
    const c = conf();
    const limit = typeof limitMB === 'number' ? limitMB : c.ram * 1024;      // a number is given only by the checks
    if (stats && limit > 0 && stats.ramMB > limit && typeof sleepTab === 'function' && typeof canSleepTab === 'function') {
      const idle = tabs.filter(tab => tab.id !== activeTabId && !tab.pinned && canSleepTab(tab)).sort((a, b) => (a.lastActive || 0) - (b.lastActive || 0));
      for (const tab of idle) {
        if (await sleepTab(tab.id)) { slept++; break; }
      }
    }
    paint();
  }

  async function push() {
    const c = conf();
    window.wwGamerCalm = on && c.calm;
    if (window.wwPower && typeof window.wwPower.sync === 'function') window.wwPower.sync();
    if (on && c.dl) holdDownloads(); else releaseDownloads();
    try { await api.gamerSet({ on, net: c.net, cpu: c.cpu }); } catch (_) {}
  }
  async function set(want, quiet) {
    on = !!want;
    document.documentElement.classList.toggle('ww-gamer', on);
    const pill = byId('gamer-pill');
    if (pill) pill.hidden = !on;
    byId('btn-gamer')?.classList.toggle('active', on);
    clearInterval(timer);
    timer = on ? setInterval(() => tick(), 10000) : 0;
    if (on) slept = 0;
    await push();
    if (on) tick(); else { stats = null; paint(); }
    if (!quiet && typeof showToast === 'function') {
      const c = conf();
      const parts = [];
      if (c.net) parts.push(tr('sayNet', 'sieć do {n} Mb/s', { n: c.net }));
      if (held.size) parts.push(tr('sayDl', 'pobieranie wstrzymane'));
      if (c.ram) parts.push(tr('sayRam', 'pamięć do {n} GB', { n: c.ram }));
      if (c.cpu) parts.push(tr('sayCpu', 'niższy priorytet kart'));
      showToast(on ? tr('on', 'Tryb gracza włączony') + (parts.length ? ': ' + parts.join(', ') : '') : tr('off', 'Tryb gracza wyłączony'), 3500);
    }
  }

  // ---------- the window ----------
  let modal = null, ui = null;
  const gb = mb => (mb / 1024).toLocaleString(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' GB';
  function paint() {
    if (!modal) return;
    const c = conf();
    ui.on.checked = on;
    ui.net.value = String(c.net);
    ui.ram.value = String(c.ram);
    ui.dl.checked = c.dl;
    ui.cpu.checked = c.cpu;
    ui.calm.checked = c.calm;
    ui.now.textContent = stats
      ? tr('now', 'Przeglądarka używa teraz {ram} pamięci i {cpu}% procesora.', { ram: gb(stats.ramMB), cpu: stats.cpu.toLocaleString(loc()) })
        + (on && slept ? ' ' + tr('slept', 'Uśpione karty: {n}.', { n: slept }) : '')
      : '';
  }
  function row(label, sub, control) {
    const r = el('div', 'gamer-row');
    const txt = el('div', 'gamer-txt');
    txt.append(el('span', '', label));
    if (sub) txt.append(el('small', '', sub));
    r.append(txt, control);
    return r;
  }
  function select(values, text) {
    const s = el('select', 'ws-input gamer-select');
    values.forEach(v => { const o = el('option', '', text(v)); o.value = String(v); s.append(o); });
    return s;
  }
  function check() {
    const label = el('label', 'toggle');
    const input = el('input');
    input.type = 'checkbox';
    label.append(input, el('span', 'toggle-slider'));
    return { label, input };
  }
  async function open() {
    if (modal) { close(); return; }
    modal = el('div', 'ww-modal');
    modal.id = 'gamer-modal';
    const card = el('div', 'ww-modal-card gamer-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', tr('title', 'Tryb gracza'));
    const head = el('div', 'ww-modal-head');
    const x = el('button', 'ww-modal-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', tr('close', 'Zamknij'));
    x.addEventListener('click', close);
    head.append(el('div', 'ww-modal-title', tr('title', 'Tryb gracza')), x);
    ui = {};
    const main = check();
    ui.on = main.input;
    ui.on.addEventListener('change', () => set(ui.on.checked));
    const net = select(NETS, v => (v ? v + ' Mb/s' : tr('netOff', 'Bez limitu')));
    ui.net = net;
    net.addEventListener('change', () => { save({ net: Number(net.value) }); if (on) push(); });
    const ram = select(RAMS, v => (v ? v + ' GB' : tr('ramOff', 'Wyłączony')));
    ui.ram = ram;
    ram.addEventListener('change', () => { save({ ram: Number(ram.value) }); if (on) tick(); });
    const dl = check();
    ui.dl = dl.input;
    ui.dl.addEventListener('change', () => { save({ dl: ui.dl.checked }); if (on) push(); });
    const cpu = check();
    ui.cpu = cpu.input;
    ui.cpu.addEventListener('change', () => { save({ cpu: ui.cpu.checked }); if (on) push(); });
    const calm = check();
    ui.calm = calm.input;
    ui.calm.addEventListener('change', () => { save({ calm: ui.calm.checked }); if (on) push(); });
    ui.now = el('div', 'gamer-now');
    card.append(
      head,
      el('div', 'imp-hint', tr('intro', 'Na czas grania: przeglądarka oddaje grze sieć, procesor i pamięć. Po wyłączeniu wszystko wraca do normy.')),
      row(tr('switch', 'Tryb gracza'), tr('switchSub', 'Po ponownym uruchomieniu przeglądarki jest zawsze wyłączony'), main.label),
      row(tr('net', 'Limit prędkości sieci'), tr('netSub', 'Dla stron w kartach: filmów, transmisji, muzyki'), net),
      row(tr('dl', 'Wstrzymaj pobieranie plików'), tr('dlSub', 'Pobierane pliki czekają i ruszają dalej po wyłączeniu trybu'), dl.label),
      row(tr('ram', 'Próg pamięci'), tr('ramSub', 'Powyżej progu najdłużej nieużywane karty zasypiają, po jednej co 10 s'), ram),
      row(tr('cpu', 'Niższy priorytet procesora dla kart'), tr('cpuSub', 'Gra dostaje procesor pierwsza. To priorytet, nie sztywny limit'), cpu.label),
      row(tr('calm', 'Wstrzymaj ozdoby'), tr('calmSub', 'Animacje, poświata i ruch w rytm muzyki odpoczywają'), calm.label),
      ui.now,
    );
    modal.append(card);
    modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
    modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    document.body.append(modal);
    paint();
    ui.on.focus();
    try { stats = await api.gamerStats(); } catch (_) {}
    paint();
  }
  function close() {
    if (modal) modal.remove();
    modal = null;
    ui = null;
  }

  byId('btn-gamer')?.addEventListener('click', open);
  byId('gamer-pill')?.addEventListener('click', open);
  window.addEventListener('i18n-applied', () => { if (modal) { close(); open(); } });
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({
      get name() { return tr('title', 'Tryb gracza'); },
      get desc() { return tr('cmdDesc', 'Limit sieci, próg pamięci i niższy priorytet kart na czas grania'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '🎮', action: open,
    });
  }

  return { open, close, set, isOn: () => on, conf, _tick: tick, _slept: () => slept, _stats: () => stats, _held: () => [...held] };
})();
