// ===== Listening to a tab's sound from the browser's own interface =====
// The spectrum in "Sound and video" and the interface moving with the music
// (renderer/pulse.js) need to know how loud the sound of a tab is. The
// interface asks for the sound of one of its own tabs and gets a copy of it;
// the page is not touched and keeps playing through the speakers as before.
// The copy is only measured (how loud each band is), never recorded or sent.
// Nobody else can ask: a page calling getDisplayMedia() is refused here.
'use strict';

function setup({ ipcMain, webContents, getMainWindow }) {
  let wanted = null;      // { frame, at }: the tab the interface has just asked for
  const hooked = new WeakSet();

  function hook(ses) {
    if (!ses || hooked.has(ses)) return;
    hooked.add(ses);
    ses.setDisplayMediaRequestHandler((request, callback) => {
      const main = getMainWindow();
      const ask = wanted;
      wanted = null;
      let frame = null;
      try {
        if (main && !main.isDestroyed() && request.frame === main.webContents.mainFrame && ask && Date.now() - ask.at < 5000 && !ask.frame.isDestroyed()) frame = ask.frame;
      } catch (_) {}
      if (!frame) { try { callback(); } catch (_) {} return; }
      // A picture has to come with the sound. It is taken from the interface
      // itself (and dropped at once by the asker): the picture of a tab in the
      // background never arrives, and the request would wait for it forever.
      // enableLocalEcho: the tab goes on playing aloud while it is listened to.
      try { callback({ video: main.webContents.mainFrame, audio: frame, enableLocalEcho: true }); } catch (_) { try { callback(); } catch (_e) {} }
    });
  }

  ipcMain.handle('audio-tap', (e, wcId) => {
    const main = getMainWindow();
    if (!main || main.isDestroyed() || e.sender !== main.webContents || typeof wcId !== 'number') return false;
    const wc = webContents.fromId(wcId);
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview' || wc.hostWebContents !== main.webContents) return false;
    hook(main.webContents.session);
    wanted = { frame: wc.mainFrame, at: Date.now() };
    return true;
  });
}

module.exports = { setup };
