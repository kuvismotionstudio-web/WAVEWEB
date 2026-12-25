// ===== WAVEWEB — sound and video controls =====
// A small window over the page: volume up to 400 %, playback speed, a loop
// over a chosen fragment (A–B) and saving the current frame as a picture.
// It works on the page in the active tab (or on whatever the mini player in
// the bar is showing) and reaches players embedded from other sites as well;
// the work in the page is done by src/media-ctl.js.
// What was set lives in the page: it lasts until the page is left or reloaded.
// Loaded after features.js and shares the globals of the scripts before it.
'use strict';

const wwMediaCtl = (function () {
  const byId = id => document.getElementById(id);
  const api = window.electronAPI;
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

  function tr(key, fallback, args) {
    const full = 'mctl.' + key;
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
  function clock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const two = n => String(n).padStart(2, '0');
    return s >= 3600 ? Math.floor(s / 3600) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60) : Math.floor(s / 60) + ':' + two(s % 60);
  }
  const speedText = r => String(Math.round(r * 100) / 100).replace('.', typeof LANG === 'string' && LANG !== 'pl' ? '.' : ',') + '×';

  let panel = null, ui = null;
  let target = null;      // { wv, title, incognito, tabId }
  let state = null, timer = 0, busy = false, pending = null;

  const wcIdOf = wv => { try { return wv.getWebContentsId(); } catch (_) { return 0; } };
  const call = (op, extra) => {
    const wcId = target ? wcIdOf(target.wv) : 0;
    if (!wcId) return Promise.resolve(null);
    return api.mediaCtl({ wcId, op, ...(extra || {}) }).catch(() => null);
  };

  // The page to work on: the active tab, or what the mini player shows when
  // the active tab is silent (music left playing in another tab)
  function candidates(prefer) {
    const list = [];
    if (prefer) list.push(prefer);
    const tab = tabs.find(x => x.id === activeTabId);
    if (tab && tab.webview) list.push({ wv: tab.webview, title: tab.title || '', incognito: !!tab.incognito, tabId: tab.id });
    const cur = typeof mediaCurrent === 'function' ? mediaCurrent() : null;
    if (cur && cur.wv) list.push({ wv: cur.wv, title: (cur.getTitle && cur.getTitle()) || '', incognito: false, tabId: cur.kind === 'tab' ? cur.id : '' });
    return list.filter((c, i) => c.wv.isConnected && list.findIndex(o => o.wv === c.wv) === i);
  }
  let picking = false, pickedFor = '';
  async function pick(prefer) {
    if (picking) return;
    picking = true;
    try {
      const list = candidates(prefer);
      let chosen = list[0] || null, found = null;
      for (const c of list) {
        target = c;
        const s = await call('state');
        if (s && s.has) { chosen = c; found = s; break; }
        if (c === list[0]) found = s;
      }
      target = chosen;
      pickedFor = String(activeTabId);
      show(found);
    } finally { picking = false; }
  }

  // ---------- the window ----------
  function build() {
    panel = el('div');
    panel.id = 'mctl';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', tr('title', 'Dźwięk i wideo'));
    panel.tabIndex = -1;
    ui = {};
    const head = el('div', 'mctl-head');
    const x = el('button', 'ww-modal-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', tr('close', 'Zamknij'));
    x.addEventListener('click', close);
    head.append(el('div', 'mctl-title', tr('title', 'Dźwięk i wideo')), x);
    ui.src = el('div', 'mctl-src');
    ui.empty = el('div', 'mctl-empty', tr('empty', 'Na tej stronie nic teraz nie gra. Włącz film albo muzykę, a pojawią się tu suwaki.'));
    ui.body = el('div', 'mctl-body');

    // volume
    const vHead = el('div', 'mctl-row');
    ui.volText = el('span', 'mctl-val');
    const vReset = el('button', 'mctl-mini', '100%');
    vReset.type = 'button';
    vReset.title = tr('volReset', 'Wróć do zwykłej głośności');
    vReset.addEventListener('click', () => { ui.vol.value = '100'; ui.volText.textContent = '100%'; push({ vol: 1 }); });
    vHead.append(el('span', 'mctl-label', tr('volume', 'Głośność')), ui.volText, vReset);
    ui.vol = el('input', 'mctl-range');
    ui.vol.type = 'range';
    ui.vol.min = '0';
    ui.vol.max = '400';
    ui.vol.step = '5';
    ui.vol.setAttribute('aria-label', tr('volume', 'Głośność'));
    ui.vol.addEventListener('input', () => { ui.volText.textContent = ui.vol.value + '%'; push({ vol: Number(ui.vol.value) / 100 }); });
    ui.volNote = el('div', 'mctl-note');

    // speed
    const sHead = el('div', 'mctl-row');
    ui.rateText = el('span', 'mctl-val');
    sHead.append(el('span', 'mctl-label', tr('speed', 'Prędkość')), ui.rateText);
    ui.chips = el('div', 'mctl-chips');
    SPEEDS.forEach(r => {
      const chip = el('button', 'mctl-chip', speedText(r));
      chip.type = 'button';
      chip.dataset.rate = String(r);
      chip.addEventListener('click', () => { setRate(r); });
      ui.chips.append(chip);
    });
    ui.rate = el('input', 'mctl-range');
    ui.rate.type = 'range';
    ui.rate.min = '0.25';
    ui.rate.max = '4';
    ui.rate.step = '0.05';
    ui.rate.setAttribute('aria-label', tr('speed', 'Prędkość'));
    ui.rate.addEventListener('input', () => setRate(Number(ui.rate.value), true));

    // loop
    const lHead = el('div', 'mctl-row');
    ui.time = el('span', 'mctl-val');
    lHead.append(el('span', 'mctl-label', tr('loop', 'Pętla fragmentu')), ui.time);
    const lBtns = el('div', 'mctl-loop');
    ui.a = el('button', 'mctl-btn');
    ui.b = el('button', 'mctl-btn');
    ui.clear = el('button', 'mctl-btn', tr('loopOff', 'Wyłącz'));
    [ui.a, ui.b, ui.clear].forEach(b => { b.type = 'button'; });
    ui.a.addEventListener('click', () => step('a'));
    ui.b.addEventListener('click', () => step('b'));
    ui.clear.addEventListener('click', () => step('clear'));
    lBtns.append(ui.a, ui.b, ui.clear);
    ui.loopNote = el('div', 'mctl-note');

    // frame
    ui.frame = el('button', 'ww-btn mctl-frame', tr('frame', 'Zapisz klatkę jako obraz'));
    ui.frame.type = 'button';
    ui.frame.addEventListener('click', saveFrame);

    ui.body.append(vHead, ui.vol, ui.volNote, sHead, ui.chips, ui.rate, lHead, lBtns, ui.loopNote, ui.frame);
    panel.append(head, ui.src, ui.empty, ui.body);
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    document.body.append(panel);
    place();
  }
  function place() {
    if (!panel) return;
    const area = byId('content-area');
    const top = area ? area.getBoundingClientRect().top : 120;
    panel.style.top = Math.round(top + 10) + 'px';
  }

  function show(s) {
    if (!panel) return;
    state = s && typeof s === 'object' ? s : null;
    const has = !!(state && state.has);
    ui.src.textContent = target ? (target.title || '') : '';
    ui.src.hidden = !ui.src.textContent;
    ui.empty.hidden = has;
    ui.body.hidden = !has;
    if (!has) return;
    const active = document.activeElement;
    const volPct = Math.round(state.vol * 100);
    if (active !== ui.vol) ui.vol.value = String(volPct);
    ui.volText.textContent = (active === ui.vol ? ui.vol.value : volPct) + '%';
    const loud = volPct > 100;
    ui.volNote.textContent = loud && !state.boost
      ? tr('noBoost', 'Tego odtwarzacza nie da się wzmocnić ponad 100%: dźwięk pochodzi z innej domeny.')
      : loud ? tr('boostNote', 'Powyżej 100% dźwięk może trzeszczeć.') : '';
    if (active !== ui.rate) ui.rate.value = String(state.rate);
    ui.rateText.textContent = speedText(active === ui.rate ? Number(ui.rate.value) : state.rate);
    ui.chips.querySelectorAll('.mctl-chip').forEach(chip => chip.classList.toggle('active', Math.abs(Number(chip.dataset.rate) - state.rate) < 0.001));
    ui.time.textContent = state.d > 0 ? clock(state.t) + ' / ' + clock(state.d) : clock(state.t);
    const hasA = state.a !== null && state.a !== undefined, hasB = state.b !== null && state.b !== undefined;
    ui.a.textContent = hasA ? tr('loopAat', 'Początek {t}', { t: clock(state.a) }) : tr('loopA', 'Początek tutaj');
    ui.b.textContent = hasB ? tr('loopBat', 'Koniec {t}', { t: clock(state.b) }) : tr('loopB', 'Koniec tutaj');
    ui.a.classList.toggle('active', hasA);
    ui.b.classList.toggle('active', hasB);
    ui.clear.disabled = !hasA && !hasB;
    ui.loopNote.textContent = hasA && hasB
      ? tr('loopOn', 'Fragment {a}–{b} gra w kółko.', { a: clock(state.a), b: clock(state.b) })
      : hasA ? tr('loopNeedB', 'Poczekaj do końca fragmentu i kliknij „Koniec tutaj”.') : tr('loopHint', 'Zaznacz początek i koniec w trakcie odtwarzania.');
    ui.frame.hidden = !state.video;
  }

  // Speed and volume: the newest value wins, one request at a time
  async function push(want) {
    pending = { ...(pending || {}), ...want };
    if (busy) return;
    busy = true;
    while (pending) {
      const now = pending;
      pending = null;
      const s = await call('set', now);
      if (s && !pending) show(s);
    }
    busy = false;
  }
  function setRate(rate, fromSlider) {
    const r = Math.min(4, Math.max(0.25, Math.round(rate * 100) / 100));
    if (!fromSlider) ui.rate.value = String(r);
    ui.rateText.textContent = speedText(r);
    push({ rate: r });
  }
  async function step(op) {
    const s = await call(op);
    if (s) show(s);
  }

  async function saveFrame() {
    if (!target) return;
    ui.frame.disabled = true;
    try {
      const got = await call('frame');
      let dataUrl = got && got.ok ? got.data : '';
      let screen = false;
      // a protected picture cannot be read out of the player; what is on the
      // screen can still be photographed when the player is part of the page itself
      if (!dataUrl && got && got.why === 'protected' && got.rect && got.rect.w > 8 && got.rect.h > 8) {
        try {
          const z = target.wv.getZoomFactor() || 1;
          const box = target.wv.getBoundingClientRect();
          const x = Math.max(0, got.rect.x * z), y = Math.max(0, got.rect.y * z);
          const w = Math.min(box.width - x, got.rect.w * z), h = Math.min(box.height - y, got.rect.h * z);
          if (w > 8 && h > 8) {
            const image = await target.wv.capturePage({ x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) });
            if (image && !image.isEmpty()) { dataUrl = image.toDataURL(); screen = true; }
          }
        } catch (_) {}
      }
      if (!dataUrl) { showToast(tr('frameFail', 'Z tego odtwarzacza nie da się zapisać klatki.')); return; }
      const d = new Date();
      const two = n => String(n).padStart(2, '0');
      const filename = `waveweb-klatka-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.png`;
      const saved = await api.screenshotSave({ dataUrl, filename, incognito: !!target.incognito });
      showToast(saved
        ? (screen ? tr('frameSavedScreen', 'Zapisano klatkę (w rozmiarze z ekranu): {name}', { name: filename }) : tr('frameSaved', 'Zapisano klatkę w pobranych: {name}', { name: filename }))
        : tr('frameFail', 'Z tego odtwarzacza nie da się zapisać klatki.'));
    } finally {
      ui.frame.disabled = false;
    }
  }

  function tick() {
    if (!panel) return;
    // another tab came to the front, or the page is gone: look again
    if (!target || !target.wv.isConnected || pickedFor !== String(activeTabId)) { pick(); return; }
    if (busy || picking) return;
    call('state').then(s => { if (panel && !busy && !picking) show(s); });
  }

  function open(prefer) {
    if (panel) { close(); if (!prefer) return; }
    build();
    state = null;
    show(null);
    pick(prefer && prefer.wv ? prefer : null);
    timer = setInterval(tick, 1000);
    panel.focus();
  }
  function close() {
    clearInterval(timer);
    timer = 0;
    if (panel) panel.remove();
    panel = null;
    ui = null;
    target = null;
  }

  window.addEventListener('resize', place);
  window.addEventListener('i18n-applied', () => { if (panel) { const keep = target; close(); open(keep); } });
  byId('btn-mediactl')?.addEventListener('click', () => open());
  byId('media-ctl')?.addEventListener('click', () => {
    const cur = typeof mediaCurrent === 'function' ? mediaCurrent() : null;
    if (panel) { close(); return; }
    open(cur && cur.wv ? { wv: cur.wv, title: (cur.getTitle && cur.getTitle()) || '', incognito: false, tabId: cur.kind === 'tab' ? cur.id : '' } : null);
  });
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({
      get name() { return tr('title', 'Dźwięk i wideo'); },
      get desc() { return tr('cmdDesc', 'Głośność ponad 100%, prędkość, pętla fragmentu, zapis klatki'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '🎚', action: () => open(),
    });
  }

  return { open, close, isOpen: () => !!panel, _state: () => state, _call: (op, extra) => call(op, extra), _target: () => target };
})();
