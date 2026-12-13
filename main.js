/**
 * Copyright (c) 2025 Tomáš Samek
 * Všechna práva vyhrazena.
 *
 * Tento software je chráněn autorským právem a je poskytován pod licencí.
 * Jakékoliv kopírování, modifikace, distribuce nebo použití bez předchozího
 * písemného souhlasu je zakázáno.
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { configureUserDataPath } = require('./user-data');
configureUserDataPath(app);

const { setupAutoUpdater, scheduleUpdateCheck, addUpdateMenu } = require('./updater');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const os = require('os');
const crypto = require('crypto');

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png']);
const ALLOWED_MODELS = new Set([
  'u2net',
  'u2netp',
  'u2net_human_seg',
  'silueta',
  'isnet-general-use',
]);
const MAX_SAVE_BYTES = 40 * 1024 * 1024;

/** @type {Map<string, string>} token -> absolute file path */
const registeredInputs = new Map();

function getResourcePath(filename) {
  return app.isPackaged
    ? path.join(process.resourcesPath, filename)
    : path.join(__dirname, filename);
}

const pythonScriptPath = getResourcePath('remove_bg.py');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.loadFile('index.html');
  mainWindow.setTitle('Odstranění pozadí');
}

function isPathInside(parent, child) {
  const resolvedParent = path.resolve(parent) + path.sep;
  const resolvedChild = path.resolve(child);
  return resolvedChild.startsWith(resolvedParent) || resolvedChild === path.resolve(parent);
}

function assertSafeImagePath(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('Neplatná cesta k souboru');
  }
  const resolved = path.resolve(filePath);
  if (resolved.includes('\0')) {
    throw new Error('Neplatná cesta k souboru');
  }
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    throw new Error('Nepodporovaný formát souboru');
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error('Soubor neexistuje');
  }

  // Blokovat zjevně citlivé systémové cesty
  const blockedPrefixes = [
    '/etc',
    '/private/etc',
    '/System',
    '/Library/Keychains',
    path.join(os.homedir(), 'Library', 'Keychains'),
    path.join(os.homedir(), '.ssh'),
    path.join(os.homedir(), '.gnupg'),
  ];
  for (const prefix of blockedPrefixes) {
    if (isPathInside(prefix, resolved) || resolved === path.resolve(prefix)) {
      throw new Error('Přístup k této cestě není povolen');
    }
  }
  return resolved;
}

function registerInputPath(filePath) {
  const resolved = assertSafeImagePath(filePath);
  const token = crypto.randomBytes(16).toString('hex');
  registeredInputs.set(token, resolved);
  // Omezit růst mapy
  if (registeredInputs.size > 32) {
    const first = registeredInputs.keys().next().value;
    registeredInputs.delete(first);
  }
  return { token, filePath: resolved };
}

function resolveRegisteredPath(tokenOrPath) {
  if (typeof tokenOrPath !== 'string') {
    throw new Error('Neplatný identifikátor souboru');
  }
  if (registeredInputs.has(tokenOrPath)) {
    const p = registeredInputs.get(tokenOrPath);
    return assertSafeImagePath(p);
  }
  // Zpětná kompatibilita: cesta musí být už zaregistrovaná
  const resolved = path.resolve(tokenOrPath);
  for (const p of registeredInputs.values()) {
    if (p === resolved) return assertSafeImagePath(p);
  }
  throw new Error('Soubor není zaregistrovaný pro zpracování');
}

function sanitizeParams(params) {
  const src = params && typeof params === 'object' ? params : {};
  const model_name = ALLOWED_MODELS.has(src.model_name) ? src.model_name : 'u2net';
  const out = { model_name };

  if (src.alpha_matting === true) {
    out.alpha_matting = true;
    const clamp = (v, def) => {
      const n = Number.parseInt(v, 10);
      if (!Number.isFinite(n)) return def;
      return Math.min(255, Math.max(0, n));
    };
    out.alpha_matting_foreground_threshold = clamp(src.alpha_matting_foreground_threshold, 240);
    out.alpha_matting_background_threshold = clamp(src.alpha_matting_background_threshold, 10);
    out.alpha_matting_erode_size = Math.min(
      30,
      Math.max(0, Number.parseInt(src.alpha_matting_erode_size, 10) || 10),
    );
  } else {
    out.alpha_matting = false;
  }
  return out;
}

