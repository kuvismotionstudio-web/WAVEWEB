/* ============================================================
   WAVEWEB — MAIN MENU (APP MENU)
   Turns the secondary toolbar buttons into a polished,
   animated popover menu without changing their behaviour.
   ============================================================ */
(function () {
  'use strict';

  // id -> short label key + keyboard shortcut shown under the label
  var META = {
    'btn-reader':     { key: 'nav.reader',     short: 'Ctrl+Shift+R' },
    'btn-dark':       { key: 'nav.dark' },
    'btn-qr':         { key: 'nav.qr' },
    'btn-split':      { key: 'nav.split',      short: 'Ctrl+Shift+2' },
    'btn-canvas-menu': { key: 'canvas.menu',   short: 'Ctrl+Shift+O', fallback: 'Wave Canvas' },
    'btn-compare':    { key: 'cmp.menu',       fallback: 'Porównaj karty' },
    'btn-memory':     { key: 'mem.menu',       short: 'Ctrl+Shift+F', fallback: 'Pamięć' },
    'btn-screenshot': { key: 'nav.screenshot', short: 'Ctrl+Shift+S' },
    'btn-pip':        { key: 'nav.pip' },
    'btn-mediactl':   { key: 'mctl.title',     fallback: 'Dźwięk i wideo' },
    'btn-dock':       { key: 'nav.dock',       fallback: 'Wave Dock' },
    'btn-incognito':  { key: 'nav.incognito',  short: 'Ctrl+Shift+N' },
    'btn-privacy':    { key: 'privacy.title',  fallback: 'Raport prywatności' },
    'btn-passwords':  { key: 'nav.passwords',  short: 'Ctrl+Shift+P' },
    'btn-watch':      { key: 'watch.menu',     fallback: 'Obserwowane' },
    'btn-focus':      { key: 'focus.title',    fallback: 'Tryb skupienia' },
    'btn-usage':      { key: 'usage.title',    fallback: 'Czas na stronach' },
    'btn-year':       { key: 'year.title',     fallback: 'Rok w WAVEWEB' },
    'btn-notes':      { key: 'nav.notes',      short: 'Ctrl+M' },
    'btn-clipboard':  { key: 'nav.clipboard' },
    'btn-scripts':    { key: 'nav.scripts' },
    'btn-adblock':    { key: 'nav.adblock',    fallback: 'Blokada reklam' },
    'btn-sessions':   { key: 'nav.sessions',   short: 'Ctrl+Shift+E', fallback: 'Sesje' },
    'btn-extensions': { key: 'nav.extensions', fallback: 'Rozszerzenia' },
    'btn-siteapp':    { key: 'sapp.title',     fallback: 'Strona jako aplikacja' },
    'btn-gamer':      { key: 'gamer.title',    fallback: 'Tryb gracza' },
    'btn-streamer':   { key: 'streamer.title', fallback: 'Tryb streamera' },
    'btn-remote':     { key: 'remote.title',   fallback: 'Pilot z telefonu' },
    'btn-perf':       { key: 'nav.perf' },
    'btn-settings':   { key: 'common.settings', fallback: 'Ustawienia' }
  };

  var menu, trigger, closeBtn;
  var isOpen = false;

  function stripShortcut(title) {
    return String(title || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  }

  function buildItem(button, index) {
    if (!button || button.dataset.amReady === '1') return;
    button.dataset.amReady = '1';

    var meta = META[button.id] || {};
    var svg = button.querySelector('svg');
    var labelText = meta.fallback || stripShortcut(button.getAttribute('title')) || '\u2014';

    var icon = document.createElement('span');
    icon.className = 'am-icon';
    if (svg) icon.appendChild(svg);
    else icon.textContent = '\u2022';

    var text = document.createElement('span');
    text.className = 'am-text';

    var label = document.createElement('span');
    label.className = 'am-label';
    if (meta.key) {
      label.setAttribute('data-i18n', meta.key);
      label.setAttribute('data-i18n-mode', 'text');
    }
    label.textContent = labelText;
    text.appendChild(label);

    if (meta.short) {
      var key = document.createElement('span');
      key.className = 'am-key';
      // shortcuts.js rewrites these when the user changes a shortcut
      key.dataset.keyDef = meta.short;
      key.textContent = window.wwKeys ? window.wwKeys.label(meta.short) : meta.short;
      text.appendChild(key);
    }

    button.classList.remove('nav-btn');
    button.classList.add('am-item');
    if (button.closest('.app-menu-foot')) button.classList.add('am-item-wide');

    button.textContent = '';
    button.appendChild(icon);
    button.appendChild(text);
    button.style.setProperty('--i', String(index));
  }

  function visibleItems() {
    return Array.prototype.slice.call(menu.querySelectorAll('.am-item'))
      .filter(function (el) { return el.offsetParent !== null; });
  }

  function openMenu() {
    if (isOpen) return;
    isOpen = true;
    menu.classList.add('open');
    menu.inert = false;

    trigger.setAttribute('aria-expanded', 'true');
    document.body.classList.add('app-menu-open');

    document.addEventListener('pointerdown', onOutsidePointer, true);
    document.addEventListener('keydown', onMenuKeydown, true);
    window.addEventListener('resize', onResize, { passive: true });

    menu.focus({ preventScroll: true });
  }

  function closeMenu(focusTrigger) {
    if (!isOpen) return;
    isOpen = false;

    menu.classList.remove('open');
    menu.inert = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('app-menu-open');

    document.removeEventListener('pointerdown', onOutsidePointer, true);
    document.removeEventListener('keydown', onMenuKeydown, true);
    window.removeEventListener('resize', onResize);

    if (focusTrigger) trigger.focus({ preventScroll: true });
  }

  function onOutsidePointer(e) {
    if (menu.contains(e.target) || trigger.contains(e.target)) return;
    closeMenu(false);
  }

  function onResize() {
    closeMenu(false);
  }

  function onMenuKeydown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;

    var list = visibleItems();
    if (!list.length) return;
    e.preventDefault();

    var current = list.indexOf(document.activeElement);
    var next;
    if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % list.length;
    else next = current <= 0 ? list.length - 1 : current - 1;

    list[next].focus({ preventScroll: true });
    list[next].scrollIntoView({ block: 'nearest' });
  }

  function init() {
    menu = document.getElementById('app-menu');
    trigger = document.getElementById('btn-app-menu');
    closeBtn = document.getElementById('app-menu-close');
    if (!menu || !trigger) return;

    menu.tabIndex = -1;
    menu.inert = true;

    var index = 0;
    menu.querySelectorAll('.am-grid .nav-btn').forEach(function (btn) {
      buildItem(btn, index++);
    });
    var settings = document.getElementById('btn-settings');
    if (settings) buildItem(settings, index++);

    // Static footer item (keyboard shortcuts) still gets a stagger slot.
    var shortcuts = document.getElementById('am-shortcuts');
    if (shortcuts) shortcuts.style.setProperty('--i', String(index++));

    // Safety net: any menu item without an explicit stagger index.
    menu.querySelectorAll('.am-item').forEach(function (el, i) {
      if (!el.style.getPropertyValue('--i')) el.style.setProperty('--i', String(i));
    });

    // Translate labels that were injected after the initial locale pass.
    var translate = function () {
      if (typeof window.applyI18nToStatic === 'function') window.applyI18nToStatic();
      if (trigger && trigger.title) trigger.setAttribute('aria-label', trigger.title);
      if (closeBtn && closeBtn.title) closeBtn.setAttribute('aria-label', closeBtn.title);
      var main = menu.querySelector('.app-menu-title-main');
      if (main) menu.setAttribute('aria-label', main.textContent);
    };
    translate();
    window.addEventListener('i18n-applied', translate);

    trigger.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) closeMenu(true);
      else openMenu();
    });

    closeBtn && closeBtn.addEventListener('click', function () {
      closeMenu(true);
    });

    menu.addEventListener('click', function (e) {
      var item = e.target.closest('.am-item');
      if (!item) return;

      if (item.id === 'am-shortcuts') {
        closeMenu(false);
        if (typeof window.showShortcuts === 'function') window.showShortcuts();
        return;
      }
      closeMenu(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
