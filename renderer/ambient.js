// ===== WAVEWEB — Ambient mode =====
// A soft light in the colours of the page spills onto the browser's frame
// (above the page and beside it), like a TV with backlighting. Colours are
// read from a tiny copy of the visible frame (main.js: ambient-sample); vivid
// content such as a video or a photo lights it up, plain pages barely do.
// Loaded after browser.js and shares its globals.
'use strict';

(() => {
  const top = document.createElement('div');
  const side = document.createElement('div');
  top.id = 'amb-top';
  side.id = 'amb-side';
  top.setAttribute('aria-hidden', 'true');
  side.setAttribute('aria-hidden', 'true');
  // two layers per band: the new colour goes into the hidden one, then they
  // cross-fade (opacity only: nothing else in the browser is restyled)
  for (const band of [top, side]) band.append(document.createElement('i'), document.createElement('i'));
  document.body.append(top, side);
  let front = 0;
  function paint(topCols, sideCols) {
    const next = 1 - front;
    top.children[next].style.background =
      `radial-gradient(60% 115% at 22% 100%, ${topCols[0]}, transparent 72%),` +
      `radial-gradient(60% 115% at 50% 100%, ${topCols[1]}, transparent 72%),` +
      `radial-gradient(60% 115% at 78% 100%, ${topCols[2]}, transparent 72%)`;
    side.children[next].style.background =
      `radial-gradient(130% 55% at 100% 15%, ${sideCols[0]}, transparent 72%),` +
      `radial-gradient(130% 55% at 100% 50%, ${sideCols[1]}, transparent 72%),` +
      `radial-gradient(130% 55% at 100% 85%, ${sideCols[2]}, transparent 72%)`;
    for (const band of [top, side]) {
      band.children[next].classList.add('on');
      band.children[front].classList.remove('on');
    }
    front = next;
  }

  const area = $('content-area');
  let timer = 0;
  let busy = false;
  let lit = false;
  let lastKey = '';

  const enabled = () => settings.ambient !== false && !window.wwPowerSave;

  function place() {
    const r = area.getBoundingClientRect();
    top.style.cssText = `left:0;top:0;width:${innerWidth}px;height:${Math.max(0, r.top)}px`;
    // with no tab strip at the side the band has no width; left in the page it
    // would still cross-fade, and a layer without a size is animated frame by
    // frame by the interface instead of the graphics card
    side.style.cssText = r.left >= 2 ? `left:0;top:${r.top}px;width:${r.left}px;height:${r.height}px` : 'display:none';
  }
  new ResizeObserver(place).observe(area);
  addEventListener('resize', place);
  place();

  // a muted colour for the glow: brighter than the source so a dark scene
  // still glows, but never pure white, and fainter the less vivid it is
  function glow([r, g, b, vivid], video) {
    const m = Math.max(r, g, b, 1);
    const k = 1 + (225 / m - 1) * 0.6;
    // a film's colours are often muted, so it glows even when not very vivid
    const a = Math.min(1, video ? 0.4 + vivid * 3.5 : 0.04 + vivid * 3.2) * (video ? 0.8 : 0.65);
    return `rgba(${Math.min(255, Math.round(r * k))},${Math.min(255, Math.round(g * k))},${Math.min(255, Math.round(b * k))},${a.toFixed(3)})`;
  }

  function setLit(on) {
    if (lit === on) return;
    lit = on;
    top.classList.toggle('lit', on);
    side.classList.toggle('lit', on);
  }

  function activeWebview() {
    if (splitContext?.enabled || (typeof peekState !== 'undefined' && peekState)) return null;
    if (document.body.classList.contains('canvas-open')) return null;
    const tab = tabs.find(t => t.id === activeTabId);
    return tab && tab.webview && !tab.sleeping && tab.webview.classList.contains('active') ? tab.webview : null;
  }

  // the biggest playing video on the page, in the page's own pixels
  const VIDEO_PROBE = `(() => {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      if (v.paused || v.ended || v.readyState < 2) continue;
      const r = v.getBoundingClientRect();
      const x = Math.max(0, r.left), y = Math.max(0, r.top);
      const w = Math.min(innerWidth, r.right) - x, h = Math.min(innerHeight, r.bottom) - y;
      if (w * h > area) { area = w * h; best = { x, y, width: w, height: h }; }
    }
    return area > 40000 ? best : null;
  })()`;
  async function videoRect(wv, zoom) {
    try {
      const r = await Promise.race([wv.executeJavaScript(VIDEO_PROBE), new Promise(res => setTimeout(() => res(null), 400))]);
      if (!r) return null;
      const z = zoom || 1;
      return { x: r.x * z, y: r.y * z, width: r.width * z, height: r.height * z };
    } catch (_) { return null; }
  }

  async function tick() {
    timer = 0;
    let wait = 1500;
    const wv = enabled() && !document.hidden ? activeWebview() : null;
    if (!wv) {
      setLit(false);
    } else if (!busy) {
      busy = true;
      try {
        const id = wv.getWebContentsId();
        // a playing video changes all the time; a still page rarely does
        let audible = false;
        try { audible = wv.isCurrentlyAudible(); } catch (_) {}
        const tab = tabs.find(t => t.id === activeTabId);
        // muted videos count too (autoplaying clips, GIF-like loops)
        const rect = await videoRect(wv, tab?.zoom);
        // never wait forever: a stuck call would stop the glow for good
        const s = await Promise.race([window.electronAPI.ambientSample(id, rect), new Promise(r => setTimeout(() => r(null), 2500))]);
        if (s && activeWebview() === wv) {
          const key = JSON.stringify(s);
          if (key !== lastKey) {
            lastKey = key;
            paint(s.top.map(c => glow(c, !!rect)), s.side.map(c => glow(c, !!rect)));
          }
          setLit(true);
        }
        wait = rect || audible ? 600 : 1500;
      } catch (_) {
        setLit(false);
      }
      busy = false;
    }
    if (!timer) timer = setTimeout(tick, wait);
  }

  // react straight away to a tab switch or a page load instead of waiting
  function soon(ms = 120) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(tick, ms);
  }
  window.ambientRefresh = soon;
  window.addEventListener('ww-power-save', () => soon(0));
  document.addEventListener('visibilitychange', () => soon(document.hidden ? 50 : 300));

  $('setting-ambient')?.addEventListener('change', e => {
    settings.ambient = e.target.checked;
    window.electronAPI.settingsSet(settings);
    soon(0);
  });
  (async () => {
    let saved = {};
    try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
    settings.ambient = saved.ambient !== false;
    if ($('setting-ambient')) $('setting-ambient').checked = settings.ambient;
    soon(800);
  })();
})();
