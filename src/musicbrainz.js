// ===== WAVEWEB — which album a song is on, and who made it =====
// Asks MusicBrainz (musicbrainz.org), an open music database that records for
// every release whether it is an album, an EP or a single, and when it came out,
// and for many recordings who wrote, produced, played and mixed them.
// The lyrics themselves come from LRCLIB (src/lyrics.js); this file answers
// "album or single?" for the lyrics panel, and for its "About the song" card who
// made the song, its genres, studio, samples and other versions, and the album's
// label and track list. Sent: the song's title and its artist, and MusicBrainz's
// own ids of the recording, the release and the composition — for the album when
// the panel has found the song, for the rest when the card is opened.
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
const recsOf = new Map();    // key -> the song's recordings in MusicBrainz, for the credits
const creditCache = new Map();
const albumCache = new Map();   // release id -> its label and track list
const versionCache = new Map(); // work id -> the other recordings of the song
const asking = new Map();    // key -> the album lookup under way: the credits wait for its recordings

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
function get(address) {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const wait = last + GAP + attempt * 3000 - Date.now();
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      last = Date.now();
      const res = await net.fetch(BASE + address, {
        headers: { 'User-Agent': userAgent(), Accept: 'application/json' },
        credentials: 'omit',
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if ((res.status === 503 || res.status === 429 || res.status === 500) && attempt < 2) continue;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}
async function ask(query) {
  const data = await get(`/ws/2/recording?fmt=json&limit=${LIMIT}&query=${encodeURIComponent(query)}`);
  return Array.isArray(data && data.recordings) ? data.recordings : [];
}

// Every official release the song is on, from the recordings that are this song
// by this artist. `near`: the recording is as long as what is playing. `own`: the
// release is the artist's, not a various-artists collection or somebody's mix pack.
function releasesOf(recordings, want) {
  const out = [];
  out.artistIds = [];
  out.recs = [];   // the recordings themselves: the credits are read from one of them
  const isArtist = a => a && (a === want.artist || a.includes(want.artist) || (a.length > 2 && want.artist.includes(a)));
  for (const rec of recordings) {
    if (!rec || !sameSong(rec.title, want)) continue;
    const credit = (rec['artist-credit'] || []).find(a => isArtist(norm(a && (a.name || (a.artist && a.artist.name)))));
    if (!credit) continue;
    // MusicBrainz's own id of the artist: "About the artist" uses it to name the right person
    if (credit.artist && credit.artist.id) out.artistIds.push(credit.artist.id);
    const length = Number(rec.length) / 1000 || 0;
    const near = !!(want.duration && length && Math.abs(length - want.duration) <= 7);
    if (MBID.test(rec.id || '')) out.recs.push({ id: rec.id, near, releases: (rec.releases || []).length, date: day(rec['first-release-date']) });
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
        id: MBID.test(rel.id || '') ? rel.id : '',
        track: trackOf(rel),
      });
    }
  }
  return out;
}

// Where the song stands on a release: { n, of } ("9 of 14"), with { disc, discs }
// when the release has several. The search answer names the one disc the song is on.
function trackOf(rel) {
  const medium = rel && Array.isArray(rel.media) ? rel.media[0] : null;
  const of = Number(medium && medium['track-count']) || 0;
  const n = medium && Number.isInteger(medium['track-offset']) ? medium['track-offset'] + 1 : 0;
  if (!of || !n || n > of) return null;
  const discs = Number(rel.count) || 1;
  return { n, of, disc: Number(medium.position) || 1, discs };
}

const earliest = list => list.slice().sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))[0];
const answer = (kind, rel) => ({ kind, name: kind === 'single' ? '' : rel.name, year: rel.date ? rel.date.slice(0, 4) : '', releaseId: rel.id || '', track: rel.track || null });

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