function readPreviewDataUrl(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length > MAX_SAVE_BYTES) {
    throw new Error('Obrázek je příliš velký pro náhled');
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdater();
  addUpdateMenu();
  scheduleUpdateCheck();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('open-file-dialog', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'Obrázky', extensions: ['jpg', 'jpeg', 'png'] }],
    });

    if (result.canceled) {
      return { success: false, message: 'Výběr souboru byl zrušen' };
    }

    const { token, filePath } = registerInputPath(result.filePaths[0]);
    const previewDataUrl = readPreviewDataUrl(filePath);
    return { success: true, token, filePath, previewDataUrl };
  } catch (error) {
    console.error('Chyba při otevírání dialogu:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('register-dropped-file', async (_event, filePath) => {
  try {
    const { token, filePath: resolved } = registerInputPath(filePath);
    const previewDataUrl = readPreviewDataUrl(resolved);
    return { success: true, token, filePath: resolved, previewDataUrl };
  } catch (error) {
    console.error('Chyba při registraci souboru:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('process-image', async (_event, tokenOrPath, params) => {
  try {
    const filePath = resolveRegisteredPath(tokenOrPath);
    const safeParams = sanitizeParams(params);
    const result = await processImage(filePath, safeParams);
    return result;
  } catch (error) {
    console.error('Chyba při zpracování obrázku:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('save-file-dialog', async (_event, imageData) => {
  try {
    if (typeof imageData !== 'string' || imageData.length < 16) {
      return { success: false, error: 'Neplatná data obrázku' };
    }
    if (imageData.length > MAX_SAVE_BYTES * 2) {
      return { success: false, error: 'Obrázek je příliš velký' };
    }

    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Uložit obrázek bez pozadí',
      defaultPath: path.join(app.getPath('downloads'), 'obrazek_bez_pozadi.png'),
      filters: [{ name: 'PNG obrázky', extensions: ['png'] }],
    });

    if (result.canceled) {
      return { success: false, message: 'Ukládání bylo zrušeno' };
    }

    const base64Data = imageData.replace(/^data:image\/png;base64,/, '');
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64Data.slice(0, 1024))) {
      return { success: false, error: 'Neplatná base64 data' };
    }
    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_SAVE_BYTES) {
      return { success: false, error: 'Neplatná velikost PNG' };
    }
    // PNG magic
    if (buffer.length < 8 || buffer[0] !== 0x89 || buffer[1] !== 0x50) {
      return { success: false, error: 'Data nejsou platné PNG' };
    }

    const outPath = path.resolve(result.filePath);
    if (path.extname(outPath).toLowerCase() !== '.png') {
      return { success: false, error: 'Výstup musí být .png' };
    }

    fs.writeFileSync(outPath, buffer);
    return { success: true, filePath: outPath };
  } catch (error) {
    console.error('Chyba při ukládání souboru:', error);
    return { success: false, error: error.message };
  }
});

