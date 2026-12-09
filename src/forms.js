// ===== WAVEWEB — data for filling forms =====
// Name, address, e-mail and phone saved once, to be put into order and sign-up
// forms with a click. Kept only in the profile folder, encrypted with the
// Windows account (safeStorage) like the AI keys. No card numbers.
'use strict';

const { ipcMain, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

module.exports = function forms({ userDataPath }) {
  const file = path.join(userDataPath, 'form-data.bin');
  const FIELDS = ['label', 'firstName', 'lastName', 'email', 'phone', 'company', 'street', 'house', 'zip', 'city', 'country'];
  const MAX_SETS = 8;

  const canStore = () => { try { return safeStorage.isEncryptionAvailable(); } catch (_) { return false; } };

  function clean(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(item => item && typeof item === 'object').slice(0, MAX_SETS).map((item, index) => {
      const out = { id: String(item.id || '').replace(/[^\w-]/g, '').slice(0, 24) || 'set' + Date.now().toString(36) + index };
      FIELDS.forEach(field => { out[field] = String(item[field] == null ? '' : item[field]).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 160); });
      return out;
    });
  }

  function read() {
    if (!canStore()) return [];
    try {
      if (fs.existsSync(file)) return clean(JSON.parse(safeStorage.decryptString(fs.readFileSync(file))));
    } catch (_) {}
    return [];
  }
  function write(list) {
    if (!canStore()) return false;
    try {
      const sets = clean(list);
      if (!sets.length) { fs.rmSync(file, { force: true }); return true; }
      fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify(sets)));
      return true;
    } catch (_) { return false; }
  }

  ipcMain.handle('forms-get', () => ({ sets: read(), canStore: canStore() }));
  ipcMain.handle('forms-set', (e, list) => ({ ok: write(list), sets: read() }));

  return {
    // For the backup: the data leaves this computer's encryption there (the
    // backup has its own password) and is encrypted again when it comes back.
    backup: {
      read() { const sets = read(); return sets.length ? Buffer.from(JSON.stringify(sets), 'utf8') : null; },
      write(bytes) { try { write(JSON.parse(bytes.toString('utf8'))); } catch (_) {} },
    },
  };
};
