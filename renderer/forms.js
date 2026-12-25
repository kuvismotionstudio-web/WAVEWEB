// ===== WAVEWEB — filling forms =====
// Name, address, e-mail and phone are saved in Settings ("Dane do
// formularzy"). When an empty field of that kind gets the focus on a page, a
// small offer appears under it; one click fills the form. The page side is in
// src/webview-preload.js, storage in src/forms.js.
'use strict';

(function formFill() {
  const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'company', 'street', 'house', 'zip', 'city', 'country'];
  let sets = [];
  let canStore = true;
  let chip = null, chipTab = null, chipWatch = null;
  let chipPick = null;               // moves and takes the highlighted set (keyboard)

  const enabled = () => settings.formFill !== false;
  const nameOf = set => set.label || [set.firstName, set.lastName].filter(Boolean).join(' ') || t('forms.unnamed');
  // one line that tells the sets apart: "Jan Kowalski · Długa 5/12, Kraków"
  function summaryOf(set) {
    const person = [set.firstName, set.lastName].filter(Boolean).join(' ');
    const place = [[set.street, set.house].filter(Boolean).join(' '), set.city].filter(Boolean).join(', ');
    return [person, place || set.email].filter(Boolean).join(' · ');
  }

  async function load() {
    try {
      const data = await window.electronAPI.formsGet();
      sets = Array.isArray(data.sets) ? data.sets : [];
      canStore = data.canStore !== false;
    } catch (_) { sets = []; }
  }

  // ----- the offer under a field
  function hide() {
    clearInterval(chipWatch);
    chipWatch = null;
    chip?.remove();
    chip = null;
    chipTab = null;
    chipPick = null;
  }

  function offer(tab, wv, info) {
    hide();
    if (!enabled() || !sets.length || tab.id !== activeTabId) return;
    // only sets that have something for this form
    const kinds = Array.isArray(info.kinds) ? info.kinds : [];
    const useful = sets.filter(set => kinds.some(kind => {
      if (kind === 'fullName') return set.firstName || set.lastName;
      if (kind === 'address') return set.street;
      if (kind === 'flat') return String(set.house || '').includes('/');
      return set[kind];
    }));
    if (!useful.length) return;
    chip = wwEl('div');
    chip.id = 'form-chip';
    const title = wwEl('div', 'fc-title', t('forms.offer'));
    title.appendChild(wwEl('span', 'fc-keys', '↓ Enter'));
    chip.appendChild(title);
    const fill = set => {
      const data = {};
      FIELDS.forEach(field => { data[field] = set[field] || ''; });
      hide();
      try { wv.send('form-fill', data); } catch (_) {}
    };
    const buttons = useful.map(set => {
      const btn = wwEl('button', 'fc-set');
      btn.type = 'button';
      btn.append(wwEl('span', 'fc-name', nameOf(set)), wwEl('span', 'fc-sub', summaryOf(set)));
      // mousedown: a click would first take the focus away from the page
      btn.addEventListener('mousedown', e => { e.preventDefault(); fill(set); });
      chip.appendChild(btn);
      return btn;
    });
    let at = -1;
    chipPick = key => {
      if (key === 'enter') { if (at >= 0) fill(useful[at]); return; }
      at = key === 'down' ? (at + 1) % useful.length : (at <= 0 ? useful.length : at) - 1;
      buttons.forEach((btn, i) => btn.classList.toggle('on', i === at));
    };
    document.body.appendChild(chip);
    // The page reports CSS pixels of its own viewport; the host sees them zoomed
    let zoom = 1;
    try { zoom = wv.getZoomFactor(); } catch (_) {}
    const r = wv.getBoundingClientRect();
    const box = chip.getBoundingClientRect();
    const left = Math.max(r.left + 6, Math.min(r.left + info.x * zoom, r.right - box.width - 6));
    let top = r.top + (info.y + info.h) * zoom + 6;
    if (top + box.height > r.bottom - 6) top = r.top + info.y * zoom - box.height - 6;
    if (top < r.top + 4) { hide(); return; }
    chip.style.left = Math.round(left) + 'px';
    chip.style.top = Math.round(top) + 'px';
    chipTab = tab.id;
    // another tab, a panel over the page, the page gone: the offer goes too
    chipWatch = setInterval(() => { if (activeTabId !== chipTab || !wv.isConnected) hide(); }, 400);
    wv.addEventListener('did-start-loading', hide, { once: true });
  }

  window.formOnMessage = (tab, wv, e) => {
    // streamer mode: saved personal data is not offered while the screen is shared
    if (e.channel === 'form-field') { if (window.wwStreamOn) hide(); else offer(tab, wv, e.args[0] || {}); }
    else if (e.channel === 'form-field-clear') hide();
    else if (e.channel === 'form-key') { if (chipPick && chipTab === tab.id) chipPick(e.args[0]); }
    else if (e.channel === 'form-seen') remember(tab, e.args[0]);
    else if (e.channel === 'form-filled') {
      const n = Number(e.args[0]) || 0;
      showToast(n ? tp('forms.filled', n, { n }) : t('forms.filledNone'), 2500);
    }
  };
  document.addEventListener('mousedown', e => { if (chip && !chip.contains(e.target)) hide(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });

  // ----- "keep this data?" after a form was filled in by hand and sent
  const flat = value => String(value || '').toLowerCase().replace(/\s+/g, '').replace(/^(polska|poland)$/, 'pl');
  // Nothing new in the data: a saved set agrees with it in at least three
  // fields and differs in none (a field only one of them has does not count).
  // That is also the form we have just filled ourselves.
  function known(data) {
    return sets.some(set => {
      let agree = 0;
      for (const field of FIELDS) {
        if (!set[field] || !data[field]) continue;
        if (flat(set[field]) !== flat(data[field])) return false;
        agree++;
      }
      return agree >= 3;
    });
  }
  const skipped = new Set();          // answered "not now", or left unanswered, in this session
  let ask = null, askTimer = null;
  function askHide() {
    clearTimeout(askTimer);
    ask?.remove();
    ask = null;
  }
  // a short mark of the data, so "not now" can be remembered without keeping the data itself
  async function markOf(data) {
    const text = FIELDS.map(field => String(data[field] || '').toLowerCase().replace(/\s+/g, '')).join('|');
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return Array.from(bytes.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
  }
  const declined = () => { try { const list = JSON.parse(localStorage.getItem('ww_form_declined') || '[]'); return Array.isArray(list) ? list : []; } catch (_) { return []; } };

  async function remember(tab, raw) {
    if (!enabled() || settings.formAsk === false || !canStore || !tab || tab.incognito || !raw || typeof raw !== 'object') return;
    if (sets.length >= 8) return;
    const data = {};
    FIELDS.forEach(field => { data[field] = String(raw[field] == null ? '' : raw[field]).replace(/\s+/g, ' ').trim().slice(0, 160); });
    const filled = FIELDS.filter(field => data[field]);
    if (filled.length < 4) return;
    if (known(data)) return;
    const mark = await markOf(data);
    if (skipped.has(mark) || declined().includes(mark)) return;
    skipped.add(mark);

    askHide();
    ask = wwEl('div');
    ask.id = 'form-ask';
    ask.append(wwEl('div', 'fa-title', t('forms.askTitle')), wwEl('div', 'fa-sub', summaryOf(data)));
    const row = wwEl('div', 'fa-row');
    const yes = wwEl('button', 'ww-btn-accent', t('forms.askYes'));
    const no = wwEl('button', 'ww-btn', t('forms.askNo'));
    const never = wwEl('button', 'fa-never', t('forms.askNever'));
    yes.addEventListener('click', async () => {
      askHide();
      await load();
      if (sets.length >= 8) return;
      let result;
      try { result = await window.electronAPI.formsSet([...sets, { id: 's' + Date.now().toString(36), label: '', ...data }]); } catch (_) { result = null; }
      if (!result || !result.ok) { showToast(t('forms.saveFailed'), 3000); return; }
      sets = result.sets;
      showToast(t('forms.askSaved'), 4000);
    });
    no.addEventListener('click', () => {
      askHide();
      try { localStorage.setItem('ww_form_declined', JSON.stringify([...declined(), mark].slice(-40))); } catch (_) {}
    });
    never.addEventListener('click', () => {
      askHide();
      settings.formAsk = false;
      window.electronAPI.settingsSet(settings);
      showToast(t('forms.askOff'), 4000);
    });
    row.append(yes, no);
    ask.append(row, never);
    document.body.appendChild(ask);
    askTimer = setTimeout(askHide, 20000);
  }

  // ----- the window in Settings
  function formsOpen() {
    $('forms-modal')?.remove();
    const overlay = wwEl('div', 'ww-modal');
    overlay.id = 'forms-modal';
    const card = wwEl('div', 'ww-modal-card fm-card');
    const close = () => overlay.remove();
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    const head = wwEl('div', 'ww-modal-head');
    const x = wwEl('button', 'ww-modal-x', '✕');
    x.addEventListener('click', close);
    head.append(wwEl('div', 'ww-modal-title', t('forms.title')), x);
    card.appendChild(head);
    card.appendChild(wwEl('div', 'imp-hint', t(canStore ? 'forms.intro' : 'forms.noStore')));

    const onRow = wwEl('label', 'imp-check fm-on');
    const onBox = wwEl('input');
    onBox.type = 'checkbox';
    onBox.checked = enabled();
    onBox.addEventListener('change', () => { settings.formFill = onBox.checked; window.electronAPI.settingsSet(settings); if (!onBox.checked) hide(); });
    onRow.append(onBox, wwEl('span', '', t('forms.enable')));
    card.appendChild(onRow);
    const askRow = wwEl('label', 'imp-check fm-on');
    const askBox = wwEl('input');
    askBox.type = 'checkbox';
    askBox.checked = settings.formAsk !== false;
    askBox.addEventListener('change', () => { settings.formAsk = askBox.checked; window.electronAPI.settingsSet(settings); if (!askBox.checked) askHide(); });
    askRow.append(askBox, wwEl('span', '', t('forms.askEnable')));
    card.appendChild(askRow);

    const tabsRow = wwEl('div', 'fm-sets');
    const form = wwEl('div', 'fm-form');
    const note = wwEl('div', 'bk-note');
    const actions = wwEl('div', 'fm-actions');
    card.append(tabsRow, form, note, actions);

    let current = sets[0] ? sets[0].id : null;   // null: a new, unsaved set
    const inputs = {};
    const LAYOUT = [['label'], ['firstName', 'lastName'], ['email', 'phone'], ['company'], ['street', 'house'], ['zip', 'city'], ['country']];

    function draw() {
      tabsRow.textContent = '';
      sets.forEach(set => {
        const tabBtn = wwEl('button', 'focus-chip' + (set.id === current ? ' active' : ''), nameOf(set));
        tabBtn.type = 'button';
        tabBtn.addEventListener('click', () => { current = set.id; note.textContent = ''; draw(); });
        tabsRow.appendChild(tabBtn);
      });
      if (sets.length < 8) {
        const add = wwEl('button', 'focus-chip' + (current === null ? ' active' : ''), '+ ' + t('forms.add'));
        add.type = 'button';
        add.addEventListener('click', () => { current = null; note.textContent = ''; draw(); });
        tabsRow.appendChild(add);
      }
      const set = sets.find(item => item.id === current) || {};
      form.textContent = '';
      LAYOUT.forEach(line => {
        const row = wwEl('div', 'fm-row');
        line.forEach(field => {
          const box = wwEl('label', 'fm-field' + (field === 'house' || field === 'zip' ? ' narrow' : ''), t('forms.f.' + field));
          const input = wwEl('input', 'ws-input');
          input.type = field === 'email' ? 'email' : 'text';
          input.maxLength = 160;
          input.spellcheck = false;
          input.autocomplete = 'off';
          input.value = set[field] || '';
          if (field === 'label') input.placeholder = t('forms.labelHint');
          if (field === 'house') input.placeholder = '5/12';
          inputs[field] = input;
          box.appendChild(input);
          row.appendChild(box);
        });
        form.appendChild(row);
      });
      actions.textContent = '';
      const save = wwEl('button', 'ww-btn-accent imp-run', t('forms.save'));
      save.disabled = !canStore;
      save.addEventListener('click', async () => {
        const data = { id: current || 's' + Date.now().toString(36) };
        ['label', ...FIELDS].forEach(field => { data[field] = inputs[field].value.trim(); });
        if (!FIELDS.some(field => data[field])) { note.className = 'bk-note bad'; note.textContent = t('forms.empty'); return; }
        const next = current ? sets.map(item => (item.id === current ? data : item)) : [...sets, data];
        let result;
        try { result = await window.electronAPI.formsSet(next); } catch (_) { result = null; }
        if (!result || !result.ok) { note.className = 'bk-note bad'; note.textContent = t('forms.saveFailed'); return; }
        sets = result.sets;
        current = (sets.find(item => item.id === data.id) || sets[sets.length - 1] || {}).id || null;
        draw();
        note.className = 'bk-note good';
        note.textContent = t('forms.saved');
      });
      actions.appendChild(save);
      if (current) {
        const del = wwEl('button', 'ww-btn fm-del', t('forms.delete'));
        del.addEventListener('click', async () => {
          let result;
          try { result = await window.electronAPI.formsSet(sets.filter(item => item.id !== current)); } catch (_) { result = null; }
          if (!result || !result.ok) { note.className = 'bk-note bad'; note.textContent = t('forms.saveFailed'); return; }
          sets = result.sets;
          current = sets[0] ? sets[0].id : null;
          draw();
          note.className = 'bk-note';
          note.textContent = t('forms.deleted');
        });
        actions.appendChild(del);
      }
    }
    draw();

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    (inputs.firstName || inputs.label)?.focus();
  }

  window.formsOpen = formsOpen;
  $('btn-forms-open')?.addEventListener('click', async () => { await load(); formsOpen(); });
  load();
})();
