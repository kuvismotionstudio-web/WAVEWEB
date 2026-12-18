// ===== WAVEWEB — page shortcuts, workspaces, site info & permissions,
//       privacy report, import from other browsers =====
// Loaded after browser.js / features.js and shares their globals.
'use strict';

/* ============================================================
   SHORTCUTS PRESSED INSIDE A PAGE
   The main process intercepts them (a focused page swallows key
   events) and they are replayed here through the normal handlers.
   ============================================================ */
window.electronAPI.on('webview-shortcut', k => {
  // The Ctrl+Tab switcher commits when Ctrl is released, and a key release
  // inside a page is never reported — so from a page, Ctrl+Tab steps straight
  // to the next (Shift: previous) tab of the workspace instead.
  if (k.key === 'Tab') {
    const list = wsVisibleTabs();
    const at = list.findIndex(tab => tab.id === activeTabId);
    if (list.length > 1 && at >= 0) switchTab(list[(at + (k.shift ? -1 : 1) + list.length) % list.length].id);
    return;
  }
  document.dispatchEvent(new KeyboardEvent('keydown', {
    key: k.key, code: k.code,
    ctrlKey: !!k.ctrl, metaKey: !!k.meta, shiftKey: !!k.shift, altKey: !!k.alt,
    bubbles: true, cancelable: true,
  }));
});

/* ============================================================
   SMALL POPOVER HELPER
   One popover at a time; closes on outside click, Escape, or
   when focus goes into a webview (which never reports clicks).
   ============================================================ */
let _wwPop = null;
function wwPopClose() {
  if (!_wwPop) return;
  _wwPop.el.remove();
  document.removeEventListener('mousedown', _wwPop.outside, true);
  _wwPop = null;
}
function wwPopOpen(id, anchor, build, align = 'left') {
  const reopen = !_wwPop || _wwPop.el.id !== id;
  wwPopClose();
  if (!reopen) return null;
  const el = document.createElement('div');
  el.id = id;
  el.className = 'ww-pop';
  build(el);
  document.body.appendChild(el);
  const a = anchor.getBoundingClientRect();
  const w = el.getBoundingClientRect().width;
  const left = align === 'right' ? a.right - w : a.left;
  el.style.left = Math.round(Math.max(8, Math.min(left, window.innerWidth - w - 8))) + 'px';
  el.style.top = Math.round(a.bottom + 8) + 'px';
  const outside = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) wwPopClose(); };
  document.addEventListener('mousedown', outside, true);
  _wwPop = { el, outside };
  return el;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') wwPopClose(); });
window.addEventListener('blur', wwPopClose);

// Replacement for window.prompt(), which Electron does not implement.
// Resolves with the entered text, or null when cancelled.
function wwPrompt(message, value = '') {
  return new Promise(resolve => {
    const overlay = wwEl('div', 'ww-modal');
    const card = wwEl('form', 'ww-modal-card ww-prompt');
    const input = wwEl('input', 'ws-input');
    input.value = value;
    input.maxLength = 80;
    const cancel = wwEl('button', 'ww-btn', t('common.cancel'));
    cancel.type = 'button';
    const ok = wwEl('button', 'ww-btn-accent', t('common.ok'));
    ok.type = 'submit';
    const buttons = wwEl('div', 'ww-prompt-btns');
    buttons.append(cancel, ok);
    card.append(wwEl('div', 'ww-modal-title', message), input, buttons);
    overlay.appendChild(card);
    const done = result => { overlay.remove(); resolve(result); };
    card.addEventListener('submit', e => { e.preventDefault(); done(input.value.trim()); });
    cancel.addEventListener('click', () => done(null));
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) done(null); });
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); e.stopPropagation(); });
    document.body.appendChild(overlay);
    input.focus();
    input.select();
  });
}

function wwEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

/* ============================================================
   WORKSPACES
   Every tab belongs to one workspace; only the active
   workspace's tabs are on the tab bar.
   ============================================================ */
const WS_COLORS = ['#ff1a35', '#00a8ff', '#00d4a0', '#ffcc00', '#cc44ff', '#ff8800'];
const ws = { list: [{ id: 'default', name: 'Główna', color: WS_COLORS[0] }], active: 'default', last: {} };
let _wsForce = null;

