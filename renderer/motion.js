// ===== WAVEWEB — cursor light, star field on the new tab, status pills =====
// Loaded last. Purely visual: nothing here changes what the browser does.
'use strict';

const motionReduced = matchMedia('(prefers-reduced-motion: reduce)');

/* ============================================================
   CURSOR LIGHT
   Cards light up where the pointer is. The light is a child
   element added on first hover, positioned by two CSS variables,
   so it never competes with a card's own pseudo-elements.
   ============================================================ */
const SPOT_TARGETS = [
  '.top-site', '.newtab-widget', '.newtab-recent-card', '.nt-chip',
  '#browser-body .side-panel .settings-section', '#browser-body .side-panel .adblock-section', '.ab-stat-card',
  '.app-menu .am-item', '.note-item', '.ob2-feature', '.ob2-theme', '.dp-app', '.imp-row', '.powered-by',
  '.cmd-item', '.ts-item', '.qs-item', '.suggest-item',
].join(',');
let _spotOn = null;

function spotLeave() {
  if (!_spotOn) return;
  _spotOn.classList.remove('spot-on');
  _spotOn = null;
}

document.addEventListener('pointermove', e => {
  if (motionReduced.matches || window.wwPowerSave || e.pointerType === 'touch') return;
  const card = e.target instanceof Element ? e.target.closest(SPOT_TARGETS) : null;
  if (card !== _spotOn) spotLeave();
  if (!card) return;
  let spot = card.querySelector(':scope > .ww-spot');
  if (!spot) {
    // Only cards that are in normal flow or already positioned can host it
    if (getComputedStyle(card).position === 'static') card.classList.add('spot-host');
    spot = document.createElement('i');
    spot.className = 'ww-spot';
    spot.setAttribute('aria-hidden', 'true');
    card.appendChild(spot);
  }
  const r = card.getBoundingClientRect();
  spot.style.setProperty('--mx', (e.clientX - r.left) + 'px');
  spot.style.setProperty('--my', (e.clientY - r.top) + 'px');
  card.classList.add('spot-on');
  _spotOn = card;
}, { passive: true });
document.addEventListener('pointerleave', spotLeave);
window.addEventListener('blur', spotLeave);

/* ============================================================
   NEW TAB AT REST
   The new tab page is full of slow decoration: stars, waves, an
   aurora, drifting orbs. Every frame of it is redrawn through
   several blurs, which keeps the graphics card and one or two
   processor cores busy for as long as the page is on screen
   (measured). So when nobody is using the window - it is not the
   focused one, or nothing has been touched for a while - the
   decoration stops where it is, and the first move wakes it.
   Only never-ending animations are stopped; ones that bring
   something onto the page are left to finish.
   ============================================================ */
(function newTabRest() {
  const page = document.getElementById('newtab-page');
  if (!page) return;
  const IDLE_MS = 45000;      // no pointer or key for this long
  const UNFOCUSED_MS = 4000;  // or the window has not been the focused one for this long
  let lastInput = performance.now(), unfocusedSince = 0, resting = false, held = [];

  // Stops every never-ending animation that is running right now
  function hold() {
    const more = page.getAnimations({ subtree: true }).filter(a => {
      try { return a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity; } catch (_) { return false; }
    });
    more.forEach(a => { try { a.pause(); } catch (_) {} });
    held.push(...more);
  }
  function set(on) {
    if (on === resting) return;
    resting = on;
    document.body.classList.toggle('nt-rest', on);
    if (on) {
      held = [];
      hold();
    } else {
      // only those still in place: one replaced since (the page was hidden and
      // shown again) must not be started a second time next to its successor
      held.forEach(a => { try { if (a.playState === 'paused') a.play(); } catch (_) {} });
      held = [];
    }
    window.dispatchEvent(new Event('ww-nt-rest'));
  }
  function wake() {
    lastInput = performance.now();
    if (unfocusedSince) unfocusedSince = lastInput;
    // With the battery saver on the decoration stays still however much the
    // page is used
    if (window.wwPowerSave) return;
    if (resting) set(false);
  }
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(type, wake, { passive: true, capture: true });
  }
  window.addEventListener('focus', wake);
  // Shown again by something other than a click or a key (a shortcut pressed inside a page)
  new MutationObserver(() => {
    if (!page.classList.contains('active')) return;
    // Shown again: its animations have started afresh
    if (window.wwPowerSave) { if (resting) hold(); else set(true); } else if (resting) wake();
  }).observe(page, { attributeFilter: ['class'] });
  window.addEventListener('ww-power-save', () => {
    if (window.wwPowerSave) { if (page.classList.contains('active')) set(true); } else wake();
  });
  setInterval(() => {
    const now = performance.now();
    if (document.hasFocus()) unfocusedSince = 0;
    else if (!unfocusedSince) unfocusedSince = now;
    if (window.wwPowerSave) {
      // also catches animations that began after the page was shown
      if (page.classList.contains('active')) { if (resting) hold(); else set(true); }
      return;
    }
    if (resting || !page.classList.contains('active')) return;
    if ((unfocusedSince && now - unfocusedSince > UNFOCUSED_MS) || now - lastInput > IDLE_MS) set(true);
  }, 2000);
})();

