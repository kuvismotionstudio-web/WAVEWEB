// ===== WAVEWEB — your own keyboard shortcuts =====
// The browser's shortcuts are handled in several places, each looking for its
// built-in keys. This file sits in front of them: a shortcut you have chosen
// is replayed as the built-in one, and a built-in one you have moved away
// does nothing. The choice is kept in settings.shortcuts ({ action: combo }).
// The window that shows the shortcuts ("?" or the menu) is where they are
// changed. Loaded after key-combo.js, before app-menu.js.
'use strict';

(function shortcuts() {
  const K = (key, code, mods = '') => ({ key, code, ctrl: mods.includes('c'), shift: mods.includes('s'), alt: mods.includes('a') });
  // def: the built-in combination; also: more built-in ones for the same thing;
  // ev: the key the existing handlers look for; run: done here directly.
  const ACTIONS = [
    { id: 'newTab', group: 'navigate', def: 'Ctrl+T', ev: K('t', 'KeyT', 'c') },
    { id: 'closeTab', group: 'navigate', def: 'Ctrl+W', ev: K('w', 'KeyW', 'c') },
    { id: 'reopenTab', group: 'navigate', def: 'Ctrl+Shift+T', ev: K('T', 'KeyT', 'cs') },
    { id: 'reload', group: 'navigate', def: 'Ctrl+R', ev: K('r', 'KeyR', 'c') },
    { id: 'addressBar', group: 'navigate', def: 'Ctrl+L', ev: K('l', 'KeyL', 'c') },
    { id: 'back', group: 'navigate', def: 'Alt+Left', ev: K('ArrowLeft', 'ArrowLeft', 'a') },
    { id: 'forward', group: 'navigate', def: 'Alt+Right', ev: K('ArrowRight', 'ArrowRight', 'a') },
    { id: 'tabSearch', group: 'navigate', def: 'Ctrl+Shift+A', ev: K('A', 'KeyA', 'cs') },
    { id: 'incognito', group: 'navigate', def: 'Ctrl+Shift+N', ev: K('N', 'KeyN', 'cs') },
    { id: 'nextTab', group: 'navigate', def: 'Ctrl+PageDown', run: () => stepTab(1) },
    { id: 'prevTab', group: 'navigate', def: 'Ctrl+PageUp', run: () => stepTab(-1) },
    { id: 'duplicateTab', group: 'navigate', def: '', run: () => { const tab = tabs.find(item => item.id === activeTabId); if (tab?.url) createTab(tab.url, tab.incognito); } },
    { id: 'pinTab', group: 'navigate', def: '', run: () => { if (activeTabId != null) pinTab(activeTabId); } },

    { id: 'palette', group: 'panels', def: 'Ctrl+K', ev: K('k', 'KeyK', 'c') },
    { id: 'history', group: 'panels', def: 'Ctrl+H', ev: K('h', 'KeyH', 'c') },
    { id: 'bookmarks', group: 'panels', def: 'Ctrl+B', ev: K('b', 'KeyB', 'c') },
    { id: 'downloads', group: 'panels', def: 'Ctrl+J', ev: K('j', 'KeyJ', 'c') },
    { id: 'ai', group: 'panels', def: 'Ctrl+I', ev: K('i', 'KeyI', 'c') },
    { id: 'notes', group: 'panels', def: 'Ctrl+M', ev: K('m', 'KeyM', 'c') },
    { id: 'passwords', group: 'panels', def: 'Ctrl+Shift+P', ev: K('P', 'KeyP', 'cs') },
    { id: 'sessions', group: 'panels', def: 'Ctrl+Shift+E', ev: K('E', 'KeyE', 'cs') },
    { id: 'extensions', group: 'panels', def: 'Ctrl+Shift+X', ev: K('X', 'KeyX', 'cs') },

    { id: 'find', group: 'page', def: 'Ctrl+F', ev: K('f', 'KeyF', 'c') },
    { id: 'zoomIn', group: 'page', def: 'Ctrl+=', also: ['Ctrl+Shift+='], ev: K('=', 'Equal', 'c') },
    { id: 'zoomOut', group: 'page', def: 'Ctrl+-', ev: K('-', 'Minus', 'c') },
    { id: 'zoomReset', group: 'page', def: 'Ctrl+0', ev: K('0', 'Digit0', 'c') },
    { id: 'print', group: 'page', def: 'Ctrl+P', ev: K('p', 'KeyP', 'c') },
    { id: 'reader', group: 'page', def: 'Ctrl+Shift+R', ev: K('R', 'KeyR', 'cs') },
    { id: 'screenshot', group: 'page', def: 'Ctrl+Shift+S', ev: K('S', 'KeyS', 'cs') },
    { id: 'bookmarkPage', group: 'page', def: 'Ctrl+D', ev: K('d', 'KeyD', 'c') },
    { id: 'viewSource', group: 'page', def: 'Ctrl+U', ev: K('u', 'KeyU', 'c') },
    { id: 'fullscreen', group: 'page', def: 'F11', ev: K('F11', 'F11') },

    { id: 'split', group: 'other', def: 'Ctrl+Shift+2', run: () => toggleSplit() },
    { id: 'canvas', group: 'other', def: 'Ctrl+Shift+O', ev: K('O', 'KeyO', 'cs') },
    { id: 'memory', group: 'other', def: 'Ctrl+Shift+F', ev: K('F', 'KeyF', 'cs') },
    { id: 'muteAll', group: 'other', def: 'Ctrl+Shift+M', ev: K('M', 'KeyM', 'cs') },
    { id: 'muteTab', group: 'other', def: '', run: () => { if (activeTabId != null) muteTab(activeTabId); } },
    { id: 'focusMode', group: 'other', def: '', run: () => focusOpen() },
    { id: 'darkMode', group: 'other', def: 'Ctrl+Shift+D', ev: K('D', 'KeyD', 'cs') },
    { id: 'devtools', group: 'other', def: 'F12', ev: K('F12', 'F12') },
  ];
  const GROUPS = ['navigate', 'panels', 'page', 'other'];
  // Shown in the window but not changeable: [keys, label key]
  const FIXED = [['F5', 'reloadAlt'], ['Ctrl+Tab', 'switcher'], ['Ctrl+1–9', 'tabN'], ['?', 'help']];
  function stepTab(by) {
    const list = typeof wsVisibleTabs === 'function' ? wsVisibleTabs() : tabs;
    const at = list.findIndex(tab => tab.id === activeTabId);
    if (list.length > 1 && at >= 0) switchTab(list[(at + by + list.length) % list.length].id);
  }
  // Never given to an action: editing keys, tab switching, closing the window
  const RESERVED = new Set([
    'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+Shift+Z', 'Ctrl+Shift+V',
    'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Alt+Tab', 'Alt+F4', 'Alt+Space', 'F5',
    'Ctrl+1', 'Ctrl+2', 'Ctrl+3', 'Ctrl+4', 'Ctrl+5', 'Ctrl+6', 'Ctrl+7', 'Ctrl+8', 'Ctrl+9',
    'Ctrl+Left', 'Ctrl+Right', 'Ctrl+Up', 'Ctrl+Down', 'Ctrl+Backspace', 'Ctrl+Delete', 'Ctrl+Home', 'Ctrl+End',
    'Ctrl+Shift+Left', 'Ctrl+Shift+Right', 'Ctrl+Shift+Up', 'Ctrl+Shift+Down', 'Ctrl+Shift+Home', 'Ctrl+Shift+End',
    'Ctrl+Enter', 'Ctrl+Shift+Enter', 'Alt+Enter', 'Ctrl+Space',
  ]);

  const byId = new Map(ACTIONS.map(action => [action.id, action]));
  const native = new Map();          // built-in combination -> action id
  const builtIn = action => [action.def, ...(action.also || [])].filter(Boolean);
  ACTIONS.forEach(action => builtIn(action).forEach(combo => native.set(combo, action.id)));
  const NONE = 'none';               // "no shortcut", chosen by the user
  let custom = {};                   // action id -> combination chosen by the user, or NONE
  let active = new Map();            // combination -> action id, as things stand now

  const comboNow = id => (custom[id] === NONE ? '' : custom[id] || byId.get(id).def);

  function recompute() {
    active = new Map();
    ACTIONS.forEach(action => {
      if (custom[action.id] === NONE) return;
      if (custom[action.id]) active.set(custom[action.id], action.id);
      else builtIn(action).forEach(combo => active.set(combo, action.id));
    });
  }
  function rebuild() {
    recompute();
    // The main process sees the keys pressed inside a page: tell it which new
    // combinations to hand over and which built-in ones to leave to the page.
    const extra = [], freed = [];
    // (actions done in this file are unknown to the main process even on their built-in keys)
    active.forEach((id, combo) => { if (native.get(combo) !== id || byId.get(id).run) extra.push(combo); });
    native.forEach((id, combo) => { if (!active.has(combo)) freed.push(combo); });
    try { window.electronAPI.shortcutsSet({ extra, freed }); } catch (_) {}
    document.querySelectorAll('[data-key-def]').forEach(el => { el.textContent = label(el.dataset.keyDef); });
    fixTitles();
    window.dispatchEvent(new Event('ww-keys'));
    if (!recording) render();
  }

  // "Ctrl+Left" -> "Ctrl+←", "Ctrl+=" -> "Ctrl++"
  const SHOW = { Left: '←', Right: '→', Up: '↑', Down: '↓', '=': '+' };
  const show = combo => (combo ? combo.split('+').map((part, i, all) => (i === all.length - 1 && SHOW[part]) || part).join('+') : '—');
  // For hints elsewhere (menu, command palette): given the built-in keys as
  // they are written there, returns the keys that do it now ('' when none).
  function label(text) {
    const combo = String(text || '').replace(/\+\+$/, '+=').replace(/\+(←|Strzałka w lewo|Left arrow)$/i, '+Left').replace(/\+(→|Strzałka w prawo|Right arrow)$/i, '+Right');
    const id = native.get(combo);
    if (!id) return text;
    const now = comboNow(id);
    return now ? show(now) : '';
  }

  // Tooltips that end with the keys, "Odśwież (Ctrl+R)": kept in step too.
  // Each element remembers the text it was given and what was written over it;
  // when something else (a change of language) sets a new text, that one is taken.
  const titles = new WeakMap();
  const TITLE_KEYS = /\s*\(((?:Ctrl|Alt|Shift)\+[^()]+|F\d{1,2})\)\s*$/;
  function fixTitle(el) {
    const title = el.getAttribute('title');
    if (title == null) return;
    let known = titles.get(el);
    if (!known || known.written !== title) {
      if (!TITLE_KEYS.test(title)) return;
      known = { given: title, written: title };
    }
    const keys = label(known.given.match(TITLE_KEYS)[1]);
    known.written = known.given.replace(TITLE_KEYS, keys ? ' (' + keys + ')' : '');
    titles.set(el, known);
    if (known.written !== title) el.setAttribute('title', known.written);
  }
  // buttons only: a tab's tooltip is the page's title, which is not ours to edit
  const fixTitles = () => document.querySelectorAll('button[title]').forEach(fixTitle);
  new MutationObserver(list => list.forEach(change => { if (change.target.tagName === 'BUTTON') fixTitle(change.target); }))
    .observe(document.documentElement, { attributes: true, attributeFilter: ['title'], subtree: true });

  // ----- the layer in front of the existing handlers
  const passing = new WeakSet();
  let recording = null;              // { id, done } while a new combination is awaited

  function fire(action) {
    if (action.run) { try { action.run(); } catch (_) {} return; }
    const ev = new KeyboardEvent('keydown', {
      key: action.ev.key, code: action.ev.code,
      ctrlKey: action.ev.ctrl, shiftKey: action.ev.shift, altKey: action.ev.alt,
      bubbles: true, cancelable: true,
    });
    passing.add(ev);
    document.dispatchEvent(ev);
  }

  window.addEventListener('keydown', e => {
    if (passing.has(e)) return;
    if (recording) { record(e); return; }
    const combo = wwCombo(e);
    if (!combo) return;
    const hit = active.get(combo);
    const builtIn = native.get(combo);
    if (!hit && !builtIn) return;
    const action = hit && byId.get(hit);
    // a built-in shortcut on its own keys: the existing handlers take it
    if (action && builtIn === hit && !action.run) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (action && !e.repeat) fire(action);
  }, true);

  // ----- choosing a new combination
  function check(combo, id) {
    if (!combo) return 'invalid';
    const parts = combo.split('+');
    const key = parts[parts.length - 1];
    const plain = !parts.includes('Ctrl') && !parts.includes('Alt');
    if (plain && !/^F\d{1,2}$/.test(key)) return 'needMod';
    if (RESERVED.has(combo) || key === 'Tab') return 'reserved';
    const owner = active.get(combo);
    if (owner && owner !== id) return 'taken:' + owner;
    return '';
  }

  function record(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return;
    const { id, done } = recording;
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey) { recording = null; done(''); return; }
    // Backspace or Delete alone: the action gets no shortcut at all
    if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey) { recording = null; set(id, NONE); done(''); return; }
    const combo = wwCombo(e);
    const problem = check(combo, id);
    if (problem) { done(problem, true); return; }   // stays waiting for another try
    recording = null;
    set(id, combo);
    done('');
  }

  function save() {
    settings.shortcuts = { ...custom };
    if (!Object.keys(custom).length) delete settings.shortcuts;
    window.electronAPI.settingsSet(settings);
  }
  function set(id, combo) {
    if (!byId.has(id)) return;
    const def = byId.get(id).def;
    if (!combo || combo === def || (combo === NONE && !def)) delete custom[id];
    else custom[id] = combo;
    rebuild();
    save();
  }
  function resetAll() {
    custom = {};
    rebuild();
    save();
  }

  // ----- the window
  const grid = $('shortcuts-grid');
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  let note = null;                   // the line under the title
  function say(text, bad) {
    if (!note) return;
    note.textContent = text || t('keys.hint');
    note.classList.toggle('bad', !!bad);
  }

  function render() {
    if (!grid) return;
    grid.textContent = '';
    const changed = Object.keys(custom).length > 0;
    const bar = el('div', 'sc-bar');
    note = el('div', 'sc-note', t('keys.hint'));
    const all = el('button', 'sc-reset-all', t('keys.resetAll'));
    all.hidden = !changed;
    all.addEventListener('click', () => { recording = null; resetAll(); render(); });
    bar.append(note, all);
    grid.appendChild(bar);

    GROUPS.forEach(group => {
      const box = el('div', 'sc-group');
      box.appendChild(el('div', 'sc-group-title', t('shortcuts.' + group)));
      ACTIONS.filter(action => action.group === group).forEach(action => {
        const row = el('div', 'sc-row');
        const key = el('button', 'sc-key' + (custom[action.id] ? ' changed' : ''));
        key.type = 'button';
        key.title = t('keys.change');
        key.appendChild(el('kbd', '', show(comboNow(action.id))));
        key.addEventListener('click', () => {
          if (recording) { recording = null; render(); return; }
          key.classList.add('recording');
          key.firstChild.textContent = '…';
          say(t('keys.press'));
          recording = {
            id: action.id,
            done: (problem, again) => {
              if (!problem) { render(); return; }
              const owner = problem.startsWith('taken:') ? t('keys.a.' + problem.slice(6)) : '';
              say(owner ? t('keys.taken', { name: owner }) : t('keys.' + problem), true);
              if (!again) render();
            },
          };
        });
        row.append(key, el('span', '', t('keys.a.' + action.id)));
        if (custom[action.id]) {
          const back = el('button', 'sc-reset', '↺');
          back.type = 'button';
          back.title = action.def ? t('keys.reset', { keys: show(action.def) }) : t('keys.resetNone');
          back.addEventListener('click', () => {
            recording = null;
            // its built-in keys may have been given to something else meanwhile
            const owner = action.def && active.get(action.def);
            if (owner && owner !== action.id) { render(); say(t('keys.taken', { name: t('keys.a.' + owner) }), true); return; }
            set(action.id, '');
            render();
          });
          row.appendChild(back);
        }
        box.appendChild(row);
      });
      if (group === 'other') {
        FIXED.forEach(([keys, name]) => {
          const row = el('div', 'sc-row sc-fixed');
          row.append(el('kbd', '', keys), el('span', '', t('keys.f.' + name)));
          box.appendChild(row);
        });
      }
      grid.appendChild(box);
    });
  }

  // leaving the window ends any waiting for a key
  new MutationObserver(() => {
    const popup = $('shortcuts-popup');
    if (popup.classList.contains('hidden') || popup.classList.contains('closing')) { if (recording) { recording = null; render(); } }
  }).observe($('shortcuts-popup'), { attributeFilter: ['class'] });
  window.addEventListener('i18n-applied', render);
  $('btn-shortcuts-open')?.addEventListener('click', () => showShortcuts());

  window.wwKeys = {
    label,
    get custom() { return { ...custom }; },
    set, resetAll,
    get recording() { return !!recording; },
  };

  (async () => {
    let saved = {};
    try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
    const stored = saved.shortcuts && typeof saved.shortcuts === 'object' ? saved.shortcuts : {};
    custom = {};
    recompute();
    // Only what still makes sense: a known action, an allowed combination, no
    // clashes. Taken in rounds, so two actions that swapped keys both fit.
    let waiting = Object.entries(stored).filter(([id, combo]) => byId.has(id) && typeof combo === 'string' && combo !== byId.get(id).def);
    for (let round = 0; round < 4 && waiting.length; round++) {
      const left = [];
      waiting.forEach(([id, combo]) => {
        if (combo !== NONE && check(combo, id)) { left.push([id, combo]); return; }
        custom[id] = combo;
        recompute();
      });
      if (left.length === waiting.length) break;
      waiting = left;
    }
    rebuild();
    settings.shortcuts = { ...custom };
    if (!Object.keys(custom).length) delete settings.shortcuts;
    render();
  })();
})();
