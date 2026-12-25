const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Window
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  toggleFullscreen: () => ipcRenderer.send('window-toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('window-is-fullscreen'),

  // History
  historyGet: () => ipcRenderer.invoke('history-get'),
  historyAdd: (entry) => ipcRenderer.send('history-add', entry),
  historyTitle: (info) => ipcRenderer.send('history-title', info),
  historyDelete: (url) => ipcRenderer.send('history-delete', url),
  historyClearRange: (ms) => ipcRenderer.send('history-clear-range', ms),
  historyClear: () => ipcRenderer.send('history-clear'),

  // Bookmarks
  bookmarksGet: () => ipcRenderer.invoke('bookmarks-get'),
  bookmarksAdd: (bm) => ipcRenderer.send('bookmarks-add', bm),
  bookmarksRemove: (url) => ipcRenderer.send('bookmarks-remove', url),
  bookmarksExport: () => ipcRenderer.invoke('bookmarks-export'),
  bookmarksImport: () => ipcRenderer.invoke('bookmarks-import'),

  // Downloads
  downloadsGet: () => ipcRenderer.invoke('downloads-get'),
  downloadsClear: () => ipcRenderer.send('downloads-clear'),
  downloadsDeleteOne: (id) => ipcRenderer.send('downloads-delete-one', id),
  openFile: (p) => ipcRenderer.send('open-file', p),
  showInFolder: (p) => ipcRenderer.send('show-in-folder', p),
  downloadPause: (id) => ipcRenderer.send('download-pause', id),
  downloadResume: (id) => ipcRenderer.send('download-resume', id),
  downloadCancel: (id) => ipcRenderer.send('download-cancel', id),
  screenshotSave: (data) => ipcRenderer.invoke('screenshot-save', data),

  // Clear browsing data
  clearBrowsingData: (types) => ipcRenderer.invoke('clear-browsing-data', types),

  // Settings
  settingsGet: () => ipcRenderer.invoke('settings-get'),
  settingsSet: (s) => ipcRenderer.send('settings-set', s),
  httpsOnlyCheck: (url) => ipcRenderer.invoke('https-only-check', url),
  httpsOnlyAllow: (url) => ipcRenderer.invoke('https-only-allow', url),
  localeGet: (lang) => ipcRenderer.invoke('locale-get', lang),
  selectDownloadPath: () => ipcRenderer.invoke('select-download-path'),

  // Context menu
  showContextMenu: (params) => ipcRenderer.send('show-context-menu', params),
  contextMenuAction: (action, arg, webviewId) => ipcRenderer.send('context-menu-action', action, arg, webviewId),
  setIncognitoState: (active, partition) => ipcRenderer.send('incognito-state', active, partition),

  // System info
  getSystemInfo: () => ipcRenderer.invoke('get-system-info'),

  // Page watching
  watchList: () => ipcRenderer.invoke('watch-list'),
  watchAdd: (d) => ipcRenderer.invoke('watch-add', d),
  watchRemove: (id) => ipcRenderer.invoke('watch-remove', id),
  watchUpdate: (id, patch) => ipcRenderer.invoke('watch-update', id, patch),
  watchSeenAll: () => ipcRenderer.invoke('watch-seen-all'),
  watchCheck: (id) => ipcRenderer.invoke('watch-check', id),
  watchNotify: (d) => ipcRenderer.send('watch-notify', d),

  // Sessions
  sessionsList: () => ipcRenderer.invoke('sessions-list'),
  sessionGet: (id) => ipcRenderer.invoke('session-get', id),
  sessionSave: (s) => ipcRenderer.send('session-save', s),
  sessionDelete: (id) => ipcRenderer.send('session-delete', id),
  sessionSaveLast: (d) => ipcRenderer.send('session-save-last', d),
  sessionGetLast: () => ipcRenderer.invoke('session-get-last'),
  sessionEndedBadly: () => ipcRenderer.invoke('session-ended-badly'),

  // AdBlock
  adblockStats: () => ipcRenderer.invoke('adblock-stats'),
  adblockResetStats: () => ipcRenderer.send('adblock-reset-stats'),
  adblockWhitelistGet: () => ipcRenderer.invoke('adblock-whitelist-get'),
  adblockWhitelistAdd: (d) => ipcRenderer.send('adblock-whitelist-add', d),
  adblockWhitelistRemove: (d) => ipcRenderer.send('adblock-whitelist-remove', d),
  adblockCustomFilters: () => ipcRenderer.invoke('adblock-custom-filters'),
  adblockCustomFilterAdd: (f) => ipcRenderer.send('adblock-custom-filter-add', f),
  adblockCustomFilterRemove: (f) => ipcRenderer.send('adblock-custom-filter-remove', f),
  adblockSetEnabled: (e) => ipcRenderer.send('adblock-set-enabled', e),
  adblockFilterCount: () => ipcRenderer.invoke('adblock-filter-count'),
  adblockSubscriptionsGet: () => ipcRenderer.invoke('adblock-subscriptions-get'),
  adblockSubscriptionAdd: (data) => ipcRenderer.invoke('adblock-subscription-add', data),
  adblockSubscriptionRemove: (id) => ipcRenderer.send('adblock-subscription-remove', id),
  adblockSubscriptionToggle: (id, enabled) => ipcRenderer.send('adblock-subscription-toggle', { id, enabled }),
  adblockSubscriptionUpdate: (id) => ipcRenderer.invoke('adblock-subscription-update', id),
  adblockSubscriptionsUpdateAll: () => ipcRenderer.invoke('adblock-subscriptions-update-all'),

  // Extensions
  extensionsList: () => ipcRenderer.invoke('extensions-list'),
  extensionToggle: (id, en) => ipcRenderer.send('extension-toggle', id, en),
  extensionReloadAll: () => ipcRenderer.send('extension-reload-all'),
  extStorageGet: (id, keys) => ipcRenderer.invoke('ext-storage-get', id, keys),
  extStorageSet: (id, items) => ipcRenderer.send('ext-storage-set', id, items),
  extensionReadFile: (extId, filePath) => ipcRenderer.invoke('extension-read-file', extId, filePath),
  webstoreList: () => ipcRenderer.invoke('webstore-list'),
  webstoreInstall: (input, pageName) => ipcRenderer.invoke('webstore-install', input, pageName),
  webstoreToggle: (id, en) => ipcRenderer.invoke('webstore-toggle', id, en),
  webstoreRemove: (id) => ipcRenderer.invoke('webstore-remove', id),
  webstorePopup: (id, anchor) => ipcRenderer.invoke('webstore-popup', id, anchor),
  webstoreOptionsUrl: (id) => ipcRenderer.invoke('webstore-options-url', id),

  // AI
  aiLoadModel: (model) => ipcRenderer.invoke('ai-load-model', model),
  aiGenerate: (request) => ipcRenderer.invoke('ai-generate', request),
  aiTranslate: (request) => ipcRenderer.invoke('ai-translate', request),
  aiLocalStatus: () => ipcRenderer.invoke('ai-local-status'),
  aiLocalAbort: () => ipcRenderer.send('ai-local-abort'),
  aiKeysStatus: () => ipcRenderer.invoke('ai-keys-status'),
  aiKeySet: (provider, key) => ipcRenderer.invoke('ai-key-set', provider, key),
  aiKeyClear: (provider) => ipcRenderer.invoke('ai-key-clear', provider),
  aiModels: (provider, customBase) => ipcRenderer.invoke('ai-models', provider, customBase),
  aiCloudChat: (request) => ipcRenderer.invoke('ai-cloud-chat', request),
  aiCloudAbort: (id) => ipcRenderer.send('ai-cloud-abort', id),

  // WavePass
  passwordsSetPin: (pin) => ipcRenderer.invoke('passwords-set-pin', pin),
  passwordsCheckPin: (pin) => ipcRenderer.invoke('passwords-check-pin', pin),
  passwordsIsUnlocked: () => ipcRenderer.invoke('passwords-is-unlocked'),
  passwordsLock: () => ipcRenderer.invoke('passwords-lock'),
  passwordsActivity: () => ipcRenderer.invoke('passwords-activity'),
  passwordsHasPin: () => ipcRenderer.invoke('passwords-has-pin'),
  passwordsGetAll: () => ipcRenderer.invoke('passwords-get-all'),
  passwordsGetForUrl: (url) => ipcRenderer.invoke('passwords-get-for-url', url),
  passwordsSave: (entry) => ipcRenderer.invoke('passwords-save', entry),
  passwordsDelete: (id) => ipcRenderer.invoke('passwords-delete', id),
  passwordsHasEntry: (url, username) => ipcRenderer.invoke('passwords-has-entry', url, username),
  passwordsImport: (entries) => ipcRenderer.invoke('passwords-import', entries),
  passwordsAudit: () => ipcRenderer.invoke('passwords-audit'),
  takeLaunchUrl: () => ipcRenderer.invoke('take-launch-url'),
  defaultBrowserStatus: () => ipcRenderer.invoke('default-browser-status'),
  defaultBrowserOpen: () => ipcRenderer.invoke('default-browser-open'),
  tabMemory: (webviewId) => ipcRenderer.invoke('tab-memory', webviewId),
  ambientSample: (webviewId, rect) => ipcRenderer.invoke('ambient-sample', webviewId, rect),
  memoryIndex: (data) => ipcRenderer.invoke('memory-index', data),
  memorySearch: (query, limit) => ipcRenderer.invoke('memory-search', query, limit),
  memoryRecent: (limit) => ipcRenderer.invoke('memory-recent', limit),
  memoryExcerpts: (query, urls) => ipcRenderer.invoke('memory-excerpts', query, urls),
  memoryShots: (url) => ipcRenderer.invoke('memory-shots', url),
  memoryStats: () => ipcRenderer.invoke('memory-stats'),
  memoryForget: (what) => ipcRenderer.invoke('memory-forget', what),
  captureThumb: (webviewId) => ipcRenderer.invoke('capture-thumb', webviewId),

  // Site permissions
  sitePermissionsGet: (url) => ipcRenderer.invoke('site-permissions-get', url),
  sitePermissionsSet: (url, kind, value) => ipcRenderer.invoke('site-permissions-set', url, kind, value),
  siteDataClear: (url) => ipcRenderer.invoke('site-data-clear', url),
  permissionRespond: (id, allow) => ipcRenderer.send('permission-response', id, allow),

  // Privacy report
  privacyReport: () => ipcRenderer.invoke('privacy-report'),
  privacySite: (url) => ipcRenderer.invoke('privacy-site', url),
  privacyReset: () => ipcRenderer.invoke('privacy-reset'),

  // Import from other browsers
  formsGet: () => ipcRenderer.invoke('forms-get'),
  formsSet: (sets) => ipcRenderer.invoke('forms-set', sets),
  shortcutsSet: (data) => ipcRenderer.send('shortcuts-set', data),
  backupCreate: (opts) => ipcRenderer.invoke('backup-create', opts),
  backupOpen: () => ipcRenderer.invoke('backup-open'),
  backupUnlock: (password) => ipcRenderer.invoke('backup-unlock', password),
  backupRestore: (local) => ipcRenderer.invoke('backup-restore', local),
  backupFinish: () => ipcRenderer.invoke('backup-finish'),
  backupAutoGet: () => ipcRenderer.invoke('backup-auto-get'),
  backupAutoSet: (opts) => ipcRenderer.invoke('backup-auto-set', opts),
  backupAutoDir: () => ipcRenderer.invoke('backup-auto-dir'),
  backupAutoRun: (opts) => ipcRenderer.invoke('backup-auto-run', opts),
  importSources: () => ipcRenderer.invoke('import-sources'),
  importRun: (request) => ipcRenderer.invoke('import-run', request),

  // Tab Groups
  tabGroupsGet: () => ipcRenderer.invoke('tab-groups-get'),
  tabGroupsSave: (groups) => ipcRenderer.send('tab-groups-save', groups),

  // Clipboard Manager
  clipboardGetHistory: () => ipcRenderer.invoke('clipboard-get-history'),
  lyricsFind: (query) => ipcRenderer.invoke('lyrics-find', query),
  lyricsRelease: (query) => ipcRenderer.invoke('lyrics-release', query),
  lyricsArtist: (query) => ipcRenderer.invoke('lyrics-artist', query),
  lyricsCredits: (query) => ipcRenderer.invoke('lyrics-credits', query),
  lyricsAlbum: (query) => ipcRenderer.invoke('lyrics-album', query),
  lyricsVersions: (query) => ipcRenderer.invoke('lyrics-versions', query),
  lyricsSongArticle: (query) => ipcRenderer.invoke('lyrics-song-article', query),
  lyricsGenius: (query) => ipcRenderer.invoke('lyrics-genius', query),
  geniusStatus: () => ipcRenderer.invoke('genius-key-status'),
  geniusKeySet: (key) => ipcRenderer.invoke('genius-key-set', key),
  geniusKeyClear: () => ipcRenderer.invoke('genius-key-clear'),
  listensAdd: (song) => ipcRenderer.invoke('listens-add', song),
  listensGet: (song) => ipcRenderer.invoke('listens-get', song),
  listensYear: (year) => ipcRenderer.invoke('listens-year', year),
  ytSegments: (videoId, categories) => ipcRenderer.invoke('yt-segments', videoId, categories),
  ytVotes: (videoId) => ipcRenderer.invoke('yt-votes', videoId),
  presenceSet: (clientId, song) => ipcRenderer.send('presence-set', clientId, song),
  clipboardCopy: (text) => ipcRenderer.send('clipboard-copy', text),
  clipboardDelete: (id) => ipcRenderer.send('clipboard-delete', id),
  clipboardPin: (id) => ipcRenderer.send('clipboard-pin', id),
  clipboardClear: (unpinnedOnly) => ipcRenderer.send('clipboard-clear', unpinnedOnly),

  // Performance Monitor
  perfGetStats: () => ipcRenderer.invoke('perf-get-stats'),
  perfGetHistory: () => ipcRenderer.invoke('perf-get-history'),

  // User Scripts
  userScriptsGet: () => ipcRenderer.invoke('userscripts-get'),
  userScriptsSave: (scripts) => ipcRenderer.send('userscripts-save', scripts),
  userScriptsInject: (webviewId, url, opts) => ipcRenderer.send('userscripts-inject', webviewId, url, opts),
  userScriptsStatus: (url) => ipcRenderer.invoke('userscripts-status', url),
  onUserScriptsStatus: (cb) => ipcRenderer.on('userscripts-status', () => cb()),

  // Share menu
  shareMail: (info) => ipcRenderer.send('share-mail', info),

  // A tab in its own window
  popoutOpen: (info) => ipcRenderer.invoke('popout-open', info),
  onPopoutClosed: (cb) => ipcRenderer.on('popout-closed', (e, info) => cb(info)),
  onPopoutReturned: (cb) => ipcRenderer.on('popout-returned', (e, info) => cb(info)),

  // Tab Preview
  capturePage: (webviewId) => ipcRenderer.invoke('capture-page', webviewId),
  // Appearance: size of the whole interface, colour of a site icon
  uiZoom: (factor) => { const f = Number(factor); if (f >= 0.8 && f <= 1.5) webFrame.setZoomFactor(f); },
  faviconData: (url) => ipcRenderer.invoke('favicon-data', url),
  usagePulse: () => ipcRenderer.invoke('usage-pulse'),
  mediaCtl: (req) => ipcRenderer.invoke('media-ctl', req),
  audioTap: (wcId) => ipcRenderer.invoke('audio-tap', wcId),
  streamerSet: (on) => ipcRenderer.invoke('streamer-set', on),
  gamerSet: (conf) => ipcRenderer.invoke('gamer-set', conf),
  gamerStats: () => ipcRenderer.invoke('gamer-stats'),
  remoteInfo: () => ipcRenderer.invoke('remote-info'),
  remoteStart: (host) => ipcRenderer.invoke('remote-start', host),
  remoteStop: () => ipcRenderer.invoke('remote-stop'),
  remoteAuto: (on) => ipcRenderer.invoke('remote-auto', on),
  remoteNewCode: () => ipcRenderer.invoke('remote-new-code'),
  remoteState: (state) => ipcRenderer.send('remote-state', state),
  onRemoteCmd: (cb) => ipcRenderer.on('remote-cmd', (e, cmd) => cb(cmd)),
  onRemoteStarted: (cb) => ipcRenderer.on('remote-started', (e, data) => cb(data)),
  siteAppInfo: () => ipcRenderer.invoke('site-app-info'),
  siteAppCreate: (info) => ipcRenderer.invoke('site-app-create', info),
  siteAppRemove: (info) => ipcRenderer.invoke('site-app-remove', info),
  siteAppOpen: (id) => ipcRenderer.invoke('site-app-open', id),

  // Auto Updater
  updateCheck: () => ipcRenderer.send('update-check'),
  updateDownload: () => ipcRenderer.send('update-download'),
  updateInstall: () => ipcRenderer.send('update-install'),

  // Events from main
  on: (channel, cb) => {
    const allowed = [
      'download-started', 'download-progress', 'download-completed', 'download-failed',
      'open-link', 'open-link-newtab', 'open-link-background', 'open-link-incognito', 'search-selection', 'link-peek', 'nav-back', 'nav-forward', 'nav-reload',
      'save-page', 'print-page', 'view-source', 'inspect-element', 'save-image',
      // the rest of the page menu: without these names here the items did nothing
      'replace-text', 'edit-command', 'select-all', 'open-find', 'bookmark-url', 'bookmark-page', 'context-toast',
      'before-quit-save', 'ad-blocked', 'extensions-reloaded', 'save-to-reading-list', 'show-context-menu-renderer', 'ui-dismiss', 'fullscreen-changed',
      'clipboard-new-entry',
      'adblock-subs-changed', 'adblock-sub-status',
      'update-checking', 'update-available', 'update-not-available', 'update-download-progress', 'update-downloaded', 'update-error',
      'ai-download-progress', 'ai-cloud-delta',
      'passwords-locked',
      'webview-shortcut', 'permission-request',
      'webstore-updated', 'https-only-failed',
      'watch-selection', 'watch-changed', 'watch-checked', 'watch-open',
    ];
    if (allowed.includes(channel)) {
      ipcRenderer.on(channel, (event, ...args) => cb(...args));
    }
  },
});