async function processImage(inputPath, params = {}) {
  return new Promise((resolve, reject) => {
    const tempDir = path.join(os.tmpdir(), 'background-remover');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const outputFileName = `output_${Date.now()}.png`;
    const outputPath = path.join(tempDir, outputFileName);

    console.log('Zpracovávám obrázek:', inputPath);
    console.log('Výstupní soubor:', outputPath);
    console.log('Python skript:', pythonScriptPath);

    if (!fs.existsSync(pythonScriptPath)) {
      const errorMsg = `Python skript nebyl nalezen na cestě: ${pythonScriptPath}`;
      console.error(errorMsg);
      mainWindow.webContents.send('update-status', { message: errorMsg, type: 'error' });
      return reject(new Error(errorMsg));
    }

    const paramsStr = JSON.stringify(params);

    mainWindow.webContents.send('update-status', {
      message: 'Spouštím proces odstranění pozadí...',
    });

    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';

    // spawn s argumenty (bez shellu) — cesty a JSON jako oddělené argv
    const pythonProcess = spawn(pythonCmd, [pythonScriptPath, inputPath, outputPath, paramsStr], {
      shell: false,
      env: { ...process.env },
    });

    let stdoutData = '';
    let stderrData = '';

    pythonProcess.stdout.on('data', (data) => {
      const output = data.toString();
      console.log('Python stdout:', output);
      stdoutData += output;

      const progressMatch = output.match(/PROGRESS: (\d+)%/);
      if (progressMatch && progressMatch[1]) {
        const progress = parseInt(progressMatch[1], 10);
        mainWindow.webContents.send('update-progress', progress);
        mainWindow.webContents.send('update-status', {
          message: `Zpracování obrázku: ${progress}%`,
        });
      } else if (output.includes('Odstraňování pozadí')) {
        mainWindow.webContents.send('update-status', { message: 'Odstraňování pozadí...' });
      } else if (output.includes('Inicializace modelu')) {
        mainWindow.webContents.send('update-status', { message: 'Inicializace modelu...' });
      } else if (output.includes('Aplikuji model')) {
        mainWindow.webContents.send('update-status', {
          message: 'Aplikuji model na obrázek...',
        });
      } else if (output.includes('Ukládám výsledek')) {
        mainWindow.webContents.send('update-status', { message: 'Ukládám výsledek...' });
      }
    });

    pythonProcess.stderr.on('data', (data) => {
      const errorOutput = data.toString();
      console.error('Python stderr:', errorOutput);
      stderrData += errorOutput;
      mainWindow.webContents.send('update-status', {
        message: `Chyba: ${errorOutput.trim()}`,
        type: 'error',
      });
    });

    pythonProcess.on('close', (code) => {
      console.log(`Python proces ukončen s kódem: ${code}`);

      if (code === 0) {
        try {
          if (fs.existsSync(outputPath)) {
            try {
              const jsonMatch = stdoutData.match(/{.*}/s);
              if (jsonMatch) {
                const result = JSON.parse(jsonMatch[0]);
                if (result.success && result.data) {
                  mainWindow.webContents.send('update-status', {
                    message: 'Zpracování dokončeno',
                  });
                  mainWindow.webContents.send('update-progress', 100);
                  resolve({
                    success: true,
                    data: result.data,
                    message: 'Pozadí úspěšně odstraněno',
                  });
                  return;
                }
              }
            } catch (jsonError) {
              console.warn('Nepodařilo se analyzovat JSON z výstupu:', jsonError);
            }

            const outputData = fs.readFileSync(outputPath);
            const base64Data = outputData.toString('base64');

            mainWindow.webContents.send('update-status', { message: 'Zpracování dokončeno' });
            mainWindow.webContents.send('update-progress', 100);
            resolve({
              success: true,
              data: base64Data,
              message: 'Pozadí úspěšně odstraněno',
            });
          } else {
            throw new Error('Výstupní soubor nebyl vytvořen.');
          }
        } catch (err) {
          console.error('Chyba při čtení výstupního souboru:', err);
          mainWindow.webContents.send('update-status', {
            message: 'Chyba při čtení výstupního souboru',
            type: 'error',
          });
          reject(new Error(`Chyba při zpracování výstupu: ${err.message}`));
        }
      } else {
        mainWindow.webContents.send('update-status', {
          message: 'Chyba při zpracování obrázku',
          type: 'error',
        });
        mainWindow.webContents.send('update-progress', 0);
        reject(new Error(`Chyba při zpracování obrázku: ${stderrData || 'Neznámá chyba'}`));
      }
    });

    pythonProcess.on('error', (err) => {
      console.error('Chyba při spouštění Python procesu:', err);
      mainWindow.webContents.send('update-status', {
        message: `Chyba při spouštění Python procesu: ${err.message}`,
        type: 'error',
      });
      reject(new Error(`Chyba při spouštění Python procesu: ${err.message}`));
    });
  });
}
