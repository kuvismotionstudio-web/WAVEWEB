// ===== WAVEWEB — page watching =====
// Select a fragment of a page (a price, a status, a headline) and choose
// "Watch this fragment": the browser re-reads it in the background (see
// src/watch.js) and says what it was and what it is now when it changes.
// Loaded after browser.js / tools.js and shares their globals.
'use strict';

(() => {
  const tr = (key, fb, args) => { const v = t(key, args); return v === key ? fb : v; };
  let list = [];

  // Runs inside the page: finds the element the selection sits in and a few
  // ways of finding it again later (stable attribute, id path, classes).
  const PICK = `(() => {
    const s = getSelection();
    if (!s || !s.rangeCount || !String(s).trim()) return null;
    let el = s.getRangeAt(0).commonAncestorContainer;
    if (el.nodeType !== 1) el = el.parentElement;
    if (!el) return null;
    const norm = e => (e.innerText || e.textContent || '').replace(/\\s+/g, ' ').trim();
    let text = norm(el);
    if (!text) return null;
    // wrappers that hold exactly the same text are the same fragment, and the outer ones tend to carry the stable names
    while (el.parentElement && el.parentElement !== document.body && norm(el.parentElement) === text) el = el.parentElement;
    if (el === document.body || el === document.documentElement || text.length > 3000) return { tooBig: true };
    const only = sel => { try { const f = document.querySelectorAll(sel); return f.length === 1 && f[0] === el; } catch (_) { return false; } };
    const out = [];
    for (const a of ['data-testid', 'data-test', 'data-qa', 'itemprop', 'data-price-type']) {
      const v = el.getAttribute(a);
      if (v && v.length < 60) { const sel = el.localName + '[' + a + '="' + CSS.escape(v) + '"]'; if (only(sel)) out.push(sel); }
    }
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && n !== document.documentElement; n = n.parentElement) {
      if (n.id && !/\\d{4,}/.test(n.id) && document.querySelectorAll('#' + CSS.escape(n.id)).length === 1) { parts.unshift('#' + CSS.escape(n.id)); break; }
      let i = 1;
      for (let p = n.previousElementSibling; p; p = p.previousElementSibling) if (p.localName === n.localName) i++;
      parts.unshift(n.localName + ':nth-of-type(' + i + ')');
    }
    const byPath = parts.join(' > ');
    if (only(byPath)) out.push(byPath);
    const cls = [...el.classList].filter(c => c.length < 40 && !/\\d{3,}/.test(c)).slice(0, 3);
    if (cls.length) { const sel = el.localName + cls.map(c => '.' + CSS.escape(c)).join(''); if (only(sel)) out.push(sel); }
    if (!out.length) return null;
    return { selectors: out.slice(0, 3), value: text.slice(0, 2000), title: document.title };
  })()`;

  async function watchSelection(wv, tab) {
    if (!wv || !tab || tab.incognito) { showToast(tr('watch.noIncognito', 'Obserwowanie nie działa w trybie incognito')); return; }
    let url = '';
    try { url = wv.getURL(); } catch (_) {}
    if (!/^https?:/i.test(url)) return;
    let picked = null;
    try { picked = await wv.executeJavaScript(PICK); } catch (_) {}
    if (!picked) { showToast(tr('watch.noSelection', 'Zaznacz na stronie fragment, który mam obserwować')); return; }
    if (picked.tooBig) { showToast(tr('watch.tooBig', 'To za duży kawałek strony. Zaznacz sam fragment, np. cenę albo status.')); return; }
    const res = await window.electronAPI.watchAdd({ url, title: picked.title || tab.title || '', favicon: tab.favicon || '', selectors: picked.selectors, value: picked.value });
    if (!res?.ok) { showToast(res?.error === 'full' ? tr('watch.full', 'Masz już maksymalną liczbę obserwowanych fragmentów (30)') : tr('watch.failed', 'Nie udało się zacząć obserwować tego fragmentu')); return; }
    list.unshift(res.watch);
    badge();
    const toast = showUpdateToast(`
      <div style="display:flex;align-items:center;gap:10px;width:100%;">
        <div class="ww-toast-icon">${wwSvg('eye')}</div>
        <div style="display:flex;flex-direction:column;flex:1;min-width:0;">
          <span style="font-weight:600;color:var(--text-1);font-size:13px;">${esc(tr('watch.added', 'Obserwuję ten fragment'))}</span>
          <span style="font-size:12px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:300px;">„${esc(short(picked.value, 60))}”</span>
        </div>
        <button class="watch-toast-btn">${esc(tr('watch.show', 'Pokaż'))}</button>
      </div>`, 7000);
    toast.querySelector('.watch-toast-btn').addEventListener('click', () => { closeToast(toast); openWatch(); });
    if (open) render();
  }
  window.watchSelection = watchSelection;

  window.electronAPI.on('watch-selection', webviewId => {
    let wv = null, tab = null;
    for (const x of tabs) {
      if (!x.webview) continue;
      try { if (x.webview.getWebContentsId() === webviewId) { wv = x.webview; tab = x; break; } } catch (_) {}
    }
    if (!wv) { tab = tabs.find(x => x.id === activeTabId); wv = tab?.webview; }
    watchSelection(wv, tab);
  });

  // ---------- helpers ----------
  const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  function ago(ts) {
    if (!ts) return '';
    const min = Math.round((Date.now() - ts) / 60000);
    if (min < 1) return tr('watch.justNow', 'przed chwilą');
    if (min < 60) return tr('watch.minAgo', '{n} min temu', { n: min });
    const h = Math.round(min / 60);
    if (h < 24) return tr('watch.hAgo', '{n} godz. temu', { n: h });
    const d = Math.round(h / 24);
    if (d < 14) return tp('watch.dAgo', d, { n: d });
    return new Date(ts).toLocaleDateString(LANG === 'en' ? 'en-GB' : LANG, { day: 'numeric', month: 'long' });
  }
  const unseen = () => list.filter(w => !w.seen).length;
  function badge() {
    const n = unseen();
    document.body.classList.toggle('watch-news', n > 0);
    const btn = $('btn-watch');
    if (!btn) return;
    let b = btn.querySelector('.watch-count');
    if (!b) { b = document.createElement('span'); b.className = 'watch-count'; btn.appendChild(b); }
    b.textContent = n || '';
    b.hidden = !n;
  }
  const INTERVALS = [[5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 h'], [360, '6 h'], [1440, '24 h']];

  // ---------- window ----------
  let root = null, body, open = false;

  function build() {
    root = document.createElement('div');
    root.id = 'watch';
    root.innerHTML = `
      <div class="mem-backdrop"></div>
      <div class="mem-card" role="dialog" aria-label="${esc(tr('watch.title', 'Obserwowane strony'))}">
        <div class="mem-top watch-top">
          ${wwSvg('eye')}
          <span class="watch-title"><b>${esc(tr('watch.title', 'Obserwowane strony'))}</b><small>${esc(tr('watch.sub', 'Sprawdzam zaznaczone fragmenty w tle i daję znać, gdy się zmienią'))}</small></span>
          <button class="mt-btn" data-act="check-all">${esc(tr('watch.checkAll', 'Sprawdź teraz'))}</button>
          <button class="mem-x" data-act="close" title="${esc(tr('mem.close', 'Zamknij (Esc)'))}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        </div>
        <div class="mem-list watch-list"></div>
      </div>`;
    const tb = $('titlebar')?.getBoundingClientRect();
    root.style.top = (tb ? Math.round(tb.bottom) : 0) + 'px';
    document.body.appendChild(root);
    body = root.querySelector('.watch-list');
    root.querySelector('.mem-backdrop').addEventListener('click', () => closeWatch());
    root.addEventListener('click', async e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      const row = e.target.closest('[data-id]');
      const w = row && list.find(x => x.id === row.dataset.id);
      if (act === 'close') { closeWatch(); return; }
      if (act === 'check-all') { list.forEach(x => { x._checking = true; }); render(); window.electronAPI.watchCheck(); return; }
      if (!w || e.target.closest('select')) return;
      if (act === 'check') { w._checking = true; render(); window.electronAPI.watchCheck(w.id); return; }
      if (act === 'remove') {
        await window.electronAPI.watchRemove(w.id);
        list = list.filter(x => x.id !== w.id);
        row.classList.add('gone');
        setTimeout(render, 170);
        badge();
        return;
      }
      // anything else on the row opens the page
      const have = tabs.find(x => !x.incognito && x.url && x.url.split('#')[0] === w.url.split('#')[0] && (typeof wsIsVisible !== 'function' || wsIsVisible(x)));
      closeWatch(true);
      if (have) switchTab(have.id); else createTab(w.url);
    });
    // a site icon that does not load becomes the plain globe
    root.addEventListener('error', e => {
      const img = e.target;
      if (img?.tagName === 'IMG' && !img.dataset.fb) { img.dataset.fb = '1'; img.src = defaultFavicon(); }
    }, true);
    root.addEventListener('change', async e => {
      const row = e.target.closest('[data-id]');
      const w = row && list.find(x => x.id === row.dataset.id);
      if (!w || !e.target.matches('select')) return;
      w.intervalMin = +e.target.value;
      window.electronAPI.watchUpdate(w.id, { intervalMin: w.intervalMin });
    });
  }

  function render() {
    if (!root) return;
    if (!list.length) {
      body.innerHTML = `<div class="mem-empty">
        <b>${esc(tr('watch.emptyTitle', 'Nic jeszcze nie obserwujesz'))}</b>
        <span>${esc(tr('watch.emptySub', 'Zaznacz na dowolnej stronie fragment, np. cenę, dostępność albo status przesyłki, i wybierz „Obserwuj”. Dam znać, gdy się zmieni.'))}</span></div>`;
      return;
    }
    body.innerHTML = list.map(w => {
      const host = getHost(w.url).replace(/^www\./, '');
      const changed = !!w.changedAt && !!w.prev;
      let state;
      if (w.error === 'missing') state = `<span class="watch-err">${esc(tr('watch.errMissing', 'Nie znajduję już tego fragmentu. Strona mogła zmienić układ.'))}</span>`;
      else if (w.error === 'load') state = `<span class="watch-err">${esc(tr('watch.errLoad', 'Ostatnio nie udało się wczytać strony. Spróbuję ponownie.'))}</span>`;
      else state = '';
      return `
      <div class="watch-row${w.seen ? '' : ' fresh'}" data-id="${esc(w.id)}">
        <img class="watch-fav" src="${esc(w.favicon || defaultFavicon())}" alt="" draggable="false" />
        <span class="watch-main">
          <b>${esc(w.title || host)}</b>
          <small>${esc(host)} · ${w._checking ? esc(tr('watch.checking', 'sprawdzam…')) : esc(tr('watch.checked', 'sprawdzono {t}', { t: ago(w.checkedAt) }))}</small>
          ${changed
            ? `<span class="watch-diff"><s title="${esc(tr('watch.was', 'Było'))}">${esc(short(w.prev, 110))}</s><i>→</i><em title="${esc(tr('watch.is', 'Jest'))}">${esc(short(w.value, 110))}</em></span>
               <small class="watch-when">${esc(tr('watch.changedAgo', 'zmiana {t}', { t: ago(w.changedAt) }))}</small>`
            : `<span class="watch-diff"><span>${esc(short(w.value, 160))}</span></span>
               <small class="watch-when">${esc(tr('watch.sameSince', 'bez zmian od: {t}', { t: ago(w.createdAt) }))}</small>`}
          ${state}
        </span>
        <span class="watch-side">
          <select title="${esc(tr('watch.every', 'Jak często sprawdzać'))}">${INTERVALS.map(([v, l]) => `<option value="${v}"${v === (w.intervalMin || 30) ? ' selected' : ''}>${esc(tr('watch.everyN', 'co {t}', { t: l }))}</option>`).join('')}</select>
          <button data-act="check" title="${esc(tr('watch.checkOne', 'Sprawdź teraz'))}">${wwSvg('reload')}</button>
          <button data-act="remove" title="${esc(tr('watch.remove', 'Przestań obserwować'))}">${wwSvg('trash')}</button>
        </span>
      </div>`;
    }).join('');
  }

  async function openWatch() {
    if (typeof closeCanvas === 'function') closeCanvas(true);
    if (typeof closeMemory === 'function') closeMemory(true);
    if (!root) build();
    open = true;
    root.classList.remove('closing');
    root.classList.add('show');
    document.body.classList.add('mem-open');
    list = await window.electronAPI.watchList();
    render();
  }
  function closeWatch(instant) {
    if (!open) return;
    open = false;
    document.body.classList.remove('mem-open');
    root.classList.add('closing');
    setTimeout(() => root.classList.remove('show', 'closing'), instant ? 0 : 170);
    // what was on screen has been seen
    if (unseen()) { list.forEach(w => { w.seen = true; }); window.electronAPI.watchSeenAll(); badge(); }
  }
  window.openWatch = openWatch;
  window.closeWatch = closeWatch;

  // Built once and kept, so after a language change it is put together again
  window.addEventListener('i18n-applied', () => { if (root && !open) { root.remove(); root = null; } });

  document.addEventListener('keydown', e => {
    if (open && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeWatch(); }
  }, true);

  // ---------- news from the background checks ----------
  function merge(w) {
    const at = list.findIndex(x => x.id === w.id);
    if (at >= 0) list[at] = w; else list.unshift(w);
    badge();
    if (open) render();
  }
  window.electronAPI.on('watch-checked', merge);
  window.electronAPI.on('watch-changed', w => {
    merge(w);
    const host = getHost(w.url).replace(/^www\./, '');
    const toast = showUpdateToast(`
      <div style="display:flex;align-items:center;gap:10px;width:100%;">
        <div class="ww-toast-icon">${wwSvg('eye')}</div>
        <div style="display:flex;flex-direction:column;flex:1;min-width:0;gap:2px;">
          <span style="font-weight:600;color:var(--text-1);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:320px;">${esc(tr('watch.changedTitle', 'Zmiana: {site}', { site: short(w.title || host, 40) }))}</span>
          <span class="watch-diff small"><s>${esc(short(w.prev, 36))}</s><i>→</i><em>${esc(short(w.value, 36))}</em></span>
        </div>
        <button class="watch-toast-btn">${esc(tr('watch.show', 'Pokaż'))}</button>
      </div>`, 15000);
    toast.querySelector('.watch-toast-btn').addEventListener('click', () => { closeToast(toast); openWatch(); });
    // the system notification only matters when the browser is not in front
    if (!document.hasFocus()) {
      window.electronAPI.watchNotify({
        id: w.id,
        title: tr('watch.changedTitle', 'Zmiana: {site}', { site: short(w.title || host, 60) }),
        body: `${tr('watch.was', 'Było')}: ${short(w.prev, 110)}\n${tr('watch.is', 'Jest')}: ${short(w.value, 110)}`,
      });
    }
  });
  window.electronAPI.on('watch-open', () => openWatch());

  // ---------- entry points ----------
  $('btn-watch')?.addEventListener('click', () => openWatch());
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({ get name() { return tr('watch.title', 'Obserwowane strony'); }, get desc() { return tr('watch.cmdDesc', 'Fragmenty stron, których zmian pilnuję'); }, icon: '👁', action: () => openWatch(), get cat() { return t('cmd.cat.features'); } });
    CMD_COMMANDS.push({ get name() { return tr('watch.cmdAdd', 'Obserwuj zaznaczony fragment'); }, get desc() { return tr('watch.cmdAddDesc', 'Daj znać, gdy zaznaczony tekst na stronie się zmieni'); }, icon: '👁', action: () => { const tab = tabs.find(x => x.id === activeTabId); watchSelection(tab?.webview, tab); }, get cat() { return t('cmd.cat.features'); } });
  }
  window.electronAPI.watchList().then(l => { list = l || []; badge(); });
})();
