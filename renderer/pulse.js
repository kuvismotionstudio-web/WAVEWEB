// ===== WAVEWEB — the browser moving with the music =====
// While something audible plays, a glow in the accent colour over the
// browser's frame and a light behind the clock of the new tab page flash with
// every beat of the bass.
// The numbers come from renderer/audiotap.js (a measured copy of the tab's
// sound; nothing is recorded). Off until switched on in Settings → Appearance;
// it also rests with the battery saver, with animations set to calm and while
// the window is hidden. Only opacity and transform of its own layers change,
// and only when a beat lands (see flash()).
// Loaded after audiotap.js and shares the globals of browser.js.
'use strict';

const wwPulse = (function () {
  const root = document.documentElement;
  const mk = id => { const d = document.createElement('div'); d.id = id; d.className = 'pulse-layer'; d.setAttribute('aria-hidden', 'true'); return d; };
  const top = mk('pulse-top'), side = mk('pulse-side'), ntp = mk('pulse-ntp');
  document.body.append(top, side);
  const page = document.getElementById('newtab-page');
  const bg = document.getElementById('newtab-bg');
  if (page && bg) page.insertBefore(ntp, bg.nextSibling);
  const area = document.getElementById('content-area');

  let sideOn = false;
  function place() {
    if (!area) return;
    const r = area.getBoundingClientRect();
    top.style.width = innerWidth + 'px';
    top.style.height = Math.max(0, r.top) + 'px';
    side.style.top = r.top + 'px';
    side.style.width = Math.max(0, r.left) + 'px';
    side.style.height = r.height + 'px';
    sideOn = r.left >= 8 && r.height >= 8;
    side.hidden = !sideOn;
  }
  if (area) new ResizeObserver(place).observe(area);
  addEventListener('resize', place);
  place();

  const wanted = () => !!(typeof settings === 'object' && settings && settings.pulse === true) && !window.wwPowerSave && root.classList.contains('ww-wow');
  let stop = null, shown = false;
  const anims = new Map();

  // One flash per beat. The flash itself is an animation of opacity and
  // transform that the graphics card runs; between two beats the interface
  // does no work at all for it.
  function flash(el, frames, ms) {
    const old = anims.get(el);
    if (old) old.cancel();
    anims.set(el, el.animate(frames, { duration: ms, easing: 'cubic-bezier(0.16, 0.6, 0.3, 1)' }));
  }
  function paint(r) {
    if (!r.on) { rest(); return; }
    if (!shown) { shown = true; root.classList.add('ww-pulse'); }
    if (!r.hit) return;
    const p = r.hit;
    flash(top, [{ opacity: 0.22 + p * 0.73 }, { opacity: 0.22 }], 420);
    // a layer with no size (no tab strip at the side) cannot be animated by the
    // graphics card: its animation would be computed frame by frame instead
    if (sideOn) flash(side, [{ opacity: 0.22 + p * 0.73 }, { opacity: 0.22 }], 420);
    if (page && page.classList.contains('active')) {
      flash(ntp, [{ opacity: 0.24 + p * 0.66, transform: 'scale(' + (1 + p * 0.15).toFixed(3) + ')' }, { opacity: 0.24, transform: 'scale(1)' }], 460);
    }
  }
  function rest() {
    if (!shown) return;
    shown = false;
    root.classList.remove('ww-pulse');
    anims.forEach(a => a.cancel());
    anims.clear();
  }

  function sync() {
    const want = wanted() && typeof wwAudioTap !== 'undefined';
    if (want && !stop) stop = wwAudioTap.on(paint);
    else if (!want && stop) { stop(); stop = null; rest(); }
  }
  function set(on) {
    settings.pulse = !!on;
    try { window.electronAPI.settingsSet(settings); } catch (_) {}
    const box = document.getElementById('setting-pulse');
    if (box) box.checked = settings.pulse;
    sync();
  }

  window.addEventListener('ww-power-save', sync);
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
  document.getElementById('setting-pulse')?.addEventListener('change', e => set(e.target.checked));
  (async () => {
    let saved = {};
    try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
    settings.pulse = saved.pulse === true;
    const box = document.getElementById('setting-pulse');
    if (box) box.checked = settings.pulse;
    sync();
  })();

  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    const say = (key, fallback) => { const v = typeof t === 'function' ? t(key) : key; return v !== key ? v : fallback; };
    CMD_COMMANDS.push({
      get name() { return say('pulse.cmd', 'W rytm muzyki: włącz lub wyłącz'); },
      get desc() { return say('pulse.cmdDesc', 'Poświata przeglądarki pulsuje do tego, co gra'); },
      get cat() { return typeof t === 'function' ? t('cmd.cat.features') : ''; },
      icon: '🎵', action: () => { set(!settings.pulse); if (typeof showToast === 'function') showToast(say(settings.pulse ? 'pulse.on' : 'pulse.off', settings.pulse ? 'W rytm muzyki: włączone' : 'W rytm muzyki: wyłączone')); },
    });
  }

  return { set, isOn: () => !!stop, _sync: sync };
})();
