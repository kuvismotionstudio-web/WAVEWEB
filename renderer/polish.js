// ===== WAVEWEB — line icons for menus, palette and toasts =====
// Menu and command definitions across the app name their icon with an emoji.
// This maps those emoji to one set of line icons that follow the text colour,
// so the definitions stay as they are.
'use strict';

const WW_ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9.5l4 5M21 9.5l-4 5"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.500 10.5z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  zoom: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4M8.500 11h5M11 8.500v5"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
  tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.500" cy="8.500" r="1.200"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.500 0 2-1 2-2s-.500-1.500.500-2.500S18 16 19 15a7 7 0 0 0 2-4.500C21 6 17 3 12 3z"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="7.500" r="1"/><circle cx="16" cy="10" r="1"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.200 3 14.800 0 18M12 3c-3 3.200-3 14.800 0 18"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  sparkle: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z"/>',
  incognito: '<path d="M3 13h18"/><path d="M6 13l2-7h8l2 7"/><circle cx="8" cy="17" r="2.500"/><circle cx="16" cy="17" r="2.500"/><path d="M10.500 17h3"/>',
  bookmark: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1"/><path d="M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  star: '<path d="M12 4l2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800z"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.010M12 12h.010M16 12h.010M8 16h.010M12 16h.010M16 16h.010"/>',
  puzzle: '<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/><path d="M16.500 4v7M13 7.500h7"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4M9 13h.010M15 13h.010M9.500 16h5"/>',
  down: '<path d="M12 4v11m0 0l-4-4m4 4l4-4"/><path d="M5 19h14"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3.500 8-7 10-3.500-2-7-5-7-10V6z"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.500" cy="10" r="1.500"/><path d="M21 16l-5-5-8 8"/>',
  print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
  wrench: '<path d="M15 5a4 4 0 0 0-5 5l-6 6 2.500 2.500 6-6a4 4 0 0 0 5-5l-2.500 2.500-2-2z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>',
  camera: '<rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="12" cy="13" r="3"/><path d="M8.500 7l1.500-2.500h4L15.500 7"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  note: '<path d="M6 4h9l4 4v12H6z"/><path d="M9 12h7M9 16h5"/>',
  book: '<path d="M4 5c3-1.200 5.500-1.200 8 0 2.500-1.200 5-1.200 8 0v14c-3-1.200-5.500-1.200-8 0-2.500-1.200-5-1.200-8 0z"/><path d="M12 5v14"/>',
  layers: '<path d="M12 4l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/>',
  ruler: '<path d="M4 16L16 4l4 4L8 20z"/><path d="M8 12l1.500 1.500M11 9l1.500 1.500M14 6l1.500 1.500"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  home: '<path d="M3 12l9-9 9 9"/><path d="M6 10v10h4v-6h4v6h4V10"/>',
  left: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  right: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M4.200 4.200l2.100 2.100M17.700 17.700l2.100 2.100M2.500 12h3M18.500 12h3M4.200 19.800l2.100-2.100M17.700 6.300l2.100-2.100"/>',
  undo: '<path d="M4 9h10a5 5 0 0 1 0 10H8"/><path d="M8 5L4 9l4 4"/>',
  timer: '<circle cx="12" cy="13.500" r="7.500"/><path d="M12 9.500v4l2.500 1.500M9.500 3h5"/>',
  keyboard: '<rect x="2.500" y="6" width="19" height="12" rx="2.500"/><path d="M6 10h.010M9 10h.010M12 10h.010M15 10h.010M18 10h.010M7 14h10"/>',
  command: '<path d="M9 9h6v6H9z"/><path d="M9 9V6.500A2.500 2.500 0 1 0 6.500 9H9zM15 9V6.500A2.500 2.500 0 1 1 17.500 9H15zM9 15v2.500A2.500 2.500 0 1 1 6.500 15H9zM15 15v2.500a2.500 2.500 0 1 0 2.500-2.500H15z"/>',
  split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500h.010"/>',
};

const WW_EMOJI_ICON = {
  '➕': 'plus', '🔄': 'reload', '📋': 'copy', '🔇': 'mute', '🌙': 'moon', '🔍': 'search', '🔎': 'zoom',
  '📌': 'pin', '🏷': 'tag', '🎨': 'palette', '✕': 'close', '❌': 'close', '🌐': 'globe', '💾': 'save',
  '🧹': 'sparkle', '🕵': 'incognito', '🔖': 'bookmark', '📜': 'code', '📎': 'link', '🔗': 'link',
  '📄': 'file', '⭐': 'star', '▶': 'play', '🧮': 'calc', '🧩': 'puzzle', '🤖': 'bot', '🡻': 'down',
  '⬇': 'down', '🛡': 'shield', '🗑': 'trash', '🖼': 'image', '🖨': 'print', '🖥': 'monitor', '📺': 'monitor',
  '🕐': 'clock', '🔧': 'wrench', '🔒': 'lock', '🔑': 'key', '📸': 'camera', '📱': 'phone', '📝': 'note',
  '📖': 'book', '📑': 'layers', '📐': 'ruler', '📊': 'chart', '📇': 'note', '💬': 'chat', '🏠': 'home',
  '⬅': 'left', '◀': 'left', '➡': 'right', '↗': 'external', '✓': 'check', '✏': 'edit', '⛶': 'expand',
  '1⃣': 'layers', '⚙': 'gear', '♻': 'undo', '⏱': 'timer', '⌨': 'keyboard', '⌘': 'command', '⧉': 'split', '⏻': 'close',
};

function wwSvg(name) {
  return `<svg class="ww-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${WW_ICONS[name]}</svg>`;
}

// Icon markup for an emoji; null when the emoji has no line icon.
function wwIconFor(emoji) {
  const name = WW_EMOJI_ICON[String(emoji || '').replace(/️/g, '').trim()];
  return name ? wwSvg(name) : null;
}

// Fills an element with the line icon for `emoji`, or with the text itself.
function wwSetIcon(el, emoji) {
  const svg = wwIconFor(emoji);
  if (svg) el.innerHTML = svg;
  else el.textContent = emoji;
}

// For template strings: the line icon, or the original value untouched
// (some entries carry their own SVG).
function wwIconHtml(value) {
  return wwIconFor(value) || value;
}

// Toast content: a message may start with an emoji that names its icon.
function wwToastParts(message) {
  const text = String(message);
  const match = text.match(/^(\p{Extended_Pictographic}️?|[✓✕])\s+/u);
  if (!match) return { icon: wwSvg('check'), text };
  return { icon: wwIconFor(match[1]) || wwSvg('info'), text: text.slice(match[0].length) };
}

// Find bar buttons used arrow characters
(function upgradeFindBar() {
  const set = (id, name) => { const el = document.getElementById(id); if (el) el.innerHTML = wwSvg(name); };
  set('find-prev', 'left');
  set('find-next', 'right');
  set('find-close', 'close');
})();
