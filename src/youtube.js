// ===== WAVEWEB — YouTube helpers: sponsor segments and the dislike count =====
// Two open, community-run services, asked only for a video that is being watched:
//
//  - SponsorBlock (https://sponsor.ajay.app): where the sponsored parts of a video
//    are, marked by its viewers. Data under CC BY-NC-SA 4.0. Asked with the first
//    characters of a hash of the video's id, so the service is not told which
//    video it is: it answers with every video in that group and the right one is
//    picked here.
//  - Return YouTube Dislike (https://returnyoutubedislike.com): an estimate of the
//    dislike count YouTube no longer shows. Asked with the video's id itself.
//
// The page side (skipping, the marks on the progress bar, the number on the
// button) is renderer/youtube.js.
'use strict';

const { app, net } = require('electron');
const crypto = require('crypto');

// WW_SB_API / WW_RYD_API point the lookups somewhere else (tests use a local stand-in).
const SB = (process.env.WW_SB_API || 'https://sponsor.ajay.app').replace(/\/+$/, '');
const RYD = (process.env.WW_RYD_API || 'https://returnyoutubedislikeapi.com').replace(/\/+$/, '');
const TIMEOUT = 10000;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'];

const segmentCache = new Map();   // "id|categories" -> { at, list }
const voteCache = new Map();      // id -> { at, votes }
const SEGMENT_TTL = 20 * 60 * 1000;
const VOTE_TTL = 10 * 60 * 1000;
let votesPausedUntil = 0;         // set when the dislike service says "too many requests"

function remember(cache, key, value, max) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > max) cache.delete(cache.keys().next().value);
}

async function get(url) {
  return net.fetch(url, {
    headers: { 'User-Agent': `WAVEWEB/${app.getVersion()}`, Accept: 'application/json' },
    credentials: 'omit',
    signal: AbortSignal.timeout(TIMEOUT),
  });
}

// The parts of a video to skip: [{ id, start, end, category }], in order.
// An empty list when there are none or the service could not be asked.
async function segments(videoId, categories) {
  if (!VIDEO_ID.test(String(videoId || ''))) return [];
  const cats = CATEGORIES.filter(c => Array.isArray(categories) && categories.includes(c));
  if (!cats.length) return [];
  const key = videoId + '|' + cats.join(',');
  const hit = segmentCache.get(key);
  if (hit && Date.now() - hit.at < SEGMENT_TTL) return hit.list;

  let list = [];
  try {
    const prefix = crypto.createHash('sha256').update(videoId).digest('hex').slice(0, 5);
    const res = await get(`${SB}/api/skipSegments/${prefix}?categories=${encodeURIComponent(JSON.stringify(cats))}&actionTypes=${encodeURIComponent('["skip"]')}`);
    if (res.status !== 404) {            // 404: nothing known in this group of videos
      if (!res.ok) return [];            // not remembered: the next video page may get through
      const data = await res.json();
      const video = (Array.isArray(data) ? data : []).find(v => v && v.videoID === videoId);
      list = ((video && video.segments) || [])
        .filter(s => s && s.actionType === 'skip' && cats.includes(s.category) && Array.isArray(s.segment))
        .map(s => ({ id: String(s.UUID || ''), start: Number(s.segment[0]), end: Number(s.segment[1]), category: s.category }))
        .filter(s => s.id && Number.isFinite(s.start) && Number.isFinite(s.end) && s.start >= 0 && s.end - s.start >= 0.5)
        .sort((a, b) => a.start - b.start)
        .slice(0, 60);
    }
  } catch (_) {
    return [];
  }
  remember(segmentCache, key, { at: Date.now(), list }, 120);
  return list;
}

// { likes, dislikes } for a video, or null when unknown or the service could not be asked.
async function votes(videoId) {
  if (!VIDEO_ID.test(String(videoId || ''))) return null;
  const hit = voteCache.get(videoId);
  if (hit && Date.now() - hit.at < VOTE_TTL) return hit.votes;
  if (Date.now() < votesPausedUntil) return null;

  let result = null;
  try {
    const res = await get(`${RYD}/votes?videoId=${encodeURIComponent(videoId)}`);
    if (res.status === 429) { votesPausedUntil = Date.now() + 2 * 60 * 1000; return null; }
    if (res.status !== 404 && res.status !== 400) {
      if (!res.ok) return null;
      const data = await res.json();
      const dislikes = Number(data && data.dislikes);
      if (data && data.id === videoId && Number.isFinite(dislikes) && dislikes >= 0) {
        result = { likes: Math.max(0, Number(data.likes) || 0), dislikes: Math.round(dislikes) };
      }
    }
  } catch (_) {
    return null;
  }
  remember(voteCache, videoId, { at: Date.now(), votes: result }, 200);
  return result;
}

module.exports = { segments, votes, CATEGORIES };
