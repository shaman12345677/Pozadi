'use strict';

const path = require('path');
const fs = require('fs');

/** Složka Application Support používaná od v1.0.1 (unicode productName). */
const LEGACY_USER_DATA_DIR = 'Odstranění Pozadí';

/**
 * Zachová nastavení/cache po přejmenování bundle na ASCII Pozadi.
 * Musí se volat před app.ready a před prvním getPath('userData').
 */
function configureUserDataPath(app) {
  if (!app.isPackaged) return;

  if (process.platform === 'darwin') {
    const appData = app.getPath('appData');
    const legacyDir = path.join(appData, LEGACY_USER_DATA_DIR);
    const asciiDir = path.join(appData, 'Pozadi');

    if (!fs.existsSync(legacyDir) && fs.existsSync(asciiDir)) {
      try {
        fs.renameSync(asciiDir, legacyDir);
      } catch {
        app.setPath('userData', asciiDir);
        return;
      }
    }
    app.setPath('userData', legacyDir);
    return;
  }

  // Linux/Windows dev — jméno z package.json
  if (process.platform === 'linux' || process.platform === 'win32') {
    const legacyDir = path.join(app.getPath('appData'), LEGACY_USER_DATA_DIR);
    app.setPath('userData', legacyDir);
  }
}

module.exports = {
  configureUserDataPath,
  LEGACY_USER_DATA_DIR,
};