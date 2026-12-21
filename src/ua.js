// ===== WAVEWEB — how the browser names itself to open databases =====
// MusicBrainz, Wikimedia (Wikidata, Wikipedia) and LRCLIB ask applications to say
// who they are and where their maintainers can be reached; requests that do not
// are served far less often (Wikimedia: 10 a minute instead of 200). The address
// is the project's public website. Only installed builds give it: a development
// run is not the released browser and names itself without it.
'use strict';

const { app } = require('electron');

const HOME = 'https://kuvismotionstudio-web.github.io/WAVEWEB/';

module.exports = () => `WAVEWEB/${app.getVersion()}` + (app.isPackaged ? ` (${HOME})` : '');
