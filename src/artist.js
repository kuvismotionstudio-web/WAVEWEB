// ===== WAVEWEB — "About the artist" for the lyrics panel =====
// A short description, a picture and a few facts about the artist of the song
// that is playing, from Wikidata (who it is, dates, genres) and Wikipedia (the
// text and the picture). Asked only when the user opens the card.
//
// Who is who: an artist's name alone is often shared by several people. When
// MusicBrainz has already named the artist of the song (src/musicbrainz.js gives
// its id), Wikidata is asked for exactly that artist. Otherwise the name must
// belong to one musician only among those Wikidata lists; if several carry it,
// nothing is shown rather than the wrong person.
'use strict';

const { net } = require('electron');
const userAgent = require('./ua');

// WW_WIKIDATA_API / WW_WIKIPEDIA_API point the lookups somewhere else (tests use a
// local stand-in; the Wikipedia one gets "/<language>" added).
const WD = (process.env.WW_WIKIDATA_API || 'https://www.wikidata.org').replace(/\/+$/, '');
const WP = lang => process.env.WW_WIKIPEDIA_API ? process.env.WW_WIKIPEDIA_API.replace(/\/+$/, '') + '/' + lang : `https://${lang}.wikipedia.org`;
const TIMEOUT = 10000;
const cache = new Map();
const CACHE_MAX = 40;

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const norm = s => clean(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function getJSON(url) {
  const res = await net.fetch(url, {
    headers: { 'User-Agent': userAgent(), Accept: 'application/json' },
    credentials: 'omit',
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (res.status === 404) return null;
  if (res.status === 429) throw Object.assign(new Error('busy'), { busy: true });   // too many requests for now
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
const wikidata = params => getJSON(`${WD}/w/api.php?format=json&${new URLSearchParams(params)}`);

async function search(query, limit) {
  const data = await wikidata({ action: 'query', list: 'search', srlimit: String(limit), srsearch: query });
  return ((data && data.query && data.query.search) || []).map(hit => hit.title).filter(id => /^Q\d+$/.test(id));
}
async function entities(ids, props, langs) {
  if (!ids.length) return {};
  const data = await wikidata({ action: 'wbgetentities', ids: ids.join('|'), props, languages: langs.join('|'), sitefilter: langs.map(l => l + 'wiki').join('|') });
  return (data && data.entities) || {};
}

// the values of one property, best-ranked first, deprecated ones left out
function values(entity, prop) {
  return ((entity.claims && entity.claims[prop]) || [])
    .filter(c => c && c.rank !== 'deprecated' && c.mainsnak && c.mainsnak.datavalue)
    .sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred'))
    .map(c => c.mainsnak.datavalue.value);
}
const year = v => { const m = /^([+-])(\d{4,})-/.exec(v && v.time || ''); return m && m[1] === '+' ? String(Number(m[2])) : ''; };
const itemId = v => v && v.id && /^Q\d+$/.test(v.id) ? v.id : '';
const named = (entity, langs) => { for (const l of langs) { const v = entity && entity.labels && entity.labels[l]; if (v && v.value) return v.value; } return ''; };

// The opening of the entry's Wikipedia article, in the first of the languages that has one.
async function summary(entity, langs, max) {
  for (const l of langs) {
    const link = entity && entity.sitelinks && entity.sitelinks[l + 'wiki'];
    if (!link || !link.title) continue;
    const page = await getJSON(`${WP(l)}/api/rest_v1/page/summary/${encodeURIComponent(link.title.replace(/ /g, '_'))}`);
    if (!page || page.type === 'disambiguation' || !page.extract) continue;
    return {
      text: clean(page.extract, max),
      image: page.thumbnail && /^https:\/\//.test(page.thumbnail.source || '') ? page.thumbnail.source : '',
      url: page.content_urls && page.content_urls.desktop && /^https:\/\//.test(page.content_urls.desktop.page || '') ? page.content_urls.desktop.page : '',
      wiki: l,
    };
  }
  return { text: '', image: '', url: '', wiki: '' };
}

// { found: true, name, description, text, image, url, facts } or { found: false, reason }
// reason: 'missing' (nobody by that name), 'ambiguous' (several), 'busy' (asked too
// often, try in a moment), 'network'
async function about(query) {
  const name = clean(query && query.name, 120);
  const mbid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(query && query.mbid || '')) ? query.mbid : '';
  const lang = query && query.lang === 'pl' ? 'pl' : 'en';
  const langs = lang === 'en' ? ['en', 'pl'] : [lang, 'en'];
  if (!name) return { found: false, reason: 'missing' };
  const key = lang + '|' + (mbid || norm(name));
  if (cache.has(key)) return cache.get(key);

  let result;
  try {
    // 1. who it is
    let id = '';
    if (mbid) id = (await search('haswbstatement:P434=' + mbid, 2))[0] || '';
    if (!id) {
      // musicians and bands are the entries that carry a MusicBrainz artist id (P434)
      const ids = await search(`${name.replace(/[":]/g, ' ')} haswbstatement:P434`, 12);
      const found = await entities(ids, 'labels|aliases', langs);
      const want = norm(name);
      const carries = (q, field) => !!found[q] && Object.values(found[q][field] || {}).flat().some(n => norm(n.value) === want);
      // the name an entry goes by counts before its "also known as" names, which
      // are looser (and sometimes simply wrong)
      let same = ids.filter(q => carries(q, 'labels'));
      if (!same.length) same = ids.filter(q => carries(q, 'aliases'));
      if (same.length !== 1) {
        result = { found: false, reason: same.length ? 'ambiguous' : 'missing' };
        cache.set(key, result);
        return result;
      }
      id = same[0];
    }

    // 2. the entry itself: names, dates, genres, the Wikipedia page
    const entity = (await entities([id], 'labels|descriptions|claims|sitelinks', langs))[id];
    if (!entity) throw new Error('no entity');
    const isGroup = !values(entity, 'P31').some(v => itemId(v) === 'Q5');
    const genreIds = values(entity, 'P136').map(itemId).filter(Boolean).slice(0, 3);
    const placeId = itemId(values(entity, isGroup ? 'P740' : 'P19')[0]) || itemId(values(entity, isGroup ? 'P495' : 'P27')[0]);
    const labels = await entities([...genreIds, placeId].filter(Boolean), 'labels', langs);
    const facts = {
      group: isGroup,
      from: year(values(entity, isGroup ? 'P571' : 'P569')[0]),
      to: year(values(entity, isGroup ? 'P576' : 'P570')[0]),
      place: clean(named(labels[placeId], langs), 80),
      genres: genreIds.map(g => clean(named(labels[g], langs), 40)).filter(Boolean),
    };

    // 3. the text and the picture, from the Wikipedia in the user's language when there is one
    const { text, image, url, wiki } = await summary(entity, langs, 900);
    const description = clean((entity.descriptions && (entity.descriptions[lang] || entity.descriptions.en) || {}).value, 160);
    result = { found: true, name: clean(named(entity, langs), 120) || name, description, text, image, url, wiki, facts };
  } catch (err) {
    return { found: false, reason: err && err.busy ? 'busy' : 'network' };   // not remembered: the next try may get through
  }
  cache.set(key, result);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return result;
}

// The song's own Wikipedia article, for "About the song". Which entry it is comes
// from MusicBrainz (the composition's link to Wikidata), so nothing is searched
// for by name and nothing is guessed.
// { found: true, text, url, wiki } or { found: false, reason: 'missing' | 'busy' | 'network' }
async function song(query) {
  const id = /^Q\d{1,12}$/.test(String(query && query.qid || '')) ? query.qid : '';
  const lang = query && query.lang === 'pl' ? 'pl' : 'en';
  const langs = lang === 'en' ? ['en', 'pl'] : [lang, 'en'];
  if (!id) return { found: false, reason: 'missing' };
  const key = 'song|' + lang + '|' + id;
  if (cache.has(key)) return cache.get(key);
  let result;
  try {
    const entity = (await entities([id], 'sitelinks', langs))[id];
    const { text, url, wiki } = await summary(entity, langs, 700);
    result = text ? { found: true, text, url, wiki } : { found: false, reason: 'missing' };
  } catch (err) {
    return { found: false, reason: err && err.busy ? 'busy' : 'network' };
  }
  cache.set(key, result);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return result;
}

module.exports = { about, song };
