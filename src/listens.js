// ===== WAVEWEB — how many times a song was listened to =====
// A count per song, kept in one file in the user's profile and nowhere else.
// The interface adds one when a song has played for a while in an ordinary tab
// (renderer/listens.js); "About the song" in the lyrics panel shows the number.
// Clearing the browsing history clears it too.
'use strict';

const MAX = 5000;            // songs remembered; the ones not heard for the longest go first
const clean = (v, max = 160) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const norm = s => clean(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

module.exports = ({ file, loadJSON, saveJSON }) => {
  let songs = null;
  const all = () => {
    if (!songs) {
      const data = loadJSON(file, {});
      songs = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    }
    return songs;
  };
  const keyOf = q => {
    const title = norm(q && q.title), artist = norm(q && q.artist);
    return title && artist ? artist + '|' + title : '';
  };
  return {
    // one more listen; returns the new count
    add(q) {
      const key = keyOf(q);
      if (!key) return 0;
      const list = all();
      const now = Date.now();
      const entry = list[key] && Number.isFinite(list[key].n) ? list[key] : { n: 0, first: now };
      entry.n += 1;
      entry.last = now;
      entry.title = clean(q.title);
      entry.artist = clean(q.artist);
      list[key] = entry;
      const keys = Object.keys(list);
      if (keys.length > MAX) {
        keys.sort((a, b) => (list[a].last || 0) - (list[b].last || 0)).slice(0, keys.length - MAX).forEach(k => delete list[k]);
      }
      saveJSON(file, list);
      return entry.n;
    },
    // { n, first, last }; n is 0 for a song never counted
    get(q) {
      const entry = all()[keyOf(q)];
      return entry && Number.isFinite(entry.n) ? { n: entry.n, first: entry.first || 0, last: entry.last || 0 } : { n: 0, first: 0, last: 0 };
    },
    clear() {
      songs = {};
      saveJSON(file, songs);
    },
  };
};
