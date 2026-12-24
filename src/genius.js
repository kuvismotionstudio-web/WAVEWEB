// ===== WAVEWEB — Genius, with the user's own key =====
// The lyrics panel's "About the song" card can add what Genius knows about the
// song: its description, who wrote and produced it, what it samples. Genius
// gives that only to registered API clients, so nothing here works until the
// user pastes their own "Client Access Token" in the settings. The token is
// encrypted with the operating system's keychain (safeStorage), never reaches
// the renderer and is sent to Genius alone.
//
// Sent, and only when the card is opened: the song's title and its artist, as a
// search, and then Genius's own number of the song that matched. The words of
// songs are not part of Genius's API and are not taken from it.
'use strict';

const { net, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const userAgent = require('./ua');

// WW_GENIUS_API points the lookups somewhere else (tests use a local stand-in).
const BASE = (process.env.WW_GENIUS_API || 'https://api.genius.com').replace(/\/+$/, '');
const TIMEOUT = 12000;
const CACHE_MAX = 100;
const TEXT_MAX = 450;
const PEOPLE_MAX = 12;
const EXTRA_MAX = 14;
const TIES_EACH = 5;
const FAIL_HOLD = 3000;
const KEY = /^[\w-]{30,128}$/;

// how Genius names the ties between songs; anything else is left out
const TIES = ['samples', 'interpolates', 'cover_of', 'remix_of', 'live_version_of', 'sampled_in', 'interpolated_by', 'covered_by', 'remixed_by', 'performed_live_as'];
// in a title's brackets these mean another recording, with credits of its own
const VARIANT = /\b(remix|mix|live|acoustic|akustycz\w*|instrumental|demo|edit|version|wersja|karaoke|a\s?cappella|sped\s?up|slowed|reprise|skit)\b/i;

const plain = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const brackets = s => (String(s || '').match(/[\(\[][^\)\]]*[\)\]]/g) || []).join(' ');
const bare = s => plain(String(s || '').replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ' ').replace(/\s+(feat\.?|ft\.?|featuring)\s.+$/i, ''));
const within = (whole, part) => part.length > 1 && ` ${whole} `.includes(` ${part} `);

class Refused extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