const wsNewTabId = () => _wsForce || ws.active;
const wsIsVisible = tab => tab.ws === ws.active;
const wsVisibleTabs = () => tabs.filter(wsIsVisible);
const wsTabsLike = tab => tabs.filter(other => other.ws === tab.ws);

function wsSave() {
  settings.workspaces = ws.list;
  settings.activeWorkspace = ws.active;
  window.electronAPI.settingsSet(settings);
}

function wsApply() {
  tabs.forEach(tab => {
    document.querySelector(`.tab[data-tab-id="${CSS.escape(tab.id)}"]`)?.classList.toggle('ws-hidden', !wsIsVisible(tab));
  });
  const current = ws.list.find(item => item.id === ws.active) || ws.list[0];
  const btn = $('ws-switcher');
  if (btn) {
    btn.style.setProperty('--ws-color', current.color);
    btn.querySelector('.ws-name').textContent = current.name;
  }
  updateTabGroups();
  // a workspace may have a theme and an accent of its own
  if (typeof wwDaily !== 'undefined') wwDaily.wsLookApply();
}

// Called by switchTab(): showing a tab from another workspace moves there.
function wsOnSwitchTab(tab) {
  if (!ws.list.some(item => item.id === tab.ws)) tab.ws = ws.active;
  if (tab.ws !== ws.active) { ws.active = tab.ws; wsSave(); }
  ws.last[tab.ws] = tab.id;
  wsApply();
}

function wsSwitch(id) {
  if (id === ws.active || !ws.list.some(item => item.id === id)) return;
  ws.active = id;
  wsSave();
  const target = tabs.find(tab => tab.id === ws.last[id] && tab.ws === id) || tabs.find(tab => tab.ws === id);
  if (target) switchTab(target.id);
  else createTab();
}

function wsCreate(name) {
  name = (name || '').trim().slice(0, 24);
  if (!name) return;
  const used = ws.list.map(item => item.color);
  const color = WS_COLORS.find(c => !used.includes(c)) || WS_COLORS[ws.list.length % WS_COLORS.length];
  const id = 'w' + Date.now().toString(36);
  ws.list.push({ id, name, color });
  wsSwitch(id);
}

function wsRename(id, name) {
  name = (name || '').trim().slice(0, 24);
  const item = ws.list.find(entry => entry.id === id);
  if (!item || !name) return;
  item.name = name;
  wsSave();
  wsApply();
}

// Deleting a workspace keeps its tabs: they move to the first remaining one.
function wsDelete(id) {
  if (ws.list.length < 2) return;
  ws.list = ws.list.filter(item => item.id !== id);
  const home = ws.list[0].id;
  tabs.forEach(tab => { if (tab.ws === id) tab.ws = home; });
  delete ws.last[id];
  if (ws.active === id) ws.active = home;
  wsSave();
  wsApply();
}

