// ===== WAVEWEB — one name for a key combination =====
// "Ctrl+Shift+T", "Alt+Left", "F11". Used by the browser window
// (shortcuts.js) and by the main process, which sees the keys pressed inside
// a page — both must call a combination the same thing.
// Returns '' for anything that cannot be a shortcut.
(function (root) {
  'use strict';
  var BY_CODE = {
    ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
    Equal: '=', NumpadAdd: '=', Minus: '-', NumpadSubtract: '-',
    Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
    BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`',
    Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Tab: 'Tab',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
    Insert: 'Insert', Delete: 'Delete', Backspace: 'Backspace',
  };
  var BY_KEY = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', '+': '=', ' ': 'Space' };

  function token(key, code) {
    key = String(key || '');
    code = String(code || '');
    // letters by what the key types, so other keyboard layouts work
    if (/^[a-z]$/i.test(key)) return key.toUpperCase();
    if (/^Digit\d$/.test(code)) return code.slice(5);
    if (/^Numpad\d$/.test(code)) return code.slice(6);
    if (/^F\d{1,2}$/.test(code)) return code;
    if (BY_CODE[code]) return BY_CODE[code];
    if (code) return '';
    // no physical key given: go by the character
    if (/^F\d{1,2}$/.test(key)) return key;
    if (BY_KEY[key]) return BY_KEY[key];
    if (BY_CODE[key]) return BY_CODE[key];
    return key.length === 1 ? key.toUpperCase() : '';
  }

  // Takes a DOM KeyboardEvent or Electron's "input" of before-input-event
  function wwCombo(e) {
    if (!e) return '';
    var ctrl = !!(e.ctrlKey || e.metaKey || e.control || e.meta);
    var alt = !!(e.altKey || e.alt);
    var shift = !!(e.shiftKey || e.shift);
    // Ctrl+Alt is AltGr: that is how ą, ę, € are typed
    if (ctrl && alt) return '';
    var key = token(e.key, e.code);
    if (!key) return '';
    return (ctrl ? 'Ctrl+' : '') + (alt ? 'Alt+' : '') + (shift ? 'Shift+' : '') + key;
  }

  if (typeof module === 'object' && module.exports) module.exports = wwCombo;
  else root.wwCombo = wwCombo;
})(this);
