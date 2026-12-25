// ===== WAVEWEB — remote control from a phone =====
// The window with the QR code and the switch, and the two halves of the talk
// with the phone: once a second the browser says what is playing, and commands
// from the phone (pause, skip, seek, volume, mute) are carried out on the page
// the mini player in the bar is showing. The page for the phone and the
// address with its secret code come from src/remote.js.
// Loaded after features.js and mediactl.js (mediaCurrent, mediaIsMuted, muteTab).
'use strict';

const wwRemote = (function () {
  const api = window.electronAPI;
  const byId = id => document.getElementById(id);
  function tr(key, fallback, args) {
    const full = 'remote.' + key;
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
  const wcIdOf = wv => { try { return wv.getWebContentsId(); } catch (_) { return 0; } };

  // "next" and "previous" exist only as buttons of the site's own player
  const SKIP = {
    next: ['.ytp-next-button', 'ytmusic-player-bar .next-button', '[data-testid="control-button-skip-forward"]', '.skipControl__next', '.playControls__next'],
    prev: ['.ytp-prev-button', 'ytmusic-player-bar .previous-button', '[data-testid="control-button-skip-back"]', '.skipControl__previous', '.playControls__prev'],
  };
  const shown = `b => b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.offsetParent !== null`;
  const PROBE = `(() => { const ok = ${shown}; return ${JSON.stringify(SKIP.next)}.some(s => ok(document.querySelector(s))); })()`;
  const press = which => `(() => { const ok = ${shown}; for (const s of ${JSON.stringify(SKIP[which])}) { const b = document.querySelector(s); if (ok(b)) { b.click(); return true; } } return false; })()`;

  let on = false, info = null, timer = 0, busy = false;

  // ---------- telling the phone what is playing ----------
  async function tell() {
    if (!on || busy) return;
    busy = true;
    try {
      const cur = typeof mediaCurrent === 'function' ? mediaCurrent() : null;
      const base = { lang: typeof LANG === 'string' && LANG !== 'pl' ? 'en' : 'pl', accent: (localStorage.getItem('ww_accent_color') || 'ff1a35') };
      const tab = cur && cur.kind === 'tab' ? tabs.find(x => x.id === cur.id) : null;
      // what plays in a private tab is nobody else's business, the phone included
      if (!cur || !cur.wv || !cur.wv.isConnected || (tab && tab.incognito)) { api.remoteState({ ...base, has: false }); return; }
      const wcId = wcIdOf(cur.wv);
      const [st, skip] = await Promise.all([
        wcId ? api.mediaCtl({ wcId, op: 'state' }).catch(() => null) : null,
        Promise.race([cur.wv.executeJavaScript(PROBE, false).catch(() => false), new Promise(res => setTimeout(() => res(false), 700))]),
      ]);
      const meta = cur.meta && cur.meta.title ? cur.meta : null;
      let host = '';
      try { host = new URL(cur.wv.getURL()).hostname.replace(/^www\./, ''); } catch (_) {}
      const words = typeof window.wwLyricsNow === 'function' ? window.wwLyricsNow(cur.wv) : null;
      api.remoteState({
        ...base, has: true,
        title: meta ? meta.title : ((cur.getTitle && cur.getTitle()) || ''),
        artist: meta ? meta.artist || '' : '',
        source: host,
        playing: !!cur.playing, muted: typeof mediaIsMuted === 'function' && !!mediaIsMuted(cur), skip: skip === true,
        vol: st ? Math.min(2, st.vol) : 1, t: st && st.has ? st.t : 0, d: st && st.has ? st.d : 0,
        lines: words ? [words.prev, words.cur, words.next] : null,
      });
    } finally { busy = false; }
  }

  // ---------- carrying out what the phone asked for ----------
  async function run(cmd) {
    if (!on || !cmd || typeof cmd.op !== 'string') return;
    const cur = typeof mediaCurrent === 'function' ? mediaCurrent() : null;
    if (!cur || !cur.wv || !cur.wv.isConnected) return;
    const wcId = wcIdOf(cur.wv);
    const ctl = extra => (wcId ? api.mediaCtl({ wcId, ...extra }).catch(() => null) : null);
    if (cmd.op === 'toggle') byId('media-toggle')?.click();
    else if (cmd.op === 'mute') byId('media-mute')?.click();
    else if (cmd.op === 'seek' && typeof cmd.value === 'number') await ctl({ op: 'act', do: 'seek', by: cmd.value });
    else if (cmd.op === 'to' && typeof cmd.value === 'number') {
      const st = await ctl({ op: 'state' });
      if (st && st.has && st.d > 0) await ctl({ op: 'act', do: 'to', t: Math.min(1, Math.max(0, cmd.value)) * st.d });
    } else if (cmd.op === 'vol' && typeof cmd.value === 'number') {
      cur.mixVol = Math.min(2, Math.max(0, cmd.value));
      await ctl({ op: 'set', vol: cur.mixVol });
    } else if (cmd.op === 'next' || cmd.op === 'prev') {
      try { await cur.wv.executeJavaScript(press(cmd.op), true); } catch (_) {}
    }
    setTimeout(tell, 250);
  }
  if (api.onRemoteCmd) api.onRemoteCmd(run);

  function setOn(now, data) {
    on = now;
    info = data || info;
    clearInterval(timer);
    timer = on ? setInterval(tell, 1000) : 0;
    document.documentElement.classList.toggle('ww-remote-on', on);
    if (on) tell();
    paint();
  }

  // ---------- the window ----------
  let modal = null, ui = null;
  function drawQR(canvas, url) {
    const qr = window.WWQR.encode(url);
    const cell = 6, pad = 4 * cell;
    const px = qr.size * cell + pad * 2;
    canvas.width = canvas.height = px;
    const g = canvas.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, px, px);
    g.fillStyle = '#000000';
    for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.modules[r][c]) g.fillRect(pad + c * cell, pad + r * cell, cell, cell);
  }
  function paint() {
    if (!modal) return;
    const live = on && info && info.url;
    ui.box.hidden = !live;
    ui.offNote.hidden = !!live;
    ui.go.textContent = live ? tr('stop', 'Wyłącz pilota') : tr('start', 'Włącz pilota');
    ui.go.classList.toggle('ww-btn-accent', !live);
    ui.go.classList.toggle('ww-btn', !!live);
    ui.auto.checked = !!(info && info.auto);
    ui.err.textContent = info && info.error === 'nonet' ? tr('errNet', 'Ten komputer nie jest teraz w żadnej sieci lokalnej.')
      : info && info.error === 'listen' ? tr('errListen', 'Nie udało się uruchomić pilota na tym komputerze.') : '';
    if (!live) return;
    try { drawQR(ui.qr, info.url); } catch (_) {}
    ui.url.textContent = info.url;
    const hosts = Array.isArray(info.hosts) ? info.hosts : [];
    ui.hostRow.hidden = hosts.length < 2;
    if (hosts.length >= 2) {
      ui.host.textContent = '';
      hosts.forEach(h => { const o = el('option', '', h); o.value = h; ui.host.append(o); });
      ui.host.value = info.host;
    }
  }
  async function open() {
    if (modal) { close(); return; }
    modal = el('div', 'ww-modal');
    modal.id = 'remote-modal';
    const card = el('div', 'ww-modal-card remote-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', tr('title', 'Pilot z telefonu'));
    const head = el('div', 'ww-modal-head');
    const x = el('button', 'ww-modal-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', tr('close', 'Zamknij'));
    x.addEventListener('click', close);
    head.append(el('div', 'ww-modal-title', tr('title', 'Pilot z telefonu')), x);
    ui = {};
    ui.offNote = el('div', 'imp-hint', tr('intro', 'Telefon w tej samej sieci Wi‑Fi staje się pilotem do tego, co gra w przeglądarce: pauza, następny utwór, przewijanie, głośność. Bez konta i bez aplikacji — wystarczy zeskanować kod.'));
    ui.box = el('div', 'remote-box');
    ui.qr = el('canvas', 'remote-qr');
    const side = el('div', 'remote-side');
    ui.url = el('div', 'remote-url');
    const copy = el('button', 'ww-btn remote-small', tr('copy', 'Kopiuj adres'));
    copy.type = 'button';
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(info.url); showToast(tr('copied', 'Skopiowano adres pilota')); } catch (_) {} });
    const fresh = el('button', 'ww-btn remote-small', tr('newCode', 'Nowy kod'));
    fresh.type = 'button';
    fresh.title = tr('newCodeTip', 'Zmienia adres: telefony, które znały stary, tracą dostęp');
    fresh.addEventListener('click', async () => { const data = await api.remoteNewCode(); if (data) { info = data; paint(); showToast(tr('newCodeDone', 'Nowy kod gotowy. Zeskanuj go ponownie.')); } });
    const btns = el('div', 'remote-btns');
    btns.append(copy, fresh);
    ui.hostRow = el('label', 'remote-host');
    ui.host = el('select', 'ws-input');
    ui.host.addEventListener('change', async () => { const data = await api.remoteStart(ui.host.value); if (data) setOn(!!data.on, data); });
    ui.hostRow.append(el('span', '', tr('host', 'Sieć')), ui.host);
    side.append(el('div', 'remote-step', tr('scan', 'Zeskanuj kod aparatem telefonu albo wpisz adres w jego przeglądarce:')), ui.url, btns, ui.hostRow);
    ui.box.append(ui.qr, side);
    ui.err = el('div', 'usage-note');
    const autoRow = el('label', 'sapp-check');
    ui.auto = el('input');
    ui.auto.type = 'checkbox';
    ui.auto.addEventListener('change', async () => { const data = await api.remoteAuto(ui.auto.checked); if (data) info = { ...info, auto: data.auto }; });
    autoRow.append(ui.auto, el('span', '', tr('auto', 'Włączaj pilota razem z przeglądarką')));
    ui.go = el('button', 'ww-btn-accent imp-run');
    ui.go.type = 'button';
    ui.go.addEventListener('click', async () => {
      ui.go.disabled = true;
      try {
        const data = on ? await api.remoteStop() : await api.remoteStart('');
        if (data) setOn(!!data.on, on && !data.on ? { ...info, ...data } : data);
      } finally { if (ui) ui.go.disabled = false; }
    });
    const foot = el('div', 'sapp-sub remote-foot', tr('foot', 'Działa tylko w sieci lokalnej; nic nie idzie przez internet. Adres zawiera losowy kod — kto go nie zna, nie steruje. Przy pierwszym włączeniu Windows może zapytać o dostęp do sieci: zezwól dla sieci prywatnych. Tego, co gra w karcie prywatnej, pilot nie pokazuje.'));
    card.append(head, ui.offNote, ui.box, ui.err, autoRow, ui.go, foot);
    modal.append(card);
    modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
    modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    document.body.append(modal);
    paint();
    ui.go.focus();
    const data = await api.remoteInfo();
    if (data && modal) setOn(!!data.on, data);
  }
  function close() {
    if (modal) modal.remove();
    modal = null;
    ui = null;
  }

  byId('btn-remote')?.addEventListener('click', open);
  window.addEventListener('i18n-applied', () => { if (modal) { close(); open(); } });
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({
      get name() { return tr('title', 'Pilot z telefonu'); },
      get desc() { return tr('cmdDesc', 'Steruj odtwarzaniem z telefonu w tej samej sieci Wi‑Fi'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '📱', action: open,
    });
  }
  // switched on with the browser, when the user asked for that
  (async () => {
    try { const data = await api.remoteInfo(); if (data && data.on) setOn(true, data); } catch (_) {}
  })();
  if (api.onRemoteStarted) api.onRemoteStarted(data => { if (data && data.on) setOn(true, data); });

  return { open, close, isOn: () => on, _info: () => info, _run: run, _tell: tell };
})();