function wsRestoreTab(entry) {
  _wsForce = entry && ws.list.some(item => item.id === entry.ws) ? entry.ws : null;
  let id;
  try { id = createTab(entry.url); } finally { _wsForce = null; }
  // a saved tab returns to its group and to its place on the Wave Canvas board
  const tab = tabs.find(x => x.id === id);
  if (tab && entry) {
    if (entry.group && /^#[0-9a-f]{6}$/i.test(entry.groupColor || '')) { tab.group = String(entry.group).slice(0, 40); setGroupColor(id, entry.groupColor); }
    if (Array.isArray(entry.pos) && Number.isFinite(entry.pos[0]) && Number.isFinite(entry.pos[1])) tab.canvasPos = { x: entry.pos[0], y: entry.pos[1] };
  }
  return id;
}

function wsMenu() {
  const pop = wwPopOpen('ws-menu', $('ws-switcher'), el => {
    el.appendChild(wwEl('div', 'ww-pop-title', t('ws.title')));
    const list = wwEl('div', 'ws-list');
    ws.list.forEach(item => {
      const row = wwEl('div', 'ws-row' + (item.id === ws.active ? ' active' : ''));
      const dot = wwEl('span', 'ws-dot');
      dot.style.background = item.color;
      dot.style.boxShadow = `0 0 10px ${item.color}`;
      const name = wwEl('span', 'ws-row-name', item.name);
      const count = wwEl('span', 'ws-count', String(tabs.filter(tab => tab.ws === item.id).length));
      const paint = wwEl('button', 'ws-act' + (item.look ? ' ws-act-on' : ''), '◐');
      paint.title = t('daily.wsLookTip');
      paint.hidden = typeof wwDaily === 'undefined';
      paint.addEventListener('click', e => { e.stopPropagation(); wwDaily.wsLookEdit(item, $('ws-switcher')); });
      const edit = wwEl('button', 'ws-act', '✎');
      edit.title = t('ws.rename');
      const del = wwEl('button', 'ws-act', '✕');
      del.title = t('ws.delete');
      del.hidden = ws.list.length < 2;
      row.append(dot, name, count, paint, edit, del);
      row.addEventListener('click', () => { wwPopClose(); wsSwitch(item.id); });
      edit.addEventListener('click', e => {
        e.stopPropagation();
        const input = wwEl('input', 'ws-input');
        input.value = item.name;
        input.maxLength = 24;
        name.replaceWith(input);
        input.focus();
        input.select();
        input.addEventListener('click', ev => ev.stopPropagation());
        input.addEventListener('keydown', ev => {
          if (ev.key === 'Enter') { wsRename(item.id, input.value); wwPopClose(); wsMenu(); }
          ev.stopPropagation();
        });
      });
      del.addEventListener('click', e => { e.stopPropagation(); wsDelete(item.id); wwPopClose(); wsMenu(); });
      list.appendChild(row);
    });
    el.appendChild(list);
    const form = wwEl('form', 'ws-new');
    const input = wwEl('input', 'ws-input');
    input.placeholder = t('ws.newPh');
    input.maxLength = 24;
    const add = wwEl('button', 'ww-btn-accent', '+');
    add.type = 'submit';
    form.append(input, add);
    form.addEventListener('submit', e => { e.preventDefault(); if (input.value.trim()) { wwPopClose(); wsCreate(input.value); } });
    input.addEventListener('keydown', e => e.stopPropagation());
    el.appendChild(form);
  });
  return pop;
}
$('ws-switcher')?.addEventListener('click', wsMenu);

/* ============================================================
   SITE INFO + PERMISSIONS (click on the padlock)
   ============================================================ */
const PERM_KINDS = ['camera', 'microphone', 'geolocation', 'notifications'];

function siteActiveUrl() {
  const tab = tabs.find(candidate => candidate.id === activeTabId);
  return tab && tab.webview && /^https?:/i.test(tab.url || '') ? tab.url : '';
}

async function siteInfoOpen() {
  const url = siteActiveUrl();
  if (!url) { wwPopClose(); return; }
  if (_wwPop && _wwPop.el.id === 'site-info') { wwPopClose(); return; }
  const [perms, site] = await Promise.all([
    window.electronAPI.sitePermissionsGet(url),
    window.electronAPI.privacySite(url),
  ]);
  const incognito = !!tabs.find(candidate => candidate.id === activeTabId)?.incognito;
  wwPopOpen('site-info', $('url-bar-wrapper'), el => {
    const host = getHost(url);
    const state = detectPhishing(url) ? 'bad' : url.startsWith('https://') ? 'ok' : 'warn';
    const head = wwEl('div', 'si-head si-' + state);
    head.append(wwEl('span', 'si-state-dot'), wwEl('div', 'si-host', host));
    el.appendChild(head);
    el.appendChild(wwEl('div', 'si-state', t('site.state_' + state)));

    const priv = wwEl('div', 'si-block');
    const row = wwEl('div', 'si-big');
    row.append(wwEl('span', 'si-big-num', String(site.total)), wwEl('span', 'si-big-label', t('site.blocked7')));
    priv.appendChild(row);
    site.trackers.forEach(item => {
      const line = wwEl('div', 'si-line');
      line.append(wwEl('span', 'si-line-name', item.host), wwEl('span', 'si-line-num', String(item.count)));
      priv.appendChild(line);
    });
    el.appendChild(priv);

    const block = wwEl('div', 'si-block');
    block.appendChild(wwEl('div', 'si-sub', t('site.permissions')));
    PERM_KINDS.forEach(kind => {
      const line = wwEl('label', 'si-perm');
      line.appendChild(wwEl('span', '', t('perm.' + kind)));
      const select = wwEl('select', 'settings-select');
      ['ask', 'allow', 'block'].forEach(value => {
        const option = wwEl('option', '', t('perm.' + value));
        option.value = value;
        select.appendChild(option);
      });
      select.value = perms[kind] || 'ask';
      // A private tab must not write the visited site to disk
      select.disabled = incognito;
      select.addEventListener('change', () => window.electronAPI.sitePermissionsSet(url, kind, select.value));
      line.appendChild(select);
      block.appendChild(line);
    });
    el.appendChild(block);

    // Fingerprinting protection can break the odd site: allow turning it off per site
    if (settings.fpProtect !== false) {
      const fpLine = wwEl('div', 'si-perm si-toggle');
      fpLine.appendChild(wwEl('span', '', t('site.fpProtect')));
      const toggle = wwEl('label', 'toggle');
      const input = wwEl('input');
      input.type = 'checkbox';
      const exceptions = Array.isArray(settings.fpExceptions) ? settings.fpExceptions : [];
      input.checked = !exceptions.includes(host);
      input.addEventListener('change', () => {
        const list = (Array.isArray(settings.fpExceptions) ? settings.fpExceptions : []).filter(h => h !== host);
        if (!input.checked) list.push(host);
        settings.fpExceptions = list;
        window.electronAPI.settingsSet(settings);
        showToast(t('site.fpReload'));
      });
      toggle.append(input, wwEl('span', 'toggle-slider'));
      fpLine.appendChild(toggle);
      block.appendChild(fpLine);
    }

    const actions = wwEl('div', 'si-actions');
    const clear = wwEl('button', 'ww-btn', t('site.clearData'));
    clear.hidden = incognito;
    clear.addEventListener('click', async () => {
      const ok = await window.electronAPI.siteDataClear(url);
      showToast(ok ? t('site.dataCleared', { host }) : t('site.dataClearFail'));
      wwPopClose();
    });
    const report = wwEl('button', 'ww-btn', t('privacy.title'));
    report.addEventListener('click', () => { wwPopClose(); if (activePanel !== 'privacy') openPanel('privacy'); renderPrivacyPanel(); });
    actions.append(clear, report);
    el.appendChild(actions);
  });
}
$('security-icon')?.addEventListener('click', e => { e.stopPropagation(); siteInfoOpen(); });

// ----- Permission prompts -----
window.electronAPI.on('permission-request', req => {
  let box = $('perm-prompts');
  if (!box) {
    box = wwEl('div');
    box.id = 'perm-prompts';
    document.body.appendChild(box);
  }
  const card = wwEl('div', 'perm-card');
  const text = wwEl('div', 'perm-text');
  let host = req.origin;
  try { host = new URL(req.origin).host; } catch (_) {}
  text.append(wwEl('b', '', host), document.createTextNode(' ' + t('perm.wants') + ' '),
    wwEl('span', 'perm-kinds', req.kinds.map(kind => t('perm.' + kind)).join(', ')));
  const deny = wwEl('button', 'ww-btn', t('perm.blockBtn'));
  const allow = wwEl('button', 'ww-btn-accent', t('perm.allowBtn'));
  const answer = value => { window.electronAPI.permissionRespond(req.id, value); card.remove(); };
  deny.addEventListener('click', () => answer(false));
  allow.addEventListener('click', () => answer(true));
  const buttons = wwEl('div', 'perm-btns');
  buttons.append(deny, allow);
  card.append(text, buttons);
  box.appendChild(card);
  // The main process gives up after a minute; the card should not outlive it
  setTimeout(() => card.remove(), 60000);
});

/* ============================================================
   PRIVACY REPORT
   ============================================================ */
PANELS['privacy'] = $('panel-privacy');

// Who is behind the blocked hosts. Matching is by domain suffix.
const TRACKER_COMPANIES = [
  ['Google', ['doubleclick.net', 'googlesyndication.com', 'google-analytics.com', 'googletagmanager.com', 'googleadservices.com', 'googletagservices.com', 'adservice.google.com', 'admob.com', '2mdn.net', 'app-measurement.com', 'google.com', 'gstatic.com', 'youtube.com', 'ytimg.com']],
  ['Meta', ['facebook.net', 'facebook.com', 'fbcdn.net', 'instagram.com', 'fbsbx.com']],
  ['Amazon', ['amazon-adsystem.com', 'assoc-amazon.com', 'amazon.com', 'media-amazon.com']],
  ['Microsoft', ['clarity.ms', 'bing.com', 'msn.com', 'adnxs.com', 'linkedin.com', 'licdn.com', 'msads.net']],
  ['TikTok', ['tiktok.com', 'tiktokcdn.com', 'byteoversea.com', 'ttwstatic.com']],
  ['X (Twitter)', ['ads-twitter.com', 'twitter.com', 't.co', 'twimg.com', 'x.com']],
  ['Adobe', ['demdex.net', 'omtrdc.net', 'adobedtm.com', 'everesttech.net', '2o7.net']],
  ['Criteo', ['criteo.com', 'criteo.net']],
  ['Taboola', ['taboola.com']],
  ['Outbrain', ['outbrain.com', 'outbrainimg.com']],
  ['Oracle', ['bluekai.com', 'addthis.com', 'moatads.com']],
  ['Yandex', ['yandex.ru', 'yandex.net', 'mc.yandex.ru', 'yandex.com']],
  ['Hotjar', ['hotjar.com', 'hotjar.io']],
  ['Magnite', ['rubiconproject.com']],
  ['PubMatic', ['pubmatic.com']],
  ['OpenX', ['openx.net']],
  ['The Trade Desk', ['adsrvr.org']],
  ['Quantcast', ['quantserve.com', 'quantcount.com']],
  ['Comscore', ['scorecardresearch.com']],
  ['Gemius', ['gemius.pl', 'hit.gemius.pl']],
  ['Ringier Axel Springer', ['onet.pl', 'ocdn.eu', 'dreamlab.pl']],
  ['Wirtualna Polska', ['wp.pl', 'wpimg.pl', 'wpcdn.pl']],
];
function trackerCompany(host) {
  for (const [name, domains] of TRACKER_COMPANIES) {
    if (domains.some(domain => host === domain || host.endsWith('.' + domain))) return name;
  }
  return null;
}

function privacyList(container, items, emptyKey) {
  container.textContent = '';
  if (!items.length) { container.appendChild(wwEl('div', 'pr-empty', t(emptyKey))); return; }
  const max = items[0].count || 1;
  items.forEach(item => {
    const row = wwEl('div', 'pr-row');
    const bar = wwEl('span', 'pr-row-bar');
    bar.style.width = Math.max(4, Math.round(item.count / max * 100)) + '%';
    const text = wwEl('div', 'pr-row-text');
    text.appendChild(wwEl('span', 'pr-row-name', item.name));
    if (item.sub) text.appendChild(wwEl('span', 'pr-row-sub', item.sub));
    row.append(bar, text, wwEl('span', 'pr-row-num', String(item.count)));
    container.appendChild(row);
  });
}

async function renderPrivacyPanel() {
  if (!$('panel-privacy')) return;
  const report = await window.electronAPI.privacyReport();
  const companies = new Map();
  report.trackers.forEach(item => {
    const name = trackerCompany(item.host);
    if (!name) return;
    const entry = companies.get(name) || { name, count: 0, hosts: 0 };
    entry.count += item.count;
    entry.hosts++;
    companies.set(name, entry);
  });
  const companyList = [...companies.values()].sort((a, b) => b.count - a.count);
  $('pr-total').textContent = report.total;
  $('pr-trackers').textContent = report.trackerCount;
  $('pr-companies').textContent = companyList.length;

  // Rough savings: an average blocked ad/tracker request is about 15 KB and
  // 30 ms of loading. Shown as an estimate, never as a measurement.
  const all = report.allTime || 0;
  const loc = (settings.lang || 'pl') === 'en' ? 'en-US' : 'pl-PL';
  const nf = (n, d = 0) => n.toLocaleString(loc, { maximumFractionDigits: d });
  const kb = all * 15;
  $('pr-alltime').textContent = nf(all);
  $('pr-saved-data').textContent = kb >= 1048576 ? nf(kb / 1048576, 1) + ' GB' : kb >= 1024 ? nf(kb / 1024, kb >= 102400 ? 0 : 1) + ' MB' : nf(kb) + ' KB';
  const secs = all * 0.03;
  $('pr-saved-time').textContent = secs >= 3600 ? nf(secs / 3600, 1) + ' h' : secs >= 60 ? nf(secs / 60) + ' min' : nf(secs) + ' s';
  const since = report.since ? new Date(report.since).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  $('pr-savings-note').textContent = t('privacy.savingsNote', { date: since });

  const chart = $('pr-chart');
  chart.textContent = '';
  const peak = Math.max(1, ...report.days.map(day => day.total));
  const locale = (settings.lang || 'pl') === 'en' ? 'en-US' : 'pl-PL';
  report.days.forEach(day => {
    const col = wwEl('div', 'pr-col');
    const bar = wwEl('div', 'pr-bar');
    bar.style.height = Math.round(day.total / peak * 100) + '%';
    bar.classList.toggle('zero', !day.total);
    const [y, m, d] = day.date.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'short' });
    col.append(wwEl('span', 'pr-col-num', day.total ? String(day.total) : ''), bar, wwEl('span', 'pr-col-day', label));
    chart.appendChild(col);
  });

  privacyList($('pr-company-list'), companyList.slice(0, 8).map(entry => ({
    name: entry.name, sub: tp('privacy.domains', entry.hosts, { n: entry.hosts }), count: entry.count,
  })), 'privacy.empty');
  privacyList($('pr-tracker-list'), report.trackers.slice(0, 8).map(item => ({
    name: item.host, sub: trackerCompany(item.host) || '', count: item.count,
  })), 'privacy.empty');
  privacyList($('pr-site-list'), report.sites.map(item => ({ name: item.host, count: item.count })), 'privacy.empty');
}

