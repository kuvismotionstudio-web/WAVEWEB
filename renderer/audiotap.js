// ===== WAVEWEB — how loud the playing tab is, band by band =====
// The spectrum in "Sound and video" and the interface moving with the music
// (renderer/pulse.js) both read from here. The browser takes a copy of the
// sound of the tab that is playing (src/audio-tap.js), measures it about 30
// times a second and hands the numbers to whoever asked. The page is not
// touched, nothing is recorded and nothing leaves this window.
// It only listens while somebody is reading the numbers, something audible is
// playing and the window is visible.
// Loaded after features.js (mediaCurrent, mediaIsMuted).
'use strict';

const wwAudioTap = (function () {
  const N = 24;                 // bands handed out, low to high
  const LOW_HZ = 40, HIGH_HZ = 16000;
  const subs = new Set();
  const out = { on: false, bands: new Float32Array(N), level: 0, bass: 0, beat: 0, hit: 0 };   // hit: above 0 on the reading where a beat lands
  let ctx = null;
  let live = null;              // { wv, stream, node, an, data, edges }
  let starting = false, timer = 0, avg = 0, lastHit = 0, rising = false;
  const failed = new WeakMap(); // webview -> time of the last refusal
  const test = { muted: false };

  function source() {
    if (document.hidden || typeof mediaCurrent !== 'function') return null;
    const cur = mediaCurrent();
    if (!cur || !cur.playing || !cur.audible || !cur.wv || !cur.wv.isConnected) return null;
    if (!test.muted && typeof mediaIsMuted === 'function' && mediaIsMuted(cur)) return null;
    return cur;
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    if (live) {
      try { live.stream.getTracks().forEach(tr => tr.stop()); } catch (_) {}
      try { live.node.disconnect(); } catch (_) {}
      live = null;
      if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
    }
    if (out.on) {
      out.on = false;
      out.bands.fill(0);
      out.level = out.bass = out.beat = out.hit = 0;
      subs.forEach(fn => { try { fn(out); } catch (_) {} });
    }
  }

  async function start(src) {
    if (starting) return;
    const wv = src.wv;
    if (Date.now() - (failed.get(wv) || 0) < 30000) return;
    starting = true;
    let stream = null;
    try {
      let id = 0;
      try { id = wv.getWebContentsId(); } catch (_) {}
      if (!id || !(await window.electronAPI.audioTap(id))) throw new Error('refused');
      // never wait forever: a request left hanging would keep the next ones from starting
      const asked = navigator.mediaDevices.getDisplayMedia({ audio: true, video: { width: 16, height: 16, frameRate: 1 } });
      stream = await Promise.race([asked, new Promise(res => setTimeout(() => res(null), 6000))]);
      if (!stream) {
        asked.then(late => late.getTracks().forEach(tr => tr.stop()), () => {});
        throw new Error('no answer');
      }
      // only the sound is wanted; the picture that comes with it is dropped at once
      stream.getVideoTracks().forEach(tr => tr.stop());
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error('no sound');
      if (!subs.size || source() !== src) { stream.getTracks().forEach(tr => tr.stop()); return; }
      if (!ctx) ctx = new AudioContext();
      if (ctx.state !== 'running') await ctx.resume();
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      an.smoothingTimeConstant = 0.55;
      const node = ctx.createMediaStreamSource(new MediaStream([track]));
      node.connect(an);           // measured only: never connected to the speakers
      const hzPerBin = ctx.sampleRate / an.fftSize;
      const edges = [];
      for (let i = 0; i <= N; i++) edges.push(Math.max(1, Math.round(LOW_HZ * Math.pow(HIGH_HZ / LOW_HZ, i / N) / hzPerBin)));
      live = { wv, stream, node, an, data: new Uint8Array(an.frequencyBinCount), edges, bassTo: Math.max(2, Math.round(150 / hzPerBin)) };
      track.addEventListener('ended', () => { if (live && live.stream === stream) stop(); });
      avg = 0;
      out.on = true;
      // a plain timer, not animation frames: reading the numbers must not make
      // the window redraw when nothing on it changes
      timer = setInterval(frame, 33);
    } catch (_) {
      failed.set(wv, Date.now());
      if (stream) { try { stream.getTracks().forEach(tr => tr.stop()); } catch (_e) {} }
    } finally {
      starting = false;
    }
  }

  function frame() {
    if (!live) return;
    const { an, data, edges, bassTo } = live;
    an.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < N; i++) {
      let a = edges[i], b = Math.max(a + 1, edges[i + 1]), top = 0;
      for (let k = a; k < b && k < data.length; k++) if (data[k] > top) top = data[k];
      const v = top / 255;
      out.bands[i] = v;
      sum += v;
    }
    out.level = sum / N;
    let low = 0;
    for (let k = 1; k <= bassTo; k++) low += data[k];
    const bass = low / (bassTo * 255);
    out.bass = bass;
    // a beat: the bass jumping above what it has been lately
    avg = avg ? avg * 0.95 + bass * 0.05 : bass;
    const kick = Math.min(1, Math.max(0, bass - avg * 1.12) * 5);
    out.beat = Math.max(kick, out.beat * 0.86);
    if (out.beat < 0.004) out.beat = 0;
    // the moment a beat lands: the jump has just begun, and the last one is a while ago
    const now = performance.now();
    out.hit = 0;
    if (kick > 0.22) {
      if (!rising && now - lastHit > 150) { out.hit = Math.min(1, 0.3 + kick); lastHit = now; }
      rising = true;
    } else if (kick < 0.08) rising = false;
    subs.forEach(fn => { try { fn(out); } catch (_) {} });
  }

  // which tab is playing changes rarely: one look a second is enough
  function check() {
    const src = subs.size ? source() : null;
    if (!src) { if (live) stop(); return; }
    if (live && live.wv !== src.wv) stop();
    if (!live) start(src);
  }
  setInterval(check, 1000);
  document.addEventListener('visibilitychange', check);

  return {
    BANDS: N,
    // fn(reading) about 30 times a second while something plays; returns "stop listening"
    on(fn) { subs.add(fn); check(); return () => { subs.delete(fn); if (!subs.size) stop(); }; },
    reading: () => out,
    isLive: () => !!live,
    _test: test,
  };
})();
