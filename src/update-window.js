// Installing a downloaded update through WAVEWEB's own window.
//
// The regular way (electron-updater's quitAndInstall) starts the downloaded
// installer with its classic window. Instead, the small program the installer
// with our own window is made of (resources/WAVEWEB-Update.exe, built from
// installer/custom) is started in its update mode: it waits for the browser to
// close, runs the same downloaded installer without its windows, shows the
// progress, and starts the browser again.
//
// It is started from a copy in the temporary folder, because the installation
// replaces the folder the original sits in.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const HELPER = 'WAVEWEB-Update.exe';
const COPY_PREFIX = 'WAVEWEB-Update-';

// Copies left by earlier updates (a running program cannot remove itself)
function removeOldCopies(tempDir) {
  try {
    for (const name of fs.readdirSync(tempDir)) {
      if (!name.startsWith(COPY_PREFIX)) continue;
      const full = path.join(tempDir, name);
      try {
        if (Date.now() - fs.statSync(full).mtimeMs > 3600 * 1000) fs.rmSync(full, { recursive: true, force: true });
      } catch (_) {}
    }
  } catch (_) {}
}

// Resolves true once the window's program is running, false when this way is
// not available (then the caller falls back to the regular installer window).
function start({ installer, resourcesDir, tempDir, version, appDir, lang }) {
  return new Promise(resolve => {
    try {
      const helper = path.join(resourcesDir, HELPER);
      if (process.platform !== 'win32') return resolve(false);
      if (!installer || !/\.exe$/i.test(installer) || !fs.existsSync(installer) || !fs.existsSync(helper)) return resolve(false);
      if (!/^[0-9A-Za-z.+-]{1,40}$/.test(String(version || ''))) return resolve(false);
      removeOldCopies(tempDir);
      const dir = fs.mkdtempSync(path.join(tempDir, COPY_PREFIX));
      const copy = path.join(dir, HELPER);
      fs.copyFileSync(helper, copy);
      const child = spawn(copy, ['--update', installer, '--version', String(version), '--dir', appDir, '--lang', lang === 'en' ? 'en' : 'pl'], {
        cwd: dir, detached: true, stdio: 'ignore', windowsHide: false,
      });
      child.once('error', () => resolve(false));
      child.once('spawn', () => { child.unref(); resolve(true); });
    } catch (_) {
      resolve(false);
    }
  });
}

module.exports = { start, HELPER };
