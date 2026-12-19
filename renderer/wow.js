// ===== WAVEWEB — the lively layer: ripples, pages that slide in from the side of
// their tab, a light that travels between tabs, sparks, tiles that lean =====
// The look of it all is in wow.css. Everything is off unless <html> carries
// "ww-wow": Animations set to Full, no reduced-motion wish from the system and
// no power saving. Nothing here runs on a timer; each effect answers something
// the person did, and its helper element removes itself afterwards.

(function () {
  'use strict';
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const isOn = () => root.classList.contains('ww-wow');
  const byId = id => document.getElementById(id);

  const fx = document.createElement('div');
  fx.id = 'ww-fx';
  fx.setAttribute('aria-hidden', 'true');
  document.body.appendChild(fx);

  // A helper element lives exactly as long as its animation.
  function selfRemoving(el, ms) {
    const drop = () => el.remove();
    el.addEventListener('animationend', e => { if (e.target === el || e.target.parentElement === el) drop(); });
    setTimeout(drop, ms);
    return el;
  }

  /* ---------- Ripple under a click ---------- */
  // Drawn on the layer above the interface, cut to the shape of what was
  // clicked, so no button has to change the way it is laid out.
  const RIPPLE = 'button, .tab, .panel-item, .top-site, .bb-item, .set-cat, .nt-chip, .dock-app, .session-item, .settings-row label, [role="button"]';
  // things that vanish on the click (menus, lists of results) would leave the ripple hanging in the air
  const NO_RIPPLE = '.ctx-menu, .ctx-submenu, .cmd-modal, .qs-modal, #url-suggestions, #tab-search-modal, #window-controls, .tab-close';
  document.addEventListener('pointerdown', e => {
    if (!isOn() || e.button !== 0 || fx.childElementCount > 14) return;
    const el = e.target.closest && e.target.closest(RIPPLE);
    if (!el || el.disabled || el.closest(NO_RIPPLE)) return;
    const r = el.getBoundingClientRect();
    if (r.width < 16 || r.height < 16 || r.width > 900 || r.height > 400) return;
    const far = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY));
    const clip = document.createElement('div');
    clip.className = 'ww-ripple-clip';
    clip.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(el).borderRadius}`;
    const dot = document.createElement('i');
    dot.style.cssText = `left:${e.clientX - r.left - far}px;top:${e.clientY - r.top - far}px;width:${far * 2}px;height:${far * 2}px`;
    clip.appendChild(dot);
    fx.appendChild(selfRemoving(clip, 900));
  }, { capture: true, passive: true });

  /* ---------- Sparks ---------- */
  function sparks(x, y) {
    if (!isOn()) return;
    const ring = document.createElement('div');
    ring.className = 'ww-ring';
    ring.style.cssText = `left:${x}px;top:${y}px`;
    fx.appendChild(selfRemoving(ring, 800));
    const box = document.createElement('div');
    box.style.cssText = `position:absolute;left:${x}px;top:${y}px`;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.35;
      const d = 34 + Math.random() * 46;
      const s = document.createElement('i');
      s.className = 'ww-spark';
      s.style.setProperty('--sx', (Math.cos(a) * d).toFixed(1) + 'px');
      s.style.setProperty('--sy', (Math.sin(a) * d).toFixed(1) + 'px');
      box.appendChild(s);
    }
    fx.appendChild(box);
    setTimeout(() => box.remove(), 900);
  }
  window.wwSparks = sparks;
  // A page was just bookmarked with the button in the address bar.
  const star = byId('btn-bookmark-page');
  if (star) {
    star.addEventListener('click', () => {
      const was = star.classList.contains('bookmarked');
      setTimeout(() => {
        if (was || !star.classList.contains('bookmarked')) return;
        const r = star.getBoundingClientRect();
        if (r.width) sparks(r.left + r.width / 2, r.top + r.height / 2);
      }, 220);
    });
  }

  /* ---------- Toolbar icons answer a click ---------- */
  const KICKS = { 'btn-reload': 'spin', 'btn-back': 'left', 'btn-forward': 'right', 'btn-home': 'hop', 'new-tab-btn': 'turn' };
  for (const [id, kind] of Object.entries(KICKS)) {
    const el = byId(id);
    if (!el) continue;
    const cls = 'ww-kick-' + kind;
    el.addEventListener('click', () => {
      if (!isOn()) return;
      el.classList.remove(cls);
      requestAnimationFrame(() => el.classList.add(cls));
    });
    el.addEventListener('animationend', e => { if (/^ww(Spin|Nudge|Hop|Turn)/.test(e.animationName)) el.classList.remove(cls); });
  }

  /* ---------- A band of light crosses the bars when a page has loaded ---------- */
  const bar = byId('loading-bar');
  const navbar = byId('navbar');
  const tabsbar = byId('tabsbar');
  let lastSweep = 0;
  if (bar && navbar) {
    new MutationObserver(() => {
      if (!isOn() || bar.style.width !== '100%') return;
      const now = performance.now();
      if (now - lastSweep < 1200) return;
      lastSweep = now;
      const n = navbar.getBoundingClientRect();
      let top = n.top;
      // the tab strip joins in when it lies above the address bar
      if (tabsbar && !tabsbar.classList.contains('vertical-mode')) {
        const t = tabsbar.getBoundingClientRect();
        if (t.height && t.bottom <= n.top + 2) top = t.top;
      }
      if (!n.width || n.bottom <= top) return;
      const sweep = document.createElement('div');
      sweep.className = 'ww-sweep';
      sweep.style.cssText = `left:${n.left}px;top:${top}px;width:${n.width}px;height:${n.bottom - top}px`;
      sweep.appendChild(document.createElement('i'));
      fx.appendChild(selfRemoving(sweep, 1100));
    }).observe(bar, { attributeFilter: ['style'] });
  }

  /* ---------- The same light runs along the address bar when it is clicked into ---------- */
  const urlBar = byId('url-bar');
  const urlWrap = byId('url-bar-wrapper');
  let lastBarSweep = 0;
  if (urlBar && urlWrap) {
    urlBar.addEventListener('focus', () => {
      const now = performance.now();
      if (!isOn() || now - lastBarSweep < 900) return;
      lastBarSweep = now;
      const r = urlWrap.getBoundingClientRect();
      if (!r.width) return;
      const sweep = document.createElement('div');
      sweep.className = 'ww-sweep';
      sweep.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(urlWrap).borderRadius}`;
      sweep.appendChild(document.createElement('i'));
      fx.appendChild(selfRemoving(sweep, 1100));
    });
  }

  /* ---------- Tabs: which side the page comes from, and the travelling light ---------- */
  const tabsEl = byId('tabs-container');
  const scroller = byId('tabs-scroll');
  let ink = null;
  let lastActive = null;
  let lastIndex = -1;
  const vertical = () => !!tabsbar && tabsbar.classList.contains('vertical-mode');

  function placeInk(snap) {
    if (!ink) return;
    const a = isOn() && !vertical() && tabsEl.querySelector('.tab.active:not(.closing)');
    if (!a) { ink.classList.remove('on'); tabsEl.classList.remove('ww-inked'); return; }
    const host = scroller.getBoundingClientRect();
    const r = a.getBoundingClientRect();
    if (!r.width) return;
    const x = r.left - host.left + scroller.scrollLeft + r.width * 0.22;
    const y = r.bottom - host.top + scroller.scrollTop - 2;
    if (snap || !ink.classList.contains('on')) {
      ink.classList.add('snap');
      requestAnimationFrame(() => requestAnimationFrame(() => ink.classList.remove('snap')));
    }
    ink.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scaleX(${(r.width * 0.56 / 100).toFixed(4)})`;
    ink.classList.add('on');
    tabsEl.classList.add('ww-inked');
  }
  let inkQueued = false;
  function queueInk(snap) {
    if (inkQueued) return;
    inkQueued = true;
    requestAnimationFrame(() => { inkQueued = false; placeInk(snap); });
  }

  if (tabsEl && scroller) {
    ink = document.createElement('div');
    ink.id = 'ww-tab-ink';
    scroller.appendChild(ink);

    new MutationObserver(records => {
      const list = [...tabsEl.querySelectorAll('.tab:not(.closing)')];
      const active = list.find(t => t.classList.contains('active')) || null;
      const index = active ? list.indexOf(active) : -1;
      if (active && active !== lastActive) {
        if (lastIndex !== -1) {
          // a tab that was just closed hands over to its neighbour: that one comes from the side it sits on
          const gone = !!lastActive && (!lastActive.isConnected || lastActive.classList.contains('closing'));
          const dir = gone ? (index < lastIndex ? 'prev' : 'next') : (index > lastIndex ? 'next' : 'prev');
          root.dataset.tabDir = vertical() ? (dir === 'next' ? 'down' : 'up') : dir;
        }
        lastActive = active;
        lastIndex = index;
        queueInk(false);
      } else if (active) {
        lastIndex = index;
      }
      // tabs came or went: the others change width for a moment, the light follows
      if (records.some(m => m.type === 'childList')) {
        queueInk(false);
        setTimeout(() => queueInk(false), 200);
        setTimeout(() => queueInk(false), 420);
      }
    }).observe(tabsEl, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });

    new ResizeObserver(() => queueInk(true)).observe(tabsEl);
    if (tabsbar) new MutationObserver(() => queueInk(true)).observe(tabsbar, { attributeFilter: ['class'] });
    window.addEventListener('resize', () => queueInk(true));
  }

  /* ---------- Rows of a side panel follow it in, only right after it opens ---------- */
  document.querySelectorAll('.side-panel').forEach(panel => {
    let timer = 0;
    new MutationObserver(records => {
      const opened = records.some(m => !/(^|\s)open(\s|$)/.test(m.oldValue || '')) && panel.classList.contains('open');
      if (!opened || !isOn()) return;
      panel.classList.add('ww-opening');
      clearTimeout(timer);
      timer = setTimeout(() => panel.classList.remove('ww-opening'), 900);
    }).observe(panel, { attributeFilter: ['class'], attributeOldValue: true });
  });

  /* ---------- New tab tiles lean towards the pointer ---------- */
  const page = byId('newtab-page');
  if (page) {
    let tile = null;
    let queued = false;
    let px = 0;
    let py = 0;
    const rest = () => { if (tile) { tile.classList.remove('ww-tilt'); tile = null; } };
    page.addEventListener('pointermove', e => {
      if (!isOn() || e.buttons) { rest(); return; }
      const t = e.target.closest ? e.target.closest('.top-site') : null;
      if (t !== tile) { rest(); tile = t; }
      if (!tile) return;
      px = e.clientX; py = e.clientY;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (!tile) return;
        const r = tile.getBoundingClientRect();
        if (!r.width) return;
        tile.style.setProperty('--tx', (((px - r.left) / r.width) * 2 - 1).toFixed(3));
        tile.style.setProperty('--ty', (((py - r.top) / r.height) * 2 - 1).toFixed(3));
        tile.classList.add('ww-tilted', 'ww-tilt');
      });
    }, { passive: true });
    page.addEventListener('pointerleave', rest);
    page.addEventListener('pointerdown', rest, { passive: true });
  }

  /* ---------- On or off ---------- */
  function sync() {
    const on = !reduced.matches && (root.dataset.motion || 'full') === 'full' && !window.wwPowerSave;
    root.classList.toggle('ww-wow', on);
    if (!on) { fx.replaceChildren(); delete root.dataset.tabDir; }
    queueInk(true);
  }
  reduced.addEventListener('change', sync);
  new MutationObserver(sync).observe(root, { attributeFilter: ['data-motion'] });
  window.addEventListener('ww-power-save', sync);
  sync();
})();
