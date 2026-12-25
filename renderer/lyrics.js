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
  const creditsBtn = $('lyrics-credits-btn');
  const stage = $('lyrics-stage');
  // kind: 'artist' (who the artist is) or 'song' (who made the song)
  // info: the song card's answer, kept while one of its people is looked at (person)
  const A = { open: false, kind: 'artist', artist: '', song: '', info: null, person: '', req: 0, missed: false, genius: false };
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
    song: null,         // { title, artist, duration } MusicBrainz was asked about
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

  // a line of text in place of the card, with a button or a few under it when given
  function cardMessage(text, buttons) {
    const box = make('div', 'ly-ab-msg', text);
    const list = [].concat(buttons || []);
    if (list.length) {
      const line = make('div', 'ly-ab-msg-btns');
      for (const one of list) {
        const btn = make('button', 'panel-action-btn', one.label);
        btn.type = 'button';
        btn.addEventListener('click', one.run);
        line.append(btn);
      }
      box.append(line);
    }
    aboutEl.replaceChildren(box);
  }
  function aboutMessage(text, name) {
    cardMessage(text, name && { label: tr('aboutSearch'), run: () => { setFull(false); createTab(`https://${wikiLang()}.wikipedia.org/w/index.php?search=${encodeURIComponent(name)}`); } });
  }
  // back: the way back to the song's card, when the artist was opened from it
  function aboutCard(info, back) {
    const card = make('div', 'ly-ab-card');
    if (back) {
      const btn = make('button', 'panel-action-btn ly-cr-back', tr('crBack'));
      btn.type = 'button';
      btn.addEventListener('click', back);
      card.append(btn);
    }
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
    if (req !== A.req || !A.open || A.kind !== 'artist') return;
    if (res && res.found) return aboutCard(res);
    const reason = res && res.reason;
    A.missed = reason === 'missing' || reason === 'ambiguous';
    aboutMessage(tr(reason === 'ambiguous' ? 'aboutAmbiguous' : reason === 'busy' ? 'aboutBusy' : reason === 'missing' ? 'aboutMissing' : 'aboutNetwork'), name);
  }
  // One card at a time: the artist's or the song's. The other button swaps them.
  function aboutShow(on, kind = A.kind) {
    on = !!on && (kind === 'song' ? !!creditsSong() || creditsWaits() : !!firstArtist(S.query));
    if (on === A.open && (!on || kind === A.kind)) return;
    A.open = on;
    A.kind = kind;
    A.info = null;
    A.person = '';
    A.req++;
    aboutEl.hidden = !on;
    stage.classList.toggle('ly-about-open', on);
    aboutBtn.classList.toggle('active', on && kind === 'artist');
    creditsBtn.classList.toggle('active', on && kind === 'song');
    if (on) (kind === 'song' ? creditsLoad : aboutLoad)();
    else { aboutEl.replaceChildren(); S.idx = -2; follow(true); }
  }
  // called with every redraw of the heading: another artist, or another song, gets another card
  function aboutSync() {
    const name = firstArtist(S.query);
    const song = creditsSong();
    aboutBtn.disabled = !name;
    creditsBtn.disabled = !song && !creditsWaits();
    if (!A.open) return;
    if (A.kind === 'song') {
      if (creditsWaits()) { if (A.song !== WAITING) creditsLoad(); }
      else if (!song) aboutShow(false);
      else if (song.title + '\n' + song.artist !== A.song) creditsLoad();
      else if (A.info && !A.person && S.release && S.release.kind) {
        // the album was found after the card was drawn: its part is asked for now
        const box = aboutEl.querySelector('.ly-cr-album');
        if (box && !box.dataset.asked) creditsAlbum(box, A.req);
      }
    }
    else if (!name) aboutShow(false);
    else if (name !== A.artist) aboutLoad();
  }
  aboutBtn.addEventListener('click', () => aboutShow(!(A.open && A.kind === 'artist'), 'artist'));
  creditsBtn.addEventListener('click', () => aboutShow(!(A.open && A.kind === 'song'), 'song'));

  /* ---------- About the song ---------- */
  // The same card, about the song: who wrote, produced, played and mixed it, from
  // MusicBrainz (src/musicbrainz.js). Asked for when the card is opened, not before.

  // What MusicBrainz is asked about: the names the lyrics were found under (the
  // album was looked up under them too), else what the page says is playing.
  // Nothing while the lyrics are still being looked for (the names may yet change),
  // and nothing from a private tab until its song may be looked up.
  function creditsSong() {
    const q = S.query;
    if (!q || !q.title || S.mode === 'loading' || S.mode === 'private') return null;
    return S.song || (q.artist ? { title: q.title, artist: q.artist, duration: S.duration } : null);
  }
  const creditsWaits = () => S.mode === 'loading' && !!(S.query && S.query.title);
  const WAITING = '\n';   // in place of a song's name while the lyrics are looked for
  // MusicBrainz names instruments in English; the common ones in Polish
  const INSTRUMENTS_PL = {
    guitar: 'gitara', 'electric guitar': 'gitara elektryczna', 'acoustic guitar': 'gitara akustyczna', 'classical guitar': 'gitara klasyczna',
    'steel guitar': 'gitara stalowa', 'slide guitar': 'gitara slide', bass: 'bas', 'bass guitar': 'gitara basowa', 'electric bass guitar': 'gitara basowa',
    'double bass': 'kontrabas', 'drums (drum set)': 'perkusja', 'drum machine': 'automat perkusyjny', percussion: 'instrumenty perkusyjne',
    keyboard: 'klawisze', piano: 'fortepian', 'electric piano': 'pianino elektryczne', 'grand piano': 'fortepian', 'upright piano': 'pianino',
    synthesizer: 'syntezator', 'bass synthesizer': 'syntezator basowy', organ: 'organy', 'hammond organ': 'organy Hammonda', 'pipe organ': 'organy piszczałkowe',
    violin: 'skrzypce', viola: 'altówka', cello: 'wiolonczela', strings: 'smyczki', brass: 'instrumenty dęte blaszane', horn: 'róg', 'french horn': 'waltornia',
    trumpet: 'trąbka', trombone: 'puzon', tuba: 'tuba', saxophone: 'saksofon', 'alto saxophone': 'saksofon altowy', 'tenor saxophone': 'saksofon tenorowy',
    'soprano saxophone': 'saksofon sopranowy', 'baritone saxophone': 'saksofon barytonowy', flute: 'flet', clarinet: 'klarnet', oboe: 'obój', bassoon: 'fagot',
    harmonica: 'harmonijka ustna', accordion: 'akordeon', harp: 'harfa', banjo: 'banjo', mandolin: 'mandolina', ukulele: 'ukulele', sitar: 'sitar',
    tambourine: 'tamburyn', handclaps: 'klaskanie', 'finger snaps': 'pstrykanie', bongos: 'bongosy', congas: 'kongi', shaker: 'shaker', cowbell: 'krowi dzwonek',
    bells: 'dzwonki', glockenspiel: 'dzwonki', xylophone: 'ksylofon', vibraphone: 'wibrafon', marimba: 'marimba', timpani: 'kotły', 'tubular bells': 'dzwony rurowe',
    turntable: 'gramofon', 'turntable(s)': 'gramofony', sampler: 'sampler', vocoder: 'wokoder', 'talk box': 'talk box', theremin: 'theremin',
    'other instruments': 'inne instrumenty', whistle: 'gwizdek', kazoo: 'kazoo', melodica: 'melodyka', celesta: 'czelesta', harpsichord: 'klawesyn', lute: 'lutnia',
  };
  const VOCALS = { 'lead vocals': 'crRvocalLead', 'background vocals': 'crRvocalBack', 'other vocals': 'crRvocalOther', rap: 'crRrap', 'spoken vocals': 'crRspoken', 'choir vocals': 'crRchoir' };
  // "producer/executive", "instrument:guitar", "mix/assistant" in words
  function roleText(role) {
    const [head, how] = role.split('/');
    const at = head.indexOf(':');
    const kind = at < 0 ? head : head.slice(0, at);
    const what = at < 0 ? '' : head.slice(at + 1);
    // ("drums (drum set)" is MusicBrainz's name for the drums)
    if (kind === 'instrument' && what) return LANG === 'pl' && INSTRUMENTS_PL[what] || what.replace(/\s+\(.*\)$/, '');
    if (kind === 'vocal') return tr(VOCALS[what] || 'crRvocal');
    if (kind === 'producer' && how === 'executive') return tr('crRproducerExec');
    if (kind === 'producer' && how === 'co') return tr('crRproducerCo');
    const text = tr('crR' + kind);
    return how === 'assistant' ? `${text} (${tr('crAssistant')})` : how === 'additional' ? `${text} (${tr('crAdditional')})` : text;
  }
  // "29 listopada 2019", "listopad 2019" or "2019" from a full or a partial date
  function creditsDate(date) {
    const [y, m, d] = String(date || '').split('-').map(Number);
    if (!y) return '';
    const locale = LANG === 'pl' ? 'pl-PL' : 'en-GB';
    if (!m) return String(y);
    const when = new Date(Date.UTC(y, m - 1, d || 1));
    return when.toLocaleDateString(locale, d ? { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  // only the plain role of its group: nothing to say beside the names
  const PLAIN = { writers: 'writer', production: 'producer' };
  const SITE_NAMES = { genius: 'Genius', youtube: 'YouTube', spotify: 'Spotify', apple: 'Apple Music', deezer: 'Deezer', tidal: 'Tidal', bandcamp: 'Bandcamp', soundcloud: 'SoundCloud', secondhandsongs: 'SecondHandSongs' };
  const openTab = url => { setFull(false); createTab(url); };
  const button = (label, run, cls = 'panel-action-btn') => { const b = make('button', cls, label); b.type = 'button'; b.addEventListener('click', run); return b; };
  const group = title => { const box = make('div', 'ly-cr-group'); box.append(make('h4', '', title)); return box; };
  const row = (left, right) => {
    const r = make('div', 'ly-cr-row');
    r.append(typeof left === 'string' ? make('span', 'ly-cr-name', left) : left);
    if (right) r.append(make('span', 'ly-cr-role', right));
    return r;
  };
  // "Title – Artist" of another recording
  const named = item => item.title && item.artist ? `${item.title} – ${item.artist}` : item.title || item.artist || '';
  // "eng" as "angielski"; nothing for "no words" and "several languages"
  function languageName(code) {
    if (!code || ['zxx', 'mul', 'und', 'mis'].includes(code)) return '';
    try {
      const name = new Intl.DisplayNames([LANG === 'pl' ? 'pl' : 'en'], { type: 'language' }).of(code);
      return name && name !== code ? name : '';
    } catch (_) { return ''; }
  }
  const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  // is the card these answers were asked for still the one on screen?
  const current = req => req === A.req && A.open && A.kind === 'song' && !A.person;
  // a part of the card that could not be fetched: one quiet line and a way to try again
  function partFailed(box, run) {
    const line = make('div', 'ly-cr-more', tr('crPartFailed') + ' ');
    line.append(button(tr('crRetry'), () => { line.remove(); run(); }, 'ly-cr-link'));
    box.append(line);
    box.hidden = false;
  }

  // The song's name, artist and album stand in the heading above: the card adds to them.
  // What MusicBrainz said at once is drawn at once; the album's songs, the other
  // recordings and the Wikipedia text are asked for next and take their places.
  function creditsCard(info, scroll = 0) {
    A.info = info;
    A.person = '';
    const req = A.req;
    const more = info.more || {};
    const card = make('div', 'ly-ab-card ly-cr');
    const head = make('div', 'ly-cr-head');
    head.append(make('span', 'ly-cr-kicker', tr('credits')));
    const date = creditsDate(info.date);
    if (date) head.append(make('span', 'ly-cr-date', tr('crReleased', { date })));
    card.append(head);
    // MusicBrainz had nothing to say and the card stands on what Genius adds
    if (info.lacking) {
      const note = make('div', 'ly-cr-more ly-cr-lacking', info.lacking.text + ' ');
      const b = info.lacking.button;
      if (b) note.append(button(b.label, b.run, 'ly-cr-link'));
      card.append(note);
    }

    // genres, language, and how often it was listened to
    const chips = make('div', 'ly-ab-facts');
    for (const genre of more.genres || []) chips.append(make('span', '', genre));
    const language = languageName(more.language);
    if (language) chips.append(make('span', '', tr('crLanguage', { name: language })));
    if (more.cover) chips.append(make('span', '', tr('crCover')));
    const heard = make('span', 'ly-cr-heard');
    heard.hidden = true;
    heard.title = tr('crListensTip');
    chips.append(heard);
    chips.hidden = chips.children.length < 2;
    card.append(chips);

    // the opening of the song's Wikipedia article
    const article = make('div', 'ly-cr-article');
    article.hidden = true;
    card.append(article);

    // the people; a name opens that person's card
    for (const [key, title] of [['writers', 'crWriters'], ['production', 'crProduction'], ['performers', 'crPerformers'], ['studio', 'crStudio']]) {
      const list = info.groups && info.groups[key] || [];
      if (!list.length) continue;
      const box = group(tr(title));
      const bare = list.every(p => p.roles.length === 1 && p.roles[0] === PLAIN[key]);
      for (const person of list) {
        const name = button(person.name, () => personShow(person), 'ly-cr-name ly-cr-person');
        name.title = tr('crPersonOpen');
        box.append(row(name, bare ? '' : [...new Set(person.roles.map(roleText))].join(', ')));
      }
      const left = info.groups[key + 'More'];
      if (left) box.append(make('div', 'ly-cr-more', tr('crMore', { n: left })));
      card.append(box);
    }

    // where and when it was recorded
    const places = new Map();
    for (const place of more.places || []) {
      const id = place.name + '\n' + place.city;
      if (!places.has(id)) places.set(id, { ...place, roles: [] });
      places.get(id).roles.push(tr('crP' + place.role));
    }
    if (places.size || more.recorded) {
      const box = group(tr('crRecording'));
      for (const place of places.values()) box.append(row(place.city && place.city !== place.name ? `${place.name}, ${place.city}` : place.name, place.roles.join(', ')));
      if (more.recorded) box.append(row(tr('crRecordedOn'), creditsDate(more.recorded)));
      card.append(box);
    }

    // what it is made of, and what was made of it
    const ties = [];
    for (const item of more.samples || []) ties.push([named(item), tr('crSamples')]);
    for (const title of more.basedOn || []) ties.push([title, tr('crBasedOn')]);
    for (const item of more.madeFrom || []) ties.push([named(item), tr('crFrom_' + item.kind)]);
    for (const item of more.sampledBy || []) ties.push([named(item), tr('crSampledBy')]);
    if (ties.length) {
      const box = group(tr('crTies'));
      box.classList.add('ly-cr-ties');
      for (const [left, right] of ties) box.append(row(left, right));
      if (more.sampledByMore) box.append(make('div', 'ly-cr-more', tr('crMore', { n: more.sampledByMore })));
      card.append(box);
    }

    // what Genius adds, when the user has given their own key (src/genius.js)
    const geniusBox = make('div', 'ly-cr-group ly-cr-genius');
    geniusBox.hidden = true;
    card.append(geniusBox);

    // the album: filled in when its answer comes
    const albumBox = make('div', 'ly-cr-group ly-cr-album');
    albumBox.hidden = true;
    card.append(albumBox);

    // other versions: the ones the recording names, then the rest of the song's recordings
    const versionsBox = group(tr('crVersions'));
    for (const item of more.versions || []) versionsBox.append(row(named(item), tr('crV_' + item.kind)));
    if (more.versionsMore) versionsBox.append(make('div', 'ly-cr-more', tr('crMore', { n: more.versionsMore })));
    const versionsRest = make('div', 'ly-cr-rest');
    versionsBox.append(versionsRest);
    versionsBox.hidden = !(more.versions || []).length;
    card.append(versionsBox);

    // the song elsewhere
    const linkBox = group(tr('crLinksH'));
    linkBox.classList.add('ly-cr-nocopy');
    const links = make('div', 'ly-cr-links');
    for (const item of more.links || []) {
      if (SITE_NAMES[item.kind] && /^https:\/\//.test(item.url)) links.append(button(SITE_NAMES[item.kind], () => openTab(item.url)));
    }
    if (info.id) links.append(button('MusicBrainz', () => openTab('https://musicbrainz.org/recording/' + info.id)));
    linkBox.append(links);
    linkBox.hidden = !links.children.length;
    card.append(linkBox);

    const foot = make('div', 'ly-ab-foot');
    const copy = button(tr('crCopy'), async () => {
      try {
        await navigator.clipboard.writeText(creditsText(info));
        copy.textContent = tr('crCopied');
        setTimeout(() => { copy.textContent = tr('crCopy'); }, 1600);
      } catch (_) {}
    });
    foot.append(copy);
    const isrc = more.isrcs && more.isrcs.length ? ' ' + tr('crIsrc', { code: more.isrcs.join(', ') }) : '';
    if (!info.lacking) foot.append(make('span', 'ly-ab-src', tr('crSource') + isrc));
    foot.hidden = !!info.lacking;   // nothing to copy until Genius has answered
    card.append(foot);
    aboutEl.replaceChildren(card);
    aboutEl.scrollTop = scroll;

    creditsHeard(heard, chips, req);
    if (more.qid) creditsArticle(article, more.qid, req);
    if (S.release && S.release.kind) creditsAlbum(albumBox, req);
    if (more.workId) creditsVersions(versionsBox, versionsRest, req);
    if (A.genius) creditsGenius(geniusBox, req, info);
  }

  // Genius's part of the card: its description of the song, the people and ties
  // MusicBrainz has not named, and how often the song's page was read. A name
  // opens that person's card like any other; Genius gives no id to tell two
  // people of one name apart, so such a name gets no card (src/artist.js).
  const GENIUS_ROWS = 16;
  const same = s => plain(s) || String(s || '').trim().toLowerCase();
  async function creditsGenius(box, req, info) {
    const song = creditsSong();
    if (!song) return;
    const lacking = info.lacking;
    const line = (text, cls = 'ly-cr-more') => { const el = make('div', cls, text); box.append(el); return el; };
    box.replaceChildren(make('h4', '', 'Genius'));
    if (lacking) { line(tr('gnLoading')); box.hidden = false; }
    let res = null;
    try { res = await window.electronAPI.lyricsGenius(song); } catch (_) {}
    if (!current(req) || !box.isConnected) return;
    box.replaceChildren(make('h4', '', 'Genius'));
    const reason = !res ? 'network' : res.found ? (res.some ? '' : 'missing') : res.reason;
    if (reason === 'missing' || reason === 'nokey') {
      box.hidden = true;
      // neither of the two knows the song: what MusicBrainz said is the whole answer
      if (lacking) cardMessage(lacking.text, lacking.button);
      return;
    }
    box.hidden = false;
    if (reason === 'auth') return void line(tr('gnAuth'));
    if (reason === 'limit') return void line(tr('gnLimit'));
    if (reason) {
      const failed = line(tr('gnFailed') + ' ');
      failed.append(button(tr('crRetry'), () => creditsGenius(box, req, info), 'ly-cr-link'));
      return;
    }

    if (res.text) {
      box.append(make('p', 'ly-ab-text', res.text));
      const under = make('div', 'ly-cr-under');
      if (res.url) under.append(button(tr('gnRead'), () => openTab(res.url), 'ly-cr-link'));
      under.append(make('span', 'ly-ab-src', tr('gnTextSrc')));
      box.append(under);
    }
    // people MusicBrainz has named in the same part are not said twice
    const have = key => new Set((info.groups && info.groups[key] || []).map(p => same(p.name)));
    const rows = [];
    const add = (names, role, known) => { for (const name of names || []) if (!known || !known.has(same(name))) rows.push([name, role]); };
    add(res.writers, tr('crRwriter'), have('writers'));
    add(res.producers, tr('crRproducer'), have('production'));
    add(res.featured, tr('gnFeatured'), have('performers'));
    for (const item of res.extra || []) add(item.names, item.label);
    for (const [name, role] of rows.slice(0, GENIUS_ROWS)) {
      const who = button(name, () => personShow({ name }), 'ly-cr-name ly-cr-person');
      who.title = tr('crPersonOpen');
      box.append(row(who, role));
    }
    const left = Math.max(0, rows.length - GENIUS_ROWS) + (res.extraMore || 0);
    if (left) line(tr('crMore', { n: left }));

    // the ties between songs that the card has not shown already
    const card = box.closest('.ly-cr');
    const shown = new Set([...card.querySelectorAll('.ly-cr-ties .ly-cr-name')].map(el => same(el.textContent.split(' – ')[0])));
    for (const tie of res.ties || []) {
      let skipped = 0;
      for (const item of tie.songs) {
        if (shown.has(same(item.title))) { skipped++; continue; }
        box.append(row(named(item), tr('gnT_' + tie.kind)));
      }
      if (tie.more && skipped < tie.songs.length) line(tr('crMore', { n: tie.more }));
    }
    if (res.place && !(info.more && info.more.places || []).length) box.append(row(tr('gnPlace'), res.place));
    if (res.released && !info.date) box.append(row(tr('gnReleased'), creditsDate(res.released)));
    if (res.views) box.append(row(tr('gnViews'), res.views.toLocaleString(LANG === 'pl' ? 'pl-PL' : 'en-GB')));

    const foot = make('div', 'ly-cr-under ly-cr-gfoot');
    if (res.url && !res.text) foot.append(button(tr('gnOpen'), () => openTab(res.url), 'ly-cr-link'));
    foot.append(make('span', 'ly-ab-src', tr('gnSource')));
    box.append(foot);
    if (res.url) box.dataset.url = res.url;
    card.querySelector('.ly-ab-foot').hidden = false;
  }

  // "Your listens: 12", from the count kept on this computer (renderer/listens.js)
  async function creditsHeard(el, chips, req) {
    const q = S.query;
    if (!q || !q.title || !q.artist) return;
    let res = null;
    try { res = await window.electronAPI.listensGet({ title: q.title, artist: q.artist }); } catch (_) {}
    if (!current(req) || !el.isConnected || !res || !res.n) return;
    el.textContent = tr('crListens', { n: res.n });
    el.hidden = chips.hidden = false;
  }
  // a listen counted while the card is open shows at once
  window.addEventListener('ww-listen', e => {
    const q = S.query, d = e.detail || {};
    const el = aboutEl.querySelector('.ly-cr-heard');
    if (!el || !A.open || A.kind !== 'song' || A.person || !q || d.title !== q.title || d.artist !== q.artist || !d.n) return;
    el.textContent = tr('crListens', { n: d.n });
    el.hidden = el.parentElement.hidden = false;
  });

  async function creditsArticle(box, qid, req) {
    let res = null;
    try { res = await window.electronAPI.lyricsSongArticle({ qid, lang: wikiLang() }); } catch (_) {}
    if (!current(req) || !box.isConnected || !res || !res.found) return;
    box.append(make('p', 'ly-ab-text', res.text));
    const under = make('div', 'ly-cr-under');
    if (res.url) under.append(button(tr('aboutRead'), () => openTab(res.url), 'ly-cr-link'));
    under.append(make('span', 'ly-ab-src', tr('crArticleSrc')));
    box.append(under);
    box.hidden = false;
  }

  async function creditsAlbum(box, req) {
    const song = creditsSong();
    if (!song) return;
    box.dataset.asked = '1';
    let res = null;
    try { res = await window.electronAPI.lyricsAlbum(song); } catch (_) {}
    if (!current(req) || !box.isConnected) return;
    if (!res || !res.found) {
      if (!res || res.reason === 'network') { box.append(make('h4', '', tr('crAlbumH_album'))); partFailed(box, () => { box.replaceChildren(); box.hidden = true; creditsAlbum(box, req); }); }
      return;
    }
    box.append(make('h4', '', tr('crAlbumH_' + (['album', 'ep', 'single'].includes(res.kind) ? res.kind : 'album'))));
    if (res.name) box.append(row(res.name, creditsDate(res.date)));
    if (res.labels && res.labels.length) box.append(row(tr('crLabel'), res.labels.join(', ')));
    const tracks = res.tracks || [];
    const at = tracks.find(t => t.current);
    if (at && res.total > 1) {
      const onDisc = tracks.filter(t => t.disc === at.disc).length;
      box.append(row(tr('crTrackAt'), res.discs > 1 ? tr('crTrackDisc', { disc: at.disc, n: at.n, of: onDisc }) : tr('crTrack', { n: at.n, of: res.total })));
    }
    if (tracks.length > 1) {
      const list = make('ol', 'ly-cr-tracks');
      list.hidden = true;
      for (const t of tracks) {
        const li = make('li', t.current ? 'current' : '');
        li.append(make('span', 'ly-cr-tn', (res.discs > 1 ? t.disc + '.' : '') + t.n), make('span', 'ly-cr-tt', t.title));
        if (t.length) li.append(make('span', 'ly-cr-tl', clock(t.length)));
        list.append(li);
      }
      if (res.total > tracks.length) list.append(make('li', 'ly-cr-more', tr('crMore', { n: res.total - tracks.length })));
      const toggle = button(tr('crTracksShow', { n: res.total }), () => {
        list.hidden = !list.hidden;
        toggle.textContent = list.hidden ? tr('crTracksShow', { n: res.total }) : tr('crTracksHide');
      }, 'ly-cr-link ly-cr-toggle');
      box.append(toggle, list);
    }
    box.hidden = false;
  }

  async function creditsVersions(box, rest, req) {
    const song = creditsSong();
    if (!song) return;
    let res = null;
    try { res = await window.electronAPI.lyricsVersions(song); } catch (_) {}
    if (!current(req) || !box.isConnected) return;
    if (!res || !res.found) {
      if (!res || res.reason === 'network') partFailed(rest, () => creditsVersions(box, rest, req));
      if (rest.children.length) box.hidden = false;
      return;
    }
    const shown = new Set([...box.querySelectorAll('.ly-cr-row > .ly-cr-name')].map(el => el.textContent.split(' – ')[0].toLowerCase()));
    for (const title of res.own || []) if (!shown.has(title.toLowerCase())) rest.append(row(title, ''));
    if (res.ownMore) rest.append(make('div', 'ly-cr-more', tr('crMore', { n: res.ownMore })));
    if (res.others && res.others.length) {
      const line = make('p', 'ly-cr-others');
      line.append(make('b', '', tr('crOthers') + ' '), document.createTextNode(res.others.join(', ') + (res.othersMore ? ' ' + tr('crOthersMore', { n: res.othersMore }) : '')));
      rest.append(line);
    }
    box.hidden = false;
  }

  // The card as text, for "Copy": what is on screen, without the links and the user's own count.
  function creditsText(info) {
    const q = S.query || {};
    const lines = [named({ title: q.title || info.title, artist: q.artist })];
    if (!$('lyrics-album').hidden) lines.push($('lyrics-album-text').textContent);
    const date = aboutEl.querySelector('.ly-cr-date');
    if (date) lines.push(date.textContent);
    const chips = [...aboutEl.querySelectorAll('.ly-ab-facts > span')].filter(el => !el.hidden && !el.classList.contains('ly-cr-heard')).map(el => el.textContent);
    if (chips.length) lines.push(chips.join(', '));
    for (const box of aboutEl.querySelectorAll('.ly-cr-group')) {
      if (box.hidden || box.classList.contains('ly-cr-nocopy')) continue;
      lines.push('', box.querySelector('h4').textContent);
      for (const el of box.querySelectorAll('.ly-cr-row, .ly-cr-others')) {
        if (el.classList.contains('ly-cr-others')) { lines.push(el.textContent); continue; }
        lines.push([...el.children].map(c => c.textContent).filter(Boolean).join(' – '));
      }
    }
    lines.push('');
    if (info.id) lines.push('MusicBrainz: https://musicbrainz.org/recording/' + info.id);
    const genius = aboutEl.querySelector('.ly-cr-genius');
    if (genius && !genius.hidden && genius.dataset.url) lines.push('Genius: ' + genius.dataset.url);
    return lines.join('\n');
  }

  // A name in the card: who that is, from Wikipedia. MusicBrainz's id of the
  // person says exactly who is meant; with a name several people carry and no
  // entry for that id, nothing is shown rather than the wrong person.
  async function personShow(person) {
    const scroll = aboutEl.scrollTop;
    const back = () => { A.req++; if (A.info) creditsCard(A.info, scroll); };
    A.person = person.name;
    const req = ++A.req;
    cardMessage(tr('crPersonLoading', { name: person.name }), { label: tr('crBack'), run: back });
    let res = null;
    try { res = await window.electronAPI.lyricsArtist({ name: person.name, mbid: person.id, lang: wikiLang() }); } catch (_) {}
    if (req !== A.req || !A.open || A.kind !== 'song') return;
    if (res && res.found) return aboutCard(res, back);
    const reason = res && res.reason;
    const unknown = reason === 'missing' || reason === 'ambiguous';
    cardMessage(
      reason === 'missing' ? tr('crPersonMissing') : reason === 'ambiguous' ? tr('crPersonAmbiguous') : reason === 'busy' ? tr('aboutBusy') : tr('aboutNetwork'),
      [{ label: tr('crBack'), run: back }].concat(unknown ? [{ label: tr('aboutSearch'), run: () => openTab(`https://${wikiLang()}.wikipedia.org/w/index.php?search=${encodeURIComponent(person.name)}`) }] : []));
  }

  async function creditsLoad() {
    const song = creditsSong();
    A.song = song ? song.title + '\n' + song.artist : creditsWaits() ? WAITING : '';
    A.info = null;
    A.person = '';
    const req = ++A.req;
    if (!song && A.song !== WAITING) return cardMessage(tr('crMissing'));
    cardMessage(tr('crLoading'));
    if (!song) return;   // asked once the lyrics have been looked for (aboutSync)
    // has the user given a Genius key? (asked each time: it may have been set or removed since)
    // With a key Genius is asked at once, beside MusicBrainz, which may take long when
    // it is busy: its answer is then at hand the moment the card is drawn.
    const hasKey = window.electronAPI.geniusStatus().then(s => !!(s && s.set), () => false);
    hasKey.then(on => { if (on) window.electronAPI.lyricsGenius(song).catch(() => {}); });
    const [res, genius] = await Promise.all([window.electronAPI.lyricsCredits(song).catch(() => null), hasKey]);
    if (req !== A.req || !A.open || A.kind !== 'song') return;
    A.genius = genius;
    if (res && res.found) return creditsCard(res);
    const reason = res && res.reason;
    const lacking = reason === 'empty' ? { text: tr('crEmpty'), button: res.id && { label: tr('crOpen'), run: () => openTab('https://musicbrainz.org/recording/' + res.id) } }
      : reason === 'missing' ? { text: tr('crMissing') }
      : { text: tr('crNetwork'), button: { label: tr('crRetry'), run: creditsLoad } };
    // with a key the card is drawn all the same: Genius may know what MusicBrainz does not
    if (genius) return creditsCard({ found: false, id: res && res.id || '', groups: {}, more: {}, lacking });
    cardMessage(lacking.text, lacking.button);
  }

  /* ---------- The user's own Genius key (Settings → Integrations) ---------- */
  const keyInput = $('genius-key-input'), keyStatus = $('genius-key-status');
  async function geniusRefresh() {
    let s = null;
    try { s = await window.electronAPI.geniusStatus(); } catch (_) {}
    keyStatus.textContent = s && s.set ? t('integ.geniusSet', { hint: s.hint }) : t('integ.geniusNone');
    $('genius-key-remove').hidden = !(s && s.set);
  }
  $('genius-key-save').addEventListener('click', async () => {
    const value = keyInput.value;
    if (!value.trim()) return;
    keyInput.value = '';
    keyStatus.textContent = t('integ.geniusChecking');
    let res = null;
    try { res = await window.electronAPI.geniusKeySet(value); } catch (_) {}
    await geniusRefresh();
    showToast(res && res.ok ? t(res.checked ? 'integ.geniusSaved' : 'integ.geniusUnchecked') : t('integ.geniusBad_' + (res && res.reason || 'write')), 4000);
  });
  $('genius-key-remove').addEventListener('click', async () => {
    try { await window.electronAPI.geniusKeyClear(); } catch (_) {}
    await geniusRefresh();
  });
  keyInput.addEventListener('keydown', e => { if (e.key === 'Enter') $('genius-key-save').click(); });
  // the texts are in (at start-up, and again when the language changes): the line says how things stand
  window.addEventListener('i18n-applied', geniusRefresh);

  async function lookup(query) {
    if (!query || !query.title) return;
    S.query = query;
    S.lines = [];
    S.release = null;
    S.artistId = '';
    S.song = null;
    S.mode = 'loading';
    S.offset = 0;
    draw();
    const req = ++S.req;
    let res = null;
    try { res = await window.electronAPI.lyricsFind({ title: query.title, artist: query.artist, duration: S.duration }); }
    catch (_) { res = { found: false, reason: 'network' }; }
    if (req !== S.req) return;
    // which album it is on: a separate question (to MusicBrainz), the words do not wait for it
    // (the song as asked about is kept: "About the song" asks MusicBrainz about the same one)
    if (res && res.found) askRelease(req, S.song = { title: res.title || query.title, artist: res.artist || query.artist, duration: res.duration || S.duration });
    else if (res && res.reason !== 'network' && query.artist) askRelease(req, S.song = { title: query.title, artist: query.artist, duration: S.duration });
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
      // nothing was asked about this song: the last one's album and names do not carry over
      S.release = null;
      S.artistId = '';
      S.song = null;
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
  // the line being sung and its neighbours, for the remote control on a phone
  // (renderer/remote.js); only for the page whose words are shown here
  window.wwLyricsNow = wv => {
    if (S.mode !== 'synced' || !S.lines.length || !S.src || (wv && S.src.wv !== wv)) return null;
    const at = songTime() - S.offset;
    let idx = -1;
    for (let i = 0; i < S.lines.length; i++) { if (S.lines[i].t <= at + 0.05) idx = i; else break; }
    const words = i => (S.lines[i] && S.lines[i].text) || '';
    return { prev: idx > 0 ? words(idx - 1) : '', cur: idx >= 0 ? words(idx) : '', next: words(idx + 1) };
  };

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
