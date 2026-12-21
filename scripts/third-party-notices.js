// Writes THIRD-PARTY-NOTICES.md (summary) and assets/third-party-licenses.txt (full
// licence texts) for everything the app ships: the production packages in
// package-lock.json, Electron, and code ported into the source.
//
//   npm run notices
//
// Run it after dependencies change, before a release.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const repo = path.resolve(__dirname, '..');
const lock = JSON.parse(fs.readFileSync(path.join(repo, 'package-lock.json'), 'utf8'));
const rows = [];
for (const [p, info] of Object.entries(lock.packages)) {
  if (!p || info.dev || info.devOptional && !fs.existsSync(path.join(repo, p))) continue;
  if (info.dev) continue;
  const dir = path.join(repo, p);
  if (!fs.existsSync(dir)) continue;                       // optional package for another platform
  let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch (_) {}
  const lic = typeof pj.license === 'string' ? pj.license : pj.license && pj.license.type || (pj.licenses || []).map(l => l.type).join(' OR ') || info.license || '?';
  const file = fs.readdirSync(dir).find(f => /^(licen[sc]e|copying)/i.test(f)) || '';
  const repoUrl = typeof pj.repository === 'string' ? pj.repository : pj.repository && pj.repository.url || '';
  rows.push({ name: p.replace(/^.*node_modules\//, ''), version: pj.version || info.version, lic, file, dir: p, author: typeof pj.author === 'string' ? pj.author : pj.author && pj.author.name || '', repo: repoUrl.replace(/^git\+/, '').replace(/\.git$/, '') });
}
const electron = JSON.parse(fs.readFileSync(path.join(repo, 'node_modules/electron/package.json'), 'utf8')).version;
// one row per name@version
const seen = new Map();
for (const r of rows) { const k = r.name + '@' + r.version; if (!seen.has(k)) seen.set(k, r); }
const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const link = r => r.repo && /^[\w.-]+\/[\w.-]+$/.test(r.repo) ? 'https://github.com/' + r.repo : r.repo ? r.repo.replace(/^git:\/\//, 'https://').replace(/^ssh:\/\/git@/, 'https://').replace(/^github:/, 'https://github.com/').replace(/^git@github\.com:/, 'https://github.com/') : 'https://www.npmjs.com/package/' + r.name;

const md = [];
md.push('# Third-party notices', '',
  'WAVEWEB itself is © 2025–2026 AstroWorld, all rights reserved (see [LICENSE](./LICENSE)).',
  'It is built on, and ships with, software by other authors. That software stays under its own',
  'licences, listed here. The full licence texts are in',
  '[assets/third-party-licenses.txt](./assets/third-party-licenses.txt), which is also installed with the app.', '',
  '## Runtime', '',
  '| Component | Licence | Source |', '|---|---|---|',
  `| Electron ${electron} | MIT | https://github.com/electron/electron |`,
  '| Chromium (inside Electron) | BSD-3-Clause and others | https://www.chromium.org — full list in `LICENSES.chromium.html`, installed next to `WAVEWEB.exe` |',
  '| Node.js (inside Electron) | MIT and others | https://github.com/nodejs/node |',
  '| FFmpeg (inside Electron, `ffmpeg.dll`) | LGPL-2.1-or-later | https://ffmpeg.org |',
  '| NSIS (installer) | zlib/libpng | https://nsis.sourceforge.io |', '',
  'The Electron licence is installed as `LICENSE.electron.txt` next to `WAVEWEB.exe`.', '',
  '## Code included in the source', '',
  '| Component | Licence | Source |', '|---|---|---|',
  '| QR Code generator (ported in `renderer/qr.js`) | MIT, © Project Nayuki | https://www.nayuki.io/page/qr-code-generator-library |', '',
  '## npm packages shipped in the app', '',
  '| Package | Version | Licence | Source |', '|---|---|---|---|');
for (const r of list) md.push(`| ${r.name} | ${r.version} | ${r.lic} | ${link(r)} |`);
md.push('',
  '`@img/sharp-win32-x64` contains libvips and its dependencies under LGPL-3.0-or-later. It is shipped',
  'as separate, replaceable library files in `resources/app.asar.unpacked`.', '',
  '## Data and services', '',
  'WAVEWEB does not include this data; it asks these services for it while you use the related feature.',
  'What each one is sent is described in [PRIVACY.md](./PRIVACY.md).', '',
  '| Service | Used for | Terms |', '|---|---|---|',
  '| [SponsorBlock](https://sponsor.ajay.app) | segments skipped in YouTube videos | Uses SponsorBlock data licensed under CC BY-NC-SA 4.0 |',
  '| [Return YouTube Dislike](https://returnyoutubedislike.com) | dislike count on YouTube | data provided by Return YouTube Dislike |',
  '| [LRCLIB](https://lrclib.net) | song lyrics | lyrics belong to their respective owners |',
  '| [MusicBrainz](https://musicbrainz.org) | album of a song | core data CC0 |',
  '| [Wikipedia](https://www.wikipedia.org) and [Wikidata](https://www.wikidata.org) | artist card | text CC BY-SA 4.0, data CC0; pictures from Wikimedia Commons under the licence given on each file\'s page |',
  '| [EasyList](https://easylist.to), [uBlock Origin uAssets](https://github.com/uBlockOrigin/uAssets), [Polskie Filtry](https://github.com/MajkiIT/polish-ads-filter) | ad and tracker filter lists, downloaded when the app runs | GPL-3.0 / CC BY-SA 3.0, as each list states |',
  '| [Open-Meteo](https://open-meteo.com) | weather widget | weather data CC BY 4.0 |',
  '| [Have I Been Pwned](https://haveibeenpwned.com) | leaked-password check | Pwned Passwords API |',
  '| [Hugging Face Hub](https://huggingface.co) | download of the built-in AI model, when you choose one | each model under its own licence |', '',
  'Names of other products and services (Chrome, YouTube, Discord, Wikipedia and others) belong to their owners',
  'and are used only to describe what WAVEWEB works with.', '');
fs.writeFileSync(path.join(repo, 'THIRD-PARTY-NOTICES.md'), md.join('\n'));

// full texts, identical texts printed once
const groups = new Map(); const none = [];
for (const r of list) {
  if (!r.file) { none.push(r); continue; }
  const text = fs.readFileSync(path.join(repo, r.dir, r.file), 'utf8').replace(/\r\n/g, '\n').trim();
  const h = crypto.createHash('sha1').update(text.replace(/\s+/g, ' ')).digest('hex');
  if (!groups.has(h)) groups.set(h, { text, pkgs: [] });
  groups.get(h).pkgs.push(`${r.name} ${r.version} (${r.lic})`);
}
const bar = '='.repeat(76);
const out = ['WAVEWEB — licences of the software it is built on', '',
  'WAVEWEB itself is (c) 2025-2026 AstroWorld, all rights reserved; see the LICENSE file.',
  'The components below stay under their own licences, reproduced here.',
  `Electron ${electron} and Chromium: see LICENSE.electron.txt and LICENSES.chromium.html next to WAVEWEB.exe.`, ''];
out.push(bar, 'QR Code generator library (ported in renderer/qr.js) — MIT', bar, '',
  'Copyright (c) Project Nayuki. (MIT License)', 'https://www.nayuki.io/page/qr-code-generator-library', '',
  'Permission is hereby granted, free of charge, to any person obtaining a copy of',
  'this software and associated documentation files (the "Software"), to deal in',
  'the Software without restriction, including without limitation the rights to',
  'use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of',
  'the Software, and to permit persons to whom the Software is furnished to do so,',
  'subject to the following conditions:',
  '- The above copyright notice and this permission notice shall be included in',
  '  all copies or substantial portions of the Software.',
  '- The Software is provided "as is", without warranty of any kind, express or',
  '  implied, including but not limited to the warranties of merchantability,',
  '  fitness for a particular purpose and noninfringement. In no event shall the',
  '  authors or copyright holders be liable for any claim, damages or other',
  '  liability, whether in an action of contract, tort or otherwise, arising from,',
  '  out of or in connection with the Software or the use or other dealings in the',
  '  Software.', '');
for (const g of groups.values()) out.push(bar, ...g.pkgs, bar, '', g.text, '');
if (none.length) {
  out.push(bar, 'Packages published without a licence file (licence as declared by the package)', bar, '');
  for (const r of none) out.push(`${r.name} ${r.version} — ${r.lic} — ${link(r)}`);
  out.push('');
}
fs.writeFileSync(path.join(repo, 'assets/third-party-licenses.txt'), out.join('\n'));
console.log('packages', list.length, 'distinct licence texts', groups.size, 'without file', none.length, '| txt', fs.statSync(path.join(repo, 'assets/third-party-licenses.txt')).size, 'B');
console.log(none.map(r => r.name + ' ' + r.lic).join(', '));
