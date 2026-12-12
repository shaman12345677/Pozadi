const { app, dialog, Menu, MenuItem, shell } = require('electron');
const { URL } = require('url');

const UPDATE_OWNER = 'shaman12345677';
const UPDATE_REPO = 'Pozadi';
const ALLOWED_UPDATE_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

const RELEASES_URL = `https://github.com/${UPDATE_OWNER}/${UPDATE_REPO}/releases`;

let configured = false;
let manualCheck = false;
let autoUpdater = null;

function getAutoUpdater() {
  if (!autoUpdater) {
    // Lazy require — mimo Electron process (smoke testy) se nenačítá.
    ({ autoUpdater } = require('electron-updater'));
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowDowngrade = false;
    autoUpdater.allowPrerelease = false;
  }
  return autoUpdater;
}

function isAllowedUpdateUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    if (!ALLOWED_UPDATE_HOSTS.has(u.hostname)) return false;
    if (u.hostname === 'github.com' || u.hostname === 'api.github.com') {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        const owner = parts[0];
        const repo = parts[1].replace(/\.git$/, '');
        if (owner.toLowerCase() !== UPDATE_OWNER.toLowerCase()) return false;
        if (repo.toLowerCase() !== UPDATE_REPO.toLowerCase()) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function configurePublisher(updater) {
  updater.setFeedURL({
    provider: 'github',
    owner: UPDATE_OWNER,
    repo: UPDATE_REPO,
    releaseType: 'release',
  });
}

function setupAutoUpdater() {
  if (configured) return;
  configured = true;
  if (!app.isPackaged) return;

  const updater = getAutoUpdater();
  configurePublisher(updater);

  // electron-updater na macOS ověřuje podpis aktualizačního balíčku vůči identity aplikace.
  updater.on('update-available', (info) => {
    const version = info?.version || '?';
    const files = Array.isArray(info?.files) ? info.files : [];
    for (const f of files) {
      const url = f?.url || f?.path;
      if (url && /^https?:/i.test(String(url)) && !isAllowedUpdateUrl(String(url))) {
        console.error('[updater] odmítnuta URL mimo allowlist:', url);
        dialog.showErrorBox(
          'Chyba aktualizace',
          'Aktualizace odkazuje na nedůvěryhodný hostitel a byla odmítnuta.',
        );
        return;
      }
    }

    const canInstall = process.platform === 'darwin';
    dialog
      .showMessageBox({
        type: 'info',
        title: 'Dostupná aktualizace',
        message: `Je dostupná nová verze ${version}.`,
        detail: canInstall
          ? 'Chceš ji stáhnout a nainstalovat? Po stažení se aplikace restartuje.'
          : 'Automatická instalace je jen na macOS. Otevři stránku se stažením.',
        buttons: canInstall ? ['Ano', 'Ne'] : ['Otevřít stahování', 'Později'],
        defaultId: 0,
        cancelId: 1,
      })
      .then((result) => {
        if (result.response !== 0) return;
        if (canInstall) updater.downloadUpdate();
        else {
          const openUrl = `${RELEASES_URL}/latest`;
          if (isAllowedUpdateUrl(openUrl)) shell.openExternal(openUrl);
        }
      });
  });

  updater.on('update-not-available', () => {
    if (!manualCheck) return;
    manualCheck = false;
    dialog.showMessageBox({
      type: 'info',
      title: 'Aktualizace',
      message: 'Máš nejnovější verzi.',
      detail: `Aktuální verze: ${app.getVersion()}`,
      buttons: ['OK'],
    });
  });

  updater.on('update-downloaded', () => {
    dialog
      .showMessageBox({
        type: 'info',
        title: 'Aktualizace připravena',
        message: 'Aktualizace byla stažena.',
        detail: 'Aplikace se teď restartuje a nainstaluje novou verzi.',
        buttons: ['OK'],
      })
      .then(() => updater.quitAndInstall());
  });

  updater.on('error', (err) => {
    console.error('[updater]', err);
    if (!manualCheck) return;
    manualCheck = false;
    dialog.showErrorBox(
      'Chyba aktualizace',
      `Nepodařilo se zkontrolovat aktualizace.\n\n${err.message || err}`,
    );
  });
}

function scheduleUpdateCheck(delayMs = 5000) {
  if (!app.isPackaged) return;
  setTimeout(() => {
    manualCheck = false;
    getAutoUpdater()
      .checkForUpdates()
      .catch((err) => console.error('[updater]', err));
  }, delayMs);
}

function checkForUpdatesManual() {
  if (!app.isPackaged) {
    dialog.showMessageBox({
      type: 'info',
      title: 'Aktualizace',
      message: 'Kontrola funguje jen v nainstalované aplikaci.',
      buttons: ['OK'],
    });
    return;
  }
  manualCheck = true;
  getAutoUpdater()
    .checkForUpdates()
    .catch((err) => {
      manualCheck = false;
      dialog.showErrorBox('Chyba aktualizace', err.message || String(err));
    });
}

function addUpdateMenu() {
  if (process.platform !== 'darwin') return;
  const menu = Menu.getApplicationMenu();
  const submenu = menu?.items?.[0]?.submenu;
  if (!submenu) return;
  submenu.insert(
    1,
    new MenuItem({
      label: 'Zkontrolovat aktualizace…',
      click: () => checkForUpdatesManual(),
    }),
  );
  Menu.setApplicationMenu(menu);
}

module.exports = {
  setupAutoUpdater,
  scheduleUpdateCheck,
  checkForUpdatesManual,
  addUpdateMenu,
  isAllowedUpdateUrl,
};
