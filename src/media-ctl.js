// ===== Sound and video controls for a page =====
// The window "Sound and video" (renderer/mediactl.js) asks for one of a few
// fixed operations; this file runs a small helper in the page and in every
// frame inside it, so a player embedded from another site is reached as well.
// The helper lives in the page's own world, where the page could replace it:
// whatever comes back is checked here before it is passed on.
'use strict';

// Installed once per frame; keeps what the user asked for and applies it to
// the media elements of that frame.
const HELPER = `(() => {
  if (window.__wwMedia) return;
  const S = { rate: 1, rateSet: false, vol: 1, a: null, b: null, el: null, ctx: null, gains: new Map(), vol0: new WeakMap() };
  const all = () => [...document.querySelectorAll('video,audio')].filter(m => m.currentSrc || m.srcObject || m.readyState > 0);
  const area = m => (m.tagName === 'VIDEO' ? Math.max(1, m.clientWidth * m.clientHeight) : 1);
  const score = m => (m.paused || m.ended ? 0 : 1e9) + area(m);
  const main = () => all().sort((x, y) => score(y) - score(x))[0] || null;
  // Sound routed through Web Audio from another site without its permission
  // comes out as silence, so such an element is never routed.
  function boostable(m) {
    if (m.srcObject) return true;
    const src = m.currentSrc || m.src || '';
    if (!src || src.startsWith('blob:') || src.startsWith('data:')) return true;
    try { return new URL(src, location.href).origin === location.origin || !!m.crossOrigin; } catch (_) { return false; }
  }
  function applyVol(m) {
    if (boostable(m)) {
      let gain = S.gains.get(m);
      if (!gain) {
        if (S.vol === 1) return;
        try {
          if (!S.ctx) S.ctx = new AudioContext();
          gain = S.ctx.createGain();
          S.ctx.createMediaElementSource(m).connect(gain).connect(S.ctx.destination);
          S.gains.set(m, gain);
        } catch (_) { return; }
      }
      if (S.ctx.state !== 'running') S.ctx.resume().catch(() => {});
      gain.gain.value = S.vol;
      return;
    }
    // not routed: only quieter is possible, by the element's own volume
    if (!S.vol0.has(m)) { if (S.vol >= 1) return; S.vol0.set(m, m.volume); }
    const own = S.vol0.get(m);
    m.volume = Math.max(0, Math.min(1, own * Math.min(1, S.vol)));
    if (S.vol >= 1) S.vol0.delete(m);
  }
  const applyRate = m => { if (S.rateSet && m.playbackRate !== S.rate) { try { m.playbackRate = S.rate; } catch (_) {} } };
  const applyAll = () => all().forEach(m => { applyRate(m); applyVol(m); });
  // a new film in the same player starts at the site's own speed and volume
  ['loadedmetadata', 'play'].forEach(type => document.addEventListener(type, e => {
    const m = e.target;
    if (m && (m.tagName === 'VIDEO' || m.tagName === 'AUDIO')) { applyRate(m); if (S.vol !== 1) applyVol(m); }
  }, true));
  document.addEventListener('timeupdate', e => {
    if (e.target === S.el && S.a !== null && S.b !== null && S.el.currentTime >= S.b) { try { S.el.currentTime = S.a; } catch (_) {} }
  }, true);
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  window.__wwMedia = {
    state() {
      const m = main();
      if (S.el && !S.el.isConnected) { S.el = null; S.a = S.b = null; }
      if (!m) return { has: false, rate: S.rate, vol: S.vol };
      return {
        has: true, video: m.tagName === 'VIDEO' && m.videoWidth > 0, playing: !m.paused && !m.ended, area: area(m),
        t: num(m.currentTime), d: num(m.duration), rate: num(m.playbackRate) || 1, vol: S.vol,
        boost: all().some(boostable), a: S.a, b: S.b, w: num(m.videoWidth), h: num(m.videoHeight),
      };
    },
    set(o) {
      if (o && typeof o.rate === 'number') { S.rate = Math.min(4, Math.max(0.25, o.rate)); S.rateSet = true; }
      if (o && typeof o.vol === 'number') S.vol = Math.min(4, Math.max(0, o.vol));
      applyAll();
      return this.state();
    },
    a() { const m = main(); if (!m) return this.state(); S.el = m; S.a = m.currentTime; if (S.b !== null && S.b <= S.a + 0.2) S.b = null; return this.state(); },
    b() {
      const m = main();
      if (!m) return this.state();
      if (S.el !== m) { S.el = m; S.a = null; }
      if (S.a === null) S.a = 0;
      if (m.currentTime > S.a + 0.2) S.b = m.currentTime;
      return this.state();
    },
    clear() { S.a = S.b = null; S.el = null; return this.state(); },
    frame() {
      const m = all().filter(x => x.tagName === 'VIDEO' && x.videoWidth > 0).sort((x, y) => score(y) - score(x))[0];
      if (!m) return { ok: false, why: 'none' };
      const r = m.getBoundingClientRect();
      const rect = { x: r.left, y: r.top, w: r.width, h: r.height, top: window === window.top };
      try {
        const k = Math.min(1, 3840 / m.videoWidth);
        const c = document.createElement('canvas');
        c.width = Math.round(m.videoWidth * k);
        c.height = Math.round(m.videoHeight * k);
        c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
        return { ok: true, data: c.toDataURL('image/png'), w: c.width, h: c.height, t: m.currentTime };
      } catch (_) {
        return { ok: false, why: 'protected', rect };
      }
    },
  };
})();`;

