// ===== WAVEWEB — everyday conveniences =====
// Zoom remembered per site, user styles and scripts that reach the page, tab
// group rules, the list of recently closed tabs, the share menu, search
// keywords, a tab in its own window and a separate look for each workspace. Everything is kept in the settings file, so a
// backup carries it.
const wwDaily = (function () {
  const byId = id => document.getElementById(id);
  const api = window.electronAPI;

  function tr(key, fallback, args) {
    const full = 'daily.' + key;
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
  const siteOf = url => {
    try {
      const u = new URL(url);
      return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase().replace(/^www\./, '') : '';
    } catch (_) { return ''; }
  };
  const isWeb = url => /^https?:\/\//i.test(url || '');
  const tabOf = wv => tabs.find(tab => tab.webview === wv);
  const activeTab = () => tabs.find(tab => tab.id === activeTabId);
  const isPageView = node => !!node && node.tagName === 'WEBVIEW';

  // ---------- what is saved ----------
  const state = {
    zoomOn: true, siteZoom: {},
    groupRules: [],
    keysOn: true, keys: null,          // null: the built-in list
    dragOut: true,
  };
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (typeof settings !== 'object' || !settings) return;
      settings.siteZoomOn = state.zoomOn;
      settings.siteZoom = state.siteZoom;
      settings.groupRules = state.groupRules;
      settings.searchKeysOn = state.keysOn;
      settings.searchKeys = state.keys;
      settings.tabDragOut = state.dragOut;
      api.settingsSet(settings);
    }, 300);
  }
  const KEY_RE = /^[a-z0-9]{1,12}$/;
  const cleanKeys = list => (Array.isArray(list) ? list : [])
    .filter(k => k && KEY_RE.test(k.key || '') && isWeb(k.url) && k.url.includes('%s') && k.url.length <= 500)
    .map(k => ({ key: k.key, name: String(k.name || k.key).slice(0, 40), url: k.url }))
    .slice(0, 60);
  const cleanRules = list => (Array.isArray(list) ? list : [])
    .map(r => ({
      sites: (Array.isArray(r && r.sites) ? r.sites : []).map(s => String(s).toLowerCase().trim().replace(/^www\./, '')).filter(s => /^[a-z0-9.-]{3,80}$/.test(s)).slice(0, 12),
      group: String((r && r.group) || '').trim().slice(0, 40),
      color: /^#[0-9a-f]{6}$/i.test((r && r.color) || '') ? r.color : '#888888',
    }))
    .filter(r => r.sites.length && r.group)
    .slice(0, 40);
  function load(saved) {
    saved = saved || {};
    state.zoomOn = saved.siteZoomOn !== false;
    state.siteZoom = {};
    if (saved.siteZoom && typeof saved.siteZoom === 'object') {
      Object.keys(saved.siteZoom).slice(0, 500).forEach(host => {
        const z = Number(saved.siteZoom[host]);
        if (/^[a-z0-9.-]{1,120}$/.test(host) && z >= 0.25 && z <= 3 && Math.abs(z - 1) > 0.005) state.siteZoom[host] = z;
      });
    }
    state.groupRules = cleanRules(saved.groupRules);
    state.keysOn = saved.searchKeysOn !== false;
    state.keys = Array.isArray(saved.searchKeys) ? cleanKeys(saved.searchKeys) : null;
    state.dragOut = saved.tabDragOut !== false;
  }

  // ============================================================
  // ZOOM REMEMBERED PER SITE
  // The zoom set on a page stays with its site: other tabs of that site
  // follow, and it is there again after a restart. Incognito tabs neither
  // use nor change what is remembered.
  // ============================================================
  function zoomRemember(tab) {
    if (!state.zoomOn || !tab || tab.incognito) return;
    const site = siteOf(tab.url);
    if (!site) return;
    const z = Math.round((tab.zoom || 1) * 100) / 100;
    if (Math.abs(z - 1) < 0.005) {
      if (!(site in state.siteZoom)) return;
      delete state.siteZoom[site];
    } else {
      if (state.siteZoom[site] === z) return;
      delete state.siteZoom[site];           // newest last
      state.siteZoom[site] = z;
      const hosts = Object.keys(state.siteZoom);
      if (hosts.length > 500) delete state.siteZoom[hosts[0]];
    }
    save();
    tabs.forEach(other => {
      if (other === tab || !other.webview || other.incognito || siteOf(other.url) !== site) return;
      other.zoom = z;
      try { other.webview.setZoomFactor(z); } catch (_) {}
    });
    zoomCount();
  }
  function zoomApply(wv, url) {
    if (!state.zoomOn) return;
    const tab = tabOf(wv);
    if (!tab || tab.incognito) return;
    if (!url) { try { url = wv.getURL(); } catch (_) {} }
    const site = siteOf(url || tab.url);
    const want = (site && state.siteZoom[site]) || 1;
    let now = tab.zoom || 1;
    try { now = wv.getZoomFactor(); } catch (_) { return; }
    if (Math.abs((tab.zoom || 1) - want) < 0.005 && Math.abs(now - want) < 0.005) return;
    tab.zoom = want;
    try { wv.setZoomFactor(want); } catch (_) {}
    if (tab.id === activeTabId && typeof updateStatusBar === 'function') updateStatusBar();
  }
  let zoomCountEl = null;
  function zoomCount() {
    if (!zoomCountEl) return;
    const n = Object.keys(state.siteZoom).length;
    zoomCountEl.textContent = tr('zoomClear', 'Zapomnij ({n})', { n });
    zoomCountEl.disabled = !n;
  }

  // ============================================================
  // USER STYLES AND SCRIPTS
  // Saved in the "User scripts" panel; they are put into a page when it has
  // loaded (never into incognito tabs).
  // ============================================================
  let hasScripts = false;
  function scriptsInject(wv, restyle) {
    if (!hasScripts && !restyle) return;
    const tab = tabOf(wv);
    if (!tab || tab.incognito) return;
    let url = '', id = 0;
    try { url = wv.getURL(); id = wv.getWebContentsId(); } catch (_) { return; }
    if (!/^(https?|file):/i.test(url)) return;
    api.userScriptsInject(id, url, restyle ? { restyle: true } : undefined);
  }
  // after a script or style was saved or deleted: open pages get the styles as they are now
  async function scriptsChanged() {
    let list = [];
    try { list = (await api.userScriptsGet()) || []; } catch (_) {}
    hasScripts = list.some(s => s && s.enabled !== false && String(s.code || '').trim());
    tabs.forEach(tab => { if (tab.webview) scriptsInject(tab.webview, true); });
  }
  async function styleForSite() {
    const tab = activeTab();
    const site = tab && siteOf(tab.url);
    if (!site) { showToast(tr('styleNoPage', 'Otwórz stronę, dla której chcesz napisać styl')); return; }
    if (typeof openPanel === 'function') openPanel('scripts');
    let list = [];
    try { list = (await api.userScriptsGet()) || []; } catch (_) {}
    const at = list.findIndex(s => s && s.type === 'css' && String(s.pattern || '').toLowerCase() === site);
    if (at >= 0) editScript(at, list[at]);
    else editScript(-1, { name: tr('styleName', 'Styl: {site}', { site }), type: 'css', pattern: site, code: '' });
    const code = byId('script-code');
    if (code) code.focus();
  }

  // ============================================================
  // TAB GROUP RULES
  // "Pages of these sites go to this group." A tab grouped by hand is left
  // alone; a tab grouped by a rule leaves the group when it leaves the site.
  // ============================================================
  const ruleFor = site => state.groupRules.find(rule => rule.sites.some(s => site === s || site.endsWith('.' + s)));
  function groupPlace(tab) {
    // next to the other tabs of its group
    const mates = tabs.filter(other => other !== tab && other.group === tab.group && other.ws === tab.ws);
    if (!mates.length) return;
    const last = mates[mates.length - 1];
    const from = tabs.indexOf(tab);
    if (from === tabs.indexOf(last) + 1) return;
    tabs.splice(from, 1);
    tabs.splice(tabs.indexOf(last) + 1, 0, tab);
    const tabEl = document.querySelector(`.tab[data-tab-id="${CSS.escape(tab.id)}"]`);
    const lastEl = document.querySelector(`.tab[data-tab-id="${CSS.escape(last.id)}"]`);
    if (tabEl && lastEl) lastEl.insertAdjacentElement('afterend', tabEl);
  }
  function groupByRule(tab, url) {
    if (!tab || tab.pinned) return;
    // regrouped by hand since the rule put it somewhere: hands off from now on
    if (tab.groupAuto && tab.group !== tab.groupAuto) tab.groupAuto = '';
    const site = siteOf(url || tab.url);
    const rule = site && state.groupRules.length ? ruleFor(site) : null;
    if (rule) {
      if (tab.group && !tab.groupAuto) return;
      if (tab.group === rule.group) return;
      const mate = tabs.find(other => other !== tab && other.group === rule.group && other.groupColor && other.ws === tab.ws);
      tab.group = rule.group;
      tab.groupAuto = rule.group;
      setGroupColor(tab.id, mate ? mate.groupColor : rule.color);
      groupPlace(tab);
    } else if (tab.groupAuto) {
      tab.groupAuto = '';
      setGroupColor(tab.id, '');
    }
  }
  const groupAll = () => tabs.forEach(tab => { if (tab.url) groupByRule(tab); });

  // ============================================================
  // RECENTLY CLOSED TABS
  // ============================================================
  function closedSave() { localStorage.setItem('ww_closed_tabs', JSON.stringify(closedTabs)); }
  function closedReopen(index) {
    const entry = closedTabs.splice(index, 1)[0];
    if (!entry) return;
    closedSave();
    createTab(entry.url);
  }
  function closedMenu(anchor) {
    anchor = anchor && anchor.getBoundingClientRect().width ? anchor : (byId('btn-closed-tabs') && byId('btn-closed-tabs').getBoundingClientRect().width ? byId('btn-closed-tabs') : byId('ws-switcher') || byId('new-tab-btn'));
    if (!anchor || typeof wwPopOpen !== 'function') return;
    wwPopOpen('closed-menu', anchor, pop => {
      pop.appendChild(el('div', 'ww-pop-title', tr('closedTitle', 'Ostatnio zamknięte karty')));
      if (!closedTabs.length) {
        pop.appendChild(el('div', 'dy-empty', tr('closedEmpty', 'Nie ma tu jeszcze żadnej karty')));
        return;
      }
      const list = el('div', 'dy-closed-list');
      closedTabs.forEach((entry, index) => {
        const row = el('button', 'dy-closed-row');
        row.type = 'button';
        const icon = el('span', 'dy-closed-icon', (siteOf(entry.url)[0] || '•').toUpperCase());
        if (typeof entry.icon === 'string' && /^(https?:|data:image\/)/i.test(entry.icon)) {
          const img = el('img');
          img.alt = '';
          img.draggable = false;
          img.addEventListener('error', () => img.remove());
          img.src = entry.icon;
          icon.textContent = '';
          icon.appendChild(img);
        }
        const text = el('span', 'dy-closed-text');
        text.append(el('span', 'dy-closed-name', entry.title || entry.url), el('span', 'dy-closed-site', siteOf(entry.url) || entry.url));
        row.append(icon, text);
        if (entry.at) row.appendChild(el('span', 'dy-closed-ago', wwAgo(Date.now() - entry.at)));
        row.title = entry.url;
        row.addEventListener('click', () => { wwPopClose(); closedReopen(index); });
        list.appendChild(row);
      });
      pop.appendChild(list);
      const foot = el('div', 'dy-pop-foot');
      // at most ten at once: thirty tabs from one click is rarely what anyone wants
      const many = Math.min(10, closedTabs.length);
      const all = el('button', 'ww-btn', tr('closedAll', 'Otwórz ostatnie ({n})', { n: many }));
      all.type = 'button';
      all.addEventListener('click', () => {
        const urls = closedTabs.splice(0, many).map(entry => entry.url);
        closedSave();
        wwPopClose();
        urls.reverse().forEach(url => createTab(url));
      });
      const clear = el('button', 'ww-btn', tr('closedClear', 'Wyczyść listę'));
      clear.type = 'button';
      clear.addEventListener('click', () => { closedTabs.length = 0; closedSave(); wwPopClose(); });
      foot.append(all, clear);
      pop.appendChild(foot);
    }, 'right');
  }

  // ============================================================
  // SHARE
  // ============================================================
  // Parameters that only identify the campaign or the person who clicked
  const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|igsh|yclid|_hsenc|_hsmi|__hssc|__hstc|__hsfp|hsctatracking|mkt_tok|oly_anon_id|oly_enc_id|vero_id|vero_conv|s_cid|twclid|ttclid|li_fat_id|srsltid|ref_src|ref_url|_ga|_gl|wt_mc|trk_contact|trk_msg|trk_module|trk_sid|spm|scm|cmpid|icid|ncid|ocid|rb_clickid|epik|pk_campaign|pk_kwd|pk_source|pk_medium|piwik_campaign|piwik_kwd|mtm_campaign|mtm_keyword|mtm_source|mtm_medium|mtm_content|mtm_cid|mtm_group|mtm_placement)$/i;
  const SHARE_ID_SITES = /(^|\.)(youtube\.com|youtu\.be|spotify\.com|music\.apple\.com)$/i;
  function cleanUrl(url) {
    try {
      const u = new URL(url);
      let removed = 0;
      [...u.searchParams.keys()].forEach(name => {
        if (TRACKING.test(name) || (name === 'si' && SHARE_ID_SITES.test(u.hostname))) { u.searchParams.delete(name); removed++; }
      });
      if (!removed) return { url, removed: 0 };
      let out = u.toString();
      if (!u.search) out = out.replace(/\?(#|$)/, '$1');
      return { url: out, removed };
    } catch (_) { return { url, removed: 0 }; }
  }
  function copyText(text, message) {
    navigator.clipboard.writeText(text).then(() => showToast(message), () => {});
  }
  function shareMenu(anchor) {
    const tab = activeTab();
    if (!tab || !isWeb(tab.url)) { showToast(tr('shareNone', 'Otwórz stronę, którą chcesz udostępnić')); return; }
    const url = tab.url, title = (tab.title || '').trim() || url;
    const clean = cleanUrl(url);
    const items = [
      { icon: '🔗', label: tr('shareCopy', 'Kopiuj link'), action: () => copyText(url, t('toast.urlCopied')) },
    ];
    if (clean.removed) {
      items.push({ icon: '🧹', label: tr('shareClean', 'Kopiuj link bez śledzenia'), action: () => copyText(clean.url, typeof tp === 'function' ? tp('daily.shareCleaned', clean.removed, { n: clean.removed }) : t('toast.urlCopied')) });
    }
    items.push(
      { icon: '📝', label: tr('shareTitle', 'Kopiuj tytuł i link'), action: () => copyText(title + '\n' + clean.url, tr('shareCopied', 'Skopiowano')) },
      { icon: '📄', label: tr('shareMd', 'Kopiuj jako Markdown'), action: () => copyText('[' + title.replace(/([\[\]])/g, '\\$1') + '](' + clean.url + ')', tr('shareCopied', 'Skopiowano')) },
      { separator: true },
      { icon: '📱', label: tr('shareQr', 'Kod QR na telefon'), action: () => renderQR(clean.url) },
      { icon: '✉', label: tr('shareMail', 'Wyślij e-mailem'), action: () => api.shareMail({ url: clean.url, title }) },
    );
    const box = (anchor || byId('btn-share') || byId('url-bar-wrapper')).getBoundingClientRect();
    createContextMenu(items, Math.max(8, Math.round(box.right - 250)), Math.round(box.bottom + 6), {
      header: { icon: '↗', title: tr('shareHead', 'Udostępnij stronę'), sub: siteOf(url) },
    });
  }
  function shareRefresh(url) {
    const btn = byId('btn-share');
    if (btn) btn.disabled = !isWeb(url);
  }

  // ============================================================
  // SEARCH KEYWORDS
  // "yt cats" searches YouTube. A keyword works only when a query follows it.
  // ============================================================
  function keyDefaults() {
    const lang = (typeof settings === 'object' && settings && settings.lang === 'en') ? 'en' : 'pl';
    return [
      { key: 'yt', name: 'YouTube', url: 'https://www.youtube.com/results?search_query=%s' },
      { key: 'wiki', name: 'Wikipedia', url: 'https://' + lang + '.wikipedia.org/w/index.php?search=%s' },
      { key: 'gh', name: 'GitHub', url: 'https://github.com/search?q=%s' },
      { key: 'maps', name: tr('keyMaps', 'Mapy Google'), url: 'https://www.google.com/maps/search/%s' },
      { key: 'img', name: tr('keyImages', 'Grafika Google'), url: 'https://www.google.com/search?tbm=isch&q=%s' },
    ];
  }
  const keyList = () => state.keys || keyDefaults();
  function keyMatch(input) {
    if (!state.keysOn) return null;
    const m = /^(\S{1,12})\s+(\S.*)$/.exec(String(input || '').trim());
    if (!m) return null;
    const word = m[1].toLowerCase();
    const found = keyList().find(k => k.key === word);
    if (!found) return null;
    return { name: found.name, query: m[2], url: found.url.replace('%s', encodeURIComponent(m[2])) };
  }

  // ============================================================
  // A TAB IN ITS OWN WINDOW
  // ============================================================
  function cssHex(name, fallback) {
    const probe = el('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;color:var(' + name + ')';
    document.body.appendChild(probe);
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(probe).color);
    probe.remove();
    return m ? '#' + [m[1], m[2], m[3]].map(v => Number(v).toString(16).padStart(2, '0')).join('') : fallback;
  }
  function popOutAllowed(tab) {
    return !!tab && isWeb(tab.url) && !tab.incognito && !tab.pinned;
  }
  async function popOut(tabId, at) {
    const tab = tabs.find(x => x.id === tabId);
    if (!tab) return false;
    if (!popOutAllowed(tab)) {
      showToast(tab.incognito ? tr('outIncog', 'Karty incognito zostają w głównym oknie') : tab.pinned ? tr('outPinned', 'Odepnij kartę, żeby przenieść ją do okna') : tr('outNone', 'Tej karty nie da się przenieść do okna'));
      return false;
    }
    const root = document.documentElement;
    const ok = await api.popoutOpen({
      url: tab.url,
      title: tab.title || '',
      x: at && Number.isFinite(at.x) ? at.x : undefined,
      y: at && Number.isFinite(at.y) ? at.y : undefined,
      look: {
        bg: cssHex('--bg-0', '#0b0b13'), bar: cssHex('--bg-1', '#12121c'), field: cssHex('--bg-3', '#191926'),
        text: cssHex('--text-1', '#f3f3fc'), dim: cssHex('--text-2', '#a2a2c8'), accent: cssHex('--accent', '#ff1a35'),
        light: root.dataset.theme === 'light',
      },
      labels: {
        back: tr('outBack', 'Wstecz'), forward: tr('outForward', 'Dalej'), reload: tr('outReload', 'Odśwież'),
        copy: tr('outCopy', 'Kliknij, aby skopiować adres'), copied: tr('shareCopied', 'Skopiowano'),
        ret: tr('outReturn', 'Wróć do kart'), retTip: tr('outReturnTip', 'Otwórz tę stronę z powrotem jako kartę w głównym oknie'),
      },
    });
    if (!ok) { showToast(tr('outFail', 'Nie udało się otworzyć okna')); return false; }
    tab.movedOut = true;      // not a closed tab: it lives on in its window
    closeTab(tab.id);
    return true;
  }
  function dragOutEnd(e) {
    if (!state.dragOut) return;
    const tabEl = e.target && e.target.closest ? e.target.closest('.tab[data-tab-id]') : null;
    if (!tabEl || !tabEl.closest('#tabs-container')) return;
    // something took the drop (the tab strip, the bookmarks bar, a page field)
    if (e.dataTransfer && e.dataTransfer.dropEffect && e.dataTransfer.dropEffect !== 'none') return;
    const x = e.clientX, y = e.clientY;
    const outside = x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight;
    if (!outside) {
      // well inside the page, away from the bars
      const under = document.elementFromPoint(x, y);
      if (!under || !(isPageView(under) || under.closest('#newtab-page'))) return;
      const box = (byId('content-area') || document.body).getBoundingClientRect();
      const leftEdge = document.body.classList.contains('vertical-tabs') ? 220 : box.left;
      if (y < box.top + 48 || x < leftEdge + 48) return;
    }
    popOut(tabEl.dataset.tabId, { x: e.screenX, y: e.screenY });
  }

  // ============================================================
  // A LOOK OF ITS OWN FOR EACH WORKSPACE
  // ============================================================
  const wsItem = () => (typeof ws === 'object' && ws ? ws.list.find(item => item.id === ws.active) : null);
  function wsLook() {
    const item = wsItem();
    const look = item && item.look;
    if (!look || typeof look !== 'object') return null;
    const theme = typeof THEMES !== 'undefined' && THEMES.includes(look.theme) ? look.theme : '';
    const accent = /^[0-9a-f]{6}$/i.test(look.accent || '') ? look.accent.toLowerCase() : '';
    return theme || accent ? { theme, accent } : null;
  }
  let wsPainted = null;
  function wsLookApply(force) {
    const look = wsLook();
    const key = look ? look.theme + '|' + look.accent : '';
    if (!force && key === wsPainted) return;
    const first = wsPainted === null;
    wsPainted = key;
    const had = !!(localStorage.getItem('ww_ws_theme') || localStorage.getItem('ww_ws_accent'));
    // mirrored so that the next start paints the right thing at once
    localStorage.setItem('ww_ws_theme', look ? look.theme : '');
    const accent = look ? (look.accent || (look.theme && THEME_ACCENT[look.theme]) || '') : '';
    localStorage.setItem('ww_ws_accent', accent);
    // nothing of a workspace's own is on screen and none is wanted: leave the look alone
    if (first && !look && !had) return;
    if (typeof wwLook !== 'undefined') wwLook.paintTheme();
    const shown = accent || localStorage.getItem('ww_accent_color') || 'ff1a35';
    if (accent) applyAccent(accent); else selectAccent(shown, false);
    wsNote();
  }
  function wsLookSet(item, patch) {
    const look = Object.assign({ theme: '', accent: '' }, item.look || {}, patch);
    if (look.theme || look.accent) item.look = look; else delete item.look;
    wsSave();
    wsLookApply(true);
  }
  function wsLookEdit(item, anchor) {
    if (!item || typeof wwPopOpen !== 'function') return;
    wwPopClose();
    wwPopOpen('ws-look', anchor && anchor.getBoundingClientRect().width ? anchor : byId('ws-switcher'), pop => {
      pop.appendChild(el('div', 'ww-pop-title', tr('wsLookTitle', 'Wygląd: {name}', { name: item.name })));
      pop.appendChild(el('div', 'dy-pop-note', tr('wsLookNote', 'Motyw i kolor tylko dla tego obszaru. Pozostałe zostają przy ustawieniach.')));
      const themeRow = el('label', 'dy-field');
      themeRow.appendChild(el('span', '', tr('wsLookTheme', 'Motyw')));
      const select = el('select', 'settings-select');
      const same = el('option', '', tr('wsLookSame', 'Jak w ustawieniach'));
      same.value = '';
      select.appendChild(same);
      document.querySelectorAll('#setting-theme option').forEach(source => {
        const o = el('option', '', source.textContent);
        o.value = source.value;
        select.appendChild(o);
      });
      select.value = (item.look && item.look.theme) || '';
      select.addEventListener('change', () => { wsLookSet(item, { theme: select.value }); });
      select.addEventListener('mousedown', e => e.stopPropagation());
      themeRow.appendChild(select);
      pop.appendChild(themeRow);

      const accentRow = el('div', 'dy-field');
      accentRow.appendChild(el('span', '', tr('wsLookAccent', 'Kolor akcentu')));
      const dots = el('div', 'dy-dots');
      const paint = () => dots.querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.color || '') === ((item.look && item.look.accent) || '')));
      const auto = el('button', 'dy-dot dy-dot-auto', 'A');
      auto.type = 'button';
      auto.dataset.color = '';
      auto.title = tr('wsLookAuto', 'Jak w ustawieniach albo z motywu');
      dots.appendChild(auto);
      const colors = [...document.querySelectorAll('#accent-picker .accent-opt')].map(b => b.dataset.color).filter(c => /^[0-9a-f]{6}$/i.test(c || ''));
      colors.forEach(color => {
        const b = el('button', 'dy-dot');
        b.type = 'button';
        b.dataset.color = color.toLowerCase();
        b.style.background = '#' + color;
        dots.appendChild(b);
      });
      dots.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        wsLookSet(item, { accent: b.dataset.color || '' });
        paint();
      });
      paint();
      accentRow.appendChild(dots);
      pop.appendChild(accentRow);
    });
  }
  // In settings: says why changing the theme there shows nothing right now
  function wsNote() {
    const host = byId('settings-content');
    const first = host && host.querySelector('.settings-section[data-category="appearance"]');
    if (!first) return;
    let note = byId('ws-look-note');
    const look = wsLook();
    const item = wsItem();
    if (!look || !item) { if (note) note.remove(); return; }
    if (!note) {
      note = el('div', 'dy-note');
      note.id = 'ws-look-note';
      first.insertBefore(note, first.children[1] || null);
    }
    note.textContent = '';
    note.appendChild(el('span', '', tr('wsNote', 'Obszar „{name}” ma własny wygląd, więc motyw i akcent wybrane tutaj zobaczysz w pozostałych obszarach.', { name: item.name })));
    const off = el('button', 'settings-btn wallpaper-remove', tr('wsNoteOff', 'Usuń wygląd obszaru'));
    off.type = 'button';
    off.addEventListener('click', () => { delete item.look; wsSave(); wsLookApply(true); });
    note.appendChild(off);
  }

  // ============================================================
  // SETTINGS
  // ============================================================
  function row(title, sub, control, cls) {
    const r = el('div', 'settings-row lk-row' + (cls ? ' ' + cls : ''));
    const label = el('div', 'settings-label');
    label.append(el('span', '', title));
    if (sub) label.append(el('small', '', sub));
    r.append(label);
    if (control) r.append(control);
    return r;
  }
  function toggle(checked, onChange) {
    const label = el('label', 'toggle');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    input.addEventListener('change', () => onChange(input.checked));
    label.append(input, el('span', 'toggle-slider'));
    return label;
  }
  function section(title) {
    const s = el('div', 'settings-section dy-section');
    s.dataset.category = 'general';
    s.append(el('div', 'settings-section-title', title));
    const active = document.querySelector('.set-cat.active');
    if (active && active.dataset.cat !== 'general' && active.dataset.cat !== 'all') s.classList.add('hidden-by-cat');
    return s;
  }
  function field(placeholder, max, cls) {
    const input = el('input', 'dy-input' + (cls ? ' ' + cls : ''));
    input.type = 'text';
    input.placeholder = placeholder;
    input.maxLength = max;
    input.spellcheck = false;
    input.autocomplete = 'off';
    return input;
  }

  function buildTabs() {
    const s = section(tr('secTabs', 'Karty i strony'));
    const clear = el('button', 'settings-btn wallpaper-remove');
    clear.type = 'button';
    zoomCountEl = clear;
    clear.addEventListener('click', () => { state.siteZoom = {}; save(); zoomCount(); showToast(tr('zoomCleared', 'Zapomniano powiększenia stron')); });
    const zoomBox = el('div', 'lk-buttons');
    zoomBox.append(clear, toggle(state.zoomOn, v => { state.zoomOn = v; save(); }));
    s.append(row(tr('zoom', 'Pamiętaj powiększenie stron'), tr('zoomSub', 'Powiększenie ustawione na stronie zostaje przy niej także po zamknięciu karty i po restarcie.'), zoomBox));
    zoomCount();
    s.append(row(tr('dragOut', 'Karta przeciągnięta na stronę otwiera się w nowym oknie'), tr('dragOutSub', 'Proste okno z jedną stroną. Strona wczytuje się w nim od nowa, a przycisk „Wróć do kart” przenosi ją z powrotem.'), toggle(state.dragOut, v => { state.dragOut = v; save(); })));

    // group rules
    const rules = row(tr('rules', 'Reguły grupowania kart'), tr('rulesSub', 'Strony z podanych witryn same trafiają do grupy. Kartę zgrupowaną ręcznie reguły zostawiają w spokoju.'), null, 'lk-stack');
    const list = el('div', 'dy-list');
    const paint = () => {
      list.textContent = '';
      state.groupRules.forEach((rule, index) => {
        const item = el('div', 'dy-item');
        const dot = el('span', 'dy-item-dot');
        dot.style.background = rule.color;
        const del = el('button', 'lk-move', '✕');
        del.type = 'button';
        del.title = t('common.delete');
        del.addEventListener('click', () => { state.groupRules.splice(index, 1); save(); paint(); });
        item.append(dot, el('span', 'dy-item-name', rule.group), el('span', 'dy-item-sub', rule.sites.join(', ')), del);
        list.appendChild(item);
      });
      list.hidden = !state.groupRules.length;
    };
    const form = el('form', 'dy-form');
    const sites = field(tr('rulesSites', 'Witryny, np. youtube.com, twitch.tv'), 300, 'dy-grow');
    const name = field(tr('rulesGroup', 'Nazwa grupy'), 40);
    let color = GROUP_COLORS[5] || '#00a8ff';
    const colorBtn = el('button', 'dy-color');
    colorBtn.type = 'button';
    colorBtn.title = tr('rulesColor', 'Kolor grupy');
    colorBtn.style.background = color;
    colorBtn.addEventListener('click', () => {
      color = GROUP_COLORS[(GROUP_COLORS.indexOf(color) + 1) % GROUP_COLORS.length];
      colorBtn.style.background = color;
    });
    const add = el('button', 'settings-btn', tr('add', 'Dodaj'));
    add.type = 'submit';
    form.append(sites, name, colorBtn, add);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const parsed = cleanRules([{ sites: sites.value.split(/[\s,;]+/).map(s => s.replace(/^https?:\/\//i, '').replace(/\/.*$/, '')), group: name.value, color }]);
      if (!parsed.length) { showToast(tr('rulesBad', 'Podaj co najmniej jedną witrynę i nazwę grupy')); return; }
      state.groupRules.push(parsed[0]);
      save();
      sites.value = '';
      name.value = '';
      paint();
      groupAll();
    });
    paint();
    rules.append(list, form);
    s.append(rules);
    return s;
  }

  function buildKeys() {
    const s = section(tr('secKeys', 'Skróty wyszukiwarek'));
    s.append(row(tr('keys', 'Słowo przed zapytaniem wybiera wyszukiwarkę'), tr('keysSub', 'Wpisz w pasku adresu np. „yt koty”, żeby od razu szukać na YouTube. Samo słowo, bez zapytania, działa jak zwykle.'), toggle(state.keysOn, v => { state.keysOn = v; save(); })));
    const box = row(tr('keysList', 'Twoje skróty'), tr('keysListSub', 'W adresie wpisz %s w miejscu, w którym ma się znaleźć zapytanie.'), null, 'lk-stack');
    const list = el('div', 'dy-list');
    const paint = () => {
      list.textContent = '';
      keyList().forEach((k, index) => {
        const item = el('div', 'dy-item');
        const del = el('button', 'lk-move', '✕');
        del.type = 'button';
        del.title = t('common.delete');
        del.addEventListener('click', () => { state.keys = keyList().filter((_, i) => i !== index); save(); paint(); });
        item.append(el('kbd', 'dy-key', k.key), el('span', 'dy-item-name', k.name), el('span', 'dy-item-sub', k.url.replace(/^https?:\/\/(www\.)?/, '')), del);
        list.appendChild(item);
      });
      list.hidden = !keyList().length;
      reset.hidden = state.keys === null;
    };
    const form = el('form', 'dy-form');
    const key = field(tr('keysKey', 'skrót'), 12, 'dy-short');
    const name = field(tr('keysName', 'Nazwa'), 40);
    const url = field('https://example.com/search?q=%s', 500, 'dy-grow');
    const add = el('button', 'settings-btn', tr('add', 'Dodaj'));
    add.type = 'submit';
    form.append(key, name, url, add);
    const reset = el('button', 'settings-btn wallpaper-remove', tr('keysReset', 'Przywróć wbudowane'));
    reset.type = 'button';
    reset.addEventListener('click', () => { state.keys = null; save(); paint(); });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const entry = cleanKeys([{ key: key.value.trim().toLowerCase(), name: name.value.trim() || key.value.trim(), url: url.value.trim() }])[0];
      if (!entry) { showToast(tr('keysBad', 'Skrót to litery i cyfry (do 12), a adres musi zawierać %s')); return; }
      state.keys = keyList().filter(k => k.key !== entry.key).concat(entry);
      save();
      key.value = name.value = url.value = '';
      paint();
    });
    paint();
    const foot = el('div', 'lk-buttons');
    foot.append(reset);
    box.append(list, form, foot);
    s.append(box);
    return s;
  }

  function buildSettings() {
    const host = byId('settings-content');
    const general = host && host.querySelectorAll('.settings-section[data-category="general"]:not(.dy-section)');
    if (!general || !general.length) return;
    host.querySelectorAll('.dy-section').forEach(node => node.remove());
    let after = general[0];
    [buildTabs(), buildKeys()].forEach(s => { after.insertAdjacentElement('afterend', s); after = s; });
    const share = byId('btn-share');
    if (share) share.title = tr('share', 'Udostępnij stronę');
    const closed = byId('btn-closed-tabs');
    if (closed) closed.title = tr('closedTitle', 'Ostatnio zamknięte karty');
    wsNote();
  }

  // ============================================================
  // START
  // ============================================================
  function start() {
    // share button in the address bar
    const actions = byId('url-bar-actions');
    if (actions && !byId('btn-share')) {
      const btn = el('button', 'url-action-btn');
      btn.id = 'btn-share';
      btn.type = 'button';
      btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
      btn.addEventListener('click', () => shareMenu(btn));
      actions.insertBefore(btn, byId('btn-bookmark-page') || null);
      const tab = activeTab();
      shareRefresh(tab ? tab.url : '');
    }
    // recently closed tabs, after the new-tab and tab-board buttons
    const right = byId('tabs-scroll');
    if (right && !byId('btn-closed-tabs')) {
      const btn = el('button');
      btn.id = 'btn-closed-tabs';
      btn.type = 'button';
      btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/></svg>';
      btn.addEventListener('click', () => closedMenu(btn));
      right.appendChild(btn);
    }

    // pages: zoom, styles and scripts, group rules
    document.addEventListener('did-navigate', e => {
      if (!isPageView(e.target)) return;
      zoomApply(e.target, e.url);
      const tab = tabOf(e.target);
      if (tab) groupByRule(tab, e.url);
    }, true);
    document.addEventListener('dom-ready', e => {
      if (!isPageView(e.target)) return;
      zoomApply(e.target);
      scriptsInject(e.target, false);
    }, true);
    document.addEventListener('dragend', dragOutEnd, true);
    // an accent picked in settings is saved for the other workspaces; this one keeps its own
    const keepWsAccent = e => {
      if (e.target && e.target.closest && e.target.closest('#accent-picker, #accent-custom, #setting-theme') && wsLook()) setTimeout(() => wsLookApply(true), 0);
    };
    document.addEventListener('click', keepWsAccent);
    document.addEventListener('input', keepWsAccent);
    document.addEventListener('change', keepWsAccent);

    api.onPopoutReturned(info => { if (info && isWeb(info.url)) createTab(info.url); });
    api.onPopoutClosed(info => {
      if (!info || !isWeb(info.url)) return;
      closedTabs.unshift({ url: info.url, title: info.title || info.url, at: Date.now() });
      if (closedTabs.length > 30) closedTabs.length = 30;
      closedSave();
    });

    if (typeof CMD_COMMANDS !== 'undefined' && typeof cmdDef === 'function') {
      CMD_COMMANDS.push(
        cmdDef('share', 'features', { icon: '🔗', action: () => shareMenu() }),
        cmdDef('closedTabs', 'tabs', { icon: '♻️', action: () => closedMenu() }),
        cmdDef('popOut', 'tabs', { icon: '🗔', action: () => popOut(activeTabId) }),
        cmdDef('styleSite', 'features', { icon: '🎨', action: () => styleForSite() }),
      );
    }

    buildSettings();
    window.addEventListener('i18n-applied', buildSettings);
    api.settingsGet().then(saved => {
      load(saved);
      buildSettings();
      tabs.forEach(tab => { if (tab.webview) { zoomApply(tab.webview); if (state.groupRules.length && tab.url) groupByRule(tab); } });
    }).catch(() => {});
    scriptsChanged();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  return {
    zoomRemember, scriptsChanged, styleForSite, closedMenu, shareMenu, shareRefresh, cleanUrl,
    keyMatch, popOut, popOutAllowed, wsLookApply, wsLookEdit, wsLook,
  };
})();
