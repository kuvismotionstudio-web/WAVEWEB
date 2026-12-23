// ===== WAVEWEB — counting the songs listened to =====
// "About the song" in the lyrics panel says how many times a song was listened
// to. The count is kept on this computer only (src/listens.js) and nothing is
// sent anywhere. One listen: a song that has played, with sound, for half a
// minute (or half its length, when it is shorter) in an ordinary tab. Only
// music, named the way the lyrics panel names it; never from a private tab.
// Settings → Integrations turns it off; clearing the history clears the count.
// Loaded after features.js and lyrics.js (mediaCurrent, tabs, settings, wwLyricsGuess).
'use strict';

(() => {
  const MUSIC_HOSTS = /(^|\.)(music\.youtube\.com|open\.spotify\.com|soundcloud\.com|tidal\.com|deezer\.com|music\.apple\.com|bandcamp\.com)$/;
  const PROBE = `(() => {
    const m = navigator.mediaSession && navigator.mediaSession.metadata;
    const media = [...document.querySelectorAll('video,audio')].filter(x => !x.paused && !x.ended)[0] || document.querySelector('video,audio');
    const player = document.getElementById('movie_player');
    let category = '';
    try { category = player.getPlayerResponse().microformat.playerMicroformatRenderer.category || ''; } catch (_) {}
    return {
      title: m ? m.title || '' : '', artist: m ? m.artist || '' : '',
      page: document.title, host: location.hostname, category,
      ad: !!(player && player.classList.contains('ad-showing')),
      t: media ? media.currentTime : 0, d: media && isFinite(media.duration) ? media.duration : 0,
      paused: media ? media.paused : true,
    };
  })()`;
  const EVERY = 10000;
  const ENOUGH = 30;      // seconds of a song that make a listen

  let cur = null;         // the song being heard: { key, heard, counted, t, at }
  let busy = false;

  async function tick() {
    if (busy) return;
    if (settings.listenCount === false) { cur = null; return; }
    const src = typeof mediaCurrent === 'function' ? mediaCurrent() : null;
    if (!src || !src.playing || !src.audible) return;          // silence: the song heard so far waits
    const tab = src.kind === 'tab' ? tabs.find(x => x.id === src.id) : null;
    if (tab && tab.incognito) { cur = null; return; }
    if (!src.wv || !src.wv.isConnected) return;
    busy = true;
    let info = null;
    try { info = await Promise.race([src.wv.executeJavaScript(PROBE, false), new Promise(res => setTimeout(() => res(null), 900))]); } catch (_) {}
    busy = false;
    if (!info || info.paused || info.ad) return;
    if (!(MUSIC_HOSTS.test(info.host) || info.category === 'Music')) { cur = null; return; }
    const song = typeof window.wwLyricsGuess === 'function' ? window.wwLyricsGuess(info) : null;
    if (!song || !song.title || !song.artist) { cur = null; return; }
    const key = song.title + '\n' + song.artist;
    const now = Date.now();
    // another song, or the same one started over from its beginning
    if (!cur || cur.key !== key || (cur.counted && info.t < 10 && cur.t > 30)) cur = { key, heard: 0, counted: false, t: info.t, at: now };
    else {
      cur.heard += Math.min(EVERY * 1.5, now - cur.at) / 1000;
      cur.t = info.t;
      cur.at = now;
    }
    if (!cur.counted && cur.heard >= (info.d > 0 ? Math.min(ENOUGH, info.d / 2) : ENOUGH)) {
      cur.counted = true;
      try {
        const n = await window.electronAPI.listensAdd({ title: song.title, artist: song.artist });
        window.dispatchEvent(new CustomEvent('ww-listen', { detail: { title: song.title, artist: song.artist, n } }));
      } catch (_) {}
    }
  }

  setInterval(tick, EVERY);
  window.wwListensTick = tick;
})();
