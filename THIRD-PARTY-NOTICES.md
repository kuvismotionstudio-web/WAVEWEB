# Third-party notices

WAVEWEB itself is © 2025–2026 AstroWorld, all rights reserved (see [LICENSE](./LICENSE)).
It is built on, and ships with, software by other authors. That software stays under its own
licences, listed here. The full licence texts are in
[assets/third-party-licenses.txt](./assets/third-party-licenses.txt), which is also installed with the app.

## Runtime

| Component | Licence | Source |
|---|---|---|
| Electron 36.9.5 | MIT | https://github.com/electron/electron |
| Chromium (inside Electron) | BSD-3-Clause and others | https://www.chromium.org — full list in `LICENSES.chromium.html`, installed next to `WAVEWEB.exe` |
| Node.js (inside Electron) | MIT and others | https://github.com/nodejs/node |
| FFmpeg (inside Electron, `ffmpeg.dll`) | LGPL-2.1-or-later | https://ffmpeg.org |
| NSIS (installer) | zlib/libpng | https://nsis.sourceforge.io |

The Electron licence is installed as `LICENSE.electron.txt` next to `WAVEWEB.exe`.

## Code included in the source

| Component | Licence | Source |
|---|---|---|
| QR Code generator (ported in `renderer/qr.js`) | MIT, © Project Nayuki | https://www.nayuki.io/page/qr-code-generator-library |

## npm packages shipped in the app

| Package | Version | Licence | Source |
|---|---|---|---|
| @anthropic-ai/sdk | 1.16.0 | Apache-2.0 | https://github.com/anthropics/anthropic-sdk-typescript |
| @babel/runtime | 7.29.16 | MIT | https://github.com/babel/babel |
| @huggingface/jinja | 0.5.13 | MIT | https://github.com/huggingface/huggingface.js |
| @huggingface/tokenizers | 0.2.0 | Apache-2.0 | https://github.com/huggingface/tokenizers.js |
| @huggingface/transformers | 4.3.2 | Apache-2.0 | https://github.com/huggingface/transformers.js |
| @img/colour | 1.1.0 | MIT | https://github.com/lovell/colour |
| @img/sharp-win32-x64 | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later | https://github.com/lovell/sharp |
| @opentelemetry/api | 1.10.0 | Apache-2.0 | https://github.com/open-telemetry/opentelemetry-js |
| @protobufjs/aspromise | 1.1.2 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/base64 | 1.1.2 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/codegen | 2.0.5 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/eventemitter | 1.1.1 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/fetch | 1.1.1 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/float | 1.0.2 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/path | 1.1.2 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/pool | 1.1.0 | BSD-3-Clause | https://github.com/dcodeIO/protobuf.js |
| @protobufjs/utf8 | 1.1.2 | BSD-3-Clause | https://github.com/protobufjs/protobuf.js |
| @stablelib/base64 | 1.0.1 | MIT | https://github.com/StableLib/stablelib |
| @types/node | 22.19.20 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| adm-zip | 0.6.1 | MIT | https://github.com/cthackers/adm-zip |
| argparse | 2.0.1 | Python-2.0 | https://github.com/nodeca/argparse |
| builder-util-runtime | 9.7.0 | MIT | https://github.com/electron-userland/electron-builder |
| debug | 4.4.3 | MIT | https://github.com/debug-js/debug |
| define-data-property | 1.1.4 | MIT | https://github.com/ljharb/define-data-property |
| define-properties | 1.2.1 | MIT | https://github.com/ljharb/define-properties |
| detect-libc | 2.1.2 | Apache-2.0 | https://github.com/lovell/detect-libc |
| electron-updater | 6.8.9 | MIT | https://github.com/electron-userland/electron-builder |
| es-define-property | 1.0.1 | MIT | https://github.com/ljharb/es-define-property |
| es-errors | 1.3.0 | MIT | https://github.com/ljharb/es-errors |
| escape-string-regexp | 4.0.0 | MIT | https://github.com/sindresorhus/escape-string-regexp |
| fast-sha256 | 1.3.0 | Unlicense | https://github.com/dchest/fast-sha256-js |
| flatbuffers | 25.9.23 | Apache-2.0 | https://github.com/google/flatbuffers |
| fs-extra | 10.1.0 | MIT | https://github.com/jprichardson/node-fs-extra |
| global-agent | 4.1.8 | BSD-3-Clause | https://github.com/gajus/global-agent |
| globalthis | 1.0.4 | MIT | https://github.com/ljharb/System.global |
| gopd | 1.2.0 | MIT | https://github.com/ljharb/gopd |
| graceful-fs | 4.2.11 | ISC | https://github.com/isaacs/node-graceful-fs |
| guid-typescript | 1.0.9 | ISC | https://github.com/NicolasDeveloper/guid-typescript |
| has-property-descriptors | 1.0.2 | MIT | https://github.com/inspect-js/has-property-descriptors |
| js-yaml | 4.3.1 | MIT | https://github.com/nodeca/js-yaml |
| json-schema-to-ts | 3.1.1 | MIT | https://github.com/ThomasAribart/json-schema-to-ts |
| jsonfile | 6.2.1 | MIT | https://github.com/jprichardson/node-jsonfile |
| lazy-val | 1.0.5 | MIT | https://github.com/develar/lazy-val |
| lodash.escaperegexp | 4.1.2 | MIT | https://github.com/lodash/lodash |
| lodash.isequal | 4.5.0 | MIT | https://github.com/lodash/lodash |
| long | 5.3.2 | Apache-2.0 | https://github.com/dcodeIO/long.js |
| matcher | 4.0.0 | MIT | https://github.com/sindresorhus/matcher |
| ms | 2.1.3 | MIT | https://github.com/vercel/ms |
| object-keys | 1.1.1 | MIT | https://github.com/ljharb/object-keys |
| onnxruntime-common | 1.30.0 | MIT | https://github.com/Microsoft/onnxruntime |
| onnxruntime-common | 1.31.0-dev.20260911-2a43ec07e | MIT | https://github.com/Microsoft/onnxruntime |
| onnxruntime-node | 1.30.0 | MIT | https://github.com/Microsoft/onnxruntime |
| onnxruntime-web | 1.31.0-dev.20260914-8d85527a0 | MIT | https://github.com/Microsoft/onnxruntime |
| platform | 1.3.6 | MIT | https://github.com/bestiejs/platform.js |
| protobufjs | 7.6.6 | BSD-3-Clause | https://github.com/protobufjs/protobuf.js |
| sax | 1.6.1 | BlueOak-1.0.0 | https://github.com/isaacs/sax-js |
| semver | 7.7.4 | ISC | https://github.com/npm/node-semver |
| semver | 7.8.6 | ISC | https://github.com/npm/node-semver |
| serialize-error | 8.1.0 | MIT | https://github.com/sindresorhus/serialize-error |
| sharp | 0.35.6 | Apache-2.0 | https://github.com/lovell/sharp |
| standardwebhooks | 1.3.0 | MIT | https://github.com/standard-webhooks/standard-webhooks |
| tiny-typed-emitter | 2.1.0 | MIT | https://github.com/binier/tiny-typed-emitter |
| ts-algebra | 2.0.0 | MIT | https://github.com/ThomasAribart/ts-algebra |
| tslib | 2.8.1 | 0BSD | https://github.com/Microsoft/tslib |
| type-fest | 0.20.2 | (MIT OR CC0-1.0) | https://github.com/sindresorhus/type-fest |
| undici-types | 6.21.0 | MIT | https://github.com/nodejs/undici |
| universalify | 2.0.1 | MIT | https://github.com/RyanZim/universalify |

