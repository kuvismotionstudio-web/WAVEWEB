// ===== WAVEWEB — first-run onboarding and the update window =====
// Loaded before browser.js: it only defines functions, which browser.js calls
// once the app has started (startOnboarding, initUpdater).
'use strict';

function introEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

/* ============================================================
   ONBOARDING
   ============================================================ */
const OB_THEMES = [
  { id: 'default', key: 'settingsLbl.themeDefault', bg: '#0b0b13', bar: '#161622', accent: '#ff1a35' },
  { id: 'ocean', key: 'settingsLbl.themeOcean', bg: '#071019', bar: '#0e1c2b', accent: '#0078d4' },
  { id: 'sunset', key: 'settingsLbl.themeSunset', bg: '#150b12', bar: '#24121b', accent: '#ff7a3d' },
  { id: 'forest', key: 'settingsLbl.themeForest', bg: '#07110d', bar: '#0e1d16', accent: '#2fbf71' },
  { id: 'lavender', key: 'settingsLbl.themeLavender', bg: '#0e0b18', bar: '#191430', accent: '#9b7bff' },
  { id: 'graphite', key: 'settingsLbl.themeGraphite', bg: '#121214', bar: '#1d1d21', accent: '#9aa0ad' },
  { id: 'amoled', key: 'settingsLbl.themeAmoled', bg: '#000000', bar: '#0b0b0b', accent: '#ff1a35' },
  { id: 'light', key: 'settingsLbl.themeLight', bg: '#f3f4f8', bar: '#ffffff', accent: '#ff1a35' },
];
const OB_ACCENTS = ['ff1a35', 'ff8844', 'ffd060', '00d4a0', '0078d4', '6c63ff'];
const OB_STEPS = ['welcome', 'look', 'import', 'ai', 'done'];
const OB_HERO = { welcome: 'wave', look: 'palette', import: 'down', ai: 'bot', done: 'check' };
let _ob = null; // { overlay, step }

function obHeroIcon(name) {
  if (name === 'wave') {
    return '<svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M2 10 Q6 3 12 10 Q18 17 22 10" stroke-width="2.200"/><path d="M2 15.500 Q6 8.500 12 15.500 Q18 22.500 22 15.500" stroke-width="1.500" opacity="0.500"/></svg>';
  }
  return wwSvg(name).replace('width="16" height="16"', 'width="54" height="54"').replace('stroke-width="1.8"', 'stroke-width="1.500"');
}

