// ===== The page a phone gets from the remote control (src/remote.js) =====
// One self-contained document: no outside fonts, pictures or scripts. It asks
// the browser what is playing (the request waits until something changes) and
// sends back short commands.
'use strict';

const TEXT = {
  pl: {
    title: 'Pilot WAVEWEB', nothing: 'Teraz nic nie gra', nothingSub: 'Włącz muzykę albo film w przeglądarce, a pojawią się tu przyciski.',
    lost: 'Brak połączenia z przeglądarką', volume: 'Głośność', mute: 'Wycisz', unmute: 'Odcisz',
    play: 'Odtwórz', pause: 'Pauza', back: '10 sekund wstecz', fwd: '10 sekund dalej', prev: 'Poprzedni', next: 'Następny',
  },
  en: {
    title: 'WAVEWEB remote', nothing: 'Nothing is playing', nothingSub: 'Start music or a video in the browser and the buttons will appear here.',
    lost: 'No connection to the browser', volume: 'Volume', mute: 'Mute', unmute: 'Unmute',
    play: 'Play', pause: 'Pause', back: 'Back 10 seconds', fwd: 'Forward 10 seconds', prev: 'Previous', next: 'Next',
  },
};

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zm3.5 7L19 5.5v13z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM5 5.5l9.5 6.5L5 18.5z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/><text x="12" y="16.2" font-size="6.6" text-anchor="middle" font-family="sans-serif" font-weight="700">10</text></svg>',
  fwd: '<svg viewBox="0 0 24 24"><path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"/><text x="12" y="16.2" font-size="6.6" text-anchor="middle" font-family="sans-serif" font-weight="700">10</text></svg>',
};

