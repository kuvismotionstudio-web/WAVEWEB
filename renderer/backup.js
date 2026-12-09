// ===== WAVEWEB — backup and moving the profile (window) =====
// Settings → "Kopia zapasowa". The work itself is done in src/backup.js.
'use strict';

(function backupWindow() {
  // What the window itself keeps (notes, reading list, theme…); the main
  // process decides which of these go into a copy.
  function localValues() {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (/^(ww_|ww-|wp_)/.test(key)) out[key] = localStorage.getItem(key);
    }
    return out;
  }

  const size = bytes => (bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB');

  // "12 zakładek · 3 sesje · hasła (zaszyfrowane PIN-em)"
  function contents(sum) {
    const parts = [];
    if (sum.settings) parts.push(t('backup.cSettings'));
    if (sum.bookmarks) parts.push(tp('backup.cBookmarks', sum.bookmarks, { n: sum.bookmarks }));
    if (sum.history) parts.push(tp('backup.cHistory', sum.history, { n: sum.history }));
    if (sum.sessions) parts.push(tp('backup.cSessions', sum.sessions, { n: sum.sessions }));
    if (sum.notes) parts.push(tp('backup.cNotes', sum.notes, { n: sum.notes }));
    if (sum.reading) parts.push(tp('backup.cReading', sum.reading, { n: sum.reading }));
    if (sum.watches) parts.push(tp('backup.cWatches', sum.watches, { n: sum.watches }));
    if (sum.scripts) parts.push(tp('backup.cScripts', sum.scripts, { n: sum.scripts }));
    if (sum.forms) parts.push(tp('backup.cForms', sum.forms, { n: sum.forms }));
    if (sum.passwords) parts.push(t('backup.cPasswords'));
    return parts.join(' · ') || t('backup.cEmpty');
  }

  function passField(placeholder) {
    const input = wwEl('input', 'ws-input bk-pass');
    input.type = 'password';
    input.placeholder = placeholder;
    input.autocomplete = 'new-password';
    input.spellcheck = false;
    return input;
  }

  function backupOpen() {
    $('backup-modal')?.remove();
    const overlay = wwEl('div', 'ww-modal');
    overlay.id = 'backup-modal';
    const card = wwEl('div', 'ww-modal-card bk-card');
    let busy = false;
    const close = () => { if (!busy) overlay.remove(); };
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    const head = wwEl('div', 'ww-modal-head');
    const x = wwEl('button', 'ww-modal-x', '✕');
    x.addEventListener('click', close);
    head.append(wwEl('div', 'ww-modal-title', t('backup.title')), x);
    card.appendChild(head);
    card.appendChild(wwEl('div', 'imp-hint', t('backup.intro')));

    // ----- make a copy
    card.appendChild(wwEl('div', 'ww-modal-sub', t('backup.make')));
    const historyRow = wwEl('label', 'imp-check bk-check');
    const historyBox = wwEl('input');
    historyBox.type = 'checkbox';
    historyRow.append(historyBox, wwEl('span', '', t('backup.withHistory')));
    const pass = passField(t('backup.password'));
    const pass2 = passField(t('backup.passwordAgain'));
    pass2.hidden = true;
    pass.addEventListener('input', () => { pass2.hidden = !pass.value; if (!pass.value) pass2.value = ''; });
    const passRow = wwEl('div', 'bk-pass-row');
    passRow.append(pass, pass2);
    const makeNote = wwEl('div', 'bk-note');
    const make = wwEl('button', 'ww-btn-accent imp-run', t('backup.makeBtn'));
    make.addEventListener('click', async () => {
      if (busy) return;
      makeNote.className = 'bk-note';
      makeNote.textContent = '';
      if (pass.value && pass.value !== pass2.value) {
        makeNote.classList.add('bad');
        makeNote.textContent = t('backup.passwordDiffers');
        pass2.focus();
        return;
      }
      busy = true;
      make.disabled = true;
      let result;
      try { result = await window.electronAPI.backupCreate({ history: historyBox.checked, password: pass.value, local: localValues() }); } catch (_) { result = { error: 'write' }; }
      busy = false;
      make.disabled = false;
      if (!result || result.canceled) return;
      if (result.error) {
        makeNote.classList.add('bad');
        makeNote.textContent = t('backup.errWrite');
        return;
      }
      makeNote.classList.add('good');
      makeNote.textContent = t(result.encrypted ? 'backup.savedLocked' : 'backup.saved', { name: result.name, size: size(result.bytes) }) + ' ' + contents(result.summary);
      const show = wwEl('button', 'bk-link', t('backup.showFile'));
      show.addEventListener('click', () => window.electronAPI.showInFolder(result.path));
      makeNote.append(' ', show);
      pass.value = '';
      pass2.value = '';
      pass2.hidden = true;
    });
    card.append(historyRow, passRow, wwEl('div', 'bk-small', t('backup.passwordHint')), make, makeNote);
    card.appendChild(wwEl('div', 'bk-small', t('backup.notIncluded')));

    // ----- copies made on their own
    card.appendChild(wwEl('div', 'ww-modal-sub bk-gap', t('backup.auto')));
    const autoBox = wwEl('div', 'bk-auto');
    card.appendChild(autoBox);
    function drawAuto(state) {
      autoBox.textContent = '';
      if (!state) return;
      const change = async opts => { try { drawAuto(await window.electronAPI.backupAutoSet(opts)); } catch (_) {} };
      const pickDir = async () => {
        let next;
        try { next = await window.electronAPI.backupAutoDir(); } catch (_) { return null; }
        return next && !next.canceled ? next : null;
      };

      const onRow = wwEl('label', 'imp-check bk-check');
      const onBox = wwEl('input');
      onBox.type = 'checkbox';
      onBox.checked = state.on;
      onBox.addEventListener('change', async () => {
        // switching on starts with choosing where the copies go
        if (onBox.checked && !state.dir && !(await pickDir())) { onBox.checked = false; return; }
        change({ on: onBox.checked });
      });
      onRow.append(onBox, wwEl('span', '', t('backup.autoOn')));
      autoBox.appendChild(onRow);

      const dirRow = wwEl('div', 'bk-dir');
      const dirText = wwEl('span', 'bk-dir-path', state.dir || t('backup.autoNoDir'));
      dirText.title = state.dir || '';
      const dirBtn = wwEl('button', 'ww-btn', t('backup.autoDir'));
      dirBtn.addEventListener('click', async () => { const next = await pickDir(); if (next) drawAuto(next); });
      dirRow.append(dirText, dirBtn);
      autoBox.appendChild(dirRow);

      const chips = (label, list, current, key) => {
        const row = wwEl('div', 'bk-choice');
        row.appendChild(wwEl('span', 'bk-choice-label', label));
        list.forEach(([value, text]) => {
          const chip = wwEl('button', 'focus-chip' + (value === current ? ' active' : ''), text);
          chip.type = 'button';
          chip.addEventListener('click', () => change({ [key]: value }));
          row.appendChild(chip);
        });
        autoBox.appendChild(row);
      };
      chips(t('backup.autoEvery'), [['week', t('backup.autoWeek')], ['day', t('backup.autoDay')]], state.every, 'every');
      chips(t('backup.autoKeep'), [[3, '3'], [5, '5'], [10, '10']], state.keep, 'keep');

      const histRow = wwEl('label', 'imp-check bk-check');
      const histBox = wwEl('input');
      histBox.type = 'checkbox';
      histBox.checked = state.history;
      histBox.addEventListener('change', () => change({ history: histBox.checked }));
      histRow.append(histBox, wwEl('span', '', t('backup.withHistory')));
      autoBox.appendChild(histRow);

      // the password is typed once and kept for this Windows account
      if (state.hasPassword) {
        const row = wwEl('div', 'bk-small bk-auto-pass', t('backup.autoLocked') + ' ');
        const drop = wwEl('button', 'bk-link', t('backup.autoUnlock'));
        drop.addEventListener('click', () => change({ password: '' }));
        row.appendChild(drop);
        autoBox.appendChild(row);
      } else if (state.canProtect) {
        const row = wwEl('div', 'bk-pass-row');
        const key = passField(t('backup.autoPassword'));
        const set = wwEl('button', 'ww-btn', t('backup.autoPasswordSet'));
        const apply = () => { if (key.value) change({ password: key.value }); };
        set.addEventListener('click', apply);
        key.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); });
        row.append(key, set);
        autoBox.append(row, wwEl('div', 'bk-small', t('backup.autoPasswordHint')));
      }

      const status = wwEl('div', 'bk-note' + (state.lastError ? ' bad' : ''));
      if (state.lastError) status.textContent = t('backup.autoErr.' + state.lastError);
      else if (state.last) status.textContent = t('backup.autoLast', { date: new Date(state.last).toLocaleString(), name: state.lastName });
      else if (state.on) status.textContent = t('backup.autoSoon');
      autoBox.appendChild(status);
      if (state.dir) {
        const now = wwEl('button', 'ww-btn bk-wide bk-now', t('backup.autoNow'));
        now.addEventListener('click', async () => {
          if (busy) return;
          busy = true;
          now.disabled = true;
          let next = null;
          try { next = await window.electronAPI.backupAutoRun({ force: true, local: localValues() }); } catch (_) {}
          busy = false;
          if (next) drawAuto(next); else now.disabled = false;
        });
        autoBox.appendChild(now);
      }
    }
    window.electronAPI.backupAutoGet().then(drawAuto).catch(() => {});

    // ----- restore
    card.appendChild(wwEl('div', 'ww-modal-sub bk-gap', t('backup.restore')));
    const pick = wwEl('button', 'ww-btn bk-wide', t('backup.pick'));
    const box = wwEl('div', 'bk-found');
    box.hidden = true;
    const restoreNote = wwEl('div', 'bk-note');
    card.append(pick, restoreNote, box);

    function showFound(info) {
      box.hidden = false;
      box.textContent = '';
      const when = info.created ? new Date(info.created).toLocaleString() : '?';
      box.appendChild(wwEl('div', 'bk-found-name', info.name));
      box.appendChild(wwEl('div', 'bk-small', t('backup.foundMeta', { date: when, version: info.app || '?' })));
      const list = wwEl('div', 'bk-found-list');
      box.appendChild(list);
      const go = wwEl('button', 'ww-btn-accent imp-run', t('backup.restoreBtn'));
      const warn = wwEl('div', 'bk-small', t('backup.restoreWarn'));

      const ready = sum => {
        list.textContent = contents(sum);
        box.append(warn, go);
      };
      if (info.encrypted) {
        list.textContent = t('backup.locked');
        const unlockRow = wwEl('div', 'bk-pass-row');
        const key = passField(t('backup.passwordOf'));
        const unlock = wwEl('button', 'ww-btn', t('backup.unlock'));
        unlockRow.append(key, unlock);
        box.appendChild(unlockRow);
        const tryUnlock = async () => {
          if (busy || !key.value) return;
          busy = true;
          unlock.disabled = true;
          restoreNote.className = 'bk-note';
          restoreNote.textContent = '';
          let result;
          try { result = await window.electronAPI.backupUnlock(key.value); } catch (_) { result = { error: 'damaged' }; }
          busy = false;
          unlock.disabled = false;
          if (result.error) {
            restoreNote.classList.add('bad');
            restoreNote.textContent = t(result.error === 'password' ? 'backup.errPassword' : 'backup.errDamaged');
            key.select();
            return;
          }
          unlockRow.remove();
          ready(result.summary);
        };
        unlock.addEventListener('click', tryUnlock);
        key.addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock(); });
        setTimeout(() => key.focus(), 0);
      } else {
        ready(info.summary);
      }

      go.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        go.disabled = true;
        go.textContent = t('backup.restoring');
        const fail = code => {
          busy = false;
          go.disabled = false;
          go.textContent = t('backup.restoreBtn');
          restoreNote.className = 'bk-note bad';
          restoreNote.textContent = t(code === 'safety' ? 'backup.errSafety' : code === 'write' ? 'backup.errRestore' : 'backup.errDamaged');
        };
        let step;
        try { step = await window.electronAPI.backupRestore(localValues()); } catch (_) { step = { error: 'damaged' }; }
        if (!step || step.error) { fail(step && step.error); return; }
        // the window's own values; what the copy does not hold stays as it is
        try { Object.entries(step.local || {}).forEach(([key, value]) => localStorage.setItem(key, value)); } catch (_) {}
        let done;
        try { done = await window.electronAPI.backupFinish(); } catch (_) { done = { ok: true }; }
        // normally the browser is already restarting here
        if (done && done.error) fail(done.error);
      });
    }

    pick.addEventListener('click', async () => {
      if (busy) return;
      restoreNote.className = 'bk-note';
      restoreNote.textContent = '';
      let info;
      try { info = await window.electronAPI.backupOpen(); } catch (_) { info = { error: 'damaged' }; }
      if (!info || info.canceled) return;
      if (info.error) {
        box.hidden = true;
        restoreNote.classList.add('bad');
        restoreNote.textContent = t(info.error === 'newer' ? 'backup.errNewer' : info.error === 'notBackup' ? 'backup.errNotBackup' : 'backup.errDamaged');
        return;
      }
      showFound(info);
    });

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    overlay.tabIndex = -1;
    overlay.focus();
  }

  // ----- a copy when one is due: asked a while after the start, then hourly
  let autoWarned = false;
  async function autoCheck() {
    let state;
    try { state = await window.electronAPI.backupAutoGet(); } catch (_) { return null; }
    if (!state || !state.due) return state;
    try { state = await window.electronAPI.backupAutoRun({ local: localValues() }); } catch (_) { return null; }
    // a failure is said once per run of the browser, not every hour
    if (state && state.lastError && !autoWarned) {
      autoWarned = true;
      showToast(t('backup.autoFailed') + ' ' + t('backup.autoErr.' + state.lastError), 6000);
    }
    return state;
  }
  setTimeout(autoCheck, 90 * 1000);
  setInterval(autoCheck, 60 * 60 * 1000);
  window.backupAutoCheck = autoCheck;

  window.backupOpen = backupOpen;
  $('btn-backup-open')?.addEventListener('click', backupOpen);
})();