$('btn-privacy')?.addEventListener('click', () => { openPanel('privacy'); renderPrivacyPanel(); });
$('pr-reset')?.addEventListener('click', async () => {
  await window.electronAPI.privacyReset();
  renderPrivacyPanel();
  showToast(t('privacy.resetDone'));
});

/* ============================================================
   IMPORT FROM OTHER BROWSERS
   ============================================================ */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

async function importPasswordsCsv(file) {
  if (!(await window.electronAPI.passwordsIsUnlocked())) {
    showToast(t('import.unlockFirst'), 3500);
    return;
  }
  const rows = parseCsv((await file.text()).replace(/^﻿/, ''));
  const header = (rows.shift() || []).map(name => name.trim().toLowerCase());
  const col = names => header.findIndex(name => names.includes(name));
  const iUrl = col(['url', 'login_uri', 'website']);
  const iUser = col(['username', 'login_username', 'user']);
  const iPass = col(['password', 'login_password']);
  if (iUrl < 0 || iPass < 0) { showToast(t('import.csvBad'), 3500); return; }
  const entries = rows.map(row => ({ url: row[iUrl] || '', username: iUser >= 0 ? row[iUser] || '' : '', password: row[iPass] || '' }));
  const added = await window.electronAPI.passwordsImport(entries);
  showToast(added < 0 ? t('import.unlockFirst') : tp('import.passwordsDone', added, { n: added }), 3500);
  if (activePanel === 'passwords') loadPasswordsPanel();
}