module.exports = function initGenius({ userDataPath }) {
  const keyFile = path.join(userDataPath, 'genius-key.bin');
  const cache = new Map();   // "artist|title" -> answer
  const asking = new Map();  // "artist|title" -> the lookup under way, shared by those who ask meanwhile
  let key = null;            // read once; '' = none
  let failed = null;         // the last lookup Genius did not answer: { id, at, answer }

  const canStore = () => { try { return safeStorage.isEncryptionAvailable(); } catch (_) { return false; } };
  function readKey() {
    if (key !== null) return key;
    key = '';
    try {
      if (canStore() && fs.existsSync(keyFile)) {
        const text = safeStorage.decryptString(fs.readFileSync(keyFile)).trim();
        if (KEY.test(text)) key = text;
      }
    } catch (_) { key = ''; }
    return key;
  }

  async function get(address, token = readKey()) {
    let res;
    try {
      res = await net.fetch(BASE + address, {
        headers: { Authorization: 'Bearer ' + token, 'User-Agent': userAgent(), Accept: 'application/json' },
        credentials: 'omit',
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch (_) { throw new Refused('network'); }
    if (res.status === 401 || res.status === 403) throw new Refused('auth');
    if (res.status === 429) throw new Refused('limit');
    if (res.status === 404) throw new Refused('missing');
    if (!res.ok) throw new Refused('network');
    let data = null;
    try { data = await res.json(); } catch (_) { throw new Refused('network'); }
    return data && data.response || {};
  }

  // Is this hit the song that is playing? The artist has to be the same, and the
  // title the same word for word, or the same once both lose their brackets, as
  // long as neither bracket names another version.
  function pick(hits, title, artist) {
    const wantArtist = plain(artist), wantTitle = plain(title), wantBare = bare(title);
    if (!wantArtist || !wantBare) return null;
    let loose = null;
    for (const hit of hits) {
      const song = hit && hit.type === 'song' && hit.result;
      if (!song || !song.id || !song.title) continue;
      const by = plain(song.primary_artist && song.primary_artist.name);
      if (!by || !(by === wantArtist || within(wantArtist, by) || within(by, wantArtist))) continue;
      if (plain(song.title) === wantTitle) return song;
      if (!loose && bare(song.title) === wantBare && !VARIANT.test(brackets(song.title)) && !VARIANT.test(brackets(title))) loose = song;
    }
    return loose;
  }

  const names = (list, max = PEOPLE_MAX) => {
    const out = [];
    for (const a of Array.isArray(list) ? list : []) {
      const name = a && typeof a.name === 'string' ? a.name.trim().slice(0, 120) : '';
      if (name && !out.includes(name)) out.push(name);
      if (out.length >= max) break;
    }
    return out;
  };
  // the opening of the description, cut at the end of a sentence
  function clip(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t || t === '?') return '';
    if (t.length <= TEXT_MAX) return t;
    const cut = t.slice(0, TEXT_MAX);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    return end > TEXT_MAX / 2 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…';
  }
  const page = url => (typeof url === 'string' && /^https:\/\/genius\.com\/[^\s]+$/.test(url) ? url : '');

  function details(song) {
    const out = {
      found: true,
      url: page(song.url),
      text: clip(song.description && song.description.plain),
      writers: names(song.writer_artists),
      producers: names(song.producer_artists),
      featured: names(song.featured_artists),
      extra: [],
      extraMore: 0,
      ties: [],
      released: /^\d{4}-\d{2}-\d{2}$/.test(song.release_date || '') ? song.release_date : '',
      place: typeof song.recording_location === 'string' ? song.recording_location.trim().slice(0, 120) : '',
      views: song.stats && Number.isFinite(song.stats.pageviews) && song.stats.pageviews > 0 ? Math.floor(song.stats.pageviews) : 0,
    };
    for (const item of Array.isArray(song.custom_performances) ? song.custom_performances : []) {
      const label = item && typeof item.label === 'string' ? item.label.trim().slice(0, 60) : '';
      const who = names(item && item.artists, 6);
      if (!label || !who.length) continue;
      if (out.extra.length < EXTRA_MAX) out.extra.push({ label, names: who });
      else out.extraMore++;
    }
    for (const rel of Array.isArray(song.song_relationships) ? song.song_relationships : []) {
      const kind = rel && (rel.relationship_type || rel.type);
      if (!TIES.includes(kind)) continue;
      const songs = [];
      for (const other of Array.isArray(rel.songs) ? rel.songs : []) {
        const title = other && typeof other.title === 'string' ? other.title.trim().slice(0, 160) : '';
        if (!title) continue;
        const artist = other.primary_artist && typeof other.primary_artist.name === 'string' ? other.primary_artist.name.trim().slice(0, 120) : '';
        songs.push({ title, artist });
      }
      if (songs.length) out.ties.push({ kind, songs: songs.slice(0, TIES_EACH), more: Math.max(0, songs.length - TIES_EACH) });
    }
    out.ties.sort((a, b) => TIES.indexOf(a.kind) - TIES.indexOf(b.kind));
    out.some = !!(out.text || out.writers.length || out.producers.length || out.extra.length || out.ties.length);
    return out;
  }

  async function song(query) {
    const title = String(query && query.title || '').trim().slice(0, 200);
    const artist = String(query && query.artist || '').trim().slice(0, 200);
    if (!title || !artist) return { found: false, reason: 'missing' };
    if (!readKey()) return { found: false, reason: 'nokey' };
    const id = plain(artist) + '|' + plain(title);
    if (cache.has(id)) return cache.get(id);
    if (asking.has(id)) return asking.get(id);
    // refused a moment ago (the card asks ahead, then again when it is drawn): not asked twice in a row
    if (failed && failed.id === id && Date.now() - failed.at < FAIL_HOLD) return failed.answer;
    const lookup = find(id, title, artist).finally(() => asking.delete(id));
    asking.set(id, lookup);
    return lookup;
  }
  async function find(id, title, artist) {
    let answer;
    try {
      const found = await get('/search?q=' + encodeURIComponent(`${title} ${artist}`));
      const hit = pick(Array.isArray(found.hits) ? found.hits : [], title, artist);
      if (!hit) answer = { found: false, reason: 'missing' };
      else {
        const data = await get(`/songs/${encodeURIComponent(hit.id)}?text_format=plain`);
        answer = data.song ? details(data.song) : { found: false, reason: 'missing' };
        if (answer.found && !answer.url) answer.url = page(hit.url);
      }
    } catch (e) {
      const reason = e instanceof Refused ? e.reason : 'network';
      if (reason !== 'missing') {   // not kept for long: the next try may go through
        failed = { id, at: Date.now(), answer: { found: false, reason } };
        return failed.answer;
      }
      answer = { found: false, reason: 'missing' };
    }
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(id, answer);
    return answer;
  }

  const status = () => {
    const k = readKey();
    return { canStore: canStore(), set: !!k, hint: k ? '…' + k.slice(-4) : '' };
  };

  // The key is tried on Genius before it is kept: one refused there is not saved.
  // With no connection it is kept unchecked, and the card says so if it fails.
  async function setKey(value) {
    const text = String(value || '').trim();
    if (!KEY.test(text)) return { ok: false, reason: 'format' };
    // Without OS encryption the key would sit on disk in plain text
    if (!canStore()) return { ok: false, reason: 'nocrypt' };
    let checked = true;
    try { await get('/search?q=test', text); }
    catch (e) {
      if (e instanceof Refused && e.reason === 'auth') return { ok: false, reason: 'auth' };
      checked = false;
    }
    try { fs.writeFileSync(keyFile, safeStorage.encryptString(text)); }
    catch (_) { return { ok: false, reason: 'write' }; }
    key = text;
    cache.clear();
    failed = null;
    return { ok: true, checked };
  }
  function clearKey() {
    try { fs.rmSync(keyFile, { force: true }); } catch (_) {}
    key = '';
    cache.clear();
    return true;
  }

  return { song, status, setKey, clearKey };
};