// What is asked about, from what the panel sends: null when it names no song.
function parse(query) {
  const title = clean(query && query.title);
  // of several credited artists the first is the one releases are filed under
  const artist = clean(String(query && query.artist || '').split(/\s*,\s*|\s+&\s+|\s+x\s+|\s+(?:feat|ft)\.?\s+/i)[0]);
  let duration = Math.round(Number(query && query.duration) || 0);
  if (duration < 20 || duration > 3600) duration = 0;
  if (!title || !artist) return null;
  const want = { ...split(title), artist: norm(artist), duration };
  if (!want.bare || !want.artist) return null;
  return {
    want,
    key: want.artist + '|' + want.full + '|' + duration,
    base: `recording:${quote(want.head)} AND artist:${quote(artist)} AND status:official`,
  };
}
function keep(map, key, value, max) {
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value);
}
// the song's recordings found so far, each once
function remember(key, recs) {
  const seen = new Map((recsOf.get(key) || []).map(r => [r.id, r]));
  for (const r of recs) if (!seen.has(r.id)) seen.set(r.id, r);
  keep(recsOf, key, [...seen.values()], CACHE_MAX);
}

// { kind: 'album' | 'ep', name, year } | { kind: 'single', year } | { kind: '' },
// with failed: true when MusicBrainz could not be asked
function release(query) {
  const asked = parse(query);
  if (!asked) return Promise.resolve({ kind: '', name: '', year: '' });
  if (cache.has(asked.key)) return Promise.resolve(cache.get(asked.key));
  if (asking.has(asked.key)) return asking.get(asked.key);
  const p = findRelease(asked).finally(() => asking.delete(asked.key));
  asking.set(asked.key, p);
  return p;
}
async function findRelease({ want, key, base }) {
  const none = { kind: '', name: '', year: '' };
  let result = none;
  try {
    // 1. recordings that are on an album: most songs are settled here
    let list = half.get(key);
    if (!list) list = releasesOf(await ask(base + ' AND primarytype:album'), want);
    remember(key, list.recs);
    result = studioAlbum(list);
    // 2. no studio album: singles and EPs too
    if (!result) {
      half.set(key, list);
      if (half.size > 20) half.delete(half.keys().next().value);
      const more = releasesOf(await ask(base), want);
      remember(key, more.recs);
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

/* ---------- Who made the song ---------- */
// "1975-11-21", "1975-11" or "1975"; anything else is no date
function day(text) { return /^\d{4}(-\d{2}(-\d{2})?)?$/.test(text || '') ? text : ''; }
// the earlier of two such dates; of "1975" and "1975-11-21" the one that says more
function earlier(a, b) {
  if (!a || !b) return a || b;
  if (a.startsWith(b)) return a;
  if (b.startsWith(a)) return b;
  return a < b ? a : b;
}

// MusicBrainz keeps the people behind a recording as "relationships": on the
// recording itself the producers, players, singers and engineers; on the work it
// is a performance of (the composition) the composers and lyricists. Volunteers
// enter them, so a song may have all of them, some, or none.

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const GROUP_MAX = 30;        // people shown in one group (an orchestra can list a hundred)

// relationship type -> [group, role]; the order inside a group is the order people are listed in
const WORK_ROLES = { composer: 'composer', lyricist: 'lyricist', writer: 'writer', librettist: 'lyricist', translator: 'translator' };
const REC_ROLES = {
  producer: ['production', 'producer'],
  arranger: ['production', 'arranger'], 'instrument arranger': ['production', 'arranger'], 'vocal arranger': ['production', 'arranger'], orchestrator: ['production', 'arranger'],
  remixer: ['production', 'remixer'],
  vocal: ['performers', 'vocal'], instrument: ['performers', 'instrument'], performer: ['performers', 'performer'],
  programming: ['performers', 'programming'],
  'performing orchestra': ['performers', 'orchestra'], conductor: ['performers', 'conductor'],
  mix: ['studio', 'mix'], engineer: ['studio', 'engineer'], sound: ['studio', 'engineer'], balance: ['studio', 'engineer'],
  recording: ['studio', 'recording'], mastering: ['studio', 'mastering'], editor: ['studio', 'editor'],
};
const RANK = ['writer', 'composer', 'lyricist', 'translator', 'producer', 'arranger', 'remixer', 'vocal', 'instrument', 'performer', 'programming', 'orchestra', 'conductor', 'mix', 'recording', 'engineer', 'mastering', 'editor'];
// words MusicBrainz attaches to a credit that say how, not what was played
const HOW = new Set(['guest', 'additional', 'solo', 'assistant', 'associate', 'co', 'executive', 'minor', 'cover', 'live', 'partial', 'medley', 'instrumental']);

// The people in one recording's answer, in four groups. A role is written
// "producer", "producer/executive", "instrument:guitar", "mix/assistant".
function people(data) {
  const groups = { writers: new Map(), production: new Map(), performers: new Map(), studio: new Map() };
  const add = (group, rel, role) => {
    const artist = rel && rel.artist;
    // the name people know them by; the name as printed on the release only when that is all there is
    const name = clean(artist && artist.name || rel && rel['target-credit'], 80);
    if (!name) return;
    const who = artist && artist.id || norm(name);
    let person = groups[group].get(who);
    if (!person) groups[group].set(who, person = { name, id: artist && MBID.test(artist.id || '') ? artist.id : '', roles: [] });
    if (!person.roles.includes(role) && person.roles.length < 12) person.roles.push(role);
  };
  for (const rel of (data && data.relations) || []) {
    if (!rel) continue;
    if (rel['target-type'] === 'work' && rel.type === 'performance' && rel.work) {
      for (const w of rel.work.relations || []) {
        if (w && w['target-type'] === 'artist' && WORK_ROLES[w.type]) add('writers', w, WORK_ROLES[w.type]);
      }
      continue;
    }
    if (rel['target-type'] !== 'artist' || !REC_ROLES[rel.type]) continue;
    const [group, role] = REC_ROLES[rel.type];
    const attrs = (rel.attributes || []).map(a => clean(a, 40).toLowerCase()).filter(Boolean);
    const how = ['executive', 'co', 'additional', 'assistant'].find(h => attrs.includes(h));
    const what = attrs.filter(a => !HOW.has(a));
    if ((role === 'instrument' || role === 'vocal') && what.length) {
      for (const one of what.slice(0, 8)) add(group, rel, role + ':' + one);
    } else {
      add(group, rel, role + (how ? '/' + how : ''));
    }
  }
  // the place of a role in its group: by kind, the lead singer before the other voices,
  // the producer before the executive one, an assistant after whoever they assisted
  const LATER = { co: 0.2, executive: 0.3, additional: 0.4, assistant: 0.5 };
  const rank = role => {
    const i = RANK.indexOf(role.split(/[:/]/)[0]);
    return (i < 0 ? RANK.length : i) + (role === 'vocal:lead vocals' ? -0.5 : 0) + (LATER[role.split('/')[1]] || 0);
  };
  const out = {};
  let count = 0;
  for (const [name, map] of Object.entries(groups)) {
    const list = [...map.values()].map((p, i) => ({ ...p, at: i, rank: Math.min(...p.roles.map(rank)) }))
      .sort((a, b) => (a.rank - b.rank) || (a.at - b.at))
      .map(p => ({ name: p.name, id: p.id, roles: p.roles.slice().sort((a, b) => rank(a) - rank(b)) }));
    count += list.length;
    out[name] = list.slice(0, GROUP_MAX);
    if (list.length > GROUP_MAX) out[name + 'More'] = list.length - GROUP_MAX;
  }
  return { groups: out, count, writers: groups.writers.size };
}

// { found: true, id, title, date, groups: { writers, production, performers, studio } }
// | { found: false, reason: 'missing' | 'empty' | 'network' }
// 'missing': MusicBrainz does not know the song; 'empty': it does, without credits.
async function credits(query) {
  const asked = parse(query);
  if (!asked) return { found: false, reason: 'missing' };
  const { want, key, base } = asked;
  if (creditCache.has(key)) return creditCache.get(key);
  let result;
  try {
    // the recordings: usually already known from the album lookup
    if (asking.has(key)) await asking.get(key);
    // (none found by a lookup that did not get to its end is not "none")
    if (!recsOf.has(key) || (!recsOf.get(key).length && !cache.has(key))) remember(key, releasesOf(await ask(base), want).recs);
    // the one as long as what is playing first, then the one on the most releases
    // (the album version, which is the one volunteers fill in)
    const all = recsOf.get(key);
    const order = all.slice().sort((a, b) => (Number(b.near) - Number(a.near)) || (b.releases - a.releases)).slice(0, 3);
    // When the song came out: a remaster is a recording of its own with a later
    // date, so the earliest of the recordings as long as what is playing counts.
    const alike = all.some(r => r.near) ? all.filter(r => r.near) : all;
    const first = alike.reduce((date, r) => earlier(date, r.date), '');
    if (!order.length) result = { found: false, reason: 'missing' };
    let best = null;
    let tried = 0;
    for (const rec of order) {
      let data;
      try { data = await get(`/ws/2/recording/${rec.id}?fmt=json&inc=${INC}`); }
      catch (e) {
        // the first recording answered and has people: they are shown, and the
        // rest is asked about the next time the card is opened
        if (best && best.count) return { found: true, id: best.id, title: best.title, date: first, groups: best.groups, more: best.more };
        throw e;
      }
      const found = people(data);
      if (!best || found.count > best.count) {
        best = { ...found, id: rec.id, title: clean(data && data.title, 160), more: details(data) };
      }
      // writers and somebody from the studio: nothing more to look for. With only
      // some of them, one more recording is asked; with nobody, two more.
      tried++;
      if ((found.writers && found.count > found.writers) || (best.count && tried >= 2)) break;
    }
    if (best) {
      // nobody entered, but a genre, a studio or a sample is still something to show
      result = best.count || best.more.some
        ? { found: true, id: best.id, title: best.title, date: first, groups: best.groups, more: best.more }
        : { found: false, reason: 'empty', id: best.id };
    }
  } catch (_) {
    return { found: false, reason: 'network' };   // not remembered: the next try may get through
  }
  keep(creditCache, key, result, CACHE_MAX);
  return result;
}

/* ---------- What else MusicBrainz knows about the recording ---------- */
// The same answer carries the genres, where it was recorded, what it samples,
// its other versions and links to it elsewhere. All entered by volunteers.

const INC = 'artist-rels+work-rels+work-level-rels+recording-rels+place-rels+area-rels+url-rels+genres+isrcs+artist-credits';
// Links are opened in a tab when clicked: only https, only these sites.
const SITES = [
  ['genius', /(^|\.)genius\.com$/], ['youtube', /(^|\.)youtube\.com$/], ['spotify', /^open\.spotify\.com$/],
  ['apple', /^music\.apple\.com$/], ['deezer', /(^|\.)deezer\.com$/], ['tidal', /(^|\.)tidal\.com$/],
  ['bandcamp', /\.bandcamp\.com$/], ['soundcloud', /(^|\.)soundcloud\.com$/], ['secondhandsongs', /(^|\.)secondhandsongs\.com$/],
];
function site(address) {
  let url;
  try { url = new URL(String(address || '')); } catch (_) { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const hit = SITES.find(([, host]) => host.test(url.hostname));
  return hit ? { kind: hit[0], url: url.href } : null;
}
const qidOf = address => (/^https:\/\/www\.wikidata\.org\/wiki\/(Q\d{1,12})$/.exec(String(address || '')) || [])[1] || '';
// "Eminem feat. Dido" as the recording is credited
const creditName = rec => clean(((rec && rec['artist-credit']) || []).map(a => (a.name || (a.artist && a.artist.name) || '') + (a.joinphrase || '')).join(''), 120);
const PLACES = { 'recorded at': 'recorded', 'mixed at': 'mixed', 'mastered at': 'mastered' };
// relationship type -> the direction in which the other recording is the one made from this one
const DERIVED = { remix: 'backward', edit: 'backward', 'mashes up': 'backward', 'a cappella': 'forward', instrumental: 'forward', karaoke: 'forward', 'music video': 'forward' };
const KIND = { remix: 'remix', edit: 'edit', 'mashes up': 'mashup', 'a cappella': 'acappella', instrumental: 'instrumental', karaoke: 'karaoke', 'music video': 'video' };
const LIST_MAX = 8;

function details(data) {
  const out = {
    genres: [], language: '', isrcs: [], places: [], recorded: '', samples: [], sampledBy: [], sampledByMore: 0,
    versions: [], versionsMore: 0, madeFrom: [], cover: false, basedOn: [], links: [], qid: '', workId: '', some: false,
  };
  if (!data) return out;
  out.genres = (data.genres || []).filter(g => g && g.name).sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 4).map(g => clean(g.name, 30));
  out.isrcs = (data.isrcs || []).filter(c => /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(c)).slice(0, 2);
  const links = new Map();
  const places = new Map();
  const url = rel => {
    const address = rel && rel.url && rel.url.resource;
    if (!out.qid && rel.type === 'wikidata') out.qid = qidOf(address);
    const found = site(address);
    if (found && !links.has(found.kind)) links.set(found.kind, found.url);
  };
  const other = rec => ({ title: clean(rec.title, 120), artist: creditName(rec) });
  const once = (list, item) => { if (!list.some(x => x.title === item.title && x.artist === item.artist)) list.push(item); };
  const sampledBy = [], versions = [];
  for (const rel of data.relations || []) {
    if (!rel) continue;
    const type = rel['target-type'];
    if (type === 'url') url(rel);
    else if (type === 'place' && rel.place && PLACES[rel.type]) {
      const name = clean(rel.place.name, 80);
      const role = PLACES[rel.type];
      if (name && !places.has(role + name)) places.set(role + name, { role, name, city: clean(rel.place.area && rel.place.area.name, 60) });
      if (role === 'recorded') out.recorded = earlier(out.recorded, day(rel.begin));
    } else if (type === 'area' && rel.area && rel.type === 'recorded in') {
      const name = clean(rel.area.name, 60);
      if (name && !places.has('recorded' + name)) places.set('recorded' + name, { role: 'recorded', name, city: '' });
      out.recorded = earlier(out.recorded, day(rel.begin));
    } else if (type === 'recording' && rel.recording && rel.recording.title) {
      if (rel.type === 'samples material') once(rel.direction === 'forward' ? out.samples : sampledBy, other(rel.recording));
      else if (DERIVED[rel.type]) once(rel.direction === DERIVED[rel.type] ? versions : out.madeFrom, { ...other(rel.recording), kind: KIND[rel.type] });
    } else if (type === 'artist' && rel.artist && rel.type === 'samples from artist' && rel.direction === 'backward') {
      once(out.samples, { title: '', artist: clean(rel.artist.name, 80) });
    } else if (type === 'work' && rel.type === 'performance' && rel.work) {
      if (!out.workId && MBID.test(rel.work.id || '')) {
        out.workId = rel.work.id;
        out.language = /^[a-z]{3}$/.test(rel.work.language || '') ? rel.work.language : '';
      }
      if ((rel.attributes || []).includes('cover')) out.cover = true;
      for (const w of rel.work.relations || []) {
        if (!w) continue;
        if (w['target-type'] === 'url') url(w);
        else if (w['target-type'] === 'work' && w.type === 'based on' && w.direction === 'backward' && w.work && w.work.title) {
          const title = clean(w.work.title, 120);
          if (!out.basedOn.includes(title)) out.basedOn.push(title);
        }
      }
    }
  }
  // a sample is named with its artist; the work it is "based on" is the same thing said again
  const squash = s => norm(s).replace(/ /g, '');
  out.basedOn = out.basedOn.filter(title => !out.samples.some(s => squash(s.title) === squash(title))).slice(0, LIST_MAX);
  out.samples = out.samples.slice(0, LIST_MAX);
  out.madeFrom = out.madeFrom.slice(0, LIST_MAX);
  out.sampledBy = sampledBy.slice(0, LIST_MAX);
  out.sampledByMore = Math.max(0, sampledBy.length - LIST_MAX);
  out.versions = versions.slice(0, LIST_MAX);
  out.versionsMore = Math.max(0, versions.length - LIST_MAX);
  out.places = [...places.values()].slice(0, 12);
  out.links = [...links].map(([kind, address]) => ({ kind, url: address }));
  out.some = !!(out.genres.length || out.places.length || out.samples.length || out.sampledBy.length || out.versions.length
    || out.madeFrom.length || out.basedOn.length || out.links.length || out.qid || out.cover);
  return out;
}

/* ---------- The album: its label and its songs ---------- */
// One more question, about the release the album line names.
// { found: true, kind, name, labels, date, discs, total, tracks: [{ n, disc, title, length, current }] }
// | { found: false, reason: 'missing' | 'network' }
const TRACKS_MAX = 60;
async function album(query) {
  const asked = parse(query);
  if (!asked) return { found: false, reason: 'missing' };
  const rel = cache.get(asked.key) || await release(query);
  if (!rel || !MBID.test(rel.releaseId || '')) return { found: false, reason: rel && rel.failed ? 'network' : 'missing' };
  if (albumCache.has(rel.releaseId)) return albumCache.get(rel.releaseId);
  let data;
  try { data = await get(`/ws/2/release/${rel.releaseId}?fmt=json&inc=recordings+labels`); }
  catch (_) { return { found: false, reason: 'network' }; }
  const mine = new Set((recsOf.get(asked.key) || []).map(r => r.id));
  const tracks = [];
  for (const medium of (data && data.media) || []) {
    for (const t of (medium && medium.tracks) || []) {
      if (!t || !t.title) continue;
      tracks.push({
        n: Number(t.position) || tracks.length + 1, disc: Number(medium.position) || 1, title: clean(t.title, 160),
        length: Math.round(Number(t.length) / 1000) || 0, current: !!(t.recording && mine.has(t.recording.id)),
      });
    }
  }
  // the release may carry another recording of the song than the ones found: then by its name
  if (!tracks.some(t => t.current)) { const same = tracks.find(t => sameSong(t.title, asked.want)); if (same) same.current = true; }
  const labels = [...new Set(((data && data['label-info']) || []).map(l => clean(l && l.label && l.label.name, 80)).filter(Boolean))].slice(0, 2);
  const result = {
    found: tracks.length > 0 || labels.length > 0, kind: rel.kind, name: rel.name || clean(data && data.title, 120), labels,
    date: day(data && data.date), discs: ((data && data.media) || []).length || 1, total: tracks.length, tracks: tracks.slice(0, TRACKS_MAX),
  };
  if (!result.found) result.reason = 'missing';
  keep(albumCache, rel.releaseId, result, 40);
  return result;
}

/* ---------- Who else recorded the song ---------- */
// One more question: the recordings of the same composition. Other artists'
// are covers; the artist's own with another name are live takes, remixes and so on.
// { found: true, own: [title], ownMore, others: [artist], othersMore, total }
const OWN_MAX = 6;
async function versions(query) {
  const asked = parse(query);
  if (!asked) return { found: false, reason: 'missing' };
  const known = creditCache.get(asked.key);
  const workId = known && known.more && known.more.workId;
  if (!workId) return { found: false, reason: 'missing' };
  if (versionCache.has(workId)) return versionCache.get(workId);
  let data;
  try { data = await get(`/ws/2/recording?work=${workId}&inc=artist-credits&limit=${LIMIT}&fmt=json`); }
  catch (_) { return { found: false, reason: 'network' }; }
  const recordings = Array.isArray(data && data.recordings) ? data.recordings : [];
  const want = asked.want;
  const isArtist = a => a && (a === want.artist || a.includes(want.artist) || (a.length > 2 && want.artist.includes(a)));
  const own = new Map(), others = new Map();
  for (const rec of recordings) {
    if (!rec || !rec.title || rec.video) continue;
    const credit = creditName(rec);
    if ((rec['artist-credit'] || []).some(a => isArtist(norm(a && (a.name || (a.artist && a.artist.name)))))) {
      // the song itself, under whatever note ("explicit", "radio edit"), is not another
      // version, and neither is its place in somebody's DJ mix
      const note = clean(rec.disambiguation, 80);
      const said = norm(note).replace(SAME, ' ');
      if (/\b(?:dj mix|part of|medley|megamix)\b/.test(said)) continue;
      const variant = !sameSong(rec.title, want) || OTHER.test(said);
      if (!variant) continue;
      const label = clean(rec.title, 120) + (note && sameSong(rec.title, want) ? ` (${note})` : '');
      if (!own.has(norm(label))) own.set(norm(label), label);
    } else if (credit && !others.has(norm(credit))) {
      others.set(norm(credit), credit);
    }
  }
  const result = {
    found: own.size + others.size > 0,
    own: [...own.values()].slice(0, OWN_MAX), ownMore: Math.max(0, own.size - OWN_MAX),
    others: [...others.values()].slice(0, 14), othersMore: Math.max(0, others.size - 14),
    total: Number(data && data['recording-count']) || recordings.length,
  };
  if (!result.found) result.reason = 'missing';
  keep(versionCache, workId, result, 40);
  return result;
}

module.exports = { release, credits, album, versions };
