// ===== Gamer mode: the browser steps back while a game runs =====
// Two things only the main process can do (the rest is in renderer/gamer.js):
//  - a speed limit for what tabs download and upload, so a film or a stream
//    in a tab does not eat the connection of the game. Each tab is slowed down
//    with the same switch the developer tools have ("throttling"); a tab that
//    another tool is already debugging is left alone;
//  - a lower processor priority for the processes of tabs, so the game is
//    served first when both want the processor. It is a priority, not a cap:
//    with the processor free, tabs still run at full speed.
// Switching the mode off puts both back. Nothing here outlives the browser.
'use strict';

const os = require('os');

function setup({ ipcMain, app, webContents, getMainWindow }) {
  let conf = { on: false, net: 0, cpu: false };
  const limited = new Set();     // tabs slowed down here (their debugger is ours)
  const frames = new Map();      // debugger session of an embedded frame -> its tab
  const lowered = new Set();     // pids whose priority was lowered here
  let timer = 0;

  const own = e => { const w = getMainWindow(); return !!w && !w.isDestroyed() && e.sender === w.webContents; };
  const isTab = wc => { try { return !wc.isDestroyed() && wc.getType() === 'webview'; } catch (_) { return false; } };
  const speed = bytes => ({ offline: false, latency: 0, downloadThroughput: bytes, uploadThroughput: bytes });

  function limit(wc) {
    if (!isTab(wc)) return;
    const want = conf.on && conf.net > 0;
    try {
      if (!want) {
        if (!limited.has(wc)) return;
        limited.delete(wc);
        for (const [sessionId, owner] of frames) if (owner === wc) frames.delete(sessionId);
        // -1 lifts the limit; then the tab is let go (which frees its frames as well)
        wc.debugger.sendCommand('Network.emulateNetworkConditions', speed(-1)).catch(() => {}).then(() => { try { wc.debugger.detach(); } catch (_) {} });
        return;
      }
      if (!limited.has(wc)) {
        if (wc.debugger.isAttached()) return;          // somebody else is working on this tab
        wc.debugger.attach('1.3');
        limited.add(wc);
        wc.debugger.once('detach', () => limited.delete(wc));
        wc.once('destroyed', () => limited.delete(wc));
        // a player embedded from another site runs apart from the page: it is
        // announced here and gets the same limit
        wc.debugger.on('message', (_ev, method, params) => {
          if (method !== 'Target.attachedToTarget' || !params || !params.sessionId || !limited.has(wc) || !(conf.on && conf.net > 0)) return;
          const inner = Math.round(conf.net * 125000);
          wc.debugger.sendCommand('Network.enable', {}, params.sessionId)
            .then(() => wc.debugger.sendCommand('Network.emulateNetworkConditions', speed(inner), params.sessionId))
            .catch(() => {});
          frames.set(params.sessionId, wc);
        });
        wc.debugger.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }).catch(() => {});
      }
      // the limit only holds once the tab's network reporting is switched on
      const bytes = Math.round(conf.net * 125000);     // megabits a second -> bytes a second
      wc.debugger.sendCommand('Network.enable')
        .then(() => wc.debugger.sendCommand('Network.emulateNetworkConditions', speed(bytes)))
        .catch(() => {});
      // a changed limit reaches the embedded players already known
      for (const [sessionId, owner] of frames) {
        if (owner === wc) wc.debugger.sendCommand('Network.emulateNetworkConditions', speed(bytes), sessionId).catch(() => { frames.delete(sessionId); });
      }
    } catch (_) { limited.delete(wc); }
  }
  // tabs opened, or woken up, while the mode is on
  app.on('web-contents-created', (_e, wc) => {
    wc.on('did-start-loading', () => { if (conf.on && conf.net > 0 && !limited.has(wc)) limit(wc); });
    // closing the developer tools clears their own throttling and ours with it: set it again
    wc.on('devtools-closed', () => { if (conf.on && conf.net > 0) setTimeout(() => limit(wc), 300); });
  });
  function priorities() {
    const want = conf.on && conf.cpu;
    let uiPid = 0;
    try { uiPid = getMainWindow().webContents.getOSProcessId(); } catch (_) {}
    if (want) {
      // the interface itself keeps its priority, so the window stays quick to answer
      for (const m of app.getAppMetrics()) {
        if (m.type !== 'Tab' || m.pid === uiPid) continue;
        try { os.setPriority(m.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); lowered.add(m.pid); } catch (_) {}
      }
    } else {
      for (const pid of lowered) { try { os.setPriority(pid, os.constants.priority.PRIORITY_NORMAL); } catch (_) {} }
      lowered.clear();
    }
  }
  function apply() {
    for (const wc of webContents.getAllWebContents()) limit(wc);
    for (const wc of [...limited]) limit(wc);
    priorities();
    clearInterval(timer);
    // tabs opened later get the lower priority too
    timer = conf.on && conf.cpu ? setInterval(priorities, 5000) : 0;
  }

  ipcMain.handle('gamer-set', (e, raw) => {
    if (!own(e) || !raw || typeof raw !== 'object') return null;
    const net = Number(raw.net);
    conf = { on: raw.on === true, net: Number.isFinite(net) && net > 0 ? Math.min(1000, Math.max(0.25, net)) : 0, cpu: raw.cpu === true };
    apply();
    return { on: conf.on, net: conf.net, cpu: conf.cpu };
  });
  ipcMain.handle('gamer-stats', e => {
    if (!own(e)) return null;
    let ramKB = 0, cpu = 0, tabs = 0;
    for (const m of app.getAppMetrics()) {
      ramKB += (m.memory && m.memory.workingSetSize) || 0;
      cpu += (m.cpu && m.cpu.percentCPUUsage) || 0;
      if (m.type === 'Tab') tabs++;
    }
    // percentCPUUsage counts one core as 100: shown as a share of the whole processor
    return { ramMB: Math.round(ramKB / 1024), cpu: Math.round(cpu / Math.max(1, os.cpus().length) * 10) / 10, procs: tabs, low: lowered.size, slowed: limited.size };
  });
  app.on('before-quit', () => { conf = { on: false, net: 0, cpu: false }; clearInterval(timer); priorities(); for (const wc of [...limited]) limit(wc); });
}

module.exports = { setup };
