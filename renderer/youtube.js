// ===== WAVEWEB — YouTube: skipping sponsored parts, the dislike count =====
// For every tab that shows a YouTube video:
//  - the sponsored parts marked by viewers (SponsorBlock) are skipped, shown on
//    the progress bar, and each skip can be undone from a small notice;
//  - the dislike count YouTube hides is put back on the button (an estimate from
//    Return YouTube Dislike), when that is turned on in the settings.
// The lookups are in src/youtube.js. The part that runs inside the page is PAGE
// below; it touches nothing until it is given a video's data.
// Loaded after browser.js and shares its globals (tabs, settings, t ...).
'use strict';

(() => {
  // which parts are skipped: the setting that turns each kind on
  const KINDS = [
    ['sponsor', 'sbEnabled'],
    ['selfpromo', 'sbSelfpromo'],
    ['interaction', 'sbInteraction'],
    ['intro', 'sbIntro'],
    ['outro', 'sbOutro'],
  ];
  const tr = (key, vars) => t('youtube.' + key, vars);

  // the id of the video a YouTube address shows, '' for anything else
  function videoId(url) {
    let u;
    try { u = new URL(url); } catch (_) { return ''; }
    if (u.protocol !== 'https:' || !/^(?:www\.|m\.)?youtube\.com$/.test(u.hostname)) return '';
    let id = '';
    if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
    else { const m = /^\/(?:shorts|live)\/([^/?#]+)/.exec(u.pathname); if (m) id = m[1]; }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
  }

  /* ---------- inside the page ---------- */
  // Runs in the YouTube page. No innerHTML anywhere: YouTube enforces Trusted Types.
  function PAGE() {
    if (window.__wwYT) return;
    const Y = window.__wwYT = { id: '', segs: [], off: {}, labels: {}, votes: null, video: null, timer: 0, loop: 0, notice: null };
    const COLOR = { sponsor: '#00d400', selfpromo: '#ffe600', interaction: '#cc00ff', intro: '#00e5ff', outro: '#3b5bff' };
    const pageId = () => {
      const m = /^\/(?:shorts|live)\/([^/?#]+)/.exec(location.pathname);
      return m ? m[1] : (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') || '' : '');
    };
    const player = () => document.getElementById('movie_player');
    const video = () => document.querySelector('#movie_player video.html5-main-video') || document.querySelector('video.html5-main-video');
    const inAd = () => { const p = player(); return !!(p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'))); };
    const live = () => Y.id && Y.id === pageId();

    /* --- skipping --- */
    function closeNotice() {
      if (Y.notice) { clearTimeout(Y.notice.timer); Y.notice.remove(); Y.notice = null; }
    }
    function notify(seg, v) {
      closeNotice();
      const host = player();
      if (!host) return;
      const box = document.createElement('div');
      box.className = 'ww-sb-notice';
      box.style.cssText = 'position:absolute;right:16px;bottom:76px;z-index:70;display:flex;align-items:center;gap:10px;padding:8px 8px 8px 12px;border-radius:10px;background:rgba(18,18,22,.92);color:#fff;font:500 13px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);pointer-events:auto;max-width:70%';
      const dot = document.createElement('span');
      dot.style.cssText = 'flex:none;width:9px;height:9px;border-radius:50%;background:' + (COLOR[seg.category] || '#00d400');
      const text = document.createElement('span');
      text.textContent = (Y.labels.skipped || 'Skipped') + ': ' + (Y.labels[seg.category] || seg.category);
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.textContent = Y.labels.undo || 'Undo';
      undo.style.cssText = 'flex:none;border:0;border-radius:7px;padding:5px 10px;background:rgba(255,255,255,.16);color:#fff;font:600 12px/1.2 system-ui,sans-serif;cursor:pointer';
      undo.addEventListener('click', e => {
        e.stopPropagation();
        Y.off[seg.id] = true;          // this part plays from now on
        closeNotice();
        try { v.currentTime = seg.start; } catch (_) {}
        marks();
        arm();
      });
      box.append(dot, text, undo);
      host.appendChild(box);
      Y.notice = box;
      box.timer = setTimeout(closeNotice, 6000);
    }
    // Skips the part the video is in, and wakes again when the next one starts.
    function arm() {
      clearTimeout(Y.timer);
      const v = video();
      if (!v || !Y.segs.length || !live() || inAd()) return;
      const now = v.currentTime, length = v.duration;
      if (!Number.isFinite(now) || !Number.isFinite(length) || length < 1) return;
      let next = null;
      for (const seg of Y.segs) {
        if (Y.off[seg.id] || seg.start >= length) continue;
        const end = Math.min(seg.end, length);
        if (now >= seg.start - 0.05 && now < end - 0.25) {
          try { v.currentTime = end; } catch (_) { return; }
          notify(seg, v);
          return;                       // the seek brings arm() round again
        }
        if (seg.start > now && (!next || seg.start < next.start)) next = seg;
      }
      if (next && !v.paused) {
        const wait = (next.start - now) / (v.playbackRate || 1) * 1000;
        Y.timer = setTimeout(arm, Math.max(30, Math.min(wait, 2000)));
      }
    }
    function bind() {
      const v = video();
      if (!v || v === Y.video) return;
      Y.video = v;
      for (const type of ['seeked', 'play', 'playing', 'ratechange', 'loadeddata', 'durationchange']) v.addEventListener(type, arm);
    }

    /* --- marks on the progress bar --- */
    function marks() {
      const bar = document.querySelector('#movie_player .ytp-progress-bar');
      let box = bar && bar.querySelector('.ww-sb-marks');
      const v = video();
      const length = v && Number.isFinite(v.duration) ? v.duration : 0;
      const show = !!(bar && live() && Y.segs.length && length > 1 && !inAd());
      if (!show) { if (box) box.remove(); return; }
      const key = Y.id + '|' + Math.round(length) + '|' + Y.segs.length + '|' + Object.keys(Y.off).length;
      if (box && box.dataset.key === key) return;
      if (!box) {
        box = document.createElement('div');
        box.className = 'ww-sb-marks';
        box.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:36';
        bar.insertBefore(box, bar.querySelector('.ytp-scrubber-container'));
      }
      box.dataset.key = key;
      box.textContent = '';
      for (const seg of Y.segs) {
        if (seg.start >= length) continue;
        const mark = document.createElement('div');
        const from = Math.max(0, seg.start) / length * 100, to = Math.min(seg.end, length) / length * 100;
        mark.style.cssText = `position:absolute;top:0;height:100%;left:${from}%;width:${Math.max(0.3, to - from)}%;background:${COLOR[seg.category] || '#00d400'};opacity:${Y.off[seg.id] ? 0.3 : 0.85}`;
        box.appendChild(mark);
      }
    }

    /* --- the dislike count --- */
    function votes() {
      const text = Y.votes && Y.votes.id === pageId() ? Y.votes.text : '';
      for (const host of document.querySelectorAll('segmented-like-dislike-button-view-model')) {
        const btn = host.querySelector('dislike-button-view-model button');
        if (!btn) continue;
        let label = btn.querySelector('.ww-ryd');
        // the button is "icon only"; with a number in it, it takes the shape of the like button
        const shape = (from, to) => { for (const c of [...btn.classList]) if (c.includes(from)) { btn.classList.remove(c); btn.classList.add(c.replace(from, to)); } };
        if (!text) {
          if (label) { label.remove(); shape('IconLeading', 'IconButton'); shape('--icon-leading', '--icon-button'); }
          continue;
        }
        if (!label) {
          const likeText = host.querySelector('like-button-view-model button [class*="ButtonTextContent"], like-button-view-model button [class*="button-text-content"]');
          label = document.createElement('div');
          label.className = (likeText ? likeText.className + ' ' : '') + 'ww-ryd';
          if (btn.firstElementChild) btn.firstElementChild.after(label); else btn.appendChild(label);
        }
        shape('IconButton', 'IconLeading');
        shape('--icon-button', '--icon-leading');
        if (label.textContent !== text) label.textContent = text;
      }
    }

    // YouTube redraws its own parts at will: every two seconds what was added is put back.
    // With nothing left to keep up, the loop stops.
    function upkeep() {
      bind();
      marks();
      votes();
      if (live()) arm(); else closeNotice();
      if (!Y.segs.length && !Y.votes) { clearInterval(Y.loop); Y.loop = 0; }
    }
    const run = () => { if (!Y.loop) Y.loop = setInterval(upkeep, 2000); upkeep(); arm(); };

    Y.setSegments = (id, segs, labels) => {
      if (id !== Y.id) { Y.off = {}; closeNotice(); }
      Y.id = id || '';
      Y.segs = Array.isArray(segs) ? segs : [];
      Y.labels = labels || {};
      run();
    };
    Y.setVotes = (id, dislikes) => {
      Y.votes = null;
      if (id && Number.isFinite(dislikes)) {
        let text = String(dislikes);
        try { text = new Intl.NumberFormat(document.documentElement.lang || 'en', { notation: 'compact', maximumFractionDigits: 1 }).format(dislikes); } catch (_) {}
        Y.votes = { id, text };
      }
      run();
    };
  }
  const INSTALL = '(' + PAGE.toString() + ')();';

  /* ---------- per tab ---------- */
  const seen = new WeakMap();   // webview -> { id, token }

  function labels() {
    return {
      skipped: tr('skipped'), undo: tr('undo'),
      sponsor: tr('kindSponsor'), selfpromo: tr('kindSelfpromo'), interaction: tr('kindInteraction'), intro: tr('kindIntro'), outro: tr('kindOutro'),
    };
  }
  const send = (wv, code) => wv.executeJavaScript(INSTALL + code, false).catch(() => {});

  // Brings a tab's page in line with the video it shows and with the settings.
  // `id` is given only by tests, for a stand-in page that is not on youtube.com.
  async function refresh(tab, wv, force, id) {
    if (!wv || !wv.isConnected) return;
    let url = '';
    try { url = wv.getURL(); } catch (_) { return; }
    const video = id || videoId(url);
    const st = seen.get(wv) || { id: '', token: 0 };
    seen.set(wv, st);
    if (video === st.id && !force) return;
    const had = st.id;
    st.id = video;
    const token = ++st.token;
    if (!video) {
      // left the video (the page may be the same YouTube document): take everything down
      if (had && videoId(url) === '' && /youtube\.com/.test(url)) send(wv, 'window.__wwYT.setSegments("", []); window.__wwYT.setVotes("", NaN);');
      return;
    }
    const kinds = KINDS.filter(([, setting]) => setting === 'sbEnabled' ? settings[setting] !== false : settings[setting] === true).map(([kind]) => kind);
    const wantVotes = settings.ytDislikes === true && !(tab && tab.incognito);   // the video's id is sent as it is: not from private tabs
    const [segs, votes] = await Promise.all([
      kinds.length && settings.sbEnabled !== false ? window.electronAPI.ytSegments(video, kinds).catch(() => []) : [],
      wantVotes ? window.electronAPI.ytVotes(video).catch(() => null) : null,
    ]);
    if (token !== st.token || !wv.isConnected) return;
    send(wv, `window.__wwYT.setSegments(${JSON.stringify(video)}, ${JSON.stringify(segs || [])}, ${JSON.stringify(labels())}); window.__wwYT.setVotes(${JSON.stringify(video)}, ${votes ? Number(votes.dislikes) : 'NaN'});`);
  }

  function attach(tab, wv) {
    if (!wv || seen.has(wv)) return;
    seen.set(wv, { id: '', token: 0 });
    const go = force => () => refresh(tab, wv, force);
    wv.addEventListener('did-navigate', () => { const st = seen.get(wv); if (st) st.id = ''; });   // a new document: nothing of ours is in it
    wv.addEventListener('dom-ready', go(true));
    wv.addEventListener('did-navigate-in-page', e => { if (e.isMainFrame !== false) refresh(tab, wv, false); });
  }

  // every tab's webview, as it is made (features.js calls this) and those already there
  window.wwYouTubeAttach = attach;
  // settings changed: every YouTube tab is brought in line
  window.wwYouTubeRefresh = () => { for (const tab of tabs) if (tab.webview) refresh(tab, tab.webview, true); };
  // for tests: treat a tab's page as the video with this id
  window.wwYouTubeAs = (wv, id) => refresh(tabs.find(tab => tab.webview === wv) || null, wv, true, id);
  for (const tab of tabs) if (tab.webview) attach(tab, tab.webview);
})();
