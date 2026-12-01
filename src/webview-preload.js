const { ipcRenderer } = require('electron');

// === MOUSE NAV ===
document.addEventListener('mouseup', (e) => {
  if (e.button === 3 || e.button === 4) {
    ipcRenderer.sendToHost('mouse-nav', e.button);
  }
});

// === CTRL+SCROLL ZOOM ===
document.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  e.stopPropagation();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  ipcRenderer.sendToHost('zoom', delta);
}, { passive: false });

// === TEXT SELECTION ===
// Tells the browser UI where a text selection is, so it can offer actions on
// it. Nothing is sent for form fields: those may hold passwords or card data.
(() => {
  let shown = false;
  const clear = () => { if (shown) { shown = false; ipcRenderer.sendToHost('selection-clear'); } };
  const report = () => {
    const sel = window.getSelection();
    const active = document.activeElement;
    const inField = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
    const text = sel && !sel.isCollapsed ? sel.toString().trim() : '';
    if (inField || text.length < 2 || text.length > 5000 || !sel.rangeCount) { clear(); return; }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (!r.width && !r.height) { clear(); return; }
    shown = true;
    ipcRenderer.sendToHost('selection', { text, x: r.left, y: r.top, w: r.width, h: r.height });
  };
  document.addEventListener('mouseup', e => { if (e.button === 0) setTimeout(report, 10); });
  document.addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') setTimeout(report, 10); });
  document.addEventListener('mousedown', clear, true);
  document.addEventListener('scroll', clear, true);
})();

// === STEALTH: Hide Electron from websites ===
try {
  // navigator.webdriver = false
  Object.defineProperty(navigator, 'webdriver', { get: () => false });

  // navigator.languages
  Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });

  // window.chrome object (sites check this to verify real Chrome)
  if (!window.chrome) {
    window.chrome = {};
  }
  if (!window.chrome.runtime) {
    window.chrome.runtime = {
      connect: function() {},
      sendMessage: function() {},
    };
  }

  // navigator.plugins — fake a few common Chrome plugins
  Object.defineProperty(navigator, 'plugins', {
    get: () => {
      const plugins = [
        { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
        { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '' },
        { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' },
      ];
      plugins.length = 3;
      return plugins;
    },
  });

  // navigator.platform
  Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });

  // Override permissions query for notifications (some sites check this)
  const origQuery = window.Notification?.permission ? Notification.permission : 'default';
  if (window.Notification) {
    Object.defineProperty(Notification, 'permission', { get: () => origQuery });
  }

  // Remove automation-related properties
  delete navigator.__proto__.webdriver;
} catch (_) {}