async function importOpen() {
  $('import-modal')?.remove();
  const sources = await window.electronAPI.importSources();
  const overlay = wwEl('div', 'ww-modal');
  overlay.id = 'import-modal';
  const card = wwEl('div', 'ww-modal-card');
  const close = () => overlay.remove();
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });

  const head = wwEl('div', 'ww-modal-head');
  const x = wwEl('button', 'ww-modal-x', '✕');
  x.addEventListener('click', close);
  head.append(wwEl('div', 'ww-modal-title', t('import.title')), x);
  card.appendChild(head);

  card.appendChild(wwEl('div', 'ww-modal-sub', t('import.browsers')));
  const list = wwEl('div', 'imp-list');
  if (!sources.length) list.appendChild(wwEl('div', 'pr-empty', t('import.none')));
  sources.forEach((source, index) => {
    const row = wwEl('label', 'imp-row');
    const radio = wwEl('input');
    radio.type = 'radio';
    radio.name = 'imp-source';
    radio.value = String(index);
    radio.checked = index === 0;
    const text = wwEl('div', 'imp-row-text');
    text.append(wwEl('span', 'imp-row-name', source.browserName), wwEl('span', 'imp-row-sub', source.profileName));
    row.append(radio, text);
    list.appendChild(row);
  });
  card.appendChild(list);

  const opts = wwEl('div', 'imp-opts');
  const mkCheck = key => {
    const label = wwEl('label', 'imp-check');
    const box = wwEl('input');
    box.type = 'checkbox';
    box.checked = true;
    label.append(box, wwEl('span', '', t(key)));
    opts.appendChild(label);
    return box;
  };
  const cBookmarks = mkCheck('import.bookmarks');
  const cHistory = mkCheck('import.history');
  card.appendChild(opts);

  const status = wwEl('div', 'imp-status');
  const run = wwEl('button', 'ww-btn-accent imp-run', t('import.run'));
  run.disabled = !sources.length;
  run.addEventListener('click', async () => {
    const source = sources[Number(card.querySelector('input[name="imp-source"]:checked')?.value)];
    if (!source) return;
    run.disabled = true;
    status.textContent = t('import.working');
    const result = await window.electronAPI.importRun({
      browser: source.browser, profile: source.profile, bookmarks: cBookmarks.checked, history: cHistory.checked,
    });
    run.disabled = false;
    status.textContent = t('import.done', { b: result.bookmarks, h: result.history })
      + (result.errors.length ? ' ' + t('import.partial') : '');
    loadBookmarksBar();
    if (activePanel === 'bookmarks') loadBookmarksPanel();
    if (activePanel === 'history') loadHistoryPanel();
  });
  card.append(run, status);

  card.appendChild(wwEl('div', 'ww-modal-sub', t('import.passwords')));
  card.appendChild(wwEl('div', 'imp-hint', t('import.passwordsHint')));
  const file = wwEl('input');
  file.type = 'file';
  file.accept = '.csv,text/csv';
  file.hidden = true;
  file.addEventListener('change', () => { const chosen = file.files && file.files[0]; file.value = ''; if (chosen) importPasswordsCsv(chosen); });
  const csv = wwEl('button', 'ww-btn', t('import.csvBtn'));
  csv.addEventListener('click', () => file.click());
  card.append(csv, file);

  overlay.appendChild(card);
  document.body.appendChild(overlay);
  overlay.tabIndex = -1;
  overlay.focus();
}
$('btn-import-open')?.addEventListener('click', importOpen);

