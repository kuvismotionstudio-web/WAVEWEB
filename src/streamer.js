// ===== Streamer mode: e-mail addresses on pages are covered =====
// While the mode is on (renderer/streamer.js), every page and every frame in
// it gets a small helper that finds e-mail addresses in the text and paints a
// bar over them; fields holding an address show dots instead. The text of the
// page is not changed: the bar is a highlight laid over it (the same mechanism
// a page uses to mark search results), so the site keeps working as before.
// Text inside closed parts of a page (shadow DOM) is not reached.
'use strict';

const ON = `(() => {
  if (window.__wwStreamer) { window.__wwStreamer.on(); return; }
  const MAIL = /[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,190}\\.[A-Z]{2,24}/gi;
  const NAME = 'ww-streamer-mail';
  let active = false, timer = 0, mo = null, sheet = null;
  function style() {
    try {
      if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync('::highlight(' + NAME + '){color:transparent;background-color:#7d7d86;text-shadow:none}input[data-ww-streamer]{-webkit-text-security:disc !important}'); }
      const has = document.adoptedStyleSheets.includes(sheet);
      if (active && !has) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      if (!active && has) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet);
    } catch (_) {}
  }
  function scan() {
    timer = 0;
    if (!active || !window.Highlight || !CSS.highlights || !document.documentElement) return;
    style();
    const ranges = [];
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    let node, seen = 0;
    while ((node = walker.nextNode()) && seen < 60000 && ranges.length < 2000) {
      seen++;
      const txt = node.nodeValue;
      if (!txt || txt.length < 6 || txt.indexOf('@') < 1) continue;
      MAIL.lastIndex = 0;
      let m;
      while ((m = MAIL.exec(txt))) { const r = new Range(); r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length); ranges.push(r); }
    }
    if (ranges.length) CSS.highlights.set(NAME, new Highlight(...ranges)); else CSS.highlights.delete(NAME);
    for (const f of document.querySelectorAll('input')) {
      const kind = (f.getAttribute('type') || 'text').toLowerCase();
      MAIL.lastIndex = 0;
      const hide = kind === 'email' ? !!f.value : (kind === 'text' || kind === 'search') && MAIL.test(f.value || '');
      if (hide !== f.hasAttribute('data-ww-streamer')) { if (hide) f.setAttribute('data-ww-streamer', ''); else f.removeAttribute('data-ww-streamer'); }
    }
  }
  const later = () => { if (active && !timer) timer = setTimeout(scan, 350); };
  window.__wwStreamer = {
    on() {
      if (active) { later(); return; }
      active = true;
      if (!mo) mo = new MutationObserver(list => { if (list.some(m => m.type !== 'attributes' || m.attributeName !== 'data-ww-streamer')) later(); });
      mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
      document.addEventListener('input', later, true);
      scan();
    },
    off() {
      active = false;
      clearTimeout(timer);
      timer = 0;
      if (mo) mo.disconnect();
      document.removeEventListener('input', later, true);
      try { CSS.highlights.delete(NAME); } catch (_) {}
      document.querySelectorAll('input[data-ww-streamer]').forEach(f => f.removeAttribute('data-ww-streamer'));
      style();
    },
  };
  window.__wwStreamer.on();
})()`;
const OFF = 'window.__wwStreamer && window.__wwStreamer.off()';

function setup({ ipcMain, app, webContents, webFrameMain, getMainWindow }) {
  let on = false;
  const mine = wc => {
    const main = getMainWindow();
    try { return !!main && !main.isDestroyed() && !wc.isDestroyed() && wc.getType() === 'webview' && wc.hostWebContents === main.webContents; } catch (_) { return false; }
  };
  const fits = frame => { try { return !frame.isDestroyed() && /^(https?|file|blob|about|data):/i.test(frame.url || 'about:blank'); } catch (_) { return false; } };
  const apply = frame => { if (fits(frame)) frame.executeJavaScript(on ? ON : OFF).catch(() => {}); };
  function applyAll() {
    for (const wc of webContents.getAllWebContents()) {
      if (!mine(wc)) continue;
      let frames = [];
      try { frames = wc.mainFrame.framesInSubtree.slice(0, 60); } catch (_) {}
      frames.forEach(apply);
    }
  }
  ipcMain.handle('streamer-set', (e, want) => {
    const main = getMainWindow();
    if (!main || main.isDestroyed() || e.sender !== main.webContents) return false;
    on = want === true;
    applyAll();
    return on;
  });
  // pages and frames loaded while the mode is on
  app.on('web-contents-created', (_e, wc) => {
    wc.on('did-frame-finish-load', (_ev, _isMain, processId, routingId) => {
      if (!on || !mine(wc)) return;
      try { const frame = webFrameMain.fromId(processId, routingId); if (frame) apply(frame); } catch (_) {}
    });
    wc.on('dom-ready', () => { if (on && mine(wc)) { try { apply(wc.mainFrame); } catch (_) {} } });
  });
}

module.exports = { setup };