function obStepBody(name) {
  const body = introEl('div', 'ob2-step');
  const h = (key) => body.appendChild(introEl('h2', 'ob2-title', t(key)));
  const p = (key) => body.appendChild(introEl('p', 'ob2-sub', t(key)));

  if (name === 'welcome') {
    h('onboard.welcome');
    p('onboard.sub');
    const grid = introEl('div', 'ob2-features');
    [['shield', 'onboard.fAdblock'], ['bot', 'onboard.fLocalAi'], ['layers', 'onboard.fSpaces'], ['palette', 'onboard.fThemes']].forEach(([icon, key], i) => {
      const card = introEl('div', 'ob2-feature');
      card.style.setProperty('--i', i);
      const tile = introEl('span', 'ob2-feature-icon');
      tile.innerHTML = wwSvg(icon);
      card.append(tile, introEl('span', '', t(key)));
      grid.appendChild(card);
    });
    body.appendChild(grid);
  }

  if (name === 'look') {
    h('onboard.lookTitle');
    p('onboard.lookSub');
    const themes = introEl('div', 'ob2-themes');
    const current = document.getElementById('setting-theme')?.value || 'default';
    OB_THEMES.forEach(theme => {
      const btn = introEl('button', 'ob2-theme' + (theme.id === current ? ' active' : ''));
      const preview = introEl('span', 'ob2-theme-preview');
      preview.style.background = theme.bg;
      const bar = introEl('i');
      bar.style.background = theme.bar;
      const dot = introEl('b');
      dot.style.background = theme.accent;
      dot.style.boxShadow = `0 0 10px ${theme.accent}`;
      preview.append(bar, dot);
      btn.append(preview, introEl('span', 'ob2-theme-name', t(theme.key).replace(/\s*\(.*\)$/, '')));
      btn.addEventListener('click', () => {
        themes.querySelectorAll('.ob2-theme').forEach(el => el.classList.toggle('active', el === btn));
        // The settings control owns the theme: it applies, pairs the accent and saves
        const select = document.getElementById('setting-theme');
        select.value = theme.id;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        obSyncAccents(body);
      });
      themes.appendChild(btn);
    });
    body.appendChild(themes);
    body.appendChild(introEl('div', 'ob2-label', t('settingsLbl.accent')));
    const accents = introEl('div', 'ob2-accents');
    OB_ACCENTS.forEach(color => {
      const btn = introEl('button', 'ob2-accent');
      btn.dataset.color = color;
      btn.style.setProperty('--c', '#' + color);
      btn.addEventListener('click', () => { selectAccent(color); obSyncAccents(body); });
      accents.appendChild(btn);
    });
    body.appendChild(accents);
    obSyncAccents(body);
  }

  if (name === 'import') {
    h('onboard.importTitle');
    p('onboard.importSub');
    const row = introEl('div', 'ob2-actions');
    const go = introEl('button', 'ob2-btn ob2-btn-main', t('onboard.importBtn'));
    go.addEventListener('click', () => importOpen());
    row.appendChild(go);
    body.appendChild(row);
    body.appendChild(introEl('p', 'ob2-hint', t('onboard.importHint')));
  }

  if (name === 'ai') {
    h('onboard.waveAi');
    p('onboard.aiSub');
    const row = introEl('div', 'ob2-actions');
    const load = introEl('button', 'ob2-btn ob2-btn-main', t('onboard.aiLoad'));
    load.addEventListener('click', () => {
      // ~2.3 GB: it downloads in the background while the tour goes on
      if (!aiPipeline) loadAIModel().catch(() => {});
      load.disabled = true;
      load.textContent = t('onboard.aiLoading');
    });
    row.appendChild(load);
    body.appendChild(row);
    body.appendChild(introEl('p', 'ob2-hint', t('onboard.poweredBy')));
  }

  if (name === 'done') {
    h('onboard.done');
    p('onboard.doneSub');
    const grid = introEl('div', 'ob2-keys');
    [['Ctrl+T', 'onboard.kNewTab'], ['Ctrl+L', 'onboard.kAddress'], ['Ctrl+K', 'onboard.kPalette'], ['Ctrl+I', 'onboard.kAi'], ['Ctrl+Tab', 'onboard.kSwitch'], ['?', 'onboard.kAll']].forEach(([keys, key]) => {
      const row = introEl('div', 'ob2-key');
      row.append(introEl('kbd', '', keys), introEl('span', '', t(key)));
      grid.appendChild(row);
    });
    body.appendChild(grid);
  }
  return body;
}

function obSyncAccents(scope) {
  const current = (localStorage.getItem('ww_accent_color') || 'ff1a35').toLowerCase();
  scope.querySelectorAll('.ob2-accent').forEach(btn => btn.classList.toggle('active', btn.dataset.color === current));
}

function obShow(step) {
  if (!_ob) return;
  step = Math.max(0, Math.min(OB_STEPS.length - 1, step));
  const back = step < _ob.step;
  _ob.step = step;
  const name = OB_STEPS[step];
  const { overlay } = _ob;
  overlay.querySelector('.ob2-hero-icon').innerHTML = obHeroIcon(OB_HERO[name]);
  overlay.querySelector('.ob2-count').textContent = String(step + 1).padStart(2, '0') + ' / ' + String(OB_STEPS.length).padStart(2, '0');
  const host = overlay.querySelector('.ob2-body');
  host.textContent = '';
  const body = obStepBody(name);
  body.classList.toggle('from-left', back);
  host.appendChild(body);
  overlay.querySelectorAll('.ob2-dot').forEach((dot, i) => {
    dot.classList.toggle('active', i === step);
    dot.classList.toggle('done', i < step);
  });
  overlay.querySelector('.ob2-prev').style.visibility = step === 0 ? 'hidden' : 'visible';
  overlay.querySelector('.ob2-next').textContent = step === OB_STEPS.length - 1 ? t('onboard.start') : t('onboard.next');
  overlay.querySelector('.ob2-skip').hidden = step === OB_STEPS.length - 1;
}

