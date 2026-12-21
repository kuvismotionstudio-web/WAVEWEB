// ===== WAVEWEB — which album a song is on =====
// Asks MusicBrainz (musicbrainz.org), an open music database that records for
// every release whether it is an album, an EP or a single, and when it came out.
// The lyrics themselves come from LRCLIB (src/lyrics.js); this file only answers
// "album or single?" for the lyrics panel. Sent: the song's title and its artist,
// and only when the panel has found the song.
'use strict';

const { net } = require('electron');
const userAgent = require('./ua');

// WW_MB_API points the lookups somewhere else (tests use a local stand-in).
const BASE = (process.env.WW_MB_API || 'https://musicbrainz.org').replace(/\/+$/, '');
const TIMEOUT = 12000;
const GAP = 1100;            // MusicBrainz asks for no more than one request a second
const LIMIT = 100;           // recordings per answer
const cache = new Map();     // key -> result, newest last
const CACHE_MAX = 80;
let last = 0;                // when the last request went out
let queue = Promise.resolve();

const half = new Map();      // key -> releases from the first question, kept while the second is retried

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const norm = s => clean(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const quote = s => '"' + clean(s, 160).replace(/[\\"]/g, ' ') + '"';

// A title without what follows it in brackets or after a dash, and that tail.
// "Song (Remastered 2011)" and "Song (feat. X)" are the song itself; "Song (remix)",
// "Song (live)" and "Song (Somebody's edit)" are other recordings, with releases
// of their own, and must not lend the song their album.
const SAME = /\b(?:radio edit|album version|single version|original (?:version|mix)|explicit version|clean version)\b/g;
const OTHER = /\b(?:remix(?:ed)?|rmx|mix|edit|live|acoustic|demo|instrumental|karaoke|cover|mashup|bootleg|session|unplugged|version|reprise|a ?cappella|sped|slowed|nightcore|dub)\b/;
function split(title) {
  const full = clean(title);
  const head = clean(full.replace(/\s*[\(\[].*$/, '').replace(/\s+[-–—]\s+.*$/, '')) || full;
  // what follows, piece by piece, without the guests ("feat. X") and harmless marks
  const variant = (full.slice(head.length).match(/[\(\[][^\)\]]*[\)\]]?|[-–—][^\(\[]*/g) || [])
    .map(norm).filter(part => part && !/^(?:feat|ft|featuring|with|prod)\b/.test(part))
    .join(' ').replace(SAME, ' ').replace(/\s+/g, ' ').trim();
  return { full: norm(full), head, bare: norm(head), variant, other: OTHER.test(variant) };
}
// the same song, or the same remix of it
function sameSong(recTitle, want) {
  const rec = split(recTitle);
  if (rec.bare !== want.bare) return false;
  return rec.other || want.other ? rec.variant === want.variant : true;
}

// One request at a time, a second apart. MusicBrainz often answers 503 ("busy, try
// again later") when it sheds load: that gets two more tries, 3 and 6 seconds
// later, and then the lookup gives up without an album.
function ask(query) {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const wait = last + GAP + attempt * 3000 - Date.now();
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      last = Date.now();
      const res = await net.fetch(`${BASE}/ws/2/recording?fmt=json&limit=${LIMIT}&query=${encodeURIComponent(query)}`, {
        headers: { 'User-Agent': userAgent(), Accept: 'application/json' },
        credentials: 'omit',
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if ((res.status === 503 || res.status === 429) && attempt < 2) continue;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      return Array.isArray(data && data.recordings) ? data.recordings : [];
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

// Every official release the song is on, from the recordings that are this song
// by this artist. `near`: the recording is as long as what is playing. `own`: the
// release is the artist's, not a various-artists collection or somebody's mix pack.
function releasesOf(recordings, want) {
  const out = [];
  out.artistIds = [];
  const isArtist = a => a && (a === want.artist || a.includes(want.artist) || (a.length > 2 && want.artist.includes(a)));
  for (const rec of recordings) {
    if (!rec || !sameSong(rec.title, want)) continue;
    const credit = (rec['artist-credit'] || []).find(a => isArtist(norm(a && (a.name || (a.artist && a.artist.name)))));
    if (!credit) continue;
    // MusicBrainz's own id of the artist: "About the artist" uses it to name the right person
    if (credit.artist && credit.artist.id) out.artistIds.push(credit.artist.id);
    const length = Number(rec.length) / 1000 || 0;
    const near = !!(want.duration && length && Math.abs(length - want.duration) <= 7);
    for (const rel of rec.releases || []) {
      const group = rel && rel['release-group'];
      if (!group || !group.title || rel.status !== 'Official') continue;
      out.push({
        name: clean(group.title, 120),
        type: group['primary-type'] || '',
        extra: (group['secondary-types'] || []).map(String),
        own: (rel['artist-credit'] || []).some(a => isArtist(norm(a && a.name))),
        date: /^\d{4}/.test(rel.date || '') ? rel.date : '',
        near,
      });
    }
  }
  return out;
}

const earliest = list => list.slice().sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))[0];
const answer = (kind, rel) => ({ kind, name: kind === 'single' ? '' : rel.name, year: rel.date ? rel.date.slice(0, 4) : '' });

// A studio album of the artist's own: no "Compilation", "Live", "Soundtrack"… beside
// its type. The recording that is as long as what is playing counts first, then
// any (a single edit is the same song as the album version).
function studioAlbum(list) {
  const studio = list.filter(r => r.type === 'Album' && !r.extra.length && r.own);
  const pick = earliest(studio.filter(r => r.near)) || earliest(studio);
  return pick ? answer('album', pick) : null;
}
// No studio album: an EP; else a single or the artist's own collection, whichever
// came out first; else the artist's live album and the like, or a film soundtrack.
// A various-artists hit collection is never the answer.
function otherRelease(list) {
  const plain = list.filter(r => !r.extra.length && r.own);
  const ep = earliest(plain.filter(r => r.type === 'EP'));
  if (ep) return answer('ep', ep);
  const single = earliest(plain.filter(r => r.type === 'Single'));
  const collection = earliest(list.filter(r => r.type === 'Album' && r.own && r.extra.length === 1 && r.extra[0] === 'Compilation'));
  if (single && collection) return (collection.date || '9999') < (single.date || '9999') ? answer('album', collection) : answer('single', single);
  if (single) return answer('single', single);
  if (collection) return answer('album', collection);
  const rest = earliest(list.filter(r => r.type === 'Album' && r.own)) || earliest(list.filter(r => r.type === 'Album' && r.extra.includes('Soundtrack')));
  return rest ? answer('album', rest) : null;
}

// { kind: 'album' | 'ep', name, year } | { kind: 'single', year } | { kind: '' },
// with failed: true when MusicBrainz could not be asked
async function release(query) {
  const title = clean(query && query.title);
  // of several credited artists the first is the one releases are filed under
  const artist = clean(String(query && query.artist || '').split(/\s*,\s*|\s+&\s+|\s+x\s+|\s+(?:feat|ft)\.?\s+/i)[0]);
  let duration = Math.round(Number(query && query.duration) || 0);
  if (duration < 20 || duration > 3600) duration = 0;
  const none = { kind: '', name: '', year: '' };
  if (!title || !artist) return none;
  const want = { ...split(title), artist: norm(artist), duration };
  if (!want.bare || !want.artist) return none;
  const key = want.artist + '|' + want.full + '|' + duration;
  if (cache.has(key)) return cache.get(key);

  let result = none;
  try {
    const base = `recording:${quote(want.head)} AND artist:${quote(artist)} AND status:official`;
    // 1. recordings that are on an album: most songs are settled here
    let list = half.get(key);
    if (!list) list = releasesOf(await ask(base + ' AND primarytype:album'), want);
    result = studioAlbum(list);
    // 2. no studio album: singles and EPs too
    if (!result) {
      half.set(key, list);
      if (half.size > 20) half.delete(half.keys().next().value);
      const more = releasesOf(await ask(base), want);
      const ids = list.artistIds.concat(more.artistIds);
      list = list.concat(more);
      list.artistIds = ids;
      result = otherRelease(list) || none;
    }
    // the id most of the song's recordings are credited to
    const count = new Map();
    for (const id of list.artistIds || []) count.set(id, (count.get(id) || 0) + 1);
    const artistId = [...count].sort((a, b) => b[1] - a[1]).map(e => e[0])[0] || '';
    result = { ...result, artistId };
  } catch (_) {
    return { ...none, failed: true };   // not remembered: the next try may get through
  }
  half.delete(key);
  cache.set(key, result);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return result;
}

module.exports = { release };
