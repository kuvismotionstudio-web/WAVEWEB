# WAVEWEB Privacy Policy

Last updated: 25 December 2026 · [Wersja polska](./PRIVACY.md)

WAVEWEB is a web browser for Windows, published by AstroWorld ("we"). This document
describes what data the browser stores, which services it connects to and what it
sends them. The Polish version is the original; this is a translation.

**In short**

- WAVEWEB needs no account, has no telemetry or crash reports, and sends us no data.
  We run no servers that collect user data.
- History, bookmarks, passwords, notes and settings are stored only on your computer.
- Some features ask outside services for data (for example the weather, song lyrics
  or filter lists). Each such service is listed in section 3 together with what it
  receives. Each of them also sees your IP address, as with any connection on the
  internet.

---

## 1. What this document covers

It covers the WAVEWEB app for Windows. It does not cover the sites you open in the
browser: each has its own rules, which WAVEWEB does not control.

## 2. Data stored on your computer

WAVEWEB stores data in the app's data folder (`%APPDATA%\WAVEWEB`). It is not sent
anywhere.

- **Browsing and search history**, bookmarks, the download list, the reading list,
  recently closed tabs and saved sessions.
- **Settings**, pinned shortcuts and notes.
- **Site data**: cookies, local storage and cache of the sites you visit, as in any
  browser.
- **WavePass passwords**: encrypted with AES-256-GCM. The key is derived from your
  PIN (PBKDF2-HMAC-SHA512, 100,000 iterations) and exists only in memory while the
  vault is unlocked. Without the PIN the passwords cannot be read or recovered.
- **Form data** (name, address, e-mail, phone), if you save it: encrypted on disk.
- **API keys for AI services**, if you enter them: encrypted by Windows' own
  mechanism.
- **Your Genius key**, if you enter one: encrypted by Windows' own mechanism.
- **Data of extensions, user scripts and styles** you install.
- **Blocking statistics** for ads and trackers.
- **Time on sites**: how long on a given day a tab with a given site was in front,
  for the last 30 days (never from private tabs). Counting can be switched off and
  the statistics cleared in the “Time on sites” window; clearing the browsing
  history clears them too. Daily site limits are kept in the settings.
- **Sites installed as apps**: their list in the settings, icons in the app's data
  folder, and the desktop or Start menu shortcuts you create yourself.
- **Your own occasions** (name and date) that you add in the settings.
- **Song listen count**: the title, artist and number of listens of music played in
  ordinary tabs (never private ones). It can be switched off in the settings, and
  clearing the browsing history clears it.
- **Summary of the year (“The year in WAVEWEB”)**: yearly totals, that is the time
  spent on each site and, for each day, the total time, the number of pages opened
  and the hours they were opened at (never from private tabs), plus the number of
  song listens in the year and the number of ads stopped. Clearing the browsing
  history clears these totals (except the number of ads stopped). The summary card
  becomes a picture file only when you save it yourself.
- **Phone remote**: the random code of the remote's address and the chosen network.
  The remote works only when you turn it on, and answers only devices on your local
  network that know the address with the code. They see the title, artist and state
  of what is playing (never from private tabs) and, with the lyrics panel open, the
  current lines of the lyrics. Nothing goes through the internet.
- **Sound and mode settings**: the equalizer, “In time with the music”, streamer mode
  and gamer mode. The sound spectrum and the movement in time with the music come
  from measuring the sound of the playing tab inside the browser; the sound is not
  recorded or saved.

Private tabs save no history, and their cookies and site data are gone when they
are closed.

## 3. Connections to outside services

Apart from the sites you open yourself, WAVEWEB connects only to the services on
this list. The requests carry no cookies and no user identifier.

### 3.1 Work without being turned on

| Feature | Service | What is sent |
|---|---|---|
| Browser updates | GitHub | A request for the latest version, and the download of the installer. |
| Ad-blocking filter lists | easylist.to, GitHub (uBlock Origin, Polskie Filtry) | Only the download of the lists. Subscriptions can be turned off in settings. |
| Secure DNS (DNS over HTTPS) | Cloudflare by default; Google, Quad9 or off by choice | The domain names the browser connects to, instead of your internet provider's DNS server. |
| Icons of sites that have none of their own (shortcuts, bookmarks, new tab) | Google (google.com/s2/favicons) | The domain name of the site whose icon is needed. |
| Spell-checking dictionaries | Google servers | The download of a language's dictionary; the text you type is not sent. |
| Skipping sponsored parts of YouTube videos | SponsorBlock (sponsor.ajay.app) | The first characters of the SHA-256 hash of the open video's ID and the chosen kinds of segments; the ID itself is not sent. Works in private tabs too. Can be turned off in Settings → Integrations. |
| Extension updates (when you have extensions from the Chrome Web Store) | Google (clients2.google.com) | The IDs and versions of installed extensions, once a day. |

