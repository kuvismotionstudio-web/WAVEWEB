// ===== WAVEWEB — battery saver =====
// On a laptop that is running low, the browser stops what is only decoration
// (the moving new tab page, the glow around pages, the light under the
// pointer) and puts unused tabs to sleep after 5 minutes instead of an hour.
// Nothing a page does is changed. Loaded before motion.js.
'use strict';

(function powerSaver() {
  const LOW = 0.2;                                    // "low battery" starts here
  const MODES = ['low', 'battery', 'always', 'off'];  // settings.powerSaver
  const pill = $('power-pill');
  let battery = null;   // { charging, level }, or null when it cannot be read
  let bound = null;     // the battery object whose events are listened to
  let active = false;
  let calm = false;     // decoration is off: the saver, or the user's "animations" choice
  let paused = false;   // switched off by hand; comes back by itself next time

  const mode = () => (MODES.includes(settings.powerSaver) ? settings.powerSaver : 'low');

  function wanted() {
    const m = mode();
    if (m === 'off') return false;
    if (m === 'always') return true;
    if (!battery || battery.charging) return false;
    return m === 'battery' || battery.level <= LOW;
  }

  function apply(quiet) {
    const want = wanted();
    if (!want) paused = false;
    const on = want && !paused;
    // gamer mode (gamer.js) rests the decoration as well
    const still = on || wwLook.calm() || !!window.wwGamerCalm;
    if (still !== calm) {
      calm = still;
      window.wwPowerSave = still;
      document.body.classList.toggle('power-save', still);
      window.dispatchEvent(new Event('ww-power-save'));
    }
    if (on !== active) {
      active = on;
      if (on && !quiet) showToast(t('power.on'), 5000);
    }
    if (pill) {
      pill.hidden = !on;
      const level = battery && !battery.charging ? ' · ' + Math.round(battery.level * 100) + '%' : '';
      pill.title = t('power.pillTip') + level;
    }
  }

  async function read() {
    try {
      const b = await navigator.getBattery();
      if (b !== bound) {
        bound = b;
        b.addEventListener('chargingchange', refresh);
        b.addEventListener('levelchange', refresh);
      }
      battery = { charging: !!b.charging, level: Number(b.level) };
    } catch (_) {
      battery = null;
    }
  }

  async function refresh() {
    await read();
    apply(false);
  }

  pill?.addEventListener('click', () => {
    paused = true;
    apply(true);
    showToast(t(mode() === 'always' ? 'power.pausedAlways' : 'power.paused'), 5000);
  });

  $('setting-power-saver')?.addEventListener('change', e => {
    settings.powerSaver = MODES.includes(e.target.value) ? e.target.value : 'low';
    window.electronAPI.settingsSet(settings);
    paused = false;
    apply(true);
  });

  // What other parts of the browser ask: is the saver on, and how soon tabs sleep
  window.wwPower = {
    refresh,
    sync() { apply(true); },
    get active() { return active; },
    sleepMinutes(chosen) { return active ? 5 : chosen; },
  };

  (async () => {
    let saved = {};
    try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
    settings.powerSaver = MODES.includes(saved.powerSaver) ? saved.powerSaver : 'low';
    if ($('setting-power-saver')) $('setting-power-saver').value = settings.powerSaver;
    await read();
    apply(true);
  })();
})();
