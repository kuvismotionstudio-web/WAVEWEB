// ===== WAVEWEB — song lyrics for what is playing =====
// Looks a song up in LRCLIB (lrclib.net), an open lyrics database that needs no
// key and has lines stamped with their time, which is what lets the panel
// follow the music. The only things sent are the song's title, its artist and
// its length, and only when the lyrics panel asks.
'use strict';

const { app, net } = require('electron');

// WW_LYRICS_API points the lookups somewhere else (tests use a local stand-in).
const BASE = (process.env.WW_LYRICS_API || 'https://lrclib.net').replace(/\/+$/, '');
const TIMEOUT = 12000;
const MAX_TEXT = 200000;
const cache = new Map();   // key -> result, newest last
const CACHE_MAX = 60;

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const norm = s => clean(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function getJSON(pathAndQuery) {
  const res = await net.fetch(BASE + pathAndQuery, {
    headers: { 'User-Agent': `WAVEWEB/${app.getVersion()}`, Accept: 'application/json' },
    credentials: 'omit',
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

const qs = obj => Object.entries(obj).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');

function usable(rec) {
  return !!rec && typeof rec === 'object' && (rec.instrumental || typeof rec.syncedLyrics === 'string' && rec.syncedLyrics || typeof rec.plainLyrics === 'string' && rec.plainLyrics);
}

// How well a record fits what was asked for: lines with times first, then the
// right length, then the right names.
function score(rec, want) {
  let s = 0;
  if (rec.syncedLyrics) s += 40;
  const d = Number(rec.duration) || 0;
  if (want.duration && d) {
    const off = Math.abs(d - want.duration);
    s += off <= 2 ? 40 : off <= 5 ? 25 : off <= 12 ? 8 : -20;
  }
  const artist = norm(rec.artistName);
  const wa = norm(want.artist);
  s += titleFit(rec, want);
  if (wa && artist === wa) s += 20;
  else if (wa && artist && (artist.includes(wa) || wa.includes(artist))) s += 10;
  return s;
}

// 30: the same title, 15: one contains the other, 0: a different song
function titleFit(rec, want) {
  const title = norm(rec.trackName || rec.name);
  const wt = norm(want.title);
  if (!title || !wt) return 0;
  if (title === wt) return 30;
  return title.includes(wt) || wt.includes(title) ? 15 : 0;
}

function shape(rec) {
  return {
    found: true,
    title: clean(rec.trackName || rec.name),
    artist: clean(rec.artistName),
    album: clean(rec.albumName),
    duration: Number(rec.duration) || 0,
    instrumental: !!rec.instrumental,
    synced: typeof rec.syncedLyrics === 'string' ? rec.syncedLyrics.slice(0, MAX_TEXT) : '',
    plain: typeof rec.plainLyrics === 'string' ? rec.plainLyrics.slice(0, MAX_TEXT) : '',
  };
}

async function find(query) {
  const want = {
    title: clean(query && query.title),
    artist: clean(query && query.artist),
    duration: Math.round(Number(query && query.duration) || 0),
  };
  if (!want.title) return { found: false, reason: 'empty' };
  if (want.duration < 20 || want.duration > 3600) want.duration = 0;
  const key = norm(want.artist) + '|' + norm(want.title) + '|' + want.duration;
  if (cache.has(key)) return cache.get(key);

  let best = null;
  try {
    // 1. the exact record, when everything needed to name it is known
    if (want.artist && want.duration) {
      const rec = await getJSON('/api/get?' + qs({ track_name: want.title, artist_name: want.artist, duration: want.duration }));
      if (usable(rec)) best = rec;
    }
    // 2. a search by fields, then a plain one (for titles that do not split cleanly)
    // a record without timed lines may have a better twin; an instrumental has nothing to find
    if (!best || (!best.syncedLyrics && !best.instrumental)) {
      const tries = [];
      if (want.artist) tries.push('/api/search?' + qs({ track_name: want.title, artist_name: want.artist }));
      tries.push('/api/search?' + qs({ q: clean((want.artist + ' ' + want.title).trim(), 240) }));
      for (const url of tries) {
        const list = await getJSON(url);
        const good = (Array.isArray(list) ? list : []).filter(rec => usable(rec) && titleFit(rec, want)).slice(0, 40);
        for (const rec of good) {
          if (!best || score(rec, want) > score(best, want)) best = rec;
        }
        if (best && best.syncedLyrics && score(best, want) >= 80) break;
      }
    }
  } catch (err) {
    // nothing is remembered for a failed lookup: the next try may get through
    if (!best) return { found: false, reason: 'network' };
  }

  // a record with another title is somebody else's song, however well the rest fits
  if (best && !titleFit(best, want)) best = null;
  const result = best ? shape(best) : { found: false, reason: 'missing' };
  cache.set(key, result);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return result;
}

module.exports = { find };