/* ============================================================
   STAR FIELD
   Behind the new tab page: slow twinkling stars that drift a
   little against the pointer, and now and then a shooting star.
   Drawn only while the new tab page is on screen.
   ============================================================ */
(function starField() {
  const bg = document.getElementById('newtab-bg');
  const page = document.getElementById('newtab-page');
  if (!bg || !page) return;
  const canvas = document.createElement('canvas');
  canvas.id = 'newtab-stars';
  canvas.setAttribute('aria-hidden', 'true');
  bg.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let width = 0, height = 0, stars = [], frame = 0, last = 0;
  let px = 0, py = 0, tx = 0, ty = 0;
  let shot = null, nextShot = 0;
  let ink = '255, 255, 255', accent = '255, 26, 53';

  function palette() {
    const cs = getComputedStyle(document.documentElement);
    ink = cs.getPropertyValue('--ink-rgb').trim() || ink;
    accent = cs.getPropertyValue('--accent-rgb').trim() || accent;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(170, Math.round(width * height / 9000));
    stars = Array.from({ length: count }, () => ({
      x: Math.random(), y: Math.random(),
      depth: 0.25 + Math.random() * 0.75,             // nearer stars are bigger and move more
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 1.1,
      tinted: Math.random() < 0.16,
    }));
  }

  function draw(now) {
    const dt = Math.min(64, now - (last || now));
    last = now;
    // Ease toward the pointer so the parallax glides instead of snapping
    px += (tx - px) * 0.05;
    py += (ty - py) * 0.05;
    ctx.clearRect(0, 0, width, height);
    for (const star of stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(now * 0.001 * star.speed + star.phase);
      const x = star.x * width - px * 26 * star.depth;
      const y = star.y * height - py * 18 * star.depth;
      const radius = 0.5 + star.depth * 1.15;
      ctx.beginPath();
      ctx.fillStyle = `rgba(${star.tinted ? accent : ink}, ${(0.10 + 0.55 * star.depth) * twinkle})`;
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!shot && now > nextShot) {
      shot = { x: Math.random() * width * 0.7, y: Math.random() * height * 0.35, life: 0 };
      nextShot = now + 7000 + Math.random() * 11000;
    }
    if (shot) {
      shot.life += dt / 900;
      const hx = shot.x + shot.life * 300, hy = shot.y + shot.life * 120;
      const fade = Math.sin(Math.min(1, shot.life) * Math.PI);
      const trail = ctx.createLinearGradient(hx - 130, hy - 52, hx, hy);
      trail.addColorStop(0, `rgba(${accent}, 0)`);
      trail.addColorStop(1, `rgba(${ink}, ${0.75 * fade})`);
      ctx.strokeStyle = trail;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(hx - 130, hy - 52);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      if (shot.life >= 1) shot = null;
    }
    frame = requestAnimationFrame(draw);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    const visible = page.classList.contains('active') && !document.hidden
      && document.documentElement.dataset.ntbg !== 'solid' && document.documentElement.dataset.ntbg !== 'image';
    canvas.style.display = visible ? '' : 'none';
    if (!visible) return;
    if (!width) resize();
    palette();
    // At rest the stars stay on screen as one still picture
    if (motionReduced.matches || document.body.classList.contains('nt-rest')) { draw(performance.now()); cancelAnimationFrame(frame); return; }
    nextShot = performance.now() + 4000;
    frame = requestAnimationFrame(draw);
  }

  page.addEventListener('pointermove', e => {
    // With the battery saver on the background does not follow the pointer
    if (window.wwPowerSave) return;
    tx = e.clientX / window.innerWidth - 0.5;
    ty = e.clientY / window.innerHeight - 0.5;
    // The colour orbs lean the other way, for a little depth
    bg.style.setProperty('--par-x', (-tx * 22).toFixed(1) + 'px');
    bg.style.setProperty('--par-y', (-ty * 16).toFixed(1) + 'px');
  }, { passive: true });
  new ResizeObserver(() => { resize(); }).observe(bg);
  new MutationObserver(refresh).observe(page, { attributeFilter: ['class'] });
  new MutationObserver(refresh).observe(document.documentElement, { attributeFilter: ['data-theme', 'data-ntbg', 'style'] });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('ww-nt-rest', refresh);
  motionReduced.addEventListener('change', refresh);
  resize();
  refresh();
})();

/* ============================================================
   STATUS PILLS
   The status bar is a pair of small pills at the bottom of the
   window: zoom (only when it is not 100%) and the private-tab mark.
   ============================================================ */
document.getElementById('status-zoom')?.addEventListener('click', () => {
  const tab = tabs.find(candidate => candidate.id === activeTabId);
  if (!tab?.webview) return;
  tab.zoom = 1;
  tab.webview.setZoomFactor(1);
  updateStatusBar();
  showToast(t('toast.zoomReset'));
  if (typeof wwDaily !== 'undefined') wwDaily.zoomRemember(tab);
});