function html({ lang, accent }) {
  const T = TEXT[lang === 'en' ? 'en' : 'pl'];
  const color = /^[0-9a-f]{6}$/.test(accent || '') ? accent : 'ff1a35';
  return `<!doctype html>
<html lang="${lang === 'en' ? 'en' : 'pl'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#0b0b12">
<meta name="robots" content="noindex">
<title>${T.title}</title>
<style>
:root { --a: #${color}; color-scheme: dark; }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { height: 100%; margin: 0; }
body { display: flex; flex-direction: column; background: radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--a) 22%, #0b0b12), #0b0b12 70%); color: #f2f2f6; font: 16px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; padding: max(18px, env(safe-area-inset-top)) 22px max(22px, env(safe-area-inset-bottom)); user-select: none; overscroll-behavior: none; }
header { display: flex; align-items: center; justify-content: space-between; font-size: 12px; letter-spacing: 0.18em; text-transform: uppercase; color: #9a9aa8; }
header b { color: #f2f2f6; font-weight: 700; }
#lost { display: none; margin-top: 12px; padding: 10px 12px; border-radius: 12px; background: rgba(255, 170, 60, 0.14); color: #ffc078; font-size: 13.5px; text-align: center; }
body.lost #lost { display: block; }
main { flex: 1; display: flex; flex-direction: column; justify-content: center; min-height: 0; }
#empty { display: none; text-align: center; color: #9a9aa8; }
#empty h1 { margin: 0 0 8px; color: #f2f2f6; font-size: 22px; font-weight: 600; }
body.empty #empty { display: block; }
body.empty #player { display: none; }
#source { color: var(--a); font-size: 12.5px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#title { margin: 6px 0 2px; font-size: 26px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
#artist { color: #b9b9c6; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 24px; }
#words { margin-top: 22px; min-height: 96px; display: none; }
#words.on { display: block; }
#words p { margin: 0; padding: 3px 0; color: #777786; font-size: 15px; overflow-wrap: anywhere; }
#words p.cur { color: #f2f2f6; font-size: 19px; font-weight: 600; }
#bar { position: relative; height: 26px; margin-top: 26px; touch-action: none; }
#bar::before { content: ""; position: absolute; left: 0; right: 0; top: 11px; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, 0.14); }
#fill { position: absolute; left: 0; top: 11px; height: 4px; width: 100%; border-radius: 2px; background: var(--a); transform-origin: left; transform: scaleX(0); }
#times { display: flex; justify-content: space-between; color: #9a9aa8; font-size: 12.5px; font-variant-numeric: tabular-nums; }
#keys { display: flex; align-items: center; justify-content: space-between; margin-top: 22px; }
button { border: 0; padding: 0; background: none; color: inherit; font: inherit; }
.k { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; color: #dcdce6; }
.k svg { width: 28px; height: 28px; fill: currentColor; }
.k:active { background: rgba(255, 255, 255, 0.1); }
.k[hidden] { display: grid; visibility: hidden; }
#toggle { width: 84px; height: 84px; background: var(--a); color: #fff; box-shadow: 0 10px 34px color-mix(in srgb, var(--a) 45%, transparent); }
#toggle svg { width: 40px; height: 40px; }
#toggle:active { transform: scale(0.95); background: var(--a); }
#volrow { display: flex; align-items: center; gap: 14px; margin-top: 30px; }
#volrow label { color: #9a9aa8; font-size: 12.5px; min-width: 44px; text-align: right; font-variant-numeric: tabular-nums; }
#vol { flex: 1; height: 30px; accent-color: var(--a); }
#mute { padding: 9px 14px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.16); color: #dcdce6; font-size: 13.5px; }
#mute.on { border-color: var(--a); background: color-mix(in srgb, var(--a) 22%, transparent); color: #fff; }
</style>
</head>
<body class="empty">
<header><span><b>WAVE</b>WEB</span><span id="state"></span></header>
<div id="lost">${T.lost}</div>
<main>
  <div id="empty"><h1>${T.nothing}</h1><div>${T.nothingSub}</div></div>
  <div id="player">
    <div id="source"></div>
    <div id="title"></div>
    <div id="artist"></div>
    <div id="words"><p id="w0"></p><p id="w1" class="cur"></p><p id="w2"></p></div>
    <div id="bar"><div id="fill"></div></div>
    <div id="times"><span id="now">0:00</span><span id="len"></span></div>
    <div id="keys">
      <button class="k" id="prev" aria-label="${T.prev}">${ICON.prev}</button>
      <button class="k" id="back" aria-label="${T.back}">${ICON.back}</button>
      <button class="k" id="toggle" aria-label="${T.play}">${ICON.play}</button>
      <button class="k" id="fwd" aria-label="${T.fwd}">${ICON.fwd}</button>
      <button class="k" id="next" aria-label="${T.next}">${ICON.next}</button>
    </div>
    <div id="volrow">
      <button id="mute">${T.mute}</button>
      <input id="vol" type="range" min="0" max="200" step="5" value="100" aria-label="${T.volume}">
      <label id="volText" for="vol">100%</label>
    </div>
  </div>
</main>
<script>
(() => {
  const T = ${JSON.stringify({ play: T.play, pause: T.pause, mute: T.mute, unmute: T.unmute })};
  const ICON = ${JSON.stringify({ play: ICON.play, pause: ICON.pause })};
  const $ = id => document.getElementById(id);
  const base = location.pathname.replace(/[^/]*$/, '');
  let s = { has: false }, v = 0, gotAt = 0, age = 0, dragging = false, volBusy = 0;
  const two = n => String(n).padStart(2, '0');
  const clock = sec => { sec = Math.max(0, Math.floor(sec)); return sec >= 3600 ? Math.floor(sec / 3600) + ':' + two(Math.floor(sec / 60) % 60) + ':' + two(sec % 60) : Math.floor(sec / 60) + ':' + two(sec % 60); };
  const pos = () => (s.has ? Math.min(s.d || 1e9, s.t + (s.playing ? age + (Date.now() - gotAt) / 1000 : 0)) : 0);
  function send(op, value) {
    fetch(base + 'cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value === undefined ? { op } : { op, value }) }).catch(() => {});
  }
  function show() {
    document.body.classList.toggle('empty', !s.has);
    if (!s.has) return;
    $('source').textContent = s.source || '';
    $('title').textContent = s.title || '';
    $('artist').textContent = s.artist || '';
    $('toggle').innerHTML = s.playing ? ICON.pause : ICON.play;
    $('toggle').setAttribute('aria-label', s.playing ? T.pause : T.play);
    $('prev').hidden = $('next').hidden = !s.skip;
    $('mute').textContent = s.muted ? T.unmute : T.mute;
    $('mute').classList.toggle('on', !!s.muted);
    if (Date.now() - volBusy > 1500) { $('vol').value = Math.round(s.vol * 100); $('volText').textContent = Math.round(s.vol * 100) + '%'; }
    const lines = s.lines && s.lines.some(Boolean) ? s.lines : null;
    $('words').classList.toggle('on', !!lines);
    if (lines) { $('w0').textContent = lines[0] || ''; $('w1').textContent = lines[1] || ''; $('w2').textContent = lines[2] || ''; }
    $('len').textContent = s.d > 0 ? clock(s.d) : '';
    tick();
  }
  function tick() {
    if (!s.has || dragging) return;
    const p = pos();
    $('now').textContent = clock(p);
    $('fill').style.transform = 'scaleX(' + (s.d > 0 ? Math.min(1, p / s.d) : 0).toFixed(4) + ')';
  }
  setInterval(tick, 500);
  async function poll() {
    for (;;) {
      try {
        const r = await fetch(base + 'state?v=' + v, { cache: 'no-store' });
        if (!r.ok) throw new Error('bad');
        const data = await r.json();
        v = data.v; s = data.s || { has: false }; age = data.age || 0; gotAt = Date.now();
        document.body.classList.remove('lost');
        show();
      } catch (_) {
        document.body.classList.add('lost');
        await new Promise(res => setTimeout(res, 2000));
      }
    }
  }
  $('toggle').onclick = () => { s.playing = !s.playing; s.t = pos(); age = 0; gotAt = Date.now(); show(); send('toggle'); };
  $('back').onclick = () => send('seek', -10);
  $('fwd').onclick = () => send('seek', 10);
  $('prev').onclick = () => send('prev');
  $('next').onclick = () => send('next');
  $('mute').onclick = () => send('mute');
  let volTimer = 0;
  $('vol').oninput = () => {
    volBusy = Date.now();
    $('volText').textContent = $('vol').value + '%';
    clearTimeout(volTimer);
    volTimer = setTimeout(() => send('vol', Number($('vol').value) / 100), 80);
  };
  // touching the bar jumps in the song
  const bar = $('bar');
  const at = e => { const r = bar.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  bar.addEventListener('pointerdown', e => { if (!s.d) return; dragging = true; bar.setPointerCapture(e.pointerId); $('fill').style.transform = 'scaleX(' + at(e).toFixed(4) + ')'; });
  bar.addEventListener('pointermove', e => { if (dragging) { $('fill').style.transform = 'scaleX(' + at(e).toFixed(4) + ')'; $('now').textContent = clock(at(e) * s.d); } });
  bar.addEventListener('pointerup', e => { if (!dragging) return; dragging = false; const k = at(e); s.t = k * s.d; age = 0; gotAt = Date.now(); send('to', k); });
  bar.addEventListener('pointercancel', () => { dragging = false; });
  poll();
})();
</script>
</body>
</html>`;
}

module.exports = { html };