/* ============================================================
   INIT
   ============================================================ */
(async function initExtras() {
  let saved = {};
  try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
  if (Array.isArray(saved.workspaces) && saved.workspaces.length) {
    ws.list = saved.workspaces
      .filter(item => item && item.id && item.name)
      .map(item => ({
        id: String(item.id), name: String(item.name).slice(0, 24), color: String(item.color || WS_COLORS[0]),
        ...(item.look && typeof item.look === 'object' ? { look: { theme: String(item.look.theme || '').slice(0, 20), accent: String(item.look.accent || '').slice(0, 6) } } : {}),
      }));
    if (!ws.list.length) ws.list = [{ id: 'default', name: 'Główna', color: WS_COLORS[0] }];
  } else if (saved.lang === 'en') {
    ws.list[0].name = 'Main';
  }
  ws.active = ws.list.some(item => item.id === saved.activeWorkspace) ? saved.activeWorkspace : ws.list[0].id;
  // Tabs opened before this file loaded join the active workspace
  tabs.forEach(tab => { if (!ws.list.some(item => item.id === tab.ws)) tab.ws = ws.active; });
  const active = tabs.find(tab => tab.id === activeTabId);
  if (active) { ws.active = active.ws; ws.last[active.ws] = active.id; }
  wsApply();
})();