`@img/sharp-win32-x64` contains libvips and its dependencies under LGPL-3.0-or-later. It is shipped
as separate, replaceable library files in `resources/app.asar.unpacked`.

## Data and services

WAVEWEB does not include this data; it asks these services for it while you use the related feature.
What each one is sent is described in [PRIVACY.md](./PRIVACY.md).

| Service | Used for | Terms |
|---|---|---|
| [SponsorBlock](https://sponsor.ajay.app) | segments skipped in YouTube videos | Uses SponsorBlock data licensed under CC BY-NC-SA 4.0 |
| [Return YouTube Dislike](https://returnyoutubedislike.com) | dislike count on YouTube | data provided by Return YouTube Dislike |
| [LRCLIB](https://lrclib.net) | song lyrics | lyrics belong to their respective owners |
| [MusicBrainz](https://musicbrainz.org) | album of a song | core data CC0 |
| [Wikipedia](https://www.wikipedia.org) and [Wikidata](https://www.wikidata.org) | artist card | text CC BY-SA 4.0, data CC0; pictures from Wikimedia Commons under the licence given on each file's page |
| [EasyList](https://easylist.to), [uBlock Origin uAssets](https://github.com/uBlockOrigin/uAssets), [Polskie Filtry](https://github.com/MajkiIT/polish-ads-filter) | ad and tracker filter lists, downloaded when the app runs | GPL-3.0 / CC BY-SA 3.0, as each list states |
| [Open-Meteo](https://open-meteo.com) | weather widget | weather data CC BY 4.0 |
| [Have I Been Pwned](https://haveibeenpwned.com) | leaked-password check | Pwned Passwords API |
| [Hugging Face Hub](https://huggingface.co) | download of the built-in AI model, when you choose one | each model under its own licence |

Names of other products and services (Chrome, YouTube, Discord, Wikipedia and others) belong to their owners
and are used only to describe what WAVEWEB works with.