function startOnboarding() {
  const overlay = document.getElementById('onboarding-overlay');
  if (!overlay || _ob) return;
  overlay.textContent = '';
  overlay.classList.remove('hidden', 'closing');

  const card = introEl('div', 'ob2-card');
  const hero = introEl('div', 'ob2-hero');
  hero.innerHTML = `
    <div class="ob2-aurora"><i></i><i></i><i></i></div>
    <div class="ob2-hero-mark"><span class="ob2-hero-ring"></span><span class="ob2-hero-icon"></span></div>
    <svg class="ob2-waves" viewBox="0 0 600 120" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-linecap="round">
      <path d="M0 60 Q75 10 150 60 T300 60 T450 60 T600 60" stroke-width="2"/>
      <path d="M0 80 Q75 40 150 80 T300 80 T450 80 T600 80" stroke-width="1.5" opacity="0.5"/>
    </svg>
    <div class="ob2-brand">WAVEWEB</div>
    <div class="ob2-count"></div>`;
  const main = introEl('div', 'ob2-main');
  const skip = introEl('button', 'ob2-skip', t('onboard.skip'));
  skip.addEventListener('click', closeOnboarding);
  const body = introEl('div', 'ob2-body');
  const foot = introEl('div', 'ob2-foot');
  const prev = introEl('button', 'ob2-btn ob2-prev', t('onboard.back'));
  prev.addEventListener('click', () => obShow(_ob.step - 1));
  const dots = introEl('div', 'ob2-dots');
  OB_STEPS.forEach((_, i) => {
    const dot = introEl('button', 'ob2-dot');
    dot.addEventListener('click', () => obShow(i));
    dots.appendChild(dot);
  });
  const next = introEl('button', 'ob2-btn ob2-btn-main ob2-next');
  next.addEventListener('click', () => {
    if (_ob.step >= OB_STEPS.length - 1) closeOnboarding();
    else obShow(_ob.step + 1);
  });
  foot.append(prev, dots, next);
  main.append(skip, body, foot);
  card.append(hero, main);
  overlay.appendChild(card);

  _ob = { overlay, step: 0 };
  obShow(0);
  overlay.tabIndex = -1;
  overlay.onkeydown = e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next.click(); }
    if (e.key === 'ArrowLeft') obShow(_ob.step - 1);
    if (e.key === 'Escape') closeOnboarding();
  };
  overlay.focus();
}

function closeOnboarding() {
  localStorage.setItem('ww_onboarded', 'true');
  const overlay = document.getElementById('onboarding-overlay');
  if (!overlay || !_ob) return;
  _ob = null;
  overlay.classList.add('closing');
  setTimeout(() => { overlay.classList.add('hidden'); overlay.classList.remove('closing'); overlay.textContent = ''; }, 320);
}

/* ============================================================
   UPDATE WINDOW
   States: available (downloading) -> downloaded, or error.
   Checking is silent: nothing is shown until there is news.
   ============================================================ */
const WU_R = 54;
const WU_LEN = 2 * Math.PI * WU_R;
const wu = { state: null, version: '', current: '', percent: 0, speed: 0, transferred: 0, total: 0, notes: [], error: '', minimized: false, overlay: null, pill: null };

// Release notes arrive as HTML from the release page. Only their text is
// used, one line per list item, so nothing from the network is rendered as markup.
function wuParseNotes(raw) {
  let html = raw;
  if (Array.isArray(raw)) html = raw.map(item => (item && item.note) || '').join('\n');
  if (typeof html !== 'string' || !html.trim()) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let lines = [...doc.querySelectorAll('li')].map(li => li.textContent);
  if (!lines.length) lines = (doc.body.textContent || '').split('\n');
  return lines.map(line => line.replace(/\s+/g, ' ').trim()).filter(line => line.length > 2).slice(0, 7)
    .map(line => (line.length > 150 ? line.slice(0, 149) + '…' : line));
}

