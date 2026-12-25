// ===== WAVEWEB — streamer mode =====
// One switch before sharing the screen. While it is on:
//  - the bookmarks bar is hidden; the new tab page hides shortcuts, the most
//    and the recently visited sites and the weather (its city);
//  - the address bar shows only the name of the site until it is clicked, and
//    suggests nothing from the history or the bookmarks;
//  - offers to fill in forms with saved personal data do not appear;
//  - e-mail addresses are covered in tab titles and on pages (src/streamer.js).
// It stays on across restarts until it is switched off (settings.streamer).
// Loaded after browser.js and shares its globals. The look is in kit.css.
'use strict';

const wwStreamer = (function () {
  const api = window.electronAPI;
  const root = document.documentElement;
  const byId = id => document.getElementById(id);
  const MAIL = /[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,190}\.[A-Z]{2,24}/gi;
  function tr(key, fallback) {
    const full = 'streamer.' + key;
    const v = typeof t === 'function' ? t(full) : full;
    return v !== full ? v : fallback;
  }
  let on = false;
  window.wwStreamOn = false;                                   // read by browser.js and forms.js
  window.wwStreamMask = s => (on ? String(s == null ? '' : s).replace(MAIL, '•••@•••') : s);

  // The address bar shows only the name of the site: the existing "short
  // address" look (appearance.js) is used, forced on while the mode is on.
  const url = () => { if (typeof window.wwShortUrlRefresh === 'function') window.wwShortUrlRefresh(); };

  function retitle() {
    if (typeof tabs === 'undefined' || typeof setTabTitle !== 'function') return;
    tabs.forEach(tab => setTabTitle(tab.id, tab.title));
  }

  function set(want, quiet) {
    on = !!want;
    window.wwStreamOn = on;
    root.classList.toggle('ww-streamer', on);
    const pill = byId('streamer-pill');
    if (pill) pill.hidden = !on;
    byId('btn-streamer')?.classList.toggle('active', on);
    if (typeof hideSuggestions === 'function') hideSuggestions();
    retitle();
    url();
    try { api.streamerSet(on); } catch (_) {}
    if (!quiet) {
      settings.streamer = on;
      try { api.settingsSet(settings); } catch (_) {}
      if (typeof showToast === 'function') showToast(on
        ? tr('on', 'Tryb streamera włączony: zakładki, podpowiedzi z historii i adresy e‑mail są ukryte')
        : tr('off', 'Tryb streamera wyłączony'), 3200);
    }
  }
  const toggle = () => set(!on);

  byId('btn-streamer')?.addEventListener('click', toggle);
  byId('streamer-pill')?.addEventListener('click', () => set(false));
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({
      get name() { return tr('title', 'Tryb streamera'); },
      get desc() { return tr('cmdDesc', 'Przed udostępnieniem ekranu: ukrywa zakładki, podpowiedzi i adresy e‑mail'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '🎥', action: toggle,
    });
  }
  (async () => {
    let saved = {};
    try { saved = (await api.settingsGet()) || {}; } catch (_) {}
    if (saved.streamer === true) { settings.streamer = true; set(true, true); }
  })();

  return { set, toggle, isOn: () => on, url };
})();