const OPS = { state: 'state()', a: 'a()', b: 'b()', clear: 'clear()', frame: 'frame()' };
const num = (v, lo, hi, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const timeOrNull = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

// What a frame said about itself, reduced to plain checked values
function cleanState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = { has: raw.has === true, rate: num(raw.rate, 0.25, 4, 1), vol: num(raw.vol, 0, 4, 1) };
  if (!out.has) return out;
  return Object.assign(out, {
    video: raw.video === true, playing: raw.playing === true, area: num(raw.area, 0, 1e9, 0),
    t: num(raw.t, 0, 1e7, 0), d: num(raw.d, 0, 1e7, 0), boost: raw.boost === true,
    a: timeOrNull(raw.a), b: timeOrNull(raw.b), w: num(raw.w, 0, 20000, 0), h: num(raw.h, 0, 20000, 0),
  });
}
function cleanFrame(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, why: 'none' };
  if (raw.ok === true && typeof raw.data === 'string' && raw.data.startsWith('data:image/png;base64,') && raw.data.length <= 60e6) {
    return { ok: true, data: raw.data, w: num(raw.w, 0, 20000, 0), h: num(raw.h, 0, 20000, 0), t: num(raw.t, 0, 1e7, 0) };
  }
  const out = { ok: false, why: raw.why === 'protected' ? 'protected' : 'none' };
  const r = raw.rect;
  if (r && typeof r === 'object' && r.top === true) {
    out.rect = { x: num(r.x, -1e5, 1e5, 0), y: num(r.y, -1e5, 1e5, 0), w: num(r.w, 0, 1e5, 0), h: num(r.h, 0, 1e5, 0) };
  }
  return out;
}

function setup({ ipcMain, webContents, getMainWindow }) {
  const run = (frame, code, gesture) => Promise.race([
    frame.executeJavaScript(HELPER + 'window.__wwMedia.' + code, !!gesture).catch(() => null),
    new Promise(resolve => setTimeout(() => resolve(null), 1500)),
  ]);
  const framesOf = wc => {
    let list = [];
    try { list = wc.mainFrame.framesInSubtree; } catch (_) {}
    return list.filter(f => { try { return !f.isDestroyed() && /^(https?|blob|file):/i.test(f.url); } catch (_) { return false; } }).slice(0, 40);
  };
  // The frame whose media the window is about: something playing wins, then the larger picture
  const rank = s => (s && s.has ? (s.playing ? 1e9 : 0) + s.area + 1 : 0);

  ipcMain.handle('media-ctl', async (e, req) => {
    const main = getMainWindow();
    if (!main || main.isDestroyed() || e.sender !== main.webContents || !req || typeof req !== 'object') return null;
    const wc = typeof req.wcId === 'number' ? webContents.fromId(req.wcId) : null;
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview' || wc.hostWebContents !== main.webContents) return null;
    const frames = framesOf(wc);
    if (!frames.length) return null;
    const top = wc.mainFrame;

    if (req.op === 'set') {
      const want = {};
      if (typeof req.rate === 'number' && Number.isFinite(req.rate)) want.rate = Math.min(4, Math.max(0.25, req.rate));
      if (typeof req.vol === 'number' && Number.isFinite(req.vol)) want.vol = Math.min(4, Math.max(0, req.vol));
      if (!Object.keys(want).length) return null;
      // speed and volume go to every frame: the page and the players inside it
      const states = (await Promise.all(frames.map(f => run(f, 'set(' + JSON.stringify(want) + ')', true)))).map(cleanState);
      const best = states.map((s, i) => [s, frames[i]]).sort((x, y) => rank(y[0]) - rank(x[0]))[0];
      return best && best[0] ? Object.assign(best[0], { inFrame: best[1] !== top }) : null;
    }
    if (!OPS[req.op]) return null;
    const states = (await Promise.all(frames.map(f => run(f, 'state()')))).map(cleanState);
    const best = states.map((s, i) => [s, frames[i]]).sort((x, y) => rank(y[0]) - rank(x[0]))[0];
    if (!best || !best[0]) return null;
    const inFrame = best[1] !== top;
    if (req.op === 'state') return Object.assign(best[0], { inFrame });
    if (!best[0].has) return req.op === 'frame' ? { ok: false, why: 'none' } : Object.assign(best[0], { inFrame });
    const raw = await run(best[1], OPS[req.op], true);
    if (req.op === 'frame') return cleanFrame(raw);
    const state = cleanState(raw);
    return state ? Object.assign(state, { inFrame }) : null;
  });
}

module.exports = { setup };