function wuStatusText() {
  if (wu.state === 'downloaded') return t('updater.readyBody');
  if (wu.state === 'error') return wu.error || t('updater.checkConn');
  const parts = [];
  if (wu.total) parts.push(`${formatBytes(wu.transferred)} ${t('updater.of')} ${formatBytes(wu.total)}`);
  if (wu.speed) parts.push(formatBytes(wu.speed) + '/s');
  return parts.length ? parts.join('  ·  ') : t('updater.starting');
}

function wuRingCenter() {
  if (wu.state === 'downloaded') return wwSvg('check').replace('width="16" height="16"', 'width="44" height="44"').replace('stroke-width="1.8"', 'stroke-width="2.200"');
  if (wu.state === 'error') return wwSvg('close').replace('width="16" height="16"', 'width="40" height="40"').replace('stroke-width="1.8"', 'stroke-width="2.200"');
  return `<span class="wu-pct"><b>${wu.percent}</b><i>%</i></span>`;
}

function wuTitle() {
  if (wu.state === 'downloaded') return t('updater.readyTitle');
  if (wu.state === 'error') return t('updater.failTitle');
  return t('updater.downloadingTitle');
}

// Updates the parts that change while downloading, without rebuilding the card.
function wuTick() {
  const offset = WU_LEN * (1 - (wu.state === 'downloaded' ? 1 : wu.percent / 100));
  if (wu.overlay) {
    wu.overlay.querySelector('.wu-arc').style.strokeDashoffset = offset;
    const pct = wu.overlay.querySelector('.wu-pct b');
    if (pct) pct.textContent = wu.percent;
    wu.overlay.querySelector('.wu-status').textContent = wuStatusText();
  }
  if (wu.pill) {
    wu.pill.dataset.state = wu.state;
    wu.pill.querySelector('.wu-pill-arc').style.strokeDashoffset = 2 * Math.PI * 9 * (1 - (wu.state === 'downloaded' ? 1 : wu.percent / 100));
    wu.pill.querySelector('.wu-pill-text').textContent = wu.state === 'downloaded'
      ? t('updater.pillDownloaded', { v: wu.version })
      : wu.state === 'error' ? t('updater.pillFailed') : t('updater.pillAvailable', { v: wu.version, pct: wu.percent });
  }
}

function wuClose() {
  wu.overlay?.remove();
  wu.pill?.remove();
  wu.overlay = wu.pill = null;
  wu.minimized = false;
}

function wuMinimize() {
  wu.overlay?.remove();
  wu.overlay = null;
  wu.minimized = true;
  if (wu.pill) return;
  const pill = introEl('button', 'wu-pill');
  pill.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" class="wu-pill-track"/><circle cx="12" cy="12" r="9" class="wu-pill-arc" stroke-dasharray="${(2 * Math.PI * 9).toFixed(2)}" transform="rotate(-90 12 12)"/></svg><span class="wu-pill-text"></span>`;
  pill.addEventListener('click', () => { wu.pill.remove(); wu.pill = null; wu.minimized = false; wuOpen(); });
  document.body.appendChild(pill);
  wu.pill = pill;
  wuTick();
}

