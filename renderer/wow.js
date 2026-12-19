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
  // It is put inside what was clicked, so it moves, shrinks, scrolls and gets
  // covered together with it (a ripple drawn on a layer above stayed behind when
  // the button gave under the press or its panel slid away).
  const RIPPLE = 'button, .tab, .panel-item, .top-site, .bb-item, .set-cat, .nt-chip, .dock-app, .session-item';
  // things that vanish on the click (menus, lists of results) have no use for one
  const NO_RIPPLE = '.ctx-menu, .ctx-submenu, .cmd-modal, .qs-modal, #url-suggestions, #tab-search-modal, #window-controls, .tab-close';
  document.addEventListener('pointerdown', e => {
    if (!isOn() || e.button !== 0) return;
    const el = e.target.closest && e.target.closest(RIPPLE);
    if (!el || el.disabled || el.closest(NO_RIPPLE)) return;
    const r = el.getBoundingClientRect();
    if (r.width < 16 || r.height < 16 || r.width > 900 || r.height > 400) return;
    if (el.querySelectorAll(':scope > ww-rip').length > 1) return;
    // the click in the element's own measure: it may be drawn larger or smaller than it is laid out
    const w = el.offsetWidth || r.width;
    const h = el.offsetHeight || r.height;
    const x = (e.clientX - r.left) * (w / r.width);
    const y = (e.clientY - r.top) * (h / r.height);
    const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
    const rip = document.createElement('ww-rip');
    const dot = document.createElement('i');
    dot.style.cssText = `left:${(x - far).toFixed(1)}px;top:${(y - far).toFixed(1)}px;width:${(far * 2).toFixed(1)}px;height:${(far * 2).toFixed(1)}px`;
    rip.appendChild(dot);
    if (getComputedStyle(el).position === 'static') el.classList.add('ww-rip-host');
    el.appendChild(rip);
    let gone = false;
    const drop = () => {
      if (gone) return;
      gone = true;
      rip.remove();
      if (!el.querySelector(':scope > ww-rip')) el.classList.remove('ww-rip-host');
    };
    dot.addEventListener('animationend', drop);
    setTimeout(drop, 800);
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
  let inkTimer = 0;
  let lastActive = null;
  let lastIndex = -1;
  const vertical = () => !!tabsbar && tabsbar.classList.contains('vertical-mode');

  function endTravel() {
    clearTimeout(inkTimer);
    if (ink) ink.classList.remove('on', 'snap', 'out');
    if (tabsEl) tabsEl.classList.remove('ww-inked');
  }
  // The light exists only for the trip from the tab that was active to the one
  // that is now, so nothing has to be kept in step with tabs that resize, scroll
  // or get dragged about. Where the look gives the active tab a line of its own,
  // the light takes that line's size and colours and hands over to it on arrival;
  // where it does not, the light fades out once it is there.
  function travel(from, to) {
    endTravel();
    if (!ink || !isOn() || vertical() || !from || !from.isConnected || from.classList.contains('closing')) return;
    if (to.getAnimations().some(a => a.animationName === 'tabOpen' && a.playState === 'running')) return;   // a tab that is still arriving
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    if (a.width < 30 || b.width < 30) return;
    const line = getComputedStyle(to, '::after');
    const px = v => (/px$/.test(v) ? parseFloat(v) : NaN);
    const own = !!line && line.content !== 'none' && line.display !== 'none' && px(line.width) > 0 && px(line.height) > 0;
    const host = scroller.getBoundingClientRect();
    const lineH = own ? px(line.height) : 2;
    const kLeft = own ? (px(line.left) || 0) / b.width : 0.22;
    const kWidth = own ? px(line.width) / b.width : 0.56;
    const drop = (own ? px(line.bottom) || 0 : 0) + lineH;
    const at = r => `translate3d(${(r.left - host.left + scroller.scrollLeft + r.width * kLeft).toFixed(1)}px, ${(r.bottom - host.top + scroller.scrollTop - drop).toFixed(1)}px, 0) scaleX(${(r.width * kWidth / 100).toFixed(4)})`;
    ink.style.height = lineH + 'px';
    ink.style.background = own ? (line.backgroundImage !== 'none' ? line.backgroundImage : line.backgroundColor) : '';
    ink.style.boxShadow = own ? line.boxShadow : '';
    ink.style.borderRadius = own ? line.borderRadius : '';
    ink.classList.add('on', 'snap');
    ink.style.transform = at(a);
    void ink.offsetWidth;                 // the starting place counts before the trip begins
    ink.classList.remove('snap');
    ink.style.transform = at(b);
    if (own) {
      tabsEl.classList.add('ww-inked');
      inkTimer = setTimeout(endTravel, 420);
    } else {
      inkTimer = setTimeout(() => { ink.classList.add('out'); inkTimer = setTimeout(endTravel, 260); }, 400);
    }
  }

  if (tabsEl && scroller) {
    ink = document.createElement('div');
    ink.id = 'ww-tab-ink';
    ink.setAttribute('aria-hidden', 'true');
    scroller.appendChild(ink);

    new MutationObserver(() => {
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
        const from = lastActive;
        lastActive = active;
        lastIndex = index;
        travel(from, active);
      } else if (active) {
        lastIndex = index;
      }
    }).observe(tabsEl, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    tabsEl.addEventListener('dragstart', endTravel, true);
  }

  /* ---------- New tab tiles lean towards the pointer ---------- */
  const page = byId('newtab-page');
  if (page) {
    let tile = null;
    let queued = false;
    let px = 0;
    let py = 0;
    const rest = () => { if (tile) { tile.classList.remove('ww-tilt'); tile = null; } };
    page.addEventListener('pointermove', e => {
      if (!isOn()) { rest(); return; }
      const t = e.target.closest ? e.target.closest('.top-site') : null;
      if (t !== tile) { rest(); tile = t; }
      if (!tile) return;
      px = e.clientX; py = e.clientY;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (!tile) return;
        // measured where the tile is laid out, not where the lean has put it: the
        // lean must not feed back into itself
        const r = tile.getBoundingClientRect();
        const w = tile.offsetWidth;
        const h = tile.offsetHeight;
        if (!w || !h) return;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const clamp = v => Math.max(-1, Math.min(1, v));
        tile.style.setProperty('--tx', clamp((px - cx) / (w / 2)).toFixed(2));
        tile.style.setProperty('--ty', clamp((py - cy) / (h / 2)).toFixed(2));
        tile.classList.add('ww-tilt');
      });
    }, { passive: true });
    page.addEventListener('pointerleave', rest);
    page.addEventListener('dragstart', rest, true);
  }

  /* ---------- On or off ---------- */
  function sync() {
    const on = !reduced.matches && (root.dataset.motion || 'full') === 'full' && !window.wwPowerSave;
    root.classList.toggle('ww-wow', on);
    if (!on) { fx.replaceChildren(); delete root.dataset.tabDir; endTravel(); document.querySelectorAll('ww-rip').forEach(n => n.remove()); }
  }
  reduced.addEventListener('change', sync);
  new MutationObserver(sync).observe(root, { attributeFilter: ['data-motion'] });
  window.addEventListener('ww-power-save', sync);
  sync();
})();