### 3.2 Work when you use them

| Feature | Service | What is sent |
|---|---|---|
| Weather widget on the new tab | Open-Meteo; ipwho.is | The name of the city you enter and its coordinates. If you enter no city, ipwho.is works out an approximate location from your IP address. |
| Installing extensions | Google (Chrome Web Store) | The ID of the extension being downloaded. |
| Leaked-password check (WavePass) | Have I Been Pwned (api.pwnedpasswords.com) | The first 5 characters of the password's SHA-1 hash. The password itself and its full hash never leave the computer. |
| Song lyrics | LRCLIB (lrclib.net), MusicBrainz | The title, artist and length of the song, while the lyrics panel is open. In a private tab the browser asks first. |
| "About the song" card | MusicBrainz; Wikidata, Wikipedia | To MusicBrainz: the song's title and artist and the IDs of its recording, album and composition in that database. To Wikidata and Wikipedia: the song's Wikidata ID and, when you click a name, that name or the person's MusicBrainz ID. All of it only after you click the button; in a private tab only once you have allowed the lyrics search. |
| Genius data in the "About the song" card | Genius | The song's title and artist, Genius's number of that song, and your API key. Only if you enter your own Genius key in the settings, and only once the card is opened; in a private tab only once you have allowed the lyrics search. Without a key nothing goes to Genius. |
| "About the artist" card | Wikidata, Wikipedia | The artist's name or their MusicBrainz ID, only after you click the button. |
| Built-in AI assistant | Hugging Face Hub | A one-time download of the chosen model. Conversations and page content are processed on your computer and go nowhere. |
| Cloud AI assistant (after you enter your own API key) | the provider you choose: Anthropic, OpenAI, Google, Mistral, xAI, DeepSeek, Groq, OpenRouter or your own server | Your questions and the content of the page you ask about. The chosen provider's terms apply. |
| Page translation | Google Translate | The address or the selected text of the page being translated, opened in a tab. |
| Page watching | the pages you choose | A periodic download of the chosen page, to detect a change. |
| User scripts | addresses given in the script | The download of libraries the script requires. |

### 3.3 Off by default

| Feature | Service | What is sent |
|---|---|---|
| Dislike count on YouTube | Return YouTube Dislike (returnyoutubedislikeapi.com) | The ID of the video you are watching. Never from a private tab. |
| "Listening to" status on Discord | the Discord app on the same computer | The title, artist, album, cover address and length of the music playing. Discord shows it as your status under its own rules. Never from a private tab. |

Requests sent by the browser carry a header with the app's name and version.
Requests to MusicBrainz and the Wikimedia services also include the address of the
project's website, which those services require from apps.

## 4. Search engine

What you type into the address bar and submit as a search goes to the search engine
set as default, under its rules.

## 5. Extensions, user scripts and styles

Extensions have access to data according to their permissions and may connect to
their own servers. Their authors' rules apply. The same goes for user scripts you
install.

## 6. Sharing data

We do not collect user data, so we have nothing to sell or share. The app's only
connections are those in section 3 and the traffic of the sites you visit.

## 7. GDPR

The data described in section 2 stays on your device and we have no access to it,
so we do not process it as a controller. The services in section 3 process the data
sent to them (including the IP address) under their own privacy policies.

## 8. Retention and deletion

- Data stays on the computer until you delete it.
- In the browser you can clear history, cookies, cache and site data, and delete
  bookmarks, notes and WavePass entries.
- Uninstalling the program may leave the folder `%APPDATA%\WAVEWEB`. Delete it by
  hand if you want everything gone.

## 9. Security

- Connections to the services in section 3 use HTTPS.
- Security vulnerabilities can be reported as described in
  [SECURITY.md](./SECURITY.md).
- Keep the browser and the system up to date: fixes go only into the latest version.

## 10. Children

WAVEWEB is not directed at children under 13 and collects no personal data. Sites
opened in the browser may contain content unsuitable for minors.

## 11. Changes

Changes to this policy are marked by the date at the top of the document. Earlier
versions are visible in the repository's history.

## 12. Contact

Publisher: AstroWorld. For privacy matters, write through the
[Issues](https://github.com/kuvismotionstudio-web/WAVEWEB/issues) tab of the
project's repository. Do not include data there that you do not want to be public.
