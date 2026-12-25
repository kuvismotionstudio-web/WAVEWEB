// ===== WAVEWEB — a site as an app =====
// Puts a shortcut with the site's own icon on the Desktop (and, if wanted, in
// the Start menu). The shortcut opens the site in a window of its own, without
// the browser's bars; logins are shared with the browser. The list of such
// apps is kept in the settings (settings.siteApps); the shortcut and icon
// files are made by src/site-apps.js. Windows only.
// Loaded after browser.js and shares its globals (tabs, settings, t ...).
'use strict';

const wwSiteApps = (function () {
  const api = window.electronAPI;
  const byId = id => document.getElementById(id);
  const MAX = 30;
  let supported = false;

  function tr(key, fallback, args) {
    const full = 'sapp.' + key;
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
  const isWeb = url => /^https?:\/\//i.test(url || '');
  const hostOf = url => { try { return new URL(url).host; } catch (_) { return ''; } };
  // What the settings hold, checked: the file can be edited by hand
  function list() {
    const raw = settings && Array.isArray(settings.siteApps) ? settings.siteApps : [];
    return raw.filter(a => a && typeof a === 'object' && /^[a-f0-9]{10}$/.test(a.id || '') && isWeb(a.url) && typeof a.name === 'string' && a.name)
      .map(a => ({ id: a.id, name: a.name.slice(0, 60), url: a.url, links: Array.isArray(a.links) ? a.links.filter(x => typeof x === 'string').slice(0, 8) : [] }))
      .slice(0, MAX);
  }
  function saveList(next) {
    settings.siteApps = next;
    return api.settingsSet(settings);
  }

  // ---------- the icon ----------
  const SIZE = 256;
  const loadImage = src => new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  function tile(ctx, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(8, 8, SIZE - 16, SIZE - 16, 54);
    ctx.fill();
  }
  function fromImage(img) {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const w = img.naturalWidth || SIZE, h = img.naturalHeight || SIZE;
    // a large icon fills the picture; a small one sits on a tile instead of
    // being blown up to four times its size
    const big = Math.max(w, h) >= 120 || !img.naturalWidth;
    if (!big) tile(ctx, '#ffffff');
    const box = big ? SIZE : 144;
    const k = Math.min(box / w, box / h);
    ctx.drawImage(img, (SIZE - w * k) / 2, (SIZE - h * k) / 2, w * k, h * k);
    return c.toDataURL('image/png');
  }
  function fromLetter(name) {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const ctx = c.getContext('2d');
    tile(ctx, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff1a35');
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 136px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((name.trim().charAt(0) || 'W').toUpperCase(), SIZE / 2, SIZE / 2 + 8);
    return c.toDataURL('image/png');
  }
  // The page's own icons, the largest it declares first
  const ICONS = `(() => [...document.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="apple-touch-icon-precomposed"], link[rel~="icon"]')]
    .map(l => ({ href: l.href, size: Math.max(/apple/i.test(l.rel) ? 180 : 0, ...String(l.getAttribute('sizes') || '').split(/\\s+/).map(s => parseInt(s, 10) || 0)) }))
    .sort((a, b) => b.size - a.size).slice(0, 4).map(x => x.href))()`;
  async function makeIcon(tab, name) {
    let urls = [];
    try {
      const got = await Promise.race([tab.webview.executeJavaScript(ICONS), new Promise(res => setTimeout(() => res(null), 1500))]);
      if (Array.isArray(got)) urls = got.filter(u => typeof u === 'string' && u.length <= 2000 && (isWeb(u) || u.startsWith('data:image/')));
    } catch (_) {}
    if (typeof tab.favicon === 'string' && tab.favicon) urls.push(tab.favicon);
    try { urls.push(new URL('/favicon.ico', tab.url).href); } catch (_) {}
    for (const url of [...new Set(urls)].slice(0, 5)) {
      try {
        const data = url.startsWith('data:image/') ? url : await api.faviconData(url);
        const img = data ? await loadImage(data) : null;
        if (img) return fromImage(img);
      } catch (_) {}
    }
    return fromLetter(name);
  }

  // ---------- the window "install as an app" ----------
  async function install() {
    const tab = tabs.find(x => x.id === activeTabId);
    if (!supported) { showToast(tr('winOnly', 'Strony jako aplikacje działają tylko w Windows.')); return; }
    if (!tab || !tab.webview || !isWeb(tab.url)) { showToast(tr('needPage', 'Otwórz najpierw stronę, którą chcesz mieć jako aplikację.')); return; }
    if (tab.incognito) { showToast(tr('noIncog', 'Strony z karty incognito nie da się zainstalować jako aplikacji.')); return; }
    if (list().length >= MAX) { showToast(tr('full', 'To już {n} aplikacji: usuń którąś w ustawieniach.', { n: MAX })); return; }

    byId('sapp-modal')?.remove();
    const overlay = el('div', 'ww-modal');
    overlay.id = 'sapp-modal';
    const card = el('div', 'ww-modal-card sapp-card');
    const close = () => overlay.remove();
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    const head = el('div', 'ww-modal-head');
    const x = el('button', 'ww-modal-x', '✕');
    x.type = 'button';
    x.addEventListener('click', close);
    head.append(el('div', 'ww-modal-title', tr('title', 'Strona jako aplikacja')), x);

    const url = tab.url;
    const start = ((tab.title || '').trim() || hostOf(url)).slice(0, 60);
    const top = el('div', 'sapp-top');
    const pic = el('img', 'sapp-icon');
    pic.alt = '';
    pic.draggable = false;
    const name = el('input', 'ws-input sapp-name');
    name.type = 'text';
    name.maxLength = 60;
    name.value = start;
    name.setAttribute('aria-label', tr('name', 'Nazwa aplikacji'));
    name.addEventListener('keydown', e => e.stopPropagation());
    const right = el('div', 'sapp-right');
    right.append(name, el('div', 'sapp-url', url));
    top.append(pic, right);

    const check = (text, on) => {
      const label = el('label', 'sapp-check');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = on;
      label.append(box, el('span', '', text));
      return [label, box];
    };
    const [deskRow, desk] = check(tr('desktop', 'Skrót na pulpicie'), true);
    const [startRow, startMenu] = check(tr('startMenu', 'Skrót w menu Start'), false);
    const hint = el('div', 'imp-hint sapp-hint', tr('hint', 'Skrót otwiera tę stronę we własnym oknie, bez pasków przeglądarki, z własną ikoną na pasku zadań. Logowania są wspólne z przeglądarką. Okno działa razem z WAVEWEB: uruchomione ze skrótu włącza przeglądarkę zminimalizowaną, a zamknięcie przeglądarki zamyka też okna aplikacji.'));
    const note = el('div', 'usage-note');
    note.setAttribute('role', 'status');
    const go = el('button', 'ww-btn-accent imp-run', tr('create', 'Utwórz aplikację'));
    go.type = 'button';
    card.append(head, top, deskRow, startRow, hint, note, go);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    overlay.tabIndex = -1;
    name.focus();
    name.select();

    let icon = '';
    makeIcon(tab, start).then(data => { icon = data; if (overlay.isConnected) pic.src = data; });

    go.addEventListener('click', async () => {
      const title = name.value.replace(/\s+/g, ' ').trim();
      if (!title) { note.textContent = tr('needName', 'Wpisz nazwę aplikacji.'); name.focus(); return; }
      if (!desk.checked && !startMenu.checked) { note.textContent = tr('needPlace', 'Zaznacz, gdzie ma się pojawić skrót.'); return; }
      go.disabled = true;
      if (!icon) icon = fromLetter(title);
      let made = null;
      try { made = await api.siteAppCreate({ name: title, url, icon, desktop: desk.checked, start: startMenu.checked }); } catch (_) {}
      if (!made || !made.ok) {
        go.disabled = false;
        note.textContent = tr('fail', 'Nie udało się utworzyć skrótu. Sprawdź, czy można zapisywać na pulpicie.');
        return;
      }
      await saveList(list().concat([{ id: made.id, name: made.name, url: made.url, links: made.links, at: Date.now() }]));
      close();
      buildSettings();
      showToast(tr('made', 'Gotowe: „{name}” ma swój skrót. Otwieram okno aplikacji.', { name: made.name }), 4000);
      api.siteAppOpen(made.id);
    });
  }

  async function remove(id) {
    const entry = list().find(a => a.id === id);
    if (!entry) return;
    try { await api.siteAppRemove({ id, links: entry.links }); } catch (_) {}
    await saveList(list().filter(a => a.id !== id));
    buildSettings();
    showToast(tr('removed', 'Usunięto aplikację „{name}” i jej skróty.', { name: entry.name }));
  }

  // ---------- the list in settings ----------
  function buildSettings() {
    const host = byId('settings-content');
    if (!host) return;
    host.querySelectorAll('.sapp-section').forEach(node => node.remove());
    if (!supported) return;
    const general = [...host.querySelectorAll('.settings-section[data-category="general"]:not(.sapp-section)')].pop();
    if (!general) return;
    const section = el('div', 'settings-section sapp-section');
    section.dataset.category = 'general';
    section.append(el('div', 'settings-section-title', tr('section', 'Strony jako aplikacje')));
    const active = document.querySelector('.set-cat.active');
    if (active && active.dataset.cat !== 'general' && active.dataset.cat !== 'all') section.classList.add('hidden-by-cat');
    const apps = list();
    section.append(el('div', 'sapp-sub', apps.length
      ? tr('sectionSub', 'Każda z nich ma swój skrót i otwiera się we własnym oknie.')
      : tr('sectionEmpty', 'Żadnej jeszcze nie ma. Otwórz stronę i wybierz w menu „Strona jako aplikacja”, żeby dostała skrót z własną ikoną i własne okno.')));
    apps.forEach(a => {
      const row = el('div', 'sapp-row');
      const mid = el('div', 'sapp-mid');
      mid.append(el('span', '', a.name), el('small', '', hostOf(a.url)));
      const openBtn = el('button', 'ww-btn sapp-btn', tr('open', 'Otwórz'));
      const delBtn = el('button', 'ww-btn sapp-btn', tr('remove', 'Usuń'));
      openBtn.type = delBtn.type = 'button';
      openBtn.addEventListener('click', async () => { if (!(await api.siteAppOpen(a.id))) showToast(tr('openFail', 'Nie udało się otworzyć okna aplikacji.')); });
      let armed = false;
      delBtn.addEventListener('click', () => {
        if (!armed) { armed = true; delBtn.textContent = tr('removeSure', 'Na pewno?'); setTimeout(() => { if (delBtn.isConnected) { armed = false; delBtn.textContent = tr('remove', 'Usuń'); } }, 3500); return; }
        remove(a.id);
      });
      row.append(el('span', 'usage-tile', a.name.charAt(0).toUpperCase()), mid, openBtn, delBtn);
      section.append(row);
    });
    const add = el('button', 'ww-btn sapp-add', tr('addOpen', 'Zainstaluj otwartą stronę…'));
    add.type = 'button';
    add.addEventListener('click', install);
    section.append(add);
    general.insertAdjacentElement('afterend', section);
  }

  // ---------- start ----------
  const btn = byId('btn-siteapp');
  if (btn) { btn.hidden = true; btn.addEventListener('click', install); }
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({
      get name() { return tr('title', 'Strona jako aplikacja'); },
      get desc() { return tr('cmdDesc', 'Skrót na pulpicie, który otwiera tę stronę we własnym oknie'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '🗔', action: install,
    });
  }
  api.siteAppInfo().then(info => {
    supported = !!(info && info.supported);
    if (btn) btn.hidden = !supported;
    buildSettings();
  }).catch(() => {});
  window.addEventListener('i18n-applied', buildSettings);

  return { install, remove, list, _makeIcon: makeIcon, _build: buildSettings };
})();
