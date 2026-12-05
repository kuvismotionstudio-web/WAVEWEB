// ===== WAVEWEB — Wave Canvas =====
// A second way to see your tabs: every tab of the workspace is a tile with a
// picture of its page on a board you can pan and zoom. Tiles are moved freely,
// dropped on each other to make a group, and clicked to go to the tab. It is
// only a view: the tab strip, the tabs and their groups stay exactly as they
// are, and a group made here is the same group the tab strip shows.
// Loaded after browser.js / extras.js / tools.js and shares their globals.
'use strict';

(() => {
  const TW = 280;           // tile width
  const TH = 175;           // picture height (16:10)
  const TF = 46;            // footer with title
  const TILE_H = TH + TF;
  const GAP = 34;
  const PAD = 26;           // group frame padding
  const LABEL = 34;         // group frame label height
  const POS_KEY = 'ww_canvas_pos';
  const THUMB_TTL = 15000;

  let root = null;
  let stage, world, searchInput, countEl, zoomEl;
  let view = { x: 0, y: 0, s: 1 };
  const viewByWs = {};
  let drag = null;
  let query = '';
  let open = false;

  const tr = (key, fb, args) => { const v = t(key, args); return v === key ? fb : v; };
  const visibleTabs = () => (typeof wsVisibleTabs === 'function' ? wsVisibleTabs() : tabs);
  const wsKey = () => (typeof ws !== 'undefined' && ws?.active) || 'all';
  const cleanUrl = u => String(u || '').split('#')[0];

  // ---------- remembered positions (by address, so they survive a restart) ----------
  function loadPos() {
    try { return JSON.parse(localStorage.getItem(POS_KEY) || '{}'); } catch (_) { return {}; }
  }
  function savePos(tab) {
    if (!tab.url || !tab.canvasPos) return;
    const all = loadPos();
    all[cleanUrl(tab.url)] = [Math.round(tab.canvasPos.x), Math.round(tab.canvasPos.y)];
    const keys = Object.keys(all);
    if (keys.length > 400) keys.slice(0, keys.length - 400).forEach(k => delete all[k]);
    try { localStorage.setItem(POS_KEY, JSON.stringify(all)); } catch (_) {}
  }

  // ---------- layout ----------
  const overlaps = (a, b) => a.x < b.x + TW + 12 && b.x < a.x + TW + 12 && a.y < b.y + TILE_H + 12 && b.y < a.y + TILE_H + 12;

  // Groups as blocks of tiles, shelf-packed left to right
  function tidy(list) {
    const blocks = new Map();
    list.forEach(tab => {
      const k = tab.group || '\u0000';
      if (!blocks.has(k)) blocks.set(k, []);
      blocks.get(k).push(tab);
    });
    // grouped first, loose tabs last
    const order = [...blocks.keys()].sort((a, b) => (a === '\u0000') - (b === '\u0000'));
    const maxW = Math.max(3, Math.min(6, Math.ceil(Math.sqrt(list.length * 1.7)))) * (TW + GAP);
    let x = 0, y = 0, rowH = 0;
    order.forEach(k => {
      const members = blocks.get(k);
      const grouped = k !== '\u0000';
      const cols = grouped ? Math.min(members.length, Math.max(1, Math.ceil(Math.sqrt(members.length * 1.4)))) : Math.max(1, Math.round(maxW / (TW + GAP)));
      const rows = Math.ceil(members.length / cols);
      const bw = cols * (TW + GAP) - GAP + (grouped ? PAD * 2 : 0);
      const bh = rows * (TILE_H + GAP) - GAP + (grouped ? PAD * 2 + LABEL : 0);
      if (x > 0 && x + bw > maxW) { x = 0; y += rowH + GAP * 1.6; rowH = 0; }
      members.forEach((tab, i) => {
        tab.canvasPos = {
          x: x + (grouped ? PAD : 0) + (i % cols) * (TW + GAP),
          y: y + (grouped ? PAD + LABEL : 0) + Math.floor(i / cols) * (TILE_H + GAP),
        };
        savePos(tab);
      });
      x += bw + GAP * 1.6;
      rowH = Math.max(rowH, bh);
    });
  }

  // Tabs with no place yet: a remembered one, else a free spot under the rest
  function placeNew(list) {
    const stored = loadPos();
    const placed = list.filter(tab => tab.canvasPos);
    const fresh = [];
    list.forEach(tab => {
      if (tab.canvasPos) return;
      const p = stored[cleanUrl(tab.url)];
      if (p && !placed.some(o => overlaps(o.canvasPos, { x: p[0], y: p[1] }))) {
        tab.canvasPos = { x: p[0], y: p[1] };
        placed.push(tab);
      } else fresh.push(tab);
    });
    if (!fresh.length) return;
    if (!placed.length) { tidy(list); return; }
    const minX = Math.min(...placed.map(o => o.canvasPos.x));
    let y = Math.max(...placed.map(o => o.canvasPos.y)) + TILE_H + GAP * 1.6;
    const cols = Math.max(3, Math.min(6, Math.ceil(Math.sqrt(list.length * 1.7))));
    fresh.forEach((tab, i) => {
      tab.canvasPos = { x: minX + (i % cols) * (TW + GAP), y: y + Math.floor(i / cols) * (TILE_H + GAP) };
      savePos(tab);
    });
  }

  function nudgeFree(tab, list) {
    for (let n = 0; n < 60; n++) {
      const hit = list.find(o => o !== tab && o.canvasPos && overlaps(o.canvasPos, tab.canvasPos));
      if (!hit) return;
      tab.canvasPos.x = hit.canvasPos.x + TW + GAP;
    }
  }

  // Nothing may sit on top of anything else: groups (as their frame) and loose
  // tiles are bodies, and any body overlapping another is pushed out the
  // shortest way. What the user just moved stays put; the rest makes room.
  function settle(list, fixed = new Set()) {
    const M = 22;
    for (let pass = 0; pass < 40; pass++) {
      const fr = frames(list);
      const bodies = [];
      fr.forEach(f => bodies.push({ x: f.x, y: f.y, w: f.w, h: f.h, tabs: list.filter(tab => tab.group === f.name) }));
      list.forEach(tab => { if (!tab.group && tab.canvasPos) bodies.push({ x: tab.canvasPos.x, y: tab.canvasPos.y, w: TW, h: TILE_H, tabs: [tab] }); });
      let moved = false;
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i], b = bodies[j];
          const ox = Math.min(a.x + a.w + M, b.x + b.w + M) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h + M, b.y + b.h + M) - Math.max(a.y, b.y);
          if (ox <= M || oy <= M) continue;
          const aFixed = a.tabs.some(tab => fixed.has(tab));
          const bFixed = b.tabs.some(tab => fixed.has(tab));
          if (aFixed && bFixed) continue;
          const mover = aFixed ? b : bFixed ? a : b;
          const other = mover === a ? b : a;
          // the smallest shove that clears the other body, on one axis
          const right = other.x + other.w + M - mover.x, left = mover.x + mover.w + M - other.x;
          const down = other.y + other.h + M - mover.y, up = mover.y + mover.h + M - other.y;
          const best = Math.min(right, left, down, up);
          const dx = best === right ? right : best === left ? -left : 0;
          const dy = dx ? 0 : best === down ? down : -up;
          mover.tabs.forEach(tab => { tab.canvasPos = { x: tab.canvasPos.x + dx, y: tab.canvasPos.y + dy }; });
          mover.x += dx; mover.y += dy;
          moved = true;
        }
      }
      if (!moved) break;
    }
    list.forEach(savePos);
  }

  function frames(list, skip) {
    const out = new Map();
    list.forEach(tab => {
      if (!tab.group || tab === skip || !tab.canvasPos) return;
      const p = tab.canvasPos;
      let f = out.get(tab.group);
      if (!f) { f = { name: tab.group, color: tab.groupColor || '#888', x0: p.x, y0: p.y, x1: p.x + TW, y1: p.y + TILE_H, n: 0 }; out.set(tab.group, f); }
      f.x0 = Math.min(f.x0, p.x); f.y0 = Math.min(f.y0, p.y);
      f.x1 = Math.max(f.x1, p.x + TW); f.y1 = Math.max(f.y1, p.y + TILE_H);
      f.n++;
    });
    out.forEach(f => { f.x = f.x0 - PAD; f.y = f.y0 - PAD - LABEL; f.w = f.x1 - f.x0 + PAD * 2; f.h = f.y1 - f.y0 + PAD * 2 + LABEL; });
    return out;
  }

  // ---------- view ----------
  function applyView(animate) {
    world.classList.toggle('wc-anim', !!animate);
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
    const g = 28 * view.s;
    stage.style.backgroundSize = `${g}px ${g}px`;
    stage.style.backgroundPosition = `${view.x}px ${view.y}px`;
    zoomEl.textContent = Math.round(view.s * 100) + '%';
    viewByWs[wsKey()] = { ...view };
  }

  function fit(animate) {
    const list = visibleTabs().filter(tab => tab.canvasPos);
    const r = stage.getBoundingClientRect();
    if (!list.length) { view = { x: r.width / 2 - TW / 2, y: r.height / 2 - TILE_H / 2, s: 1 }; applyView(animate); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    list.forEach(tab => {
      x0 = Math.min(x0, tab.canvasPos.x); y0 = Math.min(y0, tab.canvasPos.y - (tab.group ? PAD + LABEL : 0));
      x1 = Math.max(x1, tab.canvasPos.x + TW); y1 = Math.max(y1, tab.canvasPos.y + TILE_H);
    });
    const m = 70;
    const s = Math.max(0.25, Math.min(1.15, (r.width - m * 2) / (x1 - x0 + PAD * 2), (r.height - m * 2) / (y1 - y0 + PAD * 2)));
    view = { s, x: r.width / 2 - ((x0 + x1) / 2) * s, y: r.height / 2 - ((y0 + y1) / 2) * s };
    applyView(animate);
  }

  function zoomAt(factor, cx, cy, animate) {
    const s = Math.max(0.2, Math.min(2.2, view.s * factor));
    const k = s / view.s;
    view = { s, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k };
    applyView(animate);
  }

  const toWorld = (cx, cy) => {
    const r = stage.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.s, y: (cy - r.top - view.y) / view.s };
  };

  // ---------- rendering ----------
  function hue(str) {
    let h = 0;
    for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  function tileHtml(tab) {
    const host = (getHost(tab.url) || '').replace(/^www\./, '');
    const title = tab.title && tab.title !== 'New Tab' ? tab.title : tr('canvas.newTab', 'Nowa karta');
    const fav = tab.favicon || defaultFavicon();
    const pic = tab.thumb?.src
      ? `<img class="wc-pic" src="${tab.thumb.src}" alt="" draggable="false" />`
      : `<div class="wc-ph" style="--h:${hue(host || 'new')}"><img src="${esc(fav)}" alt="" draggable="false" /><span>${esc(host || title)}</span></div>`;
    let audible = false;
    try { audible = !!tab.webview?.isCurrentlyAudible?.(); } catch (_) {}
    return `
      <div class="wc-thumb">${pic}
        ${tab.sleeping ? `<span class="wc-badge wc-sleep" title="${esc(tr('canvas.asleep', 'Uśpiona'))}"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>${esc(tr('canvas.asleep', 'Uśpiona'))}</span>` : ''}
        ${audible ? `<span class="wc-badge wc-audio"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg></span>` : ''}
        ${tab.pinned ? '' : `<button class="wc-close" title="${esc(tr('canvas.closeTab', 'Zamknij kartę'))}" data-close="1">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>`}
      </div>
      <div class="wc-foot">
        <img class="wc-fav" src="${esc(fav)}" alt="" draggable="false" />
        <span class="wc-text"><b>${esc(title)}</b><small>${esc(host || (tab.incognito ? 'incognito' : ''))}</small></span>
      </div>`;
  }

  function render() {
    if (!root) return;
    const list = visibleTabs();
    placeNew(list);
    const fr = frames(list);
    world.textContent = '';
    fr.forEach(f => {
      const el = document.createElement('div');
      el.className = 'wc-frame';
      el.dataset.group = f.name;
      el.style.cssText = `left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px;--gc:${f.color}`;
      el.innerHTML = `<div class="wc-label" title="${esc(tr('canvas.groupTip', 'Przeciągnij, by przesunąć grupę · dwuklik: zmień nazwę'))}"><i></i><span>${esc(f.name)}</span><em>${f.n}</em></div>`;
      world.appendChild(el);
    });
    const q = query.trim().toLowerCase();
    list.forEach((tab, i) => {
      const el = document.createElement('div');
      el.className = 'wc-tile';
      el.dataset.tabId = tab.id;
      el.classList.toggle('active', tab.id === activeTabId);
      el.classList.toggle('incognito', !!tab.incognito);
      el.classList.toggle('sleeping', !!tab.sleeping);
      if (q && !`${tab.title} ${tab.url}`.toLowerCase().includes(q)) el.classList.add('dim');
      if (tab.group) el.style.setProperty('--gc', tab.groupColor || '#888');
      el.style.left = tab.canvasPos.x + 'px';
      el.style.top = tab.canvasPos.y + 'px';
      el.style.setProperty('--i', Math.min(i, 24));
      el.innerHTML = tileHtml(tab);
      world.appendChild(el);
    });
    countEl.textContent = tp('canvas.count', list.length, { n: list.length });
    root.classList.toggle('empty', !list.length);
  }

  function refreshTile(tab) {
    const el = world?.querySelector(`.wc-tile[data-tab-id="${CSS.escape(tab.id)}"]`);
    if (!el) return;
    const keep = el.className;
    el.innerHTML = tileHtml(tab);
    el.className = keep;
  }

  // Pictures: the tab on screen is captured now, the others when they are
  // next on screen (a hidden page has no picture to give). A sleeping tab keeps
  // the picture it had when it fell asleep.
  async function grab(tab) {
    const wv = tab.webview;
    if (!wv || tab.sleeping) return false;
    try {
      const src = await window.electronAPI.captureThumb(wv.getWebContentsId());
      if (src) { tab.thumb = { src, t: Date.now(), url: tab.url }; return true; }
    } catch (_) {}
    return false;
  }
  async function grabAll() {
    const list = visibleTabs();
    const active = list.find(tab => tab.id === activeTabId);
    if (active && await grab(active)) refreshTile(active);
    for (const tab of list) {
      if (!open) return;
      if (tab === active || tab.sleeping || !tab.webview) continue;
      if (tab.thumb && Date.now() - tab.thumb.t < THUMB_TTL * 8 && tab.thumb.url === tab.url) continue;
      if (await grab(tab)) refreshTile(tab);
    }
  }
  // keep a picture of the tab you are leaving, so its tile is current
  window.canvasRememberTab = tab => {
    if (!tab?.webview || tab.sleeping) return;
    if (tab.thumb && Date.now() - tab.thumb.t < THUMB_TTL && tab.thumb.url === tab.url) return;
    grab(tab);
  };

  // ---------- groups ----------
  function nextColor(list) {
    const used = new Set(list.map(tab => tab.groupColor).filter(Boolean));
    return GROUP_COLORS.find(c => !used.has(c) && c !== '#888888') || GROUP_COLORS[Math.floor(Math.random() * GROUP_COLORS.length)];
  }
  function joinGroup(tab, name, color) {
    tab.group = name;
    setGroupColor(tab.id, color);
  }
  function leaveGroup(tab) {
    setGroupColor(tab.id, '');
  }
  function uniqueName(base, list) {
    const names = new Set(list.map(tab => tab.group).filter(Boolean));
    if (!names.has(base)) return base;
    for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
  }
  function renameGroup(oldName, labelEl) {
    const span = labelEl.querySelector('span');
    const input = document.createElement('input');
    input.className = 'wc-rename';
    input.value = oldName;
    input.maxLength = 40;
    span.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = save => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (save && name && name !== oldName) {
        const list = visibleTabs();
        const target = list.some(tab => tab.group === name) ? uniqueName(name, list) : name;
        list.filter(tab => tab.group === oldName).forEach(tab => { tab.group = target; });
        updateTabGroups();
      }
      render();
    };
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('pointerdown', e => e.stopPropagation());
  }

  // ---------- pointer: pan, move tiles, move groups ----------
  function onPointerDown(e) {
    if (e.button !== 0 && e.button !== 1) return;
    const close = e.target.closest('[data-close]');
    const tileEl = e.target.closest('.wc-tile');
    const labelEl = e.target.closest('.wc-label');
    if (e.target.closest('.wc-rename')) return;
    if (close && tileEl) return; // handled on click
    try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    const start = { cx: e.clientX, cy: e.clientY };
    if (tileEl && e.button === 0) {
      const tab = tabs.find(x => x.id === tileEl.dataset.tabId);
      if (!tab) return;
      drag = { kind: 'tile', tab, el: tileEl, start, from: { ...tab.canvasPos }, moved: false };
    } else if (labelEl && e.button === 0) {
      const name = labelEl.parentElement.dataset.group;
      const members = visibleTabs().filter(tab => tab.group === name);
      drag = { kind: 'group', name, members, from: members.map(tab => ({ ...tab.canvasPos })), start, moved: false, labelEl };
    } else {
      drag = { kind: 'pan', start, from: { ...view }, moved: false };
      stage.classList.add('panning');
    }
  }

  function dropTarget(tab, cx, cy) {
    const p = toWorld(cx, cy);
    const list = visibleTabs();
    const onTile = list.find(o => o !== tab && o.canvasPos && p.x >= o.canvasPos.x && p.x <= o.canvasPos.x + TW && p.y >= o.canvasPos.y && p.y <= o.canvasPos.y + TILE_H);
    if (onTile) return { tile: onTile };
    for (const f of frames(list, tab).values()) {
      if (p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h) return { frame: f };
    }
    return {};
  }

  function onPointerMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.start.cx, dy = e.clientY - drag.start.cy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    if (drag.kind === 'pan') {
      view.x = drag.from.x + dx; view.y = drag.from.y + dy;
      applyView(false);
    } else if (drag.kind === 'tile') {
      drag.el.classList.add('dragging');
      drag.tab.canvasPos = { x: drag.from.x + dx / view.s, y: drag.from.y + dy / view.s };
      drag.el.style.left = drag.tab.canvasPos.x + 'px';
      drag.el.style.top = drag.tab.canvasPos.y + 'px';
      const tgt = dropTarget(drag.tab, e.clientX, e.clientY);
      world.querySelectorAll('.drop-on').forEach(x => x.classList.remove('drop-on'));
      if (tgt.tile) world.querySelector(`.wc-tile[data-tab-id="${CSS.escape(tgt.tile.id)}"]`)?.classList.add('drop-on');
      else if (tgt.frame) world.querySelector(`.wc-frame[data-group="${CSS.escape(tgt.frame.name)}"]`)?.classList.add('drop-on');
      drag.target = tgt;
    } else if (drag.kind === 'group') {
      world.classList.add('moving');
      drag.members.forEach((tab, i) => { tab.canvasPos = { x: drag.from[i].x + dx / view.s, y: drag.from[i].y + dy / view.s }; });
      const fr = world.querySelector(`.wc-frame[data-group="${CSS.escape(drag.name)}"]`);
      if (fr) fr.style.transform = `translate(${dx / view.s}px, ${dy / view.s}px)`;
      drag.members.forEach(tab => {
        const el = world.querySelector(`.wc-tile[data-tab-id="${CSS.escape(tab.id)}"]`);
        if (el) { el.style.left = tab.canvasPos.x + 'px'; el.style.top = tab.canvasPos.y + 'px'; }
      });
    }
  }

  function onPointerUp(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    stage.classList.remove('panning');
    world.classList.remove('moving');
    if (d.kind === 'pan') return;
    if (d.kind === 'group') {
      if (d.moved) { settle(visibleTabs(), new Set(d.members)); render(); }
      return;
    }
    // tile
    if (!d.moved) {
      if (e.button === 0) openTab(d.tab, d.el);
      return;
    }
    const list = visibleTabs();
    const tgt = d.target || {};
    if (tgt.tile) {
      const other = tgt.tile;
      if (other.group) joinGroup(d.tab, other.group, other.groupColor);
      else {
        const h1 = (getHost(other.url) || '').replace(/^www\./, '');
        const h2 = (getHost(d.tab.url) || '').replace(/^www\./, '');
        const name = uniqueName(h1 && h1 === h2 ? h1 : tr('canvas.newGroup', 'Nowa grupa'), list);
        const color = nextColor(list);
        joinGroup(other, name, color);
        joinGroup(d.tab, name, color);
      }
      d.tab.canvasPos = { x: other.canvasPos.x + TW + GAP, y: other.canvasPos.y };
      nudgeFree(d.tab, list);
      updateTabGroups();
    } else if (tgt.frame) {
      if (d.tab.group !== tgt.frame.name) {
        joinGroup(d.tab, tgt.frame.name, tgt.frame.color);
        updateTabGroups();
      }
      nudgeFree(d.tab, list);
    } else if (d.tab.group) {
      const own = frames(list, d.tab).get(d.tab.group);
      const p = d.tab.canvasPos;
      const inside = own && p.x + TW / 2 > own.x && p.x + TW / 2 < own.x + own.w && p.y + TILE_H / 2 > own.y && p.y + TILE_H / 2 < own.y + own.h;
      if (own && !inside) { leaveGroup(d.tab); updateTabGroups(); }
    }
    settle(list, new Set(d.tab.group ? list.filter(tab => tab.group === d.tab.group) : [d.tab]));
    render();
  }

  function onClick(e) {
    const close = e.target.closest('[data-close]');
    const tileEl = e.target.closest('.wc-tile');
    if (close && tileEl) {
      e.stopPropagation();
      const id = tileEl.dataset.tabId;
      tileEl.classList.add('closing');
      setTimeout(() => { closeTab(id); if (open) render(); }, 160);
    }
  }

  function onAux(e) {
    // middle click on a tile closes the tab, like on the tab strip
    const tileEl = e.target.closest('.wc-tile');
    if (e.button === 1 && tileEl && !tabs.find(x => x.id === tileEl.dataset.tabId)?.pinned) {
      e.preventDefault();
      const id = tileEl.dataset.tabId;
      tileEl.classList.add('closing');
      setTimeout(() => { closeTab(id); if (open) render(); }, 160);
    }
  }

  function onDblClick(e) {
    const labelEl = e.target.closest('.wc-label');
    if (labelEl) { renameGroup(labelEl.parentElement.dataset.group, labelEl); return; }
    if (!e.target.closest('.wc-tile, .wc-frame')) {
      const r = stage.getBoundingClientRect();
      zoomAt(1.6, e.clientX - r.left, e.clientY - r.top, true);
    }
  }

  function onWheel(e) {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    if (e.shiftKey && !e.ctrlKey) { view.x -= e.deltaY; applyView(false); return; }
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
    zoomAt(factor, e.clientX - r.left, e.clientY - r.top, false);
  }

  // ---------- open a tab: the tile grows to fill the screen ----------
  function openTab(tab, el) {
    if (!open) return;
    const r = stage.getBoundingClientRect();
    const s = Math.min(r.width / TW, r.height / TH);
    const p = tab.canvasPos;
    const keep = { ...view };
    view = { s, x: r.width / 2 - (p.x + TW / 2) * s, y: r.height / 2 - (p.y + TH / 2) * s };
    el?.classList.add('opening');
    root.classList.add('leaving');
    applyView(true);
    // next time the board opens as it was, not zoomed into this tile
    viewByWs[wsKey()] = keep;
    view = keep;
    setTimeout(() => {
      if (tab.id !== activeTabId) switchTab(tab.id);
      closeCanvas(true);
    }, 300);
  }

  // ---------- open / close ----------
  function build() {
    root = document.createElement('div');
    root.id = 'wave-canvas';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Wave Canvas');
    root.innerHTML = `
      <header class="wc-top">
        <div class="wc-brand">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="3" y="4" width="8" height="6" rx="1.6"/><rect x="13" y="4" width="8" height="9" rx="1.6"/><rect x="3" y="12" width="8" height="8" rx="1.6"/><rect x="13" y="15" width="8" height="5" rx="1.6"/></svg>
          <b>Wave Canvas</b><span class="wc-count"></span>
        </div>
        <label class="wc-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="text" spellcheck="false" placeholder="${esc(tr('canvas.search', 'Szukaj kart…'))}" />
        </label>
        <div class="wc-actions">
          <button class="wc-btn" data-act="tidy" title="${esc(tr('canvas.tidyTip', 'Ułóż kafelki równo, grupami'))}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>
            <span>${esc(tr('canvas.tidy', 'Uporządkuj'))}</span></button>
          <button class="wc-btn" data-act="bysite" title="${esc(tr('group.bySite', 'Pogrupuj karty według stron'))}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
            <span>${esc(tr('canvas.bySite', 'Grupuj wg stron'))}</span></button>
          <button class="wc-btn" data-act="new" title="${esc(tr('nav.newTabTip', 'Nowa karta', { k: 'Ctrl+T' }))}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            <span>${esc(tr('canvas.newTab', 'Nowa karta'))}</span></button>
          <div class="wc-zoom">
            <button data-act="out" title="${esc(tr('canvas.zoomOut', 'Oddal'))}">−</button>
            <button data-act="fit" class="wc-pct" title="${esc(tr('canvas.fit', 'Pokaż wszystko'))}">100%</button>
            <button data-act="in" title="${esc(tr('canvas.zoomIn', 'Przybliż'))}">+</button>
          </div>
          <button class="wc-x" data-act="close" title="${esc(tr('canvas.close', 'Zamknij (Esc)'))}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
      </header>
      <div class="wc-stage"><div class="wc-world"></div></div>
      <div class="wc-empty">${esc(tr('canvas.empty', 'Brak kart w tej przestrzeni'))}</div>
      <footer class="wc-hint">${esc(tr('canvas.hint', 'Upuść kartę na inną, by zrobić grupę · kółko myszy przybliża · przeciągnij tło, by przesuwać · Esc zamyka'))}</footer>`;
    const tb = $('titlebar')?.getBoundingClientRect();
    root.style.top = (tb ? Math.round(tb.bottom) : 0) + 'px';
    document.body.appendChild(root);
    stage = root.querySelector('.wc-stage');
    world = root.querySelector('.wc-world');
    searchInput = root.querySelector('.wc-search input');
    countEl = root.querySelector('.wc-count');
    zoomEl = root.querySelector('.wc-pct');

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerUp);
    stage.addEventListener('click', onClick);
    stage.addEventListener('auxclick', onAux);
    stage.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
    stage.addEventListener('dblclick', onDblClick);
    stage.addEventListener('wheel', onWheel, { passive: false });
    root.querySelector('.wc-top').addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      const r = stage.getBoundingClientRect();
      if (act === 'close') closeCanvas();
      else if (act === 'tidy') { tidy(visibleTabs()); render(); fit(true); }
      else if (act === 'bysite') { groupBySite(); tidy(visibleTabs()); render(); fit(true); }
      else if (act === 'new') { closeCanvas(true); createTab(); }
      else if (act === 'in') zoomAt(1.25, r.width / 2, r.height / 2, true);
      else if (act === 'out') zoomAt(0.8, r.width / 2, r.height / 2, true);
      else if (act === 'fit') fit(true);
    });
    searchInput.addEventListener('input', () => { query = searchInput.value; render(); });
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const q = query.trim().toLowerCase();
        const hit = visibleTabs().find(tab => q && `${tab.title} ${tab.url}`.toLowerCase().includes(q));
        if (hit) openTab(hit, world.querySelector(`.wc-tile[data-tab-id="${CSS.escape(hit.id)}"]`));
      }
    });
  }

  function openCanvas() {
    if (open) return;
    if (typeof closePeek === 'function') closePeek(true);
    if (typeof hideTabPreview === 'function') hideTabPreview();
    open = true;
    query = '';
    if (!root) build();
    searchInput.value = '';
    root.classList.remove('leaving', 'closing');
    document.body.classList.add('canvas-open');
    root.classList.add('show', 'intro');
    clearTimeout(root._intro);
    root._intro = setTimeout(() => root.classList.remove('intro'), 900);
    // tabs opened or regrouped since last time may land on others
    placeNew(visibleTabs());
    settle(visibleTabs());
    render();
    const saved = viewByWs[wsKey()];
    if (saved) { view = { ...saved }; applyView(false); } else fit(false);
    $('btn-canvas')?.classList.add('active');
    setTimeout(() => searchInput.focus({ preventScroll: true }), 50);
    grabAll();
  }

  function closeCanvas(instant) {
    if (!open) return;
    open = false;
    drag = null;
    document.body.classList.remove('canvas-open');
    $('btn-canvas')?.classList.remove('active');
    if (typeof ambientRefresh === 'function') ambientRefresh();
    const done = () => { root.classList.remove('show', 'closing', 'leaving'); world.textContent = ''; };
    if (instant) { root.classList.add('closing'); setTimeout(done, 180); return; }
    root.classList.add('closing');
    setTimeout(done, 200);
  }

  const toggleCanvas = () => (open ? closeCanvas() : openCanvas());
  window.openCanvas = openCanvas;
  window.closeCanvas = closeCanvas;
  window.toggleCanvas = toggleCanvas;
  window.canvasIsOpen = () => open;

  // ---------- keyboard ----------
  document.addEventListener('keydown', e => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') { e.preventDefault(); toggleCanvas(); return; }
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (searchInput.value) { searchInput.value = ''; query = ''; render(); } else closeCanvas();
      return;
    }
    if (document.activeElement?.classList.contains('wc-rename')) return;
    const r = stage.getBoundingClientRect();
    if (ctrl && (e.key === '0')) { e.preventDefault(); e.stopImmediatePropagation(); fit(true); }
    else if (ctrl && (e.key === '+' || e.key === '=')) { e.preventDefault(); e.stopImmediatePropagation(); zoomAt(1.25, r.width / 2, r.height / 2, true); }
    else if (ctrl && e.key === '-') { e.preventDefault(); e.stopImmediatePropagation(); zoomAt(0.8, r.width / 2, r.height / 2, true); }
  }, true);

  // tabs changing underneath (closed elsewhere, renamed, new page loaded)
  let pending = 0;
  window.canvasTabsChanged = () => {
    if (!open || drag || pending) return;
    pending = requestAnimationFrame(() => { pending = 0; if (open && !drag && !document.activeElement?.classList.contains('wc-rename')) render(); });
  };

  // a window resize keeps the board where it was
  addEventListener('resize', () => { if (open) applyView(false); });

  // ---------- entry points ----------
  $('btn-canvas')?.addEventListener('click', toggleCanvas);
  $('btn-canvas-menu')?.addEventListener('click', openCanvas);
  if (typeof CMD_COMMANDS !== 'undefined' && Array.isArray(CMD_COMMANDS)) {
    CMD_COMMANDS.push({ name: 'Wave Canvas', desc: tr('canvas.cmdDesc', 'Wszystkie karty na tablicy'), icon: '🗂️', shortcut: 'Ctrl+Shift+O', action: openCanvas, cat: 'Funkcje' });
  }
})();
