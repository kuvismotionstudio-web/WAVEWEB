// ===== WAVEWEB — lyrics panel: the words of the song that is playing =====
// Loaded after features.js and shares its globals (mediaSources, mediaCurrent,
// PANELS, openPanel, activePanel, tabs, t, $ ...).
//
// While the panel is open it asks the page that is playing, once a second, what
// the song is and where in it the music is, looks the song up (src/lyrics.js,
// through the main process) and keeps the line being sung in the middle, its
// words lighting up one after another. Nothing runs and nothing is sent while
// the panel is closed. The look is in lyrics.css.
'use strict';

(function () {
  const panel = $('panel-lyrics');
  if (!panel || !window.electronAPI || !window.electronAPI.lyricsFind) return;
  PANELS.lyrics = panel;
  panel.inert = true;

  const body = $('lyrics-body');
  const nowEl = $('lyrics-now');
  const songEl = $('lyrics-song');
  const artistEl = $('lyrics-artist');
  const memorialEl = $('lyrics-memorial');
  const artEl = $('lyrics-art');
  const backdrop = $('lyrics-backdrop');
  const progress = $('lyrics-progress');
  const form = $('lyrics-search-form');
  const searchEl = $('lyrics-search');
  const offsetEl = $('lyrics-offset');
  const followBtn = $('lyrics-follow');
  const pillBtn = $('media-lyrics');
  // the artist card's parts and state (its code is further down)
  const aboutBtn = $('lyrics-about-btn');
  const aboutEl = $('lyrics-about');
  const stage = $('lyrics-stage');
  const A = { open: false, artist: '', req: 0, missed: false };
  const firstArtist = q => q && q.artist ? q.artist.split(/\s*,\s*|\s+&\s+|\s+x\s+|\s+(?:feat|ft)\.?\s+/i)[0].trim() : '';
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const wikiLang = () => LANG === 'pl' ? 'pl' : 'en';
  const tr = (key, args) => t('lyrics.' + key, args);

  // What the page is playing. Runs in the page, so it must stay plain and small.
  const PICK = `const els = [...document.querySelectorAll('video, audio')];
    const el = els.find(e => !e.paused && !e.ended && e.readyState > 1) || els.find(e => e.currentTime > 0 && !e.ended) || els[0] || null;`;
  const PROBE = `(() => {
    ${PICK}
    const m = navigator.mediaSession && navigator.mediaSession.metadata;
    let art = '', size = -1;
    for (const a of (m && m.artwork) || []) {
      const s = parseInt(a.sizes, 10) || 0;
      if (/^https?:/.test(a.src) && s >= size) { art = a.src; size = s; }
    }
    return {
      title: m && m.title || '', artist: m && m.artist || '', art,
      page: document.title || '', host: location.hostname,
      has: !!el,
      ad: !!document.querySelector('#movie_player.ad-showing, .html5-video-player.ad-showing'),   // YouTube is showing an advert
      t: el ? el.currentTime : 0,
      d: el && isFinite(el.duration) ? el.duration : 0,
      paused: el ? el.paused : true,
      rate: el ? el.playbackRate : 1,
    };
  })()`;
  const seekScript = seconds => `(() => { ${PICK} if (el) el.currentTime = ${Number(seconds).toFixed(2)}; })()`;

  const S = {
    timer: 0, ticks: 0, busy: false,
    src: null,
    songKey: '',        // what the page said last time; a change means another song
    query: null,        // { artist, title } being shown
    duration: 0,
    req: 0,             // lookups are numbered: a late answer for an earlier song is dropped
    mode: 'idle',       // idle | nomedia | ad | private | loading | synced | plain | instrumental | missing | network
    lines: [],
    rows: [],
    idx: -2,
    offset: 0,          // seconds the words are moved later (+) or earlier (−)
    t: 0, at: 0, paused: true, rate: 1,
    holdUntil: 0,       // the reader scrolled: leave the list alone for a moment
    editing: false,     // the reader opened the field for correcting the names
    art: '',
    release: null,      // { kind: 'album' | 'ep' | 'single', name, year } of the song shown
    artistId: '',       // MusicBrainz's id of its artist, when it has named one
    channel: '',        // the name the page gives its player (on YouTube: the channel)
    allowedPrivate: '', // the song a private tab was allowed to look up
  };
  // wow.js keeps this class: Animations set to Full, no reduced-motion wish, no power saving
  const lively = () => document.documentElement.classList.contains('ww-wow');
  const songTime = () => S.t + (S.paused ? 0 : (performance.now() - S.at) / 1000 * S.rate);

  /* ---------- From a video title to an artist and a song ---------- */
  const NOISE = /\s*[\(\[\{][^\)\]\}]*\b(official|oficjaln\w*|video|audio|lyrics?|tekst|napisy|visuali[sz]er|hd|hq|4k|m\/?v|remaster(ed)?|live|explicit|clip|teledysk|prod\.?|feat\.?|ft\.?|version|wersja)\b[^\)\]\}]*[\)\]\}]/gi;
  function tidy(s) {
    return String(s || '')
      .replace(NOISE, ' ')
      .replace(/\s+(feat\.?|ft\.?|featuring)\s+.*$/i, ' ')
      .replace(/\s*[|｜].*$/, ' ')
      .replace(/["“”„«»]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function tidyArtist(s) {
    return tidy(String(s || '').split(/\s[•·]\s/)[0])
      .replace(/\s*-\s*Topic$/i, '')
      .replace(/\s*VEVO$/i, '')
      .replace(/\s+Official$/i, '')
      .trim();
  }
  function guess(info) {
    const video = /(^|\.)youtube\.com$/.test(info.host) && !/^music\./.test(info.host);
    let title = info.title || String(info.page || '').replace(/\s+[-–—|]\s+YouTube( Music)?$/i, '').replace(/^\(\d+\)\s*/, '');
    let artist = info.artist || '';
    // a video title usually reads "Artist - Song"; the channel name is only a fallback
    const parts = title.split(/\s+[-–—]\s+/);
    if (parts.length > 1 && (video || !artist)) {
      artist = parts[0];
      title = parts.slice(1).join(' - ');
    }
    return { artist: tidyArtist(artist), title: tidy(title) || String(title || '').trim() };
  }

  window.wwLyricsGuess = guess;   // renderer/presence.js names the song the same way

  /* ---------- In memory ---------- */
  // A song by an artist who has died gets "Ku pamięci" and a burning candle under
  // the name. Who is remembered, and the rules for adding a name, are in memorial.js.
  const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();
  const MEMORIAL = window.WW_MEMORIAL || { names: [], shared: [] };
  const GONE = new Set(MEMORIAL.names.map(plain));
  const SHARED = MEMORIAL.shared.map(m => ({ name: plain(m.name), songs: (m.songs || []).map(plain), channels: (m.channels || []).map(plain) }));
  function remembered(name, title, channel) {
    const n = plain(name);
    if (!n) return false;
    if (GONE.has(n)) return true;
    const where = ' ' + plain(channel) + ' ';
    return SHARED.some(m => m.name === n && (m.songs.includes(plain(title)) || m.channels.some(c => where.includes(' ' + c + ' '))));
  }
  function showArtist(q) {
    artistEl.textContent = q && q.artist ? q.artist : '';
    const credited = q && q.artist ? q.artist.split(/\s*,\s*|\s+&\s+|\s+x\s+|\s+(?:feat|ft)\.?\s+/i) : [];
    const gone = credited.filter(name => remembered(name, q.title, S.channel));
    if (!gone.length) {
      memorialEl.hidden = true;
      memorialEl.classList.remove('lit');
      return;
    }
    // with several artists on the song, the plate says whom it is for
    $('lyrics-memorial-text').textContent = credited.length > 1 ? tr('memorialOf', { names: gone.join(', ') }) : tr('memorial');
    if (!memorialEl.hidden) return;
    memorialEl.hidden = false;
    // the flame is lit a moment after the plate is on the screen
    setTimeout(() => { if (!memorialEl.hidden) memorialEl.classList.add('lit'); }, 80);
  }

  /* ---------- Lines stamped with their time ---------- */
  function parseSynced(text) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const stamps = [];
      let rest = raw;
      for (;;) {
        const m = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(rest);
        if (!m) break;
        stamps.push(Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0));
        rest = rest.slice(m[0].length);
      }
      if (!stamps.length) continue;
      const words = rest.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();
      for (const at of stamps) out.push({ t: at, text: words });
    }
    out.sort((a, b) => a.t - b.t);
    // several empty lines in a row are one pause in the singing
    const lines = out.filter((line, i) => line.text || i === 0 || out[i - 1].text);
    // a long intro gets a pause of its own, so something moves before the first word
    if (lines.length && lines[0].text && lines[0].t > 4) lines.unshift({ t: 0, text: '' });
    return lines;
  }

  /* ---------- The cover: a thumbnail by the title and a soft glow behind everything ---------- */
  function setArt(url) {
    url = url || '';
    if (url === S.art) return;
    S.art = url;
    backdrop.classList.remove('show');
    artEl.hidden = true;
    if (!url) return;
    const img = new Image();
    img.onload = () => {
      if (S.art !== url) return;
      const css = `url("${url.replace(/["\\\n]/g, '')}")`;
      backdrop.style.backgroundImage = css;
      artEl.style.backgroundImage = css;
      artEl.hidden = false;
      backdrop.classList.add('show');
    };
    img.src = url;
  }

  /* ---------- Drawing ---------- */
  const dots = () => { const d = document.createElement('span'); d.className = 'ly-dots'; d.append(document.createElement('i'), document.createElement('i'), document.createElement('i')); return d; };

  function message(titleKey, subKey, button, busy) {
    body.replaceChildren();
    body.className = 'ly-message';
    S.rows = [];
    const box = document.createElement('div');
    box.className = 'ly-empty';
    if (busy) box.appendChild(dots());
    const head = document.createElement('div');
    head.className = 'ly-empty-title';
    head.textContent = tr(titleKey);
    box.appendChild(head);
    if (subKey) {
      const sub = document.createElement('div');
      sub.className = 'ly-empty-sub';
      sub.textContent = tr(subKey);
      box.appendChild(sub);
    }
    if (button) {
      const btn = document.createElement('button');
      btn.className = 'panel-action-btn ly-empty-btn';
      btn.textContent = tr(button.key);
      btn.addEventListener('click', button.run);
      box.appendChild(btn);
    }
    body.appendChild(box);
  }

  let shownSong = '';
  function heading() {
    const q = S.query;
    const label = q && q.title ? q.title + '\n' + (q.artist || '') : '';
    songEl.textContent = q && q.title ? q.title : '';
    showArtist(q);
    // the album the song is on, or that it came out as a single
    const rel = S.release;
    let relText = !q || !rel ? '' : rel.kind === 'album' ? tr('album', { name: rel.name }) : rel.kind === 'ep' ? tr('ep', { name: rel.name }) : rel.kind === 'single' ? tr('single') : '';
    if (relText && rel.year) relText += ' · ' + rel.year;
    $('lyrics-album').hidden = !relText;
    $('lyrics-album-text').textContent = relText;
    nowEl.hidden = !label;
    if (label && label !== shownSong) {
      // another song: its name comes in afresh
      nowEl.classList.remove('swap');
      void nowEl.offsetWidth;
      nowEl.classList.add('swap');
    }
    shownSong = label;
    if (q && document.activeElement !== searchEl) searchEl.value = q.artist ? `${q.artist} – ${q.title}` : q.title;
    // the field for typing the names in is in the way while there is a song to read;
    // it shows when there is nothing found, nothing playing, or when asked for
    form.hidden = !(S.editing || ['nomedia', 'missing', 'network', 'idle'].includes(S.mode));
    $('lyrics-edit').classList.toggle('active', !form.hidden);
    const shown = S.mode === 'synced';
    $('lyrics-earlier').disabled = $('lyrics-later').disabled = !shown;
    offsetEl.textContent = shown && S.offset ? tr('offset', { s: (S.offset > 0 ? '+' : '−') + Math.abs(S.offset).toFixed(1).replace('.', LANG === 'en' ? '.' : ',') }) : '';
    $('lyrics-genius').disabled = !(q && q.title);
    aboutSync();
    progress.hidden = !shown;
  }

  function draw() {
    heading();
    S.idx = -2;
    S.holdUntil = 0;
    followBtn.hidden = true;
    if (S.mode === 'nomedia') return message('noMediaT', 'noMediaS');
    if (S.mode === 'ad') return message('adT', 'adS');
    if (S.mode === 'loading') return message('loading', null, null, true);
    if (S.mode === 'instrumental') return message('instrumental');
    if (S.mode === 'missing') return message('missingT', 'missingS');
    if (S.mode === 'network') return message('networkT', 'networkS', { key: 'retry', run: () => lookup(S.query) });
    if (S.mode === 'private') return message('privateT', 'privateS', { key: 'privateBtn', run: () => { S.allowedPrivate = S.songKey; lookup(S.query); } });
    body.replaceChildren();
    body.className = S.mode === 'synced' ? 'ly-synced' : 'ly-plain';
    const frag = document.createDocumentFragment();
    if (S.mode === 'plain') {
      const note = document.createElement('div');
      note.className = 'ly-note';
      note.textContent = tr('plainNote');
      frag.appendChild(note);
    }
    S.rows = S.lines.map((line, i) => {
      const el = document.createElement('div');
      el.className = 'ly-line' + (line.text ? '' : ' ly-gap');
      if (line.text) el.textContent = line.text;
      else if (S.mode === 'synced') el.appendChild(dots());
      if (S.mode === 'synced') {
        el.dataset.i = i;
        if (line.text) el.title = tr('seekTip');
      }
      frag.appendChild(el);
      return el;
    });
    body.appendChild(frag);
    body.scrollTop = 0;
    if (S.mode !== 'synced') return;
    follow(true);
    // the lines around the one being sung rise into place one after another
    if (lively()) {
      const first = Math.max(0, S.idx - 3);
      S.rows.forEach((row, i) => row.style.setProperty('--k', Math.max(0, Math.min(14, i - first))));
      body.classList.add('ly-enter');
      setTimeout(() => body.classList.remove('ly-enter'), 1100);
    }
  }

  /* ---------- Keeping up with the music ---------- */
  // The words of the line being sung light up one after another. Lyrics carry a
  // time per line only, so the words are spread over the line by their length.
  function lightWords(row, i, into) {
    const line = S.lines[i];
    if (!line || !line.text) return;
    const next = S.lines[i + 1];
    const span = Math.max(0.6, Math.min(next ? next.t - line.t : 4, 8)) * 0.85;
    const words = line.text.split(/\s+/).filter(Boolean);
    const total = words.reduce((n, w) => n + w.length + 1, 0);
    const frag = document.createDocumentFragment();
    let before = 0;
    words.forEach((word, k) => {
      const el = document.createElement('span');
      el.className = 'ly-w';
      el.textContent = word;
      el.style.animationDelay = (((span * before / total) - into) / S.rate).toFixed(2) + 's';
      before += word.length + 1;
      frag.appendChild(el);
      if (k < words.length - 1) frag.appendChild(document.createTextNode(' '));
    });
    row.replaceChildren(frag);
  }
  function plainWords(row, i) {
    const line = S.lines[i];
    if (line && line.text && row.firstElementChild) row.textContent = line.text;
  }

  function follow(jump) {
    if (S.mode !== 'synced' || !S.rows.length) return;
    body.classList.toggle('ly-paused', S.paused);
    const at = songTime() - S.offset;
    if (S.duration > 0) progress.firstElementChild.style.transform = `scaleX(${Math.max(0, Math.min(1, songTime() / S.duration)).toFixed(4)})`;
    if (performance.now() >= S.holdUntil && body.classList.contains('ly-reading')) {
      body.classList.remove('ly-reading');
      followBtn.hidden = true;
      S.idx = -2;   // back to the line being sung
    }
    let idx = -1;
    for (let i = 0; i < S.lines.length; i++) {
      if (S.lines[i].t <= at + 0.05) idx = i; else break;
    }
    if (idx === S.idx) return;
    const old = S.idx;
    // only the rows near the old and the new place change their look; after a
    // jump every row is gone over once
    const near = old >= -1 && Math.abs(idx - old) <= 3;
    const from = near ? Math.max(0, Math.min(old, idx) - 3) : 0;
    const to = near ? Math.min(S.rows.length - 1, Math.max(old, idx) + 3) : S.rows.length - 1;
    for (let i = from; i <= to; i++) {
      const row = S.rows[i];
      const d = Math.abs(i - idx);
      if (d <= 2) row.dataset.d = d; else delete row.dataset.d;
      row.classList.toggle('sung', i < idx);
      if (i !== idx) plainWords(row, i);   // a line that was being sung gets its plain words back
    }
    S.idx = idx;
    const row = S.rows[idx];
    if (!row) return;
    if (lively()) lightWords(row, idx, Math.max(0, at - S.lines[idx].t));
    if (performance.now() < S.holdUntil) return;
    const top = row.offsetTop - body.clientHeight * 0.36 + row.offsetHeight / 2;
    body.scrollTo({ top: Math.max(0, top), behavior: !jump && lively() ? 'smooth' : 'auto' });
  }

  /* ---------- Looking a song up ---------- */
  // The album the song is on, or that it is a single. MusicBrainz is often too busy
  // to answer: a lookup that did not get through is tried twice more, 20 and 45
  // seconds later, while the same song is still shown.
  async function askRelease(req, song, tries = 0) {
    let rel = null;
    try { rel = await window.electronAPI.lyricsRelease(song); } catch (_) {}
    if (req !== S.req) return;
    if (rel && rel.failed && tries < 2) {
      setTimeout(() => { if (req === S.req && activePanel === 'lyrics') askRelease(req, song, tries + 1); }, tries ? 45000 : 20000);
      return;
    }
    S.release = rel && rel.kind ? rel : null;
    S.artistId = rel && rel.artistId || '';
    heading();
    if (A.open && A.missed && S.artistId) aboutLoad();   // now it is known exactly who the artist is
  }

  /* ---------- About the artist ---------- */
  // A card over the words: who the artist is, from Wikidata and Wikipedia
  // (src/artist.js). Asked for when the card is opened, not before.

  function aboutMessage(text, name) {
    const box = make('div', 'ly-ab-msg', text);
    if (name) {
      box.append(make('br'));
      const find = make('button', 'panel-action-btn', tr('aboutSearch'));
      find.type = 'button';
      find.addEventListener('click', () => { setFull(false); createTab(`https://${wikiLang()}.wikipedia.org/w/index.php?search=${encodeURIComponent(name)}`); });
      box.append(find);
    }
    aboutEl.replaceChildren(box);
  }
  function aboutCard(info) {
    const card = make('div', 'ly-ab-card');
    if (info.image) {
      const img = make('img', 'ly-ab-img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => img.remove());
      img.src = info.image;
      card.append(img);
    }
    card.append(make('div', 'ly-ab-name', info.name));
    if (info.description) card.append(make('div', 'ly-ab-desc', info.description));
    const f = info.facts || {};
    const facts = [];
    if (f.group) facts.push(tr('aboutGroup') + (f.from ? ' · ' + (f.to ? `${f.from}–${f.to}` : tr('aboutSince', { y: f.from })) : ''));
    else if (f.from) facts.push(tr('aboutBorn', { y: f.from }) + (f.to ? ' · ' + tr('aboutDied', { y: f.to }) : ''));
    if (f.place) facts.push(f.place);
    for (const genre of f.genres || []) facts.push(genre);
    if (facts.length) { const row = make('div', 'ly-ab-facts'); for (const fact of facts) row.append(make('span', '', fact)); card.append(row); }
    card.append(make('p', 'ly-ab-text', info.text || tr('aboutNoText')));
    const foot = make('div', 'ly-ab-foot');
    if (info.url) {
      const more = make('button', 'panel-action-btn', tr('aboutRead'));
      more.type = 'button';
      more.addEventListener('click', () => { setFull(false); createTab(info.url); });
      foot.append(more);
    }
    foot.append(make('span', 'ly-ab-src', tr('aboutSource')));
    card.append(foot);
    aboutEl.replaceChildren(card);
    aboutEl.scrollTop = 0;
  }
  async function aboutLoad() {
    const name = firstArtist(S.query);
    A.artist = name;
    A.missed = false;
    const req = ++A.req;
    if (!name) return aboutMessage(tr('aboutMissing'));
    aboutMessage(tr('aboutLoading'));
    let res = null;
    try { res = await window.electronAPI.lyricsArtist({ name, mbid: S.artistId, lang: wikiLang() }); } catch (_) {}
    if (req !== A.req || !A.open) return;
    if (res && res.found) return aboutCard(res);
    const reason = res && res.reason;
    A.missed = reason === 'missing' || reason === 'ambiguous';
    aboutMessage(tr(reason === 'ambiguous' ? 'aboutAmbiguous' : reason === 'busy' ? 'aboutBusy' : reason === 'missing' ? 'aboutMissing' : 'aboutNetwork'), name);
  }
  function aboutShow(on) {
    on = !!on && !!firstArtist(S.query);
    if (on === A.open) return;
    A.open = on;
    A.req++;
    aboutEl.hidden = !on;
    stage.classList.toggle('ly-about-open', on);
    aboutBtn.classList.toggle('active', on);
    if (on) aboutLoad();
    else { aboutEl.replaceChildren(); S.idx = -2; follow(true); }
  }
  // called with every redraw of the heading: another artist gets another card
  function aboutSync() {
    const name = firstArtist(S.query);
    aboutBtn.disabled = !name;
    if (!A.open) return;
    if (!name) aboutShow(false);
    else if (name !== A.artist) aboutLoad();
  }
  aboutBtn.addEventListener('click', () => aboutShow(!A.open));

  async function lookup(query) {
    if (!query || !query.title) return;
    S.query = query;
    S.lines = [];
    S.release = null;
    S.artistId = '';
    S.mode = 'loading';
    S.offset = 0;
    draw();
    const req = ++S.req;
    let res = null;
    try { res = await window.electronAPI.lyricsFind({ title: query.title, artist: query.artist, duration: S.duration }); }
    catch (_) { res = { found: false, reason: 'network' }; }
    if (req !== S.req) return;
    // which album it is on: a separate question (to MusicBrainz), the words do not wait for it
    if (res && res.found) askRelease(req, { title: res.title || query.title, artist: res.artist || query.artist, duration: res.duration || S.duration });
    else if (res && res.reason !== 'network' && query.artist) askRelease(req, { title: query.title, artist: query.artist, duration: S.duration });
    if (!res || !res.found) {
      S.mode = res && res.reason === 'network' ? 'network' : 'missing';
    } else if (res.instrumental && !res.synced && !res.plain) {
      S.mode = 'instrumental';
    } else {
      const synced = parseSynced(res.synced);
      if (synced.length > 1) {
        S.mode = 'synced';
        S.lines = synced;
      } else {
        S.mode = 'plain';
        S.lines = String(res.plain || '').split(/\r?\n/).map(text => ({ t: 0, text: text.trim() }));
        while (S.lines.length && !S.lines[S.lines.length - 1].text) S.lines.pop();
        if (!S.lines.length) S.mode = 'missing';
      }
    }
    if (S.mode === 'synced' || S.mode === 'plain') S.editing = false;
    draw();
  }

  function source() {
    const cur = typeof mediaCurrent === 'function' ? mediaCurrent() : null;
    return cur || mediaSources.get('tab:' + activeTabId) || null;
  }

  async function ask() {
    if (S.busy) return;
    const src = source();
    if (!src || !src.wv || !src.wv.isConnected) { nothingPlaying(); return; }
    S.busy = true;
    let info = null;
    try {
      info = await Promise.race([src.wv.executeJavaScript(PROBE), new Promise(res => setTimeout(() => res(null), 900))]);
    } catch (_) {}
    S.busy = false;
    if (activePanel !== 'lyrics') return;
    if (!info || !info.has) { nothingPlaying(); return; }
    // an advert has a title and a length of its own; it is not looked up, and the
    // song that follows counts as a new one
    if (info.ad) { nothingPlaying('ad'); return; }
    S.src = src;
    const time = Number(info.t) || 0;
    // the music was moved by hand (the page's own slider): the words start over from there
    if (Math.abs(time - songTime()) > 1.2) S.idx = -2;
    S.t = time;
    S.at = performance.now();
    S.paused = !!info.paused;
    S.rate = Number(info.rate) || 1;
    if (info.d > 0) S.duration = info.d;
    follow();   // a pause or a jump shows at once, not a tick later
    const songKey = [info.host, info.title, info.artist, info.title ? '' : info.page].join('\n');
    if (songKey === S.songKey) return;
    // another song (or the first one)
    S.songKey = songKey;
    S.duration = info.d > 0 ? info.d : 0;
    S.editing = false;
    S.channel = info.artist || '';
    const q = guess(info);
    if (!q.title) { nothingPlaying(); return; }
    const tab = src.kind === 'tab' ? tabs.find(x => x.id === src.id) : null;
    const hidden = !!(tab && tab.incognito);
    setArt(hidden ? '' : info.art);
    if (hidden && S.allowedPrivate !== songKey) {
      S.req++;
      S.query = q;
      S.lines = [];
      S.mode = 'private';
      draw();
      return;
    }
    lookup(q);
  }

  function nothingPlaying(mode = 'nomedia') {
    if (S.mode === mode) return;
    S.req++;
    S.src = null;
    S.songKey = '';
    S.query = null;
    S.lines = [];
    S.mode = mode;
    setArt('');
    draw();
  }

  function tick() {
    if (activePanel !== 'lyrics') { stop(); return; }
    // once a second; sooner when the page reports a pause or a start (features.js
    // hears those at once), so the words stop and go with the music
    const flipped = !!S.src && S.src.playing === S.paused;
    if (S.ticks++ % 4 === 0 || (flipped && S.ticks % 2 === 0)) ask();
    follow();
  }
  function start() {
    if (S.timer) return;
    S.ticks = 0;
    S.songKey = '';
    S.mode = 'idle';
    S.editing = false;
    shownSong = '';
    pillBtn?.classList.add('active');
    body.replaceChildren();
    body.className = '';
    S.rows = [];
    heading();
    S.timer = setInterval(tick, 250);
    tick();
  }
  function stop() {
    clearInterval(S.timer);
    S.timer = 0;
    S.req++;
    pillBtn?.classList.remove('active');
    // nothing is left moving in a panel nobody sees
    body.classList.add('ly-paused');
    aboutShow(false);
    setFull(false);
  }
  // browser.js calls this from openPanel('lyrics')
  window.wwLyricsOpened = start;

  /* ---------- Full screen ---------- */
  // The panel covers the whole window (the look is in lyrics.css, "ly-full") and the
  // window itself goes full screen, unless it already was: then it is left as found
  // on the way out too. Esc, F11 and the button all lead back.
  const fullBtn = $('lyrics-full');
  let full = false, ownWindow = false;
  async function setFull(on, withWindow = true) {
    on = !!on;
    if (on === full) return;
    if (on && activePanel !== 'lyrics') openPanel('lyrics');
    full = on;
    panel.classList.toggle('ly-full', on);
    fullBtn.classList.toggle('active', on);
    fullBtn.title = tr(on ? 'fullExit' : 'full');
    // every size changed: the line being sung goes back to its place at once
    S.idx = -2;
    S.holdUntil = 0;
    follow(true);
    if (on) {
      panel.focus({ preventScroll: true });   // so that Esc reaches the interface, not the page
      if (withWindow && !(await window.electronAPI.isFullscreen())) {
        if (!full) return;   // left again while the question was on its way
        ownWindow = true;
        toggleFullscreen();
      }
    } else if (ownWindow) {
      ownWindow = false;
      if (await window.electronAPI.isFullscreen()) toggleFullscreen();
    }
  }
  // (on, withWindow): the command palette and tests use it
  window.wwLyricsFull = setFull;
  // the window changed size (going full screen does that too): the line being sung
  // is put back in its place
  let resized = 0;
  window.addEventListener('resize', () => {
    if (activePanel !== 'lyrics' || resized) return;
    resized = requestAnimationFrame(() => { resized = 0; S.idx = -2; follow(true); });
  });
  fullBtn.addEventListener('click', () => setFull(!full));
  // the window left full screen some other way (F11): the lyrics go back to the side
  window.electronAPI.on('fullscreen-changed', fs => {
    if (fs || !full || !ownWindow) return;
    ownWindow = false;
    setFull(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !full) return;
    // Esc first closes whatever lies on top (the command palette, a menu, the search field)
    if (e.target !== document.body && !panel.contains(e.target)) return;
    if (e.target === searchEl) return;
    e.preventDefault();
    e.stopPropagation();
    setFull(false);
  }, true);

  /* ---------- What the reader can do ---------- */
  body.addEventListener('click', e => {
    const row = e.target.closest('.ly-line[data-i]');
    if (!row || S.mode !== 'synced' || !S.src) return;
    const line = S.lines[Number(row.dataset.i)];
    if (!line) return;
    const to = Math.max(0, line.t + S.offset);
    S.src.wv.executeJavaScript(seekScript(to), true).catch(() => {});
    S.t = to;
    S.at = performance.now();
    S.holdUntil = 0;
    S.idx = -2;
    follow();
  });
  // Scrolling by hand: the list stops following for a moment and every line turns
  // readable; a button brings the line being sung back.
  const hold = () => {
    if (S.mode !== 'synced') return;
    S.holdUntil = performance.now() + 6000;
    body.classList.add('ly-reading');
    followBtn.hidden = false;
  };
  body.addEventListener('wheel', hold, { passive: true });
  body.addEventListener('pointerdown', e => { if (e.target === body) hold(); }, { passive: true });   // the scrollbar
  followBtn.addEventListener('click', () => { S.holdUntil = 0; follow(); });

  $('lyrics-edit').addEventListener('click', () => {
    S.editing = form.hidden;
    heading();
    if (S.editing) { searchEl.focus(); searchEl.select(); }
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const raw = searchEl.value.trim();
    if (!raw) return;
    const parts = raw.split(/\s+[-–—]\s+/);
    const q = parts.length > 1 ? { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() } : { artist: '', title: raw };
    // a private tab's song was typed in by hand: that is the permission
    S.allowedPrivate = S.songKey;
    searchEl.blur();
    lookup(q);
  });
  const shift = by => {
    if (S.mode !== 'synced') return;
    S.offset = Math.max(-15, Math.min(15, Math.round((S.offset + by) * 10) / 10));
    S.idx = -2;
    heading();
    follow();
  };
  $('lyrics-earlier').addEventListener('click', () => shift(-0.5));
  $('lyrics-later').addEventListener('click', () => shift(0.5));
  $('lyrics-genius').addEventListener('click', () => {
    const q = S.query;
    if (!q || !q.title) return;
    createTab('https://genius.com/search?q=' + encodeURIComponent((q.artist ? q.artist + ' ' : '') + q.title));
  });
  pillBtn?.addEventListener('click', () => openPanel('lyrics'));
})();
