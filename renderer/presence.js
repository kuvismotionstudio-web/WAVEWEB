// ===== WAVEWEB — "Listening to …" in the user's Discord status =====
// When the user has turned it on (Settings → Integrations) and music is playing
// in a tab, its title and artist are handed to the Discord app on this computer
// (src/discord.js). Only music: a song on a music site, or a YouTube video that
// YouTube itself files under "Music". Never from a private tab. Paused or stopped
// music takes the status down.
// Loaded after features.js and shares its globals (mediaCurrent, tabs, settings).
'use strict';

(() => {
  const MUSIC_HOSTS = /(^|\.)(music\.youtube\.com|open\.spotify\.com|soundcloud\.com|tidal\.com|deezer\.com|music\.apple\.com|bandcamp\.com)$/;
  const PROBE = `(() => {
    const m = navigator.mediaSession && navigator.mediaSession.metadata;
    const media = [...document.querySelectorAll('video,audio')].filter(x => !x.paused && !x.ended)[0] || document.querySelector('video,audio');
    const player = document.getElementById('movie_player');
    let category = '';
    try { category = player.getPlayerResponse().microformat.playerMicroformatRenderer.category || ''; } catch (_) {}
    const art = m && m.artwork && m.artwork.length ? m.artwork[m.artwork.length - 1].src : '';
    return {
      title: m ? m.title || '' : '', artist: m ? m.artist || '' : '', album: m ? m.album || '' : '', art,
      page: document.title, host: location.hostname, category,
      ad: !!(player && player.classList.contains('ad-showing')),
      t: media ? media.currentTime : 0, d: media && isFinite(media.duration) ? media.duration : 0,
      paused: media ? media.paused : true,
    };
  })()`;

  // WAVEWEB's own application on Discord: its name and icon are what the status
  // shows the song under. An id typed into the settings (somebody's own
  // application) takes its place.
  const APP_ID = '1584376702841135246';

  let shown = null;     // what Discord was last given: { key, start }
  let busy = false;

  const appId = () => /^\d{17,20}$/.test(settings.discordClientId || '') ? settings.discordClientId : APP_ID;
  const on = () => settings.discordPresence === true;
  // Takes the status down; with the feature off, the connection to Discord is closed too.
  function clear() {
    if (!shown) return;
    shown = null;
    window.electronAPI.presenceSet(on() ? appId() : '', null);
  }

  async function tick() {
    if (busy) return;
    if (!on()) return clear();
    const cur = typeof mediaCurrent === 'function' ? mediaCurrent() : null;
    const tab = cur && cur.kind === 'tab' ? tabs.find(x => x.id === cur.id) : null;
    if (!cur || !cur.playing || !cur.audible || (tab && tab.incognito)) return clear();
    busy = true;
    let info = null;
    try { info = await cur.wv.executeJavaScript(PROBE, false); } catch (_) {}
    busy = false;
    if (!on()) return clear();
    if (!info || info.paused) return clear();
    if (info.ad) return;                                       // an advert: the status stays as it was
    const music = MUSIC_HOSTS.test(info.host) || info.category === 'Music';
    if (!music) return clear();
    const song = typeof window.wwLyricsGuess === 'function' ? window.wwLyricsGuess(info) : { title: info.title, artist: info.artist };
    if (!song || !song.title) return clear();
    const start = Date.now() - Math.round(info.t * 1000);
    const key = song.title + '\n' + song.artist;
    // told again only for another song, or after a jump within the same one
    if (shown && shown.key === key && Math.abs(shown.start - start) < 4000) return;
    shown = { key, start };
    window.electronAPI.presenceSet(appId(), {
      title: song.title, artist: song.artist, album: info.album, art: /^https:\/\//.test(info.art) ? info.art : '',
      start, end: info.d > 0 ? start + Math.round(info.d * 1000) : 0, music: true,
    });
  }

  setInterval(tick, 5000);
  window.wwPresenceRefresh = tick;   // settings changed
})();