function wuOpen() {
  wu.overlay?.remove();
  const overlay = introEl('div', 'wu-overlay');
  overlay.dataset.state = wu.state;
  const card = introEl('div', 'wu-card');
  card.innerHTML = `
    <div class="wu-aurora"><i></i><i></i></div>
    <div class="wu-hero">
      <svg class="wu-ring" width="148" height="148" viewBox="0 0 148 148">
        <circle cx="74" cy="74" r="${WU_R}" class="wu-track"/>
        <circle cx="74" cy="74" r="${WU_R}" class="wu-arc" stroke-dasharray="${WU_LEN.toFixed(2)}" transform="rotate(-90 74 74)"/>
      </svg>
      <div class="wu-center"></div>
    </div>
    <div class="wu-kicker"></div>
    <div class="wu-title"></div>
    <div class="wu-versions"><span class="wu-old"></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span class="wu-new"></span></div>
    <div class="wu-status"></div>
    <div class="wu-notes"><div class="wu-notes-title"></div><ul></ul></div>
    <div class="wu-actions"></div>`;
  card.querySelector('.wu-center').innerHTML = wuRingCenter();
  card.querySelector('.wu-kicker').textContent = t('updater.kicker');
  card.querySelector('.wu-title').textContent = wuTitle();
  card.querySelector('.wu-old').textContent = wu.current ? 'v' + wu.current : '';
  card.querySelector('.wu-new').textContent = 'v' + wu.version;
  if (!wu.current) card.querySelector('.wu-versions svg').remove();
  const notes = card.querySelector('.wu-notes');
  notes.hidden = !wu.notes.length || wu.state === 'error';
  notes.querySelector('.wu-notes-title').textContent = t('updater.whatsNew');
  wu.notes.forEach((line, i) => {
    const li = introEl('li', '', line);
    li.style.setProperty('--i', i);
    notes.querySelector('ul').appendChild(li);
  });
  const actions = card.querySelector('.wu-actions');
  const add = (label, main, run) => {
    const btn = introEl('button', 'wu-btn' + (main ? ' wu-btn-main' : ''), label);
    btn.addEventListener('click', run);
    actions.appendChild(btn);
  };
  if (wu.state === 'downloaded') {
    add(t('updater.later'), false, wuMinimize);
    add(t('updater.restartNow'), true, () => window.electronAPI.updateInstall());
  } else if (wu.state === 'error') {
    add(t('common.close'), false, wuClose);
    add(t('updater.retry'), true, () => { wuClose(); wu.state = null; window.electronAPI.updateCheck(); });
  } else {
    add(t('updater.background'), true, wuMinimize);
  }
  overlay.appendChild(card);
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) (wu.state === 'error' ? wuClose : wuMinimize)(); });
  document.body.appendChild(overlay);
  wu.overlay = overlay;
  wuTick();
}

function wuHandle(event, data) {
  data = data || {};
  if (event === 'available') {
    wu.state = 'available';
    wu.version = String(data.version || '');
    wu.percent = 0;
    wu.speed = wu.transferred = wu.total = 0;
    wu.notes = wuParseNotes(data.releaseNotes);
    wuClose();
    wuOpen();
  } else if (event === 'progress') {
    if (wu.state !== 'available') return;
    wu.percent = Math.max(0, Math.min(100, Math.round(data.percent || 0)));
    wu.speed = data.bytesPerSecond || 0;
    wu.transferred = data.transferred || 0;
    wu.total = data.total || 0;
    wuTick();
  } else if (event === 'downloaded') {
    wu.state = 'downloaded';
    if (data.version) wu.version = String(data.version);
    wu.percent = 100;
    // Minimised on purpose: the pill turns green instead of interrupting again
    if (wu.minimized) wuTick();
    else wuOpen();
  } else if (event === 'error') {
    // A failed background check (offline at start-up) is not worth a window
    if (wu.state !== 'available') return;
    wu.state = 'error';
    wu.error = String(data.message || '');
    if (wu.minimized) wuTick();
    else wuOpen();
  }
}

// A check the user asked for: unlike the silent one at start-up, it always
// answers, even when there is nothing new.
let _wuManual = null;
function wuCheckNow() {
  if (wu.state === 'available' || wu.state === 'downloaded') { if (wu.minimized) wu.pill?.click(); else wuOpen(); return; }
  clearTimeout(_wuManual);
  showToast('🔄 ' + t('updater.checking'), 2000);
  _wuManual = setTimeout(() => { _wuManual = null; showToast(t('updater.checkFail'), 3500); }, 12000);
  window.electronAPI.updateCheck();
}
function wuManualDone(message) {
  if (!_wuManual) return;
  clearTimeout(_wuManual);
  _wuManual = null;
  if (message) showToast(message, 3500);
}

function initUpdater() {
  window.electronAPI.getSystemInfo().then(info => { wu.current = (info && info.version) || ''; }).catch(() => {});
  window.electronAPI.on('update-available', data => { wuManualDone(''); wuHandle('available', data); });
  window.electronAPI.on('update-not-available', () => wuManualDone('✓ ' + t('updater.upToDate')));
  window.electronAPI.on('update-download-progress', data => wuHandle('progress', data));
  window.electronAPI.on('update-downloaded', data => wuHandle('downloaded', data));
  window.electronAPI.on('update-error', message => { console.warn('[updater] error:', message); wuManualDone(t('updater.checkFail')); wuHandle('error', { message }); });
  window.electronAPI.updateCheck();
}
