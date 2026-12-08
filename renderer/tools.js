// ===== WAVEWEB — focus mode, screenshot editor, selection actions,
//       tab grouping, Dock reordering, extra commands =====
// Loaded last and shares the globals of the scripts before it.
'use strict';

function toolEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
const toolIcon = (name, size = 16) => wwSvg(name).replace('width="16" height="16"', `width="${size}" height="${size}"`);

/* ============================================================
   FOCUS MODE
   A timer; while it runs, pages on the blocked list are covered
   and muted in every tab.
   ============================================================ */
const FOCUS_DEFAULT_SITES = ['youtube.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'reddit.com', 'netflix.com', 'twitch.tv'];
const focus = {
  endsAt: Number(localStorage.getItem('ww_focus_ends') || 0), minutes: 25, timer: null,
  // for the summary at the end: when the session began and how many times a
  // blocked page was opened during it
  startedAt: Number(localStorage.getItem('ww_focus_start') || 0),
  hits: Number(localStorage.getItem('ww_focus_hits') || 0),
  seen: null,
};
const FOCUS_DAY = 86400000;
const focusTime = minutes => (minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : ''));
const focusLog = () => (Array.isArray(settings.focusLog) ? settings.focusLog : []);

const focusSites = () => (Array.isArray(settings.focusSites) ? settings.focusSites : FOCUS_DEFAULT_SITES);
const focusActive = () => focus.endsAt > Date.now();
function focusBlocked(url) {
  if (!focusActive()) return false;
  const host = getHost(url);
  return !!host && focusSites().some(site => host === site || host.endsWith('.' + site));
}
function focusLeft() {
  const s = Math.max(0, Math.ceil((focus.endsAt - Date.now()) / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// Brings every tab and the navbar pill in line with the current state.
function focusRefresh() {
  const active = focusActive();
  tabs.forEach(tab => {
    if (!tab.webview) return;
    const blocked = active && focusBlocked(tab.url);
    if (blocked !== !!tab.focusMuted) {
      // Throws until the page is ready; the flag is set only once it worked,
      // so the next tick tries again.
      try { tab.webview.setAudioMuted(blocked || !!tab.muted); tab.focusMuted = blocked; } catch (_) {}
    }
  });
  const pill = $('focus-pill');
  if (pill) {
    pill.hidden = !active;
    if (active) pill.querySelector('.focus-pill-time').textContent = focusLeft();
  }
  $('btn-focus')?.classList.toggle('active', active);
  const tab = tabs.find(candidate => candidate.id === activeTabId);
  const show = active && !!tab && !!tab.webview && focusBlocked(tab.url);
  let cover = $('focus-cover');
  // Each time a blocked page comes on screen counts as one attempt
  const seen = show ? tab.id + '|' + getHost(tab.url) : null;
  if (seen && seen !== focus.seen) {
    focus.hits++;
    localStorage.setItem('ww_focus_hits', String(focus.hits));
  }
  focus.seen = seen;
  if (!show) { cover?.remove(); return; }
  if (!cover) {
    cover = toolEl('div');
    cover.id = 'focus-cover';
    cover.innerHTML = `<div class="focus-cover-card">
      <div class="focus-cover-ring">${toolIcon('timer', 44)}</div>
      <div class="focus-cover-time"></div>
      <div class="focus-cover-title"></div>
      <div class="focus-cover-sub"></div>
      <div class="focus-cover-actions"><button class="ww-btn" data-act="back"></button><button class="ww-btn" data-act="end"></button></div>
    </div>`;
    cover.querySelector('[data-act="back"]').addEventListener('click', () => {
      const current = tabs.find(candidate => candidate.id === activeTabId);
      if (current?.webview?.canGoBack()) current.webview.goBack();
      else closeTab(activeTabId);
    });
    cover.querySelector('[data-act="end"]').addEventListener('click', () => focusStop(true));
    $('content-area').appendChild(cover);
  }
  cover.querySelector('.focus-cover-time').textContent = focusLeft();
  cover.querySelector('.focus-cover-title').textContent = t('focus.blockedTitle');
  cover.querySelector('.focus-cover-sub').textContent = t('focus.blockedSub', { host: getHost(tab.url) });
  cover.querySelector('[data-act="back"]').textContent = t('focus.goBack');
  cover.querySelector('[data-act="end"]').textContent = t('focus.end');
}

function focusTick() {
  if (!focusActive()) { focusStop(false); return; }
  focusRefresh();
}

function focusStart(minutes, planned) {
  if (!planned) focus.minutes = minutes;
  focus.endsAt = Date.now() + minutes * 60000;
  focus.startedAt = Date.now();
  focus.hits = 0;
  focus.seen = null;
  localStorage.setItem('ww_focus_ends', String(focus.endsAt));
  localStorage.setItem('ww_focus_start', String(focus.startedAt));
  localStorage.setItem('ww_focus_hits', '0');
  clearInterval(focus.timer);
  focus.timer = setInterval(focusTick, 1000);
  focusRefresh();
  showToast('⏱ ' + t(planned ? 'focus.startedPlan' : 'focus.started', { n: minutes }));
}

function focusStop(early) {
  const was = focus.endsAt > 0;
  const endedAt = Math.min(Date.now(), focus.endsAt);
  const startedAt = focus.startedAt;
  const hits = focus.hits;
  focus.endsAt = 0;
  focus.startedAt = 0;
  focus.hits = 0;
  focus.seen = null;
  localStorage.removeItem('ww_focus_ends');
  localStorage.removeItem('ww_focus_start');
  localStorage.removeItem('ww_focus_hits');
  clearInterval(focus.timer);
  focus.timer = null;
  focusRefresh();
  if (!was) return;
  // Never longer than planned, also when the browser was closed at the end
  const minutes = startedAt ? Math.max(0, Math.round((endedAt - startedAt) / 60000)) : 0;
  if (minutes >= 1) {
    settings.focusLog = [...focusLog(), { at: startedAt, min: minutes, hits, done: !early }].slice(-120);
    window.electronAPI.settingsSet(settings);
  }
  if (early) showToast(minutes >= 1 ? t('focus.stoppedSum', { time: focusTime(minutes) }) : t('focus.stopped'), 3500);
  else if (minutes < 1) showToast('✓ ' + t('focus.done'), 6000);
  else showToast('✓ ' + t('focus.doneSum', { time: focusTime(minutes), hits: hits ? tp('focus.hits', hits, { n: hits }) : t('focus.noHits') }), 9000);
}

// The last 7 days, for the line in the focus window
function focusWeek() {
  const since = Date.now() - 7 * FOCUS_DAY;
  const recent = focusLog().filter(entry => entry && entry.at >= since);
  return {
    sessions: recent.length,
    minutes: recent.reduce((sum, entry) => sum + (Number(entry.min) || 0), 0),
    hits: recent.reduce((sum, entry) => sum + (Number(entry.hits) || 0), 0),
  };
}

/* A session that starts by itself on chosen days at a chosen time.
   settings.focusPlan = { on, days: [0-6, Sunday first], from: 'HH:MM', minutes } */
function focusPlan() {
  const plan = settings.focusPlan && typeof settings.focusPlan === 'object' ? settings.focusPlan : {};
  return {
    on: plan.on === true,
    days: Array.isArray(plan.days) ? plan.days.filter(day => day >= 0 && day <= 6) : [1, 2, 3, 4, 5],
    from: /^\d\d:\d\d$/.test(plan.from) ? plan.from : '09:00',
    minutes: Math.max(5, Math.min(240, Number(plan.minutes) || 50)),
  };
}
function focusPlanCheck() {
  const plan = focusPlan();
  if (!plan.on || focusActive()) return;
  const now = new Date();
  if (!plan.days.includes(now.getDay())) return;
  const [hours, minutes] = plan.from.split(':').map(Number);
  const start = new Date(now);
  start.setHours(hours, minutes, 0, 0);
  const end = start.getTime() + plan.minutes * 60000;
  // not before its time, and not for a last minute that is hardly a session
  if (now.getTime() < start.getTime() || now.getTime() > end - 120000) return;
  // once per planned slot: ended early by hand, it does not start again
  const slot = start.toDateString() + ' ' + plan.from;
  if (localStorage.getItem('ww_focus_plan_done') === slot) return;
  localStorage.setItem('ww_focus_plan_done', slot);
  focusStart(Math.max(1, Math.round((end - now.getTime()) / 60000)), true);
}

function focusOpen() {
  $('focus-modal')?.remove();
  const overlay = toolEl('div', 'ww-modal');
  overlay.id = 'focus-modal';
  const card = toolEl('div', 'ww-modal-card focus-card');
  const close = () => overlay.remove();
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
  const head = toolEl('div', 'ww-modal-head');
  const x = toolEl('button', 'ww-modal-x', '✕');
  x.addEventListener('click', close);
  head.append(toolEl('div', 'ww-modal-title', t('focus.title')), x);
  card.appendChild(head);

  if (focusActive()) {
    const big = toolEl('div', 'focus-running', focusLeft());
    const hitsNow = () => (focus.hits ? tp('focus.hits', focus.hits, { n: focus.hits }) : t('focus.noHits'));
    const tries = toolEl('div', 'focus-week focus-center', hitsNow());
    const live = setInterval(() => {
      if (!overlay.isConnected) { clearInterval(live); return; }
      if (!focusActive()) { close(); return; }
      big.textContent = focusLeft();
      tries.textContent = hitsNow();
    }, 1000);
    card.append(big, toolEl('div', 'imp-hint focus-center', t('focus.running')), tries);
    const stop = toolEl('button', 'ww-btn focus-wide', t('focus.end'));
    stop.addEventListener('click', () => { focusStop(true); close(); });
    card.appendChild(stop);
  } else {
    card.appendChild(toolEl('div', 'imp-hint', t('focus.intro')));
    const week = focusWeek();
    card.appendChild(toolEl('div', 'focus-week', week.sessions
      ? [t('focus.week', { time: focusTime(week.minutes) }), tp('focus.sessions', week.sessions, { n: week.sessions }), week.hits ? tp('focus.hits', week.hits, { n: week.hits }) : t('focus.noHits')].join(' · ')
      : t('focus.weekNone')));
    card.appendChild(toolEl('div', 'ww-modal-sub', t('focus.length')));
    const chips = toolEl('div', 'focus-chips');
    let minutes = focus.minutes;
    const custom = toolEl('input', 'ws-input focus-custom');
    custom.type = 'number';
    custom.min = '1';
    custom.max = '240';
    custom.placeholder = t('focus.custom');
    [15, 25, 50, 90].forEach(value => {
      const chip = toolEl('button', 'focus-chip' + (value === minutes ? ' active' : ''), value + ' min');
      chip.addEventListener('click', () => {
        minutes = value;
        custom.value = '';
        chips.querySelectorAll('.focus-chip').forEach(other => other.classList.toggle('active', other === chip));
      });
      chips.appendChild(chip);
    });
    custom.addEventListener('input', () => {
      const value = Math.round(Number(custom.value));
      if (value >= 1 && value <= 240) { minutes = value; chips.querySelectorAll('.focus-chip').forEach(chip => chip.classList.remove('active')); }
    });
    custom.addEventListener('keydown', e => e.stopPropagation());
    chips.appendChild(custom);
    card.appendChild(chips);

    card.appendChild(toolEl('div', 'ww-modal-sub', t('focus.sites')));
    const list = toolEl('div', 'focus-sites');
    const draw = () => {
      list.textContent = '';
      focusSites().forEach(site => {
        const tag = toolEl('span', 'focus-site', site);
        const remove = toolEl('button', '', '✕');
        remove.addEventListener('click', () => {
          settings.focusSites = focusSites().filter(other => other !== site);
          window.electronAPI.settingsSet(settings);
          draw();
        });
        tag.appendChild(remove);
        list.appendChild(tag);
      });
    };
    draw();
    card.appendChild(list);
    const form = toolEl('form', 'ws-new');
    const input = toolEl('input', 'ws-input');
    input.placeholder = t('focus.addSite');
    input.addEventListener('keydown', e => e.stopPropagation());
    const add = toolEl('button', 'ww-btn-accent', '+');
    add.type = 'submit';
    form.append(input, add);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const host = (getHost(/^https?:/i.test(input.value) ? input.value : 'https://' + input.value.trim()) || '').replace(/^www\./, '');
      if (!host || !host.includes('.')) return;
      if (!focusSites().includes(host)) {
        settings.focusSites = [...focusSites(), host];
        window.electronAPI.settingsSet(settings);
      }
      input.value = '';
      draw();
    });
    card.appendChild(form);

    // Schedule
    const plan = focusPlan();
    const savePlan = () => { settings.focusPlan = { ...plan }; window.electronAPI.settingsSet(settings); };
    const planHead = toolEl('label', 'focus-plan-head');
    const planOn = toolEl('input');
    planOn.type = 'checkbox';
    planOn.checked = plan.on;
    planHead.append(planOn, toolEl('span', '', t('focus.plan')), toolEl('small', '', t('focus.planSub')));
    const planBody = toolEl('div', 'focus-plan');
    planBody.hidden = !plan.on;
    const days = toolEl('div', 'focus-days');
    const dayNames = t('focus.days').split(',');
    [1, 2, 3, 4, 5, 6, 0].forEach(day => {
      const chip = toolEl('button', 'focus-chip focus-day' + (plan.days.includes(day) ? ' active' : ''), dayNames[day] || String(day));
      chip.type = 'button';
      chip.addEventListener('click', () => {
        plan.days = plan.days.includes(day) ? plan.days.filter(other => other !== day) : [...plan.days, day];
        chip.classList.toggle('active', plan.days.includes(day));
        savePlan();
      });
      days.appendChild(chip);
    });
    const times = toolEl('div', 'focus-plan-times');
    const from = toolEl('input', 'ws-input');
    from.type = 'time';
    from.value = plan.from;
    from.addEventListener('change', () => { if (/^\d\d:\d\d$/.test(from.value)) { plan.from = from.value; savePlan(); } });
    const length = toolEl('input', 'ws-input');
    length.type = 'number';
    length.min = '5';
    length.max = '240';
    length.value = String(plan.minutes);
    length.addEventListener('change', () => {
      plan.minutes = Math.max(5, Math.min(240, Math.round(Number(length.value)) || 50));
      length.value = String(plan.minutes);
      savePlan();
    });
    [from, length].forEach(field => field.addEventListener('keydown', e => e.stopPropagation()));
    const fromBox = toolEl('label', '', t('focus.planFrom'));
    fromBox.appendChild(from);
    const lengthBox = toolEl('label', '', t('focus.planLen'));
    lengthBox.appendChild(length);
    times.append(fromBox, lengthBox);
    planBody.append(days, times);
    planOn.addEventListener('change', () => { plan.on = planOn.checked; planBody.hidden = !plan.on; savePlan(); });
    card.append(planHead, planBody);

    const start = toolEl('button', 'ww-btn-accent imp-run focus-start', t('focus.start'));
    start.addEventListener('click', () => { focusStart(minutes); close(); });
    card.appendChild(start);
  }
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  overlay.tabIndex = -1;
  overlay.focus();
}

$('btn-focus')?.addEventListener('click', focusOpen);
$('focus-pill')?.addEventListener('click', focusOpen);
if (focusActive()) focus.timer = setInterval(focusTick, 1000);
// The browser was closed when the time ran out: the session is closed now,
// and counted
else if (focus.endsAt) setTimeout(() => focusStop(false), 4000);
setTimeout(focusPlanCheck, 6000);
setInterval(focusPlanCheck, 30000);

/* ============================================================
   SCREENSHOT EDITOR
   Annotations are kept as a list of operations in image pixels
   and redrawn on every change, so undo is just "drop the last".
   ============================================================ */
const SHOT_COLORS = ['#ff1a35', '#ffd60a', '#30d158', '#0a84ff', '#ffffff', '#111111'];
let _shot = null;

function shotDrawOp(ctx, op, base) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = op.color;
  ctx.lineWidth = op.size;
  if (op.type === 'pen') {
    ctx.beginPath();
    op.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  } else if (op.type === 'rect') {
    ctx.strokeRect(Math.min(op.x0, op.x1), Math.min(op.y0, op.y1), Math.abs(op.x1 - op.x0), Math.abs(op.y1 - op.y0));
  } else if (op.type === 'arrow') {
    const angle = Math.atan2(op.y1 - op.y0, op.x1 - op.x0);
    const head = Math.max(12, op.size * 4);
    ctx.beginPath();
    ctx.moveTo(op.x0, op.y0);
    ctx.lineTo(op.x1 - Math.cos(angle) * head * 0.6, op.y1 - Math.sin(angle) * head * 0.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(op.x1, op.y1);
    ctx.lineTo(op.x1 - head * Math.cos(angle - 0.45), op.y1 - head * Math.sin(angle - 0.45));
    ctx.lineTo(op.x1 - head * Math.cos(angle + 0.45), op.y1 - head * Math.sin(angle + 0.45));
    ctx.closePath();
    ctx.fill();
  } else if (op.type === 'blur') {
    // Pixelation: the area is redrawn from the untouched picture at a
    // fraction of its size and scaled back up without smoothing.
    const x = Math.round(Math.min(op.x0, op.x1)), y = Math.round(Math.min(op.y0, op.y1));
    const w = Math.round(Math.abs(op.x1 - op.x0)), h = Math.round(Math.abs(op.y1 - op.y0));
    if (w > 2 && h > 2) {
      const block = Math.max(8, Math.round(Math.min(base.width, base.height) / 90));
      const small = document.createElement('canvas');
      small.width = Math.max(1, Math.ceil(w / block));
      small.height = Math.max(1, Math.ceil(h / block));
      small.getContext('2d').drawImage(base, x, y, w, h, 0, 0, small.width, small.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
    }
  } else if (op.type === 'text') {
    ctx.font = `600 ${op.size * 6 + 10}px "Segoe UI", system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.lineWidth = Math.max(3, op.size);
    ctx.strokeStyle = op.color === '#111111' ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.65)';
    ctx.strokeText(op.text, op.x, op.y);
    ctx.fillText(op.text, op.x, op.y);
  }
  ctx.restore();
}

function shotRender(extra) {
  const { canvas, base, ops } = _shot;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(base, 0, 0);
  ops.forEach(op => shotDrawOp(ctx, op, base));
  if (extra) shotDrawOp(ctx, extra, base);
}

function shotClose() {
  if (!_shot) return;
  _shot.overlay.remove();
  _shot = null;
}

// Opens the editor on a captured picture (a data: URL or a canvas).
async function openShotEditor(source, incognito) {
  shotClose();
  const base = document.createElement('canvas');
  if (source instanceof HTMLCanvasElement) {
    base.width = source.width;
    base.height = source.height;
    base.getContext('2d').drawImage(source, 0, 0);
  } else {
    const img = new Image();
    img.src = source;
    await img.decode();
    base.width = img.naturalWidth;
    base.height = img.naturalHeight;
    base.getContext('2d').drawImage(img, 0, 0);
  }
  const overlay = toolEl('div');
  overlay.id = 'shot-editor';
  const bar = toolEl('div', 'shot-bar');
  const stage = toolEl('div', 'shot-stage');
  const canvas = toolEl('canvas', 'shot-canvas');
  canvas.width = base.width;
  canvas.height = base.height;
  stage.appendChild(canvas);
  overlay.append(bar, stage);
  _shot = { overlay, canvas, base, ops: [], tool: 'arrow', color: SHOT_COLORS[0], size: 2, incognito: !!incognito };

  const group = () => { const g = toolEl('div', 'shot-group'); bar.appendChild(g); return g; };
  const tools = group();
  [['arrow', 'external'], ['rect', 'split'], ['pen', 'edit'], ['blur', 'incognito'], ['text', 'note']].forEach(([id, icon]) => {
    const btn = toolEl('button', 'shot-btn' + (id === _shot.tool ? ' active' : ''));
    btn.innerHTML = toolIcon(icon, 17);
    btn.title = t('shot.' + id);
    btn.dataset.tool = id;
    btn.addEventListener('click', () => {
      _shot.tool = id;
      tools.querySelectorAll('.shot-btn').forEach(other => other.classList.toggle('active', other === btn));
    });
    tools.appendChild(btn);
  });
  const colors = group();
  SHOT_COLORS.forEach(color => {
    const btn = toolEl('button', 'shot-color' + (color === _shot.color ? ' active' : ''));
    btn.style.setProperty('--c', color);
    btn.addEventListener('click', () => {
      _shot.color = color;
      colors.querySelectorAll('.shot-color').forEach(other => other.classList.toggle('active', other === btn));
    });
    colors.appendChild(btn);
  });
  const sizes = group();
  [1, 2, 4].forEach(size => {
    const btn = toolEl('button', 'shot-btn shot-size' + (size === _shot.size ? ' active' : ''));
    const dot = toolEl('i');
    dot.style.width = dot.style.height = (size * 3 + 3) + 'px';
    btn.appendChild(dot);
    btn.addEventListener('click', () => {
      _shot.size = size;
      sizes.querySelectorAll('.shot-btn').forEach(other => other.classList.toggle('active', other === btn));
    });
    sizes.appendChild(btn);
  });
  const actions = group();
  actions.classList.add('shot-actions');
  const action = (icon, key, main, run) => {
    const btn = toolEl('button', 'shot-btn shot-action' + (main ? ' shot-main' : ''));
    btn.innerHTML = toolIcon(icon, 16) + `<span>${esc(t(key))}</span>`;
    btn.addEventListener('click', run);
    actions.appendChild(btn);
    return btn;
  };
  action('undo', 'shot.undo', false, () => { _shot.ops.pop(); shotRender(); });
  action('save', 'shot.save', false, async () => {
    const saved = await window.electronAPI.screenshotSave({ dataUrl: canvas.toDataURL('image/png'), filename: `waveweb-screenshot-${Date.now()}.png`, incognito: _shot.incognito });
    showToast(saved ? '💾 ' + t('shot.saved') : t('shot.saveFail'));
    if (saved) shotClose();
  });
  action('copy', 'shot.copy', true, () => {
    canvas.toBlob(async blob => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast('📋 ' + t('toast.shotCopied'));
        shotClose();
      } catch (_) { showToast(t('shot.copyFail')); }
    }, 'image/png');
  });
  action('close', 'common.close', false, shotClose);

  // Pointer position in image pixels (the canvas is shown scaled to fit)
  const at = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height };
  };
  const scale = () => canvas.width / canvas.getBoundingClientRect().width;
  let draft = null;
  canvas.addEventListener('pointerdown', async e => {
    if (e.button !== 0) return;
    const p = at(e);
    const size = _shot.size * 2 * scale();
    if (_shot.tool === 'text') {
      const text = await wwPrompt(t('shot.textPrompt'), '');
      if (text && _shot) { _shot.ops.push({ type: 'text', color: _shot.color, size: _shot.size * scale(), text, x: p.x, y: p.y }); shotRender(); }
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    draft = _shot.tool === 'pen'
      ? { type: 'pen', color: _shot.color, size, points: [p] }
      : { type: _shot.tool, color: _shot.color, size, x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  });
  canvas.addEventListener('pointermove', e => {
    if (!draft) return;
    const p = at(e);
    if (draft.type === 'pen') draft.points.push(p);
    else { draft.x1 = p.x; draft.y1 = p.y; }
    shotRender(draft);
  });
  const finish = () => {
    if (!draft) return;
    const moved = draft.type === 'pen' ? draft.points.length > 1 : Math.hypot(draft.x1 - draft.x0, draft.y1 - draft.y0) > 4;
    if (moved) _shot.ops.push(draft);
    draft = null;
    shotRender();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  overlay.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') shotClose();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { _shot.ops.pop(); shotRender(); }
    e.stopPropagation();
  });
  document.body.appendChild(overlay);
  overlay.tabIndex = -1;
  overlay.focus();
  shotRender();
}

/* ============================================================
   SELECTION ACTIONS
   The page reports a text selection (webview-preload.js); a small
   bar with actions is shown above it.
   ============================================================ */
let _selBar = null;
function selHide() {
  _selBar?.remove();
  _selBar = null;
}

function selShow(tab, wv, info) {
  selHide();
  if (settings.selectionBar === false || tab.id !== activeTabId) return;
  const text = String(info.text || '').trim();
  if (text.length < 2) return;
  const bar = toolEl('div');
  bar.id = 'sel-bar';
  const add = (icon, key, run) => {
    const btn = toolEl('button', 'sel-btn');
    btn.innerHTML = toolIcon(icon, 15) + `<span>${esc(t(key))}</span>`;
    // mousedown: a click would first take the focus (and the selection) away
    btn.addEventListener('mousedown', e => { e.preventDefault(); selHide(); run(); });
    bar.appendChild(btn);
  };
  const engine = SEARCH_ENGINES[settings.searchEngine] || SEARCH_ENGINES.google;
  add('search', 'sel.search', () => createTab(engine + encodeURIComponent(text), tab.incognito));
  add('globe', 'sel.translate', () => createTab('https://translate.google.com/?sl=auto&tl=' + (LANG === 'en' ? 'en' : 'pl') + '&text=' + encodeURIComponent(text.slice(0, 4000)), tab.incognito));
  add('bot', 'sel.ask', () => {
    if (activePanel !== 'ai-sidebar') openPanel('ai-sidebar');
    const input = $('ai-input');
    input.value = t('sel.askPrefix') + ' "' + text.slice(0, 1500) + '"';
    input.focus();
  });
  if (!tab.incognito) {
    add('note', 'sel.note', () => {
      notes.unshift({ id: uid(), title: (tab.title || getHost(tab.url) || '').slice(0, 60), body: text + '\n\n' + (tab.url || ''), updated: new Date().toISOString() });
      saveNotes();
      showToast('📝 ' + t('sel.noted'));
      if (activePanel === 'notes') renderNotesList();
    });
  }
  add('copy', 'sel.copy', () => { navigator.clipboard.writeText(text); showToast('📋 ' + t('sel.copied')); });
  if (!tab.incognito && /^https?:/i.test(tab.url || '') && typeof watchSelection === 'function') add('eye', 'sel.watch', () => watchSelection(wv, tab));
  document.body.appendChild(bar);
  // The page reports CSS pixels of its own viewport; the host sees them zoomed
  let zoom = 1;
  try { zoom = wv.getZoomFactor(); } catch (_) {}
  const r = wv.getBoundingClientRect();
  const w = bar.getBoundingClientRect().width;
  const cx = r.left + (info.x + info.w / 2) * zoom;
  const top = r.top + info.y * zoom;
  bar.style.left = Math.round(Math.max(r.left + 8, Math.min(cx - w / 2, r.right - w - 8))) + 'px';
  bar.style.top = Math.round(top - 48 < r.top + 4 ? Math.min(r.bottom - 44, top + info.h * zoom + 10) : top - 48) + 'px';
  _selBar = bar;
}

// Called from the tab webview's ipc-message handler in browser.js.
function selOnMessage(tab, wv, e) {
  if (e.channel === 'selection') selShow(tab, wv, e.args[0] || {});
  else if (e.channel === 'selection-clear') selHide();
}
document.addEventListener('mousedown', e => { if (_selBar && !_selBar.contains(e.target)) selHide(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') selHide(); });
$('setting-selection-bar')?.addEventListener('change', e => {
  settings.selectionBar = e.target.checked;
  window.electronAPI.settingsSet(settings);
  if (!e.target.checked) selHide();
});

/* ============================================================
   TAB GROUPS: group by site, collapse, ungroup
   ============================================================ */
const collapsedGroups = new Set();

function groupBySite() {
  const visible = typeof wsVisibleTabs === 'function' ? wsVisibleTabs() : tabs;
  const byHost = new Map();
  visible.forEach(tab => {
    const host = (getHost(tab.url) || '').replace(/^www\./, '');
    if (!host || tab.pinned) return;
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host).push(tab);
  });
  let made = 0;
  let colorIndex = 0;
  byHost.forEach((members, host) => {
    if (members.length < 2) return;
    made++;
    const color = GROUP_COLORS[(colorIndex++ * 3 + 5) % GROUP_COLORS.length];
    // Members line up right after the first of them
    const anchor = members[0];
    members.forEach((tab, i) => {
      tab.group = host;
      if (i > 0) {
        tabs.splice(tabs.indexOf(tab), 1);
        tabs.splice(tabs.indexOf(anchor) + i, 0, tab);
      }
      setGroupColor(tab.id, color);
    });
  });
  // The tab strip follows the new order
  tabs.forEach(tab => {
    const el = document.querySelector(`.tab[data-tab-id="${CSS.escape(tab.id)}"]`);
    if (el) tabsContainer.appendChild(el);
  });
  updateTabGroups();
  showToast(made ? tp('group.made', made, { n: made }) : t('group.none'));
}

function groupUngroup(name) {
  collapsedGroups.delete(name);
  tabs.filter(tab => tab.group === name).forEach(tab => setGroupColor(tab.id, ''));
  updateTabGroups();
}

function groupToggle(name) {
  if (collapsedGroups.has(name)) collapsedGroups.delete(name);
  else collapsedGroups.add(name);
  groupsApply();
  // A collapsed group cannot hold the tab on screen
  const active = tabs.find(tab => tab.id === activeTabId);
  if (active && active.group === name && collapsedGroups.has(name)) {
    const pool = typeof wsVisibleTabs === 'function' ? wsVisibleTabs() : tabs;
    const other = pool.find(tab => !collapsedGroups.has(tab.group));
    if (other) switchTab(other.id);
    else createTab();
  }
}

// Called at the end of updateTabGroups() in browser.js.
function groupsApply() {
  const names = new Set(tabs.map(tab => tab.group).filter(Boolean));
  [...collapsedGroups].forEach(name => { if (!names.has(name)) collapsedGroups.delete(name); });
  tabs.forEach(tab => {
    document.querySelector(`.tab[data-tab-id="${CSS.escape(tab.id)}"]`)?.classList.toggle('group-collapsed', !!tab.group && collapsedGroups.has(tab.group));
  });
  document.querySelectorAll('#tab-group-bar .tab-group-pill').forEach(pill => {
    pill.classList.toggle('collapsed', collapsedGroups.has(pill.dataset.group));
  });
}
$('tab-group-bar')?.addEventListener('click', e => {
  const pill = e.target.closest('.tab-group-pill');
  if (pill) groupToggle(pill.dataset.group);
});
$('tab-group-bar')?.addEventListener('contextmenu', e => {
  const pill = e.target.closest('.tab-group-pill');
  if (!pill) return;
  e.preventDefault();
  const name = pill.dataset.group;
  createContextMenu([
    { icon: collapsedGroups.has(name) ? '⛶' : '📑', label: collapsedGroups.has(name) ? t('group.expand') : t('group.collapse'), action: () => groupToggle(name) },
    { icon: '🏷', label: t('group.ungroup'), action: () => groupUngroup(name) },
    { separator: true },
    { icon: '✕', label: t('group.close'), action: () => tabs.filter(tab => tab.group === name).forEach(tab => closeTab(tab.id)) },
  ], e.clientX, e.clientY);
});

/* ============================================================
   DOCK: drag to reorder
   ============================================================ */
(function dockReorder() {
  const list = $('dock-apps');
  if (!list) return;
  let dragged = null;
  const clear = () => list.querySelectorAll('.drop-before, .drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
  list.addEventListener('dragstart', e => {
    const btn = e.target.closest('.dock-app');
    if (!btn) return;
    dragged = btn.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragged);
    btn.classList.add('dragging');
    dockTipHide();
  });
  list.addEventListener('dragover', e => {
    if (!dragged) return;
    e.preventDefault();
    clear();
    const btn = e.target.closest('.dock-app');
    if (!btn || btn.dataset.id === dragged) return;
    const r = btn.getBoundingClientRect();
    btn.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
  });
  list.addEventListener('drop', e => {
    if (!dragged) return;
    e.preventDefault();
    const btn = e.target.closest('.dock-app');
    if (btn && btn.dataset.id !== dragged) {
      const moving = dock.apps.find(app => app.id === dragged);
      const rest = dock.apps.filter(app => app.id !== dragged);
      const r = btn.getBoundingClientRect();
      const index = rest.findIndex(app => app.id === btn.dataset.id) + (e.clientY < r.top + r.height / 2 ? 0 : 1);
      rest.splice(index, 0, moving);
      dock.apps = rest;
      dockSave();
      renderDock();
    }
  });
  list.addEventListener('dragend', () => {
    dragged = null;
    clear();
    list.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
  });
})();

/* ============================================================
   EXTRA COMMANDS
   ============================================================ */
CMD_COMMANDS.push(
  { name: 'Tryb skupienia', desc: 'Timer z blokadą rozpraszających stron', icon: '⏱', action: () => focusOpen(), cat: 'Funkcje' },
  { name: 'Pogrupuj karty według stron', desc: 'Karty z tej samej witryny trafiają do jednej grupy', icon: '📑', action: () => groupBySite(), cat: 'Karty' },
  { name: 'Pokaż powitanie jeszcze raz', desc: 'Otwórz przewodnik z pierwszego uruchomienia', icon: '⭐', action: () => { localStorage.removeItem('ww_onboarded'); startOnboarding(); }, cat: 'Funkcje' },
  { name: 'Sprawdź aktualizacje', desc: 'Poszukaj nowszej wersji WAVEWEB', icon: '🔄', action: () => wuCheckNow(), cat: 'Funkcje' },
);
$('btn-check-updates')?.addEventListener('click', () => wuCheckNow());

(async function initTools() {
  let saved = {};
  try { saved = (await window.electronAPI.settingsGet()) || {}; } catch (_) {}
  if ($('setting-selection-bar')) $('setting-selection-bar').checked = saved.selectionBar !== false;
  focusRefresh();
})();
